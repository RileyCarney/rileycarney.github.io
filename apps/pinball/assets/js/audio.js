import { STORAGE_KEYS } from './config.js';

export class PinballAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    try {
      this.muted = localStorage.getItem(STORAGE_KEYS.MUTE) === '1';
    } catch {
      this.muted = false;
    }
    this.palette = {
      wave: 'triangle',
      bumperBase: 320,
      slingBase: 190,
      targetBase: 520,
      rolloverBase: 740,
      scale: [1, 1.125, 1.25, 1.5, 1.667, 2]
    };
    this.noteIdx = 0;
  }

  setPalette(palette) {
    if (palette) this.palette = palette;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.22;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      localStorage.setItem(STORAGE_KEYS.MUTE, this.muted ? '1' : '0');
    } catch {
      // ignore
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.22, this.ctx.currentTime, 0.01);
    }
    return this.muted;
  }

  _tone(freq, dur, type = 'triangle', gain = 0.4, endFreq = null) {
    if (!this.ctx || !this.master || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    }
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  _noise(dur, gain = 0.2) {
    if (!this.ctx || !this.master || this.muted) return;
    const sampleCount = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(this.master);
    src.start();
  }

  play(name) {
    if (!this.ctx || this.muted) return;
    const p = this.palette;
    const nextMult = () => {
      const m = p.scale[this.noteIdx % p.scale.length];
      this.noteIdx += 1;
      return m;
    };

    switch (name) {
      case 'flipper':
        this._tone(135, 0.045, 'square', 0.22, 65);
        this._noise(0.025, 0.14);
        break;
      case 'bumper':
        this._tone(p.bumperBase * nextMult(), 0.11, p.wave, 0.42, p.bumperBase * 1.9);
        break;
      case 'sling':
        this._tone(p.slingBase, 0.09, 'sawtooth', 0.3, p.slingBase * 0.65);
        break;
      case 'target':
        this._tone(p.targetBase * nextMult(), 0.12, p.wave, 0.35, p.targetBase * 0.8);
        break;
      case 'rollover':
        this._tone(p.rolloverBase * nextMult(), 0.075, 'sine', 0.28);
        break;
      case 'spinner':
        this._tone(p.rolloverBase * 1.1, 0.04, 'square', 0.18, p.rolloverBase * 1.4);
        break;
      case 'ramp':
        this._tone(p.targetBase, 0.22, 'triangle', 0.36, p.targetBase * 1.85);
        break;
      case 'kicker':
        this._tone(210, 0.16, 'triangle', 0.42, 460);
        this._noise(0.06, 0.15);
        break;
      case 'plunger':
        this._tone(110, 0.16, 'triangle', 0.45, 55);
        this._noise(0.09, 0.25);
        break;
      case 'nudge':
        this._tone(85, 0.09, 'sawtooth', 0.35, 42);
        this._noise(0.07, 0.22);
        break;
      case 'tilt':
        this._tone(140, 0.45, 'sawtooth', 0.4, 55);
        break;
      case 'save':
        this._tone(520, 0.1, 'sine', 0.32);
        setTimeout(() => this._tone(780, 0.16, 'sine', 0.34), 80);
        break;
      case 'drain':
        this._tone(260, 0.28, 'sawtooth', 0.28, 70);
        break;
      case 'mission': {
        const notes = [1, 1.25, 1.5, 2];
        notes.forEach((m, i) => {
          setTimeout(() => this._tone(p.targetBase * m, 0.13, p.wave, 0.34), i * 70);
        });
        break;
      }
      default:
        break;
    }
  }
}
