/**
 * @fileoverview APEX AI riders.
 *
 * They ride the same physics as the player, through the same three inputs.
 *
 * - RaceRider: the opponents in a race, and who rides your bike on behind the
 *   results. Rides the kerbs and hangs off, as fast as you can at pace 1.
 * - AIRider: the older one, slower and weaving. The game no longer uses it; it
 *   stays as it is because the medal times and the checks in tools/ were
 *   measured with it.
 */
(function(root) {
'use strict';
const AX = root.AX;
const {clamp, lerp, damp, smoothstep, mod, G} = AX;

// An AI riding one of your runs keeps its line this far inside the road's
// edges [m].
const AI_STYLE_EDGE = 1.6;
// On one of your runs it rides at most this much faster than its own speed
// plan (where it would run out of road).
const AI_STYLE_CAP = 1.08;
// The hardest AI level (DIFF in js/game.js): it rides your profile at your
// own speed.
const AI_PACE_TOP = 0.975;

/** An AI rider: steers, brakes and throttles one bike around a track. */
class AIRider {
  /**
   * @param {!Object} bike The bike it rides (physics.js Bike).
   * @param {!Object} track The track.
   * @param {number} pace Speed factor on the track's speed plan (difficulty).
   * @param {number} seed Random seed for its reactions, line and mistakes.
   * @param {?Object=} style Optional: one of your runs (AX.PROFILES,
   *     js/profiles.js). The AI rides its line and, scaled by pace, its
   *     speeds.
   */
  constructor(bike, track, pace, seed, style) {
    this.bike = bike;
    this.track = track;
    this.pace = pace;
    this.rng = AX.RNG(seed || 7);
    this.profile = track.speedProfile(bike.spec, pace, null, bike.gripScale);
    this.ld = track.ld;
    if (style && style.d && style.v) {
      // Laid onto the track's own points; the speeds scaled so that the
      // hardest AI level rides them as you did. On a wet road your speeds
      // are scaled down as the corner speeds are, with the square root of
      // the grip (kw).
      const N = track.n;
      const DS = AX.PROFILES_DS || 2;
      const nb = style.d.length;
      const ld = new Float32Array(N);
      const vs = new Float32Array(N);
      const k = pace / AI_PACE_TOP;
      const kw = Math.sqrt(bike.gripScale);
      for (let i = 0; i < N; i++) {
        const f = Math.min(nb - 1.001, i * track.ds / DS);
        const a = Math.floor(f);
        const w = f - a;
        ld[i] = style.d[a] + (style.d[a + 1] - style.d[a]) * w;
        vs[i] = (style.v[a] + (style.v[a + 1] - style.v[a]) * w) * k * kw;
      }
      // Smoothed (a slide or a brush with the wall is not part of the line)
      // and kept off the edges.
      const lim = track.hw - AI_STYLE_EDGE;
      let a = ld;
      let c = new Float32Array(N);
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < N; i++) {
          let sm = 0;
          let n = 0;
          for (let o = -6; o <= 6; o++) {
            const j = i + o;
            if (j >= 0 && j < N) {
              sm += a[j];
              n++;
            }
          }
          c[i] = clamp(sm / n, -lim, lim);
        }
        const t2 = a;
        a = c;
        c = t2;
      }
      this.ld = a;
      this.vStyle = vs;
      this.style = style.run;
      // What it can ride itself, on this line.
      if (track.lineCurvature) {
        this.profile = track.speedProfile(
            bike.spec, pace, track.lineCurvature(a), bike.gripScale);
      }
    }
    this.lane = 0;
    this.laneT = 0;
    // Reaction to the start lights [s].
    this.react = 0.12 + this.rng() * 0.3;
    // Personal line preference.
    this.bias = this.rng.range(-0.5, 0.5);
    this.mistakeT = 6 + this.rng() * 20;
    this.lift = 0;
    this.aggr = this.rng();
    this.inp =
        {steer: 0, throttle: 0, brake: 0, analog: true, bodyX: 0, bodyY: 0};
  }

  /**
   * Works out this step's inputs.
   * @param {number} dt Time step [s].
   * @param {!Array<!Object>} bikes All bikes in the race (for traffic).
   * @param {number} raceTime Time since the start [s].
   * @return {!Object} The input object (steer, throttle, brake, bodyX,
   *     bodyY), reused between calls.
   */
  update(dt, bikes, raceTime) {
    const b = this.bike;
    const t = this.track;
    const N = t.n;
    const inp = this.inp;
    if (b.crashed) {
      inp.steer = 0;
      inp.throttle = 0;
      inp.brake = 0;
      return inp;
    }
    if (raceTime < this.react) {
      inp.steer = 0;
      inp.throttle = 0;
      inp.brake = 1;
      return inp;
    }
    const v = b.speed;
    const idx = b.idx;

    // ---- Traffic: pick a lateral offset from the racing line.
    let laneT = this.bias * 0.6;
    let block = 0;
    const myD = b.d;
    for (let k = 0; k < bikes.length; k++) {
      const o = bikes[k];
      if (o === b || o.crashed && o.speed < 2 && Math.abs(o.d) > t.hw) continue;
      let ahead = o.sPrev - b.sPrev;
      if (!t.open) {
        const L = t.length;
        if (ahead > L / 2) {
          ahead -= L;
        } else if (ahead < -L / 2) {
          ahead += L;
        }
      }
      const dl = o.d - myD;
      if (ahead > -2.5 && ahead < 5 + v * 0.55) {
        const closing = v - o.speed;
        if (ahead > 2 && Math.abs(dl) < 2.4 && closing > -1.5) {
          // Go for the side with more room.
          const sideRoom = o.d > 0 ? -1 : 1;
          const want = o.d + sideRoom * 2.9 - this.ld[idx];
          if (Math.abs(want) > Math.abs(laneT)) laneT = want;
          if (ahead < 4 + closing * 0.9 && Math.abs(dl) < 1.5) {
            block = Math.max(block, clamp((closing + 1) / 6, 0.1, 1));
          }
        } else if (Math.abs(ahead) <= 2.5 && Math.abs(dl) < 2.3) {
          // Alongside: give room.
          laneT += (dl > 0 ? -1 : 1) * 1.6;
        }
      }
    }
    this.lane = damp(this.lane, laneT, 1.6, dt);

    // ---- Steering: pure pursuit towards a point on the (offset) line.
    // The look-ahead is stretched by as much as the bike leans in slower
    // than its spec says (AX.LEAN_RATE_X). Not the unscaled look: with the
    // slower lean it weaved the AI down the straights (the Strada up to
    // 50 deg either way on Capo Vento's); scaled, it rides as it did at the
    // spec's lean rate.
    const look = (5.5 + v * 0.45) / (AX.LEAN_RATE_X || 1);
    const ti = t.wr(idx + Math.round(look / t.ds));
    const lim = t.hw - 1.3;
    const td = clamp(this.ld[ti] + this.lane, -lim, lim);
    const tx = t.px[ti] + t.nx[ti] * td - b.x;
    const tz = t.pz[ti] + t.nz[ti] * td - b.z;
    const fx = Math.cos(b.yaw);
    const fz = Math.sin(b.yaw);
    const lf = tx * fx + tz * fz;
    const ll = -tx * fz + tz * fx;
    const dist2 = lf * lf + ll * ll;
    const kappa = dist2 > 1 ? 2 * ll / dist2 : 0;
    const sd = AX.SURF_DATA[b.surf];
    const Gr = b.spec.mu * G * sd.grip * b.gripScale;
    let lm = b.spec.maxLean * Math.PI / 180 * smoothstep(0.8, 8.5, v);
    lm = Math.min(lm, Math.atan(0.985 * Gr / G));
    const leanDes = Math.atan(v * v * kappa / G);
    const sLean = lm > 0.01 ? leanDes / lm : 0;
    const sLow = v > 0.3 ? kappa * v / (2.3 * clamp(v / 3, 0.1, 1)) : 0;
    inp.steer = clamp(lerp(sLow, sLean, smoothstep(2.5, 8.5, v)), -1, 1);
    // Hang off into the corner (look ahead so the body is across before the
    // bike leans).
    const kAhead = t.lk[t.wr(idx + Math.round(v * 0.7 / t.ds))];
    const want = Math.abs(inp.steer) > 0.12 ?
        Math.sign(inp.steer) :
        (Math.abs(kAhead) > 1 / 160 ? Math.sign(kAhead) : 0);
    inp.bodyX = want * (0.75 + 0.25 * this.aggr);

    // ---- Speed.
    const lead = 2 + Math.round(v * 0.16);
    const ia = t.wr(idx + lead);
    // Your speed, but never far past what it can ride itself.
    let vT = this.vStyle ?
        Math.min(this.vStyle[ia], this.profile[ia] * AI_STYLE_CAP) :
        this.profile[ia];
    // Penalise being off the line while turning hard.
    const offLine = Math.abs(b.d - this.ld[idx] - this.lane);
    vT *= 1 - clamp((offLine - 2.5) * 0.02, 0, 0.12);
    if (b.surf >= 2 && b.surf <= 3) vT = Math.min(vT, 26);
    this.mistakeT -= dt;
    if (this.mistakeT < 0) {
      this.mistakeT = 8 + this.rng() * 25;
      this.lift = 0.25 + this.rng() * 0.35;
    }
    if (this.lift > 0) {
      this.lift -= dt;
      vT *= 0.955;
    }
    const err = vT - v;
    // Riding your speeds (vStyle) it opens the throttle harder (the else
    // branch): it has to keep on the gas like you did.
    if (err < -0.6) {
      inp.brake = clamp(-err * 0.3, 0, 1);
      inp.throttle = 0;
    } else {
      inp.brake = 0;
      inp.throttle = this.vStyle ? clamp(err * 1.4 + 0.55, 0, 1) :
                                   clamp(err * 0.6 + 0.25, 0, 1);
    }
    // Roll the throttle on along the edge of the traction circle.
    const uT = 1.0 + this.aggr * 0.05;
    const trac =
        b.Gr * 0.98 * Math.sqrt(Math.max(0, uT * uT - b.latFrac * b.latFrac));
    inp.throttle = Math.min(inp.throttle, trac / Math.max(b.aFull, 1));
    // Keep the front wheel down whenever the bike has to turn.
    const straight = Math.abs(inp.steer) < 0.1 &&
        Math.abs(t.lk[t.wr(idx + Math.round(v * 0.9 / t.ds))]) < 1 / 400;
    if (!straight) {
      inp.throttle =
          Math.min(inp.throttle, b.aWheelie0 * 0.97 / Math.max(b.aFull, 1));
    }
    // Out of steering lock: stop feeding it.
    inp.throttle *= 1 - 0.85 * smoothstep(0.86, 1.0, Math.abs(inp.steer));
    inp.bodyY = inp.brake > 0.3 ?
        -0.6 :
        (Math.abs(inp.steer) < 0.1 && inp.throttle > 0.8 ? 1 : 0.5);
    // After the summit finish: roll off and stop.
    if (b.finished && t.open) {
      inp.throttle = 0;
      inp.brake = b.speed > 2 ? 0.6 : 0.2;
      inp.bodyY = 0;
      return inp;
    }
    if (block > 0) {
      inp.throttle *= 1 - block;
      if (block > 0.5) inp.brake = Math.max(inp.brake, (block - 0.5) * 0.8);
    }
    return inp;
  }
}
AX.AIRider = AIRider;

