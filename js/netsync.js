// Game sync between host and clients. No DOM code in here.
//
// HOST  -> encodeSnapshot(match) -> sent ~20 times per second (the HOST owns all the physics)
// CLIENT-> ClientSim.push(snapshot) -> view(now) gives what to draw
//
// What travels: players (incl. dead state and reason), links (tension only, the shape is drawn on each
// client), hazard, wind, stage info, platforms. The chain, weights and states are NEVER simulated on clients.
// Platforms that never move are sent only when the set changes (plus once a second as a safety net);
// moving / fragile / falling platforms are sent every snapshot. Locked platforms (a stage that has not
// started yet) are not sent at all, so they pop in on every screen the moment the countdown ends.
//
// Ghosts (fallen players let go after a cleared stage) are flagged in the player list. Coins travel as
// [id, platform id, offset]: each client puts them on its own copy of the platform, so they ride moving platforms smoothly.
//
// The client does three things to feel smooth:
//   * other players are drawn ~100 ms in the past, blended between snapshots
//   * your OWN character is predicted locally ONLY while no chain is pulling on you ("free"),
//     otherwise it follows the host's state; a short offset smooths the hand-over between the two
//   * the hazard and platforms are advanced between snapshots using their speed

import { BRACE, GAME, MSG, PLAYER_SIZE, PSTATE, PLATFORM_KIND as K, PICKUP } from './config.js';
import { MODES, TWISTS, envFor } from './modes.js';
import { applyMagnets, clearMagnet } from './magnet.js';
import { stepBody, resolveBodyCollisions, stepSpirit, spiritLimits, stickOf, ZERO_INPUT } from './physics.js';
import { platformEnv } from './platforms.js';
import { DEATH_CODES } from './rounds.js';

export const PHASES = ['intro', 'active', 'resolve', 'result', 'over', 'rest'];
const LIVE = new Set([0, 1, 5]);   // phases where players can move (intro, active, rest)

const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const isDynamic = (p) => p.kind === K.MOVING || p.kind === K.FRAGILE || p.fall;

export function encodeSnapshot(match, n) {
  const idx = new Map(match.bodies.map((b, i) => [b.id, i]));
  const snap = {
    type: MSG.SNAPSHOT,
    n,
    ph: PHASES.indexOf(match.phase),
    pl: r2(match.phaseLeft),
    md: MODES.indexOf(match.mode),
    tw: TWISTS.indexOf(match.twist),
    sg: [match.stage, match.groundY, match.restY, match.stagesCleared],
    al: match.aliveBodies().length,
    tt: match.presentBodies().length,
    out: match.outIds.map((id) => idx.get(id)),
    rk: match.ranking.map((id) => idx.get(id)),
    aw: match.awards.map((a) => [a.a, idx.get(a.id), a.v]),   // end-of-match awards: award index, player index, value
    hz: [r1(match.hazard.y), r1(match.hazard.v)],
    rs: match.rescue ? [r1(match.rescue.x), r1(match.rescue.y)] : 0,   // rescue pickup
    wd: [match.wind.kind, Math.round(match.wind.speed), match.wind.warnKind],
    qk: [r2(match.quake.shake), r2(match.quake.dark)],   // earthquake mode: shake + darkness (0..1)
    // links: player index a, player index b, tension x20, stretch x100, current length
    ch: match.links.map((l) => [idx.get(l.a), idx.get(l.b), Math.round(l.T * 20), Math.round(l.ratio * 100), Math.round(l.len)]),
    // players, in roster order: x, y, vx, vy, alive(living), onGround, state, load x20, free, death reason, gone, emote (0 = none), emote seconds left x10,
    // ghost (13), coins picked up (14)
    ps: match.bodies.map((b) => [
      r1(b.x), r1(b.y), Math.round(b.vx), Math.round(b.vy), b.alive ? 1 : 0, b.onGround ? 1 : 0,
      b.state, Math.round(b.load * 20), match._isFree(b) ? 1 : 0, DEATH_CODES.indexOf(b.deadBy), b.left ? 1 : 0,
      b.emoteT > 0 ? b.emote : 0, Math.round(Math.max(0, b.emoteT) * 10),
      b.ghost ? 1 : 0, b.coins,
      b.braced ? 1 : 0, Math.round(b.braceLeft / BRACE.MAX * 100), b.braceRest ? 1 : 0,   // brace (15, 16, 17)
    ]),
    cn: match.visibleCoins().map((c) => [c.id, c.pid, c.dx]),   // coins: id, platform id, offset from the platform's left edge
    pv: match.platVersion,
    // moving / fragile / falling platforms: id, x, y, timer (-1 = not started), falling, vx, vy
    pd: match.visiblePlatforms().filter(isDynamic).map((p) => [
      p.id, r1(p.x), Math.round(p.y), p.timer === null ? -1 : r2(p.timer), p.fall ? 1 : 0, Math.round(p.vx), Math.round(p.vy),
    ]),
  };
  if (match._sentPv !== match.platVersion || n % 60 === 0) {
    match._sentPv = match.platVersion;
    // all platforms: id, x, y, w, h, kind, magnet (0 / +1 pull / -1 push)
    snap.pf = match.visiblePlatforms().map((p) => [p.id, r1(p.x), Math.round(p.y), p.w, p.h, p.kind, p.mg || 0]);
  }
  return snap;
}

