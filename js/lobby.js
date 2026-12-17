// Lobby logic. No DOM code in here.
//
// The HOST owns the truth: the player list, colors and ready flags.
// Clients only send requests (hello, setColor, setReady).
// The host checks each request and sends the new lobby state to everyone.

import { equippedHat, savedColor } from './wallet.js';
import {
  MAX_PLAYERS, MIN_READY_TO_START, NAME_MAX_LENGTH, COLORS, COLOR_BY_ID,
  MSG, HAT_BY_ID, HATS, HELLO_TIMEOUT_MS, CONNECT_TIMEOUT_MS,
} from './config.js';

// A private id for this browser, so the host recognises a player who comes back.
function rejoinToken() {
  try {
    let t = localStorage.getItem('dontfall.token');
    if (!t) { t = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('dontfall.token', t); }
    return t;
  } catch { return ''; }
}

export class Lobby {
  constructor(network) {
    this.net = network;

    // The UI sets these callbacks.
    this.onChange = () => {};
    this.onStart = (_players) => {};
    this.onClosed = (_reason) => {};
    this.onGameMessage = (_from, _msg) => {};   // input / snapshot messages go to the game
    this.onReturnToLobby = () => {};
    this.onRejoin = (_oldId, _newId) => null;   // host: put a returning player back in the match

    this._pendingJoin = null;
    this._resetState();

    network.on('message', (from, msg) => this._onMessage(from, msg));
    network.on('peerJoined', (id) => this._onPeerJoined(id));
    network.on('peerLeft', (id) => this._onPeerLeft(id));
    network.on('hostLeft', () => this._onHostLeft());
    network.on('peererror', (err) => console.warn('[network]', err));
  }

  _resetState() {
    this.isHost = false;
    this.localId = null;
    this.hostId = null;
    this.roomCode = '';
    this.players = [];   // { id, name, colorId, ready }
    this.tokens = new Map();   // host: peer id -> rejoin token (never sent to anyone)
    this.gone = new Map();     // host: rejoin token -> player who dropped mid-match
    this.started = false;
    this.matchOver = false;
    this.solo = false;   // TEMPORARY solo test: one player, no network at all
    this.isPublic = false;   // host: shown in the public lobby list (private = code only)
  }

  // ---------- Read-only helpers ----------

  find(id) { return this.players.find((p) => p.id === id); }
  get localPlayer() { return this.find(this.localId); }
  get isFull() { return this.players.length >= MAX_PLAYERS; }
  get canPublish() { return this.isHost && !this.solo && this.net.via === 'local'; }
  get readyCount() { return this.players.filter((p) => p.ready).length; }
  get canStart() {
    return this.isHost && !this.started && this.readyCount >= MIN_READY_TO_START;
  }
  colorOwner(colorId) { return this.players.find((p) => p.colorId === colorId); }

  // ---------- Entering and leaving ----------

  async createLobby(name, isPublic = false) {
    this.net.close();
    this._resetState();
    const code = await this.net.hostRoom();
    this.isHost = true;
    this.localId = this.net.localId;
    this.hostId = this.localId;
    this.roomCode = code;
    this.players = [this._newPlayer(this.localId, name, equippedHat(), savedColor())];
    this.isPublic = !!isPublic && this.net.via === 'local';
    this._publish();
    this.onChange();
  }

  // TEMPORARY solo test. No PeerJS, no room code. You are the host and the only player.
  startSolo(name, bots = 0) {
    this.net.close();
    this._resetState();
    this.solo = true;
    this.isHost = true;
    this.localId = 'solo-me';
    this.hostId = this.localId;
    this.players = [this._newPlayer(this.localId, name, equippedHat(), savedColor())];
    this.players[0].ready = true;
    for (let i = 1; i <= Math.min(bots, MAX_PLAYERS - 1); i++) {
      this.players.push({ ...this._newPlayer(`bot-${i}`, `Bot ${i}`, i % 3 ? HATS[(i * 2) % HATS.length].id : ''), ready: true, bot: true });
    }
    this.started = true;
    this.onChange();
    this.onStart(this._roster());
  }

