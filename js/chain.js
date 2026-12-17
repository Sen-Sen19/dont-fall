// The linear player chain: topology, solver, tension and movement penalties.
// Host only (clients get the result in snapshots and just draw it). No DOM code.
//
// Model
//  * A link is a hard MAXIMUM distance between two neighbours' centres (never stretches, goes slack freely).
//  * Position pass keeps the length. Velocity pass removes the speed that would stretch it; the impulse it
//    needs is the tension, measured in "player weights" (1 = one standing-still player hanging on it).
//  * A grounded player is heavy sideways (grip) and fixed vertically (the platform holds them up).
//    Grip is highest in the middle of a platform and falls near edges, under load, and on slippery ground.
//  * If a grounded player's neighbour is BELOW their platform, the chain bends over the platform corner:
//    the hanging player hangs from the edge and pulls the grounded player toward it.

import { BRACE, CHAIN, WEIGHT, PLATFORM_KIND } from './config.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---------- Topology ----------

// ids must already be in chain order: A - B - C - D  =>  N - 1 links.
export function createLinks(ids) {
  const links = [];
  for (let i = 0; i < ids.length - 1; i++) links.push({ a: ids[i], b: ids[i + 1], len: CHAIN.LINK_LENGTH, T: 0, ratio: 0 });
  return links;
}

// When a player leaves the chain (eliminated / disconnected) all of their links go away.
// The chain splits cleanly into separate pieces; nothing is left dangling.
export function removeLinksOf(links, id) {
  return links.filter((l) => l.a !== id && l.b !== id);
}

// A player is let go of the chain but the chain stays in one piece: their two neighbours are tied together.
// The new link starts as long as the gap between the two (so nobody is yanked); rounds.js shortens it again.
export function bridgeOut(links, id, byId) {
  const mine = links.filter((l) => l.a === id || l.b === id);
  const out = links.filter((l) => l.a !== id && l.b !== id);
  if (mine.length === 2) {
    const [a, b] = mine.map((l) => (l.a === id ? l.b : l.a));
    const A = byId.get(a); const B = byId.get(b);
    let len = CHAIN.LINK_LENGTH;
    if (A && B) len = clamp(Math.hypot((A.x + A.w / 2) - (B.x + B.w / 2), (A.y + A.h / 2) - (B.y + B.h / 2)) + 2, CHAIN.LINK_LENGTH, 700);
    out.push({ a, b, len, T: 0, ratio: 0 });
  }
  return out;
}

// Checks the rules: no duplicates, no loops, no branching (max two neighbours). Returns a problem string or ''.
export function validateLinks(links, ids) {
  const idSet = new Set(ids);
  const deg = new Map();
  const seen = new Set();
  for (const l of links) {
    if (l.a === l.b) return 'self link';
    if (!idSet.has(l.a) || !idSet.has(l.b)) return 'link to unknown player';
    const key = l.a < l.b ? `${l.a}|${l.b}` : `${l.b}|${l.a}`;
    if (seen.has(key)) return 'duplicate link';
    seen.add(key);
    deg.set(l.a, (deg.get(l.a) || 0) + 1);
    deg.set(l.b, (deg.get(l.b) || 0) + 1);
  }
  for (const d of deg.values()) if (d > 2) return 'branching';
  // A forest of paths has exactly (nodes - components) links; a loop would break that.
  const parent = new Map(ids.map((i) => [i, i]));
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  for (const l of links) {
    const ra = find(l.a); const rb = find(l.b);
    if (ra === rb) return 'loop';
    parent.set(ra, rb);
  }
  return '';
}

// ---------- Movement penalty from the load actually carried ----------

