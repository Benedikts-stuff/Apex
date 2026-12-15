/**
 * @fileoverview After the rain: the bikes mirrored in the wet road.
 *
 * passstyle.js draws the rest of the wet road (glare, sky, puddles). Only the
 * bikes are mirrored, not trees, walls or rails. Each bike is drawn a second
 * time, seen from below its own patch of road: the camera mirrored about the
 * road's plane under that bike. That is a real view from beneath the road, so
 * light, shadows and the bike's own sheen fall as in a mirror, and each bike's
 * mirror image touches its tyres even where bikes stand at different heights.
 *
 * The picture is a half or a quarter of the frame (by graphics level), with its
 * depth. Only the road shader reads it, at its own place on the screen, so a
 * mirrored bike can only ever appear on the road. It shows it only where the
 * mirrored bike lies beneath that road (not on a road further down the hill
 * that happens to be behind it on screen), softer and fainter the further the
 * road is from the nearest bike's contact patch, by Fresnel, most in puddles.
 * The dry moods never build any of it: setup returns null, nothing is drawn,
 * nothing is paid.
 */
(function() {
const AX = window.AX;
// By graphics level.
// div: the picture's size, a fraction of the frame.
// blur: [at the contact patch, growth per metre away from it], in metres on
//   the road.
// fade: [m] from the contact patch where the mirror image has faded out.
// k: its strength.
// n: at most this many bikes mirrored (the nearest; the rest fade out at the
//   cut, see GAP), else as many as the road shader takes.
// Ultra and trash have none: each mirrored bike is one more full draw of it,
// too dear for ultra's faint hint (ultra keeps the sky and the sun's streak,
// trash only the darker road).
const Q = {
  high: {div: 2, blur: [0.012, 0.05], fade: 6, k: 1},
  medium: {div: 2, blur: [0.02, 0.07], fade: 6, k: 1},
  low: {div: 4, blur: [0.06, 0.2], fade: 5, k: 0.85, n: 3},
};
// [m] from the camera: a far bike's mirror image fades out over this range
// (it is a few pixels by then).
const FAR = [90, 140];
// [m] More bikes than the road shader takes (a race of ten): the nearest are
// mirrored, and a bike near the cut fades with its lead over the first one
// left out: nil when level, all of it at GAP metres ahead. So a bike drops
// out or comes in only at nothing, never with a switch, whichever way the
// places change.
const GAP = 6;

/**
 * Builds the wet-road mirror for a world, or nothing when it has none.
 * @param {?Object} world The world (needs wet, roadMirror uniforms, styled).
 * @param {!THREE.WebGLRenderer} renderer The game's renderer.
 * @param {string} quality The graphics level (high, medium, low, ...).
 * @return {?Object} The mirror's state for render/done/dispose, or null when
 *     dry, on ultra or trash, or without WebGL 2.
 */
function setup(world, renderer, quality) {
  const u = world && world.wet && world.roadMirror;
  const q = Q[quality];
  // Not on WebGL 1: no mipmaps on its odd size, depth only by extension.
  if (!u || !q || !world.styled || !renderer.capabilities.isWebGL2) return null;
  // sRGB like the post target: the bikes' materials keep the very program
  // they are drawn with anyway. Mipmaps: the road reads its blur from them
  // (made once, after the last bike: see render).
  const rt = new THREE.WebGLRenderTarget(2, 2, {
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    encoding: THREE.sRGBEncoding,
    depthBuffer: true,
    stencilBuffer: false,
  });
  rt.texture.generateMipmaps = false;
  // 24 bits
  rt.depthTexture = new THREE.DepthTexture(2, 2);
  rt.depthTexture.type = THREE.UnsignedIntType;
  const cam = new THREE.PerspectiveCamera();
  cam.matrixAutoUpdate = false;
  // The lights stay on in the mirror's pass, the rest of the world is hidden
  // for it: what (at the scene's top) holds a light.
  const keep = new Set();
  world.scene.traverse((o) => {
    if (o.isLight) keep.add(top(o, world.scene));
  });
  u.uMirror.value = rt.texture;
  u.uMirrorD.value = rt.depthTexture;
  u.uMirrorOn.value = 0;
  u.uMirrorQ.value.set(q.blur[0], q.blur[1], q.fade, q.k);
  // A bike mirrored only in part (w < 1): the picture so far is dimmed after
  // it, see render. Only the alpha is scaled (the picture holds
  // premultiplied colours, so that is all of it).
  const dim =
      new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: {uK: {value: 1}},
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.ZeroFactor,
        blendDst: THREE.SrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.SrcAlphaFactor,
        vertexShader:
            'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader:
            'uniform float uK; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, uK); }',
      }));
  dim.frustumCulled = false;
  const dimS = new THREE.Scene();
  dimS.add(dim);
  return {
    world,
    renderer,
    q,
    u,
    rt,
    cam,
    keep,
    dim,
    dimS,
    dimC: new THREE.OrthographicCamera(),
    w: new WeakMap(),
    keepF: new Set(),
    sw: 0,
    sh: 0,
    hint: new WeakMap(),
    all: [],
    list: [],
    pool: [],
    hid: [],
    v: new THREE.Vector3(),
    n: new THREE.Vector3(),
    a: new THREE.Vector3(),
    R: new THREE.Matrix4(),
    c: new THREE.Color(),
  };
}
function top(o, scene) {
  while (o.parent && o.parent !== scene) {
    o = o.parent;
  }
  return o;
}

