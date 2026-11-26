import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  Languages,
  Mic,
  MicOff,
  MonitorPlay,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LANGUAGES, QUICK_LANGUAGE_CODES } from './languages';
import {
  LiveTranslateSession,
  type AudioSourceMode,
  type ConnectionState,
} from './services/liveTranslateClient';

interface HistoryItem {
  id: string;
  source: string;
  target: string;
  targetLangCode: string;
  timestamp: string;
}

const API_KEY_STORAGE = 'gemini_live_translate_api_key';
const TARGET_LANG_STORAGE = 'gemini_live_translate_target_lang';
const PAIR_LANG_A_STORAGE = 'gemini_live_translate_pair_a';
const PAIR_LANG_B_STORAGE = 'gemini_live_translate_pair_b';

function WaveVisualizer({
  level,
  variant,
}: {
  level: number;
  variant: 'input' | 'output';
}) {
  const weights = [0.45, 0.75, 1.0, 0.8, 0.5];
  return (
    <div
      className={`wave-bars ${variant}`}
      aria-label={variant === 'input' ? 'Âm lượng micro' : 'Âm lượng bản dịch'}
    >
      {weights.map((w, idx) => {
        const height = Math.max(6, Math.round(6 + level * w * 36));
        return (
          <div
            key={idx}
            className="wave-bar"
            style={{ height: `${height}px`, opacity: level > 0.02 ? 1 : 0.35 }}
          />
        );
      })}
    </div>
  );
}

