// The match: stages, the chain, the rising hazard, wind, platforms, deadweight and the results ladder.
// This runs on the HOST only. Everyone else gets snapshots (see netsync.js).
// No DOM code in here.
//
// A match is endless: stage after stage, until the whole team is dead.
//   intro   : stage start. 0-1 s spawn + chain (first stage), 1-3 s the hazard rises into view, 3-5 s get ready.
//             The stage's platforms do not exist yet (locked): they pop in the moment the countdown ends.
//   active  : climb! The hazard rises (faster all the time). A stage is cleared when ALL living players stand
//             on the full-width rest platform at the top.
//   rest    : the old liquid drains away, everybody rests. Then the next stage's intro announces the next hazard.
//   resolve : the last living player went down. Short pause, then ...
//   over    : results ladder (last to go down ranks highest).
//
// Dead players are NOT removed. A player the hazard touches becomes deadweight: no controls, still attached to
// the chain, 25 % weight, pulled around by the chain forever.

import { GAME, STAGE, PLAYER_SIZE, PSTATE, PLATFORM_KIND, CHAIN, CLIMB, SWING, HAZARD, WEIGHT, RESCUE, EMOTES, EMOTE, GHOST, AWARDS } from './config.js';
import { MODES, TWISTS, pickTwist, envFor } from './modes.js';
import { applyMagnets, clearMagnet, assignMagnets } from './magnet.js';
import { stepBody, resolveBodyCollisions, ZERO_INPUT } from './physics.js';
import { createGround, createDemoPad, createRescueLedge, generateStage, updatePlatformMotion, updatePlatforms, platformEnv } from './platforms.js';
import { createLinks, removeLinksOf, solveChain, strengthFor } from './chain.js';
import { Wind } from './wind.js';
import { Quake } from './quake.js';
import { createBotBrain, botInput } from './bots.js';

const shuffle = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const smooth = (t) => t * t * (3 - 2 * t);
export const DEATH_CODES = ['', 'water', 'lava', 'fall', 'left'];

export class Match {
  constructor(roster, forcedTwist = '') {
    this.forcedTwist = forcedTwist;   // solo test: a twist id, or '' for random
    this.time = 0;
    this.bodies = roster.map((r) => ({
      id: r.id,
      name: r.name,
      colorId: r.colorId,
      hat: r.hat || '',
      w: PLAYER_SIZE, h: PLAYER_SIZE,
      x: 0, y: 0, vx: 0, vy: 0,
      onGround: false, coyote: 0, standingOn: null,
      weight: WEIGHT.BASE,
      alive: true,               // a living, controllable player
      dead: false,               // drowned / burned: deadweight, still in the chain
      deadBy: '',
      diedAt: -1,
      left: false,               // disconnected: removed from the chain and the physics
      state: PSTATE.GROUNDED,
      load: 0,                   // weight carried through the chain right now
      hangT: 0, climbT: 0, climbCd: 0, grip: 0, prevJ: 0,
      drown: 0,
      safeT: 0,                  // just rescued: the hazard cannot take them yet
      emote: 0, emoteT: 0, emoteReady: 0,   // speech bubble: EMOTES index + 1 (0 = none), seconds left, earliest next emote
      stats: { anchor: 0, climbs: 0, rescues: 0, danger: 0, hang: 0, revived: 0, emotes: 0 },   // for the end-of-match awards
      input: { l: 0, r: 0, j: 0 },
      inputAt: 0,
      brain: r.bot ? createBotBrain() : null,
    }));
    this.byId = new Map(this.bodies.map((b) => [b.id, b]));
    this.platforms = [];
    this.platVersion = 0;      // changes whenever platforms are added / removed (snapshots send the list then)
    this.links = [];
    this.wind = new Wind();
    this.quake = new Quake();     // earthquake mode: screen shake + blackout
    this.hazard = { y: 0, v: 0 };
    this.rescue = null;        // the rescue pickup: { x, y, ledgeId }
    this.stage = 0;
    this.groundY = GAME.START_PLATFORM.y;
    this.restY = 0;
    this.restId = null;
    this.groundId = null;
    this._next = null;         // the next stage, built while the team rests
    this.mode = null;
    this.twist = TWISTS[0];    // stage twist: turbo / magnet (on top of the water / lava)
    this.phase = 'intro';
    this.phaseLeft = 0;
    this.outIds = [];          // players who went down in the current stage
    this.stagesCleared = 0;
    this.ranking = [];         // ids, best first (filled when the match is over)
    this.awards = [];          // end-of-match awards: { a: AWARDS index, id: player id, v: value } (filled when the match is over)
    this._elapsed = 0;
    this._first = true;
    this._startFirstStage();
  }