// ------------------------------------------------------------- the race rider
const DEG = Math.PI / 180;
// How far it uses the road: this share of a kerb (of at most 1.2 m of it),
// this far inside the edge where there is none, and on a real road, with a
// wall or a drop right beside it [m].
const LINE_KERB = 0.6;
const LINE_EDGE = 0.8;
const LINE_REAL = 1.1;
// The relaxation: first every LINE_STEP-th sample, then ever finer; how many
// rounds of each. 32 and 80 take three times as long for the same lap times.
const LINE_STEP = 8;
const LINE_ROUNDS = 30;
// Share of the tyres' side grip and of the brakes it plans with at pace 1.
// With 0.91 of the grip it ran onto the grass on the Schwarzhornpass.
const PLAN_LAT = 0.88;
const PLAN_BRAKE = 0.92;
// How firmly it steers back to its line [rad/s] and how much that is damped.
const STEER_W = 2.4;
const STEER_Z = 0.9;
// It looks this far ahead on its speed plan [s]: the brake takes a moment.
const PLAN_LEAD = 0.12;
// Room it leaves beside a bike it passes, and beside one next to it [m].
const PASS_ROOM = 1.75;
const SIDE_ROOM = 1.45;
// Behind a bike it may close in by this much per metre of gap [1/s].
const FOLLOW = 0.35;

