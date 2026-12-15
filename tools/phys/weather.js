/**
 * @fileoverview Physics tests of the weather: a wet road means less grip
 * (AX.WEATHER), for the bike and for the AI's plan; tapes carry the weather.
 *
 *     node tools/phys/weather.js
 *
 * Exits with 1 on any failure.
 */
'use strict';
const L = require('./lib.js');
const {AX, H, BASE} = L;

let fails = 0;
const test = (name, f) => {
  try {
    f();
    console.log('ok   ' + name);
  } catch (e) {
    fails++;
    console.log('FAIL ' + name + '\n     ' + (e && e.message || e));
  }
};
const eq = (a, b, what) => {
  if (a !== b) throw new Error((what || 'value') + ': ' + a + ' !== ' + b);
};
const ok = (c, what) => {
  if (!c) throw new Error(what);
};

// A bike on the flat plane (spawn() then sets it rolling straight along +x at
// speed v).
const bikeOn = (weather, specId, assist) => {
  const o = {assist: AX.ASSISTS[assist || 'sport'], isPlayer: true};
  if (weather !== undefined) o.weather = weather;
  const b = new AX.Bike(AX.BIKES[specId || 'corsa'], L.track('flat'), o);
  return b;
};
const spawn = (b, v) => L.ENGINES.alt.spawn(b, v);

// Whether the bike holds a circle of radius R [m] at speed v [m/s] for T s: a
// hand on the throttle for the speed, an integrator on the steering for the
// yaw rate that goes with R. Holds = no fall, the slide angle stays under 4
// degrees and the radius within 15 % over the last 3 s.
function holdsCircle(weather, v, R, T) {
  const b = bikeOn(weather);
  spawn(b, v);
  const inp = {};
  const want = v / R;
  let st = 0;
  let n = 0;
  let rMax = 0;
  let saMax = 0;
  let rMin = Infinity;
  for (let i = 0; i < Math.round(T / H); i++) {
    st = Math.max(-1, Math.min(1, st + (want - b.omega) * 1.2 * H));
    Object.assign(inp, BASE, {
      steer: st,
      throttle: Math.max(0, Math.min(1, 0.25 + 0.4 * (v - b.speed))),
    });
    b.step(H, inp);
    if (b.crashed) return false;
    if (i * H >= T - 3) {
      const rr = b.speed / Math.max(1e-3, Math.abs(b.omega));
      rMax = Math.max(rMax, rr);
      rMin = Math.min(rMin, rr);
      saMax = Math.max(saMax, Math.abs(b.slipAngle));
      n++;
    }
  }
  return saMax < 4 * Math.PI / 180 && rMax < R * 1.15 && rMin > R * 0.85;
}
// The highest speed (12-40 m/s, in 0.5 steps) at which a circle of radius R
// is held.
const maxSteady = (weather, R) => {
  let best = 0;
  for (let v = 12; v <= 40; v += 0.5) {
    if (holdsCircle(weather, v, R, 12)) best = v;
  }
  return best;
};

// Runs the same input script on a bike for T s, to compare two bikes; returns
// its end x, z and speed.
function ride(b, T) {
  spawn(b, 20);
  const inp = {};
  for (let i = 0; i < Math.round(T / H); i++) {
    const t = i * H;
    Object.assign(inp, BASE, {
      throttle: 0.5 + 0.3 * Math.sin(t),
      steer: 0.4 * Math.sin(t * 0.9),
      brake: t > 4 && t < 4.5 ? 0.5 : 0,
    });
    b.step(H, inp);
  }
  return [b.x, b.z, b.speed];
}

test('weatherOf maps skies', () => {
  eq(AX.weatherOf('violet'), 'dry');
  eq(AX.weatherOf('blue'), 'dry');
  eq(AX.weatherOf('rain'), 'wet');
  eq(AX.weatherOf('x'), 'dry');
  eq(AX.gripOf('wet'), 0.8);
  eq(AX.gripOf('dry'), 1);
  eq(AX.gripOf(undefined), 1);
  eq(AX.gripOf('x'), 1);
});

