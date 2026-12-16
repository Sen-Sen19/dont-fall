// Random events (ice, low gravity, heavy gravity, speed boost). Host only; the current event
// travels in snapshots. No DOM code. Works like wind.js: idle -> warning -> event -> idle.
// Kind numbers: 0 = none, 1.. = index in EVENTS.KINDS + 1.

import { EVENTS } from './config.js';

const rand = (a, b) => a + Math.random() * (b - a);

export class Events {
  constructor() { this.exclude = []; this.reset(); }   // exclude: event ids that must not run (set per stage, survives reset)

  reset() {
    this.kind = 0;        // event running now (0 = none)
    this.warn = 0;        // seconds of warning left
    this._pending = 0;    // event announced but not started yet
    this._left = 0;
    this._next = EVENTS.FIRST_AT;
  }

  // True while an event is announced or running (wind waits for it to finish).
  get busy() { return this.kind !== 0 || this._pending !== 0; }

  // For snapshots: the announced event while its warning runs, else 0.
  get warnKind() { return this._pending; }

  update(dt, elapsed, blocked) {
    if (this._pending) {
      this.warn -= dt;
      if (this.warn <= 0) this._begin(this._pending);
      return;
    }
    if (this.kind === 0) {
      if (elapsed < this._next) return;
      if (blocked) { this._next = elapsed + 1; return; }   // wind is busy: try again in a second
      this._schedule();
      return;
    }
    this._left -= dt;
    if (this._left <= 0) {
      this.kind = 0;
      this._next = elapsed + rand(EVENTS.GAP[0], EVENTS.GAP[1]);
    }
  }

  _schedule() {
    const allowed = EVENTS.KINDS.map((k, i) => i).filter((i) => !this.exclude.includes(EVENTS.KINDS[i].id));
    const total = allowed.reduce((s, i) => s + EVENTS.KINDS[i].weight, 0);
    let r = Math.random() * total;
    let idx = allowed[0];
    for (const i of allowed) { r -= EVENTS.KINDS[i].weight; if (r <= 0) { idx = i; break; } }
    this._pending = idx + 1;
    this.warn = EVENTS.WARN;
  }

  _begin(kind) {
    const def = EVENTS.KINDS[kind - 1];
    this._pending = 0;
    this.warn = 0;
    this.kind = kind;
    this._left = rand(def.dur[0], def.dur[1]);
  }
}