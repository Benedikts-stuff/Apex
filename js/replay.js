/**
 * @fileoverview APEX replays and ghosts, from the rider's own inputs.
 *
 * A run is kept as a tape: the bike as it stood before its first step
 * (snap), then for every physics step the six inputs and a few flags, the
 * events that are not inputs (a restart onto the road, a change of the
 * electronics), and every 4 steps where the bike was (st, to check against).
 * The physics computes reproducibly, so the same bike fed the same tape rides
 * the same run, step for step. Should it drift all the same (a tape from an
 * older version of the physics), the replayer puts it back where the tape has
 * it. No rendering in here.
 */
(function(root) {
'use strict';
const AX = root.AX;
const H = 1 / 120;
const SKIP = {
  track: 1,
  spec: 1,
  assist: 1,
  onLap: 1,
  onCrash: 1,
  rider: 1,
};
// The 15 fields of a position sample in tape.st (AX.TAPE_ST); a packed
// tape keeps the first 8.
const STF = [
  'x',
  'z',
  'y',
  'yaw',
  'speed',
  'lean',
  'pitch',
  'slipAngle',
  'gear',
  'steerOut',
  'throttleOut',
  'brakeOut',
  'hang',
  'fb',
  'surf',
];
// [m] Further off the tape than this and the bike is put back on it.
const DRIFT = 0.25;

// The inputs are kept to a thousandth, live as well as on the tape: what
// the bike was given is exactly what the tape holds.
const q3 = (v) => Math.round((v || 0) * 1000) / 1000;
/**
 * Quantizes an input set to thousandths (see q3), flags to booleans.
 * @param {!Object} i Input: steer, throttle, brake, rearBrake, bodyX,
 *     bodyY and the flags analog, steerAnalog, leanAssist, autoHang,
 *     wheelie.
 * @param {?Object=} out Object to write into (a new one if absent).
 * @return {!Object} out.
 */
AX.quantInput = function(i, out) {
  out = out || {};
  out.steer = q3(i.steer);
  out.throttle = q3(i.throttle);
  out.brake = q3(i.brake);
  out.rearBrake = q3(i.rearBrake);
  out.bodyX = q3(i.bodyX);
  out.bodyY = q3(i.bodyY);
  out.analog = !!i.analog;
  out.steerAnalog = !!i.steerAnalog;
  out.leanAssist = !!i.leanAssist;
  out.autoHang = !!i.autoHang;
  out.wheelie = !!i.wheelie;
  return out;
};
/**
 * Packs an input's flags into the tape's bit field (Replayer.step unpacks
 * it).
 * @param {!Object} i Input.
 * @return {number} analog 1, steerAnalog 2, leanAssist 4, autoHang 8,
 *     wheelie 16.
 */
AX.packFlags = (i) => (i.analog ? 1 : 0) | (i.steerAnalog ? 2 : 0) |
    (i.leanAssist ? 4 : 0) | (i.autoHang ? 8 : 0) | (i.wheelie ? 16 : 0);

/**
 * Everything a bike is, as plain data (not its track, spec, assist, rider
 * or callbacks).
 * @param {!Object} b The AX.Bike.
 * @return {!Object} The snap.
 */
AX.snapBike = function(b) {
  const s = {};
  for (const k of Object.keys(b)) {
    if (SKIP[k]) continue;
    const v = b[k];
    if (v === null || typeof v === 'number' || typeof v === 'boolean' ||
        typeof v === 'string') {
      s[k] = v;
    } else if (typeof v === 'object' && !(v instanceof Function)) {
      try {
        s[k] = JSON.parse(JSON.stringify(v));
      } catch (e) { /* not plain */
      }
    }
  }
  return s;
};
/**
 * Puts a bike into the state of a snap (resetting it on its track first).
 * @param {!Object} b The AX.Bike.
 * @param {!Object} s A snap from AX.snapBike.
 */
AX.restoreBike = function(b, s) {
  if (typeof b.reset === 'function' && b.track) {
    b.reset(s.x || 0, s.z || 0, s.yaw || 0, s.idx != null ? s.idx : -1);
  }
  for (const k of Object.keys(s)) {
    const v = s[k];
    b[k] =
        v !== null && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
  }
};

/**
 * A tape for storing: the inputs as a list of changes ([step, value, ...]
 * per field), the positions thinned to every 12th step (first 8 fields).
 * @param {!Object} t A live tape.
 * @return {!Object} The packed tape (AX.unpackTape reads it).
 */
AX.packTape = function(t) {
  const n = t.n;
  const ch = [[], [], [], [], [], [], []];
  for (let k = 0; k < 7; k++) {
    let last = NaN;
    for (let i = 0; i < n; i++) {
      const v = k < 6 ? t.inp[i * 6 + k] : t.fl[i];
      if (v !== last) {
        ch[k].push(i, v);
        last = v;
      }
    }
  }
  const st = [];
  for (let j = 0; j * 4 < n; j += 3) {
    for (let f = 0; f < 8; f++) {
      st.push(Math.round(t.st[j * 15 + f] * 1000) / 1000);
    }
  }
  // flying / push: how a lap on a circuit began. weather only when wet, so
  // a dry tape packs as it always did.
  return {
    n,
    snap: t.snap,
    ch,
    ev: t.ev.filter((e) => e.type === 'respawn' || e.type === 'elec'),
    st,
    stEvery: 12,
    level: t.level,
    elec0: t.elec0,
    flying: t.flying ? 1 : 0,
    push: t.push || 0,
    ...(t.weather === 'wet' ? {weather: 'wet'} : {}),
  };
};
/**
 * Steps [a, b) of a live tape, packed: one lap of a circuit session for the
 * server (api/_verify.js verifyLap).
 * @param {!Object} t A live tape.
 * @param {number} a First step; a checkpoint (a multiple of 12), so the
 *     positions to check against line up with the piece's own steps.
 * @param {number} b Step after the last.
 * @return {!Object} The packed piece; snap only when a is 0, `from` = a.
 */
AX.packTapeRange = function(t, a, b) {
  const n = b - a;
  const ch = [[], [], [], [], [], [], []];
  for (let k = 0; k < 7; k++) {
    let last = NaN;
    for (let i = a; i < b; i++) {
      const v = k < 6 ? t.inp[i * 6 + k] : t.fl[i];
      if (v !== last) {
        ch[k].push(i - a, v);
        last = v;
      }
    }
  }
  const st = [];
  for (let s = a; s < b; s += 12) {
    for (let f = 0; f < 8; f++) {
      st.push(Math.round(t.st[(s / 4) * 15 + f] * 1000) / 1000);
    }
  }
  const ev = t.ev.filter(
                     (e) => (e.type === 'respawn' || e.type === 'elec') &&
                         e.n >= a && e.n < b)
                 .map((e) => Object.assign({}, e, {n: e.n - a}));
  return {
    n,
    snap: a === 0 ? t.snap : null,
    ch,
    ev,
    st,
    stEvery: 12,
    level: t.level,
    elec0: t.elec0,
    flying: t.flying ? 1 : 0,
    push: t.push || 0,
    from: a,
    ...(t.weather === 'wet' ? {weather: 'wet'} : {}),
  };
};
/**
 * Expands a packed tape back into per-step inputs and flags; the position
 * samples get their 7 dropped fields back as 0.
 * @param {!Object} p A packed tape.
 * @return {!Object} A tape the Replayer can ride.
 */
AX.unpackTape = function(p) {
  const n = p.n;
  const inp = new Array(n * 6);
  const fl = new Array(n);
  for (let k = 0; k < 7; k++) {
    const c = p.ch[k];
    let j = 0;
    let v = 0;
    for (let i = 0; i < n; i++) {
      while (j < c.length && c[j] <= i) {
        v = c[j + 1];
        j += 2;
      }
      if (k < 6) {
        inp[i * 6 + k] = v;
      } else {
        fl[i] = v;
      }
    }
  }
  const st = [];
  for (let j = 0; j * 8 < p.st.length; j++) {
    for (let f = 0; f < 8; f++) {
      st.push(p.st[j * 8 + f]);
    }
    for (let f = 8; f < 15; f++) {
      st.push(0);
    }
  }
  return {
    n,
    snap: p.snap,
    inp,
    fl,
    ev: p.ev || [],
    st,
    stEvery: p.stEvery || 12,
    level: p.level,
    elec0: p.elec0,
    weather: p.weather || 'dry',
  };
};

/** Rides a tape on a bike, one physics step at a time. */
class Replayer {
  /**
   * @param {!Object} tape { n, snap, inp[6n], fl[n], ev[{n, type}],
   *     st[15 per sample], stEvery, level, elec0 }.
   * @param {!Object} bike The AX.Bike that rides it.
   * @param {!Object=} opts opts.strict (the server, api/_verify.js): a
   *     correction puts the bike back where the tape has it and nothing
   *     more; its speed, heading, lean and pitch stay the bike's own, so a
   *     tape cannot hand it a state it did not ride into (a few metres per
   *     second at a checkpoint).
   */
  constructor(tape, bike, opts) {
    this.t = tape;
    this.b = bike;
    this.i = 0;
    this.e = 0;
    this.inp = {};
    this.snaps = 0;
    this.maxDrift = 0;
    this.strict = !!(opts && opts.strict);
    this.evs =
        (tape.ev || []).filter((e) => e.n != null).sort((a, b) => a.n - b.n);
    AX.restoreBike(bike, tape.snap);
    // After restoreBike: a newer snap carries its own weather, the tape's
    // word wins.
    bike.setWeather(tape.weather || 'dry');
    if (tape.level) bike.assist = AX.makeAssist(tape.level, tape.elec0);
  }
  /** @return {boolean} Whether every step of the tape has been ridden. */
  get done() {
    return this.i >= this.t.n;
  }
  /** @return {number} Time ridden so far [s]. */
  get time() {
    return this.i * H;
  }
  /**
   * Rides one physics step: applies the events due, feeds the step's
   * inputs, and puts the bike back on the tape if it drifted off.
   * @return {boolean} False once the tape is done.
   */
  step() {
    const t = this.t;
    const b = this.b;
    if (this.done) return false;
    while (this.e < this.evs.length && this.evs[this.e].n <= this.i) {
      const ev = this.evs[this.e++];
      if (ev.type === 'respawn' && !b.crashed) {
        b.respawn();
      } else if (ev.type === 'elec' && ev.elec) {
        b.assist = AX.makeAssist(
            t.level || (b.assist && b.assist.id) || 'pro', ev.elec);
      }
    }
    const o = this.i * 6;
    const f = t.fl ? t.fl[this.i] : 0;
    const inp = this.inp;
    inp.steer = t.inp[o];
    inp.throttle = t.inp[o + 1];
    inp.brake = t.inp[o + 2];
    inp.rearBrake = t.inp[o + 3];
    inp.bodyX = t.inp[o + 4];
    inp.bodyY = t.inp[o + 5];
    inp.analog = !!(f & 1);
    inp.steerAnalog = !!(f & 2);
    inp.leanAssist = !!(f & 4);
    inp.autoHang = !!(f & 8);
    inp.wheelie = !!(f & 16);
    b.step(H, inp);
    // Put the bike back where the tape has it if it has drifted off (only
    // ever needed for a tape from another version of the physics).
    const every = t.stEvery || 4;
    if (this.i % every === 0 && t.st && !b.crashed) {
      const k = (this.i / every) * 15;
      if (k + 8 <= t.st.length) {
        const x = t.st[k];
        const z = t.st[k + 1];
        const dr = Math.hypot(b.x - x, b.z - z);
        if (dr > DRIFT) {
          this.maxDrift = Math.max(this.maxDrift, dr);
          if (this.strict) {
            b.x = x;
            b.z = z;
            b.idx = b.track.nearest(x, z, b.idx);
            this.snaps++;
            this.i++;
            return true;
          }
          const yaw = t.st[k + 3];
          const sp = t.st[k + 4];
          const sa = t.st[k + 7];
          const hd = yaw - sa;
          b.x = x;
          b.z = z;
          b.yaw = yaw;
          b.lean = t.st[k + 5];
          b.pitch = t.st[k + 6];
          b.slipAngle = sa;
          b.vx = Math.cos(hd) * sp;
          b.vz = Math.sin(hd) * sp;
          b.speed = sp;
          b.idx = b.track.nearest(x, z, b.idx);
          this.snaps++;
        }
      }
    }
    this.i++;
    return true;
  }
}
AX.Replayer = Replayer;

/**
 * A track's fingerprint: its points, heights and edges, to a centimetre. A
 * time counts only on the very track it was ridden on.
 * @param {!Object} t The built track.
 * @return {string} 16 hex digits.
 */
AX.trackPrint = function(t) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const mix = (v) => {
    const q = Math.round(v * 100) | 0;
    h1 = Math.imul(h1 ^ q, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (q + 0x7f4a7c15), 0x85ebca6b) >>> 0;
  };
  mix(t.n);
  for (let i = 0; i < t.n; i += 2) {
    mix(t.px[i]);
    mix(t.pz[i]);
    if (t.py) mix(t.py[i]);
  }
  // A real road's barriers and the verge's grip are baked data, so they
  // count.
  if (t.def && t.def.real) {
    for (let i = 0; i < t.n; i += 2) {
      mix(t.bar[0][i]);
      mix(t.bar[1][i]);
      mix(t.barType[0][i]);
      mix(t.barType[1][i]);
      mix(t.vergeSurf[0][i]);
      mix(t.vergeSurf[1][i]);
    }
  }
  // So does every ground height of the verge strip (a re-bake of only those
  // must not share a board with the old times).
  if (t.def && t.def.real && t.strip) {
    for (let q = 0; q < t.strip.v.length; q++) {
      mix(t.strip.v[q]);
    }
  }
  // And the ground the wheels ride on: the strip with the uphill bank laid
  // back (js/track.js _layBack, Track.LAY), to a centimetre. A change to
  // the lay-back moves the verge, so it must not share a board either.
  if (t.def && t.def.real && t.strip && t.strip.lay) {
    for (let q = 0; q < t.strip.lay.length; q++) {
      mix(t.strip.lay[q] / 100);
    }
  }
  // A circuit with its own kerbs (def.kerbs: Capo Vento, Mesa Roja, Kestrel
  // Downs) counts its kerbs (where, how wide) and its apron, to a centimetre: a
  // retune of either changes what can be ridden, so it must not share a board
  // with the old times. Every other track's print stays what it was
  // (tools/circuit/oldtracks.check.js).
  if (t.def && t.def.kerbs) {
    for (let i = 0; i < t.n; i += 2) {
      for (const s of [0, 1]) {
        mix(t.kerb[s][i] ? t.kerbWd[s][i] : 0);
        mix(t.apronW ? t.apronW[s][i] : 0);
      }
    }
  }
  mix(t.hw);
  if (t.finishS != null) mix(t.finishS);
  return ('00000000' + h1.toString(16)).slice(-8) +
      ('00000000' + h2.toString(16)).slice(-8);
};
/**
 * The key a track's personal best and ghost are kept under (localStorage).
 * The old tracks keep their keys exactly. A real road's key carries its
 * track print (8 hex), so a re-bake that moves the road starts a fresh
 * record instead of keeping an unbeatable time and a ghost that sinks into
 * the new ground. So does a circuit with its own kerbs (def.kerbs: Capo
 * Vento, Mesa Roja, Kestrel Downs), whose print covers its heights, kerbs and
 * apron: a reshaped corner starts a fresh record too (keys without the print
 * are left behind once).
 * @param {string} track Track id.
 * @param {string} bike Bike id.
 * @param {string} weather 'dry' or 'wet'.
 * @param {function(string): string} printOf Gives the built track's print
 *     by id; only real roads and kerbed circuits ask for it.
 * @return {string} The localStorage key.
 */
AX.recKey = function(track, bike, weather, printOf) {
  const d = AX.TRACKS && AX.TRACKS[track];
  const byPrint = !!(d && (d.real || d.kerbs));
  return 'apex2_best_' + track + '_' + bike + (track === 'pass' ? '_v2' : '') +
      (byPrint ? '_p' + String(printOf(track)).slice(0, 8) : '') +
      (weather === 'wet' ? '_wet' : '');
};
AX.TAPE_ST = STF;
})(typeof window !== 'undefined' ? window : globalThis);
