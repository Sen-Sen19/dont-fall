// Stands in for a PeerJS "Peer" on the local network: same events, but messages go through server.js.

class Emitter {
  constructor() { this.handlers = {}; }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); return this; }
  emit(name, ...args) { (this.handlers[name] || []).forEach((fn) => fn(...args)); }
}

class LocalConnection extends Emitter {
  constructor(owner, peer) { super(); this.owner = owner; this.peer = peer; this.open = false; }
  send(data) { if (this.open) this.owner._send({ t: 'data', to: this.peer, data }); }
  close() { if (this.owner.conns.has(this.peer)) this.owner._send({ t: 'close', to: this.peer }); this._closed(); }
  _closed() {
    if (this.owner.conns.get(this.peer) !== this) return;
    this.owner.conns.delete(this.peer);
    this.open = false;
    this.emit('close');
  }
}

export class LocalPeer extends Emitter {
  constructor(id, url) {
    super();
    this.id = null;
    this.destroyed = false;
    this.conns = new Map();
    this.ws = new WebSocket(url);
    this.ws.onopen = () => this._send({ t: 'hello', id });
    this.ws.onmessage = (e) => this._receive(JSON.parse(e.data));
    this.ws.onclose = () => {
      if (this.destroyed) return;
      for (const c of [...this.conns.values()]) c._closed();
      this.emit('error', { type: 'socket-closed' });
    };
  }

  connect(to) {
    const conn = new LocalConnection(this, to);
    this.conns.set(to, conn);
    this._send({ t: 'connect', to });
    return conn;
  }

  reconnect() {}

  // Host: tell server.js about this lobby so it can appear in the public list (or leave it).
  publish(info) { this._send({ t: 'publish', ...info }); }

  destroy() {
    this.destroyed = true;
    this.conns.clear();
    this.ws.close();
  }

  _send(msg) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(msg)); }

  _receive(m) {
    if (this.destroyed) return;
    if (m.t === 'open') { this.id = m.id; this.emit('open', m.id); return; }
    if (m.t === 'error') { this.emit('error', { type: m.type }); return; }
    if (m.t === 'connect') {
      const conn = new LocalConnection(this, m.from);
      this.conns.set(m.from, conn);
      this.emit('connection', conn);
      conn.open = true;
      conn.emit('open');
      return;
    }
    const conn = this.conns.get(m.from);
    if (!conn) return;
    if (m.t === 'connected') { conn.open = true; conn.emit('open'); }
    else if (m.t === 'data') conn.emit('data', m.data);
    else if (m.t === 'close') conn._closed();
  }
}
