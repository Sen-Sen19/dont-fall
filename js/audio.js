// Tiny procedural sound effects (Web Audio, no files). Every sound has a cooldown so nothing plays every frame.
// Press M to mute / unmute.

const COOL = { // ms
  jump: 70, land: 80, clink: 120, rattle: 170, slip: 350, fall: 600, splash: 120, bubble: 200,
  rescue: 300, whoosh: 900, warn: 900, climb: 90,
};

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.muted = false;
    this.cool = new Map();
    this._unlock = () => this._resume();
    window.addEventListener('pointerdown', this._unlock);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !(e.target && /INPUT|TEXTAREA/.test(e.target.tagName || ''))) this.muted = !this.muted;
      this._resume();
    });
  }

  _ensure() {
    if (this.ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return true;
    } catch { return false; }
  }

  _resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  // key lets different players have their own cooldown for the same sound.
  play(name, vol = 1, key = '') {
    if (this.muted || vol <= 0.02) return;
    const now = performance.now();
    const ck = name + key;
    if (now - (this.cool.get(ck) || 0) < (COOL[name] || 0)) return;
    this.cool.set(ck, now);
    if (!this._ensure()) return;
    this._resume();
    if (this.ctx.state !== 'running') return;
    const fn = VOICES[name];
    if (fn) fn(this, this.ctx.currentTime, Math.min(1, vol));
  }

  tone(t, f0, f1, dur, type, gain, attack = 0.005) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  hiss(t, dur, f0, f1, q, gain, type = 'bandpass') {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
}

const VOICES = {
  jump: (s, t, v) => s.tone(t, 260, 620, 0.16, 'sine', 0.35 * v),                       // soft boing
  land: (s, t, v) => { s.tone(t, 190, 70, 0.14, 'sine', 0.4 * v); s.hiss(t, 0.08, 900, 300, 0.8, 0.18 * v, 'lowpass'); }, // squishy pop
  clink: (s, t, v) => { s.tone(t, 2900, 2800, 0.12, 'triangle', 0.22 * v); s.tone(t + 0.02, 4100, 4000, 0.09, 'sine', 0.12 * v); },
  rattle: (s, t, v) => { for (let i = 0; i < 3; i++) s.hiss(t + i * 0.035, 0.03, 3200 + i * 500, 2400, 3, 0.16 * v); },
  slip: (s, t, v) => s.tone(t, 1500, 2600, 0.11, 'square', 0.07 * v),                    // squeak
  fall: (s, t, v) => s.tone(t, 1300, 260, 0.5, 'sine', 0.18 * v, 0.03),                   // falling whistle
  splash: (s, t, v) => { s.hiss(t, 0.45, 2600, 500, 0.7, 0.4 * v); s.tone(t, 340, 120, 0.2, 'sine', 0.2 * v); },
  bubble: (s, t, v) => { s.tone(t, 130, 70, 0.22, 'sine', 0.35 * v); s.tone(t + 0.07, 190, 90, 0.2, 'sine', 0.25 * v); s.hiss(t, 0.25, 700, 200, 1.2, 0.18 * v, 'lowpass'); },
  rescue: (s, t, v) => { [523, 659, 784, 1047].forEach((f, i) => s.tone(t + i * 0.07, f, f, 0.22, 'triangle', 0.22 * v)); },
  whoosh: (s, t, v) => s.hiss(t, 1.1, 300, 1100, 0.6, 0.22 * v),
  warn: (s, t, v) => { s.tone(t, 520, 760, 0.18, 'sine', 0.18 * v); s.tone(t + 0.22, 520, 760, 0.18, 'sine', 0.18 * v); },
  climb: (s, t, v) => s.hiss(t, 0.07, 1800, 1200, 2, 0.12 * v),
};
