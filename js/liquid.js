// Draws the rising water / lava from procedural shapes: waves, bubbles, glow. Read-only: it just draws.

import { WORLD } from './config.js';

const hash = (k) => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

const SKIN = {
  water: {
    back: 'rgba(168, 228, 240, 0.55)', top: 'rgba(150, 222, 236, 0.90)', bottom: 'rgba(104, 190, 222, 0.94)',
    line: 'rgba(235, 252, 255, 0.85)', bubble: 'rgba(255,255,255,0.7)',
  },
  lava: {
    back: 'rgba(255, 196, 168, 0.6)', top: 'rgba(255, 176, 150, 0.92)', bottom: 'rgba(255, 140, 140, 0.95)',
    line: 'rgba(255, 238, 196, 0.9)', bubble: 'rgba(255, 224, 168, 0.85)',
  },
};

// Height of the surface at x (used for the outline and so splashes can start on it).
export function surfaceY(base, x, t, lava) {
  if (lava) {
    const bump = Math.pow(Math.max(0, Math.sin(x * 0.02 + t * 0.5)), 3) * 5;
    return base + Math.sin(x * 0.011 + t * 0.9) * 6 + Math.sin(x * 0.03 - t * 1.4) * 3 - bump;
  }
  return base + Math.sin(x * 0.018 + t * 1.6) * 4 + Math.sin(x * 0.041 - t * 1.1) * 2.4;
}

function wavePath(ctx, base, t, lava, phase, amp, bottom) {
  ctx.beginPath();
  ctx.moveTo(-10, bottom + 20);
  for (let x = -10; x <= WORLD.w + 10; x += 10) {
    ctx.lineTo(x, base + (surfaceY(base, x + phase, t, lava) - base) * amp);
  }
  ctx.lineTo(WORLD.w + 10, bottom + 20);
  ctx.closePath();
}

export function drawLiquid(ctx, hazard, mode, now, camTop = 0) {
  const base = hazard.y;
  const bottom = camTop + WORLD.h;               // the bottom of the screen, in world coordinates
  if (base > bottom + 24) return;
  const lava = mode.id === 'lava';
  const skin = SKIN[mode.id] || SKIN.water;
  const t = now / 1000;
  const top = base - 12;

  ctx.save();
  if (lava) {                                  // soft heat glow above the surface
    const g = ctx.createLinearGradient(0, base - 70, 0, base);
    g.addColorStop(0, 'rgba(255, 190, 150, 0)');
    g.addColorStop(1, 'rgba(255, 190, 150, 0.30)');
    ctx.fillStyle = g;
    ctx.fillRect(0, base - 70, WORLD.w, 70);
  }

  ctx.fillStyle = skin.back;                   // back wave
  wavePath(ctx, base - 5, t * 0.8, lava, 140, 1.1, bottom);
  ctx.fill();

  const grad = ctx.createLinearGradient(0, top, 0, Math.max(top + 60, bottom));
  grad.addColorStop(0, skin.top);
  grad.addColorStop(1, skin.bottom);
  ctx.fillStyle = grad;
  wavePath(ctx, base, t, lava, 0, 1, bottom);
  ctx.fill();

  // bright rim on the surface
  ctx.strokeStyle = skin.line;
  ctx.lineWidth = lava ? 4 : 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let x = -10; x <= WORLD.w + 10; x += 10) {
    const y = surfaceY(base, x, t, lava) + 1;
    if (x === -10) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // bubbles rising through the liquid
  const depth = bottom - base;
  if (depth > 10) {
    ctx.strokeStyle = skin.bubble;
    ctx.fillStyle = skin.bubble;
    ctx.lineWidth = 1.6;
    for (let k = 0; k < 16; k++) {
      const speed = 0.08 + hash(k + 3) * 0.1;
      const u = (t * speed + hash(k)) % 1;
      const x = hash(k + 9) * WORLD.w + Math.sin(t * 1.3 + k) * 8;
      const y = bottom + 10 - u * (depth + 10);
      const r = 2 + hash(k + 20) * (lava ? 6 : 4);
      ctx.globalAlpha = u > 0.9 ? (1 - u) * 10 : 0.8;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      if (lava) ctx.fill(); else ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