  // Platforms that exist for the players (locked ones are not drawn, not sent and not solid).
  visiblePlatforms() { return this.platforms.filter((p) => !p.locked); }

  aliveBodies() { return this.bodies.filter((b) => b.alive); }          // living players
  presentBodies() { return this.bodies.filter((b) => !b.left); }        // living + deadweight
  simBodies() { return this.bodies.filter((b) => !b.left); }

  // ---------- Inputs from outside ----------

  setInput(id, input) {
    const b = this.byId.get(id);
    if (!b) return;
    b.input = { l: input.l ? 1 : 0, r: input.r ? 1 : 0, j: input.j ? 1 : 0 };
    b.inputAt = this.time;
  }

  // Quick emote / ping (keys 1-6). Anybody can send one, living or fallen. `k` = index in EMOTES.
  emote(id, k) {
    const b = this.byId.get(id);
    if (!b || b.left || !Number.isInteger(k) || k < 0 || k >= EMOTES.length || EMOTES[k].auto) return;
    if (this.phase === 'over' || this.time < b.emoteReady) return;
    b.emoteReady = this.time + EMOTE.COOLDOWN;
    b.stats.emotes++;
    this._say(b, k);
  }

  _say(b, k) { b.emote = k + 1; b.emoteT = EMOTE.DURATION; }
  _sayId(b, emoteId) { this._say(b, EMOTES.findIndex((e) => e.id === emoteId)); }

  // A player left the game: they leave the chain too (a disconnect is not deadweight).
  removePlayer(id) {
    const b = this.byId.get(id);
    if (!b || b.left) return;
    b.left = true;
    if (b.alive) { b.alive = false; b.deadBy = 'left'; b.diedAt = this.time; }
    this.links = removeLinksOf(this.links, b.id);
    if (this.phase !== 'over' && this.phase !== 'resolve' && this.aliveBodies().length === 0) this._endMatch();
  }

  // ---------- Stages ----------

  _startFirstStage() {
    this.stage = 1;
    const ground = createGround(GAME.START_PLATFORM.y);
    const gen = generateStage(1, ground);
    gen.platforms.forEach((p) => { p.locked = true; });   // appear at GO
    this.platforms = [ground, ...gen.platforms];
    this.platVersion++;
    this.groundY = ground.y; this.groundId = ground.id;
    this.restY = gen.restY; this.restId = gen.rest.id;

    // One chain through everybody, in a random order: A - B - C - D.
    const order = shuffle(this.presentBodies());
    this.links = createLinks(order.map((b) => b.id));

    // Everyone spawns on the ground, side by side in chain order.
    const span = Math.min(900, 120 * order.length);
    const x0 = (1280 - span) / 2;
    const step = span / Math.max(1, order.length);
    order.forEach((b, i) => {
      b.x = x0 + step * (i + 0.5) - b.w / 2;
      this._resetOnPlatform(b, ground);
    });
    this._first = true;
    this._chooseMode(ground, gen.platforms, !this.forcedTwist);   // stage 1 has no twist (unless solo test forces one)
    this._beginIntro();
  }

