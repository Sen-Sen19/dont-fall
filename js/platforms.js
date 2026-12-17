// Platform creation, motion and decay. Host only (clients only read the results). No DOM code.
//
// Kinds: NORMAL, START (the ground), SMALL, MOVING (slides sideways), SLIPPERY, FRAGILE (drops after a touch).

import { WORLD, GAME, STAGE, PLATFORM_KIND as K, PICKUP } from './config.js';

let nextId = 1;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const X_MIN = 30;
const X_MAX = WORLD.w - 30;
const FRAGILE_SECONDS = 1.5;  // time from first touch until it drops
const FALL_ACCEL = 2800;      // faster than gravity, so riders are left behind

// The ground and every rest platform: full width, so nobody can be dragged off its sides.
export function createGround(y) {
  return base(0, y, WORLD.w, GAME.START_PLATFORM.h, K.START);
}

function base(x, y, w, h, kind) {
  return { id: nextId++, x, y, w, h, kind, timer: null, age: 0, vx: 0, vy: 0, fall: false, ox: x, amp: 0, period: 1, phase: 0 };
}

// Horizontal gap (edge to edge) a normal jump can still cross, given how much higher (dy < 0) the target is.
// Steps are tall now (~92-114 px of a ~129 px jump), so the sideways gap shrinks the higher the step is.
function reachGap(dy) {
  if (dy < 0) return clamp(140 + dy * 0.9, 34, 80);
  return clamp(100 + dy * 0.3, 40, 130);
}

function overlaps(c, platforms, pad = 14) {
  return platforms.some((q) =>
    c.x < q.x + q.w + pad && c.x + c.w > q.x - pad &&
    c.y < q.y + q.h + 34 && c.y + c.h > q.y - 34);
}

function pickKind(width) {
  const r = Math.random();
  if (r < 0.34) return K.NORMAL;
  if (r < 0.52) return K.SMALL;
  if (r < 0.70 && width >= 110) return K.MOVING;
  if (r < 0.85) return K.SLIPPERY;
  return K.FRAGILE;
}

function makeSpecial(p) {
  if (p.kind === K.MOVING) {
    p.amp = Math.min(70, Math.max(30, Math.min(p.x - X_MIN, X_MAX - (p.x + p.w)) - 4));
    p.period = rand(4, 6);
    p.phase = rand(0, Math.PI * 2);
    p.ox = p.x;
  }
  return p;
}

// Builds one stage on top of `ground` (a full-width platform): TIERS steps up, then a full-width rest platform.
// Every tier has one safe (normal, wide) platform; the others mix the special kinds.
// A few small "rescue ledges" hang lower, off the sides, for swinging teammates.
// Returns { platforms (new ones, rest platform last of the tiers), rest, restY }.
export function generateStage(stage, ground) {
  const r = Math.max(0, stage - 1);
  const gentle = stage === 1;                       // stage 1 teaches hanging and climbing: easy, wide, no tricks
  const tiers = gentle ? STAGE.GENTLE_TIERS : STAGE.TIERS;
  const extraChance = gentle ? 0 : STAGE.EXTRA_CHANCE;
  const step = gentle ? STAGE.GENTLE_STEP : STAGE.TIER_STEP;
  const wScale = gentle ? 1.15 : 1 - Math.min(r, 8) * 0.04;
  const made = [];
  const all = () => [ground, ...made];
  let prevTier = [ground];
  let prevSafe = ground;   // the solid platform of the tier below: there is always a solid path up
  let y = ground.y;

  for (let tier = 1; tier <= tiers; tier++) {
    y -= Math.round(rand(step[0], step[1]));
    // Always 1 safe platform. The 2nd one (a special kind) only appears with EXTRA_CHANCE.
    const count = Math.random() < extraChance ? 2 : 1;
    const row = [];
    for (let k = 0; k < count; k++) {
      for (let attempt = 0; attempt < 40; attempt++) {
        const safe = k === 0;
        // The safe platform always hangs off the previous SAFE platform (never a moving or fragile one).
        const parent = safe ? prevSafe : prevTier[Math.floor(Math.random() * prevTier.length)];
        const w = Math.round((safe ? rand(170, 250) : rand(80, 150)) * wScale);
        const kind = safe ? K.NORMAL : pickKind(w);
        const dy = y - parent.y;
        let x;
        if (parent.w > 900) x = rand(X_MIN, X_MAX - w);              // above the full-width ground
        else {
          // Always beside the parent with a real gap (never stacked right above it), so you cannot just
          // jump straight up through the platforms. You have to jump across AND up.
          const gap = rand(14, gentle ? Math.min(46, reachGap(dy)) : reachGap(dy));
          let side = Math.random() < 0.5 ? -1 : 1;
          const xr = parent.x + parent.w + gap;                      // to the right
          const xl = parent.x - gap - w;                             // to the left
          if (side > 0 && xr + w > X_MAX) side = -1;                 // no room on that side: use the other
          else if (side < 0 && xl < X_MIN) side = 1;
          x = side > 0 ? xr : xl;
        }
        x = Math.round(clamp(x, X_MIN, X_MAX - w));
        const c = { x, y: Math.round(y + rand(-3, 3)), w, h: GAME.PLATFORM_H };   // small wobble: a step is never more than ~111px
        if (overlaps(c, all()) || overlaps(c, row)) continue;
        const made1 = makeSpecial(base(c.x, c.y, c.w, c.h, kind === K.NORMAL && w < 100 ? K.SMALL : kind));
        if (safe) made1.safe = true;
        row.push(made1);
        break;
      }
    }
    const hasSafe = row.length > 0 && row[0].safe;
    if (!hasSafe) {   // fall back: a plain wide platform above the middle of the previous safe platform
      const parent = prevSafe;
      const w = Math.round(190 * wScale);
      // beside the previous safe platform with a modest gap (never stacked above it)
      let x = WORLD.w / 2 - w / 2;
      if (parent.w <= 900) {
        const gap = 40;
        x = parent.x + parent.w + gap + w <= X_MAX ? parent.x + parent.w + gap : parent.x - gap - w;
      }
      x = Math.round(clamp(x, X_MIN, X_MAX - w));
      const fb = base(x, Math.round(y), w, GAME.PLATFORM_H, K.NORMAL);
      fb.safe = true;
      row.length = 0;   // drop extras: they might overlap the fallback
      row.push(fb);
    }
    made.push(...row);
    prevTier = row;
    prevSafe = row[0];
  }

  // Coins: some platforms of the climb carry one (risky platforms more often). Only { pid, dx } here: the match owns the coins.
  const coins = [];
  for (const p of made) {
    const chance = PICKUP.CHANCE + (p.kind === K.NORMAL ? 0 : PICKUP.RISKY_BONUS);
    if (Math.random() < chance) coins.push({ pid: p.id, dx: Math.round(p.w * (0.5 + rand(-0.18, 0.18))) });
  }
  coins.sort(() => Math.random() - 0.5);
  coins.length = Math.min(coins.length, PICKUP.MAX_PER_STAGE);

  const restY = Math.round(y - rand(70, 80));
  const rest = createGround(restY);

  // Lower rescue ledges: small, hanging off the side of a main platform.
  const mains = made.filter((p) => p.kind !== K.MOVING);
  for (let n = 0; n < STAGE.RESCUE_LEDGES && mains.length; n++) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const parent = mains[Math.floor(Math.random() * mains.length)];
      const side = Math.random() < 0.5 ? -1 : 1;
      const w = Math.round(rand(70, 100));
      const gap = rand(34, 64);
      const x = Math.round(side > 0 ? parent.x + parent.w + gap : parent.x - gap - w);
      const c = { x, y: Math.round(parent.y + rand(58, 88)), w, h: GAME.PLATFORM_H };
      if (c.x < X_MIN || c.x + c.w > X_MAX || c.y > ground.y - 60) continue;
      if (overlaps(c, all())) continue;
      made.push(base(c.x, c.y, c.w, c.h, K.SMALL));
      break;
    }
  }
  made.push(rest);
  return { platforms: made, rest, restY, coins };
}

