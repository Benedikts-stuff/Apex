/**
 * @fileoverview Browser checks for the roadside and race dressing of a real
 * road. They read the game state only (window.APEX) and draw nothing.
 *
 * Load the game, start a race on a real track (volume 0), then paste this file
 * into the page (or fetch and eval it) and run
 *
 *     APEXDRESS.run()  // -> {pass, checks: {...}}
 *
 * The checks:
 * - edge<T>: per baked edge type T, up to 10 positions where the type holds
 *   for 7 samples: the barrier point (bar from the centre) has its object
 *   within 2 m: rail (psRail, type 0), bale (psBale, 1), wall (psWall, 2; its
 *   top within 0.15 m of the road's height + wallH), rock (psRockFace, 3); or
 *   none of them (types 4 bank and 6 open verge; delineators may stand there).
 *   A type the road does not have passes with n 0.
 * - delin: delineators (psDelineator) stand on open verges only, by design
 *   inside the verge at the road's edge (thin flexible posts a bike may ride
 *   through), about one per 50 m of it.
 * - offVerge: chevron boards, curve signs, kilometre stones and the gantry
 *   posts stand off the rideable verge: |lateral| >= bar of their side. Except
 *   on an open verge wider than 6 m past the asphalt (meadow, parking bay):
 *   there they stand off the asphalt (|lateral| >= hw + 0.5); those are
 *   counted and listed (wide).
 * - parking: every parking polygon of the world file has a ground patch (a ray
 *   down inside it hits rwParking).
 * - rockFace: the rock face on type-3 runs: its foot on the drawn ground
 *   within 5 cm where its row shows (else at least 10 cm under it); nothing of
 *   it in front of the barrier line; the hillside not poking through it where
 *   it shows (its lowest 30 cm left out); fallen stones behind the barrier
 *   line; the netting on the face where it shows (every net vertex within 5 cm
 *   of a shown face vertex). lip: each row's first vertex that shows within
 *   10 cm over the drawn ground (a face rising out of a buried toe stands on
 *   it, no lip over the scree). ledge: no step narrower than 45 cm between a
 *   layer's top and the next one's foot where both show (closed, or a real
 *   ledge).
 * - rockCover: the type-3 rows that read as rock from the road (the face where
 *   it shows, or the cut's ground shaded as rock by the terrain shader's
 *   band): of the rows with a cut (>= 0.3 m of rise) at least 85 % read as
 *   rock (>= 0.8 of their rise), each run at least 70 % (two gentle runs
 *   exempt, listed); no grass tuft or flower where the painted rock weight is
 *   0.2 or more.
 * - lots: the lots' asphalt a worn tone 1.25-1.5 x the road's luminance (the
 *   road material's own colour), the stall lines of RW.lotMarks (rwLotLines)
 *   on the bays, and no parked cars (rwCars) anywhere.
 * - parkFree: no chevron, curve sign, kilometre stone, delineator or marshal
 *   post stands on a bay or its apron.
 * - houses: rwHouses holds as many houses as the world file has buildings, and
 *   a ray down inside each footprint hits a roof.
 * - houseDetail: every house has windows, at least 90 % have a door, and every
 *   big house (footprint 300 m2 and more) has balconies (rwHouses
 *   userData.parts.per). Measured on the drawn ground (the higher of
 *   G.world.heightAt and RW.drawnAt) at the doors and balconies the houses
 *   report (parts.doorAt, balconyAt, eaves): no door whose ground in front
 *   (its step: 0.75 m out, 0.7 m either side) lies more than 0.72 m under its
 *   threshold (drop) or comes up to it within 0.5 m out (over); no two
 *   balconies of one house at one storey overlapping (pairs); no balcony point
 *   (along it every 0.5 m, 0.05 m out to its rail) inside another house's
 *   eaves box under its roof (intoNeighbour); every balcony slab 1.8 m and
 *   more over the ground under it (clear). Per wall (parts.facades), at each
 *   of its window slots not against the next building, the tallest blank
 *   stretch between the ground, the window/door rows there and the eaves; the
 *   tallest of a wall is its blank, and no wall's blank is over 3.5 m
 *   (blankMax, blankOver).
 * - gates: the start gantry (psGateStart) at startIdx, the finish gantry
 *   (psGateFinish) at finishIdx.
 * - chevrons: every corner of radius < 40 m has chevron boards (psChevron)
 *   along its outside, off the asphalt.
 * - signs: every hairpin (a corner turning 120 degrees or more) has a curve
 *   sign (psCurveSign) 60-100 m before it.
 * - marshal: a marshal post (psMarshal) at every 3rd hairpin, near its apex.
 * - km: a kilometre stone (psKmStone) for every full kilometre from the start
 *   line.
 * - furnWall: no curve sign, chevron board, kilometre stone or post (foot and
 *   box corners) in a wall's or rock face's band or under the drawn ground
 *   behind it; counts per kind, all 0.
 * - photo: the photographer's tripod stands past the barrier line of its
 *   sample.
 */
