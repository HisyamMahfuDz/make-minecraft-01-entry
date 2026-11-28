// Procedural sound. No audio files: every effect is a short synthesised
// envelope, so the game stays one folder of text and still has a voice.

export class AudioKit {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
  }

  ensure() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      try {
        this.ctx = new Ctx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.32;
        this.master.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  get ready() {
    return Boolean(this.ctx) && !this.muted;
  }

  blip(from, to, duration, type = 'sine', level = 0.2, delay = 0) {
    if (!this.ensure()) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, from), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(level, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  noise(duration, cutoff = 900, level = 0.18, delay = 0) {
    if (!this.ensure()) return;
    const now = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(now);
  }

  breakBlock(soft = false) {
    this.noise(soft ? 0.14 : 0.2, soft ? 620 : 1100, 0.2);
    this.blip(soft ? 190 : 150, 70, 0.12, 'triangle', 0.12);
  }

  place() {
    this.blip(210, 165, 0.09, 'triangle', 0.16);
    this.noise(0.06, 500, 0.08);
  }

  plant() {
    this.blip(420, 640, 0.16, 'sine', 0.14);
    this.blip(640, 760, 0.12, 'sine', 0.08, 0.08);
  }

  grow(stage = 1) {
    const notes = [523.25, 659.25, 783.99, 987.77];
    const note = notes[Math.min(notes.length - 1, stage - 1)];
    this.blip(note, note * 1.02, 0.5, 'sine', 0.13);
    this.blip(note * 2, note * 2, 0.35, 'triangle', 0.04, 0.03);
  }

  pickup() {
    this.blip(880, 1170, 0.12, 'sine', 0.14);
    this.blip(1170, 1560, 0.16, 'sine', 0.12, 0.06);
  }

  shard() {
    this.blip(784, 1175, 0.24, 'sine', 0.16);
    this.blip(1175, 1568, 0.32, 'triangle', 0.1, 0.1);
    this.blip(2349, 2349, 0.4, 'sine', 0.05, 0.18);
  }

  fall() {
    this.blip(520, 70, 0.55, 'sawtooth', 0.16);
    this.noise(0.35, 320, 0.12, 0.05);
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((note, i) => this.blip(note, note, 0.6, 'triangle', 0.11, i * 0.12));
  }

  lose() {
    const notes = [392, 329.63, 261.63, 196];
    notes.forEach((note, i) => this.blip(note, note * 0.98, 0.5, 'sawtooth', 0.08, i * 0.16));
  }

  click() {
    this.blip(680, 720, 0.05, 'square', 0.05);
  }

  tick() {
    this.blip(1040, 1100, 0.04, 'sine', 0.03);
  }
}
