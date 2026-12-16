// Shared physics. The host runs it for everyone; a client runs it only to
// predict its OWN character so controls feel instant.
// No DOM code in here.

import { WORLD } from './config.js';

export const ZERO_INPUT = Object.freeze({ l: 0, r: 0, j: 0 });

const COYOTE = 0.09;          // can still jump this long after walking off an edge
const TERMINAL_SPEED = 1500;  // max fall speed
const KNOCK = 150;            // side bump: push each player apart
const SHOVE = 210;            // landing on a head: slide off sideways
const BOUNCE = 260;           // landing on a head: small hop up
const MAX_SIDE_SPEED = 560;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function approach(v, target, delta) {
  if (v < target) return Math.min(v + delta, target);
  if (v > target) return Math.max(v - delta, target);
  return v;
}

// A "body" has: x, y, w, h, vx, vy, onGround, coyote, standingOn
export function stepBody(b, input, env, platforms, dt) {
  const dir = (input.r ? 1 : 0) - (input.l ? 1 : 0);
  const grounded = b.onGround;

  // Horizontal: move toward a target speed. Wind shifts the target.
  const accel = grounded ? env.groundAccel : env.airAccel;
  const decel = grounded ? env.groundDecel : env.airDecel;
  const wind = env.wind * (grounded ? env.windGround : 1);
  const target = dir * env.maxSpeed + wind + (b.mx || 0);   // b.mx: magnet pull / push (magnet.js)
  b.vx = approach(b.vx, target, (dir !== 0 ? accel : decel) * dt);

  // Jump: only from the ground (or a moment after leaving it). No air jumps.
  b.coyote = grounded ? COYOTE : Math.max(0, b.coyote - dt);
  if (input.j && b.coyote > 0) {
    b.vy = -env.jump * (env.jumpScale == null ? 1 : env.jumpScale);
    b.coyote = 0;
  }

  b.vy = Math.min(TERMINAL_SPEED, b.vy + (env.gravity + (b.my || 0)) * dt);

  const prevBottom = b.y + b.h;
  b.x += b.vx * dt;
  b.y += b.vy * dt;

  // Playable area: left, right and top walls (the bottom is the "fall" zone).
  const maxX = WORLD.w - b.w;
  if (b.x < 0) { b.x = 0; if (b.vx < 0) b.vx = 0; }
  if (b.x > maxX) { b.x = maxX; if (b.vx > 0) b.vx = 0; }

  // Platforms are "one-way": you land on top, and you can jump up through them.
  b.onGround = false;
  b.standingOn = null;
  if (b.vy >= 0) {
    const bottom = b.y + b.h;
    let best = null;
    for (const p of platforms) {
      if (b.x + b.w > p.x && b.x < p.x + p.w && prevBottom <= p.y + 1 && bottom >= p.y) {
        if (!best || p.y < best.y) best = p;
      }
    }
    if (best) {
      b.y = best.y - b.h;
      b.vy = 0;
      b.onGround = true;
      b.standingOn = best.id;
    }
  }
}

// Players are solid. Side bumps push apart; landing on a head makes you slide off.
export function resolveBodyCollisions(bodies) {
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];
      const dx = a.x + a.w / 2 - (b.x + b.w / 2);
      const dy = a.y + a.h / 2 - (b.y + b.h / 2);
      const ox = (a.w + b.w) / 2 - Math.abs(dx);
      const oy = (a.h + b.h) / 2 - Math.abs(dy);
      if (ox <= 0 || oy <= 0) continue;

      if (ox < oy || Math.abs(dy) < a.h * 0.6) bumpSide(a, b, dx, ox);
      else stackOnHead(a, b, dy, oy);
    }
  }
}

function bumpSide(a, b, dx, ox) {
  const s = dx > 0 ? 1 : dx < 0 ? -1 : (a.id < b.id ? 1 : -1); // + means a is on the right
  a.x += (s * ox) / 2;
  b.x -= (s * ox) / 2;
  const maxX = WORLD.w;
  a.x = clamp(a.x, 0, maxX - a.w);
  b.x = clamp(b.x, 0, maxX - b.w);

  // If they were running into each other, pass on half of that speed.
  const rel = (a.vx - b.vx) * s;
  if (rel < 0) {
    const imp = -rel * 0.5;
    a.vx += s * imp;
    b.vx -= s * imp;
  }
  a.vx = clamp(a.vx + s * KNOCK, -MAX_SIDE_SPEED, MAX_SIDE_SPEED);
  b.vx = clamp(b.vx - s * KNOCK, -MAX_SIDE_SPEED, MAX_SIDE_SPEED);
}

function stackOnHead(a, b, dy, oy) {
  const upper = dy < 0 ? a : b;
  const lower = dy < 0 ? b : a;
  const sx = upper.x + upper.w / 2 >= lower.x + lower.w / 2 ? 1 : -1;

  upper.y -= oy;
  if (upper.vy > 0) upper.vy = -BOUNCE;
  upper.onGround = false;   // a head is not ground: no jumping off it
  upper.coyote = 0;
  upper.vx = clamp(upper.vx + sx * SHOVE, -MAX_SIDE_SPEED, MAX_SIDE_SPEED);
  lower.vx = clamp(lower.vx - sx * SHOVE * 0.3, -MAX_SIDE_SPEED, MAX_SIDE_SPEED);
  if (!lower.onGround) lower.vy = Math.max(lower.vy, 0) + 140; // disrupts their landing
}
