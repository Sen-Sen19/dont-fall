// Vertical camera: follows the team upward through the tall climb. Client only (each player's own screen).
// `top` is the world y shown at the top of the screen. It never goes below the first ground.

import { WORLD, CAMERA } from './config.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Camera {
  constructor() { this.top = 0; this.ready = false; }

  reset() { this.ready = false; this.top = 0; }

  update(view, localId, dt) {
    const living = view.players.filter((p) => p.alive);
    const set = living.length ? living : view.players.filter((p) => !p.gone);
    let target = this.top;
    if (set.length) {
      let hi = Infinity; let lo = -Infinity;
      for (const p of set) { hi = Math.min(hi, p.y); lo = Math.max(lo, p.y + p.h); }
      // The whole team fits: keep it a bit LOW on the screen, so there is more room to see the climb ahead.
      // Otherwise keep the front-runner near the top (you must see what is ahead).
      target = lo - hi <= CAMERA.TEAM_SPAN ? (hi + lo) / 2 - WORLD.h * CAMERA.ANCHOR : hi - CAMERA.TOP_MARGIN;
    }
    // Stage cleared (rest) and the next stage's countdown (intro): scroll up so the platform you stand on
    // is near the bottom. The whole new climb is then above you, not hidden off screen.
    const st = view.stage;
    if (st && set.length) {
      const standY = view.phase === 'rest' ? st.restY : (view.phase === 'intro' ? st.groundY : null);
      if (standY != null) target = standY - WORLD.h * CAMERA.REST_ANCHOR;
    }
    target = Math.min(target, 0);
    if (!this.ready) { this.top = target; this.ready = true; }
    else this.top += (target - this.top) * (1 - Math.exp(-CAMERA.RATE * dt));

    // Your own character must always stay on screen, whatever the team does.
    const me = view.players.find((p) => p.id === localId);
    if (me && !me.gone) {
      const m = CAMERA.LOCAL_MARGIN;
      this.top = clamp(this.top, me.y + me.h + m - WORLD.h, me.y - m);
    }
    return this.top;
  }
}
