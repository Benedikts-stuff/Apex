/**
 * @fileoverview APEX procedural bike and rider models.
 *
 * Bike space: +X forward, +Y up, +Z rider's right. Everything is built from
 * smooth lofted surfaces, lathes and rounded solids and merged into a handful
 * of meshes per bike.
 */
(function(root) {
'use strict';
const AX = root.AX;
const THREE = root.THREE;
const {clamp, lerp, damp, smoothstep} = AX;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
/**
 * An sRGB colour as a linear THREE.Color.
 * @param {number|string} hex The colour (0xrrggbb or a CSS colour).
 * @return {!THREE.Color} The colour in linear space.
 */
const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

// ------------------------------------------------------- geometry helpers
/**
 * Merges many geometries into one non-indexed geometry with per-vertex
 * colours, so a bike draws as a handful of meshes.
 */
class GeoBuilder {
  /** Starts an empty builder. */
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
  }
  /**
   * Adds a copy of a geometry, transformed and coloured (the source is left
   * as it is).
   * @param {!THREE.BufferGeometry} geo The geometry to add.
   * @param {?THREE.Matrix4=} mat4 Its transform, or none.
   * @param {(number|string|!THREE.Color)=} color Its colour (sRGB hex, or a
   *     linear THREE.Color); white when null.
   * @return {!GeoBuilder} This builder, for chaining.
   */
  add(geo, mat4, color) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (mat4) g.applyMatrix4(mat4);
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position.array;
    const n = g.attributes.normal.array;
    const c = color instanceof THREE.Color ?
        color :
        lin(color == null ? 0xffffff : color);
    for (let i = 0; i < p.length; i += 3) {
      this.pos.push(p[i], p[i + 1], p[i + 2]);
      this.nor.push(n[i], n[i + 1], n[i + 2]);
      this.col.push(c.r, c.g, c.b);
    }
    g.dispose();
    return this;
  }
  /**
   * Builds the merged geometry.
   * @return {!THREE.BufferGeometry} Positions, normals and colours.
   */
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
  /** @return {boolean} Whether nothing has been added yet. */
  get empty() {
    return this.pos.length === 0;
  }
}
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
/**
 * A transform from position, Euler rotation and scale; missing values are
 * 0 (scale 1).
 * @param {number=} px Position x.
 * @param {number=} py Position y.
 * @param {number=} pz Position z.
 * @param {number=} rx Rotation about x [rad].
 * @param {number=} ry Rotation about y [rad].
 * @param {number=} rz Rotation about z [rad].
 * @param {?number=} sx Scale x (1 when null).
 * @param {?number=} sy Scale y (sx when null).
 * @param {?number=} sz Scale z (sx when null).
 * @return {!THREE.Matrix4} A new matrix.
 */
function M(px, py, pz, rx, ry, rz, sx, sy, sz) {
  _e.set(rx || 0, ry || 0, rz || 0);
  _q.setFromEuler(_e);
  _p.set(px || 0, py || 0, pz || 0);
  _s.set(
      sx == null ? 1 : sx, sy == null ? (sx == null ? 1 : sx) : sy,
      sz == null ? (sx == null ? 1 : sx) : sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}
const spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);

/**
 * A lofted body along X through superelliptic sections.
 * @param {!Array<!Object>} secs The sections {x, y, w, ht, hb, wb, e}: x and
 *     centre height y, half width w (wb below the centre, default w), half
 *     heights ht above and hb below (default ht), squareness e (default
 *     2.3).
 * @param {number=} Mseg Segments round each section (default 22).
 * @param {boolean=} close0 Cap the first section (unless false).
 * @param {boolean=} close1 Cap the last section (unless false).
 * @return {!THREE.BufferGeometry} The indexed geometry.
 */
function loft(secs, Mseg, close0, close1) {
  Mseg = Mseg || 22;
  const n = secs.length;
  const P = [];
  const idx = [];
  for (let i = 0; i < n; i++) {
    const s = secs[i];
    const e = 2 / (s.e || 2.3);
    const hb = s.hb == null ? s.ht : s.hb;
    const wb = s.wb == null ? s.w : s.wb;
    for (let j = 0; j <= Mseg; j++) {
      const a = j / Mseg * Math.PI * 2;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      P.push(
          s.x, s.y + (sn >= 0 ? s.ht : hb) * spow(sn, e),
          (sn >= 0 ? s.w : wb) * spow(c, e));
    }
  }
  const W = Mseg + 1;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < Mseg; j++) {
      const a = i * W + j;
      const b = a + W;
      const c = a + 1;
      const d = b + 1;
      idx.push(a, b, c, c, b, d);
    }
  }
  const cap = (i, flip) => {
    const s = secs[i];
    const ci = P.length / 3;
    P.push(s.x, s.y + (s.ht - (s.hb == null ? s.ht : s.hb)) * 0.25, 0);
    for (let j = 0; j < Mseg; j++) {
      const a = i * W + j;
      const b = a + 1;
      if (flip) {
        idx.push(ci, b, a);
      } else {
        idx.push(ci, a, b);
      }
    }
  };
  if (close0 !== false) cap(0, true);
  if (close1 !== false) cap(n - 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Weld the seam.
  const N = g.attributes.normal.array;
  for (let i = 0; i < n; i++) {
    const a = (i * W) * 3;
    const b = (i * W + Mseg) * 3;
    for (let k = 0; k < 3; k++) {
      const v = N[a + k] + N[b + k];
      N[a + k] = v;
      N[b + k] = v;
    }
    const l = Math.hypot(N[a], N[a + 1], N[a + 2]) || 1;
    for (let k = 0; k < 3; k++) {
      N[a + k] /= l;
      N[b + k] /= l;
    }
  }
  return g;
}
/**
 * A box with rounded edges and corners.
 * @param {number} w Width (x) [m].
 * @param {number} h Height (y) [m].
 * @param {number} d Depth (z) [m].
 * @param {number} r Edge radius [m] (at most half the smallest side).
 * @param {number=} seg Segments per side (default 5).
 * @return {!THREE.BufferGeometry} The box, centred on the origin.
 */
function roundedBox(w, h, d, r, seg) {
  seg = seg || 5;
  r = Math.min(r, w / 2, h / 2, d / 2);
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
  const p = g.attributes.position.array;
  const n = g.attributes.normal.array;
  const hx = w / 2 - r;
  const hy = h / 2 - r;
  const hz = d / 2 - r;
  for (let i = 0; i < p.length; i += 3) {
    const ix = clamp(p[i], -hx, hx);
    const iy = clamp(p[i + 1], -hy, hy);
    const iz = clamp(p[i + 2], -hz, hz);
    let dx = p[i] - ix;
    let dy = p[i + 1] - iy;
    let dz = p[i + 2] - iz;
    const l = Math.hypot(dx, dy, dz);
    if (l > 1e-6) {
      dx /= l;
      dy /= l;
      dz /= l;
      p[i] = ix + dx * r;
      p[i + 1] = iy + dy * r;
      p[i + 2] = iz + dz * r;
      n[i] = dx;
      n[i + 1] = dy;
      n[i + 2] = dz;
    }
  }
  return g;
}
/**
 * A capsule along +Y from 0 to len, its ends of different radii.
 * @param {number} r0 Radius of the end at 0 [m].
 * @param {number} r1 Radius of the end at len [m].
 * @param {number} len Length between the two end centres [m].
 * @param {number=} seg Segments round it (default 14).
 * @return {!THREE.LatheGeometry} The capsule.
 */
function capsule(r0, r1, len, seg) {
  const pts = [];
  const k = 7;
  for (let i = 0; i <= k; i++) {
    const a = -Math.PI / 2 + (i / k) * Math.PI / 2;
    pts.push(new THREE.Vector2(Math.cos(a) * r0, Math.sin(a) * r0));
  }
  for (let i = 0; i <= k; i++) {
    const a = (i / k) * Math.PI / 2;
    pts.push(new THREE.Vector2(Math.cos(a) * r1, len + Math.sin(a) * r1));
  }
  return new THREE.LatheGeometry(pts, seg || 14);
}
/**
 * An open-ended tapered tube from one point to another.
 * @param {!THREE.Vector3} a Start point (left unchanged).
 * @param {!THREE.Vector3} b End point.
 * @param {number} r0 Radius at a [m].
 * @param {?number=} r1 Radius at b [m] (r0 when null).
 * @param {number=} seg Segments round it (default 10).
 * @return {!THREE.CylinderGeometry} The tube.
 */
function tubeBetween(a, b, r0, r1, seg) {
  const d = b.clone().sub(a);
  const len = d.length();
  const g = new THREE.CylinderGeometry(
      r1 == null ? r0 : r1, r0, len, seg || 10, 1, false);
  g.translate(0, len / 2, 0);
  const q =
      new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(a, q, V3(1, 1, 1)));
  return g;
}
/**
 * A curved shell (mudguard) around the Z axis, tapering at its ends.
 * @param {number} R Radius [m].
 * @param {number} halfW Half its width along Z [m].
 * @param {number} crown How far it bulges out mid-width [m].
 * @param {number} a0 Start angle [rad].
 * @param {number} a1 End angle [rad].
 * @param {number=} segA Segments along the arc (default 18).
 * @param {number=} segW Segments across (default 6).
 * @return {!THREE.BufferGeometry} The shell.
 */
function arcShell(R, halfW, crown, a0, a1, segA, segW) {
  segA = segA || 18;
  segW = segW || 6;
  const P = [];
  const idx = [];
  for (let i = 0; i <= segA; i++) {
    const a = lerp(a0, a1, i / segA);
    const taper = Math.sin(Math.PI * clamp(i / segA, 0.04, 0.96));
    for (let j = 0; j <= segW; j++) {
      const t = j / segW * 2 - 1;
      const r = R + crown * (1 - t * t) - 0.012 * (1 - taper);
      P.push(
          Math.cos(a) * r, Math.sin(a) * r, t * halfW * (0.72 + 0.28 * taper));
    }
  }
  const W = segW + 1;
  for (let i = 0; i < segA; i++) {
    for (let j = 0; j < segW; j++) {
      const a = i * W + j;
      const b = a + W;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// -------------------------------------------------------------- materials
const LIVERY_GLSL = `
    uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3; uniform float uPat;
    varying vec3 vLivP; varying vec3 vLivN;
    vec3 liveryColor() {
      vec3 p = vLivP; vec3 col = uC1;
      float side = 1.0 - smoothstep(0.45, 0.75, abs(vLivN.y));
      if (uPat < 0.5) {            // rising swoosh + dark belly
        float d = p.y - 0.60 - 0.42 * (p.x - 0.05);
        col = mix(col, uC2, smoothstep(0.075, 0.062, abs(d)));
        col = mix(col, uC3, smoothstep(0.012, 0.0, abs(d + 0.10) - 0.022) );
        col = mix(col, uC3, smoothstep(0.37, 0.33, p.y - 0.10 * p.x) * side);
        col = mix(col, uC2, smoothstep(-0.50, -0.54, p.x));
      } else if (uPat < 1.5) {     // two-tone split with pinstripe
        float d = p.y - 0.70 + 0.30 * p.x;
        col = mix(uC2, uC1, smoothstep(-0.006, 0.006, d));
        col = mix(col, uC3, smoothstep(0.016, 0.010, abs(d)));
        col = mix(col, uC3, smoothstep(0.34, 0.30, p.y) * side);
        col = mix(col, uC1, smoothstep(-0.56, -0.60, p.x));
      } else if (uPat < 2.5) {     // blocks
        float b = step(0.0, sin((p.x + p.y * 0.55) * 11.0));
        float zone = smoothstep(0.02, 0.06, p.x) * smoothstep(0.62, 0.56, p.x);
        col = mix(col, uC2, b * zone * 0.0 + smoothstep(0.008, 0.0, abs(p.y - 0.56 - 0.2 * p.x) - 0.05));
        col = mix(col, uC3, smoothstep(0.40, 0.36, p.y) * side);
        col = mix(col, uC2, smoothstep(-0.30, -0.34, p.x) * smoothstep(-0.62, -0.58, p.x));
      } else {                     // nose + tail accents
        col = mix(col, uC2, smoothstep(0.52, 0.58, p.x));
        col = mix(col, uC3, smoothstep(0.010, 0.004, abs(p.x - 0.52)));
        col = mix(col, uC2, smoothstep(-0.44, -0.50, p.x));
        col = mix(col, uC3, smoothstep(0.38, 0.34, p.y - 0.06 * p.x) * side);
      }
      // centre stripe over tank and tail, seen from above
      float top = smoothstep(0.55, 0.8, vLivN.y);
      col = mix(col, uC3, top * smoothstep(0.034, 0.028, abs(p.z)) * 0.9);
      col = mix(col, uC2, top * smoothstep(0.014, 0.010, abs(abs(p.z) - 0.05)));
      return col;
    }`;
// The livery paint: colours c1..c3 laid out by pattern pat (see LIVERY_GLSL);
// its uniforms stay reachable in userData.livery.
function paintMaterial(c1, c2, c3, pat, env) {
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.3,
    metalness: 0.08,
    side: THREE.DoubleSide,
    envMap: env || null,
    envMapIntensity: 0.9,
  });
  const u = {
    uC1: {value: lin(c1)},
    uC2: {value: lin(c2)},
    uC3: {value: lin(c3)},
    uPat: {value: pat},
  };
  m.userData.livery = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader =
        sh.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nvarying vec3 vLivP; varying vec3 vLivN;')
            .replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nvLivP = position; vLivN = normal;');
    sh.fragmentShader =
        sh.fragmentShader
            .replace('#include <common>', '#include <common>\n' + LIVERY_GLSL)
            .replace(
                '#include <color_fragment>',
                '#include <color_fragment>\ndiffuseColor.rgb = liveryColor();\n#ifdef USE_COLOR\ndiffuseColor.rgb *= vColor;\n#endif');
  };
  m.customProgramCacheKey = () => 'apex-livery';
  return m;
}
const SHARED = {};
function sharedMats(env) {
  if (SHARED.env === env && SHARED.matte) return SHARED;
  SHARED.env = env;
  SHARED.matte = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.05,
    envMap: env,
    envMapIntensity: 0.35,
  });
  SHARED.metal = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.32,
    metalness: 0.85,
    envMap: env,
    envMapIntensity: 1.0,
  });
  // Fork stanchions, shock shaft: polished, they mirror the sky and the road.
  SHARED.chrome = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.1,
    metalness: 1.0,
    envMap: env,
    envMapIntensity: 2.1,
  });
  // The look passes flatten the bike's metal, but not this.
  SHARED.chrome.userData.psTame = SHARED.chrome.userData.lookBike = true;
  SHARED.gloss = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.22,
    metalness: 0.1,
    envMap: env,
    envMapIntensity: 0.9,
  });
  // Clear-coated paint: a bike whose model sets coat (SPRUNG, the TEMPESTA
  // GP) gets it for its G_ parts.
  SHARED.coat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.12,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMap: env,
    envMapIntensity: 1.15,
  });
  SHARED.suit = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.0,
    envMap: env,
    envMapIntensity: 0.3,
  });
  SHARED.screen = new THREE.MeshStandardMaterial({
    color: lin(0x10151c),
    roughness: 0.08,
    metalness: 0.4,
    transparent: true,
    opacity: 0.62,
    envMap: env,
    envMapIntensity: 1.4,
    side: THREE.DoubleSide,
  });
  // A clear race screen: one looks through it, the sky glints on it.
  SHARED.clear = new THREE.MeshStandardMaterial({
    color: lin(0xe6eef4),
    roughness: 0.04,
    metalness: 0.0,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    envMap: env,
    envMapIntensity: 1.6,
    side: THREE.DoubleSide,
  });
  // The TERRA's screen (MD.clear 'smoke'): a lightly smoked clear, cool grey;
  // one sees the dash, the bars and the road through it. Its rim (T_ in the
  // model) is a darker, more opaque band so it still reads as a screen.
  // Neither writes depth: the rider and the dash behind stay whole.
  SHARED.smoke = new THREE.MeshStandardMaterial({
    color: lin(0x9aa4ad),
    roughness: 0.05,
    metalness: 0.0,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    envMap: env,
    envMapIntensity: 0.8,
    side: THREE.DoubleSide,
  });
  SHARED.smokeRim = new THREE.MeshStandardMaterial({
    color: lin(0x2b3036),
    roughness: 0.2,
    metalness: 0.0,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    envMap: env,
    envMapIntensity: 0.6,
    side: THREE.DoubleSide,
  });
  SHARED.visor = new THREE.MeshStandardMaterial({
    color: lin(0x0b0d12),
    roughness: 0.06,
    metalness: 0.7,
    envMap: env,
    envMapIntensity: 1.6,
  });
  return SHARED;
}
const numTexCache = {};
let _heatTex = null;
// A soft round glow: hottest in the middle.
function heatTexture() {
  if (_heatTex) return _heatTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, '#ffffff');
  gr.addColorStop(0.5, '#9a9a9a');
  gr.addColorStop(1, '#161616');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  _heatTex = new THREE.CanvasTexture(c);
  return _heatTex;
}
/**
 * The start number on a round plate (cached per number and colours).
 * @param {number|string} num The start number.
 * @param {string} bg The plate's CSS colour.
 * @param {string} fg The number's CSS colour.
 * @return {!THREE.CanvasTexture} The texture (sRGB).
 */
function numberTexture(num, bg, fg) {
  const key = num + bg + fg;
  if (numTexCache[key]) return numTexCache[key];
  // 4x the layout size: crisp on the number plate in close-ups.
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.scale(4, 4);
  g.fillStyle = bg;
  g.beginPath();
  g.arc(64, 64, 62, 0, 7);
  g.fill();
  g.fillStyle = fg;
  g.font = 'italic 900 ' + (String(num).length > 1 ? 78 : 96) +
      'px "Arial Black", "Helvetica Neue", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(num), 60, 70);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 8;
  numTexCache[key] = t;
  return t;
}

