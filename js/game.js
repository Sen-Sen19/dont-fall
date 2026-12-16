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
    hint.textContent = isHost ? 'You are the host. Keep this tab open and visible.' : '';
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
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this._raf);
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

  _loop(now) {
    if (!this.running) return;
    const frame = Math.min(0.25, (now - this._last) / 1000);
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
    const view = this.match ? this.match.view() : this.client.view(now);
    this.renderer.draw(view, this.localId, now);
    this.hud.update(view, {
      localId: this.localId,
      isHost: this.isHost,
      ready: this.getReady(),
      connLost: !this.isHost && this.client.hasState && now - this.client.latestAt > 1200,
    });
    this._raf = requestAnimationFrame(this._loop);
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
    const input = this.scramble.apply(this.input.read());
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

  // Send keys only when they change, plus a small heartbeat so the host knows we are here.
  _sendInput(input, now) {
    const key = `${input.l}${input.r}${input.j}`;
    if (key !== this._lastKey || now - this._lastSend > GAME.INPUT_HEARTBEAT_MS) {
      this.net.sendToHost({ type: MSG.INPUT, l: input.l, r: input.r, j: input.j });
      this._lastKey = key;
      this._lastSend = now;
    }
  }
}