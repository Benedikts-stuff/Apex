/**
 * @fileoverview Circuit check: hard braking into a corner the way a player
 * does it, on every bike, and the rear wheel staying down.
 *
 * Every bike brakes with no aids ('pro', Off) and with the full ones ('easy',
 * Full), on the keyboard (the brake key, the weight back or left alone) and on
 * a pad (the trigger squeezed hard: 0.7 of it with no aids, the hardest
 * braking that keeps the rear down on a flat road, since a full trigger with
 * no ABS is a stoppie anywhere; all of it with Full). The rear wheel may come
 * up no more than it does in the same braking on a flat road (1.5 times that,
 * and at least 3 cm), and nobody crashes.
 *
 *     node tools/circuit/brake.check.js <id> \
 *         [--gate <name>,<from>,<at a/b>,<flat a/b|->,<to>,<out>]
 *
 * Exits with 1 when a run fails. --gate: another braking zone instead of the
 * def's, e.g. to compare one elsewhere.
 *
 * The def's gates: def.target.brakes = [{name, from, at: [...], flat: [...],
 * to, out}, ...] (metres from the line):
 *     from  where the rider takes over from the AI (it has ridden the lap
 *           from the grid on that bike, with the rider's assists)
 *     at    brake points ridden at the AI's own entry speed: the AI's
 *           throttle and line up to there, then the brakes hard on
 *     flat  brake points ridden flat out: full throttle from `from` (on the
 *           keyboard the weight forward, as keysLap rides), then the brakes
 *     to    the corner: the brakes come off once the bike is down to the AI's
 *           own speed there (or by there)
 *     out   the AI rides on to here (crashes count up to here)
 *
 * The steering is the AI's all the way (its line). The rear wheel's lift: how
 * far it is up from the road against the front, i.e. the stoppie (the pitch
 * about the front wheel: wheelbase x sin) plus the rear end hanging off the
 * road on the suspension (suspR below 0: over a crest braked hard, the front
 * pressed down and the rear unloaded, it leaves the road and looks like a
 * stoppie just the same).
 *
 * The flat reference: the same bike, assists and inputs, from the speed the
 * bike had at the brake point, braked to the same speed on the flat plane
 * (tools/phys/lib.js). It measures the stoppie (pitch) only, as on the flat
 * plane the rear has no road to leave, while the run on the track counts the
 * rear hanging off the road as well: the comparison is the stricter for it.
 */
'use strict';
const L = require('../phys/lib.js');
const {AX, H} = L;

const id = process.argv[2];
if (!id || !AX.TRACKS[id]) {
  console.log(
      'usage: node tools/circuit/brake.check.js <id> [--gate <name>,<from>,<at a/b>,<flat a/b|->,<to>,<out>]' +
      (id ? ' (no such track: ' + id + ')' : ''));
  process.exit(2);
}
const t = L.track(id);
const def = t.def;
const sc = def.elev ? t.length / (def.elevLen || 2983) : 1;
// --gate <name>,<from>,<at a/b/..>,<flat a/b/.. or ->,<to>,<out>: a braking
// zone of your own instead of the def's (to compare).
const gi = process.argv.indexOf('--gate');
const ga = gi > 0 ? process.argv[gi + 1].split(',') : null;
const pts = (v) => (v === '-' ? [] : v.split('/').map(Number));
const gates = ga ? [{
  name: ga[0],
  from: +ga[1],
  at: pts(ga[2]),
  flat: pts(ga[3]),
  to: +ga[4],
  out: +ga[5],
}] :
                   (def.target && def.target.brakes) || [];
if (!gates.length) {
  console.log('brake ' + id + ': no def.target.brakes - nothing to check');
  process.exit(0);
}

const INPUTS = [
  {name: 'keys, weight back', analog: false, body: -1},
  {name: 'keys', analog: false, body: 0},
  {name: 'pad', analog: true, body: 0},
];
const lever = (inp, as) => (inp.analog && as === 'pro' ? 0.7 : 1);
// The rear wheel's height over the road against the front [m].
const lift = (b) => Math.max(
    0,
    b.spec.wheelbase * Math.sin(Math.max(0, -b.pitch)) + Math.max(0, -b.suspR) -
        Math.max(0, -b.suspF));

