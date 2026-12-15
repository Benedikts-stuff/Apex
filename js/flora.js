/**
 * @fileoverview The plant library of the real roads: which plants grow on
 * which land cover per region, and the new kinds built in the style of the
 * pass's own trees (js/passstyle.js pineGeometry / leafTreeGeometry).
 *
 * The kinds are faceted and vertex-coloured: a trunk and a crown of tiers or
 * clumps, plus a cheaper far version with the same height and colours. Early
 * autumn everywhere.
 *
 *     AX.Flora.REGIONS[region][coverClass] = [[kind, share], ...]
 *         the mix per land cover class (cover classes: js/realworld.js)
 *     AX.Flora.pick(region, coverClass, rng) -> kind | null
 *         one draw from the mix; null where no tree grows
 *     AX.Flora.geometry(kind, rng, h, opt) -> THREE.BufferGeometry
 *         kind in KINDS; opt.far: the far version, opt.tone: the colour of
 *         the near one (geometry().userData.flora.tone) so both match
 *     AX.Flora.colours(kind)
 *         the kind's colours (linear THREE.Color[]), e.g. for its leaves
 *
 * 'spruce' is the pass's own pine and 'leaf' its leaf tree (passstyle.js
 * builds those two); this file builds the rest. Meadow (4) is grass and
 * flowers, rock and scree (9, 10) rocks, as passstyle.js places them: pick()
 * gives no tree there. The materials are the pass's: fir with the pine's
 * (flat-shaded), beech, sycamore and reed with the leaf tree's.
 */