export function strengthFor(load) {
  const c = WEIGHT.STRENGTH_CURVE;
  if (load <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (load <= c[i][0]) {
      const [x0, y0] = c[i - 1];
      const [x1, y1] = c[i];
      return y0 + ((load - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return c[c.length - 1][1];
}

// How hard a grounded player is to drag sideways.
export function groundHold(b, plat, load) {
  const cx = b.x + b.w / 2;
  const edge = Math.max(0, Math.min(cx - plat.x, plat.x + plat.w - cx));
  const u = clamp(edge / WEIGHT.EDGE_ZONE, 0, 1);
  let hold = WEIGHT.HOLD_EDGE + (WEIGHT.HOLD_CENTER - WEIGHT.HOLD_EDGE) * u * u * (3 - 2 * u);
  hold /= 1 + WEIGHT.HOLD_LOAD_FALLOFF * load;
  if (plat.kind === PLATFORM_KIND.SLIPPERY) hold *= WEIGHT.SLIPPERY_HOLD;
  if (b.dead) hold *= WEIGHT.DEAD_HOLD;
  if (b.braced) hold *= BRACE.GRIP;
  return Math.max(0.6, hold);
}

// ---------- Geometry (shared with the renderer) ----------

// If one end stands on a platform and the other end is below it, the chain bends over the corner.
// getPlatform(body) gives the platform a grounded body stands on (or null).
export function chainWrap(A, B, getPlatform) {
  const pa = A.onGround ? getPlatform(A) : null;
  const pb = B.onGround ? getPlatform(B) : null;
  const cand = [];
  // The chain only bends over a platform corner when the other end hangs below the platform and beside it.
  const below = (h, p) => h.y + h.h / 2 > p.y + p.h && (h.x + h.w / 2 < p.x || h.x + h.w / 2 > p.x + p.w);
  if (pa && pa !== pb && below(B, pa)) cand.push({ g: A, h: B, p: pa });
  if (pb && pa !== pb && below(A, pb)) cand.push({ g: B, h: A, p: pb });
  if (!cand.length) return null;
  cand.sort((x, y) => x.p.y - y.p.y);
  const { g, h, p } = cand[0];
  const side = h.x + h.w / 2 < p.x + p.w / 2 ? -1 : 1;
  return { g, h, p, side, cx: side < 0 ? p.x : p.x + p.w, cy: p.y };
}

// ---------- Solver ----------

function prepare(b, plat, load) {
  const m = b.weight || WEIGHT.BASE;
  if (b.onGround && plat) {
    b._wx = 1 / (m * groundHold(b, plat, load));
    b._wyDown = 0;                         // the platform holds you up
    b._wyUp = 1 / (m * WEIGHT.LIFT_MASS * (b.braced ? BRACE.GRIP : 1));  // lifting a standing player is hard
  } else {
    b._wx = 1 / m;
    b._wyDown = 1 / m;
    b._wyUp = 1 / m;
  }
}

function geom(l, byId, platById) {
  const A = byId.get(l.a);
  const B = byId.get(l.b);
  if (!A || !B) return null;      // dead players stay in the chain as deadweight
  const wrap = chainWrap(A, B, (b) => platById.get(b.standingOn) || null);
  return { A, B, wrap, len: l.len };
}

function posStraight(A, B, len) {
  const dx = (B.x + B.w / 2) - (A.x + A.w / 2);
  const dy = (B.y + B.h / 2) - (A.y + A.h / 2);
  const d = Math.hypot(dx, dy);
  if (d <= len || d < 1e-6) return;
  const nx = dx / d; const ny = dy / d;
  const wAx = A._wx; const wAy = ny > 0 ? A._wyDown : A._wyUp;
  const wBx = B._wx; const wBy = ny < 0 ? B._wyDown : B._wyUp;
  const ws = (wAx + wBx) * nx * nx + (wAy + wBy) * ny * ny;
  if (ws <= 1e-9) return;
  const lam = (d - len) / ws;
  A.x += nx * lam * wAx; A.y += ny * lam * wAy;
  B.x -= nx * lam * wBx; B.y -= ny * lam * wBy;
}

function posWrapped(w, len) {
  const { g, h, cx, cy, side } = w;
  const gx = g.x + g.w / 2;
  const hx = h.x + h.w / 2; const hy = h.y + h.h / 2;
  const lenG = Math.abs(gx - cx);
  let ux = hx - cx; let uy = hy - cy;
  const lenH = Math.hypot(ux, uy);
  if (lenH < 1e-6) return;
  ux /= lenH; uy /= lenH;
  const C = lenG + lenH - len;
  if (C <= 0) return;
  const sg = Math.sign(gx - cx) || -side;
  const wHy = uy < 0 ? h._wyDown : h._wyUp;  // h moves along -u
  const ws = g._wx + h._wx * ux * ux + wHy * uy * uy;
  if (ws <= 1e-9) return;
  const lam = C / ws;
  g.x -= sg * lam * g._wx;
  h.x -= ux * lam * h._wx;
  h.y -= uy * lam * wHy;
}

function velStraight(A, B, len) {
  const dx = (B.x + B.w / 2) - (A.x + A.w / 2);
  const dy = (B.y + B.h / 2) - (A.y + A.h / 2);
  const d = Math.hypot(dx, dy);
  if (d < len - 0.75 || d < 1e-6) return 0;
  const nx = dx / d; const ny = dy / d;
  const rel = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
  if (rel <= 0) return 0;
  const wAx = A._wx; const wAy = ny > 0 ? A._wyDown : A._wyUp;
  const wBx = B._wx; const wBy = ny < 0 ? B._wyDown : B._wyUp;
  const ws = (wAx + wBx) * nx * nx + (wAy + wBy) * ny * ny;
  if (ws <= 1e-9) return 0;
  const j = rel / ws;
  A.vx += nx * j * wAx; A.vy += ny * j * wAy;
  B.vx -= nx * j * wBx; B.vy -= ny * j * wBy;
  return j;
}

function velWrapped(w, len) {
  const { g, h, cx, cy, side } = w;
  const gx = g.x + g.w / 2;
  const hx = h.x + h.w / 2; const hy = h.y + h.h / 2;
  const lenG = Math.abs(gx - cx);
  let ux = hx - cx; let uy = hy - cy;
  const lenH = Math.hypot(ux, uy);
  if (lenH < 1e-6 || lenG + lenH < len - 0.75) return 0;
  ux /= lenH; uy /= lenH;
  const sg = Math.sign(gx - cx) || -side;
  const rate = sg * g.vx + ux * h.vx + uy * h.vy;
  if (rate <= 0) return 0;
  const wHy = uy < 0 ? h._wyDown : h._wyUp;
  const ws = g._wx + h._wx * ux * ux + wHy * uy * uy;
  if (ws <= 1e-9) return 0;
  const j = rate / ws;
  g.vx -= sg * j * g._wx;
  h.vx -= ux * j * h._wx;
  h.vy -= uy * j * wHy;
  return j;
}

// Runs the chain for one physics step. Updates body positions/velocities, link.T/ratio and body.load.
export function solveChain(links, bodies, platById, dt, gravity) {
  const byId = new Map(bodies.map((b) => [b.id, b]));
  for (const b of bodies) prepare(b, b.onGround ? platById.get(b.standingOn) : null, b.load || 0);
  if (!links.length) { for (const b of bodies) b.load = 0; return; }

  const raw = links.map(() => 0);
  const order = links.map((_, i) => i);
  const reversed = order.slice().reverse();

  for (let it = 0; it < CHAIN.ITERATIONS * 3; it++) {
    let worst = 0;
    for (const i of (it % 2 ? reversed : order)) {
      const g = geom(links[i], byId, platById);
      if (!g) continue;
      if (g.wrap) posWrapped(g.wrap, g.len); else posStraight(g.A, g.B, g.len);
      if (it >= CHAIN.ITERATIONS - 1) {          // after the normal passes: keep going only while something is still stretched
        const d = g.wrap ? 0 : Math.hypot(g.B.x - g.A.x, g.B.y - g.A.y) / g.len;
        worst = Math.max(worst, d);
      }
    }
    if (it >= CHAIN.ITERATIONS - 1 && worst < 1.01) break;
  }
  for (let it = 0; it < CHAIN.ITERATIONS; it++) {
    for (const i of (it % 2 ? reversed : order)) {
      const g = geom(links[i], byId, platById);
      if (!g) continue;
      raw[i] += g.wrap ? velWrapped(g.wrap, g.len) : velStraight(g.A, g.B, g.len);
    }
  }

  const k = 1 - Math.exp(-dt / CHAIN.TENSION_SMOOTH);
  for (const b of bodies) b.load = 0;
  links.forEach((l, i) => {
    const g = geom(l, byId, platById);
    if (!g) { l.T = 0; l.ratio = 0; return; }
    const tNow = clamp(raw[i] / (dt * gravity * (WEIGHT.BASE)), 0, CHAIN.MAX_TENSION);
    l.T += (tNow - l.T) * k;
    // How stretched is the path? 1 = fully taut.
    let path;
    if (g.wrap) {
      const w = g.wrap;
      path = Math.abs(w.g.x + w.g.w / 2 - w.cx) + Math.hypot(w.h.x + w.h.w / 2 - w.cx, w.h.y + w.h.h / 2 - w.cy);
    } else {
      path = Math.hypot(g.B.x - g.A.x, g.B.y - g.A.y);
    }
    l.ratio = path / l.len;
    g.A.load += l.T;
    g.B.load += l.T;
  });
}
