// Runs one match on this computer.
//   HOST   : runs the real game (Match), sends snapshots, reads inputs from clients.
//   CLIENT : sends its keys to the host, draws what the host sends.

import { GAME, MSG } from './config.js';
import { Match } from './rounds.js';
import { encodeSnapshot, ClientSim } from './netsync.js';
import { Input } from './input.js';
import { Scramble } from './scramble.js';
import { TWISTS } from './modes.js';
import { Renderer } from './renderer.js';
import { Hud } from './hud.js';
import { toast } from './ui.js';
import { soloSettings, showSoloPicker } from './solotest.js';
import { startTicker } from './ticker.js';
import { musicCue } from './music.js';

export class Game {
  constructor(canvas, { net, onPlayAgain, onReturn, onMatchOver, getReady }) {
    this.onMatchOver = onMatchOver || (() => {});
    this.getReady = getReady || (() => null);
    this.net = net;
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.input = new Input();
    this.scramble = new Scramble();
    this._scrEl = null;
    this._scrVersion = -1;
    this.hud = new Hud({ onPlayAgain, onReturn });

    this.running = false;
    this.isHost = false;
    this.localId = null;
    this.roster = [];
    this.match = null;     // host only
    this.client = null;    // client only

    this._raf = 0;
    this._ticker = null;   // host only: steps the game while the tab is hidden
    this._last = 0;
    this._acc = 0;
    this._tick = 0;
    this._lastKey = '';
    this._lastSend = 0;
    this._loop = this._loop.bind(this);
    this._onResize = () => this.renderer.resize();
    // Any layout change (rotating the phone, fullscreen on / off) must re-fit the canvas.
    this._ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.renderer.resize()) : null;
  }

  start(roster, localId, isHost) {
    this.stop();
    this.roster = roster;
    this.localId = localId;
    this.isHost = isHost;
    const solo = localId === 'solo-me';
    this.match = isHost ? new Match(roster, solo ? soloSettings.mode : '') : null;
    showSoloPicker(solo, (id) => this.match && this.match.forceTwist(id));
    this.client = isHost ? null : new ClientSim(roster, localId);
    this._tick = 0;
    this._acc = 0;
    this._lastKey = '';
    this._lastSend = 0;
    this._overSent = false;

    const hint = document.getElementById('game-hint');
    hint.textContent = isHost ? 'You are the host. Keep this tab open.' : '';
    // The top bar is hidden in the compact layout, so say it once as a toast there.
    if (isHost && document.body.classList.contains('immersive')) toast('You are the host. Keep this tab open.');
    this.hud.reset();
    this.scramble.reset();
    this._scrEl = document.getElementById('hud-scramble');
    this._scrVersion = -1;
    this.renderer.reset();
    this.input.attach();
    window.addEventListener('resize', this._onResize);
    if (this._ro) this._ro.observe(this.canvas);
    this.running = true;
    this.renderer.resize();
    this._last = performance.now();
    this._raf = requestAnimationFrame(this._loop);
    if (isHost) {
      this._ticker = startTicker(() => {
        if (this.running && document.hidden) this._advance(performance.now());
      }, 1000 * GAME.STEP);
    }
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this._raf);
    if (this._ticker) this._ticker.stop();
    this._ticker = null;
    this.input.detach();
    window.removeEventListener('resize', this._onResize);
    if (this._ro) this._ro.disconnect();
    this.match = null;
    this.client = null;
  }

  // Host: a player left, so take them out of the match.
  syncRoster(roster) {
    if (!this.match) return;
    const ids = new Set(roster.map((p) => p.id));
    this.match.bodies.forEach((b) => { if (!ids.has(b.id)) this.match.removePlayer(b.id); });
  }

  onMessage(from, msg) {
    if (this.match && msg.type === MSG.INPUT) {
      this.match.setInput(from, msg);
    } else if (this.match && msg.type === MSG.EMOTE) {
      this.match.emote(from, msg.k);
    } else if (this.client && msg.type === MSG.SNAPSHOT) {
      this.client.push(msg, performance.now());
    }
  }

  // Runs the game up to `now`. Called by the drawing loop, and by the ticker while the tab is hidden.
  _advance(now) {
    const frame = Math.max(0, Math.min(0.25, (now - this._last) / 1000));
    this._last = now;
    this._acc += frame;

    let steps = 0;
    while (this._acc >= GAME.STEP && steps < 8) {
      this._step(GAME.STEP, now);
      this._acc -= GAME.STEP;
      steps++;
    }
    if (steps === 8) this._acc = 0; // too far behind: skip ahead

    if (this.match && this.match.phase === 'over' && !this._overSent) { this._overSent = true; this.onMatchOver(); }
  }

  _loop(now) {
    if (!this.running) return;
    this._advance(now);
    const view = this.match ? this.match.view() : this.client.view(now);
    this.renderer.draw(view, this.localId, now);
    this._showBrace(view);
    musicCue(view, this.localId);
    this.hud.update(view, {
      localId: this.localId,
      isHost: this.isHost,
      ready: this.getReady(),
      connLost: !this.isHost && this.client.hasState && now - this.client.latestAt > 1200,
    });
    this._raf = requestAnimationFrame(this._loop);
  }

  // The brace button fills with how much grip is left.
  _showBrace(view) {
    const el = document.getElementById('btn-brace');
    const me = view && view.players.find((p) => p.id === this.localId);
    if (!el || !me) return;
    el.style.setProperty('--charge', `${Math.round((me.brace ?? 1) * 100)}%`);
    el.classList.toggle('is-resting', !!me.braceRest);
  }

  // Host: a disconnected player came back. Returns the player list in match order.
  rejoin(oldId, newId) {
    if (!this.match || !this.match.rejoin(oldId, newId)) return null;
    return this.match.bodies.map((b) => ({ id: b.id, name: b.name, colorId: b.colorId, hat: b.hat }));
  }

  // True while this stage's mode is CONTROL SCRAMBLE (host: from the match, client: from the last snapshot).
  _scrambleOn() {
    const tw = this.match ? this.match.twist : (this.client && this.client.latest ? TWISTS[this.client.latest.tw] : null);
    return !!tw && tw.id === 'scramble';
  }

  // Shows the current scrambled mapping (and flashes it when it changes) so nobody is guessing.
  _showScramble() {
    const el = this._scrEl;
    if (!el) return;
    const text = this.scramble.describe();
    if (!text) {
      if (this._scrVersion !== -1) { el.hidden = true; this._scrVersion = -1; }
      return;
    }
    if (this._scrVersion === this.scramble.version) return;
    this._scrVersion = this.scramble.version;
    el.textContent = `🔀 ${text}`;
    el.hidden = false;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }

  _step(dt, now) {
    const cleared = this.match ? this.match.stagesCleared : this.client?.latest?.sg[3];
    this.scramble.update(this._scrambleOn(), cleared);
    this._showScramble();
    const ghost = this._localGhost();
    this.input.setGhost(ghost);
    const raw = this.input.read();
    const input = ghost ? raw : { ...this.scramble.apply(raw), b: raw.b };   // brace is never scrambled      // ghosts fly freely: no scrambled controls
    for (const k of this.input.takeEmotes()) {      // quick emotes / pings (keys 1-6, or the buttons)
      if (this.match) this.match.emote(this.localId, k);
      else this.net.sendToHost({ type: MSG.EMOTE, k });
    }
    if (this.match) {
      this.match.setInput(this.localId, input);
      this.match.update(dt);
      this._tick++;
      if (this._tick % GAME.SNAPSHOT_EVERY === 0) this.net.broadcast(encodeSnapshot(this.match, this._tick));
    } else {
      this.client.update(dt, input, now);
      this._sendInput(input, now);
    }
  }

  // Is the local player a ghost right now? (host: from the match, client: from the last snapshot)
  _localGhost() {
    if (this.match) { const b = this.match.byId.get(this.localId); return !!b && b.ghost && !b.left; }
    const h = this.client && this.client.latest ? this.client.latest.ps[this.client.localIndex] : null;
    return !!h && h[13] === 1 && !h[10];
  }

  // Send keys only when they change, plus a small heartbeat so the host knows we are here.
  // A ghost also sends its stick (ax, ay), rounded to 0.1 so a smooth joystick does not flood the network.
  _sendInput(input, now) {
    const q = (v) => Math.round(v * 10) / 10;
    const ghost = this.input.ghost;
    const msg = { type: MSG.INPUT, l: input.l, r: input.r, j: input.j, b: input.b };
    if (ghost) { msg.ax = q(input.ax || 0); msg.ay = q(input.ay || 0); }
    const key = `${input.l}${input.r}${input.j}${input.b}${ghost ? `|${msg.ax}|${msg.ay}` : ''}`;
    if (key !== this._lastKey || now - this._lastSend > GAME.INPUT_HEARTBEAT_MS) {
      this.net.sendToHost(msg);
      this._lastKey = key;
      this._lastSend = now;
    }
  }
}