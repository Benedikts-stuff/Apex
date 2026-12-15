/**
 * @fileoverview Checks the sea of every circuit with def.land.sea (js/track.js
 * _seaSetup, _seaH), in Node with only core.js and track.js loaded.
 *
 * Usage (default: every def with land.sea):
 *     node tools/circuit/sea.check.js [id]
 *
 * For each such track:
 *   ground      From the road's edge out to each sample's barrier + 4 m, both
 *               sides, every 50 cm on every 2nd sample: terrainH with the sea
 *               equals terrainH without it within 0.05 m (the flat band, the
 *               apron and the barriers' ground untouched).
 *   dry         The same points all stand at least 2 m above the sea level
 *               (no water on the track or inside the barriers).
 *   clear       On a 3 m grid round the track, every point the coast shapes
 *               (q > -12: 12 m inside the brow and seaward) is at least 25 m
 *               from the centre line and at least 3 m past the nearest
 *               sample's widest barrier.
 *   cliffs      Along the coast (every 10 m across the track's extent, the
 *               first point seaward of the brow) the step from the cliff top
 *               to the sea floor is 15-25 m (not on the headland of
 *               def.land.head: its cliff is taller).
 *   lighthouse  (def.land.head) The headland stands at least 30 m past every
 *               barrier. From the chase camera (2.5 m over the road, 6 m
 *               behind), every 20 m from 150 m to the turn, the lines to the
 *               tower's foot + 2 m and to its lantern (foot + 14.6 m) clear
 *               terrainH by 0.3 m or more all the way (the last 3 m before the
 *               tower left out: its own top). On a sea track terrainH is the
 *               browser's ground within 150 m of the road (the same road
 *               distance for the far ridge: Track._dRoad, js/passstyle.js
 *               dRoad).
 *   edge        The styled world's outer ground (a square of 2 x COARSE round
 *               the bounds' centre; js/passstyle.js psCoarse uses the same
 *               constant) ends in the sea: seaFar gives the sea floor at every
 *               edge vertex whatever the land there, and passstyle builds the
 *               outer ground from AX.trackUtil.COARSE.
 *   inland      On the same grid every land point (q < 0) stands at least
 *               2.9 m above the sea (no sea inland).
 *   node        The track builds in under 2 s.
 */
'use strict';
const path = require('path');
const JS = path.resolve(__dirname, '../../js');
const T0 = Date.now();
require(path.join(JS, 'core.js'));
require(path.join(JS, 'track.js'));
const AX = globalThis.AX;
const ids = process.argv[2] ?
    [process.argv[2]] :
    Object.keys(AX.TRACKS).filter(
        (k) => AX.TRACKS[k].land && AX.TRACKS[k].land.sea);
