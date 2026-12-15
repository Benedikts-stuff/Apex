/**
 * @fileoverview APEX: the garage behind the menu.
 *
 * Checks, at 1280x720:
 * - the boot builds no world, whatever track is saved (Waldmoto, Oberjoch);
 * - the menu bike is a visual on a rear paddock stand (no physics bike);
 * - the camera never moves by itself (not with the mouse either); the wheel
 *   turns it by WHEEL_RAD per unit, but not over a panel that scrolls
 *   itself; the pad's right stick turns it at STICK_RAD, the way a drag
 *   does, and ignores a stick resting under 0.2;
 * - every bike stands with its front tyre on the floor and its rear tyre
 *   2-5 cm up;
 * - START builds the world once, and the build phase shows a moving stripe;
 * - a tab switch moves nothing;
 * - back in the menu the garage is drawn again (not the world) from the
 *   start pose, and START on the same track builds nothing more;
 * - a garage that cannot be built still lets the menu come.
 *
 * Needs Chrome (via ./lib.mjs). With SHOTS=dir it also writes
 * task-3-orbit-{1,2,3}.png there.
 *
 *     node tools/ui/garage.check.mjs
 */
import fs from 'fs';
import path from 'path';
import {startServer, openGame, sleep} from './lib.mjs';

let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const shots = process.env.SHOTS;
const MENU =
    'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")';
const RIDE = 'APEX.state === "countdown" || APEX.state === "race"';

