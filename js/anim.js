// Procedural character animation: squash and stretch, facial expressions, eye tracking, name labels.
// It only changes how the character is DRAWN. The collision box never changes.
// Face and body animation are kept separate, so any expression can run with any movement.

import { PSTATE, HAZARD, WORLD, PLATFORM_KIND, HAT_BY_ID, SPIRIT, getColor, isFaceItem } from './config.js';
import { drawFaceItem, drawHeadArt, drawWearBack, wearPose, poseCfg } from './wearables.js';
import { roundedRect } from './player.js';

const INK = '#4b4358';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt)); // frame-rate independent

export class Animator {
  constructor(seed) {
    this.seed = seed;
    this.sq = 0; this.sqv = 0;                 // squash spring: + stretch, - squash
    this.jerk = { x: 0, y: 0, vx: 0, vy: 0 };  // quick body jerk when the chain snaps taut
    this.lean = 0; this.shear = 0;
    this.legPhase = Math.random() * 6;
    this.blinkAt = 1 + Math.random() * 3; this.blinkT = 0; this.clock = Math.random() * 100;
    this.landT = 0; this.rescueT = 0; this.hopT = 0;
    this.eye = 1; this.brow = 0; this.mouth = 0; this.curve = 0.3; this.strain = 0; this.happy = 0; this.panic = 0;
    this.lookX = 0; this.lookY = 0; this.glanceAt = 2; this.glanceTo = null;
    this.loadS = 0; this.pullX = 0; this.pullY = 0; this.angle = 0;
    this.scramble = 0; this.mood = 'idle';
  }

  // ----- events (called by the presentation director) -----
  onJump() { this.sqv += 11; }
  onLand(impact) { this.sqv -= 6 + 11 * clamp(impact / 800, 0, 1); this.landT = 0.18; }
  onTaut(dx, dy) { const d = Math.hypot(dx, dy) || 1; this.jerk.vx += (dx / d) * 150; this.jerk.vy += (dy / d) * 150; }
  onRescue() { this.rescueT = 1.3; this.hopT = 0; }

  update(dt, p, c) {
    this.clock += dt;
    const grounded = p.onGround;
    const hanging = p.state === PSTATE.HANGING || p.state === PSTATE.RECOVERING;
    const falling = p.state === PSTATE.FALLING;
    this.landT = Math.max(0, this.landT - dt);
    this.rescueT = Math.max(0, this.rescueT - dt);

    // spring for squash/stretch (sub-stepped so it is stable at any frame rate)
    const n = Math.max(1, Math.ceil(dt / 0.008)); const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.sqv += (-this.sq * 260 - this.sqv * 17) * h;
      this.sq += this.sqv * h;
      this.jerk.vx += (-this.jerk.x * 420 - this.jerk.vx * 20) * h; this.jerk.x += this.jerk.vx * h;
      this.jerk.vy += (-this.jerk.y * 420 - this.jerk.vy * 20) * h; this.jerk.y += this.jerk.vy * h;
    }
    this.sq = clamp(this.sq, -1.2, 1.2);

    // happy hops after a rescue
    if (this.rescueT > 0) { this.hopT += dt; if (this.hopT > 0.28) { this.hopT = 0; this.sqv += 5; } }

    // chain load: stretches the body toward the pull, strains the face
    this.loadS = ease(this.loadS, c.load, 10, dt);
    this.pullX = ease(this.pullX, c.pullX, 10, dt);
    this.pullY = ease(this.pullY, c.pullY, 10, dt);
    const strainLvl = clamp((this.loadS - 0.9) / 1.2, 0, 1);

    // lean: wind + movement + pull (grounded); hanging bodies dangle toward their anchor
    const windLean = clamp(c.wind / 150, -1, 1) * 0.22;
    let leanT = clamp(p.vx / 700, -0.3, 0.3) + windLean + clamp(this.pullX, -1, 1) * 0.16 * Math.min(1, this.loadS);
    if (hanging) leanT = clamp(c.anchorAngle, -0.9, 0.9) + clamp(p.vx / 900, -0.3, 0.3) * 0.5;
    this.lean = ease(this.lean, leanT, 9, dt);

