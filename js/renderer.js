// Draws the game world on the canvas. It only READS the "view" object.
// Characters, chain, liquid, particles and labels live in presentation.js and its helpers.

import { WORLD, GAME, PLATFORM_KIND as K } from './config.js';
import { roundedRect } from './player.js';
import { MAGNET, fieldRadius } from './magnet.js';
import { Presentation } from './presentation.js';
import { Camera } from './camera.js';

const PLATFORM_COLORS = [
  ['#f7c6d9', '#df8fb0'],
  ['#c7e3f7', '#86b6dc'],
  ['#c9ecd0', '#85c392'],
  ['#fbe7b0', '#d9bd6a'],
  ['#dccaf3', '#a98fd3'],
  ['#f9d3b4', '#da9f6e'],
];
const START_COLORS = ['#fff3dd', '#d9b48f'];
const KIND_COLORS = {
  [K.MOVING]: ['#e4d9fa', '#a98fd3'],
  [K.SLIPPERY]: ['#d9f3fc', '#86c5de'],
  [K.FRAGILE]: ['#f7e6c8', '#cfa56a'],
};
const BG = { water: '#e4f2fa', lava: '#fbebe4', none: '#e4f2fa' };

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.scale = 1;
    this.pres = new Presentation();
    this.cam = new Camera();
    this._last = 0;
  }

  reset() { this.pres.reset(); this.cam.reset(); this._last = 0; }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
    this.scale = this.canvas.width / WORLD.w;
  }

  draw(view, localId, now) {
    const ctx = this.ctx;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.fillStyle = view ? (BG[view.mode.id] || BG.none) : BG.none;
    ctx.fillRect(0, 0, WORLD.w, WORLD.h);
    if (!view) return;

    const dt = this._last ? Math.min(0.05, (now - this._last) / 1000) : 0.016;
    this._last = now;
    const top = this.cam.update(view, localId, dt);
    const pres = this.pres;
    pres.camTop = top;
    pres.update(view, localId, now);

    this._clouds(ctx, top, now);                         // slow background, scrolls less than the world
    pres.drawBackdrop(ctx, view, now);                   // wind streaks (screen space)

    ctx.setTransform(this.scale, 0, 0, this.scale, 0, -top * this.scale);   // from here on: world coordinates
    for (const p of view.platforms) {
      if (p.mg && !p.fall && p.y + p.h > top - MAGNET.RADIUS && p.y < top + WORLD.h + MAGNET.RADIUS) this._magnetField(ctx, p, now);
    }
    for (const p of view.platforms) {
      if (p.y + p.h < top - 40 || p.y > top + WORLD.h + 40) continue;
      this._platform(ctx, p, now);
      if (view.twist && view.twist.id === 'ice') this._iceCoat(ctx, p, now);
    }
    for (const c of view.coins || []) {
      if (c.y < top - 40 || c.y > top + WORLD.h + 40) continue;
      this._coin(ctx, c, now);
    }
    if (view.rescue) this._rescue(ctx, view.rescue, top, now);
    pres.drawChains(ctx, view, now);                     // behind the characters
    pres.drawPlayers(ctx, view, localId, now);
    pres.drawLiquid(ctx, view, now);                     // in front: submerged players show through it
    pres.drawParticles(ctx);
    pres.drawLabels(ctx, view, localId, now);            // always on top, always readable
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
  }

  // A coin: gold disc that spins (squeezes in and out sideways), bobs a little and shines.
  _coin(ctx, c, now) {
    const t = now / 1000;
    const squeeze = Math.max(0.18, Math.abs(Math.cos(t * 3.2 + c.id)));
    const y = c.y + Math.sin(t * 3 + c.id * 1.7) * 2.5;
    ctx.save();
    ctx.translate(c.x, y);
    ctx.scale(squeeze, 1);
    ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#d99a00'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#f2b705'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(-3, -4, 2, 3.2, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Rescue pickup: a bobbing heart. If it is above the screen, a marker at the top points to it.
  _rescue(ctx, r, top, now) {
    const above = r.y < top + 30;
    const y = above ? top + 90 : r.y + Math.sin(now / 250) * 4;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath(); ctx.arc(r.x, y, 20, 0, Math.PI * 2); ctx.fill();
    ctx.font = '26px sans-serif';
    ctx.fillText('💖', r.x, y + 2);
    ctx.font = '600 16px Fredoka, sans-serif';
    ctx.fillStyle = '#4b4358';
    ctx.fillText(above ? '▲ RESCUE' : 'RESCUE', r.x, y - 32);
    ctx.restore();
  }

  // Magnet platform: rings that flow IN toward it (blue = pull) or OUT away from it (red = push).
  _magnetField(ctx, p, now) {
    const pull = p.mg > 0;
    const rgb = pull ? '90, 140, 235' : '235, 95, 95';
    const R = fieldRadius(p);
    ctx.save();
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const t = ((now / 1000) * 0.7 + i / 3) % 1;
      const r = pull ? R * (1 - t) : R * t;
      const a = Math.sin(Math.PI * t) * 0.45;
      ctx.strokeStyle = `rgba(${rgb}, ${a})`;
      roundedRect(ctx, p.x - r, p.y - r, p.w + 2 * r, p.h + 2 * r, r + 7);
      ctx.stroke();
    }
    ctx.fillStyle = `rgba(${rgb}, 0.035)`;
    roundedRect(ctx, p.x - R, p.y - R, p.w + 2 * R, p.h + 2 * R, R + 7);
    ctx.fill();
    ctx.restore();
  }

  // Horseshoe magnet sitting on the platform, with PULL / PUSH written above it.
  _magnetIcon(ctx, p) {
    const pull = p.mg > 0;
    const col = pull ? '#4f7fe0' : '#e05a5a';
    const cx = p.x + p.w / 2; const base = p.y - 3;
    ctx.save();
    ctx.lineCap = 'butt';
    ctx.strokeStyle = col; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(cx, base - 12, 9, Math.PI, 0); ctx.lineTo(cx + 9, base - 3); ctx.moveTo(cx - 9, base - 12); ctx.lineTo(cx - 9, base - 3); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillRect(cx - 12, base - 6, 6, 5); ctx.fillRect(cx + 6, base - 6, 6, 5);
    ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = col;
    ctx.fillText(pull ? 'PULL' : 'PUSH', cx, base - 28);
    ctx.restore();
  }

  _clouds(ctx, top, now) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    const span = WORLD.h + 240;
    for (let k = 0; k < 7; k++) {
      const x = ((k * 211 + now * 0.004 * (1 + (k % 3) * 0.4)) % (WORLD.w + 300)) - 150;
      let y = ((k * 137 + 60) - top * 0.22) % span;
      if (y < 0) y += span;
      y -= 120;
      const s = 0.8 + (k % 3) * 0.3;
      ctx.beginPath();
      ctx.ellipse(x, y, 60 * s, 18 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 34 * s, y - 8 * s, 40 * s, 16 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x - 36 * s, y - 4 * s, 34 * s, 14 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ICE mode: a glassy blue coat, snow on top, icicles below and moving glints. Looks only.
  _iceCoat(ctx, p, now) {
    if (p.fall) return;
    const { x, y, w, h } = p;
    ctx.save();
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(235,251,255,0.95)');
    g.addColorStop(1, 'rgba(120,196,240,0.85)');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#5aa9d8';
    ctx.lineWidth = 3;
    roundedRect(ctx, x, y, w, h, 7);
    ctx.fill(); ctx.stroke();

    ctx.fillStyle = 'rgba(190,232,255,0.9)';          // icicles
    for (let i = 0, ix = x + 10; ix < x + w - 8; i++, ix += 19) {
      const len = 6 + ((p.id * 7 + i * 5) % 11);
      ctx.beginPath();
      ctx.moveTo(ix - 4, y + h); ctx.lineTo(ix, y + h + len); ctx.lineTo(ix + 4, y + h);
      ctx.fill();
    }

    ctx.fillStyle = '#ffffff';                        // snow cap
    ctx.beginPath();
    ctx.moveTo(x + 3, y + 3);
    const bumps = Math.max(2, Math.round(w / 24));
    for (let i = 0; i < bumps; i++) {
      const a = x + 3 + (i * (w - 6)) / bumps;
      const b = x + 3 + ((i + 1) * (w - 6)) / bumps;
      ctx.quadraticCurveTo((a + b) / 2, y - 6, b, y + 3);
    }
    ctx.fill();

    ctx.beginPath(); roundedRect(ctx, x, y, w, h, 7); ctx.clip();   // sliding shine
    const shine = x - 30 + ((now * 0.12 + p.id * 97) % (w + 220));
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.moveTo(shine, y + h); ctx.lineTo(shine + 12, y); ctx.lineTo(shine + 22, y); ctx.lineTo(shine + 10, y + h);
    ctx.fill();
    ctx.restore();
  }

  _platform(ctx, p, now) {
    const [fill, stroke] = p.kind === K.START ? START_COLORS : (KIND_COLORS[p.kind] || PLATFORM_COLORS[p.id % PLATFORM_COLORS.length]);
    let ox = 0; let oy = 0; let alpha = 1; let strokeColor = stroke; let scale = 1;

    if (p.kind === K.FRAGILE && p.timer !== null && !p.fall) {
      const k = 1 - Math.max(0, p.timer) / 1.5;                        // 0 -> 1 until it drops
      ox = Math.sin(now * 0.06 + p.id) * (1 + k * 3.5);
      oy = Math.cos(now * 0.07 + p.id) * (0.5 + k * 1.5);
      strokeColor = '#e08a8a';
    }
    if (p.fall) alpha = 0.75;
    if (p.age < 0.25 && p.kind !== K.START) {
      const t = p.age / 0.25;
      scale = 0.4 + 0.6 * (1 - Math.pow(1 - t, 3));
      alpha = Math.min(alpha, 0.4 + 0.6 * t);
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x + p.w / 2 + ox, p.y + p.h / 2 + oy);
    ctx.scale(scale, scale);
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 3;
    roundedRect(ctx, -p.w / 2, -p.h / 2, p.w, p.h, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';       // soft light strip on top
    roundedRect(ctx, -p.w / 2 + 6, -p.h / 2 + 4, p.w - 12, 4, 2);
    ctx.fill();

    // little marks so each kind is readable at a glance
    ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (p.kind === K.MOVING) {
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * 12, 1); ctx.lineTo(s * 20, 1); ctx.moveTo(s * 16, -3); ctx.lineTo(s * 20, 1); ctx.lineTo(s * 16, 5);
        ctx.stroke();
      }
    } else if (p.kind === K.SLIPPERY) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      for (let x = -p.w / 2 + 14; x < p.w / 2 - 10; x += 26) { ctx.beginPath(); ctx.moveTo(x, 3); ctx.lineTo(x + 9, -1); ctx.stroke(); }
    } else if (p.kind === K.FRAGILE) {
      ctx.beginPath();
      ctx.moveTo(-6, -p.h / 2 + 2); ctx.lineTo(-2, 0); ctx.lineTo(-8, p.h / 2 - 2);
      ctx.moveTo(10, -p.h / 2 + 2); ctx.lineTo(6, 2); ctx.lineTo(12, p.h / 2 - 2);
      ctx.stroke();
    }
    ctx.restore();
    if (p.mg && !p.fall && p.age >= 0.25) this._magnetIcon(ctx, p);
  }
}
