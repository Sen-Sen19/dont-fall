// PeerJS wrapper. It only moves messages around.
// It knows nothing about lobbies, colors or players.
//
// Events you can listen to with net.on(name, fn):
//   'message'    (fromPeerId, data)
//   'peerJoined' (peerId)          host only: someone connected
//   'peerLeft'   (peerId)          host only: someone disconnected
//   'hostLeft'   ()                client only: lost the host
//   'peererror'  (error)           other problems after connecting

import {
  PEER_ID_PREFIX, ROOM_CODE_LENGTH, ROOM_CODE_ALPHABET, CONNECT_TIMEOUT_MS,
} from './config.js';
import { LocalPeer } from './localpeer.js';

const ERROR_TEXT = {
  'unavailable-id': 'That room code is already in use.',
  'peer-unavailable': 'Room not found. Check the code and try again.',
  'network': 'Network problem. Check your internet connection.',
  'server-error': 'Could not reach the PeerJS server.',
  'socket-error': 'Could not reach the PeerJS server.',
  'socket-closed': 'Lost connection to the PeerJS server.',
  'browser-incompatible': 'This browser does not support WebRTC.',
  'timeout': 'Could not reach the PeerJS server. Try again.',
};

function friendlyError(err) {
  const out = new Error(ERROR_TEXT[err?.type] || err?.message || 'Something went wrong.');
  out.type = err?.type;
  return out;
}

// Is the game being served by our own local server (server.js)? If so, use its peer server first.
let localProbe = null;
function localServer() {
  localProbe ||= fetch('local-peer.json', { cache: 'no-store', signal: AbortSignal.timeout?.(2000) })
    .then((r) => (r.ok ? r.json() : null))
    .then((info) => (info && info.relay ? {
      relay: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${info.relay}`,
    } : null))
    .catch(() => null);
  return localProbe;
}

export function generateRoomCode() {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

export class Network {
  constructor() {
    this.handlers = {};
    this._clear();
  }

  _clear() {
    this.peer = null;
    this.role = null;            // 'host' | 'client' | null
    this.localId = null;
    this.roomCode = null;
    this.via = 'online';          // 'local' | 'online'
    this.connections = new Map(); // host: peerId -> DataConnection
    this.hostConn = null;         // client: connection to the host
    this._errorHook = null;
  }

  on(event, fn) {
    (this.handlers[event] ||= []).push(fn);
    return this;
  }

  emit(event, ...args) {
    (this.handlers[event] || []).forEach((fn) => fn(...args));
  }

  // ---------- Host ----------

  async hostRoom() {
    const local = await localServer();
    if (local) {
      try { return await this._hostOn(local, 'local'); } catch { /* local server not answering: go online */ }
    }
    return this._hostOn(undefined, 'online');
  }

  async _hostOn(options, via) {
    this.close();
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateRoomCode();
      try {
        const peer = await this._openPeer(PEER_ID_PREFIX + code, options);
        this.role = 'host';
        this.via = via;
        this.roomCode = code;
        this.localId = peer.id;
        this._listenForClients(peer);
        return code;
      } catch (err) {
        if (err.type !== 'unavailable-id') throw err; // code taken: try another
      }
    }
    throw new Error('Could not create a room. Try again.');
  }

  _listenForClients(peer) {
    peer.on('connection', (conn) => {
      if (this.peer !== peer) { conn.close(); return; }
      conn.on('open', () => {
        if (this.connections.has(conn.peer)) { conn.close(); return; } // duplicate id
        this.connections.set(conn.peer, conn);
        this.emit('peerJoined', conn.peer);
      });
      conn.on('data', (data) => this.emit('message', conn.peer, data));
      conn.on('close', () => {
        if (this.connections.get(conn.peer) === conn) {
          this.connections.delete(conn.peer);
          this.emit('peerLeft', conn.peer);
        }
      });
      conn.on('error', (err) => this.emit('peererror', err));
    });
  }

  // ---------- Client ----------

  // Look for the room on the local server first, then online.
  async joinRoom(code) {
    const local = await localServer();
    if (local) {
      try { return await this._joinOn(code, local, 'local'); } catch { /* not found locally: go online */ }
    }
    return this._joinOn(code, undefined, 'online');
  }

  async _joinOn(code, options, via) {
    this.close();
    const peer = await this._openPeer(null, options);
    this.via = via;
    this.role = 'client';
    this.roomCode = code;
    this.localId = peer.id;

    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.close();
        reject(friendlyError(err));
      };
      const timer = setTimeout(
        () => fail(new Error('Could not connect to that room. Try again.')),
        CONNECT_TIMEOUT_MS,
      );

      // PeerJS reports a missing room as a peer-unavailable error on the Peer.
      this._errorHook = (err) => {
        if (err.type === 'peer-unavailable') { fail(err); return true; }
        return false;
      };

      const conn = peer.connect(PEER_ID_PREFIX + code, { reliable: true });
      conn.on('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.hostConn = conn;
        resolve();
      });
      conn.on('data', (data) => this.emit('message', conn.peer, data));
      conn.on('close', () => {
        if (this.hostConn === conn) {
          this.hostConn = null;
          this.emit('hostLeft');
        } else {
          fail(new Error('The connection closed. Try again.'));
        }
      });
      conn.on('error', (err) => (settled ? this.emit('peererror', err) : fail(err)));
    });
  }

  // ---------- Sending ----------

  sendToHost(msg) {
    if (this.hostConn && this.hostConn.open) this.hostConn.send(msg);
  }

  sendTo(peerId, msg) {
    const conn = this.connections.get(peerId);
    if (conn && conn.open) conn.send(msg);
  }

  broadcast(msg) {
    this.connections.forEach((conn) => { if (conn.open) conn.send(msg); });
  }

  // Host only, and only on our own server (online PeerJS rooms have no directory).
  publishLobby(info) {
    if (this.role === 'host' && this.via === 'local' && this.peer && this.peer.publish) this.peer.publish(info);
  }

  kick(peerId) {
    const conn = this.connections.get(peerId);
    if (conn) conn.close();
  }

  // ---------- Cleanup ----------

  // delayMs lets a last message (like "lobby closed") leave before we destroy the peer.
  close(delayMs = 0) {
    const peer = this.peer;
    this._clear();
    if (!peer) return;
    if (delayMs > 0) setTimeout(() => peer.destroy(), delayMs);
    else peer.destroy();
  }

  // ---------- Internal ----------

  _openPeer(id, options) {
    return new Promise((resolve, reject) => {
      if (!options?.relay && typeof Peer === 'undefined') {
        reject(new Error('PeerJS did not load. Check your internet connection.'));
        return;
      }
      const peer = options?.relay ? new LocalPeer(id, options.relay)
        : id ? new Peer(id, options) : new Peer(options);
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        peer.destroy();
        reject(friendlyError({ type: 'timeout' }));
      }, CONNECT_TIMEOUT_MS);

      peer.on('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.peer = peer;
        resolve(peer);
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          peer.destroy();
          reject(friendlyError(err));
          return;
        }
        if (this.peer !== peer) return;
        if (this._errorHook && this._errorHook(err)) return;
        this.emit('peererror', err);
      });

      // Lost the signaling server. Existing connections keep working, so try to reconnect.
      peer.on('disconnected', () => {
        if (this.peer === peer && !peer.destroyed) {
          try { peer.reconnect(); } catch { /* ignore */ }
        }
      });
    });
  }
}
