// The hazards. Each round randomly picks one; both share the same survival rules.
// `envFor` gives the numbers that physics.js uses (wind is a signed px/s value now).

export const BASE_ENV = Object.freeze({
  maxSpeed: 300,      // top walking speed (px/s)
  groundAccel: 2400,  // speeding up on the ground
  groundDecel: 2800,  // slowing down on the ground (when no key is held)
  airAccel: 1500,
  airDecel: 700,
  gravity: 2000,
  jump: 720,          // jump speed (px/s)
  wind: 0,            // sideways push speed (px/s), signed
  windGround: 0.5,    // wind is weaker on the ground
});

export const MODES = [
  { id: 'water', name: 'RISING WATER', icon: '🌊', tip: () => 'Climb! The water keeps rising', env: () => ({}) },
  { id: 'lava',  name: 'RISING LAVA',  icon: '🌋', tip: () => 'Climb! The lava keeps rising',  env: () => ({}) },
];

// The stage MODE: every stage has exactly one, on top of the rising water / lava. It is announced during the rest
// before the stage and is already active then, so players can try it out on the flat rest platform.
// `fx` = which glow colour the screen edge gets (see style.css [data-fx]).
export const TWISTS = [
  { id: 'none',   name: '', icon: '', fx: '', tip: () => '', env: {} },
  { id: 'wind',   name: 'WIND',            icon: '💨', fx: 'wind',     tip: () => 'Gusts of wind push everybody around', env: {} },
  { id: 'ice',    name: 'ICE',             icon: '🧊', fx: 'ice',      tip: () => 'Everything is slippery', env: { groundAccel: 700, groundDecel: 240 } },
  { id: 'moon',   name: 'LOW GRAVITY',     icon: '🌙', fx: 'moon',     tip: () => 'Jump higher, fall slower', env: { gravity: 1000, jump: 650 } },
  { id: 'heavy',  name: 'HEAVY GRAVITY',   icon: '🪨', fx: 'heavy',    tip: () => 'Heavy! Jumps are short', env: { gravity: 2900, jump: 840 } },
  { id: 'turbo',  name: 'TURBO',           icon: '🏎️', fx: 'speedy',   tip: () => 'You run much faster', env: { maxSpeed: 460, groundAccel: 4200, groundDecel: 3200, airAccel: 2600 } },
  { id: 'magnet', name: 'MAGNET',          icon: '🧲', fx: 'magnet',   tip: () => 'Blue platforms pull you in, red ones push you away', env: {} },
  { id: 'scramble', name: 'CONTROL SCRAMBLE', icon: '🔀', fx: 'scramble', tip: () => 'Your buttons are shuffled for the whole stage', env: {} },
  { id: 'quake', name: 'EARTHQUAKE', icon: '🌍', fx: 'quake', tip: () => 'The ground shakes', env: {} },
  { id: 'dark', name: 'BLACKOUT', icon: '🌑', fx: '', tip: () => 'The lights go out for a moment', env: {} },
];

export function pickTwist(previous) {
  const pool = TWISTS.slice(1).filter((t) => t !== previous);
  return pool[Math.floor(Math.random() * pool.length)] || TWISTS[1];
}

// `active` is false during preparation and after the round ends (no wind then).
export function envFor(mode, wind, active, twist = null) {
  if (!active || !mode) return BASE_ENV;
  return { ...BASE_ENV, ...mode.env(), ...(twist ? twist.env : null), wind: wind || 0, magnet: !!(twist && twist.id === 'magnet') };
}