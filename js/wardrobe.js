// Wardrobe screen: spend coins on hats and pick the one you wear. Everything is saved on this device.

import { $, showScreen, toast } from './ui.js';
import { WEARABLES, HAT_BY_ID, COLORS, getColor } from './config.js';
import { wearElement, attachWear, wearPose } from './wearables.js';
import { getCoins, addCoins, ownsHat, equippedHat, equipHat, buyHat, redeemGift, savedColor, saveColor } from './wallet.js';

function renderPreview() {
  const hat = equippedHat();
  const box = $('#wd-preview');
  box.innerHTML = '<div class="vbody dn0"><i class="arm l"></i><i class="arm r"></i><div class="face ex0"></div></div><div class="vname">You</div>';
  const col = getColor(savedColor() || 'blue');
  box.querySelector('.face').style.cssText = `background:${col.hex};border-color:${col.dark}`;
  box.querySelectorAll('.arm').forEach((a) => { a.style.background = col.dark; });
  box.classList.add('is-cheer');
  if (hat) { attachWear(box.querySelector('.vbody'), hat, true); if (wearPose(hat, true)) box.classList.remove('is-cheer'); }
}

function card({ id, icon, name, price, art }) {
  const owned = id === '' || ownsHat(id);
  const worn = equippedHat() === id;
  const c = document.createElement('div');
  c.className = `hat-card${worn ? ' is-worn' : ''}`;
  c.innerHTML = '<div class="hat-ico"></div><div class="hat-name"></div><button class="btn btn-small" type="button"></button>';
  if (art && !art.layers) { const w = wearElement(id); w.className = 'hat-art'; w.style.top = ''; c.querySelector('.hat-ico').append(w); }
  else c.querySelector('.hat-ico').textContent = icon;
  c.querySelector('.hat-name').textContent = name;
  const b = c.querySelector('button');
  if (worn) { b.textContent = 'WEARING'; b.disabled = true; }
  else if (owned) { b.textContent = 'WEAR'; b.addEventListener('click', () => { equipHat(id); render(); }); }
  else {
    b.textContent = `🪙 ${price}`;
    b.classList.add('btn-yellow');
    if (getCoins() < price) b.disabled = true;
    b.addEventListener('click', () => { if (buyHat(id)) { toast(`${name} bought!`); render(); } });
  }
  return c;
}

// Hats, glasses and masks are ONE slot: wearing something from any tab takes off whatever was on before.
const TABS = [
  { cat: 'color', label: '🎨 Color' },
  { cat: 'hat', label: '🎩 Hats', none: 'No hat' },
  { cat: 'glasses', label: '🕶️ Glasses', none: 'No glasses' },
  { cat: 'mask', label: '🎭 Masks', none: 'No mask' },
  { cat: 'special', label: '💖 Special', none: 'No special', secret: true },   // only shown once a gift is unlocked
];
let tab = 'hat';

function renderTabs() {
  const bar = $('#wd-tabs');
  bar.textContent = '';
  const worn = HAT_BY_ID[equippedHat()];
  TABS.forEach((t) => {
    if (t.secret && !WEARABLES.some((w) => w.cat === t.cat && ownsHat(w.id))) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `wd-tab${t.cat === tab ? ' is-active' : ''}${worn && worn.cat === t.cat ? ' has-worn' : ''}`;
    b.textContent = t.label;
    b.addEventListener('click', () => { tab = t.cat; render(); });
    bar.append(b);
  });
}

function colorCard(color) {
  const mine = savedColor() === color.id;
  const c = document.createElement('div');
  c.className = `hat-card${mine ? ' is-worn' : ''}`;
  c.innerHTML = '<div class="hat-ico"><div class="wd-sw"></div></div><div class="hat-name"></div><button class="btn btn-small" type="button"></button>';
  const sw = c.querySelector('.wd-sw');
  sw.style.background = color.hex; sw.style.borderColor = color.dark;
  c.querySelector('.hat-name').textContent = color.name;
  const b = c.querySelector('button');
  if (mine) { b.textContent = 'USING'; b.disabled = true; }
  else { b.textContent = 'USE'; b.addEventListener('click', () => { saveColor(color.id); render(); }); }
  return c;
}

function render() {
  $('#wd-coins').textContent = String(getCoins());
  renderPreview();
  renderTabs();
  const grid = $('#hat-grid');
  grid.textContent = '';
  const t = TABS.find((x) => x.cat === tab);
  if (tab === 'color') { COLORS.forEach((col) => grid.append(colorCard(col))); return; }
  grid.append(card({ id: '', icon: '🚫', name: t.none, price: 0 }));
  WEARABLES.filter((w) => w.cat === tab && (w.cat !== 'special' || ownsHat(w.id))).forEach((w) => grid.append(card(w)));
}

export function initWardrobe() {
  // Testing shortcut for phones: open the game with  ?coins=5000  to add coins to this device (then the param is removed).
  try {                                       // secret gift link:  ?gift=CODE
    const g = new URL(location.href);
    const code = g.searchParams.get('gift');
    if (code) {
      const id = redeemGift(code);
      g.searchParams.delete('gift');
      history.replaceState(null, '', g.pathname + (g.search || '') + g.hash);
      if (id) { tab = HAT_BY_ID[id].cat; setTimeout(() => toast(`💖 A special gift just for you: ${HAT_BY_ID[id].name}!`), 600); }
    }
  } catch { /* ignore */ }
  try {
    const u = new URL(location.href);
    const n = Number(u.searchParams.get('coins'));
    if (n > 0 && n <= 100000) {
      addCoins(n);
      u.searchParams.delete('coins');
      history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    }
  } catch { /* ignore */ }
  const chip = () => { $('#menu-coins').textContent = `🪙 ${getCoins()}`; };
  chip();
  document.addEventListener('screenchange', (e) => { if (e.detail === 'main') chip(); });
  $('#btn-wardrobe').addEventListener('click', () => { render(); showScreen('wardrobe'); });
  $('#btn-wd-back').addEventListener('click', () => showScreen('main'));
}