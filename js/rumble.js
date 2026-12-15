/**
 * @fileoverview Controller rumble: what the tyres, the kerbs and the ground
 * do, felt in the hands, and how close the bike is to going down.
 *
 * levels() reads a bike after its physics step (read only); mix() turns the
 * smoothed levels into the two motors' strengths. Both are pure, for
 * tools/ui/rumble.test.js. Rumble keeps the levels and talks to the pad's
 * vibrationActuator; where there is none (no pad, a pad that cannot vibrate,
 * Safari, Firefox) it does nothing and never throws. No DOM: the browser
 * loads it after core.js and before game.js, Node loads it for the test.
 */
(function(root) {
'use strict';
const AX = root.AX = root.AX || {};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// A small dead zone: a trace of slip on every exit must not buzz.
const over = (v, d) => clamp((v - d) / (1 - d), 0, 1);
// A new effect every TICK ms, each lasting DUR ms (a little longer): no gap
// between them, and no spamming the pad.
const TICK = 100;
const DUR = 160;
// The tyre gauge (tyreG) from which the hands feel the tyre working: three
// quarters of the grip in use (all of it reads 0.6, physics GAUGE_UTIL).
// Pushing, not cruising.
const GRIP_FROM = 0.45;
const SURF = AX.SURF;  // (core.js, loaded first)

/**
 * How many of the two tyres stand on a kerb right now. The physics only
 * asks at the bike's middle (fx.kerb, the sound's kerb), so a wheel over the
 * kerb's edge, or an apex cut with the middle still on the asphalt, never
 * counted. Here each contact patch (the wheelbase apart, a tyre's width
 * either side) asks the track itself. Read only.
 * @param {!Object} bk The bike.
 * @return {number} 0, 0.5 or 1.
 */
function kerbWheels(bk) {
  const t = bk.track;
  if (!t || typeof t.surfaceAt !== 'function' ||
      typeof t.lateral !== 'function' || !t.wr) {
    return 0;
  }
  const hx = ((bk.spec && bk.spec.wheelbase) || 1.4) / 2;
  const cx = Math.cos(bk.yaw || 0);
  const sz = Math.sin(bk.yaw || 0);
  const ds = t.ds || 1;
  let n = 0;
  for (const e of [1, -1]) {
    const x = bk.x + cx * hx * e;
    const z = bk.z + sz * hx * e;
    const j = t.wr(Math.round((bk.idx || 0) + e * hx / ds));
    const d = t.lateral(j, x, z);
    if (t.surfaceAt(j, d - 0.08) === SURF.KERB ||
        t.surfaceAt(j, d + 0.08) === SURF.KERB) {
      n++;
    }
  }
  return n / 2;
}

/**
 * What the bike's last step did, each level 0..1:
 * - line: the black line the tyres are leaving right now, as strong as it
 *   is drawn (markR / markF, set by game.js after the step)
 * - slide: the rear sliding (its angle, spin or lock); lock: the front
 *   washing wide or locked
 * - grip: the tyre gauge (physics tyreG) up to its line: how much of the
 *   grip is in use (leaned over, braking, on the throttle)
 * - edge: the gauge past its line: the slide or the front that is about to
 *   put the bike down (1 = on the ground)
 * - abs: the ABS at work; kerb: a kerb under one wheel or both (by speed,
 *   felt when slow too); off: grass or gravel (by speed)
 * - hit: a crash or a wall; land: a wheel coming down (the front after a
 *   wheelie, the rear after a stoppie, both after a jump)
 * @param {!Object} bk The bike, after its physics step.
 * @return {!Object<string, number>} The levels by name.
 */
function levels(bk) {
  const f = bk.fx || {};
  const sp = bk.speed || 0;
  const rolling = !bk.crashed;
  const g = bk.tyreG || 0;
  const offRoad = bk.surf === SURF.GRASS || bk.surf === SURF.GRAVEL;
  // A kerb: one wheel 0.75, both 1, times the speed (from 0.4 slow to 1 at
  // 90 km/h). The physics' own kerb (the middle on it) counts as both.
  const kw = rolling && sp > 2 ?
      Math.max(kerbWheels(bk), bk.surf === SURF.KERB ? 1 : 0) :
      0;
  const kerb =
      kw > 0 ? (kw >= 1 ? 1 : 0.75) * (0.4 + 0.6 * clamp(sp / 25, 0, 1)) : 0;
  return {
    line: rolling ?
        clamp(Math.max(bk.markR || 0, 0.8 * (bk.markF || 0)), 0, 1) :
        0,
    slide: rolling ? over(f.rearSkid || 0, 0.12) : 0,
    lock: rolling ? over(f.frontSkid || 0, 0.15) : 0,
    grip: rolling ? clamp((g - GRIP_FROM) / (1 - GRIP_FROM), 0, 1) : 0,
    edge: rolling ? clamp(g - 1, 0, 1) : 0,
    abs: rolling && sp > 4 ? clamp(bk.absAct || 0, 0, 1) : 0,
    kerb,
    off: rolling && offRoad ? clamp((sp - 3) / 22, 0, 1) : 0,
    hit: f.crashStart               ? 0.85 :
        rolling && f.wallHit > 0.15 ? clamp(0.45 * f.wallHit, 0, 0.45) :
                                      0,
    land: rolling && f.landing > 0.04 ? clamp(0.15 + 0.6 * f.landing, 0, 0.7) :
                                        0,
  };
}

// The strong motor (the deep, heavy one) carries the ground and the danger:
// the kerb's teeth and the ABS (strong and soft in turn, tick by tick by
// phase: a steady beat, never random), the grass, the slide, the lock and
// the edge growing towards the crash, a wheel landing, a hit. The weak one
// (the fine, fast buzz) is the tyre: the black line, the grip in use, the
// slide.
// FLOOR: each motor only turns from about 0.2 (its dead zone; normal riding
// at 0.02..0.13 was not felt at all), so anything there starts just over it.
// CURVE (x^1.8) above the floor: what goes on all the time (a black line,
// the grip in use, a small slide) stays light, just over the floor, since
// steady strong rumble is tiring; only the big things come through hard
// (the slide about to put it down, a kerb's strong beat, and a landing or a
// hit, those two straight, not on the curve).
// GAIN 0.75 is the default mix: a quarter weaker overall, rather subtle
// (the hardest is 0.8, not 1).
// The player's strength (VIBRATIONSSTÄRKE, S.rumbleK, 25..100 %) multiplies
// all of it, the floor too: gain / GAIN times the 0.75 mix. Not only what
// lies above the floor: riding along is almost all floor, so 25 % and 100 %
// felt the same. So at 100 % the light buzz is a third stronger and the big
// things reach 1; under about 60 % the light things sink into the motors'
// dead zone and only the big ones are felt.
const FLOOR = {
  strong: 0.2,
  weak: 0.22,
};
const CURVE = 1.8;
const GAIN = 0.75;

/**
 * The two motors' strengths from the smoothed levels (see the notes on
 * FLOOR, CURVE and GAIN above).
 * @param {!Object<string, number>} s The smoothed levels, as levels().
 * @param {boolean} phase Which half of the beat: true is the strong half.
 * @param {?number=} gain The player's strength 0..1; GAIN when missing.
 * @return {{strong: number, weak: number}} Motor magnitudes 0..1.
 */
function mix(s, phase, gain) {
  const g = gain == null || !(gain >= 0) ? GAIN : Math.min(1, gain);
  const v = (k) => clamp(s[k] || 0, 0, 1);
  const on = phase ? 1 : 0.35;
  const weak = 0.4 * v('line') + 0.3 * v('grip') + 0.4 * v('slide') +
      0.35 * v('lock') + 0.45 * v('edge') + 0.3 * v('off') +
      0.35 * v('kerb') * on + 0.25 * v('abs') * on;
  const strong = 0.35 * v('slide') + 0.5 * v('lock') + 0.8 * v('edge') +
      0.3 * v('off') + 0.85 * v('kerb') * on +
      0.6 * v('abs') * (phase ? 1 : 0.15);
  const k = g / GAIN;
  const lift = (x, f, c) => (
      x < 0.02 ? 0 :
                 Math.round(
                     clamp(
                         k * (f + (1 - f) * GAIN * Math.pow(clamp(x, 0, 1), c)),
                         0, 1) *
                     100) /
              100);
  return {
    strong: Math.max(
        lift(strong, FLOOR.strong, CURVE),
        lift(Math.max(v('hit'), v('land')), FLOOR.strong, 1)),
    weak: lift(weak, FLOOR.weak, CURVE),
  };
}

/**
 * The pad's motors: the Gamepad API's vibrationActuator with the
 * dual-rumble effect (Chrome, Edge); anything else counts as none.
 * @param {?Object} pad The Gamepad, or null.
 * @return {?Object} The actuator, or null.
 */
function actuatorOf(pad) {
  try {
    const a = pad && pad.connected !== false && pad.vibrationActuator;
    if (!a || typeof a.playEffect !== 'function') return null;
    if (a.effects && typeof a.effects.includes === 'function' &&
        !a.effects.includes('dual-rumble')) {
      return null;
    }
    if (!a.effects && a.type && a.type !== 'dual-rumble') return null;
    return a;
  } catch (e) {
    return null;
  }
}
const quiet = (p) => {
  if (p && typeof p.catch === 'function') {
    p.catch(() => {/* preempted, or the pad is gone */});
  }
};
const SMOOTH = ['line', 'slide', 'lock', 'grip', 'edge', 'abs', 'kerb', 'off'];
// How long a one-off holds [s].
const PULSE = {
  hit: 0.25,
  land: 0.15,
};

/** The player's rumble: keeps the smoothed levels and drives the pad. */
class Rumble {
  /** Starts silent, at the default gain. */
  constructor() {
    this.s = {
      line: 0,
      slide: 0,
      lock: 0,
      grip: 0,
      edge: 0,
      abs: 0,
      kerb: 0,
      off: 0,
      hit: 0,
      land: 0,
    };
    this.pT = {hit: 0, land: 0};
    this.lastT = -1e9;
    this.phase = false;
    this.live = null;
    this.now = false;
    this.gain = GAIN;
  }

  /**
   * Called after each of the player's physics steps: levels go in quickly
   * and out a little slower (calm, never a random kick). A one-off (a hit,
   * a landing) holds for its moment and goes out at once, not at the next
   * tick.
   * @param {!Object} bk The player's bike.
   * @param {number} dt The step [s].
   */
  feed(bk, dt) {
    const L = levels(bk);
    const s = this.s;
    // Onto a kerb: the beat starts now, on its strong half (a quick clip at
    // the apex is felt too).
    if (L.kerb > 0 && !this.onKerb) {
      this.now = true;
      this.phase = false;
    }
    this.onKerb = L.kerb > 0;
    for (const k of SMOOTH) {
      const r = L[k] > s[k] ? 14 : 7;
      s[k] += (L[k] - s[k]) * (1 - Math.exp(-r * dt));
      if (s[k] < 0.005) s[k] = 0;
    }
    for (const k in PULSE) {
      if (L[k] > 0 && L[k] >= s[k]) {
        if (L[k] > s[k] + 0.05) this.now = true;
        s[k] = L[k];
        this.pT[k] = PULSE[k];
      } else if ((this.pT[k] -= dt) <= 0) {
        this.pT[k] = 0;
        s[k] = 0;
      }
    }
  }

  /**
   * Called once a frame: sends a new effect every TICK ms (or at once after
   * a new kerb or one-off).
   * @param {number} now The time [ms].
   * @param {boolean} on The setting on and riding (not paused, no menu,
   *     replay or spectating).
   * @param {?Object} pad The Gamepad in the hand, or null.
   */
  tick(now, on, pad) {
    const a = on ? actuatorOf(pad) : null;
    if (!a) {
      this.stop();
      return;
    }
    if (now - this.lastT < TICK && !this.now) return;
    this.lastT = now;
    this.now = false;
    this.phase = !this.phase;
    const m = mix(this.s, this.phase, this.gain);
    if (m.strong <= 0.01 && m.weak <= 0.01) {
      this.silence();
      return;
    }
    try {
      const p = a.playEffect('dual-rumble', {
        startDelay: 0,
        duration: DUR,
        strongMagnitude: m.strong,
        weakMagnitude: m.weak,
      });
      this.live = a;
      this.last = m;
      this.sent = (this.sent || 0) + 1;
      // For the debug line: what the pad answered.
      if (p && typeof p.then === 'function') {
        p.then(
            (r) => {
              this.res = r;
            },
            (e) => {
              this.err = String((e && e.message) || e);
            });
      }
    } catch (e) {
      this.live = null;
    }
  }

  /** Turns the motors off now (if they were sent anything); levels stay. */
  silence() {
    const a = this.live;
    this.live = null;
    this.last = null;
    if (!a) return;
    try {
      if (typeof a.reset === 'function') {
        quiet(a.reset());
      } else {
        quiet(a.playEffect(
            'dual-rumble',
            {duration: 0, strongMagnitude: 0, weakMagnitude: 0}));
      }
    } catch (e) { /* the pad is gone */
    }
  }

  /**
   * Out of the ride (pause, results, menu, focus lost, pad pulled): the
   * motors off and nothing left over for the next ride.
   */
  stop() {
    this.silence();
    for (const k in this.s) {
      this.s[k] = 0;
    }
    this.pT.hit = this.pT.land = 0;
    this.now = false;
    this.onKerb = false;
  }
}

AX.Rumble = {
  FLOOR,
  CURVE,
  GAIN,
  levels,
  mix,
  kerbWheels,
  actuatorOf,
  Rumble,
  TICK,
  DUR,
};
if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
