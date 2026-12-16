// CONTROL SCRAMBLE stage mode: while it runs, each player's Left / Right / Jump buttons are shuffled
// (for example Right becomes Jump and Jump becomes Left). Every player gets their own shuffle, and it
// stays the same until the stage is cleared. Client side only: it remaps what the player presses before the
// input is used or sent, so the host and the prediction need no changes. No DOM code.

// Every way to reorder (l, r, j) except "nothing changes". perm[i] = which pressed button drives action i.
const PERMS = [
  [0, 2, 1], [1, 0, 2], [2, 1, 0],   // swap two of them
  [1, 2, 0], [2, 0, 1],              // all three rotate
];
const KEYS = ['l', 'r', 'j'];
const LABEL = { l: 'LEFT', r: 'RIGHT', j: 'JUMP' };

export class Scramble {
  constructor() { this.reset(); }

  reset() {
    this.perm = null;       // null = normal controls
    this._stage = null;     // which stage the current shuffle belongs to
    this._wasOn = false;
    this.version = 0;       // grows on every reshuffle (the HUD flashes on change)
  }

  // on: true while the stage mode is CONTROL SCRAMBLE. Call once per physics step.
  // stage: the number of stages cleared; a new shuffle happens only when it changes.
  update(on, stage) {
    if (!on) {
      if (this._wasOn) this.reset();
      return;
    }
    this._wasOn = true;
    if (!this.perm || stage !== this._stage) { this._stage = stage; this._shuffle(); }
  }

  _shuffle() {
    let next;
    do { next = PERMS[Math.floor(Math.random() * PERMS.length)]; } while (this.perm && next === this.perm && PERMS.length > 1);
    this.perm = next;
    this.version++;
  }

  // { l, r, j } as pressed -> { l, r, j } as the character receives it.
  apply(input) {
    if (!this.perm) return input;
    const out = {};
    KEYS.forEach((k, i) => { out[k] = input[KEYS[this.perm[i]]]; });
    return out;
  }

  // Text for the HUD, e.g. "← LEFT = JUMP   → RIGHT = LEFT   ↑ JUMP = RIGHT"; '' when normal.
  describe() {
    if (!this.perm) return '';
    const arrow = { l: '←', r: '→', j: '↑' };
    // pressing button KEYS[perm[i]] does action KEYS[i]
    return KEYS.map((k, i) => `${arrow[KEYS[this.perm[i]]]} ${LABEL[KEYS[this.perm[i]]]} = ${LABEL[k]}`).join('   ');
  }
}
