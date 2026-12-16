// The "director": turns what the host says is happening (the view) into animation, particles and sound.
// Everything here is cosmetic and runs on every computer (host included) from the same synced view,
// so sounds and effects always match real gameplay events. No gameplay logic in here.

import { PSTATE, PLATFORM_KIND as K, HAZARD, CHAIN, WORLD, EMOTES, EMOTE, getColor } from './config.js';
import { Animator, drawLabel, statusOf } from './anim.js';
import { Particles } from './fx.js';
import { Sfx } from './audio.js';
import { ChainView, platformUnder } from './chainview.js';
import { drawLiquid, surfaceY } from './liquid.js';
import { drawLocalMarker, roundedRect } from './player.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Presentation {
  constructor() {
    this.sfx = new Sfx();
    this.fx = new Particles();
    this.chain = new ChainView();
    this.anims = new Map();
    this.prev = new Map();
    this.prevT = new Map();
    this.ghosts = [];
    this.last = 0;
    this.round = -1;
    this.windKind = 0;
    this.windWarn = 0;
    this.ember = 0;
    this.sparkAt = 0;
    this.ctxCache = new Map();
    this.camTop = 0;
    this.emoteSeen = new Map();   // player id -> emote seconds left last frame (to hear a NEW emote)
  }

  reset() {
    this.emoteSeen.clear();
    this.anims.clear(); this.prev.clear(); this.prevT.clear(); this.ghosts.length = 0;
    this.fx.clear(); this.chain.reset(); this.round = -1; this.last = 0;
  }

  _anim(id, i) {
    let a = this.anims.get(id);
    if (!a) { a = new Animator(i * 1.7); this.anims.set(id, a); }
    return a;
  }

  update(view, localId, now) {
    if (!view) return;
    const dt = this.last ? clamp((now - this.last) / 1000, 0.001, 0.05) : 0.016;
    this.last = now;
    if (view.stage.n !== this.round) { this.round = view.stage.n; this.fx.clear(); this.ghosts.length = 0; this.prev.clear(); this.prevT.clear(); }

    const lava = view.mode.id === 'lava';
    const camBottom = this.camTop + WORLD.h;
    const byId = new Map(view.players.map((p) => [p.id, p]));
    const hz = view.hazard;
    const activePhase = view.phase === 'active';

    // links per player: pull direction and strongest anchor above
    const info = new Map(view.players.map((p) => [p.id, { px: 0, py: 0, anchor: null, anchorT: 0, mate: null }]));
    let maxT = 0; let maxMid = null;
    for (const l of view.links) {
      const A = byId.get(l.a); const B = byId.get(l.b);
      if (!A || !B || A.gone || B.gone) continue;
      for (const [me, o] of [[A, B], [B, A]]) {
        const inf = info.get(me.id);
        const dx = (o.x + o.w / 2) - (me.x + me.w / 2); const dy = (o.y + o.h / 2) - (me.y + me.h / 2);
        const d = Math.hypot(dx, dy) || 1;
        inf.px += (dx / d) * l.T; inf.py += (dy / d) * l.T;
        inf.mate = inf.mate || { x: o.x + o.w / 2, y: o.y + o.h / 2 };
        if (dy < -6 && l.T >= inf.anchorT) { inf.anchor = { dx, dy }; inf.anchorT = l.T; }
      }
      // tension events
      const key = `${l.a}|${l.b}`;
      const pT = this.prevT.get(key) ?? 0;
      const midX = (A.x + B.x) / 2 + A.w / 2; const midY = (A.y + B.y) / 2 + A.h / 2;
      if (l.T > 0.55 && pT < 0.3) {
        this.sfx.play('clink', 0.7, key);
        this.fx.spark(midX, midY);
        const aa = this._anim(A.id, 0); const ab = this._anim(B.id, 0);
        aa.onTaut(B.x - A.x, B.y - A.y); ab.onTaut(A.x - B.x, A.y - B.y);
      }
      this.prevT.set(key, l.T);
      if (l.T > maxT) { maxT = l.T; maxMid = { x: midX, y: midY }; }
    }
    if (maxT > CHAIN.HEAVY_AT) {
      this.sfx.play('rattle', clamp((maxT - 0.6) / 2.5, 0.25, 1));
      if (maxT > CHAIN.CRITICAL_AT && now - this.sparkAt > 140) { this.sparkAt = now; this.fx.spark(maxMid.x, maxMid.y); }
    }

    // players
    view.players.forEach((p, i) => {
      const prev = this.prev.get(p.id);
      const me = p.id === localId;
      const vol = me ? 1 : 0.55;
      if (prev && !prev.alive && p.alive) {                            // rescued: fresh animation + sparkle
        this.anims.delete(p.id);
        this.fx.sparkle(p.x + p.w / 2, p.y + 6);
        this.sfx.play('rescue', 1, p.id);
      }
      const a = this._anim(p.id, i);
      if (prev) {
        if (prev.alive && p.dead) {                                    // touched by the hazard: splash / bubbling, once
          this.fx.splash(clamp(p.x + p.w / 2, 10, WORLD.w - 10), hz.y, lava);
          this.sfx.play(p.deadBy === 'lava' ? 'bubble' : 'splash', 0.9, p.id);
        }
        if (p.alive) {
          if (prev.onGround && !p.onGround && p.vy < -150 && p.state !== PSTATE.HANGING && p.state !== PSTATE.RECOVERING) {
            a.onJump(); this.sfx.play('jump', vol, p.id);
          }
          if (!prev.onGround && p.onGround && prev.vy > 180) {
            a.onLand(prev.vy); this.fx.dust(p.x + p.w / 2, p.y + p.h, clamp(prev.vy / 700, 0.3, 1));
            this.sfx.play('land', vol * clamp(prev.vy / 600, 0.4, 1), p.id);
          }
          if (p.state === PSTATE.FALLING && prev.state !== PSTATE.FALLING) this.sfx.play('fall', vol, p.id);
          if ((prev.state === PSTATE.HANGING || prev.state === PSTATE.RECOVERING) && p.onGround) {
            a.onRescue(); this.fx.sparkle(p.x + p.w / 2, p.y + 6); this.sfx.play('rescue', vol, p.id);
          }
          if (prev.state === PSTATE.RECOVERING && p.state !== PSTATE.RECOVERING && !p.onGround) { /* climb ended */ }
          if (p.state === PSTATE.RECOVERING && prev.state !== PSTATE.RECOVERING) { this.sfx.play('climb', vol * 0.8, p.id); a.sqv += 4; }
          const under = p.onGround ? platformUnder(p, view.platforms) : null;
          if (under && under.kind === K.SLIPPERY && Math.abs(p.vx) > 170) this.sfx.play('slip', vol * 0.6, p.id);
        }
      }
      this.prev.set(p.id, { alive: p.alive, onGround: p.onGround, vy: p.vy, state: p.state });
      if (p.gone) return;

      // animation context
      const inf = info.get(p.id);
      const under = p.onGround ? platformUnder(p, view.platforms) : null;
      let nearEdge = false;
      if (under) nearEdge = Math.min(p.x + p.w / 2 - under.x, under.x + under.w - (p.x + p.w / 2)) < 22;
      let landing = null;
      if (!p.onGround) {
        let bd = 170;
        for (const q of view.platforms) {
          if (q.fall || q.y < p.y + p.h - 4) continue;
          const dx = Math.max(0, Math.abs(q.x + q.w / 2 - (p.x + p.w / 2)) - q.w / 2);
          if (dx + (q.y - p.y) * 0.4 < bd) { bd = dx + (q.y - p.y) * 0.4; landing = { x: q.x + q.w / 2, y: q.y }; }
        }
      }
      const ax = inf.anchor ? inf.anchor.dx : 0; const ay = inf.anchor ? inf.anchor.dy : -1;
      (p.dead ? a.updateDead : a.update).call(a, dt, p, {
        load: p.load || 0, pullX: inf.px, pullY: inf.py, wind: view.wind.speed,
        slippery: !!(under && under.kind === K.SLIPPERY), nearEdge,
        nearHazard: activePhase && hz.y - (p.y + p.h) < HAZARD.DANGER_PX,
        anchorAngle: Math.atan2(ax, -ay), anchorDx: ax, landing, teammate: inf.mate,
      });
    });

    // wind sounds
    const w = view.wind;
    if (w.warn && !this.windWarn) this.sfx.play('warn', 0.8);
    if (w.kind !== this.windKind && w.kind > 0) this.sfx.play('whoosh', w.kind === 1 ? 0.3 : w.kind === 2 ? 0.7 : 1);
    this.windKind = w.kind; this.windWarn = w.warn;

    // liquid ambience
    if (hz.y < camBottom + 40) {
      this.ember += dt * (lava ? 9 : 2);
      while (this.ember >= 1) {
        this.ember -= 1;
        const x = Math.random() * WORLD.w;
        const y = surfaceY(hz.y, x, now / 1000, lava);
        if (lava) this.fx.ember(x, y); else this.fx.droplet(x, y);
      }
    }
    this.fx.update(dt);
  }

  drawBackdrop(ctx, view, now) {
    // directional wind streaks (more and faster as the wind grows; faint ones during the warning)
    const w = view.wind;
    const speed = Math.abs(w.speed);
    const warn = w.warn > 0;
    if (speed < 5 && !warn) return;
    const dir = w.speed !== 0 ? Math.sign(w.speed) : (this._warnDir = this._warnDir || 1);
    if (w.speed !== 0) this._warnDir = dir;
    const count = warn ? 8 : speed > 300 ? 34 : speed > 100 ? 18 : 7;
    const alpha = warn ? 0.28 : clamp(0.25 + speed / 500, 0.25, 0.8);
    const t = now / 1000;
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    const v = (warn ? 220 : 260 + speed * 1.8);
    for (let k = 0; k < count; k++) {
      const span = WORLD.w + 400;
      let x = (t * v * (0.8 + (k % 4) * 0.15) * dir + k * 151) % span;
      if (x < 0) x += span;
      x -= 200;
      const y = 30 + ((k * 61) % 640) + Math.sin(t * 2 + k) * 6;
      const len = 36 + (k % 3) * 22 + speed * 0.12;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - len * dir, y); ctx.stroke();
    }
    ctx.restore();
  }

  drawChains(ctx, view, now) { this.chain.draw(ctx, view, now, clamp((now - (this._cdt || now)) / 1000, 0.001, 0.05)); this._cdt = now; }

  drawPlayers(ctx, view, localId, now) {
    const shown = view.players.filter((p) => !p.gone).sort((a, b) => (b.dead - a.dead) || ((a.id === localId) - (b.id === localId)));
    for (const p of shown) this._anim(p.id, 0).draw(ctx, p, now);
  }

  drawLiquid(ctx, view, now) { drawLiquid(ctx, view.hazard, view.mode, now, this.camTop); }

  drawParticles(ctx) { this.fx.draw(ctx); }

  drawLabels(ctx, view, localId, now) {
    const placed = [];
    const alive = view.players.filter((p) => !p.gone && (p.alive || p.dead)).sort((a, b) => a.x - b.x);
    for (const p of alive) {
      const a = this._anim(p.id, 0);
      const hanging = p.state === PSTATE.HANGING || p.state === PSTATE.RECOVERING;
      const sy = 1 + a.sq * 0.34;
      const headY = (hanging ? p.y - 12 : p.y + p.h - p.h * sy) - 6 - (p.hat ? 8 : 0) - (p.id === localId ? 20 : 0);
      drawLabel(ctx, p.name, p.x + p.w / 2 + Math.sin(a.lean) * 4, headY, statusOf(p, p.load || 0), p.colorId, now, placed, p.dead ? 0.8 : 1, this.camTop);
    }
    const me = alive.find((p) => p.id === localId && p.alive);
    if (me) drawLocalMarker(ctx, me, now);
    this._drawEmotes(ctx, view, localId);
  }

  // Speech bubbles for quick emotes / pings (WAIT!, JUMP!, PULL!...). They pop in, float up a little and fade out.
  _drawEmotes(ctx, view, localId) {
    for (const p of view.players) {
      const left = p.gone ? 0 : (p.emoteT || 0);
      const was = this.emoteSeen.get(p.id) || 0;
      this.emoteSeen.set(p.id, left);
      if (left <= 0 || !p.emote) continue;
      const def = EMOTES[p.emote - 1];
      if (!def) continue;
      if (left > was + 0.3) this.sfx.play('clink', 0.45, `emote${p.id}`);

      const age = Math.max(0, EMOTE.DURATION - left);
      const pop = Math.min(1, age / 0.18);
      const scale = 0.5 + 0.5 * (1 - Math.pow(1 - pop, 3)) + (age < 0.18 ? 0.12 * Math.sin(pop * Math.PI) : 0);
      const alpha = Math.min(1, left / 0.4);
      const rise = Math.min(1, age / 0.6) * 10;
      const text = def.text;
      const dir = def.id === 'left' ? -1 : def.id === 'right' ? 1 : 0;
      ctx.save();
      ctx.font = '700 17px Fredoka, system-ui, sans-serif';
      const tw = text ? ctx.measureText(text).width : 0;
      const w = dir ? 52 : 34 + tw + (text ? 8 : 0);
      const h = 32;
      let cx = p.x + p.w / 2;
      cx = Math.max(w / 2 + 4, Math.min(WORLD.w - w / 2 - 4, cx));
      let by = p.y - 40 - rise - (p.id === localId ? 22 : 0);        // bubble bottom
      by = Math.max(this.camTop + h + 6, by);
      if (dir) cx += dir * Math.sin(age * 9) * 4;                  // arrow nudges the way it points
      ctx.translate(cx, by);
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha;
      const color = getColor(p.colorId);
      ctx.shadowColor = 'rgba(70, 55, 90, 0.25)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#ffffff';
      roundedRect(ctx, -w / 2, -h, w, h, 16);
      ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.lineWidth = 2.5; ctx.strokeStyle = color.dark;
      ctx.stroke();
      ctx.beginPath();                                             // little tail pointing at the head
      ctx.moveTo(-6, -1); ctx.lineTo(0, 7); ctx.lineTo(6, -1);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      ctx.font = dir ? '24px sans-serif' : '20px sans-serif';
      ctx.fillStyle = '#4b4358';
      if (dir) { ctx.textAlign = 'center'; ctx.fillText(def.icon, 0, -h / 2 + 2); }
      else ctx.fillText(def.icon, -w / 2 + 9, -h / 2 + 1);
      if (text) {
        ctx.font = '700 17px Fredoka, system-ui, sans-serif';
        ctx.fillStyle = color.dark;
        ctx.fillText(text, -w / 2 + 34, -h / 2 + 1);
      }
      ctx.restore();
    }
  }
}