  // Every stage has exactly ONE mode (wind, ice, gravity, turbo, magnet, scramble). It is picked when the stage before
  // is cleared, announced during the rest and ALREADY ACTIVE then, so the team can try it out on the flat platform.
  // `ground` = the platform the team stands on until GO. `newPlatforms` = the (still hidden) platforms of the coming stage.
  _chooseMode(ground, newPlatforms, noTwist = false) {
    this.twist = noTwist ? TWISTS[0] : (TWISTS.find((t) => t.id === this.forcedTwist) || pickTwist(this.twist));
    this._modeClock = 0;
    this.wind.reset();
    if (this.twist.id === 'wind') this.wind._next = 2;      // first gust comes quickly, so it can be tried out
    this.quake.reset();
    this.platforms = this.platforms.filter((p) => !p.demo);
    for (const p of this.platforms) p.mg = 0;
    if (this.twist.id === 'magnet') {
      const K = PLATFORM_KIND;
      assignMagnets(newPlatforms.filter((p) => p.kind === K.NORMAL || p.kind === K.SMALL || p.kind === K.SLIPPERY), this.stage + (this._first ? 0 : 1));
      // practice: one blue and one red pad above the rest platform (they drop away at GO)
      this.platforms.push(createDemoPad(190, ground.y - 100, 110, 1), createDemoPad(980, ground.y - 100, 110, -1));
    }
    this.platVersion++;
  }

  // Solo test: applies right away before / between stages, otherwise from the next stage.
  forceTwist(id) {
    this.forcedTwist = id;
    if (!id || (this.phase !== 'intro' && this.phase !== 'rest')) return;
    const next = this._next;
    const ground = next ? next.ground : this.platforms.find((p) => p.id === this.groundId);
    this._chooseMode(ground, next ? next.gen.platforms : this.platforms.filter((p) => p.locked));
  }

  _beginIntro() {
    this.mode = MODES[Math.floor(Math.random() * MODES.length)];   // water or lava, random every stage
    this.phase = 'intro';
    this.phaseLeft = GAME.INTRO_SECONDS;
    this.outIds = [];
    this._elapsed = 0;
    this.rescue = null;
    this._rescueUsed = false;    // a rescue heart is on the field, or was missed
    this._rescues = 0;           // hearts picked up this stage (at most RESCUE.MAX_PER_STAGE)
    this._rescueWait = RESCUE.DELAY;
    this.hazard = { y: this.groundY + HAZARD.HIDE_OFFSET, v: 0 };
  }

  _resetOnPlatform(b, p) {
    b.y = p.y - b.h;
    b.vx = 0; b.vy = 0;
    b.onGround = false; b.standingOn = null; b.coyote = 0;
  }

  _activate() {
    this.phase = 'active';
    this._elapsed = 0;
    // GO! The stage's platforms appear now (not before, so nobody can climb during the countdown).
    let appeared = false;
    for (const p of this.platforms) {
      if (p.locked) { p.locked = false; p.age = 0; appeared = true; }
    }
    for (const p of this.platforms) if (p.demo) { p.fall = true; appeared = true; }   // practice pads drop away
    if (appeared) this.platVersion++;
    this.hazard = { y: this.groundY + HAZARD.START_OFFSET, v: HAZARD.SPEED0 };
  }

  // Everyone alive stands on the rest platform: the stage is cleared.
  _checkClear() {
    const living = this.aliveBodies();
    if (!living.length) return;
    if (!living.every((b) => b.onGround && b.standingOn === this.restId)) return;
    this.stagesCleared++;
    this.rescue = null;
    const ground = this.platforms.find((p) => p.id === this.restId);
    const gen = generateStage(this.stage + 1, ground);
    gen.platforms.forEach((p) => { p.locked = true; });   // appear when the next stage starts
    this._next = { ground, gen };
    this.platforms.push(...gen.platforms);
    this.platforms = this.platforms.filter((p) => p.y < ground.y + 450);    // forget what is far below
    this.platVersion++;
    this.hazard.v = 0;
    this._chooseMode(ground, gen.platforms);
    this.phase = 'rest';
    this.phaseLeft = GAME.REST_SECONDS;
  }

