// Procedural WebAudio. No samples: every sound is a few oscillators and a
// filtered noise burst, created on demand and thrown away. The context only
// starts after a real click/keypress.

export class AudioKit {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.32;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 6;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running' && !this.muted;
  }

  now() {
    return this.ctx.currentTime;
  }

  tone(freq, duration, opts = {}) {
    if (!this.ready) return;
    const { type = 'sine', gain = 0.2, slide = 0, delay = 0, attack = 0.008 } = opts;
    const t0 = this.now() + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t0 + duration);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  noise(duration, opts = {}) {
    if (!this.ready) return;
    const { freq = 900, q = 1.1, gain = 0.25, delay = 0, type = 'lowpass', sweep = 0 } = opts;
    const t0 = this.now() + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    if (sweep) filter.frequency.exponentialRampToValueAtTime(Math.max(60, freq + sweep), t0 + duration);
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  breakBlock(id) {
    this.noise(0.16, { freq: 780 + (id % 3) * 120, gain: 0.32, sweep: -420 });
    this.tone(96 + id * 7, 0.1, { type: 'square', gain: 0.05, slide: -40 });
  }

  place() {
    this.tone(180, 0.08, { type: 'triangle', gain: 0.16, slide: 60 });
    this.noise(0.07, { freq: 450, gain: 0.16 });
  }

  plant() {
    this.tone(392, 0.16, { type: 'sine', gain: 0.14, slide: 60 });
    this.tone(587, 0.2, { type: 'sine', gain: 0.09, delay: 0.06 });
    this.noise(0.14, { freq: 1200, gain: 0.05 });
  }

  growPulse() {
    this.tone(660, 0.24, { type: 'sine', gain: 0.06, slide: 120 });
    this.tone(990, 0.28, { type: 'sine', gain: 0.045, delay: 0.08 });
  }

  growDone() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this.tone(f, 0.5, { type: 'sine', gain: 0.1, delay: i * 0.09 }));
    this.tone(261.6, 0.7, { type: 'triangle', gain: 0.05, delay: 0.05 });
  }

  pickup() {
    this.tone(880, 0.22, { type: 'sine', gain: 0.14, slide: 420 });
    this.tone(1320, 0.3, { type: 'sine', gain: 0.08, delay: 0.05 });
    this.noise(0.18, { freq: 2600, gain: 0.06, type: 'highpass' });
  }

  fall() {
    this.tone(420, 0.65, { type: 'sawtooth', gain: 0.1, slide: -330 });
    this.noise(0.5, { freq: 900, gain: 0.1, sweep: -700 });
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      this.tone(f, 0.7, { type: 'triangle', gain: 0.11, delay: i * 0.13 });
      this.tone(f / 2, 0.9, { type: 'sine', gain: 0.05, delay: i * 0.13 });
    });
  }

  lose() {
    const notes = [392, 349.23, 293.66, 220];
    notes.forEach((f, i) => this.tone(f, 0.6, { type: 'triangle', gain: 0.1, delay: i * 0.16 }));
    this.noise(0.8, { freq: 300, gain: 0.08, sweep: -220 });
  }

  click() {
    this.tone(660, 0.06, { type: 'square', gain: 0.05 });
  }
}