const srv = await startServer();
let page;
try {
  // The boot builds nothing, for a saved circuit and a saved real road alike.
  for (const track of ['oberjoch', 'waldmoto']) {
    if (page) await page.close();
    page = await openGame(srv.port, {
      settings: {track, mode: 'tt', pick: 'tt', lang: 'de'},
      size: [1280, 720],
    });
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
    await page.waitFor(MENU, 240000);
    const st = await page.ev(
        '({ builds: APEX._builds, world: !!APEX.world, bikes: APEX.bikes.length, player: !!APEX.player, worlds: performance.getEntriesByType("resource").filter((e) => /\\.world\\.js/.test(e.name)).length })');
    ok(st.builds === 0 && !st.world,
       track + ': the menu is up, no world built (' + st.builds +
           ' builds, world ' + st.world + ')');
    ok(st.worlds === 0, track + ': no world file fetched (' + st.worlds + ')');
    ok(st.bikes === 0 && !st.player,
       track + ': no physics bike behind the menu (' + st.bikes + ' bikes)');
  }

  // The tool drives the frames from here on (headless Chrome draws few
  // frames by itself).
  const manual = async (on) => {
    await page.ev(
        on ?
            'APEX._manual = true; APEX._noRender = true' :
            'APEX._manual = false; APEX._noRender = false; window.__ft = 0; APEX._r.frame(performance.now())');
    if (on) {
      await sleep(300);
      await page.ev('APEX._r.resetClock(); window.__ft = 0');
    }
  };
  // The frames' own clock runs on from the last one, 1/60 s a frame: a batch
  // that began at performance.now() again would step back in time.
  const frames = (n) => page.ev(
      `(() => { const G = APEX; let t = window.__ft || performance.now(); for (let i = 0; i < ${
          n}; i++) { t += 1000 / 60; G._r.frame(t); } window.__ft = t; })()`);
  const cam = () => page.ev('APEX._camera.position.toArray()');
  const camYaw = () => page.ev(
      '(() => { const c = AX.Garage.center(), p = APEX._camera.position; return Math.atan2(p.z - c.z, p.x - c.x); })()');
  const turned = (a, b) => {
    let d = b - a;
    while (d > Math.PI) {
      d -= 2 * Math.PI;
    }
    while (d < -Math.PI) {
      d += 2 * Math.PI;
    }
    return d;
  };
  const wheel = (x, y, dy) => page.cdp(
      'Input.dispatchMouseEvent',
      {type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy});
  await manual(true);
  await frames(5);
  ok(await page.ev('APEX._drawn') === 'garage',
     'the menu draws the garage (' + await page.ev('APEX._drawn') + ')');

  // No input: the camera stands still, frame after frame, even with the mouse
  // moving over the screen.
  let prev = await cam();
  let most = 0;
  for (let i = 0; i < 120; i++) {
    if (i % 10 === 0) {
      await page.cdp(
          'Input.dispatchMouseEvent',
          {type: 'mouseMoved', x: 100 + i * 8, y: 200 + (i % 30) * 9});
    }
    await frames(1);
    const c = await cam();
    most = Math.max(most, ...c.map((v, k) => Math.abs(v - prev[k])));
    prev = c;
  }
  ok(most <= 1e-6,
     '120 frames without input (the mouse moving): the camera does not move (' +
         most.toExponential(2) + ' m at most)');

  // The wheel over the bike (the free middle of the screen) turns the camera
  // by 400 x WHEEL_RAD (2 % tolerance).
  const rad = await page.ev('AX.Garage.WHEEL_RAD');
  const where = await page.ev(
      '(() => { const e = document.elementFromPoint(640, 330); return e ? (e.id || e.className || e.tagName) : "-"; })()');
  let y0 = await camYaw();
  await wheel(640, 330, 400);
  await sleep(400);
  await frames(180);
  let dy = Math.abs(turned(y0, await camYaw()));
  ok(Math.abs(dy - 400 * rad) <= 0.02 * 400 * rad,
     'the wheel (deltaY 400) over the bike (' + where +
         ') turns the camera by ' + dy.toFixed(4) + ' rad (want ' +
         (400 * rad).toFixed(4) + ')');

  // ... but not over a panel that scrolls itself: one marked [data-scroll],
  // and one that simply overflows.
  await page.ev(`(() => { const m = document.getElementById('mMain');
    for (const [id, attr, top] of [['__sc1', true, 200], ['__sc2', false, 420]]) { const d = document.createElement('div'); d.id = id; if (attr) d.dataset.scroll = '1';
      d.style.cssText = 'position:fixed;left:560px;top:' + top + 'px;width:160px;height:120px;overflow-y:auto;background:rgba(0,0,0,0.3);z-index:50';
      d.innerHTML = '<div style="height:900px"></div>'; m.appendChild(d); } })()`);
  for (const [id, y] of [['__sc1', 260], ['__sc2', 480]]) {
    y0 = await camYaw();
    await wheel(640, y, 400);
    await sleep(400);
    await frames(120);
    dy = Math.abs(turned(y0, await camYaw()));
    ok(dy < 1e-6 &&
           await page.ev(
               'document.getElementById(' + JSON.stringify(id) +
               ').scrollTop') > 0,
       'the wheel over a scrolling panel (' + id +
           ') scrolls it and turns nothing (' + dy.toExponential(2) + ')');
  }
  await page.ev(
      'document.getElementById("__sc1").remove(); document.getElementById("__sc2").remove()');

  // The pad's right stick, full right for 0.5 s (30 frames):
  // STICK_RAD x 0.5 = 1.1 rad.
  const PAD = (ax) => page.pad({id: 'Standard Gamepad', buttons: [], axes: ax});
  y0 = await camYaw();
  await PAD([0, 0, 1, 0]);
  await frames(30);
  await PAD([0, 0, 0, 0]);
  await frames(180);
  await page.pad(null);
  const stickYaw = turned(y0, await camYaw());
  dy = Math.abs(stickYaw);
  ok(Math.abs(dy - 1.1) <= 0.04,
     'the right stick, full for 0.5 s: ' + dy.toFixed(3) + ' rad (want 1.1)');
  // ... down: the camera's pitch target goes the way a drag down takes it
  // (checked against the drag below).
  let p0 = await page.ev('APEX._orbit.tPitch');
  await PAD([0, 0, 0, 0.6]);
  await frames(6);
  await PAD([0, 0, 0, 0]);
  await frames(2);
  await page.pad(null);
  const stickPitch = (await page.ev('APEX._orbit.tPitch')) - p0;
  // A worn stick resting a little off centre (0.15 right, 0.15 down) turns
  // nothing: the menu's dead zone is 0.2.
  const t0 = await page.ev('[APEX._orbit.tYaw, APEX._orbit.tPitch]');
  await PAD([0, 0, 0.15, 0.15]);
  await frames(120);
  await page.pad(null);
  const t1 = await page.ev('[APEX._orbit.tYaw, APEX._orbit.tPitch]');
  ok(t1[0] === t0[0] && t1[1] === t0[1],
     'a stick resting at 0.15 moves neither target (' + t0 + ' -> ' + t1 + ')');
  ok(await page.ev('APEX._ms.tab') === 'fahren' &&
         await page.ev('APEX._ms.row') === 'start',
     'the right stick moved no menu focus');

  // A drag on the free middle turns it too.
  y0 = await camYaw();
  await page.cdp(
      'Input.dispatchMouseEvent',
      {type: 'mousePressed', x: 600, y: 330, button: 'left', clickCount: 1});
  for (let i = 1; i <= 10; i++) {
    await page.cdp('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: 600 + i * 10,
      y: 330,
      button: 'left',
      buttons: 1,
    });
  }
  await page.cdp(
      'Input.dispatchMouseEvent',
      {type: 'mouseReleased', x: 700, y: 330, button: 'left', clickCount: 1});
  // The sleep: Chrome hands mouse moves to the page with its next frame.
  await sleep(600);
  await frames(180);
  const dragYaw = turned(y0, await camYaw());
  dy = Math.abs(dragYaw);
  const drag = 100 * await page.ev('AX.Garage.DRAG_RAD');
  ok(Math.abs(dy - drag) <= 0.03 * drag,
     'a drag of 100 px turns it by ' + dy.toFixed(3) + ' rad (want ' +
         drag.toFixed(3) + ')');
  ok(Math.sign(dragYaw) === Math.sign(stickYaw),
     'a drag right and the stick right turn the same way (' +
         dragYaw.toFixed(3) + ', ' + stickYaw.toFixed(3) + ')');
  p0 = await page.ev('APEX._orbit.tPitch');
  await page.cdp(
      'Input.dispatchMouseEvent',
      {type: 'mousePressed', x: 600, y: 300, button: 'left', clickCount: 1});
  for (let i = 1; i <= 4; i++) {
    await page.cdp('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: 600,
      y: 300 + i * 4,
      button: 'left',
      buttons: 1,
    });
  }
  await page.cdp(
      'Input.dispatchMouseEvent',
      {type: 'mouseReleased', x: 600, y: 316, button: 'left', clickCount: 1});
  await sleep(600);
  await frames(2);
  const dragPitch = (await page.ev('APEX._orbit.tPitch')) - p0;
  ok(dragPitch !== 0 && Math.sign(dragPitch) === Math.sign(stickPitch),
     'a drag down and the stick down move the pitch the same way (' +
         dragPitch.toFixed(3) + ', ' + stickPitch.toFixed(3) + ')');

  // A tab switch moves nothing (the camera settled first).
  await frames(300);
  prev = await cam();
  await page.key('KeyQ');
  await frames(30);
  await page.key('KeyE');
  await frames(30);
  const tabMove =
      Math.max(...(await cam()).map((v, k) => Math.abs(v - prev[k])));
  ok(tabMove <= 1e-6,
     'switching tabs GARAGE / FAHREN leaves the camera where it is (' +
         tabMove.toExponential(2) + ')');

  // Every bike on the stand: front tyre on the floor (within 1 cm), rear tyre
  // 2-5 cm up (once the background loading is done).
  await manual(false);
  await page.waitFor(
      'AX.BIKE_ORDER.every((id) => AX.Assets.bikeReady(id))', 300000);
  const low =
      await page.ev(`(() => { const T = THREE, v = new T.Vector3(), out = {};
    const lowest = (o) => { let m = Infinity; o.updateMatrixWorld(true); o.traverseVisible((q) => { if (!q.isMesh || q.isInstancedMesh || q.userData.shadowProxy) return; const p = q.geometry.attributes.position; if (!p) return;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(q.matrixWorld); if (v.y < m) m = v.y; } }); return m; };
    for (const id of AX.BIKE_ORDER) { const set = AX.Garage.setBike(id), b = AX.Garage.bike; out[id] = { set, f: lowest(b.wheelF), r: lowest(b.wheelR), floor: AX.Garage.floorY() }; }
    AX.Garage.setBike(APEX._settings.bike); return out; })()`);
  for (const [id, q] of Object.entries(low)) {
    const f = q.f - q.floor;
    const r = q.r - q.floor;
    ok(q.set && Math.abs(f) <= 0.01 && r >= 0.02 && r <= 0.05,
       id + ' on the stand: front tyre ' + (f * 100).toFixed(2) +
           ' cm, rear tyre ' + (r * 100).toFixed(2) + ' cm above the floor');
  }
  ok(await page.ev('APEX.bikes.length === 0 && !APEX.player'),
     'still no physics bike behind the menu');

  // Three orbit angles as screenshots, for a look by eye.
  if (shots) {
    fs.mkdirSync(shots, {recursive: true});
    for (const [k, yaw, pitch] of [
             [1, null, null], [2, 2.2, 0.32], [3, -1.9, 0.12]]) {
      await page.ev(
          yaw === null ?
              'APEX._ui.orbitHome()' :
              'Object.assign(APEX._orbit, { yaw: ' + yaw + ', tYaw: ' + yaw +
                  ', pitch: ' + pitch + ', tPitch: ' + pitch + ' })');
      await sleep(2500);
      await page.shot(path.join(shots, 'task-3-orbit-' + k + '.png'));
    }
    await page.ev('APEX._ui.orbitHome()');
  }

  // START builds the world, once.
  ok(await page.ev('APEX._ms.row') === 'start', 'on START');
  // The loading screen as the build begins: what the bar does, noted the
  // moment its class changes.
  await page.ev(
      `(() => { const b = document.getElementById('loadBar'), f = document.getElementById('loadFill'); window.__bar = [];
    new MutationObserver(() => window.__bar.push({ cls: b.className, anim: getComputedStyle(f).animationName, w: f.getBoundingClientRect().width, bw: b.getBoundingClientRect().width })).observe(b, { attributes: true, attributeFilter: ['class'] }); })()`);
  await page.key('Enter');
  await page.waitFor(RIDE, 300000);
  ok(await page.ev('APEX._builds') === 1,
     'START built the world once (' + await page.ev('APEX._builds') + ')');
  const bar =
      (await page.ev('window.__bar')).find((q) => /building/.test(q.cls));
  ok(!!bar && bar.anim === 'loadSweep' && bar.w < 0.5 * bar.bw,
     'the build phase: a short stripe moving on the compositor, not a full still bar (' +
         JSON.stringify(bar) + ')');
  await sleep(500);
  ok(await page.ev('APEX._drawn') === 'world',
     'riding: the world is drawn (' + await page.ev('APEX._drawn') + ')');

  // Back to the menu: the garage, from the start pose; the world kept, not
  // drawn.
  await page.ev('APEX._ui.toMenu()');
  await page.waitFor('APEX.state === "menu"', 10000);
  await manual(true);
  await frames(3);
  const home = await page.ev(
      `(() => { const o = AX.Garage.START, p = AX.Garage.camPose(o, AX.Garage.center()).pos, c = APEX._camera.position; return Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z); })()`);
  ok(await page.ev('APEX._drawn') === 'garage' && await page.ev('!!APEX.world'),
     'back in the menu: the garage is drawn, the world kept in memory and not drawn');
  ok(home <= 1e-6,
     'back in the menu: the camera at the start pose (' +
         home.toExponential(2) + ' m off)');
  ok(await page.ev('APEX.bikes.length === 0 && !APEX.player'),
     'back in the menu: no physics bike');
  await manual(false);

  // START again on the same track: nothing more built.
  await page.key('Enter');
  await page.waitFor(RIDE, 300000);
  ok(await page.ev('APEX._builds') === 1,
     'START again on the same track builds nothing more (' +
         await page.ev('APEX._builds') + ' build in all)');

  // The room cannot be built (here: no spot light, no reflections): the boot
  // still reaches the menu, on a bare stage with the bike.
  await page.close();
  page = null;
  page = await openGame(
      srv.port, {settings: {track: 'waldmoto', lang: 'de'}, size: [1280, 720]});
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', {
    source:
        `document.addEventListener('DOMContentLoaded', () => { THREE.SpotLight = function () { throw new Error('test: no spot light'); };
    THREE.PMREMGenerator.prototype.fromScene = function () { throw new Error('test: no reflections'); }; });`,
  });
  await page.reload();
  await sleep(1000);
  await page.waitFor(MENU, 240000);
  ok(await page.ev(
         '!!AX.Garage.bike && AX.Garage.floorY() === 0 && !AX.Garage.env'),
     'a garage that fails to build: the menu comes anyway, the bike on a bare stage');
} catch (e) {
  bad++;
  console.log('FAIL ' + e.message);
} finally {
  if (page) await page.close();
  srv.stop();
}
process.exit(bad ? 1 : 0);
