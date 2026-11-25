/* APEX physics tests: the weather. Wet road = less grip (AX.WEATHER), for the bike and for the AI's plan.
   node tools/phys/weather.js - exit 1 on any failure. */
'use strict';
const L = require('./lib.js');
const { AX, H, BASE } = L;

let fails = 0;
const test = (name, f) => { try { f(); console.log('ok   ' + name); } catch (e) { fails++; console.log('FAIL ' + name + '\n     ' + (e && e.message || e)); } };
const eq = (a, b, what) => { if (a !== b) throw new Error((what || 'value') + ': ' + a + ' !== ' + b); };
const ok = (c, what) => { if (!c) throw new Error(what); };

/* a bike on the flat plane at speed v, rolling straight along +x */
const bikeOn = (weather, specId, assist) => {
  const o = { assist: AX.ASSISTS[assist || 'sport'], isPlayer: true }; if (weather !== undefined) o.weather = weather;
  const b = new AX.Bike(AX.BIKES[specId || 'corsa'], L.track('flat'), o); return b;
};
const spawn = (b, v) => L.ENGINES.alt.spawn(b, v);

/* holds a circle of radius R at speed v for T s (a hand on the throttle for the speed, an integrator on the steering for the yaw rate that
   goes with R). Holds = no fall, the slide angle stays small, the radius stays within 15 % over the last 3 s. */
function holdsCircle(weather, v, R, T) {
  const b = bikeOn(weather); spawn(b, v); const inp = {}, want = v / R; let st = 0, n = 0, rMax = 0, saMax = 0, rMin = Infinity;
  for (let i = 0; i < Math.round(T / H); i++) {
    st = Math.max(-1, Math.min(1, st + (want - b.omega) * 1.2 * H));
    Object.assign(inp, BASE, { steer: st, throttle: Math.max(0, Math.min(1, 0.25 + 0.4 * (v - b.speed))) });
    b.step(H, inp); if (b.crashed) return false;
    if (i * H >= T - 3) { const rr = b.speed / Math.max(1e-3, Math.abs(b.omega)); rMax = Math.max(rMax, rr); rMin = Math.min(rMin, rr); saMax = Math.max(saMax, Math.abs(b.slipAngle)); n++; }
  }
  return saMax < 4 * Math.PI / 180 && rMax < R * 1.15 && rMin > R * 0.85;
}
const maxSteady = (weather, R) => { let best = 0; for (let v = 12; v <= 40; v += 0.5) if (holdsCircle(weather, v, R, 12)) best = v; return best; };

/* the physics, same input script, to compare two bikes */
function ride(b, T) {
  spawn(b, 20); const inp = {};
  for (let i = 0; i < Math.round(T / H); i++) { const t = i * H; Object.assign(inp, BASE, { throttle: 0.5 + 0.3 * Math.sin(t), steer: 0.4 * Math.sin(t * 0.9), brake: t > 4 && t < 4.5 ? 0.5 : 0 }); b.step(H, inp); }
  return [b.x, b.z, b.speed];
}

test('weatherOf maps skies', () => {
  eq(AX.weatherOf('violet'), 'dry'); eq(AX.weatherOf('blue'), 'dry'); eq(AX.weatherOf('rain'), 'wet'); eq(AX.weatherOf('x'), 'dry');
  eq(AX.gripOf('wet'), 0.8); eq(AX.gripOf('dry'), 1); eq(AX.gripOf(undefined), 1); eq(AX.gripOf('x'), 1);
});

test('wet bike has less grip', () => {
  const d = maxSteady('dry', 60), w = maxSteady('wet', 60);
  console.log('     60 m circle: dry ' + d + ' m/s, wet ' + w + ' m/s (' + (100 * (1 - w / d)).toFixed(1) + ' % lower)');
  ok(d > 0 && w <= d * 0.92, 'wet must be at least 8 % slower than dry: dry ' + d + ' wet ' + w);
});

test('dry default unchanged', () => {
  const a = ride(bikeOn(undefined), 6), b = ride(bikeOn('dry'), 6);
  eq(a.join(), b.join(), 'x, z, speed');
  const w = bikeOn('wet'); eq(w.weather, 'wet'); eq(w.gripScale, 0.8); w.setWeather('dry'); eq(w.weather, 'dry'); eq(w.gripScale, 1);
  eq(bikeOn(undefined).weather, 'dry'); eq(bikeOn(undefined).gripScale, 1);
});

