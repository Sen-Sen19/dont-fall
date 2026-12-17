// The on-screen text during a match (mode, timer, players left, announcements).
// It only READS the "view" object. It updates the DOM only when something changes.

import { settings } from './settings.js';
import { $ } from './ui.js';
import { GAME, QUAKE, PSTATE, EMOTES, AWARDS, HAT_BY_ID, getColor, isHeadHat } from './config.js';
import { attachWear, wearPose } from './wearables.js';
import { payouts, addCoins, getCoins } from './wallet.js';

const BEST_KEY = 'dontfall.bestStage';   // best number of stages the team cleared on this device
const loadBest = () => { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } };
const saveBest = (n) => { try { localStorage.setItem(BEST_KEY, String(n)); } catch { /* private mode: no record */ } };

export class Hud {
  constructor({ onPlayAgain, onReturn }) {
    this.el = {
      modeIcon: $('#hud-mode-icon'),
      modeName: $('#hud-mode-name'),
      wind: $('#hud-wind'),
      stage: $('#stage'),
      canvas: $('#game-canvas'),
      quakeDark: $('#quake-dark'),
      time: $('#hud-time'),
      bar: $('#hud-time-bar'),
      alive: $('#hud-alive'),
      total: $('#hud-total'),
      round: $('#hud-round'),
      best: $('#hud-best'),
      coins: $('#hud-coins'),
      emoteBar: $('#emote-bar'),
      awards: $('#awards'),
      spectate: $('#hud-spectate'),
      announce: $('#announce'),
      announceTitle: $('#announce-title'),
      announceSub: $('#announce-sub'),
      dim: $('#transition'),
      roundCard: $('#round-card'),
      roundTitle: $('#round-title'),
      roundText: $('#round-text'),
      roundLeft: $('#round-left'),
      conn: $('#conn-banner'),
      over: $('#over-card'),
      podium: $('#podium'),
      confetti: $('#vic-confetti'),
      wallet: $('#vic-wallet'),
      walletNum: $('#vic-coins'),
      overTitle: $('#over-title'),
      overSub: $('#over-sub'),
      again: $('#btn-play-again'),
      back: $('#btn-return-lobby'),
    };
    this.el.again.addEventListener('click', onPlayAgain);
    this.el.back.addEventListener('click', onReturn);
    this._cache = {};
    this.best = loadBest();          // best stage record (cleared stages), kept in localStorage
    this.bestAtStart = this.best;
    this._buildEmoteBar();
    this._buildConfetti();
  }

  // Falling confetti for the winner screen (pure CSS animation).
  _buildConfetti() {
    const bits = ['🎉', '✨', '🎊', '⭐', '💖'];
    for (let i = 0; i < 18; i++) {
      const c = document.createElement('span');
      c.textContent = bits[i % bits.length];
      c.style.left = `${(i * 5.6 + (i % 3) * 2) % 100}%`;
      c.style.animationDelay = `${-(i * 0.47) % 6}s`;
      c.style.animationDuration = `${5 + (i % 4)}s`;
      this.el.confetti.append(c);
    }
  }

  // The on-screen emote buttons (the keys 1-6 do the same). Clicks are read in input.js.
  _buildEmoteBar() {
    const bar = this.el.emoteBar;
    bar.textContent = '';
    EMOTES.forEach((em, k) => {
      if (em.auto) return;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'emote-btn'; b.tabIndex = -1;
      b.dataset.emote = String(k);
      b.title = `${em.text || em.id.toUpperCase()} (${k + 1})`;
      b.setAttribute('aria-label', b.title);
      b.append(em.icon);
      const key = document.createElement('kbd');
      key.textContent = String(k + 1);
      b.append(key);
      bar.append(b);
    });
  }

  reset() {
    this._cache = {};
    this.best = loadBest();
    this.bestAtStart = this.best;
    ['spectate', 'announce', 'roundCard', 'conn', 'over'].forEach((k) => { this.el[k].hidden = true; });
    this.el.dim.classList.remove('is-on');
    delete this.el.stage.dataset.fx;
    this._quake(0, 0, 0);
    this._paid = false;
    this._credited = 0;       // coins picked up this match that are already in the wallet
    this._ghostSince = 0;     // when the local player became a ghost (for the short "you are a ghost" hint)
    document.body.classList.remove('match-over');
  }

