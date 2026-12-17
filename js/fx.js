// Small particle system (drawn with plain canvas shapes). Purely visual: nothing here affects gameplay.

const MAX = 380;
const rand = (a, b) => a + Math.random() * (b - a);

export class Particles {
  constructor() { this.list = []; }

  clear() { this.list.length = 0; }

  add(p) {
    if (this.list.length >= MAX) this.list.shift();
    this.list.push({ vx: 0, vy: 0, g: 0, drag: 0, r: 3, life: 0.6, max: 0.6, kind: 'dot', color: '#fff', glow: 0, ...p, max: p.life ?? 0.6 });
  }

  update(dt) {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i];
      p.life -= dt;
      if (p.life <= 0) { l[i] = l[l.length - 1]; l.pop(); continue; }
      p.vy += p.g * dt;
      if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  draw(ctx) {
    for (const p of this.list) {
      const u = Math.max(0, p.life / p.max);
      ctx.globalAlpha = Math.min(1, u * 1.6);
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;
      if (p.glow) { ctx.shadowColor = p.color; ctx.shadowBlur = p.glow; }
      if (p.kind === 'ring') {
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1.6 - u), 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'text') {
        ctx.font = '800 17px Fredoka, system-ui, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 4; ctx.lineJoin = 'round';
        ctx.strokeStyle = '#ffffff';
        ctx.strokeText(p.text, p.x, p.y);
        ctx.fillText(p.text, p.x, p.y);
      } else if (p.kind === 'star') {
        const r = p.r * (0.5 + u * 0.7);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x + r * 0.3, p.y - r * 0.3); ctx.lineTo(p.x + r, p.y);
        ctx.lineTo(p.x + r * 0.3, p.y + r * 0.3); ctx.lineTo(p.x, p.y + r); ctx.lineTo(p.x - r * 0.3, p.y + r * 0.3);
        ctx.lineTo(p.x - r, p.y); ctx.lineTo(p.x - r * 0.3, p.y - r * 0.3);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.5, p.r * (p.shrink ? u : 1)), 0, Math.PI * 2);
        ctx.fill();
      }
      if (p.glow) ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
  }

  // ----- emitters -----

  splash(x, y, lava) {
    const color = lava ? '#ffb59a' : '#bfeef5';
    for (let i = 0; i < 16; i++) {
      this.add({ x: x + rand(-8, 8), y, vx: rand(-110, 110), vy: rand(-430, -150), g: 1100, r: rand(2, 4.8), life: rand(0.5, 0.9), color, shrink: true, glow: lava ? 8 : 0 });
    }
    this.add({ x, y, kind: 'ring', r: 16, life: 0.5, color: lava ? '#ffd6a5' : '#ffffff' });
  }

  dust(x, y, power = 1) {
    for (let i = 0; i < 5 + power * 4; i++) {
      const s = i % 2 ? 1 : -1;
      this.add({ x: x + rand(-10, 10), y: y - 2, vx: s * rand(30, 110) * power, vy: rand(-60, -10), drag: 4, r: rand(2, 4), life: rand(0.25, 0.45), color: 'rgba(255,255,255,0.85)', shrink: true });
    }
  }

  sparkle(x, y) {
    const cols = ['#fff3a8', '#ffd0e4', '#c9f0ff', '#d9ffd0'];
    for (let i = 0; i < 12; i++) {
      this.add({ x: x + rand(-12, 12), y: y + rand(-12, 8), vx: rand(-90, 90), vy: rand(-170, -40), g: 250, kind: 'star', r: rand(4, 8), life: rand(0.6, 1.0), color: cols[i % cols.length] });
    }
  }

  // Coin picked up: a few gold stars and a floating "+1".
  coin(x, y, value = 1) {
    for (let i = 0; i < 7; i++) {
      this.add({ x: x + rand(-6, 6), y: y + rand(-6, 6), vx: rand(-80, 80), vy: rand(-150, -40), g: 320, kind: 'star', r: rand(3, 6), life: rand(0.35, 0.65), color: i % 2 ? '#ffd23f' : '#fff3a8' });
    }
    this.add({ x, y: y - 16, vy: -70, drag: 1.5, kind: 'text', text: `+${value}`, life: 0.9, color: '#c98f00' });
  }

  // A fallen player is let go: a soft white puff.
  poof(x, y) {
    for (let i = 0; i < 14; i++) {
      this.add({ x: x + rand(-10, 10), y: y + rand(-10, 10), vx: rand(-90, 90), vy: rand(-120, -10), drag: 2.2, r: rand(4, 9), life: rand(0.5, 0.9), color: 'rgba(255,255,255,0.9)', shrink: true });
    }
    this.add({ x, y, kind: 'ring', r: 18, life: 0.6, color: '#ffffff' });
  }

  spark(x, y) {
    for (let i = 0; i < 3; i++) {
      this.add({ x, y, vx: rand(-90, 90), vy: rand(-90, 10), g: 500, r: 1.6, life: rand(0.15, 0.3), color: '#ffe3a6', glow: 6 });
    }
  }

  ember(x, y) {
    this.add({ x, y, vx: rand(-14, 14), vy: rand(-70, -30), g: -10, r: rand(1.5, 3), life: rand(0.8, 1.5), color: '#ffe0a8', glow: 10, shrink: true });
  }

  droplet(x, y) {
    this.add({ x, y, vx: rand(-25, 25), vy: rand(-190, -110), g: 900, r: rand(1.6, 3), life: rand(0.5, 0.8), color: '#dff8fb', shrink: true });
  }
}
