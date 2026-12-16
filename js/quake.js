// EARTHQUAKE (shaking only) and BLACKOUT (darkness only) modes. Host only; the numbers travel in snapshots, the client just draws them. No DOM code.
// Earthquake: calm -> tremor -> calm. Blackout: calm -> darken -> hold -> calm (fades back in).
// `shake` and `dark` are both 0..1.

import { QUAKE } from './config.js';

const rand = (a, b) => a + Math.random() * (b - a);
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export class Quake {
  constructor() { this.reset(); }

  reset() {
    this.shake = 0;
    this.dark = 0;
    this._state = 'calm';
    this._t = 0;                       // seconds spent in the current state
    this._wait = QUAKE.FIRST_AT;       // calm time left
    this._tremor = 0;                  // tremor length
    this._hold = 0;
  }

  update(dt, kind) {
    this._t += dt;
    switch (this._state) {
      case 'calm':
        this.shake = Math.max(0, this.shake - dt * 2);
        this.dark = Math.max(0, this.dark - dt / QUAKE.FADE_IN);
        this._wait -= dt;
        if (this._wait > 0) break;
        if (kind === 'dark') { this._hold = rand(QUAKE.HOLD[0], QUAKE.HOLD[1]); this._set('darken'); }
        else { this._tremor = rand(QUAKE.TREMOR[0], QUAKE.TREMOR[1]); this._set('tremor'); }
        break;
      case 'tremor': {
        const ramp = clamp01(this._t / 0.6);
        this.shake = ramp * (0.75 + 0.25 * Math.sin(this._t * 3.1));
        if (this._t >= this._tremor) this._set('calm', rand(QUAKE.GAP[0], QUAKE.GAP[1]));
        break;
      }
      case 'darken':
        this.dark = clamp01(this._t / QUAKE.FADE_OUT) * QUAKE.DARK_MAX;
        if (this._t >= QUAKE.FADE_OUT) this._set('hold');
        break;
      case 'hold':
        this.dark = QUAKE.DARK_MAX;
        if (this._t >= this._hold) this._set('calm', rand(QUAKE.GAP[0], QUAKE.GAP[1]));
        break;
      default: break;
    }
  }

  _set(state, wait = 0) {
    this._state = state;
    this._t = 0;
    if (state === 'calm') this._wait = wait;
  }
}