(function() {
'use strict';
const R = window.APEXDRESS = {};
/**
 * Runs every check on the track of the race that is running.
 * @return {{pass: boolean, checks: !Object<string, !Object>}} pass when
 *     every check passes; checks holds each check's result (its own pass
 *     plus counts and the first bad cases) by name.
 */
R.run = function() {
  const G = window.APEX;
  const t = G.track;
  const sc = G.world.scene;
  const THREE = window.THREE;
  const out = {};
  const N = t.n;
  const ds = t.ds;
  const W = window.AX.TRACK_WORLD && window.AX.TRACK_WORLD[t.id];
  const i0 = t.startIdx + 10;
  const i1 = t.finishIdx - 10;
  // Every placed object by name: instances and the vertices of merged
  // meshes, as [x, y, z].
  const pts = {};
  const m4 = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const named = {};
  sc.traverse((o) => {
    if (!o.name) return;
    (named[o.name] || (named[o.name] = [])).push(o);
    const L = pts[o.name] || (pts[o.name] = []);
    if (o.isInstancedMesh) {
      for (let k = 0; k < o.count; k++) {
        o.getMatrixAt(k, m4);
        p.setFromMatrixPosition(m4);
        L.push([p.x, p.y, p.z]);
      }
    } else if (
        o.isMesh &&
        (o.name === 'psRail' || o.name === 'psWall' ||
         o.name === 'psRockFace')) {
      const a = o.geometry.attributes.position;
      const st = o.name === 'psRail' ? 7 : 1;
      for (let k = 0; k < a.count; k += st) {
        L.push([a.getX(k), a.getY(k), a.getZ(k)]);
      }
    } else if (!o.isInstancedMesh) {
      o.updateMatrixWorld();
      L.push([
        o.matrixWorld.elements[12],
        o.matrixWorld.elements[13],
        o.matrixWorld.elements[14],
      ]);
    }
  });
  const list = (n) => pts[n] || [];
  // The objects of a kind within r metres of (x, z) that belong to this
  // stretch of road (not to another leg of a hairpin).
  const near = (name, x, z, r, i) => list(name).filter(
      ([a, , b]) => Math.hypot(a - x, b - z) <= r &&
          (i == null || Math.abs(t.nearest(a, b, -1) - i) <= 12));
  const barPt = (s, i) => {
    const sg = s ? 1 : -1;
    const d = t.bar[s][i];
    return [t.px[i] + t.nx[i] * sg * d, t.pz[i] + t.nz[i] * sg * d];
  };
  const BLOCK = ['psRail', 'psBale', 'psRockFace', 'psWall'];
  const WANT = {0: 'psRail', 1: 'psBale', 2: 'psWall', 3: 'psRockFace'};
  // (edge<T>)
  for (const T of [0, 1, 2, 3, 4, 6]) {
    const cand = [];
    for (let s = 0; s < 2; s++) {
      for (let i = i0 + 3; i < i1 - 3; i++) {
        let ok = true;
        for (let o = -3; o <= 3 && ok; o++) {
          ok = t.barType[s][i + o] === T;
        }
        if (ok) cand.push([s, i]);
      }
    }
    const pick = [];
    for (let k = 0; k < 10 && cand.length; k++) {
      pick.push(cand[Math.floor((k + 0.5) * cand.length / 10)]);
    }
    const bad = [];
    for (const [s, i] of pick) {
      const [x, z] = barPt(s, i);
      if (WANT[T]) {
        const w = near(WANT[T], x, z, 2);
        if (!w.length) {
          bad.push([s, i, 'no ' + WANT[T]]);
          continue;
        }
        if (T === 2) {
          const top =
              Math.max(...near('psWall', x, z, 1.2).map((q) => q[1])) - t.py[i];
          if (!(Math.abs(top - t.wallH[s][i]) <= 0.15)) {
            bad.push([
              s,
              i,
              'wall top ' + top.toFixed(2) + ' want ' +
                  t.wallH[s][i].toFixed(2),
            ]);
          }
        }
      } else {
        for (const nm of BLOCK) {
          if (near(nm, x, z, 2, i).length) bad.push([s, i, nm]);
        }
      }
    }
    out['edge' + T] = {pass: !bad.length, n: pick.length, bad: bad.slice(0, 5)};
  }
  // (rockFace) The rock face along a type-3 run sits on the drawn ground:
  // every row's foot (userData.feet) within 5 cm of the drawn ground under
  // it; none of its vertices in front of the barrier line (on its own leg);
  // and the hillside does not poke through it: at each face vertex and
  // halfway to the next row, the drawn ground at that point lies no higher
  // than the face there (2 cm slack; the tuck over the top, the last vertex
  // of a row, lies in the ground on purpose). Fallen stones (psRockFall) lie
  // behind the barrier line too.
  {
    // Against the ground as drawn (RW.drawnAt), and only where the face
    // shows (userData.show): it is laid into the ground on purpose where the
    // hillside is gentle and at its ends. The netting (psRockNet) lies on the
    // face where it shows: every vertex of it within 5 cm of a vertex of the
    // face that shows (none floats off it, none hangs past its end).
    const RW = AX.RealWorld.of(t);
    const F = named.psRockFace || [];
    const surfY = (x, z) => RW.drawnAt(x, z);
    const bad = {
      foot: [],
      front: [],
      poke: [],
      fall: [],
      net: [],
      lip: [],
      ledge: [],
    };
    let feet = 0;
    let verts = 0;
    let shown = 0;
    const ck = (x, y, z) => Math.floor(x / 0.5) + ',' + Math.floor(y / 0.5) +
        ',' + Math.floor(z / 0.5);
    const onFace = new Map();
    for (const m of F) {
      const p = m.geometry.attributes.position;
      const rows = (m.userData.feet || []).length;
      const M = rows ? p.count / rows : 0;
      const SH = m.userData.show || new Uint8Array(p.count).fill(1);
      // Where the row is laid into the ground, so is its foot: at least 10 cm
      // under it.
      (m.userData.feet || []).forEach(([i, s, x, y, z], r) => {
        feet++;
        const g = surfY(x, z);
        if (SH[r * M] ? Math.abs(y + 0.03 - g) > 0.05 : y > g - 0.1) {
          bad.foot.push([i, s, +(y - g).toFixed(3)]);
        }
      });
      // (lip) A face rising out of ground it lies buried in (its foot and
      // lowest layers laid in a gentle toe) starts ON that ground: its first
      // vertex that shows no more than 10 cm over the drawn ground under it.
      // Else it hangs as a lip over the scree with a dark undercut below.
      for (let r = 0; r < rows; r++) {
        let k1 = -1;
        for (let k = 0; k < M - 1; k++) {
          if (SH[r * M + k]) {
            k1 = k;
            break;
          }
        }
        if (k1 < 0) continue;
        const v = r * M + k1;
        const x = p.getX(v);
        const y = p.getY(v);
        const z = p.getZ(v);
        const g = surfY(x, z);
        if (y - g > 0.1) {
          bad.lip.push([
            m.userData.feet[r][0],
            m.userData.feet[r][1],
            k1,
            +(y - g).toFixed(2),
          ]);
        }
        // (ledge) No narrow step between two layers that show: a layer's top
        // (vertex 3j) and the next one's foot (3j + 1), at one height, are
        // either the same point (a closed ledge) or at least 45 cm apart (a
        // real ledge or overhang). A step between catches the sky or the low
        // sun as a thin light seam.
        for (let k = 3; k + 1 < M - 1; k += 3) {
          const a = r * M + k;
          const b = a + 1;
          if (!SH[a] || !SH[b]) continue;
          const dd = Math.hypot(p.getX(a) - p.getX(b), p.getZ(a) - p.getZ(b));
          if (dd > 0.01 && dd < 0.45 && Math.abs(p.getY(a) - p.getY(b)) < 0.1) {
            bad.ledge.push([
              m.userData.feet[r][0],
              m.userData.feet[r][1],
              k,
              +dd.toFixed(2),
            ]);
          }
        }
      }
      for (let r = 0; r < rows; r++) {
        const [i, s] = m.userData.feet[r];
        // Where the foot lies buried and the face rises out of the toe, it
        // meets the ground at its first vertex that shows.
        let fy = p.getY(r * M);
        if (!SH[r * M]) {
          for (let k = 1; k < M - 1; k++) {
            if (SH[r * M + k]) {
              fy = p.getY(r * M + k);
              break;
            }
          }
        }
        for (let k = 0; k < M; k++) {
          const v = r * M + k;
          const x = p.getX(v);
          const y = p.getY(v);
          const z = p.getZ(v);
          verts++;
          if (Math.abs(t.nearest(x, z, i) - i) <= 3 &&
              Math.abs(t.lateral(i, x, z)) < t.bar[s][i] - 0.01) {
            bad.front.push([
              i,
              s,
              k,
              +(Math.abs(t.lateral(i, x, z)) - t.bar[s][i]).toFixed(2),
            ]);
          }
          if (k === 0 || k === M - 1 || !SH[v]) continue;
          shown++;
          const key = ck(x, y, z);
          (onFace.get(key) || onFace.set(key, []).get(key)).push([x, y, z]);
          // Skip its lowest 30 cm, where it meets the ground at its foot.
          if (y - fy < 0.3) continue;
          if (surfY(x, z) > y + 0.02) {
            bad.poke.push([i, s, k, +(surfY(x, z) - y).toFixed(2)]);
          }
          if (r + 1 < rows && SH[v + M]) {
            const w = v + M;
            const mx = (x + p.getX(w)) / 2;
            const my = (y + p.getY(w)) / 2;
            const mz = (z + p.getZ(w)) / 2;
            if (surfY(mx, mz) > my + 0.02) {
              bad.poke.push([i, s, k, 'mid', +(surfY(mx, mz) - my).toFixed(2)]);
            }
          }
        }
      }
    }
    let netV = 0;
    for (const m of named.psRockNet || []) {
      const p = m.geometry.attributes.position;
      for (let v = 0; v < p.count; v++) {
        const x = p.getX(v);
        const y = p.getY(v);
        const z = p.getZ(v);
        netV++;
        let best = 9;
        for (let a = -1; a <= 1; a++) {
          for (let b = -1; b <= 1; b++) {
            for (let c = -1; c <= 1; c++) {
              for (const q of onFace.get(
                       ck(x + a * 0.5, y + b * 0.5, z + c * 0.5)) ||
                   []) {
                best = Math.min(best, Math.hypot(q[0] - x, q[1] - y, q[2] - z));
              }
            }
          }
        }
        if (best > 0.05) bad.net.push([t.nearest(x, z, -1), +best.toFixed(2)]);
      }
    }
    for (const [x, , z] of list('psRockFall')) {
      const j = t.nearest(x, z, -1);
      const l = t.lateral(j, x, z);
      const s = l < 0 ? 0 : 1;
      if (Math.abs(l) < t.bar[s][j] + 0.25) bad.fall.push([j, +l.toFixed(2)]);
    }
    let rockRows = 0;
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < N; i++) {
        if (t.barType[s][i] === 3) rockRows++;
      }
    }
    const nBad = bad.foot.length + bad.front.length + bad.poke.length +
        bad.fall.length + bad.net.length + bad.lip.length + bad.ledge.length;
    out.rockFace = {
      pass: (rockRows === 0 || feet >= 0.95 * rockRows) && !nBad &&
          (!rockRows || (named.psRockNet || []).length > 0),
      rows: rockRows,
      feet,
      verts,
      shown,
      nets: (named.psRockNet || []).length,
      netV,
      foot: bad.foot.length,
      front: bad.front.length,
      poke: bad.poke.length,
      fall: bad.fall.length,
      net: bad.net.length,
      ledge: bad.ledge.length,
      lip: bad.lip.length,
      lipWorst: bad.lip.reduce((w, q) => Math.max(w, q[3]), 0),
      first: [
        ...bad.foot,
        ...bad.front,
        ...bad.poke,
        ...bad.fall,
        ...bad.net,
        ...bad.lip,
        ...bad.ledge,
      ].slice(0, 6),
    };
  }
  // (rockCover) How much of each rock row reads as rock from the road: the
  // face where it shows, or the ground of the cut shaded as rock (the
  // terrain shader's band: the ground meshes' aRock times its slope ramp,
  // userData.rockBand of their material, read off the meshes' own vertices
  // and normals).
  // Per type-3 row, the drawn ground's profile every 25 cm from the barrier
  // line to the top of the cut (where, having risen 0.8 m, it flattens to a
  // slope of 0.55, as the face finds it; at most 14.5 m out): a step reads as
  // rock where the face shows at its height or the ground there is rock
  // (weight >= 0.5). The row reads as rock where that is at least 0.8 of the
  // cut's rise; a row with less than 0.3 m of cut has none to show and is
  // counted apart (noCut), not in the share.
  // Floors: 85 % of the rows with a cut, 70 % of each run (bar the gentle
  // ones per track, below). And no grass tuft or flower stands where the
  // ground weight is 0.2 or more (the zone the shader paints, not only its
  // core).
  {
    const RW = AX.RealWorld.of(t);
    const drawn = (x, z, i) => RW.drawnAt(x, z, i);
    const sgn = (s) => (s ? 1 : -1);
    const at =
        (i, s,
         d) => [t.px[i] + t.nx[i] * sgn(s) * d, t.pz[i] + t.nz[i] * sgn(s) * d];
    // The face's shown height per row, by (s, i): [foot, highest shown
    // vertex].
    const face = new Map();
    for (const m of named.psRockFace || []) {
      const p = m.geometry.attributes.position;
      const F = m.userData.feet || [];
      const M = F.length ? p.count / F.length : 0;
      const SH = m.userData.show;
      F.forEach(([i, s], r) => {
        let hi = -1e9;
        for (let k = 1; k < M - 1; k++) {
          if (SH[r * M + k]) hi = Math.max(hi, p.getY(r * M + k));
        }
        if (hi > -1e9) face.set(s * N + i, [p.getY(r * M), hi]);
      });
    }
    // The ground meshes' rock weight near the rock rows, per 1 m cell:
    // [x, z, aRock, normal y] of every vertex.
    const near = new Set();
    const ck = (x, z) => Math.floor(x) + ',' + Math.floor(z);
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < N; i++) {
        if (t.barType[s][i] === 3) {
          for (let L = t.bar[s][i] - 2; L <= t.bar[s][i] + 20; L += 0.5) {
            const [x, z] = at(i, s, L);
            for (let a = -2; a <= 2; a++) {
              for (let b = -2; b <= 2; b++) {
                near.add(ck(x + a, z + b));
              }
            }
          }
        }
      }
    }
    const V = new Map();
    let band = null;
    for (const nm of ['rwTile', 'rwVerge']) {
      for (const m of named[nm] || []) {
        const g = m.geometry;
        const p = g.attributes.position;
        const nr = g.attributes.normal;
        const ar = g.attributes.aRock;
        const rb = m.material.userData && m.material.userData.rockBand;
        if (rb) band = rb;
        for (let v = 0; v < p.count; v++) {
          const x = p.getX(v);
          const z = p.getZ(v);
          const key = ck(x, z);
          if (!near.has(key)) continue;
          // The shader's smoothstep.
          const u = rb ?
              Math.min(
                  1,
                  Math.max(0, ((1 - nr.getY(v)) - rb.lo) / (rb.hi - rb.lo))) :
              0;
          (V.get(key) || V.set(key, []).get(key)).push([
            x,
            z,
            ar ? ar.getX(v) : 0,
            nr.getY(v),
          ]);
        }
      }
    }
    // The shader's rb0 at a point: its two varyings (aRock, the normal's y)
    // interpolated separately, then the slope ramp of the product (as the
    // fragment shader takes it), not the product at the vertices.
    const rockW = (x, z) => {
      let sw = 0;
      let sa = 0;
      let sn = 0;
      for (let a = -1; a <= 1; a++) {
        for (let b = -1; b <= 1; b++) {
          for (const [vx, vz, w, ny] of V.get(ck(x + a, z + b)) || []) {
            const d = Math.hypot(vx - x, vz - z);
            if (d > 1.5) continue;
            const q = 1 / (d * d + 0.01);
            sw += q;
            sa += q * w;
            sn += q * ny;
          }
        }
      }
      if (!sw || !band) return 0;
      const u = Math.min(
          1, Math.max(0, ((1 - sn / sw) - band.lo) / (band.hi - band.lo)));
      return (sa / sw) * u * u * (3 - 2 * u);
    };
    // The ground reads as rock from this weight on (the shader's own: the
    // edge's noise reaches 0.28 either way, so from about 0.2 patches of
    // scree show); the grass and the flowers must keep off everything from
    // TUFT_MAX.
    const TUFT_MAX = 0.2;
    // rows: the rows with a cut to show; noCut: the rows with less than
    // 0.3 m of rise, left out.
    const runs = [];
    const bad = [];
    let rows = 0;
    let rock = 0;
    let byFace = 0;
    let noCut = 0;
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < N;) {
        if (t.barType[s][i] !== 3) {
          i++;
          continue;
        }
        let j = i;
        while (j + 1 < N && t.barType[s][j + 1] === 3) {
          j++;
        }
        const run = {s, i0: i, i1: j, rows: 0, rock: 0, face: 0, noCut: 0};
        for (let k = i; k <= j; k++) {
          const bar = t.bar[s][k];
          const prof = [];
          let m = -1e9;
          for (let L = bar + 0.05; L <= bar + 14.6; L += 0.25) {
            const [x, z] = at(k, s, L);
            const y = drawn(x, z, k);
            m = Math.max(m, y);
            prof.push([x, y, z, m]);
          }
          const y0 = prof[2][1];
          let top = prof.length - 1;
          for (let q = 6; q < prof.length; q++) {
            if (prof[q][3] - y0 > 0.8 && (prof[q][1] - prof[q - 4][1]) < 0.55) {
              top = q;
              break;
            }
          }
          const rise = prof[top][3] - prof[0][1];
          const F = face.get(s * N + k);
          let rr = 0;
          let fr = 0;
          if (F && F[1] - F[0] >= 1) fr = 1;
          for (let q = 1; q <= top; q++) {
            const dy = prof[q][1] - prof[q - 1][1];
            if (dy <= 0) continue;
            const y = (prof[q][1] + prof[q - 1][1]) / 2;
            const onFace = F && y >= F[0] - 0.05 && y <= F[1];
            if (onFace ||
                rockW(
                    (prof[q][0] + prof[q - 1][0]) / 2,
                    (prof[q][2] + prof[q - 1][2]) / 2) >= 0.5) {
              rr += dy;
            }
          }
          if (rise < 0.3) {
            noCut++;
            run.noCut++;
            continue;
          }
          rows++;
          run.rows++;
          if (fr) {
            run.face++;
            byFace++;
          }
          if (rr >= 0.8 * rise) {
            rock++;
            run.rock++;
          } else if (bad.length < 12) {
            bad.push([k, s, +rise.toFixed(2), +rr.toFixed(2)]);
          }
        }
        runs.push(run);
        i = j + 1;
      }
    }
    // Grass and flowers off the rock: every tuft (instanced meshes with aRk)
    // and flower (ps-flower) on ground of rock weight below TUFT_MAX.
    const onRock = [];
    let tufts = 0;
    const m4b = new THREE.Matrix4();
    const pb = new THREE.Vector3();
    sc.traverse((o) => {
      if (!o.isInstancedMesh ||
          !(o.geometry.attributes.aRk ||
            (o.material.customProgramCacheKey &&
             o.material.customProgramCacheKey() === 'ps-flower'))) {
        return;
      }
      for (let k = 0; k < o.count; k++) {
        o.getMatrixAt(k, m4b);
        pb.setFromMatrixPosition(m4b);
        if (!near.has(ck(pb.x, pb.z))) continue;
        tufts++;
        if (rockW(pb.x, pb.z) >= TUFT_MAX) {
          onRock.push(
              [t.nearest(pb.x, pb.z, -1), +pb.x.toFixed(1), +pb.z.toFixed(1)]);
        }
      }
    });
    // Each run holds 70 % too, except where the DGM hillside is gentler than
    // 22 degrees (a meadow the survey called a cut, not coloured on
    // purpose), per track: the Kesselberg's side 1, samples 285-330 and
    // 3591-3650, which are reported and exempt.
    // The Oberjoch has none: the Kanzel (side 0, from s 4375) rises at 44-66
    // degrees where its face shows (x1.3; 37-60 in the raw DGM). Its first
    // rows, 22-40 degrees, are a grass bank: the survey had called them rock
    // (images 1466179005489062, 1055830927280155).
    const GENTLE = {kesselberg: [[1, 285, 330], [1, 3591, 3650]]}[t.def.id] ||
        [];
    const gentle = (r) =>
        GENTLE.some(([s, a, b]) => r.s === s && r.i0 <= b && r.i1 >= a);
    const lowRuns = runs.filter((r) => r.rows && r.rock < 0.7 * r.rows);
    const lowFail = lowRuns.filter((r) => !gentle(r));
    const lowKnown = lowRuns.filter(gentle);
    out.rockCover = {
      pass: (!rows || rock >= 0.85 * rows) && !lowFail.length && !onRock.length,
      lowFail: lowFail.map((r) => [r.s, r.i0, r.i1]),
      exempt:
          lowKnown.map((r) => [r.s, r.i0, r.i1, +(r.rock / r.rows).toFixed(2)]),
      rows,
      rock,
      share: rows ? +(rock / rows).toFixed(3) : 1,
      face1m: byFace,
      noCut,
      band,
      tufts,
      onRock: onRock.length,
      firstOnRock: onRock.slice(0, 5),
      bad,
      runs: runs.map(
          (r) =>
              [r.s, r.i0, r.i1, r.rows, r.noCut, r.face, r.rock,
               r.rows ? +(r.rock / r.rows).toFixed(2) : 1]),
    };
  }
  // (delin) On the open verge only, and about one per 50 m of it.
  {
    const D = list('psDelineator');
    const bad = [];
    let open = 0;
    for (let s = 0; s < 2; s++) {
      for (let i = i0; i < i1; i++) {
        if (t.barType[s][i] === 6) open += ds;
      }
    }
    for (const [x, , z] of D) {
      const j = t.nearest(x, z, -1);
      const l = t.lateral(j, x, z);
      const s = l < 0 ? 0 : 1;
      if (t.barType[s][j] !== 6 || Math.abs(l) > t.bar[s][j] + 0.05 ||
          Math.abs(l) < t.hw) {
        bad.push([j, +l.toFixed(2), t.barType[s][j]]);
      }
    }
    out.delin = {
      pass: !bad.length && D.length >= 0.7 * open / 50 &&
          D.length <= 1.3 * open / 50 + 4,
      n: D.length,
      expect: Math.round(open / 50),
      bad: bad.slice(0, 5),
    };
  }
  const inPoly = (P, x, z) => {
    let o = false;
    for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
      const za = P[a][1];
      const zb = P[b][1];
      if ((za > z) !== (zb > z) &&
          x < P[a][0] + (P[b][0] - P[a][0]) * (z - za) / (zb - za)) {
        o = !o;
      }
    }
    return o;
  };
  // A point well inside a polygon (and, with clear, off the road), for the
  // rays below.
  const inside = (P, clear) => {
    let x0 = 1e9;
    let x1 = -1e9;
    let z0 = 1e9;
    let z1 = -1e9;
    for (const [x, z] of P) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    let best = null;
    let bd = -1;
    for (let a = 0.1; a < 1; a += 0.1) {
      for (let b = 0.1; b < 1; b += 0.1) {
        const x = x0 + (x1 - x0) * a;
        const z = z0 + (z1 - z0) * b;
        if (!inPoly(P, x, z)) continue;
        const j = t.nearest(x, z, -1);
        if (clear && Math.abs(t.lateral(j, x, z)) < t.hw + 1 &&
            Math.abs(t.along(j, x, z)) < 2) {
          continue;
        }
        let e = 1e9;
        for (let q = 0, r = P.length - 1; q < P.length; r = q++) {
          const ax = P[r][0];
          const az = P[r][1];
          const dx = P[q][0] - ax;
          const dz = P[q][1] - az;
          const L2 = dx * dx + dz * dz || 1;
          const u =
              Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
          e = Math.min(e, Math.hypot(ax + dx * u - x, az + dz * u - z));
        }
        if (e > bd) {
          bd = e;
          best = [x, z];
        }
      }
    }
    return best;
  };
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const o3 = new THREE.Vector3();
  const hit = (objs, x, z) => {
    o3.set(x, 3000, z);
    ray.set(o3, down);
    ray.far = 6000;
    const h = ray.intersectObjects(objs, false);
    return h.length ? h[0].point.y : NaN;
  };
  // (parking)
  {
    const PK = (W && W.parking) || [];
    const objs = named.rwParking || [];
    const bad = [];
    // A sliver along the road's edge with no point a metre clear of the
    // asphalt: any point inside it (its patch lies under the ribbon there).
    PK.forEach((pk, k) => {
      const q = inside(pk.poly, true) || inside(pk.poly, false);
      if (!q || !isFinite(hit(objs, q[0], q[1]))) {
        bad.push([k, pk.surf, q && q.map((v) => +v.toFixed(1))]);
      }
    });
    out.parking = {
      pass: PK.length > 0 && !bad.length,
      n: PK.length,
      meshes: objs.length,
      bad: bad.slice(0, 5),
    };
  }
  // (lots) A lot reads as a car park, not as a second lane: its asphalt a
  // worn tone of its own, lighter than the road's but not concrete (the mean
  // luminance of the bay's vertex colours 1.25-1.5 x that of the road
  // material's colour, AX.PassStyle.P.road), the stall lines of RW.lotMarks
  // drawn (rwLotLines: every line's ends and middle 0-3 cm over the bay),
  // and no parked cars (they stood in the rideable verge).
  {
    const RWr = window.AX.RealWorld.of(t);
    const marks = RWr.lotMarks(t);
    const bays = named.rwParking || [];
    const bad = [];
    const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    const road = window.AX.PassStyle.P.road;
    const asph = bays.find((m) => m.geometry.attributes.color);
    let tone = 0;
    if (asph) {
      const c = asph.geometry.attributes.color;
      for (let k = 0; k < c.count; k++) {
        tone += lum({r: c.getX(k), g: c.getY(k), b: c.getZ(k)});
      }
      tone /= c.count;
    }
    const lighter = tone / lum(road);
    if (!(lighter >= 1.25 && lighter <= 1.5)) {
      bad.push(['tone', +lighter.toFixed(2)]);
    }
    const L = named.rwLotLines || [];
    let nl = 0;
    for (const m of marks) {
      for (const [fx, fz, nx, nz] of m.lines) {
        nl++;
        for (const f of [0.02, 0.5, 0.98]) {
          const x = fx + (nx - fx) * f;
          const z = fz + (nz - fz) * f;
          const yl = hit(L, x, z);
          const yb = hit(bays, x, z);
          if (!(yl - yb >= -0.001 && yl - yb <= 0.03)) {
            bad.push(
                ['line', +x.toFixed(1), +z.toFixed(1), +(yl - yb).toFixed(3)]);
          }
        }
      }
    }
    const cars = (named.rwCars || []).length;
    if (cars) bad.push(['cars', cars]);
    out.lots = {
      pass: !bad.length && nl > 0 && L.length === 1,
      lines: nl,
      cars,
      lighter: +lighter.toFixed(2),
      bad: bad.slice(0, 5),
    };
  }
  // (parkFree) No chevron, curve sign, kilometre stone, delineator or marshal
  // post stands on a parking bay or its access apron (a ray down at it hits
  // rwParking).
  {
    const objs = named.rwParking || [];
    const bad = [];
    let n = 0;
    for (const nm
             of ['psChevron', 'psCurveSign', 'psKmStone', 'psDelineator',
                 'psMarshal']) {
      for (const [x, , z] of list(nm)) {
        n++;
        if (isFinite(hit(objs, x, z))) {
          bad.push([nm, +x.toFixed(1), +z.toFixed(1), t.nearest(x, z, -1)]);
        }
      }
    }
    out.parkFree = {pass: n > 0 && !bad.length, n, bad: bad.slice(0, 8)};
  }
  // (houses, houseDetail)
  {
    const B = (W && W.buildings) || [];
    const objs = named.rwHouses || [];
    const bad = [];
    const count =
        objs.reduce((a, o) => a + ((o.userData && o.userData.count) || 0), 0);
    B.forEach((b, k) => {
      const q = inside(b.poly, false);
      const y = q ? hit(objs, q[0], q[1]) : NaN;
      if (!(y > G.world.heightAt(q[0], q[1]) + 2)) {
        bad.push([k, q && q.map((v) => +v.toFixed(1)), +(y || 0).toFixed(1)]);
      }
    });
    out.houses = {
      pass: B.length > 0 && count === B.length && !bad.length,
      baked: B.length,
      drawn: count,
      bad: bad.slice(0, 5),
    };
    const per = objs.reduce(
        (a, o) => a.concat(
            (o.userData && o.userData.parts && o.userData.parts.per) || []),
        []);
    const noWin = per.filter((p) => !p.win).map((p) => p.k);
    const noDoor = per.filter((p) => !p.door).map((p) => p.k);
    const big = per.filter((p) => p.big);
    const bigNoBal = big.filter((p) => !p.bal).map((p) => p.k);
    out.houseDetail = {
      pass: per.length === count && count > 0 && !noWin.length &&
          noDoor.length <= 0.1 * count && !bigNoBal.length,
      houses: per.length,
      big: big.length,
      windows: per.reduce((a, p) => a + p.win, 0),
      doors: per.reduce((a, p) => a + p.door, 0),
      balconies: per.reduce((a, p) => a + p.bal, 0),
      noWin: noWin.slice(0, 5),
      noDoor: noDoor.length,
      bigNoBal: bigNoBal.slice(0, 5),
    };
    const parts = objs.map((o) => o.userData && o.userData.parts)
                      .filter((q) => q && q.doorAt);
    const RWd = window.AX.RealWorld && window.AX.RealWorld.of(t);
    const gnd = (x, z) => {
      const a = G.world.heightAt(x, z);
      const b = RWd && RWd.drawnAt ? RWd.drawnAt(x, z) : NaN;
      return b > a ? b : a;
    };
    const D = [].concat(...parts.map((q) => q.doorAt));
    const Bl = [].concat(...parts.map((q) => q.balconyAt));
    const E = [].concat(...parts.map((q) => q.eaves));
    const drop = [];
    const over = [];
    for (const d of D) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const sd of [-0.7, 0, 0.7]) {
        for (const o of [0.05, 0.5, 0.75]) {
          const g = gnd(d.x + d.ex * sd + d.nx * o, d.z + d.ez * sd + d.nz * o);
          lo = Math.min(lo, g);
          if (o < 0.7) hi = Math.max(hi, g);
        }
      }
      if (d.floor - lo > 0.72) drop.push([d.k, +(d.floor - lo).toFixed(2)]);
      if (hi > d.floor - 0.02) over.push([d.k, +(hi - d.floor).toFixed(2)]);
    }
    const rect = (b) => [
        [b.ax, b.az], [b.bx, b.bz], [b.bx + b.nx * b.d, b.bz + b.nz * b.d],
        [b.ax + b.nx * b.d, b.az + b.nz * b.d]];
    const sep = (P, Q) => {
      for (const R2 of [P, Q]) {
        for (let i = 0; i < 4; i++) {
          const a = R2[i];
          const c = R2[(i + 1) % 4];
          const nx = c[1] - a[1];
          const nz = a[0] - c[0];
          const L = Math.hypot(nx, nz) || 1;
          let p0 = Infinity;
          let p1 = -Infinity;
          let q0 = Infinity;
          let q1 = -Infinity;
          for (const v of P) {
            const d = (v[0] * nx + v[1] * nz) / L;
            p0 = Math.min(p0, d);
            p1 = Math.max(p1, d);
          }
          for (const v of Q) {
            const d = (v[0] * nx + v[1] * nz) / L;
            q0 = Math.min(q0, d);
            q1 = Math.max(q1, d);
          }
          if (p1 <= q0 + 0.01 || q1 <= p0 + 0.01) return true;
        }
      }
      return false;
    };
    const pairs = [];
    for (let i = 0; i < Bl.length; i++) {
      for (let j = i + 1; j < Bl.length; j++) {
        const a = Bl[i];
        const b = Bl[j];
        if (a.k === b.k && Math.abs(a.yb - b.yb) < 0.3 &&
            !sep(rect(a), rect(b))) {
          pairs.push([a.k, +a.yb.toFixed(1)]);
        }
      }
    }
    const intoN = [];
    const unclear = [];
    for (const b of Bl) {
      const L = Math.hypot(b.bx - b.ax, b.bz - b.az);
      const ex = (b.bx - b.ax) / L;
      const ez = (b.bz - b.az) / L;
      const n = Math.max(1, Math.ceil(L / 0.5));
      let inN = false;
      let cl = Infinity;
      for (let q = 0; q <= n; q++) {
        for (const o of [0.05, 0.6, b.d]) {
          const x = b.ax + ex * L * q / n + b.nx * o;
          const z = b.az + ez * L * q / n + b.nz * o;
          cl = Math.min(cl, b.yb - 0.18 - gnd(x, z));
          for (const e of E) {
            if (e.k === b.k) continue;
            const dx = x - e.ox;
            const dz = z - e.oz;
            const u = dx * e.ux + dz * e.uz;
            const v = -dx * e.uz + dz * e.ux;
            if (Math.abs(u) <= e.hu && Math.abs(v) <= e.hv &&
                b.yb + 1.07 > e.base &&
                b.yb - 0.18 <
                    e.ridge - Math.abs(v) * Math.tan(22 * Math.PI / 180)) {
              inN = true;
            }
          }
        }
      }
      if (inN) intoN.push([b.k, +b.yb.toFixed(1)]);
      if (cl < 1.8) unclear.push([b.k, +cl.toFixed(2)]);
    }
    const F = [].concat(...parts.map((q) => q.facades || []));
    const O = [].concat(...parts.map((q) => q.openings || []));
    const byF = new Map();
    for (const o of O) {
      let L = byF.get(o[0]);
      if (!L) byF.set(o[0], L = []);
      L.push(o);
    }
    let blankMax = 0;
    let blankAt = null;
    const blankOver = [];
    F.forEach((f, fi) => {
      let worst = 0;
      for (const [s, fr] of f.slots) {
        if (!fr) continue;
        const g =
            gnd(f.ax + f.ex * s + f.nx * 0.05, f.az + f.ez * s + f.nz * 0.05);
        const ops = (byF.get(fi) || [])
                        .filter((o) => Math.abs(o[1] - s) < 2.2)
                        .sort((a, b) => a[2] - b[2]);
        let cur = g;
        let bl = 0;
        for (const o of ops) {
          if (o[3] <= cur) continue;
          bl = Math.max(bl, o[2] - cur);
          cur = Math.max(cur, o[3]);
        }
        bl = Math.max(bl, f.eaves - cur);
        worst = Math.max(worst, bl);
      }
      if (worst > blankMax) {
        blankMax = worst;
        blankAt = [f.k, fi];
      }
      if (worst > 3.5) blankOver.push([f.k, +worst.toFixed(1)]);
    });
    Object.assign(out.houseDetail, {
      blankMax: +blankMax.toFixed(2),
      blankAt,
      blankOver: blankOver.length,
      facades: F.length,
    });
    Object.assign(out.houseDetail, {
      drop: drop.length,
      over: over.length,
      pairs: pairs.length,
      intoNeighbour: intoN.length,
      clear: unclear.length,
      bad: {
        drop: drop.slice(0, 5),
        over: over.slice(0, 5),
        pairs: pairs.slice(0, 5),
        intoNeighbour: intoN.slice(0, 5),
        clear: unclear.slice(0, 5),
      },
    });
    out.houseDetail.bad.blankOver = blankOver.slice(0, 5);
    out.houseDetail.pass = out.houseDetail.pass && parts.length > 0 &&
        !drop.length && !over.length && !pairs.length && !intoN.length &&
        !unclear.length && F.length > 0 && !blankOver.length;
  }
  // (gates)
  {
    const at = (name, i) =>
        list(name).some(([x, , z]) => Math.hypot(x - t.px[i], z - t.pz[i]) < 1);
    out.gates = {
      pass: at('psGateStart', t.startIdx) && at('psGateFinish', t.finishIdx),
      start: list('psGateStart').length,
      finish: list('psGateFinish').length,
    };
  }
  // Corners and hairpins from the track's own corner list (radius at the
  // apex). turn: the summed change of heading [rad], positive toward the
  // traffic's right, which is (-sin, cos) of the heading (cos, sin).
  const corners =
      t.corners.filter((c) => c.apex > i0 && c.apex < i1).map((c) => {
        let turn = 0;
        for (let i = c.from; i < c.to; i++) {
          const d = t.yaw[i + 1] - t.yaw[i];
          turn += Math.atan2(Math.sin(d), Math.cos(d));
        }
        return Object.assign({turn}, c);
      });
  const insideSide = (c) => {
    const i = c.apex;
    const ix = -Math.sin(t.yaw[i]) * Math.sign(c.turn);
    const iz = Math.cos(t.yaw[i]) * Math.sign(c.turn);
    return ix * t.nx[i] + iz * t.nz[i] > 0 ? 1 : 0;
  };
  // (chevrons) On the outside of every corner tighter than 40 m.
  {
    const C = list('psChevron');
    const bad = [];
    const tight = corners.filter((c) => c.radius < 40);
    for (const c of tight) {
      const outS = 1 - insideSide(c);
      let n = 0;
      for (const [x, , z] of C) {
        const j = t.nearest(x, z, -1);
        if (j < c.from - 5 || j > c.to + 5) continue;
        const l = t.lateral(j, x, z);
        if ((l < 0 ? 0 : 1) === outS && Math.abs(l) >= t.hw + 0.5) n++;
      }
      if (n < 2) bad.push([c.apex, +c.radius.toFixed(1), n]);
    }
    out.chevrons = {
      pass: tight.length > 0 && !bad.length,
      corners: tight.length,
      boards: C.length,
      bad: bad.slice(0, 5),
    };
  }
  const hairpins =
      corners.filter((c) => Math.abs(c.turn) >= 120 * Math.PI / 180);
  // (signs) 60-100 m before each hairpin.
  {
    const S = list('psCurveSign');
    const bad = [];
    for (const c of hairpins) {
      const n = S.filter(([x, , z]) => {
                   const j = t.nearest(x, z, -1);
                   const d = (c.from - j) * ds;
                   return d >= 60 && d <= 100;
                 }).length;
      if (n < 1) bad.push(c.apex);
    }
    out.signs = {
      pass: hairpins.length > 0 && !bad.length,
      hairpins: hairpins.length,
      signs: S.length,
      bad,
    };
  }
  // (marshal) A post at every 3rd hairpin, within 30 m of its apex.
  {
    const Mp = list('psMarshal');
    const want = hairpins.filter((c, k) => k % 3 === 2);
    const bad = [];
    for (const c of want) {
      if (!Mp.some(
              ([x, , z]) =>
                  Math.hypot(x - t.px[c.apex], z - t.pz[c.apex]) < 30)) {
        bad.push(c.apex);
      }
    }
    out.marshal = {
      pass: want.length > 0 && Mp.length === want.length && !bad.length,
      want: want.length,
      posts: Mp.length,
      bad,
    };
  }
  // (offVerge) Boards, signs, stones, gantry posts.
  {
    const items = [];
    for (const nm of ['psChevron', 'psCurveSign', 'psKmStone']) {
      for (const [x, , z] of list(nm)) {
        items.push([nm, x, z]);
      }
    }
    for (const g of (named.psGateStart || [])
             .concat(named.psGateFinish || [])) {
      for (const [x, z] of g.userData.posts || []) {
        items.push([g.name, x, z]);
      }
    }
    const bad = [];
    const wide = [];
    for (const [nm, x, z] of items) {
      const j = t.nearest(x, z, -1);
      const l = t.lateral(j, x, z);
      const s = l < 0 ? 0 : 1;
      const b = t.bar[s][j];
      const a = Math.abs(l);
      if (t.barType[s][j] === 6 && b - t.hw > 6) {
        wide.push([nm, j, s, +b.toFixed(1)]);
        if (a < t.hw + 0.5) bad.push([nm, j, +l.toFixed(2), +b.toFixed(2)]);
      }
      // A board mounted on a wall or rock face stands up to 0.1 m in front of
      // its barrier line.
      else if (
          a < b - 0.05 &&
          !(nm === 'psChevron' &&
            (t.barType[s][j] === 2 || t.barType[s][j] === 3) && a >= b - 0.1)) {
        bad.push([nm, j, +l.toFixed(2), +b.toFixed(2)]);
      }
    }
    out.offVerge = {
      pass: items.length > 0 && !bad.length,
      n: items.length,
      bad: bad.slice(0, 8),
      wideN: wide.length,
      wide,
    };
  }
  // (km)
  {
    const K = list('psKmStone');
    const want = Math.floor((N - 1 - t.startIdx) * ds / 1000);
    out.km = {pass: K.length === want, want, stones: K.length};
  }
  // (photo)
  {
    const tp = (named.photoTripod || [])[0];
    let r = {pass: false};
    if (tp) {
      const x = tp.position.x;
      const z = tp.position.z;
      const j = t.nearest(x, z, -1);
      const l = t.lateral(j, x, z);
      const s = l < 0 ? 0 : 1;
      r = {
        pass: Math.abs(l) > t.bar[s][j],
        j,
        lateral: +l.toFixed(2),
        bar: +t.bar[s][j].toFixed(2),
        type: t.barType[s][j],
      };
    }
    out.photo = r;
  }
  // (furnWall) No sign, board, stone or post stands in or behind a retaining
  // wall or a rock face. Of every instance of psCurveSign, psChevron,
  // psKmStone, psPost and psMarshal, wherever a wall (2) or rock (3) run lies
  // on its side within 3 samples: the foot point and the corners of its box
  // (the geometry's bounding box through the instance matrix) must not lie
  // in the wall's band (lateral from the barrier line to the cap's back,
  // bar + 0.06 wallH + 0.8 m; rock: bar + 0.3 m), and its face corners
  // (those more than 0.3 m over its foot) not under the drawn ground
  // (RW.drawnAt, 3 cm slack): else the bank behind it comes up through the
  // board. Counts per kind, all must be 0.
  {
    const pv0 = (m) => new THREE.Vector3().setFromMatrixPosition(m);
    const RWd = AX.RealWorld.of(t);
    const bad = {sign: [], chevron: [], km: [], post: [], marshal: []};
    const KIND = {
      psCurveSign: 'sign',
      psChevron: 'chevron',
      psKmStone: 'km',
      psPost: 'post',
      psMarshal: 'marshal',
    };
    const c8 = new THREE.Vector3();
    let n = 0;
    let mounted = 0;
    let frontMax = -9;
    const FRONT_MAX = 0.08;
    for (const nm of Object.keys(KIND)) {
      for (const im of named[nm] || []) {
        if (!im.isInstancedMesh) continue;
        im.geometry.computeBoundingBox();
        const bb = im.geometry.boundingBox;
        for (let k = 0; k < im.count; k++) {
          im.getMatrixAt(k, m4);
          n++;
          let hit = null;
          const foot = c8.set(0, bb.min.y, 0).applyMatrix4(m4).clone();
          for (let c = 0; c < 9 && !hit; c++) {
            const q = c === 8 ?
                foot :
                c8.set(
                      c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y,
                      c & 4 ? bb.max.z : bb.min.z)
                    .applyMatrix4(m4);
            const j = t.nearest(q.x, q.z, -1);
            const l = t.lateral(j, q.x, q.z);
            const s = l < 0 ? 0 : 1;
            const a = Math.abs(l);
            let T = 0;
            for (let o = -3; o <= 3; o++) {
              const ty = t.barType[s][Math.max(0, Math.min(N - 1, j + o))];
              if (ty === 2 || ty === 3) T = ty;
            }
            if (!T) continue;
            const lim = T === 2 ? t.bar[s][j] + 0.06 * t.wallH[s][j] + 0.8 :
                                  t.bar[s][j] + 0.3;
            if (a > t.bar[s][j] - 0.005 && a < lim) {
              hit = [
                j,
                s,
                T,
                'in ' + a.toFixed(2) + ' bar ' + t.bar[s][j].toFixed(2),
              ];
            } else if (
                c !== 8 && q.y > foot.y + 0.3 &&
                RWd.drawnAt(q.x, q.z) > q.y + 0.03) {
              hit = [
                j,
                s,
                T,
                'under ' + (RWd.drawnAt(q.x, q.z) - q.y).toFixed(2),
              ];
            }
          }
          // A board mounted on a wall or rock face, on a wall's or rock's own
          // sample, sits flush: its road-side face at most FRONT_MAX [m] in
          // front of the barrier line, measured over its corners (a rider
          // leans to the line itself: physics.js). On a wall, not within 2
          // samples of the run's end (the pier's cap reaches 0.13 m before the
          // line). On rock, no rock-face vertex inside its box grown by 3 cm;
          // the check fails if the rock face is absent.
          if (!hit && nm === 'psChevron') {
            const px = pv0(m4);
            const j = t.nearest(px.x, px.z, -1);
            const l = t.lateral(j, px.x, px.z);
            const s = l < 0 ? 0 : 1;
            const T = t.barType[s][j];
            if (T === 2 || T === 3) {
              mounted++;
              let amin = 99;
              for (let c = 0; c < 8; c++) {
                const q = c8.set(
                                c & 1 ? bb.max.x : bb.min.x,
                                c & 2 ? bb.max.y : bb.min.y,
                                c & 4 ? bb.max.z : bb.min.z)
                              .applyMatrix4(m4);
                amin = Math.min(amin, Math.abs(t.lateral(j, q.x, q.z)));
              }
              const front = t.bar[s][j] - amin;
              frontMax = Math.max(frontMax, front);
              if (front > FRONT_MAX) {
                hit = [j, s, T, 'front ' + front.toFixed(3)];
              }
              if (!hit && T === 2) {
                for (let o = -2; o <= 2; o++) {
                  if (t.barType[s][j + o] !== 2) {
                    hit = [j, s, T, 'wall end pier'];
                  }
                }
              }
              if (!hit && T === 3) {
                const inv = m4.clone().invert();
                const RF = named.psRockFace || [];
                if (!RF.length) hit = [j, s, T, 'psRockFace absent'];
                for (const rm of RF) {
                  const P = rm.geometry.attributes.position;
                  for (let v = 0; v < P.count && !hit; v++) {
                    const x = P.getX(v);
                    const z = P.getZ(v);
                    if (Math.abs(x - px.x) > 1.2 || Math.abs(z - px.z) > 1.2) {
                      continue;
                    }
                    c8.set(x, P.getY(v), z).applyMatrix4(inv);
                    if (c8.x > bb.min.x - 0.03 && c8.x < bb.max.x + 0.03 &&
                        c8.y > bb.min.y - 0.03 && c8.y < bb.max.y + 0.03 &&
                        c8.z > bb.min.z - 0.03 && c8.z < bb.max.z + 0.03) {
                      hit = [j, s, T, 'rock vertex in the board'];
                    }
                  }
                }
              }
            }
          }
          if (hit) bad[KIND[nm]].push(hit);
        }
      }
    }
    // Every hit by kind, kept for a look after the run: [sample, side, edge
    // type, what].
    R.furnBad = bad;
    out.furnWall = {
      pass: n > 0 && !bad.sign.length && !bad.chevron.length &&
          !bad.km.length && !bad.post.length && !bad.marshal.length,
      n,
      sign: bad.sign.length,
      chevron: bad.chevron.length,
      km: bad.km.length,
      post: bad.post.length,
      marshal: bad.marshal.length,
      mounted,
      mountedFrontMax: mounted ? +frontMax.toFixed(3) : null,
      first: [].concat(bad.sign, bad.chevron, bad.km, bad.post, bad.marshal)
                 .slice(0, 8),
    };
  }
  return {pass: Object.values(out).every((c) => c.pass), checks: out};
};
})();
