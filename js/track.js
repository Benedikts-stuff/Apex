/**
 * @fileoverview APEX track: spline circuits, surfaces, barriers, racing line,
 * speed profile.
 *
 * No rendering code in here: it is shared by the game, the AI and headless
 * tests.
 */
(function(root) {
'use strict';
const AX = root.AX;
const {clamp, mod, SURF} = AX;

// Circuits are original layouts. Coordinates in metres, x = east, z = south,
// driven clockwise unless a track says otherwise. pts[0] is the start/finish
// line, on the main straight.
// The tracks, each added below. The old circuits Kiefernring, Hafenkurs and
// Alpenspeedway live on in tools/phys/oldtracks.js, for the physics tests
// only.
AX.TRACKS = {};
/**
 * Builds a polyline from turtle moves, a point about every 4 m.
 * @param {number} x Start x [m].
 * @param {number} z Start z [m].
 * @param {number} h Start heading [rad]: 0 = east (+x), growing towards +z
 *     (south), so a positive turn is a right-hander.
 * @param {!Array<!Array<string|number>>} segs The moves: ['S', length [m]]
 *     goes straight, ['T', angle [degrees], radius [m]] turns on an arc.
 * @return {!Array<!Array<number>>} The points [x, z], the start included.
 */
function turtle(x, z, h, segs) {
  const P = [[x, z]];
  const step = 4;
  for (const s of segs) {
    if (s[0] === 'S') {
      const n = Math.max(1, Math.round(s[1] / step));
      for (let k = 0; k < n; k++) {
        x += Math.cos(h) * s[1] / n;
        z += Math.sin(h) * s[1] / n;
        P.push([x, z]);
      }
    } else {
      const ang = s[1] * Math.PI / 180;
      const R = s[2];
      const n = Math.max(2, Math.round(Math.abs(ang) * R / step));
      for (let k = 0; k < n; k++) {
        h += ang / n;
        x += Math.cos(h) * Math.abs(ang) * R / n;
        z += Math.sin(h) * Math.abs(ang) * R / n;
        P.push([x, z]);
      }
    }
  }
  return P;
}
AX.TRACKS.pass = {
  id: 'pass',
  name: 'SCHWARZHORNPASS',
  sub: {de: 'Bergrennen · 10 Kehren', en: 'Hill climb · 10 hairpins'},
  width: 7.2,
  theme: 'pass',
  seed: 51,
  open: true,
  baseH: 0,
  stream: true,
  // Grade (rise per metre) by distance from the bottom.
  grade: [[420, 0.045], [1700, 0.085], [2150, 0.065], [99999, 0.02]],
  // The tarmac is not glassy: low waves everywhere (base [m], their lengths
  // baseLam [m]); shorter ones where braking has broken it up (waves:
  // [from, to, size] in metres from the bottom); swells ([where, height,
  // half-width]) that lift the front coming out of a hairpin, and the crest
  // below the finish that the fast bikes leave the road over.
  rough: {
    base: 0.004,
    baseLam: [14, 31],
    wavesLam: [6.5, 12],
    waves: [[585, 640, 0.007], [1270, 1340, 0.007], [1490, 1545, 0.007]],
    swells: [
      [955, 0.06, 6.5],
      [1160, 0.06, 6.5],
      [1605, 0.06, 6.5],
      [2075, 0.4, 14],
    ],
  },
  build: () => turtle(
      0, 0, -Math.PI / 2,
      [
        // Lower part: flowing S-bends through the forest, never a long view
        // ahead.
        ['S', 70],  ['T', 40, 70],   ['S', 15],  ['T', -55, 55],
        ['S', 35],  ['T', 70, 48],   ['S', 25],  ['T', -60, 60],
        ['S', 20],  ['T', 45, 80],   ['S', 45],  ['T', 50, 42],
        ['S', 120], ['T', -180, 16], ['S', 60],  ['T', 9, 140],
        ['S', 40],  ['T', -9, 140],  ['S', 60],  ['T', 180, 15],
        ['S', 140], ['T', -180, 17], ['S', 55],  ['T', -8, 150],
        ['S', 30],  ['T', 8, 150],   ['S', 60],  ['T', 180, 14],
        ['S', 160], ['T', -180, 16], ['S', 100], ['T', 60, 55],
        ['S', 90],  ['T', -80, 45],  ['S', 60],  ['T', 40, 70],
        ['S', 120], ['S', 160],
      ]),
};
// Waldring: a closed circuit in the same golden-hour forest as the pass,
// driven anticlockwise (mostly left-handers). The turtle pieces were solved
// so the lap closes (tools: two straights, the uphill one and the end of the
// main straight).
// elev: road height [m] by distance from the start line, joined smoothly
// round the lap; the crest after T4 lifts the bikes.
AX.TRACKS.waldring = {
  id: 'waldring',
  name: 'WALDRING',
  sub: {
    de: 'Rundkurs · 3,0 km · 10 Kurven',
    en: 'Circuit · 3.0 km · 10 corners',
  },
  width: 11,
  theme: 'forest',
  seed: 61,
  styled: true,
  pair: 'waldmoto',
  // The asphalt apron (SURF.RUNOFF, its outer half painted green) behind the
  // outside kerbs, as on the new circuits. The kerbs stay as they were (no
  // def.kerbs); the barriers move out only where an apron needs the room
  // (_zones), the gravel goes behind it (_aprons).
  apron: 5,
  // The photo point: a camera on a tripod on the inside of T10, just behind
  // the rail at the exit; the rider leans towards it. fire: where the
  // shutter goes, stand: where the tripod is, side: -1 left / +1 right,
  // back: how far behind the rail.
  photo: {
    fire: 2512,
    stand: 2534,
    side: -1,
    back: 1.4,
    name: {de: 'KURVE 10', en: 'TURN 10'},
  },
  elev: [
    [0, 0],     [250, -4],  [340, -5],  [450, 1],   [560, 9],
    [720, 19],  [860, 26],  [960, 30],  [1080, 29], [1300, 33],
    [1500, 37], [1650, 40], [1730, 39], [1860, 32], [2000, 22],
    [2150, 12], [2300, 5],  [2500, 0],  [2720, -2],
  ],
  rough: {base: 0.004, baseLam: [14, 31], swells: [[960, 0.32, 12]]},
  // Corners (start of the turn in metres from the line): T1 300, T2 412,
  // T3 509, esses 633-822, T4 868, T5 1162, T5b 1505, T6 1665,
  // chicane 1791-1845, T8b 1995, T9 2110-2229, T10 2369-2543.
  build: () =>
      turtle(
          0, 0, 0,
          [
            ['S', 300], ['T', -150, 20], ['S', 60],      ['T', 80, 55],
            ['S', 20],  ['T', -62, 50],  ['S', 70],      ['T', 38, 120],
            ['S', 30],  ['T', -38, 120], ['S', 45.58],   ['T', -45, 170],
            ['S', 160], ['T', 40, 220],  ['S', 190],     ['T', -50, 80],
            ['S', 90],  ['T', -110, 24], ['S', 80],      ['T', 50, 24],
            ['S', 12],  ['T', -55, 22],  ['S', 150],     ['T', 95, 45],
            ['S', 40],  ['T', -50, 60],  ['S', 30],      ['T', -38, 55],
            ['S', 140], ['T', -20, 400], ['T', -45, 45], ['S', 439.87],
          ])
          .slice(0, -1),
};
// Waldring Motard: from the start line along the main straight, off to the
// left into the infield (tight 90s, two hairpins, a packed-dirt section with
// a small tabletop, a snake of tight corners, a long run west and a hairpin
// back onto the circuit just before T10). It shares the main straight and
// T10 with the Waldring and takes its heights from it (heightsFrom).
// dirt / jump: in metres from the start line; jump = [start of the ramp,
// up, flat top, down, height].
AX.TRACKS.waldmoto = {
  id: 'waldmoto',
  name: 'WALDRING MOTARD',
  sub: {
    de: 'Motard-Runde · 1,6 km · Schotter und Sprung',
    en: 'Motard loop · 1.6 km · dirt and a jump',
  },
  width: 11,
  theme: 'forest',
  seed: 62,
  styled: true,
  pair: 'waldring',
  heightsFrom: 'waldring',
  dirt: [366, 448],
  jump: [390, 7, 7, 9, 0.85],
  // A tight supermoto course: the barriers at most 15 m out from the centre
  // line wherever it does not run on the Waldring's road.
  runoff: 15,
  rough: {base: 0.004, baseLam: [14, 31]},
  build: () => {
    const P = AX.TRACKS.waldring.build();
    const n = P.length;
    const ib = 30;
    const ir = 621;
    const h0 =
        Math.atan2(P[ib + 1][1] - P[ib - 1][1], P[ib + 1][0] - P[ib - 1][0]);
    const inf = turtle(P[ib][0], P[ib][1], h0, [
      ['T', -90, 14], ['S', 40],       ['T', -90, 14],  ['S', 50],
      ['T', 170, 11], ['S', 30],       ['T', -170, 11], ['S', 25],
      ['S', 75],      ['T', -70, 22],  ['S', 30],       ['T', 120, 13],
      ['S', 35],      ['T', -100, 15], ['S', 60],       ['T', 85, 16],
      ['S', 40],      ['T', -35, 30],  ['S', 287.12],   ['T', -131.29, 13],
      ['S', 28.2],
    ]);
    return P.slice(0, ib + 1).concat(inf.slice(1, -1), P.slice(ir));
  },
};
// Capo Vento: a closed circuit on a cliff-top coast, driven clockwise. The
// long main straight has a kink and, before its braking point, a crest
// (Il Faro's swell); a hard stop into a right hairpin, La Vela (a medium
// left) down the east side, Il Carrubo (right) and a steep climb (12 %) up
// to the sweeper La Scogliera, on through it at 5 % onto the level top of
// Il Tuffo (the braking zone) and over its blind crest into a left and at
// once a right plunging 16 m; downhill to the two quick rights of
// I Gemelli, back up the west side through Lo Scoglio (left) and La Salina
// (right) to the harbour and Il Porto, a right-left that can be cut over its
// kerbs and the apron on its insides.
// Solved so the lap closes (tools/circuit/lib.js closeLap: the run from
// I Gemelli to Lo Scoglio and the straight from Il Porto to the line).
// elevLen is the built length, so elev, swells, cut and turns are metres
// from the line.
AX.TRACKS.capovento = {
  id: 'capovento',
  name: 'CAPO VENTO',
  sub: {de: 'Rundkurs · 3,2 km · 9 Kurven', en: 'Circuit · 3.2 km · 9 corners'},
  width: 12,
  theme: 'forest',
  seed: 71,
  styled: true,
  elevLen: 3163.7,
  // Il Tuffo (1330-1727): the climb goes on through La Scogliera at 5 % and
  // rounds off (tightest at 1432 m: R about 1.5 km on the smooth line,
  // 0.9-1.1 km on the road as ridden with its fine waves; 0.24-0.27 g off at
  // the AI's 49 m/s there, under power) onto a level top from 1490 m, where
  // the bikes brake for the turn. The blind crest rounds over at the end of
  // the braking zone, its radius tightening with the speed (about 800 m at
  // 1560, 400-350 m at 1590-1615). While the AI is on the brakes
  // (1480-1594 m) the road takes at most 0.19 g off it (1571 m, 28 m/s,
  // R about 430 m as ridden), 0.21 g just after (1617 m, 28 m/s, under
  // power). Then on into the plunge at 17 % (1625-1665), which rounds out
  // (a dip, R 350-750 m) onto the run to I Gemelli.
  // Keys every 10 m over the brow and the plunge, further apart only on the
  // level top (unevenly spaced keys where the road is not level make
  // Catmull-Rom kink the grade); 1695-1727 fitted so the run-out has no
  // crest where it meets the old line (1907 m on).
  // No rise in the braking zone itself: 4 m at up to 8 % (1482-1552) onto a
  // crest of R 265 m made bikes braked over it at 35-55 m/s 0.4-1 g lighter;
  // the rear, unloaded by the brakes, left the road (2-14 cm for the AI, up
  // to 1 m flat out) with the front pressed down: the stoppie look
  // (tools/circuit/brake.check.js).
  elev: [
    [0, 8],        [150, 9],      [265, 13],     [400, 9.5],    [527, 5.5],
    [600, 4],      [690, 5],      [971, 20],     [1084, 24],    [1130, 27],
    [1230, 38],    [1330, 43],    [1420, 47.1],  [1500, 48],    [1535, 48],
    [1550, 48],    [1555, 48],    [1565, 47.94], [1575, 47.69], [1585, 47.24],
    [1595, 46.56], [1605, 45.6],  [1615, 44.36], [1625, 42.84], [1635, 41.14],
    [1645, 39.44], [1655, 37.74], [1665, 36.04], [1675, 34.38], [1685, 33.03],
    [1695, 31.93], [1705, 31.08], [1715, 30.25], [1727, 29.55], [1907, 25],
    [2100, 20],    [2290, 15],    [2463, 8],     [2608, 2],     [2789, 0.3],
    [2853, 0],     [2930, 1.2],   [3050, 5],     [3115, 7.6],
  ],
  // Il Faro's crest before the braking point ([where, height, half-width]),
  // on top of the brow of the main straight: the bikes go light, the
  // quickest lift the front for a moment (tools/circuit/ai.check.js).
  // Higher or narrower and they fly: 0.7 m over 14 m throws every bike
  // 0.5-0.9 s with both wheels off at 55-60 m/s.
  rough: {base: 0.004, baseLam: [14, 31], swells: [[265, 0.4, 40]]},
  kerbs: {in : [2.0, 3.0], out: [1.5, 2.4]},
  apron: 5,
  cut: [[2784, 2858]],  // Il Porto, entry to exit
  // The coast look (js/passstyle.js LOOKS.coast) and the sea below the
  // cliffs on the downhill (south) side, 12 m under the harbour
  // (Track._seaSetup: the brow at least 40 m from the centre line, and 15 m
  // past every barrier). head: the headland under the lighthouse behind
  // Il Faro, its top 24 m up, seen whole from the main straight
  // (Track._headSetup).
  look: 'coast',
  land: {sea: {side: -1, level: -12, from: 40}, head: {at: 'IL FARO', y: 24}},
  turns: [
    [527, 'IL FARO'],
    [620, 'LA VELA'],
    [971, 'IL CARRUBO'],
    [1322, 'LA SCOGLIERA'],
    [1580, 'IL TUFFO'],
    [1907, 'I GEMELLI'],
    [2463, 'LO SCOGLIO'],
    [2608, 'LA SALINA'],
    [2789, 'IL PORTO'],
  ],
  // tools/circuit/check.js: icons = [name, from, to, rise min, max [m],
  // steepest grade min, max (signed, - = down)].
  // tools/circuit/ai.check.js: over Il Faro's crest (215-345 m) the strada's
  // and the saetta's fronts lift 0.05-0.3 s; nowhere on the lap both wheels
  // off longer than 0.3 s (both, crests; flags given on the command line
  // win). Not the tempesta: like the fumo it lifts its front there under
  // power for about 1 s, a wheelie, not the crest (as the fumo, it has no
  // front gate):
  //     node tools/circuit/ai.check.js capovento [--wet]
  //     (= --max-both 0.3 --front-off 0.05,0.3 --at 215,345)
  target: {
    km: 3.2,
    relief: 45,
    icons: [
      ['IL FARO', 265, 560, -10, -4, -0.07, -0.01],
      ['IL TUFFO', 1552, 1692, -18, -15, -0.18, -0.12],
      ['I GEMELLI', 1907, 2290, -14, -4, -0.08, -0.01],
    ],
    both: 0.3,
    crests: [{
      name: 'IL FARO',
      at: [215, 345],
      front: [0.05, 0.3],
      of: ['strada', 'saetta'],
    }],
    // tools/circuit/brake.check.js: braking hard into Il Tuffo, the rear no
    // further up than on a flat road (taken over from the AI at 1460 m,
    // braked at 1480-1540 m at its speed and at 1480/1500 m flat out, off at
    // its speed at the turn):
    //     node tools/circuit/brake.check.js capovento
    brakes: [{
      name: 'IL TUFFO',
      from: 1460,
      at: [1480, 1500, 1520, 1540],
      flat: [1480, 1500],
      to: 1580,
      out: 1600,
    }],
  },
  build: () => turtle(
                   0, 0, 0,
                   [
                     ['S', 120], ['T', 8, 600],   ['S', 330],    ['T', 175, 16],
                     ['S', 40],  ['T', -82, 47],  ['S', 281],    ['T', 110, 59],
                     ['S', 238], ['T', -53, 164], ['S', 106],    ['T', -82, 35],
                     ['S', 10],  ['T', 82, 35],   ['S', 217],    ['T', 78, 119],
                     ['S', 63],  ['T', 78, 116],  ['S', 173.11], ['T', -91, 66],
                     ['S', 40],  ['T', 137, 38],  ['S', 90],     ['T', 70, 20],
                     ['S', 15],  ['T', -70, 20],  ['S', 310.63],
                   ])
                   .slice(0, -1),
};
// Mesa Roja: a closed circuit in a red sandstone canyon, driven
// anticlockwise. The main straight ends in La Mesa, a right-left that can be
// cut over its kerbs and the apron on its insides; El Coyote (a medium left)
// drops into the dip at the foot of La Pared, a left-right-left that climbs
// 28 m at up to 16 % to a blind crest; the long right El Mirador on the way
// up to the plateau, the tight left La Cueva and the straight with El Salto,
// where the road climbs over a sandstone ridge and the bikes fly off its
// crest; Las Agujas (left), then Los Buitres, two lefts and a fast right
// that falls away over a crest; down through El Arroyo (right) to
// La Cantera, the long left onto the main straight.
// Solved so the lap closes (tools/circuit/lib.js closeLap: the run from
// Los Buitres to El Arroyo and the one from El Arroyo to La Cantera).
// elevLen is the built length, so elev, swells, cut and turns are metres
// from the line.
AX.TRACKS.mesaroja = {
    id: 'mesaroja', name: 'MESA ROJA', sub: { de: 'Rundkurs · 3,4 km · 10 Kurven', en: 'Circuit · 3.4 km · 10 corners' },
    width: 12, theme: 'forest', seed: 72, styled: true,
    elevLen: 3379.8,
    elev: [[0, 14], [120, 14], [240, 13], [359, 11.5], [452, 11], [561, 10], [632, 5], [692, 1], [722, 0], [752, 2.5], [802, 9.5], [847, 16.4],
      [882, 21.6], [917, 25], [952, 27.2], [992, 28.2], [1042, 28.2], [1146, 30], [1302, 38], [1447, 44], [1552, 47.5], [1612, 49.6],
      // El Salto: out of La Cueva the road rises on (no dip) and climbs 7.4 m
      // from 1640 onto the ridge (up to 14 %, at 1650-1670), rounds slowly
      // over its crest (1732: so slowly that the bikes stay on it, their
      // fronts light under the drive) and falls away 8 m behind it, first at
      // 5 % (the landing), then down to 10 % (1800-1815), easing at no more
      // than about 0.0012/m back to the line's 4 % by 1870 and 2.5 % past
      // Las Agujas.
      // Keyframes 10 m apart over the ridge and further apart (no more than
      // 1.6 times their neighbour's spacing) out to 2154, so the curve has no
      // kink where they meet the old line (2040 and 2100 are on it as it
      // was). The ridge itself: land.ridge.
      [1620, 49.74], [1630, 49.97], [1640, 50.32], [1650, 51.24], [1660, 52.62], [1670, 53.96], [1680, 55.1], [1690, 56.04], [1700, 56.78],
      [1710, 57.32], [1720, 57.66], [1730, 57.8], [1740, 57.48], [1750, 56.98], [1760, 56.47], [1770, 55.86], [1780, 55.13], [1790, 54.29],
      [1800, 53.33], [1810, 52.33], [1820, 51.36], [1830, 50.51], [1840, 49.77], [1852, 49.03], [1866, 48.37], [1882, 47.7], [1900, 46.95],
      [1922, 46.04], [1947, 45], [1975, 44], [2040, 42.39], [2100, 41],
      [2154, 40], [2241, 38.5], [2334, 38.2], [2402, 33], [2484, 26.5], [2595, 20], [2697, 17], [2795, 15.5], [2964, 14], [3120, 14]],
    // Los Buitres' crest as the fast right falls away: the bikes go light (to
    // about 0.35-0.5 g), no wheel leaves the road. El Salto's brow (1732,
    // 9.5 cm over 5 m: the edge of the ridge's top layer) where the road
    // starts to fall away: off it the bikes fly 0.1-0.4 s, the strada about
    // 0.35 s, dry and wet (target.air). Without it nobody leaves the crest; a
    // crest rounded tightly enough that they do (no brow) throws them anything
    // from nothing to 0.9 s, bike by bike, and keeps their fronts far off the
    // falling road.
    rough: { base: 0.004, baseLam: [14, 31], swells: [[2344, 0.45, 30], [1732, 0.095, 5]] },
    kerbs: { in: [2.0, 3.0], out: [1.5, 2.4] }, apron: 5,
    cut: [[290, 359]],      // La Mesa, entry to exit
    // The canyon look (js/passstyle.js LOOKS.canyon) and its land
    // (Track._landSetup): a sandy floor with low rock steps near the road, a
    // plain beyond with low benches here and there and separate buttes and
    // mesas of 2-3 levels (24-40 m each) from 150 m out; behind the outside
    // barrier of Los Buitres' fast right (the -n side) the ground falling 32 m
    // under the road into a gorge; across El Salto's crest the sandstone ridge
    // the road climbs over (Track._ridgeSetup).
    look: 'canyon', land: { steps: 2.6, mesas: { step: [24, 40], levels: [2, 3], bench: 9, n: 70 }, edge: [2330, 2480, -1, 32],
      ridge: { at: 'EL SALTO', ang: 15, top: [6, 10], out: 300 } },
    turns: [[290, 'LA MESA'], [449, 'EL COYOTE'], [706, 'LA PARED'], [1146, 'EL MIRADOR'], [1551, 'LA CUEVA'], [1732, 'EL SALTO'], [1975, 'LAS AGUJAS'],
      [2154, 'LOS BUITRES'], [2697, 'EL ARROYO'], [2964, 'LA CANTERA']],
    // tools/circuit/check.js: icons = [name, from, to, rise min, max [m],
    // steepest grade min, max (signed, - = down)]. El Salto twice: the climb
    // to the crest, and the fall behind it.
    // tools/circuit/ai.check.js (flags given on the command line win):
    // air = the gates of a jump that is not a def.jump: the flight off
    // El Salto's crest (taking off at 1715-1775) 0.2-0.5 s for the strada and
    // the tempesta, under 0.8 s for every bike; nowhere both wheels off
    // longer. crests: over La Pared's blind crest (its top at about 1000 m;
    // 50 m before it to 80 m after, as ai.check's crest windows) no front off
    // longer than 0.3 s in all, both wheels off no longer than 0.1 s. Lower
    // down, at 874-923 m, the strada lifts its front for about 1.2 s under
    // power on the 16 % climb, the saetta 0.35 s: a wheelie, not the crest,
    // so outside the window.
    //     node tools/circuit/ai.check.js mesaroja [--wet]
    //     (= --air-at 1715,1775 --air 0.2,0.5 --air-max 0.8 --max-both 0.8,
    //     and La Pared)
    target: { km: 3.4, relief: 50, icons: [['LA PARED', 722, 992, 25, 30, 0.15, 0.17], ['EL SALTO', 1640, 1732, 6, 8, 0.12, 0.15],
      ['EL SALTO', 1732, 1840, -9, -6, -0.12, -0.08], ['LOS BUITRES', 2334, 2484, -14, -8, -0.12, -0.05]],
      air: { at: [1715, 1775], flight: [0.2, 0.5], of: ['strada', 'tempesta'], max: 0.8, both: 0.8 },
      crests: [{ name: 'LA PARED', at: [950, 1080], front: [0, 0.3], both: 0.1 }] },
    build: () => turtle(0, 0, 0, [
      ['S', 290], ['T', 70, 20], ['S', 20], ['T', -70, 20], ['S', 90], ['T', -117, 55], ['S', 145],
      ['T', -40, 80], ['S', 19], ['T', 62, 100], ['S', 18], ['T', -42, 100], ['S', 165], ['T', 75, 230], ['S', 104], ['T', -126, 40], ['S', 336],
      ['T', -67, 40], ['S', 133], ['T', -55, 60], ['S', 29], ['T', -38, 65], ['S', 50], ['T', 78, 110], ['S', 212.97], ['T', 59, 95], ['S', 169.16],
      ['T', -149, 60], ['S', 260],
    ]).slice(0, -1),
  };
// Kestrel Downs: a closed circuit over open green hills, driven anticlockwise.
// The main straight climbs at up to 14 % into The Brow, a left hairpin whose
// apex lies on the blind crest; over it and down through The Ribbons, eight
// bends right and left in one run,
// the first wide and quick, tightening to the fourth right, the last three
// short; Drystone (left) onto the long straight, which dips and has a faint
// kink, and the hard stop for Mill Lane (left) at the windmill; up into
// Long Meadow, a long right with three apexes over a hill; Sheepfold, the
// second left hairpin; down through Willow Bend, a quick right-left, and
// Home Farm, the long left onto the main straight.
// Solved so the lap closes (tools/circuit/lib.js closeLap: the straight before
// Home Farm and the one from there to the line). elevLen is the built length,
// so elev and turns are metres from the line.
AX.TRACKS.downs = {
  id: 'downs',
  name: 'KESTREL DOWNS',
  sub: {
    de: 'Rundkurs · 3,5 km · 18 Kurven',
    en: 'Circuit · 3.5 km · 18 corners',
  },
  width: 12,
  theme: 'forest',
  seed: 73,
  styled: true,
  elevLen: 3527.7,
  // The Brow: the climb rounds off right at the hairpin's apex (315 m). From
  // 150-230 m the road is seen only to 270-280 m, short of the turn.
  elev: [
    [0, 14],      [60, 14],    [120, 15.5], [180, 22],   [240, 30],
    [285, 35.5],  [320, 37.5], [355, 37],   [420, 33.5], [520, 28],
    [620, 23],    [720, 18.5], [820, 14.5], [900, 12],   [970, 11],
    [1050, 12.5], [1120, 15],  [1190, 16],  [1290, 16],  [1380, 14],
    [1500, 8],    [1620, 3.5], [1740, 2],   [1860, 4],   [1960, 8],
    [2040, 10],   [2130, 11],  [2230, 15],  [2330, 20],  [2420, 22.5],
    [2520, 22.5], [2620, 21],  [2740, 18],  [2880, 14],  [3000, 12.5],
    [3150, 13],   [3300, 14],
  ],
  rough: {base: 0.004, baseLam: [14, 31]},
  kerbs: {in : [2.0, 3.0], out: [1.5, 2.4]},
  apron: 5,
  barEase: 0.5,
  // The hills look (js/passstyle.js LOOKS.downs): meadows, stone walls, oaks,
  // sheep, the windmill behind Mill Lane.
  look: 'downs',
  turns: [
    [290, 'THE BROW'],
    [384, 'THE RIBBONS'],
    [1293, 'DRYSTONE'],
    [2012, 'MILL LANE'],
    [2317, 'LONG MEADOW'],
    [2610, 'SHEEPFOLD'],
    [2778, 'WILLOW BEND'],
    [3089, 'HOME FARM'],
  ],
  // tools/circuit/check.js: icons = [name, from, to, rise min, max [m],
  // steepest grade min, max (signed, - = down)]. tools/circuit/ai.check.js:
  // no bike has both wheels off the road for longer than both [s].
  target: {
    km: 3.5,
    relief: 36,
    icons: [
      ['THE BROW', 120, 320, 20, 24, 0.12, 0.15],
      ['THE RIBBONS', 384, 960, -26, -22, -0.07, -0.04],
    ],
    both: 0.3,
  },
  build: () =>
      turtle(
          0, 0, 0,
          [
            ['S', 290],      ['T', -140, 20], ['S', 45],      ['T', 85, 105],
            ['S', 18],       ['T', -48, 95],  ['S', 16],      ['T', 56, 85],
            ['S', 16],       ['T', -58, 75],  ['S', 18],      ['T', 50, 78],
            ['T', 48, 54],   ['S', 20],       ['T', -76, 54], ['S', 18],
            ['T', 52, 50],   ['S', 16],       ['T', -52, 58], ['S', 110],
            ['T', -97, 27],  ['S', 330],      ['T', -4, 900], ['S', 280],
            ['T', -108, 24], ['S', 260],      ['T', 56, 74],  ['S', 26],
            ['T', 46, 56],   ['S', 26],       ['T', 50, 84],  ['S', 50],
            ['T', -128, 26], ['S', 110],      ['T', 20, 240], ['S', 30],
            ['T', -20, 240], ['S', 113.28],   ['T', -92, 70], ['S', 326.81],
          ])
          .slice(0, -1),
};
AX.TRACK_ORDER = [
  'pass',
  'waldring',
  'waldmoto',
  'capovento',
  'mesaroja',
  'downs',
  'kesselberg',
  'oberjoch',
];

// Set while an open (A-to-B) road is being built: wr then clamps the index
// instead of wrapping it round the lap.
let OPEN = false;
const wr = (i, n) => (OPEN ? (i < 0 ? 0 : i >= n ? n - 1 : i) : mod(i, n));

// Centripetal Catmull-Rom (Barry-Goldman): the point at t (0..1) between p1
// and p2, written to out.
function catmull(p0, p1, p2, p3, t, out) {
  const a = 0.5;
  const d01 = Math.pow(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), a) || 1e-4;
  const d12 = Math.pow(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), a) || 1e-4;
  const d23 = Math.pow(Math.hypot(p3[0] - p2[0], p3[1] - p2[1]), a) || 1e-4;
  const t0 = 0;
  const t1 = d01;
  const t2 = t1 + d12;
  const t3 = t2 + d23;
  const tt = t1 + (t2 - t1) * t;
  for (let k = 0; k < 2; k++) {
    const A1 = (t1 - tt) / (t1 - t0) * p0[k] + (tt - t0) / (t1 - t0) * p1[k];
    const A2 = (t2 - tt) / (t2 - t1) * p1[k] + (tt - t1) / (t2 - t1) * p2[k];
    const A3 = (t3 - tt) / (t3 - t2) * p2[k] + (tt - t2) / (t3 - t2) * p3[k];
    const B1 = (t2 - tt) / (t2 - t0) * A1 + (tt - t0) / (t2 - t0) * A2;
    const B2 = (t3 - tt) / (t3 - t1) * A2 + (tt - t1) / (t3 - t1) * A3;
    out[k] = (t2 - tt) / (t2 - t1) * B1 + (tt - t1) / (t2 - t1) * B2;
  }
  return out;
}