    // legs: dangle when hanging, scramble when slipping or being dragged
    const slip = grounded && c.slippery && Math.abs(p.vx) > 60;
    const dragged = grounded && c.nearEdge && this.loadS > 0.8;
    this.scramble = ease(this.scramble, slip || dragged ? 1 : 0, 12, dt);
    this.legPhase += dt * (hanging ? 6 + Math.abs(p.vx) / 60 : 24 * this.scramble);

    // ----- facial expression targets -----
    const wasNear = c.nearHazard;
    let mood = 'idle';
    let T = { eye: 1, brow: 0, mouth: 0, curve: 0.25, strain: 0, happy: 0 };
    if (falling || hanging) { mood = 'panic'; T = { eye: 1.4, brow: 1, mouth: 1, curve: -0.2, strain: 0, happy: 0 }; }
    else if (this.rescueT > 0) { mood = 'relief'; T = { eye: 0, brow: 0, mouth: 0.5, curve: 1, strain: 0, happy: 1 }; }
    else if (this.landT > 0) { mood = 'land'; T = { eye: 0, brow: 0, mouth: 0.25, curve: -0.3, strain: 0, happy: 0 }; }
    else if (strainLvl > 0.05) { mood = 'strain'; T = { eye: 0.1, brow: -0.8, mouth: 0, curve: -0.5, strain: 1, happy: 0 }; }
    else if (grounded && Math.abs(c.wind) > 100) { mood = 'wind'; T = { eye: 0.3, brow: -0.35, mouth: 0, curve: -0.2, strain: 0.4, happy: 0 }; }
    else if (wasNear) { mood = 'scared'; T = { eye: 1.3, brow: 0.9, mouth: 0.6, curve: -0.3, strain: 0, happy: 0 }; }
    else if (grounded && c.nearEdge) { mood = 'worried'; T = { eye: 0.8, brow: 0.8, mouth: 0, curve: -0.4, strain: 0, happy: 0 }; }
    else if (!grounded && p.vy < -80) { mood = 'jump'; T = { eye: 1.05, brow: -0.35, mouth: 0.3, curve: 0.8, strain: 0, happy: 0 }; }
    this.mood = mood;
    const r = 16;
    this.eye = ease(this.eye, T.eye, r, dt); this.brow = ease(this.brow, T.brow, r, dt);
    this.mouth = ease(this.mouth, T.mouth, r, dt); this.curve = ease(this.curve, T.curve, r, dt);
    this.strain = ease(this.strain, T.strain, r, dt); this.happy = ease(this.happy, T.happy, r, dt);

    // random blinking in calm moods
    this.blinkAt -= dt;
    if (this.blinkAt <= 0 && this.blinkT <= 0) { this.blinkT = 0.15; this.blinkAt = 2 + Math.random() * 3.5; }
    if (this.blinkT > 0) this.blinkT = Math.max(0, this.blinkT - dt);