  _nextStage() {
    const { ground, gen } = this._next;
    this._next = null;
    this.stage += 1;
    this.groundY = ground.y; this.groundId = ground.id;
    this.restY = gen.restY; this.restId = gen.rest.id;
    this._first = false;
    this._beginIntro();
  }

  // ---------- Update ----------

  update(dt) {
    if (this.phase === 'over') return;
    this.time += dt;
    for (const b of this.bodies) if (b.emoteT > 0) b.emoteT = Math.max(0, b.emoteT - dt);
    updatePlatformMotion(this.platforms, this.time);
    if (this.phase === 'intro') this._tickIntro(dt);
    else if (this.phase === 'active') this._tickActive(dt);
    else if (this.phase === 'rest') this._tickRest(dt);
    else if (this.phase === 'resolve') this._tickResolve(dt);
  }

  _humanInput(b) {
    return this.time - b.inputAt > GAME.INPUT_STALE_SECONDS ? ZERO_INPUT : b.input;
  }

  _bodyEnv(b, env, plat) {
    if (b.dead) {
      // Limp: gravity, wind and the chain move it. A fallen player can only swing the body sideways (GHOST).
      if (b.onGround) return { ...platformEnv(env, plat), maxSpeed: GHOST.GROUND_SPEED, groundAccel: GHOST.GROUND_ACCEL };
      return { ...env, airAccel: GHOST.ACCEL, maxSpeed: GHOST.MAX_SPEED, airDecel: SWING.DECEL + Math.abs(env.wind) * SWING.WIND_COUPLING, windGround: 1 };
    }
    const strength = strengthFor(b.load);
    if (b.state === PSTATE.HANGING || b.state === PSTATE.RECOVERING) {
      // Swinging: momentum stays, the wind pushes you around.
      return {
        ...env,
        airAccel: SWING.ACCEL * strength,
        airDecel: SWING.DECEL + Math.abs(env.wind) * SWING.WIND_COUPLING,
        maxSpeed: SWING.MAX_SPEED * (0.5 + 0.5 * strength),
        windGround: 1,
        gravity: env.gravity * (b.grip > 0 ? CLIMB.GRIP_GRAVITY : 1),
      };
    }
    const e = platformEnv(env, plat);
    return {
      ...e,
      maxSpeed: e.maxSpeed * strength,
      groundAccel: e.groundAccel * (0.5 + 0.5 * strength),
      airAccel: e.airAccel * (0.5 + 0.5 * strength),
      jumpScale: Math.pow(strength, 0.5),
    };
  }

  // A hanging player presses jump to climb: a kick upward, weaker when more weight hangs on them.
  _climb(b, input, dt) {
    b.climbCd = Math.max(0, b.climbCd - dt);
    b.grip = Math.max(0, b.grip - dt);
    b.climbT = Math.max(0, b.climbT - dt);
    const press = input.j && !b.prevJ;
    const hanging = b.state === PSTATE.HANGING || b.state === PSTATE.RECOVERING;
    if (press && hanging && !b.onGround && b.climbCd <= 0) {
      const s = strengthFor(b.load);
      b.vy = -CLIMB.SPEED * s;
      // Hand over hand: take in some of the link that is holding us up, so progress is kept.
      let hold = null;
      for (const l of this.links) {
        if ((l.a === b.id || l.b === b.id) && (!hold || l.T > hold.T)) hold = l;
      }
      if (hold && hold.T > 0.2) {
        // Pulling yourself up pulls the one above you down (equal and opposite).
        const up = this.byId.get(hold.a === b.id ? hold.b : hold.a);
        // (momentum is conserved: a light dead anchor is pushed down harder)
        if (up && !up.left && !up.onGround) up.vy += Math.min(900, CLIMB.SPEED * s * CLIMB.REACTION * (b.weight / up.weight));
        hold.len = Math.max(CLIMB.MIN_LEN, hold.len - CLIMB.REEL * s);
        hold.holdT = 0.6;
      }
      b.grip = CLIMB.GRIP_SECONDS;
      b.climbCd = CLIMB.COOLDOWN;
      b.climbT = CLIMB.ANIM_SECONDS;
      b.stats.climbs++;
    }
    b.prevJ = input.j;
  }

