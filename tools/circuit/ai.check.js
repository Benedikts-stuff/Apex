/**
 * @fileoverview Circuit check: the AI rides a clean lap of a circuit on every
 * bike (M.aiLap in tools/phys/manoeuvres.js: pace 0.97, from the grid).
 *
 * Usage:
 *     node tools/circuit/ai.check.js <id> [--bikes a,b] [--wet]
 *         [--max-both <s>]
 *         [--front-off <min>,<max> [--front-bikes a,b] [--at <s0>,<s1>]]
 *         [--air <min>,<max> [--air-bikes a,b]] [--air-max <s>]
 *         [--air-at <s0>,<s1>]
 *
 *   --bikes      The bikes to ride (default AX.BIKE_ORDER; a bike not in the
 *                menu by name).
 *   --wet        A wet road (AX.gripOf('wet'), set as the game sets it,
 *                before the AI plans).
 *   --max-both   A bike fails when both its wheels are off the road for
 *                longer than this at a stretch [s], anywhere on the lap.
 *   --front-off  The bikes in --front-bikes (default strada,saetta) fail when
 *                their front wheel is off the road (b.airF) for less than min
 *                or more than max [s] in all, between --at s0 and s1 [m from
 *                the line] (default: the first crest, 50 m before its top to
 *                80 m after it).
 *   --air        The bikes in --air-bikes (default strada) fail when their
 *                flight at the jump is shorter than min or longer than max
 *                [s]. The flight at the jump: the longest stretch with both
 *                wheels off (b.airF && b.airR) that starts between --air-at
 *                s0 and s1 (default: def.jump, 10 m before the ramp to 30 m
 *                past its foot).
 *   --air-max    Every bike fails whose flight at the jump is longer than
 *                this [s].
 *
 * Gates from the track def (flags given on the command line win):
 * - def.target.air = {at: [s0, s1], flight: [min, max], of: [bikes], max,
 *   both}, for a jump that is the road's own crest with no def.jump (Mesa
 *   Roja's El Salto): the defaults of --air-at, --air, --air-bikes, --air-max
 *   and --max-both.
 * - def.target.both: the default of --max-both when def.target.air gives none
 *   (Capo Vento).
 * - def.target.crests = [{name, at: [s0, s1], front: [min, max], of: [bikes],
 *   both}, ...]: the gates over the def's crests (Il Faro, La Pared). The
 *   bikes in of (default every bike) fail when their front wheel is off for
 *   less than min or more than max [s] in all between s0 and s1 [m from the
 *   line]; every bike fails whose both wheels are off longer than both [s] at
 *   a stretch there. --front-off on the command line replaces them (with
 *   --at, or the first crest's window).
 *
 * Prints per bike: the lap time, the crashes, the front-off time over each
 * crest (def.rough.swells, 50 m before its top to 80 m after it; and in the
 * --at window when one is given) and the longest stretch with both wheels off
 * (and with def.jump or --air-at the flight at the jump). Then PAR
 * suggestions: the AI's lap rounded up to 0.5 s. An open track (def.open:
 * pass, kesselberg, oberjoch) has no lap: the AI rides from the grid to the
 * finish line (finishS) and that time is the PAR.
 *
 * Exit 1 when a bike crashes, does not finish the lap or misses a gate; exit 2
 * on a usage error (no such track or bike, a gate flag without its window).
 */
'use strict';
const L = require('../phys/lib.js');
const {M} = require('../phys/manoeuvres.js');
const {AX, H} = L;
// The real roads (kesselberg, oberjoch) add themselves to AX.TRACKS.
require('../../tracks/roads.js');

