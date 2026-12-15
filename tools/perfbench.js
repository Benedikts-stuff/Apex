/**
 * @fileoverview APEX performance bench: paste into the browser console (or run
 * through a test driver) on a running game.
 *
 * Freezes a race on the grid, times the game's frame (CPU) and the GPU work
 * (EXT_disjoint_timer_query_webgl2), counts draw calls, and keeps a picture of
 * the frame to compare against after a change (sessionStorage, so it survives
 * a reload).
 *
 *     await APEXBENCH.setup('waldring')   start a race on that track, wait for
 *                                         the grid, freeze
 *     await APEXBENCH.measure()           { cpu, gpu, calls, tris, objects }
 *     APEXBENCH.snap('base')              keep the current picture as 'base'
 *     APEXBENCH.compare('base')           { meanDiff, maxDiff, pctOver8 }
 *                                         against it
 *
 * Sound off: settings vol 0 before starting.
 */
(function() {
'use strict';
const B = window.APEXBENCH = {};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms) => {
  const t0 = performance.now();
  while (!f()) {
    if (performance.now() - t0 > ms) return false;
    await wait(100);
  }
  return true;
};

/**
 * Starts a race on the track, waits for the grid and freezes it.
 * @param {string} track Track id.
 * @param {!Object=} opts Optional options: quality (default 'high').
 * @return {!Promise<string>} The game state afterwards.
 */
B.setup = async function(track, opts) {
  const G = window.APEX;
  opts = opts || {};
  await until(() => G._ready && G.state === 'menu', 60000);
  Object.assign(G._settings, {
    track,
    mode: 'race',
    cam: 'chase',
    quality: opts.quality || 'high',
    vol: 0,
    opp: 5,
  });
  G._manual = false;
  // The same riders, colours and start every time: the game seeds its
  // choices from the clock.
  const dn = Date.now;
  Date.now = () => 1700000000000;
  // Retried: a start right after loading can be ignored.
  if (G.state !== 'countdown') {
    for (let k = 0; k < 20 && G.state !== 'countdown'; k++) {
      if (G.state === 'menu') G._ui.startFromMenu();
      await until(() => G.state === 'countdown', 4000);
    }
  }
  Date.now = dn;
  await wait(1500);
  G._manual = true;
  await wait(200);
  // The wind's clock: the grass stands the same way every time.
  AX.windT.value = 10;
  // Falling leaves are random.
  const sc = G.world.scene;
  sc.traverse((o) => {
    if (/^psLeaves(Falling|Wake)/.test(o.name || '')) o.visible = false;
  });
  return G.state;
};
/**
 * A fixed spot instead of the grid: a time trial, the player held standing
 * at a track sample, some metres across the road.
 *
 *     await APEXBENCH.setupAt('waldring', 330, 2)
 *
 * is the hairpin at T1, looking into the sun (the slowest view found so far).
 * @param {string} track Track id.
 * @param {number} idx Track sample index.
 * @param {number} d Offset across the road [m].
 * @return {!Promise<string>} The game state afterwards.
 */
B.setupAt = async function(track, idx, d) {
  const G = window.APEX;
  await until(() => G._ready && G.state === 'menu', 60000);
  Object.assign(
      G._settings, {track, mode: 'tt', cam: 'chase', quality: 'high', vol: 0});
  G._manual = false;
  for (let k = 0; k < 20 && G.state === 'menu'; k++) {
    G._ui.startFromMenu();
    await until(() => G.state !== 'menu', 4000);
  }
  await until(() => G.state === 'race', 60000);
  await wait(500);
  G._manual = true;
  await wait(200);
  G.dyn = 1;
  G.dynLocked = true;
  const t = G.track;
  const p = G.player;
  B.pin = () => {
    const x = t.px[idx] + t.nx[idx] * d;
    const z = t.pz[idx] + t.nz[idx] * d;
    const y = t.heightAt ? t.heightAt(idx, 0) : 0;
    const yaw = t.yaw[idx];
    Object.assign(p, {
      x,
      z,
      y,
      yaw,
      idx,
      d,
      vx: Math.cos(yaw) * 0.01,
      vz: Math.sin(yaw) * 0.01,
      speed: 0,
      lean: 0,
      crashed: false,
      _px: x,
      _pz: z,
      _py: y,
      _pyaw: yaw,
      _plean: 0,
    });
  };
  // The clock from here: a frame from the clock's old reading would run with
  // a negative step and the camera's easing blows up.
  now = performance.now();
  G._r.resetClock();
  AX.windT.value = 10;
  G.camInit = false;
  for (let i = 0; i < 60; i++) {
    frame();
  }
  G.world.scene.traverse((o) => {
    if (/^psLeaves(Falling|Wake)/.test(o.name || '')) o.visible = false;
  });
  return G.state;
};
let now = 0;
const frame = () => {
  const G = window.APEX;
  if (B.pin) B.pin();
  now += 1000 / 144;
  G._r.frame(now);
  AX.windT.value = 10;
};
/**
 * Times n frames: median CPU time and 90th percentile, median GPU time (null
 * without the timer extension), draw calls, triangles and scene objects.
 * @param {number=} n Number of frames (default 40).
 * @return {!Promise<!Object>} { cpu, cpuP90, gpu, calls, tris, objects,
 *     matrixAutoUpdate, size }, times in ms.
 */
B.measure = async function(n) {
  const G = window.APEX;
  const r = G._r.renderer;
  const gl = r.getContext();
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  n = n || 40;
  now = performance.now();
  G._r.resetClock();
  for (let i = 0; i < 5; i++) {
    frame();
  }
  gl.finish();
  const cpu = [];
  for (let i = 0; i < n; i++) {
    const s = performance.now();
    frame();
    cpu.push(performance.now() - s);
    gl.finish();
  }
  let gpu = null;
  if (ext) {
    const qs = [];
    for (let i = 0; i < n; i++) {
      const q = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      frame();
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      qs.push(q);
    }
    gl.flush();
    const g = [];
    for (const q of qs) {
      while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
        await wait(5);
      }
      g.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(q);
    }
    g.sort((a, b) => a - b);
    gpu = +g[g.length >> 1].toFixed(2);
  }
  r.info.autoReset = false;
  r.info.reset();
  frame();
  const calls = r.info.render.calls;
  const tris = r.info.render.triangles;
  r.info.autoReset = true;
  let objects = 0;
  let autoM = 0;
  G.world.scene.traverse((o) => {
    objects++;
    if (o.matrixAutoUpdate) autoM++;
  });
  cpu.sort((a, b) => a - b);
  return {
    cpu: +cpu[cpu.length >> 1].toFixed(2),
    cpuP90: +cpu[Math.floor(cpu.length * 0.9)].toFixed(2),
    gpu,
    calls,
    tris,
    objects,
    matrixAutoUpdate: autoM,
    size: [r.domElement.width, r.domElement.height],
  };
};
// The picture as the player sees it: drawn and read back in one go (the
// canvas keeps no copy). A fixed camera behind the player's grid slot: the
// game's own camera eases in and never lands on exactly the same spot.
const grab = () => {
  const G = window.APEX;
  const r = G._r.renderer;
  const gl = r.getContext();
  frame();
  const p = G.player;
  const fx = Math.cos(p.yaw);
  const fz = Math.sin(p.yaw);
  const y = p.y || 0;
  const cam = G._r.camera.clone();
  cam.position.set(p.x - fx * 6.2, y + 2.15, p.z - fz * 6.2);
  cam.lookAt(p.x + fx * 9, y + 1.05, p.z + fz * 9);
  cam.fov = 60;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  G.world.scene.updateMatrixWorld();
  AX.RiderBatch.flush(G.world.scene);
  G._r.post.render(G.world.scene, cam);
  const w = r.domElement.width;
  const h = r.domElement.height;
  const px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  return {w, h, px};
};
const enc = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  }
  return btoa(s);
};
const dec = (b) => {
  const s = atob(b);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    u[i] = s.charCodeAt(i);
  }
  return u;
};
// Kept: every second pixel in both directions, RGB (full detail would not
// fit sessionStorage).
const shrink = ({w, h, px}) => {
  const W = w >> 1;
  const H = h >> 1;
  const o = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const s = ((y * 2) * w + x * 2) * 4;
      const d = (y * W + x) * 3;
      o[d] = px[s];
      o[d + 1] = px[s + 1];
      o[d + 2] = px[s + 2];
    }
  }
  return {W, H, o};
};
/**
 * Keeps the current picture in sessionStorage under a name.
 * @param {string} name Name to keep it under.
 * @return {!Array<number>} Width and height of the kept picture.
 */