/**
 * Signed curvature of the circle through three points (a, b, c).
 * @param {number} ax
 * @param {number} az
 * @param {number} bx
 * @param {number} bz
 * @param {number} cx
 * @param {number} cz
 * @return {number} Curvature [1/m], + = right-hand turn (clockwise on
 *     screen); 0 when two points coincide.
 */
function curv3(ax, az, bx, bz, cx, cz) {
  const x1 = bx - ax;
  const z1 = bz - az;
  const x2 = cx - bx;
  const z2 = cz - bz;
  const x3 = cx - ax;
  const z3 = cz - az;
  const den = Math.hypot(x1, z1) * Math.hypot(x2, z2) * Math.hypot(x3, z3);
  return den < 1e-9 ? 0 : 2 * (x1 * z2 - z1 * x2) / den;
}

// Hash of an integer lattice point to 0..1.
function h2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// Value noise on the unit lattice, smoothstep-eased, 0..1.
function vn(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = h2(xi, yi);
  const b = h2(xi + 1, yi);
  const c = h2(xi, yi + 1);
  const d = h2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/**
 * Value noise, three octaves.
 * @param {number} x
 * @param {number} y
 * @return {number} The noise, 0..1.
 */
function vnoise2(x, y) {
  return vn(x, y) * 0.55 + vn(x * 2.03 + 11, y * 2.03 + 5) * 0.3 +
      vn(x * 4.1 + 3, y * 4.1 + 17) * 0.15;
}
/**
 * Ridged noise, four octaves: sharp crests where the value noise crosses
 * its middle.
 * @param {number} x
 * @param {number} y
 * @return {number} The noise, 0 up to at most 1.125 (octave weights 0.6,
 *     0.3, 0.15, 0.075).
 */
function ridge(x, y) {
  let s = 0;
  let a = 0.6;
  let f = 1;
  for (let o = 0; o < 4; o++) {
    s += a * (1 - Math.abs(vn(x * f + o * 13, y * f + o * 7) * 2 - 1)) ** 2;
    a *= 0.5;
    f *= 2.1;
  }
  return s;
}
function lerpN(a, b, t) {
  return a + (b - a) * t;
}
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
// Half the side of the styled world's outer ground (js/passstyle.js
// psCoarse) [m], round the centre of the track's bounds.
const COARSE = 1500;

/**
 * Running mean over 2 * win + 1 samples, wrapped round the lap (clamped at
 * the ends while an open road is being built).
 * @param {!Float32Array|!Array<number>} arr The values; left unchanged.
 * @param {number} win Half-width of the window [samples].
 * @param {number=} passes How many times to apply it (default 1).
 * @return {!Float32Array} The smoothed values.
 */
function smoothLoop(arr, win, passes) {
  const n = arr.length;
  let a = arr;
  let b = new Float32Array(n);
  for (let p = 0; p < (passes || 1); p++) {
    let sum = 0;
    for (let k = -win; k <= win; k++) {
      sum += a[wr(k, n)];
    }
    for (let i = 0; i < n; i++) {
      b[i] = sum / (2 * win + 1);
      sum += a[wr(i + win + 1, n)] - a[wr(i - win, n)];
    }
    const t = a;
    a = b;
    b = (t === arr ? new Float32Array(n) : t);
  }
  return a;
}
/**
 * Running minimum over i - win .. i + win, wrapped like smoothLoop.
 * @param {!Float32Array|!Array<number>} arr The values.
 * @param {number} win Half-width of the window [samples].
 * @return {!Float32Array} The minima.
 */
function minLoop(arr, win) {
  const n = arr.length;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let m = Infinity;
    for (let k = -win; k <= win; k++) {
      const v = arr[wr(i + k, n)];
      if (v < m) m = v;
    }
    out[i] = m;
  }
  return out;
}
/**
 * Running maximum over i - win .. i + win, wrapped like smoothLoop.
 * @param {!Float32Array|!Array<number>} arr The values.
 * @param {number} win Half-width of the window [samples].
 * @return {!Float32Array} The maxima.
 */
function maxLoop(arr, win) {
  const n = arr.length;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let m = -Infinity;
    for (let k = -win; k <= win; k++) {
      const v = arr[wr(i + k, n)];
      if (v > m) m = v;
    }
    out[i] = m;
  }
  return out;
}

/**
 * The K1999 relaxation of a line across the road: offsets that make the
 * curvature change as evenly as it can, each within its sample's bounds
 * (the racing line keeps 1.5 m off the road's edges; tools/circuit widens
 * them over a cut). Coarse to fine: steps of 64 samples down to 1.
 * @param {!Track} t The track (n, px, pz, nx, nz, open).
 * @param {!Float32Array|!Array<number>} lo Lowest offset per sample [m].
 * @param {!Float32Array|!Array<number>} hi Highest offset per sample [m].
 * @return {!Float32Array} Offset d[i] along the right normal [m].
 */
function relaxLine(t, lo, hi) {
  const N = t.n;
  const px = t.px;
  const pz = t.pz;
  const nx = t.nx;
  const nz = t.nz;
  const wr = t.open ? (i) =>
                          (i < 0      ? 0 :
                               i >= N ? N - 1 :
                                        i) :
                      (i) => mod(i, N);
  const d = new Float32Array(N);
  const X = (i) => px[i] + nx[i] * d[i];
  const Z = (i) => pz[i] + nz[i] * d[i];
  const adjust = (i, p, q, target) => {
    const ax = X(p);
    const az = Z(p);
    const bx = X(q);
    const bz = Z(q);
    const ex = bx - ax;
    const ez = bz - az;
    const den = nx[i] * ez - nz[i] * ex;
    let t0 = Math.abs(den) < 1e-6 ?
        d[i] :
        ((ax - px[i]) * ez - (az - pz[i]) * ex) / den;
    t0 = clamp(t0, lo[i], hi[i]);
    const dl = 0.2;
    const kk = curv3(
        ax, az, px[i] + nx[i] * (t0 + dl), pz[i] + nz[i] * (t0 + dl), bx, bz);
    const k0 = curv3(ax, az, px[i] + nx[i] * t0, pz[i] + nz[i] * t0, bx, bz);
    const dk = (kk - k0) / dl;
    let tt = t0;
    if (Math.abs(dk) > 1e-9) tt = t0 + (target - k0) / dk;
    d[i] = clamp(tt, lo[i], hi[i]);
  };
  for (let step = 64; step >= 1; step = step >> 1) {
    const iters = Math.round(60 * Math.sqrt(step));
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < N - (N % step ? step : 0); i += step) {
        const p = wr(i - step);
        const q = wr(i + step);
        const pp = wr(i - 2 * step);
        const qq = wr(i + 2 * step);
        const r0 = curv3(X(pp), Z(pp), X(p), Z(p), X(i), Z(i));
        const r1 = curv3(X(i), Z(i), X(q), Z(q), X(qq), Z(qq));
        const lp = Math.hypot(X(i) - X(p), Z(i) - Z(p));
        const ln = Math.hypot(X(i) - X(q), Z(i) - Z(q));
        adjust(i, p, q, (ln * r0 + lp * r1) / (lp + ln || 1));
      }
    }
    // Interpolate to the half step.
    if (step > 1) {
      const h = step >> 1;
      for (let i = 0; i < N; i += step) {
        const q = wr(i + step);
        const mid = wr(i + h);
        if (mid % step !== 0) {
          d[mid] = clamp((d[i] + d[q]) / 2, lo[mid], hi[mid]);
        }
      }
    }
  }
  return d;
}

/**
 * Test-only (tools/circuit/zones.test.js; check.js judges a cut by
 * cut_still_bends and cut_gain instead): can a chicane between s0 and s1 be
 * cut straight? It cannot when no straight chord from a point across the
 * road, kerb or apron at s0 to one at s1 stays on road, kerb and apron
 * (SURF.ROAD, KERB, RUNOFF) the whole way (ends every 0.5 m across, the
 * chord tried every 0.5 m along).
 * @param {!Track} t The track.
 * @param {number} s0 Chicane start, metres from the line.
 * @param {number} s1 Chicane end, metres from the line.
 * @return {boolean} True when it cannot be cut straight.
 */
function cutNeedsSteering(t, s0, s1) {
  const N = t.n;
  const i0 = mod(Math.round(s0 / t.ds), N);
  const i1 = mod(Math.round(s1 / t.ds), N);
  const ok = (v) => v === SURF.ROAD || v === SURF.KERB || v === SURF.RUNOFF;
  const across = (i) => {
    const out = [];
    for (let d = -(t.hw + 12); d <= t.hw + 12; d += 0.5) {
      if (ok(t.surfaceAt(i, d))) out.push(t.pos(i, d));
    }
    return out;
  };
  const A = across(i0);
  const B = across(i1);
  for (const a of A) {
    for (const b of B) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.ceil(L / 0.5));
      let hint = i0;
      let clear = true;
      for (let k = 1; k < n && clear; k++) {
        const x = a[0] + (b[0] - a[0]) * k / n;
        const z = a[1] + (b[1] - a[1]) * k / n;
        const j = t.nearest(x, z, hint);
        hint = j;
        if (!ok(t.surfaceAt(j, t.lateral(j, x, z)))) clear = false;
      }
      if (clear) return false;
    }
  }
  return true;
}

/**
 * A track built from its def in AX.TRACKS: the centre line sampled about
 * 1 m apart, heights, racing line, surfaces, barriers and land. No
 * rendering; shared by the game, the AI and the headless tests.
 */
