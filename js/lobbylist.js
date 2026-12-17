// "Open lobbies" list on the multiplayer screen + QUICK JOIN. Only lobbies the host made public are listed,
// and only while they are waiting and not full. Needs the game's own server (server.js); without it the card stays hidden.

import { $ } from './ui.js';

const POLL_MS = 4000;
const NAME_KEY = 'dontfall.name';

export function initLobbyList({ onJoin }) {
  const card = $('#lobby-list-card');
  const list = $('#ll-list');
  const empty = $('#ll-empty');
  const error = $('#ll-error');
  const quick = $('#btn-quick-join');
  const refresh = $('#btn-ll-refresh');
  const publicRow = $('#create-public-row');
  let lobbies = [];
  let timer = 0;
  let busy = false;

  async function load() {
    let ok = false;
    try {
      const res = await fetch('lobbies', { cache: 'no-store', signal: AbortSignal.timeout?.(3000) });
      if (!res.ok) throw new Error('no list');
      const data = await res.json();
      lobbies = Array.isArray(data) ? data : [];
      ok = true;
    } catch { lobbies = []; }
    card.hidden = !ok;
    publicRow.hidden = !ok;
    render();
  }

  function render() {
    list.replaceChildren();
    lobbies.forEach((l) => {
      const row = document.createElement('li');
      row.className = 'player-row ll-row';
      const name = document.createElement('span');
      name.className = 'player-name';
      name.textContent = `${l.name}'s lobby`;          // textContent: a name can never inject HTML
      const count = document.createElement('span');
      count.className = 'badge';
      count.textContent = `${l.count}/${l.max}`;
      const join = document.createElement('button');
      join.type = 'button';
      join.className = 'btn btn-small btn-pink';
      join.textContent = 'JOIN';
      join.disabled = busy;
      join.addEventListener('click', () => joinCode(l.code));
      row.append(name, count, join);
      list.appendChild(row);
    });
    empty.hidden = lobbies.length > 0;
    quick.disabled = busy || lobbies.length === 0;
  }

  async function joinCode(code) {
    if (busy) return;
    busy = true;
    error.textContent = '';
    render();
    try {
      const name = $('#input-name').value;
      try { localStorage.setItem(NAME_KEY, name.trim()); } catch { /* storage blocked */ }
      await onJoin(code, name);
    } catch (err) {
      error.textContent = err.message || 'Could not join. Try another lobby.';   // e.g. "This lobby is full."
      await load();
    } finally {
      busy = false;
      render();
    }
  }

  quick.addEventListener('click', async () => {
    await load();                                       // pick from a fresh list
    if (!lobbies.length) { error.textContent = 'No open lobbies right now. Create one!'; return; }
    joinCode(lobbies[Math.floor(Math.random() * lobbies.length)].code);
  });
  refresh.addEventListener('click', load);

  const start = () => { clearInterval(timer); error.textContent = ''; load(); timer = setInterval(load, POLL_MS); };
  const stop = () => clearInterval(timer);
  document.addEventListener('screenchange', (e) => (e.detail === 'multiplayer' ? start() : stop()));
  if ($('#screen-multiplayer').classList.contains('is-active')) start();   // opened by an invite link
}
