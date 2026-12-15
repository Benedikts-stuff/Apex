/**
 * @fileoverview The styled world (js/passstyle.js _buildStyled) built
 * headless in node, for counts and for proof that a world did not change.
 *
 * Uses the real three r128 and the real world code; only the renderer, PMREM
 * and the 2D canvas are stubbed (no WebGL, nothing drawn).
 *
 *     node tools/circuit/world.js <id> [sky] [quality] [--hash] [--root DIR]
 *
 * sky: violet | blue | rain (default violet).
 * quality: high | medium | low | ultra | trash (default high).
 * counts (default): one JSON line with meshes (every mesh in the scene except
 *   the hidden far-LOD twins of the trees: an upper bound on the draw calls
 *   before frustum culling), the twins, instances, per mesh name, and the
 *   world's styleInfo.
 * --hash: '<id> <sky> <quality> <meshes> <hash>', a hash of every object's
 *   type, name, visibility and world matrix, every geometry attribute and
 *   index, instance matrices and colours, and each material's type, colour,
 *   program cache key and the shader its onBeforeCompile produces (the
 *   produced text, not the function's source).
 * --root DIR: build another checkout's world (e.g. a git worktree or a
 *   `git archive` of a baseline commit) to compare hashes.
 *
 * As a module: require('./world.js')(root) ->
 *   {build(id, sky, quality), counts(world), hash(world), AX, THREE}.
 * One root per process (the scripts set globals). Used by
 * tools/circuit/canyon.check.js.
 */
'use strict';
const path = require('path');
let loaded = null;

/**
 * Loads three and the world scripts from a checkout, once per process.
 * @param {?string=} root The checkout to load; defaults to this repo.
 * @return {!Object} {build, counts, hash, AX, THREE}: build(id, sky, quality)
 *     makes an AX.World, counts(world) and hash(world) describe one.
 */
