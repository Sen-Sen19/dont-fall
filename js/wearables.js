// Drawing and DOM helpers for hats / glasses / masks, so the game canvas, the winner scene and the Wardrobe all match.
// Emoji items are drawn as text. Glasses with an `art` field are drawn as real glasses (a 100 x 44 drawing).

import { HAT_BY_ID, isFaceItem } from './config.js';

const star = (cx, cy, ro, ri) => {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? ri : ro;
    d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`;
  }
  return `${d}Z`;
};
const SHAPES = {
  round: (cx) => `M${cx - 16} 22a16 16 0 1 0 32 0a16 16 0 1 0 -32 0Z`,
  square: (cx) => `M${cx - 11} 8H${cx + 11}a6 6 0 0 1 6 6V30a6 6 0 0 1 -6 6H${cx - 11}a6 6 0 0 1 -6 -6V14a6 6 0 0 1 6 -6Z`,
  heart: (cx) => `M${cx} 37C${cx - 19} 25 ${cx - 19} 10 ${cx - 9} 8C${cx - 4} 7 ${cx} 11 ${cx} 13C${cx} 11 ${cx + 4} 7 ${cx + 9} 8C${cx + 19} 10 ${cx + 19} 25 ${cx} 37Z`,
  star: (cx) => star(cx, 23, 18, 8),
};
const VISOR = 'M14 10H86a8 8 0 0 1 8 8v8a8 8 0 0 1 -8 8H14a8 8 0 0 1 -8 -8v-8a8 8 0 0 1 8 -8Z';
const LW = 3.5;

const lensPaths = (art) => (art.shape === 'visor' ? [VISOR] : [SHAPES[art.shape](26), SHAPES[art.shape](74)]);
const armsPath = (art) => (art.shape === 'visor' ? '' : 'M43 19Q50 14 57 19M9 17L1 13M91 17L99 13');

// Canvas: draw a glasses / mask item over the face. Origin = middle of the body, `top` = top of the body.
export function drawFaceItem(ctx, id, w, top, h) {
  const it = HAT_BY_ID[id];
  if (!it) return;
  if (it.art) {
    const s = (w * it.size) / 100;
    ctx.save();
    ctx.translate(-50 * s, top + h * it.fy - 22 * s);
    ctx.scale(s, s);
    ctx.lineWidth = LW; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = it.art.frame;
    for (const d of lensPaths(it.art)) {
      const p = new Path2D(d);
      ctx.globalAlpha = it.art.alpha; ctx.fillStyle = it.art.lens; ctx.fill(p);
      ctx.globalAlpha = 1; ctx.stroke(p);
    }
    const arms = armsPath(it.art);
    if (arms) ctx.stroke(new Path2D(arms));
    ctx.restore();
  } else {
    const fs = Math.round(w * it.size);
    ctx.font = `${fs}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(it.icon, 0, top + h * it.fy + fs * 0.34);
  }
}

// ---- Layered outfits (exclusive items): cape behind, staff + tiara in front ----
const HEAD_DROP = 0.12;   // how far a head layer sits down onto the head (in body heights)
const layerTop = (L, w, top, h) => {
  const hgt = (w * L.w * L.vbH) / 100;
  if (L.anchor === 'bottom') return top + h + (L.y || 0) * w - hgt;
  if (L.anchor === 'head') return top + h * HEAD_DROP + (L.y || 0) * w - hgt;
  return top + (L.y || 0) * w;
};

function drawLayers(ctx, id, w, top, h, now, z) {
  const it = HAT_BY_ID[id];
  const layers = it && it.art && it.art.layers;
  if (!layers) return false;
  for (const L of layers) {
    if ((z === 'back') !== (L.z === 'back')) continue;
    if (L.pose && !wearPose(id)) continue;                                // pose-only parts (the web) only when the pose is on
    const s = (w * L.w) / 100;
    ctx.save();
    ctx.translate(L.x * w, layerTop(L, w, top, h));
    if (L.sway) ctx.rotate(Math.sin(now / 420) * 0.035);                 // the cape flutters a little
    ctx.translate(-(w * L.w) / 2, 0);
    ctx.scale(s, s);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const part of L.parts) {
      const path = new Path2D(part.d);
      ctx.globalAlpha = (part.alpha == null ? 1 : part.alpha) * (part.glow ? 0.75 + 0.25 * Math.sin(now / 260) : 1);
      if (part.fill && part.fill !== 'none') { ctx.fillStyle = part.fill; ctx.fill(path); }
      ctx.globalAlpha = 1;
      if (part.stroke) { ctx.lineWidth = part.lw || 2.5; ctx.strokeStyle = part.stroke; ctx.stroke(path); }
    }
    ctx.restore();
  }
  return true;
}
export const drawWearBack = (ctx, id, w, top, h, now) => drawLayers(ctx, id, w, top, h, now, 'back');
// An outfit can have its own POSE (it.pose): 'queen' = standing tall and still, one hand holding the staff.
// previewOnly poses (Web Hero) are only shown in the Wardrobe preview (preview = true); in the game he moves like everybody else.
export const wearPose = (id, preview = false) => {
  const it = HAT_BY_ID[id];
  return it && it.pose && (!it.previewOnly || preview) ? it.pose : '';
};
// How a pose changes the body in the game: steady = how much of the normal wobble stays (1 = all), tilt = constant lean, sx / sy = stance (crouch).
const POSES = {
  queen: { steady: 0.4, tilt: 0, sx: 1, sy: 1, arm: null },
  hero: { steady: 0.7, tilt: -0.1, sx: 1.07, sy: 0.92, arm: '#b01e2e' },
};
export const poseCfg = (id) => POSES[wearPose(id)] || null;