  // Moves everybody (living AND dead) one step. Returns living players who fell far out of the world.
  _simulate(dt, env, locked) {
    const sim = this.simBodies();
    const living = sim.filter((b) => b.alive);
    const platById = new Map(this.platforms.map((p) => [p.id, p]));
    const solid = this.platforms.filter((p) => !p.fall && !p.locked);

    for (const b of sim) {
      const plat = b.onGround ? platById.get(b.standingOn) : null;
      if (plat && !plat.fall) b.x += plat.vx * dt;          // ride moving platforms
      let input = ZERO_INPUT;
      if (b.alive && !locked) {
        input = !b.brain ? this._humanInput(b) : botInput(b, {
          env, platforms: solid, phase: this.phase, hazardY: this.hazard.y,
          neighbors: (me) => this.links.filter((l) => l.a === me.id || l.b === me.id)
            .map((l) => this.byId.get(l.a === me.id ? l.b : l.a)),
        }, dt);
        if (b.brain) this._botChatter(b);
      } else if (b.dead && !locked && this.phase === 'active') {
        // A fallen player can still swing (left / right), never jump.
        if (!b.brain) { const h = this._humanInput(b); input = { l: h.l, r: h.r, j: 0 }; }
        else input = this._botGhost(b);
      }
      if (b.alive) this._climb(b, input, dt);
      if (b.alive && env.magnet) applyMagnets(b, solid); else clearMagnet(b);
      stepBody(b, input, this._bodyEnv(b, env, plat), solid, dt);
    }
    resolveBodyCollisions(living);                           // dead bodies do not block anybody
    solveChain(this.links, sim, platById, dt, env.gravity);

    for (const b of sim) b.x = Math.max(0, Math.min(1280 - b.w, b.x));
    this._updateStates(sim, dt);
    this._relaxLinks(dt);
    const before = this.platforms.length;
    this.platforms = updatePlatforms(this.platforms, living, dt, this.phase === 'active');
    if (this.platforms.length !== before) this.platVersion++;
    return living.filter((b) => b.y > this.groundY + 1000);
  }

  // Links let their chain back out once nobody is hanging on them any more.
  _relaxLinks(dt) {
    for (const l of this.links) {
      if (l.len >= CHAIN.LINK_LENGTH) continue;
      l.holdT = Math.max(0, (l.holdT || 0) - dt);
      if (l.holdT > 0) continue;                 // a climber is still holding what they took in
      const a = this.byId.get(l.a);
      const b = this.byId.get(l.b);
      const hanging = (x) => x.state === PSTATE.HANGING || x.state === PSTATE.RECOVERING;
      if (hanging(a) || hanging(b)) continue;
      l.len = Math.min(CHAIN.LINK_LENGTH, l.len + CLIMB.RELAX_SPEED * dt);
    }
  }

  // grounded / airborne / falling / hanging / recovering (dead bodies are always DEAD).
  _updateStates(sim, dt) {
    const byId = this.byId;
    for (const b of sim) {
      if (b.dead) { b.state = PSTATE.DEAD; continue; }
      b.hangT = Math.max(0, b.hangT - dt);
      if (b.onGround) { b.state = PSTATE.GROUNDED; b.hangT = 0; continue; }
      let supported = false;
      for (const l of this.links) {
        if (l.a !== b.id && l.b !== b.id) continue;
        if (l.T < 0.3) continue;
        const o = byId.get(l.a === b.id ? l.b : l.a);
        if (o && !o.left && (o.onGround || o.y + o.h / 2 < b.y + b.h / 2 - 8)) supported = true;
      }
      if (supported) b.hangT = 0.35;
      if (b.hangT > 0) b.state = b.climbT > 0 ? PSTATE.RECOVERING : PSTATE.HANGING;
      else b.state = b.vy > 420 ? PSTATE.FALLING : PSTATE.AIRBORNE;
    }
  }

