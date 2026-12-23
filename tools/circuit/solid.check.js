/**
 * @fileoverview Is a circuit solid? Builds its world as the browser does and
 * asks, all the way round:
 *
 * - rail: the drawn rail runs on without folds or gaps, its lower edge and
 *   its posts' feet are where the drawn ground is (posts in the ground, the
 *   beam at most BEAM above it), and no rail stands on any part of the road
 *   or its kerbs.
 * - ground: from the ribbon's edge to the barrier the drawn ground stays
 *   within RISE above and SINK below the road's edge beside it (a road that
 *   floats or lies in a trench).
 * - things: nothing that stands beside the road (walls, trees, rocks, sheep,
 *   houses, boards, tyre stacks, landmarks) reaches past the barrier toward
 *   the road below HEAD m, and nothing hangs in the air: every instance's
 *   whole foot (all its corners in the lowest BASE of its height,
 *   25 cm at most) is in the
 *   ground (FLOAT), on the downhill side too.
 * - walls: a dry stone wall (world.dryWalls) runs on without a gap, is no
 *   stub, stands in the ground all along and is WALLH high over it.
 * - ride: a bike ridden at the barrier every 25 m on both sides, at 20, 45
 *   and 80 degrees and 12, 35 and 65 m/s, never gets past it, is not thrown
 *   aside by it, and lies or stands at a finite height within a metre of the
 * drawn ground.
 *
 *     node tools/circuit/solid.check.js <id> [--world | --ride]
 *
 * Exit 1 on a fail. --world and --ride run one half each.
 */
'use strict';
const id = process.argv[2];
const only = process.argv[3];
const BEAM = 0.75;
const RISE = 0.6;
const SINK = 1.2;
const HEAD = 2.5;
const FLOAT = 0.12;
const BASE = 0.12;
const WALLH = [0.9, 1.75];
let bad = 0;
const ok = (c, m) => {
  console.log((c ? 'ok   ' : 'FAIL ') + id + ' ' + m);
  if (!c) bad++;
};
const r2 = (v) => Math.round(v * 100) / 100;

