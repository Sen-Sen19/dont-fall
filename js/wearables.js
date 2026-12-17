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

// Canvas: a hat drawn as art (exclusive items). Same board as the glasses: 100 x 44, bottom edge on the head.
export function drawHeadArt(ctx, id, w, top, h) {
  const it = HAT_BY_ID[id];
  if (!it || !it.art || !it.art.parts) return false;
  const s = (w * it.size) / 100;
  ctx.save();
  ctx.translate(-50 * s, top + h * 0.2 - 44 * s);
  ctx.scale(s, s);
  ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const part of it.art.parts) {
    const p = new Path2D(part.d);
    if (part.fill && part.fill !== 'none') { ctx.fillStyle = part.fill; ctx.fill(p); }
    ctx.strokeStyle = part.stroke; ctx.stroke(p);
  }
  ctx.restore();
  return true;
}

// DOM: the little element that goes inside .vbody (hat = .vhat, glasses / mask = .vface).
export function wearElement(id) {
  const it = HAT_BY_ID[id];
  if (!it) return null;
  const el = document.createElement('span');
  if (!isFaceItem(id)) {
    el.className = 'vhat';
    if (it.art && it.art.parts) {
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