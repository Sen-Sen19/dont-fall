// Bot brain. Runs on the host only. A bot makes keys (left / right / jump),
// exactly like a human, and uses the same physics. It does NOT cheat.
// Each bot gets a "skill" so some are a bit sloppy.

import { PSTATE, PLATFORM_KIND as K } from './config.js';
import { strengthFor } from './chain.js';

const NONE = Object.freeze({ l: 0, r: 0, j: 0 });

export function createBotBrain() {
  return {
    skill: 0.72 + Math.random() * 0.26,
    clock: 0,
    nextThink: Math.random() * 0.3,
    targetId: null,
    home: null,
    slack: 0,
    freezeUntil: 0,
  };
}

// How far (px) a jump can travel sideways while landing `rise` px higher (negative = lower).
// Returns -1 if the jump is too weak to get up there.
function jumpReach(env, rise, dirSign) {
  const v = env.jump;
  const g = env.gravity;
  const apex = (v * v) / (2 * g);
  if (rise > apex - 12) return -1;
  const t = (v + Math.sqrt(Math.max(0, v * v - 2 * g * rise))) / g;
  const speedFactor = env.groundAccel < 1500 ? 0.55 : 0.8; // icy ground: slower start
  const speed = env.maxSpeed * speedFactor + env.wind * dirSign;
  return Math.max(0, speed) * t;
}

function chooseTarget(bot, cur, ctx) {
  const { env, platforms } = ctx;
  const brain = bot.brain;
  const cx = bot.x + bot.w / 2;
  const ranked = [];

  for (const q of platforms) {
    if (cur && q.id === cur.id) continue;
    if (q.fall || (q.timer !== null && q.timer < 0.6)) continue;      // about to drop
    if (q.y > ctx.hazardY - 30) continue;                              // already in the liquid
    const dir = q.x + q.w / 2 >= cx ? 1 : -1;
    const gap = Math.max(0, dir > 0 ? q.x - (cur.x + cur.w) : cur.x - (q.x + q.w));
    const rise = cur.y - q.y;
    if (rise < -10) continue;                                          // only go up or sideways
    const reach = jumpReach(env, rise, dir);
    const reachable = reach >= 0 && gap <= reach * 0.8 + bot.w * 0.4;
    let score = gap + Math.max(0, 70 - rise) * 0.5 - Math.min(rise, 110) * 0.8;
    if (!reachable) score += 500;
    if (q.kind === K.FRAGILE) score += 90;
    else if (q.kind === K.SLIPPERY) score += 45;
    else if (q.kind === K.MOVING) score += 25;
    score += Math.random() * 70 * (1.15 - brain.skill);
    ranked.push({ q, score });
  }
  if (!ranked.length) return null;
  ranked.sort((x, y) => x.score - y.score);
  const mistake = ranked.length > 1 && Math.random() < (1 - brain.skill) * 0.5;
  return (mistake ? ranked[1] : ranked[0]).q.id;
}

function chooseLanding(bot, ctx) {
  const { env, platforms } = ctx;
  const cx = bot.x + bot.w / 2;
  const bottom = bot.y + bot.h;
  let best = null;
  let bestScore = Infinity;
  for (const q of platforms) {
    if (q.timer !== null && q.timer < 1) continue;
    const d = q.y - bottom;
    if (d < 0) continue; // above us
    const t = (-bot.vy + Math.sqrt(bot.vy * bot.vy + 2 * env.gravity * d)) / env.gravity;
    const dx = Math.max(0, Math.abs(q.x + q.w / 2 - cx) - q.w / 2);
    if (dx > env.maxSpeed * 0.8 * t + 6) continue;
    const score = dx + (q.timer === null ? 0 : 40) + d * 0.02;   // the nearest platform below wins a tie (usually the one we are about to land on)
    if (score < bestScore) { bestScore = score; best = q; }
  }
  return best ? best.id : null;
}

