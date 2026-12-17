// Main menu and multiplayer menu (create / join).

import { $, showScreen } from './ui.js';
import { ROOM_CODE_LENGTH, NAME_MAX_LENGTH, SOLO_TEST } from './config.js';

const NAME_KEY = 'dontfall.name';

export function initMenu({ onCreate, onJoin, onSolo }) {
  const nameInput = $('#input-name');
  const codeInput = $('#input-code');
  const createBtn = $('#btn-create');
  const joinBtn = $('#btn-join');
  const createError = $('#create-error');
  const joinError = $('#join-error');

  nameInput.maxLength = NAME_MAX_LENGTH;
  codeInput.maxLength = ROOM_CODE_LENGTH;
  try { nameInput.value = localStorage.getItem(NAME_KEY) || ''; } catch { /* storage blocked */ }

  const clearErrors = () => {
    createError.textContent = '';
    joinError.textContent = '';
  };

  // Disables both buttons and shows "Connecting..." on the one that was pressed.
  async function run(button, errorEl, action) {
    clearErrors();
    const label = button.textContent;
    createBtn.disabled = true;
    joinBtn.disabled = true;
    button.textContent = 'Connecting...';
    try {
      try { localStorage.setItem(NAME_KEY, nameInput.value.trim()); } catch { /* ignore */ }
      await action();
    } catch (err) {
      errorEl.textContent = err.message || 'Something went wrong. Try again.';
    } finally {
      createBtn.disabled = false;
      joinBtn.disabled = false;
      button.textContent = label;
    }
  }

  // TEMPORARY solo test button. Hidden when SOLO_TEST is false in config.js.
  const soloBtn = $('#btn-solo');
  soloBtn.hidden = !SOLO_TEST;
  soloBtn.addEventListener('click', () => {
    let name = '';
    try { name = localStorage.getItem(NAME_KEY) || ''; } catch { /* storage blocked */ }
    onSolo(name);
  });

  $('#btn-play').addEventListener('click', () => { clearErrors(); showScreen('multiplayer'); });
  $('#btn-mp-back').addEventListener('click', () => showScreen('main'));

  codeInput.addEventListener('input', () => {
    codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  });
  codeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') joinBtn.click(); });

  createBtn.addEventListener('click', () => {
    run(createBtn, createError, () => onCreate(nameInput.value));
  });

  joinBtn.addEventListener('click', () => {
    const code = codeInput.value.trim().toUpperCase();
    if (code.length !== ROOM_CODE_LENGTH) {
      clearErrors();
      joinError.textContent = `Room codes have ${ROOM_CODE_LENGTH} letters or numbers.`;
      return;
    }
    run(joinBtn, joinError, () => onJoin(code, nameInput.value));
  });

  // Fill in the last room joined, so getting back after a disconnect is one tap.
  try { codeInput.value = localStorage.getItem('dontfall.lastRoom') || ''; } catch { /* private mode */ }

  // Invite link (?room=ABCDE): open the multiplayer menu with the code already typed in.
  const url = new URL(location.href);
  const invited = (url.searchParams.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (invited.length === ROOM_CODE_LENGTH) {
    codeInput.value = invited;
    showScreen('multiplayer');
    nameInput.focus();
    url.searchParams.delete('room');   // a reload later should not bring the old room back
    history.replaceState(null, '', url);
  }
}
