// Shared settings and constants for Don't Fall!

export const MAX_PLAYERS = 8;
// Set SOLO_TEST to true while developing: shows the SOLO TEST button and lets one player start a lobby.
export const SOLO_TEST = true;
export const MIN_READY_TO_START = SOLO_TEST ? 1 : 2;   // ready players needed to start
export const NAME_MAX_LENGTH = 14;

export const ROOM_CODE_LENGTH = 5;
// No I, O, 0, 1 so codes are easy to read out loud.
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PEER_ID_PREFIX = 'dontfall-';

export const CONNECT_TIMEOUT_MS = 10000;
export const HELLO_TIMEOUT_MS = 5000;

// `hex` is the pastel fill. `dark` is the darker shade (borders, markers).
export const COLORS = [
  { id: 'red',    name: 'Pastel Red',    hex: '#f4a6a6', dark: '#d46b6b' },
  { id: 'blue',   name: 'Pastel Blue',   hex: '#a6c8f4', dark: '#6b96d4' },
  { id: 'green',  name: 'Pastel Green',  hex: '#aee3b5', dark: '#6dba79' },
  { id: 'yellow', name: 'Pastel Yellow', hex: '#f8e6a2', dark: '#d1b45a' },
  { id: 'purple', name: 'Pastel Purple', hex: '#cdb8f1', dark: '#9b84cf' },
  { id: 'pink',   name: 'Pastel Pink',   hex: '#f7bad8', dark: '#d681ac' },
  { id: 'orange', name: 'Pastel Orange', hex: '#f8caa0', dark: '#d9964f' },
  { id: 'cyan',   name: 'Pastel Cyan',   hex: '#a6e6ec', dark: '#5fb9c3' },
  // extra colours (picked in the Wardrobe; several players may share a colour)
  { id: 'sky',    name: 'Sky',           hex: '#9fd8ff', dark: '#5aa6dd' },
  { id: 'mint',   name: 'Mint',          hex: '#b9f0d4', dark: '#72c79c' },
  { id: 'lime',   name: 'Lime',          hex: '#d7ef9b', dark: '#a3c24e' },
  { id: 'coral',  name: 'Coral',         hex: '#f59d8c', dark: '#d2644f' },
  { id: 'lilac',  name: 'Lilac',         hex: '#e2b6f5', dark: '#b27fcc' },
  { id: 'peach',  name: 'Peach',         hex: '#fcd5c0', dark: '#dba083' },
  { id: 'teal',   name: 'Teal',          hex: '#86d6c9', dark: '#46a595' },
  { id: 'gold',   name: 'Gold',          hex: '#f5d76e', dark: '#c9a227' },
  { id: 'grey',   name: 'Silver',        hex: '#d4d9e2', dark: '#9aa3b4' },
  { id: 'rose',   name: 'Rose',          hex: '#f2a0c0', dark: '#c9628b' },
];

export const COLOR_BY_ID = Object.fromEntries(COLORS.map((c) => [c.id, c]));

export function getColor(id) {
  return COLOR_BY_ID[id] || COLORS[0];
}

// Network message types
export const MSG = {
  HELLO: 'hello',                  // client -> host: "I joined, my name is..."
  SET_COLOR: 'setColor',           // client -> host
  SET_READY: 'setReady',           // client -> host
  LOBBY_STATE: 'lobbyState',       // host -> clients: full lobby snapshot
  JOIN_REJECTED: 'joinRejected',   // host -> client
  START_GAME: 'startGame',         // host -> clients
  LOBBY_CLOSED: 'lobbyClosed',     // host -> clients
  RETURN_TO_LOBBY: 'returnToLobby', // host -> clients: match is over, back to lobby
  INPUT: 'input',                  // client -> host: keys being held
  EMOTE: 'emote',                  // client -> host: "I send emote number k"
  SNAPSHOT: 'snap',                // host -> clients: game state
};

// ---------- Gameplay settings (change these to tune the game) ----------

export const WORLD = { w: 1280, h: 720, killY: 800 }; // fall below killY = out of the world
export const PLAYER_SIZE = 34;

