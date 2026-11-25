/* Browser checks for the real-road world (Task 9): load the game, start a race on a real track (vol 0), then paste this
   file into the page (or add it as a script tag) and run  APEXWORLD.run()  -> { pass, checks: {a, b, verge, c, d, trees, flora} }.
   It reads the game state only (window.APEX), and draws nothing.
     a      the drawn ground 20-200 m off the road is the baked terrain within 0.15 m: the tile's own nodes as the grid draws a
            cell, two triangles split from (k + 1, j) to (k, j + 1) (Task 7: against RW.natAt's bilinear surface a cell twisted by
            1.1 m on the Kesselberg at x1.2 differed by 0.17 m inside it, all four corners exact)
     b      on the asphalt, world.heightAt is the road's height within 3 cm
     verge  on a rideable verge (bar type 6, inside the ground strip) the drawn ground (a ray down onto the ground meshes)
            is the physics ground (track.roadY, which rides groundAt there) within 5 cm
     c      a far-terrain mesh and the track's named lakes (LAKES: the Kesselberg's Kochelsee and Walchensee at their levels in
            its world file, x1.2 since Task 2) are in the scene, and every water body of the world file is drawn at its level (the
            Oberjoch names none: its one water mesh holds the 21 water areas of its world file - river reaches, the largest
            0.18 km² some 4.5 km off, the Schmugglersee and the Gund- and Schwand-Speichersee reservoirs at Oberjoch, ponds)
     d      no procedural mountain walls (psRing) and no procedural outer ground (psCoarse)
     trees  no tree stands on the road or on a rideable verge
     flora  (Task 10) the instanced plants by kind - every kind of the region's mix is there - and none stands on water or
            paved ground (RW.cover, and on the far ring RW.farCover, not 11 or 13); far trees on forest cover only */
