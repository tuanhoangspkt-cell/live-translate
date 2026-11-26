import { PcmAudioPlayer } from './audioPlayer';

export type ConnectionState = 'idle' | 'connecting' | 'live' | 'error';
export type AudioSourceMode = 'mic' | 'tab';

export interface LiveTranslateCallbacks {
  onStateChange: (state: ConnectionState) => void;
  onInputTranscript: (text: string) => void;
  onOutputTranscript: (text: string) => void;
  onTurnComplete: () => void;
  onMicLevel: (level: number) => void;
  onOutputLevel: (level: number) => void;
  onTabStream?: (stream: MediaStream | null) => void;
  onError: (message: string) => void;
}

export interface StartSessionOptions {
  apiKey: string;
  targetLanguageCode: string;
  echoTargetLanguage: boolean;
  sourceMode?: AudioSourceMode;
  suppressTabAudio?: boolean;
}

const MODEL_ID = 'models/gemini-3.5-live-translate-preview';

interface ServerMessage {
  setupComplete?: Record<string, unknown>;
  serverContent?: {
    interrupted?: boolean;
    turnComplete?: boolean;
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    modelTurn?: {
      parts?: Array<{
        text?: string;
        inlineData?: { mimeType?: string; data?: string };
      }>;
    };
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function parseWsMessage(data: unknown): Promise<ServerMessage | null> {
  try {
    let text = '';
    if (typeof data === 'string') {
      text = data;
    } else if (data instanceof Blob) {
      text = await data.text();
    } else if (data instanceof ArrayBuffer) {
      text = new TextDecoder().decode(data);
    }
    if (!text) return null;
    return JSON.parse(text) as ServerMessage;
  } catch {
    return null;
  }
}

export class LiveTranslateSession {
  private ws: WebSocket | null = null;
  private setupCompleted = false;
  private micStream: MediaStream | null = null;
  private micAudioCtx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private player = new PcmAudioPlayer();
  private outputLevelTimer: number | null = null;
  private isStopping = false;

  constructor(private readonly callbacks: LiveTranslateCallbacks) {}

  public setMuted(muted: boolean): void {
    this.player.setMuted(muted);
  }

  public async start(options: StartSessionOptions): Promise<void> {
    this.isStopping = false;
    this.setupCompleted = false;
    this.callbacks.onStateChange('connecting');

    try {
      const sourceMode = options.sourceMode ?? 'mic';

      // 1. Capture audio from Microphone OR Browser Tab (YouTube, etc.)
      if (sourceMode === 'tab') {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          throw new Error(
            'Trình duyệt này không hỗ trợ chia sẻ âm thanh tab. Vui lòng dùng Chrome hoặc Edge trên máy tính.'
          );
        }

        const audioConstraint = options.suppressTabAudio
          ? ({ suppressLocalAudioPlayback: true } as MediaTrackConstraints)
          : true;

        let displayStream: MediaStream;
        try {
          displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: audioConstraint,
            selfBrowserSurface: 'exclude',
          } as DisplayMediaStreamOptions);
        } catch (err) {
          // Fallback if browser doesn't support suppressLocalAudioPlayback or selfBrowserSurface
          if (err instanceof DOMException && err.name === 'NotAllowedError') {
            throw err;
          }
          displayStream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: true,
          });
        }

        const audioTracks = displayStream.getAudioTracks();
        if (audioTracks.length === 0) {
          for (const track of displayStream.getTracks()) {
            track.stop();
          }
          throw new Error(
            'Bạn chưa bật "Chia sẻ âm thanh tab" (Share tab audio). Vui lòng thử lại và tích chọn chia sẻ âm thanh.'
          );
        }

        this.micStream = displayStream;
        this.callbacks.onTabStream?.(displayStream);