  // The hazard's surface during the intro: hidden, rises into view, then waits.
  _hazardIntro() {
    const t = GAME.INTRO_SECONDS - this.phaseLeft;
    const a = GAME.PREP_SPAWN_END;
    const b = GAME.PREP_REVEAL_END;
    const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
    const hide = this.groundY + HAZARD.HIDE_OFFSET;
    const start = this.groundY + HAZARD.START_OFFSET;
    this.hazard.y = hide + (start - hide) * smooth(u);
    this.hazard.v = 0;
  }

  _tickIntro(dt) {
    this._hazardIntro();
    const t = GAME.INTRO_SECONDS - this.phaseLeft;
    this._tickMode(dt);
    const fallen = this._simulate(dt, this._modeEnv(), this._first && t < GAME.PREP_SPAWN_END);
    // Nobody is out before the stage begins: put them back on the ground.
    const ground = this.platforms.find((p) => p.id === this.groundId);
    for (const b of fallen) { b.x = 640 - b.w / 2; this._resetOnPlatform(b, ground); }
    this.phaseLeft -= dt;
    if (this.phaseLeft <= 0) this._activate();
  }

  // The stage mode is in force from the rest before the stage until the stage is over (practice + the real thing).
  _modeEnv() { return envFor(this.mode, this.wind.speed, true, this.twist); }

  _tickMode(dt) {
    this._modeClock = (this._modeClock || 0) + dt;
    if (this.twist.id === 'wind') this.wind.update(dt, this._modeClock, false);
    if (this.twist.id === 'quake' || this.twist.id === 'dark') this.quake.update(dt, this.twist.id); else if (this.quake.shake || this.quake.dark) this.quake.reset();
  }

  _tickActive(dt) {
    this._elapsed += dt;
    // The hazard rises smoothly, a little faster all the time (and faster in later stages).
    const scale = Math.min(STAGE.SPEED_MAX, 1 + (this.stage - 1) * STAGE.SPEED_SCALE) * (this.stage === 1 ? STAGE.GENTLE_SPEED : 1);
    this.hazard.v = (HAZARD.SPEED0 + HAZARD.ACCEL * this._elapsed) * scale;
    this.hazard.y -= this.hazard.v * dt;
    this._tickMode(dt);

    const fallen = this._simulate(dt, this._modeEnv(), false);
    this._trackStats(dt);
    this._eliminate([...this._checkHazard(dt)], this.mode.id);
    this._eliminate(fallen, 'fall');
    if (this.phase !== 'active') return;
    this._tickRescue(dt);
    this._checkClear();
  }

  // Hanging / falling players are out the moment the surface touches them.
  // Standing or jumping players get a short grace period once half-submerged.
  _checkHazard(dt) {
    const out = [];
    for (const b of this.aliveBodies()) {
      if (b.safeT > 0) { b.safeT -= dt; continue; }
      const hangs = b.state === PSTATE.HANGING || b.state === PSTATE.RECOVERING || b.state === PSTATE.FALLING;
      if (hangs) {
        if (b.y + b.h >= this.hazard.y + HAZARD.TOUCH_DEPTH) out.push(b);
        continue;
      }
      const under = (b.y + b.h - this.hazard.y) / b.h;
      if (under >= HAZARD.SUBMERGE) b.drown += dt; else b.drown = Math.max(0, b.drown - dt * 2);
      if (b.drown >= HAZARD.GRACE) out.push(b);
    }
    return out;
  }