// The AI's own speed at the corner, per bike (its assists, M.aiLap's pace).
function aiSpeedAt(bike, s0) {
  const E = L.ENGINES.alt;
  const b = E.make(bike, t, 'ai');
  b.placeOnGrid(0);
  const ai = new AX.AIRider(b, t, 0.97, 5);
  ai.react = 0;
  for (let i = 0; i < 120 * 300; i++) {
    b.step(H, ai.update(H, [b], i * H));
    const s = b.idx * t.ds;
    if (s >= s0 && s < s0 + 30) return b.speed;
  }
  return null;
}
// One run: the AI from the grid, the rider from g.from; mode 'ai' (the AI's
// throttle to sb) or 'flat' (full throttle to sb).
function ride(bike, as, inp, g, sb, mode, vEnd) {
  const E = L.ENGINES.alt;
  const b = E.make(bike, t, as);
  b.placeOnGrid(0);
  const ai = new AX.AIRider(b, t, 0.97, 5);
  ai.react = 0;
  const from = g.from * sc;
  const to = g.to * sc;
  const out = g.out * sc;
  sb *= sc;
  let ph = 0;
  const m = {vb: null, lift: 0, crash: null};
  for (let i = 0; i < 120 * 300; i++) {
    const a = ai.update(H, [b], i * H);
    const s = b.idx * t.ds;
    if (ph === 0 && s >= from && s < from + 40) ph = 1;
    if (ph === 1 && s >= sb) {
      ph = 2;
      m.vb = b.speed;
    }
    if (ph === 2 && (b.speed <= vEnd || s >= to)) ph = 3;
    let u = a;
    if (ph === 1 && mode === 'flat') {
      u = {
        steer: a.steer,
        steerAnalog: true,
        analog: inp.analog,
        throttle: 1,
        brake: 0,
        rearBrake: 0,
        bodyX: 0,
        bodyY: inp.analog ? 0 : 1,
        autoHang: true,
      };
    }
    if (ph === 2) {
      u = {
        steer: a.steer,
        steerAnalog: true,
        analog: inp.analog,
        throttle: 0,
        brake: lever(inp, as),
        rearBrake: 0,
        bodyX: 0,
        bodyY: inp.body,
        autoHang: true,
      };
    }
    b.step(H, u);
    if (ph >= 2) m.lift = Math.max(m.lift, lift(b));
    if (b.crashed) {
      m.crash = b.crashType + ' at ' + Math.round(s) + ' m';
      break;
    }
    if (ph === 3 && s >= out) break;
  }
  return m;
}
// The same braking on the flat plane from v0 down to vEnd, then 0.5 s off
// the brakes.
function flatLift(bike, as, inp, v0, vEnd) {
  let tOff = null;
  const o = L.run('alt', bike, {
    assist: as,
    v0,
    T: 8,
    through: true,
    script: (tt, b) => {
      if (tOff == null && b.speed <= vEnd) tOff = tt;
      const on = tOff == null || tt < tOff;
      return {
        steer: 0,
        steerAnalog: true,
        analog: inp.analog,
        throttle: 0,
        brake: on ? lever(inp, as) : 0,
        bodyY: inp.body,
        autoHang: true,
      };
    },
  });
  let mx = 0;
  for (const e of o.tr) {
    mx = Math.max(
        mx, AX.BIKES[bike].wheelbase * Math.sin(Math.max(0, -e.pitch)));
  }
  return {lift: mx, crash: o.crash};
}

let bad = 0;
for (const g of gates) {
  console.log(
      'brake ' + id + ', ' + g.name + ': from ' + g.from + ' m, brakes at ' +
      g.at.join('/') + ' m (the AI\'s speed)' +
      (g.flat && g.flat.length ? ' and ' + g.flat.join('/') + ' m (flat out)' :
                                 '') +
      ', off at the AI\'s speed at ' + g.to + ' m, on to ' + g.out +
      ' m; rear lift <= max(1.5 x flat, 3 cm)');
  for (const bike of AX.BIKE_ORDER) {
    const vEnd = aiSpeedAt(bike, g.to * sc);
    for (const as of ['pro', 'easy']) {
      for (const inp of INPUTS) {
        const runs = g.at.map((sb) => [sb, 'ai'])
                         .concat((g.flat || []).map((sb) => [sb, 'flat']));
        const why = [];
        const cells = [];
        for (const [sb, mode] of runs) {
          const m = ride(bike, as, inp, g, sb, mode, vEnd);
          if (m.vb == null) {
            why.push(
                sb + (mode === 'flat' ? 'f' : '') + ' never reached' +
                (m.crash ? ' (' + m.crash + ')' : ''));
            cells.push(sb + (mode === 'flat' ? 'f' : '') + ' -');
            continue;
          }
          const f = flatLift(bike, as, inp, m.vb, vEnd);
          const lim = Math.max(1.5 * f.lift, 0.03);
          const cell = sb + (mode === 'flat' ? 'f' : '') + ' ' +
              m.vb.toFixed(0) + ' m/s ' + (m.lift * 100).toFixed(1) + '/' +
              (lim * 100).toFixed(1) + ' cm' + (m.crash ? ' ' + m.crash : '');
          cells.push(cell);
          if (m.lift > lim) {
            why.push(
                sb + (mode === 'flat' ? 'f' : '') + ' rear up ' +
                (m.lift * 100).toFixed(1) + ' > ' + (lim * 100).toFixed(1) +
                ' cm');
          }
          if (m.crash) {
            why.push(
                sb + (mode === 'flat' ? 'f' : '') + ' crashed (' + m.crash +
                ')');
          }
          if (f.crash) {
            why.push(
                sb + (mode === 'flat' ? 'f' : '') + ' crashed on the flat (' +
                f.crash.type + ')');
          }
        }
        if (why.length) bad++;
        console.log(
            (why.length ? 'FAIL ' : 'ok   ') +
                bike.padEnd(
                    10) + as.padEnd(5) + inp.name.padEnd(18) + cells.join(' | ') + (why.length ? '  (' + why.join(', ') + ')' : ''));
      }
    }
  }
}
console.log(
    bad ? 'brake ' + id + ': ' + bad + ' run(s) FAILED' :
          'brake ' + id + ': all clean');
process.exit(bad ? 1 : 0);
