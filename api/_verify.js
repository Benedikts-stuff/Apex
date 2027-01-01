/**
 * @fileoverview APEX online: a submitted run, ridden again on the server.
 *
 * The tape (replay.js AX.packTape) holds every input of every physics step. A
 * fresh bike on the start line, given the same inputs, rides the same run: the
 * time it reaches the top in is the time that counts, not the one the browser
 * claims. Only the throttle and the revs at the start come from the tape (the
 * countdown leaves them so); everything else about the bike is the server's
 * own, so a tape cannot bring a stronger engine or a head start.
 *
 * Should the run drift (a browser whose Math functions differ in the last
 * digit), the replayer puts it back on the recorded line: its position only,
 * never its speed or heading (strict). A few small corrections are fine, big
 * ones are not.
 *
 * Circuits (verifyLap): a session of free laps is checked lap by lap, as a
 * chain. The first piece of tape starts on the grid; each further piece starts
 * from where the server's own bike was at the last checkpoint before the line
 * (api/_chain.js keeps that state, signed, with the browser). So no lap ever
 * starts from a state the browser made up, and a session can be as long as
 * you like.
 */
'use strict';
const {AX, PHYSICS} = require('./_lib.js');

const H = 1 / 120;
// Most a tape may hold: ten minutes (the pass from bottom to top; one lap of a
// circuit). Worked out for the Kesselberg, the longest road: the slowest AI
// bike there needs 158.10 s (duetto, pace 0.97); a slow rider takes twice
// that, 316 s = 37900 steps, and 1.5 times that is 474 s = 56900 steps, under
// 72000. TODO: the B500 stages are longer; re-check this number (and
// maxDuration in vercel.json: the Kesselberg's re-ride takes well under a
// second) when they come.
const MAX_STEPS = 120 * 600;
// Corrections back onto the recorded line: at most this many, each at most
// this far [m].
const MAX_SNAPS = 6;
const MAX_DRIFT = 1.0;
// [s] the claimed time may be this far off the one ridden again.
const TIME_TOL = 0.05;
// A circuit's checkpoints: every 12th step (where the tape holds the bike's
// position).
const CHECK = 12;

const LEVELS = {
  easy: 1,
  sport: 1,
  pro: 1,
};
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
// The weather a tape was ridden in: absent = dry; anything that is not one of
// AX.WEATHER's own keys is refused (before unpacking: that does not check it).
const weatherOf = (packed) =>
    (packed.weather === undefined ? 'dry' :
         typeof packed.weather === 'string' &&
             Object.prototype.hasOwnProperty.call(AX.WEATHER, packed.weather) ?
                                    packed.weather :
                                    null);
const elecOk = (e) => !!e && int(e.tc, 0, 3) && int(e.abs, 0, 2) &&
    int(e.wc, 0, 3) && int(e.eb, 1, 3);

/**
 * Reads a packed tape: checks sizes, numbers and events, then unpacks it, with
 * the inputs clamped to what keys and pads can give.
 * @param {*} packed The packed tape as sent (AX.packTape).
 * @param {number} maxSteps The most steps it may hold.
 * @return {?Object} The unpacked tape, or null if it will not do.
 */
function readTape(packed, maxSteps) {
  if (!packed || typeof packed !== 'object') return null;
  const n = packed.n;
  if (!int(n, 1, maxSteps) || !Array.isArray(packed.ch) ||
      packed.ch.length !== 7) {
    return null;
  }
  for (const c of packed.ch) {
    if (!Array.isArray(c) || c.length % 2 || c.length > 2 * n) return null;
    for (let i = 0; i < c.length; i++) {
      if (typeof c[i] !== 'number' || !isFinite(c[i])) return null;
    }
  }
  const evs = Array.isArray(packed.ev) ? packed.ev : [];
  if (evs.length > 2000) return null;
  for (const ev of evs) {
    if (!ev || !int(ev.n, 0, n) ||
        (ev.type !== 'respawn' && ev.type !== 'elec')) {
      return null;
    }
    if (ev.type === 'elec' && !elecOk(ev.elec)) return null;
  }
  if (packed.st &&
      (!Array.isArray(packed.st) || packed.st.length > 8 * (n / 12 + 2))) {
    return null;
  }
  for (const v of packed.st || []) {
    if (typeof v !== 'number' || !isFinite(v)) return null;
  }
  const tape =
      AX.unpackTape(Object.assign({}, packed, {st: packed.st || [], ev: evs}));
  for (let i = 0; i < tape.inp.length; i++) {
    const k = i % 6;
    const v = +tape.inp[i] || 0;
    tape.inp[i] = k === 0 || k === 4 || k === 5 ? Math.max(-1, Math.min(1, v)) :
                                                  Math.max(0, Math.min(1, v));
  }
  for (let i = 0; i < tape.fl.length; i++) {
    tape.fl[i] = (tape.fl[i] | 0) & 31;
  }
  return tape;
}