  // Rescue pickup: appears once per stage while a teammate is down. A living player who touches it
  // brings back the one who has been down the longest.
  _tickRescue(dt) {
    const down = this.presentBodies().filter((b) => b.dead).sort((a, b) => a.diedAt - b.diedAt);
    if (!this.rescue) {
      if (this._rescueUsed || !down.length || this._rescues >= RESCUE.MAX_PER_STAGE) return;
      this._rescueWait -= dt;
      if (this._rescueWait > 0) return;
      const highest = Math.min(...this.aliveBodies().map((b) => b.y + b.h));
      const floor = this.hazard.y - 200;       // not too close to the liquid
      const ledge = createRescueLedge(this.platforms, this.restY + 60, Math.min(floor, highest + 100), RESCUE.LEDGE_W)
        || createRescueLedge(this.platforms, this.restY + 60, floor, RESCUE.LEDGE_W);
      if (!ledge) return;
      this.platforms.push(ledge);
      this.platVersion++;
      this.rescue = { x: ledge.x + ledge.w / 2, y: ledge.y - 26, ledgeId: ledge.id };
      this._rescueUsed = true;
      return;
    }
    const r = this.rescue;
    const hero = this.aliveBodies().find((b) => Math.abs(b.x + b.w / 2 - r.x) < 40 && Math.abs(b.y + b.h / 2 - r.y) < 40);
    if (hero && down.length) {
      this._revive(down[0], hero);
      this.rescue = null;
      this._rescues++;
      this._rescueUsed = false;                // another heart may follow if somebody is still down
      this._rescueWait = RESCUE.DELAY;
    } else if (this.hazard.y < r.y + 20 || !this.platforms.some((p) => p.id === r.ledgeId && !p.fall)) {
      this.rescue = null;                      // missed it
    }
  }

  _revive(b, hero) {
    Object.assign(b, {
      alive: true, dead: false, deadBy: '', diedAt: -1, weight: WEIGHT.BASE, drown: 0, safeT: RESCUE.SAFE_SECONDS,
      x: hero.x, y: hero.y - b.h - 4, vx: 0, vy: -600, onGround: false, standingOn: null, state: PSTATE.AIRBORNE,
    });
    if (b.brain) b.brain.targetId = null;
    this.outIds = this.outIds.filter((id) => id !== b.id);
    hero.stats.rescues++;
    b.stats.revived++;                         // the Zombie award: back from the dead
    this._sayId(hero, 'rescued');
  }

  _tickRest(dt) {
    this.hazard.y += HAZARD.SINK_SPEED * dt;             // the old liquid drains away
    this._tickMode(dt);
    this._simulate(dt, this._modeEnv(), false);
    this.phaseLeft -= dt;
    if (this.phaseLeft <= 0) this._nextStage();
  }

  _tickResolve(dt) {
    this._simulate(dt, envFor(this.mode, 0, false), true);
    this.phaseLeft -= dt;
    if (this.phaseLeft <= 0) {
      this.ranking = this.bodies.slice().sort((a, b) => b.diedAt - a.diedAt).map((b) => b.id);
      this.awards = this._computeAwards();
      this.phase = 'over';
      this.phaseLeft = 0;
    }
  }

  // A player the hazard touched becomes deadweight: they stay in the chain, only the controls are gone.
  _eliminate(list, reason) {
    let any = false;
    for (const b of list) {
      if (!b.alive) continue;
      b.alive = false;
      b.dead = true;
      b.deadBy = reason;
      b.diedAt = this.time;
      b.weight = WEIGHT.DEAD;
      b.input = { l: 0, r: 0, j: 0 };
      b.climbT = 0; b.grip = 0; b.hangT = 0;
      b.state = PSTATE.DEAD;
      this.outIds.push(b.id);
      any = true;
    }
    if (any && this.phase !== 'resolve' && this.phase !== 'over' && this.aliveBodies().length === 0) this._endMatch();
  }

  _endMatch() {
    this.hazard.v = 0;
    this.phase = 'resolve';
    this.phaseLeft = GAME.RESOLVE_SECONDS;
  }

  // ---------- Stats, awards and bots ----------