/** The drawn world: rail, ground, things. */
function world() {
  const W = require('./world.js')();
  const {THREE} = W;
  const w = W.build(id, 'violet', 'high');
  const t = w.track;
  const N = t.n;
  // Every sample in 10 m cells: the nearest piece of road to a point.
  const cells = new Map();
  for (let i = 0; i < N; i++) {
    const k = Math.floor(t.px[i] / 10) + ',' + Math.floor(t.pz[i] / 10);
    (cells.get(k) || cells.set(k, []).get(k)).push(i);
  }
  // Of all pieces of road within 25 m: the least distance past the barrier
  // (negative: on the road's side of it), and where.
  const HIT = {gap: 0, i: 0, lat: 0, own: 0};
  const past = (x, z) => {
    HIT.gap = 1e9;
    const cx = Math.floor(x / 10);
    const cz = Math.floor(z / 10);
    let best = 1e9;
    let b = -1;
    for (let a = -3; a <= 3; a++) {
      for (let c = -3; c <= 3; c++) {
        for (const i of cells.get((cx + a) + ',' + (cz + c)) || []) {
          const d = Math.hypot(t.px[i] - x, t.pz[i] - z);
          if (d < best) {
            best = d;
            b = i;
          }
        }
      }
    }
    if (b < 0) return HIT;
    const lat = t.lateral(b, x, z);
    HIT.i = b;
    HIT.lat = lat;
    HIT.gap = Math.abs(lat) - t.bar[lat < 0 ? 0 : 1][b];
    return HIT;
  };
  // Rail.
  let fold = 0;
  let foldAt = '';
  let onRoad = 1e9;
  let onAt = '';
  let beam = -1e9;
  let low = 1e9;
  for (const sd of [0, 1]) {
    const sg = sd ? 1 : -1;
    const P = (i) =>
        [t.px[i] + t.nx[i] * sg * t.bar[sd][i],
         t.pz[i] + t.nz[i] * sg * t.bar[sd][i]];
    for (let i = 0; i < N; i++) {
      const a = P(i);
      const b = P((i + 1) % N);
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const f = (b[0] - a[0]) * t.tx[i] + (b[1] - a[1]) * t.tz[i];
      if (f < 0.02 || L > 4 * t.ds) {
        fold++;
        foldAt = foldAt || 's ' + r2(i * t.ds) + ' side ' + sd;
      }
      for (let k = 0; k < 4; k++) {
        const x = a[0] + (b[0] - a[0]) * k / 4;
        const z = a[1] + (b[1] - a[1]) * k / 4;
        const ya = w.surf(a[0], a[1]).y;
        const yb = w.surf(b[0], b[1]).y;
        const g = ya + (yb - ya) * k / 4 + 0.12 + 0.52 - w.surf(x, z).y;
        beam = Math.max(beam, g);
        low = Math.min(low, g);
      }
      const h = past(a[0], a[1]);
      const gap = Math.abs(h.lat) - t.hw -
          (t.kerb[h.lat < 0 ? 0 : 1][h.i] ? t.kerbWd[h.lat < 0 ? 0 : 1][h.i] :
                                            0);
      if (gap < onRoad) {
        onRoad = gap;
        onAt = 's ' + r2(i * t.ds) + ' side ' + sd;
      }
    }
  }
  ok(!fold,
     'rail: no fold and no gap (' + fold + (foldAt && ', first at ' + foldAt) +
         ')');
  ok(beam <= BEAM && low >= 0.3,
     'rail: the beam ' + r2(low) + '-' + r2(beam) + ' m over the ground');
  ok(onRoad > 0.4,
     'rail: at least ' + r2(onRoad) + ' m from any asphalt or kerb (' + onAt +
         ')');
  // Rail and posts as drawn: a post's foot under the ground.
  const m4 = new THREE.Matrix4();
  const v = new THREE.Vector3();
  let post = -1e9;
  w.scene.traverse((o) => {
    if (o.name !== 'psRailPost') return;
    for (let k = 0; k < o.count; k++) {
      o.getMatrixAt(k, m4);
      v.setFromMatrixPosition(m4);
      post = Math.max(post, v.y + o.userData.foot - w.surf(v.x, v.z).y);
    }
  });
  ok(post < 0,
     'rail: every post\'s foot in the ground (highest ' + r2(post) + ' m)');
  // Ground between the ribbon and the barrier, against the road's edge.
  let up = [-1e9, ''];
  let dn = [1e9, ''];
  for (let i = 0; i < N; i++) {
    for (const sd of [0, 1]) {
      const sg = sd ? 1 : -1;
      const ye = t.roadY ? t.roadY(t.px[i], t.pz[i], i) : t.py[i];
      for (let L = t.hw + 0.5; L <= t.bar[sd][i]; L += 0.5) {
        const x = t.px[i] + t.nx[i] * sg * L;
        const z = t.pz[i] + t.nz[i] * sg * L;
        const d = w.surf(x, z).y - ye;
        const at = 's ' + r2(i * t.ds) + ' lat ' + r2(sg * L);
        if (d > up[0]) up = [d, at];
        if (d < dn[0]) dn = [d, at];
      }
    }
  }
  ok(up[0] <= RISE && dn[0] >= -SINK,
     'ground: road edge to barrier ' + r2(dn[0]) + ' (' + dn[1] + ') to +' +
         r2(up[0]) + ' m (' + up[1] + ') against the road');
  // Things.
  const SKIP =
      /^(psFine|psCoarse|psRing|psSea|psSeaFoam|psRoad|psRoadPartner|psEdgeSkirt|psRail|psRailPost|psWall.*|psLeaves.*)$/;
  const far = new Set((w.treeLod || []).map((c) => c.far));
  const res = {};
  const vert = new THREE.Vector3();
  w.scene.updateMatrixWorld(true);
  w.scene.traverse((o) => {
    if (!o.isMesh || SKIP.test(o.name) || far.has(o) || !o.geometry) return;
    if (o.geometry.isInstancedBufferGeometry || o.material === w.terrainMat) {
      return;
    }
    const p = o.geometry.attributes.position;
    // Grass tufts and flowers (a few faces, thousands of them) may lean over.
    if (!p || (!o.name && o.isInstancedMesh && p.count < 60)) return;
    const name = o.name || '(' + o.type + ' ' + p.count + ')';
    const R = res[name] || (res[name] = {
                n: 0,
                gate: name === '(Mesh 432)',
                pen: 1e9,
                penAt: '',
                over: 0,
                fl: -1e9,
                flAt: '',
              });
    let rad = 0;
    let y0 = 1e9;
    let y1 = -1e9;
    for (let k = 0; k < p.count; k++) {
      rad = Math.max(rad, Math.hypot(p.getX(k), p.getZ(k)));
      y0 = Math.min(y0, p.getY(k));
      y1 = Math.max(y1, p.getY(k));
    }
    const yb = y0 + Math.min(0.25, BASE * (y1 - y0));
    const nI = o.isInstancedMesh ? o.count : 1;
    for (let q = 0; q < nI; q++) {
      if (o.isInstancedMesh) {
        o.getMatrixAt(q, m4);
        m4.premultiply(o.matrixWorld);
        v.setFromMatrixPosition(m4);
        const h = past(v.x, v.z);
        const e = h.gap;
        const near = e < rad * 2 + 1;
        let lo = -1e9;
        for (let k = 0; k < p.count; k++) {
          const foot = p.getY(k) <= yb;
          if (!foot && !near) continue;
          vert.fromBufferAttribute(p, k).applyMatrix4(m4);
          const g = vert.y - w.surf(vert.x, vert.z).y;
          if (foot && g > lo) lo = g;
          if (near && g < HEAD && g > 0) touch(R, vert);
        }
        if (lo > R.fl && e < 300) {
          R.fl = lo;
          R.flAt = r2(v.x) + '/' + r2(v.z);
        }
      } else {
        for (let k = 0; k < p.count; k++) {
          vert.fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld);
          const g = vert.y - w.surf(vert.x, vert.z).y;
          if (g < HEAD && g > 0) touch(R, vert);
        }
      }
      R.n++;
    }
  });
  function touch(R, a) {
    const h = past(a.x, a.z);
    // The gate over the line stands inside the rails, on every circuit.
    if (R.gate && Math.min(h.i, N - h.i) * t.ds < 3) return;
    if (h.gap < R.pen) {
      R.pen = h.gap;
      R.penAt = 's ' + r2(h.i * t.ds) + ' lat ' + r2(h.lat);
    }
    if (h.gap < 0) R.over++;
  }
  for (const [name, R] of Object.entries(res)) {
    // The stacks stand in front of the rail on purpose, the boards on it.
    const free = /^(psTyre|psAdBoard)$/.test(name) ? -1.6 : 0;
    ok(R.pen >= free,
       'things: ' + name + ' x' + R.n + ' nearest to the road ' +
           (R.pen > 1e8 ? 'far off' :
                          r2(R.pen) + ' m past the barrier (' + R.penAt + ')') +
           (R.over && free === 0 ? ', ' + R.over + ' corners inside' : ''));
    if (R.fl > -1e8) {
      ok(R.fl <= FLOAT,
         'things: ' + name + ' none in the air (highest foot ' + r2(R.fl) +
             ' m at ' + R.flAt + ')');
    }
  }
  if (w.dryWalls) walls(w);
}