// The road's plane under a bike: through the road's surface where it stands,
// tilted like the road there. The heights come from the track (roadY: the
// ribbon's own surface, which models.js stands the bikes on), not from the
// bike, which lifts off over a crest.
function plane(m, vis, out, nrm) {
  const t = m.world.track;
  const p = vis.root.position;
  const e = vis.root.matrixWorld.elements;
  // hw: along the bike, half its wheelbase.
  const hx = Math.hypot(e[0], e[2]) || 1;
  const cx = e[0] / hx;
  const cz = e[2] / hx;
  const hw = Math.max(0.5, (vis.hx || 0.7) * (vis.scale || 1));
  const i = t.nearest(p.x, p.z, m.hint.has(vis) ? m.hint.get(vis) : -1);
  m.hint.set(vis, i);
  const y = (x, z) => t.roadY(x, z, i);
  const yF = y(p.x + cx * hw, p.z + cz * hw);
  const yB = y(p.x - cx * hw, p.z - cz * hw);
  const yL = y(p.x + cz * 0.7, p.z - cx * 0.7);
  const yR = y(p.x - cz * 0.7, p.z + cx * 0.7);
  // The ribbon lies 2 cm over the track's own heights.
  out.set(p.x, (yF + yB) / 2 + 0.02, p.z);
  // Half the way from there to the front tyre's contact patch.
  m.a.set(cx * hw, (yF - yB) / 2, cz * hw);
  // Its normal: the slope along the bike crossed with the slope across the
  // road.
  const ax = cx * 2 * hw;
  const ay = yF - yB;
  const az = cz * 2 * hw;
  const bx = cz * 1.4;
  const by = yL - yR;
  const bz = -cx * 1.4;
  nrm.set(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx).normalize();
  if (nrm.y < 0) nrm.negate();
}

/**
 * Draws the mirror picture for this frame's camera and fills the road
 * shader's uniforms (contact patches, lens, on/off).
 * @param {!Object} m The mirror from setup.
 * @param {!THREE.Scene} scene The world's scene.
 * @param {!THREE.PerspectiveCamera} camera This frame's camera.
 * @param {!Array<?Object>} bikes Every bike there is ({root, rider}, as
 *     models.js builds them); hidden ones are skipped.
 */