// The grid place a ride started from: a race with friends has four (js/net.js
// MAX), everything else starts from the first. The others are further back.
const SLOTS = 4;
const slotOk = (packed) =>
    packed.slot == null || int(packed.slot, 0, SLOTS - 1);

/**
 * A fresh bike on the start line: the server's, with only the countdown's
 * throttle and revs and the grid place from the tape.
 * @param {!Object} t The track.
 * @param {!Object} spec The bike's spec (AX.BIKES).
 * @param {string} level The assist level (easy, sport, pro).
 * @param {!Object} e0 The electronics at the start (tc, abs, wc, eb).
 * @param {!Object} packed The packed tape (flying, push, snap, slot).
 * @param {boolean} circuitStart Whether it is the first piece on a circuit.
 * @param {string} weather The weather.
 * @return {{b: !Object, snap: !Object}} The bike and its start state.
 */
function gridBike(t, spec, level, e0, packed, circuitStart, weather) {
  const b = new AX.Bike(
      spec, t, {assist: AX.makeAssist(level, e0), isPlayer: true, weather});
  b.placeOnGrid(packed.slot || 0);
  // A time trial on a circuit starts flying (the lap counts from the first
  // crossing) with a little roll.
  if (circuitStart) {
    b.flying = !!packed.flying;
    if (packed.push) {
      b.vx = Math.cos(b.yaw) * 8;
      b.vz = Math.sin(b.yaw) * 8;
    }
  }
  const snap = AX.snapBike(b);
  const S = packed.snap || {};
  snap.throttle = Math.max(0, Math.min(1, +S.throttle || 0));
  snap.rpm = Math.max(spec.idle, Math.min(spec.redline, +S.rpm || spec.idle));
  return {b, snap};
}

/**
 * The pass: rides one run, bottom to top, again.
 * @param {!Object} trackObj The track ({t, hash}).
 * @param {string} bikeId The bike (a key of AX.BIKES).
 * @param {*} packed The packed tape.
 * @param {?number} claimed The time the browser claims [s], or null.
 * @return {!Object} { ok, time, steps, snaps, drift, hash, reason }. steps:
 *     how many of the tape's steps were ridden, to the finish line (any after
 *     it are never ridden: api/_challenge.js compares only these).
 */
function verify(trackObj, bikeId, packed, claimed) {
  const t = trackObj.t;
  const spec = AX.BIKES[bikeId];
  const fail = (reason) => ({ok: false, reason});
  if (!spec) return fail('bike');
  if (!t.open) return fail('track');  // circuits: verifyLap
  const tape = readTape(packed, MAX_STEPS);
  if (!tape || tape.n < 120 || !slotOk(packed)) return fail('tape');
  if (!LEVELS[packed.level]) return fail('level');
  const e0 = packed.elec0 || {};
  if (!elecOk(e0)) return fail('elec');
  const weather = weatherOf(packed);
  if (!weather) return fail('weather');

  const {b, snap} = gridBike(t, spec, packed.level, e0, packed, false, weather);
  tape.snap = snap;
  tape.level = packed.level;
  tape.elec0 = e0;
  const R = new AX.Replayer(tape, b, {strict: true});
  let time = null;
  while (R.step()) {
    if (b.sPrev >= t.finishS) {
      const over = b.sPrev - t.finishS;
      time = b.time - (b.speed > 1 ? over / b.speed : 0);
      break;
    }
  }
  if (time == null) return fail('no finish');
  if (R.snaps > MAX_SNAPS || R.maxDrift > MAX_DRIFT) {
    return Object.assign(fail('drift'), {snaps: R.snaps, drift: R.maxDrift});
  }
  if (claimed != null && Math.abs(claimed - time) > TIME_TOL) {
    return Object.assign(fail('time'), {time});
  }
  return {
    ok: true,
    time,
    steps: R.i,
    snaps: R.snaps,
    drift: R.maxDrift,
    hash: trackObj.hash,
  };
}

/**
 * A circuit: rides one lap of a session again.
 * @param {!Object} trackObj The track ({t, hash}).
 * @param {string} bikeId The bike (a key of AX.BIKES).
 * @param {*} packed The packed tape of this piece.
 * @param {?number} claimed The time the browser claims [s], or null.
 * @param {number} lapNo The lap number, from 1.
 * @param {?Object} from Null for the session's first piece (the grid), else
 *     the chain's state { at, lap, snap, elec, level, weather }: the server's
 *     own bike at the checkpoint the piece starts from (global step 'at'). The
 *     weather is the session's: a piece in another one is refused.
 * @return {!Object} { ok, time, lap, steps, snaps, drift, hash, next, ghost,
 *     reason }. steps: how many of the piece's steps were ridden (to the
 *     line, as verify); next: the state for the next piece; ghost: { snap,
 *     elec0, lead } to keep with the tape.
 */
