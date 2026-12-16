// Small DOM helpers shared by all screens.

export const $ = (selector, root = document) => root.querySelector(selector);

export function showScreen(name) {
  document.querySelectorAll('.screen').forEach((el) => {
    el.classList.toggle('is-active', el.id === `screen-${name}`);
  });
  // Touch controls only appear during a match.
  document.body.classList.toggle('in-game', name === 'game');
  document.dispatchEvent(new CustomEvent('screenchange', { detail: name }));
}

let toastTimer = 0;
export function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2600);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for browsers or pages without clipboard permission.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    area.remove();
    return ok;
  }
}

// ---------- Immersive layout ----------
// Phones, tablets, small windows and fullscreen use the "immersive" game layout (see style.css):
// the stage fills the screen and the buttons float on top of it.
const compactQuery = window.matchMedia('(pointer: coarse), (max-width: 900px), (max-height: 520px)');

export function syncImmersive() {
  const on = compactQuery.matches || document.body.classList.contains('is-fullscreen');
  document.body.classList.toggle('immersive', on);
}
compactQuery.addEventListener('change', syncImmersive);
syncImmersive();

// ---------- Fullscreen ----------
// Fullscreens the whole page (not just the canvas) so the touch buttons stay visible.
export function initFullscreen() {
  const buttons = [...document.querySelectorAll('.js-fs')];
  if (!buttons.length) return;
  const root = document.documentElement;
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (!request || !exit) { buttons.forEach((btn) => { btn.hidden = true; }); return; }   // e.g. iPhone Safari has no fullscreen API

  const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);

  const sync = () => {
    const on = isFull();
    document.body.classList.toggle('is-fullscreen', on);
    syncImmersive();
    buttons.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(on));
      const label = btn.querySelector('.fs-label');
      if (label) label.textContent = on ? 'Exit fullscreen' : 'Fullscreen';
    });
    if (!on) { try { screen.orientation.unlock(); } catch { /* not supported */ } }
  };

  const toggle = async () => {
    try {
      if (isFull()) {
        await exit.call(document);
      } else {
        await request.call(root);
        try { await screen.orientation.lock('landscape'); } catch { /* desktop / unsupported */ }
      }
    } catch { /* browser refused */ }
  };
  buttons.forEach((btn) => btn.addEventListener('click', toggle));

  document.addEventListener('fullscreenchange', sync);
  document.addEventListener('webkitfullscreenchange', sync);
}

initFullscreen();