/**
 * Curvature of the circle through three points [1/m], + to the right.
 * @param {number} ax
 * @param {number} az
 * @param {number} bx
 * @param {number} bz
 * @param {number} cx
 * @param {number} cz
 * @return {number}
 */
function curvature(ax, az, bx, bz, cx, cz) {
  const d = Math.hypot(bx - ax, bz - az) * Math.hypot(cx - bx, cz - bz) *
      Math.hypot(cx - ax, cz - az);
  if (d < 1e-9) return 0;
  return 2 * ((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / d;
}

const LINES = new WeakMap();
/**
 * The race line of a track: the straightest way round, over the kerbs
 * (curvature relaxation, starting from the track's own racing line, which
 * stays 1.5 m inside the road). Worked out once per track.
 * @param {!Object} t The track.
 * @return {{d: !Float32Array, k: !Float32Array, yaw: !Float32Array,
 *     lo: !Float32Array, hi: !Float32Array}} Per sample: the offset across the
 *     road [m], the curvature [1/m], the heading, and how far to the left (lo)
 *     and right (hi) it may ride [m].
 */
function raceLine(t) {
  const known = LINES.get(t);
  if (known) return known;
  const N = t.n;
  const lo = new Float32Array(N);
  const hi = new Float32Array(N);
  const edge = (s, i) => t.real ? t.hw - LINE_REAL :
      t.kerb[s][i] ? t.hw + LINE_KERB * Math.min(1.2, t.kerbWd[s][i]) :
                     t.hw - LINE_EDGE;
  for (let i = 0; i < N; i++) {
    lo[i] = -edge(0, i);
    hi[i] = edge(1, i);
  }
  // No steps: at most `by` metres a sample, from both sides.
  const ease = (by) => {
    for (const dir of [1, -1]) {
      for (let q = 0; q < 2 * N; q++) {
        const i = AX.mod(dir * q, N);
        const j = AX.mod(i - dir, N);
        lo[i] = Math.max(lo[i], lo[j] - by);
        hi[i] = Math.min(hi[i], hi[j] + by);
      }
    }
  };
  ease(0.06);
  // A chicane that may be cut (def.cut): over the asphalt behind its kerbs.
  if (t.apronW) {
    for (const [s0, s1] of t.def.cut || []) {
      for (let i = Math.floor(s0 / t.ds); i < s1 / t.ds; i++) {
        for (const s of [0, 1]) {
          const a = t.apronW[s][i];
          if (a <= LINE_EDGE) continue;
          const w = t.kerbEdge(s, i) + a - LINE_EDGE;
          if (s) {
            hi[i] = Math.max(hi[i], w);
          } else {
            lo[i] = Math.min(lo[i], -w);
          }
        }
      }
    }
    ease(0.33);
  }
  const d = Float64Array.from(t.ld);
  const x = new Float64Array(N);
  const z = new Float64Array(N);
  const put = (i, o) => {
    d[i] = clamp(o, lo[i], hi[i]);
    x[i] = t.px[i] + t.nx[i] * d[i];
    z[i] = t.pz[i] + t.nz[i] * d[i];
  };
  for (let i = 0; i < N; i++) {
    put(i, d[i]);
  }
  for (let step = LINE_STEP; step >= 1; step >>= 1) {
    const rounds = Math.round(LINE_ROUNDS * Math.sqrt(step));
    const end = N - (N % step ? step : 0);
    for (let r = 0; r < rounds; r++) {
      for (let i = 0; i < end; i += step) {
        const p = t.wr(i - step);
        const q = t.wr(i + step);
        const pp = t.wr(i - 2 * step);
        const qq = t.wr(i + 2 * step);
        // The ends of an open road.
        if (pp === p || qq === q) continue;
        // Wanted here: the curvature between that before and that after.
        const k0 = curvature(x[pp], z[pp], x[p], z[p], x[i], z[i]);
        const k1 = curvature(x[i], z[i], x[q], z[q], x[qq], z[qq]);
        const lp = Math.hypot(x[i] - x[p], z[i] - z[p]);
        const ln = Math.hypot(x[i] - x[q], z[i] - z[q]);
        const want = (ln * k0 + lp * k1) / (lp + ln || 1);
        // From the straight between the neighbours, moved out until it fits.
        const ex = x[q] - x[p];
        const ez = z[q] - z[p];
        const den = t.nx[i] * ez - t.nz[i] * ex;
        if (Math.abs(den) > 1e-6) {
          put(i, ((x[p] - t.px[i]) * ez - (z[p] - t.pz[i]) * ex) / den);
        }
        const o = d[i];
        const ka = curvature(x[p], z[p], x[i], z[i], x[q], z[q]);
        const kb = curvature(
            x[p], z[p], x[i] + t.nx[i] * 0.2, z[i] + t.nz[i] * 0.2, x[q], z[q]);
        const slope = (kb - ka) / 0.2;
        if (Math.abs(slope) > 1e-9) put(i, o + (want - ka) / slope);
      }
    }
    // The points in between, for the next, finer round.
    if (step > 1) {
      for (let i = 0; i < N; i += step) {
        const m = t.wr(i + (step >> 1));
        if (m % step) put(m, (d[i] + d[t.wr(i + step)]) / 2);
      }
    }
  }
  // An open road starts and ends as the track's own line does.
  if (t.open) {
    for (let i = 0; i < N; i++) {
      const w = smoothstep(60, 160, Math.min(i, N - 1 - i));
      d[i] = lerp(t.ld[i], d[i], w);
    }
  }
  let line = Float32Array.from(d);
  for (let pass = 0; pass < 2; pass++) {
    const was = line;
    line = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let sum = 0;
      for (let o = -3; o <= 3; o++) {
        sum += was[t.wr(i + o)];
      }
      line[i] = sum / 7;
    }
  }
  const yaw = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = t.wr(i - 2);
    const b = t.wr(i + 2);
    yaw[i] = Math.atan2(
        t.pz[b] + t.nz[b] * line[b] - t.pz[a] - t.nz[a] * line[a],
        t.px[b] + t.nx[b] * line[b] - t.px[a] - t.nx[a] * line[a]);
  }
  const out = {d: line, k: t.lineCurvature(line), yaw, lo, hi};
  LINES.set(t, out);
  return out;
}

