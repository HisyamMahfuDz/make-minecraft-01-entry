// Every sound in Skybloom is grown from oscillators and noise: no audio files,
// no network. The context starts on the player's first gesture so nothing is
// blocked by the browser's autoplay rules.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.noise = null;
    this.lastAt = 0;
  }

  ensure() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.3;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.3;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  noiseBuffer(ctx) {
    if (this.noise) return this.noise;
    const length = Math.floor(ctx.sampleRate * 1.2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    return buffer;
  }

  tone({ freq, endFreq = freq, dur = 0.2, type = 'sine', gain = 0.2, delay = 0, attack = 0.008 }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noiseBurst({ dur = 0.18, gain = 0.2, cutoff = 1400, q = 0.8, delay = 0, sweep = 0 }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t0);
    if (sweep) filter.frequency.exponentialRampToValueAtTime(Math.max(60, cutoff + sweep), t0 + dur);
    filter.Q.value = q;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  play(name, options = {}) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime;
    // Keep chatter (many blocks breaking at once) from building into a wall of sound.
    if (now - this.lastAt < 0.012 && name !== 'win' && name !== 'lose') return;
    this.lastAt = now;

    switch (name) {
      case 'break':
        this.noiseBurst({ dur: 0.16, gain: 0.24, cutoff: 1800, sweep: -900 });
        this.tone({ freq: 150, endFreq: 80, dur: 0.14, type: 'triangle', gain: 0.12 });
        break;
      case 'place':
        this.tone({ freq: 240, endFreq: 150, dur: 0.1, type: 'triangle', gain: 0.14 });
        this.noiseBurst({ dur: 0.06, gain: 0.08, cutoff: 900 });
        break;
      case 'plant':
        this.tone({ freq: 420, endFreq: 620, dur: 0.16, type: 'sine', gain: 0.13 });
        this.tone({ freq: 620, endFreq: 880, dur: 0.16, type: 'sine', gain: 0.07, delay: 0.07 });
        break;
      case 'grow': {
        const base = options.pitch ?? 0;
        const notes = [392, 494, 587, 784];
        notes.forEach((freq, i) => {
          this.tone({ freq: freq * (1 + base * 0.02), dur: 0.5, type: 'sine', gain: 0.075, delay: 0.09 * i });
        });
        break;
      }
      case 'pickup':
        this.tone({ freq: 880, dur: 0.18, type: 'triangle', gain: 0.1 });
        this.tone({ freq: 1320, dur: 0.26, type: 'sine', gain: 0.08, delay: 0.05 });
        this.tone({ freq: 1760, dur: 0.3, type: 'sine', gain: 0.05, delay: 0.11 });
        break;
      case 'seed':
        this.tone({ freq: 660, endFreq: 990, dur: 0.12, type: 'sine', gain: 0.08 });
        break;
      case 'fall':
        this.tone({ freq: 520, endFreq: 70, dur: 0.75, type: 'sawtooth', gain: 0.06 });
        this.noiseBurst({ dur: 0.7, gain: 0.08, cutoff: 500, sweep: -380 });
        break;
      case 'climb':
        this.tone({ freq: 180, endFreq: 230, dur: 0.08, type: 'triangle', gain: 0.05 });
        break;
      case 'win': {
        const chord = [261.6, 329.6, 392, 523.3, 659.3];
        chord.forEach((freq, i) => {
          this.tone({ freq, dur: 1.1, type: 'sine', gain: 0.08, delay: i * 0.12 });
          this.tone({ freq: freq * 2, dur: 0.7, type: 'triangle', gain: 0.03, delay: i * 0.12 });
        });
        break;
      }
      case 'lose':
        [392, 329.6, 261.6, 196].forEach((freq, i) => {
          this.tone({ freq, endFreq: freq * 0.94, dur: 0.55, type: 'triangle', gain: 0.08, delay: i * 0.16 });
        });
        break;
      case 'click':
        this.tone({ freq: 520, dur: 0.05, type: 'square', gain: 0.04 });
        break;
      case 'life':
        this.tone({ freq: 300, endFreq: 120, dur: 0.5, type: 'sawtooth', gain: 0.09 });
        break;
      default:
        break;
    }
  }
}