let bad = 0;
const ok = (c, name, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + name + ' ' + msg);
  if (!c) bad++;
};
for (const id of ids) {
  const t0 = Date.now();
  const t = new AX.Track(id);
  const ms = Date.now() - t0;
  const S = t.sea;
  const L = S.level;
  const without = (x, z) => {
    t.sea = null;
    const h = t.terrainH(x, z);
    t.sea = S;
    return h;
  };
  let dMax = 0;
  let yMin = 1e9;
  let n = 0;
  for (let i = 0; i < t.n; i += 2) {
    for (const sg of [-1, 1]) {
      const B = t.bar[sg > 0 ? 1 : 0][i];
      for (let e = t.hw; e <= B + 4; e += 0.5) {
        const x = t.px[i] + t.nx[i] * sg * e;
        const z = t.pz[i] + t.nz[i] * sg * e;
        const a = t.terrainH(x, z);
        dMax = Math.max(dMax, Math.abs(a - without(x, z)));
        yMin = Math.min(yMin, a);
        n++;
      }
    }
  }
  ok(dMax <= 0.05, id + ' ground',
     'max |change| ' + dMax.toFixed(4) + ' m over ' + n +
         ' points out to bar + 4');
  ok(yMin >= L + 2, id + ' dry',
     'lowest ground out to bar + 4: ' + yMin.toFixed(2) + ' (sea ' + L + ')');
  const b = t.bounds;
  let cMin = 1e9;
  let barMin = 1e9;
  let landMin = 1e9;
  for (let x = b.minX - 300; x <= b.maxX + 300; x += 3) {
    for (let z = b.minZ - 300; z <= b.maxZ + 300; z += 3) {
      const h = t.terrainH(x, z);
      const q = t.lastSea;
      if (q < 0) landMin = Math.min(landMin, h - L);
      if (q > -12) {
        const j = t.nearest(x, z, -1);
        cMin = Math.min(cMin, Math.hypot(t.px[j] - x, t.pz[j] - z));
        barMin = Math.min(
            barMin,
            Math.abs(t.lateral(j, x, z)) - Math.max(t.bar[0][j], t.bar[1][j]));
      }
    }
  }
  ok(cMin >= 25 && barMin >= 3, id + ' clear',
     'nearest shaped point ' + cMin.toFixed(1) + ' m from the centre line, ' +
         barMin.toFixed(1) + ' m past the barrier');
  ok(landMin >= 2.9, id + ' inland',
     'lowest land ' + landMin.toFixed(2) + ' m above the sea');
  // (ux, uz) is across the coast; each walk goes seaward along (dx, dz)
  // from well inland. The sea floor is L - 8.
  const steps = [];
  const ux = -S.dz;
  const uz = S.dx;
  const pts = [];
  for (let i = 0; i < t.n; i++) {
    pts.push(-t.px[i] * S.dz + t.pz[i] * S.dx);
  }
  const v0 = Math.min(...pts) - 200;
  const v1 = Math.max(...pts) + 200;
  for (let v = v0; v <= v1; v += 10) {
    let wIn = -1e9;
    for (let i = 0; i < t.n; i += 4) {
      wIn = Math.max(wIn, t.px[i] * S.dx + t.pz[i] * S.dz);
    }
    for (let w = wIn - 400; w < wIn + 400; w += 0.5) {
      const x = ux * v + S.dx * w;
      const z = uz * v + S.dz * w;
      t.terrainH(x, z);
      if (t.lastSea >= 0) {
        if (t.head && Math.hypot(x - t.head.x, z - t.head.z) < t.head.r1 + 10) {
          break;
        }
        const top = t.terrainH(x - S.dx * 1.5, z - S.dz * 1.5);
        steps.push(top - (L - 8));
        break;
      }
    }
  }
  ok(steps.length > 20 && Math.min(...steps) >= 15 &&
         Math.max(...steps) <= 25.05,
     id + ' cliffs',
     steps.length + ' places, step ' + Math.min(...steps).toFixed(1) + '-' +
         Math.max(...steps).toFixed(1) + ' m (top to the sea floor)');
  if (t.def.land.head) {
    const H = t.head;
    ok(!!H, id + ' headland',
       H ? 'at (' + H.x.toFixed(1) + ', ' + H.z.toFixed(1) + '), ' + H.da +
               ' deg off the crest-apex line, top ' + H.y + ' m' :
           'not placed');
    if (H) {
      const jn = t.nearest(H.x, H.z, -1);
      let past = 1e9;
      for (let i = 0; i < t.n; i++) {
        past = Math.min(
            past,
            Math.hypot(t.px[i] - H.x, t.pz[i] - H.z) -
                Math.max(t.bar[0][i], t.bar[1][i]));
      }
      const foot = t.terrainH(H.x, H.z);
      let worst = 1e9;
      let wAt = null;
      let n2 = 0;
      for (let sm = 150; sm <= H.turn * t.ds; sm += 20) {
        const j = t.wr(Math.round((sm - 6) / t.ds));
        const ex = t.px[j];
        const ey = t.py[j] + 2.5;
        const ez = t.pz[j];
        const Ld = Math.hypot(H.x - ex, H.z - ez);
        for (const [what, ty] of [
                 ['foot + 2', foot + 2], ['lantern', foot + 14.6]]) {
          for (let d = 1; d < Ld - 3; d += 1) {
            const f = d / Ld;
            const c = ey + (ty - ey) * f -
                t.terrainH(ex + (H.x - ex) * f, ez + (H.z - ez) * f);
            n2++;
            if (c < worst) {
              worst = c;
              wAt = 's ' + sm + ' to the ' + what + ', ' + d + ' m out';
            }
          }
        }
      }
      ok(past >= 30 && worst >= 0.3, id + ' lighthouse',
         'foot ' + foot.toFixed(1) + ' m, ' + past.toFixed(1) +
             ' m past the nearest barrier; least clearance ' +
             worst.toFixed(2) + ' m (' + wAt + ') over ' + n2 +
             ' points; near sample s ' + Math.round(jn * t.ds));
    }
  }
  {
    const b = t.bounds;
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    const C = AX.trackUtil.COARSE;
    let worst = -1e9;
    let n3 = 0;
    for (let u = -C; u <= C; u += 20) {
      for (const [x, z] of [
               [cx + u, cz - C], [cx + u, cz + C], [cx - C, cz + u],
               [cx + C, cz + u]]) {
        for (const h of [-60, -12, 0, 40, 400]) {
          worst = Math.max(worst, t.seaFar(x, z, h));
          n3++;
        }
      }
    }
    const ps =
        require('fs').readFileSync(path.join(JS, 'passstyle.js'), 'utf8');
    ok(worst === L - 8 &&
           /const S = AX\.trackUtil\.COARSE[,;]\s*(const )?st = 20/.test(ps) &&
           /TN\.seaFar\(\s*x, z,/.test(ps),
       id + ' edge',
       n3 + ' edge vertices x land heights: the highest ' + worst +
           ' (sea floor ' + (L - 8) +
           '); passstyle builds the outer ground on COARSE and applies seaFar');
  }
  ok(ms < 2000, id + ' node', 'built in ' + ms + ' ms');
}
console.log(
    bad ? 'sea: ' + bad + ' FAILED' :
          'sea: all ok (' + ids.join(', ') + ', ' + (Date.now() - T0) + ' ms)');
process.exit(bad ? 1 : 0);
