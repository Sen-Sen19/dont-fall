// Coins and hats, kept on THIS device only (localStorage). Nothing is sent anywhere.

import { HAT_BY_ID, COINS, GIFT_CODES, COLOR_BY_ID } from './config.js';

const K = { coins: 'dontfall.coins', owned: 'dontfall.hats', worn: 'dontfall.hat', color: 'dontfall.color' };
const read = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: nothing is saved */ } };

export const getCoins = () => Math.max(0, Math.floor(Number(read(K.coins, 0)) || 0));
export function addCoins(n) { const v = getCoins() + Math.max(0, Math.floor(n)); write(K.coins, v); return v; }
export const ownedHats = () => (read(K.owned, []) || []).filter((id) => HAT_BY_ID[id]);
export const ownsHat = (id) => ownedHats().includes(id);
export function equippedHat() { const id = read(K.worn, ''); return HAT_BY_ID[id] && ownsHat(id) ? id : ''; }
export function equipHat(id) { if (id === '' || ownsHat(id)) write(K.worn, id); return equippedHat(); }

// Returns true when bought.
export function buyHat(id) {
  const hat = HAT_BY_ID[id];
  if (!hat || ownsHat(id) || getCoins() < hat.price) return false;
  write(K.coins, getCoins() - hat.price);
  write(K.owned, [...ownedHats(), id]);
  write(K.worn, id);
  return true;
}

// How many coins each player earned this match (coins picked up on the platforms + the end-of-match coins).
// Same maths on every computer, so it matches everywhere. The picked-up coins are put in the wallet right when
// they are taken (see hud.js), so only the rest is added at the end.
export function payouts(view) {
  const out = new Map();
  const picked = new Map(view.players.map((p) => [p.id, p.coins || 0]));
  const stages = Math.min(COINS.MAX_STAGE_COINS, (view.stagesCleared || 0) * COINS.PER_STAGE);
  view.ranking.forEach((id, i) => out.set(id, COINS.BASE + stages + (COINS.PLACE[i] || 0) + (picked.get(id) || 0)));
  for (const aw of view.awards || []) out.set(aw.id, (out.get(aw.id) || 0) + COINS.AWARD);
  return out;
}

// ---- Secret gifts: ?gift=CODE unlocks an exclusive item on THIS device ----
export function giftHash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
// Returns the unlocked item id, or '' when the code is wrong.
export function redeemGift(code) {
  const id = GIFT_CODES[giftHash(String(code || '').trim())];
  if (!id || !HAT_BY_ID[id]) return '';
  if (!ownsHat(id)) write(K.owned, [...ownedHats(), id]);
  write(K.worn, id);
  return id;
}
// ---- Character colour: chosen in the Wardrobe, free, kept on THIS device. '' = never chosen (the lobby picks one). ----
export function savedColor() { const id = read(K.color, ''); return COLOR_BY_ID[id] ? id : ''; }
export function saveColor(id) { if (COLOR_BY_ID[id]) write(K.color, id); return savedColor(); }