/**
 * The speeds a bike can ride a race line at. Unlike the track's speedProfile
 * it counts on the rider hanging off (more grip, more lean).
 * @param {!Object} t The track.
 * @param {!Object} line Its race line.
 * @param {!Object} b The bike, with the assist it will ride with.
 * @param {number} pace 1 = all PLAN_LAT and PLAN_BRAKE allow.
 * @return {{v: !Float32Array, side: !Float32Array, brake: number}} The speed
 *     [m/s] and the side grip counted on [m/s²] per sample, and the braking
 *     [m/s²].
 */
function racePlan(t, line, b, pace) {
  const N = t.n;
  const sp = b.spec;
  const as = b.assist;
  const p2 = pace * pace;
  const leanA = G * Math.tan((sp.maxLean + (as.leanX || 0) + 9) * DEG);
  const top = sp.dragTop * 0.995;
  const v = new Float32Array(N);
  const side = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const grip = AX.SURF_DATA[t.surfaceAt(i, line.d[i])].grip * b.gripScale;
    side[i] = Math.min(sp.mu * G * grip * 1.2 * (as.gripL || 1), leanA) *
        PLAN_LAT * p2;
    v[i] =
        Math.min(top, Math.sqrt(side[i] / Math.max(1e-5, Math.abs(line.k[i]))));
  }
  // Braking with the weight back (bodyY -0.6 below).
  const tip = G * (sp.wheelbase - sp.cgB + 0.096) / sp.cgH;
  const brake =
      Math.min(sp.brake, tip, sp.mu * G * b.gripScale * 0.95) * PLAN_BRAKE * p2;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = N - 1; i >= 0; i--) {
      const vn = v[t.wr(i + 1)];
      const lat = Math.min(1, vn * vn * Math.abs(line.k[i]) / side[i]);
      const a =
          brake * Math.sqrt(Math.max(0.03, 1 - lat * lat)) + 0.00018 * vn * vn;
      v[i] = Math.min(v[i], Math.sqrt(vn * vn + 2 * a * t.ds));
    }
  }
  return {v, side, brake};
}

