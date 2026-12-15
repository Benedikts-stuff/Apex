/**
 * @fileoverview Checks the canyon of a circuit with def.land.mesas / edge /
 * steps (js/track.js _landSetup, _landH, mesaShape; js/passstyle.js
 * LOOKS.canyon).
 *
 * The land is checked in node with only core.js and track.js loaded; the
 * landmarks and the counts on the styled world built headless
 * (tools/circuit/world.js: three r128 and the real _buildStyled, no WebGL).
 *
 *     node tools/circuit/canyon.check.js [id] [--no-world]
 *
 * Without an id it checks every def with a canyon's land; --no-world skips
 * the (world) checks. Exits 1 if a check fails. For each such track:
 *
 * - ground: from the road's edge out to each sample's barrier + 4 m, both
 *   sides, every 50 cm on every 2nd sample, terrainH with the land is
 *   terrainH without it to 0.0000 m (the flat band, the apron and the
 *   barriers' ground untouched; nothing rises there either).
 * - clear: on a 3 m grid round the track, every point the land changes lies
 *   4 m or more past the barrier (the wider side) of every sample. Beyond
 *   55 m from the road the far ridge also takes the browser's road distance
 *   (Track._dRoad), as on a sea track: counted too.
 * - mesas: the mesas do nothing nearer than 150 m from the road (any height,
 *   every grid point nearer, exact distance). 30 buttes or more, every one
 *   showing 2-3 tiers (its levels) with a flat top, every point a butte
 *   lifts 150 m or more from the road.
 * - gaps: not a closed ring. A sixth or more of 72 rays from the middle run
 *   out past no butte, and buttes stand on 8-55 % of the ground 160-700 m
 *   from the road.
 * - edge (def.land.edge): along its span every 5 m, behind the barrier on
 *   its side the ground falls 25-40 m below the ground at the barrier,
 *   continuously: a steep cliff, never a jump (no step of more than 4 m in
 *   50 cm: no gap, no hanging edge). The drop starts on the ground by the
 *   barrier, which stays as it was (ground). The gorge is only there: every
 *   point it lowers is on that side of its span, past that barrier + 4 m.
 * - arch (world): the rock arch at La Pared. Its corners are 9 m or more
 *   over the road across the whole ride (road, kerbs and apron on both
 *   sides); every corner lower than 9 m over the road stands 1 m or more
 *   past the barrier on its side (the feet behind the barriers, nothing low
 *   inside them); it reaches past both barriers; it casts no shadow; its
 *   colour is the terrain's banded rock (the same bandC, per pixel),
 *   weathered by vertex colours of 0.75-1.15, flat-shaded, without specular.
 * - sight (world): from the chase camera (2.5 m over the road, 6 m behind)
 *   every 20 m up the climb from the turn to 30 m before the crest, the
 *   lines to the arch's top and to the middle of its underside clear
 *   terrainH and the drawn ground by 0.3 m or more.
 * - ridge (def.land.ridge): the sandstone ridge across El Salto's crest (the
 *   highest road within 30 m of the turn). Along its line on both sides the
 *   ground stands 4 m or more over the road at the crest everywhere from 30
 *   to 150 m out from the centre line, and the ridge lifts the ground 2 m or
 *   more out to 150 m or more past the barrier on both sides (the ground
 *   within bar + 4 of the road stays as it was: ground).
 * - towers (world): El Salto's rock towers and cairns on both sides of the
 *   lip, within 20 m of it along the road, every corner 1 m or more past the
 *   barrier on its side (beyond kerb, apron and barrier). With
 *   def.land.ridge each tower stands on it: its foot 4 m or more over the
 *   road at the crest, where the ridge lifts the ground 3 m or more.
 * - rock (world, def.land.ridge): the ridge's rock (psRidge) is
 *   flat-shaded, the terrain's own bandC, no shadow; every corner over the
 *   drawn ground 4 m or more past the barrier on its side (nothing in the
 *   barrier corridor); and the drawn ground (the fine ground and the outer
 *   ground, 10 points on each of their triangles) nowhere above the rock
 *   where all three corners of the rock's triangle are rock.
 * - counts (world, Hoch and Mittel): meshes, instances and the far-LOD
 *   twins no more than the Waldring's.
 * - node: the track builds in under 2 s.
 */
