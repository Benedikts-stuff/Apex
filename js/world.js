/**
 * @fileoverview World: the scene a track lives in.
 *
 * The world itself (ground, road, walls, trees, grass, sky, light) is built by
 * js/passstyle.js (_buildStyled, the golden-hour look) from the Track data.
 * This file holds the frame round it: the class, a few texture helpers and the
 * per-frame update.
 */
(function(root) {
'use strict';
const AX = root.AX;
const THREE = root.THREE;
const {mod} = AX;

// ---------------------------------------------------------------- textures

/**
 * Integer hash of a grid point.
 * @param {number} x Grid x.
 * @param {number} y Grid y.
 * @return {number} A pseudo-random value in 0..1.
 */
function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// Smooth value noise; with per set, it tiles with that period.
function vnoise(x, y, per) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const w = (a) => per ? mod(a, per) : a;
  const a = hash2(w(xi), w(yi));
  const b = hash2(w(xi + 1), w(yi));
  const c = hash2(w(xi), w(yi + 1));
  const d = hash2(w(xi + 1), w(yi + 1));
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/**
 * Fractal value noise (octaves of halving amplitude, doubling frequency).
 * @param {number} x Noise x.
 * @param {number} y Noise y.
 * @param {number=} per Tiling period of the first octave; 0 or unset: none.
 * @param {number=} oct Number of octaves (default 4).
 * @return {number} The summed noise, about 0..1.
 */
function fbm(x, y, per, oct) {
  let s = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < (oct || 4); i++) {
    s += a * vnoise(x * f, y * f, per ? per * f : 0);
    a *= 0.5;
    f *= 2;
  }
  return s;
}
/**
 * A colour as 0..255 channels.
 * @param {*} h Anything THREE.Color accepts (hex number, CSS string).
 * @return {!Array<number>} [r, g, b], each 0..255.
 */
function hexRGB(h) {
  const c = new THREE.Color(h);
  return [c.r * 255, c.g * 255, c.b * 255];
}
/**
 * A repeating sRGB texture filled pixel by pixel.
 * @param {number} size Width and height [px].
 * @param {function(number, number, number, number): !Array<number>} fn
 *     Called with (u, v, x, y), u and v in 0..1; returns [r, g, b] or
 *     [r, g, b, a], each 0..255.
 * @param {?Array<number>=} repeat Texture repeat [u, v].
 * @param {number=} aniso Anisotropy (default 8).
 * @return {!THREE.CanvasTexture} The texture.
 */
function pixelTex(size, fn, repeat, aniso) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const im = g.createImageData(size, size);
  const d = im.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      const r = fn(x / size, y / size, x, y);
      d[o] = r[0];
      d[o + 1] = r[1];
      d[o + 2] = r[2];
      d[o + 3] = r.length > 3 ? r[3] : 255;
    }
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = aniso || 8;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  return t;
}
/**
 * An sRGB texture drawn with the 2D canvas API.
 * @param {number} w Width [px].
 * @param {number} h Height [px].
 * @param {function(!CanvasRenderingContext2D, number, number)} draw Called
 *     with the context, width and height.
 * @param {number=} aniso Anisotropy (default 8).
 * @return {!THREE.CanvasTexture} The texture.
 */
function canvasTex(w, h, draw, aniso) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = aniso || 8;
  return t;
}
/**
 * A texture with one line of bold centred text on a plain background.
 * @param {string} text The text.
 * @param {string} bg Background CSS colour.
 * @param {string} fg Text CSS colour.
 * @param {number=} w Width [px] (default 256).
 * @param {number=} h Height [px] (default 128).
 * @return {!THREE.CanvasTexture} The texture.
 */
function textTex(text, bg, fg, w, h) {
  return canvasTex(w || 256, h || 128, (g, W, H) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.fillStyle = fg;
    g.font =
        '900 ' + Math.round(H * 0.7) + 'px "Arial Black", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, W / 2, H / 2 + H * 0.04);
  });
}

// ------------------------------------ decal material (per-vertex alpha)

/**
 * A transparent ground decal material (tyre marks, rubbered line) with a
 * per-vertex alpha attribute 'aAlpha'. Built on MeshBasicMaterial so it
 * goes through three.js' normal output pipeline.
 * @param {?THREE.Texture=} map Optional texture.
 * @param {?THREE.Color=} color Colour (default black).
 * @param {number=} polyOff Polygon offset factor and units (default -2).
 * @return {!THREE.MeshBasicMaterial} The material.
 */
