/* APEX: the canyon of a circuit with def.land.mesas / edge / steps (js/track.js _landSetup, _landH, mesaShape; js/passstyle.js
   LOOKS.canyon). The land is checked in node with only core.js and track.js loaded; the landmarks and the counts on the styled world
   built headless (tools/circuit/world.js: three r128 and the real _buildStyled, no WebGL).
     node tools/circuit/canyon.check.js [id] [--no-world]      (default: every def with a canyon's land)
   For each such track:
     ground   from the road's edge out to each sample's barrier + 4 m, both sides, every 50 cm on every 2nd sample: terrainH with the land
              is terrainH without it to 0.0000 m (the flat band, the apron and the barriers' ground untouched; nothing rises there either)
     clear    on a 3 m grid round the track: every point the land changes lies 4 m or more past the barrier (the wider side) of every sample
              (beyond 55 m from the road the far ridge also takes the browser's road distance, Track._dRoad, as on a sea track: counted too)
     mesas    the terracing does nothing nearer than 150 m from the road (any height, every grid point nearer, exact distance); on rising
              ground beyond (a stand-in for the browser's mountains) half the points or more lie on flat treads `step` m apart, of 2-3
              levels, nothing over the top level, and the steps between them are steep (cliffs, steeper than 1:1)
     edge     (def.land.edge) along its span every 5 m: behind the barrier on its side the ground falls 25-40 m below the ground at the
              barrier, continuously (a steep cliff, never a jump: no step of more than 4 m in 50 cm - no gap, no hanging edge, the drop
              starting on the ground by the barrier, which stays as it was: ground); the gorge is only there - every point it
              lowers is on that side of its span, past that barrier + 4 m
     arch     (world) the rock arch at La Pared: its corners are 9 m or more over the road across the whole ride (road, kerbs and apron
              on both sides); every corner lower than 9 m over the road stands 1 m or more past the barrier on its side (the feet behind
              the barriers, nothing low inside them); it reaches past both barriers; it casts no shadow
     sight    (world) from the chase camera (2.5 m over the road, 6 m behind) every 20 m up the climb from the turn to 30 m before the
              crest, the lines to the arch's top and to the middle of its underside clear terrainH and the drawn ground by 0.3 m or more
     towers   (world) El Salto: rock towers and cairns on both sides of the lip, within 20 m of it along the road, every corner 1 m or
              more past the barrier on its side (beyond kerb, apron and barrier)
     counts   (world, Hoch) meshes, instances and the far-LOD twins no more than the Waldring's
     node     the track builds in under 2 s */