/** An opponent in a race: rides its own line, passes, and leaves you room. */
class RaceRider {
  /**
   * @param {!Object} bike The bike it rides (physics.js Bike), with the
   *     assist it will ride with already set.
   * @param {!Object} track The track.
   * @param {number} pace How fast (DIFF in js/game.js): 1 is about
   *     Benedikt's best laps.
   * @param {number} seed Random seed for its reaction and line.
   */
  constructor(bike, track, pace, seed) {
    this.bike = bike;
    this.track = track;
    this.pace = pace;
    this.rng = AX.RNG(seed || 7);
    this.line = raceLine(track);
    this.plan = racePlan(track, this.line, bike, pace);
    // Reaction to the start lights [s].
    this.react = 0.12 + this.rng() * 0.3;
    // Its own line lies this far off the common one [m].
    this.bias = this.rng.range(-0.25, 0.25);
    // The lane: how far off the line it rides [m], and how fast that changes.
    this.lane = 0;
    this.laneV = 0;
    // Just put on the road: the lane starts where the bike stands.
    this.fresh = true;
    // Who it is passing, on which side, and how long it sticks to that [s].
    this.mark = null;
    this.side = 0;
    this.sideT = 0;
    this.boxed = false;
    this.inp =
        {steer: 0, throttle: 0, brake: 0, analog: true, bodyX: 0, bodyY: 0};
  }