function decalMaterial(map, color, polyOff) {
  const m = new THREE.MeshBasicMaterial({
    color: color || new THREE.Color(0x000000),
    map: map || null,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: polyOff || -2,
    polygonOffsetUnits: polyOff || -2,
    fog: false,
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader =
        sh.vertexShader
            .replace(
                '#include <common>',
                '#include <common>\nattribute float aAlpha; varying float vDecalA;')
            .replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nvDecalA = aAlpha;');
    sh.fragmentShader =
        sh.fragmentShader
            .replace(
                '#include <common>',
                '#include <common>\nvarying float vDecalA;')
            .replace(
                '#include <map_fragment>',
                '#include <map_fragment>\ndiffuseColor.a *= vDecalA;');
  };
  m.customProgramCacheKey = () => 'apex-decal';
  return m;
}
AX.decalMaterial = decalMaterial;

/**
 * The scene of one track: built by _buildStyled (js/passstyle.js), then its
 * static parts frozen.
 */
class World {
  /**
   * @param {!THREE.WebGLRenderer} renderer The renderer.
   * @param {!Object} track The Track the world is built for.
   * @param {?Object=} opts Options: sky (sky id, default 'violet'), quality
   *     ('high', 'low', 'ultra' or 'trash').
   */
  constructor(renderer, track, opts) {
    opts = opts || {};
    this.renderer = renderer;
    this.track = track;
    this.skyId = opts.sky || 'violet';
    // ultra: everything Low has, and less still; trash: less than ultra
    // (passstyle.js).
    this.trash = opts.quality === 'trash';
    this.ultra = this.trash || opts.quality === 'ultra';
    this.q = this.ultra ? 'low' : (opts.quality || 'high');
    this.scene = new THREE.Scene();
    this.aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
    this.startLights = [];
    this.disposables = [];
    // The golden-hour world, for every track (js/passstyle.js).
    this._buildStyled();
    this._freezeStatic();
  }
  // Everything built so far stands still: trees, grass, rocks, walls,
  // ground, buildings. Their matrices are worked out once here and never
  // again; otherwise every updateMatrixWorld() walks some 6000 objects each
  // frame (about 0.8 ms each time).
  // Left moving: the lights and their targets (the shadow follows the
  // camera), the sky dome (follows the camera) and the clouds (they turn).
  // Whatever is added later (bikes, ghost, marks, particles) updates as
  // usual. The scene's own matrix is frozen too, so it does not force a
  // recalculation down the whole tree, and scene.autoUpdate is off: the game
  // updates the scene once per frame before drawing (game.js frame).
  _freezeStatic() {
    const sc = this.scene;
    const moving =
        new Set([this.sky, this.clouds, this.cloudBanks].filter(Boolean));
    sc.traverse((o) => {
      if (o.isLight && o.target) moving.add(o.target);
    });
    sc.updateMatrixWorld(true);
    const walk = (o) => {
      if (moving.has(o) || o.isLight || o.isCamera) return;
      o.matrixAutoUpdate = false;
      for (let i = 0; i < o.children.length; i++) {
        walk(o.children[i]);
      }
    };
    walk(sc);
    sc.autoUpdate = false;
  }
  /**
   * Lights the first n of the five start lights (the gantry and its lights
   * come from passstyle.js).
   * @param {number} n Lights on, 0..5.
   */
  setStartLights(n) {
    for (let k = 0; k < 5; k++) {
      this.startLights[k].material.color.setRGB(
          k < n ? 4.5 : 0.13, k < n ? 0.25 : 0.03, k < n ? 0.15 : 0.02);
    }
  }
  /**
   * Per-frame update: sun, sky dome and wind time.
   * @param {{x: number, y: (number|undefined), z: number}} focus The point
   *     to centre on (the camera) [m].
   * @param {number} time Time for the wind uniform [s].
   */
  update(focus, time) {
    // The shadow light follows the camera, snapped to its texels
    // (passstyle.js).
    this.placeSun(focus);
    this.sky.position.set(focus.x, focus.y || 0, focus.z);
    if (AX.windT) AX.windT.value = time;
  }
  /** Frees geometries, materials and textures of the whole scene. */
  dispose() {
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach((m) => {
          for (const k in m) {
            const v = m[k];
            if (v && v.isTexture && v !== this.env) v.dispose();
          }
          m.dispose();
        });
      }
    });
    if (this.env) this.env.dispose();
    // The decoded world file and its fine ground (js/realworld.js).
    if (this.track && this.track.real && AX.RealWorld) AX.RealWorld.release();
  }
}
AX.World = World;
AX.worldTex = {
  canvasTex,
  pixelTex,
  fbm,
  hash2,
  hexRGB,
  textTex,
  decalMaterial,
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