'use strict';
const path = require('path');
const JS = path.resolve(__dirname, '../../js');
const T0 = Date.now();
require(path.join(JS, 'core.js')); require(path.join(JS, 'track.js'));
const AX = globalThis.AX;
const args = process.argv.slice(2), WORLD = !args.includes('--no-world'), idArg = args.find((a) => !a.startsWith('--'));
const ids = idArg ? [idArg] : Object.keys(AX.TRACKS).filter((k) => { const L = AX.TRACKS[k].land; return L && (L.mesas || L.edge || L.steps); });
let bad = 0;
const ok = (c, name, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + name + ' ' + msg); if (!c) bad++; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const tracks = {};
for (const id of ids) {
  const t0 = Date.now(), t = tracks[id] = new AX.Track(id), ms = Date.now() - t0, LD = t.land, B2 = (i) => Math.max(t.bar[0][i], t.bar[1][i]);
  const without = (x, z) => { t.land = null; const h = t.terrainH(x, z); t.land = LD; return h; };
  // ground: nothing changes out to bar + 4
  let dMax = 0, n = 0;
  for (let i = 0; i < t.n; i += 2) for (const sg of [-1, 1]) {
    const B = t.bar[sg > 0 ? 1 : 0][i];
    for (let e = t.hw; e <= B + 4; e += 0.5) { const x = t.px[i] + t.nx[i] * sg * e, z = t.pz[i] + t.nz[i] * sg * e; dMax = Math.max(dMax, Math.abs(t.terrainH(x, z) - without(x, z))); n++; }
  }
  ok(dMax === 0, id + ' ground', 'max |change| ' + dMax.toFixed(4) + ' m over ' + n + ' points out to bar + 4');
  // clear: every changed point 4 m past every sample's widest barrier; mesas none nearer than 150 m
  const b = t.bounds; let gMin = 1e9, mMin = 1e9, changed = 0, n2 = 0;
  const past = (x, z) => { let m = 1e9; for (let i = 0; i < t.n; i++) m = Math.min(m, Math.hypot(t.px[i] - x, t.pz[i] - z) - B2(i)); return m; };
  for (let x = b.minX - 300; x <= b.maxX + 300; x += 3) for (let z = b.minZ - 300; z <= b.maxZ + 300; z += 3) {
    const a = t.terrainH(x, z), w = without(x, z); n2++;
    if (Math.abs(a - w) > 1e-6) {
      changed++; t.terrainH(x, z);
      if (t.lastRoadD < 80) gMin = Math.min(gMin, past(x, z));
    }
    if (LD.mesas && t.lastRoadD < 170) {      // (exact distance; where it is under 150 m the terracing must leave any height as it is)
      let d = 1e9; for (let i = 0; i < t.n; i += 1) d = Math.min(d, Math.hypot(t.px[i] - x, t.pz[i] - z));
      if (d < 150) for (const h of [-60, -3.3, 0, 17.7, 41, 120, 333]) if (t.mesaShape(h, x, z, t._dRoad(x, z)) !== h || t.mesaShape(h, x, z, d) !== h) mMin = Math.min(mMin, d);
    }
  }
  ok(gMin >= 4, id + ' clear', changed + ' of ' + n2 + ' grid points shaped; the nearest ' + (gMin === 1e9 ? '-' : gMin.toFixed(2)) + ' m past a barrier (4 m or more)');
  if (LD.mesas) {
    const M = LD.mesas; ok(mMin === 1e9, id + ' mesas near', mMin === 1e9 ? 'no terracing nearer than 150 m from the road' : 'terracing ' + mMin.toFixed(1) + ' m from the road');
    // on rising ground (from the road at 150 m, 0.5 m a metre, as the browser's mountains climb) along 36 rays from the bounds' centre
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, lev = new Set(); let on = 0, all = 0, top = -1e9, steepest = 0;
    for (let k = 0; k < 36; k++) {
      const ux = Math.cos(k * Math.PI / 18), uz = Math.sin(k * Math.PI / 18); let prev = null;
      for (let R = 0; R < 1400; R += 2) {
        const x = cx + ux * R, z = cz + uz * R, d = t._dRoad(x, z); if (d < 300) { prev = null; continue; }
        const h = M.y0 + 10 + (d - 150) * 0.5, g = t.mesaShape(h, x, z, d), u = (g - M.y0) / M.step; all++; top = Math.max(top, u);
        if (Math.abs(u - Math.round(u)) < 0.0125) { on++; lev.add(Math.round(u)); }
        if (prev != null) steepest = Math.max(steepest, Math.abs(g - prev) / 2); prev = g;
      }
    }
    ok(on / all > 0.5 && lev.size >= 2 && top <= M.levels[1] + 1e-9 && steepest > 1, id + ' mesas', (100 * on / all).toFixed(0) + ' % of ' + all + ' points on flat treads, levels ' + [...lev].sort().join(', ') + ' (step ' + M.step + ' m), highest ' + top.toFixed(2) + ', steepest riser ' + steepest.toFixed(1) + ' m/m');
  }
  if (LD.edge) {
    const E = LD.edge, sd = E.sd; let dLo = 1e9, dHi = -1e9, jump = 0, nS = 0, worstAt = '';
    for (let s = E.s0 + 10; s <= E.s1 - 10; s += 5) {
      const i = t.wr(Math.round(s / t.ds)), Bb = t.bar[sd][i], at = (e) => t.terrainH(t.px[i] + t.nx[i] * E.side * e, t.pz[i] + t.nz[i] * E.side * e), y0 = at(Bb);
      let lo = 1e9, prev = at(Bb);
      for (let e = Bb + 0.5; e <= Bb + 80; e += 0.5) { const y = at(e); lo = Math.min(lo, y); jump = Math.max(jump, Math.abs(y - prev)); prev = y; }
      const dr = y0 - lo; if (dr < dLo) { dLo = dr; worstAt = 's ' + s; } dHi = Math.max(dHi, dr); nS++;
    }
    ok(dLo >= 25 && dHi <= 40 && jump <= 4, id + ' edge', nS + ' places from s ' + E.s0 + ' to ' + E.s1 + ': the ground falls ' + dLo.toFixed(1) + '-' + dHi.toFixed(1) + ' m below the barrier\'s ground (least at ' + worstAt + '), steepest step ' + jump.toFixed(2) + ' m in 50 cm');
    // the gorge only behind that barrier: wherever it lowers the ground (edge on vs off) the point is on its side, past bar + 4, by its span
    let nG = 0, wrong = 0, eMin = 1e9; const Esave = LD.edge;
    for (let x = E.bb[0]; x <= E.bb[2]; x += 3) for (let z = E.bb[1]; z <= E.bb[3]; z += 3) {
      const a = t.terrainH(x, z); LD.edge = null; const w = t.terrainH(x, z); LD.edge = Esave; if (a > w - 0.05) continue;
      nG++; let kb = -1, db = 1e18; for (let k = E.i0; k <= E.i1; k++) { const j = t.wr(k), d = Math.hypot(t.px[j] - x, t.pz[j] - z); if (d < db) { db = d; kb = k; } }
      const j = t.wr(kb), e = t.lateral(j, x, z) * E.side - t.bar[sd][j], jn = t.nearest(x, z, j);
      if (e < 4 || Math.abs(t.lateral(jn, x, z)) < t.bar[t.lateral(jn, x, z) < 0 ? 0 : 1][jn] + 4) wrong++; eMin = Math.min(eMin, e);
    }
    ok(nG > 100 && wrong === 0, id + ' gorge', nG + ' grid points lowered, all on the ' + (E.side > 0 ? '+n' : '-n') + ' side of s ' + (E.s0 - E.T) + '-' + (E.s1 + E.T) + ', the nearest ' + eMin.toFixed(1) + ' m past its barrier');
  }
  ok(ms < 2000, id + ' node', 'built in ' + ms + ' ms');
}
if (WORLD) {
  const W = require('./world.js')();
  const counts = {};
  for (const id of ids) {
    const t = tracks[id], w = W.build(id, 'violet', 'high'), info = (w.styleInfo.marks || {});
    counts[id] = W.counts(w);
    // (the world's own Track is another instance of the same def: its arrays are the same as t's)
    const arch = w.scene.getObjectByName('psArch'), A = info['LA PARED'];
    if (arch || A) {
      ok(!!arch && !!A, id + ' arch', arch ? 'built' : 'missing');
      if (arch && A) {
        const p = arch.geometry.attributes.position.array, iC = t.wr(Math.round(A.crestS / t.ds));
        const ride = [0, 1].map((sd) => { let m = 0; for (let k = -8; k <= 8; k++) { const j = t.wr(iC + k); m = Math.max(m, t.kerbEdge(sd, j) + t.apronW[sd][j] + 0.6); } return m; });
        let cRide = 1e9, low = 1e9, lMin = 1e9, lMax = -1e9, yTop = -1e9;
        for (let k = 0; k < p.length; k += 3) {
          const j = t.nearest(p[k], p[k + 2], iC), l = t.lateral(j, p[k], p[k + 2]), sd = l < 0 ? 0 : 1, hy = p[k + 1] - t.py[j];
          if (Math.abs(l) <= ride[sd]) cRide = Math.min(cRide, hy);
          if (hy < 9) low = Math.min(low, Math.abs(l) - t.bar[sd][j]);
          lMin = Math.min(lMin, l); lMax = Math.max(lMax, l); yTop = Math.max(yTop, p[k + 1]);
        }
        const reach = [-lMin - t.bar[0][iC], lMax - t.bar[1][iC]];
        ok(cRide >= 9, id + ' arch clearance', 'least ' + cRide.toFixed(2) + ' m over the road across the ride (out to ' + ride.map((v) => v.toFixed(1)).join(' / ') + ' m) at s ' + A.crestS);
        ok(low >= 1 && reach[0] > 1 && reach[1] > 1, id + ' arch feet', 'every corner under 9 m over the road ' + low.toFixed(2) + ' m or more past the barrier; it reaches ' + reach.map((v) => v.toFixed(1)).join(' / ') + ' m past the barriers (' + t.bar[0][iC].toFixed(1) + ' / ' + t.bar[1][iC].toFixed(1) + ')');
        ok(arch.castShadow === false, id + ' arch shadow', 'casts no shadow (receives: ' + arch.receiveShadow + ')');
        // sight lines up the climb, to the top and to the middle of the underside, over terrainH and over the ground as drawn
        const T = (t.def.turns || []).find((q) => q[1] === 'LA PARED'), i0 = t.wr(Math.round(T[0] / t.ds)), cx = A.x, cz = A.z;
        let under = 1e9; for (let k = 0; k < p.length; k += 3) if (Math.hypot(p[k] - cx, p[k + 2] - cz) < 2.5) under = Math.min(under, p[k + 1]);
        const worst = {}; let nL = 0;
        for (let sm = Math.round(i0 * t.ds); sm <= A.crestS - 30; sm += 20) {
          const j = t.wr(Math.round((sm - 6) / t.ds)), ex = t.px[j], ey = t.py[j] + 2.5, ez = t.pz[j], L = Math.hypot(cx - ex, cz - ez);
          for (const [what, ty] of [['top', yTop - 0.5], ['underside', under]]) for (const [gnd, gf] of [['terrainH', (x, z) => t.terrainH(x, z)], ['drawn', w.heightAt]]) {
            for (let d = 1; d < L - 6; d += 1) { const f = d / L, c = ey + (ty - ey) * f - gf(ex + (cx - ex) * f, ez + (cz - ez) * f), key = what + ' / ' + gnd; nL++; if (!(key in worst) || c < worst[key][0]) worst[key] = [c, sm]; }
          }
        }
        const least = Math.min(...Object.values(worst).map((v) => v[0]));
        ok(least >= 0.3, id + ' arch sight', Object.entries(worst).map(([k, v]) => k + ' ' + v[0].toFixed(2) + ' m (s ' + v[1] + ')').join(', ') + ' over ' + nL + ' points, from s ' + Math.round(i0 * t.ds) + ' to ' + (A.crestS - 30));
      }
    }
    const tw = w.scene.getObjectByName('psTowers'), S = info['EL SALTO'];
    if (tw || S) {
      const p = tw ? tw.geometry.attributes.position.array : [], iL = t.wr(Math.round(S.lipS / t.ds)); let low = 1e9, far = 0; const sides = new Set();
      for (let k = 0; k < p.length; k += 3) {
        const j = t.nearest(p[k], p[k + 2], iL), l = t.lateral(j, p[k], p[k + 2]), sd = l < 0 ? 0 : 1;
        low = Math.min(low, Math.abs(l) - t.bar[sd][j]); sides.add(sd); far = Math.max(far, Math.abs(j - iL) * t.ds);
      }
      ok(!!tw && sides.size === 2 && low >= 1 && far <= 20, id + ' towers', S.items.map((q) => q.kind + ' ' + q.side + ' ' + q.h + ' m').join(', ') + '; every corner ' + low.toFixed(2) + ' m or more past the barrier, within ' + far.toFixed(0) + ' m of the lip (s ' + S.lipS + ')');
    }
  }
  const wr = W.counts(W.build('waldring', 'violet', 'high'));
  for (const id of ids) { const c = counts[id]; ok(c.meshes <= wr.meshes && c.instances <= wr.instances && c.lodFarMeshes <= wr.lodFarMeshes, id + ' counts', 'Hoch: ' + c.meshes + ' meshes, ' + c.lodFarMeshes + ' far twins, ' + c.instances + ' instances (Waldring ' + wr.meshes + ', ' + wr.lodFarMeshes + ', ' + wr.instances + ')'); }
}
console.log(bad ? 'canyon: ' + bad + ' FAILED' : 'canyon: all ok (' + ids.join(', ') + ', ' + (Date.now() - T0) + ' ms)');
process.exit(bad ? 1 : 0);
