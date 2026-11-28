// Every sound in Skybloom is made on the spot with WebAudio: short noise bursts for breaking, soft
// tones for placing and planting, a rising chime when a bloomtree matures, sparkles and fanfares.

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
  }

  /** Audio can only start after a gesture, so the first Play click opens it. */
  ensure() {
    if (this.ctx === null) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  /** One shaped oscillator note. */
  tone({ freq = 440, to = freq, dur = 0.18, type = 'sine', gain = 0.3, delay = 0, attack = 0.005 }) {
    if (this.ctx === null) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  /** A filtering noise puff: soil, stone and splintering wood. */
  noise({ dur = 0.16, freq = 1000, q = 0.8, gain = 0.3, delay = 0, type = 'lowpass' }) {
    if (this.ctx === null) return;
    const t0 = this.ctx.currentTime + delay;
    const frames = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, frames, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    filter.Q.value = q;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gain, t0);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    source.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    source.start(t0);
  }

  play(name) {
    if (this.muted) return;
    this.ensure();
    if (this.ctx === null) return;
    switch (name) {
      case 'break':
        this.noise({ dur: 0.15, freq: 950, gain: 0.5 });
        this.tone({ freq: 150, to: 85, dur: 0.12, type: 'triangle', gain: 0.22 });
        break;
      case 'place':
        this.tone({ freq: 190, to: 120, dur: 0.09, type: 'square', gain: 0.18 });
        this.noise({ dur: 0.07, freq: 600, gain: 0.14 });
        break;
      case 'plant':
        this.tone({ freq: 420, to: 690, dur: 0.2, type: 'sine', gain: 0.26 });
        this.tone({ freq: 630, to: 940, dur: 0.24, type: 'sine', gain: 0.12, delay: 0.06 });
        break;
      case 'grow':
        [523, 659, 784, 1046].forEach((f, i) => this.tone({ freq: f, dur: 0.42, type: 'sine', gain: 0.2, delay: i * 0.09 }));
        break;
      case 'pickup':
        [880, 1175, 1568].forEach((f, i) => this.tone({ freq: f, dur: 0.3, type: 'triangle', gain: 0.16, delay: i * 0.06 }));
        break;
      case 'seed':
        this.tone({ freq: 700, to: 1050, dur: 0.12, type: 'sine', gain: 0.18 });
        break;
      case 'fall':
        this.tone({ freq: 340, to: 70, dur: 0.7, type: 'sawtooth', gain: 0.2 });
        this.noise({ dur: 0.5, freq: 400, gain: 0.18 });
        break;
      case 'win':
        [523, 659, 784, 1046, 1318].forEach((f, i) => {
          this.tone({ freq: f, dur: 0.7, type: 'triangle', gain: 0.22, delay: i * 0.12 });
          this.tone({ freq: f * 2, dur: 0.5, type: 'sine', gain: 0.07, delay: i * 0.12 });
        });
        break;
      case 'lose':
        [392, 330, 262, 196].forEach((f, i) => this.tone({ freq: f, dur: 0.5, type: 'triangle', gain: 0.2, delay: i * 0.14 }));
        break;
      case 'life':
        this.tone({ freq: 220, to: 120, dur: 0.4, type: 'sawtooth', gain: 0.2 });
        break;
      default:
        break;
    }
  }
}
