/**
 * @fileoverview APEX physics tests: the risk model, counted. How often a tyre
 * lets go at the limit (a slip), how often that is saved, how often it ends on
 * the ground, for a rider who reacts in time, one who reacts late, and one who
 * does nothing.
 *
 *     node tools/phys/risk.js           all bikes, Sport and Off, pad and keys
 *     node tools/phys/risk.js --detail  every case on its own line
 *
 * Off is the assist level 'pro' in AX.ASSISTS.
 *
 * A save counts as "by hand" when the rider's input took it (throttle rolled
 * off or the bike stood up), otherwise "by itself".
 */
'use strict';
const L = require('./lib.js');
const {AX, H} = L;
const args = process.argv.slice(2);
const detail = args.includes('--detail');

// Reaction time after the slip [s].
const RIDERS = {
  quick: 0.3,
  late: 0.75,
  slow: 1.0,
  slower: 1.15,
  none: Infinity,
};

// One case: corner at speed v [m/s] with steering s, the throttle whacked open
// at t = 1.5 s (rear), or the front brake grabbed at t = 1.5 s (front). The
// rider: after the slip (rear) or the twitch (front) and his reaction time,
// rolls the throttle off by 0.4 / lets go of the brake. Runs 6 s; returns the
// slips, the saves (by hand / by itself) and the crash, if any.
function one(bike, assist, keys, kind, v, s, rider) {
  const E = L.ENGINES.alt;
  const trk = L.track('flat');
  const b = E.make(bike, trk, assist);
  E.spawn(b, v);
  const react = RIDERS[rider];
  const inp = {};
  const ev = {slips: 0, savesHand: 0, savesSelf: 0, crash: null};
  let tSlip = null;
  let opened = false;
  let thr = 0.3;
  let brk = 0;
  let handSince = null;
  let prevRut = 0;
  for (let i = 0; i < Math.round(6 / H); i++) {
    const t = i * H;
    if (kind === 'rear') {
      if (t >= 1.5 && !opened) {
        thr = 1;
        opened = true;
      }
    } else if (t >= 1.5 && t < 4 && tSlip == null) {
      brk = 0.75;
    }
    // He reacts to each slip in turn: once per slip, his reaction time after
    // it.
    if (tSlip != null && t - tSlip >= react) {
      if (kind === 'rear') {
        thr = Math.max(0, thr - 0.4);
      } else {
        brk = 0;
      }
      handSince = t;
      tSlip = null;
    }
    Object.assign(
        inp, L.BASE,
        keys ? {
          analog: false,
          steerAnalog: false,
          leanAssist: true,
          autoHang: true,
          steer: s > 0 ? 1 : 0,
        } :
               {steer: s},
        {throttle: kind === 'rear' ? thr :
             brk > 0               ? 0 :
                                     0.2,
         brake: brk});
    b.step(H, inp);
    if (b.crashed) {
      ev.crash = b.crashType + '@' + t.toFixed(2) +
          (handSince != null ? ' after-react' : '');
      break;
    }
    // The rear lets go: rutT is set; it ends in a save (rutT back to 0 without
    // a crash).
    const rut = b.rutT || 0;
    if (kind === 'rear' && rut > 0 && prevRut <= 0) {
      ev.slips++;
      tSlip = t;
      handSince = null;
    }
    if (kind === 'rear' && rut <= 0 && prevRut > 0) {
      if (handSince != null) {
        ev.savesHand++;
      } else {
        ev.savesSelf++;
      }
    }
    prevRut = rut;
    // The front: the twitch at FR_SLIP, saved when frT runs back down to 0
    // without a crash.
    if (kind === 'front') {
      if ((b.frT || 0) > 0.2 && !ev._fr) {
        ev._fr = true;
        ev.slips++;
        tSlip = t;
        handSince = null;
      }
      if (ev._fr && (b.frT || 0) === 0) {
        ev._fr = false;
        if (handSince != null) {
          ev.savesHand++;
        } else {
          ev.savesSelf++;
        }
      }
    }
  }
  delete ev._fr;
  return ev;
}

const bikes = AX.BIKE_ORDER;
const assists = ['sport', 'pro'];
// Speeds v [m/s] and steering s per kind.
const CASES = {
  rear: {v: [14, 18, 24, 30], s: [0.55, 0.75, 0.95]},
  front: {v: [20, 28, 36], s: [0.45, 0.65, 0.85]},
};
const sum = {};
for (const kind of ['rear', 'front']) {
  for (const assist of assists) {
    for (const keys of [false, true]) {
      for (const rider of Object.keys(RIDERS)) {
        const k =
            kind + ' ' + assist + ' ' + (keys ? 'keys' : 'pad ') + ' ' + rider;
        const a = sum[k] = {cases: 0, slips: 0, hand: 0, self: 0, crashes: 0};
        for (const bike of bikes) {
          for (const v of CASES[kind].v) {
            for (const s of CASES[kind].s) {
              const e = one(bike, assist, keys, kind, v, s, rider);
              a.cases++;
              a.slips += e.slips;
              a.hand += e.savesHand;
              a.self += e.savesSelf;
              if (e.crash) a.crashes++;
              if (detail) console.log(k, bike, v, s, JSON.stringify(e));
            }
          }
        }
      }
    }
  }
}
console.log(
    'case                        cases slips  saved:hand  saved:self  crashes');
for (const k in sum) {
  const a = sum[k];
  console.log(
      k.padEnd(28), String(a.cases).padStart(4), String(a.slips).padStart(5),
      String(a.hand).padStart(10), String(a.self).padStart(11),
      String(a.crashes).padStart(8));
}
