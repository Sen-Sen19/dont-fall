// Draws the lobby screen from the Lobby state and wires its buttons.

import { $, copyText, toast } from './ui.js';
import { COLORS, MAX_PLAYERS, MIN_READY_TO_START, getColor } from './config.js';

export class LobbyUI {
  constructor(lobby, { onLeave }) {
    this.lobby = lobby;

    this.codeEl = $('#lobby-code');
    this.countEl = $('#lobby-count');
    this.listEl = $('#player-list');
    this.gridEl = $('#color-grid');
    this.currentSwatch = $('#current-color-swatch');
    this.currentName = $('#current-color-name');
    this.readyBtn = $('#btn-ready');
    this.hostControls = $('#host-controls');
    this.clientHint = $('#client-hint');
    this.startBtn = $('#btn-start');
    this.startHint = $('#start-hint');
    this.publicRow = $('#public-row');
    this.publicBox = $('#lobby-public');

    this._buildColorGrid();

    $('#btn-copy-code').addEventListener('click', async () => {
      const ok = await copyText(lobby.roomCode);
      toast(ok ? 'Room code copied!' : 'Could not copy. Select the code and copy it by hand.');
    });
    $('#btn-copy-link').addEventListener('click', async () => {
      const url = new URL(location.href);
      url.search = '';
      url.hash = '';
      url.searchParams.set('room', lobby.roomCode);
      const ok = await copyText(url.href);
      toast(ok ? 'Invite link copied!' : 'Could not copy. Send your friends the room code instead.');
    });
    this.readyBtn.addEventListener('click', () => lobby.toggleReady());
    this.startBtn.addEventListener('click', () => lobby.startGame());
    this.publicBox.addEventListener('change', () => lobby.setPublic(this.publicBox.checked));
    $('#btn-leave-lobby').addEventListener('click', onLeave);
  }

  _buildColorGrid() {
    this.swatches = new Map();
    COLORS.forEach((color) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch';
      btn.style.setProperty('--c', color.hex);
      btn.style.setProperty('--cd', color.dark);
      btn.addEventListener('click', () => this.lobby.setColor(color.id));
      this.gridEl.appendChild(btn);
      this.swatches.set(color.id, btn);
    });
  }

  render() {
    const lobby = this.lobby;
    this.codeEl.textContent = lobby.roomCode || '-----';
    this.countEl.textContent = `${lobby.players.length} / ${MAX_PLAYERS} players`;
    this._renderPlayers();
    this._renderColors();
    this._renderControls();
  }

  _renderPlayers() {
    const lobby = this.lobby;
    this.listEl.replaceChildren();

    lobby.players.forEach((p) => {
      const color = getColor(p.colorId);
      const row = document.createElement('li');
      row.className = 'player-row';

      const swatch = document.createElement('span');
      swatch.className = 'row-swatch';
      swatch.style.background = color.hex;
      swatch.style.borderColor = color.dark;
      row.appendChild(swatch);

      const name = document.createElement('span');
      name.className = 'player-name';
      name.textContent = p.name;
      row.appendChild(name);

      if (p.id === lobby.localId) row.appendChild(this._tag('You', 'tag-you'));
      if (p.id === lobby.hostId) row.appendChild(this._tag('Host', 'tag-host'));

      const badge = document.createElement('span');
      badge.className = `badge ${p.ready ? 'is-ready' : ''}`;
      badge.textContent = p.ready ? 'Ready' : 'Not ready';
      row.appendChild(badge);

      this.listEl.appendChild(row);
    });
  }

  _tag(text, extraClass) {
    const el = document.createElement('span');
    el.className = `tag ${extraClass}`;
    el.textContent = text;
    return el;
  }

  _renderColors() {
    const lobby = this.lobby;
    const me = lobby.localPlayer;

    COLORS.forEach((color) => {
      const btn = this.swatches.get(color.id);
      const owner = lobby.colorOwner(color.id);
      const mine = !!me && owner && owner.id === me.id;
      const takenByOther = !!owner && !mine;

      btn.classList.toggle('is-selected', mine);
      btn.classList.toggle('is-taken', takenByOther);
      btn.disabled = takenByOther;
      btn.setAttribute('aria-pressed', String(mine));
      btn.title = takenByOther ? `${color.name} (taken by ${owner.name})` : color.name;
      btn.setAttribute('aria-label', btn.title);
    });

    const current = getColor(me ? me.colorId : COLORS[0].id);
    this.currentSwatch.style.background = current.hex;
    this.currentSwatch.style.borderColor = current.dark;
    this.currentName.textContent = current.name;
  }

  _renderControls() {
    const lobby = this.lobby;
    const me = lobby.localPlayer;

    this.readyBtn.textContent = me && me.ready ? 'NOT READY' : "I'M READY";
    this.readyBtn.classList.toggle('is-ready', !!(me && me.ready));

    this.hostControls.hidden = !lobby.isHost;
    this.clientHint.hidden = lobby.isHost;

    this.publicRow.hidden = !lobby.canPublish;   // needs our own server
    this.publicBox.checked = lobby.isPublic;
    this.startBtn.disabled = !lobby.canStart;
    this.startHint.textContent = lobby.canStart
      ? 'Everyone ready? Press start!'
      : `Need at least ${MIN_READY_TO_START} ready players (${lobby.readyCount} ready).`;
  }
}