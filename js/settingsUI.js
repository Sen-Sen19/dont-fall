// Settings screen and the in-match mute button.

import { $, showScreen } from './ui.js';
import { settings, setSetting, onSettingsChange } from './settings.js';

export function initSettings() {
  const volume = $('#set-volume');
  const volumeText = $('#set-volume-text');
  const music = $('#set-music');
  const musicText = $('#set-music-text');
  const sound = $('#set-sound');
  const shake = $('#set-shake');
  const muteBtn = $('#btn-mute');

  const render = () => {
    volume.value = settings.volume;
    volumeText.textContent = `${settings.volume}%`;
    music.value = settings.music;
    musicText.textContent = `${settings.music}%`;
    sound.checked = !settings.muted;
    shake.checked = settings.shake;
    muteBtn.textContent = settings.muted ? 'Unmute' : 'Mute';
    muteBtn.setAttribute('aria-pressed', String(settings.muted));
  };

  volume.addEventListener('input', () => setSetting('volume', Number(volume.value)));
  music.addEventListener('input', () => setSetting('music', Number(music.value)));
  sound.addEventListener('change', () => setSetting('muted', !sound.checked));
  shake.addEventListener('change', () => setSetting('shake', shake.checked));
  muteBtn.addEventListener('click', () => {
    setSetting('muted', !settings.muted);
    muteBtn.blur();   // so Space keeps meaning "jump"
  });
  $('#btn-settings').addEventListener('click', () => showScreen('settings'));
  $('#btn-settings-back').addEventListener('click', () => showScreen('main'));

  onSettingsChange(render);   // also follows the M key
  render();
}
