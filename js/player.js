// Drawing a player and the marker. (Movement lives in physics.js.)
//
// The inverted triangle is only drawn above YOUR OWN character.
// Other players do not get one, so the triangle tells you which one is you.

import { getColor, isHeadHat } from './config.js';

const MARKER_WIDTH = 20;
const MARKER_HEIGHT = 14;
const MARKER_GAP = 8;   // space between the tip and the head

export function drawPlayer(ctx, p) {
  const color = getColor(p.colorId);
  ctx.fillStyle = color.hex;
  ctx.strokeStyle = color.dark;
  ctx.lineWidth = 2.5;
  roundedRect(ctx, p.x, p.y, p.w, p.h, 8);
  ctx.fill();
  ctx.stroke();

  // Two little eyes that look the way you move.
  const look = Math.max(-1, Math.min(1, p.vx / 300)) * 2.5;
  ctx.fillStyle = '#4b4358';
  ctx.beginPath();
  ctx.arc(p.x + p.w * 0.34 + look, p.y + p.h * 0.4, 2.8, 0, Math.PI * 2);
  ctx.arc(p.x + p.w * 0.66 + look, p.y + p.h * 0.4, 2.8, 0, Math.PI * 2);
  ctx.fill();
}

// Draw this AFTER all characters so nothing can cover it.
export function drawLocalMarker(ctx, p, now) {
  const color = getColor(p.colorId);
  const bob = Math.sin(now / 260) * 2; // tiny bob
  const cx = p.x + p.w / 2;
  const tipY = p.y - MARKER_GAP - (isHeadHat(p.hat) ? 12 : 0) + bob;   // higher when wearing a hat
  const topY = tipY - MARKER_HEIGHT;

  ctx.beginPath();
  ctx.moveTo(cx - MARKER_WIDTH / 2, topY);
  ctx.lineTo(cx + MARKER_WIDTH / 2, topY);
  ctx.lineTo(cx, tipY);
  ctx.closePath();

  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(75, 67, 88, 0.6)';
  ctx.stroke();
  ctx.fillStyle = color.dark;
  ctx.fill();
}

export function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
