// Local server: serves the game and passes the players' messages over your own network. No internet needed.
//   npm install     (once, needs internet)
//   npm start
const os = require('os');
const path = require('path');
const express = require('express');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 8080;
const app = express();

app.get('/local-peer.json', (_req, res) => res.json({ relay: '/relay' }));
for (const dir of ['css', 'js', 'vendor', 'assets']) app.use(`/${dir}`, express.static(path.join(__dirname, dir)));
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log("\nDon't Fall! is running. Open one of these on every device (same Wi-Fi):");
  for (const list of Object.values(os.networkInterfaces())) {
    for (const n of list || []) if (n.family === 'IPv4' && !n.internal) console.log(`  http://${n.address}:${PORT}`);
  }
});

const peers = new Map();   // id -> socket
let next = 1;
const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };

new WebSocketServer({ server, path: '/relay' }).on('connection', (ws) => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m) return;
    if (m.t === 'hello' && !ws.id) {                    // a host asks for its room id, a player gets a random one
      const id = typeof m.id === 'string' ? m.id : `local-${next++}-${Math.random().toString(36).slice(2, 8)}`;
      if (peers.has(id)) { send(ws, { t: 'error', type: 'unavailable-id' }); return; }
      ws.id = id; ws.links = new Set();
      peers.set(id, ws);
      send(ws, { t: 'open', id });
      return;
    }
    if (!ws.id) return;
    const other = peers.get(m.to);
    if (m.t === 'connect') {
      if (!other) { send(ws, { t: 'error', type: 'peer-unavailable' }); return; }
      ws.links.add(other.id); other.links.add(ws.id);
      send(other, { t: 'connect', from: ws.id });
      send(ws, { t: 'connected', from: other.id });
    } else if (ws.links.has(m.to)) {
      if (m.t === 'data') send(other, { t: 'data', from: ws.id, data: m.data });
      else if (m.t === 'close') unlink(ws, m.to);
    }
  });
  ws.on('error', () => {});
  ws.on('close', () => {
    if (!ws.id || peers.get(ws.id) !== ws) return;
    for (const id of [...ws.links]) unlink(ws, id);
    peers.delete(ws.id);
  });
});

function unlink(ws, id) {
  ws.links.delete(id);
  const other = peers.get(id);
  if (!other) return;
  other.links.delete(ws.id);
  send(other, { t: 'close', from: ws.id });
  send(ws, { t: 'close', from: id });
}

// Drop phones that vanished without saying goodbye.
setInterval(() => {
  for (const ws of peers.values()) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 4000);