'use strict';
const path = require('path');
const JS = path.resolve(__dirname, '../../js');
const T0 = Date.now();
require(path.join(JS, 'core.js'));
require(path.join(JS, 'track.js'));
const AX = globalThis.AX;
const args = process.argv.slice(2);
const WORLD = !args.includes('--no-world');
const idArg = args.find((a) => !a.startsWith('--'));
const ids = idArg ? [idArg] : Object.keys(AX.TRACKS).filter((k) => {
  const L = AX.TRACKS[k].land;
  return L && (L.mesas || L.edge || L.steps);
});
let bad = 0;
const ok = (c, name, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + name + ' ' + msg);
  if (!c) bad++;
};
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const tracks = {};
for (const id of ids) {
  const t0 = Date.now();
  const t = tracks[id] = new AX.Track(id);
  const ms = Date.now() - t0;
  const LD = t.land;
  const B2 = (i) => Math.max(t.bar[0][i], t.bar[1][i]);
  const without = (x, z) => {
    t.land = null;
    const h = t.terrainH(x, z);
    t.land = LD;
    return h;
  };
  // ground: nothing changes out to bar + 4.
  let dMax = 0;
  let n = 0;
  for (let i = 0; i < t.n; i += 2) {
    for (const sg of [-1, 1]) {
      const B = t.bar[sg > 0 ? 1 : 0][i];
      for (let e = t.hw; e <= B + 4; e += 0.5) {
        const x = t.px[i] + t.nx[i] * sg * e;
        const z = t.pz[i] + t.nz[i] * sg * e;
        dMax = Math.max(dMax, Math.abs(t.terrainH(x, z) - without(x, z)));
        n++;
      }
    }
  }
  ok(dMax === 0, id + ' ground',
     'max |change| ' + dMax.toFixed(4) + ' m over ' + n +
         ' points out to bar + 4');
  // clear: every changed point 4 m past every sample's widest barrier;
  // mesas: none nearer than 150 m.
  const b = t.bounds;
  let gMin = 1e9;
  let mMin = 1e9;
  let changed = 0;
  let n2 = 0;
  const past = (x, z) => {
    let m = 1e9;
    for (let i = 0; i < t.n; i++) {
      m = Math.min(m, Math.hypot(t.px[i] - x, t.pz[i] - z) - B2(i));
    }
    return m;
  };
  for (let x = b.minX - 300; x <= b.maxX + 300; x += 3) {
    for (let z = b.minZ - 300; z <= b.maxZ + 300; z += 3) {
      const a = t.terrainH(x, z);
      const w = without(x, z);
      n2++;
      if (Math.abs(a - w) > 1e-6) {
        changed++;
        t.terrainH(x, z);
        if (t.lastRoadD < 80) gMin = Math.min(gMin, past(x, z));
      }
      // Exact distance; where it is under 150 m the terracing must leave any
      // height as it is.
      if (LD.mesas && t.lastRoadD < 170) {
        let d = 1e9;
        for (let i = 0; i < t.n; i += 1) {
          d = Math.min(d, Math.hypot(t.px[i] - x, t.pz[i] - z));
        }
        if (d < 150) {
          for (const h of [-60, -3.3, 0, 17.7, 41, 120, 333]) {
            if (t.mesaShape(h, x, z, t._dRoad(x, z)) !== h ||
                t.mesaShape(h, x, z, d) !== h) {
              mMin = Math.min(mMin, d);
            }
          }
        }
      }
    }
  }
  ok(gMin >= 4, id + ' clear',
     changed + ' of ' + n2 + ' grid points shaped; the nearest ' +
         (gMin === 1e9 ? '-' : gMin.toFixed(2)) +
         ' m past a barrier (4 m or more)');
  if (LD.mesas) {
    const M = LD.mesas;
    ok(mMin === 1e9, id + ' mesas near',
       mMin === 1e9 ? 'no terracing nearer than 150 m from the road' :
                      'terracing ' + mMin.toFixed(1) + ' m from the road');
    // The buttes: each 2-3 tiers (levels) seen on the ground, its top flat,
    // all of it 150 m and more from the road; gaps between them.
    const BT = M.buttes;
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    let badL = 0;
    let near = 1e9;
    let flat = 0;
    const lvN = {};
    for (const q of BT) {
      const seen = new Set();
      let topLo = 1e9;
      let topHi = -1e9;
      for (let x = q.x - q.R * 1.45; x <= q.x + q.R * 1.45; x += 3) {
        for (let z = q.z - q.R * 1.45; z <= q.z + q.R * 1.45; z += 3) {
          const u = t.butteLv(q, x, z);
          if (u <= 0) continue;
          const y = q.base + u * q.S;
          const k = Math.round(u);
          if (Math.abs(u - k) < 0.02 && k >= 1) seen.add(k);
          if (u > q.nL - 0.001) {
            topLo = Math.min(topLo, y);
            topHi = Math.max(topHi, y);
          }
          if (u > 0.05) {
            let d = 1e9;
            for (let i = 0; i < t.n; i += 2) {
              d = Math.min(d, Math.hypot(t.px[i] - x, t.pz[i] - z));
            }
            near = Math.min(near, d);
          }
        }
      }
      if (seen.size < 2 || !seen.has(q.nL) || q.nL < M.levels[0] ||
          q.nL > M.levels[1]) {
        badL++;
      }
      flat = Math.max(flat, topHi - topLo);
      lvN[q.nL] = (lvN[q.nL] || 0) + 1;
    }
    ok(BT.length >= 30 && badL === 0 && near >= 150 && flat < 0.1,
       id + ' mesas',
       BT.length + ' buttes (' +
           Object.entries(lvN)
               .map(([k, v]) => v + ' of ' + k + ' levels')
               .join(', ') +
           '), each showing 2-3 tiers ' + (badL ? badL + ' do not' : 'all do') +
           ', tops flat to ' + flat.toFixed(2) +
           ' m, the nearest lifted point ' + near.toFixed(1) +
           ' m from the road');
    // Not a closed ring: of 72 rays from the bounds' centre, from where they
    // leave the road for good out to 1400 m, how many meet no butte; and the
    // share of the ground 160-700 m from the road a butte stands on.
    let open = 0;
    let cov = 0;
    let all2 = 0;
    for (let k = 0; k < 72; k++) {
      const ux = Math.cos(k * Math.PI / 36);
      const uz = Math.sin(k * Math.PI / 36);
      let hit = false;
      let Rs = 0;
      for (let Rr = 0; Rr < 1400; Rr += 4) {
        if (t._dRoad(cx + ux * Rr, cz + uz * Rr) < 40) Rs = Rr;
      }
      for (let Rr = Rs; Rr < 1400 && !hit; Rr += 4) {
        if (t.butteAt(cx + ux * Rr, cz + uz * Rr) > -1e9) hit = true;
      }
      if (!hit) open++;
    }
    for (let x = cx - 1300; x <= cx + 1300; x += 10) {
      for (let z = cz - 1300; z <= cz + 1300; z += 10) {
        const d = t._dRoad(x, z);
        if (d < 160 || d > 700) continue;
        all2++;
        if (t.butteAt(x, z) > -1e9) cov++;
      }
    }
    ok(open >= 12 && cov / all2 > 0.08 && cov / all2 < 0.55, id + ' mesa gaps',
       open +
           ' of 72 rays from the middle run out to 1400 m past no butte; buttes on ' +
           (100 * cov / all2).toFixed(0) +
           ' % of the ground 160-700 m from the road');
  }
  if (LD.edge) {
    const E = LD.edge;
    const sd = E.sd;
    let dLo = 1e9;
    let dHi = -1e9;
    let jump = 0;
    let nS = 0;
    let worstAt = '';
    for (let s = E.s0 + 10; s <= E.s1 - 10; s += 5) {
      const i = t.wr(Math.round(s / t.ds));
      const Bb = t.bar[sd][i];
      const at = (e) => t.terrainH(
          t.px[i] + t.nx[i] * E.side * e, t.pz[i] + t.nz[i] * E.side * e);
      const y0 = at(Bb);
      let lo = 1e9;
      let prev = at(Bb);
      for (let e = Bb + 0.5; e <= Bb + 80; e += 0.5) {
        const y = at(e);
        lo = Math.min(lo, y);
        jump = Math.max(jump, Math.abs(y - prev));
        prev = y;
      }
      const dr = y0 - lo;
      if (dr < dLo) {
        dLo = dr;
        worstAt = 's ' + s;
      }
      dHi = Math.max(dHi, dr);
      nS++;
    }
    ok(dLo >= 25 && dHi <= 40 && jump <= 4, id + ' edge',
       nS + ' places from s ' + E.s0 + ' to ' + E.s1 + ': the ground falls ' +
           dLo.toFixed(1) + '-' + dHi.toFixed(1) +
           ' m below the barrier\'s ground (least at ' + worstAt +
           '), steepest step ' + jump.toFixed(2) + ' m in 50 cm');
    // The gorge only behind that barrier: wherever it lowers the ground
    // (edge on vs off) the point is on its side, past bar + 4, by its span.
    let nG = 0;
    let wrong = 0;
    let eMin = 1e9;
    const Esave = LD.edge;
    for (let x = E.bb[0]; x <= E.bb[2]; x += 3) {
      for (let z = E.bb[1]; z <= E.bb[3]; z += 3) {
        const a = t.terrainH(x, z);
        LD.edge = null;
        const w = t.terrainH(x, z);
        LD.edge = Esave;
        if (a > w - 0.05) continue;
        nG++;
        let kb = -1;
        let db = 1e18;
        for (let k = E.i0; k <= E.i1; k++) {
          const j = t.wr(k);
          const d = Math.hypot(t.px[j] - x, t.pz[j] - z);
          if (d < db) {
            db = d;
            kb = k;
          }
        }
        const j = t.wr(kb);
        const e = t.lateral(j, x, z) * E.side - t.bar[sd][j];
        const jn = t.nearest(x, z, j);
        if (e < 4 ||
            Math.abs(t.lateral(jn, x, z)) <
                t.bar[t.lateral(jn, x, z) < 0 ? 0 : 1][jn] + 4) {
          wrong++;
        }
        eMin = Math.min(eMin, e);
      }
    }
    ok(nG > 100 && wrong === 0, id + ' gorge',
       nG + ' grid points lowered, all on the ' + (E.side > 0 ? '+n' : '-n') +
           ' side of s ' + (E.s0 - E.T) + '-' + (E.s1 + E.T) +
           ', the nearest ' + eMin.toFixed(1) + ' m past its barrier');
  }
  // The ridge: over the road at the crest from 30 to 150 m out, and how far
  // out it lifts the ground.
  if (LD.ridge) {
    const Q = LD.ridge;
    const lift = (x, z) => {
      const h = t.terrainH(x, z);
      LD.ridge = null;
      const h0 = t.terrainH(x, z);
      LD.ridge = Q;
      return h - h0;
    };
    let iTop = Q.iC;
    const T = (t.def.turns || []).find((q) => q[1] === t.def.land.ridge.at);
    const iT = t.wr(Math.round(T[0] / t.ds));
    for (let k = -30; k <= 30; k++) {
      if (t.py[t.wr(iT + k)] > t.py[iTop]) iTop = t.wr(iT + k);
    }
    const res = [0, 1].map((sd) => {
      const sg = sd ? 1 : -1;
      const B = t.bar[sd][Q.iC];
      let lo = 1e9;
      let at = 0;
      let far = 0;
      for (let v = 30; v <= 150; v += 1) {
        const y = t.terrainH(Q.x + Q.ux * sg * v, Q.z + Q.uz * sg * v) - Q.y;
        if (y < lo) {
          lo = y;
          at = v;
        }
      }
      for (let v = B; v <= Q.out + 20; v += 2) {
        if (lift(Q.x + Q.ux * sg * v, Q.z + Q.uz * sg * v) >= 2) far = v - B;
      }
      return {lo, at, far};
    });
    ok(iTop === Q.iC && res.every((r) => r.lo >= 4 && r.far >= 150),
       id + ' ridge',
       'across the crest (s ' + Math.round(Q.iC * t.ds) + ', road ' +
           Q.y.toFixed(2) + ' m): from 30 to 150 m out ' +
           res.map(
                  (r, sd) => (sd ? '+n' : '-n') + ' side ' + r.lo.toFixed(1) +
                      ' m or more over the road (least at ' + r.at +
                      ' m), lifting the ground 2 m or more out to ' + r.far +
                      ' m past the barrier')
               .join('; '));
  }
  ok(ms < 2000, id + ' node', 'built in ' + ms + ' ms');
}
if (WORLD) {
  const W = require('./world.js')();
  const counts = {};
  for (const id of ids) {
    const t = tracks[id];
    const w = W.build(id, 'violet', 'high');
    const info = (w.styleInfo.marks || {});
    counts[id] = W.counts(w);
    // The world's own Track is another instance of the same def: its arrays
    // are the same as t's.
    const arch = w.scene.getObjectByName('psArch');
    const A = info['LA PARED'];
    if (arch || A) {
      ok(!!arch && !!A, id + ' arch', arch ? 'built' : 'missing');
      if (arch && A) {
        const p = arch.geometry.attributes.position.array;
        const iC = t.wr(Math.round(A.crestS / t.ds));
        const ride = [0, 1].map((sd) => {
          let m = 0;
          for (let k = -8; k <= 8; k++) {
            const j = t.wr(iC + k);
            m = Math.max(m, t.kerbEdge(sd, j) + t.apronW[sd][j] + 0.6);
          }
          return m;
        });
        let cRide = 1e9;
        let low = 1e9;
        let lMin = 1e9;
        let lMax = -1e9;
        let yTop = -1e9;
        for (let k = 0; k < p.length; k += 3) {
          const j = t.nearest(p[k], p[k + 2], iC);
          const l = t.lateral(j, p[k], p[k + 2]);
          const sd = l < 0 ? 0 : 1;
          const hy = p[k + 1] - t.py[j];
          if (Math.abs(l) <= ride[sd]) cRide = Math.min(cRide, hy);
          if (hy < 9) low = Math.min(low, Math.abs(l) - t.bar[sd][j]);
          lMin = Math.min(lMin, l);
          lMax = Math.max(lMax, l);
          yTop = Math.max(yTop, p[k + 1]);
        }
        const reach = [-lMin - t.bar[0][iC], lMax - t.bar[1][iC]];
        ok(cRide >= 9, id + ' arch clearance',
           'least ' + cRide.toFixed(2) +
               ' m over the road across the ride (out to ' +
               ride.map((v) => v.toFixed(1)).join(' / ') + ' m) at s ' +
               A.crestS);
        ok(low >= 1 && reach[0] > 1 && reach[1] > 1, id + ' arch feet',
           'every corner under 9 m over the road ' + low.toFixed(2) +
               ' m or more past the barrier; it reaches ' +
               reach.map((v) => v.toFixed(1)).join(' / ') +
               ' m past the barriers (' + t.bar[0][iC].toFixed(1) + ' / ' +
               t.bar[1][iC].toFixed(1) + ')');
        ok(arch.castShadow === false, id + ' arch shadow',
           'casts no shadow (receives: ' + arch.receiveShadow + ')');
        // Its colour is the terrain's banded rock (bandC at the pixel's
        // height), weathered by the vertex colour, lit without specular.
        {
          const L = W.THREE.ShaderLib.standard;
          const sh = {
            uniforms: {},
            vertexShader: L.vertexShader,
            fragmentShader: L.fragmentShader,
          };
          arch.material.onBeforeCompile(sh);
          const cv = arch.geometry.attributes.color.array;
          let lo = 1e9;
          let hi = -1e9;
          for (let k = 0; k < cv.length; k++) {
            lo = Math.min(lo, cv[k]);
            hi = Math.max(hi, cv[k]);
          }
          const tm = w.terrainMat;
          const ts = {
            uniforms: {},
            vertexShader: L.vertexShader,
            fragmentShader: L.fragmentShader,
          };
          tm.onBeforeCompile(ts);
          const band = (f) =>
              (f.match(/vec3 bandC\(vec3 w, float rk\)\{[\s\S]*?\n {4}\}/) ||
               [''])[0];
          ok(band(sh.fragmentShader) !== '' &&
                 band(sh.fragmentShader) === band(ts.fragmentShader) &&
                 /bandC\(vRW, nA\(vRW\.xz \* 0\.09\)\) \* vColor/.test(
                     sh.fragmentShader) &&
                 /directSpecular = vec3\(0\.0\)/.test(sh.fragmentShader) &&
                 arch.material.flatShading && lo >= 0.75 && hi <= 1.15,
             id + ' arch colour',
             'the terrain\'s own bandC per pixel, weathered ' + lo.toFixed(2) +
                 '-' + hi.toFixed(2) + ', flat-shaded, no specular, key ' +
                 arch.material.customProgramCacheKey());
        }
        // Sight lines up the climb, to the top and to the middle of the
        // underside, over terrainH and over the ground as drawn.
        const T = (t.def.turns || []).find((q) => q[1] === 'LA PARED');
        const i0 = t.wr(Math.round(T[0] / t.ds));
        const cx = A.x;
        const cz = A.z;
        let under = 1e9;
        for (let k = 0; k < p.length; k += 3) {
          if (Math.hypot(p[k] - cx, p[k + 2] - cz) < 2.5) {
            under = Math.min(under, p[k + 1]);
          }
        }
        const worst = {};
        let nL = 0;
        for (let sm = Math.round(i0 * t.ds); sm <= A.crestS - 30; sm += 20) {
          const j = t.wr(Math.round((sm - 6) / t.ds));
          const ex = t.px[j];
          const ey = t.py[j] + 2.5;
          const ez = t.pz[j];
          const L = Math.hypot(cx - ex, cz - ez);
          for (const [what, ty] of [
                   ['top', yTop - 0.5], ['underside', under]]) {
            for (const [gnd, gf] of [
                     ['terrainH', (x, z) => t.terrainH(x, z)],
                     ['drawn', w.heightAt]]) {
              for (let d = 1; d < L - 6; d += 1) {
                const f = d / L;
                const c = ey + (ty - ey) * f -
                    gf(ex + (cx - ex) * f, ez + (cz - ez) * f);
                const key = what + ' / ' + gnd;
                nL++;
                if (!(key in worst) || c < worst[key][0]) worst[key] = [c, sm];
              }
            }
          }
        }
        const least = Math.min(...Object.values(worst).map((v) => v[0]));
        ok(least >= 0.3, id + ' arch sight',
           Object.entries(worst)
                   .map(
                       ([k, v]) =>
                           k + ' ' + v[0].toFixed(2) + ' m (s ' + v[1] + ')')
                   .join(', ') +
               ' over ' + nL + ' points, from s ' + Math.round(i0 * t.ds) +
               ' to ' + (A.crestS - 30));
      }
    }
    const tw = w.scene.getObjectByName('psTowers');
    const S = info['EL SALTO'];
    if (tw || S) {
      const p = tw ? tw.geometry.attributes.position.array : [];
      const iL = t.wr(Math.round(S.lipS / t.ds));
      let low = 1e9;
      let far = 0;
      const sides = new Set();
      for (let k = 0; k < p.length; k += 3) {
        const j = t.nearest(p[k], p[k + 2], iL);
        const l = t.lateral(j, p[k], p[k + 2]);
        const sd = l < 0 ? 0 : 1;
        low = Math.min(low, Math.abs(l) - t.bar[sd][j]);
        sides.add(sd);
        far = Math.max(far, Math.abs(j - iL) * t.ds);
      }
      // With the ridge each tower stands on it: its foot 4 m or more over the
      // road at the crest, where the ridge lifts the ground 3 m or more.
      const Q = t.land.ridge;
      const towers = S.items.filter((q) => q.kind === 'tower');
      let onR = '';
      if (Q) {
        const lifts = towers.map((q) => {
          const h = t.terrainH(q.x, q.z);
          t.land.ridge = null;
          const h0 = t.terrainH(q.x, q.z);
          t.land.ridge = Q;
          return h - h0;
        });
        onR = towers.length === 2 &&
                towers.every((q, k) => q.y + 0.6 - Q.y >= 4 && lifts[k] >= 3) ?
            '' :
            ' NOT ON THE RIDGE';
        onR += '; on the ridge: feet ' +
            towers
                .map(
                    (q, k) => (q.y + 0.6 - Q.y).toFixed(1) +
                        ' m over the road (ridge ' + lifts[k].toFixed(1) +
                        ' m)')
                .join(', ');
      }
      ok(!!tw && sides.size === 2 && low >= 1 && far <= 20 && !/NOT/.test(onR),
         id + ' towers',
         S.items.map((q) => q.kind + ' ' + q.side + ' ' + q.h + ' m')
                 .join(', ') +
             '; every corner ' + low.toFixed(2) +
             ' m or more past the barrier, within ' + far.toFixed(0) +
             ' m of the lip (s ' + S.lipS + ')' + onR);
    }
    const rk = w.scene.getObjectByName('psRidge');
    const Q = t.land.ridge;
    // The ridge's rock: drawn as the arch is, nothing of it in the barrier
    // corridor, the ground nowhere through it.
    if (rk || Q) {
      ok(!!rk && !!Q, id + ' rock', rk ? 'built' : 'missing');
      if (rk && Q) {
        const p = rk.geometry.attributes.position.array;
        const D = 2;
        const ax = -Q.uz;
        const az = Q.ux;
        const grid = new Map();
        let lowBar = 1e9;
        let nR = 0;
        for (let k = 0; k < p.length; k += 3) {
          const dx = p[k] - Q.x;
          const dz = p[k + 2] - Q.z;
          const up = p[k + 1] > w.heightAt(p[k], p[k + 2]) - 0.05;
          grid.set(
              Math.round((dx * Q.ux + dz * Q.uz) / D) + ',' +
                  Math.round((dx * ax + dz * az) / D),
              [p[k + 1], up]);
          if (up) {
            nR++;
            const j = t.nearest(p[k], p[k + 2], Q.iC);
            const l = t.lateral(j, p[k], p[k + 2]);
            lowBar = Math.min(lowBar, Math.abs(l) - t.bar[l < 0 ? 0 : 1][j]);
          }
        }
        // The rock's height at (x, z) where its triangle there has rock at all
        // three corners (the grid's diagonals as ridgeRock lays them).
        const rockAt = (x, z) => {
          const dx = x - Q.x;
          const dz = z - Q.z;
          const v = (dx * Q.ux + dz * Q.uz) / D;
          const u = (dx * ax + dz * az) / D;
          const a = Math.floor(v);
          const b = Math.floor(u);
          const fu = v - a;
          const fv = u - b;
          const g = (i, j) => grid.get((a + i) + ',' + (b + j));
          const p00 = g(0, 0);
          const p10 = g(1, 0);
          const p01 = g(0, 1);
          const p11 = g(1, 1);
          if (!p00 || !p10 || !p01 || !p11) return null;
          const tri = (a + b) & 1 ?
              (fv >= fu ? [[p00, 1 - fv], [p01, fv - fu], [p11, fu]] :
                          [[p00, 1 - fu], [p11, fv], [p10, fu - fv]]) :
              (fu + fv <= 1 ?
                   [[p00, 1 - fu - fv], [p01, fv], [p10, fu]] :
                   [[p10, 1 - fv], [p01, 1 - fu], [p11, fu + fv - 1]]);
          return tri.every((q) => q[0][1]) ?
              tri.reduce((sum, q) => sum + q[0][0] * q[1], 0) :
              null;
        };
        let nS = 0;
        let poke = 0;
        let worst = 0;
        const V = new W.THREE.Vector3();
        const A = new W.THREE.Vector3();
        const B2 = new W.THREE.Vector3();
        const C2 = new W.THREE.Vector3();
        w.scene.traverse((o) => {
          if (!o.isMesh || (o.name !== 'psFine' && o.name !== 'psCoarse')) {
            return;
          }
          o.updateMatrixWorld();
          const P = o.geometry.attributes.position;
          const I = o.geometry.index;
          const nT = (I ? I.count : P.count) / 3;
          const at = (k) => (I ? I.getX(k) : k);
          for (let f = 0; f < nT; f++) {
            A.fromBufferAttribute(P, at(f * 3)).applyMatrix4(o.matrixWorld);
            if (Math.abs((A.x - Q.x) * Q.ux + (A.z - Q.z) * Q.uz) >
                    Q.out + 30 ||
                Math.abs((A.x - Q.x) * ax + (A.z - Q.z) * az) > 120) {
              continue;
            }
            B2.fromBufferAttribute(P, at(f * 3 + 1))
                .applyMatrix4(o.matrixWorld);
            C2.fromBufferAttribute(P, at(f * 3 + 2))
                .applyMatrix4(o.matrixWorld);
            for (const [u, v] of [
                     [0, 0], [1, 0], [0, 1], [0.5, 0], [0, 0.5], [0.5, 0.5],
                     [1 / 3, 1 / 3], [0.25, 0.25], [0.5, 0.25], [0.25, 0.5]]) {
              V.copy(A)
                  .addScaledVector(B2.clone().sub(A), u)
                  .addScaledVector(C2.clone().sub(A), v);
              const y = rockAt(V.x, V.z);
              if (y == null) continue;
              nS++;
              if (V.y > y + 0.01) {
                poke++;
                worst = Math.max(worst, V.y - y);
              }
            }
          }
        });
        const L = W.THREE.ShaderLib.standard;
        const sh = {
          uniforms: {},
          vertexShader: L.vertexShader,
          fragmentShader: L.fragmentShader,
        };
        rk.material.onBeforeCompile(sh);
        const ts = {
          uniforms: {},
          vertexShader: L.vertexShader,
          fragmentShader: L.fragmentShader,
        };
        w.terrainMat.onBeforeCompile(ts);
        const band = (f) =>
            (f.match(/vec3 bandC\(vec3 w, float rk\)\{[\s\S]*?\n {4}\}/) ||
             [''])[0];
        ok(lowBar >= 4 && poke === 0 && nS > 1000 && rk.material.flatShading &&
               rk.castShadow === false && band(sh.fragmentShader) !== '' &&
               band(sh.fragmentShader) === band(ts.fragmentShader),
           id + ' rock',
           nR + ' rock corners, the nearest ' + lowBar.toFixed(2) +
               ' m past the barrier; the drawn ground through it at ' + poke +
               ' of ' + nS + ' points' +
               (poke ? ' (by up to ' + worst.toFixed(2) + ' m)' : '') +
               '; flat-shaded, the terrain\'s bandC, no shadow, ' +
               (p.length / 9) + ' triangles');
      }
    }
  }
  for (const q of ['high', 'medium']) {
    const wr = W.counts(W.build('waldring', 'violet', q));
    const name = q === 'high' ? 'Hoch' : 'Mittel';
    for (const id of ids) {
      const c = q === 'high' ? counts[id] : W.counts(W.build(id, 'violet', q));
      ok(c.meshes <= wr.meshes && c.instances <= wr.instances &&
             c.lodFarMeshes <= wr.lodFarMeshes,
         id + ' counts',
         name + ': ' + c.meshes + ' meshes, ' + c.lodFarMeshes +
             ' far twins, ' + c.instances + ' instances (Waldring ' +
             wr.meshes + ', ' + wr.lodFarMeshes + ', ' + wr.instances + ')');
    }
  }
}
console.log(
    bad ? 'canyon: ' + bad + ' FAILED' :
          'canyon: all ok (' + ids.join(', ') + ', ' + (Date.now() - T0) +
            ' ms)');
process.exit(bad ? 1 : 0);