export const GAME = {
  INTRO_SECONDS: 5,        // stage start: 0-1 s spawn/chain, 1-3 s hazard reveal, 3-5 s get ready
  PREP_SPAWN_END: 1,       // controls are locked until here (first stage only)
  PREP_REVEAL_END: 3,      // hazard is rising into view between PREP_SPAWN_END and here
  REST_SECONDS: 8,         // rest on the full-width platform after a stage is cleared
  RESOLVE_SECONDS: 2,      // short pause after the last living player goes down, then the results
  SHAKE_SECONDS: 1.1,
  GO_FLASH_SECONDS: 0.8,

  START_PLATFORM: { w: 1280, h: 22, y: 620 },   // the ground, and every rest platform, is full width
  PLATFORM_H: 20,

  STEP: 1 / 60,            // physics step
  SNAPSHOT_EVERY: 3,       // send game state every 3 steps (20 per second)
  INTERP_DELAY_MS: 100,    // clients draw other players this far in the past
  INPUT_STALE_SECONDS: 1.5, // host ignores keys from a silent client after this
  INPUT_HEARTBEAT_MS: 250,
};

// ---------- Stages: a tall climb, then a rest platform ----------
export const STAGE = {
  TIERS: 17,               // vertical steps per stage (taller steps now, so fewer of them keeps the stage about as tall)
  EXTRA_CHANCE: 0.3,       // chance a tier gets a 2nd platform (0 = always 1, 1 = always 2). Lower = fewer platforms.
  RESCUE_LEDGES: 2,        // small low ledges for swinging teammates (was 4)
  GENTLE_TIERS: 9,         // stage 1 is a gentle tutorial: fewer steps, wider platforms, one platform per step, slow hazard
  GENTLE_STEP: [78, 90],   // stage 1: smaller steps
  GENTLE_SPEED: 0.5,       // stage 1: the hazard rises at this fraction of normal speed
  TIER_STEP: [90, 108],    // px between tiers. A full-strength jump reaches ~129 px, so every step is a real jump (was 64-84: just spam jump)
  SPEED_SCALE: 0.1,        // every stage the hazard is this much faster than stage 1 (stage 5 = 1.4x)
  SPEED_MAX: 2,            // ... but never more than this many times the stage 1 speed
};

// Camera (client only; follows the team upward).
export const CAMERA = {
  RATE: 4,
  TEAM_SPAN: 560,
  TOP_MARGIN: 150,
  LOCAL_MARGIN: 100,
  ANCHOR: 0.62,        // while climbing, the team sits this far down the screen (0.5 = middle). Higher = more view ahead.
  REST_ANCHOR: 0.80,   // stage cleared / next stage starting: the platform you stand on sits this far down (the climb is above)
};

// Platform kinds (the number is what travels in snapshots).
export const PLATFORM_KIND = { NORMAL: 0, START: 1, SMALL: 2, MOVING: 3, SLIPPERY: 4, FRAGILE: 5 };

// Player physical states (travel in snapshots).
export const PSTATE = { GROUNDED: 0, AIRBORNE: 1, FALLING: 2, HANGING: 3, RECOVERING: 4, DEAD: 5 };

// ---------- Chain ----------
export const CHAIN = {
  LINK_LENGTH: 140,       // hard maximum distance between two neighbours (px, centre to centre)
  ITERATIONS: 8,          // solver passes per physics step
  TENSION_SMOOTH: 0.10,   // seconds; smooths the measured tension
  TAUT_AT: 0.97,          // distance / length above this looks "taut"
  HEAVY_AT: 1.1,          // tension (in player weights) where the chain starts to rattle
  CRITICAL_AT: 2.4,       // tension where it shakes hard and shows a warning
  MAX_TENSION: 8,
};

// ---------- Weight, grip and movement penalties ----------
export const WEIGHT = {
  BASE: 1,                // every player's weight
  DEAD: 0.25,             // weight multiplier of a drowned / burned player (deadweight)
  DEAD_HOLD: 0.6,         // dead bodies grip the ground less (limp)
  HOLD_CENTER: 7,         // grounded grip on the middle of a platform (higher = harder to drag)
  HOLD_EDGE: 1.4,         // grounded grip right at a platform edge
  EDGE_ZONE: 90,          // px from an edge over which grip ramps up
  HOLD_LOAD_FALLOFF: 0.12, // grip shrinks as the load grows
  SLIPPERY_HOLD: 0.4,     // grip multiplier on slippery platforms
  LIFT_MASS: 3,           // how hard it is to lift a standing player upward with the chain
  // load (in player weights carried through the chain) -> movement strength
  STRENGTH_CURVE: [[0, 1], [1, 0.8], [2, 0.55], [3, 0.3], [4, 0.2]],
  JUMP_EXPONENT: 0.5,     // jump speed scale = strength ^ this
};