(function () {
  'use strict';
  const R = window.APEXWORLD = {};
  // a fixed sequence of random numbers: the same points on every run
  const rnd = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  R.run = function () {
    const G = window.APEX, t = G.track, w = G.world, sc = w.scene, out = {}, THREE = window.THREE;
    const RW = window.AX.RealWorld && window.AX.RealWorld.of ? window.AX.RealWorld.of(t) : null;
    const r = rnd(9), i0 = t.startIdx, i1 = t.finishIdx;
    const nearRoad = (x, z, lim) => { const j = t.nearest(x, z, -1); return Math.hypot(t.px[j] - x, t.pz[j] - z) < lim; };
    // (a) natural ground away from the road: the baked heights (T.h) over the grid's triangles
    const natTri = (x, z) => {
      const T = RW.tileAt(x, z), st = RW.step, NN = RW.NN, fx = Math.min(NN - 1, Math.max(0, (x - T.x0) / st)), fz = Math.min(NN - 1, Math.max(0, (z - T.z0) / st));
      const i = Math.min(NN - 2, Math.floor(fx)), j = Math.min(NN - 2, Math.floor(fz)), u = fx - i, v = fz - j, a = j * NN + i, H = T.h;
      return u + v <= 1 ? H[a] + (H[a + 1] - H[a]) * u + (H[a + NN] - H[a]) * v : H[a + NN + 1] + (H[a + NN] - H[a + NN + 1]) * (1 - u) + (H[a + 1] - H[a + NN + 1]) * (1 - v);
    };
    {
      const bad = []; let n = 0;
      for (let k = 0; k < 400 && n < 30; k++) {
        const i = i0 + Math.floor(r() * (i1 - i0)), sg = r() < 0.5 ? -1 : 1, d = 20 + r() * 180, x = t.px[i] + t.nx[i] * sg * d, z = t.pz[i] + t.nz[i] * sg * d;
        if (nearRoad(x, z, 24) || !RW || !RW.inCorridor(x, z)) continue;      // outside the cut and fill band, on the fine ground
        n++; const a = w.heightAt(x, z), b = natTri(x, z); if (!(Math.abs(a - b) <= 0.15)) bad.push([+x.toFixed(1), +z.toFixed(1), +(a - b).toFixed(3)]);
      }
      out.a = { pass: !!RW && n === 30 && !bad.length, n, bad: bad.slice(0, 5) };
    }
    // (b) on the road
    {
      const bad = []; let worst = 0;
      for (let k = 0; k < 50; k++) {
        const i = i0 + Math.floor(r() * (i1 - i0)), d = (r() * 2 - 1) * t.hw, x = t.px[i] + t.nx[i] * d, z = t.pz[i] + t.nz[i] * d;
        const a = w.heightAt(x, z), b = t.roadY(x, z, i), e = Math.abs(a - b); worst = Math.max(worst, e); if (!(e <= 0.03)) bad.push([i, +d.toFixed(2), +(a - b).toFixed(3)]);
      }
      out.b = { pass: !bad.length, worst: +worst.toFixed(4), bad: bad.slice(0, 5) };
    }
    // the drawn ground: the topmost hit of a ray straight down onto the ground meshes
    const ground = []; sc.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && /^(rwTile|rwVerge|psFine)$/.test(o.name)) ground.push(o); });
    const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), o3 = new THREE.Vector3();
    const drawnY = (x, z, y) => { o3.set(x, y + 50, z); ray.set(o3, down); ray.far = 100; const h = ray.intersectObjects(ground, false); return h.length ? h[0].point.y : NaN; };
    // (verge) the drawn ground on a rideable verge
    {
      const bad = []; let n = 0, worst = 0;
      for (let k = 0; k < 2000 && n < 50; k++) {
        const i = i0 + Math.floor(r() * (i1 - i0)), s = r() < 0.5 ? 0 : 1;
        if (t.barType[s][i] !== 6) continue;
        const end = Math.min(t.bar[s][i], 15.5); if (end < t.hw + 0.6) continue;
        const d = (s ? 1 : -1) * (t.hw + 0.4 + r() * (end - t.hw - 0.4)), x = t.px[i] + t.nx[i] * d, z = t.pz[i] + t.nz[i] * d;
        const j = t.nearest(x, z, -1); if (Math.abs(j - i) > 6) continue;      // (a point the other leg of a hairpin owns)
        const want = t.roadY(x, z, i), got = drawnY(x, z, want); n++;
        const e = Math.abs(got - want); worst = Math.max(worst, isFinite(e) ? e : 99); if (!(e <= 0.05)) bad.push([i, +d.toFixed(2), +(got - want).toFixed(3)]);
      }
      out.verge = { pass: n === 50 && !bad.length, n, worst: +worst.toFixed(4), bad: bad.slice(0, 5) };
    }
    // (c) far terrain and the lakes; (d) no procedural walls
    {
      const names = {}; sc.traverse((o) => { if (o.name) names[o.name] = (names[o.name] || 0) + 1; });
      const water = new Set(); let wm = 0; sc.traverse((o) => { if (o.isMesh && o.name === 'rwWater') { wm++; const p = o.geometry.attributes.position; for (let k = 0; k < p.count; k++) water.add(+p.getY(k).toFixed(1)); } });
      // (the levels relative to the start, per track: Kochelsee -22.15 and Walchensee +180 at x1.0, x1.2 since Task 2)
      const LAKES = { kesselberg: { kochel: -26.58, walchen: 215.98 } }, want = LAKES[t.def.id] || {}, lakes = {};
      for (const [name, y0] of Object.entries(want)) lakes[name] = [...water].some((y) => Math.abs(y - y0) < 1);
      const undrawn = RW ? RW.water.filter((w) => ![...water].some((y) => Math.abs(y - w.y) < 0.1)).length : 0;
      out.c = { pass: !!names.rwFar && Object.values(lakes).every(Boolean) && !undrawn, far: names.rwFar || 0, farChunks: names.rwFarChunk || 0, waterMeshes: wm, levels: water.size, lakes, worldWater: RW ? RW.water.length : 0, undrawn };
      out.d = { pass: !names.psRing && !names.psCoarse, psRing: names.psRing || 0, psCoarse: names.psCoarse || 0 };
    }
    // (trees) never on the road or the rideable verge: every tree stands past the barrier line of its side
    {
      const m4 = new THREE.Matrix4(), p = new THREE.Vector3(); let n = 0; const bad = [];
      sc.traverse((o) => {
        if (!o.isInstancedMesh || !/^(ps(Pine|Leaf)|fl(Fir|Beech|Sycamore|Reed))$/.test(o.name)) return;
        for (let k = 0; k < o.count; k++) {
          o.getMatrixAt(k, m4); p.setFromMatrixPosition(m4); const j = t.nearest(p.x, p.z, -1), l = t.lateral(j, p.x, p.z);
          if (Math.abs(t.along(j, p.x, p.z)) > 2.5) continue; n++;
          if (Math.abs(l) < t.bar[l < 0 ? 0 : 1][j]) bad.push([j, +l.toFixed(2)]);
        }
      });
      out.trees = { pass: n > 0 && !bad.length, n, bad: bad.slice(0, 5) };
    }
    // (flora) counts by kind; nothing on water or paved ground; far trees on forest cover
    {
      const KIND = { psPine: 'spruce', psLeaf: 'leaf', flFir: 'fir', flBeech: 'beech', flSycamore: 'sycamore', flReed: 'reed' };
      const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), count = {}, far = {}, bad = [], farBad = [];
      sc.traverse((o) => {
        if (!o.isInstancedMesh) return;
        const kind = KIND[o.name], fk = /^flFar(\w+)$/.exec(o.name || ''); if (!kind && !fk) return;
        for (let k = 0; k < o.count; k++) {
          o.getMatrixAt(k, m4); p.setFromMatrixPosition(m4);
          const c = RW.cover(p.x, p.z), fc = RW.farCover(p.x, p.z);
          if (kind) { count[kind] = (count[kind] || 0) + 1; if (c === 11 || c === 13) bad.push([kind, c, +p.x.toFixed(1), +p.z.toFixed(1)]); }
          else { const f = fk[1].toLowerCase(); far[f] = (far[f] || 0) + 1; if (RW.inCorridor(p.x, p.z) || !(fc >= 1 && fc <= 3)) farBad.push([f, c, fc, +p.x.toFixed(1), +p.z.toFixed(1)]); }
        }
      });
      const mix = window.AX.Flora.REGIONS[t.def.region || 'voralpen'], need = new Set(); for (const c in mix) for (const [kind] of mix[c]) need.add(kind);
      const missing = [...need].filter((k) => !(count[k] > 0));
      out.flora = { pass: !missing.length && !bad.length && !farBad.length && Object.values(far).reduce((a, b) => a + b, 0) > 0, count, far, missing, bad: bad.slice(0, 5), farBad: farBad.slice(0, 5) };
    }
    return { pass: Object.values(out).every((c) => c.pass), checks: out };
  };
})();