// Would a jump right now, running toward `dir`, land on `target`? (simple projectile, same numbers as physics)
function landsOn(bot, target, dir, env, s) {
  let x = bot.x + bot.w / 2;
  let y = bot.y + bot.h;
  let vx = bot.vx;
  let vy = -env.jump * Math.sqrt(s);
  const top = env.maxSpeed * s * dir;
  const dt = 1 / 60;
  for (let t = 0; t < 100; t++) {
    vx += Math.sign(top - vx) * Math.min(Math.abs(top - vx), env.airAccel * (0.5 + 0.5 * s) * dt);
    const py = y;
    vy += env.gravity * dt;
    x += vx * dt;
    y += vy * dt;
    if (vy > 0 && py <= target.y + 1 && y >= target.y) return x > target.x + 5 && x < target.x + target.w - 5;
  }
  return false;
}

function think(bot, cur, ctx) {
  const brain = bot.brain;
  if (brain.targetId != null && !ctx.platforms.some((p) => p.id === brain.targetId)) {
    brain.targetId = null;
  }
  if (cur) {
    if (brain.targetId === cur.id) brain.targetId = null; // arrived
    if (brain.targetId != null) {
      // A stale target (we got up here some other way and it is now far below us): forget it, or we would walk in place forever.
      const old = ctx.platforms.find((p) => p.id === brain.targetId);
      if (old && cur.y - old.y < -10) brain.targetId = null;
    }
    // Always keep climbing toward the rest platform (rescue behaviour is handled in botInput).
    const urgent = true;
    if (urgent && brain.targetId == null) {
      brain.targetId = chooseTarget(bot, cur, ctx);
      brain.slack = (Math.random() - 0.5) * 16 * (1.3 - brain.skill);
      if (Math.random() < (1 - brain.skill) * 0.12) brain.freezeUntil = brain.clock + 0.35;
    }
    if (brain.targetId == null && cur.w > 90) {
      if (!brain.home || brain.home.pid !== cur.id || Math.random() < 0.12) {
        brain.home = { pid: cur.id, x: cur.x + 40 + Math.random() * (cur.w - 80) };
      }
    }
  } else if (brain.targetId == null) {
    brain.targetId = chooseLanding(bot, ctx);
  }
}

// Hanging on the chain: keep climbing with jump taps, and swing toward the nearest platform.
function hangingInput(bot, ctx) {
  const brain = bot.brain;
  const out = { l: 0, r: 0, j: 0 };
  const cx = bot.x + bot.w / 2;
  let best = null;
  let bestD = Infinity;
  for (const q of ctx.platforms) {
    if (q.fall || q.y > ctx.hazardY - 20) continue;
    const dx = Math.max(0, Math.abs(q.x + q.w / 2 - cx) - q.w / 2);
    const dy = Math.abs(q.y - (bot.y + bot.h));
    const d = dx + dy * 0.6;
    if (d < bestD) { bestD = d; best = q; }
  }
  let high = false;   // already level with (or above) the platform we are swinging to: stop climbing
  if (best) {
    const tcx = best.x + best.w / 2;
    if (Math.abs(tcx - cx) > best.w * 0.3) { if (tcx < cx) out.l = 1; else out.r = 1; }
    high = bot.y + bot.h <= best.y + 6;
  }
  // Tap jump (a fresh press every ~0.3 s; sloppier bots tap a little slower).
  // Once we are high enough, do NOT keep climbing: otherwise the bot hovers above the platform forever
  // (the chain keeps it "supported") and the stage can never be cleared.
  const period = 0.28 + (1 - brain.skill) * 0.3;
  out.j = !high && (brain.clock % period) < period * 0.4 ? 1 : 0;
  return out;
}