// ---------- Brace (hold on tight) ----------
export const BRACE = {
  MAX: 2,       // seconds of grip when full
  REFILL: 3,    // seconds to fill up again from empty
  GRIP: 3,      // how many times harder a braced player is to drag (and to lift)
};

// ---------- Rescue ----------
export const CLIMB = {
  SPEED: 470,             // upward kick per jump press (before weight penalty)
  GRIP_SECONDS: 0.42,     // gravity is eased this long after a press (hand over hand)
  GRIP_GRAVITY: 0.4,      // gravity multiplier during the grip
  COOLDOWN: 0.22,
  ANIM_SECONDS: 0.45,
  REACTION: 1.0,          // how much of a climb kick is pushed back down on the player above
  REEL: 0,                // px of chain taken in per press. 0 = the rope ALWAYS keeps its full length (was 34: the rope got shorter and longer by itself)
  MIN_LEN: 56,            // the climber can never shorten a link below this
  RELAX_SPEED: 300,       // px/s the link lets out again once nobody is hanging on it
};
export const SWING = {
  ACCEL: 1100,            // sideways push while hanging
  DECEL: 40,              // momentum stays when keys are released
  MAX_SPEED: 430,
  WIND_COUPLING: 2.0,     // extra airDecel per px/s of wind, so wind moves hanging players
};

// ---------- Rising hazard (water / lava) ----------
export const HAZARD = {
  START_OFFSET: 80,       // surface starts this far below the stage's ground platform
  HIDE_OFFSET: 190,       // while hidden it sits this far below the ground (off screen)
  SPEED0: 3.4,            // px/s at the start of a stage (was 2.4)
  ACCEL: 0.09,            // px/s gained every second (was 0.06)
  SINK_SPEED: 170,        // px/s the old liquid drains away during the rest
  SUBMERGE: 0.5,          // body fraction under the surface that counts as "in" (standing / jumping players)
  GRACE: 0.35,            // seconds in the liquid before such a player is out
  TOUCH_DEPTH: 0,         // a hanging / falling player is out the moment the surface reaches their feet + this
  DANGER_PX: 70,          // within this distance above the surface = "near hazard"
};

// ---------- Wind ----------
export const WIND = {
  FIRST_AT: 6,            // no wind before this many seconds into the round
  GAP: [5, 10],           // idle seconds between events
  KINDS: [
    { id: 'breeze', speed: 38,  dur: [6, 10], warn: 0,   weight: 4 },
    { id: 'strong', speed: 150, dur: [5, 8],  warn: 1.6, weight: 3 },
    { id: 'gust',   speed: 430, dur: [0.9, 1.3], warn: 1.2, weight: 2 },
  ],
};

// ---------- Control scramble (each player gets their own random remap, reshuffled every few seconds) ----------
// ---------- Earthquake mode (shaking) and Blackout mode (darkness) ----------
export const QUAKE = {
  FIRST_AT: 3,            // calm seconds before the first quake / blackout of a stage
  GAP: [4, 7],            // calm seconds between them
  TREMOR: [3, 5],         // seconds of shaking
  FADE_OUT: 0.8,          // seconds to go from normal to completely dark
  HOLD: [0.8, 1.4],       // seconds it stays completely dark
  FADE_IN: 0.8,           // seconds to come back to normal
  DARK_MAX: 1,            // 1 = completely black, lower it (0.9) to keep a faint view
  SHAKE_PX: 5,            // biggest screen offset (in world px) at full shake
};

// Rescue pickup: once per stage, when a teammate is down, a heart appears on a small crumbling ledge.
export const RESCUE = {
  MAX_PER_STAGE: 2,  // a second heart can appear after the first one was used, if somebody is still down
  DELAY: 4,          // seconds after someone is down before it appears
  LEDGE_W: 70,
  SAFE_SECONDS: 1.5, // the revived player cannot be taken by the hazard for this long
};

// ---------- Quick emotes / pings ----------
// Keys 1-8 (or the buttons on screen). `auto` emotes are only said by the game itself (never on a key).
// The index in this list is what travels over the network.
export const EMOTES = [
  { id: 'wait',    icon: '✋', text: 'WAIT!' },
  { id: 'jump',    icon: '⬆️', text: 'JUMP!' },
  { id: 'pull',    icon: '🪢', text: 'PULL!' },
  { id: 'help',    icon: '🆘', text: 'HELP!' },
  { id: 'left',    icon: '⬅️', text: '' },
  { id: 'right',   icon: '➡️', text: '' },
  { id: 'nice',    icon: '👍', text: '' },
  { id: 'haha',    icon: '😂', text: '' },
  { id: 'rescued', icon: '💖', text: 'RESCUED!', auto: true },
];
export const EMOTE_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8'];   // key n -> EMOTES[n - 1]
export const EMOTE = {
  DURATION: 2.2,     // seconds a bubble stays over a head
  COOLDOWN: 0.6,     // seconds between two emotes of the same player
};