export function isValidSnapshot(s, playerCount) {
  return !!s && Array.isArray(s.ps) && s.ps.length === playerCount && Array.isArray(s.ch) && Array.isArray(s.pd)
    && Array.isArray(s.hz) && Array.isArray(s.wd) && Array.isArray(s.sg)
    && Number.isInteger(s.ph) && s.ph >= 0 && s.ph < PHASES.length
    && Number.isInteger(s.md) && s.md >= 0 && s.md < MODES.length;
}

export class ClientSim {
  constructor(roster, localId) {
    this.roster = roster;
    this.localId = localId;
    this.localIndex = roster.findIndex((r) => r.id === localId);
    this.buf = [];          // { t, s } received snapshots
    this.latest = null;
    this.latestAt = 0;
    this.pfFull = [];       // every platform (static data), refreshed when the host sends it
    this.seen = new Map();  // platform id -> when we first saw it (for the pop-in animation)
    this.dyn = new Map();   // dynamic platform id -> latest dynamic entry
    this.pred = null;       // predicted body of the local player (used only while "free")
    this.clockBase = null;  // best-case (arrival time - host time), see push()
    this.hist = [];         // recent predicted positions of the local player, newest last (see _reconcile)
    this.gpred = null;      // predicted body of the local player while they are a ghost
    this.predStage = -1;
    this.off = { x: 0, y: 0 };   // smooths switching between predicted and host-driven drawing
    this._shown = null;
    this._wasFree = null;
    this._viewAt = 0;
  }

  get hasState() { return !!this.latest && this.pfFull.length > 0; }

  push(s, now) {
    if (!isValidSnapshot(s, this.roster.length)) return;
    // Ignore old snapshots that arrive late.
    if (this.latest && s.n <= this.latest.n) return;
    if (s.pf) {
      this.pfFull = s.pf;
      for (const p of s.pf) if (!this.seen.has(p[0])) this.seen.set(p[0], now);
      if (this.seen.size > 200) { const ids = new Set(s.pf.map((p) => p[0])); for (const k of this.seen.keys()) if (!ids.has(k)) this.seen.delete(k); }
    }
    this.dyn = new Map(s.pd.map((d) => [d[0], d]));
    // Stamp the snapshot with the HOST's clock (tick number), shifted onto our clock by the best delay seen lately.
    // Using the arrival time instead made every network hiccup (several snapshots arriving at once, or late)
    // stretch and squash the motion between them, which looks like characters shaking up and down.
    const hostMs = s.n * GAME.STEP * 1000;
    const delta = now - hostMs;
    if (this.clockBase === null || delta < this.clockBase) this.clockBase = delta;
    else this.clockBase += 0.05 * (GAME.STEP * 1000 * 3);   // creep up slowly so the clock can follow a real change
    this.clockBase = Math.min(this.clockBase, delta);
    this.buf.push({ t: hostMs + this.clockBase, s });
    if (this.buf.length > 40) this.buf.shift();
    this.latest = s;
    this.latestAt = now;
    this._reconcile(s);
  }