test('wet bike has less grip', () => {
  const d = maxSteady('dry', 60);
  const w = maxSteady('wet', 60);
  console.log(
      '     60 m circle: dry ' + d + ' m/s, wet ' + w + ' m/s (' +
      (100 * (1 - w / d)).toFixed(1) + ' % lower)');
  ok(d > 0 && w <= d * 0.92,
     'wet must be at least 8 % slower than dry: dry ' + d + ' wet ' + w);
});

test('dry default unchanged', () => {
  const a = ride(bikeOn(undefined), 6);
  const b = ride(bikeOn('dry'), 6);
  eq(a.join(), b.join(), 'x, z, speed');
  const w = bikeOn('wet');
  eq(w.weather, 'wet');
  eq(w.gripScale, 0.8);
  w.setWeather('dry');
  eq(w.weather, 'dry');
  eq(w.gripScale, 1);
  eq(bikeOn(undefined).weather, 'dry');
  eq(bikeOn(undefined).gripScale, 1);
});

test('speedProfile scales', () => {
  const t = L.track('pass');
  const spec = AX.BIKES.corsa;
  const dry = t.speedProfile(spec, 1);
  const wet = t.speedProfile(spec, 1, null, 0.8);
  const same = t.speedProfile(spec, 1, null);
  eq(same.join(), dry.join(), 'grip omitted = dry');
  // The apex points: the tightest corners of the road (curvature top 1 %).
  const idx = [...t.lk.keys()]
                  .sort((p, q) => Math.abs(t.lk[q]) - Math.abs(t.lk[p]))
                  .slice(0, Math.floor(t.n / 100));
  const mx = (p) => idx.reduce((m, i) => Math.max(m, p[i]), 0);
  const md = mx(dry);
  const mw = mx(wet);
  console.log('     apex max: dry ' + md.toFixed(2) + ' wet ' + mw.toFixed(2));
  ok(mw < md, 'wet apex speed must be below dry: ' + mw + ' vs ' + md);
});

test('AI climbs the pass wet without falling', () => {
  const trk = L.track('pass');
  const crashes = (weather, seed) => {
    const b =
        new AX.Bike(AX.BIKES.corsa, trk, {assist: AX.ASSISTS.ai, weather});
    b.placeOnGrid(0);
    const ai = new AX.AIRider(b, trk, 0.97, seed);
    ai.react = 0;
    let n = 0;
    let was = false;
    for (let i = 0; i < 120 * 90; i++) {
      b.step(H, ai.update(H, [b], i * H));
      if (b.crashed && !was) n++;
      was = b.crashed;
    }
    return n;
  };
  let dry = 0;
  let wet = 0;
  for (const seed of [5, 7, 11]) {
    dry += crashes('dry', seed);
    wet += crashes('wet', seed);
  }
  console.log('     crashes over 3 seeds x 90 s: dry ' + dry + ', wet ' + wet);
  ok(wet <= dry, 'wet AI crashed more than dry: ' + wet + ' > ' + dry);
});