export function botInput(bot, ctx, dt) {
  if (ctx.phase !== 'active') return NONE;
  const brain = bot.brain;
  const env = ctx.env;
  brain.clock += dt;
  // Only act like a hanging player when someone really holds us from above; mid-jump with a taut chain is just a jump.
  if ((bot.state === PSTATE.HANGING || bot.state === PSTATE.RECOVERING) && ctx.neighbors
      && ctx.neighbors(bot).some((o) => o.onGround || o.y < bot.y - 25)) return hangingInput(bot, ctx);

  const cur = bot.standingOn != null
    ? ctx.platforms.find((p) => p.id === bot.standingOn) || null
    : null;

  if (brain.clock >= brain.nextThink) {
    brain.nextThink = brain.clock + 0.1 + Math.random() * 0.2 + (1 - brain.skill) * 0.3;
    think(bot, cur, ctx);
  }
  if (brain.clock < brain.freezeUntil) return NONE;

  const target = brain.targetId != null
    ? ctx.platforms.find((p) => p.id === brain.targetId)
    : null;
  const cx = bot.x + bot.w / 2;
  const out = { l: 0, r: 0, j: 0 };
  const setDir = (d) => { if (d < 0) out.l = 1; else if (d > 0) out.r = 1; };

  // A teammate is hanging off our platform: walk away from the edge they hang over (that pulls them up).
  if (cur && ctx.neighbors) {
    const hanger = ctx.neighbors(bot).find((o) => o.alive && (o.state === PSTATE.HANGING || o.state === PSTATE.RECOVERING) && o.y > bot.y + 10);
    if (hanger) {
      const away = hanger.x + hanger.w / 2 > cx ? -1 : 1;
      const farEdge = away < 0 ? cur.x : cur.x + cur.w;
      if (Math.abs(farEdge - cx) > 36) setDir(away);
      return out;
    }
  }

  if (cur && target) {
    const tcx = target.x + target.w / 2;
    const rise = cur.y - target.y;
    const under = cx > target.x + 6 && cx < target.x + target.w - 6;
    if (rise > 10 && under) {                 // right under it: jump straight up through it
      out.j = 1;
      return out;
    }
    const dir = tcx >= cx ? 1 : -1;
    const gap = dir > 0 ? target.x - (cur.x + cur.w) : cur.x - (target.x + target.w);
    if (gap <= -10) {                         // overlaps: slide under it first
      setDir(tcx - cx);
    } else {                                  // walk toward it and jump when the jump would land
      setDir(dir);
      const s = strengthFor(bot.load || 0);
      if (landsOn(bot, target, dir, env, s)) out.j = 1;
      else {                                  // never walk off the edge without jumping
        const edge = dir > 0 ? cur.x + cur.w : cur.x;
        const toEdge = dir > 0 ? edge - (bot.x + bot.w) : bot.x - edge;
        if (toEdge < 2 && Math.abs(bot.vx) < 20) { out.l = 0; out.r = 0; }
      }
    }
    return out;
  }

  if (!cur && target) {
    // In the air: steer toward the target and slow down when above it.
    const tcx = target.x + target.w / 2;
    const dxc = tcx - cx;
    const above = cx > target.x + 6 && cx < target.x + target.w - 6;
    if (above) {
      const stop = (bot.vx * Math.abs(bot.vx)) / (2 * env.airDecel);
      const aim = dxc - stop;
      if (Math.abs(aim) > 8) setDir(aim);
    } else {
      setDir(dxc);
    }
    return out;
  }

  if (cur) {
    // Safe on a platform: stand near a "home" spot and never slide off the edge.
    const homeX = brain.home && brain.home.pid === cur.id ? brain.home.x : cur.x + cur.w / 2;
    const err = homeX - cx;
    const stop = (bot.vx * Math.abs(bot.vx)) / (2 * env.groundDecel);
    let dir = Math.abs(err) > 16 ? Math.sign(err) : 0;
    if (dir !== 0 && Math.sign(bot.vx) === dir && Math.abs(stop) > Math.abs(err)) dir = -dir;

    if (dir === 0 && env.wind !== 0) {
      // Wind drifts us. Tap against it now and then to stay in place.
      const duty = (Math.abs(env.wind) * env.windGround) / env.maxSpeed;
      const phase = (brain.clock % 0.25) / 0.25;
      if (phase < duty) dir = -Math.sign(env.wind);
    }
    const predicted = cx + stop;
    if (predicted < cur.x + 14) dir = 1;
    else if (predicted > cur.x + cur.w - 14) dir = -1;
    setDir(dir);
  }
  return out;
}