class Track {
  /**
   * Wraps a sample index round the lap, or clamps it on an open road.
   * @param {number} i Sample index.
   * @return {number} The index in 0 .. n - 1.
   */
  wr(i) {
    return this.open ? clamp(i, 0, this.n - 1) : mod(i, this.n);
  }
  /**
   * Builds the track.
   * @param {string} id A key of AX.TRACKS; an unknown id builds the pass.
   */
  constructor(id) {
    const def = AX.TRACKS[id] || AX.TRACKS.pass;
    if (def.build && !def.pts) def.pts = def.build();
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.open = !!def.open;
    // real: a real road, its heights, barriers and ground baked from the
    // data.
    this.hw = def.width / 2;
    this.real = !!def.real;
    this.kerbW = this.open ? 0.8 : 1.35;
    OPEN = this.open;
    try {
      this._sample();
      if (this.open) {
        if (this.real) {
          this._heightsGiven();
        } else {
          this._heights();
        }
        this._terrainSetup();
        if (this.def.stream) this._streamSetup();
      } else if (this.def.elev) {
        this._heightsLoop();
        this._terrainSetup();
      } else if (this.def.heightsFrom) {
        this._heightsFrom();
        this._terrainSetup();
      }
      // Before the zones: the circuit's kerbs go where the racing line uses
      // the road's edge.
      this._racingLine();
      this._zones();
      this._closeJunctions();
      if (this.def.dirt) {
        for (let i = 0; i < this.n; i++) {
          if (this.dirtAt(i)) {
            this.kerb[0][i] = this.kerb[1][i] = 0;
            this.kerbWd[0][i] = this.kerbWd[1][i] = 0;
          }
        }
      }
      this._aprons();
      this._corners();
      // After the zones: the coast keeps clear of the barriers, and so does
      // the canyon's land.
      if (this.def.land && this.def.land.sea) this._seaSetup();
      if (this.def.land &&
          (this.def.land.mesas || this.def.land.edge || this.def.land.steps ||
           this.def.land.ridge)) {
        this._landSetup();
      }
    } finally {
      OPEN = false;
    }
    this.startIdx = this.open ? 70 : 0;
    this.finishIdx = this.open ? this.n - 150 : 0;
    this.finishS = this.finishIdx * this.ds;
  }