// The APEX wordmark, drawn rather than typed so it looks the same on every
// machine: slanted block letters, an A without its bar, an E of three bars.
const wordTexCache = {};
function wordTexture(color) {
  if (wordTexCache[color]) return wordTexCache[color];
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  const H = 86;
  const W = 80;
  const gap = 30;
  const wt = 22;
  const yb = 107;
  const sk = 0.2;
  g.setTransform(1, 0, -sk, 1, sk * yb, 0);
  // Everything is cut square at base line and cap height.
  g.beginPath();
  g.rect(-60, yb - H, 700, H);
  g.clip();
  g.strokeStyle = color;
  g.lineWidth = wt;
  g.lineJoin = 'miter';
  g.miterLimit = 8;
  g.lineCap = 'butt';
  const L = (pts) => {
    g.beginPath();
    pts.forEach(
        (q, k) => (k ? g.lineTo(q[0], yb - q[1]) : g.moveTo(q[0], yb - q[1])));
    g.stroke();
  };
  let x = 40;
  // A
  L([[x + 6, -22], [x + W / 2, H + 9], [x + W - 6, -22]]);
  x += W + gap;
  // P
  const ym = H * 0.41;
  const r = (H - wt / 2 - ym) / 2;
  const cx = x + W - wt / 2 - r;
  L([[x + wt / 2, -10], [x + wt / 2, H + 10]]);
  g.beginPath();
  g.moveTo(x + wt / 2, yb - (H - wt / 2));
  g.lineTo(cx, yb - (H - wt / 2));
  g.arc(cx, yb - (ym + r), r, -Math.PI / 2, Math.PI / 2);
  g.lineTo(x + wt / 2, yb - ym);
  g.stroke();
  x += W + gap - 4;
  // E
  for (const [y, f] of [[wt / 2, 1], [H / 2, 0.78], [H - wt / 2, 1]]) {
    L([[x, y], [x + W * 0.9 * f, y]]);
  }
  x += W * 0.9 + gap;
  // X
  L([[x + 2, -16], [x + W - 2, H + 16]]);
  L([[x + 2, H + 16], [x + W - 2, -16]]);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 8;
  wordTexCache[color] = t;
  return t;
}
// What stands on the tank side panels: the start number on one side, the
// name on the other (3:1, dark on bare metal).
const panelTexCache = {};
function panelTexture(num) {
  const key = num == null ? 'word' : 'n' + num;
  if (panelTexCache[key]) return panelTexCache[key];
  // Sharper lettering on the side panel.
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d');
  g.scale(1024 / 384, 4);
  if (num == null) {
    g.drawImage(wordTexture('#101113').image, 16, 20, 352, 88);
  } else {
    g.fillStyle = '#101113';
    g.font =
        'italic 900 118px "Arial Black", "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(num), 186, 70);
  }
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 8;
  panelTexCache[key] = t;
  return t;
}
// One chain link, lying along +x from its pin (origin) to the next: two side
// plates, the roller and the rivet. `wide` = outer link.
const linkCache = {};
function linkGeometry(wide, pitch) {
  if (linkCache[wide]) return linkCache[wide];
  const gb = new GeoBuilder();
  const R = 0.0068;
  const c = 0.0032;
  const h = 0.0064;
  const zp = wide ? 0.0079 : 0.0061;
  const t = 0.0015;
  const sh = new THREE.Shape();
  [[-c, -h], [pitch * 0.5, -h * 0.74], [pitch + c, -h], [pitch + R, -h * 0.45],
   [pitch + R, h * 0.45], [pitch + c, h], [pitch * 0.5, h * 0.74], [-c, h],
   [-R, h * 0.45], [-R, -h * 0.45]]
      .forEach((q, k) => (k ? sh.lineTo(q[0], q[1]) : sh.moveTo(q[0], q[1])));
  const plate = new THREE.ExtrudeGeometry(
      sh, {depth: t, bevelEnabled: false, curveSegments: 1});
  const col = wide ? 0xa98432 : 0x74787f;
  for (const z of [-zp - t / 2, zp - t / 2]) {
    gb.add(plate, M(0, 0, z), col);
  }
  const rot = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  // Inner link: the roller, between the inner plates. Outer: rivet heads.
  if (!wide) {
    gb.add(
        new THREE.CylinderGeometry(0.0051, 0.0051, 0.0112, 8, 1, true), rot,
        0x8b8f96);
  } else {
    for (const x of [0, pitch]) {
      gb.add(
          new THREE.CylinderGeometry(0.0023, 0.0023, 0.0196, 6),
          M(x, 0, 0).multiply(rot), 0xb9bcc2);
    }
  }
  plate.dispose();
  return (linkCache[wide] = gb.build());
}
// A flexible hose: a tube through moving points, rebuilt in place.
function hoseMesh(mat, color, n, sides) {
  const cnt = (n + 1) * sides;
  const P = new Float32Array(cnt * 3);
  const Nn = new Float32Array(cnt * 3);
  const C = new Float32Array(cnt * 3);
  const I = [];
  const c = lin(color);
  for (let k = 0; k < cnt; k++) {
    C[k * 3] = c.r;
    C[k * 3 + 1] = c.g;
    C[k * 3 + 2] = c.b;
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j;
      const b = i * sides + (j + 1) % sides;
      const d = a + sides;
      const e = b + sides;
      I.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  geo.setIndex(I);
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.userData.hose = {n, sides, c: new Float32Array((n + 1) * 3)};
  return m;
}
// pts: array of Vector3 (>= 3), Catmull-Rom through all of them.
function hoseUpdate(mesh, pts, r) {
  const {n, sides, c} = mesh.userData.hose;
  const P = mesh.geometry.attributes.position.array;
  const Nn = mesh.geometry.attributes.normal.array;
  const m = pts.length - 1;
  for (let i = 0; i <= n; i++) {
    const u = i / n * m;
    const j = Math.min(m - 1, Math.floor(u));
    const t = u - j;
    const p0 = pts[Math.max(0, j - 1)];
    const p1 = pts[j];
    const p2 = pts[j + 1];
    const p3 = pts[Math.min(m, j + 2)];
    const t2 = t * t;
    const t3 = t2 * t;
    for (const [k, ax] of [[0, 'x'], [1, 'y'], [2, 'z']]) {
      c[i * 3 + k] = 0.5 *
          (2 * p1[ax] + (p2[ax] - p0[ax]) * t +
           (2 * p0[ax] - 5 * p1[ax] + 4 * p2[ax] - p3[ax]) * t2 +
           (3 * p1[ax] - p0[ax] - 3 * p2[ax] + p3[ax]) * t3);
    }
  }
  for (let i = 0; i <= n; i++) {
    const a = Math.max(0, i - 1) * 3;
    const b = Math.min(n, i + 1) * 3;
    let tx = c[b] - c[a];
    let ty = c[b + 1] - c[a + 1];
    let tz = c[b + 2] - c[a + 2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;
    // n = t x z
    let nx = ty;
    let ny = -tx;
    const nz = 0;
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl;
    ny /= nl;
    const bx = ty * nz - tz * ny;
    const by = tz * nx - tx * nz;
    const bz = tx * ny - ty * nx;
    for (let s2 = 0; s2 < sides; s2++) {
      const an = s2 / sides * Math.PI * 2;
      const cs = Math.cos(an);
      const sn = Math.sin(an);
      const o = (i * sides + s2) * 3;
      const vx = nx * cs + bx * sn;
      const vy = ny * cs + by * sn;
      const vz = nz * cs + bz * sn;
      Nn[o] = vx;
      Nn[o + 1] = vy;
      Nn[o + 2] = vz;
      P[o] = c[i * 3] + vx * r;
      P[o + 1] = c[i * 3 + 1] + vy * r;
      P[o + 2] = c[i * 3 + 2] + vz * r;
    }
  }
  mesh.geometry.attributes.position.needsUpdate = true;
  mesh.geometry.attributes.normal.needsUpdate = true;
}
// A strip of lettering laid onto a curved surface: every vertex is dropped
// onto the mesh along `dir` (mesh-local), then lifted a hair.
const _ray = new THREE.Raycaster();
function conformStrip(mesh, centre, right, up, w, h, nx, lift) {
  const nrm = new THREE.Vector3().crossVectors(right, up).normalize();
  const P = [];
  const U = [];
  const I = [];
  const hit = [];
  const o = new THREE.Vector3();
  const d = nrm.clone().negate();
  mesh.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
  const dw = d.clone().transformDirection(mesh.matrixWorld);
  for (let j = 0; j <= 2; j++) {
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      const v = j / 2;
      o.copy(centre)
          .addScaledVector(right, (u - 0.5) * w)
          .addScaledVector(up, (v - 0.5) * h);
      const base = o.clone();
      o.addScaledVector(nrm, 0.5);
      _ray.set(o.clone().applyMatrix4(mesh.matrixWorld), dw);
      hit.length = 0;
      mesh.raycast(_ray, hit);
      hit.sort((q, k) => q.distance - k.distance);
      const q = hit.length ? hit[0].point.clone().applyMatrix4(inv) : base;
      q.addScaledVector(nrm, lift);
      P.push(q.x, q.y, q.z);
      U.push(u, v);
    }
  }
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b2 = a + 1;
      const c2 = a + nx + 1;
      const d2 = c2 + 1;
      I.push(a, b2, c2, b2, d2, c2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.setIndex(I);
  geo.computeVertexNormals();
  return geo;
}
// Afterfire: a short tongue of flame out of the pipe when the engine pops. A
// thin shell of light that is brightest where you look through the middle of
// it and fades to nothing at its outline: no hard edge, no blobs. Blue-white
// at the mouth, orange, then a dull red tip.
let _flameGeo = null;
function flameGeometry() {
  if (_flameGeo) return _flameGeo;
  const pts = [];
  for (let k = 0; k <= 12; k++) {
    const t = k / 12;
    pts.push(new THREE.Vector2(
        Math.max(
            0.0005,
            (0.86 + 0.5 * t) * Math.pow(1 - t, 0.75) *
                (0.55 + 0.45 * Math.min(1, t * 9))),
        t));
  }
  return (_flameGeo = new THREE.LatheGeometry(pts, 16));
}
function flameMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uI: {value: 0},
      uLen: {value: 0.2},
      uRad: {value: 0.035},
      uT: {value: 0},
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
    vertexShader:
        `uniform float uLen; uniform float uRad; uniform float uT; varying vec3 vN; varying vec3 vV; varying float vS;
        void main(){ vS = position.y; float w = sin(position.y * 9.0 - uT * 55.0) * 0.07 * position.y;      // the tip licks about
          vec3 p = vec3(position.x * uRad + w * uRad * 3.0, position.y * uLen, position.z * uRad);
          vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * vec3(normal.x, normal.y * uRad / uLen, normal.z)); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader:
        `uniform float uI; varying vec3 vN; varying vec3 vV; varying float vS;
        void main(){ float f = abs(dot(normalize(vN), normalize(vV))), core = pow(f, 2.2);
          vec3 c = mix(vec3(0.5, 0.72, 1.5), vec3(1.5, 0.6, 0.13), smoothstep(0.02, 0.4, vS)); c = mix(c, vec3(0.85, 0.13, 0.02), smoothstep(0.45, 1.0, vS));
          float a = core * (1.0 - smoothstep(0.6, 1.0, vS)) * uI * 0.75;
          gl_FragColor = vec4(c * a, 1.0); }`,
  });
}

// Tyres that show how they have been used: fresh rubber is a dull grey, the
// band that has worked is clean and black, and where the tyre has been slid
// the rubber rolls up into a rough, lighter grain that cleans off again over
// the next corners.
const TYRE_FRAG = `
        float tyR = length(vTy.xy), tyU = clamp(vTy.z / uTy.y, -1.0, 1.0), tyM = smoothstep(uTy.x - 0.004, uTy.x + 0.008, tyR);
        vec4 tyW = texture2D(uWear, vec2(tyU * 0.4844 + 0.5, 0.5));
        // grain: fine torn ripples lying at a slant across the tread; seen from far off, or on a spinning wheel, they melt into a dull band
        vec2 tyP = vec2(atan(vTy.y, vTy.x) * uTy.x * 230.0 + vTy.z * 320.0, vTy.z * 760.0 - atan(vTy.y, vTy.x) * uTy.x * 60.0);
        float tyF = clamp(1.3 - max(fwidth(tyP.x), fwidth(tyP.y)) * 1.1, 0.0, 1.0) * (1.0 - uTy.z);
        float tyN = tyNoise(tyP) * 0.6 + tyNoise(tyP * 2.7 + 7.1) * 0.4;
        float tyUse = tyW.r * tyM, tyG = tyW.g * tyM * mix(0.5, 0.18 + 0.82 * smoothstep(0.3, 0.68, tyN), tyF);
        diffuseColor.rgb *= mix(1.5, 0.66, tyUse);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.05, 0.056), tyG * 0.8);`;
// After the rain the bikes are on rain tyres (looks only; the grip is the
// weather's): a cut tread like a racing wet. Long grooves start almost along
// the tyre beside the centre and sweep out to the shoulder, staggered left
// and right, plus a straight groove each side of the centre. A groove so far
// off that it is finer than a pixel melts into a slightly darker band; on a
// spinning wheel the swept grooves blur into it as well, the straight ones
// stay. Only built for a wet world: a dry one compiles the shader above
// unchanged.
const RAIN_FRAG = `
        float tyA = abs(tyU), tyX = (tyA - 0.17) / 0.76, tyT = clamp(tyX, 0.02, 1.0), tyAng = atan(vTy.y, vTy.x);
        float tyNg = floor(6.2832 * uTy.x / 0.06 + 0.5), tyPit = 6.2832 * uTy.x / tyNg;      // a whole number of grooves round the tyre
        float tyM1 = 0.13 * 0.5 / sqrt(tyT) / (0.76 * uTy.y), tyCs = inversesqrt(1.0 + tyM1 * tyM1);      // slope of the groove against the tread
        float tyPh = tyAng / 6.2832 * tyNg - 0.13 * sqrt(tyT) / tyPit + (tyU > 0.0 ? 0.5 : 0.0);
        float tyD1 = abs(fract(tyPh) - 0.5) * tyPit * tyCs, tyH1 = 0.0028 * smoothstep(0.0, 0.12, tyX) * (1.0 - smoothstep(0.86, 1.0, tyX));
        float tyF1 = max(fwidth(tyD1), 1e-5), tyO1 = smoothstep(0.6, 2.0, tyF1 / 0.0028);
        float tyG1 = mix(mix(clamp((tyH1 - tyD1) / tyF1 + 0.5, 0.0, 1.0), 2.0 * tyH1 / (tyPit * tyCs), tyO1), 2.0 * tyH1 / (tyPit * tyCs), uTy.z);
        float tyD2 = abs(tyA - 0.09) * uTy.y, tyF2 = max(fwidth(tyD2), 1e-5), tyO2 = smoothstep(0.6, 2.0, tyF2 / 0.002);
        float tyG2 = mix(clamp((0.002 - tyD2) / tyF2 + 0.5, 0.0, 1.0), 0.004 / (uTy.y * 0.4), tyO2);
        float tyRg = max(tyG1, tyG2) * tyM, tyRb = max(tyG1 * (1.0 - max(smoothstep(0.2, 0.6, tyF1 / 0.0028), uTy.z)), tyG2 * (1.0 - smoothstep(0.2, 0.6, tyF2 / 0.002))) * tyM;      // how much groove; the part sharp enough to cut a relief
        diffuseColor.rgb *= mix(1.0, 0.3, tyRg);`;
const RAIN_NORMAL = `
  { float tyHh = -tyRb * 0.0015; vec3 tySx = dFdx(-vViewPosition), tySy = dFdy(-vViewPosition), tyR1 = cross(tySy, normal), tyR2 = cross(normal, tySx);      // the grooves' edges catch the light (a bump, as three's perturbNormalArb)
    float tyDet = dot(tySx, tyR1) * (gl_FrontFacing ? 1.0 : -1.0); normal = normalize(abs(tyDet) * normal - sign(tyDet) * (dFdx(tyHh) * tyR1 + dFdy(tyHh) * tyR2)); }`;
// Gives a wheel's tyre meshes their own copy of base that shows wear (a
// 32-texel strip across the tread: r = use, g = grain), and rain grooves
// when rain. Rc: the radius where the tread begins, W: half the tread's
// width [m]. Returns the wear state that tyreWork updates.
function tyreSkin(wheel, base, Rc, W, rain) {
  const N = 32;
  const data = new Uint8Array(N * 4);
  const tex = new THREE.DataTexture(data, N, 1, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  const use = new Float32Array(N);
  const grain = new Float32Array(N);
  const mat = base.clone();
  const u = {uWear: {value: tex}, uTy: {value: new THREE.Vector3(Rc, W, 0)}};
  // Run in down the middle, untouched on the shoulders.
  for (let k = 0; k < N; k++) {
    const x = ((k + 0.5) / N - 0.5) / 0.4844;
    use[k] = 0.8 * (1 - smoothstep(0.34, 0.6, Math.abs(x)));
    data[k * 4] = use[k] * 255;
    data[k * 4 + 3] = 255;
  }
  tex.needsUpdate = true;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWear = u.uWear;
    sh.uniforms.uTy = u.uTy;
    sh.vertexShader = 'varying vec3 vTy;\n' +
        sh.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\n  vTy = position;');
    sh.fragmentShader =
        'uniform sampler2D uWear; uniform vec3 uTy; varying vec3 vTy;\nfloat tyHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat tyNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(tyHash(i), tyHash(i + vec2(1.0, 0.0)), f.x), mix(tyHash(i + vec2(0.0, 1.0)), tyHash(i + vec2(1.0, 1.0)), f.x), f.y); }\n' +
        sh.fragmentShader
            .replace(
                '#include <color_fragment>',
                '#include <color_fragment>' + TYRE_FRAG +
                    (rain ? RAIN_FRAG : ''))
            .replace(
                '#include <roughnessmap_fragment>',
                '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor * mix(1.0, 0.82, tyUse), 1.0, tyG);'
                    // Wet rubber has a little sheen; the grooves stay dull.
                    +
                    (rain ?
                         '\n  roughnessFactor = mix(roughnessFactor * 0.8, 0.95, tyRg);' :
                         ''))
            .replace(
                '#include <normal_fragment_maps>',
                '#include <normal_fragment_maps>' + (rain ? RAIN_NORMAL : ''));
  };
  mat.customProgramCacheKey = () => rain ? 'apexTyreRain' : 'apexTyre';
  mat.extensions = {derivatives: true};
  for (const c of wheel.children) {
    if (c.isMesh && c.material === base) c.material = mat;
  }
  return {N, data, tex, use, grain, mat, u, acc: 0};
}
// Wears the tyre from tyreSkin. uc: where across the tread the tyre stands
// on the road (-1..1); ds: metres rolled; slide: how much it slides (grain
// builds above 0.05, else cleans off). Uploads every 2.5 m rolled.
function tyreWork(Wr, uc, ds, slide) {
  const N = Wr.N;
  const x = (uc * 0.4844 + 0.5) * N - 0.5;
  const k0 = Math.max(0, Math.floor(x - 5));
  const k1 = Math.min(N - 1, Math.ceil(x + 5));
  const sc = 1 - Math.exp(-ds / 90);
  for (let k = k0; k <= k1; k++) {
    const d = (k - x) / 2.1;
    const w = Math.exp(-d * d);
    Wr.use[k] += (1 - Wr.use[k]) * sc * w;
    Wr.grain[k] = clamp(
        Wr.grain[k] +
            (slide > 0.05 ? (1 - Wr.grain[k]) * slide * ds / 16 :
                            -Wr.grain[k] * ds / 240) *
                w,
        0, 1);
  }
  Wr.acc += ds;
  if (Wr.acc < 2.5) return;
  Wr.acc = 0;
  for (let k = 0; k < N; k++) {
    Wr.data[k * 4] = Wr.use[k] * 255;
    Wr.data[k * 4 + 1] = Wr.grain[k] * 255;
  }
  Wr.tex.needsUpdate = true;
}

// ------------------------------------------------------------------ wheel
const TYRE = 0x15171a;
const RIMS = {
  corsa: 0x1b1d21,
  strada: 0xc9a227,
  duetto: 0xd8d8d6,
};
// A wheel in wheel space (axle along Z): tyre, rim, 5 twin spokes, hub, brake
// discs, and the sprocket on the rear. R: outer radius, halfW: half the
// tyre's width [m].
function wheelGeometry(R, halfW, rimColor, isRear) {
  const gb = new GeoBuilder();
  // Tyre: lathe around Y, then laid on its side (axle along Z).
  const prof = [];
  const tr = halfW * 1.08;
  const k = 14;
  for (let i = 0; i <= k; i++) {
    const a = lerp(-2.1, 2.1, i / k);
    prof.push(new THREE.Vector2(
        R - tr * 0.86 + Math.cos(a) * tr * 0.86, Math.sin(a) * halfW));
  }
  const lay = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  gb.add(new THREE.LatheGeometry(prof, 40), lay, TYRE);
  const rr = R - tr * 1.28;
  const rim = [
    new THREE.Vector2(rr + 0.012, -halfW * 0.8),
    new THREE.Vector2(rr - 0.012, -halfW * 0.55),
    new THREE.Vector2(rr - 0.02, 0),
    new THREE.Vector2(rr - 0.012, halfW * 0.55),
    new THREE.Vector2(rr + 0.012, halfW * 0.8),
  ];
  gb.add(new THREE.LatheGeometry(rim, 40), lay, rimColor);
  // 5 twin spokes + hub.
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    for (const off of [-0.16, 0.16]) {
      const a0 = a + off * 0.4;
      const a1 = a + off;
      gb.add(
          tubeBetween(
              V3(Math.cos(a0) * 0.05, Math.sin(a0) * 0.05, 0),
              V3(Math.cos(a1) * (rr - 0.012), Math.sin(a1) * (rr - 0.012), 0),
              0.016, 0.012, 6),
          null, rimColor);
    }
  }
  gb.add(
      new THREE.CylinderGeometry(0.062, 0.062, halfW * 1.5, 16), lay, rimColor);
  // Brake discs.
  const disc = new THREE.RingGeometry(R * 0.36, R * 0.62, 28, 1);
  if (isRear) {
    gb.add(disc, M(0, 0, halfW * 0.72, 0, 0, 0, 0.74), 0x8f949a);
  } else {
    gb.add(disc, M(0, 0, halfW + 0.022), 0x9a9fa5);
    gb.add(disc, M(0, 0, -halfW - 0.022, 0, Math.PI, 0), 0x9a9fa5);
  }
  // Sprocket.
  if (isRear) {
    gb.add(
        new THREE.CylinderGeometry(0.105, 0.105, 0.012, 24),
        M(0, 0, -halfW * 0.8, Math.PI / 2, 0, 0), 0x2b2d31);
  }
  return gb.build();
}

// ---------------------------------------------------------------- bike
// Bikes modelled with working suspension: everything the rig has to know
// about each model. All positions are the model's own, in metres
// (tools/blender_duetto.py, tools/blender_supermoto.py).
//   head/rake: a point on the steering axis and its angle [degrees].
//   PIV: swingarm pivot. S0/S1: shock eyes on frame and swingarm.
//   SPR: gearbox sprocket.
//   travel: how much further than the Duetto it dives and squats
//     (long-travel suspension). forkMax: the most the fork may close up.
//   linkage: the shock is worked through a linkage: a rocker turning on the
//     frame (F0) that carries the shock's lower eye (S1), and dog bones
//     from the rocker (R2) to the swingarm (R0). Both are parts of their
//     own and the four-bar is solved every frame.
//   linkRange: the swingarm angles [rad] the four-bar is solved for
//     (default -0.24 .. 0.11; a long-travel bike needs more).
//   link: the share of the wheel's travel the shock's eye moves if the
//     linkage parts are missing (0: the eye sits on the swingarm itself).
//   chain: [gearbox sprocket radius, wheel sprocket radius, z, links].
//   hose: front brake line, top to caliper; hoseSides: the sides with one.
//   tyre: half axes of the tyres' cross-sections (rear a/b, front a/b).
//   plate: number on the front plate [x, y, size].
//   side: number on the side panels.
//   ex: where the pipe ends, which way it points, how wide it is.
//   bar: the grips [x, y, z].
//   grip: the middle of the right grip and the way its tube points
//     [x, y, z, ax, ay, az].
//   lever: where the lever passes under index and middle finger, seen from
//     the grip's axis [ahead, up].
//   leverPiv: the right lever's pivot bolt and the way it points
//     [x, y, z, ax, ay, az]. The hand levers are assemblies of their own
//     (leverR / leverL) and swing about it. leverMax: how far [rad].
//   fit: where the rider sits (hips, shoulders upright and tucked, boots)
//     and, optionally, how he rides: style 'motard' = he stays upright on
//     top of the bike and pushes it down into the corner, elbows up,
//     inside leg out in front. No bike uses it at present: the
//     supermoto's rider hangs off like the others, knee and elbow down.
//   fit.leanVis: the furthest the bike is ever drawn leaned over [rad]
//     (its bars and guards stay clear of the road).
//   fit.pov / fit.chest: where the helmet and chest cameras sit and how
//     far they look down, when the usual place would leave the bars out of
//     shot (chest[3]: how much of the body's sideways movement the chest
//     camera follows, default 0.6).
//   fit.chestLegs false: thighs, knees and upper arms are left out of the
//     chest camera's picture (on a sport bike they sit right beside it).
//   povMove (on the model): how far the helmet camera's eye point goes
//     with the rider [sideways at full hang-off, down and forward at full
//     tuck]; without it the eye stays on the centre line. Every bike has
//     it; on the upright two (Duetto, Motard) it goes less far forward,
//     the bars being high and close.
//   ico: a second display of the model's own, a trip computer that shows
//     the speed [x, y, lean from upright in degrees, width].
//   steerMax: the furthest the bars are drawn turned [rad] while riding.
//   steerStop: the bars go no further than steerMax in a crash or a
//     tank-slapper either (the clip-ons would pass into the cowl).
//   coat: the G_ paint is clear-coated.
//   gripFollow: the hands stay on the grips as the bars turn.
const SPRUNG = {
  duetto: {
    grip: [0.3047, 1.0561, 0.3265, -0.2698, 0.0156, 0.9628],
    lever: [0.052, -0.020],
    leverPiv: [0.3884, 1.0664, 0.2478, -0.0633, 0.9878, -0.1422],
    wb: 1.42,
    Rr: 0.325,
    Rf: 0.315,
    rake: 24,
    head: [0.398, 0.932],
    PIV: [-0.15, 0.43],
    S0: [-0.20, 0.716],
    S1: [-0.325, 0.458],
    SPR: [-0.075, 0.445],
    chain: [0.0385, 0.1095, -0.118, 108],
    hose: [
      [0.53485, 0.77615, 0.014],
      [0.54931, 0.72509, 0.058],
      [0.53069, 0.62923, 0.084],
      [0.58663, 0.4790, 0.092],
      [0.54505, 0.35613, 0.09],
    ],
    hoseSides: [-1, 1],
    tyre: {ar: 0.0525, br: 0.1034, af: 0.0475, bf: 0.061},
    plate: [0.5395, 0.8957, 0.2],
    heat: true,
    gripFollow: true,
    povMove: [0.2, 0.1, 0.1],
    ex: [[-0.795, 0.532, 0.232], [-0.866, 0.483, 0.129], 0.036],
  },
  supermoto: {
    wb: 1.47,
    Rr: 0.315,
    Rf: 0.30,
    rake: 26.5,
    head: [0.387, 0.953],
    PIV: [-0.145, 0.445],
    S0: [-0.05, 0.795],
    S1: [-0.165, 0.375],
    SPR: [-0.055, 0.425],
    chain: [0.0365, 0.121, -0.097, 114],
    hose: [
      [0.5206, 0.8468, 0.055],
      [0.5477, 0.7206, 0.06],
      [0.5386, 0.6044, 0.084],
      [0.5993, 0.4558, 0.092],
      [0.5588, 0.3712, 0.09],
    ],
    hoseSides: [-1],
    travel: 1.6,
    forkMax: 0.17,
    link: 0.36,
    gripFollow: true,
    povMove: [0.2, 0.1, 0.1],
    linkage: {F0: [-0.09, 0.31], R0: [-0.34, 0.36], R2: [-0.144, 0.265]},
    tyre: {ar: 0.040, br: 0.0885, af: 0.0365, bf: 0.0632},
    plate: [0.5026, 0.9993, 0.125],
    side: [-0.275, 0.818, 0.1295, 0.082],
    ex: [[-0.757, 0.8175, 0.188], [-0.886, 0.464, 0.022], 0.0215],
    bar: [0.286, 1.174, 0.367],
    grip: [0.2853, 1.1939, 0.367, -0.1582, 0.01, 0.9874],
    lever: [0.050, -0.013],
    leverPiv: [0.3553, 1.2086, 0.2776, -0.1689, 0.9661, -0.1954],
    fit: {
      hip: [-0.15, 0.985],
      sh: [0.045, 1.467, 0.185, 1.385],
      foot: [-0.20, 0.40, 0.172],
      leanVis: 1.14,
      pov: [-0.15, 1.66, 0.36],
      chest: [0.125, 0.55, 0.42],
    },
  },
  // The rally bike (tools/blender_dakar.py): 21/18-inch wire wheels on
  // knobbly tyres, a disc each end, the shock worked through a rising-rate
  // linkage (its points found by a search,
  // tools/dakar_suspension_check.py). A big display on the tower as its
  // dash (dash: centre, lean from upright in degrees, scale of the
  // picture) and a trip computer under it showing the speed (ico). The
  // helmet camera goes with the rider (povMove), the chest camera follows
  // the body all the way (fit.chest[3]). The number sits on the white
  // fields of the side skin; a clear wrap-around screen. Every point
  // measured on the finished model (blender/renders/rally_export.json).
  rally: {
    wb: 1.535,
    Rr: 0.347,
    Rf: 0.355,
    rake: 27.0,
    head: [0.4528, 0.9242],
    PIV: [-0.2027, 0.5446],
    S0: [-0.1438, 0.8259],
    S1: [-0.3167, 0.43],
    SPR: [-0.1227, 0.5446],
    chain: [0.0335, 0.1264, -0.086, 114],
    hose: [
      [0.5079, 0.9747, 0.056],
      [0.5413, 0.843, 0.06],
      [0.5462, 0.6968, 0.084],
      [0.6229, 0.5198, 0.09],
      [0.6145, 0.4168, 0.074],
    ],
    hoseSides: [-1],
    travel: 2.2,
    forkMax: 0.27,
    link: 0.4,
    linkRange: [-0.52, 0.15],
    linkage:
        {F0: [-0.2136, 0.4646], R0: [-0.3529, 0.3904], R2: [-0.2092, 0.3996]},
    tyre: {ar: 0.0592, br: 0.071, af: 0.0441, bf: 0.047},
    clear: true,
    gripFollow: true,
    steerMax: 0.5,
    ex: [[-1.0127, 0.7596, 0.21], [-0.8757, 0.4825, 0.0179], 0.021],
    heat: {
      f: [0.112, 0.15, 0.062],
      r: [0.088, 0.12, 0.068],
      glow: [[[-0.9931, 0.7488, 0.2096], [-0.8757, 0.4825, 0.0179], 0.02]],
    },
    bar: [0.2721, 1.3358, 0.374],
    grip: [0.2721, 1.3358, 0.374, -0.1619, 0.012, 0.9867],
    lever: [0.05, -0.013],
    leverPiv: [0.3433, 1.3494, 0.2833, -0.1624, 0.9625, -0.2173],
    dash: [0.4662, 1.4331, 65.0, 1.2],
    ico: [0.4073, 1.3089, 60.0, 0.084],
    povMove: [0.18, 0.06, 0.08],
    side: [-0.4227, 0.8746, 0.143, 0.085, 0],
    fit: {
      hip: [-0.2127, 1.0496],
      sh: [-0.02, 1.54, 0.12, 1.46],
      foot: [-0.1807, 0.4866, 0.196],
      leanVis: 1.05,
      pov: [-0.2127, 1.7396, 0.36],
      chest: [0.125, 0.55, 0.42, 1.0],
    },
  },
  // The superbike (tools/blender_rr.py): a four-cylinder on a bought-in
  // base model, restyled: own side panels and nose, black, brushed
  // aluminium and neon. Gold outer fork tubes, chrome inner tubes, the
  // shock straight on the swingarm (no linkage parts: link pushes its lower
  // eye), the dash its own (the live display lies on its glass). Every
  // point measured on the model (blender/renders/rr_export.json).
  rr: {
    wb: 1.44,
    Rr: 0.3174,
    Rf: 0.2978,
    rake: 24,
    head: [0.4522, 0.8249],
    PIV: [-0.1318, 0.3993],
    S0: [-0.1813, 0.6501],
    S1: [-0.2097, 0.3707],
    SPR: [-0.0338, 0.4141],
    chain: [0.0445, 0.1034, -0.0982, 114],
    forkMax: 0.12,
    link: 0.4,
    hose: [
      [0.5899, 0.6835, 0.0533],
      [0.6489, 0.5553, 0.1087],
      [0.6619, 0.4809, 0.1422],
      [0.6186, 0.41, 0.1321],
      [0.5493, 0.3332, 0.1057],
    ],
    hoseSides: [-1, 1],
    tyre: {ar: 0.0517, br: 0.0949, af: 0.0419, bf: 0.0664},
    clear: true,
    ex: [[-0.8219, 0.6376, 0.2006], [-0.8449, 0.535, 0.0003], 0.0239],
    heat: {
      f: [0.1193, 0.1543, 0.0755],
      r: [0.0839, 0.1109, 0.098],
      glow: [[[-0.805, 0.6269, 0.2006], [-0.8449, 0.535, 0.0003], 0.0215]],
    },
    bar: [0.419, 0.8762, 0.2548],
    grip: [0.419, 0.8762, 0.2548, -0.4475, -0.3849, 0.8072],
    lever: [0.0709, -0.0259],
    leverPiv: [0.5153, 0.8792, 0.1947, -0.3109, -0.7834, -0.5382],
    dash: [0.6352, 0.9242, 51.2, 0.703],
    povMove: [0.2, 0.13, 0.2],
    steerMax: 0.4,
    gripFollow: true,
    fit: {
      hip: [-0.27, 0.8603],
      sh: [0.16, 1.15, 0.25, 1.06],
      foot: [-0.3292, 0.4464, 0.205],
      pov: [-0.06, 1.36, 0.36],
      chest: [-0.03, 0.47, 0.36],
      chestLegs: false,
    },
  },
  // The two sport bikes (tools/blender_sport.py): faired, clip-ons, a clear
  // screen, a dash of their own (dash: centre of its glass and how far it
  // leans back from upright, in degrees), two megaphones on the V4 (ex:
  // under the tail, ex2: low on the right).
  //   clear: the screen is clear glass.
  //   heat: where the brake discs' friction rings are (f / r: inner radius,
  //     outer radius, z) and where the glow sits in each pipe
  //     ([place, direction, radius]).
  //   side: number on the tail's flanks [x, y, z, size, tilt].
  stradav4: {
    wb: 1.45,
    Rr: 0.325,
    Rf: 0.30,
    rake: 24,
    head: [0.4495, 0.8451],
    PIV: [-0.135, 0.43],
    S0: [-0.18, 0.665],
    S1: [-0.243, 0.325],
    SPR: [-0.05, 0.435],
    chain: [0.0407, 0.1037, -0.126, 112],
    hose: [
      [0.5811, 0.746, 0.02],
      [0.5816, 0.6959, 0.07],
      [0.5619, 0.5558, 0.093],
      [0.5888, 0.4583, 0.099],
      [0.5434, 0.3127, 0.085],
    ],
    hoseSides: [-1, 1],
    forkMax: 0.12,
    link: 0.4,
    linkage: {F0: [-0.165, 0.3], R0: [-0.36, 0.338], R2: [-0.22, 0.255]},
    tyre: {ar: 0.0546, br: 0.1, af: 0.042, bf: 0.06},
    clear: true,
    ex: [[-0.6409, 0.7992, 0], [-0.9871, 0.1601, 0], 0.031],
    ex2: [[-0.3622, 0.2678, 0.1142], [-0.9751, 0.2065, 0.0803], 0.033],
    heat: {
      f: [0.119, 0.154, 0.069],
      r: [0.0844, 0.1093, 0.118],
      glow: [
        [[-0.6093, 0.7941, 0], [-0.9871, 0.1601, 0], 0.03],
        [[-0.331, 0.2612, 0.1117], [-0.9751, 0.2065, 0.0803], 0.031],
      ],
    },
    bar: [0.3977, 0.8831, 0.2778],
    grip: [0.3979, 0.8832, 0.2774, -0.4252, -0.3042, 0.8524],
    lever: [0.066, 0.009],
    leverPiv: [0.4881, 0.9422, 0.2173, -0.4067, 0.9135, 0],
    dash: [0.52, 0.985, 52],
    povMove: [0.2, 0.13, 0.2],
    steerMax: 0.4,
    gripFollow: true,
    side: [-0.44, 0.852, 0.125, 0.07, -0.43],
    fit: {
      hip: [-0.25, 0.87],
      sh: [0.17, 1.16, 0.26, 1.07],
      foot: [-0.225, 0.475, 0.215],
      pov: [-0.04, 1.37, 0.36],
      chest: [-0.03, 0.47, 0.36],
      chestLegs: false,
    },
  },
  // The two-stroke GP racer (tools/blender_fumo.py): the Corsa's chassis
  // under the bodywork, rims and exhaust of a CC BY 4.0 NSR 500 model
  // (CREDITS.md).
  //   exits: its four pipe ends (two silencers stacked on the right, two
  //     out of the tail's end); smoke, heat glow and afterfire at each.
  //   plateFixed: the number board is part of the fairing, which does not
  //     steer (plate[3]: how far it leans back from upright, in degrees).
  //   damper: the steering damper's frame eye (a bracket on the head
  //     stock's front), its top-yoke eye (under the yoke's front, straight
  //     ahead), the housing's length and radius. Drawn between the eyes
  //     across the front of the steering head, it strokes as the bars turn.
  //   Clip-ons right under the top yoke, swept back (bar, grip, leverPiv
  //   from the export), so a small lock: steerMax 0.25, and steerStop: no
  //   further in a crash or a tank-slapper either, before the levers meet
  //   the cowl's inside.
  fumo: {
    wb: 1.38,
    Rr: 0.317,
    Rf: 0.3,
    rake: 24,
    head: [0.4145, 0.8451],
    PIV: [-0.1, 0.43],
    S0: [-0.145, 0.665],
    S1: [-0.208, 0.325],
    SPR: [-0.0287, 0.435],
    chain: [0.0407, 0.1037, -0.122, 110],
    hose: [
      [0.5461, 0.746, 0.02],
      [0.5466, 0.6959, 0.07],
      [0.5269, 0.5558, 0.093],
      [0.5538, 0.4583, 0.099],
      [0.5084, 0.3127, 0.085],
    ],
    hoseSides: [-1, 1],
    forkMax: 0.12,
    link: 0.4,
    linkage: {F0: [-0.13, 0.3], R0: [-0.325, 0.338], R2: [-0.185, 0.255]},
    tyre: {ar: 0.0505, br: 0.096, af: 0.042, bf: 0.06},
    clear: true,
    ex: [[-0.9448, 0.6071, 0.206], [-0.996, 0.088, 0.0167], 0.009],
    ex2: [[-0.9613, 0.9142, -0.0419], [-1.0, 0.0, -0.0], 0.031],
    exits: [
      [[-0.9448, 0.6071, 0.206], [-0.996, 0.088, 0.0167], 0.009],
      [[-0.922, 0.6822, 0.2196], [-0.8698, 0.4904, 0.0543], 0.009],
      [[-0.9613, 0.9142, -0.0419], [-1.0, 0.0, -0.0], 0.031],
      [[-0.9613, 0.9142, 0.0409], [-1.0, 0.0, -0.0], 0.031],
    ],
    heat: {
      f: [0.119, 0.154, 0.069],
      r: [0.0844, 0.1093, 0.114],
      glow: [
        [[-0.9448, 0.6071, 0.206], [-0.996, 0.088, 0.0167], 0.009],
        [[-0.922, 0.6822, 0.2196], [-0.8698, 0.4904, 0.0543], 0.009],
        [[-0.9613, 0.9142, -0.0419], [-1.0, 0.0, -0.0], 0.031],
        [[-0.9613, 0.9142, 0.0409], [-1.0, 0.0, -0.0], 0.031],
      ],
    },
    bar: [0.3526, 0.814, 0.2595],
    grip: [0.3526, 0.814, 0.2595, -0.5884, -0.3768, 0.7154],
    lever: [0.066, 0.009],
    leverPiv: [0.453, 0.8776, 0.2245, -0.4067, 0.9135, 0],
    dash: [0.5135, 0.9211, 52],
    povMove: [0.2, 0.13, 0.2],
    steerMax: 0.25,
    steerStop: true,
    gripFollow: true,
    // plate and side measured on the finished shells by ray casts (the
    // board's face at y 0.79 leans back 25 degrees, the tail's flank at
    // x -0.76 faces 26.6 degrees up), not the export's first guesses
    plate: [0.749, 0.79, 0.12, 25],
    plateFixed: true,
    side: [-0.76, 0.90, 0.144, 0.12, -0.465],
    // a 58 mm housing: the eyes are 74-111 mm apart over the lock, so it
    // stays rigid and the rod strokes
    damper: [[0.4747, 0.8697, 0.035], [0.4622, 0.8904, -0.055], 0.058, 0.012],
    fit: {
      hip: [-0.215, 0.87],
      sh: [0.156, 1.16, 0.246, 1.07],
      foot: [-0.19, 0.475, 0.215],
      pov: [-0.075, 1.37, 0.36],
      chest: [-0.03, 0.47, 0.36],
      chestLegs: false,
    },
  },
  // The winged prototype (tools/blender_gp.py): the Strada V4's chassis,
  // fork, swingarm and engine (its rig, as SPRUNG.stradav4) under the
  // shells of a MotoGP model in our own white and green.
  //   exits: two pipes, one up through the tail's channel (ex), one low on
  //     the right beside the swingarm (ex2); open bores with the glow 5 cm
  //     inside (heat.glow).
  //   Clip-ons right under the top clamp (bar, grip, leverPiv its own), so
  //   a small lock: steerMax 0.22, and steerStop: the bars go no further in
  //   a crash or a tank-slapper either (they would pass into the cowl).
  //   coat: its G_ paint clear-coated.
  // Every point measured on the finished model
  // (blender/renders/gp_export.json); side measured on the shells by a ray
  // cast.
  gp: {
    wb: 1.45,
    Rr: 0.325,
    Rf: 0.3,
    rake: 24,
    head: [0.4495, 0.8451],
    PIV: [-0.135, 0.43],
    S0: [-0.18, 0.665],
    S1: [-0.243, 0.325],
    SPR: [-0.05, 0.435],
    chain: [0.0407, 0.1037, -0.126, 112],
    hose: [
      [0.5811, 0.746, 0.02],
      [0.5816, 0.6959, 0.07],
      [0.5619, 0.5558, 0.093],
      [0.5888, 0.4583, 0.099],
      [0.5434, 0.3127, 0.085],
    ],
    hoseSides: [-1, 1],
    forkMax: 0.12,
    link: 0.4,
    linkage: {F0: [-0.165, 0.3], R0: [-0.36, 0.338], R2: [-0.22, 0.255]},
    tyre: {ar: 0.0546, br: 0.1, af: 0.042, bf: 0.06},
    clear: true,
    coat: true,
    ex: [[-0.9142, 0.848, 0.1501], [-0.9396, 0.342, 0.0118], 0.0215],
    ex2: [[-0.4221, 0.3605, 0.223], [-0.8881, 0.4421, 0.1263], 0.022],
    exits: [
      [[-0.9142, 0.848, 0.1501], [-0.9396, 0.342, 0.0118], 0.0215],
      [[-0.4221, 0.3605, 0.223], [-0.8881, 0.4421, 0.1263], 0.022],
    ],
    heat: {
      f: [0.119, 0.154, 0.069],
      r: [0.0844, 0.1093, 0.118],
      glow: [
        [[-0.8673, 0.8309, 0.1495], [-0.9396, 0.342, 0.0118], 0.0215],
        [[-0.3777, 0.3384, 0.2167], [-0.8881, 0.4421, 0.1263], 0.022],
      ],
    },
    bar: [0.3789, 0.8747, 0.269],
    grip: [0.3789, 0.8747, 0.269, -0.5167, -0.3449, 0.7837],
    lever: [0.066, 0.009],
    leverPiv: [0.4753, 0.9365, 0.2219, -0.4067, 0.9135, 0],
    dash: [0.52, 0.985, 52],
    // side by ray casts: the export's x -0.66 lay on the vent's crease; the
    // rear flank at x -0.86 is flat and upright, z 0.107 both sides
    povMove: [0.2, 0.13, 0.2],
    steerMax: 0.22,
    steerStop: true,
    gripFollow: true,
    side: [-0.86, 0.93, 0.112, 0.07, 0],
    // fit.foot: the export's footpeg; the rest the Strada's
    fit: {
      hip: [-0.25, 0.87],
      sh: [0.17, 1.16, 0.26, 1.07],
      foot: [-0.215, 0.455, 0.233],
      pov: [-0.04, 1.37, 0.36],
      chest: [-0.03, 0.47, 0.36],
      chestLegs: false,
    },
  },
  // The adventure bike (tools/blender_terra.py): a restyled bought-in model
  // (CC BY 4.0, CREDITS.md), every point measured on it
  // (blender/renders/terra_export.json).
  //   Its Telelever front is drawn as a plain telescopic fork (the sliders
  //   run on the upper tubes, whose line is the steering axis; forkMax
  //   0.10: the tyre clears the radiator liners).
  //   tele: the A-arm, an assembly of its own, turns about its pivot on the
  //     engine [x, y] so that its front end follows the ball joint on the
  //     sliders' bridge [x, y].
  //   Shaft drive: no chain (chain null); the shock acts on the Paralever
  //   directly (link 0). hose null: the model's own lines stay as they are.
  //   exits: the slip-on's two big outlets, one above the other: open
  //     bores, the mouths of the inner pipes; the heat glows 4.5 cm inside.
  //   No number on it (its rear plate stays blank, no side).
  //   clear 'smoke': its screen a lightly smoked clear (shared smoke /
  //     smokeRim).
  //   bar / grip: the rubber grip's middle and axis, lever 6.5 cm ahead of
  //     it. Not measured on the brake lever: the hands then held the lever
  //     and reached through the bar and the hand guards.
  terra: {
    wb: 1.5165,
    Rr: 0.3286,
    Rf: 0.322,
    rake: 22.96,
    head: [0.4313, 1.1],
    PIV: [-0.1566, 0.4578],
    S0: [-0.2967, 0.6244],
    S1: [-0.3666, 0.4009],
    SPR: [-0.1566, 0.4578],
    chain: null,
    hose: null,
    tele: [[0.3704, 0.6565], [0.5849, 0.6739]],
    travel: 1.5,
    forkMax: 0.1,
    link: 0,
    tyre: {ar: 0.0516, br: 0.0829, af: 0.0361, bf: 0.0734},
    clear: 'smoke',
    ex: [[-0.8857, 0.7676, 0.16], [-0.8241, 0.5664, 0.0], 0.0134],
    exits: [
      [[-0.8857, 0.7676, 0.16], [-0.8241, 0.5664, 0.0], 0.0134],
      [[-0.9146, 0.7256, 0.16], [-0.8241, 0.5664, 0.0], 0.0134],
    ],
    heat: {
      f: [0.112, 0.1474, 0.0629],
      r: [0.085, 0.1171, -0.0627],
      glow: [
        [[-0.8486, 0.7421, 0.16], [-0.8241, 0.5664, 0.0], 0.012],
        [[-0.8775, 0.7001, 0.16], [-0.8241, 0.5664, 0.0], 0.012],
      ],
    },
    bar: [0.2399, 1.1528, 0.376],
    grip: [0.2399, 1.1528, 0.376, -0.4591, -0.0558, 0.8866],
    lever: [0.065, 0.006],
    dash: [0.5214, 1.1703, 38.2, 0.813],
    povMove: [0.18, 0.06, 0.08],
    steerMax: 0.4,
    gripFollow: true,
    // dashFit: the live display laid into the TFT's glass instead of a flat
    // card in front of it (measured in the game on the glass's triangles,
    // in the units of the 0.17 m display before its scale). The glass
    // leans back 13.3 deg further than dash[2] and lies 0.9 cm behind its
    // centre, so the picture sits 1.5 mm in front of it. box/r: a rounded
    // screen inside the glass's outline (a dark band of glass stays round
    // it, as on the real TFT). look 'tft': its own layout (game.js
    // drawTftDash).
    dashFit: {
      tilt: 13.3,
      z: -0.0075,
      box: [-0.082, -0.041, 0.075, 0.017],
      r: 0.011,
      look: 'tft',
    },
    fit: {
      hip: [-0.27, 0.9552],
      sh: [-0.08, 1.4452, 0.06, 1.3652],
      foot: [-0.2332, 0.419, 0.215],
      leanVis: 0.84,
      pov: [-0.27, 1.6452, 0.36],
      chest: [0.125, 0.55, 0.42],
    },
  },
  corsa600: {
    wb: 1.38,
    Rr: 0.317,
    Rf: 0.30,
    rake: 24,
    head: [0.4145, 0.8451],
    PIV: [-0.1, 0.43],
    S0: [-0.145, 0.665],
    S1: [-0.208, 0.325],
    SPR: [-0.0287, 0.435],
    chain: [0.0407, 0.1037, -0.122, 110],
    hose: [
      [0.5461, 0.746, 0.02],
      [0.5466, 0.6959, 0.07],
      [0.5269, 0.5558, 0.093],
      [0.5538, 0.4583, 0.099],
      [0.5084, 0.3127, 0.085],
    ],
    hoseSides: [-1, 1],
    forkMax: 0.12,
    link: 0.4,
    linkage: {F0: [-0.13, 0.3], R0: [-0.325, 0.338], R2: [-0.185, 0.255]},
    tyre: {ar: 0.0505, br: 0.096, af: 0.042, bf: 0.06},
    clear: true,
    ex: [[-0.3272, 0.2678, 0.1142], [-0.9751, 0.2065, 0.0803], 0.031],
    heat: {
      f: [0.119, 0.154, 0.069],
      r: [0.0844, 0.1093, 0.114],
      glow: [[[-0.296, 0.2612, 0.1117], [-0.9751, 0.2065, 0.0803], 0.03]],
    },
    bar: [0.3627, 0.8831, 0.2778],
    grip: [0.3629, 0.8832, 0.2774, -0.4252, -0.3042, 0.8524],
    lever: [0.066, 0.009],
    leverPiv: [0.4531, 0.9422, 0.2173, -0.4067, 0.9135, 0],
    dash: [0.485, 0.985, 52],
    povMove: [0.2, 0.13, 0.2],
    steerMax: 0.4,
    gripFollow: true,
    side: [-0.405, 0.852, 0.125, 0.07, -0.43],
    fit: {
      hip: [-0.215, 0.87],
      sh: [0.156, 1.16, 0.246, 1.07],
      foot: [-0.19, 0.475, 0.215],
      pov: [-0.075, 1.37, 0.36],
      chest: [-0.03, 0.47, 0.36],
      chestLegs: false,
    },
  },
};
/**
 * Builds the visual model of one bike with its rider (no physics): a group
 * tree (root, lean, pitch, body, sprung body, steering), the Blender model
 * with working suspension where there is one (SPRUNG), else the procedural
 * bike, and the parts the game animates (heat, flames, tyre wear, hand
 * levers, steering damper).
 * @param {!Object} spec The bike's spec (an AX.BIKES entry: id, style,
 *     wheelbase, livery, ...).
 * @param {!Object} rider The rider (an AX.RIDERS entry: num, colours
 *     c1..c3).
 * @param {?Object=} opts Options: env (environment map), pattern (paint
 *     pattern, default rider.num % 4), rain (rain tyres), batch (false: a
 *     stand-alone rider, e.g. a ghost or the garage).
 * @return {!Object} The bike's visual: its root group, parts and helpers
 *     (rearContact, exhaustAt, ...), for syncBike and disposeBike.
 */
function buildBike(spec, rider, opts) {
  opts = opts || {};
  const env = opts.env || null;
  const st = spec.style;
  const naked = st.fairing === 'naked';
  const mdl = st.model || (naked ? 'duetto' : null);
  const MD = mdl ? SPRUNG[mdl] : null;
  const mats = sharedMats(env);
  const pat = opts.pattern != null ? opts.pattern : (rider.num % 4);
  const liv = spec.livery && rider.num === AX.RIDERS[0].num ?
      spec.livery :
      [rider.c1, rider.c2, rider.c3];
  const paint = paintMaterial(liv[0], liv[1], liv[2], pat, env);
  const wb = spec.wheelbase;
  const hx = wb / 2;
  const Rr = MD ? MD.Rr : 0.325;
  const Rf = MD ? MD.Rf : 0.315;
  const wR = 0.115;
  const wF = 0.078;

  const rootG = new THREE.Group();
  const leanG = new THREE.Group();
  const pitchG = new THREE.Group();
  const bodyG = new THREE.Group();
  const susG = new THREE.Group();
  rootG.add(leanG);
  leanG.add(pitchG);
  pitchG.add(bodyG);
  bodyG.add(susG);
  const P = new GeoBuilder();
  const Mt = new GeoBuilder();
  const Me = new GeoBuilder();
  const Gl = new GeoBuilder();
  // the sprung bikes are modelled round a real steering head (the Duetto:
  // 24 degrees, 34 mm offset)
  const rake = (MD ? MD.rake : 24) * Math.PI / 180;
  const steerHead = MD ? V3(hx - MD.wb / 2 + MD.head[0], MD.head[1], 0) :
                         V3(hx - 0.27, 0.93, 0);
  const forkDir = MD ? V3(Math.sin(rake), -Math.cos(rake), 0) :
                       V3(hx, Rf, 0).sub(steerHead).normalize();

  // ---- frame, engine, swingarm
  const frameCol = naked ? rider.c1 : 0x2c2f35;
  for (const z of [-0.115, 0.115]) {
    if (naked) {  // trellis
      const a = V3(steerHead.x - 0.03, 0.9, z * 0.7);
      const b = V3(-0.2, 0.5, z * 1.25);
      const c = V3(0.12, 0.84, z * 1.2);
      const d = V3(0.2, 0.52, z * 1.3);
      const e2 = V3(-0.1, 0.8, z * 1.15);
      for (const [p, q] of [
               [a, c], [c, e2], [e2, b], [a, d], [d, b], [c, d], [d, e2]]) {
        Gl.add(tubeBetween(p, q, 0.017, 0.017, 7), null, frameCol);
      }
    } else {
      Me.add(
          tubeBetween(
              V3(steerHead.x - 0.02, 0.88, z * 0.6), V3(-0.18, 0.5, z * 1.2),
              0.04, 0.05, 8),
          M(0, 0, 0, 0, 0, 0, 1, 1, 0.6), 0x9da2a8);
    }
    Me.add(
        tubeBetween(
            V3(-0.2, 0.47, z * 1.1), V3(-hx, Rr, z * 1.25), 0.042, 0.03, 8),
        null, naked ? 0x25272b : 0xb5b9be);
    // subframe
    Mt.add(
        tubeBetween(
            V3(-0.16, 0.74, z * 0.9), V3(-0.62, 0.86, z * 0.55), 0.016, 0.014,
            6),
        null, 0x1c1e22);
  }
  // engine
  Mt.add(roundedBox(0.4, 0.3, 0.3, 0.07), M(0.06, 0.4, 0), 0x2a2c30);
  Mt.add(
      roundedBox(0.26, 0.26, 0.26, 0.06), M(0.14, 0.6, 0, 0, 0, 0.35),
      0x34373c);
  if (naked) {
    for (let i = 0; i < 5; i++) {
      Me.add(
          roundedBox(0.2, 0.012, 0.3, 0.005, 1),
          M(0.16 - i * 0.012, 0.52 + i * 0.045, 0, 0, 0, 0.35), 0x7d8288);
    }
    // radiator
    Mt.add(
        roundedBox(0.03, 0.26, 0.3, 0.012, 2), M(0.38, 0.52, 0, 0, 0, -0.25),
        0x16181b);
    Me.add(
        new THREE.CylinderGeometry(0.1, 0.1, 0.34, 20),
        M(-0.02, 0.36, 0, Math.PI / 2, 0, 0), 0x55595f);
  }
  // shock + chain
  Me.add(
      tubeBetween(V3(-0.2, 0.72, 0), V3(-0.3, 0.42, 0), 0.03, 0.03, 10), null,
      naked ? 0xd8b21a : 0xd23a2a);
  Mt.add(
      roundedBox(0.52, 0.02, 0.015, 0.006, 1),
      M(-0.44, 0.37, -0.13, 0, 0, -0.1), 0x3a3c40);

  // ---- bodywork
  const tankTop = naked ? 0.98 : 0.97;
  P.add(loft(
      [
        {x: 0.44, y: 0.82, w: 0.05, ht: 0.05, hb: 0.05},
        {x: 0.40, y: 0.84, w: 0.12, ht: 0.10, hb: 0.10},
        {x: 0.30, y: 0.84, w: 0.165, ht: tankTop - 0.84, hb: 0.14, e: 2.6},
        {x: 0.12, y: 0.84, w: 0.175, ht: tankTop - 0.845, hb: 0.16, e: 2.8},
        {x: -0.04, y: 0.82, w: 0.15, ht: 0.10, hb: 0.14, e: 2.6},
        {x: -0.14, y: 0.80, w: 0.12, ht: 0.045, hb: 0.10},
        {x: -0.17, y: 0.79, w: 0.06, ht: 0.02, hb: 0.05},
      ],
      24));
  // seat
  Mt.add(
      loft(
          [
            {x: -0.13, y: 0.80, w: 0.05, ht: 0.02},
            {x: -0.18, y: 0.795, w: 0.13, ht: 0.035, hb: 0.03},
            {x: -0.36, y: 0.80, w: 0.135, ht: 0.035, hb: 0.03},
            {x: -0.44, y: 0.82, w: 0.10, ht: 0.03},
          ],
          16),
      null, 0x17181b);
  // tail
  const tH = st.tail === 'tall' ? 0.045 : 0.0;
  P.add(loft(
      [
        {x: -0.12, y: 0.74, w: 0.12, ht: 0.03, hb: 0.05},
        {x: -0.30, y: 0.75, w: 0.14, ht: 0.03, hb: 0.06},
        {
          x: -0.44,
          y: 0.83 + tH * 0.5,
          w: 0.125,
          ht: 0.055 + tH,
          hb: 0.07,
          e: 2.6,
        },
        {
          x: -0.60,
          y: 0.89 + tH,
          w: 0.095,
          ht: 0.05 + tH * 0.6,
          hb: 0.055,
          e: 2.6,
        },
        {x: -0.74, y: 0.93 + tH, w: 0.055, ht: 0.03, hb: 0.03},
        {x: -0.79, y: 0.945 + tH, w: 0.02, ht: 0.012},
      ],
      20));
  if (!naked) {
    // side fairing + belly pan (one continuous body around the engine)
    P.add(loft(
        [
          {x: 0.70, y: 0.62, w: 0.05, ht: 0.10, hb: 0.10},
          {x: 0.62, y: 0.58, w: 0.14, wb: 0.11, ht: 0.20, hb: 0.20, e: 2.6},
          {x: 0.46, y: 0.53, w: 0.20, wb: 0.12, ht: 0.26, hb: 0.28, e: 2.8},
          {x: 0.24, y: 0.50, w: 0.215, wb: 0.12, ht: 0.23, hb: 0.29, e: 2.8},
          {x: 0.0, y: 0.46, w: 0.20, wb: 0.11, ht: 0.17, hb: 0.26, e: 2.7},
          {x: -0.2, y: 0.39, w: 0.15, wb: 0.08, ht: 0.08, hb: 0.17, e: 2.5},
          {x: -0.34, y: 0.33, w: 0.08, wb: 0.05, ht: 0.05, hb: 0.10},
          {x: -0.4, y: 0.30, w: 0.03, ht: 0.02, hb: 0.04},
        ],
        26));
    // nose / upper fairing
    P.add(loft(
        [
          {x: 0.93, y: 0.80, w: 0.02, ht: 0.02},
          {x: 0.89, y: 0.80, w: 0.09, ht: 0.055, hb: 0.07},
          {x: 0.78, y: 0.82, w: 0.165, ht: 0.10, hb: 0.13, e: 2.6},
          {x: 0.64, y: 0.86, w: 0.205, ht: 0.13, hb: 0.17, e: 2.8},
          {x: 0.50, y: 0.88, w: 0.20, ht: 0.11, hb: 0.14, e: 2.8},
          {x: 0.42, y: 0.87, w: 0.14, ht: 0.06, hb: 0.08},
        ],
        24, true, true));
    // screen
    const scr = loft(
        [
          {x: 0.80, y: 0.925, w: 0.06, ht: 0.012, hb: 0.0},
          {x: 0.70, y: 0.975, w: 0.115, ht: 0.05, hb: 0.0, e: 2.2},
          {x: 0.58, y: 0.995, w: 0.13, ht: 0.085, hb: 0.0, e: 2.2},
          {x: 0.50, y: 1.0, w: 0.12, ht: 0.09, hb: 0.0, e: 2.2},
        ],
        16, false, false);
    const sm = new THREE.Mesh(scr, mats.screen);
    susG.add(sm);
    // headlights + intake
    Gl.add(
        roundedBox(0.03, 0.035, 0.085, 0.012, 2),
        M(0.895, 0.80, 0.055, 0, -0.5, 0), 0xf6f9ff);
    Gl.add(
        roundedBox(0.03, 0.035, 0.085, 0.012, 2),
        M(0.895, 0.80, -0.055, 0, 0.5, 0), 0xf6f9ff);
    Mt.add(roundedBox(0.03, 0.04, 0.05, 0.012, 2), M(0.925, 0.78, 0), 0x0c0d0f);
    if (st.winglets) {
      for (const z of [-1, 1]) {
        Mt.add(
            roundedBox(0.13, 0.014, 0.09, 0.006, 2),
            M(0.66, 0.74, z * 0.235, z * -0.25, z * 0.12, 0), 0x121315);
      }
    }
  } else {
    // round headlight, small fly screen, radiator shrouds
    Mt.add(
        new THREE.SphereGeometry(0.095, 20, 14),
        M(0.62, 0.88, 0, 0, 0, 0, 0.75, 1, 1), 0x15161a);
    Gl.add(
        new THREE.SphereGeometry(0.08, 20, 12),
        M(0.655, 0.88, 0, 0, 0, 0, 0.5, 1, 1), 0xf6f9ff);
    P.add(loft(
        [
          {x: 0.62, y: 0.99, w: 0.03, ht: 0.01},
          {x: 0.57, y: 1.0, w: 0.1, ht: 0.05, hb: 0.01},
          {x: 0.5, y: 0.985, w: 0.11, ht: 0.03, hb: 0.01},
        ],
        12));
    for (const z of [-1, 1]) {
      P.add(
          loft(
              [
                {x: 0.44, y: 0.72, w: 0.012, ht: 0.03},
                {x: 0.36, y: 0.68, w: 0.022, ht: 0.11, e: 3},
                {x: 0.22, y: 0.7, w: 0.022, ht: 0.09, e: 3},
                {x: 0.14, y: 0.74, w: 0.012, ht: 0.03},
              ],
              10),
          M(0, 0, z * 0.185));
    }
  }
  // rear hugger + tail light + plate holder
  P.add(arcShell(Rr + 0.03, wR + 0.02, 0.012, 0.9, 2.2, 14, 5), M(-hx, Rr, 0));
  Gl.add(
      roundedBox(0.02, 0.022, 0.07, 0.008, 2), M(-0.795, 0.94 + tH, 0),
      0xff2a1a);
  // exhaust
  if (st.exhaust === 'under') {
    for (const z of [-0.055, 0.055]) {
      Me.add(
          capsule(0.036, 0.04, 0.2, 12),
          M(-0.52, 0.8, z, 0, 0, Math.PI / 2 + 0.22), 0x6f7378);
    }
    Me.add(
        tubeBetween(V3(0.18, 0.28, 0.1), V3(-0.3, 0.32, 0.06), 0.03, 0.03, 8),
        null, 0x8a6a3a);
  } else {
    Me.add(
        tubeBetween(
            V3(0.2, 0.32, 0.1), V3(-0.18, 0.44, 0.15), 0.032, 0.036, 10),
        null, 0x8a6a3a);
    Me.add(
        capsule(0.056, 0.062, 0.34, 16),
        M(-0.18, 0.45, 0.16, 0, 0, Math.PI / 2 + 0.42),
        naked ? 0x2a2c30 : 0xa8adb3);
    if (naked) {
      Me.add(
          capsule(0.046, 0.05, 0.28, 14),
          M(-0.2, 0.55, 0.15, 0, 0, Math.PI / 2 + 0.42), 0x2a2c30);
    }
  }
  // footpegs
  for (const z of [-1, 1]) {
    Me.add(
        tubeBetween(
            V3(-0.2, 0.52, z * 0.14), V3(-0.24, 0.46, z * 0.17), 0.012, 0.012,
            6),
        null, 0x9da2a8);
    Me.add(
        tubeBetween(
            V3(-0.24, 0.46, z * 0.15), V3(-0.24, 0.46, z * 0.22), 0.014, 0.014,
            6),
        null, 0x1a1b1e);
  }

  const paintMesh = new THREE.Mesh(P.build(), paint);
  susG.add(
      paintMesh, new THREE.Mesh(Mt.build(), mats.matte),
      new THREE.Mesh(Me.build(), mats.metal),
      new THREE.Mesh(Gl.build(), mats.gloss));

  // ---- brake light (separate so it can glow)
  const brakeMat = new THREE.MeshBasicMaterial({color: 0x551008});
  const brakeLight =
      new THREE.Mesh(roundedBox(0.012, 0.03, 0.09, 0.006, 1), brakeMat);
  brakeLight.position.set(-0.805, 0.94 + tH, 0);
  susG.add(brakeLight);

  // ---- front end (steers)
  const steerPivot = new THREE.Group();
  steerPivot.position.copy(steerHead);
  // align pivot's -Y with the fork direction
  steerPivot.quaternion.setFromUnitVectors(V3(0, -1, 0), forkDir);
  const steerG = new THREE.Group();
  steerPivot.add(steerG);
  susG.add(steerPivot);
  let handLevers = null;
  const inv = new THREE.Matrix4()
                  .compose(steerHead, steerPivot.quaternion, V3(1, 1, 1))
                  .invert();
  const F1 = new GeoBuilder();
  const F2 = new GeoBuilder();
  const FP = new GeoBuilder();
  for (const z of [-0.105, 0.105]) {
    const top = steerHead.clone().add(V3(-0.03, 0.03, z));
    const mid = top.clone().lerp(V3(hx, Rf, z), 0.5);
    const bot = V3(hx, Rf, z);
    F2.add(
        tubeBetween(top, mid, 0.03, 0.03, 10), inv,
        spec.id === 'corsa' ? 0x1d1f23 : 0xcfa41d);
    F2.add(tubeBetween(mid, bot, 0.024, 0.024, 10), inv, 0xc9ccd0);
    // calipers
    F1.add(
        roundedBox(0.1, 0.06, 0.04, 0.014, 2),
        M(hx - 0.13, Rf + 0.06, z * 1.0, 0, 0, 1.1).premultiply(inv), 0xb8911a);
  }
  F1.add(
      roundedBox(0.07, 0.03, 0.27, 0.012, 2),
      M(steerHead.x - 0.02, steerHead.y + 0.03, 0).premultiply(inv), 0x1b1c20);
  const barY = MD && MD.bar ? MD.bar[1] : st.bars === 'wide' ? 1.036 : 0.905;
  const barX = MD && MD.bar ? hx - MD.wb / 2 + MD.bar[0] :
      st.bars === 'wide'    ? hx - 0.405 :
                              hx - 0.27;
  const barZ = MD && MD.bar ? MD.bar[2] : st.bars === 'wide' ? 0.325 : 0.265;
  if (st.bars === 'wide') {
    F1.add(
        tubeBetween(
            V3(barX + 0.06, 0.97, -0.1), V3(barX + 0.06, 0.97, 0.1), 0.014,
            0.014, 6),
        inv, 0x1a1b1e);
    for (const z of [-1, 1]) {
      F1.add(
          tubeBetween(
              V3(barX + 0.06, 0.97, z * 0.1), V3(barX + 0.02, barY, z * 0.2),
              0.014, 0.014, 6),
          inv, 0x1a1b1e);
      F1.add(
          tubeBetween(
              V3(barX + 0.02, barY, z * 0.2), V3(barX, barY, z * (barZ + 0.05)),
              0.016, 0.016, 6),
          inv, 0x1a1b1e);
    }
  } else {
    for (const z of [-1, 1]) {
      F1.add(
          tubeBetween(
              V3(steerHead.x - 0.03, barY + 0.01, z * 0.1),
              V3(barX - 0.02, barY - 0.02, z * (barZ + 0.05)), 0.015, 0.015, 6),
          inv, 0x1a1b1e);
    }
  }
  FP.add(
      arcShell(Rf + 0.028, wF + 0.022, 0.012, 0.35, 2.3, 16, 5),
      M(hx, Rf, 0).premultiply(inv));
  steerG.add(
      new THREE.Mesh(F1.build(), mats.matte),
      new THREE.Mesh(F2.build(), mats.metal),
      new THREE.Mesh(FP.build(), paint));
  const wheelF = new THREE.Mesh(
      wheelGeometry(Rf, wF, RIMS[spec.id] || 0x222, false), mats.gloss);
  const wfHolder = new THREE.Group();
  wfHolder.applyMatrix4(M(hx, Rf, 0).premultiply(inv));
  wfHolder.add(wheelF);
  steerG.add(wfHolder);
  // where each tyre touches the road the ground shader darkens it
  // (contactGround, contactUpdate): half the tread's width [m], front and
  // rear
  const tw = spec.id === 'supermoto' ? [0.055, 0.075] :
      spec.id === 'rally'            ? [0.045, 0.07] :
      spec.id === 'terra'            ? [0.05, 0.08] :
                                       [0.06, 0.095];
  const wheelR = new THREE.Mesh(
      wheelGeometry(Rr, wR, RIMS[spec.id] || 0x222, true), mats.gloss);
  wheelR.position.set(-hx, Rr, 0);
  bodyG.add(wheelR);

  // ---- Blender superbike (faired bikes): swap the procedural parts for the
  // modelled ones, keep the rig. The supersports use their own models.
  const NEWM = {strada: 'super', corsa: 'corsa'}[spec.id];
  const SUPV =
      !MD && NEWM && AX.Assets && AX.Assets.has('bike/' + NEWM + '_body') ?
      NEWM :
      null;
  const SUP = !!SUPV;
  const CORSA = SUPV === 'corsa';
  let susp = null;
  const BV = MD ? mdl : SUP ? SUPV : 'strada';
  const BWB = MD ? MD.wb : SUP ? 1.42 : 1.45;
  const BMOD = !!(AX.Assets && AX.Assets.has('bike/' + BV + '_body'));
  if (BMOD) {
    const sx = wb / BWB;
    const Sx = new THREE.Matrix4().makeScale(sx, 1, 1);
    paint.vertexColors = true;
    const catMat = (n) => /^P_/.test(n) ? paint :
        /^X_/.test(n)                   ? mats.metal :
        /^C_/.test(n)                   ? mats.chrome :
        /^G_/.test(n) ? (MD && MD.coat ? mats.coat : mats.gloss) :
        /^S_/.test(n) ? (MD && MD.clear === 'smoke' ? mats.smoke :
                             MD && MD.clear         ? mats.clear :
                                                      mats.screen) :
        /^T_/.test(n) ? mats.smokeRim :
        /^L_/.test(n) ? brakeMat :
                        mats.matte;
    const merged = (name, pre) => {
      const groups = new Map();
      for (const p of AX.Assets.get(name).parts) {
        const k = (p.material.name || 'M_').slice(0, 2);
        (groups.get(k) || groups.set(k, []).get(k)).push(p.geometry);
      }
      const out = [];
      groups.forEach((list, k) => {
        let n = 0;
        let ni = 0;
        list.forEach((g) => {
          n += g.attributes.position.count;
          ni += g.index.count;
        });
        const Pp = new Float32Array(n * 3);
        const Nn = new Float32Array(n * 3);
        const Cc = new Float32Array(n * 3).fill(1);
        const I = new Uint32Array(ni);
        let o = 0;
        let oi = 0;
        for (const g of list) {
          Pp.set(g.attributes.position.array, o * 3);
          Nn.set(g.attributes.normal.array, o * 3);
          if (g.attributes.color) Cc.set(g.attributes.color.array, o * 3);
          const ix = g.index.array;
          for (let q = 0; q < ix.length; q++) {
            I[oi + q] = ix[q] + o;
          }
          o += g.attributes.position.count;
          oi += ix.length;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(Pp, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
        geo.setIndex(new THREE.BufferAttribute(I, 1));
        if (pre) geo.applyMatrix4(pre);
        geo.computeBoundingSphere();
        out.push(new THREE.Mesh(geo, catMat(k + '_')));
      });
      return out;
    };
    for (const c of susG.children.slice()) {
      if (c.isMesh && c !== brakeLight) susG.remove(c);
    }
    for (const c of steerG.children.slice()) {
      if (c.isMesh) steerG.remove(c);
    }
    merged('bike/' + BV + '_body', Sx).forEach((m) => susG.add(m));
    merged(
        'bike/' + BV + '_front', new THREE.Matrix4().multiplyMatrices(inv, Sx))
        .forEach((m) => steerG.add(m));
    if (MD && MD.leverPiv && AX.Assets.has('bike/' + BV + '_leverR')) {
      // hand levers as parts of their own (leverR: front brake, leverL:
      // clutch): each swings about its pivot bolt, towards the grip.
      // s: 0 left, 1 right (as the rider's arms); sgn: which way round the
      // pivot brings the lever in
      const pre = new THREE.Matrix4().multiplyMatrices(inv, Sx);
      const Lp = MD.leverPiv;
      handLevers = [];
      for (const sg of [-1, 1]) {
        const pv = V3(Lp[0], Lp[1], sg * Lp[2]).applyMatrix4(pre);
        const ax = V3(Lp[3], Lp[4], sg * Lp[5]).transformDirection(pre);
        const g = new THREE.Group();
        g.position.copy(pv);
        steerG.add(g);
        merged(
            'bike/' + BV + (sg > 0 ? '_leverR' : '_leverL'),
            new THREE.Matrix4()
                .makeTranslation(-pv.x, -pv.y, -pv.z)
                .multiply(pre))
            .forEach((m) => g.add(m));
        handLevers.push(
            {g, ax, s: sg > 0 ? 1 : 0, sgn: sg, max: MD.leverMax || 0.17});
      }
    }
    for (const [w, nm] of [
             [wheelF, 'bike/' + BV + '_wheelF'],
             [wheelR, 'bike/' + BV + '_wheelR']]) {
      w.geometry = new THREE.BufferGeometry();
      merged(nm).forEach((m) => w.add(m));
    }
    // the Duetto's light (MD) is a band let into the tail (material L_)
    if (CORSA) {
      brakeLight.position.set(-0.882 * sx, 0.985, 0);
      brakeLight.scale.set(1, 0.9, 1.05);
    } else if (SUP) {
      brakeLight.position.set(-0.857 * sx, 0.962, 0);
      brakeLight.rotation.z = -0.35;
      brakeLight.scale.set(1, 0.45, 0.95);
    } else if (MD) {
      brakeLight.position.set(-0.7445 * sx, 0.863, 0);
      brakeLight.scale.set(1, 0.55, 1.24);
      brakeLight.visible = !AX.Assets.has('bike/' + BV + '_swing');
    }
    if (MD && AX.Assets.has('bike/' + BV + '_swing')) {
      // working suspension: the fork lowers slide in the outer tubes, the
      // swingarm turns about its pivot, the shock is squeezed between them.
      // All positions are the model's own (SPRUNG).
      const PIV = V3(MD.PIV[0], MD.PIV[1], 0);
      const S0 = V3(MD.S0[0], MD.S0[1], 0);
      const S1 = V3(MD.S1[0], MD.S1[1], 0);
      const SPR = V3(MD.SPR[0], MD.SPR[1], 0);
      const Tm = (v) => new THREE.Matrix4().makeTranslation(-v.x, -v.y, 0);
      const nm = 'bike/' + BV + '_';
      const forkG = new THREE.Group();
      steerG.add(forkG);
      merged(nm + 'fork', new THREE.Matrix4().multiplyMatrices(inv, Sx))
          .forEach((m) => forkG.add(m));
      forkG.add(wfHolder);
      const swingG = new THREE.Group();
      swingG.position.copy(PIV);
      susG.add(swingG);
      merged(nm + 'swing', Tm(PIV)).forEach((m) => swingG.add(m));
      // shock parts lie along local +x, turning about the top eye
      const sv = S1.clone().sub(S0);
      const sl = sv.length();
      const Rm = new THREE.Matrix4().makeRotationZ(-Math.atan2(sv.y, sv.x));
      const shU = new THREE.Group();
      shU.position.copy(S0);
      susG.add(shU);
      merged(nm + 'shockU', Rm.clone().multiply(Tm(S0)))
          .forEach((m) => shU.add(m));
      const spring = merged(nm + 'spring', Rm.clone().multiply(Tm(S0)));
      spring.forEach((m) => shU.add(m));
      const shL = new THREE.Group();
      susG.add(shL);
      merged(nm + 'shockL', Rm.clone().multiply(Tm(S1)))
          .forEach((m) => shL.add(m));
      // shock linkage: the rocker turns about its pivot on the frame, the
      // dog bones about their eye on the swingarm
      let lk = null;
      if (MD.linkage && AX.Assets.has(nm + 'link') &&
          AX.Assets.has(nm + 'rod')) {
        const q = MD.linkage;
        const F0 = V3(q.F0[0], q.F0[1], 0);
        const R0 = V3(q.R0[0], q.R0[1], 0);
        const R2 = V3(q.R2[0], q.R2[1], 0);
        const linkG = new THREE.Group();
        linkG.position.copy(F0);
        susG.add(linkG);
        merged(nm + 'link', Tm(F0)).forEach((m) => linkG.add(m));
        const rodG = new THREE.Group();
        rodG.position.copy(R0);
        susG.add(rodG);
        merged(nm + 'rod', Tm(R0)).forEach((m) => rodG.add(m));
        const a = R2.distanceTo(F0);
        const b = R2.distanceTo(R0);
        const dx = R0.x - F0.x;
        const dy = R0.y - F0.y;
        lk = {
          linkG,
          rodG,
          F0,
          r0: R0.clone().sub(PIV),
          s1: S1.clone().sub(F0),
          a,
          b,
          tr: MD.linkRange || [-0.24, 0.11],
          a0: Math.atan2(R2.y - F0.y, R2.x - F0.x),
          b0: Math.atan2(R2.y - R0.y, R2.x - R0.x),
          // sg: which side of the line pivot - swingarm eye the rocker's eye
          // lies on (it stays there)
          sg: (R2.x - F0.x) * -dy + (R2.y - F0.y) * dx > 0 ? 1 : -1,
        };
      }
      // the Telelever's A-arm (the TERRA): it turns about its pivot on the
      // engine so that its front end stays on the ball joint, which rides
      // on the sliders
      let tele = null;
      if (MD.tele && AX.Assets.has(nm + 'tele')) {
        const TP = V3(MD.tele[0][0] * sx, MD.tele[0][1], 0);
        const TB = V3(MD.tele[1][0] * sx, MD.tele[1][1], 0);
        const teleG = new THREE.Group();
        teleG.position.copy(TP);
        susG.add(teleG);
        merged(nm + 'tele', Tm(TP)).forEach((m) => teleG.add(m));
        // the ball joint is in the fork's frame: it slides with the sliders
        const ball = new THREE.Object3D();
        ball.position.copy(TB).applyMatrix4(inv);
        forkG.add(ball);
        tele =
            {g: teleG, ball, P: TP, a0: Math.atan2(TB.y - TP.y, TB.x - TP.x)};
      }
      // chain: outer and inner links by turns, laid round the two sprockets
      // every frame (none on a shaft drive: MD.chain null)
      const NL = MD.chain ? MD.chain[3] : 0;
      const pitch = 0.01634;
      const chain = MD.chain ? [0, 1].map((k) => {
        const im = new THREE.InstancedMesh(
            linkGeometry(!k, pitch), mats.metal, NL / 2);
        im.frustumCulled = false;
        susG.add(im);
        return im;
      }) :
                               null;
      // brake hoses from the splitter on the lower clamp down to the
      // calipers: the top is clamped, the bottom rides with the fork
      // (MD.hose null: the model's own lines)
      const HP = MD.hose;
      const hoses = !HP ? [] : MD.hoseSides.map((sd) => {
        const m = hoseMesh(mats.metal, 0x3c3e43, 22, 6);
        m.userData.pts =
            HP.map((q) => V3(q[0] * sx, q[1], q[2] * sd).applyMatrix4(inv));
        m.userData.cur = m.userData.pts.map((q) => q.clone());
        steerG.add(m);
        return m;
      });
      susp = {
        forkG,
        swingG,
        shU,
        shL,
        spring,
        chain,
        hoses,
        tele,
        PIV,
        S0,
        SPR,
        k: MD.travel || 1,
        dmax: MD.forkMax || 0.13,
        link: MD.link || 0,
        lk,
        r1: MD.chain ? MD.chain[0] : 0,
        r2: MD.chain ? MD.chain[1] : 0,
        cz: MD.chain ? MD.chain[2] : 0,
        s1r: S1.clone().sub(PIV),
        sl,
        L: Math.hypot(-hx - PIV.x, Rr - PIV.y),
        psi0: Math.atan2(Rr - PIV.y, -hx - PIV.x),
        axle0: wfHolder.position.clone(),
        NL,
        pitch,
        d: 1,
        th: 0,
        ph: 0,
        top: 0,
      };
      // number and name on the tank side panels
      for (const [dn, tex] of [
               ['decalR', panelTexture(rider.num)],
               ['decalL', panelTexture(null)]]) {
        if (!AX.Assets.has(nm + dn)) continue;
        const g = AX.Assets.get(nm + dn).parts[0].geometry.clone();
        const uv = g.attributes.uv;
        for (let k = 0; k < uv.count; k++) {
          uv.setY(k, 1 - uv.getY(k));
        }
        g.applyMatrix4(Sx);
        const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
          map: tex,
          transparent: true,
          roughness: 0.5,
          metalness: 0.1,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }));
        m.userData.decal = true;
        susG.add(m);
      }
    } else {
      brakeLight.position.set(-0.812 * sx, 0.995, 0);
      brakeLight.scale.set(1, 0.8, 0.85);
    }
  }

  // the FUMO's steering damper, set below
  let damper = null;
  // the rider's number: on the plate and side panels of the sprung bikes,
  // in roundels on the tail sides of the others
  const numTex = numberTexture(
      rider.num, rider.c3 === '#ffffff' ? '#ffffff' : '#f4f4f0', '#111111');
  const numMat = new THREE.MeshBasicMaterial(
      {map: numTex, transparent: true, toneMapped: true});
  // the sprung bikes carry their number on the plate in front of the fork
  // (steers with it), if they have one
  if (MD && BMOD) {
    // the FUMO: a number board in the fairing's nose, leaning back
    // plate[3] degrees; it stays with the body
    if (MD.plate && MD.plateFixed) {
      const t = MD.plate[3] * Math.PI / 180;
      const st = Math.sin(t);
      const ct = Math.cos(t);
      const m = new THREE.Mesh(
          new THREE.PlaneGeometry(MD.plate[2], MD.plate[2]), numMat);
      m.applyMatrix4(new THREE.Matrix4()
                         .makeBasis(V3(0, 0, -1), V3(-st, ct, 0), V3(ct, st, 0))
                         .setPosition(
                             MD.plate[0] * wb / BWB + ct * 0.004,
                             MD.plate[1] + st * 0.004, 0));
      m.userData.decal = true;
      susG.add(m);
    } else if (MD.plate) {
      const sn = Math.sin(rake);
      const cs = Math.cos(rake);
      const m = new THREE.Mesh(
          new THREE.PlaneGeometry(MD.plate[2], MD.plate[2]), numMat);
      const mb = new THREE.Matrix4()
                     .makeBasis(V3(0, 0, -1), V3(-sn, cs, 0), V3(cs, sn, 0))
                     .setPosition(hx - MD.wb / 2 + MD.plate[0], MD.plate[1], 0);
      m.applyMatrix4(mb.premultiply(inv));
      steerG.add(m);
    }
    // and on the white fields of the side panels
    if (MD.side) {
      for (const z of [-1, 1]) {
        const n2 = new THREE.Mesh(
            new THREE.PlaneGeometry(MD.side[3], MD.side[3]), numMat);
        n2.position.set(MD.side[0] * wb / BWB, MD.side[1], z * MD.side[2]);
        n2.rotation.y = z > 0 ? 0 : Math.PI;
        if (MD.side[4]) n2.rotation.x = z * MD.side[4];
        n2.userData.decal = true;
        susG.add(n2);
      }
    }
    // the steering damper (the FUMO): a housing on the frame eye, its rod
    // to the eye on the top yoke; redrawn between the two every frame, so
    // it strokes as the bars turn
    if (MD.damper) {
      const D = MD.damper;
      const eyeF = V3(D[0][0] * wb / BWB, D[0][1], D[0][2]);
      const eyeC = new THREE.Object3D();
      eyeC.position.set(D[1][0] * wb / BWB, D[1][1], D[1][2]).applyMatrix4(inv);
      steerG.add(eyeC);
      const hous = hoseMesh(mats.metal, 0xc79a2e, 2, 12);
      const rod = hoseMesh(mats.chrome, 0xd6d8db, 2, 8);
      susG.add(hous, rod);
      const cur = V3();
      const d = V3();
      const P1 = [V3(), V3(), V3()];
      const P2 = [V3(), V3(), V3()];
      damper = {
        hous,
        rod,
        len: 0,
        update() {
          cur.setFromMatrixPosition(eyeC.matrixWorld);
          susG.worldToLocal(cur);
          d.subVectors(cur, eyeF);
          const len = d.length() || 1;
          d.multiplyScalar(1 / len);
          this.len = len;
          const L = Math.min(D[2], len * 0.8);
          P1[0].copy(eyeF);
          P1[1].copy(eyeF).addScaledVector(d, L * 0.5);
          P1[2].copy(eyeF).addScaledVector(d, L);
          P2[0].copy(eyeF).addScaledVector(d, L * 0.9);
          P2[2].copy(cur);
          P2[1].copy(P2[0]).lerp(cur, 0.5);
          hoseUpdate(hous, P1, D[3]);
          hoseUpdate(rod, P2, D[3] * 0.38);
        },
        length() {
          return this.len
        },
      };
    }
  } else {
    for (const z of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15), numMat);
      if (SUP) {
        m.position.set(
            -0.56 * wb / BWB, CORSA ? 0.875 : 0.89,
            z * (CORSA ? 0.124 : 0.117));
      } else {
        m.position.set(
            BMOD ? -0.5 * wb / BWB : -0.5,
            BMOD ? (naked ? 0.85 : 0.875) : 0.86 + tH * 0.5,
            z * (BMOD ? (naked ? 0.108 : 0.137) : 0.128));
      }
      m.rotation.y = z > 0 ? 0 : Math.PI;
      m.rotation.x = z * -0.25;
      susG.add(m);
    }
  }

  // ---- rider
  const riderRig = buildRider(spec, rider, mats, numTex, {barX, barY, barZ});
  susG.add(riderRig.group);
  // the hands go with the bars
  if (MD && MD.gripFollow) {
    const pivM = new THREE.Matrix4().compose(
        steerHead, steerPivot.quaternion, V3(1, 1, 1));
    riderRig.gripAt = (out, sg) => {
      steerG.updateMatrix();
      return out.set(barX, barY + 0.02, sg * barZ)
          .applyMatrix4(inv)
          .applyMatrix4(steerG.matrix)
          .applyMatrix4(pivM);
    };
  }
  // modelled hands: the middle of the grip and the way its tube points,
  // turned with the bars; where the lever lies from there
  if (MD && MD.grip && riderRig.hands) {
    const G = MD.grip;
    const gx = hx - MD.wb / 2 + G[0];
    const pivM = MD.gripFollow ?
        new THREE.Matrix4().compose(
            steerHead, steerPivot.quaternion, V3(1, 1, 1)) :
        null;
    const _g = V3();
    const turn = (v) => pivM ?
        v.applyMatrix4(inv).applyMatrix4(steerG.matrix).applyMatrix4(pivM) :
        v;
    riderRig.gripFrame = (pos, axis, sg) => {
      if (pivM) steerG.updateMatrix();
      turn(pos.set(gx, G[1], sg * G[2]));
      turn(axis.set(gx + sg * G[3], G[1] + sg * G[4], sg * G[2] + G[5]))
          .sub(pos)
          .normalize();
    };
    if (MD.lever) riderRig.lever = MD.lever;
    if (handLevers && MD.lever) {
      // the lever under index and middle finger, swung in about its pivot:
      // where it lies then, seen from the grip's axis like MD.lever (the
      // fingers follow it there)
      const a = V3(G[3], G[4], G[5]).normalize();
      const ex = V3(1, 0, 0).addScaledVector(a, -a.x).normalize();
      const ey = V3().crossVectors(a, ex);
      const gc = V3(G[0], G[1], G[2]);
      const Lp = MD.leverPiv;
      const l0 = gc.clone()
                     .addScaledVector(ex, MD.lever[0])
                     .addScaledVector(ey, MD.lever[1])
                     .addScaledVector(a, -0.02);
      const P = V3(Lp[0], Lp[1], Lp[2]);
      const d = V3(Lp[3], Lp[4], Lp[5]).normalize();
      const mx = handLevers[1].max;
      const at = (th) => l0.clone().sub(P).applyAxisAngle(d, th).add(P).sub(gc);
      const p1 = at(mx);
      const p2 = at(-mx);
      const sgn = p1.dot(ex) < p2.dot(ex) ? 1 : -1;
      const pp = sgn > 0 ? p1 : p2;
      // the left lever is the mirror image: it turns the other way round
      riderRig.leverTo = [pp.dot(ex), pp.dot(ey)];
      handLevers[1].sgn = sgn;
      handLevers[0].sgn = -sgn;
    }
  }

  rootG.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !o.userData.decal && !o.isInstancedMesh;
      o.receiveShadow = false;
    }
  });
  // Signs of heat (looks only): a dull glow deep in the exhaust, and brake
  // discs that begin to glow after a few hard stops. MD.heat === true: the
  // Duetto's own places.
  let heat = null;
  if (MD && BMOD && MD.heat) {
    const HT = MD.heat === true ? {
      f: [0.123, 0.159, 0.072],
      r: [0.092, 0.121, 0.088],
      glow: [[[-0.72, 0.4905, 0.2216], [-0.866, 0.483, 0.129], 0.041]],
    } :
                                  MD.heat;
    // Exhaust: light added in the dark bore; discs: the metal itself turns
    // colour.
    const gm = (map) => new THREE.MeshBasicMaterial({
      color: 0x000000,
      map: map || null,
      transparent: true,
      opacity: map ? 1 : 0,
      blending: map ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const put = (geo, mat, parent, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.renderOrder = 3;
      parent.add(m);
      return m;
    };
    const mF = gm();
    const mR = gm();
    const mE = gm(heatTexture());
    const ringF = new THREE.RingGeometry(HT.f[0], HT.f[1], 40);
    const ringR = new THREE.RingGeometry(HT.r[0], HT.r[1], 32);
    for (const zc of [-HT.f[2], HT.f[2]]) {
      for (const dz of [-0.0036, 0.0036]) {
        put(ringF, mF, wheelF, 0, 0, zc + dz);
      }
    }
    for (const dz of [-0.0036, 0.0036]) {
      put(ringR, mR, wheelR, 0, 0, HT.r[2] + dz);
    }
    for (const q of HT.glow) {
      const ex =
          put(new THREE.CircleGeometry(q[2], 20), mE, susG, q[0][0] * wb / BWB,
              q[0][1], q[0][2]);
      ex.quaternion.setFromUnitVectors(
          V3(0, 0, 1), V3(q[1][0], q[1][1], q[1][2]).normalize());
    }
    heat = {mF, mR, mE, tf: 0, tr: 0, te: 0, flash: 0};
  }
  // After the rain: rain tyres (the rally bike keeps its knobblies, the
  // TERRA its block tread).
  const rain = !!opts.rain && mdl !== 'rally' && mdl !== 'terra';
  const wear = MD && BMOD ?
      [
        tyreSkin(wheelF, mats.matte, Rf - MD.tyre.af, MD.tyre.bf + 0.001, rain),
        tyreSkin(
            wheelR, mats.matte, Rr - MD.tyre.ar, MD.tyre.br + 0.0016, rain),
      ] :
      null;
  // EX: where the pipe ends, which way it points and how wide it is
  // [place, direction, radius], in the sprung body's own frame.
  const EX = MD && BMOD ?
      [
        V3(MD.ex[0][0] * wb / BWB, MD.ex[0][1], MD.ex[0][2]),
        V3(MD.ex[1][0], MD.ex[1][1], MD.ex[1][2]),
        MD.ex[2],
      ] :
      CORSA ? [V3(-0.87 * wb / 1.42, 0.876, 0), V3(-1, 0.12, 0), 0.028] :
      SUP ? [V3(-0.73 * wb / 1.42, 0.55, 0.205), V3(-0.9, 0.42, 0.04), 0.034] :
      st.exhaust === 'under' ? [V3(-0.78, 0.82, 0), V3(-1, 0.12, 0), 0.028] :
                               [V3(-0.5, 0.6, 0.16), V3(-0.9, 0.4, 0), 0.04];
  // Several pipe ends: the widest sets the flame.
  // TODO: `EX[1].normalize();` was code here and slipped into this line's
  // comment, so EX[1] (the pipe's direction) is not normalized now.
  const flame = {mat: flameMaterial(), meshes: [], I: 0, len: 0.2};
  flame.mat.uniforms.uRad.value =
      MD && BMOD && MD.exits ? Math.max(...MD.exits.map((q) => q[2])) : EX[2];
  // EXS: every pipe end [place, direction, radius]. The FUMO has four
  // (MD.exits), every other bike the one above; smoke and afterfire come
  // out of each (js/game.js).
  const EXS = MD && BMOD && MD.exits ?
      MD.exits.map(
          (q) =>
              [V3(q[0][0] * wb / BWB, q[0][1], q[0][2]),
               V3(q[1][0], q[1][1], q[1][2]).normalize(), q[2]]) :
      [EX];
  // Flame tongues [place, direction]: one per pipe end; MD.ex2: two pipes
  // that end in different places.
  const tongues = MD && BMOD && MD.exits ?
      EXS.map((e) => [e[0], e[1]]) :
      MD && BMOD && MD.ex2 ?
      [
        [EX[0], EX[1]],
        [
          V3(MD.ex2[0][0] * wb / BWB, MD.ex2[0][1], MD.ex2[0][2]),
          V3(MD.ex2[1][0], MD.ex2[1][1], MD.ex2[1][2]).normalize(),
        ],
      ]
      // Twin pipes under the seat: one tongue each.
      :
      (!MD && (CORSA || (!BMOD && st.exhaust === 'under')) ? [-0.055, 0.055] : [
        0,
      ]).map((z) => [V3(EX[0].x, EX[0].y, EX[0].z + z), EX[1]]);
  for (const [ep, ed] of tongues) {
    const m = new THREE.Mesh(flameGeometry(), flame.mat);
    m.position.copy(ep).addScaledVector(ed, -0.012);
    m.quaternion.setFromUnitVectors(V3(0, 1, 0), ed);
    m.visible = false;
    m.castShadow = false;
    m.frustumCulled = false;
    m.renderOrder = 4;
    susG.add(m);
    flame.meshes.push(m);
  }
  const batched = opts.batch !== false;
  const sc = (st.scale || 1) * AX.BIKE_SCALE;
  rootG.scale.setScalar(sc);

  const bike = {
    root: rootG,
    leanG,
    pitchG,
    bodyG,
    susG,
    steerG,
    wheelF,
    wheelR,
    handLevers,
    rider: riderRig,
    paint,
    brakeMat,
    spec,
    scale: sc,
    Rr,
    Rf,
    hx,
    wfHolder,
    tw,
    tyreA: [1, 1],
    rT: 0.105,
    heat,
    wear,
    susp,
    flame,
    damper,
    tyre: MD && BMOD ? MD.tyre : null,
    povMove: MD && MD.povMove ? MD.povMove : null,
    steerMax: MD && MD.steerMax ? MD.steerMax : 0,
    steerStop: !!(MD && MD.steerMax && MD.steerStop),
    dashAt: MD && BMOD && MD.dash ?
        [
          MD.dash[0] * wb / BWB,
          MD.dash[1],
          (90 - MD.dash[2]) * Math.PI / 180,
          MD.dash[3],
        ] :
        null,
    dashFit: MD && BMOD && MD.dash && MD.dashFit ? MD.dashFit : null,
    icoAt: MD && BMOD && MD.ico ?
        [
          MD.ico[0] * wb / BWB,
          MD.ico[1],
          (90 - MD.ico[2]) * Math.PI / 180,
          MD.ico[3],
        ] :
        null,
    dive: 0,
    diveV: 0,
    steerVis: 0,
    shake: 0,
    crashedVis: false,
    riderHolder: null,
    /**
     * The rear tyre's contact patch in world space (for skid marks and
     * smoke).
     * @param {!THREE.Vector3} out Receives the point.
     * @return {!THREE.Vector3} out.
     */
    rearContact(out) {
      return out.set(-hx, 0.02, 0).applyMatrix4(leanG.matrixWorld);
    },
    /**
     * The front tyre's contact patch in world space.
     * @param {!THREE.Vector3} out Receives the point.
     * @return {!THREE.Vector3} out.
     */
    frontContact(out) {
      return out.set(hx, 0.02, 0).applyMatrix4(leanG.matrixWorld);
    },
    /**
     * Afterfire: a short tongue of flame out of the pipe.
     * @param {number} k How hard, 0..1.
     */
    pop(k) {
      if (flame.meshes[0].parent) {
        flame.I = Math.max(flame.I, k);
        flame.len = (0.13 + 0.12 * Math.random()) * (0.7 + 0.5 * k);
      }
    },
    // How many pipe ends there are (exhaustAt).
    exhaustCount: EXS.length,
    /**
     * Pipe end i in world space (0: the main one).
     * @param {number} i Index of the pipe end.
     * @param {!THREE.Vector3} out Receives the point.
     * @return {!THREE.Vector3} out.
     */
    exhaustAt(i, out) {
      return i > 0 && i < EXS.length ?
          out.copy(EXS[i][0]).applyMatrix4(susG.matrixWorld) :
          this.exhaustPos(out);
    },
    /**
     * The main pipe end in world space.
     * @param {!THREE.Vector3} out Receives the point.
     * @return {!THREE.Vector3} out.
     */
    exhaustPos(out) {
      return (MD && BMOD ? out.set(EX[0].x, EX[0].y, EX[0].z) :
                  CORSA  ? out.set(-0.87 * wb / 1.42, 0.876, 0) :
                  SUP    ? out.set(-0.73 * wb / 1.42, 0.55, 0.205) :
                  st.exhaust === 'under' ? out.set(-0.78, 0.82, 0) :
                                           out.set(-0.5, 0.6, 0.16))
          .applyMatrix4(susG.matrixWorld);
    },
  };
  shadowProxies(rootG, bike);
  // Its hard parts and its tyres' sections (for crashRest and tyreSit) take
  // some 30 ms for a new model: worked out now, while it is being set up,
  // not in its first corner.
  setTimeout(() => {
    if (!bike.hull) crashHull(bike);
    if (!bike.tsec) bike.tsec = [tyreSection(wheelF), tyreSection(wheelR)];
  }, 0);
  // Batched: the rider's limbs are drawn by AX.RiderBatch. A stand-alone
  // rider (ghost) gives each limb its own coloured geometry back.
  if (batched) {
    riderRig.group.traverse((o) => {
      if (o.isMesh && o.userData.rb) RB.add(o, bike);
    });
  } else {
    riderRig.group.traverse((o) => {
      if (!o.isMesh || !o.userData.rb) return;
      const d = o.userData.rb;
      const g = o.geometry.clone();
      if (d.scale) g.applyMatrix4(d.scale);
      const c = d.col.isColor ? d.col : lin(d.col);
      const col = g.attributes.color.array;
      for (let i = 0; i < col.length; i += 3) {
        col[i] = c.r;
        col[i + 1] = c.g;
        col[i + 2] = c.b;
      }
      o.geometry = g;
    });
  }
  return bike;
}
// Shadow proxies: bike shadows with few draw calls. The shadow map ignores
// materials, so all shadow-casting parts that stand still within one moving
// group (the sprung body, the steering, a wheel, the swingarm ...) are drawn
// into it as one mesh, a copy of their shapes. Same shapes, same places: the
// very same shadow in a fraction of the draw calls (about 40 per bike
// without). The parts themselves then cast no shadow of their own.
// The proxy is hidden and shown only while the shadow maps are drawn
// (hookShadows wraps the renderer's shadow pass; three.js has made its list
// of what the camera draws before that, so it never shows in the picture).
// Not a layer of its own: r128 checks layers against the viewing camera in
// the shadow pass too.
// Left out, so still casting as before: the whole rider (arms and legs take
// a new pose every frame), whatever the bike object holds on to (changed at
// run time: the springs, levers ...), anything hidden when built, and groups
// with only one part.
const PROXIES = new Set();
/**
 * Builds the shadow proxies of one bike (see above).
 * @param {!THREE.Object3D} rootG The bike's root group.
 * @param {!Object} bike The bike object; the meshes it holds are left out.
 */
function shadowProxies(rootG, bike) {
  const held = new Set();
  const seen = new Set();
  const hold = (v, depth) => {
    if (!v || typeof v !== 'object' || seen.has(v) || depth > 5) return;
    seen.add(v);
    // A mesh it holds: noted. Not into the scene graph itself.
    if (v.isObject3D) {
      if (v.isMesh) held.add(v);
      return;
    }
    if (Array.isArray(v)) {
      for (const x of v) {
        hold(x, depth + 1);
      }
      return;
    }
    // Plain objects only: not into materials, vectors, textures.
    if (Object.getPrototypeOf(v) !== Object.prototype) return;
    for (const k in v) {
      hold(v[k], depth + 1);
    }
  };
  hold(bike, 0);
  if (bike.rider && bike.rider.group) {
    bike.rider.group.traverse((o) => {
      if (o.isMesh) held.add(o);
    });
  }
  const groups = new Map();
  rootG.traverse((o) => {
    if (!o.isMesh || !o.castShadow || held.has(o) || o.children.length ||
        o.isInstancedMesh || o.isSkinnedMesh || !o.visible || !o.parent) {
      return;
    }
    let p = o.parent;
    let ok = true;
    while (p) {
      if (!p.visible) {
        ok = false;
        break;
      }
      p = p.parent;
    }
    if (!ok) return;
    const g = o.geometry;
    const mt = o.material;
    if (!g || !g.attributes.position || Array.isArray(mt) || mt.alphaTest > 0 ||
        (g.morphAttributes && g.morphAttributes.position)) {
      return;
    }
    // The faces a part draws into the shadow map follow its material
    // (shadowSide, else side): grouped apart by that.
    const k = o.parent.uuid + '|' + mt.side + '|' + mt.shadowSide;
    (groups.get(k) ||
     groups
         .set(k, {
           parent: o.parent,
           side: mt.side,
           shadowSide: mt.shadowSide,
           list: [],
         })
         .get(k))
        .list.push(o);
  });
  const mats = {};
  groups.forEach(({parent, side, shadowSide, list}) => {
    if (list.length < 2) return;
    const mk = side + '|' + shadowSide;
    const mat = mats[mk] ||
        (mats[mk] = new THREE.MeshBasicMaterial({side, shadowSide}));
    let n = 0;
    let ni = 0;
    for (const m of list) {
      const g = m.geometry;
      n += g.attributes.position.count;
      ni += g.index ? g.index.count : g.attributes.position.count;
    }
    const P = new Float32Array(n * 3);
    const I = n > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    const v = new THREE.Vector3();
    let o = 0;
    let oi = 0;
    for (const m of list) {
      const g = m.geometry;
      const pa = g.attributes.position;
      const c = pa.count;
      m.updateMatrix();
      for (let k = 0; k < c; k++) {
        v.fromBufferAttribute(pa, k).applyMatrix4(m.matrix);
        P[(o + k) * 3] = v.x;
        P[(o + k) * 3 + 1] = v.y;
        P[(o + k) * 3 + 2] = v.z;
      }
      if (g.index) {
        const ix = g.index.array;
        for (let k = 0; k < ix.length; k++) {
          I[oi + k] = ix[k] + o;
        }
        oi += ix.length;
      } else {
        for (let k = 0; k < c; k++) {
          I[oi + k] = o + k;
        }
        oi += c;
      }
      o += c;
      m.castShadow = false;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setIndex(new THREE.BufferAttribute(I, 1));
    geo.computeBoundingSphere();
    const proxy = new THREE.Mesh(geo, mat);
    proxy.castShadow = true;
    proxy.receiveShadow = false;
    proxy.visible = false;
    proxy.userData.shadowProxy = true;
    parent.add(proxy);
    PROXIES.add(proxy);
  });
}
// Parts a camera hides because it sits right at them (game.js setPov: the
// torso and the helmet in FAHRERSICHT and BRUSTKAMERA) still throw their
// shadow: merely hidden, three.js would leave them out of the shadow map
// too, and the rider's shadow on the road would have no head. (The limbs
// such a camera hides: AX.RiderBatch's shadow-only pieces, below.)
const SHADOW_ONLY = new Set();
/**
 * Marks or unmarks an object as shadow-only: it is shown for the shadow
 * pass alone (hookShadows), as long as its rider is shown at all.
 * @param {?THREE.Object3D} o The object; null is ignored.
 * @param {boolean} on True to mark it, false to unmark it.
 */
function shadowOnly(o, on) {
  if (o) {
    if (on) {
      SHADOW_ONLY.add(o);
    } else {
      SHADOW_ONLY.delete(o);
    }
  }
}
const _shown = [];
/**
 * Wraps the renderer's shadow pass so that the shadow proxies
 * (shadowProxies) and shadow-only parts (shadowOnly) are shown for it
 * alone. Call once for each renderer that draws bikes.
 * @param {!THREE.WebGLRenderer} renderer The renderer.
 */
function hookShadows(renderer) {
  const sm = renderer.shadowMap;
  const draw = sm.render.bind(sm);
  sm.render = function(lights, scene, camera) {
    for (const p of PROXIES) {
      p.visible = true;
    }
    for (const o of SHADOW_ONLY) {
      if (o.visible) continue;
      // Its rider, or the bike, hidden: no shadow either.
      let p = o.parent;
      while (p && p.visible) {
        p = p.parent;
      }
      if (p) continue;
      o.visible = true;
      _shown.push(o);
    }
    try {
      draw(lights, scene, camera);
    } finally {
      for (const p of PROXIES) {
        p.visible = false;
      }
      for (const o of _shown) {
        o.visible = false;
      }
      _shown.length = 0;
    }
  };
}
// Scale of every bike model, times its spec's own scale (st.scale).
AX.BIKE_SCALE = 1.28;
// ------------------------------------------------------------ contact shade
// Where a tyre touches the road the ground gets less light: the wheel
// itself keeps part of the sky and sun off it. Done in the ground's own
// shader, on the sun's light only, like any shadow: so it has the colour
// every other shadow has on that surface (asphalt, painted line, kerb,
// grass), and where a cast shadow already lies it adds nothing.
// Its shape: fore and aft the tread lifts off slowly (R - sqrt(R^2 - s^2),
// written so that it cannot go below 0: see gl in the shader), so the shade
// runs out long behind and ahead of the wheel; to the side it ends a couple
// of cm past the tread. Leaned, the inner sidewall comes down: it widens to
// that side.
// contactGround(scene) switches it on for a world's ground;
// contactUpdate(list) feeds it the wheels each frame.
// Per wheel slot: CS_A = (x, y, z, yaw), CS_B = (R, w, fade, lean).
const CS_N = 16;
const CS_A = {
  value: new Float32Array(CS_N * 4),
};
const CS_B = {
  value: new Float32Array(CS_N * 4),
};
// CS_C, per bike (wheels 2i and 2i+1): a circle round both wheels' reach
// (x, y, z, r^2), so a pixel away from it skips the bike in one test. The
// bikes are packed from slot 0 and an empty slot has r^2 = 0: the first one
// ends the list. The same pixels pass, in the same order, so the picture is
// bit for bit the same as without it (the shade cost 1.5 ms GPU on the
// Waldring grid, 6 bikes, 1920 x 1080).
const CS_C = {
  value: new Float32Array(CS_N / 2 * 4),
};
{
  const ch = THREE.ShaderChunk;
  const line =
      'directLight.color *= all( bvec2( directLight.visible, receiveShadow ) ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
  if (ch.lights_fragment_begin.indexOf(line) < 0) {
    console.warn('models: shadow line not found, no contact shade');
  }
  ch.lights_fragment_begin = ch.lights_fragment_begin.replace(
      line,
      line +
          '\n\t\t#if defined( AX_CONTACT ) && UNROLLED_LOOP_INDEX == 0\n\t\tdirectLight.color *= axContact( geometry.position );\n\t\t#endif');
  ch.lights_pars_begin += `
