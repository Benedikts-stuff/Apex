/* Browser checks for the roadside and race dressing of a real road (Task 11): load the game, start a race on a real track (vol 0),
   then paste this file into the page (or fetch and eval it) and run  APEXDRESS.run()  -> { pass, checks: {...} }.
   It reads the game state only (window.APEX), and draws nothing.
     edge<T>   per baked edge type T, up to 10 positions where the type holds for 7 samples: the barrier point (bar from the
               centre) has its object within 2 m - rail (psRail, type 0), bale (psBale, 1), wall (psWall, 2: Task 11e, its top
               within 0.15 m of the road's height + wallH), rock (psRockFace, 3) - or none of them (types 4 bank and 6 open
               verge; delineators may stand there). A type the road does not have passes with n 0
     delin     delineators (psDelineator) stand on open verges only, by design inside the verge at the road's edge (thin flexible
               posts a bike may ride through), about one per 50 m of it
     offVerge  chevron boards, curve signs, kilometre stones and the gantry posts stand off the rideable verge: |lateral| >= bar of
               their side - except on an open verge wider than 6 m past the asphalt (meadow, parking bay), where they stand off the
               asphalt (|lateral| >= hw + 0.5); those are counted and listed (wide)
     parking   every parking polygon of the world file has a ground patch (a ray down inside it hits rwParking)
     lots      (Task 11e) the lots' asphalt lighter than the road's, their stall lines (rwLotLines) on the bays, a parked car
               (rwCars) on every car spot of RW.lotMarks
     parkFree  no chevron, curve sign, kilometre stone, delineator or marshal post stands on a bay or its apron
     houses    rwHouses holds as many houses as the world file has buildings, and a ray down inside each footprint hits a roof
     gates     the start gantry (psGateStart) at startIdx, the finish gantry (psGateFinish) at finishIdx
     chevrons  every corner of radius < 40 m has chevron boards (psChevron) along its outside, off the asphalt
     signs     every hairpin (a corner turning 120 degrees or more) has a curve sign (psCurveSign) 60-100 m before it
     marshal   a marshal post (psMarshal) at every 3rd hairpin, near its apex
     km        a kilometre stone (psKmStone) for every full kilometre from the start line
     photo     the photographer's tripod stands past the barrier line of its sample */
