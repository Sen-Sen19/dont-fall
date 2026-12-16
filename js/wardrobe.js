// Wardrobe screen: spend coins on hats and pick the one you wear. Everything is saved on this device.

import { $, showScreen, toast } from './ui.js';
import { HATS, HAT_BY_ID } from './config.js';
import { getCoins, ownsHat, equippedHat, equipHat, buyHat } from './wallet.js';

function renderPreview() {
  const hat = equippedHat();
  const box = $('#wd-preview');
  box.innerHTML = '<div class="vbody dn0"><i class="arm l"></i><i class="arm r"></i><div class="face ex0"></div></div><div class="vname">You</div>';
  box.querySelector('.face').style.cssText = 'background:#a9d4f5;border-color:#7bb0dd';
  box.querySelectorAll('.arm').forEach((a) => { a.style.background = '#7bb0dd'; });
  if (hat) {
    const h = document.createElement('span');
    h.className = 'vhat'; h.textContent = HAT_BY_ID[hat].icon;
    box.querySelector('.vbody').append(h);
  }
}

function card({ id, icon, name, price }) {
  const owned = id === '' || ownsHat(id);
  const worn = equippedHat() === id;
  const c = document.createElement('div');
  c.className = `hat-card${worn ? ' is-worn' : ''}`;
  c.innerHTML = '<div class="hat-ico"></div><div class="hat-name"></div><button class="btn btn-small" type="button"></button>';
  c.querySelector('.hat-ico').textContent = icon;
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

function render() {
  $('#wd-coins').textContent = String(getCoins());
  renderPreview();
  const grid = $('#hat-grid');
  grid.textContent = '';
  grid.append(card({ id: '', icon: '🚫', name: 'No hat', price: 0 }));
  HATS.forEach((h) => grid.append(card(h)));
}

export function initWardrobe() {
  const chip = () => { $('#menu-coins').textContent = `🪙 ${getCoins()}`; };
  chip();
  document.addEventListener('screenchange', (e) => { if (e.detail === 'main') chip(); });
  $('#btn-wardrobe').addEventListener('click', () => { render(); showScreen('wardrobe'); });
  $('#btn-wd-back').addEventListener('click', () => showScreen('main'));
}
