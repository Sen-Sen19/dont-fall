// Draws the chain as individual links. Read-only: the shape is computed here from player positions and
// the tension the host sent. Relaxed = droops, taut = straight, heavy = rattles, critical = shakes + warning.

import { CHAIN } from './config.js';
import { chainWrap } from './chain.js';

const LINK_SPACING = 11;

export function platformUnder(p, platforms) {
  let best = null;
  let bd = 6;
  for (const q of platforms) {
    if (p.x + p.w <= q.x || p.x >= q.x + q.w) continue;
    const d = Math.abs(p.y + p.h - q.y);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

// Sag (px) of a rope of length `len` stretched between points `chord` apart.
function sagFor(chord, len) {
  if (len <= chord + 0.5) return 0;
  const s = Math.sqrt((3 * Math.max(chord, len * 0.2) * (len - chord)) / 8);
  return Math.min(len * 0.45, s);
}

export class ChainView {
  constructor() { this.state = new Map(); }

  reset() { this.state.clear(); }

  // One rope segment from P to Q, as points. `bow` is the sideways choice for near-vertical droops.
  _segment(P, Q, len, sag, bow, shake, now, n) {
    const dx = Q.x - P.x; const dy = Q.y - P.y;
    const d = Math.hypot(dx, dy) || 1;
    // Direction the rope droops: perpendicular to the chord, on the lower side. For a near-vertical chord there is no
    // stable "lower side", so it fades smoothly into a fixed bow per link. (It used to snap between the two, which
    // made the rope look like it rotated by itself.)
    let nx = -dy / d; let ny = dx / d;
    if (ny < 0) { nx = -nx; ny = -ny; }
    const u0 = Math.max(0, Math.min(1, (ny - 0.12) / (0.55 - 0.12)));
    const w = u0 * u0 * (3 - 2 * u0);
    nx = nx * w + bow * 0.6 * (1 - w);
    ny = ny * w + 0.8 * (1 - w);
    const nm = Math.hypot(nx, ny) || 1; nx /= nm; ny /= nm;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const off = sag * 4 * u * (1 - u) + (shake ? Math.sin(now * 0.085 + i * 1.9) * shake * Math.sin(Math.PI * u) : 0);
      pts.push({ x: P.x + dx * u + nx * off, y: P.y + dy * u + ny * off });
    }
    return pts;
  }

  draw(ctx, view, now, dt) {
    const byId = new Map(view.players.map((p) => [p.id, p]));
    const getPlat = (b) => platformUnder(b, view.platforms);
    for (const l of view.links) {
      const A = byId.get(l.a); const B = byId.get(l.b);
      if (!A || !B || A.gone || B.gone) continue;
      const key = `${l.a}|${l.b}`;
      let st = this.state.get(key);
      if (!st) { st = { sag: 0, v: 0, bow: (l.a.length + l.b.length) % 2 ? 1 : -1, T: l.T }; this.state.set(key, st); }

      const cA = { x: A.x + A.w / 2, y: A.y + A.h / 2 };
      const cB = { x: B.x + B.w / 2, y: B.y + B.h / 2 };
      const wrap = chainWrap(A, B, getPlat);
      let pts;
      let sagTarget;
      const shake = l.T > CHAIN.CRITICAL_AT ? 3.2 : l.T > CHAIN.HEAVY_AT ? 0.8 + 1.6 * (l.T - CHAIN.HEAVY_AT) / (CHAIN.CRITICAL_AT - CHAIN.HEAVY_AT) : 0;

      if (wrap) {
        const g = wrap.g === A ? cA : cB;
        const h = wrap.h === A ? cA : cB;
        const corner = { x: wrap.cx, y: wrap.cy - 3 };
        const lenG = Math.hypot(corner.x - g.x, corner.y - g.y);
        const hang = Math.max(1, l.len - Math.abs(g.x - wrap.cx));
        const chord = Math.hypot(h.x - corner.x, h.y - corner.y);
        sagTarget = sagFor(chord, hang);
        const first = this._segment(g, corner, lenG, 0, st.bow, 0, now, Math.max(2, Math.round(lenG / LINK_SPACING)));
        const second = this._segment(corner, h, hang, st.sag, st.bow, shake, now, Math.max(3, Math.round(Math.max(chord, hang * 0.8) / LINK_SPACING)));
        pts = first.concat(second.slice(1));
      } else {
        const chord = Math.hypot(cB.x - cA.x, cB.y - cA.y);
        sagTarget = sagFor(chord, l.len);
        // Both on the same platform: the spare rope lies in a low hump on top of it instead of a deep droop.
        const pa0 = A.onGround ? getPlat(A) : null;
        if (pa0 && pa0 === (B.onGround ? getPlat(B) : null)) sagTarget = -Math.min(sagTarget * 0.5, 18);
        pts = this._segment(cA, cB, l.len, st.sag, st.bow, shake, now, Math.max(4, Math.round(Math.max(chord, l.len * 0.8) / LINK_SPACING)));
      }

      // The droop is a spring: it springs back and wobbles when tension is released.
      const steps = Math.max(1, Math.ceil(dt / 0.008));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        st.v += ((sagTarget - st.sag) * 190 - st.v * 28) * h;   // critically damped: eases to the shape, no wobbling
        st.sag += st.v * h;
      }
      st.T = l.T;

      // chain resting on a platform lies on it instead of sinking through
      const pa = A.onGround ? getPlat(A) : null;
      const pb = B.onGround ? getPlat(B) : null;
      if (pa && pa === pb) for (const p of pts) if (p.x >= pa.x && p.x <= pa.x + pa.w && p.y > pa.y - 2) p.y = pa.y - 2;

      this._drawLinks(ctx, pts, l.T, now);
    }
  }

  _drawLinks(ctx, pts, T, now) {
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (total < 1) return;
    const crit = T > CHAIN.CRITICAL_AT;
    const heavy = T > CHAIN.HEAVY_AT;
    const warn = crit ? 0.5 + 0.5 * Math.sin(now * 0.02) : 0;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = crit ? `rgb(${190 + warn * 40}, ${140 - warn * 30}, ${150 - warn * 30})` : heavy ? '#7d7893' : '#948fa8';
    ctx.lineWidth = 2.1;
    const count = Math.max(2, Math.round(total / LINK_SPACING));
    let seg = 1;
    let acc = 0;
    for (let k = 0; k < count; k++) {
      const target = (k + 0.5) * (total / count);
      while (seg < pts.length - 1 && acc + Math.hypot(pts[seg].x - pts[seg - 1].x, pts[seg].y - pts[seg - 1].y) < target) {
        acc += Math.hypot(pts[seg].x - pts[seg - 1].x, pts[seg].y - pts[seg - 1].y);
        seg++;
      }
      const a = pts[seg - 1]; const b = pts[seg];
      const sl = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const u = Math.max(0, Math.min(1, (target - acc) / sl));
      const x = a.x + (b.x - a.x) * u; const y = a.y + (b.y - a.y) * u;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.beginPath();
      if (k % 2 === 0) ctx.ellipse(0, 0, 5.2, 2.9, 0, 0, Math.PI * 2);   // link seen from the side
      else { ctx.moveTo(-3.2, 0); ctx.lineTo(3.2, 0); }                  // link seen edge-on
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
}
