/**
 * @fileoverview APEX asset loader: turns the packed models into merged meshes.
 *
 * Reads the models packed into assets/pack_*.js by tools/build_assets.py
 * (glTF JSON + binary, or whole GLB files) and turns each into a few merged
 * meshes, one per material, with node transforms baked in. That keeps
 * instancing and shadows cheap.
 *
 * The bikes come one file each (assets/bike_<variant>.js,
 * tools/pack_bikes.py): only the one you ride is loaded before the menu, the
 * others behind it (loadBike, ensureBike), pausing while START waits for a
 * file (hold). Each file comes by fetch, its bytes counted for the loading
 * screen's progress (script; sizes in js/sizes.js).
 *
 * Bikes and rider are meshopt-compressed (EXT_meshopt_compression, decoded by
 * js/vendor/meshopt_decoder.js); their positions, normals and colours come as
 * small integers (KHR_mesh_quantization). The bikes' models come sealed
 * (unseal; tools/pack_seal.py).
 */
(function(root) {
'use strict';
const AX = root.AX;
const THREE = root.THREE;
// The packed textures and models (assets/pack_*.js), empty before any.
const PACK = () => root.APEX_PACK || {tex: {}, models: {}};
// This script's ?v= cache buster, passed on to the files it loads.
const VER = (() => {
  const s = root.document && root.document.currentScript;
  const m = s && /[?&]v=([^&]+)/.exec(s.src);
  return m ? m[1] : '';
})();

function b64ToBuf(b64) {
  const bin = atob(b64);
  const n = bin.length;
  const u = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    u[i] = bin.charCodeAt(i);
  }
  return u.buffer;
}
/* seal: begin - a bike's models come sealed (tools/pack_seal.py): XORed
   with a keystream (sfc32 seeded by cyrb128 of SEAL and the model's name),
   so its file holds no plain glTF (the CGTrader Royalty Free licence,
   21A.3). unseal opens the bytes in place. tools/ui/packs.test.js runs the
   code between this line and seal: end. */
const SEAL = 'e245c7408d6f484e0e4fb4c45011a0a8';
function unseal(u, name) {
  const s = SEAL + '|' + name;
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0, k; i < s.length; i++) {
    k = s.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  let a = h1 | 0;
  let b = h2 | 0;
  let c = h3 | 0;
  let d = h4 | 0;
  let t;
  // u starts on a 4-byte boundary: b64ToBuf's own buffer.
  const n = u.length;
  const w = n >> 2;
  const words = new Uint32Array(u.buffer, u.byteOffset, w);
  for (let i = -12; i <= w; i++) {
    t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    if (i < 0) continue;
    if (i < w) {
      words[i] ^= t;
    }
    // The last few bytes: the low bytes of one more word.
    else {
      for (let k = 0; k < (n & 3); k++) {
        u[w * 4 + k] ^= (t >>> (8 * k)) & 255;
      }
    }
  }
  return u;
}
/* seal: end */
function parseGLB(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a GLB');
  let off = 12;
  let json = null;
  let bin = null;
  while (off < buf.byteLength) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    if (type === 0x4E4F534A) {
      json = JSON.parse(
          new TextDecoder().decode(new Uint8Array(buf, off + 8, len)));
    } else if (type === 0x004E4942) {
      bin = buf.slice(off + 8, off + 8 + len);
    }
    off += 8 + len;
  }
  return {json, bin};
}
// EXT_meshopt_compression: every compressed bufferView is decoded and
// appended to the binary, and the view pointed at its decoded bytes (the
// fallback buffer it names has no data in the file). Then the accessors read
// it like any other view.
function unpackMeshopt(j, bin) {
  const views =
      (j.bufferViews ||
       []).filter((v) => v.extensions && v.extensions.EXT_meshopt_compression);
  if (!views.length) return bin;
  const D = root.MeshoptDecoder;
  if (!D) throw new Error('meshopt decoder missing');
  const out = [];
  let len = bin.byteLength;
  for (const v of views) {
    const e = v.extensions.EXT_meshopt_compression;
    const src = new Uint8Array(bin, e.byteOffset || 0, e.byteLength);
    const dst = new Uint8Array(e.count * e.byteStride);
    D.decodeGltfBuffer(
        dst, e.count, e.byteStride, src, e.mode, e.filter || 'NONE');
    len = (len + 3) & ~3;
    out.push([len, dst]);
    v.buffer = 0;
    v.byteOffset = len;
    v.byteLength = dst.byteLength;
    if (e.mode === 'ATTRIBUTES') v.byteStride = e.byteStride;
    delete v.extensions;
    len += dst.byteLength;
  }
  const all = new Uint8Array(len);
  all.set(new Uint8Array(bin), 0);
  for (const [o, d] of out) {
    all.set(d, o);
  }
  return all.buffer;
}
const COMP = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
};
const NCOMP = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT4: 16,
};
// An accessor's values as floats, strided or not, normalized integers
// scaled to 0..1 (or -1..1).
function readAccessor(j, bin, idx) {
  const a = j.accessors[idx];
  const bv = j.bufferViews[a.bufferView];
  const T = COMP[a.componentType];
  const nc = NCOMP[a.type];
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const stride = bv.byteStride || 0;
  const es = T.BYTES_PER_ELEMENT;
  const out = new Float32Array(a.count * nc);
  if (!stride || stride === nc * es) {
    const src = new T(bin, off, a.count * nc);
    for (let i = 0; i < out.length; i++) {
      out[i] = src[i];
    }
  } else {
    const dv = new DataView(bin);
    const get = {
      5126: (o) => dv.getFloat32(o, true),
      5123: (o) => dv.getUint16(o, true),
      5121: (o) => dv.getUint8(o),
      5125: (o) => dv.getUint32(o, true),
      5122: (o) => dv.getInt16(o, true),
      5120: (o) => dv.getInt8(o),
    }[a.componentType];
    for (let i = 0; i < a.count; i++) {
      for (let k = 0; k < nc; k++) {
        out[i * nc + k] = get(off + i * stride + k * es);
      }
    }
  }
  if (a.normalized) {
    const d =
        {5121: 255, 5123: 65535, 5120: 127, 5122: 32767}[a.componentType] || 1;
    for (let i = 0; i < out.length; i++) {
      out[i] /= d;
    }
  }
  return out;
}
// Resolves to the image, or null when it does not load.
function loadImage(src) {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
}