const argv = process.argv.slice(2);
const id = argv[0];
const wet = argv.includes('--wet');
const arg = (k) => {
  const i = argv.indexOf('--' + k);
  return i >= 0 ? argv[i + 1] : null;
};
const nums = (v) => v.split(',').map(Number);
if (!id || id.startsWith('--') || !AX.TRACKS[id]) {
  console.log(
      'usage: node tools/circuit/ai.check.js <id> [--bikes a,b] [--wet] [--max-both <s>] [--front-off <min>,<max> [--front-bikes a,b] [--at <s0>,<s1>]] [--air <min>,<max> [--air-bikes a,b]] [--air-max <s>] [--air-at <s0>,<s1>]' +
      (id ? ' (no such track: ' + id + ')' : ''));
  process.exit(2);
}
const t = L.track(id);
const def = t.def;
const sc = def.elev ? t.length / (def.elevLen || 2983) : 1;
// The crests' tops [m from the line]: def.rough.swells, scaled by sc (the
// track's length over def.elevLen, default 2983, on a def with elev).
const crests = ((def.rough && def.rough.swells) || []).map((e) => e[0] * sc);
// Signed distance from c to s around the lap [m].
const rel = (s, c) => {
  let d = s - c;
  if (d > t.length / 2) d -= t.length;
  if (d < -t.length / 2) d += t.length;
  return d;
};
// The window over a crest: 50 m before its top to 80 m after it.
const inWin = (s, c) => {
  const d = rel(s, c);
  return d >= -50 && d <= 80;
};
// The def's own gates for its jump, when it is no def.jump.
const TA = def.target && def.target.air;
const maxBoth = arg('max-both') != null   ? +arg('max-both') :
    TA && TA.both != null                 ? TA.both :
    def.target && def.target.both != null ? def.target.both :
                                            null;
const frontOff = arg('front-off') != null ? nums(arg('front-off')) : null;
const frontBikes = (arg('front-bikes') || 'strada,saetta').split(',');
const at = arg('at') != null ? nums(arg('at')) :
    crests.length            ? [crests[0] - 50, crests[0] + 80] :
                               null;
if (frontOff && !at) {
  console.log('--front-off needs --at (the track has no crest)');
  process.exit(2);
}
// Whether s lies in the window w = [s0, s1]; s0 > s1 wraps over the line.
const within = (s, w) =>
    w[0] <= w[1] ? s >= w[0] && s <= w[1] : s >= w[0] || s <= w[1];
const inAt = (s) => at && within(s, at);
// The crest gates: the def's (def.target.crests), unless --front-off is
// given (then that one).
const CG = frontOff ? [] : (def.target && def.target.crests) || [];
// The jump: where a flight that counts may start (def.jump: 10 m before the
// ramp to 30 m past the foot of its down slope).
const J = def.jump;
const airAt = arg('air-at') != null ? nums(arg('air-at')) :
    J  ? [J[0] - 10, J[0] + J[1] + J[2] + J[3] + 30] :
    TA ? TA.at :
         null;
const air = arg('air') != null ? nums(arg('air')) :
    TA && TA.flight            ? TA.flight :
                                 null;
const airBikes = arg('air-bikes') ? arg('air-bikes').split(',') :
    TA && TA.of                   ? TA.of :
                                    ['strada'];
const airMax = arg('air-max') != null ? +arg('air-max') :
    TA && TA.max != null              ? TA.max :
                                        null;
if ((air || airMax != null) && !airAt) {
  console.log('--air and --air-max need --air-at (the track has no jump)');
  process.exit(2);
}
const inAir = (s) => airAt[0] <= airAt[1] ? s >= airAt[0] && s <= airAt[1] :
                                            s >= airAt[0] || s <= airAt[1];

const BIKES = arg('bikes') ? arg('bikes').split(',') : AX.BIKE_ORDER;
const unknown = BIKES.filter((b) => !AX.BIKES[b]);
if (unknown.length) {
  console.log('no such bike: ' + unknown.join(', '));
  process.exit(2);
}
let bad = 0;
const par = {};
console.log(
    'circuit ' + id + ', ' + (wet ? 'wet' : 'dry') + ', AI pace 0.97' +
    (maxBoth != null ? ', both off <= ' + maxBoth + ' s' : '') +
    CG.map(
          (g) => ', ' + (g.name || 'crest') + ' ' + g.at.join('-') + ' m:' +
              (g.front ? ' front off ' + g.front.join('-') + ' s for ' +
                       (g.of ? g.of.join(',') : 'all') :
                         '') +
              (g.both != null ? ' both off <= ' + g.both + ' s' : ''))
        .join('') +
    (frontOff ? ', front off ' + frontOff.join('-') + ' s for ' +
             frontBikes.join(',') + ' between ' +
             at.map((v) => Math.round(v)).join('-') + ' m' :
                '') +
    (air ? ', jump flight ' + air.join('-') + ' s for ' + airBikes.join(',') :
           '') +
    (airMax != null ? ', jump flight <= ' + airMax + ' s for all' : '') +
    (airAt && (air || airMax != null) ?
         ' (starting ' + airAt.map((v) => Math.round(v)).join('-') + ' m)' :
         ''));