(function(root) {
'use strict';
const AX = root.AX;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const KINDS = ['fir', 'beech', 'sycamore', 'reed'];
const REGIONS = {
  // Kesselberg: mountain mixed forest. OSM rarely says which leaves a forest
  // has (class 1): the mix carries the species.
  voralpen: {
    1: [['spruce', 0.45], ['beech', 0.30], ['sycamore', 0.15], ['fir', 0.10]],
    2: [['spruce', 0.7], ['fir', 0.3]],
    3: [['beech', 0.7], ['sycamore', 0.3]],
    7: [['reed', 1]],
  },
  // Oberjoch: more spruce; half of the road is meadow, with lone sycamores on
  // it (4) and young trees on scrub (5).
  allgaeu: {
    1: [['spruce', 0.60], ['beech', 0.20], ['sycamore', 0.15], ['fir', 0.05]],
    2: [['spruce', 0.85], ['fir', 0.15]],
    3: [['beech', 0.6], ['sycamore', 0.4]],
    4: [['sycamore', 1]],
    5: [['sycamore', 0.5], ['spruce', 0.5]],
  },
};
// The chance (0..1) that a cell of the scatter grid keeps its tree, for the
// classes outside the forest where a region has a mix of its own; undefined:
// the scatter loop's own rule (passstyle.js). Lone trees on a pasture: one
// per few hundred m2.
const DENSITY = {
  allgaeu: {4: 0.012, 5: 0.05},
};
/**
 * The chance that a scatter cell keeps its tree (see DENSITY).
 * @param {string} region The region, a key of REGIONS.
 * @param {number} cls The land cover class.
 * @return {number|undefined} 0..1, or undefined: the scatter loop's own
 *     rule.
 */
const density = (region, cls) => (DENSITY[region] || {})[cls];
// The same in every region: the odd garden tree between the houses
// (passstyle.js places them sparsely).
const ANY = {
  12: [['leaf', 1]],
};
/**
 * One draw from a region's plant mix for a land cover class.
 * @param {string} region The region, a key of REGIONS (voralpen when
 *     unknown).
 * @param {number} cls The land cover class (js/realworld.js).
 * @param {function(): number} rng Random numbers in 0..1.
 * @return {?string} The kind, or null where no tree grows.
 */
function pick(region, cls, rng) {
  const mix = (REGIONS[region] || REGIONS.voralpen)[cls] || ANY[cls];
  if (!mix) return null;
  let r = rng();
  for (const [kind, share] of mix) {
    if (r < share) return kind;
    r -= share;
  }
  return mix[mix.length - 1][0];
}

// ---- Colours (written as on screen, used linear).
let PAL = null;
const palette = () => {
  if (PAL) return PAL;
  const THREE = root.THREE;
  const C = (h) => new THREE.Color(h).convertSRGBToLinear();
  PAL = {
    trunk: C('#4a3426'),
    firBark: C('#4f4338'),
    beechBark: C('#8a867c'),
    sycBark: C('#6e604f'),
    // Darker and bluer than the spruce's greens.
    fir: ['#203c31', '#25423a', '#1c362d', '#294639'].map(C),
    // Early autumn: the beeches mostly still green to bronze with the first
    // copper, the sycamores yellow-green with a little gold.
    beech: [
      '#5f7430',
      '#728034',
      '#8a8434',
      '#a0742e',
      '#b0642a',
      '#687a32',
    ].map(C),
    sycamore: ['#7c983a', '#8aa23c', '#96a83f', '#a6ae44', '#c0a83a'].map(C),
    reed: ['#a89a5e', '#9a9a58', '#b5a36a', '#8e9450'].map(C),
    plume: C('#6e5446'),
  };
  return PAL;
};
const nA = (x, z) => Math.sin(x + Math.sin(z * 0.73) * 1.7) *
    Math.cos(z * 0.87 - Math.sin(x * 0.55) * 1.3);

// Triangles straight into arrays (non-indexed, one colour per corner), then
// one BufferGeometry with normals.
const builder = () => {
  const pos = [];
  const col = [];
  return {
    pos,
    col,
    tri(a, b, c, cl, k2, k3) {
      pos.push(...a, ...b, ...c);
      const c2 = k2 || cl;
      const c3 = k3 || cl;
      col.push(cl.r, cl.g, cl.b, c2.r, c2.g, c2.b, c3.r, c3.g, c3.b);
    },
    done(smooth) {
      const THREE = root.THREE;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      return g;
    },
  };
};
// A tapered trunk of `sides` faces from y0 to y1.
const trunk = (B, r0, r1, y0, y1, sides, cl) => {
  for (let s = 0; s < sides; s++) {
    const a0 = (s / sides) * 6.283;
    const a1 = ((s + 1) / sides) * 6.283;
    const p0 = [Math.cos(a0) * r0, y0, Math.sin(a0) * r0];
    const p1 = [Math.cos(a1) * r0, y0, Math.sin(a1) * r0];
    const q0 = [Math.cos(a0) * r1, y1, Math.sin(a0) * r1];
    const q1 = [Math.cos(a1) * r1, y1, Math.sin(a1) * r1];
    B.tri(p0, q0, p1, cl);
    B.tri(p1, q0, q1, cl);
  }
};

// Silver fir: like the spruce a stack of tiers, but more of them and flat
// (each a wide, nearly level plate whose rim turns slightly up), darker, and
// the crown stays broad far up before a short blunt top. Far: 4 tiers of 6
// sides.
function fir(rng, h, far, tone) {
  const P = palette();
  const B = builder();
  const tc = tone || P.fir[Math.floor(rng() * P.fir.length)];
  const base = tc.clone();
  const r0 = h * 0.17;
  const tiers = far ? 4 : 9;
  const n = far ? 6 : 9;
  const tr = h * 0.02 + 0.09;
  trunk(B, tr, tr * 0.5, -0.8, h * 0.5, far ? 4 : 5, P.firBark);
  for (let k = 0; k < tiers; k++) {
    const f = k / tiers;
    const y0 = h * (0.16 + f * 0.74);
    const y1 = y0 + h * (0.1 - f * 0.02) * (9 / tiers) ** 0.5 +
        (k === tiers - 1 ? h * 0.08 : 0);
    const rr = r0 * (1 - f * f * 0.75) * (0.88 + rng() * 0.24);
    base.copy(tc).multiplyScalar(0.72 + f * 0.36);
    const rim = [];
    for (let s = 0; s < n; s++) {
      const a = (s / n) * 6.283 + k * 0.6 + rng() * 0.3;
      const r2 = rr * (0.85 + rng() * 0.3);
      rim.push(
          [Math.cos(a) * r2, y0 + r2 * 0.05 - rng() * 0.12, Math.sin(a) * r2]);
    }
    const tip = [(rng() - 0.5) * 0.12, y1, (rng() - 0.5) * 0.12];
    const under = base.clone().multiplyScalar(0.5);
    for (let s = 0; s < n; s++) {
      const p = rim[s];
      const q = rim[(s + 1) % n];
      B.tri(p, tip, q, base);
      B.tri(q, [0, y0 + 0.25, 0], p, under);
    }
  }
  const g = B.done();
  g.userData.flora = {kind: 'fir', h, tone: tc};
  return g;
}

// Beech and sycamore: the leaf tree's soft clumps on a slim trunk. The beech
// stands tall with an oval crown and a smooth grey bark, the sycamore broad
// and round. Far: three plain clumps and a four-sided trunk.
function broadleaf(kind, rng, h, far, tone) {
  const THREE = root.THREE;
  const P = palette();
  const pal = P[kind];
  const beech = kind === 'beech';
  const parts = [];
  const bark = beech ? P.beechBark : P.sycBark;
  const tb = builder();
  trunk(
      tb, h * 0.03 + 0.08, h * 0.018 + 0.04, -0.8, h * 0.7, far ? 4 : 6, bark);
  parts.push(tb.done());
  const R0 = h * (beech ? 0.26 : 0.32);
  const cy = h * (beech ? 0.64 : 0.6);
  const sy = beech ? 1.18 : 0.84;
  const tc = tone || pal[Math.floor(rng() * pal.length)];
  const blobs = [[0, cy, 0, R0]];
  const nb = far ? 2 : 4;
  for (let k = 0; k < nb; k++) {
    const a = (k / nb) * 6.283 + rng() * 0.6;
    const rr = R0 * (0.55 + rng() * 0.3);
    const d = R0 * (0.5 + rng() * 0.35);
    blobs.push([
      Math.cos(a) * d,
      cy + (rng() - 0.35) * R0 * 0.9 * sy,
      Math.sin(a) * d,
      rr,
    ]);
  }
  if (!far || beech) {
    blobs.push([
      (rng() - 0.5) * R0 * 0.3,
      cy + R0 * 0.75 * sy,
      (rng() - 0.5) * R0 * 0.3,
      R0 * 0.6,
    ]);
  }
  // Only the big middle clump is finely rounded; the side clumps and the top
  // are plain twenty-sided ones (the faceted look, a quarter of the
  // triangles: a real road has thousands of these near it).
  blobs.forEach(([bx, by, bz, r], bi) => {
    const g = new THREE.IcosahedronGeometry(1, far || bi ? 0 : 1);
    const p = g.attributes.position;
    const o = rng() * 50;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k);
      const y = p.getY(k);
      const z = p.getZ(k);
      const f = 1 + 0.16 * nA(x * 2.3 + o, z * 2.3 + y * 1.7);
      p.setXYZ(k, bx + x * r * f, by + y * r * f * 0.86 * sy, bz + z * r * f);
    }
    g.computeVertexNormals();
    const ng = g.index ? g.toNonIndexed() : g;
    const q = ng.attributes.position;
    const c = new Float32Array(q.count * 3);
    const bc = pal[Math.floor(rng() * pal.length)].clone().lerp(tc, 0.5);
    for (let k = 0; k < q.count; k++) {
      const ly = (q.getY(k) - (cy - R0 * sy)) / (R0 * 2.2 * sy);
      const out = Math.hypot(q.getX(k), q.getZ(k)) / (R0 * 1.4);
      const sh = clamp(0.62 + 0.42 * ly + 0.12 * out, 0.5, 1.12) *
          (0.95 + 0.1 * rng());
      c[k * 3] = bc.r * sh;
      c[k * 3 + 1] = bc.g * sh;
      c[k * 3 + 2] = bc.b * sh;
    }
    ng.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (ng.attributes.uv) ng.deleteAttribute('uv');
    parts.push(ng);
  });
  let n = 0;
  for (const g of parts) {
    n += g.attributes.position.count;
  }
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.userData.flora = {kind, h, tone: tc};
  return g;
}