// Fallen players are still chained to the team. They can swing their body left / right to help or to bother.
export const GHOST = {
  ACCEL: 900,        // sideways push in the air / while dangling (a living hanging player gets 1100)
  MAX_SPEED: 260,
  GROUND_ACCEL: 900,
  GROUND_SPEED: 140,
};

// Fallen players are let go of the chain once the whole team has cleared a stage. They become ghosts:
// white, see-through, and free to fly anywhere (joystick on a phone). They cannot touch anything or anybody.
export const SPIRIT = {
  SPEED: 330,        // px/s flying speed
  ACCEL: 1500,       // how fast the ghost reaches that speed (and stops again)
  ALPHA: 0.3,        // how see-through other players' ghosts are (0 = invisible, 1 = solid). Low, so they never distract.
  ALPHA_ME: 0.6,     // how see-through YOUR OWN ghost is (a bit stronger, so you can find yourself)
  UP_ROOM: 1300,     // px a ghost may fly above the rest platform (enough to look at the next climb)
  DOWN_ROOM: 140,    // px a ghost may sink below the ground of the stage
  PUSH_BACK: 900,    // px/s that brings a ghost back inside the limits (when the stage moves on)
};

// ---------- Coins lying on the platforms ----------
// Walk or jump into a coin to take it. Coins are kept on this device (see wallet.js) and are added to the end-of-match coins.
export const PICKUP = {
  CHANCE: 0.55,         // chance that a platform of the climb carries a coin (0 = never, 1 = every platform)
  RISKY_BONUS: 0.3,     // extra chance on risky platforms (small, moving, slippery, fragile): a reward for the brave
  VALUE: 1,             // coins per pickup
  RADIUS: 20,           // px: how close (beside the player's body) a coin must be to be taken
  LIFT: 26,             // px: coin height above the platform surface
  MAX_PER_STAGE: 9,     // never more than this many coins in one stage
};

// ---------- End-of-match awards ----------
// `stat` = the number tracked per player during the match, `min` = the least needed to win it.
export const AWARDS = [
  { id: 'anchor',    icon: '⚓', title: 'Heaviest Anchor', stat: 'anchor',  min: 3, fmt: (v) => `held ${Math.round(v * 10)} kg of teammates` },
  { id: 'climber',   icon: '🧗', title: 'Best Climber',    stat: 'climbs',  min: 3, fmt: (v) => `${Math.round(v)} climbs` },
  { id: 'medic',     icon: '💖', title: 'Team Medic',      stat: 'rescues', min: 1, fmt: (v) => `${Math.round(v)} rescue${Math.round(v) === 1 ? '' : 's'}` },
  { id: 'daredevil', icon: '🔥', title: 'Daredevil',       stat: 'danger',  min: 4, fmt: (v) => `${Math.round(v)} s on the edge` },
  { id: 'deadweight', icon: '🪨', title: 'Heaviest Deadweight', stat: 'hang',    min: 8, fmt: (v) => `${Math.round(v)} s hanging around` },
  { id: 'zombie',     icon: '🧟', title: 'Zombie',              stat: 'revived', min: 1, fmt: (v) => `back from the dead ${Math.round(v)}×` },
  { id: 'collector',  icon: '🪙', title: 'Coin Hunter',         stat: 'coins',   min: 4, fmt: (v) => `${Math.round(v)} coins picked up` },
];


