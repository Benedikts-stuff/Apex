/**
 * @fileoverview The garage behind the menu: a dark room with the bike on a
 * rear paddock stand and the rider seated on it.
 *
 * No track world stands behind the menu. The camera turns round the bike only
 * when asked (mouse wheel, a drag, the pad's right stick), damped, never by
 * itself.
 *
 * The room is the Blender garage (tools/blender_garage.py, packed into
 * assets/pack_garage.js by tools/pack_garage.py) with two anchors: `stand`
 * (the floor point under the bike's middle) and `cam` (what the camera looks
 * at). Its lights are made here; the export carries none. The placeholder room
 * (floor, walls, a warm spot on the bike) only stands in when that file did
 * not come.
 *
 * The bike is a visual only (AX.Models.buildBike, no physics bike): it is
 * turned about its front tyre's contact point until the rear tyre hangs 3 cm
 * over the floor (standLift), and the stand is shaped to reach its rear axle.
 *
 * The math at the top runs in Node too (tools/ui/garage.test.js); the rest
 * needs THREE and the game's models.
 */
(function(root) {
'use strict';
const AX = root.AX = root.AX || {};

// ---- The orbit camera: input moves the targets, the camera follows them
// with exponential damping.
// Rad per wheel delta unit, per dragged pixel, per second at full stick.
const WHEEL_RAD = 0.0025;
const DRAG_RAD = 0.008;
const STICK_RAD = 2.2;
// RATE: damping [1/s]. PITCH_MIN/MAX [rad]. R0: orbit radius [m].
// LIFT: rear tyre over the floor [m].
const RATE = 6;
const PITCH_MIN = 0.10;
const PITCH_MAX = 0.45;
const R0 = 8.2;
const LIFT = 0.03;
// The three-quarter view from the front (the bike faces +x).
const START = Object.freeze({yaw: 0.62, pitch: 0.22, tYaw: 0.62, tPitch: 0.22});
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/**
 * One damped step of the orbit camera: the input moves the targets (pitch
 * clamped), yaw and pitch ease towards them. With no input and settled it
 * returns exactly where it was.
 * @param {{yaw: number, pitch: number, tYaw: number, tPitch: number}} o
 *     The orbit state [rad].
 * @param {{dYaw: (number|undefined), dPitch: (number|undefined)}} input
 *     Target changes this step [rad].
 * @param {number} dt Time step [s].
 * @return {{yaw: number, pitch: number, tYaw: number, tPitch: number}} The
 *     new orbit state.
 */
function orbitStep(o, input, dt) {
  const tYaw = o.tYaw + (input.dYaw || 0);
  const tPitch = clamp(o.tPitch + (input.dPitch || 0), PITCH_MIN, PITCH_MAX);
  const k = 1 - Math.exp(-RATE * dt);
  return {
    yaw: o.yaw + (tYaw - o.yaw) * k,
    pitch: o.pitch + (tPitch - o.pitch) * k,
    tYaw,
    tPitch,
  };
}
/**
 * The camera's position on its orbit round a centre, and its look target.
 * @param {{yaw: number, pitch: number}} o The orbit state [rad].
 * @param {{x: number, y: number, z: number}} c The centre [m].
 * @param {?number=} R Orbit radius [m]; R0 (8.2 m) when omitted.
 * @return {{pos: {x: number, y: number, z: number},
 *     look: {x: number, y: number, z: number}}} Camera position and target.
 */
function camPose(o, c, R) {
  R = R == null ? R0 : R;
  const cp = Math.cos(o.pitch);
  return {
    pos: {
      x: c.x + R * cp * Math.cos(o.yaw),
      y: c.y + R * Math.sin(o.pitch),
      z: c.z + R * cp * Math.sin(o.yaw),
    },
    look: {x: c.x, y: c.y, z: c.z},
  };
}
/**
 * The bike on the stand: lifted by y (the front tyre's lowest point onto
 * the floor), then turned by pitch about that point until the rear tyre's
 * lowest point is LIFT over the floor:
 * wheelbase * sin(pitch) + (rear - front) * cos(pitch) = LIFT.
 * @param {{rearWheelBottomY: number, frontWheelBottomY: number,
 *     wheelbase: number}} b The bike's tyre bottoms and wheelbase [m].
 * @return {{y: number, pitch: number}} Lift [m] and pitch [rad].
 */
function standLift(b) {
  const d = b.rearWheelBottomY - b.frontWheelBottomY;
  const w = b.wheelbase;
  return {
    y: -b.frontWheelBottomY,
    pitch: Math.asin(clamp(LIFT / Math.hypot(w, d), -1, 1)) - Math.atan2(d, w),
  };
}

// ---- The room (needs THREE).
// cur: { id, vis, holder, stand }
let group = null;
let anchors = null;
let env = null;
let cur = null;
const lin = (hex) => new root.THREE.Color(hex).convertSRGBToLinear();
// A few soft light panels round a dark box: the bike's paint and metal
// reflect a room, not a sky.
function makeEnv(renderer) {
  const T = root.THREE;
  if (!renderer || !T.PMREMGenerator) return null;
  const sc = new T.Scene();
  const box = new T.Mesh(
      new T.BoxGeometry(20, 8, 20),
      new T.MeshBasicMaterial({color: lin(0x1b1c20), side: T.BackSide}));
  box.position.y = 3;
  sc.add(box);
  for (const [w, h, x, y, z, ry, col, k] of [
           [9, 1.2, 0, 7.6, 0, 0, 0xffe2bc, 2.4],
           [6, 1.6, 0, 3.2, -9.9, 0, 0xc8d6ee, 0.9],
           [6, 1.6, -9.9, 3.2, 0, Math.PI / 2, 0xffe9d0, 0.7],
           [5, 1.2, 9.9, 2.8, 3, -Math.PI / 2, 0xffffff, 0.5]]) {
    const m = new T.Mesh(
        new T.PlaneGeometry(w, h),
        new T.MeshBasicMaterial(
            {color: lin(col).multiplyScalar(k), side: T.DoubleSide}));
    m.position.set(x, y, z);
    if (y > 7) {
      m.rotation.x = Math.PI / 2;
    } else {
      m.rotation.y = ry;
    }
    sc.add(m);
  }
  const pm = new T.PMREMGenerator(renderer);
  const rt = pm.fromScene(sc, 0.04);
  pm.dispose();
  sc.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
  return rt.texture;
}
function placeholder() {
  const T = root.THREE;
  const g = new T.Group();
  g.name = 'garage';
  const mat = (hex, rough, metal) => new T.MeshStandardMaterial(
      {color: lin(hex), roughness: rough, metalness: metal || 0});
  // The room: far enough round the bike for the camera's whole circle
  // (8.2 m).
  const W = 22;
  const H = 6;
  const floor =
      new T.Mesh(new T.PlaneGeometry(W, W), mat(0x2b2c2f, 0.82, 0.05));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);
  const wallM = mat(0x23252a, 0.92);
  const stripM =
      new T.MeshBasicMaterial({color: lin(0xf3e4cc).multiplyScalar(0.55)});
  const baseM = mat(0x17181b, 0.9);
  // Four walls, each with a dim light strip and a dark skirting board.
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2;
    const s = new T.Group();
    s.rotation.y = a;
    g.add(s);
    const wall = new T.Mesh(new T.PlaneGeometry(W, H), wallM);
    wall.position.set(0, H / 2, -W / 2);
    wall.receiveShadow = true;
    s.add(wall);
    const strip = new T.Mesh(new T.PlaneGeometry(W * 0.6, 0.12), stripM);
    strip.position.set(0, 3.4, -W / 2 + 0.02);
    s.add(strip);
    const base = new T.Mesh(new T.BoxGeometry(W, 0.18, 0.06), baseM);
    base.position.set(0, 0.09, -W / 2 + 0.03);
    s.add(base);
  }
  const ceil = new T.Mesh(new T.PlaneGeometry(W, W), mat(0x141518, 1));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  g.add(ceil);
  // A lighter mat under the bike, where the spot falls.
  const mat0 =
      new T.Mesh(new T.CircleGeometry(2.6, 48), mat(0x34353a, 0.7, 0.05));
  mat0.rotation.x = -Math.PI / 2;
  mat0.position.y = 0.002;
  mat0.receiveShadow = true;
  g.add(mat0);
  // Light: a little sky from above, a warm key spot on the bike, a cool rim
  // from behind, a faint fill.
  g.add(new T.HemisphereLight(lin(0xb9c3d6), lin(0x18181b), 0.55));
  const key = new T.SpotLight(0xffd8a8, 2.1, 0, 0.62, 0.65, 1);
  key.position.set(2.6, 5.4, 2.2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 2;
  key.shadow.camera.far = 12;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  const rim = new T.DirectionalLight(0x9fb6dd, 0.65);
  rim.position.set(-5, 3.2, -4);
  const fill = new T.DirectionalLight(0xfff1e0, 0.3);
  fill.position.set(4, 2, 5);
  for (const l of [key, rim, fill]) {
    l.target.position.set(0, 0.6, 0);
    g.add(l, l.target);
  }
  const stand = new T.Object3D();
  stand.name = 'stand';
  g.add(stand);
  // The look target: a little ahead of the bike's middle, 0.8 m up.
  const cam = new T.Object3D();
  cam.name = 'cam';
  cam.position.set(0.3, 0.8, 0);
  g.add(cam);
  return g;
}
// The Blender garage: its meshes (one per material, casting no shadow: the
// lamp housings hang over the bike) and anchors, lit as its renders were
// (the garage_lights reference in tools/blender_garage.py): two warm spots
// over the stand, the bike the brightest thing in the picture, the hall dim
// and cool from above. The lamps' own glass (G_lamp) glows, unlit.
function blenderRoom() {
  const T = root.THREE;
  const g = new T.Group();
  g.name = 'garage';
  const glow = new T.MeshBasicMaterial({color: lin(0xffe2bc)});
  glow.name = 'G_lamp';
  const inst = AX.Assets.instance('garage', {
    cast: false,
    receive: true,
    material: (m) => (m.name === 'G_lamp' ? glow : m),
  });
  inst.traverse((q) => {
    if (q.isMesh && q.material.metalness > 0.3) q.userData.garageMetal = true;
  });
  g.add(inst);
  const A = AX.GARAGE_ANCHORS || {};
  for (const [k, d] of [['stand', [0, 0, 0]], ['cam', [0.3, 0.8, 0]]]) {
    const o = new T.Object3D();
    o.name = k;
    o.position.fromArray(A[k] || d);
    g.add(o);
  }
  // Linear colours.
  const warm = new T.Color(1.0, 0.8, 0.6);
  const cool = new T.Color(0.86, 0.9, 1.0);
  // The ambient: the wall lamps' faint warmth everywhere.
  g.add(
      new T.HemisphereLight(cool, lin(0x16171a), GLOOK.room),
      new T.AmbientLight(new T.Color(1.0, 0.92, 0.82), GLOOK.walls));
  const spot = (x, z, k, shadow) => {
    const l = new T.SpotLight(warm, k, 0, 0.54, 0.55, 1);
    l.position.set(x, 4.85, z);
    l.target.position.set(0, 0.5, 0);
    g.add(l, l.target);
    if (shadow) {
      l.castShadow = true;
      l.shadow.mapSize.set(1024, 1024);
      l.shadow.camera.near = 2;
      l.shadow.camera.far = 8;
      l.shadow.bias = -0.0004;
      l.shadow.normalBias = 0.02;
    }
  };
  spot(1.4, 1.1, GLOOK.keyA, true);
  spot(-1.2, -1.0, GLOOK.keyB, false);
  // The ceiling's light on the walls and props.
  const fill = new T.DirectionalLight(cool, GLOOK.fill);
  fill.position.set(-3, 6, -2);
  fill.target.position.set(0, 0, 0);
  g.add(fill, fill.target);
  return g;
}
// Light strengths of the Blender garage (hemisphere, ambient, the two
// spots, the fill).
const GLOOK = {
  room: 0.6,
  walls: 0.3,
  keyA: 2.4,
  keyB: 1.4,
  fill: 0.5,
};
// The bare stage when the room itself cannot be built: the two anchors and a
// light, so the menu still comes (with the bike on it).
function emptyStage() {
  const T = root.THREE;
  const g = new T.Group();
  g.name = 'garage';
  g.add(new T.HemisphereLight(0xffffff, 0x202022, 1.1));
  for (const [k, y] of [['stand', 0], ['cam', 0.8]]) {
    const o = new T.Object3D();
    o.name = k;
    o.position.set(k === 'cam' ? 0.3 : 0, y, 0);
    g.add(o);
  }
  return g;
}
/**
 * Puts the garage group into the scene: the Blender garage once there is
 * one (a model 'garage' with its anchors in
 * AX.GARAGE_ANCHORS = { stand: [x, y, z], cam: [x, y, z] },
 * assets/pack_garage.js), else the placeholder room; if that fails too, the
 * bare stage. It never throws: the boot goes on to the menu whatever happens
 * here.
 * @param {!Object} scene The THREE scene.
 * @param {{renderer: (?Object|undefined)}=} opts renderer: for the room's
 *     reflections.
 * @return {!Promise<void>}
 */
function build(scene, opts) {
  const T = root.THREE;
  opts = opts || {};
  if (group) {
    if (group.parent !== scene) scene.add(group);
    return Promise.resolve();
  }
  const warn = (what, e) => console.warn('[garage] ' + what, e);
  try {
    if (AX.Assets && AX.Assets.has('garage')) group = blenderRoom();
  } catch (e) {
    warn('the garage model', e);
    group = null;
  }
  if (!group) {
    try {
      group = placeholder();
    } catch (e) {
      warn('the placeholder room', e);
      group = emptyStage();
    }
  }
  anchors = {
    stand: group.getObjectByName('stand'),
    cam: group.getObjectByName('cam'),
  };
  try {
    env = makeEnv(opts.renderer);
  } catch (e) {
    warn('the reflections', e);
    env = null;
  }
  // The room's steel and chrome reflect it.
  if (env) {
    group.traverse((q) => {
      if (q.isMesh && q.userData.garageMetal) {
        q.material.envMap = env;
        q.material.envMapIntensity = 0.35;
      }
    });
  }
  scene.background = lin(0x111214);
  scene.add(group);
  group.updateMatrixWorld(true);
  return Promise.resolve();
}
/**
 * Shows or hides the garage.
 * @param {*} on Truthy to show.
 */
function show(on) {
  if (group) group.visible = !!on;
}

// ---- The bike on the stand.
const _v = () => new root.THREE.Vector3();
// The lowest point of an object's visible meshes (world y), where along x it
// is, and how far out to the side it reaches.
function lowest(o) {
  const v = _v();
  let y = Infinity;
  let x = 0;
  let z = 0;
  o.updateMatrixWorld(true);
  o.traverseVisible((q) => {
    // No position: a modelled wheel, an empty mesh holding its parts.
    if (!q.isMesh || q.isInstancedMesh || q.userData.shadowProxy) return;
    const p = q.geometry.attributes.position;
    if (!p) return;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(q.matrixWorld);
      if (v.y < y) {
        y = v.y;
        x = v.x;
      }
      if (Math.abs(v.z) > z) z = Math.abs(v.z);
    }
  });
  return {y, x, z};
}
// A rear paddock stand reaching the rear axle at (ax, ay), its arms just
// outside the tyre (z = +-zs); floor at y = 0.
function makeStand(ax, ay, zs) {
  const T = root.THREE;
  const g = new T.Group();
  const m = new T.MeshStandardMaterial(
      {color: lin(0x9a2a20), roughness: 0.45, metalness: 0.35});
  const dark =
      new T.MeshStandardMaterial({color: lin(0x18191c), roughness: 0.7});
  const tube = (a, b, r, mm) => {
    const d = new T.Vector3().subVectors(b, a);
    const me =
        new T.Mesh(new T.CylinderGeometry(r, r, d.length(), 10), mm || m);
    me.position.copy(a).addScaledVector(d, 0.5);
    me.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
    me.castShadow = true;
    me.receiveShadow = true;
    g.add(me);
  };
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const bx = ax - 0.34;
  const by = 0.07;
  for (const s of [-1, 1]) {
    // The lifting arm.
    tube(V(bx, by, s * zs), V(ax, ay - 0.035, s * zs), 0.022);
    // Its rubber pad under the swingarm.
    tube(V(ax, ay - 0.035, s * zs), V(ax, ay + 0.01, s * zs), 0.03, dark);
    const w = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 0.03, 16), dark);
    w.rotation.x = Math.PI / 2;
    w.position.set(bx, 0.05, s * (zs + 0.03));
    w.castShadow = true;
    g.add(w);
  }
  // The cross bar.
  tube(V(bx, by, -zs), V(bx, by, zs), 0.024);
  // The lever, pushed down to the floor behind (the bike lifted).
  tube(V(bx, by, 0), V(bx - 0.62, 0.035, 0), 0.02);
  return g;
}
function disposeTree(o) {
  o.traverse((q) => {
    if (q.geometry) q.geometry.dispose();
    if (q.material) q.material.dispose();
  });
}
/**
 * Puts the menu bike on the stand: a visual of bike id, the rider seated.
 * @param {string} id The bike id (a key of AX.BIKES).
 * @return {boolean} False (and the old bike kept) while its file is not in.
 */