  _isFree(s) {
    const h = s.ps[this.localIndex];
    return !!h && !!h[4] && h[8] === 1 && LIVE.has(s.ph);
  }

  _reconcile(s) {
    const h = s.ps[this.localIndex];
    if (!h) return;
    const [x, y, vx, vy, alive, ground] = h;
    if (h[13] === 1 && !h[10]) {                      // I am a ghost: predict my own flying, follow the host only when we drift apart
      this.pred = null;
      const err = this.gpred ? Math.hypot(x - this.gpred.x, y - this.gpred.y) : Infinity;
      if (err > 140) this.gpred = { x, y, vx, vy, w: PLAYER_SIZE, h: PLAYER_SIZE };
      else if (err > 40) {
        const k = 0.3;
        this.gpred.x += (x - this.gpred.x) * k; this.gpred.y += (y - this.gpred.y) * k;
        this.gpred.vx += (vx - this.gpred.vx) * k; this.gpred.vy += (vy - this.gpred.vy) * k;
      }
      return;
    }
    this.gpred = null;
    if (!alive) { this.pred = null; return; }

    const copy = () => {
      this.pred = { x, y, vx, vy, w: PLAYER_SIZE, h: PLAYER_SIZE, onGround: !!ground, coyote: ground ? 0.09 : 0, standingOn: null };
      this.predStage = s.sg[0];
      this.hist.length = 0;
    };
    if (!this._isFree(s) || !this.pred || this.predStage !== s.sg[0]) { copy(); return; }

    // A snapshot is always a little OLD (network + host delay), so the host's position is where we WERE a moment ago.
    // Comparing it with where we are NOW makes any fast move (jump, fall, run) look like a big error, and pulling
    // toward it every snapshot made the character shudder up and down. So: the error is the distance to the
    // nearest point of our own recent path. Only a real disagreement (a bump, a platform we did not see) is fixed.
    let err = Math.hypot(x - this.pred.x, y - this.pred.y);
    for (const q of this.hist) { const d = Math.hypot(x - q.x, y - q.y); if (d < err) err = d; }
    if (err > 140) copy();
    else if (err > 40) {
      // Host and prediction disagree (for example a bump): move part of the way.
      const k = 0.3;
      this.pred.x += (x - this.pred.x) * k;
      this.pred.y += (y - this.pred.y) * k;
      this.pred.vx += (vx - this.pred.vx) * k;
      this.pred.vy += (vy - this.pred.vy) * k;
    }
  }

  _platformsNow(now) {
    const el = Math.min(0.15, (now - this.latestAt) / 1000);
    const out = [];
    for (const p of this.pfFull) {
      const d = this.dyn.get(p[0]);
      const seenAt = this.seen.get(p[0]) ?? now;
      const q = {
        id: p[0], x: p[1], y: p[2], w: p[3], h: p[4], kind: p[5], mg: p[6] || 0, timer: null, age: (now - seenAt) / 1000, vx: 0, vy: 0, fall: false,
      };
      if (d) {
        q.x = d[1] + d[5] * el; q.y = d[2] + d[6] * el;
        q.timer = d[3] < 0 ? null : d[3]; q.fall = !!d[4]; q.vx = d[5]; q.vy = d[6];
      }
      out.push(q);
    }
    return out;
  }

