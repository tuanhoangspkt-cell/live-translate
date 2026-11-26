/**
 * AudioWorkletProcessor capturing microphone audio, resampling to 16kHz mono,
 * converting Float32 -> Int16 PCM, and computing RMS level for visualization.
 */
class Pcm16Processor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetSampleRate = 16000;
    this.chunkSize = 1024; // 1024 samples @ 16kHz = 64ms per chunk
    this.buffer = new Int16Array(this.chunkSize);
    this.bufferIndex = 0;
    this.resamplePhase = 0;
    this.lastSample = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;

    const channel = input[0];
    if (!channel || channel.length === 0) return true;

    const inputRate = sampleRate; // global AudioWorkletGlobalScope.sampleRate
    const ratio = inputRate / this.targetSampleRate;

    let rmsSum = 0;
    for (let i = 0; i < channel.length; i++) {
      rmsSum += channel[i] * channel[i];
    }
    const rms = Math.sqrt(rmsSum / channel.length);

    if (inputRate === this.targetSampleRate) {
      for (let i = 0; i < channel.length; i++) {
        const s = Math.max(-1, Math.min(1, channel[i]));
        this.buffer[this.bufferIndex++] = s < 0 ? s * 0x8000 : s * 0x7fff;
        if (this.bufferIndex >= this.chunkSize) {
          this.flush(rms);
        }
      }
    } else {
      // Linear interpolation resampling from inputRate -> 16000 Hz
      let pos = this.resamplePhase;
      while (pos < channel.length) {
        const idx = Math.floor(pos);
        const frac = pos - idx;
        const s0 = idx === 0 ? this.lastSample : channel[idx - 1];
        const s1 = channel[idx];
        const interpolated = s0 + (s1 - s0) * frac;
        const clamped = Math.max(-1, Math.min(1, interpolated));
        this.buffer[this.bufferIndex++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;

        if (this.bufferIndex >= this.chunkSize) {
          this.flush(rms);
        }
        pos += ratio;
      }
      this.resamplePhase = pos - channel.length;
      this.lastSample = channel[channel.length - 1];
    }

    return true;
  }

  flush(rms) {
    const copy = this.buffer.slice(0, this.bufferIndex);
    this.port.postMessage(
      {
        type: 'audio',
        pcm: copy.buffer,
        rms,
      },
      [copy.buffer]
    );
    this.bufferIndex = 0;
  }
}

registerProcessor('pcm16-processor', Pcm16Processor);