export default function App() {
  const envApiKey = (import.meta.env.VITE_GEMINI_API_KEY as string | undefined) || '';
  const [apiKey, setApiKey] = useState<string>(
    () => localStorage.getItem(API_KEY_STORAGE) || envApiKey
  );
  const [apiKeyInput, setApiKeyInput] = useState<string>(apiKey);
  const [showKeyModal, setShowKeyModal] = useState<boolean>(!apiKey);

  const [targetLang, setTargetLang] = useState<string>(
    () => localStorage.getItem(TARGET_LANG_STORAGE) || 'en'
  );
  const [pairLangA, setPairLangA] = useState<string>(
    () => localStorage.getItem(PAIR_LANG_A_STORAGE) || 'vi'
  );
  const [pairLangB, setPairLangB] = useState<string>(
    () => localStorage.getItem(PAIR_LANG_B_STORAGE) || 'en'
  );
  const [sourceMode, setSourceMode] = useState<AudioSourceMode>('mic');
  const [suppressTabAudio, setSuppressTabAudio] = useState<boolean>(true);
  const [tabStream, setTabStream] = useState<MediaStream | null>(null);
  const [echoTarget, setEchoTarget] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);

  const [connState, setConnState] = useState<ConnectionState>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [inputTranscript, setInputTranscript] = useState<string>('');
  const [outputTranscript, setOutputTranscript] = useState<string>('');
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const [micLevel, setMicLevel] = useState<number>(0);
  const [outputLevel, setOutputLevel] = useState<number>(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const inputBufferRef = useRef<string>('');
  const outputBufferRef = useRef<string>('');
  const targetLangRef = useRef<string>(targetLang);
  targetLangRef.current = targetLang;
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);

  const sessionRef = useRef<LiveTranslateSession | null>(null);

  useEffect(() => {
    const client = new LiveTranslateSession({
      onStateChange: (state) => {
        setConnState(state);
      },
      onInputTranscript: (chunk) => {
        inputBufferRef.current += chunk;
        setInputTranscript(inputBufferRef.current);
      },
      onOutputTranscript: (chunk) => {
        outputBufferRef.current += chunk;
        setOutputTranscript(outputBufferRef.current);
      },
      onTurnComplete: () => {
        const src = inputBufferRef.current.trim();
        const tgt = outputBufferRef.current.trim();
        if (src || tgt) {
          setHistory((prev) => [
            {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              source: src || '(Âm thanh)',
              target: tgt || '(Đã phát âm thanh dịch)',
              targetLangCode: targetLangRef.current,
              timestamp: new Date().toLocaleTimeString('vi-VN', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              }),
            },
            ...prev.slice(0, 49),
          ]);
        }
        inputBufferRef.current = '';
        outputBufferRef.current = '';
      },
      onMicLevel: (lvl) => setMicLevel(lvl),
      onOutputLevel: (lvl) => setOutputLevel(lvl),
      onTabStream: (stream) => setTabStream(stream),
      onError: (msg) => setErrorMsg(msg),
    });

    sessionRef.current = client;
    return () => {
      client.dispose();
    };
  }, []);

  useEffect(() => {
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = tabStream;
    }
  }, [tabStream]);

  useEffect(() => {
    sessionRef.current?.setMuted(muted);
  }, [muted]);

  const currentLangObj = useMemo(
    () => LANGUAGES.find((l) => l.code === targetLang) || LANGUAGES[0],
    [targetLang]
  );

  const pairLangAObj = useMemo(
    () => LANGUAGES.find((l) => l.code === pairLangA) || LANGUAGES[0],
    [pairLangA]
  );

  const pairLangBObj = useMemo(
    () => LANGUAGES.find((l) => l.code === pairLangB) || LANGUAGES[1],
    [pairLangB]
  );

  const nextPairLangObj = targetLang === pairLangA ? pairLangBObj : pairLangAObj;

  const handleSelectTargetLang = async (code: string) => {
    setTargetLang(code);
    localStorage.setItem(TARGET_LANG_STORAGE, code);

    // If currently live, restart session seamlessly with the new target language
    if (connState === 'live' && sessionRef.current) {
      await sessionRef.current.stop();
      inputBufferRef.current = '';
      outputBufferRef.current = '';
      setInputTranscript('');
      setOutputTranscript('');
      await sessionRef.current.start({
        apiKey,
        targetLanguageCode: code,
        echoTargetLanguage: echoTarget,
        sourceMode,
        suppressTabAudio,
      });
    }
  };

  const handleChangePairA = (code: string) => {
    setPairLangA(code);
    localStorage.setItem(PAIR_LANG_A_STORAGE, code);
  };

  const handleChangePairB = (code: string) => {
    setPairLangB(code);
    localStorage.setItem(PAIR_LANG_B_STORAGE, code);
  };

  const handleQuickTogglePair = async () => {
    const nextCode = targetLang === pairLangA ? pairLangB : pairLangA;
    await handleSelectTargetLang(nextCode);
  };

  const handleSwitchSourceMode = (mode: AudioSourceMode) => {
    if (connState === 'live' || connState === 'connecting') return;
    setSourceMode(mode);
    setErrorMsg(null);
    if (mode === 'tab' && targetLang === 'en') {
      setTargetLang('vi');
      localStorage.setItem(TARGET_LANG_STORAGE, 'vi');
    }
  };

  const handleToggleMic = async () => {
    setErrorMsg(null);
    if (!apiKey.trim()) {
      setShowKeyModal(true);
      return;
    }

    const client = sessionRef.current;
    if (!client) return;

    if (connState === 'live' || connState === 'connecting') {
      await client.stop();
      return;
    }

    inputBufferRef.current = '';
    outputBufferRef.current = '';
    setInputTranscript('');
    setOutputTranscript('');

    await client.start({
      apiKey: apiKey.trim(),
      targetLanguageCode: targetLang,
      echoTargetLanguage: echoTarget,
      sourceMode,
      suppressTabAudio,
    });
  };

  const handleSaveApiKey = () => {
    const trimmed = apiKeyInput.trim();
    setApiKey(trimmed);
    if (trimmed) {
      localStorage.setItem(API_KEY_STORAGE, trimmed);
    } else {
      localStorage.removeItem(API_KEY_STORAGE);
    }
    setShowKeyModal(false);
    setErrorMsg(null);
  };

  const handleCopy = async (text: string, id: string) => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500);
  };

  const statusText =
    connState === 'live'
      ? 'Đang dịch trực tiếp'
      : connState === 'connecting'
      ? 'Đang kết nối...'
      : connState === 'error'
      ? 'Lỗi kết nối'
      : 'Sẵn sàng';

  return (
    <div className="app-shell">
      {/* Header */}
      <header className="header">
        <div className="brand">
          <div className="brand-icon">
            <Languages size={22} />
          </div>
          <div>
            <div className="brand-title">Dịch Ngôn Ngữ Tức Thì</div>
            <div className="brand-sub">
              <span>Gemini 3.5 Live Translate</span>
              <span className="model-badge">gemini-3.5-live-translate-preview</span>
            </div>
          </div>
        </div>

        <div className="header-actions">
          <div className={`status-pill ${connState}`}>
            <span className="status-dot" />
            <span>{statusText}</span>
          </div>

          <button
            className="btn-ghost"
            onClick={() => setMuted((m) => !m)}
            title={muted ? 'Bật âm thanh dịch' : 'Tắt tiếng âm thanh dịch'}
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            <span>{muted ? 'Đang tắt tiếng' : 'Âm thanh'}</span>
          </button>

          <button
            className={`btn-ghost ${!apiKey ? 'has-warning' : ''}`}
            onClick={() => {
              setApiKeyInput(apiKey);
              setShowKeyModal(true);
            }}
          >
            <KeyRound size={16} />
            <span>{apiKey ? 'API Key' : 'Nhập API Key'}</span>
          </button>
        </div>
      </header>

      {/* Error banner */}
      {errorMsg && (
        <div className="error-banner">
          <span>{errorMsg}</span>
          <button className="icon-btn" onClick={() => setErrorMsg(null)}>
            Đóng
          </button>
        </div>
      )}

      {/* Language selector */}
      <section className="control-card">
        <div className="lang-row">
          <div className="lang-box">
            <span className="lang-label">Ngôn ngữ nói (Nguồn)</span>
            <div className="lang-auto-value">
              <Sparkles size={16} />
              <span>Tự động nhận diện (70+ ngôn ngữ)</span>
            </div>
          </div>

          <div className="lang-arrow" aria-hidden="true">
            <ArrowRight size={18} />
          </div>

          <div className="lang-box">
            <label htmlFor="target-lang-select" className="lang-label">
              Dịch sang (Đích)
            </label>
            <select
              id="target-lang-select"
              className="lang-select"
              value={targetLang}
              onChange={(e) => void handleSelectTargetLang(e.target.value)}
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.flag} {lang.nameVi} ({lang.nativeName})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="quick-langs">
          <span className="quick-label">Chọn nhanh:</span>
          {QUICK_LANGUAGE_CODES.map((code) => {
            const lang = LANGUAGES.find((l) => l.code === code);
            if (!lang) return null;
            return (
              <button
                key={code}
                className={`lang-chip ${targetLang === code ? 'active' : ''}`}
                onClick={() => void handleSelectTargetLang(code)}
              >
                <span>{lang.flag}</span>
                <span>{lang.nameVi}</span>
              </button>
            );
          })}
        </div>

        <div className="pair-switch-bar">
          <div className="pair-controls">
            <span className="quick-label">Cặp chuyển nhanh:</span>
            <select
              aria-label="Ngôn ngữ thứ nhất"
              className={`pair-select ${targetLang === pairLangA ? 'active-target' : ''}`}
              value={pairLangA}
              onChange={(e) => handleChangePairA(e.target.value)}
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.flag} {lang.nameVi}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="btn-swap"
              disabled={connState === 'connecting' || pairLangA === pairLangB}
              onClick={() => void handleQuickTogglePair()}
              title="Chuyển nhanh giữa 2 ngôn ngữ đã chọn"
            >
              <ArrowLeftRight size={15} />
              <span>
                Đổi sang {nextPairLangObj.flag} {nextPairLangObj.nameVi}
              </span>
            </button>

            <select
              aria-label="Ngôn ngữ thứ hai"
              className={`pair-select ${targetLang === pairLangB ? 'active-target' : ''}`}
              value={pairLangB}
              onChange={(e) => handleChangePairB(e.target.value)}
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.flag} {lang.nameVi}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Center Mic / Tab Audio Stage */}
      <section className="mic-stage">
        <div className="mode-tabs" role="tablist" aria-label="Nguồn âm thanh">
          <button
            role="tab"
            aria-selected={sourceMode === 'mic'}
            className={`mode-tab ${sourceMode === 'mic' ? 'active' : ''}`}
            disabled={connState === 'live' || connState === 'connecting'}
            onClick={() => handleSwitchSourceMode('mic')}
          >
            <Mic size={15} />
            <span>Dịch từ Micro</span>
          </button>
          <button
            role="tab"
            aria-selected={sourceMode === 'tab'}
            className={`mode-tab ${sourceMode === 'tab' ? 'active' : ''}`}
            disabled={connState === 'live' || connState === 'connecting'}
            onClick={() => handleSwitchSourceMode('tab')}
          >
            <MonitorPlay size={15} />
            <span>Dịch YouTube / Tab Web</span>
          </button>
        </div>

        {sourceMode === 'tab' && connState !== 'live' && (
          <div className="tab-guide">
            <strong>Cách dịch trực tiếp video YouTube:</strong> Mở YouTube ở một tab
            Chrome/Edge khác → nhấn nút bên dưới → chọn tab YouTube và nhớ tích chọn{' '}
            <strong>"Chia sẻ âm thanh tab"</strong> (Share tab audio).
          </div>
        )}

        {tabStream && (
          <div className="tab-preview-wrap">
            <video
              ref={videoPreviewRef}
              className="tab-preview-video"
              muted
              autoPlay
              playsInline
            />
          </div>
        )}

        <div className="mic-row">
          <WaveVisualizer level={micLevel} variant="input" />

          <button
            className={`mic-btn ${connState === 'live' ? 'recording' : ''}`}
            onClick={() => void handleToggleMic()}
            disabled={connState === 'connecting'}
            aria-label={
              connState === 'live'
                ? 'Dừng dịch trực tiếp'
                : sourceMode === 'tab'
                ? 'Chọn tab YouTube để dịch'
                : 'Bắt đầu dịch trực tiếp'
            }
          >
            {connState === 'live' ? (
              sourceMode === 'tab' ? (
                <Square size={28} />
              ) : (
                <MicOff size={32} />
              )
            ) : sourceMode === 'tab' ? (
              <MonitorPlay size={32} />
            ) : (
              <Mic size={32} />
            )}
          </button>

          <WaveVisualizer level={outputLevel} variant="output" />
        </div>

        <p className="mic-hint">
          {connState === 'live'
            ? sourceMode === 'tab'
              ? `Đang nghe âm thanh từ YouTube / Tab và dịch tức thì sang ${currentLangObj.flag} ${currentLangObj.nameVi}`
              : `Hãy nói tự nhiên — đang dịch tức thì sang ${currentLangObj.flag} ${currentLangObj.nameVi}`
            : connState === 'connecting'
            ? 'Đang thiết lập kết nối thời gian thực với Gemini 3.5...'
            : sourceMode === 'tab'
            ? 'Nhấn nút để chọn Tab YouTube và bắt đầu nghe dịch trực tiếp'
            : 'Nhấn nút Micro để bắt đầu nói và nghe bản dịch tức thì'}
        </p>

        <div className="mic-options">
          <button
            type="button"
            className="btn-swap"
            disabled={connState === 'connecting' || pairLangA === pairLangB}
            onClick={() => void handleQuickTogglePair()}
          >
            <ArrowLeftRight size={14} />
            <span>
              Chuyển nhanh: {pairLangAObj.flag} ⇄ {pairLangBObj.flag} (sang{' '}
              {nextPairLangObj.nameVi})
            </span>
          </button>
          {sourceMode === 'tab' && (
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={suppressTabAudio}
                disabled={connState === 'live' || connState === 'connecting'}
                onChange={(e) => setSuppressTabAudio(e.target.checked)}
              />
              <span>Tắt tiếng gốc của tab YouTube (chỉ nghe giọng dịch)</span>
            </label>
          )}
          <label className="toggle-label">
            <input
              type="checkbox"
              checked={echoTarget}
              disabled={connState === 'live' || connState === 'connecting'}
              onChange={(e) => setEchoTarget(e.target.checked)}
            />
            <span>Phát lại nếu người nói đã dùng ngôn ngữ đích (Echo)</span>
          </label>
        </div>
      </section>

      {/* Live Transcripts */}
      <section className="transcripts-grid">
        <div className="transcript-card">
          <div className="card-header">
            <span>🎙️ Bạn nói (Nguồn)</span>
            {inputTranscript && (
              <button
                className="icon-btn"
                onClick={() => void handleCopy(inputTranscript, 'live-src')}
              >
                {copiedId === 'live-src' ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedId === 'live-src' ? 'Đã chép' : 'Chép'}</span>
              </button>
            )}
          </div>
          <div className="transcript-body">
            {inputTranscript ? (
              inputTranscript
            ) : (
              <span className="transcript-placeholder">
                Lời nói của bạn sẽ hiển thị theo thời gian thực tại đây...
              </span>
            )}
          </div>
        </div>

        <div className="transcript-card target">
          <div className="card-header">
            <span>
              🔊 Bản dịch ({currentLangObj.flag} {currentLangObj.nameVi})
            </span>
            {outputTranscript && (
              <button
                className="icon-btn"
                onClick={() => void handleCopy(outputTranscript, 'live-tgt')}
              >
                {copiedId === 'live-tgt' ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedId === 'live-tgt' ? 'Đã chép' : 'Chép'}</span>
              </button>
            )}
          </div>
          <div className="transcript-body">
            {outputTranscript ? (
              outputTranscript
            ) : (
              <span className="transcript-placeholder">
                Bản dịch văn bản và giọng nói sẽ xuất hiện tức thì tại đây...
              </span>
            )}
          </div>
        </div>
      </section>

      {/* History */}
      {history.length > 0 && (
        <section className="history-card">
          <div className="card-header">
            <span>Lịch sử hội thoại ({history.length})</span>
            <button className="icon-btn" onClick={() => setHistory([])}>
              <Trash2 size={14} />
              <span>Xóa tất cả</span>
            </button>
          </div>
          <div className="history-list">
            {history.map((item) => {
              const lang = LANGUAGES.find((l) => l.code === item.targetLangCode);
              return (
                <div key={item.id} className="history-item">
                  <div className="history-meta">
                    <span>
                      {item.timestamp} • {lang?.flag} {lang?.nameVi || item.targetLangCode}
                    </span>
                    <button
                      className="icon-btn"
                      onClick={() => void handleCopy(item.target, item.id)}
                    >
                      {copiedId === item.id ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedId === item.id ? 'Đã chép' : 'Chép bản dịch'}</span>
                    </button>
                  </div>
                  <div className="history-source">{item.source}</div>
                  <div className="history-target">{item.target}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* API Key Modal */}
      {showKeyModal && (
        <div className="modal-backdrop" onClick={() => setShowKeyModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Cấu hình Gemini API Key</h2>
            <p>
              Nhập Google Gemini API Key của bạn (lưu cục bộ trên trình duyệt). Bạn có thể
              tạo key tại{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                style={{ color: '#93c5fd' }}
              >
                aistudio.google.com/apikey
              </a>
              .
            </p>
            <input
              type="password"
              placeholder="AIzaSy..."
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveApiKey();
              }}
              autoFocus
            />
            <div className="modal-actions">
              <button className="btn-ghost" onClick={() => setShowKeyModal(false)}>
                Đóng
              </button>
              <button className="btn-primary" onClick={handleSaveApiKey}>
                Lưu API Key
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
