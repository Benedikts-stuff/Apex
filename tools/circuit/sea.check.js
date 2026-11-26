/* APEX: the sea of a circuit with def.land.sea (js/track.js _seaSetup, _seaH), checked in node with only core.js and track.js loaded.
     node tools/circuit/sea.check.js [id]      (default: every def with land.sea)
   For each such track:
     ground      from the road's edge out to each sample's barrier + 4 m, both sides, every 50 cm on every 2nd sample: terrainH with the
                 sea is terrainH without it within 0.05 m (the flat band, the apron and the barriers' ground untouched)
     dry         the same points all stand at least 2 m above the sea's level (no water on the track or inside the barriers)
     clear       on a 3 m grid round the track: every point the coast shapes (q > -12, 12 m inside the brow and seaward) is at least 25 m
                 from the centre line and at least 3 m past the nearest sample's widest barrier
     cliffs      along the coast (every 10 m across the track's extent, the first point seaward of the brow): the step from the cliff top
                 to the sea floor is 15-25 m
     inland      on the same grid, every land point (q < 0) stands at least 2.9 m above the sea (no sea inland)
     node        the track builds in under 2 s */
'use strict';
const path = require('path');
const JS = path.resolve(__dirname, '../../js');
const T0 = Date.now();
require(path.join(JS, 'core.js')); require(path.join(JS, 'track.js'));
const AX = globalThis.AX;
const ids = process.argv[2] ? [process.argv[2]] : Object.keys(AX.TRACKS).filter((k) => AX.TRACKS[k].land && AX.TRACKS[k].land.sea);
let bad = 0;
const ok = (c, name, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + name + ' ' + msg); if (!c) bad++; };
for (const id of ids) {
  const t0 = Date.now(), t = new AX.Track(id), ms = Date.now() - t0, S = t.sea, L = S.level;
  const without = (x, z) => { t.sea = null; const h = t.terrainH(x, z); t.sea = S; return h; };
  let dMax = 0, yMin = 1e9, n = 0;
  for (let i = 0; i < t.n; i += 2) for (const sg of [-1, 1]) {
    const B = t.bar[sg > 0 ? 1 : 0][i];
    for (let e = t.hw; e <= B + 4; e += 0.5) {
      const x = t.px[i] + t.nx[i] * sg * e, z = t.pz[i] + t.nz[i] * sg * e, a = t.terrainH(x, z);
      dMax = Math.max(dMax, Math.abs(a - without(x, z))); yMin = Math.min(yMin, a); n++;
    }
  }
  ok(dMax <= 0.05, id + ' ground', 'max |change| ' + dMax.toFixed(4) + ' m over ' + n + ' points out to bar + 4');
  ok(yMin >= L + 2, id + ' dry', 'lowest ground out to bar + 4: ' + yMin.toFixed(2) + ' (sea ' + L + ')');
  const b = t.bounds; let cMin = 1e9, barMin = 1e9, landMin = 1e9;
  for (let x = b.minX - 300; x <= b.maxX + 300; x += 3) for (let z = b.minZ - 300; z <= b.maxZ + 300; z += 3) {
    const h = t.terrainH(x, z), q = t.lastSea;
    if (q < 0) landMin = Math.min(landMin, h - L);
    if (q > -12) { const j = t.nearest(x, z, -1); cMin = Math.min(cMin, Math.hypot(t.px[j] - x, t.pz[j] - z)); barMin = Math.min(barMin, Math.abs(t.lateral(j, x, z)) - Math.max(t.bar[0][j], t.bar[1][j])); }
  }
  ok(cMin >= 25 && barMin >= 3, id + ' clear', 'nearest shaped point ' + cMin.toFixed(1) + ' m from the centre line, ' + barMin.toFixed(1) + ' m past the barrier');
  ok(landMin >= 2.9, id + ' inland', 'lowest land ' + landMin.toFixed(2) + ' m above the sea');
  const steps = [], ux = -S.dz, uz = S.dx;      // across the coast; walk seaward along (dx, dz) from well inland
  const pts = []; for (let i = 0; i < t.n; i++) pts.push(-t.px[i] * S.dz + t.pz[i] * S.dx);
  const v0 = Math.min(...pts) - 200, v1 = Math.max(...pts) + 200;
  for (let v = v0; v <= v1; v += 10) {
    let wIn = -1e9; for (let i = 0; i < t.n; i += 4) wIn = Math.max(wIn, t.px[i] * S.dx + t.pz[i] * S.dz);
    for (let w = wIn - 400; w < wIn + 400; w += 0.5) {
      const x = ux * v + S.dx * w, z = uz * v + S.dz * w; t.terrainH(x, z);
      if (t.lastSea >= 0) { const top = t.terrainH(x - S.dx * 1.5, z - S.dz * 1.5); steps.push(top - (L - 8)); break; }
    }
  }
  ok(steps.length > 20 && Math.min(...steps) >= 15 && Math.max(...steps) <= 25.05, id + ' cliffs', steps.length + ' places, step ' + Math.min(...steps).toFixed(1) + '-' + Math.max(...steps).toFixed(1) + ' m (top to the sea floor)');
  ok(ms < 2000, id + ' node', 'built in ' + ms + ' ms');
}
console.log(bad ? 'sea: ' + bad + ' FAILED' : 'sea: all ok (' + ids.join(', ') + ', ' + (Date.now() - T0) + ' ms)');
process.exit(bad ? 1 : 0);