// Reed: a clump of straw-coloured stems, each a thin three-sided spike
// leaning out a little, every other one with its dark plume. Far: a few bare
// stems.
function reed(rng, h, far, tone) {
  const P = palette();
  const B = builder();
  const tc = tone || P.reed[Math.floor(rng() * P.reed.length)];
  const n = far ? 5 : 15;
  const dark = tc.clone().multiplyScalar(0.55);
  for (let k = 0; k < n; k++) {
    const a = rng() * 6.283;
    const d = Math.sqrt(rng()) * 0.45;
    const x0 = Math.cos(a) * d;
    const z0 = Math.sin(a) * d;
    const hh = h * (0.7 + rng() * 0.3);
    const lean = 0.1 + rng() * 0.2;
    const lx = Math.cos(a) * lean * hh * 0.25;
    const lz = Math.sin(a) * lean * hh * 0.25;
    const w = 0.025;
    const c = P.reed[Math.floor(rng() * P.reed.length)].clone().lerp(tc, 0.5);
    const top = [x0 + lx, hh, z0 + lz];
    const foot = (s) => {
      const b = s / 3 * 6.283 + a;
      return [x0 + Math.cos(b) * w, -0.2, z0 + Math.sin(b) * w];
    };
    for (let s = 0; s < 3; s++) {
      B.tri(foot(s), top, foot(s + 1), dark, c, dark);
    }
    // The plume: a slim spindle round the stem's top.
    if (!far && k % 2 === 0) {
      const m = [x0 + lx * 0.85, hh * 0.86, z0 + lz * 0.85];
      const pw = 0.07;
      const low = [x0 + lx * 0.75, hh * 0.74, z0 + lz * 0.75];
      const hi = [x0 + lx * 1.1, hh * 1.04, z0 + lz * 1.1];
      const ring = [0, 1, 2].map((s) => {
        const b = s / 3 * 6.283 + a * 2;
        return [m[0] + Math.cos(b) * pw, m[1], m[2] + Math.sin(b) * pw];
      });
      for (let s = 0; s < 3; s++) {
        B.tri(ring[s], hi, ring[(s + 1) % 3], P.plume);
        B.tri(ring[(s + 1) % 3], low, ring[s], P.plume);
      }
    }
  }
  const g = B.done();
  g.userData.flora = {kind: 'reed', h, tone: tc};
  return g;
}

