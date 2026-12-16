// Keyboard: A / D / Space  and  Left / Right / Up arrows.
// Touch:    on-screen Left / Right / Jump buttons (#touch-controls).

import { EMOTE_KEYS } from './config.js';

const LEFT = ['ArrowLeft', 'KeyA'];
const RIGHT = ['ArrowRight', 'KeyD'];
const JUMP = ['Space', 'ArrowUp', 'KeyW'];

export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { l: 0, r: 0, j: 0 };
    this.pointers = new Map();   // pointerId -> 'l' | 'r' | 'j'
    this.emotes = [];            // emotes pressed since the last takeEmotes() (indices into EMOTES)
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
  }

  attach() {
    this._clearAll();
    window.addEventListener('keydown', this._down);
    window.addEventListener('keyup', this._up);
    window.addEventListener('blur', this._blur);

    this.emotes.length = 0;
    this.eBar = document.getElementById('emote-bar');
    if (this.eBar) this.eBar.addEventListener('pointerdown', this._ePress);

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
  }

  _key(e, down) {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (down && !e.repeat && tag !== 'SELECT') {
      const k = EMOTE_KEYS.indexOf(e.code);
      if (k >= 0) this.emotes.push(k);
    }
    if ([...LEFT, ...RIGHT, ...JUMP].includes(e.code)) e.preventDefault();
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
    this.touch = { l: held.has('l') ? 1 : 0, r: held.has('r') ? 1 : 0, j: held.has('j') ? 1 : 0 };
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

  // { l, r, j } each 0 or 1
  read() {
    const has = (list) => (list.some((c) => this.keys.has(c)) ? 1 : 0);
    return {
      l: has(LEFT) || this.touch.l,
      r: has(RIGHT) || this.touch.r,
      j: has(JUMP) || this.touch.j,
    };
  }
}