  /**
   * Works out this step's inputs.
   * @param {number} dt Time step [s].
   * @param {!Array<!Object>} bikes All bikes in the race (for traffic).
   * @param {number} raceTime Time since the start [s].
   * @return {!Object} The input object (steer, throttle, brake, bodyX,
   *     bodyY), reused between calls.
   */
  update(dt, bikes, raceTime) {
    const b = this.bike;
    const inp = this.inp;
    inp.steer = 0;
    inp.throttle = 0;
    inp.brake = 0;
    if (b.crashed) {
      this.fresh = true;
      return inp;
    }
    if (raceTime < this.react) {
      inp.brake = 1;
      return inp;
    }
    const t = this.track;
    const L = this.line;
    const v = b.speed;
    if (this.fresh) {
      this.lane = b.d - L.d[b.idx];
      this.laneV = 0;
      if (v > 1) this.fresh = false;
    }
    // How hard the road ahead bends: 0 a straight, 1 nearly all the grip.
    let kMax = 0;
    for (let o = 0; o < v * 1.1 / t.ds; o += 3) {
      kMax = Math.max(kMax, Math.abs(L.k[t.wr(b.idx + o)]));
    }
    const bend = smoothstep(0.35, 1.1, v * v * kMax / G);
    const vMax = this._traffic(dt, bikes, bend);
    this._steer();
    this._speed(vMax);
    return inp;
  }

  /**
   * How far another bike is ahead (- behind), along the road [m].
   * @param {!Object} o The other bike.
   * @return {number}
   * @private
   */
  _gap(o) {
    const t = this.track;
    const a = o.sPrev - this.bike.sPrev;
    if (t.open) return a;
    return a > t.length / 2 ? a - t.length :
        a < -t.length / 2   ? a + t.length :
                              a;
  }

  /**
   * The side to pass a bike on: the nearer one, rather inside the next bend,
   * with road and no other bike there. Sets side, mark, sideT and boxed (no
   * way past).
   * @param {!Object} o The bike ahead.
   * @param {number} gap How far ahead it is [m].
   * @param {!Array<!Object>} bikes All bikes.
   * @private
   */
  _pickSide(o, gap, bikes) {
    const t = this.track;
    const b = this.bike;
    const L = this.line;
    const k = L.k[t.wr(o.idx + Math.round(b.speed * 0.6 / t.ds))];
    const inside = Math.sign(k) * Math.min(1, Math.abs(k) * 60);
    let best = 0;
    let least = Infinity;
    for (const sd of [-1, 1]) {
      const d = o.d + sd * PASS_ROOM;
      let cost = Math.abs(d - L.d[o.idx] - this.lane) - sd * inside * 0.8;
      if (d < L.lo[o.idx] || d > L.hi[o.idx]) cost += 20;
      if (this.mark === o && this.side === sd) cost -= 1.2;
      for (const q of bikes) {
        if (q === b || q === o || q.crashed || q.finished) continue;
        const g = this._gap(q);
        if (g > -3 && g < gap + 4 && Math.abs(q.d - d) < 1.4) cost += 6;
      }
      if (cost < least) {
        least = cost;
        best = sd;
      }
    }
    this.side = best;
    this.mark = o;
    this.sideT = 1.2;
    this.boxed = least > 15;
  }

