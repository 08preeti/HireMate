// Turns microphone audio into 80 ms frames (1280 samples) of 16 kHz, 16-bit mono PCM.
//
// The AudioContext runs at the device's native rate (44.1 / 48 kHz), because Firefox and some Safari
// versions refuse to connect a microphone stream to a context with a different sample rate. This
// processor therefore resamples to 16 kHz itself, averaging the input samples that fall into each
// output sample (a simple box filter, which also avoids aliasing when the rate is divided down).
class WakePcm extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Int16Array(1280);
    this.length = 0;
    this.ratio = sampleRate / 16000; // input samples per output sample (1 when already 16 kHz)
    this.position = 0;
    this.sum = 0;
    this.count = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;

    for (let i = 0; i < channel.length; i++) {
      this.sum += channel[i];
      this.count++;
      this.position += 1;
      if (this.position < this.ratio) continue;

      this.position -= this.ratio;
      const sample = Math.max(-1, Math.min(1, this.sum / this.count));
      this.sum = 0;
      this.count = 0;
      this.frame[this.length++] = sample < 0 ? sample * 32768 : sample * 32767;

      if (this.length === this.frame.length) {
        this.port.postMessage(this.frame.slice().buffer);
        this.length = 0;
      }
    }
    return true;
  }
}

registerProcessor("wake-pcm", WakePcm);