// The AI as the game races it: on the pass most opponents ride one of your
// runs (AX.PROFILES, a style: its line and its speeds, scaled by sqrt(grip) in
// the wet), with the style assist. That path plans differently from the plain
// one above. aiCrashes counts the crashes in T s, the laps ridden and, on the
// pass, the time to the finish.
require('../../js/profiles.js');
const aiCrashes = (trkId, specId, weather, seed, style, T) => {
  const trk = L.track(trkId);
  const b = new AX.Bike(
      AX.BIKES[specId], trk,
      {assist: style ? AX.AI_STYLE_ASSIST : AX.ASSISTS.ai, weather});
  b.placeOnGrid(0);
  const ai = new AX.AIRider(b, trk, 0.97, seed, style);
  ai.react = 0;
  let n = 0;
  let was = false;
  let laps = 0;
  let last = b.idx;
  let t = null;
  const i0 = b.idx;
  for (let i = 0; i < Math.round(T / H); i++) {
    b.step(H, ai.update(H, [b], i * H));
    if (b.crashed && !was) n++;
    was = b.crashed;
    if (b.idx < last - trk.n / 2) laps++;
    last = b.idx;
    // The pass: up to the finish (past it the road ends; the game stops the
    // bike there).
    if (trk.open && b.idx * trk.ds >= trk.finishS) {
      t = i * H;
      break;
    }
  }
  return {n, laps: laps + (b.idx - i0) / trk.n, t, ai};
};
test('styled AI on the pass: wet slower and no more crashes than dry', () => {
  const P = AX.PROFILES && AX.PROFILES.pass;
  ok(P, 'no AX.PROFILES.pass');
  let dry = 0;
  let wet = 0;
  let runs = 0;
  let tD = 0;
  let tW = 0;
  for (const specId of Object.keys(P)) {
    P[specId].forEach((style, k) => {
      const seed = 5 + 2 * k;
      const d = aiCrashes('pass', specId, 'dry', seed, style, 150);
      const w = aiCrashes('pass', specId, 'wet', seed, style, 150);
      ok(d.ai.vStyle && w.ai.vStyle, specId + ' style ' + k + ': no vStyle');
      // Every style speed lower in the wet, by sqrt(0.8) exactly.
      for (let i = 0; i < w.ai.vStyle.length; i += 97) {
        ok(Math.abs(w.ai.vStyle[i] - d.ai.vStyle[i] * Math.sqrt(0.8)) <
               1e-3 * (1 + d.ai.vStyle[i]),
           specId + ' style ' + k + ': wet style speed at ' + i + ' is ' +
               w.ai.vStyle[i] + ', dry ' + d.ai.vStyle[i]);
      }
      let below = 0;
      let pos = 0;
      for (let i = 0; i < w.ai.vStyle.length; i++) {
        if (d.ai.vStyle[i] > 0) {
          pos++;
          if (w.ai.vStyle[i] < d.ai.vStyle[i]) below++;
        }
      }
      eq(below, pos, specId + ' style ' + k + ': style speeds below dry');
      ok(d.t && w.t,
         specId + ' style ' + k + ': did not reach the finish (dry ' + d.t +
             ', wet ' + w.t + ')');
      dry += d.n;
      wet += w.n;
      tD += d.t;
      tW += w.t;
      runs++;
    });
  }
  console.log(
      '     ' + runs + ' styled runs to the finish: crashes dry ' + dry +
      ', wet ' + wet + '; mean time dry ' + (tD / runs).toFixed(1) +
      ' s, wet ' + (tW / runs).toFixed(1) + ' s');
  ok(tW > tD, 'the styled AI was not slower wet');
  ok(wet <= dry, 'styled wet AI crashed more than dry: ' + wet + ' > ' + dry);
});
test('AI on the dirt loop (Waldmoto) wet: no more crashes than dry', () => {
  const trk = L.track('waldmoto');
  ok(trk.def.dirt, 'waldmoto has no dirt section');
  let dry = 0;
  let wet = 0;
  let lapsD = 0;
  let lapsW = 0;
  for (const specId of ['supermoto', 'corsa']) {
    for (const seed of [5, 7, 11]) {
      const d = aiCrashes('waldmoto', specId, 'dry', seed, null, 120);
      const w = aiCrashes('waldmoto', specId, 'wet', seed, null, 120);
      dry += d.n;
      wet += w.n;
      lapsD += d.laps;
      lapsW += w.laps;
    }
  }
  console.log(
      '     2 bikes x 3 seeds x 120 s: crashes dry ' + dry + ', wet ' + wet +
      '; laps dry ' + lapsD.toFixed(1) + ', wet ' + lapsW.toFixed(1));
  ok(lapsW > 6 * 1.5,
     'the wet AI did not get round (through the dirt): ' + lapsW.toFixed(1) +
         ' laps');
  ok(wet <= dry,
     'wet AI on the dirt loop crashed more than dry: ' + wet + ' > ' + dry);
});