// ---------- Hats and coins ----------
// Hats are cosmetic. The id travels with the player (lobby roster), so everybody sees it.
export const HATS = [
  { id: 'bow',        icon: '🎀', name: 'Bow',          price: 20 },
  { id: 'flower',     icon: '🌸', name: 'Blossom',      price: 30 },
  { id: 'cap',        icon: '🧢', name: 'Cap',          price: 40 },
  { id: 'chick',      icon: '🐤', name: 'Chick',        price: 60 },
  { id: 'tophat',     icon: '🎩', name: 'Top Hat',      price: 80 },
  { id: 'strawberry', icon: '🍓', name: 'Strawberry',   price: 90 },
  { id: 'grad',       icon: '🎓', name: 'Graduate',     price: 100 },
  { id: 'balloon',    icon: '🎈', name: 'Balloon',      price: 110 },
  { id: 'sun',        icon: '👒', name: 'Sun Hat',      price: 120 },
  { id: 'headphones', icon: '🎧', name: 'Headphones',   price: 130 },
  { id: 'helmet',     icon: '🪖', name: 'Helmet',       price: 150 },
  { id: 'donut',      icon: '🍩', name: 'Donut',        price: 160 },
  { id: 'mushroom',   icon: '🍄', name: 'Mushroom',     price: 175 },
  { id: 'pineapple',  icon: '🍍', name: 'Pineapple',    price: 190 },
  { id: 'egg',        icon: '🍳', name: 'Fried Egg',    price: 200 },
  { id: 'frog',       icon: '🐸', name: 'Frog',         price: 225 },
  { id: 'tree',       icon: '🎄', name: 'Holiday Tree', price: 250 },
  { id: 'bulb',       icon: '💡', name: 'Bright Idea',  price: 260 },
  { id: 'cactus',     icon: '🌵', name: 'Cactus',       price: 275 },
  { id: 'butterfly',  icon: '🦋', name: 'Butterfly',    price: 300 },
  { id: 'octopus',    icon: '🐙', name: 'Octopus',      price: 350 },
  { id: 'rainbow',    icon: '🌈', name: 'Rainbow',      price: 400 },
  { id: 'unicorn',    icon: '🦄', name: 'Unicorn',      price: 450 },
  { id: 'star',       icon: '⭐', name: 'Superstar',    price: 500 },
  { id: 'flame',      icon: '🔥', name: 'Hothead',      price: 600 },
  { id: 'planet',     icon: '🪐', name: 'Planet',       price: 800 },
  { id: 'sunflower',  icon: '🌻', name: 'Sunflower',    price: 70 },
  { id: 'bee',        icon: '🐝', name: 'Busy Bee',     price: 95 },
  { id: 'icecream',   icon: '🍦', name: 'Ice Cream',    price: 110 },
  { id: 'pizza',      icon: '🍕', name: 'Pizza Slice',  price: 130 },
  { id: 'duck',       icon: '🦆', name: 'Duck',         price: 135 },
  { id: 'melon',      icon: '🍉', name: 'Watermelon',   price: 140 },
  { id: 'rescue',     icon: '⛑️', name: 'Rescue Helmet', price: 140 },
  { id: 'cupcake',    icon: '🧁', name: 'Cupcake',      price: 150 },
  { id: 'burger',     icon: '🍔', name: 'Burger',       price: 170 },
  { id: 'penguin',    icon: '🐧', name: 'Penguin',      price: 240 },
  { id: 'moon',       icon: '🌙', name: 'Crescent Moon', price: 330 },
  { id: 'bolt',       icon: '⚡', name: 'Lightning',    price: 420 },
  { id: 'rocket',     icon: '🚀', name: 'Rocket',       price: 700 },
  { id: 'ufo',        icon: '🛸', name: 'Flying Saucer', price: 750 },
];