  async joinLobby(code, name) {
    this.net.close();
    this._resetState();
    await this.net.joinRoom(code); // throws if the room does not exist
    this.localId = this.net.localId;
    this.roomCode = code;

    // Wait for the host to accept us (first lobby state) or reject us.
    const accepted = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pendingJoin = null;
        this.net.close();
        reject(new Error('The host did not answer. Try again.'));
      }, CONNECT_TIMEOUT_MS);
      this._pendingJoin = {
        resolve: () => { clearTimeout(timer); this._pendingJoin = null; resolve(); },
        reject: (err) => { clearTimeout(timer); this._pendingJoin = null; reject(err); },
      };
    });
    this.net.sendToHost({ type: MSG.HELLO, name, hat: equippedHat(), color: savedColor(), token: rejoinToken() });
    await accepted;
    try { localStorage.setItem('dontfall.lastRoom', code); } catch { /* private mode */ }
  }

  leave() {
    if (this.isHost) {
      this.net.publishLobby({ public: false });
      this.net.broadcast({ type: MSG.LOBBY_CLOSED });
      this.net.close(250);
    } else {
      this.net.close();
    }
    this._resetState();
  }

  // ---------- Actions (work for host and clients) ----------

  setColor(colorId) {
    if (this.isHost) this._hostSetColor(this.localId, colorId);
    else this.net.sendToHost({ type: MSG.SET_COLOR, colorId });
  }

  toggleReady() {
    const me = this.localPlayer;
    if (!me) return;
    const ready = !me.ready;
    if (this.isHost) this._hostSetReady(this.localId, ready);
    else this.net.sendToHost({ type: MSG.SET_READY, ready });
  }

  // ---------- Host-only actions ----------

  // Host: show or hide this lobby in the public list.
  setPublic(value) {
    if (!this.canPublish) return;
    this.isPublic = !!value;
    this._publish();
    this.onChange();
  }

  // Host: tell the server what to list. Only lobbies that are open (not started, not full) can be joined from the list.
  _publish() {
    if (!this.isHost || this.solo) return;
    const host = this.find(this.hostId);
    this.net.publishLobby({
      public: this.isPublic,
      name: host ? host.name : 'Player',
      count: this.players.length,
      open: !this.started && !this.isFull,
    });
  }

  startGame() {
    if (!this.canStart) return;
    this.started = true;
    this._publish();
    this.gone.clear();
    const roster = this._roster();
    this.net.broadcast({ type: MSG.START_GAME, players: roster });
    this.onStart(roster);
  }

  // ---------- After a match ----------

  // Host: everyone goes back to the lobby screen. Humans must press ready again.
  returnToLobby() {
    if (!this.isHost) return;
    this.started = false;
    this.matchOver = false;
    this.players.forEach((p) => { p.ready = false; });
    this.net.broadcast({ type: MSG.RETURN_TO_LOBBY });
    this._broadcastState();
    this.onReturnToLobby();
  }

  // Client: go back to the lobby screen on this computer only.
  localReturn() {
    this.started = false;
  }

  // Host: the match just ended. Everybody must press READY (bots count as ready) to play again.
  startRematchVote() {
    if (!this.isHost) return;
    this.matchOver = true;
    this.players.forEach((p) => { p.ready = !!p.bot; });
    this._broadcastState();
  }

  // For the game-over screen: how many players are ready for another match.
  rematchInfo() {
    const humans = this.players.filter((p) => !p.bot);
    const me = this.localPlayer;
    return { solo: this.solo, me: !!(me && me.ready), n: humans.filter((p) => p.ready).length, total: humans.length };
  }

  // Host: start another match with the same players.
  restartMatch() {
    if (!this.isHost) return;
    this.matchOver = false;
    this.players.forEach((p) => { p.ready = !!p.bot || this.solo; });
    if (!this.solo && this.players.length < MIN_READY_TO_START) { this.returnToLobby(); return; }
    this.started = true;
    this._publish();
    this.gone.clear();
    const roster = this._roster();
    this.net.broadcast({ type: MSG.START_GAME, players: roster });
    this.onStart(roster);
  }

  // ---------- Host: handling requests ----------

  _newPlayer(id, name, hat = '', color = '') {
    return {
      id,
      hat: HAT_BY_ID[hat] ? hat : '',
      name: this._uniqueName(this._cleanName(name)),
      colorId: COLOR_BY_ID[color] ? color : this._firstFreeColor(),   // the colour from the player's Wardrobe (sharing is fine)
      ready: false,
    };
  }

  _cleanName(name) {
    const clean = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX_LENGTH);
    return clean || `Player ${this.players.length + 1}`;
  }

  _uniqueName(base) {
    const exists = (n) => this.players.some((p) => p.name.toLowerCase() === n.toLowerCase());
    let name = base;
    let i = 2;
    while (exists(name)) name = `${base.slice(0, NAME_MAX_LENGTH - 2)} ${i++}`;
    return name;
  }

  _firstFreeColor() {
    const free = COLORS.find((c) => !this.colorOwner(c.id));
    return free ? free.id : COLORS[0].id; // can't happen: 8 slots, 8 colors
  }

  _hostSetColor(id, colorId) {
    const player = this.find(id);
    if (!player) return;
    const taken = this.colorOwner(colorId);
    // Only accept real colors nobody else has. A refused request still gets
    // the current state back, so the player's screen is corrected.
    if (COLOR_BY_ID[colorId] && (!taken || taken.id === id)) player.colorId = colorId;
    this._broadcastState();
  }

  _hostSetReady(id, ready) {
    const player = this.find(id);
    if (!player || (this.started && !this.matchOver)) return;
    player.ready = !!ready;
    this._broadcastState();
    this._checkRematch();
  }

  // Game over screen: when every human is ready, the next match starts by itself.
  _checkRematch() {
    if (!this.matchOver) return;
    const humans = this.players.filter((p) => !p.bot);
    if (humans.length && humans.every((p) => p.ready)) this.restartMatch();
  }

  _hostOnHello(from, msg) {
    if (this.find(from)) return; // duplicate id
    const token = typeof msg.token === 'string' ? msg.token : '';
    if (this.started && token) {
      // The old connection may not have noticed yet that it is dead: drop it first.
      const stale = this.players.find((p) => p.id !== this.localId && this.tokens.get(p.id) === token);
      if (stale) { this.net.kick(stale.id); this._onPeerLeft(stale.id); }
      if (this.gone.has(token)) return this._hostRejoin(from, token);
    }
    if (this.started) return this._reject(from, 'That game has already started.');
    if (this.isFull) return this._reject(from, 'This lobby is full.');
    this.tokens.set(from, token);
    this.players.push(this._newPlayer(from, msg.name, msg.hat, msg.color));
    this._broadcastState();
  }

  _hostRejoin(from, token) {
    if (this.isFull) return this._reject(from, 'This lobby is full.');
    const old = this.gone.get(token);
    const roster = this.matchOver ? null : this.onRejoin(old.id, from);   // before the player list changes
    this.gone.delete(token);
    this.tokens.set(from, token);
    this.players.push({ ...old, id: from, ready: false });
    this._broadcastState();
    if (roster) this.net.sendTo(from, { type: MSG.START_GAME, players: roster });
  }

  _reject(id, reason) {
    this.net.sendTo(id, { type: MSG.JOIN_REJECTED, reason });
    setTimeout(() => this.net.kick(id), 250);
  }

  _roster() {
    return this.players.map((p) => ({ ...p }));
  }

  _broadcastState() {
    const state = {
      type: MSG.LOBBY_STATE,
      hostId: this.hostId,
      roomCode: this.roomCode,
      players: this._roster(),
    };
    this.players.forEach((p) => {
      if (p.id !== this.localId) this.net.sendTo(p.id, state);
    });
    this._publish();
    this.onChange();
  }

  // ---------- Network events ----------

  _onPeerJoined(id) {
    if (!this.isHost) return;
    // If a connection never says hello, drop it.
    setTimeout(() => {
      if (this.isHost && !this.find(id)) this.net.kick(id);
    }, HELLO_TIMEOUT_MS);
  }

  _onPeerLeft(id) {
    if (!this.isHost) return;
    const before = this.players.length;
    const left = this.find(id);
    const token = this.tokens.get(id);
    if (left && token && this.started) this.gone.set(token, { ...left });
    this.tokens.delete(id);
    this.players = this.players.filter((p) => p.id !== id); // frees their color too
    if (this.players.length === before) return;
    this._broadcastState();
    this._checkRematch();   // the one who left may have been the only one not ready
  }

  _onHostLeft() {
    if (this._pendingJoin) {
      this.net.close();
      this._pendingJoin.reject(new Error('Lost connection to the host.'));
      return;
    }
    if (this.isHost || !this.roomCode) return;
    this.net.close();
    this._resetState();
    this.onClosed('The host left, so the lobby was closed.');
  }

  _onMessage(from, msg) {
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === MSG.INPUT || msg.type === MSG.SNAPSHOT || msg.type === MSG.EMOTE) {
      this.onGameMessage(from, msg);
      return;
    }

    if (this.isHost) {
      if (msg.type === MSG.HELLO) this._hostOnHello(from, msg);
      else if (msg.type === MSG.SET_COLOR) this._hostSetColor(from, msg.colorId);
      else if (msg.type === MSG.SET_READY) this._hostSetReady(from, msg.ready);
      return;
    }

    // Client side: just follow what the host says.
    switch (msg.type) {
      case MSG.LOBBY_STATE:
        if (!Array.isArray(msg.players)) return;
        this.players = msg.players;
        this.hostId = msg.hostId;
        this.roomCode = msg.roomCode || this.roomCode;
        if (this._pendingJoin) this._pendingJoin.resolve();
        this.onChange();
        break;
      case MSG.JOIN_REJECTED:
        if (this._pendingJoin) {
          const reason = msg.reason || 'Could not join this lobby.';
          this.net.close();
          this._pendingJoin.reject(new Error(reason));
        }
        break;
      case MSG.START_GAME:
        if (!Array.isArray(msg.players)) return;
        this.started = true;
        this.players = msg.players;
        this.onStart(this._roster());
        break;
      case MSG.RETURN_TO_LOBBY:
        this.started = false;
        this.onReturnToLobby();
        break;
      case MSG.LOBBY_CLOSED:
        this.net.close();
        this._resetState();
        this.onClosed('The host closed the lobby.');
        break;
      default:
        break;
    }
  }
}