// Tapes carry the weather: record a ride the way tapeStep in js/game.js does,
// then replay it on a bike built in the other weather.
require('../../js/replay.js');
function record(weather, T) {
  const b = new AX.Bike(
      AX.BIKES.corsa, L.track('pass'),
      {assist: AX.ASSISTS.ai, isPlayer: true, weather});
  b.placeOnGrid(0);
  const inp = {};
  const t = {
    n: 0,
    inp: [],
    fl: [],
    st: [],
    ev: [],
    level: 'ai',
    elec0: undefined,
    snap: AX.snapBike(b),
    flying: false,
    push: 0,
  };
  if (weather === 'wet') t.weather = 'wet';
  for (let i = 0; i < Math.round(T / H); i++) {
    const s = i * H;
    AX.quantInput(
        {
          steer: 0.3 * Math.sin(s * 0.8),
          throttle: 0.7,
          brake: s > 5 && s < 5.4 ? 0.5 : 0,
        },
        inp);
    t.inp.push(
        inp.steer, inp.throttle, inp.brake, inp.rearBrake, inp.bodyX,
        inp.bodyY);
    t.fl.push(AX.packFlags(inp));
    if (t.n % 4 === 0) {
      t.st.push(
          b.x, b.z, b.y || 0, b.yaw, b.speed, b.lean, b.pitch, b.slipAngle,
          b.gear, b.steer, b.throttle, b.brake, b.hang || 0, b.fb || 0, b.surf);
    }
    b.step(H, inp);
    t.n++;
  }
  return {t, end: [b.x, b.z]};
}
// Replays the tape strictly on a new bike built in the given weather; returns
// where it ended and the weather and grip it rode with.
const replayEnd = (tape, weather) => {
  const b = new AX.Bike(
      AX.BIKES.corsa, L.track('pass'),
      {assist: AX.ASSISTS.ai, isPlayer: true, weather});
  const R = new AX.Replayer(tape, b, {strict: true});
  while (R.step()) {
    ;
  }
  return {end: [b.x, b.z], weather: b.weather, grip: b.gripScale};
};
test('wet tape round trip', () => {
  const r = record('wet', 8);
  const p = AX.packTape(r.t);
  eq(p.weather, 'wet');
  const u = AX.unpackTape(JSON.parse(JSON.stringify(p)));
  eq(u.weather, 'wet');
  const o = replayEnd(u, 'dry');
  eq(o.weather, 'wet');
  eq(o.grip, 0.8);
  const d = Math.hypot(o.end[0] - r.end[0], o.end[1] - r.end[1]);
  ok(d < 0.05, 'replay ends ' + d + ' m from the recorded end');
});
test('old tape without weather replays dry', () => {
  const r = record('dry', 8);
  const p = JSON.parse(JSON.stringify(AX.packTape(r.t)));
  ok(!('weather' in p), 'dry pack has a weather key');
  delete p.snap.weather;
  delete p.snap.gripScale;
  const o = replayEnd(AX.unpackTape(p), 'wet');
  eq(o.weather, 'dry');
  eq(o.grip, 1);
  const d = Math.hypot(o.end[0] - r.end[0], o.end[1] - r.end[1]);
  ok(d < 0.05, 'replay ends ' + d + ' m from the recorded end');
});
test('dry tape packs unchanged', () => {
  const t = record('dry', 2).t;
  ok(!('weather' in JSON.parse(JSON.stringify(AX.packTape(t)))),
     'packTape has weather');
  ok(!('weather' in JSON.parse(JSON.stringify(AX.packTapeRange(t, 0, 120)))),
     'packTapeRange has weather');
  const w = record('wet', 2).t;
  eq(AX.packTapeRange(w, 0, 120).weather, 'wet');
});

if (fails) {
  console.log(fails + ' failed');
  process.exit(1);
}
console.log('all passed');