B.snap = function(name) {
  const s = shrink(grab());
  sessionStorage.setItem(
      'bench_' + name, JSON.stringify({W: s.W, H: s.H, d: enc(s.o)}));
  return [s.W, s.H];
};
/**
 * Compares the current picture with a kept one.
 * @param {string} name Name of the kept picture.
 * @return {!Object|string} { meanDiff, maxDiff, pctOver8 } (pctOver8: share
 *     of channel values off by more than 8 [%]), or a message when there is
 *     nothing to compare.
 */
B.compare = function(name) {
  const ref = JSON.parse(sessionStorage.getItem('bench_' + name) || 'null');
  if (!ref) return 'no ' + name;
  const s = shrink(grab());
  if (s.W !== ref.W || s.H !== ref.H) return 'size differs';
  const a = dec(ref.d);
  const b = s.o;
  let sum = 0;
  let max = 0;
  let over = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    sum += d;
    if (d > max) max = d;
    if (d > 8) over++;
  }
  return {
    meanDiff: +(sum / a.length).toFixed(3),
    maxDiff: max,
    pctOver8: +(100 * over / a.length).toFixed(3),
  };
};
/**
 * The difference to a kept picture as an image (red where it changed), to
 * look at.
 * @param {string} name Name of the kept picture.
 * @return {string} A PNG data URL.
 */
B.diffImage = function(name) {
  const ref = JSON.parse(sessionStorage.getItem('bench_' + name));
  const s = shrink(grab());
  const a = dec(ref.d);
  const c = document.createElement('canvas');
  c.width = s.W;
  c.height = s.H;
  const g = c.getContext('2d');
  const id = g.createImageData(s.W, s.H);
  for (let y = 0; y < s.H; y++) {
    for (let x = 0; x < s.W; x++) {
      const i = ((s.H - 1 - y) * s.W + x) * 3;
      const o = (y * s.W + x) * 4;
      const d = Math.min(
          255,
          (Math.abs(a[i] - s.o[i]) + Math.abs(a[i + 1] - s.o[i + 1]) +
           Math.abs(a[i + 2] - s.o[i + 2])) *
              4);
      id.data[o] = 40 + d;
      id.data[o + 1] = 40;
      id.data[o + 2] = 40;
      id.data[o + 3] = 255;
    }
  }
  g.putImageData(id, 0, 0);
  return c.toDataURL();
};
})();