  // Run one physics step for the local player (called at 60 Hz). Only while no chain pulls on us.
  update(dt, input, now) {
    const s = this.latest;
    if (s && this.gpred) {                                           // ghost: free flight, nothing to bump into
      const [ax, ay] = stickOf(input || ZERO_INPUT);
      stepSpirit(this.gpred, ax, ay, dt, spiritLimits(s.sg[1], s.sg[2]));
      return;
    }
    if (!s || !this.pred || !this._isFree(s)) return;
    const mode = MODES[s.md];
    const platforms = this._platformsNow(now).filter((p) => !p.fall);
    const under = this.pred.onGround ? platforms.find((p) => p.id === this.pred.standingOn) : null;
    if (under) this.pred.x += under.vx * dt;                       // ride moving platforms
    const env = platformEnv(envFor(mode, s.wd[1], LIVE.has(s.ph), TWISTS[s.tw] || TWISTS[0]), under);
    if (env.magnet) applyMagnets(this.pred, platforms); else clearMagnet(this.pred);
    const me = s.ps[this.localIndex];
    const bracing = me[15] || (input && input.b && this.pred.onGround && !me[17]);
    stepBody(this.pred, bracing ? ZERO_INPUT : input || ZERO_INPUT, env, platforms, dt);

    // Bump into the other living players too, like the host does (we use where they are drawn).
    const others = [];
    const rt = now - GAME.INTERP_DELAY_MS;
    this.roster.forEach((r, i) => {
      if (i === this.localIndex || !s.ps[i][4]) return;
      const st = this._remote(i, rt);
      others.push({ id: r.id, x: st.x, y: st.y, vx: st.vx, vy: st.vy, w: PLAYER_SIZE, h: PLAYER_SIZE, onGround: !!s.ps[i][5], coyote: 0 });
    });
    if (others.length) resolveBodyCollisions([this.pred, ...others]);
    this.pred.x = Math.max(0, Math.min(1280 - PLAYER_SIZE, this.pred.x));
    this.hist.push({ x: this.pred.x, y: this.pred.y });
    if (this.hist.length > 24) this.hist.shift();   // ~0.4 s of path
  }

  _remote(i, rt) {
    const buf = this.buf;
    const n = buf.length;
    const last = buf[n - 1];
    const asState = (p, dx, dy) => ({
      x: p[0] + dx, y: p[1] + dy, vx: p[2], vy: p[3], alive: !!p[4], onGround: !!p[5], state: p[6], load: p[7] / 20, free: p[8],
      deadBy: DEATH_CODES[p[9]] || '', gone: !!p[10], ghost: !!p[13], coins: p[14] || 0,
    });

    if (rt >= last.t) {
      const p = last.s.ps[i];
      const live = LIVE.has(last.s.ph) && !p[10];
      const dt = Math.min(rt - last.t, 120) / 1000;
      return asState(p, live ? p[2] * dt : 0, live ? p[3] * dt : 0);
    }
    if (rt <= buf[0].t) return asState(buf[0].s.ps[i], 0, 0);

    for (let k = n - 1; k >= 1; k--) {
      if (buf[k - 1].t <= rt) {
        const a = buf[k - 1];
        const b = buf[k];
        const pa = a.s.ps[i];
        const pb = b.s.ps[i];
        const u = (rt - a.t) / Math.max(1, b.t - a.t);
        const jump = Math.abs(pb[0] - pa[0]) > 250 || Math.abs(pb[1] - pa[1]) > 250 || a.s.sg[0] !== b.s.sg[0] || pb[10];
        if (jump) return asState(pb, 0, 0);
        const st = asState(pb, 0, 0);
        st.x = pa[0] + (pb[0] - pa[0]) * u;
        st.y = pa[1] + (pb[1] - pa[1]) * u;
        return st;
      }
    }
    return asState(buf[0].s.ps[i], 0, 0);
  }

  // Hazard height drawn between snapshots, from how fast it moved between the last two.
  _hazardNow(now) {
    const n = this.buf.length;
    const last = this.buf[n - 1].s;
    const el = Math.min(0.1, (now - this.latestAt) / 1000);
    let slope = 0;
    if (n >= 2) {
      const prev = this.buf[n - 2].s;
      const dtp = (last.n - prev.n) * GAME.STEP;
      const dy = last.hz[0] - prev.hz[0];
      if (dtp > 0 && prev.sg[0] === last.sg[0] && Math.abs(dy) < 200) slope = dy / dtp;
    }
    return { y: last.hz[0] + slope * el, v: last.hz[1] };
  }