#ifdef AX_CONTACT
uniform vec4 axCSa[ ${CS_N} ]; uniform vec4 axCSb[ ${
      CS_N} ]; uniform vec4 axCSc[ ${CS_N / 2} ];
float axContact( vec3 vp ) {
	vec3 wp = cameraPosition + vec3( dot( viewMatrix[ 0 ].xyz, vp ), dot( viewMatrix[ 1 ].xyz, vp ), dot( viewMatrix[ 2 ].xyz, vp ) );
	float k = 1.0;
	for ( int j = 0; j < ${CS_N / 2}; j ++ ) {
		vec4 cc = axCSc[ j ];
		if ( cc.w <= 0.0 ) break;
		vec2 dc = wp.xz - cc.xz;
		if ( dot( dc, dc ) > cc.w || abs( wp.y - cc.y ) > 0.6 ) continue;
	for ( int q = 0; q < 2; q ++ ) {
		int i = j * 2 + q;
		vec4 a = axCSa[ i ], b = axCSb[ i ];
		if ( b.z <= 0.0 ) continue;
		vec2 d = wp.xz - a.xz;
		if ( dot( d, d ) > 1.0 || abs( wp.y - a.y ) > 0.6 ) continue;
		vec2 f = vec2( cos( a.w ), sin( a.w ) );
		float sl = sin( b.w ), s = dot( d, f ), l = dot( d, vec2( -f.y, f.x ) ) - sl * 0.045, R = b.x, w = b.y * ( 1.0 + 0.9 * abs( sl ) );
		// the tread's height over the road s along: R - sqrt(R^2 - s^2), written as s^2 / (R + sqrt(R^2 - s^2)) - the same, but never
		// below 0. Right across the patch (s about 0) the difference form rounds to just under 0 now and then on a GPU (seen on Metal), pow() of
		// that is NaN, and the sun's light with it: a black line one pixel thin across the road through the patch, as wide as the shade
		// (2 m), for the odd frame in which a row of pixels falls on it - when the camera moves against the bike, as on hard acceleration
		float gl = abs( s ) < R ? s * s / ( R + sqrt( max( 0.0, R * R - s * s ) ) ) : R;
		// an oval, not a strip: widest at the patch, narrowing towards both ends as the tread rises off the road
		float e = clamp( abs( s ) / 0.6, 0.0, 1.0 ), we = 0.85 * w * sqrt( max( 0.0, 1.0 - e * e ) );
		float c = 1.0 / ( 1.0 + pow( gl / 0.2, 1.5 ) ) * exp( -max( 0.0, abs( l ) - we ) / 0.02 ) * ( 1.0 - smoothstep( 0.45, 0.6, abs( s ) ) );
		k *= 1.0 - c * b.z;
	}
	}
	return k;
}
#endif
`;
}
/**
 * Switches the contact shade on for a world's ground: every material of
 * a mesh that takes shadows and is not a bike gets it.
 * @param {!THREE.Object3D} scene The world's scene.
 */
function contactGround(scene) {
  scene.traverse((o) => {
    // Instanced meshes (trees, rocks, grass blades): not the ground a tyre
    // stands on.
    if (!o.isMesh || !o.receiveShadow || o.isInstancedMesh) return;
    for (const m of [].concat(o.material)) {
      if (!m || m.userData.axContact ||
          !(m.isMeshStandardMaterial || m.isMeshLambertMaterial ||
            m.isMeshPhongMaterial)) {
        continue;
      }
      m.userData.axContact = true;
      m.defines = Object.assign({}, m.defines, {AX_CONTACT: ''});
      const prev = m.onBeforeCompile;
      const key = m.customProgramCacheKey();
      m.onBeforeCompile = function(sh, r) {
        if (prev) prev.call(this, sh, r);
        sh.uniforms.axCSa = CS_A;
        sh.uniforms.axCSb = CS_B;
        sh.uniforms.axCSc = CS_C;
      };
      m.customProgramCacheKey = () => key + '|axContact';
      m.needsUpdate = true;
    }
  });
}
const _cp = new THREE.Vector3();
const _cf = new THREE.Vector3();
const _co = new THREE.Vector3();
/**
 * Feeds the contact shade where every wheel of these bikes touches the
 * road. Call once a frame, after the world matrices. Up to 8 bikes: the
 * front wheel in slot 2i, the rear in 2i+1.
 * @param {!Array<?Object>} list The bikes (as built by buildBike).
 */
function contactUpdate(list) {
  const A = CS_A.value;
  const B = CS_B.value;
  const C = CS_C.value;
  B.fill(0);
  C.fill(0);
  let nb = 0;
  for (const vis of list) {
    if (nb >= CS_N / 2) break;
    if (!vis || vis.noShade || !vis.root.visible || !vis.tw || vis.crashed) {
      continue;
    }
    if (vis.tyreA[0] < 0.02 && vis.tyreA[1] < 0.02) continue;
    vis.root.getWorldPosition(_co);
    _cf.set(1, 0, 0).applyQuaternion(vis.root.quaternion);
    const yaw = Math.atan2(_cf.z, _cf.x);
    let reach = 0;
    for (let k = 0; k < 2; k++) {
      // Its slot stays empty (fade 0).
      if (vis.tyreA[k] < 0.02) continue;
      const n = nb * 2 + k;
      _cp.set(k ? -vis.hx : vis.hx, 0, 0);
      vis.root.localToWorld(_cp);
      A[n * 4] = _cp.x;
      A[n * 4 + 1] = _co.y;
      A[n * 4 + 2] = _cp.z;
      A[n * 4 + 3] = yaw;
      B[n * 4] = (k ? vis.Rr : vis.Rf) * vis.scale;
      B[n * 4 + 1] = vis.tw[k];
      B[n * 4 + 2] = vis.tyreA[k];
      B[n * 4 + 3] = vis.rider.bikeLean || 0;
      reach = Math.max(reach, Math.hypot(_cp.x - _co.x, _cp.z - _co.z));
    }
    // A wheel's shade reaches 1 m (the shader's own test): a pixel farther
    // than that plus the wheel's offset from the centre is farther than 1 m
    // from the wheel too (the margin covers the rounding of 32-bit floats).
    const r = 1 + reach + 0.02;
    C[nb * 4] = _co.x;
    C[nb * 4 + 1] = _co.y;
    C[nb * 4 + 2] = _co.z;
    C[nb * 4 + 3] = r * r;
    nb++;
  }
}

// ------------------------------------------------------------------- rider
// ---------------------------------------------------------- rider batching
function withWhite(g) {
  const n = g.attributes.position.count;
  g.setAttribute(
      'color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  return g;
}
function cylGeo(r0, r1) {
  const g = new THREE.CylinderGeometry(r1, r0, 1, 12, 1, true);
  g.translate(0, 0.5, 0);
  return withWhite(g);
}
function sphGeo() {
  return withWhite(new THREE.SphereGeometry(1, 14, 10));
}
const _bm = new THREE.Matrix4();
/**
 * The riders' limbs and joints, drawn as a few InstancedMeshes shared by
 * every rider (one per geometry key). A rider's own limb meshes stay
 * hidden and only carry the pose; flush() copies their places and colours
 * into the instances each frame.
 */
const RB = AX.RiderBatch = {
  geos: {},
  ims: {},
  shIms: {},
  entries: [],
  scene: null,
  cap: 32,
  mat: null,
  /**
   * The shared geometry for a key, made on first use.
   * @param {string} key The geometry's key.
   * @param {function(): !THREE.BufferGeometry} make Makes it.
   * @return {!THREE.BufferGeometry}
   */
  geo(key, make) {
    return this.geos[key] || (this.geos[key] = make());
  },
  /**
   * Draws a rider mesh (userData.rb: key, col, scale) as an instance from
   * now on; the mesh itself is hidden.
   * @param {!THREE.Mesh} mesh The limb or joint.
   * @param {!Object} owner The bike it belongs to.
   */
  add(mesh, owner) {
    mesh.visible = false;
    this.entries.push({
      mesh,
      owner,
      key: mesh.userData.rb.key,
      col: mesh.userData.rb.col.isColor ? mesh.userData.rb.col.clone() :
                                          lin(mesh.userData.rb.col),
      scale: mesh.userData.rb.scale || null,
    });
  },
  /**
   * Drops every mesh of a bike.
   * @param {!Object} owner The bike.
   */
  remove(owner) {
    this.entries = this.entries.filter((e) => e.owner !== owner);
  },
  /**
   * Draws both faces, or the front only. A camera that sits behind the
   * rider's arms looks into their open ends: with both faces drawn it sees
   * the inside of the sleeve instead of the road through it.
   * @param {boolean} on True for both faces.
   */
  setTwoSided(on) {
    this.twoSided = !!on;
    const sd = on ? THREE.DoubleSide : THREE.FrontSide;
    if (this.mat && this.mat.side !== sd) {
      this.mat.side = sd;
      this.mat.needsUpdate = true;
    }
  },
  /**
   * The InstancedMesh for a key, made on first use.
   * @param {string} key The geometry's key.
   * @return {!THREE.InstancedMesh}
   */
  im(key) {
    let im = this.ims[key];
    if (im) return im;
    if (!this.mat) {
      this.mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.62,
        metalness: 0,
        envMap: SHARED.env || null,
        envMapIntensity: 0.3,
        side: this.twoSided ? THREE.DoubleSide : THREE.FrontSide,
      });
    }
    im = new THREE.InstancedMesh(this.geos[key], this.mat, this.cap * 4);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.instanceColor = new THREE.InstancedBufferAttribute(
        new Float32Array(this.cap * 4 * 3), 3);
    im.count = 0;
    im.castShadow = true;
    im.frustumCulled = false;
    return (this.ims[key] = im);
  },
  /**
   * The shadow-only InstancedMesh for a key. The pieces a camera hides at
   * itself (povHide / chestHide) still throw their shadow: drawn as
   * instances of their own that are shown for the shadow pass only (a
   * shadow proxy: hookShadows), the same shapes in the same places, so the
   * same shadow as from outside.
   * @param {string} key The geometry's key.
   * @return {!THREE.InstancedMesh}
   */
  shIm(key) {
    let im = this.shIms[key];
    if (im) return im;
    im = new THREE.InstancedMesh(this.geos[key], this.mat, this.cap * 4);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Never filled (the shadow pass draws no colour), but it must be there:
    // it shares this.mat with the drawn instances, and three.js r128 keeps
    // one current program per material without checking instanceColor when
    // it draws. renderer.compile() (START from the menu on the same world)
    // goes through hidden objects too; a shadow-only piece without colours
    // met last left the limbs drawn without theirs: arms, legs and boots
    // plain white for the rest of the session (tools/ui/rider_colour).
    im.instanceColor = new THREE.InstancedBufferAttribute(
        new Float32Array(this.cap * 4 * 3), 3);
    im.count = 0;
    im.castShadow = true;
    im.receiveShadow = false;
    im.frustumCulled = false;
    im.visible = false;
    im.userData.shadowProxy = true;
    PROXIES.add(im);
    return (this.shIms[key] = im);
  },
  /**
   * Fills the instances from every rider. Call once per frame, after the
   * scene's world matrices are current.
   * @param {!THREE.Scene} scene The scene the instances are drawn in.
   */
  flush(scene) {
    if (scene !== this.scene) {
      for (const L of [this.ims, this.shIms]) {
        for (const k in L) {
          if (L[k].parent) L[k].parent.remove(L[k]);
        }
      }
      this.scene = scene;
      for (const L of [this.ims, this.shIms]) {
        for (const k in L) {
          scene.add(L[k]);
        }
      }
    }
    for (const k in this.ims) {
      this.ims[k].count = 0;
    }
    for (const k in this.shIms) {
      this.shIms[k].count = 0;
    }
    for (const e of this.entries) {
      if (!e.owner.root.visible || !e.owner.rider.group.visible) continue;
      // Cockpit cam: gloves only; chest cam: arms and legs stay in shot.
      const pv = e.owner.rider.pov;
      const hid = pv &&
          (pv === 'chest' ? e.mesh.userData.chestHide :
                            e.mesh.userData.povHide);
      // Hidden: into the shadow only.
      const im = hid ? this.shIm(e.key) : this.im(e.key);
      if (!im.parent) scene.add(im);
      if (im.count >= im.instanceMatrix.count) continue;
      if (e.scale) {
        _bm.multiplyMatrices(e.mesh.matrixWorld, e.scale);
      } else {
        _bm.copy(e.mesh.matrixWorld);
      }
      im.setMatrixAt(im.count, _bm);
      if (!hid) im.setColorAt(im.count, e.col);
      im.count++;
    }
    for (const k in this.ims) {
      this.ims[k].instanceMatrix.needsUpdate = true;
      this.ims[k].instanceColor.needsUpdate = true;
    }
    for (const k in this.shIms) {
      this.shIms[k].instanceMatrix.needsUpdate = true;
    }
  },
};

/**
 * Merges an asset's parts into one BufferGeometry.
 * @param {string} name The asset's name (AX.Assets).
 * @param {?function(string): !THREE.Color} colour Material name to a
 *     colour that multiplies the baked vertex colours; null keeps them.
 * @param {function(string): boolean=} filter Keeps parts by material name.
 * @return {?THREE.BufferGeometry} Null when the asset is missing or no
 *     part is left.
 */
function mergeAsset(name, colour, filter) {
  const md = AX.Assets && AX.Assets.get(name);
  if (!md) return null;
  const list = md.parts.filter((p) => !filter || filter(p.material.name || ''));
  let n = 0;
  let ni = 0;
  list.forEach((p) => {
    n += p.geometry.attributes.position.count;
    ni += p.geometry.index.count;
  });
  if (!n) return null;
  const P = new Float32Array(n * 3);
  const N = new Float32Array(n * 3);
  const C = new Float32Array(n * 3);
  const I = new Uint32Array(ni);
  let o = 0;
  let oi = 0;
  for (const p of list) {
    const g = p.geometry;
    const c = g.attributes.position.count;
    const cc = colour ? colour(p.material.name || '') : null;
    const gc = g.attributes.color;
    P.set(g.attributes.position.array, o * 3);
    N.set(g.attributes.normal.array, o * 3);
    for (let k = 0; k < c; k++) {
      const a = gc ? [gc.getX(k), gc.getY(k), gc.getZ(k)] : [1, 1, 1];
      C[(o + k) * 3] = a[0] * (cc ? cc.r : 1);
      C[(o + k) * 3 + 1] = a[1] * (cc ? cc.g : 1);
      C[(o + k) * 3 + 2] = a[2] * (cc ? cc.b : 1);
    }
    const ix = g.index.array;
    for (let k = 0; k < ix.length; k++) {
      I[oi + k] = ix[k] + o;
    }
    o += c;
    oi += ix.length;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  geo.setIndex(new THREE.BufferAttribute(I, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds the rider: torso and helmet as meshes of their own, limbs and
 * joints through AX.RiderBatch, set in the default pose.
 * @param {!Object} spec The bike's spec (spec.style: fairing, model).
 * @param {!Object} rider The rider (suit, c2, helmet colours).
 * @param {!Object} mats The bike's shared materials (suit, gloss, visor).
 * @param {*} numTex The start-number texture.
 * @param {!Object} bars Where the handlebar is (barX, barY, barZ).
 * @return {!Object} The rig that poseRider poses.
 */
function buildRider(spec, rider, mats, numTex, bars) {
  const g = new THREE.Group();
  const naked = spec.style.fairing === 'naked';
  const fit =
      SPRUNG[spec.style.model] ? SPRUNG[spec.style.model].fit || null : null;
  const suit = lin(rider.suit);
  const dark = lin(0x16171a);
  const accent = lin(rider.c2);
  const helmetC = lin(rider.helmet);
  // Torso (built along +Y, hips at the origin).
  const tb = new GeoBuilder();
  const L = 0.5;
  const tors = loft(
      [
        {x: -0.04, y: 0, w: 0.10, ht: 0.07},
        {x: 0.0, y: 0, w: 0.165, ht: 0.105, e: 2.4},
        {x: 0.16, y: 0.005, w: 0.15, ht: 0.10, e: 2.4},
        {x: 0.33, y: 0.01, w: 0.185, ht: 0.11, e: 2.6},
        {x: 0.45, y: 0.012, w: 0.19, ht: 0.10, e: 2.6},
        {x: 0.52, y: 0.01, w: 0.12, ht: 0.07},
        {x: 0.55, y: 0.01, w: 0.05, ht: 0.03},
      ],
      18);
  // +X -> +Y, section "up" (+y) -> -X (the rider's back faces -X; fixed
  // below).
  tors.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
  tb.add(tors, null, suit);
  // Aero hump on the back (back = local -X after the torso is pitched
  // forward).
  tb.add(
      loft(
          [
            {x: 0.2, y: 0, w: 0.03, ht: 0.02},
            {x: 0.3, y: 0, w: 0.085, ht: 0.06, e: 2.2},
            {x: 0.44, y: 0, w: 0.075, ht: 0.07, e: 2.2},
            {x: 0.53, y: 0, w: 0.03, ht: 0.03},
          ],
          12),
      M(-0.085, 0, 0, 0, 0, Math.PI / 2), accent);
  tb.add(roundedBox(0.03, 0.2, 0.3, 0.012, 2), M(-0.06, 0.02, 0), dark);
  // Blender-made rider parts (AX.Assets), when loaded.
  const RM = AX.Assets && AX.Assets.has('rider/torso');
  const pick = (n) => /accent/.test(n) ? accent :
      /dark/.test(n)                   ? dark :
      /shell/.test(n)                  ? helmetC :
                                         suit;
  const torso = new THREE.Mesh(
      RM ? mergeAsset('rider/torso', pick) : tb.build(), mats.suit);
  g.add(torso);
  // Lettering across the back, laid onto the leathers.
  const backWord = new THREE.Mesh(
      conformStrip(
          torso, V3(-0.118, 0.275, 0), V3(0, 0, 1), V3(0, 1, 0), 0.27, 0.27 / 4,
          16, 0.0022),
      new THREE.MeshStandardMaterial({
        map: wordTexture('#f3f3f0'),
        transparent: true,
        roughness: 0.7,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }));
  backWord.castShadow = false;
  torso.add(backWord);
  // Helmet.
  const hb = new GeoBuilder();
  hb.add(
      new THREE.SphereGeometry(0.162, 26, 20),
      M(0, 0, 0, 0, 0, 0, 1.12, 0.98, 0.94), helmetC);
  // Spoiler.
  hb.add(
      loft(
          [
            {x: -0.2, y: 0.03, w: 0.02, ht: 0.01},
            {x: -0.12, y: 0.05, w: 0.07, ht: 0.03},
            {x: 0.0, y: 0.06, w: 0.08, ht: 0.03},
          ],
          10),
      null, accent);
  // Chin bar.
  hb.add(roundedBox(0.1, 0.07, 0.2, 0.03, 3), M(0.1, -0.075, 0), dark);
  const helmet = new THREE.Group();
  if (RM) {
    helmet.add(new THREE.Mesh(
        mergeAsset('rider/helmet', pick, (n) => !/visor/.test(n)), mats.gloss));
    helmet.add(new THREE.Mesh(
        mergeAsset('rider/helmet', null, (n) => /visor/.test(n)), mats.visor));
  } else {
    helmet.add(new THREE.Mesh(hb.build(), mats.gloss));
    const visor = new THREE.Mesh(
        new THREE.SphereGeometry(0.1645, 22, 12, -0.95, 1.9, 1.12, 0.6),
        mats.visor);
    visor.rotation.y = Math.PI;
    visor.scale.set(1.12, 0.98, 0.94);
    helmet.add(visor);
  }
  g.add(helmet);
  // Limbs: tapered cylinders (unit length along +Y) and joint spheres, drawn
  // through AX.RiderBatch (a few InstancedMeshes shared by every rider);
  // these meshes only carry the pose.
  const LIMB = {
    '0.074:0.062': 'uparm',
    '0.062:0.05': 'foarm',
    '0.104:0.08': 'thigh',
    '0.078:0.06': 'shin',
  };
  const limb = (r0, r1, col) => {
    const lm = RM && LIMB[r0 + ':' + r1];
    const key = lm ? 'rider:' + lm : 'cyl:' + r0 + ':' + r1;
    const m = new THREE.Mesh(
        RB.geo(
            key,
            () => lm ?
                mergeAsset('rider/' + lm, null, (n) => !/dark|accent/.test(n)) :
                cylGeo(r0, r1)),
        mats.suit);
    m.userData.rb = {key, col};
    g.add(m);
    // Panels in the suit's second colour (shoulders, knees, cuffs): their own
    // instances too.
    if (lm &&
        AX.Assets.get('rider/' + lm)
            .parts.some((q) => /accent/.test(q.material.name || ''))) {
      const ak = 'rider:' + lm + ':accent';
      const c = new THREE.Mesh(
          RB.geo(
              ak,
              () => mergeAsset('rider/' + lm, null, (n) => /accent/.test(n))),
          mats.suit);
      c.userData.rb = {key: ak, col: accent};
      m.add(c);
    }
    // Boots and gloves: their own instances (always dark), riding along as
    // children of the limb.
    if (lm && (lm === 'shin' || lm === 'foarm')) {
      const dk = 'rider:' + lm + ':dark';
      const c = new THREE.Mesh(
          RB.geo(
              dk, () => mergeAsset('rider/' + lm, null, (n) => /dark/.test(n))),
          mats.suit);
      c.userData.rb = {key: dk, col: lm === 'shin' ? 0x1b1c20 : 0x222327};
      m.add(c);
    }
    return m;
  };
  // Gloves and boots: modelled, sitting in bike axes on the hand / ankle
  // point. Main part in `col`; protectors ride along as children: panels in
  // the rider's second colour (knuckles, heel cup), hard sliders in grey
  // (sole, knee puck).
  const SLIDER = 0x3d3f45;
  const part = (name, col, fb) => {
    if (!(RM && AX.Assets.has('rider/' + name))) return fb();
    const names =
        AX.Assets.get('rider/' + name).parts.map((q) => q.material.name || '');
    const has = (re) => names.some((n) => re.test(n));
    const plain = (n) => !/accent|slider/.test(n);
    const key = 'rider:' + name;
    const m = has({test: plain}) ?
        new THREE.Mesh(
            RB.geo(key, () => mergeAsset('rider/' + name, null, plain)),
            mats.suit) :
        new THREE.Group();
    if (m.isMesh) m.userData.rb = {key, col};
    g.add(m);
    for (const [re, tag, c2] of [
             [/accent/, ':accent', accent], [/slider/, ':slider', SLIDER]]) {
      if (has(re)) {
        const c = new THREE.Mesh(
            RB.geo(
                key + tag,
                () => mergeAsset('rider/' + name, null, (n) => re.test(n))),
            mats.suit);
        c.userData.rb = {key: key + tag, col: c2};
        m.add(c);
      }
    }
    return m;
  };
  const ball = (r, col, sx, sy, sz) => {
    const m = new THREE.Mesh(RB.geo('sph', sphGeo), mats.suit);
    m.userData.rb = {
      key: 'sph',
      col,
      scale: new THREE.Matrix4().makeScale(
          r * (sx || 1), r * (sy || 1), r * (sz || 1)),
    };
    g.add(m);
    return m;
  };
  const parts = {arms: [], legs: []};
  const HANDS = RM && AX.Assets.has('rider/gloveR') &&
      AX.Assets.has('rider/fingersR') && AX.Assets.has('rider/tipsR');
  for (let s = 0; s < 2; s++) {
    // Hands: a glove closed round the grip (right and left are mirror
    // images); index and middle finger are a piece of their own, hinged on
    // the knuckle line.
    const hn = s ? 'R' : 'L';
    const hand = part(
        'glove' + hn, 0x1b1c20,
        () => part('glove', 0x1b1c20, () => ball(0.06, dark, 1.3, 0.85, 1)));
    const fingers = HANDS ? part('fingers' + hn, 0x1b1c20, () => null) : null;
    const tips = HANDS ? part('tips' + hn, 0x1b1c20, () => null) : null;
    if (fingers) {
      hand.add(fingers);
      fingers.position.set(HAND.kn[0], HAND.kn[1], 0);
      fingers.add(tips);
      tips.position.set(HAND.l1, 0, 0);
    }
    parts.arms.push({
      up: limb(0.074, 0.062, suit),
      lo: limb(0.062, 0.05, suit),
      sh: ball(
          HANDS  ? 0.070 :
              RM ? 0.074 :
                   0.084,
          accent),
      el: ball(
          HANDS  ? 0.052 :
              RM ? 0.058 :
                   0.064,
          suit),
      hand,
      fingers,
      tips,
    });
    parts.legs.push({
      up: limb(0.104, 0.08, suit),
      lo: limb(0.078, 0.06, suit),
      hip: ball(0.104, suit),
      kn: ball(RM ? 0.076 : 0.084, accent),
      puck: part('kneepuck', SLIDER, () => null),
      foot: part('boot', 0x1b1c20, () => ball(0.064, dark, 2.0, 0.85, 1)),
    });
  }
  // Helmet cam (povHide): the forearms and gloves stay visible.
  const hideIn = (o) => {
    o.userData.povHide = true;
    o.children.forEach(hideIn);
  };
  // A camera set back (fit.pov) sees the legs: the boot coming off the peg
  // is part of the picture, so only the hips are hidden.
  for (const L of parts.legs) {
    (fit && fit.pov ? [L.hip] : [
      L.up,
      L.lo,
      L.hip,
      L.kn,
      L.foot,
      L.puck,
    ]).forEach((o) => o && hideIn(o));
  }
  // The forearms stay in view, whole, from the elbow to the glove; upper
  // arms and shoulders sit beside the camera.
  for (const A of parts.arms) {
    [A.up, A.sh].forEach(hideIn);
  }
  // Chest cam (chestHide): shoulders and hips are right beside / behind
  // it.
  for (const A of parts.arms) {
    A.sh.userData.chestHide = true;
  }
  for (const L of parts.legs) {
    L.hip.userData.chestHide = true;
  }
  const hideChest = (o) => {
    o.userData.chestHide = true;
    o.children.forEach(hideChest);
  };
  // Sport bike: knees and upper arms are right beside the chest cam; the
  // forearms and gloves stay in shot.
  if (fit && fit.chestLegs === false) {
    for (const L of parts.legs) {
      [L.up, L.kn, L.puck].forEach((o) => o && hideChest(o));
    }
    for (const A of parts.arms) {
      hideChest(A.up);
    }
  }
  const rig = {
    group: g,
    torso,
    helmet,
    parts,
    naked,
    bars,
    fit,
    hands: HANDS,
    roll: [0, 0],
    pull: [0, 0],
    twist: 0,
    lever: [0.051, -0.016],
    leverTo: null,
    pov: false,
    hang: 0,
    tuck: 0,
    sit: 0,
    kneeOut: 0,
    headYaw: 0,
    kneeDown: [false, false],
    elbowDown: [false, false],
    footDown: [false, false],
    dangle: 0,
    J: {H: V3(), S: V3(), head: V3(), a: V3(), b: V3(), c: V3(), pole: V3()},
  };
  poseRider(rig, {lean: 0, tuck: 0, sit: 0, steer: 0}, 1);
  return rig;
}
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _m4 = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
// How far the elbow may reach out to the asphalt: hung right off and
// leaned far over, or holding up a front that slips away (save). It comes
// in by degrees with the lean and the hang-off (a switch here made the arm
// jump).
const elbowReach = (inside, inLean, save) => (0.62 + 0.3 * save) *
    Math.max(
        smoothstep(0.7, 0.9, inside) * smoothstep(0.92, 1.08, inLean),
        smoothstep(0.2, 0.4, save) * smoothstep(0.3, 0.5, inside) *
            smoothstep(0.62, 0.78, inLean));
// The points of a rider part (o: the boot, the knee puck, the arm at the
// elbow, with their pieces) in its own frame: the vertices it is drawn
// with (AX.RiderBatch's geometry, its instance scale and the piece's
// place), at most ~300 a piece; cached on the part.
const _pv = new THREE.Vector3();
function partPts(o) {
  if (o.userData.pts) return o.userData.pts;
  const out = [];
  o.traverse((m) => {
    if (!m.isMesh) return;
    const rb = m.userData.rb;
    const g = rb ? RB.geos[rb.key] : m.geometry;
    const P = g && g.attributes.position;
    if (!P) return;
    m.updateMatrix();
    const M = new THREE.Matrix4();
    for (let q = m; q && q !== o; q = q.parent) {
      M.premultiply(q.matrix);
    }
    if (rb && rb.scale) M.multiply(rb.scale);
    const st = Math.max(1, Math.floor(P.count / 300));
    for (let k = 0; k < P.count; k += st) {
      _pv.fromBufferAttribute(P, k).applyMatrix4(M);
      out.push(_pv.x, _pv.y, _pv.z);
    }
  });
  return (o.userData.pts = new Float32Array(out));
}
// The ground on the side being posed, as a plane in the rider's own frame:
// a point p lies h = n·p + b over it (GP = [nx, ny, nz, b]). On a track
// syncBike works it out from the surface as drawn and the bike's frames as
// they stand (rig.gp, groundPlanes); else the bike's own plane, leaned by
// phi (the studio, the photo set).
const GP = [0, 1, 0, 0];
function groundSide(rig, s, phi) {
  const g = rig.gp && rig.gp[s];
  if (g) {
    GP[0] = g[0];
    GP[1] = g[1];
    GP[2] = g[2];
    GP[3] = g[3];
  } else {
    GP[0] = 0;
    GP[1] = Math.cos(phi);
    GP[2] = -Math.sin(phi);
    GP[3] = 0;
  }
}
const gh = (x, y, z) => GP[0] * x + GP[1] * y + GP[2] * z + GP[3];
// A point held out of the road by d: moved square to the ground, the
// shortest way. Not sideways only (out along the bike's z): that takes
// d / sin lean, so as the bike came up the knee on the road slid out ever
// faster (4 cm a frame) and then sprang up as it left it.
const lift = (p, d) => {
  const k = d / (GP[0] * GP[0] + GP[1] * GP[1] + GP[2] * GP[2]);
  p.x += GP[0] * k;
  p.y += GP[1] * k;
  p.z += GP[2] * k;
};
// How far the boot (turned toe down by rot about z) reaches below the
// ankle point _b, square to the ground, where poseRider puts it
// (_b + (0.03, -0.01, 0)).
function bootBelow(Lg, rot) {
  const P = partPts(Lg.foot);
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  let d = 0;
  for (let k = 0; k < P.length; k += 3) {
    const x = P[k];
    const y = P[k + 1];
    d = Math.max(
        d,
        -(GP[0] * (0.03 + x * cr - y * sr) + GP[1] * (-0.01 + x * sr + y * cr) +
          GP[2] * P[k + 2]));
  }
  return d;
}
// The knee slider's lowest point over the ground (turned by setKnee at the
// knee J), lifted out of it: with the knee joint held at its margin the
// slider can still reach 2-3 cm lower as the leg turns; the knee then goes
// out so far that the slider just touches.
const _pq = new THREE.Vector3();
function puckClear(Lg, J, phi) {
  if (!Lg.puck || Math.abs(phi) < 0.05 || Math.abs(GP[2]) < 0.04) return;
  const P = partPts(Lg.puck);
  let h = 1e9;
  for (let k = 0; k < P.length; k += 3) {
    _pq.set(P[k], P[k + 1], P[k + 2]).applyQuaternion(Lg.puck.quaternion);
    h = Math.min(h, gh(J.x + _pq.x, J.y + _pq.y, J.z + _pq.z));
  }
  if (h < 0) lift(J, -h);
}
// The arm at the elbow as it is drawn (the upper arm, the forearm, the
// elbow's ball and their cuffs): its lowest point over the ground. The
// elbow's reach for the road aims at that point, not at a joint 7 cm up:
// that margin, found against an older ground plane 1.4 cm and more under
// the asphalt you see, left the arm hovering 2.4 cm over the real ground
// while its scrape line was drawn.
function armLow(A) {
  let h = 1e9;
  for (const o of [A.up, A.lo, A.el]) {
    o.updateMatrix();
    const P = partPts(o);
    const e = o.matrix.elements;
    for (let k = 0; k < P.length; k += 3) {
      const x = P[k];
      const y = P[k + 1];
      const z = P[k + 2];
      h = Math.min(
          h,
          gh(e[0] * x + e[4] * y + e[8] * z + e[12],
             e[1] * x + e[5] * y + e[9] * z + e[13],
             e[2] * x + e[6] * y + e[10] * z + e[14]));
    }
  }
  return h;
}
const setArm = (A, sh, J, wr) => {
  setLimb(A.up, sh, J);
  setLimb(A.lo, J, wr);
  A.el.position.copy(J);
};
// The elbow's margin for clearGround: how far the arm reaches below the
// elbow joint as it is posed now (+ 1 mm).
function elbowMargin(A, sh, J, wr, phi, reach) {
  // clearGround does not look at the margin then.
  if (Math.abs(phi) < 0.05 || Math.abs(GP[2]) < 0.04 ||
      (!reach && gh(J.x, J.y, J.z) > 0.3)) {
    return 0.07;
  }
  setArm(A, sh, J, wr);
  return gh(J.x, J.y, J.z) - armLow(A) + 0.001;
}
// ... and never into the road: what the joint's move leaves (the arm turns
// a little with it) is pushed out, only out.
function elbowSettle(A, J, sh, wr, phi) {
  if (Math.abs(phi) < 0.05 || Math.abs(GP[2]) < 0.04 ||
      gh(J.x, J.y, J.z) > 0.2) {
    return;
  }
  for (let it = 0; it < 2; it++) {
    const h = armLow(A);
    if (h >= 0) return;
    lift(J, -h);
    setArm(A, sh, J, wr);
  }
}
// RS: the rig whose reach clearGround eases (rig.rw: per joint, how far the
// reach has taken it this frame and how fast it moves) and the frame's
// time (from poseRider's k). The reach comes in and goes as a swell of
// about a quarter of a second: a critically damped follow (smooth in its
// speed too: it starts and stops gently), not in the two or three frames
// its window takes at a quick flick (the elbow went 12 cm in one frame,
// the knee 5). A joint that would end up in the road is still held out at
// once.
// RW_T: the follow's time scale [s] (40 % of the way in 0.1 s, 75 % in
// 0.2 s, 90 % in 0.3 s).
const RS = {
  rig: null,
  dt: 0,
};
const RW_T = 0.15;
// Critically damped follow (rw[key]: [where, speed]); exp(-x) is
// approximated (under 0.1 % off at 60 Hz, about 1 % at 0.1 s frames).
// RS.dt = 0 (paused: k = 0) holds the joint where it is, its speed kept
// for when the game goes on; RS.dt = Infinity (k = 1: the studio's set
// pose) or a frame over a second puts it on its target at once.
function follow(rw, key, target) {
  const st = rw[key] || (rw[key] = [0, 0]);
  if (RS.dt === 0) return st[0];
  if (!(RS.dt <= 1)) {
    st[0] = target;
    st[1] = 0;
    return target;
  }
  const om = 2 / RW_T;
  const x = om * RS.dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const ch = st[0] - target;
  const tmp = (st[1] + om * ch) * RS.dt;
  st[1] = (st[1] - om * tmp) * e;
  st[0] = target + (ch + tmp) * e;
  return st[0];
}
// Keeps joint p at least `margin` over the ground once the bike is leaned
// (for the knee: the slider just touches). With `reach` the rider puts the
// knee (or elbow) down; `key`: its eased reach in rig.rw; `soft`: no hard
// lift out of the road. Returns whether the slider / elbow is on the
// asphalt.
function clearGround(p, phi, margin, reach, key, soft) {
  const rw = RS.rig && key ? RS.rig.rw : null;
  // |nz| small: the ground leans with the bike, nothing to reach.
  if (Math.abs(phi) < 0.05 || Math.abs(GP[2]) < 0.04) {
    // A reach still under way eases off.
    if (rw && rw[key]) p.z += follow(rw, key, 0);
    return false;
  }
  // zAt(m): the z at which p is m over the ground.
  const h = gh(p.x, p.y, p.z);
  const zAt = (m) => (m - GP[3] - GP[0] * p.x - GP[1] * p.y) / GP[2];
  // Reach: the rider puts the knee (or elbow) down, so pull the joint out
  // until it just touches. The limb goes out gradually as the lean comes,
  // the last bit of the way only once it is nearly there, never in one jump.
  const w = reach && h > margin ?
      1 - smoothstep(reach * 0.55, reach, Math.abs(zAt(margin))) :
      0;
  const dz = w > 0 ? (zAt(margin) - p.z) * w : 0;
  let moved = dz;
  if (rw) moved = follow(rw, key, dz);
  p.z += moved;
  const h2 = gh(p.x, p.y, p.z);
  // Never into the road (also where the eased reach overshoots).
  if (h2 < margin && !soft) lift(p, margin - h2);
  if (reach && h > margin) return w > 0.97 && Math.abs(moved - dz) < 0.005;
  // The slider / elbow is on the asphalt.
  return h2 < margin + 0.012;
}
// The knee slider sits on the outside of the knee: +x the way the kneecap
// points (away from the bend), y along the leg, z out.
const _kf = new THREE.Vector3();
const _ku = new THREE.Vector3();
const _ko = new THREE.Vector3();
const _km = new THREE.Matrix4();
function setKnee(Lg, hip, knee, foot, sg) {
  if (!Lg.puck) return;
  // _ku: along the leg, towards the hip.
  _kf.subVectors(hip, knee).normalize();
  _ko.subVectors(foot, knee).normalize();
  _ku.subVectors(_kf, _ko).normalize();
  _kf.add(_ko).negate();
  if (_kf.lengthSq() < 1e-6) _kf.set(1, 0, 0);
  _kf.normalize();
  // Left leg: the same puck turned over, so its outside is the rider's
  // left.
  if (sg < 0) _ku.negate();
  _ko.crossVectors(_kf, _ku).normalize();
  _kf.crossVectors(_ku, _ko).normalize();
  _km.makeBasis(_kf, _ku, _ko);
  Lg.puck.quaternion.setFromRotationMatrix(_km);
  Lg.puck.position.copy(knee);
}
function setLimb(mesh, a, b) {
  _d.subVectors(b, a);
  const len = _d.length() || 1e-4;
  mesh.position.copy(a);
  mesh.quaternion.setFromUnitVectors(_up, _d.multiplyScalar(1 / len));
  mesh.scale.set(1, len, 1);
}
// Two-bone IK: the middle joint between a and b (bone lengths l1, l2),
// bent towards pole, into out. soft: near full stretch the joint would
// swing out fast (its height goes as the square root of what is left of
// the stretch), so the reach is eased into it over the last `soft`
// metres: a leg let down to the road no longer throws its knee in a frame
// or two.
function ik(a, b, l1, l2, pole, out, soft) {
  _d.subVectors(b, a);
  let dist = _d.length();
  const dn = _d.multiplyScalar(1 / (dist || 1));
  if (soft) {
    const mx = l1 + l2 - 0.005;
    const k0 = mx - soft;
    if (dist > k0) dist = mx - soft * Math.exp(-(dist - k0) / soft);
  }
  dist = clamp(dist, Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.005);
  const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _c.copy(pole).addScaledVector(dn, -pole.dot(dn));
  if (_c.lengthSq() < 1e-8) _c.set(0, 1, 0);
  _c.normalize();
  return out.copy(a).addScaledVector(dn, x).addScaledVector(_c, h);
}
// For poseRider (below): st = {lean [-1..1, normalised hang-off], tuck
// 0..1, sit 0..1 (upright under braking), steer}; k = smoothing blend 0..1.
// HAND, the modelled hand (tools/blender_rider.py): where its knuckle line
// (kn) and its wrist lie relative to the grip's axis, the angle at which
// the wrist leaves it (wa), the two joints of the lever fingers (l1, and
// l2 / ca: how far and in which direction the crook of the finger lies
// from the middle joint), how far a pulled lever comes towards the grip
// under the fingers (travel), where the crook lies when the fingers are
// closed round the grip instead (wrap), and the forearm's length from
// elbow to wrist (fore; shorter since the hand is a piece of its own).
const HAND = {
  kn: [0.01537, 0.02459],
  wrist: [-0.088, 0.043],
  wa: Math.atan2(0.043, -0.088),
  l1: 0.045,
  l2: Math.hypot(0.0072, 0.0274),
  ca: Math.atan2(-0.0274, 0.0072),
  travel: 0.022,
  wrap: [0.0149, -0.0134],
  fore: 0.215,
};
const _hx = new THREE.Vector3();
const _hy = new THREE.Vector3();
const _hz = new THREE.Vector3();
const _hw = new THREE.Vector3();
/**
 * Poses the rider for one frame: hang-off, tuck and sit, the arms on the
 * grips and the fingers on the levers, the legs on the pegs or off them; the
 * knees, elbows and boots reach for the ground as drawn but never go into it.
 * @param {!Object} rig The rider rig (buildRider).
 * @param {!Object} st The pose wanted: lean (hang-off, -1..1), tuck 0..1,
 *     sit 0..1 (upright under braking), steer; optional dangle, legs,
 *     throttle, brake, clutch (0..1 each), save and sway.
 * @param {number} k Smoothing blend 0..1 for this frame, 1 - exp(-9 dt):
 *     1 sets the pose at once (as when the rig is built), 0 holds it
 *     (paused).
 */
function poseRider(rig, st, k) {
  // RS.dt: the frame's time, got back from k = 1 - exp(-9 dt).
  RS.rig = rig;
  RS.dt = k >= 1 ? Infinity : k > 0 ? -Math.log(1 - k) / 9 : 0;
  if (!rig.rw) rig.rw = {};
  rig.twist = lerp(rig.twist, st.throttle || 0, Math.min(1, k * 1.6));
  rig.pull[1] = lerp(rig.pull[1], st.brake || 0, Math.min(1, k * 2));
  rig.pull[0] = lerp(rig.pull[0], st.clutch || 0, Math.min(1, k * 2.4));
  rig.hang = lerp(rig.hang, st.lean, k);
  rig.tuck = lerp(rig.tuck, st.tuck, k);
  rig.sit = lerp(rig.sit, st.sit, k);
  rig.dangle = lerp(rig.dangle || 0, st.dangle || 0, k * 0.6);
  rig.save = lerp(rig.save || 0, st.save || 0, k * 1.5);
  // The rear wandering under him (syncBike): his upper body stays on the
  // line, a moment late.
  rig.sway = lerp(rig.sway || 0, st.sway || 0, Math.min(1, k * 0.7));
  // His weight has gone to the other side: the loose leg is pulled in at
  // once, before it ends up across the bike (not while paused, k = 0).
  if (k > 0 && rig.dangle * rig.hang < 0 && Math.abs(rig.hang) > 0.15) {
    rig.dangle *= 0.7;
  }
  const h = rig.hang;
  const ah = Math.abs(h);
  const tk = rig.tuck;
  const si = rig.sit;
  const J = rig.J;
  const nk = rig.naked;
  const bars = rig.bars;
  const F = rig.fit;
  const mt = !!F && F.style === 'motard';
  // Hips slide to the inside, the torso follows further, the head leads into
  // the corner. Supermoto: he slides to the outer edge of the seat instead of
  // hanging off.
  if (mt) {
    J.H.set(F.hip[0] + ah * 0.03, F.hip[1] - ah * 0.01, -h * 0.055);
  } else {
    J.H.set(F ? F.hip[0] : -0.3, (F ? F.hip[1] : 0.86) - ah * 0.02, h * 0.17);
  }
  const sw = rig.sway;
  J.H.z += sw * 0.6;
  // Hips to shoulders is 0.52 m, as on a real rider.
  const sx = F ? lerp(F.sh[0], F.sh[2], tk) - si * 0.04 :
      nk       ? lerp(-0.03, 0.07, tk) - si * 0.04 :
                 lerp(0.14, 0.24, tk) - si * 0.1;
  const sy = F ? lerp(F.sh[1], F.sh[3], tk) + si * 0.03 :
      nk       ? lerp(1.30, 1.21, tk) + si * 0.03 :
                 lerp(1.15, 1.04, tk) + si * 0.1 - ah * 0.03;
  if (mt) {
    J.S.set(sx + ah * 0.03, sy - ah * 0.015, -h * 0.2);
  } else {
    J.S.set(sx + ah * 0.02, sy - ah * 0.04, h * 0.27);
  }
  J.S.z += sw * 1.6;
  // Torso basis: Y along the spine, Z to the rider's right (rolled a little
  // into the corner).
  _y.subVectors(J.S, J.H).normalize();
  _z.set(0, mt ? h * 0.1 : -h * 0.25, 1).normalize();
  _x.crossVectors(_y, _z).normalize();
  _z.crossVectors(_x, _y).normalize();
  _m4.makeBasis(_x, _y, _z);
  rig.torso.quaternion.setFromRotationMatrix(_m4);
  rig.torso.position.copy(J.H);
  rig.torso.scale.set(1, J.S.distanceTo(J.H) / 0.52, 1);
  // The helmet sits on the neck: its socket (a point inside the bottom
  // opening, a little behind the middle) is put on the top of the neck,
  // whichever way the head is turned, so the neck always runs up into the
  // helmet and never stands beside it.
  rig.helmet.rotation.set(
      -h * (mt ? 0.28 : 0.45) + sw * 0.8, -h * 0.3 + sw * 1.4,
      lerp(nk ? -0.13 : -0.2, -0.42, tk) + si * 0.15, 'YXZ');
  J.head.set(-0.022, -0.092, 0)
      .applyQuaternion(rig.helmet.quaternion)
      .negate()
      .add(J.H)
      .addScaledVector(_x, 0.048)
      .addScaledVector(_y, 0.615 * J.S.distanceTo(J.H) / 0.52);
  J.head.z += h * 0.03;
  rig.helmet.position.copy(J.head);
  for (let s = 0; s < 2; s++) {
    const sg = s === 0 ? -1 : 1;
    const inside = sg * h > 0 ? Math.abs(h) : 0;
    const outside = sg * h < 0 ? Math.abs(h) : 0;
    const ph = rig.bikeLean || 0;
    const inLean = ph * sg > 0 ? Math.abs(ph) : 0;
    // The ground this side's knee, elbow and boot reach for (clearGround).
    groundSide(rig, s, ph);
    // Arm.
    const A = rig.parts.arms[s];
    _a.copy(J.S).addScaledVector(_z, sg * 0.192).addScaledVector(_y, -0.045);
    // gripAt: the grips where the turned bars have taken them.
    if (rig.gripAt) {
      rig.gripAt(_b, sg);
    } else {
      _b.set(bars.barX, bars.barY + 0.02, sg * bars.barZ);
    }
    // Elbow pole. Supermoto: elbows high and wide.
    rig.poleTmp = _d;
    const pole = mt ?
        J.pole.set(-0.3, -0.18 - inside * 0.25, sg * (1.1 + inside * 0.2))
        // Wide bars: elbows out and up, ready to push.
        :
        nk ?
        J.pole.set(
            -0.42, -0.72 - inside * 0.3, sg * (0.82 + tk * 0.1 + inside * 0.3))
        // Sport bike: hanging off, the outside arm reaches across the tank;
        // its elbow comes up and out, over the tank instead of through it.
        :
        J.pole.set(
            -0.5, -1.0 - inside * 0.3 + outside * 1.4,
            sg * (0.42 + tk * 0.1 + inside * 0.3 + outside * 0.6));
    if (rig.hands) {
      // The hand is closed round the grip: z along the grip's axis, x ahead,
      // y up, rolled about the grip so that its wrist lines up with the
      // forearm (the right hand rolls further with the throttle). The arm
      // reaches for the wrist, not for the grip.
      if (rig.gripFrame) {
        rig.gripFrame(_b, _hz, sg);
      } else {
        _hz.set(0, 0, 1);
      }
      _hx.set(1, 0, 0).addScaledVector(_hz, -_hz.x).normalize();
      _hy.crossVectors(_hz, _hx);
      const r = rig.roll[s] + (s === 1 ? rig.twist * 0.42 : 0);
      const cr = Math.cos(r);
      const sr = Math.sin(r);
      _hw.copy(_b)
          .addScaledVector(_hx, HAND.wrist[0] * cr - HAND.wrist[1] * sr)
          .addScaledVector(_hy, HAND.wrist[0] * sr + HAND.wrist[1] * cr);
      ik(_a, _hw, 0.285, HAND.fore, pole, J.c);
      const er = elbowReach(inside, inLean, rig.save);
      rig.elbowDown[s] =
          clearGround(
              J.c, ph, elbowMargin(A, _a, J.c, _hw, ph, er), er, 'e' + s) &&
          inside > 0.5 - 0.25 * rig.save;
      // The wrist takes up the rest. The roll's easing is commented out, so
      // `want` is not applied:
      // rig.roll[s] = lerp(rig.roll[s], want, Math.min(1, k * 1.5));
      _d.subVectors(J.c, _hw);
      const want = clamp(
          AX.wrapAngle(Math.atan2(_d.dot(_hy), _d.dot(_hx)) - HAND.wa) * 0.7,
          -0.8, 1.2);
      setLimb(A.up, _a, J.c);
      setLimb(A.lo, J.c, _hw);
      A.sh.position.copy(_a);
      A.el.position.copy(J.c);
      A.hand.position.copy(_b);
      elbowSettle(A, J.c, _a, _hw, ph);
      _x.copy(_hx).multiplyScalar(cr).addScaledVector(_hy, sr);
      _d.copy(_hy).multiplyScalar(cr).addScaledVector(_hx, -sr);
      _m4.makeBasis(_x, _d, _hz);
      A.hand.quaternion.setFromRotationMatrix(_m4);
      if (A.fingers) {
        // Index and middle finger lie on the lever: two joints, bent so that
        // the crook of the finger stays on the lever wherever the hand has
        // rolled and however far the lever is pulled (rig.pull: 0..1, the
        // lever comes that much of its way to the grip).
        const L = rig.lever;
        const T = rig.leverTo;
        const pl = rig.pull[s];
        const kx = HAND.kn[0] * cr - HAND.kn[1] * sr;
        const ky = HAND.kn[0] * sr + HAND.kn[1] * cr;
        let lx = T ? L[0] + (T[0] - L[0]) * pl : L[0] - pl * HAND.travel;
        let ly = T ? L[1] + (T[1] - L[1]) * pl : L[1] + pl * 0.004;
        // A hand rolled so far round the grip that the lever is out of reach
        // closes its fingers round the grip like the other two.
        const far = smoothstep(0.074, 0.082, Math.hypot(lx - kx, ly - ky));
        if (far > 0) {
          lx += (HAND.wrap[0] * cr - HAND.wrap[1] * sr - lx) * far;
          ly += (HAND.wrap[0] * sr + HAND.wrap[1] * cr - ly) * far;
        }
        const dx = lx - kx;
        const dy = ly - ky;
        const dd = Math.hypot(dx, dy);
        const dc = clamp(dd, 0.024, HAND.l1 + HAND.l2 - 0.002);
        const t1 = Math.atan2(dy, dx) +
            Math.acos(clamp(
                (HAND.l1 * HAND.l1 + dc * dc - HAND.l2 * HAND.l2) /
                    (2 * HAND.l1 * dc),
                -1, 1));
        const px = kx + HAND.l1 * Math.cos(t1);
        const py = ky + HAND.l1 * Math.sin(t1);
        const t2 = Math.atan2(ky + dy * dc / dd - py, kx + dx * dc / dd - px) -
            HAND.ca;
        A.fingers.rotation.z = t1 - r;
        A.tips.rotation.z = t2 - t1;
      }
      // The torso's forward axis, borrowed above, back for the legs.
      _x.crossVectors(_y, _z).normalize();
    } else {
      ik(_a, _b, 0.285, 0.275, pole, J.c);
      const er = elbowReach(inside, inLean, rig.save);
      rig.elbowDown[s] =
          clearGround(
              J.c, ph, elbowMargin(A, _a, J.c, _b, ph, er), er, 'e' + s) &&
          inside > 0.5 - 0.25 * rig.save;
      setLimb(A.up, _a, J.c);
      setLimb(A.lo, J.c, _b);
      A.sh.position.copy(_a);
      A.el.position.copy(J.c);
      A.hand.position.copy(_b);
      elbowSettle(A, J.c, _a, _b, ph);
    }
    // Leg.
    const Lg = rig.parts.legs[s];
    _a.copy(J.H).addScaledVector(_z, sg * 0.105);
    _a.y -= 0.03;
    const fx = F ? F.foot[0] : -0.25;
    const fy = F ? F.foot[1] : 0.48;
    const fz = F ? F.foot[2] : 0.18;
    _b.set(fx, fy, sg * fz);
    // MotoGP leg dangle on the brakes.
    let dg = sg * rig.dangle > 0 ? Math.abs(rig.dangle) : 0;
    // Supermoto: the inside boot comes off the peg for the whole corner
    // (syncBike decides when, so it cannot flap).
    const out = mt && st.legs ? st.legs[s] : 0;
    if (out > dg) dg = out;
    rig.footDown[s] = false;
    let toe = 0;
    if (dg > 0.01) {
      // The boot leaves the peg, swings forward and out beside the front of
      // the engine, toe down, hovering just off the tarmac; the knee points
      // out and up. A loose leg flaps a little in the wind and over the
      // bumps (paused: the flap stands still too).
      const w = Math.min(1, dg);
      const deep = Math.max(0, dg - 1);
      const tt = (rig.dgClock = (rig.dgClock || 0) + (RS.dt === 0 ? 0 : 0.016));
      _b.set(
          lerp(fx, mt ? 0.27 : 0.14, w) +
              Math.sin(tt * 6.3) * (mt ? 0.008 : 0.03) * w,
          lerp(fy, (mt ? 0.2 : 0.16) - deep * 0.08, w) +
              Math.sin(tt * 9.1) * (mt ? 0.004 : 0.012) * w,
          sg *
              (lerp(fz, mt ? 0.3 : 0.5, w) + deep * 0.06 +
               Math.sin(tt * 4.7 + s) * 0.025 * w));
      // Leaned (or sliding) to that side, the boot reaches the asphalt and
      // drags along it. What touches is the boot's lowest point, not the
      // ankle: toe down, the boot reaches 10-15 cm below the ankle, so an
      // ankle held 3 cm over the road put the toe into it.
      // Toe down when the leg is out (supermoto: the sole skims the road,
      // toe up).
      toe = (mt ? 0.1 : -0.75) * w;
      // The reach (drag) only, and only towards its own side: leaned the
      // other way, the road here is out of reach. In the motard style the
      // boot is never reached out.
      clearGround(
          _b, ph, 0.001 + bootBelow(Lg, toe),
          !mt && w > 0.7 && sg * ph > 0 ? 0.62 : 0, 'f' + s, true);
      // And never into the road, at any lean: the toe comes up as far as it
      // must (the turn that just clears it), and only if a flat boot would
      // still touch does the ankle rise, square to the ground. Not a sideways
      // swing: it grew without bound as the bike came upright, and the boot
      // jumped 8 cm in one frame where clearGround's push gave way to it.
      const clr = (r) => gh(_b.x, _b.y, _b.z) - bootBelow(Lg, r) - 0.001;
      if (clr(toe) < 0) {
        let lo = 0;
        let hi = 1;
        if (clr(0) < 0) {
          lift(_b, -clr(0));
          hi = 0;
        } else {
          for (let k = 0; k < 12; k++) {
            const m = (lo + hi) / 2;
            if (clr(toe * m) < 0) {
              hi = m;
            } else {
              lo = m;
            }
          }
        }
        toe *= lo;
      }
      rig.footDown[s] = clr(toe) < 0.012 && w > 0.5;
    }
    J.pole.set(
        0.9 - dg * 0.5, 0.5 - inside * 0.5 + dg * 0.5,
        sg * (0.25 + inside * 1.6 + dg * 1.1));
    // Knee: the slider, not the knee, is what touches; the reach comes in by
    // degrees, like the elbow's.
    ik(_a, _b, 0.44, 0.44, J.pole, J.c, 0.05);
    rig.kneeDown[s] =
        clearGround(
            J.c, ph, Lg.puck ? 0.084 : 0.075,
            (0.7 + 0.2 * rig.save) * (1 - smoothstep(0.1, 0.2, dg)) *
                smoothstep(0.4, 0.6, inside) *
                smoothstep(0.62, 0.78, inLean + 0.2 * rig.save),
            'k' + s) &&
        inside > 0.3;
    // The slider, as the leg now turns it, onto the ground and not into it.
    setKnee(Lg, _a, J.c, _b, sg);
    puckClear(Lg, J.c, ph);
    setLimb(Lg.up, _a, J.c);
    setLimb(Lg.lo, J.c, _b);
    setKnee(Lg, _a, J.c, _b, sg);
    Lg.hip.position.copy(_a);
    Lg.kn.position.copy(J.c);
    Lg.foot.position.set(_b.x + 0.03, _b.y - 0.01, _b.z);
    Lg.foot.rotation.set(0, 0, toe);
  }
}
/**
 * Rag-doll-ish pose for a rider sliding after a crash (the caller detaches
 * the rider group and lays it flat).
 * @param {!Object} rig The rider rig.
 * @param {number} t Time since the crash [s]; the limbs flail with it.
 */
function poseCrash(rig, t) {
  const J = rig.J;
  const w = Math.sin(t * 9) * 0.12;
  J.H.set(-0.3, 0.86, 0);
  J.S.set(0.17, 0.9, 0);
  _y.subVectors(J.S, J.H).normalize();
  _z.set(0, 0, 1);
  _x.crossVectors(_y, _z).normalize();
  _m4.makeBasis(_x, _y, _z);
  rig.torso.quaternion.setFromRotationMatrix(_m4);
  rig.torso.position.copy(J.H);
  rig.torso.scale.set(1, 1, 1);
  rig.helmet.position.set(0.36, 0.9, 0);
  rig.helmet.rotation.set(0, 0, -1.2);
  for (let s = 0; s < 2; s++) {
    const sg = s === 0 ? -1 : 1;
    const A = rig.parts.arms[s];
    const Lg = rig.parts.legs[s];
    _a.set(0.14, 0.9, sg * 0.2);
    _b.set(0.3 + w * sg, 0.86, sg * (0.62 + w));
    J.pole.set(0.2, 0.3, sg);
    ik(_a, _b, 0.31, 0.3, J.pole, J.c);
    setLimb(A.up, _a, J.c);
    setLimb(A.lo, J.c, _b);
    A.sh.position.copy(_a);
    A.el.position.copy(J.c);
    A.hand.position.copy(_b);
    _a.set(-0.3, 0.84, sg * 0.1);
    _b.set(-1.02, 0.86, sg * (0.34 - w * sg));
    J.pole.set(0, 1, sg * 0.3);
    ik(_a, _b, 0.44, 0.44, J.pole, J.c);
    setLimb(Lg.up, _a, J.c);
    setLimb(Lg.lo, J.c, _b);
    setKnee(Lg, _a, J.c, _b, sg);
    Lg.hip.position.copy(_a);
    Lg.kn.position.copy(J.c);
    Lg.foot.position.copy(_b);
  }
}

// --- Per-frame sync from physics ---
const _mw = new THREE.Matrix4();
const _fw = new THREE.Vector3();
const _tb = new THREE.Vector3();
const _pin = new Float32Array(220);
const _m1 = new THREE.Matrix4();
/**
 * What a bike stands on at (x, z), the way you see it. The physics rides on
 * the road's plane, carried on sideways past its edge; off the asphalt of a
 * circuit (trk.groundY) this is the ground you see instead, which in the
 * infield can lie well above or below that plane. An apron (def.apron) is
 * asphalt too: the ground begins past its end. Looks only: the bike, its
 * dust and its sparks.
 * @param {!Object} trk The track.
 * @param {number} idx The track index near the point (as p.idx).
 * @param {number} x World x [m].
 * @param {number} z World z [m].
 * @return {number} The height [m].
 */
function standY(trk, idx, x, z) {
  return groundAt(trk, idx, x, z, 0);
}
// ... and the surface as it is drawn there: the road ribbon lies 2 cm over
// the road's height (js/passstyle.js: py + 0.02), the ground beyond its edge
// where it is. For the rider's knees, elbows and boots: they touch what you
// see.
function drawnY(trk, idx, x, z) {
  return groundAt(trk, idx, x, z, 0.02);
}
function groundAt(trk, idx, x, z, lift) {
  const y = trk.roadY(x, z, idx) + lift;
  if (!trk.groundY) return y;
  const l = trk.lateral(idx, x, z);
  const s = l < 0 ? 0 : 1;
  const o = Math.abs(l) -
      (trk.kerbEdge ?
           trk.kerbEdge(s, idx) + (trk.apronW ? trk.apronW[s][idx] : 0) :
           trk.hw + trk.kerbW);
  return o > 0.2 ? lerp(y, trk.groundY(x, z), smoothstep(0.2, 1.4, o)) : y;
}
// rig.gp: the ground on either side (rig.gnd: y = g0 + gz·z + gx·x over the
// bike's own plane, in its root's frame) as a plane in the rider's frame,
// through the frames between them as they stand this frame (lean and the
// tyre's roll, pitch, the body, the suspension).
const _gm = new THREE.Matrix4();
function groundPlanes(vis) {
  const rig = vis.rider;
  const G = rig.gnd;
  if (!G) {
    rig.gp = null;
    return;
  }
  _gm.identity();
  for (const o of [vis.leanG, vis.pitchG, vis.bodyG, vis.susG, rig.group]) {
    o.updateMatrix();
    _gm.multiply(o.matrix);
  }
  const e = _gm.elements;
  const gp = rig.gp || (rig.gp = [[0, 0, 0, 0], [0, 0, 0, 0]]);
  for (let s = 0; s < 2; s++) {
    const gz = G[1 + s];
    const gx = G[3];
    const q = gp[s];
    q[0] = e[1] - gx * e[0] - gz * e[2];
    q[1] = e[5] - gx * e[4] - gz * e[6];
    q[2] = e[9] - gx * e[8] - gz * e[10];
    q[3] = e[13] - gx * e[12] - gz * e[14] - G[0];
  }
}
// Where the lean frame sits for a lean phi (out: its position), rolling on
// the tyres. Modelled tyres roll on the real (elliptical) section of the rear
// tyre, the narrower front one let down onto the road too (returned: how much
// further down it is); else on the tyre's round profile (returns 0).
function leanRoll(vis, phi, out) {
  if (vis.tyre) {
    const T = vis.tyre;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const q = Math.sqrt(T.ar * T.ar * c * c + T.br * T.br * s * s);
    const qf = Math.sqrt(T.af * T.af * c * c + T.bf * T.bf * s * s);
    out.set(
        0, q - T.ar * c, -((T.br * T.br - T.ar * T.ar) * s * c / q + T.ar * s));
    return ((q - T.ar * c) - (qf - T.af * c)) / Math.max(c, 0.45);
  }
  out.set(0, vis.rT * (1 - Math.cos(phi)), -vis.rT * Math.sin(phi));
  return 0;
}
// A bike's hard parts: per mesh of the bike (not the rider, not the exhaust
// flames) the vertices that stick out furthest, in its own frame: the
// support points along 64 directions, found once per geometry (HULLS: the
// bikes of one model share them).
const HULLS = new Map();
const HULL_DIRS = [];
for (let k = 0; k < 64; k++) {
  const y = 1 - (k + 0.5) / 32;
  const r = Math.sqrt(1 - y * y);
  const a = k * 2.39996;
  HULL_DIRS.push([Math.cos(a) * r, y, Math.sin(a) * r]);
}
function crashHull(vis) {
  if (vis.hull) return vis.hull;
  const out = [];
  const skip =
      new Set([vis.rider.group].concat(vis.flame ? vis.flame.meshes : []));
  vis.root.traverse((m) => {
    // Not the shadow copies: the same shapes again.
    if (!m.isMesh || m.isInstancedMesh || m.userData.shadowProxy ||
        !m.geometry || !m.geometry.attributes.position) {
      return;
    }
    for (let a = m; a; a = a.parent) {
      if (skip.has(a)) return;
    }
    let pts = HULLS.get(m.geometry);
    if (!pts) {
      const P = m.geometry.attributes.position;
      const nd = HULL_DIRS.length;
      const best = new Float64Array(nd).fill(-Infinity);
      const at = new Int32Array(nd);
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i);
        const y = P.getY(i);
        const z = P.getZ(i);
        for (let k = 0; k < nd; k++) {
          const D = HULL_DIRS[k];
          const d = x * D[0] + y * D[1] + z * D[2];
          if (d > best[k]) {
            best[k] = d;
            at[k] = i;
          }
        }
      }
      pts = [...new Set(at)].map(
          (i) => new THREE.Vector3(P.getX(i), P.getY(i), P.getZ(i)));
      HULLS.set(m.geometry, pts);
    }
    if (pts.length) out.push({m, pts});
  });
  return (vis.hull = out);
}
const _hm = new THREE.Matrix4();
const _hm2 = new THREE.Matrix4();
const _hv = new THREE.Vector3();
const _hl = new THREE.Vector3();
const _hw6 = new Float64Array(10);
const _hx6 = new Float64Array(10);
const _hy6 = new Float64Array(10);
const _hz6 = new Float64Array(10);
let _hpts = new Float32Array(4096);
// The tyres themselves, densely: their sections turned round the axle in 16
// steps (a tyre lying on a bank goes in on its flank, between hull points).
function tyreRings(vis) {
  if (vis.rings) return vis.rings;
  const S = vis.tsec ||
      (vis.tsec = [tyreSection(vis.wheelF), tyreSection(vis.wheelR)]);
  return (vis.rings = [vis.wheelF, vis.wheelR].map((m, j) => {
    const Q = S[j];
    const pts = [];
    for (let i = 0; i < Q.length; i += 2) {
      for (let k = 0; k < 16; k++) {
        const t = k * Math.PI / 8;
        pts.push(new THREE.Vector3(
            Math.cos(t) * Q[i + 1], Math.sin(t) * Q[i + 1], Q[i]));
      }
    }
    return {m, pts};
  }));
}
// A crash: the bike goes down onto its side only as far as its hard parts
// let it (the bars, a cylinder, a peg, the front wheel) and lies on them:
// each part's points in the lean frame; the largest lean, up to the one
// asked for, at which none of them is below the road, found by halving.
// Then, where the ground you see is uneven (a verge, a bank), it is lifted
// until nothing is in it. Looks only: the physics' lean stays as it is.
function crashRest(vis, p) {
  const H = crashHull(vis).concat(tyreRings(vis));
  const phi0 = vis.leanG.rotation.x;
  if (!H.length || Math.abs(phi0) < 0.35) return;
  vis.root.updateMatrixWorld(true);
  _hm.copy(vis.leanG.matrixWorld).invert();
  let n = 0;
  for (const h of H) {
    _hm2.multiplyMatrices(_hm, h.m.matrixWorld);
    for (const q of h.pts) {
      if (n + 3 > _hpts.length) {
        const b = new Float32Array(_hpts.length * 2);
        b.set(_hpts);
        _hpts = b;
      }
      _hv.copy(q).applyMatrix4(_hm2);
      _hpts[n++] = _hv.x;
      _hpts[n++] = _hv.y;
      _hpts[n++] = _hv.z;
    }
  }
  // The nose goes down as far as the narrower front tyre lets it at each
  // lean: the points turn about the rear axle by the change in that.
  const nose = vis.susp && p.pitch >= 0;
  const ax = -vis.hx;
  const ay = vis.Rr;
  const d0 = nose ? leanRoll(vis, phi0, _hl) : 0;
  const low = (phi) => {
    const dF = leanRoll(vis, phi, _hl);
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const t = nose ? -(dF - d0) / (2 * vis.hx) : 0;
    const ct = Math.cos(t);
    const st = Math.sin(t);
    let m = Infinity;
    for (let i = 0; i < n; i += 3) {
      const y = ay + (_hpts[i] - ax) * st + (_hpts[i + 1] - ay) * ct;
      const r = _hl.y + y * c - _hpts[i + 2] * s;
      if (r < m) m = r;
    }
    return m;
  };
  // The tyres' own centimetre: the profile rolls them, they must not hold
  // the bike up.
  const TOL = -0.012;
  let phi = phi0;
  if (low(phi0) < TOL) {
    let a = 0;
    let b = phi0;
    for (let k = 0; k < 14; k++) {
      const mid = (a + b) / 2;
      if (low(mid) < TOL) {
        b = mid;
      } else {
        a = mid;
      }
    }
    phi = a;
  }
  if (phi !== phi0) {
    const dF = leanRoll(vis, phi, vis.leanG.position);
    vis.leanG.rotation.x = phi;
    vis.rider.bikeLean = phi;
    if (nose) vis.pitchG.rotation.z = p.pitch - dF / (2 * vis.hx);
  }
  const trk = p.track;
  if (!trk || !trk.roadY) return;
  // The ground under it as drawn: sampled under its middle, 1.3 m ahead and
  // behind and 0.65 and 1.3 m to either side (between them straight lines,
  // so a bank or the road's edge is followed) to find the points most in
  // it, then taken exactly under those (the ten worst). It is lifted out by
  // the most any of them is in.
  vis.root.updateMatrixWorld(true);
  const lift0 = vis.root.position.y;
  const cx = vis.root.position.x;
  const cz = vis.root.position.z;
  const fx = Math.cos(p.yaw);
  const fz = Math.sin(p.yaw);
  const R = 1.3;
  const y0 = drawnY(trk, p.idx, cx, cz);
  const yF = drawnY(trk, p.idx, cx + fx * R, cz + fz * R);
  const yB = drawnY(trk, p.idx, cx - fx * R, cz - fz * R);
  const yL = drawnY(trk, p.idx, cx - fz * R, cz + fx * R);
  const yR = drawnY(trk, p.idx, cx + fz * R, cz - fx * R);
  const r2 = R / 2;
  // Across, half way out too: a verge steepens.
  const yl = drawnY(trk, p.idx, cx - fz * r2, cz + fx * r2);
  const yr = drawnY(trk, p.idx, cx + fz * r2, cz - fx * r2);
  const across = (w, y1, y2) =>
      (Math.abs(w) <= r2 ? (y1 - y0) * Math.abs(w) / r2 :
                           y1 - y0 + (y2 - y1) * (Math.abs(w) - r2) / r2);
  const ground = (x, z) => {
    const u = (x - cx) * fx + (z - cz) * fz;
    const w = -(x - cx) * fz + (z - cz) * fx;
    return y0 + u * (u >= 0 ? yF - y0 : y0 - yB) / R +
        (w >= 0 ? across(w, yl, yL) : across(w, yr, yR));
  };
  const NW = _hw6.length;
  const worst = _hw6;
  worst.fill(-Infinity);
  const wx = _hx6;
  const wy = _hy6;
  const wz = _hz6;
  for (const h of H) {
    for (const q of h.pts) {
      _hv.copy(q).applyMatrix4(h.m.matrixWorld);
      const g = ground(_hv.x, _hv.z) - _hv.y;
      let k = NW - 1;
      if (g <= worst[k]) continue;
      while (k > 0 && g > worst[k - 1]) {
        worst[k] = worst[k - 1];
        wx[k] = wx[k - 1];
        wy[k] = wy[k - 1];
        wz[k] = wz[k - 1];
        k--;
      }
      worst[k] = g;
      wx[k] = _hv.x;
      wy[k] = _hv.y;
      wz[k] = _hv.z;
    }
  }
  let lift = 0;
  for (let k = 0; k < NW; k++) {
    if (worst[k] > -0.3) {
      const g = drawnY(trk, p.idx, wx[k], wz[k]) - wy[k];
      if (g > lift) lift = g;
    }
  }
  if (lift > 0) {
    vis.root.position.y = lift0 + lift;
    vis.root.updateMatrixWorld(true);
  }
}
// How far a tyre sits in the drawn road (tyreSit): [m] upright, [m] leaned
// over; [rad] the lean over which it goes from one to the other.
const SIT = [0.013, 0.002, 0.15, 0.5];
// A wheel's section: per slice across the wheel, the largest radius. The
// lowest point of a wheel, whichever way it is turned, comes from it.
function tyreSection(w) {
  let lo = Infinity;
  let hi = -Infinity;
  const pts = [];
  const v = new THREE.Vector3();
  w.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(w.matrixWorld).invert();
  const m = new THREE.Matrix4();
  w.traverse((o) => {
    if (!o.isMesh || o.userData.shadowProxy || !o.geometry ||
        !o.geometry.attributes.position) {
      return;
    }
    m.multiplyMatrices(inv, o.matrixWorld);
    const P = o.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m);
      pts.push(v.z, Math.hypot(v.x, v.y));
      if (v.z < lo) lo = v.z;
      if (v.z > hi) hi = v.z;
    }
  });
  const N = 24;
  const r = new Float32Array(N).fill(0);
  const d = (hi - lo) / N || 1;
  for (let i = 0; i < pts.length; i += 2) {
    const k = Math.min(N - 1, Math.floor((pts[i] - lo) / d));
    if (pts[i + 1] > r[k]) r[k] = pts[i + 1];
  }
  // [across, radius, ...] in the wheel's frame (its axle: z).
  const out = [];
  for (let k = 0; k < N; k++) {
    if (r[k] > 0) out.push(lo + (k + 0.5) * d, r[k]);
  }
  return out;
}
const _tc = new THREE.Vector3();
const _ta = new THREE.Vector3();
const _tw = new THREE.Vector3();
const _tn = new THREE.Vector3();
// A wheel's lowest point in the world (out: _tw), from its section Q,
// however it is turned: lowest towards the ground's normal n (default:
// straight up).
function wheelLow(w, Q, n) {
  // The axle's middle and its direction (and the wheel's scale in the
  // world).
  const e = w.matrixWorld.elements;
  const sc = Math.hypot(e[8], e[9], e[10]);
  _tc.set(e[12], e[13], e[14]);
  _ta.set(e[8], e[9], e[10]).multiplyScalar(1 / sc);
  if (n) {
    _tn.copy(n);
  } else {
    _tn.set(0, 1, 0);
  }
  // Into the ground, across the axle.
  const na = _tn.dot(_ta);
  let dx = -_tn.x + na * _ta.x;
  let dy = -_tn.y + na * _ta.y;
  let dz = -_tn.z + na * _ta.z;
  const dl = Math.hypot(dx, dy, dz) || 1;
  dx /= dl;
  dy /= dl;
  dz /= dl;
  let best = Infinity;
  _tw.set(0, 0, 0);
  for (let i = 0; i < Q.length; i += 2) {
    const a = Q[i] * sc;
    const r = Q[i + 1] * sc;
    const x = _tc.x + a * _ta.x + r * dx;
    const y = _tc.y + a * _ta.y + r * dy;
    const z = _tc.z + a * _ta.z + r * dz;
    const h = x * _tn.x + y * _tn.y + z * _tn.z;
    if (h < best) {
      best = h;
      _tw.set(x, y, z);
    }
  }
  return _tw;
}
// Leaned over, a tyre's flank is what you see touch the road, and the
// centimetre it sits in the road upright would cut its flank (the drawn
// road lies 2 cm over the plane the bike stands on, the bike 0.6 cm over
// that: a loaded tyre's flat). Once a frame, for each wheel: how far its
// lowest point is in the road as drawn. How much it is let up (vis.tl [m]:
// syncBike adds it to the wheel's height next frame) eases towards what
// leaves it SIT in: the old centimetre upright, 2 mm from 30 deg of lean on.
// Looks only.
function tyreSit(vis, p, dt) {
  const trk = p.track;
  if (!trk || !trk.roadY || !trk.py) return;
  const tl = vis.tl || (vis.tl = [0, 0]);
  const phi = Math.abs(vis.leanG.rotation.x);
  // Upright: nothing to do.
  if (phi < SIT[2] * 0.5 && tl[0] === 0 && tl[1] === 0) return;
  const S = vis.tsec ||
      (vis.tsec = [tyreSection(vis.wheelF), tyreSection(vis.wheelR)]);
  vis.root.updateMatrixWorld(true);
  const sit = lerp(SIT[0], SIT[1], smoothstep(SIT[2], SIT[3], phi));
  const k = 1 - Math.exp(-12 * Math.min(dt, 0.05));
  [vis.wheelF, vis.wheelR].forEach((w, j) => {
    const q = wheelLow(w, S[j]);
    const pen = drawnY(trk, p.idx, q.x, q.z) - q.y;
    // Well off the road (a wheelie, a stoppie, a jump): it lets go.
    tl[j] +=
        (pen < -0.1 ? 0 - tl[j] : clamp(tl[j] + pen - sit, 0, 0.03) - tl[j]) *
        k;
  });
}
/**
 * Brings a bike's visuals up to its physics state for one frame: it stands
 * on the road as drawn, leans, pitches and works its suspension, linkage,
 * chain, fork and steering; brake light, glow and tyre wear follow, and the
 * rider is posed on it or laid out after a crash. Looks only: the line, the
 * camera and the replays are left as they are.
 * @param {!Object} vis The bike's visual (buildBike).
 * @param {!Object} p The bike's state: the physics, or a menu or ghost
 *     frame of it.
 * @param {number} dt Frame time [s].
 * @param {number} time Running time [s] (shake, flicker, flames).
 */
function syncBike(vis, p, dt, time) {
  const spec = vis.spec;
  const maxLean = spec.maxLean * Math.PI / 180;
  // Each wheel stands on the road where it actually is: height and pitch
  // come from the surface under the two contact patches. In a crash too: a
  // bike that slides off onto the verge lies on the ground you see there,
  // not on the road's plane carried on.
  let gy = p.y || 0;
  let gs = Math.atan(p.slope || 0);
  const trk = p.track;
  if (trk && trk.py && trk.roadY) {
    const hw = vis.hx * vis.scale;
    const cx = Math.cos(p.yaw) * hw;
    const cz = Math.sin(p.yaw) * hw;
    const yF = standY(trk, p.idx, p.x + cx, p.z + cz);
    const yR = standY(trk, p.idx, p.x - cx, p.z - cz);
    gy = (yF + yR) / 2;
    gs = Math.atan2(yF - yR, 2 * hw);
  }
  // The suspension as the physics has it (p.suspF / p.suspR: how far each
  // end is in [m]; below 0 that wheel is off the road, and the bike with it).
  const SU =
      p.suspF != null && p.spec && !p.crashed ? p.spec.susp || AX.SUSP : null;
  if (SU) {
    const gF = Math.max(0, -p.suspF);
    const gR = Math.max(0, -p.suspR);
    gy += (gF + gR) / 2;
    gs += Math.atan2(gF - gR, 2 * vis.hx * vis.scale);
  }
  // Leaned over, each tyre is let up out of the road by what tyreSit
  // measured last frame (upright it keeps the centimetre it always had).
  if (vis.tl && !p.crashed) {
    const lF = vis.tl[0];
    const lR = vis.tl[1];
    gy += (lF + lR) / 2;
    gs += Math.atan2(lF - lR, 2 * vis.hx * vis.scale);
  }
  // The rear going light under hard braking (not a slide: that is the
  // physics' own): it wanders a little left and right round the front tyre,
  // which keeps its line; a soft, irregular swing of 1-3 degrees, one and a
  // half a second. A hard downshift on the brakes kicks it once (the rear
  // hops). Looks only: the line, the camera and the replays stay as they are.
  const W =
      vis.wob || (vis.wob = {a: 0, v: 0, t: 0, r: 0, amp: 0, g: p.gear, sg: 1});
  const wdt = Math.min(dt, 0.05);
  const decel = p.aLong != null ? -p.aLong : (p.brake || 0) * 9;
  const sa0 = Math.abs(p.slipAngle || 0);
  const lightT =
      p.crashed || (p.throttle || 0) > 0.25 || p.pitch < -0.1 || p.airR ?
      0 :
      smoothstep(0.3, 0.8, p.brake || 0) * smoothstep(4, 9.5, decel) *
          smoothstep(7, 18, p.speed) * (1 - smoothstep(0.07, 0.16, sa0)) *
          (1 - smoothstep(0.45, 0.85, Math.abs(p.lean)));
  // It grows in as the weight comes forward, and settles as the lever is
  // let off.
  W.amp = damp(W.amp, lightT, lightT > W.amp ? 3 : 2, wdt);
  W.t += wdt;
  const wn = 1.5 * 2 * Math.PI;
  const nz = (Math.sin(W.t * 6.9) + 0.6 * Math.sin(W.t * 10.7 + 1.3) +
              0.3 * Math.sin(W.t * 18.3 + 2.1)) /
      1.9;
  if (p.gear !== undefined && W.g !== undefined && p.gear < W.g && decel > 4 &&
      p.speed > 10 && !p.crashed) {
    W.sg = -W.sg;
    W.v += W.sg * 0.022 * wn * smoothstep(10, 30, p.speed);
  }
  W.g = p.gear;
  W.v += (wn * wn * (0.04 * W.amp * nz - W.a) - 2 * 0.32 * wn * W.v) * wdt;
  W.a += W.v * wdt;
  if (p.crashed) {
    W.a = 0;
    W.v = 0;
  }
  const psi = W.a;
  const hwb = vis.hx * vis.scale;
  const yawV = p.yaw + psi;
  // The bike rolls a touch after it, the rider a moment later still.
  W.r = damp(W.r, psi, 7, wdt);
  // Sit on the surface, not in it (turned round the front contact).
  const rootY = gy +
      (p.surf === AX.SURF.KERB       ? 0.075 :
           p.surf === AX.SURF.GRAVEL ? 0.012 :
                                       0.006);
  vis.root.position.set(
      p.x + (Math.cos(p.yaw) - Math.cos(yawV)) * hwb, rootY,
      p.z + (Math.sin(p.yaw) - Math.sin(yawV)) * hwb);
  // The ground the rider's knees, elbows and boots reach for (poseRider,
  // clearGround; groundPlanes puts it into his frame): the surface as drawn,
  // under the bike and 0.75 m out to either side, over the bike's own plane
  // (its height and its pitch, no roll; root units).
  // Not that plane, leaned, through the rider's own origin: the knee went
  // into what you see. The ribbon lies 1.4 cm over the plane on the level,
  // the rider's frame sits a few cm off it as the tyre rolls onto its
  // shoulder and the suspension works, and on a steep grade ridden at an
  // angle to the road (Il Tuffo: 17 %, the bike 11 degrees off the road's
  // line) the road rises another 2-3 cm under the inside knee.
  if (trk && trk.py && trk.roadY && !p.crashed) {
    const L = 0.75;
    const rx = -Math.sin(p.yaw) * L;
    const rz = Math.cos(p.yaw) * L;
    const dc = drawnY(trk, p.idx, p.x, p.z);
    const sc = vis.scale || 1;
    const G = vis.rider.gnd || (vis.rider.gnd = [0, 0, 0, 0]);
    const fx = Math.cos(p.yaw) * L;
    const fz = Math.sin(p.yaw) * L;
    G[0] = (dc - rootY) / sc;
    G[1] = (dc - drawnY(trk, p.idx, p.x - rx, p.z - rz)) / L;
    G[2] = (drawnY(trk, p.idx, p.x + rx, p.z + rz) - dc) / L;
    // Along: the ground's slope against the bike's own pitch. They part when
    // a wheel goes light or leaves it: over a crest the dangling boot, 0.4 m
    // ahead, went 0.7 cm into the road.
    G[3] = (drawnY(trk, p.idx, p.x + fx, p.z + fz) -
            drawnY(trk, p.idx, p.x - fx, p.z - fz)) /
            (2 * L) -
        Math.tan(gs);
  } else {
    vis.rider.gnd = null;
  }
  vis.root.rotation.set(0, -yawV, gs, 'YZX');  // yaw, then the road's slope
  // Kerb rattle / off-road shake.
  const rough = p.surf === AX.SURF.KERB                       ? 0.022 :
      (p.surf === AX.SURF.GRASS || p.surf === AX.SURF.GRAVEL) ? 0.03 :
      p.surf === AX.SURF.DIRT                                 ? 0.004 :
                                                                0;
  const sh = rough * clamp(p.speed / 20, 0, 1) * (p.crashed ? 0 : 1);
  vis.shake = damp(vis.shake, sh, 12, dt);
  const jit = vis.shake ? Math.sin(time * 61.3 + p.x) * vis.shake : 0;
  const hangIn = p.crashed ? 0 : Math.max(0, p.hangIn || 0);
  const mfit = vis.rider.fit;
  const lv = mfit && mfit.leanVis ? mfit.leanVis : 9;
  // Hanging off lets the bike itself stay more upright; pushed down
  // supermoto-style it leans a little further than its rider, but never so
  // far that the bars reach the road (leanVis).
  const phi =
      clamp(
          p.lean *
              (1 + (mfit && mfit.style === 'motard' ? 0.06 : -0.13) * hangIn),
          -lv, lv) +
      jit * 0.6 + W.r * 0.5;
  vis.leanG.rotation.x = phi;
  let dFront = 0;
  dFront = leanRoll(vis, phi, vis.leanG.position);
  if (vis.wear && !p.crashed && p.speed > 0.5) {
    const T = vis.tyre;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const ds = p.speed * dt;
    const blur = smoothstep(3, 14, p.speed);
    tyreWork(
        vis.wear[1],
        T.br * s / Math.sqrt(T.ar * T.ar * c * c + T.br * T.br * s * s), ds,
        Math.max(
            clamp(Math.abs(p.slipAngle || 0) * 4.5 - 0.22, 0, 1),
            clamp((p.spin || 0) * 1.3 - 0.1, 0, 1)));
    tyreWork(
        vis.wear[0],
        T.bf * s / Math.sqrt(T.af * T.af * c * c + T.bf * T.bf * s * s), ds,
        p.fx ? clamp((p.fx.frontSkid || 0) * 1.4, 0, 1) : 0);
    // A spinning tyre shows the band, not the single grains.
    vis.wear[0].u.uTy.value.z = vis.wear[1].u.uTy.value.z = blur;
  }
  vis.rider.bikeLean = phi;
  // A lowside with the rider still on: the bike is still on its wheels,
  // shade and all.
  vis.crashed = !!p.crashed && !p.riderOn;
  if (!vis.noShade) {
    // How high each wheel is off the road: a wheelie turns the bike about
    // the rear axle, a stoppie about the front one; in the air both go. The
    // contact shade under a lifting wheel fades (contactUpdate).
    const lift = 2 * vis.hx * Math.sin(Math.abs(p.pitch || 0));
    const hF = p.pitch > 0 ? lift : 0;
    const hR = p.pitch < 0 ? lift : 0;
    const hs = [p.airF ? 1 : hF, p.airR ? 1 : hR];
    for (let k = 0; k < 2; k++) {
      vis.tyreA[k] =
          damp(vis.tyreA[k], 1 - smoothstep(0.02, 0.35, hs[k]), 14, dt);
    }
  }
  // Pitch about the axle of the wheel that stays on the ground: a round
  // wheel turned about its axle stays on the road. Turned about its contact
  // patch it would sink in: 3 cm at 25 degrees of wheelie, 7 cm at 40.
  const hx = vis.hx;
  if (p.pitch >= 0) {
    vis.pitchG.position.set(-hx, vis.Rr, 0);
    vis.bodyG.position.set(hx, -vis.Rr, 0);
  } else {
    vis.pitchG.position.set(hx, vis.Rf, 0);
    vis.bodyG.position.set(-hx, -vis.Rf, 0);
  }
  const S = vis.susp;
  // The narrower front tyre lets the nose down a touch when leaned over.
  vis.pitchG.rotation.z = p.pitch - (S && p.pitch >= 0 ? dFront / (2 * hx) : 0);
  // Sprung body: each end sits as far in as its suspension is (physics);
  // without that (menu, ghosts) it dives under braking and squats under
  // power by estimate.
  let sa;
  let sy;
  if (SU) {
    // [m] further in than at rest (topped out: -sag).
    const dF = Math.max(0, p.suspF) - SU.sag[0];
    const dR = Math.max(0, p.suspR) - SU.sag[1];
    sa = -Math.atan2(dF - dR, 2 * vis.hx * vis.scale) + jit * 0.5;
    sy = -(dF + dR) / (2 * vis.scale) + Math.abs(jit) * 0.4;
  } else {
    const target = p.crashed ? 0 :
        S ? clamp(-p.aLong * 0.0054 * S.k, -0.05 * S.k, 0.076 * S.k) :
            clamp(-p.aLong * 0.0042, -0.05, 0.055);
    vis.diveV += ((target - vis.dive) * 190 - vis.diveV * 17) * dt;
    vis.dive += vis.diveV * dt;
    sa = -vis.dive + jit * 0.5;
    sy = -Math.abs(vis.dive) * 0.25 + Math.abs(jit) * 0.4;
  }
  vis.susG.rotation.z = sa;
  vis.susG.position.y = sy;
  const roll = p.speed * dt / (vis.Rr * vis.scale);
  const rollR = roll * (1 + p.spin * 0.45);
  if (S) {
    // Rear: the wheel stays on the road where the physics has it; the
    // swingarm turns about its pivot to reach the axle, and the body takes
    // up what is left.
    const ca = Math.cos(sa);
    const sn = Math.sin(sa);
    const px = S.PIV.x * ca - S.PIV.y * sn;
    const py = S.PIV.x * sn + S.PIV.y * ca;
    const sp = clamp((vis.Rr - sy - py) / S.L, -0.5, 0.3);
    const psi = Math.atan2(sp, -Math.sqrt(1 - sp * sp));
    const th = AX.wrapAngle(psi - sa - S.psi0);
    vis.susG.position.x = -hx - px - S.L * Math.cos(psi);
    S.swingG.rotation.z = th;
    S.th = th;
    // Shock: top eye on the frame, bottom eye on the swingarm; the spring is
    // squeezed between its two collars.
    const ct = Math.cos(th);
    const st2 = Math.sin(th);
    let s1x = S.PIV.x + S.s1r.x * ct - S.s1r.y * st2;
    let s1y = S.PIV.y + S.s1r.x * st2 + S.s1r.y * ct;
    if (S.lk) {
      // The linkage: the swingarm carries the dog bones' rear eye round its
      // pivot; the rocker's eye is where the dog bones (length b) and the
      // rocker's arm (length a, about its pivot on the frame) meet; the
      // rocker's turn carries the shock's lower eye with it.
      const K = S.lk;
      const tq = clamp(th, K.tr[0], K.tr[1]);
      const c2 = Math.cos(tq);
      const s2 = Math.sin(tq);
      const rx = S.PIV.x + K.r0.x * c2 - K.r0.y * s2;
      const ry = S.PIV.y + K.r0.x * s2 + K.r0.y * c2;
      const dx = rx - K.F0.x;
      const dy = ry - K.F0.y;
      const d = Math.hypot(dx, dy);
      const x = (K.a * K.a - K.b * K.b + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(0, K.a * K.a - x * x));
      const qx = K.F0.x + dx / d * x - dy / d * h * K.sg;
      const qy = K.F0.y + dy / d * x + dx / d * h * K.sg;
      const dl = AX.wrapAngle(Math.atan2(qy - K.F0.y, qx - K.F0.x) - K.a0);
      const cd = Math.cos(dl);
      const sd = Math.sin(dl);
      K.linkG.rotation.z = dl;
      K.rodG.position.set(rx, ry, 0);
      K.rodG.rotation.z = AX.wrapAngle(Math.atan2(qy - ry, qx - rx) - K.b0);
      s1x = K.F0.x + K.s1.x * cd - K.s1.y * sd;
      s1y = K.F0.y + K.s1.x * sd + K.s1.y * cd;
    } else if (S.link) {
      // A linkage whose parts are not there: the lower eye is pushed up the
      // shock's own line by its share of the wheel's travel.
      const c = clamp(-th * S.L * S.link, -0.03, 0.065);
      const ux = S.S0.x - s1x;
      const uy = S.S0.y - s1y;
      const ul = Math.hypot(ux, uy);
      s1x += ux / ul * c;
      s1y += uy / ul * c;
    }
    const vx = s1x - S.S0.x;
    const vy = s1y - S.S0.y;
    const ls = Math.hypot(vx, vy);
    const ph = Math.atan2(vy, vx);
    S.shU.rotation.z = ph;
    S.shL.rotation.z = ph;
    S.shL.position.set(s1x, s1y, 0);
    const ks = (ls - 0.3 * S.sl) / (0.7 * S.sl);
    for (const m of S.spring) {
      m.scale.x = ks;
      m.position.x = 0.15 * S.sl * (1 - ks);
    }
    if (S.chain) {  // a shaft drive has none
      // Chain: round the rear sprocket, along the top run to the gearbox
      // sprocket, round it and back along the bottom.
      const r1 = S.r1;
      const r2 = S.r2;
      const c2x = S.PIV.x + S.L * Math.cos(psi - sa);
      const c2y = S.PIV.y + S.L * Math.sin(psi - sa);
      const dx = S.SPR.x - c2x;
      const dy = S.SPR.y - c2y;
      const Dc = Math.hypot(dx, dy);
      const cph = Math.atan2(dy, dx);
      const al = Math.acos((r2 - r1) / Dc);
      const Lr = r2 * (2 * Math.PI - 2 * al);
      const Lf = r1 * 2 * al;
      const Ls = Math.sqrt(Dc * Dc - (r2 - r1) * (r2 - r1));
      const Lt = Lr + Lf + 2 * Ls;
      const pt = Lt / S.NL;
      const adv = rollR * r2 / (2 * pt);
      // Faster than the eye (and the frame rate) can follow: keep it running
      // forwards instead of flickering.
      S.ph =
          ((S.ph - (Math.abs(adv) > 0.37 ? Math.sign(adv) * 0.37 : adv)) % 1 +
           1) %
          1;
      const a0x = c2x + r2 * Math.cos(cph - al);
      const a0y = c2y + r2 * Math.sin(cph - al);
      const b0x = S.SPR.x + r1 * Math.cos(cph - al);
      const b0y = S.SPR.y + r1 * Math.sin(cph - al);
      const a1x = c2x + r2 * Math.cos(cph + al);
      const a1y = c2y + r2 * Math.sin(cph + al);
      const b1x = S.SPR.x + r1 * Math.cos(cph + al);
      const b1y = S.SPR.y + r1 * Math.sin(cph + al);
      const pin = (k, o) => {
        let q = (S.ph * 2 + k) * pt % Lt;
        if (q < Lr) {
          const an = cph + al + q / r2;
          _pin[o] = c2x + r2 * Math.cos(an);
          _pin[o + 1] = c2y + r2 * Math.sin(an);
          return;
        }
        q -= Lr;
        if (q < Ls) {
          const f = q / Ls;
          _pin[o] = a0x + (b0x - a0x) * f;
          _pin[o + 1] = a0y + (b0y - a0y) * f;
          return;
        }
        q -= Ls;
        if (q < Lf) {
          const an = cph - al + q / r1;
          _pin[o] = S.SPR.x + r1 * Math.cos(an);
          _pin[o + 1] = S.SPR.y + r1 * Math.sin(an);
          return;
        }
        q -= Lf;
        const f = q / Ls;
        _pin[o] = b1x + (a1x - b1x) * f;
        _pin[o + 1] = b1y + (a1y - b1y) * f;
      };
      for (let k = 0; k <= S.NL; k++) {
        pin(k, k * 2);
      }
      for (let k = 0; k < S.NL; k++) {
        const ax = _pin[k * 2];
        const ay = _pin[k * 2 + 1];
        const ex = _pin[k * 2 + 2] - ax;
        const ey = _pin[k * 2 + 3] - ay;
        const el = Math.hypot(ex, ey) || 1;
        const sc2 = el / S.pitch;
        const e = S.chain[k & 1].instanceMatrix.array;
        const o = (k >> 1) * 16;
        e[o] = ex / el * sc2;
        e[o + 1] = ey / el * sc2;
        e[o + 2] = 0;
        e[o + 3] = 0;
        e[o + 4] = -ey / el;
        e[o + 5] = ex / el;
        e[o + 6] = 0;
        e[o + 7] = 0;
        e[o + 8] = 0;
        e[o + 9] = 0;
        e[o + 10] = 1;
        e[o + 11] = 0;
        e[o + 12] = ax;
        e[o + 13] = ay;
        e[o + 14] = S.cz;
        e[o + 15] = 1;
      }
      S.chain[0].instanceMatrix.needsUpdate = true;
      S.chain[1].instanceMatrix.needsUpdate = true;
    }
  }
  vis.wheelR.rotation.z -= rollR;
  vis.wheelF.rotation.z -= p.pitch > 0.06 ? roll * 0.6 : roll;
  // Steering: counter-steers into a slide, turns in at walking pace; the
  // front wheel keeps its line while the rear wanders (psi). Seen from the
  // saddle, the bars need far less opposite lock to read as a slide.
  const pvw = vis.rider.pov ? 0.6 : 1.1;
  const pvm = Math.min(vis.rider.pov ? 0.32 : 0.55, vis.steerMax || 9);
  const st0 = p.crashed && !p.riderOn ?
      0.5 * (p.crashSide || 1) :
      clamp(
          -p.slipAngle * pvw - psi +
              p.steer * lerp(0.42, 0.03, smoothstep(2, 14, p.speed)),
          -pvm, pvm);
  // Going down and lying, the bars turned no more than this: turned
  // further, about a steering axis that lies nearly flat, the front wheel
  // swings into the road.
  const st = p.crashed ? clamp(st0, -0.2, 0.2) : st0;
  // headShake: a tank-slapper after a fast landing.
  vis.steerVis = damp(vis.steerVis, st, 16, dt);
  vis.steerG.rotation.y = -vis.steerVis +
      (p.headShake ? Math.sin(time * 38) * 0.14 * p.headShake : 0);
  // A hard lock (the TEMPESTA and the FUMO): not past it in a crash or a
  // slapper either.
  if (vis.steerStop) {
    vis.steerG.rotation.y =
        clamp(vis.steerG.rotation.y, -vis.steerMax, vis.steerMax);
  }
  // Front wheel.
  vis.root.updateMatrixWorld(true);
  if (vis.damper) vis.damper.update();
  if (S) {
    // The lowers slide along the fork until the tyre stands on the road;
    // with the wheel in the air the fork tops out.
    _m1.copy(vis.bodyG.matrixWorld).invert().multiply(vis.steerG.matrixWorld);
    const e = _m1.elements;
    const a0 = S.axle0;
    S.top = damp(S.top, p.pitch > 0.015 && !p.crashed ? 1 : 0, 10, dt);
    const d = clamp(
        (vis.Rf - (e[1] * a0.x + e[5] * a0.y + e[9] * a0.z + e[13])) / e[5] -
            0.034 * S.top,
        -0.04 * S.k, S.dmax);
    if (Math.abs(d - S.d) > 2e-4) {
      S.d = d;
      S.forkG.position.y = d;
      for (const h of S.hoses) {
        const P = h.userData.pts;
        const C = h.userData.cur;
        C[3].copy(P[3]);
        C[3].y += d * 0.55;
        C[4].copy(P[4]);
        C[4].y += d;
        hoseUpdate(h, C, 0.0045);
      }
    }
    if (S.tele) {
      // The A-arm follows the ball joint on the sliders (the TERRA's
      // Telelever).
      const T = S.tele;
      S.forkG.updateMatrixWorld(true);
      _tb.setFromMatrixPosition(T.ball.matrixWorld);
      vis.susG.worldToLocal(_tb);
      T.g.rotation.z = Math.atan2(_tb.y - T.P.y, _tb.x - T.P.x) - T.a0;
    }
  } else {
    // Unsprung: keep the axle where the body says it is.
    _fw.set(hx, vis.Rf - dFront, 0).applyMatrix4(vis.bodyG.matrixWorld);
    vis.wfHolder.parent.worldToLocal(_fw);
    vis.wfHolder.position.copy(_fw);
  }
  // Crashed: down on its hard parts, not through them.
  if (p.crashed) {
    crashRest(vis, p);
  } else {
    tyreSit(vis, p, dt);
  }
  // Brake light. Hard on the brakes it flashes, six times a second.
  const br = (p.brake + (p.rearBrake || 0)) > 0.08 && !p.crashed;
  const bl = br ?
      (p.brake > 0.8 && p.speed > 12 && Math.sin(time * 37.7) < 0 ? 0.3 : 1) :
      0;
  vis.brakeMat.color.setRGB(
      br ? 0.5 + 2.7 * bl : 0.3, br ? 0.04 + 0.18 * bl : 0.03,
      br ? 0.02 + 0.1 * bl : 0.02);
  if (vis.flame) {
    const F = vis.flame;
    F.I *= Math.exp(-15 * dt);
    const on = F.I > 0.03 && !p.crashed;
    for (const m of F.meshes) {
      m.visible = on;
    }
    if (on) {
      const u = F.mat.uniforms;
      u.uI.value = Math.min(1, F.I * 1.4);
      u.uLen.value = F.len * (0.45 + 0.55 * Math.min(1, F.I * 1.6));
      u.uT.value = time;
    }
  }
  if (vis.heat && p.spec) {
    const H = vis.heat;
    const sp = p.speed || 0;
    const bk = p.crashed ? 0 : p.brake || 0;
    const rb = p.crashed ? 0 : p.rearBrake || 0;
    const air = 0.07 + sp * 0.004;
    const work = clamp(sp / 40, 0, 1.2);
    H.tf = clamp(H.tf + (bk * work * 0.34 - H.tf * air) * dt, 0, 1.25);
    H.tr = clamp(
        H.tr + ((rb + bk * 0.25) * work * 0.2 - H.tr * air) * dt, 0, 1.25);
    const gf = smoothstep(0.42, 1.1, H.tf);
    const gr = smoothstep(0.42, 1.1, H.tr);
    // Brake glow: deep red first, a full orange when really hot; never
    // washed out to white.
    H.mF.opacity = Math.sqrt(gf) * 0.9;
    H.mF.color.setRGB(0.55 + 0.45 * gf, 0.02 + 0.15 * gf * gf, 0.004);
    H.mR.opacity = Math.sqrt(gr) * 0.9;
    H.mR.color.setRGB(0.55 + 0.45 * gr, 0.02 + 0.15 * gr * gr, 0.004);
    // Exhaust: warms with revs and load, cools slowly; a pop on the overrun
    // lights it up for an instant.
    const load =
        clamp((p.rpm - p.spec.idle) / (p.spec.redline - p.spec.idle), 0, 1) *
        (0.35 + 0.65 * (p.throttle || 0));
    H.te += (load - H.te) * (load > H.te ? 0.45 : 0.1) * dt;
    if (p.fx && p.fx.backfire > 0) {
      H.flash = Math.max(H.flash, 0.5 * p.fx.backfire);
    }
    H.flash *= Math.exp(-9 * dt);
    const ge = p.crashed ? 0 : 0.05 + 0.4 * H.te * H.te + H.flash;
    H.mE.color.setRGB(ge * 1.1, ge * 0.14, ge * 0.015);
  }
  // Rider. On the bike also in a lowside: he stays on while the bike goes
  // down.
  const rg = vis.rider.group;
  if (!p.crashed || p.riderOn) {
    // Back on the bike after a crash. rw = {}: no reach eased in from the
    // pose before the crash.
    if (vis.crashedVis) {
      vis.crashedVis = false;
      vis.susG.add(rg);
      rg.position.set(0, 0, 0);
      rg.rotation.set(0, 0, 0);
      rg.scale.setScalar(1);
      vis.rider.hang = 0;
      vis.rider.rw = {};
    }
    const hang = p.hang != null ?
        p.hang :
        clamp(p.lean / maxLean, -1, 1) * smoothstep(4, 14, p.speed);
    const fwd = p.fb || 0;
    const tuck = clamp(
        Math.max(0, fwd) * (1 - Math.abs(hang) * 0.5) +
            smoothstep(40, 60, p.speed) * 0.25 * (1 - Math.abs(hang)),
        0, 1);
    const sit = clamp(
                    Math.max(0, -fwd) * 1.0 +
                        p.brake * 0.3 * smoothstep(6, 20, p.speed),
                    0, 1) -
        clamp(p.pitch * 1.2, 0, 0.5);
    // Hard on the brakes at speed, turning in (or about to): sometimes the
    // inside leg comes off the peg, more likely and further out the harder
    // the stop and when the rear steps out; it folds back in as the bike
    // goes deep into the lean. Always the inside leg.
    const dSide = Math.abs(p.steer) > 0.08 ? Math.sign(p.steer) :
        Math.abs(p.lean) > 0.05 ? Math.sign(p.lean) :
                                  (Math.abs(hang) > 0.2 ? Math.sign(hang) : 0);
    const decel = clamp(-(p.aLong || 0) / 9, 0, 1);
    const slideA = smoothstep(0.06, 0.3, Math.abs(p.slipAngle || 0));
    if (p.brake > 0.45 && p.speed > 15 && !vis.dgRolled) {
      vis.dgRolled = true;
      vis.dgOn = Math.random() < 0.25 + 0.45 * decel + 0.4 * slideA;
      vis.dgAmt = 0.7 + 0.4 * decel * Math.random();
    }
    // Backing it in: leg out.
    if (!vis.dgOn && slideA > 0.6 && p.brake > 0.3 && p.speed > 9) {
      vis.dgOn = true;
      vis.dgAmt = 0.9;
    }
    if (p.brake < 0.25 && (p.rearBrake || 0) < 0.25) {
      vis.dgRolled = false;
      vis.dgOn = false;
    }
    // Flicked over to the other side while the leg is out: it comes back to
    // the peg (it would otherwise be left hanging across the bike).
    if (vis.dgOn && vis.dgSide &&
        ((Math.abs(p.lean) > 0.1 && Math.sign(p.lean) !== vis.dgSide) ||
         (Math.abs(hang) > 0.18 && Math.sign(hang) !== vis.dgSide))) {
      vis.dgOn = false;
    }
    if (vis.dgOn && !vis.dgSide && dSide) vis.dgSide = dSide;
    if (!vis.dgOn) vis.dgSide = 0;
    const dangle = vis.dgOn ? (vis.dgSide || dSide) * vis.dgAmt *
            (1 + 0.35 * slideA) * smoothstep(7, 14, p.speed) *
            (1 - smoothstep(0.5, 0.8, Math.abs(p.lean))) :
                              0;
    let legs = null;
    if (mfit && mfit.style === 'motard') {
      // Supermoto: the inside leg goes out as the bike is laid into a corner
      // and stays out until it is nearly upright again: one decision per
      // corner (with a wide gap between "out" and "back"), eased in and out,
      // so it never flaps with the steering.
      const L = vis.leg || (vis.leg = [0, 0, 0]);
      const al = Math.abs(p.lean);
      const sd = Math.sign(p.lean);
      if (!L[2] && al > 0.22 && p.speed > 5) {
        L[2] = sd;
      } else if (L[2] && (al < 0.07 || sd !== L[2] || p.speed < 3)) {
        L[2] = 0;
      }
      L[0] = damp(L[0], L[2] < 0 ? 1 : 0, L[2] < 0 ? 5 : 3.5, dt);
      L[1] = damp(L[1], L[2] > 0 ? 1 : 0, L[2] > 0 ? 5 : 3.5, dt);
      legs = L;
    }
    // The clutch hand: a quick pull at every gear change (a full one going
    // down the box, a dab going up), and the lever held in while the bike
    // stands.
    if (vis.gearSeen !== undefined && p.gear !== undefined &&
        p.gear !== vis.gearSeen) {
      vis.clT = 0.2;
      vis.clA = p.gear < vis.gearSeen ? 1 : 0.55;
    }
    vis.gearSeen = p.gear;
    if (vis.clT > 0) vis.clT -= dt;
    const clutch = Math.max(
        vis.clT > 0 ?
            vis.clA * Math.sin(Math.PI * clamp(1 - vis.clT / 0.2, 0, 1)) :
            0,
        1 - smoothstep(0.4, 3.5, Math.abs(p.speed || 0)));
    groundPlanes(vis);
    poseRider(
        vis.rider, {
          lean: hang,
          tuck,
          sit,
          steer: p.steer,
          dangle,
          legs,
          throttle: p.throttle || 0,
          brake: p.brake || 0,
          clutch,
          save: p.crashed ? 0 : p.saveK || 0,
          sway: W.r,
        },
        1 - Math.exp(-9 * dt));
    // The levers go with the fingers.
    if (vis.handLevers) {
      for (const h of vis.handLevers) {
        h.g.quaternion.setFromAxisAngle(
            h.ax, h.sgn * h.max * vis.rider.pull[h.s]);
      }
    }
  } else {
    if (!vis.crashedVis) {
      vis.crashedVis = true;
      vis.root.parent.add(rg);
      rg.scale.setScalar(vis.scale);
    }
    poseCrash(vis.rider, p.crashT);
    rg.position.set(p.rd.x, 0.16 + p.rd.h, p.rd.z);
    rg.rotation.set(0, 0, 0);
    rg.rotateY(-p.yaw + p.rd.rot);
    rg.rotateZ(-Math.PI / 2 * 0.0);
    rg.rotateX(Math.PI / 2 * (p.crashSide || 1) * 0.0);
    // Lay on the back: rotate so the torso axis is horizontal (it already
    // is nearly along +X in the crash pose).
    rg.position.y = (p.rd.y != null ? p.rd.y : (p.y || 0)) + p.rd.h + 0.16 -
        0.86 * vis.scale + 0.3;
  }
}

/**
 * Takes a bike's visual out of the scene for good: off the rider batch,
 * shadow proxies dropped, its own geometries and paint texture disposed
 * (batched rider meshes share theirs and are left alone).
 * @param {!Object} vis The bike's visual (buildBike).
 */
function disposeBike(vis) {
  RB.remove(vis);
  shadowOnly(vis.rider.torso, false);
  shadowOnly(vis.rider.helmet, false);
  const rg = vis.rider.group;
  if (rg.parent) rg.parent.remove(rg);
  if (vis.root.parent) vis.root.parent.remove(vis.root);
  const kill = (o) => {
    if (o.isMesh && !o.userData.rb) {
      o.geometry.dispose();
    }
    if (o.userData.shadowProxy) PROXIES.delete(o);
  };
  vis.root.traverse(kill);
  rg.traverse(kill);
  vis.paint.dispose();
}
/**
 * Turns a bike's visual into the translucent ghost used in time trial: one
 * see-through material on bike and rider, no shadows, no engine heat glow,
 * no wear and no exhaust flames.
 * @param {!Object} vis The bike's visual (buildBike).
 * @param {number=} color Ghost colour (hex), default 0x66ccff.
 * @return {!Object} The same visual, changed in place.
 */
function ghostify(vis, color) {
  const m = new THREE.MeshBasicMaterial({
    color: color || 0x66ccff,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const f = (o) => {
    if (o.isMesh) {
      o.material = m;
      o.castShadow = false;
    }
  };
  // A ghost has no engine to glow.
  if (vis.heat) {
    const H = vis.heat;
    const kill = [];
    vis.root.traverse((o) => {
      if (o.isMesh &&
          (o.material === H.mF || o.material === H.mR || o.material === H.mE)) {
        kill.push(o);
      }
    });
    for (const o of kill) {
      o.parent.remove(o);
    }
    vis.heat = null;
  }
  vis.wear = null;
  if (vis.flame) {
    for (const m of vis.flame.meshes) {
      if (m.parent) m.parent.remove(m);
    }
    vis.flame = null;
  }
  vis.root.traverse(f);
  vis.rider.group.traverse(f);
  vis.brakeMat = new THREE.MeshBasicMaterial();
  vis.noShade = true;
  return vis;
}

AX.Models = {
  hookShadows,
  shadowOnly,
  contactGround,
  contactUpdate,
  buildBike,
  syncBike,
  standY,
  disposeBike,
  ghostify,
  GeoBuilder,
  loft,
  roundedBox,
  capsule,
  tubeBetween,
  arcShell,
  M,
  lin,
  numberTexture,
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