/** The dry stone walls, as drawn. */
function walls(w) {
  let gap = 0;
  let stub = 1e9;
  let len = 0;
  for (const R of w.dryWalls) {
    let L = 0;
    for (let k = 1; k < R.length; k++) {
      const d = Math.hypot(R[k][0] - R[k - 1][0], R[k][1] - R[k - 1][1]);
      gap = Math.max(gap, d);
      L += d;
    }
    len += L;
    stub = Math.min(stub, L);
  }
  ok(gap < 2.3 && stub > 12,
     'walls: ' + w.dryWalls.length + ' runs, ' + Math.round(len) +
         ' m, no gap (points at most ' + r2(gap) + ' m apart), the shortest ' +
         r2(stub) + ' m');
  // Every drawn corner in 0.6 m cells: the lowest and the highest over the
  // ground within a cell of it.
  const far = new Set((w.treeLod || []).map((c) => c.far));
  const cells = new Map();
  w.scene.traverse((o) => {
    if (o.name !== 'psDryWall' || far.has(o)) return;
    const p = o.geometry.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k);
      const z = p.getZ(k);
      const g = p.getY(k) - w.surf(x, z).y;
      const key = Math.floor(x / 0.6) + ',' + Math.floor(z / 0.6);
      const c = cells.get(key);
      if (!c) {
        cells.set(key, [g, g]);
      } else {
        c[0] = Math.min(c[0], g);
        c[1] = Math.max(c[1], g);
      }
    }
  });
  let foot = [-1e9, ''];
  let top = [1e9, ''];
  let high = [-1e9, ''];
  for (const key of cells.keys()) {
    const [a, b] = key.split(',').map(Number);
    let lo = 1e9;
    let hi = -1e9;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const c = cells.get((a + i) + ',' + (b + j));
        if (!c) continue;
        lo = Math.min(lo, c[0]);
        hi = Math.max(hi, c[1]);
      }
    }
    const at = r2(a * 0.6) + '/' + r2(b * 0.6);
    if (lo > foot[0]) foot = [lo, at];
    if (hi < top[0]) top = [hi, at];
    if (hi > high[0]) high = [hi, at];
  }
  ok(foot[0] < -0.05,
     'walls: the foot in the ground all along (highest ' + r2(foot[0]) +
         ' m at ' + foot[1] + ')');
  ok(top[0] >= WALLH[0] && high[0] <= WALLH[1],
     'walls: ' + r2(top[0]) + '-' + r2(high[0]) + ' m high (' + top[1] + ', ' +
         high[1] + ')');
}