test('speedProfile scales', () => {
  const t = L.track('pass'), spec = AX.BIKES.corsa;
  const dry = t.speedProfile(spec, 1), wet = t.speedProfile(spec, 1, null, 0.8), same = t.speedProfile(spec, 1, null);
  eq(same.join(), dry.join(), 'grip omitted = dry');
  // the apex points: the tightest corners of the road (curvature top 1 %)
  const idx = [...t.lk.keys()].sort((p, q) => Math.abs(t.lk[q]) - Math.abs(t.lk[p])).slice(0, Math.floor(t.n / 100));
  const mx = (p) => idx.reduce((m, i) => Math.max(m, p[i]), 0), md = mx(dry), mw = mx(wet);
  console.log('     apex max: dry ' + md.toFixed(2) + ' wet ' + mw.toFixed(2));
  ok(mw < md, 'wet apex speed must be below dry: ' + mw + ' vs ' + md);
});

test('AI climbs the pass wet without falling', () => {
  const trk = L.track('pass');
  const crashes = (weather, seed) => {
    const b = new AX.Bike(AX.BIKES.corsa, trk, { assist: AX.ASSISTS.ai, weather }); b.placeOnGrid(0);
    const ai = new AX.AIRider(b, trk, 0.97, seed); ai.react = 0; let n = 0, was = false;
    for (let i = 0; i < 120 * 90; i++) { b.step(H, ai.update(H, [b], i * H)); if (b.crashed && !was) n++; was = b.crashed; }
    return n;
  };
  let dry = 0, wet = 0; for (const seed of [5, 7, 11]) { dry += crashes('dry', seed); wet += crashes('wet', seed); }
  console.log('     crashes over 3 seeds x 90 s: dry ' + dry + ', wet ' + wet);
  ok(wet <= dry, 'wet AI crashed more than dry: ' + wet + ' > ' + dry);
});

/* tapes carry the weather: record a ride the way game.js tapeStep does, then replay it on a bike built in the other weather */
require('../../js/replay.js');
function record(weather, T) {
  const b = new AX.Bike(AX.BIKES.corsa, L.track('pass'), { assist: AX.ASSISTS.ai, isPlayer: true, weather }); b.placeOnGrid(0); const inp = {};
  const t = { n: 0, inp: [], fl: [], st: [], ev: [], level: 'ai', elec0: undefined, snap: AX.snapBike(b), flying: false, push: 0 };
  if (weather === 'wet') t.weather = 'wet';
  for (let i = 0; i < Math.round(T / H); i++) {
    const s = i * H; AX.quantInput({ steer: 0.3 * Math.sin(s * 0.8), throttle: 0.7, brake: s > 5 && s < 5.4 ? 0.5 : 0 }, inp);
    t.inp.push(inp.steer, inp.throttle, inp.brake, inp.rearBrake, inp.bodyX, inp.bodyY); t.fl.push(AX.packFlags(inp));
    if (t.n % 4 === 0) t.st.push(b.x, b.z, b.y || 0, b.yaw, b.speed, b.lean, b.pitch, b.slipAngle, b.gear, b.steer, b.throttle, b.brake, b.hang || 0, b.fb || 0, b.surf);
    b.step(H, inp); t.n++;
  }
  return { t, end: [b.x, b.z] };
}
const replayEnd = (tape, weather) => {
  const b = new AX.Bike(AX.BIKES.corsa, L.track('pass'), { assist: AX.ASSISTS.ai, isPlayer: true, weather }); const R = new AX.Replayer(tape, b, { strict: true });
  while (R.step()); return { end: [b.x, b.z], weather: b.weather, grip: b.gripScale };
};
test('wet tape round trip', () => {
  const r = record('wet', 8), p = AX.packTape(r.t); eq(p.weather, 'wet'); const u = AX.unpackTape(JSON.parse(JSON.stringify(p))); eq(u.weather, 'wet');
  const o = replayEnd(u, 'dry'); eq(o.weather, 'wet'); eq(o.grip, 0.8);
  const d = Math.hypot(o.end[0] - r.end[0], o.end[1] - r.end[1]); ok(d < 0.05, 'replay ends ' + d + ' m from the recorded end');
});
test('old tape without weather replays dry', () => {
  const r = record('dry', 8), p = JSON.parse(JSON.stringify(AX.packTape(r.t))); ok(!('weather' in p), 'dry pack has a weather key'); delete p.snap.weather; delete p.snap.gripScale;
  const o = replayEnd(AX.unpackTape(p), 'wet'); eq(o.weather, 'dry'); eq(o.grip, 1);
  const d = Math.hypot(o.end[0] - r.end[0], o.end[1] - r.end[1]); ok(d < 0.05, 'replay ends ' + d + ' m from the recorded end');
});
test('dry tape packs unchanged', () => {
  const t = record('dry', 2).t; ok(!('weather' in JSON.parse(JSON.stringify(AX.packTape(t)))), 'packTape has weather'); ok(!('weather' in JSON.parse(JSON.stringify(AX.packTapeRange(t, 0, 120)))), 'packTapeRange has weather');
  const w = record('wet', 2).t; eq(AX.packTapeRange(w, 0, 120).weather, 'wet');
});

if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('all passed');