// The rescue pickup's ledge: a small crumbling platform off the side of a main one, between minY and maxY.
export function createRescueLedge(platforms, minY, maxY, w) {
  const parents = platforms.filter((p) => p.w < 900 && !p.fall && !p.locked && p.kind !== K.MOVING && p.y >= minY && p.y <= maxY)
    .sort(() => Math.random() - 0.5);
  for (const parent of parents) {
    for (const side of Math.random() < 0.5 ? [-1, 1] : [1, -1]) {
      for (const gap of [75, 60, 45]) {
        const x = Math.round(side > 0 ? parent.x + parent.w + gap : parent.x - gap - w);
        const c = { x, y: parent.y + 20, w, h: GAME.PLATFORM_H };
        if (x < X_MIN || x + w > X_MAX || overlaps(c, platforms)) continue;
        return base(c.x, c.y, w, c.h, K.FRAGILE);
      }
    }
  }
  return null;
}

// A small temporary magnet pad for the practice time before a magnet stage (it drops away at GO).
export function createDemoPad(x, y, w, mg) {
  const p = base(x, y, w, GAME.PLATFORM_H, K.SMALL);
  p.mg = mg; p.demo = true;
  return p;
}

// Moving platforms follow a sine. Sets x and the velocity riders are carried by.
export function updatePlatformMotion(platforms, time) {
  for (const p of platforms) {
    if (p.kind !== K.MOVING || p.fall) continue;
    const w = (Math.PI * 2) / p.period;
    p.x = p.ox + p.amp * Math.sin(w * time + p.phase);
    p.vx = p.amp * w * Math.cos(w * time + p.phase);
  }
}

// Fragile platforms start their timer when someone first stands on them, then shake and drop.
// Returns the platforms that still exist.
export function updatePlatforms(platforms, standingBodies, dt, decayOn) {
  if (decayOn) {
    for (const b of standingBodies) {
      if (b.standingOn == null) continue;
      const p = platforms.find((q) => q.id === b.standingOn);
      if (p && p.kind === K.FRAGILE && p.timer === null) p.timer = FRAGILE_SECONDS;
    }
  }
  for (const p of platforms) {
    p.age += dt;
    if (p.kind === K.FRAGILE && p.timer !== null && decayOn) {
      p.timer -= dt;
      if (p.timer <= 0) p.fall = true;
    }
    if (p.fall) {
      p.vy += FALL_ACCEL * dt;
      p.y += p.vy * dt;
    }
  }
  return platforms.filter((p) => !p.fall || p.vy < 1800);
}

// Slippery ground changes how a player accelerates on it.
export function platformEnv(env, platform) {
  if (platform && platform.kind === K.SLIPPERY) return { ...env, groundAccel: 900, groundDecel: 380 };
  return env;
}