// Packed textures ('tex:' uris) by uri, shared between models.
const texCache = {};
async function makeTexture(j, bin, texIndex, srgb) {
  const t = j.textures[texIndex];
  const im = j.images[t.source];
  let src;
  if (im.uri && im.uri.startsWith('tex:')) {
    src = PACK().tex[im.uri.slice(4)];
  } else if (im.uri) {
    src = im.uri;
  } else if (im.bufferView != null) {
    const bv = j.bufferViews[im.bufferView];
    src = URL.createObjectURL(new Blob(
        [new Uint8Array(bin, bv.byteOffset || 0, bv.byteLength)],
        {type: im.mimeType || 'image/png'}));
  }
  const key = im.uri && im.uri.startsWith('tex:') ? im.uri : null;
  if (key && texCache[key]) return texCache[key];
  const img = await loadImage(src);
  if (!img) return null;
  const tex = new THREE.Texture(img);
  tex.flipY = false;
  tex.encoding = srgb ? THREE.sRGBEncoding : THREE.LinearEncoding;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  if (key) texCache[key] = tex;
  return tex;
}
async function makeMaterial(j, bin, mi) {
  const m = j.materials ? j.materials[mi] : null;
  const mat = new THREE.MeshStandardMaterial({roughness: 0.85, metalness: 0});
  if (!m) return mat;
  const pbr = m.pbrMetallicRoughness || {};
  const unlit = m.extensions && m.extensions.KHR_materials_unlit;
  // glTF factors are already linear.
  if (pbr.baseColorFactor) {
    mat.color.setRGB(
        pbr.baseColorFactor[0], pbr.baseColorFactor[1], pbr.baseColorFactor[2]);
  }
  if (pbr.baseColorTexture) {
    mat.map = await makeTexture(j, bin, pbr.baseColorTexture.index, true);
  }
  mat.metalness =
      unlit ? 0 : (pbr.metallicFactor != null ? pbr.metallicFactor : 1);
  mat.roughness =
      unlit ? 0.8 : (pbr.roughnessFactor != null ? pbr.roughnessFactor : 1);
  if (m.alphaMode === 'MASK') {
    mat.alphaTest = m.alphaCutoff != null ? m.alphaCutoff : 0.5;
  } else if (m.alphaMode === 'BLEND') {
    mat.transparent = true;
    mat.depthWrite = false;
  }
  if (m.doubleSided) mat.side = THREE.DoubleSide;
  mat.name = m.name || '';
  return mat;
}