function render(m, scene, camera, bikes) {
  const r = m.renderer;
  const u = m.u;
  const q = m.q;
  // The picture follows the frame's size (window resized, dynamic
  // resolution).
  r.getDrawingBufferSize(_s);
  const W = Math.max(2, Math.round(_s.x / q.div));
  const H = Math.max(2, Math.round(_s.y / q.div));
  if (W !== m.sw || H !== m.sh) {
    m.sw = W;
    m.sh = H;
    m.rt.setSize(W, H);
  }
  u.uMirrorPx.value.set(1 / _s.x, 1 / _s.y, 1 / W, 1 / H);
  // The bikes to mirror and how much (w): shown, not too far, at most as
  // many as the road shader takes (the nearest), those near the cut fading
  // (GAP). Drawn farthest first (see the dimming below).
  const A = m.all;
  const L = m.list;
  const C = u.uMirrorC.value;
  const CA = u.uMirrorA.value;
  const MAXB = Math.min(C.length, q.n || C.length);
  A.length = 0;
  L.length = 0;
  camera.updateMatrixWorld();
  const cp = camera.position;
  for (const v of bikes) {
    if (!v || !v.root.visible || !v.root.parent) continue;
    const e = m.pool[A.length] || (m.pool[A.length] = {});
    e.v = v;
    e.rv = v.rider.group.visible;
    e.d = v.root.position.distanceTo(cp);
    A.push(e);
  }
  A.sort((a, b) => a.d - b.d);
  const dCut = A.length > MAXB ? A[MAXB].d : Infinity;
  for (const e of A) {
    e.w = (1 - smooth(FAR[0], FAR[1], e.d)) * smooth(0, GAP, dCut - e.d);
    m.w.set(e.v, e.w);
    if (e.w > 0.002) L.push(e);
  }
  L.reverse();
  for (let k = 0; k < C.length; k++) {
    C[k].set(0, 0, -1e5, 0);
  }
  if (!L.length) {
    for (const e of A) {
      e.v = null;
    }
    u.uMirrorOn.value = 0;
    return;
  }
  // The camera's lens, mirrored left to right: a mirrored view turns every
  // triangle over, so this draws it the right way round (the road reads the
  // picture flipped back). Plus what the road shader needs to turn the depth
  // back into metres.
  const P = m.cam.projectionMatrix.copy(camera.projectionMatrix);
  const pe = P.elements;
  pe[0] = -pe[0];
  pe[4] = -pe[4];
  pe[8] = -pe[8];
  pe[12] = -pe[12];
  m.cam.projectionMatrixInverse.copy(P).invert();
  u.uMirrorP.value.set(
      camera.projectionMatrix.elements[0] / 2,
      camera.projectionMatrix.elements[5] / 2, camera.near, camera.far);
  // The world hidden but for the lights, the bikes and the riders' shared
  // limbs (AX.RiderBatch: refilled for each bike alone).
  const keep = m.keepF;
  const RB = AX.RiderBatch;
  const hid = m.hid;
  keep.clear();
  hid.length = 0;
  for (const o of m.keep) {
    keep.add(o);
  }
  for (const e of A) {
    keep.add(top(e.v.root, scene));
    keep.add(top(e.v.rider.group, scene));
  }
  if (RB) {
    for (const k in RB.ims) {
      keep.add(RB.ims[k]);
    }
  }
  const ac = r.autoClear;
  const cc = r.getClearColor(m.c);
  const ca = r.getClearAlpha();
  const rt0 = r.getRenderTarget();
  const sh = r.shadowMap.autoUpdate;
  const au = scene.autoUpdate;
  const bg = scene.background;
  try {
    for (const o of scene.children) {
      if (o.visible && !keep.has(o)) {
        o.visible = false;
        hid.push(o);
      }
    }
    // The frame draws its own shadow map after this; the scene's matrices
    // are current (game.js).
    r.shadowMap.autoUpdate = false;
    scene.autoUpdate = false;
    scene.background = null;
    r.autoClear = false;
    r.setRenderTarget(m.rt);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, false);
    for (let k = 0; k < L.length; k++) {
      const v = L[k].v;
      // This bike alone.
      for (const e of A) {
        const on = e === L[k];
        e.v.root.visible = on;
        e.v.rider.group.visible = on && e.rv;
      }
      if (RB && RB.entries.length) RB.flush(scene);
      plane(m, v, m.v, m.n);
      // The reflection about that plane: x - 2 n (n.(x - p)).
      const n = m.n;
      const dd = 2 * n.dot(m.v);
      const R = m.R;
      R.set(
          1 - 2 * n.x * n.x, -2 * n.x * n.y, -2 * n.x * n.z, dd * n.x,
          -2 * n.y * n.x, 1 - 2 * n.y * n.y, -2 * n.y * n.z, dd * n.y,
          -2 * n.z * n.x, -2 * n.z * n.y, 1 - 2 * n.z * n.z, dd * n.z, 0, 0, 0,
          1);
      m.cam.matrixWorld.multiplyMatrices(R, camera.matrixWorld);
      // A bike mirrored in part: everything drawn so far (it and the farther
      // ones, all weaker still) is dimmed by its share of the next one's
      // weight, so in the end each bike stands at its own w (the nearest
      // last, mostly at 1: nothing to do). The mipmaps are made once, after
      // the last draw.
      const dk = L[k].w / (k + 1 < L.length ? L[k + 1].w : 1);
      const last = k === L.length - 1;
      const gm = (g) => {
        m.rt.texture.generateMipmaps = g;
      };
      gm(last && dk > 0.999);
      r.render(scene, m.cam);
      if (dk <= 0.999) {
        m.dim.material.uniforms.uK.value = dk;
        gm(last);
        r.render(m.dimS, m.dimC);
      }
      gm(false);
      // Its contact patches for the road shader (in the camera's view
      // space).
      m.a.add(m.v).applyMatrix4(camera.matrixWorldInverse);
      m.v.applyMatrix4(camera.matrixWorldInverse);
      C[k].set(m.v.x, m.v.y, m.v.z, 1);
      CA[k].subVectors(m.a, m.v);
    }
  } finally {
    for (const o of hid) {
      o.visible = true;
    }
    hid.length = 0;
    for (const e of A) {
      e.v.root.visible = true;
      e.v.rider.group.visible = e.rv;
    }
    if (RB && RB.entries.length) RB.flush(scene);
    // The list holds no bike past its frame.
    for (const e of A) {
      e.v = null;
    }
    r.setRenderTarget(rt0);
    r.setClearColor(cc, ca);
    r.autoClear = ac;
    r.shadowMap.autoUpdate = sh;
    scene.autoUpdate = au;
    scene.background = bg;
  }
  u.uMirrorOn.value = 1;
}

/**
 * Switches the mirror off once the frame's picture is drawn. The mirror
 * belongs to that camera, so it is off for any other view until the next
 * frame draws it again (the photo point's tripod never sees it).
 * @param {!Object} m The mirror from setup.
 */
function done(m) {
  m.u.uMirrorOn.value = 0;
}

/**
 * Frees the mirror's GPU resources and unhooks it from the road shader.
 * @param {?Object} m The mirror from setup, or null.
 */
function dispose(m) {
  if (!m) return;
  m.u.uMirrorOn.value = 0;
  m.u.uMirror.value = null;
  m.u.uMirrorD.value = null;
  m.rt.depthTexture.dispose();
  m.rt.dispose();
  m.dim.geometry.dispose();
  m.dim.material.dispose();
}
const _s = new THREE.Vector2();
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

AX.WetMirror = {
  setup,
  render,
  done,
  dispose,
};
})();