// Canvas: the arms of a pose, drawn under the staff's hand. Only when she is standing (hanging uses the climbing arms).
function drawPoseArms(ctx, pose, w, top, h, color) {
  if (pose === 'hero') {                                  // right arm up and out (shooting a web), left arm back and bent
    ctx.save();
    ctx.strokeStyle = POSES.hero.arm; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(w / 2 - 2, top + h * 0.3); ctx.lineTo(w * 0.95, top - 0.35 * h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-w / 2 + 2, top + h * 0.35); ctx.lineTo(-w * 0.72, top + h * 0.7); ctx.stroke();
    ctx.restore();
    return;
  }
  if (pose !== 'queen') return;
  ctx.save();
  ctx.strokeStyle = color.dark; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
  const hand = top + h - 0.49 * w;                       // where the staff's hand sits
  ctx.beginPath(); ctx.moveTo(w / 2 - 2, top + h * 0.2); ctx.lineTo(w * 0.52, hand); ctx.stroke();          // right arm: holds the staff
  ctx.beginPath(); ctx.moveTo(-w / 2 + 2, top + h * 0.42); ctx.lineTo(-w / 2 - 2, top + h * 0.74); ctx.stroke();   // left arm: relaxed at her side
  ctx.restore();
}

// Returns true when the item is a layered outfit (so the caller skips the emoji).
export function drawHeadArt(ctx, id, w, top, h, now = 0, opts = {}) {
  if (opts.color && !opts.hanging) drawPoseArms(ctx, wearPose(id), w, top, h, opts.color);
  return drawLayers(ctx, id, w, top, h, now, 'front');
}

// DOM: put an item on a .vbody. Cape layers go FIRST (so they paint behind the face), the rest on top.
export function attachWear(vbody, id, preview = false) {
  const it = HAT_BY_ID[id];
  if (!it) return;
  const layers = it.art && it.art.layers;
  const pose = wearPose(id, preview);
  if (pose) {                                                              // a pose stands still: no dance
    vbody.classList.add(`pose-${pose}`);
    vbody.classList.forEach((c) => { if (/^dn\d$/.test(c)) vbody.classList.remove(c); });
    vbody.style.animationDelay = '';
  }
  if (!layers) { vbody.append(wearElement(id)); return; }
  const F = 'var(--f, 40px)';
  for (const L of layers) {
    if (L.pose && !pose) continue;
    const el = document.createElement('span');
    el.className = `vlayer${L.sway ? ' vsway' : ''}${L.cls ? ' ' + L.cls : ''}`;
    const hgt = (L.w * L.vbH) / 100;                                      // layer height in body widths
    const topF = L.anchor === 'bottom' ? 1 + (L.y || 0) - hgt : L.anchor === 'head' ? HEAD_DROP + (L.y || 0) - hgt : (L.y || 0);
    el.style.cssText = `left:calc(${F} * ${(0.5 + L.x - L.w / 2).toFixed(3)});top:calc(${F} * ${topF.toFixed(3)});width:calc(${F} * ${L.w});`;
    const parts = L.parts.map((q) => {
      const cls = q.glow ? ' class="wglow"' : '';
      const fill = q.fill || 'none';
      return `<path${cls} d="${q.d}" fill="${fill}"${q.alpha != null ? ` fill-opacity="${q.alpha}"` : ''}${q.stroke ? ` stroke="${q.stroke}" stroke-width="${q.lw || 2.5}"` : ''}/>`;
    }).join('');
    el.innerHTML = `<svg viewBox="0 0 100 ${L.vbH}" style="display:block;width:100%;height:auto;overflow:visible" stroke-linejoin="round" stroke-linecap="round">${parts}</svg>`;
    if (L.z === 'back') vbody.prepend(el); else vbody.append(el);
  }
}

// DOM: the little element that goes inside .vbody (hat = .vhat, glasses / mask = .vface).
export function wearElement(id) {
  const it = HAT_BY_ID[id];
  if (!it) return null;
  const el = document.createElement('span');
  if (!isFaceItem(id)) {
    el.className = 'vhat';
    if (it.art && it.art.parts) {   // (old single-drawing hats)
      el.style.top = '-34%';
      el.innerHTML = `<svg viewBox="0 0 100 44" style="display:block;width:calc(var(--f, 40px) * ${it.size});height:auto;overflow:visible"><g stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">${it.art.parts.map((q) => `<path d="${q.d}" fill="${q.fill}" stroke="${q.stroke}"/>`).join('')}</g></svg>`;
    } else el.textContent = it.icon;
    return el;
  }
  el.className = 'vface';
  el.style.top = `${it.fy * 100}%`;
  if (it.art) {
    const a = it.art;
    const paths = lensPaths(a).map((d) => `<path d="${d}" fill="${a.lens}" fill-opacity="${a.alpha}"/>`).join('');
    const arms = armsPath(a);
    el.innerHTML = `<svg viewBox="0 0 100 44" style="display:block;width:calc(var(--f, 40px) * ${it.size});height:auto;overflow:visible"><g stroke="${a.frame}" stroke-width="${LW}" stroke-linejoin="round" stroke-linecap="round">${paths}${arms ? `<path d="${arms}" fill="none"/>` : ''}</g></svg>`;
  } else {
    el.textContent = it.icon;
    el.style.fontSize = `calc(var(--f, 40px) * ${it.size})`;
  }
  return el;
}