  /**
   * The other bikes: moves the lane to pass or to leave room.
   * @param {number} dt Time step [s].
   * @param {!Array<!Object>} bikes All bikes.
   * @param {number} bend How hard the road ahead bends, 0..1.
   * @return {number} The most it may ride because of a bike ahead [m/s].
   * @private
   */
  _traffic(dt, bikes, bend) {
    const t = this.track;
    const b = this.bike;
    const L = this.line;
    const v = b.speed;
    let laneT = this.bias;
    let vMax = Infinity;
    this.sideT -= dt;
    // The next bike in the way.
    let near = null;
    let gap = Infinity;
    for (const o of bikes) {
      if (o === b || o.finished || o.ghostT > 0 ||
          (o.crashed && Math.abs(o.d) > t.hw)) {
        continue;
      }
      const a = this._gap(o);
      const far =
          Math.min(7 + v * 0.55, 6 + Math.max(0, v - o.speed) * 1.6 + v * 0.12);
      if (a < 1.6 || a > far || a >= gap) continue;
      if (Math.abs(o.d - L.d[o.idx] - this.lane) < 1.5 ||
          (this.mark === o && this.sideT > 0)) {
        near = o;
        gap = a;
      }
    }
    if (near) {
      if (this.mark !== near || this.sideT <= 0 || !this.side) {
        this._pickSide(near, gap, bikes);
      }
      const closing = v - near.speed;
      const across = Math.abs(near.d - b.d);
      // In a bend it waits behind, unless the other one is far slower.
      const wait = this.boxed || (bend > 0.6 && closing < 7 && across < 1.3);
      if (!wait) laneT = near.d + this.side * PASS_ROOM - L.d[near.idx];
      if (across < 1.25 && closing > -1.5) {
        vMax = near.speed + Math.max(-3, (gap - 3) * FOLLOW) + (wait ? 0 : 0.6);
      }
    }
    // Next to another bike: never across it.
    for (const o of bikes) {
      if (o === b || o.finished || o.ghostT > 0 || o.crashed) continue;
      const a = this._gap(o);
      if (a < -3.4 || a > 2.8) continue;
      const lim = o.d - L.d[b.idx];
      laneT = o.d > b.d ? Math.min(laneT, lim - SIDE_ROOM) :
                          Math.max(laneT, lim + SIDE_ROOM);
    }
    laneT = clamp(laneT, L.lo[b.idx] - L.d[b.idx], L.hi[b.idx] - L.d[b.idx]);
    // Over there no faster than a bike can be moved, and hardly at all where
    // the bend needs the grip.
    const rate = clamp(v * 0.075, 0.5, 2.8) * (1 - 0.9 * bend);
    this.laneV =
        damp(this.laneV, clamp((laneT - this.lane) * 1.6, -rate, rate), 6, dt);
    this.lane += this.laneV * dt;
    return vMax;
  }

  /**
   * Steering and hanging off. A bike answers the bars late: it has to lean
   * first. So it steers for where it will be once that has happened (tau), not
   * for where it is; steering for a point ahead without it (AIRider) swings
   * from side to side down every straight.
   * @private
   */
  _steer() {
    const b = this.bike;
    const t = this.track;
    const L = this.line;
    const sp = b.spec;
    const as = b.assist;
    const inp = this.inp;
    const v = b.speed;
    // The lean's lag (physics.js wn, zeta) and that of the bars (input.js).
    const tau =
        2 * 0.86 / (sp.leanRate * lerp(1, 0.72, smoothstep(25, 72, v))) +
        1 / 18;
    const turn = b.omega || 0;
    const dir = v > 3 ? Math.atan2(b.vz, b.vx) : b.yaw;
    const x = b.x + Math.cos(dir + turn * tau / 2) * v * tau;
    const z = b.z + Math.sin(dir + turn * tau / 2) * v * tau;
    const i = t.wr(b.idx + Math.round(v * tau / t.ds));
    const lane = this.lane + this.laneV * tau;
    const off = (x - t.px[i]) * t.nx[i] + (z - t.pz[i]) * t.nz[i] -
        clamp(L.d[i] + lane, L.lo[i], L.hi[i]);
    const ang =
        AX.wrapAngle(dir + turn * tau - L.yaw[i]) - this.laneV / Math.max(v, 4);
    // The side force the line needs there, plus the way back onto it.
    const w = STEER_W * lerp(1.3, 1, smoothstep(8, 25, v));
    const a = v * v * L.k[i] - w * w * clamp(off, -4, 4) -
        2 * STEER_Z * w * v * clamp(ang, -0.5, 0.5);
    // As steer: a share of the most it can lean (as physics.js works it out).
    const hi = Math.max(0, b.hangIn || 0);
    const grip = sp.mu * AX.SURF_DATA[b.surf].grip * b.gripScale *
        (1 + 0.2 * hi) * (as.gripL || 1);
    const lean = Math.min(
        (sp.maxLean + (as.leanX || 0) + 9 * hi) * DEG * smoothstep(0.8, 8.5, v),
        Math.atan(0.985 * grip));
    const fast = lean > 0.01 ? Math.atan(a / G) / lean : 0;
    const slow = a / Math.max(4, v * v) * v / (2.3 * clamp(v / 3, 0.1, 1));
    inp.steer = clamp(lerp(slow, fast, smoothstep(2.5, 8.5, v)), -1, 1);
    // Across before the bend is there.
    const soon = this._soon();
    inp.bodyX = Math.abs(soon) > 0.25 ? Math.sign(soon) :
        Math.abs(b.lean) > 0.35       ? Math.sign(b.lean) :
                                        0;
  }