function load(root) {
  root = path.resolve(root || path.join(__dirname, '../..'));
  if (loaded) {
    if (loaded.root !== root) {
      throw new Error('world.js: one root per process (' + loaded.root + ')');
    }
    return loaded.api;
  }
  const noop = () => {};
  globalThis.window = globalThis;
  globalThis.self = globalThis;
  const ctx2d = new Proxy({}, {
    get: (o, k) => k === 'createImageData' || k === 'getImageData' ?
        (w, h) => ({
          data:
              new Uint8ClampedArray((w.width || w) * (h || w.height || 1) * 4),
        }) :
        k === 'measureText' ? () => ({width: 10}) :
                              (k in o ? o[k] : noop),
    set: (o, k, v) => {
      o[k] = v;
      return true;
    },
  });
  globalThis.document = {
    createElement: () =>
        ({width: 1, height: 1, getContext: () => ctx2d, style: {}}),
    createElementNS: () => ({style: {}}),
    addEventListener: noop,
    body: {appendChild: noop},
  };
  if (!globalThis.navigator) globalThis.navigator = {userAgent: 'node'};
  const THREE = globalThis.THREE = require(path.join(root, 'three.min.js'));
  for (const f
           of ['js/core.js', 'js/track.js', 'js/models.js', 'js/world.js',
               'js/realworld.js', 'js/flora.js', 'js/passstyle.js']) {
    require(path.join(root, f));
  }
  THREE.PMREMGenerator = function() {
    this.fromScene = () => ({texture: new THREE.Texture()});
    this.dispose = noop;
  };
  const renderer = {
    capabilities: {getMaxAnisotropy: () => 8, maxTextureSize: 16384},
    getRenderTarget: noop,
    setRenderTarget: noop,
    render: noop,
    shadowMap: {},
    copyTextureToTexture: noop,
  };
  const AX = globalThis.AX;
  const build = (id, sky, quality) => new AX.World(
      renderer, new AX.Track(id),
      {sky: sky || 'violet', quality: quality || 'high'});
  // Meshes and instances in the scene; the hidden far-LOD tree twins are
  // counted apart.
  const counts = (w) => {
    const by = {};
    const far = new Set((w.treeLod || []).map((c) => c.far));
    let meshes = 0;
    let inst = 0;
    let lodFar = 0;
    w.scene.traverse((o) => {
      if (!o.isMesh) return;
      if (far.has(o)) {
        lodFar++;
        return;
      }
      meshes++;
      const n = o.name || '(unnamed)';
      const b = by[n] || (by[n] = {meshes: 0, inst: 0});
      b.meshes++;
      if (o.isInstancedMesh) {
        b.inst += o.count;
        inst += o.count;
      } else if (o.geometry && o.geometry.isInstancedBufferGeometry) {
        b.inst += o.geometry.instanceCount;
        inst += o.geometry.instanceCount;
      }
    });
    return {meshes, lodFarMeshes: lodFar, instances: inst, by};
  };
  // A short sha1 over the scene, see the overview for what goes in.
  const hash = (w) => {
    const h = require('crypto').createHash('sha1');
    const fb = (a) => {
      if (a) h.update(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
    };
    let n = 0;
    const LIB = {
      MeshStandardMaterial: 'standard',
      MeshBasicMaterial: 'basic',
      MeshLambertMaterial: 'lambert',
    };
    w.scene.traverse((o) => {
      h.update(o.type + '|' + o.name + '|' + o.visible);
      if (o.matrixWorld) fb(new Float64Array(o.matrixWorld.elements));
      if (!(o.isMesh || o.isPoints || o.isLine)) return;
      n++;
      const g = o.geometry;
      for (const k of Object.keys(g.attributes).sort()) {
        h.update(k);
        fb(g.attributes[k].array);
      }
      if (g.index) fb(g.index.array);
      if (o.isInstancedMesh) {
        h.update(String(o.count));
        fb(o.instanceMatrix.array);
        if (o.instanceColor) fb(o.instanceColor.array);
      }
      for (const m of [].concat(o.material)) {
        let sh = '';
        if (m.onBeforeCompile && m.onBeforeCompile.length) {
          const L = THREE.ShaderLib[LIB[m.type] || 'standard'];
          const s = {
            uniforms: {},
            vertexShader: L.vertexShader,
            fragmentShader: L.fragmentShader,
          };
          m.onBeforeCompile(s, {});
          sh = s.vertexShader + s.fragmentShader +
              Object.keys(s.uniforms).join();
        }
        h.update(
            m.type +
            (m.customProgramCacheKey ? m.customProgramCacheKey() : '') +
            (m.color ? m.color.getHexString() : '') + sh);
      }
    });
    return {meshes: n, hash: h.digest('hex').slice(0, 16)};
  };
  loaded = {root, api: {build, counts, hash, AX, THREE}};
  return loaded.api;
}
module.exports = load;
if (require.main === module) {
  const a = process.argv.slice(2);
  const flag = (k) => {
    const i = a.indexOf(k);
    if (i < 0) return null;
    const v = a[i + 1];
    a.splice(i, 2);
    return v;
  };
  const root = flag('--root');
  const H = a.includes('--hash');
  if (H) a.splice(a.indexOf('--hash'), 1);
  const [id, sky = 'violet', q = 'high'] = a;
  if (!id) {
    console.error(
        'usage: node tools/circuit/world.js <id> [sky] [quality] [--hash] [--root DIR]');
    process.exit(2);
  }
  const W = load(root);
  const t0 = Date.now();
  const w = W.build(id, sky, q);
  const ms = Date.now() - t0;
  if (H) {
    const r = W.hash(w);
    console.log(id, sky, q, r.meshes, r.hash);
  } else {
    console.log(JSON.stringify({
      id,
      sky,
      q,
      ms,
      ...W.counts(w),
      styleInfo: {...w.styleInfo, shadows: undefined},
    }));
  }
  process.exit(0);
}
