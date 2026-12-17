// Keyboard: A / D / Space  and  Left / Right / Up arrows.
// Touch:    on-screen Left / Right / Jump buttons (#touch-controls).
// Ghosts (fallen players let go of the chain) fly in every direction: keys A D W S / arrows / Space (up),
// or the on-screen joystick (#joystick) instead of the three buttons.

import { EMOTE_KEYS } from './config.js';

const LEFT = ['ArrowLeft', 'KeyA'];
const RIGHT = ['ArrowRight', 'KeyD'];
const JUMP = ['Space', 'ArrowUp', 'KeyW'];
const DOWN = ['ArrowDown', 'KeyS'];          // only used by ghosts
const BRACE = ['ArrowDown', 'KeyS', 'ShiftLeft', 'ShiftRight'];
const JOY_DEAD = 0.12;                        // stick pushes smaller than this count as zero (fraction of the travel)

export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { l: 0, r: 0, j: 0, b: 0 };
    this.pointers = new Map();   // pointerId -> 'l' | 'r' | 'j'
    this.emotes = [];            // emotes pressed since the last takeEmotes() (indices into EMOTES)
    this.ghost = false;          // true while the local player is a ghost: joystick instead of the buttons
    this.joy = { id: null, x: 0, y: 0 };   // the joystick: finger id and the stick, -1..1 (up is negative y)
    this._ePress = (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-emote]') : null;
      if (!btn) return;
      e.preventDefault();          // do not steal the keyboard focus
      this.emotes.push(Number(btn.dataset.emote));
    };
    this._down = (e) => this._key(e, true);
    this._up = (e) => this._key(e, false);
    this._blur = () => this._clearAll();

    this._pDown = (e) => this._pointer(e, true);
    this._pMove = (e) => this._pointer(e, null);
    this._pUp = (e) => this._pointer(e, false);
    this._noMenu = (e) => e.preventDefault();

    this._jDown = (e) => {
      if (this.joy.id !== null || !this.ghost) return;
      e.preventDefault();
      this.joy.id = e.pointerId;
      try { this.joyEl.setPointerCapture(e.pointerId); } catch { /* not supported: window listeners still follow the finger */ }
      this._joyAt(e);
    };
    this._jMove = (e) => { if (e.pointerId === this.joy.id) { e.preventDefault(); this._joyAt(e); } };
    this._jUp = (e) => { if (e.pointerId === this.joy.id) this._joyEnd(); };
  }

  attach() {
    this._clearAll();
    window.addEventListener('keydown', this._down);
    window.addEventListener('keyup', this._up);
    window.addEventListener('blur', this._blur);

    this.emotes.length = 0;
    this.eBar = document.getElementById('emote-bar');
    if (this.eBar) this.eBar.addEventListener('pointerdown', this._ePress);

    this.joyEl = document.getElementById('joystick');
    this.knob = document.getElementById('joy-knob');
    if (this.joyEl) {
      this.joyEl.addEventListener('pointerdown', this._jDown);
      window.addEventListener('pointermove', this._jMove, { passive: false });
      window.addEventListener('pointerup', this._jUp);
      window.addEventListener('pointercancel', this._jUp);
    }

    this.pad = document.getElementById('touch-controls');
    if (this.pad) {
      this.pad.addEventListener('pointerdown', this._pDown);
      this.pad.addEventListener('contextmenu', this._noMenu);
      window.addEventListener('pointermove', this._pMove);
      window.addEventListener('pointerup', this._pUp);
      window.addEventListener('pointercancel', this._pUp);
    }
  }

  detach() {
    window.removeEventListener('keydown', this._down);
    window.removeEventListener('keyup', this._up);
    window.removeEventListener('blur', this._blur);
    if (this.eBar) this.eBar.removeEventListener('pointerdown', this._ePress);
    if (this.joyEl) {
      this.joyEl.removeEventListener('pointerdown', this._jDown);
      window.removeEventListener('pointermove', this._jMove);
      window.removeEventListener('pointerup', this._jUp);
      window.removeEventListener('pointercancel', this._jUp);
    }
    this.ghost = false;
    this._joyEnd();
    if (this.pad) this.pad.classList.remove('is-ghost');
    if (this.pad) {
      this.pad.removeEventListener('pointerdown', this._pDown);
      this.pad.removeEventListener('contextmenu', this._noMenu);
      window.removeEventListener('pointermove', this._pMove);
      window.removeEventListener('pointerup', this._pUp);
      window.removeEventListener('pointercancel', this._pUp);
    }
    this._clearAll();
  }

  _clearAll() {
    this.keys.clear();
    this.pointers.clear();
    this._syncTouch();
    this._joyEnd();
  }

  // The game tells us when the local player becomes a ghost (and if they ever stop being one).
  setGhost(on) {
    if (on === this.ghost) return;
    this.ghost = on;
    this._clearAll();
    if (this.pad) this.pad.classList.toggle('is-ghost', on);
  }

  // Joystick: where is the finger relative to the middle of the base? The knob travels 62 % of the base radius.
  _joyAt(e) {
    const r = this.joyEl.getBoundingClientRect();
    const travel = (r.width / 2) * 0.62;
    let x = (e.clientX - (r.left + r.width / 2)) / travel;
    let y = (e.clientY - (r.top + r.height / 2)) / travel;
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    const live = Math.hypot(x, y) >= JOY_DEAD;
    this.joy.x = live ? x : 0;
    this.joy.y = live ? y : 0;
    if (this.knob) this.knob.style.transform = `translate(${(x * travel).toFixed(1)}px, ${(y * travel).toFixed(1)}px)`;
  }

  _joyEnd() {
    this.joy.id = null; this.joy.x = 0; this.joy.y = 0;
    if (this.knob) this.knob.style.transform = '';
  }

  _key(e, down) {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (down && !e.repeat && tag !== 'SELECT') {
      const k = EMOTE_KEYS.indexOf(e.code);
      if (k >= 0) this.emotes.push(k);
    }
    if ([...LEFT, ...RIGHT, ...JUMP, ...DOWN, ...BRACE].includes(e.code)) e.preventDefault();
    if (down) this.keys.add(e.code); else this.keys.delete(e.code);
  }

  // Which control is under this finger? (lets you slide from Left to Right)
  _buttonAt(x, y) {
    const el = document.elementFromPoint(x, y);
    const btn = el && el.closest ? el.closest('[data-key]') : null;
    return btn && this.pad && this.pad.contains(btn) ? btn.dataset.key : null;
  }

  // down: true = finger down, false = finger up, null = finger moved
  _pointer(e, down) {
    if (e.pointerType === 'mouse' && down === null && !this.pointers.has(e.pointerId)) return;
    if (down === true) {
      const key = this._buttonAt(e.clientX, e.clientY);
      if (!key) return;
      e.preventDefault();
      this.pointers.set(e.pointerId, key);
      if (key === 'j' && navigator.vibrate) navigator.vibrate(8);
    } else if (down === false) {
      this.pointers.delete(e.pointerId);
    } else if (this.pointers.has(e.pointerId)) {
      const key = this._buttonAt(e.clientX, e.clientY);
      this.pointers.set(e.pointerId, key);   // key is null while the finger is in the gap: nothing pressed, but we keep following it
    } else {
      return;
    }
    this._syncTouch();
  }

  _syncTouch() {
    const held = new Set([...this.pointers.values()].filter(Boolean));
    this.touch = { l: held.has('l') ? 1 : 0, r: held.has('r') ? 1 : 0, j: held.has('j') ? 1 : 0, b: held.has('b') ? 1 : 0 };
    if (this.pad) {
      this.pad.querySelectorAll('[data-key]').forEach((b) => {
        b.classList.toggle('is-pressed', !!this.touch[b.dataset.key]);
      });
    }
  }

  // Emotes pressed since the last call (each a number, index into EMOTES).
  takeEmotes() {
    if (!this.emotes.length) return this.emotes;
    const out = this.emotes.slice(0, 3);
    this.emotes.length = 0;
    return out;
  }

  // { l, r, j } each 0 or 1 (what living players use), plus { d, ax, ay } for ghosts:
  // ax / ay is the stick (-1..1, up is negative), from the joystick if it is held, else from the keys.
  read() {
    const has = (list) => (list.some((c) => this.keys.has(c)) ? 1 : 0);
    const l = has(LEFT) || this.touch.l;
    const r = has(RIGHT) || this.touch.r;
    const j = has(JUMP) || this.touch.j;
    const d = has(DOWN);
    let ax = (has(RIGHT) ? 1 : 0) - (has(LEFT) ? 1 : 0);
    let ay = (d ? 1 : 0) - (has(JUMP) ? 1 : 0);
    if (this.joy.id !== null && (this.joy.x || this.joy.y)) { ax = this.joy.x; ay = this.joy.y; }
    const b = has(BRACE) || this.touch.b;
    return { l, r, j, b, d, ax, ay };
  }
}