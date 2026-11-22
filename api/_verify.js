/* APEX online - a submitted run, ridden again on the server.
   The tape (replay.js AX.packTape) holds every input of every physics step. A fresh bike on the start line, given the same inputs,
   rides the same run: the time it reaches the top in is the time that counts, not the one the browser claims.
   Only the throttle and the revs at the start come from the tape (the countdown leaves them so); everything else about the bike is the
   server's own - a tape cannot bring a stronger engine or a head start. Should the run drift (a browser whose Math functions differ in
   the last digit), the replayer puts it back on the recorded line: a few small corrections are fine, big ones are not. */
'use strict';
const { AX } = require('./_lib.js');

const H = 1 / 120;
const MAX_STEPS = 120 * 600;          // ten minutes
const MAX_SNAPS = 6, MAX_DRIFT = 1.0;  // corrections back onto the recorded line: at most this many, each at most this far [m]
const TIME_TOL = 0.05;                // [s] the claimed time may be this far off the one ridden again

const LEVELS = { easy: 1, sport: 1, pro: 1 };
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

/* returns { ok, time, snaps, drift, hash, reason } */
function verify(trackObj, bikeId, packed, claimed) {
  const t = trackObj.t, spec = AX.BIKES[bikeId];
  const fail = (reason) => ({ ok: false, reason });
  if (!spec) return fail('bike');
  const lapNo = t.open ? 0 : packed.lap;                                                // a circuit: the time of one lap of the tape
  if (!t.open && !int(lapNo, 1, 200)) return fail('lap');
  if (!packed || typeof packed !== 'object') return fail('tape');
  const n = packed.n;
  if (!int(n, 120, MAX_STEPS) || !Array.isArray(packed.ch) || packed.ch.length !== 7) return fail('tape');
  for (const c of packed.ch) { if (!Array.isArray(c) || c.length % 2 || c.length > 2 * n) return fail('tape'); for (let i = 0; i < c.length; i++) if (typeof c[i] !== 'number' || !isFinite(c[i])) return fail('tape'); }
  if (!LEVELS[packed.level]) return fail('level');
  const e0 = packed.elec0 || {};
  if (!int(e0.tc, 0, 3) || !int(e0.abs, 0, 2) || !int(e0.wc, 0, 3) || !int(e0.eb, 1, 3)) return fail('elec');
  const evs = Array.isArray(packed.ev) ? packed.ev : [];
  if (evs.length > 2000) return fail('events');
  for (const ev of evs) {
    if (!ev || !int(ev.n, 0, n) || (ev.type !== 'respawn' && ev.type !== 'elec')) return fail('events');
    if (ev.type === 'elec') { const e = ev.elec || {}; if (!int(e.tc, 0, 3) || !int(e.abs, 0, 2) || !int(e.wc, 0, 3) || !int(e.eb, 1, 3)) return fail('events'); }
  }
  if (packed.st && (!Array.isArray(packed.st) || packed.st.length > 8 * (n / 12 + 2))) return fail('tape');

  const tape = AX.unpackTape(packed);
  // inputs only within what keys and pads can give
  for (let i = 0; i < tape.inp.length; i++) { const k = i % 6, v = +tape.inp[i] || 0; tape.inp[i] = k === 0 || k === 4 || k === 5 ? Math.max(-1, Math.min(1, v)) : Math.max(0, Math.min(1, v)); }
  for (let i = 0; i < tape.fl.length; i++) tape.fl[i] = (tape.fl[i] | 0) & 31;

  // a fresh bike on the start line - the server's, with only the countdown's throttle and revs from the tape
  const b = new AX.Bike(spec, t, { assist: AX.makeAssist(packed.level, e0), isPlayer: true }); b.placeOnGrid(0);
  // a time trial on a circuit starts flying (the lap counts from the first crossing) with a little roll; a race from a standstill
  if (!t.open) { b.flying = !!packed.flying; if (packed.push) { b.vx = Math.cos(b.yaw) * 8; b.vz = Math.sin(b.yaw) * 8; } }
  const snap = AX.snapBike(b), S = packed.snap || {};
  snap.throttle = Math.max(0, Math.min(1, +S.throttle || 0)); snap.rpm = Math.max(spec.idle, Math.min(spec.redline, +S.rpm || spec.idle));
  tape.snap = snap; tape.level = packed.level; tape.elec0 = e0;

  const R = new AX.Replayer(tape, b);
  let time = null;
  if (t.open) while (R.step()) {
    if (b.sPrev >= t.finishS) { const over = b.sPrev - t.finishS; time = b.time - (b.speed > 1 ? over / b.speed : 0); break; }
  } else {
    b.onLap = (_, lap, lapTime) => { if (lap === lapNo && lapTime > 0) time = lapTime; };
    while (time == null && R.step()) { /* to the end of that lap */ }
  }
  if (time == null) return fail('no finish');
  if (R.snaps > MAX_SNAPS || R.maxDrift > MAX_DRIFT) return Object.assign(fail('drift'), { snaps: R.snaps, drift: R.maxDrift });
  if (claimed != null && Math.abs(claimed - time) > TIME_TOL) return Object.assign(fail('time'), { time });
  return { ok: true, time, snaps: R.snaps, drift: R.maxDrift, hash: trackObj.hash };
}

module.exports = { verify, H };