// Masks and glasses sit ON THE FACE instead of on top of the head.
// fy = where the middle of the item sits on the body (0 = top, 1 = bottom), size = emoji size relative to body width.
// Hats, glasses and masks share ONE slot: wearing one takes the others off.
export const GLASSES = [
  { id: 'specs',    icon: '👓', name: 'Specs',        price: 30,  fy: 0.40, size: 0.80 },
  { id: 'shades',   icon: '🕶️', name: 'Shades',       price: 60,  fy: 0.40, size: 0.80 },
  { id: 'goggles',  icon: '🥽', name: 'Goggles',      price: 100, fy: 0.40, size: 0.84 },
  // Drawn glasses (no emoji): art = shape + frame colour + lens colour. See wearables.js.
  { id: 'round',    name: 'Round Frames',  price: 70,  fy: 0.40, size: 0.98, art: { shape: 'round',  frame: '#c9962b', lens: '#bfe6ff', alpha: 0.45 } },
  { id: 'square',   name: 'Nerd Frames',   price: 90,  fy: 0.40, size: 0.98, art: { shape: 'square', frame: '#2d2a35', lens: '#dff3ff', alpha: 0.40 } },
  { id: 'heartgl',  name: 'Heart Shades',  price: 130, fy: 0.40, size: 0.98, art: { shape: 'heart',  frame: '#d63a64', lens: '#ff8fb0', alpha: 0.75 } },
  { id: 'stargl',   name: 'Star Shades',   price: 150, fy: 0.40, size: 0.98, art: { shape: 'star',   frame: '#d99a00', lens: '#ffe066', alpha: 0.80 } },
  { id: 'visor',    name: 'Neon Visor',    price: 190, fy: 0.40, size: 0.98, art: { shape: 'visor',  frame: '#12a8c4', lens: '#38e8ff', alpha: 0.60 } },
];
export const MASKS = [
  { id: 'surgical', icon: '😷', name: 'Face Mask',    price: 40,  fy: 0.50, size: 0.86 },
  { id: 'drama',    icon: '🎭', name: 'Drama Mask',   price: 120, fy: 0.50, size: 0.86 },
  { id: 'clown',    icon: '🤡', name: 'Clown',        price: 150, fy: 0.50, size: 0.86 },
  { id: 'disguise', icon: '🥸', name: 'Disguise',     price: 180, fy: 0.50, size: 0.86 },
  { id: 'diver',    icon: '🤿', name: 'Dive Mask',    price: 200, fy: 0.50, size: 0.86 },
  { id: 'tengu',    icon: '👺', name: 'Tengu',        price: 220, fy: 0.50, size: 0.86 },
  { id: 'ogre',     icon: '👹', name: 'Ogre',         price: 260, fy: 0.50, size: 0.86 },
  { id: 'pig', icon: '🐷', name: 'Piggy', price: 120, fy: 0.50, size: 0.86 },
  { id: 'cat', icon: '🐱', name: 'Kitty', price: 130, fy: 0.50, size: 0.86 },
  { id: 'dog', icon: '🐶', name: 'Puppy', price: 130, fy: 0.50, size: 0.86 },
  { id: 'monkey', icon: '🐵', name: 'Monkey', price: 140, fy: 0.50, size: 0.86 },
  { id: 'bear', icon: '🐻', name: 'Bear', price: 160, fy: 0.50, size: 0.86 },
  { id: 'panda', icon: '🐼', name: 'Panda', price: 160, fy: 0.50, size: 0.86 },
  { id: 'fox', icon: '🦊', name: 'Fox', price: 170, fy: 0.50, size: 0.86 },
  { id: 'tiger', icon: '🐯', name: 'Tiger', price: 190, fy: 0.50, size: 0.86 },
  { id: 'cowboy', icon: '🤠', name: 'Cowboy', price: 200, fy: 0.50, size: 0.86 },
  { id: 'lion', icon: '🦁', name: 'Lion', price: 210, fy: 0.50, size: 0.86 },
  { id: 'robot', icon: '🤖', name: 'Robot', price: 230, fy: 0.50, size: 0.86 },
  { id: 'alien', icon: '👽', name: 'Alien', price: 240, fy: 0.50, size: 0.86 },
  { id: 'pumpkin', icon: '🎃', name: 'Pumpkin', price: 250, fy: 0.50, size: 0.86 },
  { id: 'devil', icon: '😈', name: 'Little Devil', price: 270, fy: 0.50, size: 0.86 },
  { id: 'ghost', icon: '👻', name: 'Ghost', price: 280, fy: 0.50, size: 0.86 },
  { id: 'skull', icon: '💀', name: 'Skull', price: 300, fy: 0.50, size: 0.86 },
];
HATS.forEach((h) => { h.cat = 'hat'; });
GLASSES.forEach((g) => { g.cat = 'glasses'; });
MASKS.forEach((m) => { m.cat = 'mask'; });