function verifyLap(trackObj, bikeId, packed, claimed, lapNo, from) {
  const t = trackObj.t;
  const spec = AX.BIKES[bikeId];
  const fail = (reason) => ({ok: false, reason});
  if (!spec) return fail('bike');
  if (t.open) return fail('track');
  if (!int(lapNo, 1, 100000)) return fail('lap');
  if (from ? lapNo !== from.lap + 1 : lapNo !== 1) return fail('chain');
  const tape = readTape(packed, MAX_STEPS);
  if (!tape || !slotOk(packed)) return fail('tape');
  const level = from ? from.level : packed.level;
  if (!LEVELS[level] || packed.level !== level) return fail('level');
  const e0 = from ? from.elec : packed.elec0 || {};
  if (!elecOk(e0)) return fail('elec');
  // A chain link from before the weather has none: dry.
  const weather = weatherOf(packed);
  if (!weather || (from && weather !== (from.weather || 'dry'))) {
    return fail('weather');
  }

  let b;
  let snap;
  if (from) {
    b = new AX.Bike(
        spec, t, {assist: AX.makeAssist(level, e0), isPlayer: true, weather});
    snap = from.snap;
  } else {
    ({b, snap} = gridBike(t, spec, level, e0, packed, true, weather));
  }
  const at0 = from ? from.at : 0;
  tape.snap = snap;
  tape.level = level;
  tape.elec0 = e0;
  const R = new AX.Replayer(tape, b, {strict: true});
  let time = null;
  // From a standstill (a race with friends) the first lap's clock runs from
  // the lights, not from the line: so does its ghost.
  let lead = from || b.flying ? null : 0;
  let ck = null;
  b.onLap = (_, lap, lapTime) => {
    // The line at the lap's start (for a ghost).
    if (lap === lapNo - 1 && lead == null) lead = R.i;
    if (lap === lapNo && lapTime > 0) time = lapTime;
  };
  while (time == null && !R.done) {
    if ((at0 + R.i) % CHECK === 0) {
      ck = {
        at: at0 + R.i,
        snap: AX.snapBike(b),
        elec: Object.assign({}, b.assist.elec),
      };
    }
    R.step();
  }
  if (time == null) return fail('no finish');
  if (R.snaps > MAX_SNAPS || R.maxDrift > MAX_DRIFT) {
    return Object.assign(fail('drift'), {snaps: R.snaps, drift: R.maxDrift});
  }
  if (claimed != null && Math.abs(claimed - time) > TIME_TOL) {
    return Object.assign(fail('time'), {time});
  }
  return {
    ok: true,
    time,
    lap: lapNo,
    steps: R.i,
    snaps: R.snaps,
    drift: R.maxDrift,
    hash: trackObj.hash,
    next: {at: ck.at, lap: lapNo, snap: ck.snap, elec: ck.elec, level, weather},
    ghost: {snap, elec0: e0, lead: lead == null ? 0 : lead},
  };
}

/**
 * Whether the physics the browser rode (js/physv.js, AX.PHYSICS) is the
 * server's. A run from other physics cannot be ridden again the same way: it
 * is turned away as 'version' (reload the page) instead of drifting. A browser
 * too old to send one is ridden as before.
 * @param {*} v The physics version the browser sent.
 * @return {boolean}
 */
const versionOk = (v) => v === undefined || v === null || v === PHYSICS;
/**
 * What a run was ridden with, read off the tape itself: a pad if any step's
 * flags carry the pad's (AX.packFlags: 1 = analog).
 * @param {*} packed The packed tape.
 * @return {string} 'pad' or 'keys'.
 */
function deviceOf(packed) {
  const c = packed && Array.isArray(packed.ch) && Array.isArray(packed.ch[6]) ?
      packed.ch[6] :
      [];
  for (let i = 1; i < c.length; i += 2) {
    if (typeof c[i] === 'number' && (c[i] & 1)) return 'pad';
  }
  return 'keys';
}
/**
 * Whether a run was ridden with the LENKHILFE (S.kbAssist), read off the tape
 * the same way. Strict: one step with the flag (AX.packFlags: 4 = leanAssist)
 * makes it a run with it, since the pause menu can switch it on and off along
 * the way.
 * @param {*} packed The packed tape.
 * @return {boolean}
 */
function steerAssistOf(packed) {
  const c = packed && Array.isArray(packed.ch) && Array.isArray(packed.ch[6]) ?
      packed.ch[6] :
      [];
  for (let i = 1; i < c.length; i += 2) {
    if (typeof c[i] === 'number' && (c[i] & 4)) return true;
  }
  return false;
}

module.exports = {
  verify,
  verifyLap,
  readTape,
  gridBike,
  versionOk,
  deviceOf,
  steerAssistOf,
  H,
  CHECK,
  MAX_STEPS,
};