  // Numbers for the end-of-match awards (only while the stage is running).
  _trackStats(dt) {
    for (const b of this.aliveBodies()) {
      if (b.onGround && b.load > 0.8) b.stats.anchor += b.load * dt;                       // standing firm while teammates hang on us
      if (b.y + b.h > this.hazard.y - HAZARD.DANGER_PX) b.stats.danger += dt;                // living on the edge
      if (b.state === PSTATE.HANGING || b.state === PSTATE.RECOVERING) b.stats.hang += dt;    // dead weight on the chain
    }
  }

  // One winner per award (the highest number, at least `min`). Nobody wins an award they did nothing for.
  _computeAwards() {
    const out = [];
    AWARDS.forEach((def, a) => {
      let best = null;
      for (const b of this.bodies) {
        if (b.left) continue;
        const v = b.stats[def.stat];
        if (v >= def.min && (!best || v > best.v)) best = { a, id: b.id, v };
      }
      if (best) out.push({ a: best.a, id: best.id, v: Math.round(best.v * 10) / 10 });
    });
    return out;
  }

  // Bots speak up now and then, so emotes can be tried out in solo tests.
  _botChatter(b) {
    if (this.time < b.emoteReady || Math.random() > 0.004) return;
    const hanging = b.state === PSTATE.HANGING || b.state === PSTATE.RECOVERING;
    b.emoteReady = this.time + 4;
    this._sayId(b, hanging ? (Math.random() < 0.5 ? 'help' : 'pull') : (Math.random() < 0.5 ? 'jump' : 'nice'));
  }

  // Fallen bots wiggle a little and laugh.
  _botGhost(b) {
    if (this.time > (b._ghostAt || 0)) {
      b._ghostAt = this.time + 0.6 + Math.random() * 1.4;
      const d = Math.floor(Math.random() * 3) - 1;
      b._ghostDir = d;
      if (this.time >= b.emoteReady && Math.random() < 0.15) { b.emoteReady = this.time + 5; this._sayId(b, 'haha'); }
    }
    return { l: b._ghostDir < 0 ? 1 : 0, r: b._ghostDir > 0 ? 1 : 0, j: 0 };
  }

  // ---------- What to draw ----------

  view() {
    return {
      phase: this.phase,
      phaseLeft: Math.max(0, this.phaseLeft),
      stage: { n: this.stage, groundY: this.groundY, restY: this.restY },
      stagesCleared: this.stagesCleared,
      mode: this.mode,
      twist: this.twist,
      aliveCount: this.aliveBodies().length,
      total: this.presentBodies().length,
      outIds: this.outIds,
      ranking: this.ranking,
      hazard: { y: this.hazard.y, v: this.hazard.v },
      wind: { kind: this.wind.kind, speed: this.wind.speed, warn: this.wind.warnKind },
      quake: { shake: this.quake.shake, dark: this.quake.dark },
      rescue: this.rescue,
      awards: this.awards,
      links: this.links.map((l) => ({ a: l.a, b: l.b, T: l.T, ratio: l.ratio, len: l.len })),
      players: this.bodies.map((b) => ({
        id: b.id, name: b.name, colorId: b.colorId, hat: b.hat,
        x: b.x, y: b.y, vx: b.vx, vy: b.vy, w: b.w, h: b.h, alive: b.alive, dead: b.dead, deadBy: b.deadBy, gone: b.left,
        onGround: b.onGround, state: b.state, load: b.load,
        free: this._isFree(b) ? 1 : 0,
        emote: b.emoteT > 0 ? b.emote : 0, emoteT: Math.max(0, b.emoteT),
      })),
      platforms: this.visiblePlatforms().map((p) => ({
        id: p.id, x: p.x, y: p.y, w: p.w, h: p.h, timer: p.timer, age: p.age, kind: p.kind,
        vx: p.vx, vy: p.vy, fall: p.fall, mg: p.mg || 0,
      })),
    };
  }

  // True when no chain is anywhere near pulling on this player (a client may then predict them).
  _isFree(b) {
    if (!b.alive) return false;
    for (const l of this.links) {
      if ((l.a === b.id || l.b === b.id) && (l.ratio > 0.88 || l.T > 0.05)) return false;
    }
    return true;
  }
}