/** Riding at the barrier. */
function ride() {
  const L = require('../phys/lib.js');
  const {AX, H} = L;
  const t = L.track(id);
  let n = 0;
  let over = [-1e9, ''];
  let nan = 0;
  let hY = [0, ''];
  const wall = t.wall || t.bar;
  let jump = [0, ''];
  const step = Math.round(25 / t.ds);
  for (let i = 0; i < t.n; i += step) {
    for (const sg of [-1, 1]) {
      for (const deg of [20, 45, 80]) {
        for (const v of [12, 35, 65]) {
          const b = L.ENGINES.alt.make('corsa', t, 'sport');
          const yaw = t.yaw[i] + sg * deg / L.DEG;
          b.reset(t.px[i], t.pz[i], yaw, i);
          b.vx = Math.cos(yaw) * v;
          b.vz = Math.sin(yaw) * v;
          b.speed = v;
          b.vf = v;
          n++;
          for (let q = 0; q < 2.5 / H; q++) {
            const x0 = b.x;
            const z0 = b.z;
            const v0 = Math.hypot(b.vx, b.vz);
            const c0 = b.crashed;
            b.step(H, Object.assign({}, L.BASE, {throttle: 1}));
            // The nearest road of the whole track, not the one it remembers.
            const d = t.lateral(b.idx, b.x, b.z);
            const o = Math.abs(d) - wall[d < 0 ? 0 : 1][b.idx];
            const at = 's ' + r2(i * t.ds) + ' side ' + sg + ' ' + deg +
                ' deg ' + v + ' m/s';
            if (!Number.isFinite(b.x + b.z + b.y + d)) {
              nan++;
              break;
            }
            if (o > over[0]) over = [o, at];
            const j = Math.hypot(b.x - x0, b.z - z0) - v0 * H;
            // (a respawn puts the bike back on the road on purpose)
            if (!(c0 && !b.crashed) && j > jump[0]) jump = [j, at];
            if (!b.crashed) {
              const dy = b.y - t.heightAt(b.idx, t.along(b.idx, b.x, b.z));
              if (Math.abs(dy) > Math.abs(hY[0])) hY = [dy, at];
            }
          }
        }
      }
    }
  }
  ok(!nan,
     'ride: ' + n + ' runs at the barrier, a finite place at every step (' +
         nan + ' lost)');
  ok(over[0] <= 0.05,
     'ride: nobody past the barrier (furthest ' + r2(over[0]) + ' m, ' +
         over[1] + ')');
  ok(jump[0] < 0.6,
     'ride: the barrier never throws a bike aside (at most ' + r2(jump[0]) +
         ' m in one step, ' + jump[1] + ')');
  ok(Math.abs(hY[0]) < 3,
     'ride: height over the road at most ' + r2(hY[0]) + ' m (' + hY[1] + ')');
}
if (!id) {
  console.error(
      'usage: node tools/circuit/solid.check.js <id> [--world | --ride]');
  process.exit(2);
}
if (only !== '--ride') world();
if (only !== '--world') ride();
console.log(bad ? bad + ' failed' : 'all ok');
process.exit(bad ? 1 : 0);
