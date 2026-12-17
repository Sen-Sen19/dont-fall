// Don't Fall soundtrack: one signature motif (G E G C), five forms.
//   menu      soft music-box loop            any screen except the match
//   gameplay  full kawaii arcade loop        during a match
//   newround  short jingle                   every stage intro
//   victory   sparkling fanfare              stage cleared + the winner screen
//   defeat    silly sinking version          your player falls
// Shares the AudioContext from audio.js, so volume, mute and the M key just work.
// Loops are decoded buffers played with loop = true, so there is no gap at the loop point.

import { sfx } from './audio.js';
import { settings, onSettingsChange } from './settings.js';

const MUSIC_GAIN = 0.34;   // loudness at 100 % volume (sound effects have their own gain)
const TRACKS = {           // gain is relative: stings sit a little above the loops
  menu: { loop: true, gain: 0.85 },
  gameplay: { loop: true, gain: 1 },
  newround: { gain: 1.1 },
  victory: { gain: 1.1 },
  defeat: { gain: 1 },
};

let bus = null;            // music volume / mute
let duck = null;           // loops pass through here so a sting can lower them
let started = false;
let loaded = false;
let wanted = 'menu';       // which loop should be playing
let current = null;        // { name, gain }
const buffers = {};

const target = () => (settings.muted || document.hidden ? 0 : MUSIC_GAIN * (settings.volume / 100) * (settings.music / 100));
const applyBus = (tc = 0.15) => { if (bus) bus.gain.setTargetAtTime(target(), sfx.ctx.currentTime, tc); };

function applyScene() {
  if (!loaded || !buffers[wanted] || (current && current.name === wanted)) return;
  const ctx = sfx.ctx;
  const now = ctx.currentTime;
  if (current) {                                   // crossfade: old out, new in
    const old = current;
    old.gain.gain.setTargetAtTime(0, now, 0.35);
    setTimeout(() => { try { old.src.stop(); } catch { /* already stopped */ } }, 2500);
  }
  const src = ctx.createBufferSource();
  src.buffer = buffers[wanted];
  src.loop = true;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.gain.setTargetAtTime(TRACKS[wanted].gain, now, 0.5);
  src.connect(gain); gain.connect(duck);
  src.start();
  current = { name: wanted, src, gain };
}

export function setScene(name) { wanted = name; applyScene(); }

// One-shot sting. The loop ducks to `duckTo` for `hold` seconds, then swells back.
export function sting(name, duckTo = 0.3, hold = 2) {
  if (!loaded || !buffers[name] || target() === 0) return;
  const ctx = sfx.ctx;
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = buffers[name];
  const g = ctx.createGain();
  g.gain.value = TRACKS[name].gain;
  src.connect(g); g.connect(bus);
  src.start();
  duck.gain.cancelScheduledValues(now);
  duck.gain.setTargetAtTime(duckTo, now, 0.08);
  duck.gain.setTargetAtTime(1, now + hold, 0.6);
}

async function start() {
  if (started || !sfx._ensure()) return;
  started = true;
  const ctx = sfx.ctx;
  bus = ctx.createGain(); bus.gain.value = 0; bus.connect(ctx.destination);
  duck = ctx.createGain(); duck.connect(bus);
  applyBus(0.8);                                   // gentle fade-in on the first tap
  const ext = document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3';
  try {
    await Promise.all(Object.keys(TRACKS).map(async (name) => {
      const res = await fetch(`assets/music/${name}.${ext}`);
      buffers[name] = await ctx.decodeAudioData(await res.arrayBuffer());
    }));
    loaded = true;
    applyScene();
  } catch { started = false; }                     // missing file or decode error: retry on the next tap
}

// Browsers only allow audio after a tap or key press, so start on the first one.
['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, start, { passive: true }));
onSettingsChange(() => applyBus());
document.addEventListener('visibilitychange', () => applyBus(0.3));   // quiet in a background tab

// ---------- the director: which music for which moment ----------
const cue = { phase: null, alive: undefined, defeatAt: 0 };

document.addEventListener('screenchange', (e) => {
  if (e.detail === 'game') { cue.phase = null; cue.alive = undefined; setScene('gameplay'); }
  else setScene('menu');
});

// Called every frame with the match view (game.js). Only reacts when something changes.
export function musicCue(view, localId) {
  const phase = view.phase;
  if (phase !== cue.phase) {
    cue.phase = phase;
    setScene(phase === 'over' ? 'menu' : 'gameplay');
    if (phase === 'intro') sting('newround', 0.3, 1.6);                  // new stage
    else if (phase === 'rest') sting('victory', 0.2, 6.5);               // stage cleared
    else if (phase === 'over') {                                         // winner screen
      const wait = Math.max(0, 3200 - (performance.now() - cue.defeatAt));   // let a fresh defeat sting finish
      setTimeout(() => sting('victory', 0.12, 7), wait);
    }
  }
  const me = view.players.find((p) => p.id === localId);
  const alive = me ? !!me.alive : undefined;
  if (cue.alive === true && alive === false && (phase === 'active' || phase === 'resolve')) {
    cue.defeatAt = performance.now();
    sting('defeat', 0.3, 3.2);                                           // you fell
  }
  cue.alive = alive;
}