  /**
   * The side force the line needs in 0.3 s, as a multiple of g (+ right).
   * @return {number}
   * @private
   */
  _soon() {
    const v = this.bike.speed;
    const i =
        this.track.wr(this.bike.idx + Math.round(v * 0.3 / this.track.ds));
    return this.line.k[i] * v * v / G;
  }

  /**
   * The speed the lane allows: off the line a bend is tighter than the plan
   * thinks.
   * @param {number} vT The speed so far [m/s].
   * @return {number} It, or less [m/s].
   * @private
   */
  _laneSpeed(vT) {
    const t = this.track;
    const L = this.line;
    const v = this.bike.speed;
    const h = Math.max(2, Math.round(9 / t.ds));
    const step = Math.max(1, Math.round(5 / t.ds));
    const at = (i) => clamp(L.d[i] + this.lane, L.lo[i], L.hi[i]);
    for (let j = 0; j < (v * 1.7 + 8) / t.ds; j += step) {
      const i = t.wr(this.bike.idx + j);
      const p = t.wr(i - h);
      const q = t.wr(i + h);
      const k = Math.abs(curvature(
          t.px[p] + t.nx[p] * at(p), t.pz[p] + t.nz[p] * at(p),
          t.px[i] + t.nx[i] * at(i), t.pz[i] + t.nz[i] * at(i),
          t.px[q] + t.nx[q] * at(q), t.pz[q] + t.nz[q] * at(q)));
      const room = Math.max(0, j * t.ds - v * PLAN_LEAD);
      vT = Math.min(
          vT,
          Math.sqrt(
              this.plan.side[i] * 0.97 / Math.max(k, 1e-4) +
              1.5 * this.plan.brake * room));
    }
    return vT;
  }

  /**
   * Throttle, brake and the weight forward or back.
   * @param {number} vMax The most it may ride because of a bike ahead [m/s].
   * @private
   */
  _speed(vMax) {
    const b = this.bike;
    const t = this.track;
    const inp = this.inp;
    const v = b.speed;
    const plan = this.plan.v;
    // After the summit finish: roll off and stop.
    if (b.finished && t.open) {
      inp.brake = v > 2 ? 0.6 : 0.2;
      inp.bodyY = 0;
      return;
    }
    const i = t.wr(b.idx + Math.round(v * PLAN_LEAD / t.ds));
    const j = t.wr(i + 3);
    // Off its line or on the grass it takes it easier.
    const off = Math.abs(b.d - this.line.d[b.idx] - this.lane);
    let vT = plan[i] * (1 - clamp((off - 1.5) * 0.03, 0, 0.15));
    if (b.surf >= 2 && b.surf <= 3) vT = Math.min(vT, 26);
    if (Math.abs(this.lane) > 0.4) vT = this._laneSpeed(vT);
    // The braking of the plan itself, plus what brings it back to the plan.
    const planned = vMax < vT ?
        0 :
        Math.min(0, (plan[j] * plan[j] - plan[i] * plan[i]) / (6 * t.ds));
    const a = planned + 5 * (Math.min(vT, vMax) - v);
    if (a < -1.5) {
      inp.brake = clamp((-a - 1) / b.spec.brake, 0, 1);
    } else {
      inp.throttle = clamp(0.525 + a * 0.35, 0, 1);
    }
    // No more than the rear carries next to the cornering, and with the front
    // down whenever the bike has to turn.
    const full = Math.max(b.aFull, 1);
    const grip =
        b.Gr * 0.98 * Math.sqrt(Math.max(0, 1.08 - b.latFrac * b.latFrac));
    inp.throttle = Math.min(inp.throttle, grip / full);
    if (Math.abs(b.lean) > 0.2 || Math.abs(this._soon()) > 0.25) {
      inp.throttle = Math.min(inp.throttle, b.aWheelie0 * 0.97 / full);
    }
    inp.bodyY = inp.brake > 0.2 ? -0.6 : inp.throttle > 0.7 ? 1 : 0.3;
  }
}
AX.RaceRider = RaceRider;
AX.raceLine = raceLine;
// The opponents (and an AIRider on one of your lines) get the bike as you ride
// it on "Off": a few degrees more lean, a touch more grip at the edge.
AX.AI_STYLE_ASSIST = Object.assign(
    {}, AX.ASSISTS.ai, {id: 'ai', leanX: 5, gripL: 1.05, trailX: 1.3});
if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
