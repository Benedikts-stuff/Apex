/* APEX — core: namespace, math helpers, bike + rider data.
   Classic script (works from file://). Also loadable in Node for headless tests. */
(function (root) {
  'use strict';
  const AX = root.AX = root.AX || {};

  AX.G = 9.81;
  AX.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  AX.lerp = (a, b, t) => a + (b - a) * t;
  AX.damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
  AX.smoothstep = (a, b, x) => { const t = AX.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  AX.mod = (n, m) => ((n % m) + m) % m;
  AX.wrapAngle = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
  AX.approach = (cur, target, rateUp, rateDown, dt) => {
    if (cur < target) return Math.min(target, cur + rateUp * dt);
    return Math.max(target, cur - rateDown * dt);
  };

  AX.RNG = function (seed) {
    let s = (seed >>> 0) || 1;
    const f = function () {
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

  AX.formatTime = (t) => {
    if (!isFinite(t) || t == null) return '–:––.–––';
    const m = Math.floor(t / 60), s = t - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(3);
  };
  AX.formatGap = (t) => (t >= 0 ? '+' : '−') + Math.abs(t).toFixed(Math.abs(t) >= 10 ? 1 : 3);

  /* ------------------------------------------------------------------ bikes
     mass incl. rider [kg], power [kW], redline [rpm]
     gears: speed [m/s] reached at redline in each gear. Where a bike brings its gearbox (the real gear ratios of the bike it is
       modelled on, PHYSIK_PLAN.md), the list is worked out from it below: top = the top gear's speed at the redline, kept where it was,
       so the chain is the one that gives this top speed; the gears below follow the real ratios. Real primary and chain are noted.
     cgB: CoM distance ahead of rear contact, cgH: CoM height  -> wheelie threshold = g*cgB/cgH
     leanRate: natural frequency of roll response [rad/s]
     What sets the bikes apart:
       maxLean   how far the bike itself can be laid over before something touches down. The rider's weight to the inside adds up to 9°
                 on top. The supermoto and the 600 reach the limit of their tyres sitting on the bike; the V4 needs some hanging off for
                 that, and the naked twin runs out of ground clearance before it runs out of grip.
       leanRate  how fast it goes from one side to the other: supermoto > 600 > twin > V4
       torqueShape / gears   where the engine pulls: twin and single from the bottom, the 600 only at the top, the V4 everywhere
       stats     what the menu shows (0..1): top speed, thrust, pull from low revs, handling, lean, brakes
     engine: firing layout for the sound synth. The top-level values drive the original voice; `multi` (if present) switches the
     bike to the per-cylinder voice in audio.js with its own firing order and tuning. Delete a bike's `multi` block to get its
     original sound back.                                                   */
  AX.BIKES = {
    corsa: {
      id: 'corsa', name: 'CORSA 600', cls: 'Supersport', engineLabel: '599 cm³ · R4',
      blurb: { de: 'Leicht, drehfreudig, messerscharf am Kurveneingang.', en: 'Light, rev-happy and razor sharp on turn-in.' },
      mass: 248, power: 96, redline: 15600, idle: 1350,
      gears: [26.5, 35.5, 43.5, 51, 58, 66],
      gearbox: { ratios: [31 / 12, 32 / 16, 30 / 18, 26 / 18, 27 / 21, 23 / 20], top: 66, primary: 85 / 41, chain: 45 / 16, from: 'Yamaha YZF-R6 2008, Werkstatthandbuch' },
      gearTq: [1.09],   // engine map per gear: the pull at each speed stays what it was before the real gearbox (worked out, PHYSIK_PLAN.md)
      torqueShape: [[0, 0.42], [0.2, 0.5], [0.4, 0.66], [0.55, 0.8], [0.7, 0.93], [0.82, 1.0], [0.92, 0.97], [1.0, 0.86]],
      wheelbase: 1.38, cgB: 0.66, cgH: 0.58, mu: 1.64, maxLean: 60, leanRate: 10.6, brake: 13.4, dragTop: 68,
      stats: { speed: 0.78, accel: 0.7, torque: 0.45, agility: 0.86, lean: 0.9, brake: 0.92 },
      engine: { cyl: 4, fire: [0, 0.25, 0.5, 0.75], rough: 0.05, pipe: 0.0026, bright: 1.25, body: 0.8,
        // inline four, tuned against a recording of a 600 supersport: an even hum at idle, muffled off the throttle, brighter and rougher
        // the harder it revs, an engine-braking howl, and a few deep bangs on the overrun and at the shift
        multi: { fire: [0, 0.25, 0.5, 0.75], rough: 0.02,
          tune: { cg: [1, 0.97, 0.99, 0.96], hd: [0, 0, 0, 0], pulse: 0.0007, header: 0.00075, silencer: 0.0009, boom: 2.4, bark: 0.75, barkHz: 900, crack: 0.6, rasp: 0.02, low: 0.7, intake: 1.5, boxHz: 300, runnerHz: 950, mech: 0.05, whine: 0.003, pops: 0.4, lump: 0, jitter: 0.000005, tail: 0.3, valve: 0.3, tiltHz: 180, gain: 1.3, drive: 1.6, fill: 0.2, step: 0.15, vnoise: 0.01, inoise: 0.03, hiss: 0.004, pack: 0.25, aa: 1, crackRise: 20000, top: 12000, boomHz: 220, barkQ: 0.8, edge: 0.9, tickQ: 1.5, popNoise: 0.2, ceil: 1, soft: 13, cgLoad: 1, dullHz: 1700, throat: 0.4, raspHz: 500, lf: [0.85, -0.5, 0.2, -0.6], lfBand: [350, 800], cgRev: [0.5, 0.82, 0.45], edgeRev: [0.5, 0.85, 0.1], midDip: [1900, -7, 0.9], edgeHz: 2200, motor: 0.3, softRev: 0.25, bang: 0.25, bangBig: 0.6, bangSmall: 0.25, limPop: 0.4, bangTone: 0.25, bangHz: 700, popMs: 4, popBig: 1.5, lfLoad: 1 } } },
      style: { fairing: 'full', model: 'corsa600', tail: 'slim', exhaust: 'under', bars: 'clipon', winglets: false, scale: 0.97 },
      livery: ['#1d52d6', '#f3f4f6', '#0c1428']
    },
    strada: {
      id: 'strada', name: 'STRADA V4', cls: 'Superbike', engineLabel: '998 cm³ · V4',
      blurb: { de: 'Brachiale Leistung. Das Vorderrad will ständig in die Luft.', en: 'Brutal power. The front wheel keeps reaching for the sky.' },
      mass: 276, power: 158, redline: 16000, idle: 1400,
      gears: [29, 39, 48, 56.5, 65, 75],
      gearbox: { ratios: [36 / 15, 34 / 17, 33 / 19, 32 / 21, 30 / 22, 27 / 22], top: 75, primary: 1.80, chain: 42 / 15, from: 'Ducati Panigale V4 R 2023, Datenblatt' },
      torqueShape: [[0, 0.5], [0.2, 0.62], [0.4, 0.8], [0.55, 0.93], [0.7, 1.0], [0.82, 0.99], [0.92, 0.94], [1.0, 0.84]],
      wheelbase: 1.45, cgB: 0.68, cgH: 0.60, mu: 1.62, maxLean: 56, leanRate: 8.0, brake: 13.0, dragTop: 77,
      stats: { speed: 0.98, accel: 0.98, torque: 0.8, agility: 0.6, lean: 0.78, brake: 0.86 },
      gearTq: [0.92, 0.91, 0.97],   // engine map per gear: the 200-section rear can put it down - the pull at each speed stays what it was
      engine: { cyl: 4, fire: [0, 0.125, 0.5, 0.625], rough: 0.09, pipe: 0.0034, bright: 1.0, body: 1.15,
        // 90° V4 with the twin-pulse firing order (0-90-290-380°), two banks with slightly different headers
        multi: { fire: [0, 0.125, 0.4028, 0.5278], rough: 0.09,
          tune: { cg: [1, 0.9, 1, 0.9], hd: [0, 0.00025, 0, 0.00025], pulse: 0.0006, header: 0.00095, silencer: 0.0008, boom: 1.6, bark: 1.3, barkHz: 900, crack: 1, rasp: 0.6, low: 0.5, intake: 0.9, boxHz: 260, runnerHz: 700, mech: 0.8, pops: 1.2, lump: 0.8, jitter: 0.00006, fill: 1, tiltHz: 300, tail: 0.6, valve: 0.6, step: 0.2, gain: 0.8 } } },
      style: { fairing: 'full', model: 'stradav4', tail: 'tall', exhaust: 'side', bars: 'clipon', winglets: true, scale: 1.0 }
    },
    duetto: {
      id: 'duetto', name: 'DUETTO 1200', cls: 'Naked Twin', engineLabel: '1198 cm³ · V2',
      blurb: { de: 'Drehmoment aus dem Keller, breiter Lenker, Wheelie-Maschine.', en: 'Torque from idle, wide bars, a wheelie machine.' },
      mass: 262, power: 92, redline: 10200, idle: 1250,
      gears: [24.5, 33, 41, 48.5, 55.5, 62],
      gearbox: { ratios: [37 / 15, 30 / 17, 27 / 20, 24 / 22, 23 / 24, 22 / 25], top: 62, primary: 61 / 33, chain: 41 / 15, from: 'Ducati Monster 1200 R, Bedienungsanleitung' },
      gearTq: [0.92],   // engine map per gear: the pull at each speed stays what it was before the real gearbox
      torqueShape: [[0, 0.66], [0.2, 0.82], [0.38, 0.97], [0.5, 1.0], [0.65, 0.98], [0.8, 0.92], [0.92, 0.84], [1.0, 0.72]],
      wheelbase: 1.42, cgB: 0.62, cgH: 0.62, mu: 1.52, maxLean: 52, leanRate: 9.0, brake: 12.4, dragTop: 63,
      susp: { sag: [0.035, 0.035], travel: [0.12, 0.13], hz: [1.8, 1.8], zeta: [0.5, 0.5] },      // softer road suspension: dives deeper, bobs a little more (physics.js SUSP)
      stats: { speed: 0.68, accel: 0.72, torque: 0.95, agility: 0.7, lean: 0.66, brake: 0.8 },
      engine: { cyl: 2, fire: [0, 0.375], rough: 0.12, pipe: 0.0046, bright: 0.72, body: 1.5,
        // 90° V-twin: uneven beat, dark and rough, lumpy idle
        multi: { fire: [0, 0.375], rough: 0.12,
          tune: { cg: [1, 0.88], hd: [0, 0.0004], pulse: 0.0009, header: 0.00135, silencer: 0.0011, boom: 1.4, bark: 1.3, barkHz: 620, crack: 1.3, rasp: 0.1, low: 0.55, intake: 1, boxHz: 210, runnerHz: 480, mech: 0.35, pops: 1.3, lump: 1.4, jitter: 0.00003, tail: 0.6, valve: 0.65, fill: 2.2, step: 0.2, gain: 0.62, vnoise: 0.04, inoise: 0.18, hiss: 0.02, top: 9500, pack: 0.25, tickQ: 1.5, edge: 2, popNoise: 0.4, ceil: 1 } } },
      style: { fairing: 'naked', tail: 'slim', exhaust: 'side', bars: 'wide', winglets: false, scale: 1.0 }
    }
  };
  AX.BIKE_ORDER = ['corsa', 'strada', 'duetto'];

  /* Engine sounds that a bike picks up with `engine: AX.ENGINES.single450`.
     single450: 450 cm³ supermoto single, for redline 11500 and idle 1900 (the Motard 450 below uses it). Its `multi` block runs
     it on the per-cylinder voice with one cylinder, tuned against a recording of a motocross single at full throttle; eqRev keeps
     the idle thump free of that colouring. The top-level values (kind 'single') are the first version and stay its original voice. */
  AX.ENGINES = {
    single450: { cyl: 1, kind: 'single', fire: [0], rough: 0.14, pipe: 0.004, bright: 1, body: 1, tune: {},
      multi: { fire: [0], rough: 0.14,
        tune: { aa: 1, valve: 0.85, norm: 1, eq: [[255, 8, 2.2], [90, -6, 1.4], [520, -8, 1.4], [1150, -4, 1], [4500, -4, 1]], motor: 0.3, motorF: 0.6, ceil: 1, eqRev: [0.22, 0.5, 0] } } }
  };

  /* The supermoto: a light 450 single on 17-inch slicks. Its model has no instruments (style.dash) and brings its own colours. */
  AX.BIKES.supermoto = {
    id: 'supermoto', name: 'MOTARD 450', cls: 'Supermoto', engineLabel: '449 cm³ · 1 Zyl.',
    blurb: { de: 'Federleicht und wendig. Wenig Topspeed, aber quer durch jede Kehre.', en: 'Featherweight and nimble. Not much top speed, but sideways through every hairpin.' },
    mass: 190, power: 46, redline: 11500, idle: 1900,
    gears: [17.5, 23.5, 29.5, 35.5, 41, 47],
    gearbox: { ratios: [31 / 18, 29 / 20, 27 / 22, 25 / 24, 23 / 26], top: 47, primary: 74 / 29, chain: 52 / 14, from: 'KTM 450 SMR, Bedienungsanleitung' },
    gearTq: [1.22],   // engine map per gear: the long first gear of the five pulls as the old first did
    torqueShape: [[0, 0.74], [0.2, 0.92], [0.4, 1.0], [0.55, 1.0], [0.7, 0.94], [0.82, 0.86], [0.92, 0.78], [1.0, 0.68]],
    wheelbase: 1.47, cgB: 0.64, cgH: 0.60, mu: 1.62, maxLean: 61, leanRate: 11.2, brake: 13.2, dragTop: 45,
    susp: { sag: [0.05, 0.06], travel: [0.17, 0.19], hz: [1.6, 1.6], zeta: [0.45, 0.45] },      // long-travel off-road suspension: sits in deep, dives far, soaks up bumps
    backIn: { k: 1.1, v: [5, 10], hold: 0.36, rear: 1.0, eng: 1.2, stoppie: 0.15, lock: 0.3, rb: 2.6 },   // made for backing in: the rear stays down on the brakes and comes round early, at low speed too
    stats: { speed: 0.4, accel: 0.55, torque: 0.88, agility: 1.0, lean: 1.0, brake: 0.9 },
    engine: (AX.ENGINES && AX.ENGINES.single450) || { cyl: 1, fire: [0], rough: 0.14, pipe: 0.004, bright: 1, body: 1 },
    style: { fairing: 'naked', model: 'supermoto', tail: 'slim', exhaust: 'side', bars: 'wide', winglets: false, scale: 1.0, dash: false }
  };
  AX.BIKE_ORDER.push('supermoto');

  /* The adventure bike: a Ténéré 700 (tools/blender_tenere.py) - a 689 cm³ parallel twin on a 21-inch front wheel and knobbly tyres, long-travel
     suspension, a rally tower with four lights and a tall screen; its dash sits in the tower (models.js SPRUNG.tenere.dash). Built for the Dakar map. */
  AX.BIKES.tenere = {
    id: 'tenere', name: 'TÉNÉRÉ 700', cls: 'Adventure', engineLabel: '689 cm³ · 2 Zyl.',
    blurb: { de: 'Hoch, lang und unerschütterlich. Auf Stollenreifen wenig Grip auf Asphalt, dafür geht sie überall.', en: 'Tall, long and unflappable. Little grip on tarmac from the knobbly tyres, but it goes anywhere.' },
    mass: 285, power: 54, redline: 10000, idle: 1350,
    gears: [20.8, 27.9, 36.3, 45.6, 54.3, 61.5],
    gearbox: { ratios: [37 / 13, 34 / 16, 31 / 19, 26 / 20, 24 / 22, 27 / 28], top: 61.5, primary: 77 / 40, chain: 46 / 15, from: 'Yamaha Ténéré 700, Bedienungsanleitung' },
    gearTq: [1.0],
    torqueShape: [[0, 0.72], [0.2, 0.86], [0.4, 0.97], [0.55, 1.0], [0.7, 0.98], [0.82, 0.93], [0.92, 0.84], [1.0, 0.72]],
    wheelbase: 1.59, cgB: 0.62, cgH: 0.68, mu: 1.32, maxLean: 47, leanRate: 7.6, brake: 11.0, dragTop: 53,
    susp: { sag: [0.06, 0.07], travel: [0.21, 0.20], hz: [1.45, 1.5], zeta: [0.5, 0.5] },      // 210 / 200 mm of travel: soft and long, it sits deep and dives far
    stats: { speed: 0.5, accel: 0.56, torque: 0.9, agility: 0.55, lean: 0.5, brake: 0.7 },
    engine: { cyl: 2, fire: [0, 0.375], rough: 0.1, pipe: 0.005, bright: 0.6, body: 1.4,
      // 270° crank parallel twin: the beat of a 90° V-twin, softer and more muffled through the long pipe
      multi: { fire: [0, 0.375], rough: 0.1,
        tune: { cg: [1, 0.9], hd: [0, 0.0003], pulse: 0.001, header: 0.0014, silencer: 0.0014, boom: 1.2, bark: 1.0, barkHz: 560, crack: 1.0, rasp: 0.08, low: 0.6, intake: 0.9, boxHz: 200, runnerHz: 440, mech: 0.3, pops: 0.8, lump: 1.2, jitter: 0.00003, tail: 0.6, valve: 0.6, fill: 2.0, step: 0.2, gain: 0.58, vnoise: 0.04, inoise: 0.15, hiss: 0.02, top: 10000, pack: 0.25, tickQ: 1.5, edge: 1.8, popNoise: 0.35, ceil: 1 } } },
    style: { fairing: 'naked', model: 'tenere', tail: 'slim', exhaust: 'side', bars: 'wide', winglets: false, scale: 1.0 }
  };
  AX.BIKE_ORDER.push('tenere');

  /* the speed at the redline in each gear, from the real gearbox (see `gears` above) */
  for (const id in AX.BIKES) {
    const b = AX.BIKES[id], gb = b.gearbox; if (!gb) continue;
    const last = gb.ratios[gb.ratios.length - 1];
    b.gears = gb.ratios.map((r) => Math.round(gb.top * last / r * 100) / 100);
  }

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

  /* Field of riders. All names, teams and sponsors are invented. */
  AX.RIDERS = [
    { name: 'DU',          num: 1,  c1: '#e8372c', c2: '#f3f3f0', c3: '#141518', helmet: '#f4f4f1', suit: '#17181b' },      // black leathers, white panels
    { name: 'M. Halvorsen', num: 27, c1: '#1f6fe0', c2: '#ffd23c', c3: '#0e1a33', helmet: '#ffd23c', suit: '#1f6fe0' },
    { name: 'R. Okafor',    num: 44, c1: '#19b36b', c2: '#0c0d0e', c3: '#f2f2ee', helmet: '#19b36b', suit: '#17191c' },
    { name: 'L. Ferrand',   num: 9,  c1: '#f4a21a', c2: '#17191c', c3: '#ffffff', helmet: '#17191c', suit: '#f4a21a' },
    { name: 'T. Sakamoto',  num: 73, c1: '#f2f2ee', c2: '#d6243a', c3: '#1a2a6b', helmet: '#d6243a', suit: '#f2f2ee' },
    { name: 'J. Brandl',    num: 12, c1: '#7b3fe0', c2: '#e9e2ff', c3: '#15101f', helmet: '#e9e2ff', suit: '#7b3fe0' },
    { name: 'A. Moretti',   num: 58, c1: '#11b9c9', c2: '#ff5a3c', c3: '#0b2226', helmet: '#ff5a3c', suit: '#11b9c9' },
    { name: 'K. Lindqvist', num: 33, c1: '#22252b', c2: '#c7f03a', c3: '#ffffff', helmet: '#c7f03a', suit: '#22252b' },
    { name: 'S. Navarro',   num: 5,  c1: '#ff5fa2', c2: '#ffffff', c3: '#2a1020', helmet: '#ffffff', suit: '#ff5fa2' },
    { name: 'P. Dvořák',    num: 88, c1: '#b8862b', c2: '#111111', c3: '#f6ecd0', helmet: '#111111', suit: '#b8862b' }
  ];

  AX.SURF = { ROAD: 0, KERB: 1, GRASS: 2, GRAVEL: 3, RUNOFF: 4, DIRT: 5 };
  AX.SURF_DATA = [
    { name: 'road',   grip: 1.00, drag: 0.0, dragV: 0.0 },
    { name: 'kerb',   grip: 0.92, drag: 0.15, dragV: 0.0 },
    { name: 'grass',  grip: 0.56, drag: 1.3, dragV: 0.045 },
    { name: 'gravel', grip: 0.50, drag: 4.2, dragV: 0.17 },
    { name: 'runoff', grip: 0.94, drag: 0.1, dragV: 0.0 },
    { name: 'dirt',   grip: 0.74, drag: 0.35, dragV: 0.01 }      // packed dirt on the Motard loop: slides early, still drives
  ];

  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