/**
 * Builds a plant of one of KINDS ('spruce' and 'leaf' are passstyle.js's own
 * and throw here).
 * @param {string} kind One of KINDS.
 * @param {function(): number} rng Random numbers in 0..1.
 * @param {number} h Height [m].
 * @param {{far: (boolean|undefined), tone: (?Object|undefined)}=} opt far:
 *     the cheaper far version; tone: the near one's colour
 *     (userData.flora.tone) so both match.
 * @return {!Object} A THREE.BufferGeometry with vertex colours;
 *     userData.flora = {kind, h, tone}.
 */
function geometry(kind, rng, h, opt) {
  const far = !!(opt && opt.far);
  const tone = opt && opt.tone;
  if (kind === 'fir') return fir(rng, h, far, tone);
  if (kind === 'beech' || kind === 'sycamore') {
    return broadleaf(kind, rng, h, far, tone);
  }
  if (kind === 'reed') return reed(rng, h, far, tone);
  throw new Error(
      'flora: no geometry for ' + kind +
      ' (spruce and leaf are the pass\'s own)');
}

/**
 * A kind's leaf colours (the falling leaves of passstyle.js take them).
 * @param {string} kind One of KINDS.
 * @return {!Array<!Object>} Linear THREE.Color values.
 */
const colours = (kind) => palette()[kind];
AX.Flora = {
  KINDS,
  REGIONS,
  DENSITY,
  density,
  pick,
  geometry,
  colours,
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
