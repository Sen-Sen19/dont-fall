// Player settings, kept on this device only (localStorage). No DOM code.

const KEY = 'dontfall.settings';
const DEFAULTS = { volume: 100, music: 100, muted: false, shake: true };   // volume, music: 0..100

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    const volume = Number(saved.volume ?? DEFAULTS.volume);
    const music = Number(saved.music ?? DEFAULTS.music);
    return {
      volume: Number.isFinite(volume) ? Math.max(0, Math.min(100, volume)) : DEFAULTS.volume,
      music: Number.isFinite(music) ? Math.max(0, Math.min(100, music)) : DEFAULTS.music,
      muted: !!saved.muted,
      shake: saved.shake !== false,
    };
  } catch { return { ...DEFAULTS }; }
}

export const settings = load();
const listeners = [];

export function onSettingsChange(fn) { listeners.push(fn); }

export function setSetting(key, value) {
  settings[key] = value;
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode: nothing is saved */ }
  listeners.forEach((fn) => fn(settings));
}
