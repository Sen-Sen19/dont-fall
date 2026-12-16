// MAGNET twist: a few platforms are magnets. BLUE ones pull players toward them, RED ones push players away.
// Shared by the host (real physics) and the client (prediction of its own player). No DOM code.
// A platform's `mg` is 0 (normal), +1 (pull, blue) or -1 (push, red).

export const MAGNET = {
  RADIUS: 220,     // px from the platform's edge where the field fades to nothing
  SPEED: 110,      // sideways push/pull speed at full strength (like a local wind, px/s)
  ACCEL_Y: 600,    // up/down force at full strength, only on players who are in the air (px/s^2)
  PUSH_SCALE: 0.35, // red (push) magnets are much weaker than blue (pull), so you can still walk up to them
  PUSH_RADIUS: 150, // ... and their field is shorter
  MIN: 2,          // magnets per stage at the start ...
  MAX: 4,          // ... growing to this later
  SEPARATION: 260, // min distance (px) between a blue and a red platform (more than the blue field)
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Sets b.mx / b.my (read by physics.js stepBody) from every magnet platform in range.
export function applyMagnets(b, platforms) {
  let mx = 0; let my = 0;
  const cx = b.x + b.w / 2; const cy = b.y + b.h / 2;
  for (const p of platforms) {
    if (!p.mg || p.fall) continue;
    // distance to the platform's body (not its centre), so wide platforms have a wide field
    const nx = clamp(cx, p.x, p.x + p.w); const ny = clamp(cy, p.y, p.y + p.h);
    const d = Math.hypot(nx - cx, ny - cy);
    const R = fieldRadius(p);
    if (d >= R) continue;
    let f = 1 - d / R;
    f = f * f * (3 - 2 * f);
    if (p.mg < 0) f *= MAGNET.PUSH_SCALE;
    // direction toward the middle of the platform (soft near the middle so you do not jitter on it)
    const dx = p.x + p.w / 2 - cx; const dy = p.y + p.h / 2 - cy;
    const dc = Math.max(50, Math.hypot(dx, dy));
    mx += p.mg * (dx / dc) * MAGNET.SPEED * f;
    if (!b.onGround) {
      const v = p.mg * (dy / dc) * MAGNET.ACCEL_Y * f;
      my += Math.min(0, v);   // magnets only ever lift: they never drag you down, so jumps keep full height
    }
  }
  b.mx = mx; b.my = my;
}

export const fieldRadius = (p) => (p.mg < 0 ? MAGNET.PUSH_RADIUS : MAGNET.RADIUS);

export function clearMagnet(b) { b.mx = 0; b.my = 0; }

// Edge-to-edge distance between two platforms.
const platformGap = (a, b) => Math.hypot(
  Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w)),
  Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h)),
);

// Picks which platforms become magnets this stage. Blue and red are never close to each other.
export function assignMagnets(candidates, stage) {
  for (const p of candidates) p.mg = 0;
  const n = Math.min(MAGNET.MAX, MAGNET.MIN + Math.floor((stage - 1) / 3));
  const pool = candidates.slice().sort(() => Math.random() - 0.5);
  const chosen = [];
  let pol = Math.random() < 0.5 ? 1 : -1;
  while (chosen.length < n && pool.length) {
    const fits = (p, s) => chosen.every((q) => q.mg === s || platformGap(p, q) >= MAGNET.SEPARATION);
    let i = pool.findIndex((p) => fits(p, pol));
    if (i < 0) { pol = -pol; i = pool.findIndex((p) => fits(p, pol)); }
    if (i < 0) break;                        // no safe spot left: use fewer magnets
    const [p] = pool.splice(i, 1);
    p.mg = pol; chosen.push(p); pol = -pol;
  }
  return chosen;
}