function setBike(id) {
  const T = root.THREE;
  const spec = AX.BIKES && AX.BIKES[id];
  if (!group || !spec || !AX.Assets.bikeReady(id)) return false;
  if (cur && cur.id === id) return true;
  const vis = AX.Models.buildBike(spec, AX.RIDERS[0], {env, batch: false});
  // Standing still, upright, engine at idle; the rider's pose eased in over a
  // second.
  const st = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    slope: 0,
    lean: 0,
    pitch: 0,
    speed: 0,
    aLong: 0,
    spin: 0,
    slipAngle: 0,
    steer: 0,
    brake: 0,
    rearBrake: 0,
    throttle: 0,
    surf: AX.SURF ? AX.SURF.ROAD : 0,
    crashed: false,
    rd: {},
    spec,
    rpm: spec.idle,
    fx: {},
  };
  for (let k = 0; k < 60; k++) {
    AX.Models.syncBike(vis, st, 1 / 60, k / 60);
  }
  vis.root.updateMatrixWorld(true);
  const f = lowest(vis.wheelF);
  const r = lowest(vis.wheelR);
  const L = standLift({
    rearWheelBottomY: r.y,
    frontWheelBottomY: f.y,
    wheelbase: f.x - r.x,
  });
  // Turned about the front contact point: the holder sits there, the bike
  // hangs from it.
  const holder = new T.Group();
  holder.position.set(f.x, 0, 0);
  holder.rotation.z = -L.pitch;
  vis.root.position.x -= f.x;
  vis.root.position.y += L.y;
  holder.add(vis.root);
  anchors.stand.add(holder);
  holder.updateMatrixWorld(true);
  const ax = vis.wheelR.getWorldPosition(_v());
  anchors.stand.worldToLocal(ax);
  const stand = makeStand(ax.x, ax.y, Math.max(0.15, r.z + 0.05));
  anchors.stand.add(stand);
  if (cur) {
    anchors.stand.remove(cur.holder, cur.stand);
    disposeTree(cur.stand);
    // A stand-alone rider's limbs are copies of their own: disposeBike
    // leaves them.
    cur.vis.rider.group.traverse((q) => {
      if (q.isMesh && q.userData.rb) q.geometry.dispose();
    });
    AX.Models.disposeBike(cur.vis);
  }
  cur = {id, vis, holder, stand};
  return true;
}

AX.Garage = {
  GLOOK,
  WHEEL_RAD,
  DRAG_RAD,
  STICK_RAD,
  START,
  orbitStep,
  camPose,
  standLift,
  build,
  show,
  setBike,
  // The bike's visual on the stand, or null.
  get bike() {
    return cur ? cur.vis : null;
  },
  // The id of the bike on the stand (the menu's pick once its file is in).
  get id() {
    return cur ? cur.id : null;
  },
  get shown() {
    return !!group && group.visible;
  },
  get env() {
    return env;
  },
  /**
   * The camera's centre (the `cam` anchor) in world space.
   * @return {{x: number, y: number, z: number}} The centre [m].
   */
  center() {
    if (!anchors) return {x: 0.3, y: 0.8, z: 0};
    const p = anchors.cam.getWorldPosition(_v());
    return {x: p.x, y: p.y, z: p.z};
  },
  /**
   * The floor under the bike (the `stand` anchor) in world space.
   * @return {number} Its height [m].
   */
  floorY() {
    return anchors ? anchors.stand.getWorldPosition(_v()).y : 0;
  },
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
