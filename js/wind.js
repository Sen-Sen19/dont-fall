// Wind events. Host only; the current wind travels in snapshots. No DOM code.
// Kinds: 0 = calm, 1 = gentle breeze, 2 = strong wind, 3 = gust. Strong wind and gusts warn first.

import { WIND } from './config.js';

const rand = (a, b) => a + Math.random() * (b - a);

export class Wind {
  constructor() { this.reset(); }

  reset() {
    this.kind = 0;
    this.dir = 1;
    this.speed = 0;      // signed px/s, what physics uses
    this.warn = 0;       // seconds of warning left (0 = none)
    this._target = 0;
    this._left = 0;
    this._next = WIND.FIRST_AT;
    this._pending = null;
  }

  // `blocked` = another event is running: wait, so two events never overlap.
  update(dt, elapsed, blocked = false) {
    if (this._pending) {                         // warning before a strong wind / gust
      this.warn -= dt;
      if (this.warn <= 0) this._begin(this._pending);
      return this._ease(dt);
    }
    if (this.kind === 0) {
      if (elapsed >= this._next) {
        if (blocked) this._next = elapsed + 1; else this._schedule();
      }
    } else {
      this._left -= dt;
      if (this._left <= 0) {
        this.kind = 0;
        this._target = 0;
        this._next = elapsed + rand(WIND.GAP[0], WIND.GAP[1]);
      }
    }
    return this._ease(dt);
  }

  _schedule() {
    const total = WIND.KINDS.reduce((s, k) => s + k.weight, 0);
    let r = Math.random() * total;
    let idx = 0;
    for (let i = 0; i < WIND.KINDS.length; i++) { r -= WIND.KINDS[i].weight; if (r <= 0) { idx = i; break; } }
    this.dir = Math.random() < 0.5 ? -1 : 1;
    const def = WIND.KINDS[idx];
    if (def.warn > 0) { this._pending = idx; this.warn = def.warn; } else this._begin(idx);
  }

  _begin(idx) {
    const def = WIND.KINDS[idx];
    this._pending = null;
    this.warn = 0;
    this.kind = idx + 1;
    this._left = rand(def.dur[0], def.dur[1]);
    this._target = def.speed * this.dir;
  }

  // Wind speed eases toward its target: gusts hit fast, the rest builds up gently.
  _ease(dt) {
    const rate = this.kind === 3 ? 2400 : 160;
    const d = this._target - this.speed;
    this.speed += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
    if (this.kind === 0 && Math.abs(this.speed) < 0.5) this.speed = 0;
  }

  // True while wind is announced, blowing or still dying down (events wait for it).
  get busy() { return this.kind !== 0 || this._pending != null || Math.abs(this.speed) > 1; }

  // For snapshots: warning kind (0 none, 2 strong, 3 gust) while a warning runs.
  get warnKind() { return this._pending == null ? 0 : this._pending + 1; }
}