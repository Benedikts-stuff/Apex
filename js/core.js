/**
 * @fileoverview APEX core: the AX namespace, math helpers, bike, engine,
 * rider, surface and weather data.
 *
 * A classic script (works from file://); also loads in Node for headless
 * tests (module.exports).
 */
(function(root) {
'use strict';
const AX = root.AX = root.AX || {};

/** Gravity [m/s²]. */
AX.G = 9.81;
/**
 * Clamps v to [a, b].
 * @param {number} v Value.
 * @param {number} a Lower bound.
 * @param {number} b Upper bound.
 * @return {number} The clamped value.
 */
AX.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/**
 * Linear interpolation from a to b.
 * @param {number} a Value at t = 0.
 * @param {number} b Value at t = 1.
 * @param {number} t Blend factor (not clamped).
 * @return {number} The interpolated value.
 */
AX.lerp = (a, b, t) => a + (b - a) * t;
/**
 * Frame-rate independent exponential approach of a towards b.
 * @param {number} a Current value.
 * @param {number} b Target value.
 * @param {number} lambda Rate [1/s].
 * @param {number} dt Time step [s].
 * @return {number} The new value.
 */
AX.damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
/**
 * Smoothstep of x between edges a and b (clamped).
 * @param {number} a Lower edge.
 * @param {number} b Upper edge.
 * @param {number} x Input.
 * @return {number} 0..1.
 */
AX.smoothstep = (a, b, x) => {
  const t = AX.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/**
 * Modulo that is never negative for a positive m.
 * @param {number} n Dividend.
 * @param {number} m Divisor.
 * @return {number} n mod m in [0, m).
 */
AX.mod = (n, m) => ((n % m) + m) % m;
/**
 * Wraps an angle into [-PI, PI).
 * @param {number} a Angle [rad].
 * @return {number} The wrapped angle [rad].
 */
AX.wrapAngle = (a) => {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
};
/**
 * Moves cur towards target at a fixed rate, separate rates up and down,
 * without overshooting.
 * @param {number} cur Current value.
 * @param {number} target Target value.
 * @param {number} rateUp Rate while rising [per s].
 * @param {number} rateDown Rate while falling [per s].
 * @param {number} dt Time step [s].
 * @return {number} The new value.
 */
AX.approach = (cur, target, rateUp, rateDown, dt) => {
  if (cur < target) return Math.min(target, cur + rateUp * dt);
  return Math.max(target, cur - rateDown * dt);
};

/**
 * Seeded random number generator (mulberry32). The returned function gives
 * a number in [0, 1) per call and carries helpers: range(a, b), int(a, b)
 * (both ends inclusive), pick(arr) and sign() (-1 or 1).
 * @param {number} seed Seed (0 counts as 1).
 * @return {!Function} The generator.
 */
AX.RNG = function(seed) {
  let s = (seed >>> 0) || 1;
  const f = function() {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => Math.floor(a + (b - a + 1) * f());
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.sign = () => (f() < 0.5 ? -1 : 1);
  return f;
};

/**
 * Formats a lap time as m:ss.mmm.
 * @param {?number} t Time [s].
 * @return {string} The time, or a dashed placeholder when t is not finite.
 */
AX.formatTime = (t) => {
  if (!isFinite(t) || t == null) return '–:––.–––';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(3);
};
/**
 * Formats a time gap with its sign: 3 decimals, 1 from 10 s on.
 * @param {number} t Gap [s].
 * @return {string} The gap, e.g. '+0.412' or '−12.3'.
 */
AX.formatGap = (t) =>
    (t >= 0 ? '+' : '−') + Math.abs(t).toFixed(Math.abs(t) >= 10 ? 1 : 3);

/**
 * The bikes, by id.
 *
 * - mass incl. rider [kg], power [kW], redline [rpm].
 * - gears: speed [m/s] at the redline in each gear. A bike with a `gearbox`
 *   (the real ratios of the bike it is modelled on, PHYSIK_PLAN.md) has the
 *   list worked out from it below: `top` is the top gear's speed at the
 *   redline, so the chain is the one that gives this top speed; the lower
 *   gears follow the real ratios. Real primary and chain are noted.
 * - torqueShape / gears: where the engine pulls. Twin and single from the
 *   bottom, the 600 only at the top, the V4 everywhere.
 * - cgB: CoM distance ahead of the rear contact, cgH: CoM height
 *   -> wheelie threshold = g * cgB / cgH.
 * - maxLean: how far the bike itself can lean before something touches
 *   down; the rider's weight to the inside adds up to 9° on top. The
 *   supermoto and the 600 reach their tyres' limit sitting on the bike, the
 *   V4 needs some hanging off for that, and the naked twin runs out of
 *   ground clearance before it runs out of grip.
 * - leanRate: natural frequency of the roll response [rad/s], how fast it
 *   goes from one side to the other: supermoto > 600 > twin > V4.
 * - stats: the GARAGE card's bars, 0..1. speed (SPEED): top speed. accel
 *   (ACCELERATION): power to weight, the push once rolling. torque (TORQUE):
 *   the pull in 2nd at 2000-5000 rpm, measured by tools/phys/pull.check.js
 *   (best = 1). agility (HANDLING). lean, brake.
 * - engine: firing layout for the sound synth. The top-level values drive
 *   the original voice; `multi` (if present) switches the bike to the
 *   per-cylinder voice in audio.js with its own firing order and tuning.
 *   Delete a bike's `multi` block to get its original sound back.
 */
AX.BIKES = {
  corsa: {
    id: 'corsa',
    name: 'CORSA 600',
    cls: 'Supersport',
    engineLabel: '599 cm³ · R4',
    blurb: {
      de: 'Leicht, drehfreudig, messerscharf am Kurveneingang.',
      en: 'Light, rev-happy and razor sharp on turn-in.',
    },
    mass: 248,
    power: 96,
    redline: 15600,
    idle: 1350,
    gears: [26.5, 35.5, 43.5, 51, 58, 66],
    gearbox: {
      ratios: [31 / 12, 32 / 16, 30 / 18, 26 / 18, 27 / 21, 23 / 20],
      top: 66,
      primary: 85 / 41,
      chain: 45 / 16,
      from: 'Yamaha YZF-R6 2008, Werkstatthandbuch',
    },
    // Engine map per gear: keeps the pull at each speed what it was before
    // the real gearbox (worked out in PHYSIK_PLAN.md).
    gearTq: [1.09],
    torqueShape: [
      [0, 0.42],
      [0.2, 0.5],
      [0.4, 0.66],
      [0.55, 0.8],
      [0.7, 0.93],
      [0.82, 1.0],
      [0.92, 0.97],
      [1.0, 0.86],
    ],
    wheelbase: 1.38,
    cgB: 0.66,
    cgH: 0.58,
    mu: 1.64,
    maxLean: 60,
    leanRate: 10.6,
    brake: 13.4,
    dragTop: 68,
    stats: {
      speed: 0.78,
      accel: 0.7,
      torque: 0.4,
      agility: 0.86,
      lean: 0.9,
      brake: 0.92,
    },
    engine: {
      cyl: 4,
      fire: [0, 0.25, 0.5, 0.75],
      rough: 0.05,
      pipe: 0.0026,
      bright: 1.25,
      body: 0.8,
      // Inline four, tuned against a recording of a 600 supersport: an even
      // hum at idle, muffled off the throttle, brighter and rougher the
      // harder it revs, an engine-braking howl, and a few deep bangs on the
      // overrun and at the shift.
      multi: {
        fire: [0, 0.25, 0.5, 0.75],
        rough: 0.02,
        tune: {
          cg: [1, 0.97, 0.99, 0.96],
          hd: [0, 0, 0, 0],
          pulse: 0.0007,
          header: 0.00075,
          silencer: 0.0009,
          boom: 2.4,
          bark: 0.75,
          barkHz: 900,
          crack: 0.6,
          rasp: 0.02,
          low: 0.7,
          intake: 1.5,
          boxHz: 300,
          runnerHz: 950,
          mech: 0.05,
          whine: 0.003,
          pops: 0.4,
          lump: 0,
          jitter: 0.000005,
          tail: 0.3,
          valve: 0.3,
          tiltHz: 180,
          gain: 1.3,
          drive: 1.6,
          fill: 0.2,
          step: 0.15,
          vnoise: 0.01,
          inoise: 0.03,
          hiss: 0.004,
          pack: 0.25,
          aa: 1,
          crackRise: 20000,
          top: 12000,
          boomHz: 220,
          barkQ: 0.8,
          edge: 0.9,
          tickQ: 1.5,
          popNoise: 0.2,
          ceil: 1,
          soft: 13,
          cgLoad: 1,
          dullHz: 1700,
          throat: 0.4,
          raspHz: 500,
          lf: [0.85, -0.5, 0.2, -0.6],
          lfBand: [350, 800],
          cgRev: [0.5, 0.82, 0.45],
          edgeRev: [0.5, 0.85, 0.1],
          midDip: [1900, -7, 0.9],
          edgeHz: 2200,
          motor: 0.3,
          softRev: 0.25,
          bang: 0.25,
          bangBig: 0.6,
          bangSmall: 0.25,
          limPop: 0.4,
          bangTone: 0.25,
          bangHz: 700,
          popMs: 4,
          popBig: 1.5,
          lfLoad: 1,
        },
      },
    },
    style: {
      fairing: 'full',
      model: 'corsa600',
      tail: 'slim',
      exhaust: 'under',
      bars: 'clipon',
      winglets: false,
      scale: 0.97,
    },
    livery: ['#1d52d6', '#f3f4f6', '#0c1428'],
  },
  strada: {
    id: 'strada',
    name: 'STRADA V4',
    cls: 'Superbike',
    engineLabel: '998 cm³ · V4',
    blurb: {
      de: 'Brachiale Leistung. Das Vorderrad will ständig in die Luft.',
      en: 'Brutal power. The front wheel keeps reaching for the sky.',
    },
    mass: 276,
    power: 158,
    redline: 16000,
    idle: 1400,
    gears: [29, 39, 48, 56.5, 65, 75],
    gearbox: {
      ratios: [36 / 15, 34 / 17, 33 / 19, 32 / 21, 30 / 22, 27 / 22],
      top: 75,
      primary: 1.80,
      chain: 42 / 15,
      from: 'Ducati Panigale V4 R 2023, Datenblatt',
    },
    torqueShape: [
      [0, 0.5],
      [0.2, 0.62],
      [0.4, 0.8],
      [0.55, 0.93],
      [0.7, 1.0],
      [0.82, 0.99],
      [0.92, 0.94],
      [1.0, 0.84],
    ],
    // leanRate 8.4: the Saetta (nearly the same weight and build) stays a
    // little quicker. Not 8.0: that was 10 % behind the Saetta.
    wheelbase: 1.45,
    cgB: 0.68,
    cgH: 0.60,
    mu: 1.62,
    maxLean: 56,
    leanRate: 8.4,
    brake: 13.0,
    dragTop: 77,
    stats: {
      speed: 0.98,
      accel: 0.98,
      torque: 0.56,
      agility: 0.6,
      lean: 0.78,
      brake: 0.86,
    },
    // Engine map per gear: the 200-section rear can put it down; keeps the
    // pull at each speed what it was.
    gearTq: [0.92, 0.91, 0.97],
    engine: {
      cyl: 4,
      fire: [0, 0.125, 0.5, 0.625],
      rough: 0.09,
      pipe: 0.0034,
      bright: 1.0,
      body: 1.15,
      // 90° V4 with the twin-pulse firing order (0-90-290-380°), two banks
      // with slightly different headers.
      multi: {
        fire: [0, 0.125, 0.4028, 0.5278],
        rough: 0.09,
        tune: {
          cg: [1, 0.9, 1, 0.9],
          hd: [0, 0.00025, 0, 0.00025],
          pulse: 0.0006,
          header: 0.00095,
          silencer: 0.0008,
          boom: 1.6,
          bark: 1.3,
          barkHz: 900,
          crack: 1,
          rasp: 0.6,
          low: 0.5,
          intake: 0.9,
          boxHz: 260,
          runnerHz: 700,
          mech: 0.8,
          pops: 1.2,
          lump: 0.8,
          jitter: 0.00006,
          fill: 1,
          tiltHz: 300,
          tail: 0.6,
          valve: 0.6,
          step: 0.2,
          gain: 0.8,
        },
      },
    },
    style: {
      fairing: 'full',
      model: 'stradav4',
      tail: 'tall',
      exhaust: 'side',
      bars: 'clipon',
      winglets: true,
      scale: 1.0,
    },
  },
  duetto: {
    id: 'duetto',
    name: 'DUETTO 1200',
    cls: 'Naked Twin',
    engineLabel: '1198 cm³ · V2',
    blurb: {
      de: 'Drehmoment aus dem Keller, breiter Lenker, Wheelie-Maschine.',
      en: 'Torque from idle, wide bars, a wheelie machine.',
    },
    mass: 262,
    power: 92,
    redline: 10200,
    idle: 1250,
    gears: [24.5, 33, 41, 48.5, 55.5, 62],
    gearbox: {
      ratios: [37 / 15, 30 / 17, 27 / 20, 24 / 22, 23 / 24, 22 / 25],
      top: 62,
      primary: 61 / 33,
      chain: 41 / 15,
      from: 'Ducati Monster 1200 R, Bedienungsanleitung',
    },
    // Engine map per gear: keeps the pull at each speed what it was before
    // the real gearbox.
    gearTq: [0.92],
    torqueShape: [
      [0, 0.66],
      [0.2, 0.82],
      [0.38, 0.97],
      [0.5, 1.0],
      [0.65, 0.98],
      [0.8, 0.92],
      [0.92, 0.84],
      [1.0, 0.72],
    ],
    wheelbase: 1.42,
    cgB: 0.62,
    cgH: 0.62,
    mu: 1.52,
    maxLean: 52,
    leanRate: 9.0,
    brake: 12.4,
    dragTop: 63,
    // Softer road suspension: dives deeper, bobs a little more
    // (physics.js SUSP).
    susp: {
      sag: [0.035, 0.035],
      travel: [0.12, 0.13],
      hz: [1.8, 1.8],
      zeta: [0.5, 0.5],
    },
    stats: {
      speed: 0.68,
      accel: 0.72,
      torque: 0.91,
      agility: 0.7,
      lean: 0.66,
      brake: 0.8,
    },
    engine: {
      cyl: 2,
      fire: [0, 0.375],
      rough: 0.12,
      pipe: 0.0046,
      bright: 0.72,
      body: 1.5,
      // 90° V-twin: uneven beat, dark and rough, lumpy idle.
      multi: {
        fire: [0, 0.375],
        rough: 0.12,
        tune: {
          cg: [1, 0.88],
          hd: [0, 0.0004],
          pulse: 0.0009,
          header: 0.00135,
          silencer: 0.0011,
          boom: 1.4,
          bark: 1.3,
          barkHz: 620,
          crack: 1.3,
          rasp: 0.1,
          low: 0.55,
          intake: 1,
          boxHz: 210,
          runnerHz: 480,
          mech: 0.35,
          pops: 1.3,
          lump: 1.4,
          jitter: 0.00003,
          tail: 0.6,
          valve: 0.65,
          fill: 2.2,
          step: 0.2,
          gain: 0.62,
          vnoise: 0.04,
          inoise: 0.18,
          hiss: 0.02,
          top: 9500,
          pack: 0.25,
          tickQ: 1.5,
          edge: 2,
          popNoise: 0.4,
          ceil: 1,
        },
      },
    },
    style: {
      fairing: 'naked',
      tail: 'slim',
      exhaust: 'side',
      bars: 'wide',
      winglets: false,
      scale: 1.0,
    },
  },
};
AX.BIKE_ORDER = ['corsa', 'strada', 'duetto'];

/**
 * Engine sounds a bike picks up with `engine: AX.ENGINES.<name>`.
 *
 * - single450: 450 cm³ supermoto single, for redline 11500 and idle 1900
 *   (the MOTARD 450 and RALLY 450 use it). Its `multi` block runs it on the
 *   per-cylinder voice with one cylinder, tuned against a recording of a
 *   motocross single at full throttle; eqRev keeps the idle thump free of
 *   that colouring. The top-level values (kind 'single') stay its original
 *   voice.
 * - r1250: BMW R 1250 GS boxer (1254 cm³ flat twin, ShiftCam, idle 1100 /
 *   redline 9000). A procedural synth of our own
 *   (tools/sound/r1250gs/gen_r1250gs.cpp), ported straight to the Boxer
 *   class in js/audio.js: it gives the synth's renders back sample for
 *   sample at their rate. tune.os: how many times the voice's rate it runs
 *   at (the renders: 4; 1 at 48 kHz is within 0.3 dB of them in every
 *   octave band, tools/sound/terra.check.js). tune.gain: its level next to
 *   the other bikes (0.75: under load about as loud as the FUMO, at idle as
 *   the Duetto).
 * - nsr500: Honda NSR500 Screamer (1989-1991, 499 cm³ 112° V4 two-stroke
 *   GP), TwoStroke in audio.js: even 90°/360° firing order (each cylinder
 *   fires once per rev), 4 expansion chambers (2 upper under the seat, 2
 *   lower belly pipes), a sharp RC-valve power band above 8200 rpm, and
 *   nervous "ring-ding-ding" misfires at idle and on the overrun.
 */
AX.ENGINES = {
  single450: {
    cyl: 1,
    kind: 'single',
    fire: [0],
    rough: 0.14,
    pipe: 0.004,
    bright: 1,
    body: 1,
    tune: {},
    multi: {
      fire: [0],
      rough: 0.14,
      tune: {
        aa: 1,
        valve: 0.85,
        norm: 1,
        eq: [
          [255, 8, 2.2],
          [90, -6, 1.4],
          [520, -8, 1.4],
          [1150, -4, 1],
          [4500, -4, 1],
        ],
        motor: 0.3,
        motorF: 0.6,
        ceil: 1,
        eqRev: [0.22, 0.5, 0],
      },
    },
  },
  r1250: {
    cyl: 2,
    kind: 'boxer',
    fire: [0, 0.5],
    rough: 0,
    pipe: 0,
    bright: 1,
    body: 1,
    tune: {os: 1, gain: 0.75},
  },
  nsr500: {
    cyl: 4,
    kind: 'twostroke',
    fire: [0, 0.25, 0.5, 0.75],
    rough: 0.14,
    pipe: 0.0014,
    bright: 1.45,
    body: 0.75,
    tune: {
      cg: [1.0, 0.94, 0.98, 0.92],
      hd: [0, 0.00014, 0.00005, 0.00018],
      header: 0.00066,
      chamber: 0.00078,
      step: 0.44,
      tail: 0.87,
      portRef: 0.78,
      pack: 0.22,
      pulse: 0.00042,
      crack: 1.2,
      jitter: 0.000045,
      pbStart: 0.56,
      pbEnd: 0.80,
      ring: 0.80,
      ring1Hz: 1180,
      ring1Q: 5.0,
      ring2Hz: 2280,
      ring2Q: 5.6,
      ring3Hz: 3600,
      ring3Q: 4.8,
      body: 0.82,
      bodyHz: 690,
      bodyQ: 1.8,
      hpHz: 230,
      rasp: 0.44,
      raspHz: 2650,
      intake: 0.65,
      boxHz: 350,
      reedHz: 860,
      mech: 0.28,
      whine: 0.024,
      clutch: 0.24,
      gearN: 34,
      drive: 2.05,
      edge: 1.20,
      edgeHz: 2450,
      dullHz: 2300,
      top: 11800,
      gain: 0.45,
    },
  },
};

// MOTARD 450, the supermoto: a light 450 single on 17-inch slicks. Its
// model has no instruments (style.dash) and brings its own colours.
AX.BIKES.supermoto = {
  id: 'supermoto',
  name: 'MOTARD 450',
  cls: 'Supermoto',
  engineLabel: '449 cm³ · 1 Zyl.',
  blurb: {
    de: 'Federleicht und wendig. Wenig Topspeed, aber quer durch jede Kehre.',
    en: 'Featherweight and nimble. Not much top speed, but sideways through every hairpin.',
  },
  mass: 190,
  power: 46,
  redline: 11500,
  idle: 1900,
  gears: [17.5, 23.5, 29.5, 35.5, 41, 47],
  gearbox: {
    ratios: [31 / 18, 29 / 20, 27 / 22, 25 / 24, 23 / 26],
    top: 47,
    primary: 74 / 29,
    chain: 52 / 14,
    from: 'KTM 450 SMR, Bedienungsanleitung',
  },
  // Engine map per gear: the long first of the five gears pulls as the old
  // first did.
  gearTq: [1.22],
  torqueShape: [
    [0, 0.74],
    [0.2, 0.92],
    [0.4, 1.0],
    [0.55, 1.0],
    [0.7, 0.94],
    [0.82, 0.86],
    [0.92, 0.78],
    [1.0, 0.68],
  ],
  wheelbase: 1.47,
  cgB: 0.64,
  cgH: 0.60,
  mu: 1.62,
  maxLean: 61,
  leanRate: 11.2,
  brake: 13.2,
  dragTop: 45,
  // Long-travel off-road suspension: sits in deep, dives far, soaks up
  // bumps.
  susp: {
    sag: [0.05, 0.06],
    travel: [0.17, 0.19],
    hz: [1.6, 1.6],
    zeta: [0.45, 0.45],
  },
  // Made for backing in: the rear stays down on the brakes and comes round
  // early, at low speed too.
  backIn: {
    k: 1.1,
    v: [5, 10],
    hold: 0.36,
    rear: 1.0,
    eng: 1.2,
    stoppie: 0.15,
    lock: 0.3,
    rb: 2.6,
  },
  stats: {
    speed: 0.4,
    accel: 0.55,
    torque: 0.76,
    agility: 1.0,
    lean: 1.0,
    brake: 0.9,
  },
  engine: (AX.ENGINES && AX.ENGINES.single450) ||
      {cyl: 1, fire: [0], rough: 0.14, pipe: 0.004, bright: 1, body: 1},
  style: {
    fairing: 'naked',
    model: 'supermoto',
    tail: 'slim',
    exhaust: 'side',
    bars: 'wide',
    winglets: false,
    scale: 1.0,
    dash: false,
  },
};
AX.BIKE_ORDER.push('supermoto');

// RALLY 450 (tools/blender_dakar.py), built for the Dakar map: a 450 single
// in a factory rally body (slim shrouds, big rear tank, a seat that runs
// onto the tank, navigation tower with an LED light and a tall wrap-around
// screen) on 21/18-inch wheels with knobbly tyres, 290 mm of travel and a
// rising-rate linkage. Its dash is the roadbook on the tower (models.js
// SPRUNG.rally.dash).
AX.BIKES.rally = {
  id: 'rally',
  name: 'RALLY 450',
  cls: 'Rally',
  engineLabel: '450 cm³ · 1 Zyl.',
  blurb: {
    de: 'Hoch, leicht und unverwüstlich. Auf Stollenreifen wenig Grip auf Asphalt, dafür fliegt sie über jede Kante.',
    en: 'Tall, light and unbreakable. Little grip on tarmac from the knobbly tyres, but it flies over every edge.',
  },
  mass: 215,
  power: 46,
  redline: 10500,
  idle: 1800,
  gears: [19.0, 24.2, 29.2, 34.6, 41.2, 48.9],
  gearbox: {
    ratios: [29 / 14, 26 / 16, 23 / 17, 24 / 21, 24 / 25, 21 / 26],
    top: 48.9,
    primary: 72 / 31,
    chain: 52 / 13,
    from: 'KTM 450 EXC, Bedienungsanleitung',
  },
  gearTq: [1.15],
  torqueShape: [
    [0, 0.72],
    [0.2, 0.9],
    [0.4, 1.0],
    [0.55, 1.0],
    [0.7, 0.95],
    [0.82, 0.88],
    [0.92, 0.8],
    [1.0, 0.7],
  ],
  wheelbase: 1.535,
  cgB: 0.62,
  cgH: 0.70,
  mu: 1.36,
  maxLean: 50,
  leanRate: 10.0,
  brake: 12.0,
  dragTop: 46,
  // 280 / 290 mm of travel (what the model clears:
  // tools/dakar_suspension_check.py): soft and long, sits deep, dives far.
  susp: {
    sag: [0.07, 0.08],
    travel: [0.28, 0.29],
    hz: [1.45, 1.5],
    zeta: [0.5, 0.5],
  },
  stats: {
    speed: 0.42,
    accel: 0.6,
    torque: 0.77,
    agility: 0.8,
    lean: 0.6,
    brake: 0.78,
  },
  engine: (AX.ENGINES && AX.ENGINES.single450) ||
      {cyl: 1, fire: [0], rough: 0.14, pipe: 0.004, bright: 1, body: 1},
  // dash 'map': a navigation display (game.js drawNavDash).
  style: {
    fairing: 'naked',
    model: 'rally',
    tail: 'slim',
    exhaust: 'side',
    bars: 'wide',
    winglets: false,
    scale: 1.0,
    dash: 'map',
  },
};
AX.BIKE_ORDER.push('rally');

// SAETTA 1000 (tools/blender_rr.py): an inline four in a restyled
// superbike body (black fairing with its own side panels and nose, brushed
// aluminium frame, swingarm and tank, neon wheels). Close to the Strada
// V4, but it wants revs: little pull low down, all of it at the top; a
// touch quicker into the corners.
AX.BIKES.saetta = {
  id: 'saetta',
  name: 'SAETTA 1000',
  cls: 'Superbike',
  engineLabel: '999 cm³ · R4',
  blurb: {
    de: 'Ein Reihenvierer, der nach Drehzahl schreit. Unten zahm, oben brutal.',
    en: 'An inline four that screams for revs. Tame low down, brutal at the top.',
  },
  // Revs higher than the S 1000 R in the recording: the physics reads the
  // revs as a share of the redline, so only the sound and the rev counter
  // go further.
  mass: 272,
  power: 164,
  redline: 15500,
  idle: 1350,
  gears: [29, 39, 48, 56.5, 65, 75],
  gearbox: {
    ratios: [2.647, 2.091, 1.727, 1.5, 1.36, 1.261],
    top: 74.5,
    primary: 1.652,
    chain: 44 / 17,
    from: 'BMW S 1000 RR 2012, Datenblatt',
  },
  gearTq: [0.92, 0.91, 0.97],
  // An inline four: little pull low down and in the middle, a broad plateau
  // from 70 % of the revs to the limiter.
  torqueShape: [
    [0, 0.38],
    [0.2, 0.46],
    [0.4, 0.6],
    [0.55, 0.77],
    [0.7, 0.92],
    [0.8, 0.99],
    [0.9, 1.0],
    [1.0, 0.95],
  ],
  // tools/phys against the Strada V4: 0-200 km/h 5.6 s to 5.2 s, 200-250
  // km/h 4.4 s to 4.0 s, 3 s full throttle from 60 km/h +112 to +117 km/h.
  // A little quicker to tip in and lean than the V4.
  wheelbase: 1.44,
  cgB: 0.67,
  cgH: 0.60,
  mu: 1.62,
  maxLean: 57,
  leanRate: 8.8,
  brake: 13.2,
  dragTop: 76,
  stats: {
    speed: 0.95,
    accel: 0.86,
    torque: 0.42,
    agility: 0.68,
    lean: 0.82,
    brake: 0.88,
  },
  engine: {
    cyl: 4,
    fire: [0, 0.25, 0.5, 0.75],
    rough: 0.1,
    pipe: 0.003,
    bright: 1.25,
    body: 1.0,
    // Inline four, fitted to a road test of the S 1000 R (stock engine,
    // aftermarket pipe) by measurement, not by ear: its rev track found in
    // the recording, the level of every half order of the firing frequency
    // and the spectrum's shape at 1700..11000 rpm on and off the throttle,
    // then the synth's knobs searched for the closest match (starting from
    // the Corsa's tune). What makes it: cylinders that differ (one longer
    // header, one weaker) for the rough, uneven beat under the hum; more
    // flow noise; a pipe that keeps ringing off the throttle; a dip around
    // 900 Hz in the mid revs; few pops (the recording has hardly any).
    // Level matched to the Corsa.
    multi: {
      fire: [0, 0.25, 0.5, 0.75],
      rough: 0.1,
      tune: {
        cg: [1, 0.97, 0.75, 0.96],
        hd: [0, 0.0003, 0, 0],
        pulse: 0.0007,
        header: 0.0012,
        silencer: 0.0009,
        boom: 1.6,
        bark: 0.3,
        barkHz: 350,
        crack: 0.6,
        rasp: 0.02,
        low: 0.7,
        intake: 1.5,
        boxHz: 300,
        runnerHz: 950,
        mech: 0.05,
        whine: 0.003,
        pops: 0.2,
        lump: 0,
        jitter: 4e-05,
        tail: 0.3,
        valve: 0.3,
        tiltHz: 180,
        gain: 1.54,
        drive: 1.6,
        fill: 0.2,
        step: 0.15,
        vnoise: 0.5,
        inoise: 0.03,
        hiss: 0.15,
        pack: 0.55,
        aa: 1,
        crackRise: 20000,
        top: 12000,
        boomHz: 220,
        barkQ: 1.3,
        edge: 0.6,
        tickQ: 1.5,
        popNoise: 0.2,
        ceil: 1,
        soft: 13,
        cgLoad: 1,
        dullHz: 3000,
        throat: 0.4,
        raspHz: 500,
        lf: [-1, -0.5, 0.2, 1.0],
        lfBand: [250, 800],
        cgRev: [0.5, 0.82, 0.45],
        edgeRev: [0.5, 0.85, 0.1],
        midDip: [900, -8, 0.8],
        edgeHz: 2200,
        motor: 0.6,
        softRev: 0.25,
        bang: 0.15,
        bangBig: 0.6,
        bangSmall: 0.25,
        limPop: 0.4,
        bangTone: 0.25,
        bangHz: 700,
        popMs: 4,
        popBig: 1.5,
        lfLoad: 0,
        motorF: 0,
      },
    },
  },
  style: {
    fairing: 'full',
    model: 'rr',
    tail: 'tall',
    exhaust: 'side',
    bars: 'clipon',
    winglets: false,
    scale: 1.0,
  },
};
AX.BIKE_ORDER.splice(AX.BIKE_ORDER.indexOf('strada') + 1, 0, 'saetta');

// FUMO 500, the special: an early-nineties 500 two-stroke GP racer
// (tools/blender_fumo.py,
// docs/superpowers/specs/2026-11-29-fumo-500-design.md), modelled after
// photos of an NSR 500 replica: neon livery with made-up sponsors, a number
// board for a nose, a tall rounded hump, four expansion chambers (two
// silencers stacked on the right, two pipes under the tail).
// The strongest bike in the game and the hardest: about 140 kW in 215 kg
// with the rider, next to nothing below 9000 rpm and all of it above
// (torqueShape); little engine braking (engBrake: a share of what the
// slipper setting leaves); a steering damper that halves the tank-slapper
// after a fast landing and calms it twice as fast (steerDamp, physics.js);
// blue smoke from its pipes (smoke, game.js), most of it at low revs and
// off the throttle.
AX.BIKES.fumo = {
  id: 'fumo',
  name: 'FUMO 500',
  cls: 'GP 500',
  engineLabel: '499 cm³ · V4 2T',
  // Shown on the GARAGE card (CREDITS.md).
  credit: {
    de: '3D-Modell: haryaabima_visualgarage (Sketchfab) · CC BY 4.0 · umgestaltet',
    en: '3D model: haryaabima_visualgarage (Sketchfab) · CC BY 4.0 · restyled',
  },
  blurb: {
    de: 'Ein Zweitakt-GP-Renner. Unten nichts, im Leistungsband die Hölle.',
    en: 'A two-stroke GP racer. Nothing low down, hell in the power band.',
  },
  // idle, redline: what its voice is tuned at (tools/nsr500_sound.html).
  mass: 215,
  power: 140,
  redline: 13000,
  idle: 2600,
  // Worked out from the gearbox below, as for every bike with one.
  gears: [36.51, 48.68, 59.33, 68.78, 76.55, 84],
  gearbox: {
    ratios: [2.60, 1.95, 1.60, 1.38, 1.24, 1.13],
    top: 84,
    primary: 1.0,
    chain: 1.0,
    from:
        'geschätzt: eng gestuftes GP-Getriebe (keine Werkstattdaten der NSR 500)',
  },
  torqueShape: [
    [0, 0.16],
    [0.4, 0.24],
    [0.55, 0.36],
    [0.68, 0.62],
    [0.74, 0.92],
    [0.8, 1.0],
    [0.92, 0.97],
    [1.0, 0.82],
  ],
  wheelbase: 1.40,
  cgB: 0.66,
  cgH: 0.60,
  mu: 1.64,
  maxLean: 58,
  leanRate: 11.0,
  brake: 13.6,
  dragTop: 84,
  engBrake: 0.35,
  steerDamp: 1,
  smoke: {exits: 4},
  stats: {
    speed: 1.0,
    accel: 1.0,
    torque: 0.21,
    agility: 0.9,
    lean: 0.9,
    brake: 0.92,
  },
  // Its own voice: the NSR500 screamer, a physical model of a 360°
  // two-stroke V4 (AX.ENGINES.nsr500, TwoStroke in audio.js).
  engine: AX.ENGINES.nsr500,
  style: {
    fairing: 'full',
    model: 'fumo',
    tail: 'tall',
    exhaust: 'side',
    bars: 'clipon',
    winglets: false,
    scale: 1.0,
  },
};
AX.BIKE_ORDER.splice(AX.BIKE_ORDER.indexOf('saetta') + 1, 0, 'fumo');

// TEMPESTA GP, the prototype: a modern MotoGP bike with wings
// (docs/superpowers/specs/2026-12-01-gp-bike-design.md), the fastest bike
// in the game: quicker to 200 km/h than the FUMO and the highest top speed
// of all. A V4 like the Strada's (and its voice), leaner low down, revving
// to 18000. The wings press the front down harder at speed (aero: the
// wheelie balance's downforce factor, physics.js; without it
// winglets ? 0.0011 : 0.0006), and still it keeps wanting to lift. Its
// paint is baked into the model (no livery).
AX.BIKES.tempesta = {
  id: 'tempesta',
  name: 'TEMPESTA GP',
  cls: 'GP',
  engineLabel: '1000 cm³ · V4',
  // Shown on the GARAGE card (CREDITS.md).
  credit: {
    de: '3D-Modell: Kenny Vertex (Sketchfab) · CC BY 4.0 · umgestaltet',
    en: '3D model: Kenny Vertex (Sketchfab) · CC BY 4.0 · restyled',
  },
  blurb: {
    de: 'Ein Prototyp mit Flügeln. Das schnellste Bike – und es will ständig steigen.',
    en: 'A winged prototype. The fastest bike – and it never stops wanting to lift.',
  },
  mass: 228,
  power: 188,
  redline: 18000,
  idle: 1700,
  // Worked out from the gearbox below, as for every bike with one.
  gears: [39.42, 50.8, 61.6, 71.42, 80.13, 88],
  gearbox: {
    ratios: [2.50, 1.94, 1.60, 1.38, 1.23, 1.12],
    top: 88,
    primary: 1.0,
    chain: 1.0,
    from: 'geschätzt: MotoGP-Prototyp',
  },
  // The Strada's V4, leaner below 40 % of the revs.
  torqueShape: [
    [0, 0.4],
    [0.2, 0.52],
    [0.4, 0.74],
    [0.55, 0.92],
    [0.7, 1.0],
    [0.82, 1.0],
    [0.92, 0.95],
    [1.0, 0.86],
  ],
  // mu, cgH: below the FUMO's medal pars on every track
  // (tools/circuit/ai.check.js). leanRate 10.8: between the lighter FUMO
  // and the heavier CORSA (not 10.5: slower than the CORSA).
  wheelbase: 1.45,
  cgB: 0.67,
  cgH: 0.60,
  mu: 1.70,
  maxLean: 59,
  leanRate: 10.8,
  brake: 14.0,
  dragTop: 88,
  aero: 0.0016,
  // torque (TORQUE): its mean pull in 2nd at 2000-5000 rpm, 9.79 m/s², over
  // the TERRA's 14.88 (tools/phys/pull.check.js).
  stats: {
    speed: 1.0,
    accel: 1.0,
    torque: 0.66,
    agility: 0.82,
    lean: 0.92,
    brake: 0.95,
  },
  engine: AX.BIKES.strada.engine,
  style: {
    fairing: 'full',
    model: 'gp',
    tail: 'tall',
    exhaust: 'side',
    bars: 'clipon',
    winglets: true,
    scale: 1.0,
  },
};
AX.BIKE_ORDER.splice(AX.BIKE_ORDER.indexOf('fumo') + 1, 0, 'tempesta');

// TERRA 1250, the adventure bike (tools/blender_terra.py): a big boxer
// twin on a restyled CC BY 4.0 model of an adventure tourer (CREDITS.md),
// with our own beak and headlight, a slip-on with two outlets, Basalt grey.
// Heavy (322 kg with the rider), tall (seat 0.91 m), a high CoM, a long
// wheelbase: slower than the sportbikes on a circuit, calm and forgiving on
// the passes.
// The most torque in the game: a front-loaded boxer curve, 0.88 just above
// idle, all of it from 4500 to 5500 rpm, then running out of breath towards
// the limiter (power peaks at about 7800 rpm, 0.66 at 9000). In 2nd at
// 2000-5000 rpm it pulls harder than any other bike
// (tools/phys/pull.check.js); tops out at 196 km/h sitting up, 199 tucked
// in. Wide bars for leverage but a lazy roll rate, a stiff front that
// hardly dives (the Telelever), little engine braking (shaft drive and a
// slipper clutch: engBrake), a steering damper's worth of stability
// (steerDamp), long road-going travel (susp).
AX.BIKES.terra = {
  id: 'terra',
  name: 'TERRA 1250',
  cls: 'Adventure',
  engineLabel: '1254 cm³ · Boxer 2',
  // Shown on the GARAGE card (CREDITS.md).
  credit: {
    de: '3D-Modell: arunachaljob.in (Sketchfab) · CC BY 4.0 · umgestaltet',
    en: '3D model: arunachaljob.in (Sketchfab) · CC BY 4.0 · restyled',
  },
  blurb: {
    de: 'Ein großer Boxer für jede Straße. Schwer und hoch, aber ruhig, gutmütig und mit Schub aus jeder Drehzahl.',
    en: 'A big boxer for every road. Heavy and tall, but calm, forgiving and pulling from any revs.',
  },
  // idle, redline: what its voice is made for (tools/sound/r1250gs).
  mass: 322,
  power: 100,
  redline: 9000,
  idle: 1100,
  // Worked out from the gearbox below, as for every bike with one.
  gears: [18.01, 28.7, 36.29, 42.63, 48.79, 55.3],
  // 1st and 6th as the R 1250 GS; 2nd-5th longer, so 2nd pulls out of a
  // hairpin to 100 km/h without a shift (pull.check.js).
  gearbox: {
    ratios: [2.438, 1.53, 1.21, 1.03, 0.9, 0.794],
    top: 55.3,
    primary: 1.659,
    chain: 2.75,
    from:
        'geschätzt nach BMW R 1250 GS, 2.-5. Gang länger (Kardan statt Kette: chain = Hinterachsübersetzung)',
  },
  torqueShape: [
    [0, 0.85],
    [0.122, 0.88],
    [0.3, 0.95],
    [0.5, 1.0],
    [0.61, 1.0],
    [0.75, 0.92],
    [0.88, 0.8],
    [1.0, 0.66],
  ],
  // mu 1.5: road tyres with a block tread; its AI is as quick as the
  // Duetto on the circuits, a little quicker on the passes.
  // leanRate 7.6, the slowest to tip in: the heaviest bike, a tall CoM, a
  // big front wheel. Not 9.0 (the Duetto's): it felt better 15 % slower.
  // maxLean 53: 62° hung off, past the Duetto (52), short of the sportbikes
  // (56 and up), under the tyres' 56° sitting up.
  wheelbase: 1.5165,
  cgB: 0.70,
  cgH: 0.66,
  mu: 1.5,
  maxLean: 53,
  leanRate: 7.6,
  brake: 12.4,
  dragTop: 55.3,
  // A stiff front that hardly dives (forkMax 0.10 in models.js: the wheel
  // clears the liners), a long soft rear.
  susp: {
    sag: [0.045, 0.06],
    travel: [0.12, 0.19],
    hz: [1.75, 1.5],
    zeta: [0.5, 0.5],
  },
  engBrake: 0.7,
  steerDamp: 0.6,
  stats: {
    speed: 0.56,
    accel: 0.64,
    torque: 1.0,
    agility: 0.66,
    lean: 0.7,
    brake: 0.8,
  },
  // Its own voice: the R 1250 GS synth (AX.ENGINES.r1250, the Boxer class
  // in js/audio.js), played at the idle and redline it was made for
  // (1100 / 9000 rpm).
  engine: AX.ENGINES.r1250,
  // fairing 'naked': the rider sits upright with his elbows out, as on the
  // other tall bikes; the beak is the model's own.
  style: {
    fairing: 'naked',
    model: 'terra',
    tail: 'tall',
    exhaust: 'side',
    bars: 'wide',
    winglets: false,
    scale: 1.0,
  },
};
// Last, after the Rally: the two tall bikes side by side.
AX.BIKE_ORDER.push('terra');

// Smoothstep of x from a to b.
const ss2 = (a, b, x) => {
  if (x <= a) return 0;
  if (x >= b) return 1;
  const t = (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};
/**
 * Two-stroke smoke (bikes with spec.smoke, js/game.js): puffs per second
 * from one pipe end. Most at idle and low revs, a cloud for a second or two
 * after shutting the throttle, a puff when it is opened from low down,
 * hardly any on full throttle in the power band. Smooth in every input (no
 * flicker), at most 18 a second (four ends, 1.6 s each: the particle pool
 * holds a grid of them).
 * @param {number} n Revs as a share of the redline.
 * @param {number} thr Throttle 0..1.
 * @param {number} offT Seconds since the throttle shut.
 * @return {number} Puffs per second.
 */
AX.twoStrokeSmoke = (n, thr, offT) => {
  const ss = ss2;
  const base =
      (12 * (1 - ss(0.15, 0.7, n)) + 3) * (1 - 0.6 * thr * ss(0.5, 0.8, n));
  const off = 10 * (1 - thr) * ss(0, 0.25, offT) * (1 - ss(0.6, 2.0, offT)) *
      ss(0.2, 0.5, n);
  const puff = 4 * thr * (1 - ss(0.25, 0.55, n));
  return Math.min(18, base + off + puff);
};

// The speed at the redline in each gear, from the real gearbox (see
// `gears` at AX.BIKES).
for (const id in AX.BIKES) {
  const b = AX.BIKES[id];
  const gb = b.gearbox;
  if (!gb) continue;
  const last = gb.ratios[gb.ratios.length - 1];
  b.gears = gb.ratios.map((r) => Math.round(gb.top * last / r * 100) / 100);
}

/**
 * The engine's relative torque at revs n, linear between the points of
 * spec.torqueShape; past the redline it falls off steeply.
 * @param {!Object} spec The bike (AX.BIKES entry).
 * @param {number} n Revs as a share of the redline.
 * @return {number} Torque as a share of the peak (0..1).
 */
AX.torqueAt = (spec, n) => {
  const c = spec.torqueShape;
  if (n <= 0) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (n <= c[i][0]) {
      const t = (n - c[i - 1][0]) / (c[i][0] - c[i - 1][0]);
      return c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t;
    }
  }
  return Math.max(0, c[c.length - 1][1] - (n - 1) * 6);
};

// Field of riders; the first is the player. All names, teams and sponsors
// are invented.
AX.RIDERS = [
  // Black leathers, white panels.
  {
    name: 'DU',
    num: 1,
    c1: '#e8372c',
    c2: '#f3f3f0',
    c3: '#141518',
    helmet: '#f4f4f1',
    suit: '#17181b',
  },
  {
    name: 'M. Halvorsen',
    num: 27,
    c1: '#1f6fe0',
    c2: '#ffd23c',
    c3: '#0e1a33',
    helmet: '#ffd23c',
    suit: '#1f6fe0',
  },
  {
    name: 'R. Okafor',
    num: 44,
    c1: '#19b36b',
    c2: '#0c0d0e',
    c3: '#f2f2ee',
    helmet: '#19b36b',
    suit: '#17191c',
  },
  {
    name: 'L. Ferrand',
    num: 9,
    c1: '#f4a21a',
    c2: '#17191c',
    c3: '#ffffff',
    helmet: '#17191c',
    suit: '#f4a21a',
  },
  {
    name: 'T. Sakamoto',
    num: 73,
    c1: '#f2f2ee',
    c2: '#d6243a',
    c3: '#1a2a6b',
    helmet: '#d6243a',
    suit: '#f2f2ee',
  },
  {
    name: 'J. Brandl',
    num: 12,
    c1: '#7b3fe0',
    c2: '#e9e2ff',
    c3: '#15101f',
    helmet: '#e9e2ff',
    suit: '#7b3fe0',
  },
  {
    name: 'A. Moretti',
    num: 58,
    c1: '#11b9c9',
    c2: '#ff5a3c',
    c3: '#0b2226',
    helmet: '#ff5a3c',
    suit: '#11b9c9',
  },
  {
    name: 'K. Lindqvist',
    num: 33,
    c1: '#22252b',
    c2: '#c7f03a',
    c3: '#ffffff',
    helmet: '#c7f03a',
    suit: '#22252b',
  },
  {
    name: 'S. Navarro',
    num: 5,
    c1: '#ff5fa2',
    c2: '#ffffff',
    c3: '#2a1020',
    helmet: '#ffffff',
    suit: '#ff5fa2',
  },
  {
    name: 'P. Dvořák',
    num: 88,
    c1: '#b8862b',
    c2: '#111111',
    c3: '#f6ecd0',
    helmet: '#111111',
    suit: '#b8862b',
  },
];

// Surface ids, indexing AX.SURF_DATA. grip scales the tyres' friction;
// drag and dragV add rolling drag, constant and per m/s (physics.js).
AX.SURF = {
  ROAD: 0,
  KERB: 1,
  GRASS: 2,
  GRAVEL: 3,
  RUNOFF: 4,
  DIRT: 5,
};
AX.SURF_DATA = [
  {name: 'road', grip: 1.00, drag: 0.0, dragV: 0.0},
  {name: 'kerb', grip: 0.92, drag: 0.15, dragV: 0.0},
  {name: 'grass', grip: 0.56, drag: 1.3, dragV: 0.045},
  {name: 'gravel', grip: 0.50, drag: 4.2, dragV: 0.17},
  {name: 'runoff', grip: 0.94, drag: 0.1, dragV: 0.0},
  // Packed dirt on the Motard loop: slides early, still drives.
  {name: 'dirt', grip: 0.74, drag: 0.35, dragV: 0.01},
];

// The weather: what the road is like. The sky is only a look; a wet road is
// the one thing the physics knows. grip scales the tyres' friction for the
// bike (physics.js Bike.gripScale) and the AI's plan (track.speedProfile,
// ai.js) alike.
AX.WEATHER = {
  dry: {grip: 1},
  wet: {grip: 0.8},
};
AX.SKY_WEATHER = {
  violet: 'dry',
  blue: 'dry',
  rain: 'wet',
};
/**
 * The weather a sky brings; a sky we do not know is a dry one.
 * @param {string} sky Sky id.
 * @return {string} 'wet' or 'dry'.
 */
AX.weatherOf = (sky) => (AX.SKY_WEATHER[sky] === 'wet' ? 'wet' : 'dry');
/**
 * The grip factor of a weather (1 when unknown).
 * @param {string} weather 'dry' or 'wet'.
 * @return {number} Grip factor.
 */
AX.gripOf = (weather) => (AX.WEATHER[weather] ? AX.WEATHER[weather].grip : 1);

if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
