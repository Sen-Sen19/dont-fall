// TEMPORARY solo test tools: bot count and stage mode. Remove together with SOLO_TEST when the game is finished.

import { SOLO_TEST, MAX_PLAYERS } from './config.js';
import { TWISTS } from './modes.js';
import { showScreen } from './ui.js';

export const soloSettings = { bots: 0, mode: '' };   // mode '' = random every stage

let picker = null;
let onPick = () => {};
let onStart = () => {};
let setupMode = null;

const modeOptions = () => [['', '🎲 Random'], ...TWISTS.slice(1).map((t) => [t.id, `${t.icon} ${t.name}`])];

function makeSelect(label, options, onChange) {
  const wrap = document.createElement('label');
  wrap.style.cssText = 'display:flex;gap:6px;align-items:center;justify-content:space-between;font-weight:600';
  const sel = document.createElement('select');
  sel.style.cssText = 'font:inherit;padding:4px 8px;border-radius:8px;border:2px solid var(--border);background:var(--panel);color:var(--ink)';
  for (const [value, text] of options) sel.add(new Option(text, value));
  sel.addEventListener('change', () => { onChange(sel.value); sel.blur(); });  // blur: arrows / space go back to the game
  wrap.append(label, sel);
  return { wrap, sel };
}

export function initSoloOptions() {
  if (!SOLO_TEST) return;
  const bots = makeSelect('Bots', Array.from({ length: MAX_PLAYERS }, (_, n) => [n, String(n)]),
    (v) => { soloSettings.bots = Number(v); });
  const mode = makeSelect('Mode', modeOptions(), (v) => { soloSettings.mode = v; picker.sel.value = v; });
  setupMode = mode.sel;

  // The solo setup screen (shown after pressing SOLO TEST, before the match starts).
  const screen = document.createElement('section');
  screen.className = 'screen';
  screen.id = 'screen-solo';
  screen.innerHTML = '<h2 class="screen-title">Solo test</h2><div class="card" style="display:flex;flex-direction:column;gap:12px;min-width:260px"></div>';
  const button = (text, cls, onClick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  };
  screen.querySelector('.card').append(bots.wrap, mode.wrap, button('START', 'btn btn-primary btn-wide', () => onStart()));
  screen.append(button('BACK', 'btn', () => showScreen('main')));
  document.getElementById('app').append(screen);

  picker = makeSelect('Mode', modeOptions(), (v) => { soloSettings.mode = v; setupMode.value = v; onPick(v); });
  picker.wrap.style.cssText += ';position:absolute;left:8px;top:8px;z-index:20;pointer-events:auto;font-size:0.8rem;color:var(--ink);background:var(--panel);border-radius:10px;padding:3px 6px';
  picker.wrap.title = 'Changes now during a countdown or rest, otherwise from the next stage';
  picker.wrap.hidden = true;
  document.getElementById('stage').append(picker.wrap);
}

export function openSoloSetup(start) {
  onStart = start;
  showScreen('solo');
}

export function showSoloPicker(show, handler) {
  if (!picker) return;
  onPick = handler;
  picker.wrap.style.display = show ? 'flex' : 'none';
}