  // Same shape as Match.view(), so the renderer and HUD do not care who is the host.
  view(now) {
    const s = this.latest;
    if (!s) return null;
    const rt = now - GAME.INTERP_DELAY_MS;
    const idOf = (i) => (i >= 0 ? this.roster[i].id : null);
    const dtView = Math.min(0.05, Math.max(0, (now - this._viewAt) / 1000));
    this._viewAt = now;

    const platforms = this._platformsNow(now);
    const players = this.roster.map((r, i) => {
      const isMe = i === this.localIndex;
      const hostSt = this._remote(i, isMe ? now - 30 : rt);
      let st = hostSt;
      if (isMe && hostSt.ghost && this.gpred) {
        st = { ...hostSt, x: this.gpred.x, y: this.gpred.y, vx: this.gpred.vx, vy: this.gpred.vy };   // my own ghost: instant, no waiting for the host
      } else if (isMe && hostSt.alive) {
        const free = this._isFree(s) && !!this.pred;
        const tgt = free ? { ...hostSt, x: this.pred.x, y: this.pred.y, vx: this.pred.vx, vy: this.pred.vy, onGround: this.pred.onGround } : hostSt;
        if (this._shown && this._wasFree !== null && free !== this._wasFree) {
          this.off.x = this._shown.x - tgt.x;
          this.off.y = this._shown.y - tgt.y;
        }
        this._wasFree = free;
        const k = Math.exp(-dtView / 0.09);
        this.off.x *= k; this.off.y *= k;
        st = { ...tgt, x: tgt.x + this.off.x, y: tgt.y + this.off.y };
        this._shown = { x: st.x, y: st.y };
      }
      return {
        id: r.id, name: r.name, colorId: r.colorId, hat: r.hat || '',
        x: st.x, y: st.y, vx: st.vx, vy: st.vy, w: PLAYER_SIZE, h: PLAYER_SIZE,
        alive: !!s.ps[i][4], dead: !s.ps[i][13] && !!DEATH_CODES[s.ps[i][9]] && s.ps[i][9] <= 3, ghost: !!s.ps[i][13], coins: s.ps[i][14] || 0,
        deadBy: DEATH_CODES[s.ps[i][9]] || '', gone: !!s.ps[i][10],
        onGround: st.onGround, state: st.state, load: st.load, free: st.free,
        braced: !!s.ps[i][15], brace: (s.ps[i][16] ?? 100) / 100, braceRest: !!s.ps[i][17],
        emote: s.ps[i][11] || 0, emoteT: (s.ps[i][12] || 0) / 10,
      };
    });

    const platById = new Map(platforms.map((p) => [p.id, p]));
    const coins = [];
    for (const c of s.cn || []) {
      const p = platById.get(c[1]);
      if (p) coins.push({ id: c[0], x: p.x + c[2], y: p.y - PICKUP.LIFT });
    }

    return {
      phase: PHASES[s.ph],
      phaseLeft: Math.max(0, s.pl - Math.min(0.15, (now - this.latestAt) / 1000)),
      stage: { n: s.sg[0], groundY: s.sg[1], restY: s.sg[2] },
      stagesCleared: s.sg[3],
      mode: MODES[s.md],
      twist: TWISTS[s.tw] || TWISTS[0],
      aliveCount: s.al,
      total: s.tt,
      outIds: s.out.map(idOf),
      ranking: s.rk.map(idOf),
      awards: (s.aw || []).map((c) => ({ a: c[0], id: idOf(c[1]), v: c[2] })),
      hazard: this._hazardNow(now),
      wind: { kind: s.wd[0], speed: s.wd[1], warn: s.wd[2] },
      quake: { shake: s.qk ? s.qk[0] : 0, dark: s.qk ? s.qk[1] : 0 },
      links: s.ch.map((c) => ({ a: this.roster[c[0]].id, b: this.roster[c[1]].id, T: c[2] / 20, ratio: c[3] / 100, len: c[4] })),
      players,
      platforms,
      coins,
      rescue: s.rs ? { x: s.rs[0], y: s.rs[1] } : null,
    };
  }
}