// Tiny procedural sound effects (Web Audio, no files). Every sound has a cooldown so nothing plays every frame.
// Press M to mute / unmute. Volume and mute come from settings.js.

import { settings, setSetting, onSettingsChange } from './settings.js';

const MASTER_GAIN = 0.32;   // loudness at 100 % volume

const COOL = { // ms
  jump: 70, land: 80, clink: 120, rattle: 170, slip: 350, fall: 600, splash: 120, bubble: 200,
  rescue: 300, whoosh: 900, warn: 900, climb: 90, coin: 40, poof: 300,
};

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noise = null;
    onSettingsChange(() => { if (this.master) this.master.gain.value = MASTER_GAIN * (settings.volume / 100); });
    this.cool = new Map();
    this._unlock = () => this._resume();
    window.addEventListener('pointerdown', this._unlock);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !(e.target && /INPUT|TEXTAREA/.test(e.target.tagName || ''))) setSetting('muted', !settings.muted);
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
      this.master.gain.value = MASTER_GAIN * (settings.volume / 100);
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
    if (settings.muted || settings.volume <= 0 || vol <= 0.02) return;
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
  tap: (s, t, v) => s.tone(t, 520, 780, 0.09, 'sine', 0.35 * v),                                             // bubble pop
  go: (s, t, v) => { s.tone(t, 523, 523, 0.09, 'triangle', 0.3 * v); s.tone(t + 0.08, 784, 784, 0.16, 'triangle', 0.3 * v); },
  back: (s, t, v) => s.tone(t, 520, 300, 0.12, 'sine', 0.3 * v),
  pick: (s, t, v) => { s.tone(t, 880, 1180, 0.08, 'sine', 0.25 * v); s.tone(t + 0.05, 1320, 1320, 0.1, 'sine', 0.15 * v); },
  tick: (s, t, v) => s.tone(t, 900, 700, 0.04, 'triangle', 0.2 * v),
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
  coin: (s, t, v) => { s.tone(t, 988, 988, 0.07, 'square', 0.1 * v); s.tone(t + 0.07, 1319, 1319, 0.2, 'square', 0.1 * v); },   // classic pickup ding
  poof: (s, t, v) => { s.hiss(t, 0.3, 1800, 500, 0.7, 0.18 * v); s.tone(t, 420, 800, 0.35, 'sine', 0.14 * v, 0.03); },         // turning into a ghost
};

// One shared player for the whole app (a second one would make the M key mute and unmute at once).
export const sfx = new Sfx();

// A sound for every touch in the menus. The in-match controls have their own game sounds.
function uiSound(el) {
  if (el.closest('.touch-controls, .emote-bar')) return;
  const hit = el.closest('button, input, select, label');
  if (!hit) return;
  if (hit.matches('input[type="range"], input[type="checkbox"], label')) return;   // handled on change below
  if (/back|leave|return/i.test(hit.id)) sfx.play('back');
  else if (/^btn-(play|play-again|start|ready|create|join|solo)$/.test(hit.id) || hit.textContent.trim() === 'START') sfx.play('go');
  else if (hit.closest('#color-grid, #hat-grid')) sfx.play('pick');
  else sfx.play('tap');
}

document.addEventListener('click', (e) => { if (e.target.closest) uiSound(e.target); }, true);
document.addEventListener('input', (e) => { if (e.target.type === 'range' || e.target.type === 'text') sfx.play('tick'); });
document.addEventListener('change', (e) => { if (e.target.type === 'checkbox' || e.target.tagName === 'SELECT') sfx.play('tap'); });