// EXCLUSIVE items: not in the shop. They are unlocked only by a secret link (?gift=CODE, see GIFT_CODES) and
// then show up in a "Special" tab. Everybody in a match can SEE them, but nobody can buy them.
// parts = a drawing on a 100 x 44 board (bottom edge sits on the head).
export const SPECIAL = [
  // A whole outfit: cape (behind her), tiara (on the head) and a staff in her hand.
  // Each layer is a drawing on a board 100 wide x vbH tall. w = width in body widths, x = centre (0 = middle of the body),
  // anchor: 'bottom' = bottom edge on the ground, 'head' = bottom edge on the top of the head, 'top' = y counted from the top.
  // z: 'back' is drawn behind the body, 'front' on top of it.
  { id: 'royal', icon: '👸', name: "Queen's Regalia", price: 0, pose: 'queen', art: { layers: [
    { z: 'back', anchor: 'bottom', x: 0, y: 0.02, w: 1.5, vbH: 63, sway: true, parts: [
      { d: 'M30 0H70L97 54Q87 63 75 56Q62 63 50 56Q38 63 25 56Q13 63 3 54Z', fill: '#c0264b', stroke: '#7d1230', lw: 2.5 },
      { d: 'M38 0H62L78 50Q50 60 22 50Z', fill: '#e8587a', alpha: 0.55 },
      { d: 'M3 54Q13 63 25 56Q38 63 50 56Q62 63 75 56Q87 63 97 54', fill: 'none', stroke: '#ffd23f', lw: 3.5 },
    ] },
    { z: 'front', anchor: 'bottom', x: 0.52, y: 0.02, w: 0.3, vbH: 500, parts: [
      { d: 'M2 70a48 48 0 1 0 96 0a48 48 0 1 0 -96 0Z', fill: '#ff9ec4', alpha: 0.45, glow: true },
      { d: 'M45 120H55V500H45Z', fill: '#d9a21b', stroke: '#8a5a00', lw: 8 },
      { d: 'M14 96Q50 134 86 96L80 124Q50 154 20 124Z', fill: '#ffd23f', stroke: '#8a5a00', lw: 8 },
      { d: 'M6 66a44 44 0 1 0 88 0a44 44 0 1 0 -88 0Z', fill: '#ff4d8d', stroke: '#c0245f', lw: 8 },
      { d: 'M30 50a11 11 0 1 0 22 0a11 11 0 1 0 -22 0Z', fill: '#ffffff', alpha: 0.85 },
      { d: 'M24 330a26 26 0 1 0 52 0a26 26 0 1 0 -52 0Z', fill: '#ffe0bd', stroke: '#d9a679', lw: 8 },
    ] },
    { z: 'front', anchor: 'head', x: 0, y: 0, w: 0.92, vbH: 44, parts: [
      { d: 'M6 40L10 12L30 27L50 4L70 27L90 12L94 40Z', fill: '#ffd23f', stroke: '#c98a00' },
      { d: 'M6 40H94', fill: 'none', stroke: '#c98a00' },
      { d: 'M44 14a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z', fill: '#ff4d8d', stroke: '#c0245f' },
      { d: 'M5 13a5 5 0 1 0 10 0a5 5 0 1 0 -10 0Z', fill: '#6ee7ff', stroke: '#1d9bb8' },
      { d: 'M85 13a5 5 0 1 0 10 0a5 5 0 1 0 -10 0Z', fill: '#6ee7ff', stroke: '#1d9bb8' },
      { d: 'M26 31a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0Z', fill: '#ffffff', stroke: '#c98a00' },
      { d: 'M67 31a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0Z', fill: '#ffffff', stroke: '#c98a00' },
    ] },
  ] } },
  // WEB HERO: red web-pattern mask, one arm up shooting a web, crouched stance. Its own pose ('hero').
  { id: 'webhero', icon: '🕷️', name: 'Web Hero', price: 0, pose: 'hero', previewOnly: true, art: { layers: [
    { z: 'front', anchor: 'top', x: 0, y: -0.03, w: 1.06, vbH: 100, parts: [
      { d: 'M14 0H86Q100 0 100 14V86Q100 100 86 100H14Q0 100 0 86V14Q0 0 14 0Z', fill: '#d62839', stroke: '#7a0f1b', lw: 3 },
      { d: 'M50 50L50 0M50 50L92 8M50 50L100 50M50 50L92 92M50 50L50 100M50 50L8 92M50 50L0 50M50 50L8 8', fill: 'none', stroke: '#6f0f1d', lw: 1.6 },
      { d: 'M50.0 34.0Q55.6 37.6 63.4 36.6Q62.4 44.4 66.0 50.0Q62.4 55.6 63.4 63.4Q55.6 62.4 50.0 66.0Q44.4 62.4 36.6 63.4Q37.6 55.6 34.0 50.0Q37.6 44.4 36.6 36.6Q44.4 37.6 50.0 34.0ZM50.0 21.0Q60.2 27.6 74.4 25.6Q72.4 39.8 79.0 50.0Q72.4 60.2 74.4 74.4Q60.2 72.4 50.0 79.0Q39.8 72.4 25.6 74.4Q27.6 60.2 21.0 50.0Q27.6 39.8 25.6 25.6Q39.8 27.6 50.0 21.0ZM50.0 8.0Q64.8 17.5 85.3 14.7Q82.5 35.2 92.0 50.0Q82.5 64.8 85.3 85.3Q64.8 82.5 50.0 92.0Q35.2 82.5 14.7 85.3Q17.5 64.8 8.0 50.0Q17.5 35.2 14.7 14.7Q35.2 17.5 50.0 8.0Z', fill: 'none', stroke: '#6f0f1d', lw: 1.6 },
      { d: 'M10 13C13 24 28 33 47 48C38 60 14 64 6 49C2 38 7 22 10 13Z', fill: '#0a0a0a' },        // eyes: thick black outline with a pointed horn on the outer top corner
      { d: 'M90 13C87 24 72 33 53 48C62 60 86 64 94 49C98 38 93 22 90 13Z', fill: '#0a0a0a' },
      { d: 'M11 33C22 34 34 41 42 48C34 57 15 59 10 48C8 42 9 37 11 33Z', fill: '#ffffff' },        // big white lenses slanting down toward the middle
      { d: 'M89 33C78 34 66 41 58 48C66 57 85 59 90 48C92 42 91 37 89 33Z', fill: '#ffffff' },
    ] },
    { z: 'front', pose: true, anchor: 'top', x: 1.35, y: -0.99, w: 0.8, vbH: 80, parts: [
      { d: 'M0 80Q30 50 72 12', fill: 'none', stroke: '#6b7a99', lw: 5.5 },
      { d: 'M0 80Q30 50 72 12', fill: 'none', stroke: '#ffffff', lw: 2.6 },
      { d: 'M72 12L88.0 12.0M72 12L80.0 25.9M72 12L64.0 25.9M72 12L56.0 12.0M72 12L64.0 -1.9M72 12L80.0 -1.9M79.0 12.0Q76.3 14.5 75.5 18.1Q72.0 17.0 68.5 18.1Q67.7 14.5 65.0 12.0Q67.7 9.5 68.5 5.9Q72.0 7.0 75.5 5.9Q76.3 9.5 79.0 12.0ZM85.0 12.0Q80.0 16.6 78.5 23.3Q72.0 21.2 65.5 23.3Q64.0 16.6 59.0 12.0Q64.0 7.4 65.5 0.7Q72.0 2.8 78.5 0.7Q80.0 7.4 85.0 12.0Z', fill: 'none', stroke: '#6b7a99', lw: 3.6 },
      { d: 'M72 12L88.0 12.0M72 12L80.0 25.9M72 12L64.0 25.9M72 12L56.0 12.0M72 12L64.0 -1.9M72 12L80.0 -1.9M79.0 12.0Q76.3 14.5 75.5 18.1Q72.0 17.0 68.5 18.1Q67.7 14.5 65.0 12.0Q67.7 9.5 68.5 5.9Q72.0 7.0 75.5 5.9Q76.3 9.5 79.0 12.0ZM85.0 12.0Q80.0 16.6 78.5 23.3Q72.0 21.2 65.5 23.3Q64.0 16.6 59.0 12.0Q64.0 7.4 65.5 0.7Q72.0 2.8 78.5 0.7Q80.0 7.4 85.0 12.0Z', fill: 'none', stroke: '#ffffff', lw: 1.6 },
    ] },
  ] } },
];
SPECIAL.forEach((x) => { x.cat = 'special'; });

// Secret codes -> exclusive item. Only a scrambled version of the code is stored here (make one with
// `node tools/gift-hash.mjs "your secret"`), so the code can't be read from the source.
export const GIFT_CODES = { '20a7w3bb8u6': 'royal', '2fk8zwjgkig': 'webhero' };

export const WEARABLES = [...HATS, ...GLASSES, ...MASKS, ...SPECIAL];
export const HAT_BY_ID = Object.fromEntries(WEARABLES.map((h) => [h.id, h]));
export const isFaceItem = (id) => !!HAT_BY_ID[id] && (HAT_BY_ID[id].cat === 'glasses' || HAT_BY_ID[id].cat === 'mask');   // glasses / masks
export const isHeadHat = (id) => !!HAT_BY_ID[id] && (HAT_BY_ID[id].cat === 'hat' || HAT_BY_ID[id].cat === 'special');

// End-of-match coins: everybody gets BASE + PER_STAGE per cleared stage; places and awards add a bonus.
export const COINS = {
  BASE: 5, PER_STAGE: 5, MAX_STAGE_COINS: 100,
  PLACE: [30, 20, 10],     // 1st, 2nd, 3rd
  AWARD: 10,               // per award won
};