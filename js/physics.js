/**
 * @fileoverview APEX motorcycle physics: a top-down "sim-cade" single-track
 * model. No rendering in here.
 *
 * - Steering commands a lean angle; the lean has to build (roll lag) and
 *   produces the turn.
 * - One friction circle per tyre: throttle eats rear side grip (powerslide),
 *   brakes eat front side grip (push).
 * - Pitch dynamics about the tyre contact patches give wheelies and stoppies
 *   from the real force balance.
 */
(function(root) {
'use strict';
const AX = root.AX;
const {clamp, lerp, damp, smoothstep, approach, G, SURF, SURF_DATA} = AX;
const DEG = Math.PI / 180;
// How far a held backing-in slide stands the bike up (share of the lean, at
// a full slide).
const SLIDE_UP_HOLD = 0.25;
// Backing in steps out less readily at speed: by this share at 162 km/h and
// up.
const SO_LEAN_FAST = 0.5;
// Scale on every bike's roll response (spec.leanRate). Not 0.85: that was
// meant to calm the pad, but the pad's jumpy lean came from its stick curve
// and the steer assist (js/input.js padAssist, game.js), not the roll rate;
// slower only made riding without LENKHILFE sluggish.
const LEAN_RATE_X = 1.0;
// Lean that goes with a slide on the brakes: at least this many times its
// angle.
const SLIDE_LEAN = 2.0;
// ... plus this many degrees per second while the steering key is held into
// the slide.
const SLIDE_LEAN_RATE = 40;
// ... up to this many degrees at 54 km/h and below / at 150 km/h and up
// (never past what the tyres carry).
const SLIDE_LEAN_MAX = [58, 38];
// How long the push that steps the rear out takes to build up / to ease off
// on the throttle / to ease off the brakes [s] (the AI: at once).
const SLIDE_SOFT = 0.15;
const SLIDE_SOFT_OFF = 0.06;
const SLIDE_SOFT_BRK_OFF = 0.3;
// The rear's swing [rad] at the grip limit on the throttle.
const WOB = [0.035];
// ... its frequency (left, right, left: about one swing a second) and
// damping.
const WOB_HZ = 0.8;
const WOB_DAMP = 0.3;
// How hard a shaking front (wheelie landing) rocks the lean.
const HEAD_SHAKE_LEAN = 70;
// Off the throttle and the brakes the rear leaves a line only past this
// slide angle [rad] (on them: 0.07).
const MARK_COAST = 0.17;
// How far a throttle slide stands the bike up (keys, no traction control;
// otherwise, and for the AI: 0.42).
const SLIDE_UP_THR = 0.2;
// Deep in a corner full throttle pushes the rear out this much further
// (keys, no traction control).
const THR_LEAN = 1.2;
// Share of the grip the engine can turn into drive in this gear: below the
// first a little slide, above the second the full slide.
const THR_SPARE = [0.35, 0.7];
// How much steadier a throttle slide gets between about 100 and 160 km/h
// (28-44 m/s).
const THR_CALM = 0.7;
// A throttle slide past this angle [rad], held on the throttle for this
// long [s], ends in a lowside.
const THR_OVER = [0.3, 0.9];
// Backing in. k: how eagerly the rear comes round on the brakes. v: the
// speeds [m/s] between which that fades in. hold: the slide angle the
// keyboard rider holds [rad]. rear / eng: strength of the rear brake and of
// engine braking. stoppie: how far the rear is let off the road under full
// braking (1 = as the assist level says, 0 = it stays down). lock: how hard
// a locked rear wheel swings the bike. rb: how much the rear brake by itself
// brings the back round (0 = only by locking the wheel). lean: how readily
// it steps out on the brakes deep in a corner. A bike can bring its own
// (spec.backIn).
const BACKIN = {
  k: 1,
  v: [9, 16],
  hold: 0.3,
  rear: 1,
  eng: 1,
  stoppie: 1,
  lock: 1,
  rb: 0,
  lean: 1.6,
};
// Suspension, [front, rear]. sag: how far it sits in at rest [m]. travel:
// how far it can go in [m]. hz / zeta: how fast the bike bobs on it and how
// quickly that dies away. Front and rear swing alike, so the load braking
// and drive move from one end to the other comes out even. A bike can bring
// its own (spec.susp).
const SUSP = {
  sag: [0.032, 0.03],
  travel: [0.12, 0.13],
  hz: [2.0, 2.0],
  zeta: [0.5, 0.5],
};
// The AI looks further ahead by as much (js/ai.js).
AX.LEAN_RATE_X = LEAN_RATE_X;
// The model shows it (models.js).
AX.SUSP = SUSP;
// The chain pull holds the rear up: under power the shock feels only half
// of the load moved onto it.
const SUSP_ANTISQUAT = 0.5;
// How much of the change in load over a rise or a crest the tyres feel for
// drive and braking.
const SUSP_GRIP = 0.35;
// ... but never less than this share of their grip (the side grip is left
// alone).
const SUSP_GRIP_MIN = 0.85;
// The limit, with warning. A tyre worked past its grip for too long lets go
// for a moment (a slip): the rear snaps a few degrees further out, or the
// front washes and twitches, and the tyre howls (louder already while it
// builds up). Then there is a short window to save it: roll off a little,
// let go of the brake, stand the bike up; ride on through it and it goes
// down. Shutting the throttle in a big slide makes the rear bite all at
// once: a jolt through the bike, past the second angle a highside.
// RISK: how much of this each assist level gets (Off all of it; Sport less:
// the times and angles stretch; Easy and the AI none).
const RISK = {
  pro: 1,
  sport: 0.75,
};
// At speed the rear takes this much more of the over-use (RUT_A) before it
// lets go: from the first speed [m/s], all of it from the second.
const RUT_FAST = 1.5;
const RUT_FAST_V = [25, 50];
// Rear: past this use of its grip on the throttle (1 = all of it), this
// much of it (use over the line x seconds) and it lets go.
const RUT_U = 1.2;
const RUT_A = 0.052;
// ... or a big slide held open on the throttle (THR_OVER) for this share of
// the time that throws you off without RISK.
const RUT_OVER = 0.7;
// The snap: this much more slide, over this long [s].
const RUT_KICK = 3 * DEG;
const RUT_KICK_T = 0.4;
// Then, unsaved, it falls in further (RUT_GROW_LEAN more lean by the end of
// the window, RUT_LEAN_MAX at most) and the rear swings out (RUT_GROW_YAW
// more turning [rad/s] by then). After a save the extra lean goes at
// RUT_ADD_OFF [rad/s] and the extra turning at RUT_YAW_OFF; the limit on
// its turning (see below) opens up at OM_CAP_OFF [rad/s per s].
const RUT_GROW_LEAN = 25 * DEG;
const RUT_GROW_YAW = 0.9;
const RUT_LEAN_MAX = 78 * DEG;
const RUT_ADD_OFF = 40 * DEG;
const OM_CAP_OFF = 4;
const RUT_YAW_OFF = 2.5;
// Seconds to save it (time to hear it, then react; only the rider saves
// it): roll off RUT_SAVE of the throttle, or have the bike really up (its
// lean down to RUT_UP of the lean the slip began at).
const RUT_WIN = 0.7;
const RUT_SAVE = 0.25;
const RUT_UP = 0.5;
// Lowside: how long the bike takes to go down with the rider on it [s] (at
// 90 km/h), how fast the rear swings round [rad/s], the lean where he comes
// off.
const LOWSIDE_T = 0.55;
const LOWSIDE_YAW = 2.6;
const LOWSIDE_LEAN = 1.25;
// How fast the tail swings back in line once a slide is no longer driven
// [1/s].
const SLIDE_REALIGN = 3.5;
// On grass or gravel, past this lean a slide past this angle is a fall.
const SOFT_LEAN = 20 * DEG;
const SOFT_SLIDE = 8 * DEG;
// After a save nothing else throws you off for this long [s]: letting go of
// the throttle is the rescue, not a highside.
const RISK_GRACE = 0.7;
// Front: pushing this hard (0..1) this long [s], it slips (twitch); this
// long and it folds.
const FR_PUSH = 0.35;
const FR_SLIP = 0.2;
const FR_DOWN = 0.8;
// Throttle snapped shut leaned over in a slide this big (no slip under
// way): a jolt / a highside.
const HS = [15 * DEG, 30 * DEG];
// ... the jolt: the bike is stood up by that much lean rate over this long
// [s] (a swell, not a step).
const HS_KICK_T = 0.15;
// The slide stands the bike up less once the rear has let go: that comes
// and goes over this long [s], not at once.
const RUT_UP_FADE = 0.15;
// ABS: how often a second it lets the brake go and grabs again.
const ABS_HZ = 12;
// Traction control never cuts the drive below this share of the rear's
// grip.
const TC_FLOOR = 0.3;
// ABS, braking upright with the weight thrown forward: the rider asks for
// the stoppie, it lets the rear up this far [rad] (every bike, the Motard
// too).
const ABS_FWD = 0.35;
// Braking with the rear stepping out slows the bike this much less than
// braking straight: 5 % at a slide angle of 5 degrees, 15 % from 20 on
// (tools/phys/slidebrake.check.js).
const SLIDE_LOSS = [0.05, 0.15];
// Braking upright with the rear not sliding bites this much harder: about
// 10 % more for straight braking, a slide brakes the same
// (tools/phys/slidebrake.check.js).
const UPRIGHT_BRAKE = 0.11;
// A wheelie loops past this (past upright). Far past the tipping point the
// rider can still balance it on the rear brake: throttle shut and the pedal
// on, it comes back down from there (tools/phys/wheeliebrake.check.js).
const LOOP_PITCH = 102 * DEG;
// ABS on the front only lets this share of the braking past the tipping
// balance through: the stoppie rises about half as fast as with none (more
// time to react), and still goes over.
const ABS_SOFT = 0.35;
// ABS: the rear may come up this far [rad] under full braking (rear-lift
// mitigation), unless the level holds it lower.
const ABS_LIFT = 0.12;
// Front slip: how far the bike drops in while the rider holds it up on knee
// and elbow.
const SAVE_LEAN = 4 * DEG;
// The tyre gauge (tyreG, shown on the dash and the HUD): 0..1 the tyre
// working up to the point where it lets go (the line), 1..2 the way from
// there to the ground. Every way of lowsiding runs through it, so the line
// always means the same thing. Up to the line the plain use of the grip
// shows too (at most GAUGE_UTIL of the way). The instant limits (too much
// slide, too much lean in a slide, a slide on grass) give EDGE_GRACE
// seconds over the line to catch it.
const GAUGE_UTIL = 0.6;
const EDGE_GRACE = 0.3;
// Trail braking: this much less with the fork barely in, this much more
// with it well down.
const TRAIL_FORK = 0.25;
// A touch of rear brake leaned over tightens the line by up to this share.
const RB_TIGHT = 0.12;
// Braking in a wheelie brings the front down hard, on top of what the
// braking alone does (share of g). With the throttle shut it lands from 35
// degrees in about 0.33 s on the lever, 0.38 s on the pedal (which builds
// up more slowly); without them in about a second.
const RB_WHEELIE = 2.5;  // The rear brake.
const FB_WHEELIE = 2;    // The front brake lever.
// A wheelie as it goes: the higher the front, the less is left to lift, so
// the faster it climbs; held wide open it runs away and loops. The rider's
// body and the rear suspension make it heavier and a little softer to turn
// than the bare chassis, enough to ride it on the throttle and the rear
// brake; just past the tipping point the rear brake still saves it
// (tools/phys/padwheelie.check.js).
// Its inertia about the rear contact, times the bike's own (J).
const WHEELIE_J = 2.5;
// Damping [1/s] while the front climbs: light, so it still speeds up as it
// rises.
const WHEELIE_DAMP_UP = 1;
// ... and while it comes down.
const WHEELIE_DAMP_DOWN = 1;
// The throttle shut below the tipping point: the engine braking and the
// rider let the front drop. Share of g, in full with the throttle closed
// (fading out over its first quarter, so a wheelie held on part throttle is
// unaffected) and the front well below its balance point. It fades to
// nothing towards the tipping point, so up there it still floats, and past
// it the shut throttle does not save it: the rear brake does
// (tools/phys/wheeliedrop.check.js).
const WHEELIE_RELEASE = 1.0;
// A stoppie the same way (tools/phys/stoppie.check.js): the higher the
// rear, the faster it climbs, slowly enough to ride on the lever (10 to 30
// degrees on the full lever in 0.32-0.4 s); held on hard it goes over. Let
// go of the lever and the rear comes down in about 0.4 s, from higher up
// just as soon (falling faster).
// Its inertia about the front contact, times the bike's own (less than the
// wheelie's: the speed runs out).
const STOPPIE_J = 1.5;
const STOPPIE_DAMP = 1;  // Damping [1/s].
// The lever let go: pull back down, share of g per radian of height.
const STOPPIE_RELEASE = 4;
// Keys, no wheelie control: how far ahead [s] the rider's instinct sees a
// rising front coming.
const WHEELIE_LOOK = 0.25;
// How much of the change in load (gLoad) goes into how easily the front
// comes up: over a crest it comes up more easily.
const SUSP_LIFT = 0.3;
// Wheelie control: the closer the front gets to the height its level allows
// (and the faster it is coming), the more drive it takes. With all of it
// gone and the front still climbing past that height (the weight snapped
// back pops it up: as.kick) it keeps cutting: the shut throttle drags the
// rear and pulls the nose down, up to this share of g. Not stopping at zero
// drive: then the pop alone carried the front over the tipping point on
// every level (tools/phys/wckick.check.js).
const WC_PULL = 1 * G;

/**
 * The assist levels. tc: traction-control slip ceiling (0 = off). wcBase /
 * wcBack: wheelie height the assist allows with neutral / weight-back body
 * (null = no wheelie control). catchSa / catchK: slide angle where the
 * assist steps in and how hard the chassis pulls straight. abs / rearAbs:
 * front / rear anti-lock; cornerAbs: leaned over, no more brake than the
 * tyre carries. stop: allowed stoppie angle (-1 = none). leanLimit: no more
 * lean than the grip carries. highside: a throttle snapped shut in a slide
 * can throw you off. slipper: engine braking reaching the rear tyre. kick:
 * snapping the weight back pops the front up. thrUp / thrDn: keyboard
 * throttle roll-on / roll-off rates.
 * @const {!Object<string, !Object>}
 */
AX.ASSISTS = {
  easy: {
    id: 'easy',
    tc: 1.02,
    wcBase: 0.0,
    wcBack: 0.14,
    catchSa: 0.18,
    catchK: 2.5,
    slide: 0.45,
    abs: true,
    rearAbs: true,
    cornerAbs: true,
    stop: 0.02,
    leanLimit: true,
    highside: false,
    slipper: 0.35,
    kick: false,
    thrUp: 5.5,
    thrDn: 11,
    steerHelp: 1,
  },
  sport: {
    id: 'sport',
    tc: 0,
    wcBase: null,
    wcBack: 0,
    catchSa: 9,
    catchK: 0,
    slide: 1,
    abs: false,
    rearAbs: false,
    stop: -1,
    leanLimit: false,
    highside: true,
    slipper: 1,
    kick: true,
    thrUp: 3.2,
    thrDn: 5,
    steerHelp: 0,
  },
  // Off: everything Sport has (no aids), plus a few degrees more lean
  // (leanX), a little more side grip at the edge (gripL) and more room
  // before a slide or an over-lean throws you off (crashX): faster in
  // skilled hands, but the limit is yours to find.
  pro: {
    id: 'pro',
    tc: 0,
    wcBase: null,
    wcBack: 0,
    catchSa: 9,
    catchK: 0,
    slide: 1.15,
    abs: false,
    rearAbs: false,
    stop: -1,
    leanLimit: false,
    highside: true,
    slipper: 1,
    kick: true,
    thrUp: 3.2,
    thrDn: 5,
    steerHelp: 0,
    leanX: 5,
    gripL: 1.05,
    crashX: 1.3,
    trailX: 1.3,
    kbCirc: 1.12,
    saSoft: 0.5,
  },
  // The AI rides with tidy, conservative assists.
  ai: {
    id: 'ai',
    tc: 1.14,
    wcBase: 0.05,
    wcBack: 0.52,
    catchSa: 0.3,
    catchK: 1.4,
    slide: 1,
    abs: true,
    rearAbs: true,
    cornerAbs: true,
    stop: 0.09,
    leanLimit: true,
    highside: false,
    slipper: 0.5,
    kick: false,
    thrUp: 5.5,
    thrDn: 11,
    steerHelp: 0.5,
  },
};

/**
 * Electronics, each set on its own (menu, or on the bike: keys 1-4); the
 * assist levels above are presets for them (ELEC_PRESET). Each list holds
 * the settings of levels 0..ELEC_MAX.
 * - tc: traction control 0 (off) - 3. It lets the rear spin up to a point
 *   and slide up to an angle, then takes power away the way an ignition cut
 *   does (you hear the engine stutter). 1 lets a proper slide go (12
 *   degrees) and can still be overwhelmed, 2 a small one (6), 3 holds the
 *   bike nearly straight. 1 leaves the keyboard throttle slide as it is
 *   without TC.
 * - abs: 0 (off) - 2. 1: the front wheel cannot lock (the rear is free:
 *   backing in, rear slides); it still pushes wide if you brake too hard
 *   leaned over. 2: front and rear, cornering ABS: leaned over it only lets
 *   you brake as hard as the tyre carries, the front cannot fold.
 * - wc: wheelie control 0 (off) - 3: how high it lets the front come (3:
 *   barely, 2: a little, 1: a proper wheelie; sitting back more).
 * - eb: engine brake 1 - 3: 1 strong (the rear helps backing in), 3 weak
 *   (the slipper clutch takes most of it).
 * @const {!Object<string, !Array<!Object>>}
 */
AX.ELEC = {
  tc: [
    {tc: 0, tcSa: 0, tcSlide: false},
    {tc: 1.25, tcSa: 12 * DEG, tcSlide: true},
    {tc: 1.12, tcSa: 6 * DEG, tcSlide: false},
    {tc: 1.02, tcSa: 2.5 * DEG, tcSlide: false},
  ],
  abs: [
    {abs: false, rearAbs: false, cornerAbs: false},
    {abs: true, rearAbs: false, cornerAbs: false},
    {abs: true, rearAbs: true, cornerAbs: true},
  ],
  wc: [
    {wcBase: null, wcBack: 0},
    {wcBase: 0.2, wcBack: 0.55},
    {wcBase: 0.08, wcBack: 0.3},
    {wcBase: 0, wcBack: 0.14},
  ],
  eb: [{}, {slipper: 1}, {slipper: 0.65}, {slipper: 0.35}],
};
// The highest level of each electronics setting (eb starts at 1).
AX.ELEC_MAX = {
  tc: 3,
  abs: 2,
  wc: 3,
  eb: 3,
};
// The electronics each assist level comes with.
AX.ELEC_PRESET = {
  easy: {tc: 3, abs: 2, wc: 3, eb: 3},
  sport: {tc: 1, abs: 1, wc: 2, eb: 2},
  pro: {tc: 0, abs: 0, wc: 0, eb: 1},
};
/**
 * An assist level with its electronics set as given (missing ones: as the
 * level's preset).
 * @param {string} level An AX.ASSISTS key (unknown: 'pro').
 * @param {?Object=} e Electronics levels {tc, abs, wc, eb}; any may be
 *     missing.
 * @return {!Object} The assist, with the levels it uses in its elec field.
 */
AX.makeAssist = function(level, e) {
  const a = Object.assign({}, AX.ASSISTS[level] || AX.ASSISTS.pro);
  const p = AX.ELEC_PRESET[level] || AX.ELEC_PRESET.pro;
  const el = {};
  for (const k of ['tc', 'abs', 'wc', 'eb']) {
    el[k] = clamp(
        Math.round(e && e[k] != null ? e[k] : p[k]), k === 'eb' ? 1 : 0,
        AX.ELEC_MAX[k]);
    Object.assign(a, AX.ELEC[k][el[k]]);
  }
  a.elec = el;
  return a;
};

/**
 * One motorcycle on a track: its state, the physics step, crashes and
 * respawns.
 */
class Bike {
  /**
   * @param {!Object} spec The bike's spec (js/core.js).
   * @param {!Object} track The track it rides on.
   * @param {?Object=} opts Options: assist (default Sport), isPlayer, rider
   *     (default the first of AX.RIDERS), weather (default 'dry'), gripScale
   *     (default from the weather; an explicit one wins), powerScale
   *     (default 1).
   */
  constructor(spec, track, opts) {
    opts = opts || {};
    this.spec = spec;
    this.track = track;
    this.assist = opts.assist || AX.ASSISTS.sport;
    this.isPlayer = !!opts.isPlayer;
    this.rider = opts.rider || AX.RIDERS[0];
    this.weather = opts.weather || 'dry';
    this.gripScale = opts.gripScale || AX.gripOf(this.weather);
    this.powerScale = opts.powerScale || 1;
    // Drive per unit of torque, so that the peak power is spec.power.
    let pk = 0;
    for (let n = 0.3; n <= 1.0; n += 0.01) {
      pk = Math.max(pk, AX.torqueAt(spec, n) * n);
    }
    this.thrustK = spec.power * 1000 / (spec.mass * pk);
    // The top gear, whatever the number of gears.
    const gTop = spec.gears[spec.gears.length - 1];
    const top = Math.min(spec.dragTop, gTop * 0.985);
    const nTop = top / gTop;
    this.kDrag =
        (this.thrustK * AX.torqueAt(spec, nTop) / gTop - 0.25) / (top * top);
    this.aWheelie0 = G * spec.cgB / spec.cgH;
    this.aStoppie0 = G * (spec.wheelbase - spec.cgB) / spec.cgH;
    this.fx = {};
    this.onLap = null;
    this.onCrash = null;
    this.reset(0, 0, 0, 0);
  }

  /**
   * Puts the bike at rest at a place and clears all of its state.
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @param {number} yaw Heading [rad].
   * @param {?number=} idx Track sample index (null or negative: looked up).
   */
  reset(x, z, yaw, idx) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.vx = 0;
    this.vz = 0;
    this.lean = 0;
    this.leanVel = 0;
    this.pitch = 0;
    this.pitchVel = 0;
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.rearBrake = 0;
    this.rearLock = 0;
    this.trail = 0;
    this.gear = 0;
    this.rpm = this.spec.idle;
    this.shiftT = 0;
    this.shiftDir = 0;
    this.limiter = false;
    this.speed = 0;
    this.vf = 0;
    this.vl = 0;
    this.omega = 0;
    this.slipAngle = 0;
    this.aLong = 0;
    this.aLat = 0;
    this.spin = 0;
    this.util = 0;
    this.idx = idx != null && idx >= 0 ? idx : this.track.nearest(x, z, -1);
    this.d = this.track.lateral(this.idx, x, z);
    this.surf = SURF.ROAD;
    this.y = this.track.heightAt(this.idx, this.track.along(this.idx, x, z));
    this.sPrev = this.idx * this.track.ds + this.track.along(this.idx, x, z);
    this.prog = 0;
    this.lap = 0;
    this.lapStartT = 0;
    this.time = 0;
    this.lastLap = 0;
    this.bestLap = 0;
    this.crashed = false;
    this.crashT = 0;
    this.crashType = '';
    this.ghostT = 0;
    this.riderOn = false;
    this.crashSide = 1;
    this.lean0 = 0;
    this.lsLean = 0;
    this.lsT = 0;
    this.crashYawV = 0;
    this.wheelieT = 0;
    this.wheelieAir = 0;
    this.wheelieKey = false;
    this.aFull = 0;
    this.latFrac = 0;
    this.Gr = 15;
    this.slope = 0;
    this.hang = 0;
    this.fb = 0;
    this.hangIn = 0;
    this.mark = 0;
    this.offT = 0;
    this.thrHist = 0;
    this.thrPrev2 = 0;
    this.tuckT = 0;
    this.tuckLim = 0;
    this.brkLean0 = 0;
    this.brkV0 = 0;
    this.overT = 0;
    this.overWarn = 0;
    this.slideLean = 0;
    this.soA = 0;
    this.soB = 0;
    this.soC = 0;
    this.soD = 0;
    this.wob = 0;
    this.wobV = 0;
    this.wobT = 0;
    this.headShake = 0;
    this.stempT = 0;
    this.stempSign = 1;
    this.sus = null;
    this.susVf = null;
    this.gLoad = 1;
    this.loadR = 1;
    this.loadF = 1;
    this.airF = false;
    this.airR = false;
    this.suspF = 0;
    this.suspR = 0;
    this.landF = 0;
    this.landR = 0;
    this.rutA = 0;
    this.rutT = 0;
    this.rutW0 = 0;
    this.rutOm0 = null;
    this.rutThr0 = 0;
    this.rutLean0 = 0;
    this.rutKickT = 0;
    this.rutSign = 1;
    this.rutCool = 0;
    this.rutAdd = 0;
    this.rutYaw = 0;
    this.omCap = null;
    this.frT = 0;
    this.thrPk = 0;
    this.hsDone = false;
    this.hsKickT = 0;
    this.hsKickA = 0;
    this.rutUpK = 0;
    this.riskWarn = 0;
    this.riskGrace = 0;
    this.saveK = 0;
    this.tcAct = 0;
    this.tcCut = 0;
    this.absAct = 0;
    this.absPh = 0;
    this.absPulse = 0;
    this.wcAct = 0;
    this.kbHoldT = 0;
    this.kbDir = 0;
    this.trailOm = 0;
    this.rbTight = 0;
    this.yawSh = null;
    this.thrSlide = false;
    this.realK = 0;
    this.slideHold = false;
    this.holdW = 0;
    this.finished = false;
    this.finishTime = 0;
    this.tyreG = 0;
    this.edgeT = 0;
    this.riskWarnRear = 0;
    this.finishLap = null;
    this.rd = {x, z, y: this.y, vx: 0, vz: 0, rot: 0, rotV: 0, h: 0, vh: 0};
    this._clearFx();
  }
  // Clears this step's effects (sound and visual cues in this.fx).
  _clearFx() {
    const f = this.fx;
    f.rearSkid = 0;
    f.frontSkid = 0;
    f.squeal = 0;
    f.slip = 0;
    f.absF = -1;
    f.absR = -1;
    f.landing = 0;
    f.scrape = 0;
    f.shift = 0;
    f.backfire = 0;
    f.kerb = 0;
    f.wallHit = 0;
    f.crashStart = false;
    f.respawn = false;
  }

  /**
   * Places the bike on the grid, progress measured from the start line.
   * @param {number} slot Grid slot.
   */
  placeOnGrid(slot) {
    const g = this.track.gridSlot(slot);
    this.reset(g[0], g[1], g[2], g[3]);
    this.prog = this.track.open ?
        this.sPrev - this.track.startIdx * this.track.ds :
        -(this.track.length - this.sPrev);
    this.lap = -1;
  }

  /**
   * Crashes the bike (once until it respawns): the rider comes off and
   * onCrash is told.
   * @param {string} type How: e.g. 'lowside', 'highside', 'loop', 'stoppie',
   *     'offroad', 'contact'.
   */
  crash(type) {
    if (this.crashed) return;
    this.crashed = true;
    this.crashT = 0;
    this.crashType = type;
    // No dice: a replay must fall the same way.
    const side = this.lean !== 0 ? Math.sign(this.lean) :
                                   (Math.floor(this.time * 997) & 1 ? -1 : 1);
    this.crashSide = type === 'highside' ? -side : side;
    this._release(type);
    // A lowside at speed is not over at once: the rear keeps sliding round
    // past the front and the bike lies down further and further, the rider
    // still on it; only once it is down does he come off and slide on by
    // himself (LOWSIDE_T).
    const ls = type === 'lowside' && this.speed > 6;
    this.riderOn = ls;
    this.lean0 = this.lean;
    this.lsLean =
        Math.min(1.42, Math.max(LOWSIDE_LEAN, Math.abs(this.lean) + 5 * DEG));
    this.lsT = ls ? LOWSIDE_T * clamp(this.speed / 25, 0.7, 1.1) : 0;
    this.crashYawV = ls ?
        clamp(this.omega + this.crashSide * LOWSIDE_YAW, -6, 6) :
        clamp(this.omega * 1.6 + this.crashSide * 0.8, -5, 5);
    this.throttle = 0;
    this.brake = 0;
    this.spin = 0;
    this.fx.crashStart = true;
    if (this.onCrash) this.onCrash(this, type);
  }

  // The rider leaves the bike: with its speed, thrown a little out to its
  // side.
  _release(type) {
    const fxv = Math.cos(this.yaw);
    const fzv = Math.sin(this.yaw);
    const rd = this.rd;
    rd.x = this.x;
    rd.z = this.z;
    rd.y = this.y;
    // A lowside: he goes down to the inside, the bike slides on wide.
    const kick = type === 'highside' ? 4.5 :
        type === 'loop'              ? -3 :
        type === 'lowside'           ? 2.2 :
                                       1.2;
    rd.vx = this.vx * 0.98 + (-fzv) * this.crashSide * kick +
        fxv * (type === 'stoppie' ? 3 : 0);
    rd.vz = this.vz * 0.98 + (fxv) * this.crashSide * kick +
        fzv * (type === 'stoppie' ? 3 : 0);
    rd.rot = 0;
    rd.rotV = (4 + this.speed * 0.12) * this.crashSide;
    rd.h = type === 'lowside' ? 0.15 : 0.4;
    rd.vh = type === 'highside' ? 5.5 :
        type === 'stoppie'      ? 4 :
        type === 'lowside'      ? 0.4 :
                                  1.2;
  }

  /**
   * Puts a crashed bike back on the road where it lies, rolling slowly,
   * briefly a ghost, with nothing of the ride before the fall left over.
   */
  respawn() {
    const t = this.track;
    this.idx = t.nearest(this.x, this.z, this.idx);
    const lim = t.hw - 2.2;
    const d = clamp(t.lateral(this.idx, this.x, this.z), -lim, lim);
    this.x = t.px[this.idx] + t.nx[this.idx] * d;
    this.z = t.pz[this.idx] + t.nz[this.idx] * d;
    this.yaw = t.yaw[this.idx];
    this.vx = Math.cos(this.yaw) * 3;
    this.vz = Math.sin(this.yaw) * 3;
    this.lean = 0;
    this.leanVel = 0;
    this.pitch = 0;
    this.pitchVel = 0;
    this.steer = 0;
    this.gear = 0;
    this.rpm = this.spec.idle * 2;
    this.shiftT = 0;
    this.crashed = false;
    this.riderOn = false;
    this.ghostT = 2.2;
    this.offT = 0;
    this.fx.respawn = true;
    this.omCap = null;
    this.rutYaw = 0;
    this.rutA = this.rutT = this.rutW0 = this.rutKickT = this.rutAdd =
        this.frT = this.riskWarn = 0;
    this.rutOm0 = null;
    this.sus = null;
    this.susVf = null;
    this.gLoad = 1;
    this.loadR = this.loadF = 1;
    this.airF = this.airR = false;
    // Nothing of the ride before the fall comes along: no slide still being
    // pushed or held, no locked rear, no shaking bars, no throttle a moment
    // ago (for the highside), no timers half run down.
    this.speed = this.vf = 3;
    this.vl = 0;
    this.omega = 0;
    this.slipAngle = 0;
    this.throttle = this.brake = this.rearBrake = this.rearLock = this.spin = 0;
    this.soA = this.soB = this.soC = this.soD = 0;
    this.slideLean = 0;
    this.thrSlide = false;
    this.realK = 0;
    this.yawSh = null;
    this.holdW = 0;
    this.slideHold = false;
    this.hsKickT = 0;
    this.rutUpK = 0;
    this.wob = this.wobV = 0;
    this.headShake = 0;
    this.stempT = 0;
    this.trailOm = 0;
    this.rbTight = 0;
    this.trail = 0;
    this.overT = this.overWarn = 0;
    this.tuckT = this.tuckLim = 0;
    this.saveK = 0;
    this.hsDone = false;
    this.thrPk = this.thrHist = this.thrPrev2 = 0;
    this.rutCool = 0;
    this.riskGrace = 0;
    this.tyreG = this.edgeT = this.riskWarnRear = 0;
    this.wheelieT = this.wheelieAir = 0;
    this.brkLean0 = 0;
    this.brkV0 = 0;
    this.tcAct = this.tcCut = this.absAct = this.wcAct = 0;
    this.absPh = this.absPulse = 0;
    this.mark = 0;
    this.kbHoldT = this.kbDir = 0;
  }


  /**
   * Advances the bike by one physics step (a crashed bike slides on and
   * respawns).
   * @param {number} dt Step length [s].
   * @param {!Object} inp This step's input from keys, pad or mouse, shaped
   *     into steer, throttle and brakes by AX.Input.shape (js/input.js).
   */
  step(dt, inp) {
    this._clearFx();
    this.time += dt;
    if (this.ghostT > 0) this.ghostT -= dt;
    if (this.crashed) {
      this._stepCrash(dt);
      this._progress();
      return;
    }
    const spec = this.spec;
    const as = this.assist;
    const t = this.track;
    const f = this.fx;
    // The keyboard's steer assist (the pad's only shapes the stick,
    // js/input.js: its brakes and slides stay the rider's).
    const kbA = inp.leanAssist && !inp.analog;

    // ---- inputs
    // Keys / pad / mouse -> steer, throttle, brakes (js/input.js).
    AX.Input.shape(this, inp, dt);

    const fxv = Math.cos(this.yaw);
    const fzv = Math.sin(this.yaw);
    const rx = -fzv;
    const rz = fxv;
    let vf = this.vx * fxv + this.vz * fzv;
    let vl = this.vx * rx + this.vz * rz;

    // ---- where are we
    this.idx = t.nearest(this.x, this.z, this.idx);
    this.d = t.lateral(this.idx, this.x, this.z);
    this.surf = t.surfaceAt(this.idx, this.d);
    const sd = SURF_DATA[this.surf];
    const Gr0 = spec.mu * G * sd.grip * this.gripScale;
    // Pressed into a dip the tyres grip harder, over a crest they go light:
    // grip for drive and braking follows the load (_suspension).
    const Gr = Gr0 * clamp(lerp(1, this.gLoad, SUSP_GRIP), SUSP_GRIP_MIN, 1.15);
    // ---- rider body weight: hanging off to the inside gives grip and lean,
    // to the outside costs grip. Weight forward/back moves the centre of
    // mass along the bike (wheelies, stoppies, rear brake bite).
    let hangT = clamp(inp.bodyX || 0, -1, 1);
    let auto = false;
    // Keyboard / mouse: with no body key held the rider hangs off into the
    // corner by himself as the bike leans.
    if (inp.autoHang && Math.abs(hangT) < 0.01) {
      auto = true;
      hangT = Math.sign(this.lean) *
          smoothstep(
                  0.22, 0.6, Math.abs(this.lean) / (this.spec.maxLean * DEG));
    }
    this.hang = approach(this.hang, hangT, auto ? 3.5 : 5, auto ? 3.5 : 5, dt);
    this.fb = approach(this.fb, clamp(inp.bodyY || 0, -1, 1), 6, 6, dt);
    const turnDir = Math.abs(this.lean) > 0.05 ? Math.sign(this.lean) :
                                                 Math.sign(this.steer);
    const hi = this.hangIn = clamp(this.hang * turnDir, -1, 1);
    const gripMul = 1 + 0.2 * Math.max(0, hi) - 0.25 * Math.max(0, -hi);
    // Lateral grip.
    const GrL = Gr0 * gripMul * (as.gripL || 1);
    // Distance rear axle -> centre of mass.
    const cgB = spec.cgB + 0.16 * this.fb;
    const back = Math.max(0, -this.fb);
    const fwd = Math.max(0, this.fb);
    if (this.surf === SURF.GRASS || this.surf === SURF.GRAVEL) {
      this.offT += dt;
    } else {
      this.offT = 0;
    }
    if (this.surf === SURF.KERB) f.kerb = clamp(vf / 25, 0, 1);

    // ---- trail braking: a light-to-medium front brake while leaned loads
    // the front tyre, the bike turns in quicker and tighter.
    const bf0 = Math.min(1.2, this.brake * spec.brake / Gr);
    const leanFrac = Math.abs(this.lean) / (spec.maxLean * DEG);
    // ... and how much it does that goes with how far the fork is in: a fork
    // pressed down steepens the steering and quickens it, and it stays that
    // way a moment after the lever is let go, until the fork has come back
    // up (TRAIL_FORK).
    const SU = spec.susp || SUSP;
    const forkIn = clamp(
        (this.suspF - SU.sag[0]) / (0.6 * (SU.travel[0] - SU.sag[0])), 0, 1);
    const trail = this.trail = smoothstep(0.05, 0.2, bf0) *
        (1 - smoothstep(0.55, 0.95, bf0)) * smoothstep(0.08, 0.45, leanFrac) *
        smoothstep(6, 14, vf) * lerp(1 - TRAIL_FORK, 1 + TRAIL_FORK, forkIn);

    // ---- lean + yaw
    const frontUp = this.pitch > 0.045 || this.airF;
    const frontLight = smoothstep(0.05, 0.3, this.pitch);
    // A front wheel off the road (wheelie, or hopping off a swell) hardly
    // steers.
    const frontOff = Math.max(frontLight, this.airF ? 0.8 : 0);
    let lm = (spec.maxLean + (as.leanX || 0) + 9 * Math.max(0, hi)) * DEG *
        smoothstep(0.8, 8.5, vf);
    if (as.leanLimit) lm = Math.min(lm, Math.atan(0.985 * GrL / G));
    // Rear stepping out: the side force drops and the bike would fall in, so
    // the rider steers into the slide and the bike comes up a bit, quickly,
    // the way trail and a loose grip on the bars do it by themselves. The
    // slide itself keeps turning the bike, so it holds its line with less
    // lean.
    const sOut = Math.sign(this.slipAngle) === Math.sign(this.lean) ?
        Math.abs(this.slipAngle) :
        0;
    const slideUp = smoothstep(0.06, 0.45, sOut) * smoothstep(6, 12, vf);
    // Backing it in on the keys (the slide held on the brakes) he keeps more
    // of the lean: the bike slides into the corner, not upright past it. On
    // the throttle too (keys, no traction control): it slides out leaned.
    const upK = this.slideHold ? SLIDE_UP_HOLD :
        (as.tc > 0 && !(as.tcSlide)) || as.id === 'ai' || inp.analog ?
                                 0.42 :
                                 SLIDE_UP_THR;
    // The rear has let go and nobody saves it: the slide no longer stands
    // the bike up (below). That takes hold and lets go over a moment
    // (RUT_UP_FADE): switched, the lean target jumped by several degrees at
    // the slip and again at the save, a visible kick.
    const inRut = this.rutT > 0 && this.rutW0 > 0;
    this.rutUpK = approach(
        this.rutUpK || 0, inRut ? 1 : 0, 1 / RUT_UP_FADE, 1 / RUT_UP_FADE, dt);
    // Grabbing a handful of front brake mid-corner stands the bike up.
    let leanT = this.steer * lm *
        (1 - 0.3 * smoothstep(0.65, 1.0, bf0) * (1 - trail)) *
        (1 - upK * slideUp * (1 - this.rutUpK));
    // A front slipping away (see the limit): the bike drops in a few degrees
    // and the rider holds it up on his knee and elbow.
    if (this.saveK > 0.01 && Math.abs(this.lean) > 0.3) {
      leanT += Math.sign(this.lean) * SAVE_LEAN * this.saveK;
    }
    // Sliding leaned on the keys he does not lay it down past what the tyres
    // carry (that would be the lowside of the next lines).
    if (upK === SLIDE_UP_THR && slideUp > 0 && this.rutUpK < 1) {
      const lMax = Math.atan(0.95 * GrL * 1.3 / G);
      if (Math.abs(leanT) > lMax) {
        leanT =
            lerp(leanT, Math.sign(leanT) * lMax, slideUp * (1 - this.rutUpK));
      }
    }
    // The rear let go and nobody saves it (see the limit): the longer it
    // goes on, the further the bike falls into the corner. You see it
    // coming, and the lowside at the end of the window is where it was
    // heading.
    const rutQ = this.rutT > 0 && this.rutW0 ? 1 - this.rutT / this.rutW0 : 0;
    // The extra lean is kept as its own amount: once the slip is saved it
    // eases away over a moment instead of vanishing at once.
    const addT = rutQ > 0 && Math.abs(this.lean) > 0.2 ?
        RUT_GROW_LEAN * (0.5 * rutQ + 0.5 * rutQ * rutQ) :
        0;
    this.rutAdd = addT >= (this.rutAdd || 0) ?
        addT :
        approach(this.rutAdd, addT, 0, RUT_ADD_OFF, dt);
    if (this.rutAdd > 0.001) {
      leanT += Math.sign(this.lean) * this.rutAdd;
      if (Math.abs(leanT) > RUT_LEAN_MAX) {
        leanT = Math.sign(leanT) * RUT_LEAN_MAX;
      }
    }
    // Sliding in on the brakes (keys, steer assist): the bike is laid into
    // the corner with the slide, and further the longer the steering key is
    // held into it and the slower it gets: it slides in leaned, not upright
    // and sideways. Off the brakes the lean stays while the key is held, so
    // the throttle can come straight out of the slide; it eases off once the
    // key is let go.
    {
      const key = inp.analog || inp.steerAnalog ? this.steer : inp.steer || 0;
      const sg = Math.sign(this.slipAngle);
      const saA = Math.abs(this.slipAngle);
      // SLIDE_LEAN_MAX, never past what the tyres carry, and none at walking
      // pace.
      const cap = Math.min(
                      lerp(
                          SLIDE_LEAN_MAX[0], SLIDE_LEAN_MAX[1],
                          smoothstep(15, 42, vf)) *
                          DEG,
                      Math.atan(0.95 * GrL * 1.3 / G)) *
          smoothstep(0.8, 8.5, vf);
      if (this.slideHold && saA > 0.04 && key * sg >= 0) {
        const base = SLIDE_LEAN * saA * smoothstep(0.04, 0.12, saA);
        let l = Math.max(
            Math.abs(this.slideLean) *
                (Math.sign(this.slideLean) === sg ? 1 : 0),
            base);
        // Holding the key into the slide lays it down further.
        if (key * sg > 0.1) l += SLIDE_LEAN_RATE * DEG * Math.abs(key) * dt;
        this.slideLean = sg * Math.min(l, cap);
      } else if (this.slideLean) {
        // Off the brakes, or steering out of it: held into the slide it
        // stays, otherwise it eases back to what the key asks for.
        const held = key * this.slideLean > 0.1;
        const rate = key * this.slideLean < -0.1 ? 4 : held ? 0.35 : 1.6;
        const l =
            Math.max(0, Math.min(Math.abs(this.slideLean), cap) - rate * dt);
        this.slideLean = l < 0.01 ? 0 : Math.sign(this.slideLean) * l;
      }
      if (this.slideLean && Math.abs(this.slideLean) > Math.abs(leanT) &&
          leanT * this.slideLean >= 0) {
        leanT = this.slideLean;
      }
    }
    let wn =
        spec.leanRate * LEAN_RATE_X * lerp(1, 0.72, smoothstep(25, 72, vf));
    wn *= (1 - 0.55 * frontOff) * (1 + 0.45 * trail * (as.trailX || 1)) *
        (1 + 0.7 * slideUp);
    const zeta = 0.86;
    // The rear biting with the throttle snapped shut (HS, below): the bike
    // is stood up over a moment, not kicked in one step.
    if (this.hsKickT > 0) {
      const u = 1 - this.hsKickT / HS_KICK_T;
      this.leanVel -=
          this.hsKickA * Math.PI / (2 * HS_KICK_T) * Math.sin(Math.PI * u) * dt;
      this.hsKickT -= dt;
    }
    this.leanVel +=
        (wn * wn * (leanT - this.lean) - 2 * zeta * wn * this.leanVel) * dt;
    this.lean += this.leanVel * dt;
    const omLean = G * Math.tan(this.lean) / Math.max(vf, 6);
    const omLow = this.steer * 2.3 * clamp(vf / 3, 0, 1);
    let omega = lerp(omLow, omLean, smoothstep(2.5, 8.5, vf));
    // The pull of trail braking on the line comes at once and lets go over a
    // quarter second.
    this.trailOm = approach(this.trailOm || 0, trail, 20, 4, dt);
    omega *=
        (1 - 0.5 * frontOff) * (1 + 0.18 * this.trailOm * (as.trailX || 1));
    // A touch of rear brake mid-corner settles the bike and pulls the line
    // in (until the wheel locks: then it is the slide's job). Let go of the
    // pedal, the pull eases off over a moment.
    this.rbTight = approach(this.rbTight || 0, this.rearBrake, 10, 3, dt);
    omega *= 1 +
        RB_TIGHT * this.rbTight * smoothstep(0.2, 0.6, leanFrac) *
            (1 - this.rearLock) * smoothstep(6, 12, vf);
    // Both wheels off the road: the bike flies on as it took off.
    if (this.airF && this.airR) omega *= 0.4;
    let ayDem = vf * omega;

    // ---- gearbox + engine
    const gears = spec.gears;
    const vr = Math.max(vf, 0);
    if (this.shiftT > 0) this.shiftT -= dt;
    let n = vr / gears[this.gear];
    if (this.shiftT <= 0) {
      if (n > 0.972 && this.gear < gears.length - 1 && this.throttle > 0.15) {
        this.gear++;
        this.shiftT = 0.06;
        this.shiftDir = 1;
        f.shift = 1;
        n = vr / gears[this.gear];
      } else if (this.gear > 0) {
        const nDown = vr / gears[this.gear - 1];
        const thr =
            this.brake > 0.2 ? 0.88 : (this.throttle > 0.6 ? 0.66 : 0.74);
        if (nDown < thr) {
          this.gear--;
          this.shiftT = 0.1;
          this.shiftDir = -1;
          f.shift = -1;
          n = nDown;
        }
      }
    }
    let nEff = n;
    if (this.gear === 0) {
      const slip = (spec.idle / spec.redline) + this.throttle * 0.46;
      if (nEff < slip) nEff = slip;
    }
    this.limiter = n >= 1.0 && this.throttle > 0.3;
    let aDem = 0;
    if (this.shiftT <= 0 || this.shiftDir < 0) {
      const tq = this.limiter ? 0 : AX.torqueAt(spec, nEff);
      // Gear-dependent torque map (spec.gearTq): big bikes trim 1st/2nd so
      // the rear tyre can actually put the power down.
      this.aFull = this.thrustK * this.powerScale * tq *
          (spec.gearTq ? spec.gearTq[this.gear] || 1 : 1) / gears[this.gear];
      aDem = this.aFull * this.throttle;
    }
    // How readily this bike backs into a corner (core.js).
    const bi = spec.backIn || BACKIN;
    // Engine braking acts through the chain on the rear tyre; a slipper
    // clutch (assists) takes the edge off. spec.engBrake: a two-stroke
    // hardly brakes on the overrun (on top of the slipper setting).
    const engBrake = (1 - this.throttle) * (0.7 + 2.3 * n) * (vf > 1 ? 1 : 0) *
        (as.slipper == null ? 1 : as.slipper) * bi.eng *
        (spec.engBrake == null ? 1 : spec.engBrake);

    // ---- wheelie: balance acceleration about the rear contact; the assist
    // holds the height the rider asks for.
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    // Leaned over, the bike carries gravity plus the cornering force (g / cos
    // lean in its own plane), so it takes more drive to lift the front;
    // hanging off drops the centre of mass in the bike's plane, which helps
    // keep it down too.
    const leanA = Math.abs(this.lean);
    const cgHl = spec.cgH *
        (1 - 0.07 * Math.abs(this.hang) * smoothstep(0.1, 0.45, leanA));
    const bEff = cgB * cp - cgHl * sp;
    const hEff = cgHl * cp + cgB * sp;
    // spec.aero: a bike's own wing downforce (core.js).
    const aeroHold = (spec.aero != null       ? spec.aero :
                          spec.style.winglets ? 0.0011 :
                                                0.0006) *
        vf * vf;
    // Over a crest the front comes up more easily.
    const gPlane = Math.min(
        G * 2.2, Math.hypot(G * lerp(1, this.gLoad, SUSP_LIFT), ayDem));
    const aBal = gPlane * bEff / hEff + aeroHold;
    // What the engine delivers before wheelie control / instinct trim it.
    const aDemRaw = aDem;
    let wcOn = 0;
    let wcPull = 0;
    if (as.wcBase != null && this.throttle > 0) {
      const tp = lerp(as.wcBase, as.wcBack, smoothstep(0.2, 0.9, back)) *
          (1 - smoothstep(0.15, 0.8, fwd));
      const lim = aBal + 56 * (tp - this.pitch) - 17 * this.pitchVel;
      if (aDem > lim) {
        if (aDem - lim > 0.5 && this.pitch > 0.005) wcOn = 1;
        aDem = Math.max(0, lim);
      }
      // Past all the drive: the shut throttle pulls the nose down (WC_PULL).
      if (lim < 0 && this.pitch > 0 && vf > 1) wcPull = Math.min(-lim, WC_PULL);
    }
    this.wcAct = approach(this.wcAct || 0, wcOn, 20, 3, dt);
    // No assist, keys only: a rider instinctively rolls off before the bike
    // loops (weight back lets it go higher).
    const kbInstinct = as.wcBase == null && !inp.analog;
    const hiW = back > 0.5;
    // Sitting back for a big wheelie he goes by where the front is heading,
    // not only where it is: a front coming up fast is caught earlier
    // (WHEELIE_LOOK seconds ahead), so it settles high instead of going
    // over. Upright or forward the short wheelie is unchanged.
    const pq =
        this.pitch + (hiW ? Math.max(0, this.pitchVel) * WHEELIE_LOOK : 0);
    if (kbInstinct) {
      aDem *= 1 - smoothstep(hiW ? 0.55 : 0.28, hiW ? 0.85 : 0.52, pq);
    }
    // A dab of rear brake.
    const dab = kbInstinct ?
        8 * smoothstep(hiW ? 0.75 : 0.48, hiW ? 1.0 : 0.72, pq) :
        0;
    const Kx = 0.98;
    // Snapping the weight back with the throttle open pops the front up
    // (clutch-up kick).
    const wantUp = this.fb < -0.55;
    if (as.kick && wantUp && !this.wheelieKey && this.throttle > 0.4 &&
        this.pitch < 0.12 && vf > 3 && this.aFull > aBal * 0.62 &&
        Math.abs(this.lean) < 0.5) {
      this.pitchVel += 1.9;
    }
    this.wheelieKey = wantUp;
    const latFrac = Math.min(1, Math.abs(ayDem) / GrL);
    this.latFrac = latFrac;
    this.Gr = GrL;
    // Traction control: no more drive than the rear carries next to the
    // cornering (as.tc: how far past its grip it lets the rear go). Leaned
    // right over it still lets a little through (TC_FLOOR of the grip), so
    // the bike pulls out of the corner instead of stalling in it.
    const tcLim = as.tc > 0 ? Gr * Kx *
            Math.max(
                TC_FLOOR * Math.min(1, as.tc),
                Math.sqrt(Math.max(0, as.tc * as.tc - latFrac * latFrac))) :
                              Infinity;
    if (aDem > tcLim) aDem = tcLim;
    // Slide control: past the assist's angle the power is taken away.
    const sa0 = Math.abs(this.slipAngle);
    const cX = as.crashX || 1;
    const kbPro = as.stop < 0 && !inp.analog;
    const catchSa = kbPro ? 0.46 : as.catchSa;
    const catchK = kbPro ? 0.7 : as.catchK;
    // The wheelie control and the rider's instinct only shape the wheelie
    // height: up to 85 % of the drive still goes into the road.
    let aDemP = aDem;
    if (as.tc > 0) {
      const keep = 0.85 * (1 - 0.15 * frontLight);
      aDem = Math.max(aDem, Math.min(aDemRaw * keep, tcLim));
    } else {
      aDem = Math.max(aDem, aDemRaw * 0.85 * (1 - 0.15 * frontLight));
    }
    if (sa0 > catchSa) {
      const k = Math.max(0.15, 1 - (sa0 - catchSa) * 6);
      aDem *= k;
      aDemP *= k;
    }
    // Traction control: what it took off for spin (the ceiling above), and
    // past the slide angle its level allows it cuts harder.
    let tcCut = 0;
    if (as.tc > 0 && this.throttle > 0.15) {
      if (aDemRaw > tcLim * 1.02) tcCut = 1 - tcLim / aDemRaw;
      // Only a slide the drive is making: one from the brakes, or the bike
      // just running wide, it leaves alone.
      if (as.tcSa && sa0 > as.tcSa && this.util > 1) {
        const k = Math.max(0.2, 1 - (sa0 - as.tcSa) * 8);
        aDem *= k;
        aDemP *= k;
        tcCut = Math.max(tcCut, 1 - k);
      }
    }
    // For the dash and the light.
    this.tcAct = approach(this.tcAct || 0, clamp(tcCut * 2.5, 0, 1), 20, 4, dt);
    // The share of the drive it takes: as many sparks are left out
    // (audio.js).
    this.tcCut = approach(this.tcCut || 0, clamp(tcCut, 0, 1), 40, 15, dt);
    const rearUp = this.pitch < -0.02 || this.airR;
    // With the front in the air the whole bike sits on the rear tyre: more
    // drive grip before it spins.
    const KxR = Kx * (1 + 0.3 * frontLight);
    const aDrive = rearUp ? 0 : Math.min(aDem, Gr * KxR);
    const overDrive = rearUp ? 0 : aDem - aDrive;

    // ---- front brake (S)
    const q = Math.max(0, -this.pitch);
    // No ABS, keys only: the rider eases the lever as the rear lifts, unless
    // the weight is thrown forward: then it goes over.
    let aBrkF = this.brake * spec.brake *
        (as.stop < 0 && !inp.analog ? 1 -
                 smoothstep(fwd > 0.5 ? 0.45 : 0.05 * bi.stoppie,
                            fwd > 0.5 ? 0.85 : 0.17 * bi.stoppie, q) :
                                      1);
    // ... and with the weight back he keeps the rear wheel on the road
    // altogether: it is meant to slide, not to lift. (A rear wheel in the air
    // has no skid mark, no rear brake and no engine braking: the backing-in
    // slide and the stoppie got in each other's way.)
    // A stoppie is only for braking upright: braked out of a corner the
    // rider keeps the rear down for the whole squeeze of the lever, even
    // once the bike has stood up (weight forward or not); otherwise the
    // stoppie comes as a surprise and throws him over.
    // How the bike was as the lever went in: leaned, and how fast.
    if (this.brake < 0.05) {
      this.brkLean0 = Math.abs(this.lean);
      this.brkV0 = this.vf;
    }
    const leanedIn = Math.max(
        smoothstep(0.17, 0.35, this.brkLean0),
        smoothstep(0.17, 0.35, Math.abs(this.lean)));
    const sitBack = as.stop < 0 && !inp.analog ?
        Math.max(smoothstep(0.2, 0.8, back), leanedIn) :
        0;
    // heldDown: how much he holds the rear down right now. aBrkLight: the
    // braking the rear is as light as (held down, it swings round as easily
    // as a lifted one).
    let heldDown = 0;
    let aBrkLight = aBrkF;
    if (sitBack > 0) {
      const cq = Math.cos(q);
      const sq = Math.sin(q);
      const bf = (spec.wheelbase - cgB) * cq - spec.cgH * sq;
      const hf = spec.cgH * cq + (spec.wheelbase - cgB) * sq;
      // The rear brake and the engine braking pull the bike over its front
      // wheel as well: the front brake leaves room for them.
      const rearPull =
          Math.min(this.rearBrake * G * 0.6 * bi.rear + engBrake, Gr * 0.5);
      const lim =
          G * bf / hf - rearPull + 56 * (-0.02 - q) + 30 * this.pitchVel;
      if (aBrkF > lim) {
        heldDown = sitBack * clamp((aBrkF - lim) / (0.03 * spec.brake), 0, 1);
        aBrkF = lerp(aBrkF, Math.max(0, lim), sitBack);
      }
      // The rear would lift here.
      aBrkLight = Math.max(aBrkF, lerp(aBrkF, aBrkLight, heldDown));
    }
    let absOn = 0;
    let absR = 0;
    if (as.abs) {
      const cq = Math.cos(q);
      const sq = Math.sin(q);
      const bf = (spec.wheelbase - cgB) * cq - spec.cgH * sq;
      const hf = spec.cgH * cq + (spec.wheelbase - cgB) * sq;
      // Braked upright (and not out of a corner: brkLean0) with the weight
      // forward, the rider wants the stoppie; leaned over it stays down.
      const upright =
          (1 -
           smoothstep(
               0.1, 0.35, Math.max(Math.abs(this.lean), this.brkLean0))) *
          (1 - smoothstep(25, 33, this.brkV0 || 0));
      const wantUp = as.stop >= 0 && as.stop < 0.05 ?
          0 :
          smoothstep(0.5, 0.9, fwd) * upright;
      // Rear-lift mitigation: cornering ABS and the levels with a stoppie of
      // their own (Easy, the AI); ABS on the front only leaves the stoppie
      // to the rider.
      if (as.cornerAbs || as.stop >= 0) {
        const qT = Math.max(
                       (as.stop >= 0 ? as.stop : ABS_LIFT) * bi.stoppie *
                           (1 - smoothstep(0.1, 0.35, Math.abs(this.lean))),
                       ABS_FWD * wantUp) -
            0.012;
        const lim = G * bf / hf + 56 * (qT - q) + 17 * this.pitchVel;
        if (aBrkF > lim) aBrkF = Math.max(0, lim);
      }
      // ABS on the front only: the rear may come up, but the ABS lets only
      // part of the braking past the tipping balance through, so it rises
      // more slowly than with none.
      else {
        const aTip = G * bf / hf;
        const ex = aBrkF - aTip;
        if (ex > 0) aBrkF = aTip + ABS_SOFT * ex;
      }
      // Cornering ABS: leaned over, no more brake than the tyre carries.
      if (as.cornerAbs) {
        const circ = GrL * Math.sqrt(Math.max(0.02, 1 - latFrac * latFrac)) *
            (1 + 0.1 * trail);
        if (aBrkF > circ) {
          if (aBrkF - circ > 0.5 && this.brake > 0.2) absOn = 1;
          aBrkF = Math.max(circ, Math.min(aBrkF, Gr * 0.22));
        }
      }
    }
    // Off, keys only: leaned, the rider squeezes the lever no harder than
    // the front tyre can take (a little over: the front pushes wide and
    // moans, but it doesn't fold), and the rear is only as light as that.
    // Full brake comes as the bike stands up.
    if (as.kbCirc && !inp.analog && !(as.cornerAbs) && latFrac > 0.15) {
      const circK = GrL * Math.sqrt(Math.max(0.02, 1 - latFrac * latFrac)) *
              (1 + 0.1 * trail) * as.kbCirc;
      if (aBrkF > circK) aBrkF = Math.max(circK, Gr * 0.25);
      if (aBrkLight > circK) aBrkLight = Math.max(circK, Gr * 0.25, aBrkF);
    }
    let frontLock = false;
    // ABS: it lets go and grabs again just short of locking (a little longer
    // than right at the limit).
    if (aBrkF > Gr * 1.04) {
      if (as.abs) {
        aBrkF = Gr * 0.92;
        absOn = 1;
      } else {
        aBrkF = Gr * 0.86;
        frontLock = true;
      }
    }

    // ---- rear brake (Space) + engine braking, limited by the load left on
    // the rear tyre
    const decel0 = Math.max(0, aBrkF);
    const rearLoad = clamp(
        1 - cgB / spec.wheelbase - decel0 * spec.cgH / (G * spec.wheelbase),
        0.08, 1);
    const capRear = rearUp ?
        0 :
        Gr * 1.9 * rearLoad * Math.sqrt(Math.max(0.05, 1 - latFrac * latFrac));
    let rearDem = rearUp ? 0 : this.rearBrake * G * 0.6 * bi.rear + engBrake;
    if (as.rearAbs && rearDem > capRear) {
      if (this.rearBrake > 0.3 && !rearUp) absR = 1;
      rearDem = capRear;
    }
    this.absAct = approach(this.absAct || 0, Math.max(absOn, absR), 20, 4, dt);
    // ABS works in pulses: it lets the brake go and grabs again ABS_HZ times
    // a second. The tyre bites in the grab and leaves a short dash of rubber,
    // not a line (game.js); the light on the dash flickers with it.
    // -1: that wheel's ABS is not working.
    if (absOn || absR) {
      this.absPh = ((this.absPh || 0) + ABS_HZ * dt) % 1;
    } else {
      this.absPh = 0;
    }
    const grab = this.absPh < 0.55 ? 1 : 0;
    this.absPulse = absOn || absR ? grab : 0;
    f.absF = absOn && vf > 4 ? grab : -1;
    f.absR = absR && vf > 4 ? grab : -1;
    const lockT =
        capRear > 0 ? clamp((rearDem - capRear) / (Gr * 0.25), 0, 1) : 0;
    this.rearLock =
        damp(this.rearLock, lockT, lockT > this.rearLock ? 20 : 7, dt);
    const aRear = rearDem > capRear ? capRear * 0.82 : rearDem;
    let aBrk = aBrkF + aRear;
    if (vf < 0.4) {
      const v0 = Math.max(0, vf);
      aBrkF = Math.min(aBrkF, v0 / dt * 0.5);
      aBrk = Math.min(aBrk, v0 / dt * 0.5);
    }

    // ---- side grip left over
    let capY;
    if (aBrkF > 0.4) {
      capY = GrL * Math.sqrt(Math.max(0.03, 1 - (aBrkF / Gr) * (aBrkF / Gr))) *
          (1 + 0.1 * trail);
      // the front pushes wide
      if (Math.abs(ayDem) > capY) {
        const ratio = capY / Math.abs(ayDem);
        omega *= lerp(1, ratio, 0.72);
        ayDem = vf * omega;
        f.frontSkid = clamp((1 / ratio - 1) * 2.2, 0, 1);
        if (!(as.cornerAbs) && (frontLock || ratio < (kbPro ? 0.62 : 0.72)) &&
            Math.abs(this.lean) > (kbA ? 0.55 : 0.42) * cX && vf > 9) {
          this.tuckT += dt;
          this.tuckLim = (kbA ? 0.75 : kbPro ? 0.4 : 0.22) * cX;
          if (this.tuckT > this.tuckLim) return this.crash('lowside');
        }
      } else {
        this.tuckT = 0;
      }
    } else {
      this.tuckT = 0;
      // drive only loads the rear tyre: the front keeps its full side grip,
      // so a bike sliding on the throttle still turns
      capY = GrL *
          (0.45 +
           0.55 *
               Math.sqrt(Math.max(
                   0.03, 1 - (aDrive / (Gr * Kx)) * (aDrive / (Gr * Kx)))));
      // leaned past what the front tyre holds: it washes wide instead of
      // swinging the bike round faster than it can travel
      const capF = GrL * 1.04;
      if (Math.abs(ayDem) > capF) {
        const ratio = capF / Math.abs(ayDem);
        omega *= lerp(1, ratio, 0.6);
        ayDem = vf * omega;
        f.frontSkid =
            Math.max(f.frontSkid || 0, clamp((1 / ratio - 1) * 2.2, 0, 1));
      }
    }
    // both wheels in the air: nothing to push sideways against
    if (this.airF && this.airR) capY *= 0.15;
    if (frontLock) f.frontSkid = 1;
    let uRear =
        Math.hypot(aDrive / (Gr * KxR), ayDem / GrL) + overDrive / (Gr * 0.8);
    uRear = Math.max(uRear, this.rearLock > 0.05 ? 1 + this.rearLock * 0.6 : 0);
    this.util = aBrkF > 0.4 ? Math.hypot(aBrkF / Gr, ayDem / GrL) : uRear;
    const spinT =
        this.throttle > 0.2 && !rearUp ? clamp((uRear - 1.0) * 2.4, 0, 1) : 0;
    this.spin = damp(this.spin, spinT, spinT > this.spin ? 14 : 6, dt);

    // ---- the rear steps out: under power past the grip limit, on the
    // brakes with a light rear (weight forward, backing it in), or with a
    // locked rear. The chassis' own stability (and the assist) pull it back
    // straight.
    const turnSign = Math.abs(ayDem) > 0.5 ?
        Math.sign(ayDem) :
        (Math.abs(this.steer) > 0.05 ? Math.sign(this.steer) : 0);
    // How readily the rear steps out on the throttle (keys, no TC) goes with
    // how much the engine has to spare in this gear, compared with the grip:
    // plenty in the low gears out of a slow corner, little in a high gear
    // through a fast sweeper. Above 110 km/h the spinning wheels steady the
    // bike as well, so a constant handful of throttle at 160 does not
    // suddenly let the rear go.
    const kbThr =
        !((as.tc > 0 && !(as.tcSlide)) || as.id === 'ai' || inp.analog);
    const spare = smoothstep(THR_SPARE[0], THR_SPARE[1], this.aFull / Gr);
    const calm = 1 - THR_CALM * smoothstep(28, 44, vf);
    const thrK = kbThr ? lerp(0.25, 1, spare) * calm : 1;
    // without traction control, deep in a corner a handful of throttle
    // pushes the rear out much further (THR_LEAN)
    const deepThr = kbThr ? THR_LEAN * smoothstep(0.4, 0.85, latFrac) *
            smoothstep(0.5, 1, this.throttle) * spare * calm :
                            0;
    const soT = 2.2 * Math.max(0, Math.min(uRear, 1.9) - 1) *
        (as.id === 'ai' ? (this.throttle > 0.2 ? 1 : 0) :
                          smoothstep(0.12, 0.35, this.throttle)) *
        (1 + deepThr) * thrK;
    let stepOut = soT;
    if (aBrk > 0.4) {
      const soB = 0.55 * bi.k * (as.brakeSlide || 1) *
              (aBrkLight / spec.brake) * latFrac * (1 + 0.35 * fwd) *
              (1 - 0.5 * back) * (rearUp ? 1.2 : 1 + 0.2 * heldDown) +
          this.rearLock * (1.2 + 1.6 * latFrac) * bi.lock * (rearUp ? 0 : 1);
      stepOut += soB;
      // backing it in from (nearly) upright: hard on the front the rear is
      // almost unloaded, so a small steering input already swings it round -
      // the bike comes in a little sideways before it is properly leaned
      // over
      const light = smoothstep(0.5, 0.92, aBrkLight / Gr);
      const stK = smoothstep(0.06, 0.35, Math.abs(this.steer));
      // a rear in the air swings round even more easily - and so does one
      // held just on the road
      const soU = (as.id === 'ai' ? 0 : 1.6) * bi.k * light * stK *
          (1 + 0.7 * this.rearBrake) * (1 - 0.5 * latFrac) * (1 + 0.35 * fwd) *
          (1 - 0.15 * back) * smoothstep(bi.v[0], bi.v[1], vf) *
          (rearUp ? 1.3 : 1 + 0.3 * heldDown);
      stepOut += soU;
      // hard on the brakes deep in a corner: the front brake can only take a
      // little there, but the lever pressed home still unloads the rear, and
      // it steps out at once instead of only once the bike has stood up
      // (backIn.lean, js/core.js)
      const soL = (as.id === 'ai'      ? 0 :
                       bi.lean == null ? BACKIN.lean :
                                         bi.lean) *
          bi.k * smoothstep(0.45, 0.85, latFrac) *
          smoothstep(0.3, 0.9, this.brake) * smoothstep(bi.v[0], bi.v[1], vf) *
          (1 - SO_LEAN_FAST * smoothstep(20, 45, vf));
      stepOut += soL;
      // a bike made for it comes round on the rear brake alone: foot on the
      // pedal, turn in, and the back steps out (less so hard on the front as
      // well: the light rear already does most of it)
      if (bi.rb) {
        stepOut += (as.id === 'ai' ? 0 : bi.rb) * this.rearBrake * stK *
            smoothstep(bi.v[0], bi.v[1], vf) * (1 - 0.4 * latFrac) *
            (1 - 0.7 * light) * (rearUp ? 0 : 1);
      }
      // a light, braking rear has little side grip left: it lets go and the
      // bike backs in. Only partly: the sliding rear still drags sideways and
      // the front still bites.
      capY *= 1 - clamp(soB * 0.2, 0, 0.25);
      // keyboard steer assist: the rider lets the rear step out only as far
      // as the slide he holds (backIn.hold) - the push fades as the slide
      // gets there, so a slide on the brakes builds up to that angle and does
      // not overshoot it. Faded out as the throttle comes in, not switched
      // off at a point.
      if (kbA && this.throttle < 0.4) {
        const brakeSo = stepOut - soT;
        const sa1 = Math.abs(this.slipAngle) *
            Math.sign(this.slipAngle * turnSign || 1);
        stepOut = soT +
            brakeSo *
                (1 -
                 (1 - smoothstep(0.2, 0.4, this.throttle)) *
                     smoothstep(0.7 * bi.hold, 1.1 * bi.hold, sa1));
      }
    }
    const restore = 2.0 + catchK + 0.8 * back * (aBrk > 0.4 ? 1 : 0);
    // while something keeps the rear stepping out, the chassis' stability
    // holds the slide angle in check. Once that stops (throttle rolled off,
    // brake released) the slide closes up mostly by the tyres swinging the
    // direction of travel round to where the bike points: the rotation
    // gained in the slide is kept and the bike comes out tighter. The share
    // shifts over a third of a second, so a slide changing hands (brakes to
    // throttle) does not jolt.
    this.yawSh = approach(
        this.yawSh == null ? 0.4 : this.yawSh,
        lerp(0.4, 1, smoothstep(0.05, 0.4, stepOut * as.slide)), 3, 3, dt);
    const yawShare = this.yawSh;
    // The push that steps the rear out builds up smoothly (two lags in a row:
    // it starts gently, speeds up and settles) instead of snapping on - the
    // slide comes to the same angle a little later. On the throttle it eases
    // off quickly, so catching a slide stays direct; on the brakes it eases
    // off as gently as it came, so a short push (a tap on the key) still
    // does its full work.
    if (as.id !== 'ai' && SLIDE_SOFT > 0) {
      const soBr = Math.max(0, stepOut - soT);
      const ku = Math.min(1, dt / (SLIDE_SOFT / 2));
      const kd = Math.min(1, dt / (SLIDE_SOFT_OFF / 2));
      this.soA += (soT - this.soA) * (soT > this.soA ? ku : kd);
      this.soB += (this.soA - this.soB) * (this.soA > this.soB ? ku : kd);
      // off the brakes the push lets go more gently still: the slide comes
      // out of the corner, it does not snap shut
      const kb = Math.min(1, dt / (SLIDE_SOFT_BRK_OFF / 2));
      this.soC += (soBr - this.soC) * (soBr > this.soC ? ku : kb);
      this.soD += (this.soC - this.soD) * (this.soC > this.soD ? ku : kb);
      stepOut = this.soB + this.soD;
    }
    omega += turnSign *
            stepOut * as.slide * smoothstep(5, 12, vf) - restore * this.slipAngle * smoothstep(3, 8, vf) * yawShare;
    // ... and once nothing drives the slide any more (the throttle eased, the
    // bike stood up) the rear tyre bites and swings the tail back in line
    // behind the front, which has been pointing down the road on opposite
    // lock all along: the bike carries on the way it was travelling instead
    // of shooting off where its nose pointed
    if (as.id !== 'ai') {
      // only a slide that came from the throttle: a slide on the brakes
      // (backing it in) is held by its own rules and left alone
      const braking = this.slideHold || this.brake > 0.05 ||
          (this.rearBrake || 0) > 0.05 || (this.rearLock || 0) > 0.05;
      // a throttle slide, until it is over
      if (braking || Math.abs(this.slipAngle) < 0.04) {
        this.thrSlide = false;
      } else if (this.throttle > 0.6 && Math.abs(this.slipAngle) > 0.07) {
        this.thrSlide = true;
      }
      const thrSlide = this.thrSlide && !braking;
      // the rider's doing: throttle eased, or the bars let go of the corner
      // (key released, stick centred)
      const eased = thrSlide ?
          Math.max(
              1 - smoothstep(0.5, 0.85, this.throttle),
              1 - smoothstep(0.15, 0.5, Math.abs(inp.steer || 0))) :
          0;
      // it comes in over a good half second, not at once
      this.realK = approach(this.realK || 0, eased, 2.5, 6, dt);
      // only a real slide, not the few degrees of a tyre at work
      omega -= SLIDE_REALIGN * this.realK *
          smoothstep(0.07, 0.16, Math.abs(this.slipAngle)) * this.slipAngle *
          smoothstep(3, 8, vf);
    }
    // falling in deeper while the rear is gone does not turn the bike
    // tighter: the tyres are past turning it at all (saved, the limit opens
    // up again over a moment rather than at once)
    if (this.rutT > 0 && this.rutOm0 != null) {
      this.omCap = this.rutOm0 * 1.1;
    } else if (this.omCap != null) {
      this.omCap += OM_CAP_OFF * dt;
      if (this.omCap > 6) this.omCap = null;
    }
    if (this.omCap != null && Math.abs(omega) > this.omCap) {
      omega = Math.sign(omega) * this.omCap;
    }
    // the rear letting go (see the limit, below). The snap is a swell, not a
    // step: it rises and dies away.
    if (this.rutKickT > 0) {
      const u = 1 - this.rutKickT / RUT_KICK_T;
      omega += this.rutSign * RUT_KICK * Math.PI / (2 * RUT_KICK_T) *
          Math.sin(Math.PI * u);
      this.rutKickT -= dt;
    }
    // unsaved, the rear swings further out: up to a slide of about 40
    // degrees, not round into a spin
    const growT = this.rutT > 0 && this.rutW0 ?
        RUT_GROW_YAW * smoothstep(0, 0.6, 1 - this.rutT / this.rutW0) *
            (1 - smoothstep(0.6, 0.78, Math.abs(this.slipAngle))) :
        0;
    // saved, it dies away rather than stopping dead
    this.rutYaw = approach(this.rutYaw || 0, growT, 9, RUT_YAW_OFF, dt);
    // ... and the rear comes further round with it
    if (this.rutYaw > 0.001) omega += (this.rutSign || 1) * this.rutYaw;
    // keyboard steer assist on the brakes: the rider holds a backing-in
    // slide at around 15-20 degrees - it neither dies straight away nor
    // keeps swinging round until it throws him off
    const holdS = kbA && vf > 8 && (this.brake > 0.3 || this.rearBrake > 0.3) &&
        this.throttle < 0.3;
    this.slideHold = holdS;
    // (it takes hold and lets go over a moment - when the brake comes off or
    // the speed runs out - instead of switching)
    this.holdW = approach(
        this.holdW || 0, holdS ? smoothstep(8, 10.5, vf) : 0, 6, 4, dt);
    // he takes the slide over gently, from about 1 degree
    if (this.holdW > 0.001 && Math.abs(this.slipAngle) > 0.02) {
      const s0 = Math.abs(this.slipAngle);
      omega += this.holdW * Math.sign(this.slipAngle) * (bi.hold - s0) *
          lerp(1.6, 7, smoothstep(bi.hold - 0.06, bi.hold + 0.06, s0)) *
          smoothstep(0.02, 0.09, s0);
    }
    // Off: past ~30 degrees the rider fights a slide that keeps opening
    // (counter-steer, off the brake) - it can still go, but it takes a lot
    // more than a moment too long on the lever
    if (as.saSoft && Math.abs(this.slipAngle) > as.saSoft) {
      omega -= Math.sign(this.slipAngle) *
          (Math.abs(this.slipAngle) - as.saSoft) * 9;
    }
    if (as.saMax && Math.abs(this.slipAngle) > as.saMax * 0.8) {
      omega -= Math.sign(this.slipAngle) *
          (Math.abs(this.slipAngle) - as.saMax * 0.8) * 22;
    }

    // ---- the rear's own life (player only, not the AI): at the grip limit
    // on the throttle it smears and rocks, and when it goes light under hard
    // braking it wanders (drawn in js/models.js) - a small, slow, damped
    // swing of the heading (1-3 degrees, under 1 Hz) driven by an irregular
    // but fixed pattern, so replays and ghosts stay exact. It never throws
    // the rider off by itself. Changing down hard on the brakes kicks it once
    // (the rear hops: stamping), and a power wheelie landing at speed shakes
    // the bars.
    if (as.id !== 'ai') {
      this.wobT += dt;
      // slow, around the swing's own beat
      const nz = Math.sin(this.wobT * WOB_HZ * 6.0) +
          0.5 * Math.sin(this.wobT * WOB_HZ * 3.7 + 1.3) +
          0.35 * Math.sin(this.wobT * WOB_HZ * 8.9 + 2.1);
      const atLimit = this.throttle > 0.4 && !rearUp ?
          smoothstep(0.98, 1.3, uRear) * smoothstep(0.4, 0.8, this.throttle) *
              spare * calm :
          0;
      // the rear going light on the brakes, and the hop of a hard downshift,
      // are drawn by syncBike (js/models.js): there only the rear swings,
      // round the front tyre, which keeps its line. Not here: turning the
      // whole bike swings it round its middle and snakes its line and the
      // camera with it.
      const amp = WOB[0] * atLimit;
      // the hop leaves its dash of rubber
      if (f.shift === -1 && this.throttle < 0.15 && aBrkF > 0.3 * Gr &&
          vf > 10 && !rearUp) {
        this.stempT = 0.18;
      }
      const w = WOB_HZ * 2 * Math.PI;
      this.wobV +=
          (w * w * (amp * nz * 0.5 - this.wob) - 2 * WOB_DAMP * w * this.wobV) *
          dt;
      this.wob += this.wobV * dt;
      omega += this.wobV;
      if (this.headShake > 0.03) {
        this.leanVel +=
            Math.sin(this.wobT * 50) * this.headShake * HEAD_SHAKE_LEAN * dt;
      }
    }
    if (this.stempT > 0) this.stempT -= dt;

    // ---- integrate
    const tau = 0.075;
    const aT = clamp(-vl / tau, -capY, capY);
    // sitting up (weight back) catches the wind: an air brake under braking,
    // a small penalty otherwise; tucked in (forward) on a straight cuts drag
    const tuckK = 1 - 0.1 * fwd * (1 - Math.min(1, Math.abs(this.steer) * 2));
    const sitK = 1 + back * (this.brake > 0.1 ? 0.7 : 0.18);
    const drag = this.kDrag * vf * Math.abs(vf) * tuckK * sitK +
        (vf > 0.3 ? 0.25 + sd.drag + sd.dragV * vf : 0) +
        Math.abs(aT) * 0.012 * Math.min(1, Math.abs(this.slipAngle) * 6);
    this.slope = t.gr ?
        t.gr[this.idx] * (fxv * t.tx[this.idx] + fzv * t.tz[this.idx]) :
        0;
    // braking upright, both wheels on the road (not in a wheelie or a
    // stoppie), bites harder (UPRIGHT_BRAKE): what braking straight gives at
    // this lean
    const straightK = 1 +
        UPRIGHT_BRAKE * (1 - smoothstep(0.15, 0.4, Math.abs(this.lean))) *
            (1 - smoothstep(0.005, 0.03, Math.abs(this.pitch)));
    // braking with the rear stepping out: what slows the bike along its path
    // is the brakes (along the bike) and the sliding tyre's sideways force
    // together; the brakes give just so much that the two make straight
    // braking less SLIDE_LOSS by the slide angle - a little at a slightly
    // smearing rear, more the further it stands across (a rear right across
    // only scrubs)
    const saA = Math.abs(this.slipAngle);
    const vAll = Math.hypot(vf, vl);
    const cosA = vAll > 1 ? Math.abs(vf) / vAll : 1;
    const scrub = vAll > 1 ? Math.max(0, -aT * vl / vAll) : 0;
    const brkRef = aBrk * straightK;
    let brkK = straightK;
    if (aBrk > 0.4 && saA > 0.009) {
      const loss = SLIDE_LOSS[0] * smoothstep(0.5 * DEG, 5 * DEG, saA) +
          (SLIDE_LOSS[1] - SLIDE_LOSS[0]) * smoothstep(5 * DEG, 20 * DEG, saA);
      brkK = clamp(
          ((1 - loss) * brkRef - scrub) / (aBrk * Math.max(0.3, cosA)), 0,
          straightK);
    }
    // (for the checks: tools/phys/slidebrake.check.js)
    this.brkRef = brkRef;
    this.brkAlong = aBrk * brkK * cosA + scrub;
    const aLong = aDrive - aBrk * brkK - drag - G * this.slope;
    this.vx += (fxv * aLong + rx * aT) * dt;
    this.vz += (fzv * aLong + rz * aT) * dt;
    this.yaw += omega * dt;
    this.omega = omega;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    vf = this.vx * fxv + this.vz * fzv;
    vl = this.vx * rx + this.vz * rz;
    if (vf < 0 && this.throttle < 0.05) {
      this.vx -= fxv * vf;
      this.vz -= fzv * vf;
      vf = 0;
    }
    this.vf = vf;
    this.vl = vl;
    this.speed = Math.hypot(this.vx, this.vz);
    this.aLong = aLong;
    this.aLat = aT;
    this.slipAngle = vf > 2 ? Math.atan2(-vl, vf) : 0;

    // ---- pitch: wheelie about the rear contact, stoppie about the front.
    // One state at a time, so a stoppie that rebounds lands on the rear wheel
    // instead of snapping back, and a stoppie past the tipping point goes
    // over.
    // wRel: the throttle shut below the tipping point (WHEELIE_RELEASE)
    const wRel = this.pitch > 0 ?
        WHEELIE_RELEASE * G * (1 - smoothstep(0, 0.25, this.throttle)) *
            smoothstep(0.05, 0.35, bEff / hEff) :
        0;
    // the brakes pull the nose down as well (RB_WHEELIE, FB_WHEELIE)
    const J = 0.95;
    const aNet = (rearUp ? 0 : Math.min(aDemP, Gr * KxR)) - aBrk -
        (this.pitch > 0 ? dab + wcPull + wRel +
                 (this.rearBrake * RB_WHEELIE + this.brake * FB_WHEELIE) * G :
                          0);
    const qB = (pq) => {
      const cq = Math.cos(pq);
      const sq = Math.sin(pq);
      const bf = (spec.wheelbase - cgB) * cq - spec.cgH * sq;
      const hf = spec.cgH * cq + (spec.wheelbase - cgB) * sq;
      return [bf, hf];
    };
    if (this.pitch > 0 ||
        (this.pitch === 0 && (aNet > aBal || this.pitchVel > 0))) {
      this.pitchVel +=
          ((aNet - aBal) * hEff / (J * WHEELIE_J) -
           (this.pitchVel > 0 ? WHEELIE_DAMP_UP : WHEELIE_DAMP_DOWN) *
               this.pitchVel) *
          dt;
      this.pitch += this.pitchVel * dt;
      if (this.pitch <= 0) {
        f.landing = clamp(-this.pitchVel / 2.2, 0, 1);
        this.landF = -this.pitchVel * spec.wheelbase;
        if (vf > 14) {
          this.headShake = Math.max(
              this.headShake || 0,
              f.landing * 0.9 * smoothstep(14, 40, vf) *
                  (1 - 0.5 * (spec.steerDamp || 0)));
        }
        this.pitch = 0;
        this.pitchVel = 0;
      }
    } else {
      const [bf, hf] = qB(q);
      const aStop = G * bf / hf;
      if (this.pitch < 0 || -aNet > aStop) {
        // nose-down torque from the braking, restoring torque from gravity
        // (it reverses past the tipping point). The lever let go: he sits
        // back and it drops, the faster the higher it was.
        const rel = STOPPIE_RELEASE * G * (1 - this.brake) * q;
        this.pitchVel -= ((-aNet - aStop - rel) * hf / (J * STOPPIE_J) +
                          STOPPIE_DAMP * this.pitchVel) *
            dt;
        this.pitch += this.pitchVel * dt;
        if (this.pitch >= 0) {
          f.landing = clamp(this.pitchVel / 3, 0, 0.6);
          this.landR = this.pitchVel * spec.wheelbase;
          this.pitch = 0;
          this.pitchVel = 0;
        }
        if (this.pitch < -1.0) return this.crash('stoppie');
      }
    }
    // a steering damper (spec.steerDamp) halves the shake and calms it twice
    // as fast
    if (this.headShake) {
      this.headShake =
          Math.max(0, this.headShake - dt * 1.4 * (1 + (spec.steerDamp || 0)));
    }
    if (this.pitch > 0.03) {
      this.wheelieAir += dt;
      this.wheelieT += dt;
    } else {
      this.wheelieAir = 0;
      this.wheelieT = 0;
    }
    if (this.pitch > LOOP_PITCH) return this.crash('loop');

    // ---- rpm for display + sound
    const nShow = Math.max(nEff, spec.idle / spec.redline) *
        (1 + this.spin * 0.22) * (rearUp ? 1.15 : 1);
    let rpmT = Math.min(nShow, 1.03) * spec.redline;
    if (this.limiter) {
      rpmT = spec.redline * (0.985 + 0.02 * Math.sin(this.time * 70));
    }
    this.rpm = damp(this.rpm, rpmT, this.shiftT > 0 ? 30 : 22, dt);
    if (this.thrHist > 0.75 && this.throttle < 0.12 && n > 0.62) {
      f.backfire = clamp(n, 0, 1);
    }
    this.thrPrev2 = this.thrHist;
    this.thrHist = damp(this.thrHist, this.throttle, 9, dt);

    // ---- slide limits
    const sa = Math.abs(this.slipAngle);
    // (the AI keeps the instant limits: it never rides at them on purpose)
    const graceOn = as.id !== 'ai';
    // edge: over one of the instant limits this step; gPre: the gauge below
    // the line
    let edge = false;
    let gPre = GAUGE_UTIL * clamp(this.util, 0, 1);
    // (while a slip is under way its window decides: the slide grows on
    // purpose there; just saved, it gets the moment to close up)
    {
      const lim1 = (this.slideHold ? 0.9 : kbPro ? 0.74 : 0.62) * cX;
      const on1 = vf > 7 && !(this.rutT > 0) && !(this.riskGrace > 0);
      if (on1) {
        gPre = Math.max(gPre, sa / lim1);
        if (sa > lim1) {
          if (!graceOn) return this.crash('lowside');
          edge = true;
        }
      }
    }
    // too much throttle for too long: a big slide held open on the throttle
    // in a lean runs out of rear tyre and the bike goes down. The time counts
    // faster the bigger the slide, and runs back off the throttle or once
    // the slide is small again.
    const overS = !(as.leanLimit) && as.id !== 'ai' && this.throttle > 0.6 &&
            Math.abs(this.lean) > 0.5 && vf > 6 ?
        (sa - THR_OVER[0] * cX) / (0.12 * cX) :
        -1;
    this.overT = Math.max(
        0, (this.overT || 0) + (overS > 0 ? dt * (0.6 + overS) : -2 * dt));
    this.overWarn = clamp(this.overT / (THR_OVER[1] * cX), 0, 1);
    const risk = as.id === 'ai' ? 0 : RISK[as.id] || 0;
    // (with RISK this is where the rear lets go instead: below)
    if (!risk && this.overT > THR_OVER[1] * cX) return this.crash('lowside');
    // ---- the limit, with warning (RISK)
    // how far open the throttle was a moment ago
    this.thrPk = Math.max(this.throttle, (this.thrPk || 0) - dt / 0.6);
    this.riskWarn = 0;
    this.riskWarnRear = 0;
    // (a slip under way runs its course even if the slide has scrubbed the
    // speed off)
    if (risk > 0 && (vf > 8 || this.rutT > 0)) {
      const leanA = Math.abs(this.lean);
      // grass and gravel: there is nothing to catch a slide with - leaned
      // over, once the bike starts to slide it goes down at once
      if (this.surf === SURF.GRASS || this.surf === SURF.GRAVEL) {
        gPre = Math.max(
            gPre,
            Math.min(leanA / SOFT_LEAN, Math.abs(this.slipAngle) / SOFT_SLIDE));
        if (leanA > SOFT_LEAN && Math.abs(this.slipAngle) > SOFT_SLIDE) {
          edge = true;
        }
      }
      // rear, on the throttle: worked past its grip it builds up (the howl
      // rises), then lets go. Only the rider saves it (throttle rolled off,
      // bike stood up): the tyre easing off by itself does not.
      if (this.rutT > 0) {
        this.rutT -= dt;
        this.riskWarn = 1;
        // saved by the throttle rolled off, or by the bike really out of the
        // lean (half of it gone): not by a steering input - the corner ending
        // moves the bars anyway - and not by the few degrees a slide stands
        // the bike up by itself
        const byThr = this.throttle < this.rutThr0 - RUT_SAVE;
        const byUp = leanA < this.rutLean0 * RUT_UP;
        // saved
        if (byThr || byUp) {
          this.rutT = 0;
          this.rutA = 0;
          this.overT = 0;
          this.rutCool = 0.8;
          this.riskGrace = RISK_GRACE;
          if (AX.onRisk && this.isPlayer) {
            AX.onRisk('save', this, byThr ? 'throttle' : 'upright');
          }
        } else if (this.rutT <= 0) {
          if (AX.onRisk && this.isPlayer) AX.onRisk('down', this);
          return this.crash('lowside');
        }
      } else {
        if (this.rutCool > 0) this.rutCool -= dt;
        const over = this.throttle > 0.4 && leanA > 0.45 && !rearUp ?
            this.util - RUT_U :
            -1;
        this.rutA = Math.max(0, this.rutA + (over > 0 ? over : -0.3) * dt);
        const overLim = RUT_OVER * THR_OVER[1] * cX / risk;
        // fast, in a tall gear, the engine has far less to give at the wheel:
        // there is more room before the rear lets go
        const rutLim = RUT_A *
            (1 + RUT_FAST * smoothstep(RUT_FAST_V[0], RUT_FAST_V[1], vf)) /
            risk;
        this.riskWarn = this.riskWarnRear =
            Math.min(1, Math.max(this.rutA / rutLim, this.overT / overLim));
        if ((this.rutA > rutLim || this.overT > overLim) && this.rutCool <= 0) {
          this.rutT = this.rutW0 = RUT_WIN / risk;
          this.rutOm0 = Math.abs(this.omega);
          this.rutThr0 = this.throttle;
          this.rutLean0 = leanA;
          if (AX.onRisk && this.isPlayer) AX.onRisk('slip', this);
          this.rutKickT = RUT_KICK_T;
          this.rutSign = turnSign || Math.sign(this.slipAngle) || 1;
          f.slip = 1;
        }
      }
      // front: pushing wide on the brakes leaned over it slips and twitches,
      // then folds - unless the brake comes off or the bike stands up.
      // Leaned over past what the front holds without the brakes it only
      // runs wide: on the keys that is just the key held. With the rear out
      // in a slide on the brakes it is the slide that turns the bike, not the
      // front.
      if ((f.frontSkid || 0) > FR_PUSH && aBrkF > 0.4 && leanA > 0.35 &&
          sa < 0.1 && !frontUp && !(as.cornerAbs)) {
        this.frT += dt;
        this.riskWarn =
            Math.max(this.riskWarn, Math.min(1, this.frT / FR_SLIP));
        if (this.frT > FR_SLIP && this.frT - dt <= FR_SLIP) {
          this.leanVel += Math.sign(this.lean) * 0.5;
          f.slip = Math.max(f.slip, 0.8);
        }
        if (this.frT > FR_DOWN / risk) return this.crash('lowside');
      } else {
        this.frT = Math.max(0, this.frT - 3 * dt);
      }
      // the save: knee and elbow down while the front slips, eased off after
      this.saveK =
          approach(this.saveK || 0, this.frT > FR_SLIP ? 1 : 0, 6, 2.5, dt);
      // throttle snapped shut leaned over in a slide: the rear bites at once.
      // Not while a slip is under way or just saved - letting go of the
      // throttle is the rescue there (RISK_GRACE); otherwise it would kick
      // the bike and shake the bars and the camera in the same moment.
      if (this.riskGrace > 0) this.riskGrace -= dt;
      if (vf > 14 && leanA > 0.5 && this.thrPk > 0.6 && this.throttle < 0.1 &&
          !this.hsDone) {
        this.hsDone = true;
        if (!(this.riskGrace > 0) && !(this.rutT > 0)) {
          if (sa > HS[1] / risk) return this.crash('highside');
          // the jolt: the bike stands up by this much lean rate, as a swell
          // over HS_KICK_T (see the lean) - no head shake, that is the
          // front's tank-slapper
          if (sa > HS[0] / risk) {
            const k = (sa - HS[0] / risk) / ((HS[1] - HS[0]) / risk);
            this.hsKickT = HS_KICK_T;
            this.hsKickA = Math.sign(this.lean) * (1.2 + 2 * k);
            f.slip = 1;
          }
        }
      }
      if (this.throttle > 0.3) this.hsDone = false;
    }
    // highside: a big slide and the throttle snapped shut, the rear finds
    // grip all at once
    if (!risk && as.highside && vf > 14 && sa > (kbPro ? 0.38 : 0.3) * cX &&
        Math.abs(this.lean) > 0.35 && this.thrPrev2 > 0.6 &&
        this.throttle < 0.1) {
      return this.crash('highside');
    }
    if (!(as.leanLimit) && !(risk && (this.rutT > 0 || this.riskGrace > 0)) &&
        vf > 8) {
      const lr = Math.abs(Math.tan(this.lean)) * G /
          (GrL *
           (this.slideHold ? 1.45 :
                kbPro      ? 1.3 :
                             1.18) *
           (1 + (cX - 1) * 0.6));
      const sr = sa /
          ((this.slideHold ? 0.4 :
                kbPro      ? (as.tc > 0 && !(as.tcSlide) ? 0.28 : 0.45) :
                             0.2) *
           cX);
      gPre = Math.max(gPre, Math.min(lr, sr));
      if (lr > 1 && sr > 1) {
        if (!graceOn) return this.crash('lowside');
        edge = true;
      }
    }
    // the instant limits: EDGE_GRACE seconds over the line to catch it, then
    // down. Back under, the time runs back off (twice as fast)
    this.edgeT =
        edge ? (this.edgeT || 0) + dt : Math.max(0, (this.edgeT || 0) - 2 * dt);
    if (this.edgeT >= EDGE_GRACE) {
      if (AX.onRisk && this.isPlayer) {
        AX.onRisk(
            'down', this,
            this.surf === SURF.GRASS || this.surf === SURF.GRAVEL ? 'grass' :
                                                                    'edge');
      }
      return this.crash('lowside');
    }
    // ---- the gauge: whichever way is closest to the ground
    {
      let g = Math.min(1, gPre);
      if (risk > 0) {
        if (this.rutT > 0 && this.rutW0) {
          g = Math.max(g, 1 + (1 - this.rutT / this.rutW0));
        } else {
          g = Math.max(g, Math.min(1, this.riskWarnRear || 0));
        }
        const frDown = FR_DOWN / risk;
        if (this.frT > 0) {
          g = Math.max(
              g,
              this.frT <= FR_SLIP ?
                  this.frT / FR_SLIP :
                  1 + Math.min(1, (this.frT - FR_SLIP) / (frDown - FR_SLIP)));
        }
      }
      if (this.tuckT > 0 && this.tuckLim) {
        g = Math.max(g, 1 + Math.min(1, this.tuckT / this.tuckLim));
      }
      if (this.edgeT > 0) {
        g = Math.max(
            g,
            edge ? 1 + Math.min(1, this.edgeT / EDGE_GRACE) :
                   Math.min(1, gPre));
      }
      this.tyreG = g;
    }
    // (keys without TC: a throttle slide goes down by the time it is held)

    // ---- marks, squeal: only real wheelspin, a sliding rear or a locked
    // tyre leave rubber
    // the brakes, not engine braking on its own (that leaves a line only once
    // it locks the rear: rearLock)
    const braked = aBrkF > 0.4 || this.rearBrake > 0.1;
    const brakeSkid = braked ? clamp((sa - 0.05) * 6, 0, 1) : 0;
    f.rearSkid = rearUp ? 0 :
                          clamp(
                              Math.max(
                                  this.spin, brakeSkid, this.rearLock,
                                  sa * 4.5 - 0.2, this.stempT > 0 ? 0.6 : 0),
                              0, 1) *
            (vf > 3 ? 1 : this.spin);
    // Black lines from the rear tyre: when it spins, locks or is braked
    // sideways, and when it slides. Rolling through a corner off the throttle
    // the rear already runs a few degrees out of line without working hard -
    // that leaves no line; only a real slide does.
    const loaded = this.throttle > 0.25 || braked || this.rearLock > 0.05;
    const markT = rearUp ?
        0 :
        clamp(
            Math.max(
                this.spin * 1.3, (sa - (loaded ? 0.07 : MARK_COAST)) * 7,
                this.rearLock * 1.3, brakeSkid, this.stempT > 0 ? 0.7 : 0),
            0, 1);
    this.mark = damp(this.mark, markT, markT > this.mark ? 30 : 8, dt);
    if (frontUp) f.frontSkid = 0;
    // the tyre howls louder the closer a held throttle slide gets to the
    // lowside
    f.squeal = clamp(
                   Math.max(
                       f.rearSkid * 0.8, f.frontSkid, (this.util - 0.97) * 3,
                       this.overWarn > 0.05 ? 0.5 + 0.5 * this.overWarn : 0,
                       this.riskWarn > 0.3 ? 0.4 + 0.6 * this.riskWarn : 0),
                   0, 1) *
        (this.surf <= SURF.KERB || this.surf === SURF.RUNOFF ? 1 : 0);

    // ---- barriers (where the bike is now, after this step's move - not
    // where the step began)
    this.d = t.lateral(this.idx, this.x, this.z);
    const side = this.d < 0 ? 0 : 1;
    const sg = side ? 1 : -1;
    // the bike is ~0.6 m wide at the bars; leaned towards the barrier the
    // rider reaches further out (shoulder, helmet): positive lean turns the
    // bike towards +n, the side with d > 0, so a lean with the barrier's
    // sign brings the body to it
    const inLean =
        this.lean * sg > 0 ? Math.sin(Math.min(Math.abs(this.lean), 1.2)) : 0;
    // wall: the barriers, and the bales across a partner circuit's road
    const lim =
        (t.wall || t.bar)[side][this.idx] - Math.max(0.6, 0.25 + 1.2 * inLean);
    // a real road where nothing stands (edge type 6): the verge is ridden up
    // to its end (the tree line, a drop, water); past it the bike is down -
    // no wall to bounce it back. Rail, bales, wall, rock, bank and house stop
    // it as a barrier does below.
    if (t.real && t.barType[side][this.idx] === 6) {
      if (Math.abs(this.d) > t.verge[side][this.idx]) {
        return this.crash('offroad');
      }
    } else if (Math.abs(this.d) > lim) {
      const nx = t.nx[this.idx] * sg;
      const nz = t.nz[this.idx] * sg;
      const pen = Math.abs(this.d) - lim;
      this.x -= nx * pen;
      this.z -= nz * pen;
      const vn = this.vx * nx + this.vz * nz;
      if (vn > 0) {
        const soft = t.barType[side][this.idx] === 1 ? 1.25 : 1;
        if (vn > 5.2 * soft) {
          f.wallHit = clamp(vn / 12, 0.3, 1);
          this.vx -= nx * vn * 1.3;
          this.vz -= nz * vn * 1.3;
          this.vx *= 0.55;
          this.vz *= 0.55;
          return this.crash('wall');
        }
        this.vx -= nx * vn * 1.25;
        this.vz -= nz * vn * 1.25;
        const loss = 1 - clamp(vn / 9, 0.02, 0.4);
        this.vx *= loss;
        this.vz *= loss;
        f.wallHit = clamp(vn / 12, 0.05, 1);
        f.scrape = 1;
        // straighten along the barrier
        const ty = t.yaw[this.idx];
        this.yaw += AX.wrapAngle(ty - this.yaw) * 0.25;
        this.lean *= 0.7;
      }
    }
    this._endOfRoad();
    // (a real road: the ground under the bike, on the verge too - the same
    // surface the wheels ride in _suspension)
    this.y = t.real ? t.roadY(this.x, this.z, this.idx) :
                      t.heightAt(this.idx, t.along(this.idx, this.x, this.z));
    this._suspension(dt);
    this._progress();
  }
  /**
   * Suspension: each end of the bike rides on its own spring and damper over
   * the road under its wheel. Braking and drive move load from one end to
   * the other, a corner presses both in (g / cos lean), rises and dips under
   * the wheels press them in and let them out, a wheelie or stoppie landing
   * punches the end in. Over a crest taken fast enough a wheel - or both -
   * leaves the road for a moment.
   *
   * The model shows the travel (suspF / suspR: how far each end is in; below
   * 0 the wheel is that far off the road). Which wheel is off the road and
   * what the tyres feel of rises and dips (gLoad, 1 on a flat road) go into
   * the next step. That last part comes from the road alone, so on a flat
   * road nothing in the handling changes.
   * @param {number} dt Physics step [s].
   * @private
   */
  _suspension(dt) {
    const t = this.track;
    const spec = this.spec;
    const S = spec.susp || SUSP;
    const wb = spec.wheelbase;
    const hw = wb / 2;
    const f = this.fx;
    const cx = Math.cos(this.yaw) * hw;
    const cz = Math.sin(this.yaw) * hw;
    const onRoad = t.py && t.roadY;
    const yF = onRoad ? t.roadY(this.x + cx, this.z + cz, this.idx) : 0;
    const yR = onRoad ? t.roadY(this.x - cx, this.z - cz, this.idx) : 0;
    // put down (start, restart): sitting at rest on the road, rising and
    // falling with it as fast as it does
    if (!this.sus) {
      const ax = this.vx * dt;
      const az = this.vz * dt;
      const vF = onRoad ?
          (t.roadY(this.x + cx + ax, this.z + cz + az, this.idx) - yF) / dt :
          0;
      const vR = onRoad ?
          (t.roadY(this.x - cx + ax, this.z - cz + az, this.idx) - yR) / dt :
          0;
      this.sus = [0, 1].map((e) => {
        const y0 = e ? yR - vR * dt : yF - vF * dt;
        const v0 = e ? vR : vF;
        return {
          yb: y0,
          vb: v0,
          yr: y0,
          yb2: y0,
          vb2: v0,
          n2: G,
          comp: S.sag[e],
          air: false,
        };
      });
    }
    const both = this.airF && this.airR;
    const c = both ?
        1 :
        Math.min(2, 1 / Math.cos(Math.min(1.2, Math.abs(this.lean))));
    // aT: what the tyres push and brake with
    const cgB = clamp(spec.cgB + 0.16 * this.fb, 0.3 * wb, 0.7 * wb);
    const aT = both ? 0 : this.aLong + G * this.slope;
    const L = [
      Math.max(0, c - aT * spec.cgH / (G * cgB)),
      Math.max(
          0,
          c +
              aT * spec.cgH / (G * (wb - cgB)) *
                  (aT > 0 ? 1 - SUSP_ANTISQUAT : 1)),
    ];
    const up = [this.pitch > 0.004, this.pitch < -0.004];
    const land = [this.landF, this.landR];
    this.landF = this.landR = 0;
    const prevVf = this.susVf != null ? this.susVf : this.sus.vf;
    const dvf = prevVf == null ? 0 : this.vf - prevVf;
    this.susVf = this.sus.vf = this.vf;
    for (let e = 0; e < 2; e++) {
      const q = this.sus[e];
      const sag = S.sag[e];
      const W = 2 * Math.PI * S.hz[e];
      const W2 = W * W;
      const C = 2 * S.zeta[e] * W;
      const pre = G - W2 * sag;
      const top = S.travel[e];
      const yr = e ? yR : yF;
      const vr = (yr - q.yr) / dt;
      q.yr = yr;
      // put down somewhere new
      if (!(Math.abs(vr) < 25)) {
        q.yb = q.yb2 = yr;
        q.vb = q.vb2 = 0;
        q.n2 = G;
        q.comp = sag;
        q.air = false;
        continue;
      }
      // what the tyre feels: the road alone, on a plain spring about where
      // the bike sits at rest (speeding up or slowing down on a slope - a
      // wall too - carries the bike up or down the hill with the road: no
      // load on the tyres)
      const alongV = vr / Math.max(this.vf, 3) * dvf;
      const n2 = G + W2 * (yr - q.yb2) + C * (vr - q.vb2);
      q.vb2 += (n2 - G) * dt + alongV;
      q.yb2 += q.vb2 * dt;
      q.n2 = n2;
      // what you see: preload, travel, load from braking, drive and the
      // corner. This wheel up in a wheelie / stoppie: the end hangs right
      // out.
      if (up[e]) {
        q.yb = yr + sag;
        q.vb = vr;
        q.comp = 0;
        q.air = false;
        continue;
      }
      if (land[e] > 0) q.vb -= land[e];
      let comp = sag + yr - q.yb;
      let n = 0;
      if (comp > 0) {
        n = Math.max(
            0,
            (pre + W2 * comp) * smoothstep(0, 0.008, comp) + C * (vr - q.vb));
        // the last two centimetres stiffen up hard
        const b = comp - (top - 0.02);
        if (b > 0) n += W2 * 25 * b;
      }
      // off the road the other wheel's support swings it back down
      q.vb += (n - G * (comp > 0 ? L[e] : Math.max(L[e], 0.5))) * dt + alongV;
      q.yb += q.vb * dt;
      comp = sag + yr - q.yb;
      // bottomed out: a thump
      if (comp > top) {
        const hit = vr - q.vb;
        q.yb = yr + sag - top;
        q.vb = vr;
        comp = top;
        if (hit > 0.8) {
          f.landing = Math.max(f.landing, clamp((hit - 0.8) / 2, 0, 0.7));
        }
      }
      // the wheel leaves the road only where the road drops away from under
      // it (over a crest, off the top of a swell) faster than the end can
      // follow: what is left of its load (L) plus what the road takes off it
      // goes to nothing. A front unloaded by the drive hops off a swell that
      // a front under braking rolls over. Unloaded by the brakes or the drive
      // alone, on a flat road, the end just tops out - lifting a wheel that
      // way is the pitch's job (wheelie, stoppie).
      if (comp < 0 && !q.air &&
          !(L[e] > 0.2 && n2 < 0.9 * G && G * L[e] + n2 - G < 0.1 * G)) {
        q.yb = yr + sag;
        q.vb = Math.min(q.vb, vr);
        comp = 0;
      }
      const was = q.air;
      q.air = comp < -0.002;
      if (was && !q.air) {
        f.landing = Math.max(f.landing, clamp((vr - q.vb) / 2.5, 0, 1));
      }
      q.comp = comp;
    }
    // the handling notices a wheel a centimetre off the road
    this.suspF = this.sus[0].comp;
    this.suspR = this.sus[1].comp;
    this.airF = this.suspF < -0.01;
    this.airR = this.suspR < -0.01;
    // the load on each tyre against standing still, from the corner, braking,
    // drive and the road: for the marks it leaves (game.js)
    const lr = Math.max(0, c + aT * spec.cgH / (G * (wb - cgB))) * this.gLoad;
    const lf = L[0] * this.gLoad;
    this.loadR = damp(this.loadR || 1, lr, 10, dt);
    this.loadF = damp(this.loadF || 1, lf, 10, dt);
    const fF = spec.cgB / wb;
    this.gLoad =
        clamp((fF * this.sus[0].n2 + (1 - fF) * this.sus[1].n2) / G, 0, 2);
  }
  // An open (point-to-point) road: holds the bike at either end of it and
  // bounces it back.
  _endOfRoad() {
    const t = this.track;
    if (!t.open) return;
    const a = t.along(this.idx, this.x, this.z);
    for (const [i, sg] of [[t.n - 1, 1], [0, -1]]) {
      if (this.idx !== i || a * sg <= 0) continue;
      this.x -= t.tx[i] * a;
      this.z -= t.tz[i] * a;
      const vt = this.vx * t.tx[i] + this.vz * t.tz[i];
      if (vt * sg > 0) {
        this.vx -= t.tx[i] * vt * 1.4;
        this.vz -= t.tz[i] * vt * 1.4;
        this.fx.wallHit = Math.min(1, Math.abs(vt) / 12);
      }
    }
  }

  // One step while crashed: the bike and the rider (rd) slide out and stop;
  // respawn once both are below 1.2 m/s (1.5 s at the earliest), or after
  // 4.2 s at the latest.
  _stepCrash(dt) {
    const t = this.track;
    const f = this.fx;
    this.crashT += dt;
    this.idx = t.nearest(this.x, this.z, this.idx);
    this.d = t.lateral(this.idx, this.x, this.z);
    this.surf = t.surfaceAt(this.idx, this.d);
    const dec = this.surf === SURF.GRAVEL ? 15 :
        this.surf === SURF.GRASS          ? 8 :
                                            7.2;
    let sp = Math.hypot(this.vx, this.vz);
    if (sp > 0.01) {
      const ns = Math.max(0, sp - dec * dt);
      this.vx *= ns / sp;
      this.vz *= ns / sp;
      sp = ns;
    }
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.yaw += this.crashYawV * dt * clamp(sp / 8, 0, 1);
    if (this.riderOn) {
      // falling over: slow at first, then faster (gravity has more and more
      // of a lever); the rear swings on round
      const k = clamp(this.crashT / this.lsT, 0, 1);
      this.lean = this.lean0 +
          (this.crashSide * (this.lsLean || LOWSIDE_LEAN) - this.lean0) *
              (0.35 * k + 0.65 * k * k);
      this.crashYawV =
          damp(this.crashYawV, this.crashSide * LOWSIDE_YAW * 0.6, 3, dt);
      if (k >= 1) {
        this.riderOn = false;
        this._release('lowside');
      }
    } else {
      // lying on its side the bike slows its turning
      this.lean = damp(this.lean, this.crashSide * 1.42, 12, dt);
      if (this.crashType === 'lowside') {
        this.crashYawV = damp(this.crashYawV, 0, 1.6, dt);
      }
    }
    this.pitch = damp(this.pitch, 0, 8, dt);
    this.pitchVel = 0;
    this.speed = sp;
    this.vf = sp;
    this.vl = 0;
    this.rpm = damp(this.rpm, this.spec.idle, 3, dt);
    this.spin = 0;
    // (the rear out past the front: it shows on the bars and in the tyre's
    // line)
    this.slipAngle = this.riderOn && sp > 1 ?
        AX.wrapAngle(this.yaw - Math.atan2(this.vz, this.vx)) :
        0;
    f.scrape = this.surf <= SURF.KERB ? clamp(sp / 14, 0, 1) : 0;
    const rd = this.rd;
    const rdec = this.surf === SURF.GRAVEL ? 13 : 6.4;
    if (this.riderOn) {
      rd.x = this.x;
      rd.z = this.z;
      rd.vx = this.vx;
      rd.vz = this.vz;
      rd.h = 0.15;
      rd.vh = 0;
    }
    let rs = Math.hypot(rd.vx, rd.vz);
    rd.vh -= 18 * dt;
    rd.h += rd.vh * dt;
    if (rd.h < 0) {
      rd.h = 0;
      rd.vh = rd.vh < -3 ? -rd.vh * 0.3 : 0;
    }
    if (rs > 0.01 && rd.h <= 0.02) {
      const ns = Math.max(0, rs - rdec * dt);
      rd.vx *= ns / rs;
      rd.vz *= ns / rs;
      rs = ns;
    }
    rd.x += rd.vx * dt;
    rd.z += rd.vz * dt;
    rd.rot += rd.rotV * dt * clamp(rs / 6, 0, 1.5);
    // both keep inside the barriers
    this._contain(this, 0.6);
    this._contain(rd, 0.4);
    this._endOfRoad();
    // (lying on the verge of a real road: on its ground)
    if (t.real) {
      this.y = t.roadY(this.x, this.z, this.idx);
      rd.y = t.roadY(rd.x, rd.z, this.idx);
    } else {
      this.y = t.heightAt(this.idx, t.along(this.idx, this.x, this.z));
      rd.y = t.heightAt(t.nearest(rd.x, rd.z, this.idx), 0);
    }
    if ((this.crashT > 1.5 && sp < 1.2 && rs < 1.2) || this.crashT > 4.2) {
      this.respawn();
    }
  }
  // Keeps o (the bike or the rider, radius r [m]) inside the barriers.
  _contain(o, r) {
    const t = this.track;
    const i = t.nearest(o.x, o.z, this.idx);
    const d = t.lateral(i, o.x, o.z);
    const side = d < 0 ? 0 : 1;
    const sg = side ? 1 : -1;
    const open = t.real && t.barType[side][i] === 6;
    const lim = open ? t.verge[side][i] : (t.wall || t.bar)[side][i] - r;
    if (Math.abs(d) > lim) {
      const nx = t.nx[i] * sg;
      const nz = t.nz[i] * sg;
      const pen = Math.abs(d) - lim;
      o.x -= nx * pen;
      o.z -= nz * pen;
      const vn = o.vx * nx + o.vz * nz;
      // past a real road's verge end (trees, a drop) bike and rider stop
      // there, nothing throws them back
      if (vn > 0) {
        if (open) {
          o.vx -= nx * vn;
          o.vz -= nz * vn;
        } else {
          o.vx -= nx * vn * 1.3;
          o.vz -= nz * vn * 1.3;
          o.vx *= 0.6;
          o.vz *= 0.6;
        }
      }
    }
  }

  _progress() {
    AX.Race.progress(this);
  }
  /**
   * Sets the weather and the grip that goes with it (AX.gripOf).
   * @param {string} w The weather key (AX.WEATHER).
   */
  setWeather(w) {
    this.weather = w;
    this.gripScale = AX.gripOf(w);
  }
  /** @return {number} Time on the current lap [s]. */
  get lapTime() {
    return this.time - this.lapStartT;
  }
  /** @return {number} Distance along the track on this lap [m]. */
  get trackPos() {
    return AX.mod(this.sPrev, this.track.length);
  }
}

/**
 * Soft bike-to-bike contact: pushes two overlapping bikes apart and trades
 * their speed along the line between them; a hit over 7.5 m/s crashes the
 * faster one.
 * @param {!Bike} a One bike.
 * @param {!Bike} b The other bike.
 * @return {number} The impact speed [m/s] if they touched while closing in,
 *     0.01 if they touched while moving apart, 0 if they did not touch
 *     (or either is ghosted, crashed or finished).
 */
AX.collideBikes = function(a, b) {
  if (a.ghostT > 0 || b.ghostT > 0 || a.crashed || b.crashed || a.finished ||
      b.finished) {
    return 0;
  }
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const R = 1.05;
  const d2 = dx * dx + dz * dz;
  if (d2 > R * R || d2 < 1e-6) return 0;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const nz = dz / d;
  const pen = R - d;
  a.x -= nx * pen * 0.5;
  a.z -= nz * pen * 0.5;
  b.x += nx * pen * 0.5;
  b.z += nz * pen * 0.5;
  const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
  if (rv < 0) {
    const j = -rv * 0.62;
    a.vx -= nx * j;
    a.vz -= nz * j;
    b.vx += nx * j;
    b.vz += nz * j;
    const hit = -rv;
    a.leanVel += (nx * -Math.sin(a.yaw) + nz * Math.cos(a.yaw)) * -hit * 0.25;
    b.leanVel += (nx * -Math.sin(b.yaw) + nz * Math.cos(b.yaw)) * hit * 0.25;
    if (hit > 7.5) {
      (a.speed > b.speed ? a : b).crash('contact');
    }
    return hit;
  }
  return 0.01;
};

AX.Bike = Bike;
if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
