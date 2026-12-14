// Turns microphone audio (16 kHz context) into 80 ms frames of 16-bit PCM.
class WakePcm extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Int16Array(1280);
    this.length = 0;
  }

  process(inputs) {
    for (const sample of inputs[0]?.[0] ?? []) {
      this.frame[this.length++] = Math.max(-1, Math.min(1, sample)) * 32767;
      if (this.length === this.frame.length) {
        this.port.postMessage(this.frame.slice().buffer);
        this.length = 0;
      }
    }
    return true;
  }
}

registerProcessor("wake-pcm", WakePcm);