  // Earthquake mode: shake the canvas (HUD stays still) and fade the blackout layer. Called every frame.
  _quake(shake, dark, now) {
    const c = this.el.canvas;
    if (shake > 0.01 && settings.shake) {
      const px = shake * QUAKE.SHAKE_PX;
      const x = (Math.sin(now * 0.071) + Math.sin(now * 0.133 + 1.7)) * 0.5 * px;
      const y = (Math.sin(now * 0.089 + 0.6) + Math.sin(now * 0.157 + 2.9)) * 0.5 * px;
      c.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(1.03)`;   // slight zoom hides the edges
      this._shaking = true;
    } else if (this._shaking) { c.style.transform = ''; this._shaking = false; }
    const d = dark > 0.005 ? dark.toFixed(3) : '0';
    if (this._dark !== d) { this.el.quakeDark.style.opacity = d; this._dark = d; }
  }

  // "GO!" during the first moment of a stage: the hazard has barely left its starting height.
  _goFlash(view) { return view.stage.groundY + 80 - view.hazard.y < 3; }

  _text(key, el, text) {
    if (this._cache[key] !== text) { el.textContent = text; this._cache[key] = text; }
  }

  _show(key, el, on) {
    if (this._cache[key] !== on) { el.hidden = !on; this._cache[key] = on; }
  }

  update(view, { localId, isHost, ready, connLost }) {
    this._localId = localId;
    const e = this.el;
    if (!view) return;
    const names = new Map(view.players.map((p) => [p.id, p.name]));
    const me = view.players.find((p) => p.id === localId);

    // Top center: mode, wind, timer
    const tw = view.twist && view.twist.id !== 'none' ? view.twist : null;
    this._text('icon', e.modeIcon, view.mode.icon);
    this._text('mname', e.modeName, view.mode.name);
    const wk = view.wind.kind; const warn = view.wind.warn;
    const windNames = ['', 'BREEZE', 'STRONG WIND', 'GUST'];
    let windTxt = '';
    const live = view.phase === 'intro' || view.phase === 'active' || view.phase === 'rest' || view.phase === 'resolve';
    // The stage mode (one per stage) is always shown; wind adds its gust warnings on top.
    if (live && tw) windTxt = `${tw.icon} ${tw.name}`;
    if (live && warn) windTxt = `⚠ ${windNames[warn]} INCOMING`;
    else if (live && wk) windTxt = `${view.wind.speed < 0 ? '⬅ ' : ''}${windNames[wk]}${view.wind.speed > 0 ? ' ➜' : ''}`;
    const fxId = live && tw ? tw.fx : '';
    this._show('wind', e.wind, !!windTxt);
    this._text('windtxt', e.wind, windTxt);
    // The stage gets a soft coloured glow for the stage mode (see style.css: [data-fx]).
    if (this._cache.fxid !== fxId) { if (fxId) e.stage.dataset.fx = fxId; else delete e.stage.dataset.fx; this._cache.fxid = fxId; }
    const q = live && view.twist && (view.twist.id === 'quake' || view.twist.id === 'dark') && view.quake ? view.quake : null;
    this._quake(q ? q.shake : 0, q ? q.dark : 0, performance.now());

    // Climb progress of the highest living player (0 at the ground, 100 at the rest platform)
    let timeText = '--';
    let pct = 0;
    const living = view.players.filter((p) => p.alive);
    if (living.length && view.stage) {
      const best = Math.min(...living.map((p) => p.y + p.h));
      pct = Math.max(0, Math.min(100, ((view.stage.groundY - best) / Math.max(1, view.stage.groundY - view.stage.restY)) * 100));
    }
    if (view.phase === 'intro') { timeText = 'READY'; pct = 0; }
    else if (view.phase === 'rest') { timeText = 'REST'; pct = 100; }
    else if (view.phase === 'active') timeText = `${Math.round(pct)}%`;
    else if (view.phase === 'resolve' || view.phase === 'over') timeText = 'DOWN';
    this._text('time', e.time, timeText);
    const pctKey = Math.round(pct * 2) / 2;
    if (this._cache.pct !== pctKey) { e.bar.style.width = `${pctKey}%`; this._cache.pct = pctKey; }

    // Coins picked up on the platforms go into the wallet right away (so leaving the match does not lose them).
    const mine = me ? (me.coins || 0) : 0;
    if (mine > this._credited) { addCoins(mine - this._credited); this._credited = mine; }
    this._text('coins', e.coins, String(mine));

    // Corner
    this._text('alive', e.alive, String(view.aliveCount));
    this._text('total', e.total, String(view.total));
    this._text('round', e.round, String(view.stage ? view.stage.n : 1));
    if (view.stagesCleared > this.best) { this.best = view.stagesCleared; saveBest(this.best); }   // best-stage record
    this._text('best', e.best, String(this.best));

    // Dead: still chained, the team has to drag you. Ghost: let go of the chain, flies freely (hint for a few seconds).
    const isGhost = !!me && !!me.ghost && !me.gone;
    if (isGhost && !this._ghostSince) this._ghostSince = performance.now();
    else if (!isGhost) this._ghostSince = 0;
    const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const ghostHint = isGhost && performance.now() - this._ghostSince < 7000;
    this._text('spectxt', e.spectate, isGhost ? `👻 You are a ghost! Fly freely: ${touch ? 'use the joystick' : 'WASD / arrows'}` : 'You fell! ◀ ▶ 💖');
    this._show('spec', e.spectate, !!me && !me.gone && view.phase !== 'over' && (isGhost ? ghostHint : !me.alive));

    // Big announcement
    let title = '';
    let sub = '';
    if (view.phase === 'intro') {
      // 5 .. 1 countdown. First stage: 0-1 s spawn + chain. From 1 s the hazard is revealed.
      const t = GAME.INTRO_SECONDS - view.phaseLeft;
      title = String(Math.max(1, Math.ceil(view.phaseLeft)));
      sub = view.stage.n === 1 && t < GAME.PREP_SPAWN_END
        ? ''
        : `${tw ? `${tw.icon} ${tw.name}: ${tw.tip()}` : view.mode.tip()} • Platforms appear at GO!`;
    } else if (view.phase === 'active' && this._goFlash(view)) {
      title = 'GO!';
    } else if (view.phase === 'rest') {
      title = `STAGE ${view.stage.n} CLEARED!`;
      sub = tw ? `NEXT: ${tw.icon} ${tw.name} — ${tw.tip()}. Try it out! ${Math.ceil(view.phaseLeft)}s` : `Catch your breath… ${Math.ceil(view.phaseLeft)}s`;
    } else if (view.phase === 'resolve') {
      title = 'TEAM DOWN';
      sub = 'Everyone went under';
    }
    this._show('announce', e.announce, !!title);
    if (title && this._cache.atitle !== title) {
      e.announceTitle.textContent = title;
      this._cache.atitle = title;
      e.announceTitle.classList.remove('pop');
      void e.announceTitle.offsetWidth; // restart the little pop animation
      e.announceTitle.classList.add('pop');
    }
    this._text('asub', e.announceSub, sub);

    this._show('rc', e.roundCard, false);
    if (e.dim.classList.contains('is-on')) e.dim.classList.remove('is-on');

    // Match over: the ladder (last to go down ranks highest)
    const over = view.phase === 'over';
    this._show('over', e.over, over);
    document.body.classList.toggle('match-over', over);   // hides the game controls on the winner screen
    if (over) {
      const key = view.ranking.join('|');
      if (this._cache.podium !== key) { this._cache.podium = key; this._podium(view); }
      e.again.disabled = false;
      let label = 'PLAY AGAIN';
      if (ready && !ready.solo) {
        if (isHost) label = ready.total > 1 ? `PLAY AGAIN  (${ready.n}/${ready.total} ready)` : 'PLAY AGAIN';
        else label = ready.me ? `✔ READY - waiting  ${ready.n}/${ready.total}` : 'PLAY AGAIN';
      }
      this._text('again', e.again, label);
      e.again.classList.toggle('is-ready', !!(ready && !ready.solo && !isHost && ready.me));
    }

    this._show('conn', e.conn, !!connLost);
  }

  // One character: crown (optional) above a square face with arms, name below. `cheer` = hops and waves.
  _char(p, { crown = false, cheer = false, badge = '', coins = 0 } = {}) {
    const c = getColor(p.colorId);
    const d = document.createElement('div');
    d.className = `vchar${cheer ? ' is-cheer' : ''}`;
    d.innerHTML = '<div class="vbadge"></div><div class="vcrown"></div><div class="vbody"><i class="arm l"></i><i class="arm r"></i><div class="face"></div></div><div class="vname"></div><div class="vcoins"></div>';
    d.querySelector('.vbadge').textContent = badge;
    d.querySelector('.vcrown').textContent = crown ? '👑' : '';
    const f = d.querySelector('.face');
    f.classList.add(`ex${this._faceOf(p.id)}`);
    f.style.background = c.hex; f.style.borderColor = c.dark;
    d.querySelectorAll('.arm').forEach((a) => { a.style.background = c.dark; });
    d.querySelector('.vname').textContent = p.name;
    const vc = d.querySelector('.vcoins');
    if (coins > 0) vc.textContent = `+${coins} 🪙`; else vc.remove();
    if (p.hat && HAT_BY_ID[p.hat]) {                               // hat on top of the square (crown floats above it)
      attachWear(d.querySelector('.vbody'), p.hat);
      if (isHeadHat(p.hat)) d.classList.add('has-hat');                // crown floats above a hat (not above glasses / masks)
    }
    if (cheer && wearPose(p.hat)) d.classList.remove('is-cheer');             // a posed outfit stands still and proud
    else if (cheer) {                                   // every cheerer gets their own dance (dn0..dn5) and timing
      const body = d.querySelector('.vbody');
      body.classList.add(`dn${(this._cheerN = (this._cheerN || 0) + 1) % 6}`);
      body.style.animationDelay = `${-((this._cheerN * 0.37) % 1.2).toFixed(2)}s`;
      body.querySelectorAll('.arm').forEach((a) => { a.style.animationDelay = body.style.animationDelay; });
    }
    if (!badge) d.querySelector('.vbadge').remove();
    if (!crown) d.querySelector('.vcrown').remove();
    return d;
  }

  // Every player gets their own face (8 expressions), the same one wherever they appear on this screen.
  _faceOf(id) {
    if (!this._faces.has(id)) this._faces.set(id, this._faces.size % 8);
    return this._faces.get(id);
  }

  // Winner screen: podium 2 | 1 | 3 (crown above the winner), award winners on the ground below it, everybody else cheering.
  _podium(view) {
    const e = this.el;
    const byId = new Map(view.players.map((p) => [p.id, p]));
    const rank = view.ranking.map((id) => byId.get(id)).filter(Boolean);
    e.podium.textContent = '';
    this._faces = new Map();
    this._pay = payouts(view);
    if (!this._paid) {                          // pay the local player once per match, into this device's wallet
      this._paid = true;
      const mine = this._pay.get(this._localId) || 0;
      const extra = Math.max(0, mine - this._credited);      // the picked-up coins were paid already
      if (extra > 0) addCoins(extra);
      this.el.wallet.hidden = false;
      this.el.walletNum.textContent = String(getCoins());
    }
    const order = [rank[1], rank[0], rank[2]];          // 2nd, 1st, 3rd
    const places = [2, 1, 3];
    order.forEach((p, i) => {
      if (!p) return;
      const col = document.createElement('div');
      col.className = `podium-col p${places[i]}`;
      col.append(this._char(p, { crown: places[i] === 1, cheer: true, coins: this._pay.get(p.id) || 0 }));
      const step = document.createElement('div');
      step.className = 'podium-step'; step.textContent = String(places[i]);
      col.append(step);
      e.podium.append(col);
    });
    const stage = view.stage ? view.stage.n : 1;
    this._text('otitle', e.overTitle, rank[0] ? `${rank[0].name} wins!` : 'Team down');
    const newBest = view.stagesCleared > 0 && view.stagesCleared > this.bestAtStart;
    const record = newBest ? ' • 🏆 NEW BEST!' : (this.best > 0 ? ` • 🏆 Best ${this.best}` : '');
    const myPicked = (byId.get(this._localId) || {}).coins || 0;
    const picked = myPicked > 0 ? ` • 🪙 ${myPicked} picked up` : '';
    e.overSub.textContent = `Stage ${stage} • ${view.stagesCleared} cleared${picked}${record}`;
    this._cache.osub = e.overSub.textContent;
    this._ground(view, byId, rank);
  }

  // The ground below the podium: the award winners (Heaviest Anchor, Best Climber...) and the rest of the team cheering.
  _ground(view, byId, rank) {
    const box = this.el.awards;
    box.textContent = '';
    const done = new Set();
    for (const aw of view.awards || []) {
      const def = AWARDS[aw.a];
      const p = byId.get(aw.id);
      if (!def || !p) continue;
      done.add(p.id);
      const ch = this._char(p, { badge: def.icon, cheer: true, coins: this._pay.get(p.id) || 0 });
      const t = document.createElement('div');
      t.className = 'vaward'; t.textContent = def.title;
      ch.append(t);
      box.append(ch);
    }
    rank.slice(3).forEach((p) => { if (!done.has(p.id)) box.append(this._char(p, { cheer: true, coins: this._pay.get(p.id) || 0 })); });
  }
}