        audioTracks[0].onended = () => {
          if (!this.isStopping) {
            void this.stop();
          }
        };
      } else {
        this.micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        this.callbacks.onTabStream?.(null);
      }

      this.micAudioCtx = new AudioContext();
      await this.micAudioCtx.audioWorklet.addModule('/pcm-processor.js');

      this.player.init();

      // 2. Connect WebSocket directly (avoids SDK double-slash URL bug)
      // Try v1beta first; if rejected before setupComplete, fallback to v1alpha
      try {
        await this.connectWebSocket('v1beta', options);
      } catch (firstErr) {
        if (this.isStopping) return;
        console.warn('v1beta connection failed, retrying with v1alpha...', firstErr);
        await this.connectWebSocket('v1alpha', options);
      }

      if (this.isStopping) return;

      // 3. Wire microphone -> AudioWorklet -> WebSocket realtimeInput
      this.sourceNode = this.micAudioCtx.createMediaStreamSource(this.micStream);
      this.workletNode = new AudioWorkletNode(this.micAudioCtx, 'pcm16-processor');

      this.workletNode.port.onmessage = (event: MessageEvent) => {
        if (
          this.isStopping ||
          !this.ws ||
          this.ws.readyState !== WebSocket.OPEN ||
          !this.setupCompleted
        ) {
          return;
        }
        const { type, pcm, rms } = event.data as {
          type: string;
          pcm: ArrayBuffer;
          rms: number;
        };
        if (type === 'audio' && pcm) {
          this.callbacks.onMicLevel(Math.min(1, rms * 4));
          const base64 = arrayBufferToBase64(pcm);
          this.ws.send(
            JSON.stringify({
              realtimeInput: {
                audio: {
                  mimeType: 'audio/pcm;rate=16000',
                  data: base64,
                },
              },
            })
          );
        }
      };

      this.sourceNode.connect(this.workletNode);

      this.outputLevelTimer = window.setInterval(() => {
        this.callbacks.onOutputLevel(this.player.getOutputLevel());
      }, 60);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể khởi động phiên dịch trực tiếp.';
      this.callbacks.onError(msg);
      this.callbacks.onStateChange('error');
      await this.cleanup();
    }
  }

  private connectWebSocket(
    apiVersion: 'v1beta' | 'v1alpha',
    options: StartSessionOptions
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const cleanKey = options.apiKey.trim();
      const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.${apiVersion}.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(
        cleanKey
      )}`;

      const ws = new WebSocket(url);
      this.ws = ws;
      this.setupCompleted = false;
      let settled = false;

      ws.onopen = () => {
        if (this.isStopping) {
          ws.close();
          return;
        }
        const setupPayload = {
          setup: {
            model: MODEL_ID,
            generationConfig: {
              responseModalities: ['AUDIO'],
              translationConfig: {
                targetLanguageCode: options.targetLanguageCode,
                echoTargetLanguage: options.echoTargetLanguage,
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        };
        ws.send(JSON.stringify(setupPayload));
      };

      ws.onmessage = async (event: MessageEvent) => {
        const msg = await parseWsMessage(event.data);
        if (!msg) return;

        if (msg.setupComplete && !this.setupCompleted) {
          this.setupCompleted = true;
          this.callbacks.onStateChange('live');
          if (!settled) {
            settled = true;
            resolve();
          }
        }

        this.handleServerMessage(msg);
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(
            new Error(
              `Không thể kết nối WebSocket (${apiVersion}). Vui lòng kiểm tra API Key hoặc kết nối mạng.`
            )
          );
        } else if (!this.isStopping) {
          this.callbacks.onError('Lỗi kết nối WebSocket với Gemini Live Translate.');
          this.callbacks.onStateChange('error');
        }
      };

      ws.onclose = (ev: CloseEvent) => {
        if (!settled) {
          settled = true;
          const detail = ev.reason ? `: ${ev.reason}` : '';
          reject(
            new Error(
              `Kết nối bị từ chối (${apiVersion}, mã ${ev.code}${detail}). Hãy kiểm tra API Key có quyền truy cập Gemini Live API.`
            )
          );
          return;
        }
        if (!this.isStopping) {
          if (ev.code !== 1000 && ev.reason) {
            this.callbacks.onError(`Kết nối đã đóng (${ev.code}): ${ev.reason}`);
          }
          void this.stop();
        }
      };
    });
  }

  private handleServerMessage(message: ServerMessage): void {
    const serverContent = message.serverContent;
    if (!serverContent) return;

    if (serverContent.interrupted) {
      this.player.clearQueue();
    }

    if (serverContent.inputTranscription?.text) {
      this.callbacks.onInputTranscript(serverContent.inputTranscription.text);
    }

    if (serverContent.outputTranscription?.text) {
      this.callbacks.onOutputTranscript(serverContent.outputTranscription.text);
    }

    if (serverContent.modelTurn?.parts) {
      for (const part of serverContent.modelTurn.parts) {
        if (part.inlineData?.data) {
          this.player.enqueuePcmBase64(part.inlineData.data);
        }
      }
    }

    if (serverContent.turnComplete) {
      this.callbacks.onTurnComplete();
    }
  }

  public async stop(): Promise<void> {
    if (this.isStopping) return;
    this.isStopping = true;

    try {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          if (this.setupCompleted) {
            this.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
          }
        } catch {
          // ignore
        }
        this.ws.close(1000, 'User stopped session');
      }
    } finally {
      await this.cleanup();
      this.callbacks.onStateChange('idle');
    }
  }

  private async cleanup(): Promise<void> {
    if (this.outputLevelTimer !== null) {
      clearInterval(this.outputLevelTimer);
      this.outputLevelTimer = null;
    }

    this.callbacks.onMicLevel(0);
    this.callbacks.onOutputLevel(0);

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }

    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }

    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
    this.callbacks.onTabStream?.(null);

    if (this.micAudioCtx) {
      await this.micAudioCtx.close();
      this.micAudioCtx = null;
    }

    this.player.clearQueue();
    this.ws = null;
    this.setupCompleted = false;
  }

  public dispose(): void {
    void this.stop();
    this.player.dispose();
  }
}