for (const bike of BIKES) {
  const front = crests.map(() => 0);
  const cgF = CG.map(() => 0);
  const cgB = CG.map(() => 0);
  let both = 0;
  let bothMax = 0;
  let frontAt = 0;
  let flight = 0;
  let flying = false;
  let fromJump = false;
  let jumpAir = 0;
  const r = M.aiLap('alt', bike, id, {
    weather: wet ? 'wet' : undefined,
    onStep: (b) => {
      const s = b.idx * t.ds;
      crests.forEach((c, k) => {
        if (b.airF && inWin(s, c)) front[k] += H;
      });
      if (b.airF && inAt(s)) frontAt += H;
      both = b.airF && b.airR ? both + H : 0;
      bothMax = Math.max(bothMax, both);
      CG.forEach((g, k) => {
        if (within(s, g.at)) {
          if (b.airF) cgF[k] += H;
          cgB[k] = Math.max(cgB[k], both);
        }
      });
      // A flight counts at the jump when it took off inside the window.
      if (airAt) {
        if (b.airF && b.airR) {
          if (!flying) {
            flying = true;
            flight = 0;
            fromJump = inAir(s);
          }
          flight += H;
          if (fromJump) jumpAir = Math.max(jumpAir, flight);
        } else {
          flying = false;
        }
      }
    },
  });
  const why = [];
  if (r.crashes > 0) why.push('crashed');
  if (r.time == null) why.push('no lap');
  if (maxBoth != null && bothMax > maxBoth) {
    why.push('both off ' + bothMax.toFixed(3) + ' > ' + maxBoth);
  }
  if (frontOff && frontBikes.includes(bike) &&
      (frontAt < frontOff[0] || frontAt > frontOff[1])) {
    why.push(
        'front off ' + frontAt.toFixed(3) + ' outside ' + frontOff.join('-'));
  }
  CG.forEach((g, k) => {
    const nm = g.name || 'crest ' + g.at.join('-');
    if (g.front && (!g.of || g.of.includes(bike)) &&
        (cgF[k] < g.front[0] || cgF[k] > g.front[1])) {
      why.push(
          nm + ' front off ' + cgF[k].toFixed(3) + ' outside ' +
          g.front.join('-'));
    }
    if (g.both != null && cgB[k] > g.both) {
      why.push(nm + ' both off ' + cgB[k].toFixed(3) + ' > ' + g.both);
    }
  });
  if (air && airBikes.includes(bike) &&
      (jumpAir < air[0] || jumpAir > air[1])) {
    why.push('jump flight ' + jumpAir.toFixed(3) + ' outside ' + air.join('-'));
  }
  if (airMax != null && jumpAir > airMax) {
    why.push('jump flight ' + jumpAir.toFixed(3) + ' > ' + airMax);
  }
  if (why.length) bad++;
  if (r.time != null && !r.crashes) par[bike] = Math.ceil(r.time * 2) / 2;
  console.log(
      (why.length ? 'FAIL ' : 'ok   ') + bike.padEnd(10) + ' lap ' +
      (r.time == null ? 'none' : r.time.toFixed(2) + ' s') + '  crashes ' +
      r.crashes + '  vmax ' + r.vmax + ' m/s' +
      crests
          .map(
              (c, k) => '  front off at ' + Math.round(c) + ' m ' +
                  front[k].toFixed(3) + ' s')
          .join('') +
      (arg('at') != null ?
           '  front off ' + at.join('-') + ' m ' + frontAt.toFixed(3) + ' s' :
           '') +
      CG.map(
            (g, k) => '  ' + (g.name || 'crest') + ' front ' +
                cgF[k].toFixed(3) + ' s both ' + cgB[k].toFixed(3) + ' s')
          .join('') +
      '  both off max ' + bothMax.toFixed(3) + ' s' +
      (airAt ? '  jump flight ' + jumpAir.toFixed(3) + ' s' : '') +
      (why.length ? '  (' + why.join(', ') + ')' : ''));
}
// PAR: the clean laps rounded up to 0.5 s.
console.log(
    'PAR suggestion (' + (wet ? 'wet' : 'dry') + '): ' +
    JSON.stringify(par)
        .replace(/"/g, '')
        .replace(/:/g, ': ')
        .replace(/,/g, ', '));
console.log(
    bad ? 'ai ' + id + ': ' + bad + ' bike(s) FAILED' :
          'ai ' + id + ': all bikes clean');
process.exit(bad ? 1 : 0);