  // The centre line: def.pts through a centripetal Catmull-Rom spline,
  // resampled evenly (n samples ds apart, about 1 m) and smoothed; then
  // tangents, yaw, curvature k, right normals, bounds and the spatial grid.
  _sample() {
    const P = this.def.pts;
    const n = P.length;
    const dense = [];
    const tmp = [0, 0];
    for (let i = 0; i < (OPEN ? n - 1 : n); i++) {
      const p0 = P[wr(i - 1, n)];
      const p1 = P[i];
      const p2 = P[wr(i + 1, n)];
      const p3 = P[wr(i + 2, n)];
      const seg = Math.max(
          8, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 1.5));
      for (let k = 0; k < seg; k++) {
        catmull(p0, p1, p2, p3, k / seg, tmp);
        dense.push(tmp[0], tmp[1]);
      }
    }
    if (OPEN) dense.push(P[n - 1][0], P[n - 1][1]);
    const m = dense.length / 2;
    const cum = new Float64Array(m + 1);
    for (let i = 0; i < (OPEN ? m - 1 : m); i++) {
      const j = OPEN ? i + 1 : (i + 1) % m;
      cum[i + 1] = cum[i] +
          Math.hypot(
              dense[j * 2] - dense[i * 2], dense[j * 2 + 1] - dense[i * 2 + 1]);
    }
    const L = OPEN ? cum[m - 1] : cum[m];
    const N = Math.round(L);
    const ds = L / N;
    this.length = L;
    this.n = N;
    this.ds = ds;
    let px = new Float32Array(N);
    let pz = new Float32Array(N);
    let seg = 0;
    for (let i = 0; i < N; i++) {
      const s = i * ds;
      while (seg < m - 2 && cum[seg + 1] < s) {
        seg++;
      }
      const t = (s - cum[seg]) / (cum[seg + 1] - cum[seg] || 1);
      const j = OPEN ? Math.min(seg + 1, m - 1) : (seg + 1) % m;
      px[i] = dense[seg * 2] + (dense[j * 2] - dense[seg * 2]) * t;
      pz[i] = dense[seg * 2 + 1] + (dense[j * 2 + 1] - dense[seg * 2 + 1]) * t;
    }
    px = smoothLoop(px, 3, 2);
    pz = smoothLoop(pz, 3, 2);
    this.px = px;
    this.pz = pz;
    const tx = new Float32Array(N);
    const tz = new Float32Array(N);
    const k = new Float32Array(N);
    const yaw = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = wr(i - 1, N);
      const b = wr(i + 1, N);
      let dx = px[b] - px[a];
      let dz = pz[b] - pz[a];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      tx[i] = dx;
      tz[i] = dz;
      yaw[i] = Math.atan2(dz, dx);
      const a3 = wr(i - 3, N);
      const b3 = wr(i + 3, N);
      k[i] = curv3(px[a3], pz[a3], px[i], pz[i], px[b3], pz[b3]);
    }
    this.tx = tx;
    this.tz = tz;
    this.yaw = yaw;
    this.k = smoothLoop(k, 4, 2);
    // Right normal = (-tz, tx).
    this.nx = new Float32Array(N);
    this.nz = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      this.nx[i] = -tz[i];
      this.nz[i] = tx[i];
    }
    let minX = 1e9;
    let maxX = -1e9;
    let minZ = 1e9;
    let maxZ = -1e9;
    for (let i = 0; i < N; i++) {
      minX = Math.min(minX, px[i]);
      maxX = Math.max(maxX, px[i]);
      minZ = Math.min(minZ, pz[i]);
      maxZ = Math.max(maxZ, pz[i]);
    }
    this.bounds = {minX, maxX, minZ, maxZ};
    // Spatial grid of centre-line samples (every second one, 24 m cells).
    const cell = this.cell = 24;
    this.gx0 = minX - 80;
    this.gz0 = minZ - 80;
    this.gw = Math.ceil((maxX - minX + 160) / cell);
    this.gh = Math.ceil((maxZ - minZ + 160) / cell);
    this.grid = new Array(this.gw * this.gh);
    for (let i = 0; i < N; i += 2) {
      const c = this._cell(px[i], pz[i]);
      (this.grid[c] || (this.grid[c] = [])).push(i);
    }
  }
  _cell(x, z) {
    const cx = clamp(Math.floor((x - this.gx0) / this.cell), 0, this.gw - 1);
    const cz = clamp(Math.floor((z - this.gz0) / this.cell), 0, this.gh - 1);
    return cz * this.gw + cx;
  }
  // Distance to the nearest centre-line sample that is at least gap samples
  // away *along* the lap from index i.
  _otherDist(x, z, i, gap) {
    const N = this.n;
    let best = 1e9;
    const cx = clamp(Math.floor((x - this.gx0) / this.cell), 0, this.gw - 1);
    const cz = clamp(Math.floor((z - this.gz0) / this.cell), 0, this.gh - 1);
    for (let a = -2; a <= 2; a++) {
      for (let b = -2; b <= 2; b++) {
        const gx = cx + a;
        const gz = cz + b;
        if (gx < 0 || gz < 0 || gx >= this.gw || gz >= this.gh) continue;
        const list = this.grid[gz * this.gw + gx];
        if (!list) continue;
        for (let q = 0; q < list.length; q++) {
          const j = list[q];
          let dj = Math.abs(j - i);
          dj = Math.min(dj, N - dj);
          if (dj < gap) continue;
          const d = Math.hypot(this.px[j] - x, this.pz[j] - z);
          if (d < best) best = d;
        }
      }
    }
    return best;
  }

  // The sides of an open road: a rail, or a wall (barType 2, a little
  // further out) where the ground 6 m beyond the edge stands more than
  // 0.35 m above the road (cut[s][i], smoothed). No kerbs, no pit lane.
  _zonesOpen() {
    const N = this.n;
    const w = this.hw;
    this.kerb = [new Uint8Array(N), new Uint8Array(N)];
    this.kerbWd = [new Float32Array(N), new Float32Array(N)];
    this.bar = [new Float32Array(N), new Float32Array(N)];
    this.g0 = [new Float32Array(N), new Float32Array(N)];
    this.g1 = [new Float32Array(N), new Float32Array(N)];
    this.barType = [new Uint8Array(N), new Uint8Array(N)];
    this.cut = [new Float32Array(N), new Float32Array(N)];
    this.wallH = [new Float32Array(N), new Float32Array(N)];
    for (let s = 0; s < 2; s++) {
      const sg = s ? 1 : -1;
      const raw = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const off = w + 6;
        const x = this.px[i] + this.nx[i] * sg * off;
        const z = this.pz[i] + this.nz[i] * sg * off;
        raw[i] = this.terrainH(x, z) - this.py[i];
      }
      const c = smoothLoop(raw, 6, 2);
      for (let i = 0; i < N; i++) {
        this.cut[s][i] = c[i];
        this.barType[s][i] = c[i] > 0.35 ? 2 : 0;
        this.bar[s][i] = w + (c[i] > 0.35 ? 1.25 : 1.05);
      }
      this._despeckle(this.barType[s], 14);
      const wh = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        wh[i] =
            this.barType[s][i] === 2 ? clamp(0.7 + c[i] * 0.9, 0.9, 3.4) : 0;
      }
      const whs = smoothLoop(wh, 5, 2);
      for (let i = 0; i < N; i++) {
        this.wallH[s][i] = this.barType[s][i] === 2 ? Math.max(0.8, whs[i]) : 0;
      }
    }
    this.pitFrom = N;
    this.pitTo = 0;
  }

  // ---------- Elevation of an open road: the grade (def.grade) follows the
  // road, flatter in hairpins; the heights integrate it.
  _heights() {
    const N = this.n;
    const ds = this.ds;
    const K = this.k;
    const prof = this.def.grade;
    const g = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const s = i * ds;
      let base = prof[prof.length - 1][1];
      for (let q = 0; q < prof.length; q++) {
        if (s < prof[q][0]) {
          base = prof[q][1];
          break;
        }
      }
      const hp = smoothstep(1 / 60, 1 / 18, Math.abs(K[i]));
      g[i] = base * (1 - hp) + 0.045 * hp;
    }
    const gs = smoothLoop(g, 20, 3);
    const py = new Float32Array(N);
    py[0] = this.def.baseH || 0;
    for (let i = 1; i < N; i++) {
      py[i] = py[i - 1] + gs[i] * ds;
    }
    // Bumps on top (def.rough); the grade the bikes climb against (gr) stays
    // the smooth one.
    const R = this.def.rough;
    if (R) {
      const rng = AX.RNG(this.def.seed * 31 + 7);
      const waves = (lam) => [0, 1, 2].map(
          (k) =>
              [2 * Math.PI / (lam[0] + (lam[1] - lam[0]) * k / 2),
               rng() * 2 * Math.PI, 0.7 + 0.6 * rng()]);
      const sum = (W, s) => {
        let y = 0;
        let a = 0;
        for (const [k, ph, w] of W) {
          y += Math.sin(k * s + ph) * w;
          a += w;
        }
        return y / a;
      };
      const base = waves(R.baseLam);
      const brk = waves(R.wavesLam);
      for (let i = 0; i < N; i++) {
        const s = i * ds;
        let b = R.base * sum(base, s);
        for (const [s0, s1, h] of R.waves || []) {
          if (s > s0 && s < s1) {
            b += h * sum(brk, s) * smoothstep(s0, s0 + 12, s) *
                (1 - smoothstep(s1 - 12, s1, s));
          }
        }
        for (const [sc, h, w] of R.swells || []) {
          const x = (s - sc) / w;
          if (Math.abs(x) < 3.5) b += h * Math.exp(-x * x);
        }
        py[i] += b;
      }
    }
    this.py = py;
    this.gr = gs;
  }
  // Heights round a closed lap: the def's keyframes joined by a periodic
  // Catmull-Rom curve (scaled to the sampled length), then the same fine
  // waves and swells as on the pass. gr is the smooth grade the bikes climb
  // against.
  _heightsLoop() {
    const N = this.n;
    const ds = this.ds;
    const L = this.length;
    const E = this.def.elev;
    const m = E.length;
    const sc = L / (this.def.elevLen || 2983);
    const ks = E.map((e) => e[0] * sc);
    const kh = E.map((e) => e[1]);
    const at = (s) => {
      s = ((s % L) + L) % L;
      let q = m - 1;
      for (let k = 0; k < m; k++) {
        if (ks[k] > s) {
          q = k - 1;
          break;
        }
      }
      const s0 = ks[q];
      const s1 = q + 1 < m ? ks[q + 1] : L + ks[0];
      const f = (s - s0) / (s1 - s0);
      const h0 = kh[(q - 1 + m) % m];
      const h1 = kh[q];
      const h2 = kh[(q + 1) % m];
      const h3 = kh[(q + 2) % m];
      const f2 = f * f;
      const f3 = f2 * f;
      return 0.5 *
          (2 * h1 + (-h0 + h2) * f + (2 * h0 - 5 * h1 + 4 * h2 - h3) * f2 +
           (-h0 + 3 * h1 - 3 * h2 + h3) * f3);
    };
    const base = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      base[i] = at(i * ds);
    }
    const sm = smoothLoop(base, 6, 2);
    const py = new Float32Array(N);
    const gs = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      py[i] = sm[i];
      gs[i] = (sm[wr(i + 1, N)] - sm[wr(i - 1, N)]) / (2 * ds);
    }
    // A tabletop, as on the Motard (gr leaves it out).
    if (this.def.jump) this._jump(py);
    const R = this.def.rough;
    const J = this.def.jump;
    // With a jump the base waves keep off it, so its lip and slopes stay
    // clean: none from the ramp's start to the foot of its down slope, eased
    // in over 10 m either side.
    const calm = J ? (s) => {
      let d = s - J[0];
      if (d > L / 2) d -= L;
      if (d < -L / 2) d += L;
      const e = J[1] + J[2] + J[3];
      return smoothstep(0, 10, d < 0 ? -d : d > e ? d - e : 0);
    } : null;
    if (R) {
      const rng = AX.RNG(this.def.seed * 31 + 7);
      // Whole waves per lap: no step at the line.
      const waves = (lam) => [0, 1, 2].map((k) => {
        const l = lam[0] + (lam[1] - lam[0]) * k / 2;
        const c = Math.max(1, Math.round(L / l));
        return [2 * Math.PI * c / L, rng() * 2 * Math.PI, 0.7 + 0.6 * rng()];
      });
      const sum = (W, s) => {
        let y = 0;
        let a = 0;
        for (const [k, ph, w] of W) {
          y += Math.sin(k * s + ph) * w;
          a += w;
        }
        return y / a;
      };
      const bw = waves(R.baseLam);
      for (let i = 0; i < N; i++) {
        const s = i * ds;
        let b = R.base * sum(bw, s) * (calm ? calm(s) : 1);
        for (const [sc2, h, w] of R.swells || []) {
          let x = (s - sc2 * sc) / w;
          if (x > L / w / 2) x -= L / w;
          if (x < -L / w / 2) x += L / w;
          if (Math.abs(x) < 3.5) b += h * Math.exp(-x * x);
        }
        py[i] += b;
      }
    }
    this.py = py;
    this.gr = gs;
  }
  // Heights of a variant that shares road with another circuit: wherever it
  // is on that circuit's asphalt exactly its heights (so the two roads meet
  // level at the junctions), between them a smooth line along the lap; then
  // the tabletop (def.jump) and the fine waves.
  _heightsFrom() {
    const B = AX.trackOf(this.def.heightsFrom);
    const N = this.n;
    const ds = this.ds;
    const h = new Float32Array(N);
    const known = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      // Over the base circuit's asphalt (running along it or crossing it at
      // a junction) the road is that circuit's road.
      const j = B.nearest(this.px[i], this.pz[i], -1);
      if (Math.abs(B.lateral(j, this.px[i], this.pz[i])) < B.hw &&
          Math.abs(B.along(j, this.px[i], this.pz[i])) < 2.5) {
        h[i] = B.roadY(this.px[i], this.pz[i], j);
        known[i] = 1;
      }
    }
    this.shared = known;
    for (let i = 0; i < N; i++) {
      if (known[i] || !known[wr(i - 1, N)]) continue;
      let k = i;
      while (!known[wr(k, N)]) {
        k++;
      }
      const a = wr(i - 1, N);
      const b = wr(k, N);
      const len = k - i + 1;
      for (let q = i; q < k; q++) {
        const f = (q - i + 1) / len;
        const sf = f * f * (3 - 2 * f);
        h[wr(q, N)] = h[a] + (h[b] - h[a]) * sf;
      }
    }
    const py = smoothLoop(h, 2, 1);
    for (let i = 0; i < N; i++) {
      if (known[i]) py[i] = h[i];
    }
    const gs = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      gs[i] = (py[wr(i + 1, N)] - py[wr(i - 1, N)]) / (2 * ds);
    }
    if (this.def.jump) this._jump(py);
    const R = this.def.rough;
    if (R) {
      const rng = AX.RNG(this.def.seed * 31 + 7);
      const L = this.length;
      const W = [0, 1, 2].map((k) => {
        const l = R.baseLam[0] + (R.baseLam[1] - R.baseLam[0]) * k / 2;
        const c = Math.max(1, Math.round(L / l));
        return [2 * Math.PI * c / L, rng() * 2 * Math.PI, 0.7 + 0.6 * rng()];
      });
      for (let i = 0; i < N; i++) {
        if (known[i]) continue;
        let y = 0;
        let a = 0;
        for (const [k, ph, w] of W) {
          y += Math.sin(k * i * ds + ph) * w;
          a += w;
        }
        py[i] += R.base * y / a;
      }
    }
    this.py = py;
    this.gr = gs;
  }
  // The tabletop def.jump = [start of the ramp, up, flat top, down, height]
  // (metres from the start line) added to the heights py. On a closed lap
  // it runs on across the line (a sample before the ramp's start counts a
  // lap on). jumpY: how much of py it is, per sample (the drawn ground lays
  // it on as an earth body: js/passstyle.js).
  _jump(py) {
    const [s0, up, top, dn, jh] = this.def.jump;
    const N = this.n;
    const ds = this.ds;
    const L = this.length;
    const J = this.jumpY = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let s = i * ds;
      if (!this.open && s < s0) s += L;
      let f = 0;
      // A ramp that is mostly straight: a clean lip.
      if (s > s0 && s < s0 + up) {
        f = smoothstep(s0, s0 + up, s) * 0.35 + (s - s0) / up * 0.65;
      } else if (s >= s0 + up && s <= s0 + up + top) {
        f = 1;
      } else if (s > s0 + up + top && s < s0 + up + top + dn) {
        f = 1 - smoothstep(s0 + up + top, s0 + up + top + dn, s);
      }
      py[i] += J[i] = jh * f;
    }
  }
  /**
   * Height of the road surface under a world point, exactly as the road
   * ribbon shows it: interpolated between the two cross-sections either side
   * of the point. On the inside of a hairpin those sections close up, so the
   * road climbs much faster there than along the centre line. On a real
   * road, off the asphalt, the ground (_offRoad).
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @param {number=} hint A sample index near the point to search around
   *     (-1 for a global search).
   * @return {number} The height [m]; 0 while there are no heights yet.
   */
  roadY(x, z, hint) {
    if (!this.py) return 0;
    const N = this.n;
    let i = this.nearest(x, z, hint);
    if (this.along(i, x, z) < 0) {
      i = this.open ? Math.max(i - 1, 0) : this.wr(i - 1);
    }
    const j = this.open ? Math.min(i + 1, N - 1) : this.wr(i + 1);
    const d0 = Math.max(0, this.along(i, x, z));
    const d1 = Math.max(0, -this.along(j, x, z));
    const f = d0 + d1 > 1e-6 ? d0 / (d0 + d1) : 0;
    const y = this.py[i] + (this.py[j] - this.py[i]) * f;
    return this.real ? y + this._offRoad(i, j, f, x, z) : y;
  }
  // A real road: off the asphalt the wheels ride the ground (groundAt). How
  // far it lies above or below the road's own height, on the point's own
  // side of each of the two cross-sections, eased between them like the
  // road (0 on the asphalt).
  _offRoad(i, j, f, x, z) {
    const a = this.groundAt(i, this.lateral(i, x, z)) - this.py[i];
    const b = this.groundAt(j, this.lateral(j, x, z)) - this.py[j];
    return a + (b - a) * f;
  }
  /**
   * Height of the centre line at sample i, moved along the lap by up to one
   * sample either way (linear).
   * @param {number} i Sample index.
   * @param {number=} along Distance along the lap from sample i [m].
   * @return {number} The height [m]; 0 while there are no heights yet.
   */
  heightAt(i, along) {
    if (!this.py) return 0;
    i = this.wr(i);
    const j = this.open ? Math.min(i + 1, this.n - 1) : this.wr(i + 1);
    const k = this.open ? Math.max(i - 1, 0) : this.wr(i - 1);
    const t = clamp((along || 0) / this.ds, -1, 1);
    return t >= 0 ? this.py[i] + (this.py[j] - this.py[i]) * t :
                    this.py[i] + (this.py[i] - this.py[k]) * t;
  }

  // Where a partner circuit's road leaves this one, a wall of bales closes
  // it off (js/passstyle.js puts it there, WALL out from this circuit's
  // centre line, right across the partner's road). It stops a bike like any
  // barrier. wall[s][i] is how far out a bike can go: the barrier (bar), or
  // nearer, where the line out from the centre first meets the partner's
  // road behind the bales. Physics only; the barriers you see stay where bar
  // has them. A partner copy (AX.trackOf) is never ridden and keeps bar.
  _closeJunctions() {
    const N = this.n;
    this.wall =
        [Float32Array.from(this.bar[0]), Float32Array.from(this.bar[1])];
    if (PAIRING || !this.def.pair || !AX.TRACKS[this.def.pair]) return;
    const P = AX.trackOf(this.def.pair);
    const M = P.n;
    const WALL = this.hw + this.kerbW + 3;
    const half = P.hw + 0.9;
    const on = new Uint8Array(M);
    for (let k = 0; k < M; k++) {
      const j = this.nearest(P.px[k], P.pz[k], -1);
      on[k] = Math.abs(this.along(j, P.px[k], P.pz[k])) < 2.5 &&
              Math.abs(this.lateral(j, P.px[k], P.pz[k])) < WALL ?
          1 :
          0;
    }
    // Behind the bales: the partner's road for 60 m on from each wall
    // (further on it is just some other road beyond the barriers).
    const behind = new Uint8Array(M);
    const mw = (k) => ((k % M) + M) % M;
    for (let k = 0; k < M; k++) {
      if (on[mw(k - 1)] && !on[k]) {
        for (let q = 0; q < 60 && !on[mw(k + q)]; q++) {
          behind[mw(k + q)] = 1;
        }
      }
      if (!on[mw(k - 1)] && on[k]) {
        for (let q = 1; q <= 60 && !on[mw(k - q)]; q++) {
          behind[mw(k - q)] = 1;
        }
      }
    }
    const near = new Uint8Array(N);
    for (let k = 0; k < M; k++) {
      if (behind[k]) {
        const j = this.nearest(P.px[k], P.pz[k], -1);
        if (Math.hypot(this.px[j] - P.px[k], this.pz[j] - P.pz[k]) < 45) {
          for (let o = -45; o <= 45; o++) {
            near[this.wr(j + o)] = 1;
          }
        }
      }
    }
    for (let i = 0; i < N; i++) {
      if (!near[i]) continue;
      for (let s = 0; s < 2; s++) {
        const sg = s ? 1 : -1;
        let hint = -1;
        for (let L = this.hw + this.kerbW; L < this.bar[s][i]; L += 0.25) {
          const x = this.px[i] + this.nx[i] * sg * L;
          const z = this.pz[i] + this.nz[i] * sg * L;
          const k = P.nearest(x, z, hint);
          hint = k;
          if (behind[k] && Math.abs(P.along(k, x, z)) < 2.5 &&
              Math.abs(P.lateral(k, x, z)) < half) {
            this.wall[s][i] = L;
            break;
          }
        }
      }
    }
  }

  // ---------- A real road ----------
  // Everything below comes from the baked def (tools/realroad); nothing is
  // derived.

  /**
   * Road heights and grade from the baked line, plus the ground strip and the
   * photo spot. The baked line has a point every 2 m; Track resamples it to
   * its own length, so baked distance s_b maps to s = s_b / bk with
   * bk = bakedLength / length (baked length = (points - 1) * 2). Edges, strip
   * and photo all go through it.
   * @private
   */
  _heightsGiven() {
    const P = this.def.pts;
    const N = this.n;
    const ds = this.ds;
    const bk = this.bk = ((P.length - 1) * 2) / this.length;
    const py = new Float32Array(N);
    const g = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const f = Math.min(i * ds * bk / 2, P.length - 1);
      const a = Math.floor(f);
      const b = Math.min(a + 1, P.length - 1);
      py[i] = P[a][2] + (P[b][2] - P[a][2]) * (f - a);
    }
    for (let i = 0; i < N; i++) {
      g[i] = (py[Math.min(i + 1, N - 1)] - py[i]) / ds;
    }
    this.py = py;
    this.gr = smoothLoop(g, 10, 3);
    const S = this.def.strip;
    if (S) {
      const bin = typeof Buffer !== 'undefined' ?
          Uint8Array.from(Buffer.from(S.y, 'base64')) :
          Uint8Array.from(atob(S.y), (c) => c.charCodeAt(0));
      const dv = new DataView(bin.buffer);
      const n = bin.length >> 1;
      const v = new Int16Array(n);
      // Little-endian, whatever the machine.
      for (let q = 0; q < n; q++) {
        v[q] = dv.getInt16(q * 2, true);
      }
      this.strip = {
        ds: S.ds,
        step: S.step,
        w: S.w,
        cols: Math.round(2 * S.w / S.step) + 1,
        rows: Math.floor(n / (Math.round(2 * S.w / S.step) + 1)),
        v,
      };
    }
    if (this.def.photo) {
      const ph = this.def.photo;
      this.def = Object.assign({}, this.def, {
        photo:
            Object.assign({}, ph, {fire: ph.fire / bk, stand: ph.stand / bk}),
      });
    }
  }
  /**
   * Barriers from the baked edge runs [s0, s1, side, type, off, verge, surf].
   * Type 6 is a rideable verge and ends at off. A wall run (type 2) carries
   * two more: wallH, its height, and wallHold, whether it holds the hillside
   * (1) or stands on the valley side (0). A rock run (type 3) carries one
   * more, rockNet: 1 where rockfall netting hangs over the face.
   * @private
   */
  _zonesReal() {
    const N = this.n;
    const w = this.hw;
    const bk = this.bk;
    const E = this.def.edges;
    this.kerb = [new Uint8Array(N), new Uint8Array(N)];
    this.kerbWd = [new Float32Array(N), new Float32Array(N)];
    this.bar = [new Float32Array(N), new Float32Array(N)];
    this.g0 = [new Float32Array(N), new Float32Array(N)];
    this.g1 = [new Float32Array(N), new Float32Array(N)];
    this.barType = [new Uint8Array(N), new Uint8Array(N)];
    this.cut = [new Float32Array(N), new Float32Array(N)];
    this.wallH = [new Float32Array(N), new Float32Array(N)];
    this.wallHold = [new Uint8Array(N), new Uint8Array(N)];
    this.rockNet = [new Uint8Array(N), new Uint8Array(N)];
    this.verge = [new Float32Array(N), new Float32Array(N)];
    this.vergeSurf = [new Uint8Array(N), new Uint8Array(N)];
    for (let s = 0; s < 2; s++) {
      const runs = E.filter((e) => e[2] === s).sort((a, b) => a[0] - b[0]);
      let r = 0;
      for (let i = 0; i < N; i++) {
        const sb = i * this.ds * bk;
        while (r < runs.length - 1 && sb >= runs[r][1]) {
          r++;
        }
        const e = runs[r];
        if (!e) {
          this.bar[s][i] = w + 1.05;
          this.vergeSurf[s][i] = SURF.GRASS;
          continue;
        }
        this.barType[s][i] = e[3];
        this.bar[s][i] = e[4];
        this.vergeSurf[s][i] = e[6];
        this.verge[s][i] = e[3] === 6 ? e[4] : 0;
        if (e[3] === 2 && e.length > 8) {
          this.wallH[s][i] = e[7];
          this.wallHold[s][i] = e[8];
        }
        if (e[3] === 3 && e.length > 7) this.rockNet[s][i] = e[7];
      }
    }
    // A wall's top along it: the mean over 5 samples of its own kind. The
    // baked runs are 2 m long, so a top rising a metre in 2 m at a retaining
    // wall's end (tools/realroad/edges.py END_RUN) stood as a step every
    // second sample.
    for (let s = 0; s < 2; s++) {
      const h0 = Float32Array.from(this.wallH[s]);
      const same = (i, j) => j >= 0 && j < N && this.barType[s][j] === 2 &&
          this.wallHold[s][j] === this.wallHold[s][i];
      // A wall baked without its height gets 0 here, set from its cut below.
      for (let i = 0; i < N; i++) {
        if (this.barType[s][i] !== 2) continue;
        let a = 0;
        let n = 0;
        for (let j = i - 2; j <= i + 2; j++) {
          if (same(i, j) && h0[j] > 0) {
            a += h0[j];
            n++;
          }
        }
        this.wallH[s][i] = n ? a / n : 0;
      }
    }
    const has = [0, 1].map((s) => E.some((e) => e[2] === s));
    this._layBack();
    this._flatShoulder(has);
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < N && has[s]; i++) {
        const c = this.groundAt(i, (s ? 1 : -1) * this.bar[s][i]) - this.py[i];
        this.cut[s][i] = c;
        // A wall baked without its height: height and side from its cut.
        if (this.barType[s][i] === 2 && !this.wallH[s][i]) {
          this.wallH[s][i] = clamp(0.7 + c * 0.9, 0.9, 3.4);
          this.wallHold[s][i] = c > 0 ? 1 : 0;
        }
      }
    }
  }
  /**
   * A flat shoulder in front of a guard rail (type 0), a row of bales (1), a
   * wall (2) or a rock face (3): the ground stays at the road's height out to
   * the barrier and a little past it (its posts, the bales' depth, the wall's
   * body, the foot of the rock face: PAST). Only behind it does the strip's
   * ground take over, eased in over 1.5 m as at the asphalt's edge. The strip
   * there is often a slope or a wall falling metres away right at the road
   * (the road was built out over it), which the rail must not follow down.
   * A valley wall stands on the road's level with the ground falling away
   * behind it, as a rail does; a retaining wall's foot is the road's ditch,
   * the cut it holds starts behind it; so is a rock face's (the DEM smears
   * the cliff over the verge, which would stand as a grass bank in front of
   * the rock).
   *
   * Only on the samples of a rail, bale, wall or rock run; everywhere else
   * the ground is exactly the strip (the rideable verge beside a run is
   * untouched). Sets flatW[s][i], how much of it holds (1 inside a run,
   * easing in over its first and last RAMP samples so the ground does not
   * jump where a run starts), flatB[s][i], where the flat part ends, and
   * flatH[s][i] (below).
   * @param {!Array<boolean>} has Per side: whether it has baked edges at all
   *     (a side without any keeps the strip).
   * @private
   */
  _flatShoulder(has) {
    const N = this.n;
    const RAMP = 2;
    this.flatW = [new Float32Array(N), new Float32Array(N)];
    this.flatB = [new Float32Array(N), new Float32Array(N)];
    this.flatH = [new Uint8Array(N), new Uint8Array(N)];
    const flat = (s, i) => has[s] && this.barType[s][i] <= 3;
    const PAST = [0.2, 0.6, 0.5, 0.6];
    for (let s = 0; s < 2; s++) {
      for (let i0 = 0; i0 < N;) {
        if (!flat(s, i0)) {
          i0++;
          continue;
        }
        let i1 = i0;
        while (i1 + 1 < N && flat(s, i1 + 1)) {
          i1++;
        }
        for (let i = i0; i <= i1; i++) {
          this.flatW[s][i] =
              Math.min(1, (i - i0 + 1) / (RAMP + 1), (i1 - i + 1) / (RAMP + 1));
          // flatH: behind a retaining wall's face (past its barrier line and
          // its neighbours', where no bike goes) the flat holds whole to the
          // wall's first and last sample (groundAt). Eased in there with the
          // verge in front, the hillside the wall holds rose right behind its
          // face and showed through it in slivers. In front of the face, on
          // the rideable verge, the ramp stays.
          this.flatH[s][i] =
              this.barType[s][i] === 2 && this.wallHold && this.wallHold[s][i] ?
              1 :
              0;
          this.flatB[s][i] = this.bar[s][i] + PAST[this.barType[s][i]];
        }
        i0 = i1 + 1;
      }
    }
  }
  /**
   * Lays the uphill bank back. The DEM has the road's cut as a face starting
   * under the asphalt's edge (its 1 m grid does not resolve the ditch), at
   * 50-70 degrees once the height scale steepens it; eased in over the 1.5 m
   * shoulder its first metres stood steeper still: bare rock colour, no
   * grass, then a sharp fold onto the gentle hillside above.
   *
   * So on a verge, bank, rail or bales row the strip rises from where
   * groundAt eases it in (the asphalt's edge, or the end of a rail's or
   * bales' flat shoulder; from the middle of that ease) no steeper than
   * LAY.s m/m, or as steep as it must to meet the DEM again by the strip's
   * edge less 2 m (the steepest of the rows within LAY.near either way, so
   * neighbouring rows lie back alike). Where it meets the DEM the fold is
   * rounded (convex points lowered to a 5-column blur, past the barrier
   * line). The whole lay-back eases in over LAY.ramp rows from a wall, rock
   * face or house row (and the LAY.hold rows next to it), which keep the
   * DEM. This works per strip row (2 m): a row's kind is its nearest
   * sample's, so a wall's first sample can lie a metre from a row eased in
   * (LAY.hold covers it). It only ever lowers the ground.
   *
   * A gentle verge (the bake ends it at 0.6 m/m) keeps its slope, but its
   * first 0.75 m (LAY.d0) past where groundAt eases it in is held at the
   * road's level (the line starts there): a verge rising from the asphalt's
   * edge is lowered there by a decimetre or two, physics and drawing alike.
   * Past a hairpin's seam to the other leg nothing is lowered (seam, below).
   *
   * Sets strip.lay, the laid-back strip [cm, Float32] that groundAt rides
   * (strip.v stays the baked one), and layEnd[s][i], how far out the ground
   * differs from the DEM at a sample (js/realworld.js lays the corridor grid
   * on the physics' ground out to there).
   * @private
   */
  _layBack() {
    const S = this.strip;
    const N = this.n;
    this.layEnd = [new Float32Array(N), new Float32Array(N)];
    if (!S) return;
    const LAY = Track.LAY;
    const {cols, rows, step, w: W} = S;
    const c0 = Math.round(W / step);
    const v = S.v;
    const lay = S.lay = Float32Array.from(v);
    const hw = this.hw;
    const rowI = (r) =>
        clamp(Math.round(r * S.ds / (this.ds * this.bk)), 0, N - 1);
    // d(k): column k out from the centre (0..K) in metres.
    const K = Math.round(W / step);
    const d = (k) => k * step;
    const P = new Float64Array(K + 1);
    const e = new Float64Array(K + 1);
    const R = new Float64Array(K + 1);
    // env(s): the envelope of profile P (metres, column k out) no steeper
    // than s from (a0 + LAY.d0, 0), into e. a0 is where groundAt eases the
    // strip in over 1.5 m: the asphalt's edge, or the end of a rail's or
    // bales' flat shoulder (_flatShoulder); the middle of that ease, so the
    // ease does not steepen it by more than a fifth. It starts from the
    // column inside the asphalt's edge, which the first metre past the edge
    // is drawn from too.
    let a0 = hw;
    const env = (s) => {
      let m = Infinity;
      for (let k = 0; k <= K; k++) {
        const dk = d(k);
        if (dk <= hw - step) {
          e[k] = P[k];
          continue;
        }
        m = e[k] =
            Math.min(P[k], Math.max(0, s * (dk - a0 - LAY.d0)), m + s * step);
      }
    };
    // Where another leg of the road takes over (its nearest sample is more
    // than 8 away: a hairpin's inside), the ground past that seam is the
    // other leg's strip, not laid back: a bank lowered up to the seam stood
    // up to 2 m under it there (Oberjoch, samples 538-546 and 725-732). So
    // the lay-back meets the DEM a metre before the seam, or keeps it.
    // seam[sd][i]: the first whole metre out from sample i the other leg
    // owns (W + 1 where none does; the seam itself lies within the metre
    // before it). Per row, lim is the least of it round the row (the samples
    // either side ride it too) less 2 m, or W - 2: the strip's column a
    // metre before the seam is the DEM's.
    const seam = [0, 1].map((sd) => {
      const sg = sd ? 1 : -1;
      const o = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        let q = W + 1;
        for (let dd = Math.ceil(hw); dd <= W; dd++) {
          const j = this.nearest(
              this.px[i] + this.nx[i] * sg * dd,
              this.pz[i] + this.nz[i] * sg * dd, -1);
          if (Math.abs(j - i) > 8) {
            q = dd;
            break;
          }
        }
        o[i] = q;
      }
      return o;
    });
    let lim = W - 2;
    const rideOK = (s) => {
      env(s);
      for (let k = 0; k <= K; k++) {
        if (d(k) > lim + 1e-6 && P[k] - e[k] > 0.005) return false;
      }
      return true;
    };
    const limOf = (sd, r) => {
      const i = rowI(r);
      let m = W + 1;
      for (let q = Math.max(0, i - 2); q <= Math.min(N - 1, i + 2); q++) {
        m = Math.min(m, seam[sd][q]);
      }
      return Math.min(W - 2, m - 2);
    };
    // a0 per row: past a rail's or bales' flat shoulder (PAST in
    // _flatShoulder), else the asphalt's edge.
    const from = (sd, r) => {
      const i = rowI(r);
      const ty = this.barType[sd][i];
      return ty <= 1 ? this.bar[sd][i] + (ty ? 0.6 : 0.2) : hw;
    };
    for (let sd = 0; sd < 2; sd++) {
      const at = (r, k) => (sd ? r * cols + c0 + k : r * cols + c0 - k);
      const ok = new Uint8Array(rows);
      const sl = new Float32Array(rows).fill(NaN);
      for (let r = 0; r < rows; r++) {
        const ty = this.barType[sd][rowI(r)];
        ok[r] = ty === 0 || ty === 1 || ty === 4 || ty === 6 ? 1 : 0;
      }
      // The slope each row needs (NaN: none would do, a cliff to the strip's
      // edge; that row keeps the DEM).
      for (let r = 0; r < rows; r++) {
        if (!ok[r]) continue;
        for (let k = 0; k <= K; k++) {
          P[k] = v[at(r, k)] / 100;
        }
        a0 = from(sd, r);
        lim = limOf(sd, r);
        if (rideOK(LAY.s)) {
          sl[r] = LAY.s;
          continue;
        }
        let lo = LAY.s;
        let hi = LAY.max;
        if (!rideOK(hi)) continue;
        for (let q = 0; q < 14; q++) {
          const m = (lo + hi) / 2;
          if (rideOK(m)) {
            hi = m;
          } else {
            lo = m;
          }
        }
        sl[r] = hi;
      }
      // The weight: 0 on a row that keeps the DEM and the LAY.hold rows next
      // to it (the ground beside a wall's or a rock face's end stays as the
      // dressing there was made for: its end bank, its pier, the face's last
      // rows), easing in over LAY.ramp rows.
      const wt = new Float32Array(rows);
      const H = LAY.hold;
      {
        let last = -1e9;
        for (let r = 0; r < rows; r++) {
          if (!ok[r] || sl[r] !== sl[r]) last = r;
          wt[r] = clamp((r - last - H) / (LAY.ramp + 1), 0, 1);
        }
        last = 1e9;
        for (let r = rows - 1; r >= 0; r--) {
          if (!ok[r] || sl[r] !== sl[r]) last = r;
          wt[r] = Math.min(wt[r], clamp((last - r - H) / (LAY.ramp + 1), 0, 1));
        }
      }
      const end = new Float32Array(rows);
      for (let r = 0; r < rows; r++) {
        if (!(wt[r] > 0)) continue;
        let s = sl[r];
        for (let q = Math.max(0, r - LAY.near);
             q <= Math.min(rows - 1, r + LAY.near); q++) {
          if (sl[q] > s) s = sl[q];
        }
        for (let k = 0; k <= K; k++) {
          P[k] = v[at(r, k)] / 100;
        }
        a0 = from(sd, r);
        lim = limOf(sd, r);
        env(s);
        // The fold rounded: past the barrier line, a convex point no higher
        // than the blur of its neighbours.
        const B = this.bar[sd][rowI(r)];
        // Only where it climbs into the fold: the brink of ground falling
        // away from the road keeps its shape. And not past the row's limit:
        // there it is the DEM, within the 5 mm rideOK allows.
        for (let k = 0; k <= K; k++) {
          if (d(k) > lim + 1e-6) {
            R[k] = P[k];
            continue;
          }
          if (d(k) < B + 0.5 || k < 2 || k > K - 2 ||
              e[k] - e[k - 1] < 0.2 * step) {
            R[k] = e[k];
            continue;
          }
          const b =
              (e[k - 2] + 2 * e[k - 1] + 3 * e[k] + 2 * e[k + 1] + e[k + 2]) /
              9;
          R[k] = Math.min(e[k], b);
        }
        for (let k = 0; k <= K; k++) {
          const dv = (R[k] - P[k]) * wt[r];
          if (dv < -0.02) end[r] = d(k) + step;
          lay[at(r, k)] = v[at(r, k)] + dv * 100;
        }
      }
      for (let i = 0; i < N; i++) {
        const rr = clamp(i * this.ds * this.bk / S.ds, 0, rows - 1);
        const a = Math.floor(rr);
        const b = Math.min(a + 1, rows - 1);
        this.layEnd[sd][i] = Math.max(end[a], end[b]);
      }
    }
  }
  /**
   * Ground height on a real road at sample i, d across: the road's own height
   * across the road, else the baked ground strip (bilinear in s and d) added
   * to it, eased in over 1.5 m. Not to be confused with trk.groundY(x, z), a
   * different hook (js/models.js standY).
   * @param {number} i Sample index (wrapped here).
   * @param {number} d Lateral offset from the centre line [m], negative on
   *     the -n side.
   * @return {number} Ground height [m].
   */
  groundAt(i, d) {
    i = this.wr(i);
    const S = this.strip;
    const y = this.py[i];
    if (!S || Math.abs(d) <= this.hw) return y;
    const rr = clamp(i * this.ds * this.bk / S.ds, 0, S.rows - 1);
    const r0 = Math.floor(rr);
    const r1 = Math.min(r0 + 1, S.rows - 1);
    const fr = rr - r0;
    const cc = clamp((d + S.w) / S.step, 0, S.cols - 1);
    const c0 = Math.floor(cc);
    const c1 = Math.min(c0 + 1, S.cols - 1);
    const fc = cc - c0;
    const v = S.lay || S.v;
    const a = v[r0 * S.cols + c0] * (1 - fc) + v[r0 * S.cols + c1] * fc;
    const b = v[r1 * S.cols + c0] * (1 - fc) + v[r1 * S.cols + c1] * fc;
    // A shoulder over the first 1.5 m past the asphalt: the strip steps up
    // to a metre there, and a bike riding off must not be kicked.
    const A = Math.abs(d);
    const sd = d < 0 ? 0 : 1;
    let F = this.flatW ? this.flatW[sd][i] : 0;
    // Whole behind a retaining wall's face (flatH), and only past its
    // neighbours' barrier lines too: where a verge goes on from the wall's
    // end, the ground between the two lines is that verge's, ridden, and
    // stays as it was.
    if (F > 0 && F < 1 && this.flatH[sd][i]) {
      const Bn = Math.max(
          this.bar[sd][Math.max(0, i - 1)], this.bar[sd][i],
          this.bar[sd][Math.min(this.n - 1, i + 1)]);
      F += (1 - F) * smoothstep(Bn, Bn + 0.3, A);
    }
    let k = smoothstep(this.hw, this.hw + 1.5, A);
    // A rail, bales, a wall or rock: flat out to them (_flatShoulder).
    if (F > 0) {
      const B = this.flatB[sd][i];
      k += (smoothstep(B, B + 1.5, A) - k) * F;
    }
    return y + (a * (1 - fr) + b * fr) / 100 * k;
  }
  /**
   * Terrain under a world point on a real road: the strip's ground near the
   * road, the strip's edge value beyond it (in the browser the world's
   * corridor grid replaces this).
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @return {number} Ground height [m].
   * @private
   */
  _terrainReal(x, z) {
    const i = this.nearest(x, z, -1);
    const d = this.lateral(i, x, z);
    this.lastRoadD = Math.hypot(this.px[i] - x, this.pz[i] - z);
    this.lastCarve = false;
    return this.groundAt(i, d);
  }

  // ---------- Terrain around the road ----------
  // A best-fit plane + an inverse-distance blend of the road heights + noise.

  /**
   * Fits the plane to the road heights, keeps each sample's residual from it
   * (res) and puts every third sample into a 25 m grid (tg) for terrainH.
   * @private
   */
  _terrainSetup() {
    const N = this.n;
    let sx = 0;
    let sz = 0;
    let sh = 0;
    let sxx = 0;
    let szz = 0;
    let sxz = 0;
    let sxh = 0;
    let szh = 0;
    for (let i = 0; i < N; i++) {
      const x = this.px[i];
      const z = this.pz[i];
      const h = this.py[i];
      sx += x;
      sz += z;
      sh += h;
      sxx += x * x;
      szz += z * z;
      sxz += x * z;
      sxh += x * h;
      szh += z * h;
    }
    const mx = sx / N;
    const mz = sz / N;
    const mh = sh / N;
    const cxx = sxx / N - mx * mx;
    const czz = szz / N - mz * mz;
    const cxz = sxz / N - mx * mz;
    const cxh = sxh / N - mx * mh;
    const czh = szh / N - mz * mh;
    const det = cxx * czz - cxz * cxz || 1;
    const a = (cxh * czz - czh * cxz) / det;
    const b = (czh * cxx - cxh * cxz) / det;
    this.plane = {a, b, c: mh - a * mx - b * mz};
    let lo = 1e9;
    let hi = -1e9;
    for (let i = 0; i < N; i++) {
      const v = a * this.px[i] + b * this.pz[i];
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    this._pLo = lo - 20;
    this._pHi = hi + 20;
    this.res = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      this.res[i] = this.py[i] - this.planeH(this.px[i], this.pz[i]);
    }
    const cell = this.tcell = 25;
    this.tg = new Map();
    for (let i = 0; i < N; i += 3) {
      const k =
          Math.floor(this.px[i] / cell) + ',' + Math.floor(this.pz[i] / cell);
      (this.tg.get(k) || this.tg.set(k, []).get(k)).push(i);
    }
  }
  /**
   * The fitted plane's height: it follows the road's slope near the road and
   * flattens out further away, so the distant valley stays readable.
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @return {number} Height [m].
   */
  planeH(x, z) {
    const p = this.plane;
    const v = p.a * x + p.b * z;
    const lo = this._pLo;
    const hi = this._pHi;
    if (v < lo) return p.c + lo - 60 * (1 - Math.exp((v - lo) / 60));
    if (v > hi) return p.c + hi + 110 * (1 - Math.exp(-(v - hi) / 110));
    return p.c + v;
  }
  /**
   * Terrain height at any (x, z). Leaves the distance to the road in
   * this.lastRoadD (and whether the stream carves here in this.lastCarve).
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @return {number} Ground height [m].
   */
  terrainH(x, z) {
    if (this.real) return this._terrainReal(x, z);
    const R = 55;
    const cell = this.tcell;
    const cx = Math.floor(x / cell);
    const cz = Math.floor(z / cell);
    let ws = 0;
    let rs = 0;
    let dmin = 1e9;
    let hNear = 0;
    let iN = -1;
    let gmin = 1e9;
    const LB = this.land ? this.land.B : null;
    for (let a = -2; a <= 2; a++) {
      for (let b = -2; b <= 2; b++) {
        const list = this.tg.get((cx + a) + ',' + (cz + b));
        if (!list) continue;
        for (let q = 0; q < list.length; q++) {
          const i = list[q];
          const dx = this.px[i] - x;
          const dz = this.pz[i] - z;
          const d2 = dx * dx + dz * dz;
          if (d2 > R * R) continue;
          const d = Math.sqrt(d2);
          if (d < dmin) {
            dmin = d;
            hNear = this.py[i];
            iN = i;
          }
          // The canyon's land: metres past the nearest widest barrier.
          if (LB && d - LB[i] < gmin) gmin = d - LB[i];
          const f = 1 - d / R;
          const w = f * f / (d2 + 6);
          ws += w;
          rs += w * this.res[i];
        }
      }
    }
    // A sea or canyon track: the far ridge by the road's distance as the
    // browser's ground has it (_dRoadGrid).
    if (dmin === 1e9 && (this.sea || this.land)) dmin = this._dRoad(x, z);
    const base = this.planeH(x, z);
    this.lastRoadD = dmin;
    let h = base + (ws > 0 ? rs / ws * clamp(ws * 400, 0, 1) : 0);
    const amp = smoothstep(this.hw + 2, 45, dmin);
    h += (vnoise2(x * 0.022, z * 0.022) - 0.5) * 12 * amp +
        (vnoise2(x * 0.09 + 7, z * 0.09 + 3) - 0.5) * 1.6 * amp;
    const far = smoothstep(60, 500, dmin);
    h += (ridge(x * 0.003, z * 0.003) * 70 - 20) * far;
    // def.land.sea: the coast; never near the road (_seaSetup).
    if (this.sea) h = this._seaH(x, z, h);
    // The canyon's steps, gorge and mesas; never within 4 m past a barrier
    // (_landSetup).
    if (this.land) h = this._landH(x, z, h, dmin, gmin);
    // Flat by the road. A circuit with an apron (def.apron): out past the
    // widest outside kerb (2.4 m) and the apron, the ease moved out as far.
    // There the flat is the road's own height beside the point (the grid
    // holds every third sample: on a 17 % grade the nearest of those can be
    // 25 cm off), so the ground stays 12 cm under the apron all the way out.
    const fw = this.def.apron ? 2.4 + this.def.apron : 0;
    if (fw && iN >= 0 && dmin < this.hw + 4 + fw) {
      let jb = iN;
      let db = 1e18;
      for (let o = -2; o <= 2; o++) {
        const j = this.wr(iN + o);
        const dx = this.px[j] - x;
        const dz = this.pz[j] - z;
        const d2 = dx * dx + dz * dz;
        if (d2 < db) {
          db = d2;
          jb = j;
        }
      }
      hNear = this.heightAt(jb, this.along(jb, x, z));
    }
    if (dmin < this.hw + 1.2 + fw) {
      h = hNear - 0.12;
    } else if (dmin < this.hw + 4 + fw) {
      h = lerpN(
          hNear - 0.12, h,
          smoothstep(this.hw + 1.2 + fw, this.hw + 4 + fw, dmin));
    }
    this.lastCarve = false;
    if (this.stream) h = this._carve(x, z, h);
    return h;
  }

  // ---------- The sea on one side ----------

  /**
   * Sets up the sea (def.land.sea = {side, level, from}): side -1 the
   * downhill side of the track's fitted plane, +1 the uphill one; level the
   * sea's height; from the least distance from the centre line to the
   * cliff's brow [m]. Sea is where both hold:
   * - the point lies seaward of the track's sea-side outline: w (metres
   *   toward the sea) past max_i(w_i - REC |v - v_i|) over the samples i, v
   *   the metres across (C: that outline in 4 m bins of v, the recession
   *   capped at REC x RMAX). It runs along the track's sea side and bends
   *   back landward past its ends, round them: a cape;
   * - it is at least the clearance from every sample: the larger of `from`
   *   and the sample's widest barrier + 15 m (3 m clear, then 12 m where the
   *   land eases to the cliff top), + 1.5 m as only every third sample is
   *   asked (Track.tg).
   * q (seaQ) is the smaller of the two margins, less a ragged 0-3 m: so the
   * brow never comes nearer than the clearance, and nothing that shapes the
   * land (12 m inside the brow) nearer than the widest barrier + 3 m. A slow
   * wobble (coves and points) only ever pushes the outline further out.
   * Built in node too (only core.js and track.js).
   * @private
   */
  _seaSetup() {
    const S = this.def.land.sea;
    const p = this.plane;
    const g = Math.hypot(p.a, p.b) || 1;
    const N = this.n;
    const dx = S.side * p.a / g;
    const dz = S.side * p.b / g;
    const REC = 0.5;
    const RMAX = 500;
    const BIN = 4;
    const W = [];
    const V = [];
    let v0 = 1e9;
    let v1 = -1e9;
    for (let i = 0; i < N; i += 2) {
      const w = this.px[i] * dx + this.pz[i] * dz;
      const v = -this.px[i] * dz + this.pz[i] * dx;
      W.push(w);
      V.push(v);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    v0 -= 3000;
    v1 += 3000;
    const nb = Math.ceil((v1 - v0) / BIN) + 1;
    const C = new Float32Array(nb);
    for (let b = 0; b < nb; b++) {
      const v = v0 + b * BIN;
      let m = -1e9;
      for (let k = 0; k < W.length; k++) {
        const c = W[k] - REC * Math.min(Math.abs(v - V[k]), RMAX);
        if (c > m) m = c;
      }
      // Coves and points: outward only.
      C[b] = m + 14 * vnoise2(v * 0.006 + 3.1, 7.7) + 4 * vn(v * 0.031, 2.3);
    }
    const CL = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      CL[i] =
          Math.max(S.from, Math.max(this.bar[0][i], this.bar[1][i]) + 15) + 1.5;
    }
    this.sea = {
      dx,
      dz,
      level: S.level,
      v0,
      bin: BIN,
      nb,
      C,
      CL,
      DR: this._dRoadGrid(),
    };
    this.lastSea = -1e9;
    if (this.def.land.head) this._headSetup();
  }
  /**
   * The distance to the road (every third sample) on a 20 m grid out to
   * 900 m round the bounds, read interpolated: exactly js/passstyle.js dRoad.
   * terrainH takes it (a sea or canyon track) where no sample lies within
   * 55 m, so its far ridge is the one the browser's ground (natAt) draws:
   * there the two agree, and what is checked (tools/circuit/sea.check.js,
   * canyon.check.js) is what is seen.
   * @return {!Object} The grid {x0, z0, nx, nz, DF, v}.
   * @private
   */
  _dRoadGrid() {
    const N = this.n;
    const b = this.bounds;
    const DF = 20;
    const x0 = b.minX - 900;
    const z0 = b.minZ - 900;
    const nx = Math.ceil((b.maxX - b.minX + 1800) / DF) + 1;
    const nz = Math.ceil((b.maxZ - b.minZ + 1800) / DF) + 1;
    const DR = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * DF;
        const z = z0 + j * DF;
        let m = 1e18;
        for (let k = 0; k < N; k += 3) {
          const ex = this.px[k] - x;
          const ez = this.pz[k] - z;
          const d = ex * ex + ez * ez;
          if (d < m) m = d;
        }
        DR[j * nx + i] = Math.sqrt(m);
      }
    }
    return {x0, z0, nx, nz, DF, v: DR};
  }
  /**
   * The distance to the road at (x, z), bilinear on the _dRoadGrid; off the
   * grid, the distance from the bounds (900 m at least).
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @return {number} Distance [m].
   * @private
   */
  _dRoad(x, z) {
    const G = (this.sea || this.land).DR;
    const b = this.bounds;
    const fx = (x - G.x0) / G.DF;
    const fz = (z - G.z0) / G.DF;
    if (fx < 0 || fz < 0 || fx >= G.nx - 1 || fz >= G.nz - 1) {
      return 900 +
          Math.max(
              0,
              Math.hypot(
                  Math.max(b.minX - x, 0, x - b.maxX),
                  Math.max(b.minZ - z, 0, z - b.maxZ)) -
                  900);
    }
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const k = j * G.nx + i;
    const D = G.v;
    return (D[k] * (1 - u) + D[k + 1] * u) * (1 - v) +
        (D[k + G.nx] * (1 - u) + D[k + G.nx + 1] * u) * v;
  }
  /**
   * A headland (def.land.head = {at, y}) at the turn named `at`, its top at
   * height y: the lighthouse's (js/passstyle.js lookMarks). It stands on the
   * line from the crest before the turn (the highest road in the 350 m
   * before its name) through the turn's apex (its tightest point in the
   * 120 m after it), or as little off it as the coast allows (up to 12
   * degrees), beyond the apex, 2.5-4.5 m inside the cliff's brow and 30 m or
   * more past every barrier. Its top is level for r0 m round that spot and
   * falls to the land over the next r1 - r0 m; its cliff is the coast's,
   * only taller. y is high enough that the whole tower stands above the
   * ground between it and the main straight, seen from the camera all the
   * way from 150 m to the hairpin (tools/circuit/sea.check.js lighthouse).
   * @private
   */
  _headSetup() {
    const H = this.def.land.head;
    const T = (this.def.turns || []).find((q) => q[1] === H.at);
    if (!T) return;
    const W = (k) => this.wr(k);
    const i0 = W(Math.round(T[0] / this.ds));
    let iC = W(i0 - 350);
    for (let k = i0 - 350; k <= i0 - 40; k++) {
      if (this.py[W(k)] > this.py[iC]) iC = W(k);
    }
    let iA = i0;
    for (let k = i0; k <= i0 + 120; k++) {
      if (Math.abs(this.k[W(k)]) > Math.abs(this.k[iA])) iA = W(k);
    }
    const ux = this.px[iA] - this.px[iC];
    const uz = this.pz[iA] - this.pz[iC];
    const ul = Math.hypot(ux, uz) || 1;
    for (const da of [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10, 12, -12]) {
      const a = da * Math.PI / 180;
      const dx = (ux * Math.cos(a) - uz * Math.sin(a)) / ul;
      const dz = (ux * Math.sin(a) + uz * Math.cos(a)) / ul;
      for (let L = 20; L < 300; L += 1) {
        const x = this.px[iA] + dx * L;
        const z = this.pz[iA] + dz * L;
        const q = this.seaQ(x, z);
        if (q > -2.5) break;
        if (q > -4.5) {
          const j = this.nearest(x, z, -1);
          if (Math.hypot(this.px[j] - x, this.pz[j] - z) -
                  Math.max(this.bar[0][j], this.bar[1][j]) <
              30) {
            continue;
          }
          this.head =
              {x, z, y: H.y, r0: 8, r1: 45, da, crest: iC, apex: iA, turn: i0};
          return;
        }
      }
    }
  }
  /**
   * On a sea track the outer ground falls to the sea floor over its last
   * 300 m (of the COARSE square): where the coast runs out to the square's
   * edge the land ends in the sea, never hanging over it (the browser's
   * natAt).
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @param {number} h The ground height there so far [m].
   * @return {number} Ground height [m].
   */
  seaFar(x, z, h) {
    const b = this.bounds;
    const d = COARSE -
        Math.max(
            Math.abs(x - (b.minX + b.maxX) / 2),
            Math.abs(z - (b.minZ + b.maxZ) / 2));
    return d >= 300 ? h : lerpN(this.sea.level - 8, h, smoothstep(0, 300, d));
  }
  /**
   * The ground shaped by the coast at (x, z), from the natural height h
   * (kept in this.lastNat; q, metres past the brow toward the sea, in
   * this.lastSea). On land within 12 m of the brow the ground eases to the
   * cliff top, 8-15 m above the sea, level for its last 4 m; past the brow it
   * falls as a cliff, 5-8 m across (steep: the terrain shader draws rock
   * there), to the sea floor 8 m under the water. Elsewhere on land it is
   * left as it was, except that it never dips under level + 3 (seaLift).
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @param {number} h Natural ground height [m].
   * @return {number} Ground height [m].
   * @private
   */
  _seaH(x, z, h) {
    const q = this.lastSea = this.seaQ(x, z);
    this.lastNat = h;
    return this.seaShape(h, q, x, z);
  }
  /**
   * The coast's shaping alone (_seaH), from a natural height h at q. The
   * browser's ground calls it again on its own natural height
   * (js/passstyle.js natAt).
   * @param {number} h Natural ground height [m].
   * @param {number} q Metres past the brow toward the sea (seaQ).
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @return {number} Ground height [m].
   */
  seaShape(h, q, x, z) {
    const L = this.sea.level;
    const hd = this.head;
    const w =
        hd ? 1 - smoothstep(hd.r0, hd.r1, Math.hypot(x - hd.x, z - hd.z)) : 0;
    // The headland: its cliff taller.
    let top = clamp(h, L + 8, L + 15);
    if (w > 0) top = Math.max(top, lerpN(top, hd.y, w));
    if (q >= 0) {
      return lerpN(
          top, L - 8, smoothstep(0, 5 + 3 * vn(x * 0.03 + 1, z * 0.03 + 4), q));
    }
    let g = q > -12 ? lerpN(h, top, smoothstep(-12, -4, q)) : h;
    if (w > 0) g = Math.max(g, lerpN(g, hd.y, w));
    return this.seaLift(g);
  }
  /**
   * Metres past the brow toward the sea at (x, z); the brow is ragged, only
   * ever further out than the coast line.
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @return {number} Metres past the brow, negative inland.
   */
  seaQ(x, z) {
    const S = this.sea;
    const w = x * S.dx + z * S.dz;
    const v = -x * S.dz + z * S.dx;
    const f = clamp((v - S.v0) / S.bin, 0, S.nb - 1.001);
    const b = Math.floor(f);
    const qa = w - (S.C[b] + (S.C[b + 1] - S.C[b]) * (f - b));
    let qd = 1e9;
    // Only near or past the outline: the distance to the samples within
    // 75 m, less each one's clearance.
    if (qa > -40) {
      const cell = this.tcell;
      const cx = Math.floor(x / cell);
      const cz = Math.floor(z / cell);
      for (let a = -3; a <= 3; a++) {
        for (let c = -3; c <= 3; c++) {
          const list = this.tg.get((cx + a) + ',' + (cz + c));
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const i = list[k];
            const d = Math.hypot(this.px[i] - x, this.pz[i] - z) - S.CL[i];
            if (d < qd) qd = d;
          }
        }
      }
    }
    return Math.min(qa, qd) - 3 * vn(x * 0.11 + 5, z * 0.11 + 9);
  }
  /**
   * Keeps land from dipping under sea level + 3 (no sea inland): eased in
   * over 2 m either side, and exactly h wherever h stands 5 m or more above
   * the sea.
   * @param {number} h Ground height [m].
   * @return {number} The lifted height [m].
   */
  seaLift(h) {
    const L = this.sea.level;
    const d = h - (L + 3);
    return d >= 2 ? h : d <= -2 ? L + 3 : L + 3 + (d + 2) * (d + 2) / 8;
  }

  // ---------- The canyon's land ----------

  /**
   * Sets up the canyon's land (def.land = {steps, mesas, edge, ridge}: Mesa
   * Roja, js/passstyle.js LOOKS.canyon). Nothing of it comes nearer than 4 m
   * past a sample's widest barrier (+ 1.5 m, as only every third sample is
   * asked: Track.tg; eased in over the next 8 m): the flat band, the apron
   * and the ground by the barriers stay exactly as without it
   * (tools/circuit/canyon.check.js). Built in node too.
   * - steps: the floor near the road terraced in patches into low steps of
   *   `steps` m (each riser over the top third of its step, steep: the
   *   terrain shader draws it as rock), fading out between 130 and 160 m
   *   from the road.
   * - mesas {step: [lo, hi], levels: [lo, hi], bench, n}: the plain from
   *   155 m out (no mountain walls: js/passstyle.js natAt leaves the rise
   *   out) with low benches of `bench` m in patches, and on it up to n
   *   separate buttes (placed once, with random numbers of their own, so
   *   that every one stands 150 m or more from the road and clear of the
   *   others): each an irregular, sometimes long outline 45-150 m across, of
   *   `levels` flat-topped tiers (a bench, a step, the top) each `step` m
   *   high, with steep sides, on the lowest plain round it. mesaShape: the
   *   plain's benches and the highest butte at a point (exactly h nearer
   *   than 155 m).
   * - edge [s0, s1, side, depth] (Los Buitres): behind the barrier on side
   *   `side` (-1 the -n side, +1 the +n side) from s0 to s1, eased in and
   *   out over 50 m before and after, the ground falls to `depth` m under
   *   the road: from 4 m past that barrier over 14 m (a cliff), a floor out
   *   to 42 m past it, up again by 66 m; a gorge between the road and the
   *   land beyond.
   * - ridge {at, ang, top: [near, far], out} (El Salto): a sandstone ridge
   *   across the road at its crest (the highest road within 30 m of the turn
   *   named `at`), the road crossing it in a notch: _ridgeSetup, _ridgeY.
   * @private
   */
  _landSetup() {
    const L = this.def.land;
    const N = this.n;
    const B = new Float32Array(N);
    let yMin = 1e9;
    for (let i = 0; i < N; i++) {
      B[i] = Math.max(this.bar[0][i], this.bar[1][i]);
      yMin = Math.min(yMin, this.py[i]);
    }
    const M = L.mesas ? {
      step: L.mesas.step,
      levels: L.mesas.levels,
      bench: L.mesas.bench,
      buttes: [],
      cells: new Map(),
      CELL: 300,
    } :
                        null;
    let E = null;
    if (L.edge) {
      const [s0, s1, side, depth] = L.edge;
      const T = 50;
      const i0 = Math.round((s0 - T) / this.ds);
      const i1 = Math.round((s1 + T) / this.ds);
      const bb = [1e9, 1e9, -1e9, -1e9];
      for (let k = i0; k <= i1; k++) {
        const j = this.wr(k);
        bb[0] = Math.min(bb[0], this.px[j]);
        bb[1] = Math.min(bb[1], this.pz[j]);
        bb[2] = Math.max(bb[2], this.px[j]);
        bb[3] = Math.max(bb[3], this.pz[j]);
      }
      const R = 140;
      bb[0] -= R;
      bb[1] -= R;
      bb[2] += R;
      bb[3] += R;
      E = {s0, s1, side, depth, sd: side > 0 ? 1 : 0, T, i0, i1, bb};
    }
    this.land =
        {DR: this._dRoadGrid(), B, steps: L.steps || 0, mesas: null, edge: E};
    this.lastPre = 0;
    // The buttes stand on the plain as it is without them: placed before
    // land.mesas is set.
    if (M) {
      const r = AX.RNG(2026112672);
      const b = this.bounds;
      const cx = (b.minX + b.maxX) / 2;
      const cz = (b.minZ + b.maxZ) / 2;
      const H = COARSE - 150;
      for (let k = 0; k < 4000 && M.buttes.length < L.mesas.n; k++) {
        const x = cx + (r() * 2 - 1) * H;
        const z = cz + (r() * 2 - 1) * H;
        const R = 45 * Math.pow(150 / 45, r());
        const el = 0.5 + r() * 0.5;
        const ang = r() * Math.PI;
        const nL = L.mesas.levels[0] +
            Math.floor(r() * (L.mesas.levels[1] - L.mesas.levels[0] + 1));
        const S = L.mesas.step[0] + r() * (L.mesas.step[1] - L.mesas.step[0]);
        const seed = r() * 100;
        // Its widest wobble 1.4 R out, then 150 m and more to the road.
        if (this._dRoad(x, z) < R * 1.45 + 165) continue;
        // A gap to every other butte.
        if (M.buttes.some(
                (q) => Math.hypot(q.x - x, q.z - z) < (q.R + R) * 1.15)) {
          continue;
        }
        let base = 1e9;
        for (const [ox, oz] of [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]]) {
          base = Math.min(base, this.terrainH(x + ox, z + oz) - 2);
        }
        // The tiers' extents: the bench, the step, the top.
        const a = [1, 0.62 + r() * 0.12, 0.34 + r() * 0.1].slice(0, nL);
        // Each tier off the middle toward one side.
        const off = a.map((ak, k) => {
          const t = r() * 6.283;
          const m = k ? (1 - ak) * (0.4 + r() * 0.5) : 0;
          return [Math.cos(t) * m, Math.sin(t) * m];
        });
        const q = {
          x,
          z,
          R,
          el,
          ca: Math.cos(ang),
          sa: Math.sin(ang),
          nL,
          S,
          seed,
          base,
          a,
          off,
        };
        M.buttes.push(q);
        const c0 = Math.floor((x - R * 1.45) / M.CELL);
        const c1 = Math.floor((x + R * 1.45) / M.CELL);
        const d0 = Math.floor((z - R * 1.45) / M.CELL);
        const d1 = Math.floor((z + R * 1.45) / M.CELL);
        for (let i = c0; i <= c1; i++) {
          for (let j = d0; j <= d1; j++) {
            const key = i + ',' + j;
            (M.cells.get(key) || M.cells.set(key, []).get(key)).push(q);
          }
        }
      }
      this.land.mesas = M;
    }
    // After the buttes: they stand where they stood without it.
    if (L.ridge) this.land.ridge = this._ridgeSetup(L.ridge);
  }
  /**
   * The ridge (def.land.ridge) through the crest: its line turned `ang`
   * degrees off the road's normal (the +n side toward the way the road came
   * from), out to `out` m on both sides. Its top stands `near` m over the
   * road at the crest by the road (top = [near, far]) and rises to `far` by
   * 110 m out (wavering 1-2 m); flat, 12 m across by the road and wider
   * further out (to about 50 m), its line wandering a few metres off the
   * straight away from the road. Its sides are sandstone: cliffs of 7 m
   * (61 degrees: the terrain shader's banded rock) with a ledge of 2.5-4 m
   * between them, down to 1.5 m over the plain, then scree at 24 degrees.
   * Over its last 80 m the top sinks 34 m: it runs out into the plain (and
   * on under it). Like everything of the land, nothing of it within 4 m past
   * a barrier, nor in the gorge (_landH).
   * @param {!Object} R def.land.ridge: {at, ang, top, out}.
   * @return {?Object} The ridge, or null when the turn `at` is not found.
   * @private
   */
  _ridgeSetup(R) {
    const T = (this.def.turns || []).find((q) => q[1] === R.at);
    if (!T) return null;
    const i0 = this.wr(Math.round(T[0] / this.ds));
    let iC = i0;
    for (let k = -30; k <= 30; k++) {
      if (this.py[this.wr(i0 + k)] > this.py[iC]) iC = this.wr(i0 + k);
    }
    const a = R.ang * Math.PI / 180;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    return {
      iC,
      x: this.px[iC],
      z: this.pz[iC],
      y: this.py[iC],
      ux: this.nx[iC] * ca - this.tx[iC] * sa,
      uz: this.nz[iC] * ca - this.tz[iC] * sa,
      top: R.top,
      out: R.out,
      TH: 7,
      SC: 1.8,
      TOE: 1.5,
      ST: 0.45,
    };
  }
  /**
   * The ridge's ground at (x, z) over the plain g there. Sets
   * this.lastRidge: 0 on its top, 1 on a cliff or a ledge (its rock:
   * js/passstyle.js draws it faceted), 2 on the scree, -1 off it. Inside, v
   * is metres along its line (+ the +n side), w across it.
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @param {number} g The plain's height there [m].
   * @return {number} The ridge's height [m], or -1e9 off it.
   * @private
   */
  _ridgeY(x, z, g) {
    const Q = this.land.ridge;
    const dx = x - Q.x;
    const dz = z - Q.z;
    const v = dx * Q.ux + dz * Q.uz;
    const w = -dx * Q.uz + dz * Q.ux;
    const av = Math.abs(v);
    // Out here it is far under the plain anyway: no edge.
    this.lastRidge = -1;
    if (av > Q.out + 40 || Math.abs(w) > 150) return -1e9;
    const e = smoothstep(Q.out, Q.out - 80, av);
    const top = Q.y + Q.top[0] +
        (Q.top[1] - Q.top[0]) * smoothstep(25, 110, av) +
        2.4 * (vn(v * 0.018 + 50, 1.3) - 0.5) * smoothstep(25, 80, av) -
        (1 - e) * 34 - Math.max(0, av - Q.out);
    const w0 = 9 * (vn(v * 0.009 + 50, 4.1) - 0.5) * smoothstep(30, 120, av);
    const wt = 7 + 0.07 * av + 4 * vn(v * 0.04 + 50, 7.7);
    let q = Math.abs(w - w0) - wt;
    let y = top;
    if (q <= 0) {
      this.lastRidge = 0;
      return top + 0.4 * (vn(x * 0.07 + 2.2, z * 0.07) - 0.5);
    }
    const toe = g + Q.TOE;
    const lw = 2.5 + 1.5 * vn(v * 0.05 + 50, (w > w0 ? 2 : 5) + y * 0.1);
    // A cliff, then a ledge, down to the toe.
    for (let k = 0; k < 8 && y > toe; k++) {
      const c = Math.min(Q.TH, y - toe);
      const qc = c / Q.SC;
      this.lastRidge = 1;
      if (q <= qc) return y - q * Q.SC;
      q -= qc;
      y -= c;
      if (y <= toe) break;
      if (q <= lw) return y - q * 0.12;
      q -= lw;
      y -= lw * 0.12;
    }
    this.lastRidge = 2;
    return y - q * Q.ST;
  }
  /**
   * The ground at (x, z) on the canyon's land: the gorge, the steps and the
   * ridge, then the mesas. Keeps the height before the mesas in
   * this.lastPre.
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @param {number} h The ground so far [m].
   * @param {number} d The distance to the road [m].
   * @param {number} gmin Metres past the nearest widest barrier (55 m round).
   * @return {number} Ground height [m].
   * @private
   */
  _landH(x, z, h, d, gmin) {
    const L = this.land;
    const gw = smoothstep(5.5, 13.5, gmin);
    let g = h;
    let E = null;
    if (gw > 0) {
      if (L.edge) {
        E = this._edgeAt(x, z);
        if (E) {
          g = lerpN(
              g, Math.min(g, E.y + 3 * vn(x * 0.04 + 2, z * 0.04 + 6)),
              E.w * gw);
        }
      }
      if (L.steps) {
        const m = gw *
            smoothstep(0.45, 0.6, vnoise2(x * 0.011 + 5.3, z * 0.011 - 2.1)) *
            (1 - smoothstep(130, 160, d));
        if (m > 0) {
          const S = L.steps;
          const u = g / S;
          const k = Math.floor(u);
          g = lerpN(g, (k + smoothstep(0.66, 1, u - k)) * S, m);
        }
      }
    }
    // The ridge never reaches into the gorge.
    if (L.ridge && gw > 0) {
      const y = this._ridgeY(x, z, g);
      if (y > g) g = lerpN(g, y, gw * (E ? 1 - E.w : 1));
    }
    this.lastPre = g;
    return L.mesas ? this.mesaShape(g, x, z, d) : g;
  }
  /**
   * The gorge (def.land.edge) at (x, z).
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @return {?{w: number, y: number}} w how much of it, y its floor [m]; or
   *     null off its span, on the other side, or not behind that barrier.
   * @private
   */
  _edgeAt(x, z) {
    const E = this.land.edge;
    const bb = E.bb;
    if (x < bb[0] || z < bb[1] || x > bb[2] || z > bb[3]) return null;
    let kb = E.i0;
    let db = 1e18;
    for (let k = E.i0; k <= E.i1; k += 2) {
      const j = this.wr(k);
      const dx = this.px[j] - x;
      const dz = this.pz[j] - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < db) {
        db = d2;
        kb = k;
      }
    }
    for (const k of [kb - 1, kb + 1]) {
      if (k < E.i0 || k > E.i1) continue;
      const j = this.wr(k);
      const dx = this.px[j] - x;
      const dz = this.pz[j] - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < db) {
        db = d2;
        kb = k;
      }
    }
    const j = this.wr(kb);
    const sj = kb * this.ds;
    const A = smoothstep(E.s0 - E.T, E.s0, sj) *
        (1 - smoothstep(E.s1, E.s1 + E.T, sj));
    if (A <= 0) return null;
    const e = this.lateral(j, x, z) * E.side - this.bar[E.sd][j];
    const P = smoothstep(4, 18, e) * (1 - smoothstep(42, 66, e));
    return P > 0 ? {w: A * P, y: this.py[j] - E.depth} : null;
  }
  /**
   * The mesas (def.land.mesas): the plain h at (x, z) with its benches and
   * buttes; exactly h nearer than 155 m to the road. The browser's ground
   * calls it too (js/passstyle.js natAt).
   * @param {number} h The plain's height [m].
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @param {number} d The distance to the road [m].
   * @return {number} Ground height [m].
   */
  mesaShape(h, x, z, d) {
    const M = this.land && this.land.mesas;
    if (!M || !(d > 155)) return h;
    let g = h;
    const wb = smoothstep(155, 240, d) *
        smoothstep(0.52, 0.62, vnoise2(x * 0.006 + 8.1, z * 0.006 - 4.4));
    if (wb > 0) {
      const u = g / M.bench;
      const k = Math.floor(u);
      g = lerpN(g, (k + smoothstep(0.7, 1, u - k)) * M.bench, wb);
    }
    const y = this.butteAt(x, z);
    return y > g ? y : g;
  }
  /**
   * The highest butte at (x, z): each tier k (out to a[k] of the outline,
   * every tier's edge wobbling on its own) S m over the last.
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @return {number} Its height [m], or -1e9 where there is none.
   */
  butteAt(x, z) {
    const M = this.land.mesas;
    const L =
        M.cells.get(Math.floor(x / M.CELL) + ',' + Math.floor(z / M.CELL));
    if (!L) return -1e9;
    let best = -1e9;
    for (const q of L) {
      const lv = this.butteLv(q, x, z);
      if (lv > 0) best = Math.max(best, q.base + lv * q.S);
    }
    return best;
  }
  /**
   * How many of butte q's tiers stand at (x, z).
   * @param {!Object} q The butte (land.mesas.buttes).
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @return {number} 0 off it ... q.nL on its top (in between on the steep
   *     sides).
   */
  butteLv(q, x, z) {
    const dx = x - q.x;
    const dz = z - q.z;
    const u = (dx * q.ca + dz * q.sa) / q.R;
    const v = (-dx * q.sa + dz * q.ca) / (q.R * q.el);
    if (Math.hypot(u, v) > 1.45) return 0;
    const wob = 0.3 * (vnoise2(x * 0.011 + q.seed, z * 0.011 - q.seed) - 0.5);
    let lv = 0;
    for (let k = 0; k < q.nL; k++) {
      const rk = Math.hypot(u - q.off[k][0], v - q.off[k][1]) + wob +
          0.1 * (vn(x * 0.03 + q.seed + k * 7.3, z * 0.03 - k * 3.1) - 0.5);
      lv += smoothstep(q.a[k] + 0.035, q.a[k] - 0.035, rk);
    }
    return lv;
  }

  // ---------- A mountain stream under the road (stone bridge) ----------

  /**
   * Lays the stream: under the straightest stretch between samples 230 and
   * 620, from the uphill side across to the downhill one.
   * @private
   */
  _streamSetup() {
    const N = this.n;
    let best = -1;
    let bk = 1e9;
    for (let i = 230; i < Math.min(N - 50, 620); i += 4) {
      let k = 0;
      for (let j = -18; j <= 18; j++) {
        k += Math.abs(this.k[i + j]);
      }
      if (k < bk) {
        bk = k;
        best = i;
      }
    }
    if (best < 0) return;
    const i = best;
    const nx = this.nx[i];
    const nz = this.nz[i];
    const tx = -nz;
    const tz = nx;
    const hb = this.py[i];
    // The uphill side.
    const side = this.terrainH(this.px[i] + nx * 45, this.pz[i] + nz * 45) >
            this.terrainH(this.px[i] - nx * 45, this.pz[i] - nz * 45) ?
        1 :
        -1;
    const P = [];
    for (let u = 150; u >= -180; u -= 6) {
      // Meanders away from the bridge.
      const m = Math.abs(u) < 14 ?
          0 :
          Math.sin(u * 0.045) * 7 * smoothstep(14, 40, Math.abs(u));
      const x = this.px[i] + nx * side * u + tx * m;
      const z = this.pz[i] + nz * side * u + tz * m;
      P.push([x, z, this.terrainH(x, z), u]);
    }
    // Bed: natural ground minus a depth that is deepest under the bridge,
    // always running downhill.
    const S = {
      x: [],
      z: [],
      b: [],
      minX: 1e9,
      maxX: -1e9,
      minZ: 1e9,
      maxZ: -1e9,
      idx: i,
      hRoad: hb,
      W: 3.2,
      bank: 9,
    };
    let prev = 1e9;
    for (const [x, z, h, u] of P) {
      const depth = 2.4 + 2.3 * (1 - smoothstep(6, 30, Math.abs(u)));
      let b = Math.min(h - depth, Math.abs(u) < 10 ? hb - 4.6 : 1e9);
      b = Math.min(b, prev - 0.08);
      prev = b;
      S.x.push(x);
      S.z.push(z);
      S.b.push(b);
      S.minX = Math.min(S.minX, x);
      S.maxX = Math.max(S.maxX, x);
      S.minZ = Math.min(S.minZ, z);
      S.maxZ = Math.max(S.maxZ, z);
    }
    const pad = S.W + S.bank + 2;
    S.minX -= pad;
    S.maxX += pad;
    S.minZ -= pad;
    S.maxZ += pad;
    this.stream = S;
  }
  /**
   * The ground h at (x, z) carved by the stream's bed and banks; sets
   * this.lastCarve near the bed.
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @param {number} h The ground so far [m].
   * @return {number} Ground height [m].
   * @private
   */
  _carve(x, z, h) {
    const S = this.stream;
    if (x < S.minX || x > S.maxX || z < S.minZ || z > S.maxZ) return h;
    let dBest = 1e9;
    let bBest = 0;
    const X = S.x;
    const Z = S.z;
    const B = S.b;
    for (let k = 0; k < X.length - 1; k++) {
      const ax = X[k];
      const az = Z[k];
      const dx = X[k + 1] - ax;
      const dz = Z[k + 1] - az;
      const l2 = dx * dx + dz * dz || 1;
      const f = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
      const ex = ax + dx * f - x;
      const ez = az + dz * f - z;
      const d = ex * ex + ez * ez;
      if (d < dBest) {
        dBest = d;
        bBest = B[k] + (B[k + 1] - B[k]) * f;
      }
    }
    const d = Math.sqrt(dBest);
    const W = S.W;
    const bank = S.bank;
    if (d > W + bank) return h;
    this.lastCarve = d < W + bank * 0.7;
    // A slightly rounded bed.
    const bed = bBest - 0.6 * (1 - smoothstep(0, W, d));
    return Math.min(
        h,
        bed +
            (h - bed) * smoothstep(W * 0.6, W + bank, d) *
                smoothstep(W * 0.6, W + bank, d) +
            (d < W ? 0 : 0));
  }
  /**
   * Distance to the stream line (for sound).
   * @param {number} x World x [m].
   * @param {number} z World z [m].
   * @return {number} Distance [m], 1e9 when there is no stream.
   */
  streamDist(x, z) {
    const S = this.stream;
    if (!S) return 1e9;
    let best = 1e9;
    for (let k = 0; k < S.x.length; k += 2) {
      const dx = S.x[k] - x;
      const dz = S.z[k] - z;
      best = Math.min(best, dx * dx + dz * dz);
    }
    return Math.sqrt(best);
  }

  /**
   * Kerbs, barriers and gravel traps of a built circuit (real roads and open
   * roads have their own): fills kerb, kerbWd, bar, g0, g1 and barType per
   * side, and pitFrom / pitTo.
   * @private
   */
  _zones() {
    if (this.real) return this._zonesReal();
    if (this.open) return this._zonesOpen();
    const N = this.n;
    const w = this.hw;
    const kw = this.kerbW;
    const K = this.k;
    const ka = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      ka[i] = Math.abs(K[i]);
    }
    const kmax30 = maxLoop(ka, 30);
    // Side arrays: index 0 = left (d < 0), 1 = right (d > 0).
    this.kerb = [new Uint8Array(N), new Uint8Array(N)];
    // How wide each kerb is [m] (0 where there is none).
    this.kerbWd = [new Float32Array(N), new Float32Array(N)];
    this.bar = [new Float32Array(N), new Float32Array(N)];
    this.g0 = [new Float32Array(N), new Float32Array(N)];
    this.g1 = [new Float32Array(N), new Float32Array(N)];
    // 0 armco, 1 tyres, 2 wall.
    this.barType = [new Uint8Array(N), new Uint8Array(N)];
    const want = [new Float32Array(N), new Float32Array(N)];
    const outsideness = [new Float32Array(N), new Float32Array(N)];
    for (let i = 0; i < N; i++) {
      // Look at the corner around this sample, exit weighted: corners throw
      // you outwards later.
      let kc = 0;
      for (let o = -46; o <= 22; o += 4) {
        const v = K[wr(i + o, N)];
        if (Math.abs(v) > Math.abs(kc)) kc = v;
      }
      const sev = clamp((Math.abs(kc) - 1 / 170) / (1 / 38 - 1 / 170), 0, 1);
      const outSide = kc > 0 ? 0 : 1;  // right turn: outside is left
      outsideness[outSide][i] = sev;
      outsideness[1 - outSide][i] = 0;
      want[outSide][i] = w + 7.5 + sev * 20;
      want[1 - outSide][i] = w + 6.5;
      // Inside kerb through the corner, outside kerb on entry and exit.
      const inSide = K[i] > 0 ? 1 : 0;
      if (ka[i] > 1 / 95) this.kerb[inSide][i] = 1;
      if (sev > 0.32 && ka[i] < 1 / 55 && ka[i] > 1 / 400) {
        this.kerb[outSide][i] = 1;
      }
    }
    // Kerbs also wherever the racing line uses the road's edge in a bend, as
    // on a real circuit where the riders run over them: on the inside from
    // just before the line reaches it to past the apex; on the outside out
    // of the corner for as long as the line stays out there (up to 80 m past
    // the bend, not on the way in). In quick bends they are wider (up to
    // 2.4 m against 1.35 m in slow ones), so a bike leaned over at the apex
    // or running wide on the exit is still on them. The width goes by the
    // racing line's tightest radius within 70 m: 60 m or less is a slow
    // corner, 120 m or more (some 135 km/h) a quick one, so the exit kerb of
    // a slow corner stays narrow all the way out.
    const LD = this.ld;
    const edge = w - 2.6;
    const kmax70 = maxLoop(ka, 70);
    const fastW = new Float32Array(N);
    const lka = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      lka[i] = Math.abs(this.lk[i]);
    }
    const lkmax = maxLoop(lka, 70);
    for (let i = 0; i < N; i++) {
      fastW[i] = kw +
          (2.4 - kw) *
              clamp((1 / Math.max(lkmax[i], 1e-4) - 60) / (120 - 60), 0, 1);
    }
    // def.kerbs = {in: [min, max], out: [min, max]}: kerb widths [m] from the
    // def, per side. A bend's inside kerb lies within kerbs.in, any other
    // within kerbs.out (kLo the narrowest, kHi the widest, kFast the width
    // by the racing line's radius, as fastW).
    const KD = this.def.kerbs;
    const kLo = [];
    const kHi = [];
    const kFast = [];
    if (KD) {
      for (let s = 0; s < 2; s++) {
        kLo[s] = new Float32Array(N);
        kHi[s] = new Float32Array(N);
        kFast[s] = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          const [lo, hi] = this._insideOf(s, i) ? KD.in : KD.out;
          kLo[s][i] = lo;
          kHi[s][i] = hi;
          kFast[s][i] = lo +
              (hi - lo) *
                  clamp((1 / Math.max(lkmax[i], 1e-4) - 60) / (120 - 60), 0, 1);
        }
      }
    }
    for (let s = 0; s < 2; s++) {
      const sg = s ? 1 : -1;
      const ln = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        if (sg * LD[i] < edge || kmax70[i] < 1 / 450) continue;
        // kc: the bend round here (signed); kb, kf: the tightest bend this
        // side is the outside of, behind and ahead.
        let kc = 0;
        let kb = 0;
        let kf = 0;
        for (let o = -40; o <= 40; o += 2) {
          const v = K[wr(i + o, N)];
          if (Math.abs(v) > Math.abs(kc)) kc = v;
          const out = (v > 0) === (s === 0) ? Math.abs(v) : 0;
          if (o <= 0) {
            kb = Math.max(kb, out);
          } else if (o <= 30) {
            kf = Math.max(kf, out);
          }
        }
        for (let o = -80; o < -40; o += 2) {
          const v = K[wr(i + o, N)];
          if ((v > 0) === (s === 0)) kb = Math.max(kb, Math.abs(v));
        }
        const inside = Math.abs(kc) > 1 / 450 && (kc > 0) === (s === 1);
        if (inside || (kb > 1 / 450 && kb > kf * 1.5)) ln[i] = inside ? 2 : 1;
      }
      // On the inside: a little before and after the line touches.
      for (let i = 0; i < N; i++) {
        if (ln[i] === 2) {
          for (let o = -8; o <= 12; o++) {
            this.kerb[s][wr(i + o, N)] = 1;
          }
        }
      }
      for (let i = 0; i < N; i++) {
        if (ln[i] === 1) this.kerb[s][i] = 1;
      }
    }
    // def.apron: the barriers far enough out for the widest kerb, the apron
    // behind it and 1.5 m (the main straight keeps its walls). An apron
    // without def.kerbs (the Waldring, an older circuit given one) moves its
    // barriers out further down, only by its aprons.
    const NEED = this.def.apron ?
        w + (KD ? Math.max(KD.in[1], KD.out[1]) : 2.4) + this.def.apron + 1.5 :
        0;
    if (this.def.apron && KD) {
      const need = NEED;
      for (let s = 0; s < 2; s++) {
        for (let i = 0; i < N; i++) {
          want[s][i] = Math.max(want[s][i], need);
        }
      }
    }
    // Main straight: pit wall on the right, grandstand wall on the left.
    this.pitFrom = N - 150;
    this.pitTo = 170;
    for (let i = 0; i < N; i++) {
      const onStraight =
          (i > this.pitFrom || i < this.pitTo) && kmax30[i] < 1 / 400;
      if (onStraight) {
        want[1][i] = Math.min(want[1][i], w + 4.2);
        want[0][i] = Math.min(want[0][i], w + 5.5);
      }
    }
    // def.runoff: the barriers no further out than this [m], except on road
    // shared with another circuit (this.shared), which keeps that circuit's
    // barriers; from there the limit closes in at 0.6 m per metre, so the
    // barrier line has no step.
    const CAP = new Float32Array(N).fill(1e9);
    if (this.def.runoff) {
      const sh = this.shared;
      const D = new Float32Array(N).fill(1e9);
      for (let i = 0; i < N; i++) {
        if (!sh || !sh[i]) D[i] = 0;
      }
      for (let r = 0; r < 2; r++) {
        for (let i = 0; i < 2 * N; i++) {
          const a = wr(i, N);
          const b = wr(i - 1, N);
          D[a] = Math.min(D[a], D[b] + this.ds);
        }
      }
      for (let r = 0; r < 2; r++) {
        for (let i = 2 * N; i >= 0; i--) {
          const a = wr(i, N);
          const b = wr(i + 1, N);
          D[a] = Math.min(D[a], D[b] + this.ds);
        }
      }
      for (let i = 0; i < N; i++) {
        CAP[i] = this.def.runoff + 0.6 * D[i];
      }
    }
    // The barrier line on side s from the targets W into out. pd(x, z): the
    // distance to some other road it must keep clear of too (or null).
    const barOf = (s, W, out, pd) => {
      const b = smoothLoop(W, 14, 2);
      // Do not fold over on the inside of tight corners.
      for (let i = 0; i < N; i++) {
        const inside = (s === 1) === (K[i] > 0);
        if (inside && kmax30[i] > 1e-4) {
          b[i] = Math.min(b[i], Math.max(w + 2.2, 1 / kmax30[i] - 2.5));
        }
      }
      // Keep clear of other parts of the lap.
      const cl = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        let off = b[i];
        const sg = s === 0 ? -1 : 1;
        for (let it = 0; it < 40; it++) {
          const x = this.px[i] + this.nx[i] * off * sg;
          const z = this.pz[i] + this.nz[i] * off * sg;
          const od = pd ? Math.min(this._otherDist(x, z, i, 90), pd(x, z)) :
                          this._otherDist(x, z, i, 90);
          if (od >= Math.max(off - 0.4, w + 3.2) || off <= w + 1.8) break;
          off -= 0.75;
        }
        cl[i] = Math.max(off, w + 1.8);
      }
      const sm = smoothLoop(minLoop(cl, 5), 8, 2);
      for (let i = 0; i < N; i++) {
        out[i] = Math.min(sm[i], cl[i] + 0.6, CAP[i]);
      }
      // def.barEase: the barrier comes in by no more than this per metre of
      // road, on either side of a tight spot. Without it the line jumps by
      // 4 m within a metre where a hairpin's outside turns into the next
      // bend's inside (the older circuits have such a corner in their rail).
      const ease = this.def.barEase;
      if (ease) {
        for (let r = 0; r < 2 * N; r++) {
          const i = wr(r, N);
          out[i] = Math.min(out[i], out[wr(i - 1, N)] + ease * this.ds);
        }
        for (let r = 2 * N; r > 0; r--) {
          const i = wr(r, N);
          out[i] = Math.min(out[i], out[wr(i + 1, N)] + ease * this.ds);
        }
      }
    };
    for (let s = 0; s < 2; s++) {
      barOf(s, want[s], this.bar[s], null);
      // The kerbs: gaps of a few metres closed (in quick bends up to 30 m, so
      // a corner's own kerb and the long one out of it are one), tiny
      // fragments gone; the width eased along the kerb (no steps), never
      // nearer than 0.8 m to the barrier.
      if (KD) {
        // def.kerbs: the same with the def's widths, never narrower than its
        // narrowest, even by the barrier.
        this._fillGaps(this.kerb[s], 30, (a, b) => {
          const m = wr((a + b) >> 1, N);
          return b - a <= 8 || kFast[s][m] > kLo[s][m] + 0.4;
        });
        this._despeckle(this.kerb[s], 10);
        const kwT = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          kwT[i] = this.kerb[s][i] ? kFast[s][i] : kLo[s][i];
        }
        const kws = smoothLoop(kwT, 6, 2);
        for (let i = 0; i < N; i++) {
          this.kerbWd[s][i] = this.kerb[s][i] ?
              clamp(
                  Math.min(kws[i], this.bar[s][i] - w - 0.8), kLo[s][i],
                  kHi[s][i]) :
              0;
        }
      } else {
        this._fillGaps(
            this.kerb[s], 30,
            (a, b) => b - a <= 8 || fastW[wr((a + b) >> 1, N)] > kw + 0.4);
        this._despeckle(this.kerb[s], 10);
        const kwT = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          kwT[i] = this.kerb[s][i] ? fastW[i] : kw;
        }
        const kws = smoothLoop(kwT, 6, 2);
        for (let i = 0; i < N; i++) {
          this.kerbWd[s][i] = this.kerb[s][i] ?
              clamp(
                  Math.min(kws[i], this.bar[s][i] - w - 0.8),
                  Math.min(kw, kws[i]), 2.4) :
              0;
        }
      }
      // def.apron without def.kerbs (the Waldring: its kerbs sized against
      // the barriers as they were, above): the barriers move out only where
      // an apron goes (_apronKerb: behind a kerb that is not a bend's inside
      // one, eased out over 15 m), within 40 m of such a kerb, to NEED as
      // above, eased in and out along the lap like every barrier target.
      // Still clear of the rest of the lap and of the partner circuit's own
      // road (_pairDist), never further in than they were, and not on the
      // main straight (its walls). Nor where the partner circuit runs on
      // this road (the Motard's T10): its own barriers stand there, and these
      // stay as they were in front of them (moved out, they showed as a
      // second rail behind the Motard's); eased back to that over 30 m
      // either side.
      if (this.def.apron && !KD) {
        const on = new Uint8Array(N);
        for (let i = 0; i < N; i++) {
          on[i] = this._apronKerb(s, i) ? 1 : 0;
        }
        const near = maxLoop(on, Math.round(40 / this.ds));
        const W2 = Float32Array.from(want[s]);
        const B2 = new Float32Array(N);
        const straight = (i) =>
            (i > this.pitFrom || i < this.pitTo) && kmax30[i] < 1 / 400;
        const PR = this.def.pair && AX.TRACKS[this.def.pair];
        for (let i = 0; i < N; i++) {
          if (near[i] && !straight(i)) W2[i] = Math.max(W2[i], NEED);
        }
        barOf(s, W2, B2, PR ? (x, z) => this._pairDist(x, z) : null);
        const Ds = PR ? this._lapDist(this._pairSetup().shared) : null;
        for (let i = 0; i < N; i++) {
          if (!straight(i)) {
            this.bar[s][i] += Math.max(0, B2[i] - this.bar[s][i]) *
                (Ds ? smoothstep(0, 30, Ds[i]) : 1);
          }
        }
      }
      // Gravel traps where there is room on the outside of a corner.
      const os = smoothLoop(outsideness[s], 10, 1);
      for (let i = 0; i < N; i++) {
        const ke = w + Math.max(kw, this.kerbWd[s][i]);
        const room = this.bar[s][i] - (ke + 2.4);
        if (os[i] > 0.22 && room > (this.def.runoff ? 4 : 6.5)) {
          this.g0[s][i] = ke + 2.4;
          this.g1[s][i] = this.bar[s][i] - 1.2;
          this.barType[s][i] = 1;
        } else {
          this.g0[s][i] = 0;
          this.g1[s][i] = 0;
          this.barType[s][i] = 0;
        }
        const onStraight =
            (i > this.pitFrom || i < this.pitTo) && kmax30[i] < 1 / 400;
        if (onStraight) this.barType[s][i] = 2;
      }
      // Tidy: remove tiny gravel fragments.
      this._despeckle(this.barType[s], 16);
    }
  }
  /**
   * The partner circuit's own road (def.pair: the Motard's infield, for the
   * Waldring), built once: its centre line from the def's points where they
   * leave this circuit's road (off it by more than the kerb strip), as
   * segments in a grid of CELL [m]. From the def, not a built Track: that one
   * takes its heights from this circuit (heightsFrom), which is being built.
   * shared: 1 on the samples of this circuit whose line the partner's own
   * runs on (within 0.5 m of it, the same way round).
   * @return {!Object} {seg, g, CELL, shared}.
   * @private
   */
  _pairSetup() {
    if (!this._pair) {
      const P = AX.TRACKS[this.def.pair].build();
      const seg = [];
      const CELL = 20;
      const g = new Map();
      const shared = new Uint8Array(this.n);
      const off = (p) => {
        const j = this.nearest(p[0], p[1], -1);
        return Math.abs(this.lateral(j, p[0], p[1])) > this.hw + this.kerbW ||
            Math.abs(this.along(j, p[0], p[1])) > 2.5;
      };
      const O = P.map(off);
      for (let k = 0; k < P.length; k++) {
        const q = (k + 1) % P.length;
        if (O[k] || O[q]) seg.push([P[k][0], P[k][1], P[q][0], P[q][1]]);
      }
      seg.forEach((S, k) => {
        const key = Math.floor((S[0] + S[2]) / 2 / CELL) + ',' +
            Math.floor((S[1] + S[3]) / 2 / CELL);
        (g.get(key) || g.set(key, []).get(key)).push(k);
      });
      // The def's points lie about 4 m apart: each marks the samples round
      // it.
      for (let k = 0; k < P.length; k++) {
        const p = P[k];
        const q = P[(k + 1) % P.length];
        const j = this.nearest(p[0], p[1], -1);
        const dx = q[0] - p[0];
        const dz = q[1] - p[1];
        const dl = Math.hypot(dx, dz) || 1;
        if (Math.abs(this.lateral(j, p[0], p[1])) < 0.5 &&
            Math.abs(this.along(j, p[0], p[1])) < 2.5 &&
            (dx * this.tx[j] + dz * this.tz[j]) / dl > 0.995) {
          for (let o = -3; o <= 3; o++) {
            shared[this.wr(j + o)] = 1;
          }
        }
      }
      this._pair = {seg, g, CELL, shared};
    }
    return this._pair;
  }
  /**
   * Distance from (x, z) to the partner circuit's own road (_pairSetup).
   * @param {number} x
   * @param {number} z
   * @return {number} [m]; 1e9 when no segment lies in the 5 x 5 grid cells
   *     round the point.
   * @private
   */
  _pairDist(x, z) {
    const {seg, g, CELL} = this._pairSetup();
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    let best = 1e9;
    for (let a = -2; a <= 2; a++) {
      for (let b = -2; b <= 2; b++) {
        const L = g.get((cx + a) + ',' + (cz + b));
        if (!L) continue;
        for (const k of L) {
          const [ax, az, bx, bz] = seg[k];
          const dx = bx - ax;
          const dz = bz - az;
          const f = clamp(
              ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
          best = Math.min(best, Math.hypot(ax + dx * f - x, az + dz * f - z));
        }
      }
    }
    return best;
  }
  /**
   * Distance along the lap to the nearest sample where on[] is set.
   * @param {!Uint8Array} on Per sample: set or not.
   * @return {!Float32Array} [m] per sample (1e9 when none is set).
   * @private
   */
  _lapDist(on) {
    const N = this.n;
    const ds = this.ds;
    const D = new Float32Array(N).fill(1e9);
    for (let i = 0; i < N; i++) {
      if (on[i]) D[i] = 0;
    }
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < N; i++) {
        const b = mod(i - 1, N);
        if (D[b] + ds < D[i]) D[i] = D[b] + ds;
      }
    }
    for (let r = 0; r < 2; r++) {
      for (let i = N - 1; i >= 0; i--) {
        const b = mod(i + 1, N);
        if (D[b] + ds < D[i]) D[i] = D[b] + ds;
      }
    }
    return D;
  }
  /**
   * Does the kerb at sample i on side s get an apron behind it (def.apron)?
   * Every kerb that is not a bend's inside one (_insideOf), and not on the
   * inside of a bend right here either (_apexIn): _insideOf takes the
   * tightest bend within 40 m, so where a tighter one follows (a chicane, an
   * S, Capo Vento's Il Tuffo) the inside kerb of the first counts as the
   * outside of the next.
   * @param {number} s Side: 0 left, 1 right.
   * @param {number} i Sample index.
   * @return {boolean}
   * @private
   */
  _apronKerb(s, i) {
    return !!this.kerb[s][i] && !this._insideOf(s, i) &&
        !(this.def.apron && this._apexIn(s, i));
  }
  /**
   * (def.apron) Is sample i on the inside of a bend on side s by the
   * curvature right there: k smoothed over +-5 m (two passes), tighter than
   * R 60 m, bending toward s? Not in a def.cut span or within 15 m of one,
   * where the inside is the side being cut and has its apron by design. No
   * apron where this holds; it eases in from there over 15 m (_aprons).
   * @param {number} s Side: 0 left, 1 right.
   * @param {number} i Sample index.
   * @return {boolean}
   * @private
   */
  _apexIn(s, i) {
    if (!this._kLocal) {
      this._kLocal = smoothLoop(this.k, 5, 2);
      this._cutNear = new Uint8Array(this.n);
      const m = Math.ceil(15 / this.ds);
      for (let j = 0; j < this.n; j++) {
        if (this.cutAt(j)) {
          for (let o = -m; o <= m; o++) {
            this._cutNear[this.wr(j + o)] = 1;
          }
        }
      }
    }
    const k = this._kLocal[i];
    return !this._cutNear[i] && Math.abs(k) > 1 / 60 && (k > 0) === (s === 1);
  }
  /**
   * Closes runs of 0 no longer than maxGap between two set samples (round
   * the lap), with the value before the gap.
   * @param {!Uint8Array} arr Per sample, changed in place.
   * @param {number} maxGap Longest gap to close [samples].
   * @param {function(number, number): boolean} ok May the gap a..b go?
   * @private
   */
  _fillGaps(arr, maxGap, ok) {
    const N = arr.length;
    let last = -1;
    let first = -1;
    for (let i = 0; i < N; i++) {
      if (arr[i]) {
        if (first < 0) first = i;
        if (last >= 0 && i - last > 1 && i - last - 1 <= maxGap &&
            ok(last + 1, i)) {
          for (let q = last + 1; q < i; q++) {
            arr[q] = arr[last];
          }
        }
        last = i;
      }
    }
    if (first >= 0 && last >= 0 && N - last - 1 + first > 0 &&
        N - last - 1 + first <= maxGap && ok(last + 1, N + first)) {
      for (let q = last + 1; q < N + first; q++) {
        arr[q % N] = arr[last];
      }
    }
  }
  /**
   * Clears runs of a non-zero value shorter than minRun samples (except a
   * run that reaches the array's end).
   * @param {!Uint8Array} arr Per sample, changed in place.
   * @param {number} minRun Shortest run kept [samples].
   * @private
   */
  _despeckle(arr, minRun) {
    const N = arr.length;
    let i = 0;
    let guard = 0;
    while (i < N && guard++ < N * 2) {
      const v = arr[i];
      let j = i;
      while (j < N && arr[j] === v) {
        j++;
      }
      if (v !== 0 && j - i < minRun && j < N) {
        for (let q = i; q < j; q++) {
          arr[q] = 0;
        }
      }
      i = j;
    }
  }

  /**
   * Is side s the inside of the bend round sample i? By the tightest
   * curvature within 40 samples either way, if it is a bend at all
   * (tighter than R 450 m).
   * @param {number} s Side: 0 left, 1 right.
   * @param {number} i Sample index.
   * @return {boolean}
   * @private
   */
  _insideOf(s, i) {
    const N = this.n;
    const K = this.k;
    let kc = 0;
    for (let o = -40; o <= 40; o += 2) {
      const v = K[mod(i + o, N)];
      if (Math.abs(v) > Math.abs(kc)) kc = v;
    }
    return Math.abs(kc) > 1 / 450 && (kc > 0) === (s === 1);
  }
  /**
   * The apron (def.apron [m]): asphalt run-off (SURF.RUNOFF) behind the
   * kerb, apronW[s][i] wide (0 where there is none). Full width behind every
   * kerb that is not a bend's inside kerb, and in the def.cut spans on the
   * inside of each bend (the side that is cut); from there it eases out over
   * 15 m (past a kerb's end, along an inside kerb, past a span's end). Never
   * nearer than 1.2 m to the barrier. Gravel starts 0.5 m behind it; where no
   * gravel is left the trap goes, and so does the tyre barrier (barType 1)
   * there, and any piece of gravel shorter than 16 samples.
   * @private
   */
  _aprons() {
    const N = this.n;
    const A = this.def.apron;
    const EASE = 15;
    this.apronW = [new Float32Array(N), new Float32Array(N)];
    if (!A || this.open || this.real) return;
    const ds = this.ds;
    const cut = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      cut[i] = this.cutAt(i) ? 1 : 0;
    }
    // Metres to the nearest sample that is on, round the lap (as _lapDist).
    const dist = (on) => {
      const D = new Float32Array(N).fill(1e9);
      for (let i = 0; i < N; i++) {
        if (on[i]) D[i] = 0;
      }
      for (let r = 0; r < 2; r++) {
        for (let i = 0; i < N; i++) {
          const b = mod(i - 1, N);
          if (D[b] + ds < D[i]) D[i] = D[b] + ds;
        }
      }
      for (let r = 0; r < 2; r++) {
        for (let i = N - 1; i >= 0; i--) {
          const b = mod(i + 1, N);
          if (D[b] + ds < D[i]) D[i] = D[b] + ds;
        }
      }
      return D;
    };
    // In a cut span only the side being cut gets it: the inside of the bend
    // round here (the sign of the curvature, smoothed so it does not flicker
    // where the chicane changes direction; + = a right-hander, whose inside
    // is side 1).
    const ks = smoothLoop(this.k, 10, 2);
    for (let s = 0; s < 2; s++) {
      const cs = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        cs[i] = cut[i] && (ks[i] > 0) === (s === 1) ? 1 : 0;
      }
      const Dc = dist(cs);
      const on = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        on[i] = this._apronKerb(s, i) ? 1 : 0;
      }
      const Dk = dist(on);
      // None on a bend's inside right here (_apexIn); eased in from there
      // over 15 m.
      const apx = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        apx[i] = this._apexIn(s, i) ? 1 : 0;
      }
      const Da = dist(apx);
      for (let i = 0; i < N; i++) {
        const D = Math.min(Dk[i], Dc[i]);
        if (D >= EASE) continue;
        const ke = this.kerbEdge(s, i);
        const a = Math.min(
            A * (1 - smoothstep(0, EASE, D)), A * smoothstep(0, EASE, Da[i]),
            this.bar[s][i] - ke - 1.2);
        if (a <= 0) continue;
        this.apronW[s][i] = a;
        if (this.g0[s][i] > 0) {
          this.g0[s][i] = Math.max(this.g0[s][i], ke + a + 0.5);
          if (this.g0[s][i] > this.g1[s][i] - 0.5) {
            this.g0[s][i] = this.g1[s][i] = 0;
            if (this.barType[s][i] === 1) this.barType[s][i] = 0;
          }
        }
      }
      // What is left of a gravel trap shorter than 16 samples goes too (its
      // tyre barrier with it), round the lap.
      const gv = (i) => this.g0[s][mod(i, N)] > 0;
      let i0 = 0;
      while (i0 < N && gv(i0)) {
        i0++;
      }
      if (i0 < N) {
        for (let k = 0; k < N;) {
          if (!gv(i0 + k)) {
            k++;
            continue;
          }
          let e = k;
          while (e < N && gv(i0 + e)) {
            e++;
          }
          if (e - k < 16) {
            for (let q = k; q < e; q++) {
              const j = mod(i0 + q, N);
              this.g0[s][j] = this.g1[s][j] = 0;
              if (this.barType[s][j] === 1) this.barType[s][j] = 0;
            }
          }
          k = e;
        }
      }
    }
  }
  /**
   * Is sample i inside one of the def.cut spans ([[s0, s1], ...], metres
   * from the line; a span may run over the line)? A cut span is a chicane
   * that may be cut: there the apron goes only on the inside of each bend.
   * @param {number} i Sample index.
   * @return {boolean}
   */
  cutAt(i) {
    const C = this.def.cut;
    if (!C) return false;
    const s = i * this.ds;
    for (const [s0, s1] of C) {
      if (s0 <= s1 ? s >= s0 && s <= s1 : s >= s0 || s <= s1) return true;
    }
    return false;
  }
  /**
   * How far out the kerb ends on side s (where there is none, the strip it
   * would take).
   * @param {number} s Side: 0 left, 1 right.
   * @param {number} i Sample index.
   * @return {number} Distance from the centre line [m].
   */
  kerbEdge(s, i) {
    return this.hw + (this.kerb[s][i] ? this.kerbWd[s][i] : this.kerbW);
  }
  /**
   * Is sample i in the def.dirt span ([from, to], metres from the line),
   * where the road is dirt?
   * @param {number} i Sample index.
   * @return {boolean}
   */
  dirtAt(i) {
    const D = this.def.dirt;
    if (!D) return false;
    const s = i * this.ds;
    return s >= D[0] && s <= D[1];
  }
  /**
   * The surface under a point of the road or beside it.
   * @param {number} i Sample index.
   * @param {number} d Offset across the road [m] (- left, + right).
   * @return {number} An AX.SURF value.
   */
  surfaceAt(i, d) {
    const s = d < 0 ? 0 : 1;
    const a = Math.abs(d);
    const w = this.hw;
    if (this.real) return a <= w ? SURF.ROAD : this.vergeSurf[s][i];
    if (a <= w) return this.dirtAt(i) ? SURF.DIRT : SURF.ROAD;
    // An apron: asphalt behind the kerb, and where there is no kerb, from
    // the road's edge.
    const ap = this.apronW ? this.apronW[s][i] : 0;
    if (this.kerb[s][i] ? a <= w + this.kerbWd[s][i] : a <= w + this.kerbW) {
      return this.kerb[s][i] ? SURF.KERB : ap > 0 ? SURF.RUNOFF : SURF.GRASS;
    }
    if (ap > 0 && a <= this.kerbEdge(s, i) + ap) return SURF.RUNOFF;
    const g0 = this.g0[s][i];
    if (g0 > 0 && a >= g0 && a <= this.g1[s][i]) return SURF.GRAVEL;
    return SURF.GRASS;
  }

  /**
   * The racing line, by K1999-style curvature relaxation (relaxLine, before
   * the class), 1.5 m clear of the road's edges: ld (offset across the road
   * [m]), lx / lz and its curvature lk. On an open road it fades to the
   * centre over the first and last 80 samples.
   * @private
   */
  _racingLine() {
    const N = this.n;
    const px = this.px;
    const pz = this.pz;
    const nx = this.nx;
    const nz = this.nz;
    const margin = 1.5;
    const lo = new Float64Array(N).fill(-(this.hw - margin));
    const hi = new Float64Array(N).fill(this.hw - margin);
    const d = relaxLine(this, lo, hi);
    if (OPEN) {
      for (let i = 0; i < N; i++) {
        const e = Math.min(i, N - 1 - i);
        if (e < 80) d[i] *= e / 80;
      }
    }
    this.ld = smoothLoop(d, 3, 2);
    this.lx = new Float32Array(N);
    this.lz = new Float32Array(N);
    this.lk = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      this.lx[i] = px[i] + nx[i] * this.ld[i];
      this.lz[i] = pz[i] + nz[i] * this.ld[i];
    }
    const lk = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = wr(i - 4, N);
      const b = wr(i + 4, N);
      lk[i] = curv3(
          this.lx[a], this.lz[a], this.lx[i], this.lz[i], this.lx[b],
          this.lz[b]);
    }
    this.lk = smoothLoop(lk, 3, 2);
  }

  /**
   * Target speed along the racing line for a given bike.
   * @param {!Object} spec The bike's spec (AX.BIKES).
   * @param {number} pace Pace factor (falsy: 1).
   * @param {?Float32Array=} lk The curvature of another line to ride
   *     (default: the racing line's).
   * @param {number=} grip The road's grip (AX.gripOf: 0.8 wet). Less of it
   *     lowers corner speeds; the lean limit stays what it is.
   * @return {!Float32Array} Speed per sample [m/s].
   */
  speedProfile(spec, pace, lk, grip = 1) {
    const N = this.n;
    const g = AX.G;
    const ds = this.ds;
    lk = lk || this.lk;
    pace = pace || 1;
    const aLat =
        Math.min(
            spec.mu * g * grip, g * Math.tan(spec.maxLean * Math.PI / 180)) *
        0.90 * pace * pace;
    const aBrk =
        Math.min(spec.brake, g * (spec.wheelbase - spec.cgB) / spec.cgH) *
        0.86 * pace;
    const vTop = spec.dragTop * 0.995;
    const v = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      v[i] = Math.min(vTop, Math.sqrt(aLat / Math.max(1e-5, Math.abs(lk[i]))));
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = N - 1; i >= 0; i--) {
        const j = this.wr(i + 1);
        const vn = v[j];
        const lat = vn * vn * Math.abs(lk[i]) / aLat;
        const ab =
            aBrk * Math.sqrt(Math.max(0.06, 1 - lat * lat)) + 0.00018 * vn * vn;
        const lim = Math.sqrt(vn * vn + 2 * ab * ds);
        if (v[i] > lim) v[i] = lim;
      }
    }
    return v;
  }

  /**
   * The corners into this.corners, sorted by apex: runs of curvature tighter
   * than R 130 m (held while tighter than 0.7 of that, the same way round),
   * longer than 14 samples; each {from, to, apex, dir, radius, len}.
   * @private
   */
  _corners() {
    const N = this.n;
    const K = this.k;
    const out = [];
    let i = 0;
    // Start scanning from a straight bit.
    let off = 0;
    while (off < N && Math.abs(K[off]) > 1 / 200) {
      off++;
    }
    const thr = 1 / 130;
    while (i < N) {
      const a = (i + off) % N;
      if (Math.abs(K[a]) > thr) {
        const dir = Math.sign(K[a]);
        let j = i;
        let peak = 0;
        let apex = a;
        while (j < N && Math.abs(K[(j + off) % N]) > thr * 0.7 &&
               Math.sign(K[(j + off) % N]) === dir) {
          const b = (j + off) % N;
          if (Math.abs(K[b]) > peak) {
            peak = Math.abs(K[b]);
            apex = b;
          }
          j++;
        }
        if (j - i > 14) {
          out.push({
            from: a,
            to: (j + off) % N,
            apex,
            dir,
            radius: 1 / peak,
            len: j - i,
          });
        }
        i = j;
      } else {
        i++;
      }
    }
    out.sort((a, b) => a.apex - b.apex);
    this.corners = out;
  }

  /**
   * Curvature of a line given as offsets across the road, smoothed as the
   * racing line's lk.
   * @param {!ArrayLike<number>} d Offset across the road per sample [m].
   * @return {!Float32Array} Curvature per sample [1/m].
   */
  lineCurvature(d) {
    const N = this.n;
    const x = new Float32Array(N);
    const z = new Float32Array(N);
    const k = new Float32Array(N);
    const wr = (i) =>
        this.open ? Math.max(0, Math.min(N - 1, i)) : ((i % N) + N) % N;
    for (let i = 0; i < N; i++) {
      x[i] = this.px[i] + this.nx[i] * d[i];
      z[i] = this.pz[i] + this.nz[i] * d[i];
    }
    for (let i = 0; i < N; i++) {
      const a = wr(i - 4);
      const b = wr(i + 4);
      k[i] = curv3(x[a], z[a], x[i], z[i], x[b], z[b]);
    }
    const was = OPEN;
    OPEN = this.open;
    try {
      return smoothLoop(k, 3, 2);
    } finally {
      OPEN = was;
    }
  }

  /**
   * World position of a point d across the road at sample i.
   * @param {number} i Sample index (wrapped).
   * @param {number} d Offset across the road [m].
   * @param {!Array<number>=} out Array to write into.
   * @return {!Array<number>} [x, z].
   */
  pos(i, d, out) {
    out = out || [0, 0];
    i = this.wr(i);
    out[0] = this.px[i] + this.nx[i] * d;
    out[1] = this.pz[i] + this.nz[i] * d;
    return out;
  }

  /**
   * Nearest centre-line sample to (x, z), searched locally around hint;
   * falls back to a global search when that finds none within 55 m.
   * @param {number} x
   * @param {number} z
   * @param {number} hint A sample near the point, or -1 for a global search.
   * @return {number} Sample index.
   */
  nearest(x, z, hint) {
    const N = this.n;
    const px = this.px;
    const pz = this.pz;
    let best = -1;
    let bd = 1e18;
    if (hint >= 0) {
      for (let o = -28; o <= 44; o++) {
        const i = this.wr(hint + o);
        const dx = px[i] - x;
        const dz = pz[i] - z;
        const dd = dx * dx + dz * dz;
        if (dd < bd) {
          bd = dd;
          best = i;
        }
      }
      if (bd < 55 * 55) return best;
    }
    for (let i = 0; i < N; i += 4) {
      const dx = px[i] - x;
      const dz = pz[i] - z;
      const dd = dx * dx + dz * dz;
      if (dd < bd) {
        bd = dd;
        best = i;
      }
    }
    const c = best;
    for (let o = -4; o <= 4; o++) {
      const i = this.wr(c + o);
      const dx = px[i] - x;
      const dz = pz[i] - z;
      const dd = dx * dx + dz * dz;
      if (dd < bd) {
        bd = dd;
        best = i;
      }
    }
    return best;
  }
  /**
   * Offset of (x, z) across the road from sample i.
   * @param {number} i Sample index.
   * @param {number} x
   * @param {number} z
   * @return {number} [m] (- left, + right).
   */
  lateral(i, x, z) {
    return (x - this.px[i]) * this.nx[i] + (z - this.pz[i]) * this.nz[i];
  }
  /**
   * Distance of (x, z) along the road from sample i.
   * @param {number} i Sample index.
   * @param {number} x
   * @param {number} z
   * @return {number} [m] (+ = ahead).
   */
  along(i, x, z) {
    return (x - this.px[i]) * this.tx[i] + (z - this.pz[i]) * this.tz[i];
  }

  /**
   * A starting grid slot behind the start line.
   * @param {number} n Slot (0 = pole).
   * @return {!Array<number>} [x, z, yaw, sample index].
   */
  gridSlot(n) {
    const back = 9 + n * 5.2;
    const i = this.wr(this.startIdx + Math.round(-back / this.ds));
    const d = (n % 2 === 0 ? -1 : 1) * 2.7;
    return [
      this.px[i] + this.nx[i] * d,
      this.pz[i] + this.nz[i] * d,
      this.yaw[i],
      i,
    ];
  }
}
/**
 * The uphill bank laid back (_layBack).
 * s: the steepest the bank may rise [m/m, the world's own: 0.9 is about
 * 35 degrees of the real ground at a height scale of 1.3].
 * max: the steepest any row may be made to rise to meet the DEM by the
 * strip's edge [m/m].
 * d0: how far past the start of groundAt's ease (the asphalt's edge, a flat
 * shoulder's end) it starts [m].
 * hold: the rows (2 m each) next to a row that keeps the DEM that keep it
 * too. ramp: the rows it eases in over from them. near: the rows either way
 * whose steepest slope a row takes.
 * @const {!Object}
 */
Track.LAY = {
  s: 0.9,
  max: 4,
  d0: 0.75,
  hold: 1,
  ramp: 2,
  near: 2,
};

AX.Track = Track;
// Shared, read-only tracks (a variant's partner circuit). While one is built
// it does not look for its own partner (no endless pair).
const TRK = {};
let PAIRING = 0;
/**
 * The shared, read-only Track for id, built on first use.
 * @param {string} id Track id (a key of AX.TRACKS).
 * @return {!Track}
 */
AX.trackOf = (id) => {
  if (!TRK[id]) {
    PAIRING++;
    try {
      TRK[id] = new Track(id);
    } finally {
      PAIRING--;
    }
  }
  return TRK[id];
};
// The track helpers, for js/passstyle.js and the tools/circuit checks.
AX.trackUtil = {
  smoothLoop,
  minLoop,
  maxLoop,
  curv3,
  vnoise2,
  ridge,
  turtle,
  relaxLine,
  cutNeedsSteering,
  COARSE,
};
if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof globalThis !== 'undefined' ? globalThis : window);