    // ----- eye tracking -----
    let lx = 0; let ly = 0;
    if (mood === 'scared' || falling) { ly = 1; lx = clamp(p.vx / 400, -0.5, 0.5); }
    else if (hanging) { ly = -1; lx = clamp(c.anchorDx / 60, -1, 1); }
    else if (mood === 'wind') { lx = c.wind > 0 ? -1 : 1; }
    else if (!grounded && c.landing) { lx = clamp((c.landing.x - (p.x + p.w / 2)) / 120, -1, 1); ly = p.vy > 0 ? 0.6 : -0.3; }
    else if (Math.abs(p.vx) > 40) { lx = Math.sign(p.vx) * 0.9; }
    else {
      this.glanceAt -= dt;
      if (this.glanceAt <= 0) { this.glanceAt = 1.5 + Math.random() * 3; this.glanceTo = Math.random() < 0.55 ? c.teammate : null; this.glanceN = (Math.random() - 0.5) * 0.9; }
      if (this.glanceTo) lx = clamp((this.glanceTo.x - (p.x + p.w / 2)) / 90, -1, 1);
      else lx = (this.glanceN || 0) + Math.sin(this.clock * 0.9 + this.seed) * 0.15;
    }
    this.lookX = ease(this.lookX, lx, 10, dt);
    this.lookY = ease(this.lookY, ly, 10, dt);
  }

  // Deadweight: limp, no expressions to run. The body just follows the chain and gravity.
  updateDead(dt, p, c) {
    this.clock += dt;
    const n = Math.max(1, Math.ceil(dt / 0.008)); const h = dt / n;
    // limp angle is a loose spring toward "hanging from the chain" (or flopping with its own motion)
    const target = p.onGround ? 0 : clamp(c.anchorAngle, -1.1, 1.1) + clamp(p.vx / 700, -0.5, 0.5);
    this.limpV = this.limpV || 0; this.limp = this.limp || 0;
    for (let i = 0; i < n; i++) {
      this.limpV += ((target - this.limp) * 38 - this.limpV * 3.2) * h;
      this.limp += this.limpV * h;
    }
    this.lie = ease(this.lie || 0, p.onGround ? 1 : 0, 8, dt);            // lies down on a platform
    this.lieSide = this.lieSide || (this.seed % 2 > 1 ? 1 : -1);
    this.legPhase += dt * clamp(Math.abs(p.vx) / 40, 0, 5);
    this.sq = ease(this.sq, 0, 8, dt); this.sqv = 0;
    this.happy = 0; this.strain = 0; this.mood = 'dead';
  }

  _drawDead(ctx, p) {
    const w = p.w; const h = p.h;
    const gray = { hex: mixGray(getColor(p.colorId).hex, 0.62), dark: mixGray(getColor(p.colorId).dark, 0.55) };
    const lie = this.lie || 0;
    const hang = 1 - lie;
    ctx.save();
    ctx.globalAlpha = 0.92;
    // pivot: top centre while dangling, bottom centre while lying on a platform
    const px = p.x + w / 2; const py = lie > 0.5 ? p.y + h : p.y;
    ctx.translate(px, py);
    ctx.rotate(this.limp * hang + this.lieSide * 1.4 * lie);
    const top = lie > 0.5 ? -h * (1 - 0.15 * lie) : 0;
    const bh = h * (1 - 0.12 * lie);
    // limp arms and legs
    ctx.strokeStyle = gray.dark; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      const sw = Math.sin(this.legPhase + side) * 0.25;
      ctx.beginPath(); ctx.moveTo(side * (w / 2 - 2), top + 9); ctx.lineTo(side * (w / 2 + 3) + sw * 6, top + 9 + 11); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(side * 7, top + bh - 3); ctx.lineTo(side * 8 + sw * 8, top + bh + 8); ctx.stroke();
    }
    ctx.fillStyle = gray.hex; ctx.strokeStyle = gray.dark; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
    roundedRect(ctx, -w / 2, top, w, bh, 8);
    ctx.fill(); ctx.stroke();
    // x x eyes and a slack mouth
    ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
    const ey = top + bh * 0.4; const ex = w * 0.16;
    for (const side of [-1, 1]) {
      const cx = side * ex;
      ctx.beginPath(); ctx.moveTo(cx - 2.6, ey - 2.6); ctx.lineTo(cx + 2.6, ey + 2.6); ctx.moveTo(cx + 2.6, ey - 2.6); ctx.lineTo(cx - 2.6, ey + 2.6); ctx.stroke();
    }
    const my = top + bh * 0.76;
    ctx.beginPath(); ctx.moveTo(-3.5, my); ctx.quadraticCurveTo(0, my + 1.5, 3.5, my + 0.5); ctx.stroke();
    ctx.fillStyle = 'rgba(160, 190, 220, 0.8)';                  // a little drip of water / glow
    ctx.beginPath(); ctx.ellipse(5.5, my + 3.5, 1.2, 2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // A ghost: a white square "blanket" with a wavy hem and two sleepy eyes. Very see-through (SPIRIT.ALPHA), so it never
  // gets in the way of the players who are still climbing. `mine` = it is the local player's own ghost (a bit stronger).
  drawGhost(ctx, p, now, mine) {
    const t = now / 1000 + this.seed;
    const w = p.w; const h = p.h;
    const lean = clamp(p.vx / 1100, -0.22, 0.22);
    ctx.save();
    ctx.globalAlpha = mine ? SPIRIT.ALPHA_ME : SPIRIT.ALPHA;
    ctx.translate(p.x + w / 2, p.y + h / 2 + Math.sin(t * 2.4) * 2.5);          // floats up and down a little
    ctx.rotate(lean);
    ctx.translate(-w / 2, -h / 2);                                              // now (0, 0) is the top-left of the box
    const r = 9; const n = 4; const seg = w / n;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(w - r, 0);
    ctx.quadraticCurveTo(w, 0, w, r);
    ctx.lineTo(w, h - 2);
    for (let i = n - 1; i >= 0; i--) {                                          // wavy hem, right to left
      const wob = Math.sin(t * 5 + i * 1.3) * 1.8;
      ctx.quadraticCurveTo(seg * i + seg / 2, h + 5 + wob, seg * i, h - 2);
    }
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#c3cde6';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(w * 0.33, h * 0.4, 2.6, 3.4, 0, 0, Math.PI * 2);
    ctx.ellipse(w * 0.67, h * 0.4, 2.6, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.66, 2.3, 0, Math.PI * 2); ctx.stroke();   // little "o" mouth
    ctx.restore();
  }

  // Draws the body and face. (x, y, w, h) is the collision box; everything else is decoration.
  draw(ctx, p, now) {
    if (p.dead) { this._drawDead(ctx, p); return; }
    const color = getColor(p.colorId);
    const hanging = p.state === PSTATE.HANGING || p.state === PSTATE.RECOVERING;
    const w = p.w; const h = p.h;
    const sy = 1 + this.sq * 0.34 + (hanging ? clamp(this.loadS / 4, 0, 0.25) : 0);
    const sx = 1 / Math.sqrt(Math.max(0.5, sy));
    const px = p.x + w / 2 + this.jerk.x;
    const py = (hanging ? p.y : p.y + h) + this.jerk.y;

    ctx.save();
    ctx.translate(px, py);
    const pz = p.hat ? poseCfg(p.hat) : null;                                   // a posed outfit has its own stance
    const steady = pz ? pz.steady : 1;
    ctx.rotate(this.lean * steady + (pz && !hanging ? pz.tilt : 0));
    ctx.scale((1 + (sx - 1) * steady) * (pz && !hanging ? pz.sx : 1), (1 + (sy - 1) * steady) * (pz && !hanging ? pz.sy : 1));
    const top = hanging ? 0 : -h;

    if (p.hat) drawWearBack(ctx, p.hat, w, top, h, now);                       // cape: behind everything

    // legs (behind the body)
    if (hanging || this.scramble > 0.05) {
      ctx.strokeStyle = color.dark; ctx.lineWidth = 4; ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const a = Math.sin(this.legPhase + (side > 0 ? 1.6 : 0)) * (hanging ? 0.45 : 0.9);
        const baseY = top + h - 3;
        const len = hanging ? 9 : 6;
        ctx.beginPath();
        ctx.moveTo(side * 7, baseY);
        ctx.lineTo(side * 7 + Math.sin(a) * len + (hanging ? 0 : side * 2), baseY + Math.cos(a) * len);
        ctx.stroke();
      }
    }
    // arms reaching for the chain
    if (hanging) {
      ctx.strokeStyle = color.dark; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
      const wave = Math.sin(now / 90 + this.seed) * 2;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * (w / 2 - 2), top + 8);
        ctx.lineTo(side * (w / 2 + 2 + wave * 0.3), top - 7 + wave * side * 0.5);
        ctx.stroke();
      }
    }

    // body (same look as before)
    ctx.fillStyle = color.hex;
    ctx.strokeStyle = color.dark;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    roundedRect(ctx, -w / 2, top, w, h, 8);
    ctx.fill();
    ctx.stroke();

    this._face(ctx, top, w, h);
    if (p.hat && HAT_BY_ID[p.hat]) {
      const it = HAT_BY_ID[p.hat];
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      if (isFaceItem(p.hat)) {                                // glasses / mask: drawn over the face
        drawFaceItem(ctx, p.hat, w, top, h);
      } else if (!drawHeadArt(ctx, p.hat, w, top, h, now, { color, hanging })) {         // hat: sits on the head, tilts with the body
        ctx.font = `${Math.round(w * 0.78)}px sans-serif`;
        ctx.fillText(it.icon, 0, top + h * 0.12);
      }
    }
    ctx.restore();
  }

  _face(ctx, top, w, h) {
    const ey = top + h * 0.4;
    const ex = w * 0.16;
    const lx = this.lookX * 2.4; const ly = this.lookY * 1.6;
    let open = this.eye;
    if (this.blinkT > 0 && (this.mood === 'idle' || this.mood === 'jump' || this.mood === 'worried')) {
      open *= Math.abs(this.blinkT / 0.15 - 0.5) * 2;     // 1 -> 0 -> 1
    }
    ctx.strokeStyle = INK; ctx.fillStyle = INK; ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    for (const side of [-1, 1]) {
      const cx = side * ex;
      ctx.lineWidth = 1.9;
      if (this.happy > 0.5) {                                  // relieved "^ ^" eyes
        ctx.beginPath(); ctx.arc(cx, ey + 2, 3.2, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      } else if (open < 0.22) {                                // closed / squeezed shut
        ctx.beginPath();
        if (this.strain > 0.5) {                               // squeezed shut: > <
          ctx.moveTo(cx + side * 3, ey - 2.2); ctx.lineTo(cx - side * 2, ey); ctx.lineTo(cx + side * 3, ey + 2.2);
        } else { ctx.moveTo(cx - 3.2, ey); ctx.quadraticCurveTo(cx, ey + 2.2, cx + 3.2, ey); }
        ctx.stroke();
      } else {
        const rx = 2.8 * (0.9 + Math.min(open, 1.4) * 0.2);
        const ry = 2.8 * Math.min(open, 1.5);
        ctx.beginPath(); ctx.ellipse(cx + lx, ey + ly, rx, Math.max(0.7, ry), 0, 0, Math.PI * 2); ctx.fill();
        if (open > 1.2) { ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(cx + lx - 0.8, ey + ly - 1, 0.9, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = INK; }
      }
      // eyebrows: + = worried (inner ends up), - = strained (inner ends down)
      const b = this.brow;
      if (Math.abs(b) > 0.18) {
        ctx.lineWidth = 1.6; ctx.globalAlpha = Math.min(1, Math.abs(b) * 1.3);
        const by = ey - 5.5 - (open > 1.1 ? 1.5 : 0);
        ctx.beginPath();
        ctx.moveTo(cx + side * 4.2, by + b * 1.6);                                    // outer end
        ctx.lineTo(cx - side * 3.6, by - b * 2.4);                                    // inner end
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // mouth
    const my = top + h * 0.74;
    ctx.lineWidth = 1.8;
    if (this.mouth > 0.25) {
      const rx = 2.4 + this.mouth * 1.8; const ry = 1.2 + this.mouth * 3.2;
      ctx.beginPath(); ctx.ellipse(0, my + ry * 0.3, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    } else if (this.strain > 0.4) {
      ctx.beginPath(); ctx.moveTo(-5, my);
      for (let i = 1; i <= 4; i++) ctx.lineTo(-5 + i * 2.5, my + (i % 2 ? 1.6 : -1.2) + Math.sin(this.clock * 60 + i) * 0.5);
      ctx.stroke();
    } else {
      const c = this.curve * 3.2;
      ctx.beginPath(); ctx.moveTo(-4, my); ctx.quadraticCurveTo(0, my + c, 4, my); ctx.stroke();
    }
    if (this.happy > 0.5) {                                   // little blush
      ctx.fillStyle = 'rgba(255, 140, 160, 0.35)';
      ctx.beginPath(); ctx.arc(-9, my - 2, 2.6, 0, Math.PI * 2); ctx.arc(9, my - 2, 2.6, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function mixGray(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255; const g = (n >> 8) & 255; const b = n & 255;
  const y = 0.3 * r + 0.59 * g + 0.11 * b;
  const m = (v) => Math.round(v + (y - v) * k);
  return `rgb(${m(r)}, ${m(g)}, ${m(b)})`;
}

// ----- name labels -----

const STATUS = {
  normal: '#79c98c', hanging: '#7fb2f0', critical: '#ef7b7b', out: '#a8a2b5',
};

export function statusOf(p, load) {
  if (!p.alive) return 'out';
  if (load > 2.4) return 'critical';
  if (p.state === PSTATE.HANGING || p.state === PSTATE.RECOVERING) return 'hanging';
  return 'normal';
}

// Draws a rounded pastel pill above the head. `placed` collects rectangles so labels never overlap.
export function drawLabel(ctx, name, cx, headY, status, colorId, now, placed, alpha = 1, topLimit = 0) {
  ctx.save();
  ctx.font = '700 11px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(name).width;
  const lw = tw + 12 + 14;          // padding + status dot
  const lh = 17;
  let x = clamp(cx - lw / 2, 4, WORLD.w - lw - 4);
  const minY = topLimit + 4;
  let y = Math.max(minY, headY - lh);
  for (let tries = 0; tries < 3; tries++) {
    const hit = placed.find((r) => x < r.x + r.w + 2 && x + lw > r.x - 2 && y < r.y + r.h && y + lh > r.y);
    if (!hit) break;
    y = Math.max(minY, hit.y - lh - 2);
  }
  placed.push({ x, y, w: lw, h: lh });

  ctx.globalAlpha = alpha;
  const color = getColor(colorId);
  ctx.shadowColor = 'rgba(70, 55, 90, 0.22)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
  roundedRect(ctx, x, y, lw, lh, 8.5);
  ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = color.dark; ctx.globalAlpha = alpha * 0.55; ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.globalAlpha = alpha;

  // status dot
  const sx = x + 9; const sy = y + lh / 2;
  const pulse = status === 'critical' ? 1 + 0.25 * Math.sin(now * 0.02) : 1;
  ctx.fillStyle = STATUS[status];
  ctx.beginPath(); ctx.arc(sx, sy, 3.6 * pulse, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
  if (status === 'hanging') { ctx.beginPath(); ctx.moveTo(sx - 1.6, sy - 0.8); ctx.lineTo(sx, sy + 1.2); ctx.lineTo(sx + 1.6, sy - 0.8); ctx.stroke(); }
  else if (status === 'critical') { ctx.beginPath(); ctx.moveTo(sx, sy - 1.8); ctx.lineTo(sx, sy + 0.4); ctx.moveTo(sx, sy + 1.7); ctx.lineTo(sx, sy + 1.8); ctx.stroke(); }
  else if (status === 'out') { ctx.beginPath(); ctx.moveTo(sx - 1.5, sy - 1.5); ctx.lineTo(sx + 1.5, sy + 1.5); ctx.moveTo(sx + 1.5, sy - 1.5); ctx.lineTo(sx - 1.5, sy + 1.5); ctx.stroke(); }

  ctx.fillStyle = status === 'out' ? '#8c869a' : INK;
  ctx.fillText(name, x + 17, sy + 0.5);
  ctx.restore();
}

export { HAZARD, PLATFORM_KIND };