// Builds a model: one merged BufferGeometry per material, node transforms
// baked in.
async function build(name, entry) {
  let j;
  let bin;
  if (entry.glb) {
    const buf = b64ToBuf(entry.glb);
    if (entry.enc === 1) {
      unseal(new Uint8Array(buf), name);
    } else if (entry.enc) {
      throw new Error('unknown seal ' + entry.enc);
    }
    ({json: j, bin} = parseGLB(buf));
  } else {
    j = entry.json;
    bin = b64ToBuf(entry.bin);
  }
  bin = unpackMeshopt(j, bin);
  const groups = new Map();
  const mtx = new THREE.Matrix4();
  const nm = new THREE.Matrix3();
  const visit = (ni, parent) => {
    const n = j.nodes[ni];
    const local = new THREE.Matrix4();
    if (n.matrix) {
      local.fromArray(n.matrix);
    } else {
      local.compose(
          new THREE.Vector3().fromArray(n.translation || [0, 0, 0]),
          new THREE.Quaternion().fromArray(n.rotation || [0, 0, 0, 1]),
          new THREE.Vector3().fromArray(n.scale || [1, 1, 1]));
    }
    const world = parent.clone().multiply(local);
    if (n.mesh != null) {
      for (const p of j.meshes[n.mesh].primitives) {
        if (p.mode != null && p.mode !== 4) continue;
        const pos = readAccessor(j, bin, p.attributes.POSITION);
        const nor = p.attributes.NORMAL != null ?
            readAccessor(j, bin, p.attributes.NORMAL) :
            null;
        const uv = p.attributes.TEXCOORD_0 != null ?
            readAccessor(j, bin, p.attributes.TEXCOORD_0) :
            null;
        const idx = p.indices != null ? readAccessor(j, bin, p.indices) : null;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        if (nor) g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        // Vertex colours (e.g. baked ambient occlusion), kept as RGB.
        if (p.attributes.COLOR_0 != null) {
          const ca = readAccessor(j, bin, p.attributes.COLOR_0);
          const nc = j.accessors[p.attributes.COLOR_0].type === 'VEC4' ? 4 : 3;
          const cc = new Float32Array(pos.length);
          for (let k = 0; k < pos.length / 3; k++) {
            cc[k * 3] = ca[k * nc];
            cc[k * 3 + 1] = ca[k * nc + 1];
            cc[k * 3 + 2] = ca[k * nc + 2];
          }
          g.setAttribute('color', new THREE.BufferAttribute(cc, 3));
        }
        g.setIndex(
            idx ? Array.from(idx) :
                  Array.from({length: pos.length / 3}, (_, k) => k));
        g.applyMatrix4(world);
        if (!nor) g.computeVertexNormals();
        const key = p.material != null ? p.material : -1;
        (groups.get(key) || groups.set(key, []).get(key)).push(g);
      }
    }
    (n.children || []).forEach((c) => visit(c, world));
  };
  const scene =
      j.scenes ? j.scenes[j.scene || 0] : {nodes: j.nodes.map((_, i) => i)};
  scene.nodes.forEach((ni) => visit(ni, mtx));
  const parts = [];
  const box = new THREE.Box3();
  for (const [mi, list] of groups) {
    let n = 0;
    let ni = 0;
    list.forEach((g) => {
      n += g.attributes.position.count;
      ni += g.index.count;
    });
    const hasC = list.some((g) => g.attributes.color);
    const P = new Float32Array(n * 3);
    const N = new Float32Array(n * 3);
    const U = new Float32Array(n * 2);
    const C = hasC ? new Float32Array(n * 3).fill(1) : null;
    const I = n > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let o = 0;
    let oi = 0;
    for (const g of list) {
      const c = g.attributes.position.count;
      const ix = g.index.array;
      P.set(g.attributes.position.array, o * 3);
      N.set(g.attributes.normal.array, o * 3);
      if (g.attributes.uv) U.set(g.attributes.uv.array, o * 2);
      if (C && g.attributes.color) C.set(g.attributes.color.array, o * 3);
      for (let k = 0; k < ix.length; k++) {
        I[oi + k] = ix[k] + o;
      }
      o += c;
      oi += ix.length;
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    geo.setIndex(new THREE.BufferAttribute(I, 1));
    if (C) geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    box.union(geo.boundingBox);
    parts.push({geometry: geo, material: await makeMaterial(j, bin, mi)});
  }
  return {
    name,
    parts,
    box,
    verts: parts.reduce((s, p) => s + p.geometry.attributes.position.count, 0),
    tris: parts.reduce((s, p) => s + p.geometry.index.count / 3, 0),
  };
}

const models = {};
const building = {};
AX.Assets = {
  models,
  /**
   * @param {string} name A model name.
   * @return {boolean} Whether the model is built.
   */
  has: (name) => !!models[name],
  /**
   * @param {string} name A model name.
   * @return {?Object} The built model ({name, parts, box, verts, tris}), or
   *     null.
   */
  get: (name) => models[name] || null,
  /**
   * @param {string=} prefix Only names starting with it.
   * @return {!Array<string>} The names of the built models.
   */
  names: (prefix) =>
      Object.keys(models).filter((k) => !prefix || k.startsWith(prefix)),
  /**
   * A plain Group of meshes, for one-off placement.
   * @param {string} name A model name.
   * @param {?Object=} opts material: a function mapping each part's
   *     material to the one to use; cast, receive: shadows (default on).
   * @return {?THREE.Group} The group, or null when the model is not built.
   */
  instance(name, opts) {
    const m = models[name];
    if (!m) return null;
    opts = opts || {};
    const g = new THREE.Group();
    for (const p of m.parts) {
      const mesh = new THREE.Mesh(
          p.geometry, opts.material ? opts.material(p.material) : p.material);
      mesh.castShadow = opts.cast !== false;
      mesh.receiveShadow = opts.receive !== false;
      g.add(mesh);
    }
    return g;
  },
  /**
   * Builds every packed model not built yet; a model that fails is logged
   * and skipped.
   * @param {function(number)=} onProgress Hears the share done, 0..1.
   * @return {!Promise<number>} The number of packed models.
   */
  async loadAll(onProgress) {
    if (root.MeshoptDecoder) await root.MeshoptDecoder.ready;
    const P = PACK();
    const keys = Object.keys(P.models);
    let n = 0;
    for (const k of keys) {
      if (!models[k]) {
        try {
          if (!building[k]) {
            building[k] = build(k, P.models[k])
                              .then((m) => (models[k] = m))
                              .finally(() => {
                                delete building[k];
                              });
          }
          await building[k];
        } catch (e) {
          console.warn('[assets] failed', k, e);
        }
      }
      n++;
      if (onProgress) onProgress(n / keys.length);
    }
    return keys.length;
  },
  // ---- bikes, one file each

  /**
   * @param {?Object} spec A bike spec (AX.BIKES entry).
   * @return {?string} The model variant of a bike (a naked one without its
   *     own model is a 'duetto'), or null when it rides the procedural one.
   */
  variantOf: (spec) =>
      (spec && spec.style ? spec.style.model ||
               (spec.style.fairing === 'naked' ? 'duetto' : null) :
                            null),
  /**
   * @param {string} id A bike id.
   * @return {boolean} Whether the bike's model is in (or it has none to
   *     load).
   */
  bikeReady(id) {
    const v = AX.Assets.variantOf(AX.BIKES[id]);
    return !v || bikes[v] === true;
  },
  /**
   * Loads the bike's file (once) and builds its models; resolves when they
   * are ready (or the file could not be had).
   * @param {?string} v The model variant.
   * @param {function(number)=} onBytes Hears how many bytes of the file are
   *     in so far (also when another caller started the download).
   * @return {!Promise<void>}
   */
  loadBike(v, onBytes) {
    if (!v) return Promise.resolve();
    if (bikes[v] === true) return Promise.resolve();
    const src = 'assets/bike_' + v + '.js';
    if (!bikes[v]) {
      bikes[v] = script(src, heard(src))
                     .then(() => AX.Assets.loadAll())
                     // No file: it rides with the procedural model.
                     .catch((e) => console.warn('[assets] bike', v, e))
                     .then(() => {
                       bikes[v] = true;
                     });
    }
    return follow(src, bikes[v], onBytes);
  },
  /**
   * The file a bike still has to load, for the loading screen's sizes.
   * @param {string} id A bike id.
   * @return {?string} The file, or null: none, or it is in.
   */
  bikeFile(id) {
    const v = AX.Assets.variantOf(AX.BIKES[id]);
    return v && bikes[v] !== true ? 'assets/bike_' + v + '.js' : null;
  },
  /**
   * The file a track still has to load, for the loading screen's sizes.
   * @param {string} id A track id.
   * @return {?string} The file, or null: none, or it is in.
   */
  worldFile(id) {
    return AX.Assets.worldReady(id) ? null : 'tracks/' + id + '.world.js';
  },
  /**
   * Whether a track's ground data is in. A real track's is its own big
   * file (tracks/<id>.world.js); other tracks have none.
   * @param {string} id A track id.
   * @return {boolean}
   */
  worldReady(id) {
    const d = AX.TRACKS && AX.TRACKS[id];
    return !(d && d.real) || !!(AX.TRACK_WORLD && AX.TRACK_WORLD[id]);
  },
  /**
   * Loads a real track's world file unless it is in.
   * @param {string} id A track id.
   * @param {function(number)=} onBytes Hears the bytes of it so far.
   * @return {!Promise<boolean>} Whether the world is in; a failed load may
   *     be tried again.
   */
  ensureTrackWorld(id, onBytes) {
    if (AX.Assets.worldReady(id)) return Promise.resolve(true);
    const src = 'tracks/' + id + '.world.js';
    if (!worlds[id]) {
      worlds[id] =
          script(src, heard(src)).then(() => AX.Assets.worldReady(id), (e) => {
            console.warn('[assets] track world', id, e);
            return false;
          });
    }
    // A failed load may be tried again.
    return follow(src, worlds[id], onBytes).then((ok) => {
      if (!ok) delete worlds[id];
      return ok;
    });
  },
  /**
   * Loads a bike's model by bike id (loadBike for its variant).
   * @param {string} id A bike id.
   * @param {function(number)=} onBytes Hears the bytes of its file so far.
   * @return {!Promise<void>}
   */
  ensureBike(id, onBytes) {
    return AX.Assets.loadBike(AX.Assets.variantOf(AX.BIKES[id]), onBytes);
  },
  /**
   * Marks a load START waits for: the bikes behind the menu start no new
   * file until it is in (the one under way goes on).
   * @param {!Promise<*>} p The load.
   * @return {!Promise<*>} p.
   */
  hold(p) {
    held.add(p);
    const off = () => held.delete(p);
    p.then(off, off);
    return p;
  },
  /**
   * Loads every other bike, one after another, behind the menu.
   * @param {function(string)=} onBike Hears each bike id done (its card
   *     picture can be drawn).
   * @return {!Promise<void>}
   */
  async loadOtherBikes(onBike) {
    for (const id of AX.BIKE_ORDER || Object.keys(AX.BIKES)) {
      while (held.size) {
        await Promise.all([...held].map((p) => p.catch(() => {})));
      }
      if (AX.Assets.bikeReady(id)) continue;
      await AX.Assets.ensureBike(id);
      if (onBike) onBike(id);
    }
  },
};
// track id -> promise of its world file
const worlds = {};
// variant -> true (loaded) or the promise of it
const bikes = {};
// The loads START waits for (hold).
const held = new Set();
// file -> bytes of it in so far; file -> who wants to hear them
const got = {};
const ears = {};
// A download starts (from 0); returns its onBytes, which tells every ear.
const heard = (src) => {
  got[src] = 0;
  return (n) => {
    got[src] = n;
    for (const f of ears[src] || []) {
      f(n);
    }
  };
};
// onBytes hears src's bytes until p is settled.
function follow(src, p, onBytes) {
  if (!onBytes) return p;
  (ears[src] = ears[src] || []).push(onBytes);
  if (got[src]) onBytes(got[src]);
  const off = () => {
    const i = ears[src].indexOf(onBytes);
    if (i >= 0) ears[src].splice(i, 1);
  };
  p.then(off, off);
  return p;
}
// A script file: fetched and read piece by piece (onBytes hears the bytes so
// far), then run as an inline script. Where fetch cannot have it (file://),
// a plain <script src>, without progress.
function script(src, onBytes) {
  const url = src + (VER ? '?v=' + VER : '');
  const doc = root.document;
  const tag = () => new Promise((res, rej) => {
    const s = doc.createElement('script');
    s.src = url;
    s.async = true;
    s.onload = res;
    s.onerror = () => rej(new Error('could not load ' + src));
    doc.head.appendChild(s);
  });
  if (!root.fetch || root.location.protocol === 'file:') return tag();
  return root.fetch(url)
      .then(
          async (r) => {
            if (!r.ok) {
              throw new Error('could not load ' + src + ' (' + r.status + ')');
            }
            if (!r.body || !r.body.getReader) return r.text();
            const rd = r.body.getReader();
            const dec = new TextDecoder();
            const parts = [];
            let n = 0;
            for (;;) {
              const {done, value} = await rd.read();
              if (done) break;
              n += value.length;
              parts.push(dec.decode(value, {stream: true}));
              if (onBytes) onBytes(n);
            }
            parts.push(dec.decode());
            return parts.join('');
          },
          () => null)
      .then((text) => {
        // Fetch failed: the browser may still have it as a script.
        if (text === null) return tag();
        const s = doc.createElement('script');
        s.textContent = text + '\n//# sourceURL=' + url;
        doc.head.appendChild(s);
      });
}
})(typeof globalThis !== 'undefined' ? globalThis : window);