(function () {
  'use strict';
  const R = window.APEXDRESS = {};
  R.run = function () {
    const G = window.APEX, t = G.track, sc = G.world.scene, THREE = window.THREE, out = {}, N = t.n, ds = t.ds;
    const W = window.AX.TRACK_WORLD && window.AX.TRACK_WORLD[t.id];
    const i0 = t.startIdx + 10, i1 = t.finishIdx - 10;
    // every placed object by name: instances and the vertices of merged meshes, as [x, y, z]
    const pts = {}, m4 = new THREE.Matrix4(), p = new THREE.Vector3(), named = {};
    sc.traverse((o) => {
      if (!o.name) return; (named[o.name] || (named[o.name] = [])).push(o);
      const L = pts[o.name] || (pts[o.name] = []);
      if (o.isInstancedMesh) for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m4); p.setFromMatrixPosition(m4); L.push([p.x, p.y, p.z]); }
      else if (o.isMesh && (o.name === 'psRail' || o.name === 'psWall')) { const a = o.geometry.attributes.position, st = o.name === 'psRail' ? 7 : 1; for (let k = 0; k < a.count; k += st) L.push([a.getX(k), a.getY(k), a.getZ(k)]); }
      else if (!o.isInstancedMesh) { o.updateMatrixWorld(); L.push([o.matrixWorld.elements[12], o.matrixWorld.elements[13], o.matrixWorld.elements[14]]); }
    });
    const list = (n) => pts[n] || [];
    // the objects of a kind within r metres of (x, z) that belong to this stretch of road (not to another leg of a hairpin)
    const near = (name, x, z, r, i) => list(name).filter(([a, , b]) => Math.hypot(a - x, b - z) <= r && (i == null || Math.abs(t.nearest(a, b, -1) - i) <= 12));
    const barPt = (s, i) => { const sg = s ? 1 : -1, d = t.bar[s][i]; return [t.px[i] + t.nx[i] * sg * d, t.pz[i] + t.nz[i] * sg * d]; };
    const BLOCK = ['psRail', 'psBale', 'psRockFace', 'psWall'], WANT = { 0: 'psRail', 1: 'psBale', 2: 'psWall', 3: 'psRockFace' };
    // (edge types)
    for (const T of [0, 1, 2, 3, 4, 6]) {
      const cand = [];
      for (let s = 0; s < 2; s++) for (let i = i0 + 3; i < i1 - 3; i++) { let ok = true; for (let o = -3; o <= 3 && ok; o++) ok = t.barType[s][i + o] === T; if (ok) cand.push([s, i]); }
      const pick = []; for (let k = 0; k < 10 && cand.length; k++) pick.push(cand[Math.floor((k + 0.5) * cand.length / 10)]);
      const bad = [];
      for (const [s, i] of pick) {
        const [x, z] = barPt(s, i);
        if (WANT[T]) {
          const w = near(WANT[T], x, z, 2); if (!w.length) { bad.push([s, i, 'no ' + WANT[T]]); continue; }
          if (T === 2) { const top = Math.max(...near('psWall', x, z, 1.2).map((q) => q[1])) - t.py[i]; if (!(Math.abs(top - t.wallH[s][i]) <= 0.15)) bad.push([s, i, 'wall top ' + top.toFixed(2) + ' want ' + t.wallH[s][i].toFixed(2)]); }
        }
        else for (const nm of BLOCK) if (near(nm, x, z, 2, i).length) bad.push([s, i, nm]);
      }
      out['edge' + T] = { pass: !bad.length, n: pick.length, bad: bad.slice(0, 5) };
    }
    // (delineators) on the open verge only, and about one per 50 m of it
    {
      const D = list('psDelineator'), bad = []; let open = 0;
      for (let s = 0; s < 2; s++) for (let i = i0; i < i1; i++) if (t.barType[s][i] === 6) open += ds;
      for (const [x, , z] of D) {
        const j = t.nearest(x, z, -1), l = t.lateral(j, x, z), s = l < 0 ? 0 : 1;
        if (t.barType[s][j] !== 6 || Math.abs(l) > t.bar[s][j] + 0.05 || Math.abs(l) < t.hw) bad.push([j, +l.toFixed(2), t.barType[s][j]]);
      }
      out.delin = { pass: !bad.length && D.length >= 0.7 * open / 50 && D.length <= 1.3 * open / 50 + 4, n: D.length, expect: Math.round(open / 50), bad: bad.slice(0, 5) };
    }
    const inPoly = (P, x, z) => { let o = false; for (let a = 0, b = P.length - 1; a < P.length; b = a++) { const za = P[a][1], zb = P[b][1]; if ((za > z) !== (zb > z) && x < P[a][0] + (P[b][0] - P[a][0]) * (z - za) / (zb - za)) o = !o; } return o; };
    // a point well inside a polygon (and off the road), for the rays below
    const inside = (P, clear) => {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      let best = null, bd = -1;
      for (let a = 0.1; a < 1; a += 0.1) for (let b = 0.1; b < 1; b += 0.1) {
        const x = x0 + (x1 - x0) * a, z = z0 + (z1 - z0) * b; if (!inPoly(P, x, z)) continue;
        const j = t.nearest(x, z, -1); if (clear && Math.abs(t.lateral(j, x, z)) < t.hw + 1 && Math.abs(t.along(j, x, z)) < 2) continue;
        let e = 1e9; for (let q = 0, r = P.length - 1; q < P.length; r = q++) { const ax = P[r][0], az = P[r][1], dx = P[q][0] - ax, dz = P[q][1] - az, L2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); e = Math.min(e, Math.hypot(ax + dx * u - x, az + dz * u - z)); }
        if (e > bd) { bd = e; best = [x, z]; }
      }
      return best;
    };
    const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), o3 = new THREE.Vector3();
    const hit = (objs, x, z) => { o3.set(x, 3000, z); ray.set(o3, down); ray.far = 6000; const h = ray.intersectObjects(objs, false); return h.length ? h[0].point.y : NaN; };
    // (parking)
    {
      const PK = (W && W.parking) || [], objs = named.rwParking || [], bad = [];
      // (a sliver along the road's edge with no point a metre clear of the asphalt: any point inside it - its patch lies under the ribbon there)
      PK.forEach((pk, k) => { const q = inside(pk.poly, true) || inside(pk.poly, false); if (!q || !isFinite(hit(objs, q[0], q[1]))) bad.push([k, pk.surf, q && q.map((v) => +v.toFixed(1))]); });
      out.parking = { pass: PK.length > 0 && !bad.length, n: PK.length, meshes: objs.length, bad: bad.slice(0, 5) };
    }
    // (lots, Task 11e) a lot reads as a car park, not as a second lane: its asphalt a lighter tone than the road's (the mean of
    // the bay's vertex colours at least 15 % lighter), the stall lines of RW.lotMarks drawn (rwLotLines: every line's ends and
    // middle 0-3 cm over the bay), a parked car (rwCars) at every car spot, standing on the bay
    {
      const RWr = window.AX.RealWorld.of(t), marks = RWr.lotMarks(t), bays = named.rwParking || [], bad = [];
      const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b, road = new THREE.Color('#6c6b6a').convertSRGBToLinear();
      const asph = bays.find((m) => m.geometry.attributes.color); let tone = 0;
      if (asph) { const c = asph.geometry.attributes.color; for (let k = 0; k < c.count; k++) tone += lum(c.getX(k), c.getY(k), c.getZ(k)); tone /= c.count; }
      const lighter = tone / lum(road.r, road.g, road.b);
      if (!(lighter >= 1.15)) bad.push(['tone', +lighter.toFixed(2)]);
      const L = named.rwLotLines || [], C = named.rwCars || [];
      let nl = 0, nc = 0;
      for (const m of marks) for (const [fx, fz, nx, nz] of m.lines) {
        nl++;
        for (const f of [0.02, 0.5, 0.98]) {
          const x = fx + (nx - fx) * f, z = fz + (nz - fz) * f, yl = hit(L, x, z), yb = hit(bays, x, z);
          if (!(yl - yb >= -0.001 && yl - yb <= 0.03)) bad.push(['line', +x.toFixed(1), +z.toFixed(1), +(yl - yb).toFixed(3)]);
        }
      }
      for (const m of marks) for (const c of m.cars) { nc++; const yc = hit(C, c.x, c.z), yb = hit(bays, c.x, c.z); if (!(yc - yb > 1.2 && yc - yb < 1.6)) bad.push(['car', +c.x.toFixed(1), +c.z.toFixed(1), +(yc - yb).toFixed(2)]); }
      out.lots = { pass: !bad.length && nl > 0 && nc > 0 && L.length === 1 && C.length === 1, lines: nl, cars: nc, lighter: +lighter.toFixed(2), bad: bad.slice(0, 5) };
    }
    // (parkFree, Task 11b) no chevron, curve sign, kilometre stone, delineator or marshal post stands on a parking bay or its
    // access apron (a ray down at it hits rwParking)
    {
      const objs = named.rwParking || [], bad = []; let n = 0;
      for (const nm of ['psChevron', 'psCurveSign', 'psKmStone', 'psDelineator', 'psMarshal']) for (const [x, , z] of list(nm)) { n++; if (isFinite(hit(objs, x, z))) bad.push([nm, +x.toFixed(1), +z.toFixed(1), t.nearest(x, z, -1)]); }
      out.parkFree = { pass: n > 0 && !bad.length, n, bad: bad.slice(0, 8) };
    }
    // (houses)
    {
      const B = (W && W.buildings) || [], objs = named.rwHouses || [], bad = [];
      const count = objs.reduce((a, o) => a + ((o.userData && o.userData.count) || 0), 0);
      B.forEach((b, k) => { const q = inside(b.poly, false), y = q ? hit(objs, q[0], q[1]) : NaN; if (!(y > G.world.heightAt(q[0], q[1]) + 2)) bad.push([k, q && q.map((v) => +v.toFixed(1)), +(y || 0).toFixed(1)]); });
      out.houses = { pass: B.length > 0 && count === B.length && !bad.length, baked: B.length, drawn: count, bad: bad.slice(0, 5) };
    }
    // (gates)
    {
      const at = (name, i) => list(name).some(([x, , z]) => Math.hypot(x - t.px[i], z - t.pz[i]) < 1);
      out.gates = { pass: at('psGateStart', t.startIdx) && at('psGateFinish', t.finishIdx), start: list('psGateStart').length, finish: list('psGateFinish').length };
    }
    // corners and hairpins (the track's own corner list: radius at the apex; turn = the summed change of heading, positive toward
    // the traffic's right, which is (-sin, cos) of the heading (cos, sin))
    const corners = t.corners.filter((c) => c.apex > i0 && c.apex < i1).map((c) => { let turn = 0; for (let i = c.from; i < c.to; i++) { const d = t.yaw[i + 1] - t.yaw[i]; turn += Math.atan2(Math.sin(d), Math.cos(d)); } return Object.assign({ turn }, c); });
    const insideSide = (c) => { const i = c.apex, ix = -Math.sin(t.yaw[i]) * Math.sign(c.turn), iz = Math.cos(t.yaw[i]) * Math.sign(c.turn); return ix * t.nx[i] + iz * t.nz[i] > 0 ? 1 : 0; };
    // (chevrons) on the outside of every corner tighter than 40 m
    {
      const C = list('psChevron'), bad = [], tight = corners.filter((c) => c.radius < 40);
      for (const c of tight) {
        const outS = 1 - insideSide(c); let n = 0;
        for (const [x, , z] of C) { const j = t.nearest(x, z, -1); if (j < c.from - 5 || j > c.to + 5) continue; const l = t.lateral(j, x, z); if ((l < 0 ? 0 : 1) === outS && Math.abs(l) >= t.hw + 0.5) n++; }
        if (n < 2) bad.push([c.apex, +c.radius.toFixed(1), n]);
      }
      out.chevrons = { pass: tight.length > 0 && !bad.length, corners: tight.length, boards: C.length, bad: bad.slice(0, 5) };
    }
    const hairpins = corners.filter((c) => Math.abs(c.turn) >= 120 * Math.PI / 180);
    // (signs) 60-100 m before each hairpin
    {
      const S = list('psCurveSign'), bad = [];
      for (const c of hairpins) { const n = S.filter(([x, , z]) => { const j = t.nearest(x, z, -1); const d = (c.from - j) * ds; return d >= 60 && d <= 100; }).length; if (n < 1) bad.push(c.apex); }
      out.signs = { pass: hairpins.length > 0 && !bad.length, hairpins: hairpins.length, signs: S.length, bad };
    }
    // (marshal posts) at every 3rd hairpin
    {
      const Mp = list('psMarshal'), want = hairpins.filter((c, k) => k % 3 === 2), bad = [];
      for (const c of want) if (!Mp.some(([x, , z]) => Math.hypot(x - t.px[c.apex], z - t.pz[c.apex]) < 30)) bad.push(c.apex);
      out.marshal = { pass: want.length > 0 && Mp.length === want.length && !bad.length, want: want.length, posts: Mp.length, bad };
    }
    // (off the verge) boards, signs, stones, gantry posts
    {
      const items = [];
      for (const nm of ['psChevron', 'psCurveSign', 'psKmStone']) for (const [x, , z] of list(nm)) items.push([nm, x, z]);
      for (const g of (named.psGateStart || []).concat(named.psGateFinish || [])) for (const [x, z] of g.userData.posts || []) items.push([g.name, x, z]);
      const bad = [], wide = [];
      for (const [nm, x, z] of items) {
        const j = t.nearest(x, z, -1), l = t.lateral(j, x, z), s = l < 0 ? 0 : 1, b = t.bar[s][j], a = Math.abs(l);
        if (t.barType[s][j] === 6 && b - t.hw > 6) { wide.push([nm, j, s, +b.toFixed(1)]); if (a < t.hw + 0.5) bad.push([nm, j, +l.toFixed(2), +b.toFixed(2)]); }
        else if (a < b - 0.05) bad.push([nm, j, +l.toFixed(2), +b.toFixed(2)]);
      }
      out.offVerge = { pass: items.length > 0 && !bad.length, n: items.length, bad: bad.slice(0, 8), wideN: wide.length, wide };
    }
    // (kilometre stones)
    {
      const K = list('psKmStone'), want = Math.floor((N - 1 - t.startIdx) * ds / 1000);
      out.km = { pass: K.length === want, want, stones: K.length };
    }
    // (photo point)
    {
      const tp = (named.photoTripod || [])[0]; let r = { pass: false };
      if (tp) { const x = tp.position.x, z = tp.position.z, j = t.nearest(x, z, -1), l = t.lateral(j, x, z), s = l < 0 ? 0 : 1; r = { pass: Math.abs(l) > t.bar[s][j], j, lateral: +l.toFixed(2), bar: +t.bar[s][j].toFixed(2), type: t.barType[s][j] }; }
      out.photo = r;
    }
    return { pass: Object.values(out).every((c) => c.pass), checks: out };
  };
})();
