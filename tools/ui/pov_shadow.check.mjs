/**
 * @fileoverview Checks that the rider's whole shadow is drawn in every camera.
 *
 * FAHRERSICHT and BRUSTKAMERA hide the parts right at the camera (game.js
 * setPov: torso and helmet; AX.RiderBatch: the limbs marked povHide /
 * chestHide). Hidden, they would fall out of the shadow map as well (e.g. no
 * head, or only arms and legs in the helmet camera), so they are shown for
 * the shadow pass only (models.js hookShadows) and the shadow on the road is
 * the same in every camera.
 *
 * The real game in headless Chrome (sound off), Capo Vento in clear weather,
 * 150 steps on the throttle. For each camera the frame as it stands is drawn
 * again from our own camera 22 m straight above the bike into a target we can
 * read, with every other caster in the scene switched off (so no tree or
 * slope swallows the rider's shadow). Checks, per camera (VERFOLGER,
 * HECKKAMERA, VON OBEN, FAHRERSICHT, BRUSTKAMERA):
 * - the helmet and the torso each throw a shadow (pixels change when they
 *   stop casting)
 * - the rider's and the bike's shadow is as big as in VERFOLGER (at least
 *   92 % of it: the bike has moved on a little between the cameras)
 * - in FAHRERSICHT and BRUSTKAMERA the limbs the camera hides throw theirs too
 * - what the camera sees is as before: torso and helmet hidden in the two
 *   inner cameras, the shadow-only parts hidden outside the shadow pass
 *
 * SHOTS=dir writes pov-shadow-<cam>.png (the view from above) and
 * pov-shadow-view-<cam>.png (the game's own picture).
 *
 *     node tools/ui/pov_shadow.check.mjs   (exit 1 if a check fails)
 */
import fs from 'fs';
import {startServer, openGame, sleep} from './lib.mjs';

let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const shots = process.env.SHOTS;
const MENU =
    'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")';
const CAMS = ['chase', 'pole', 'tv', 'pov', 'chest'];

const MEASURE =
    `(() => { const G = APEX, R = G._r.renderer, sc = G.world.scene, v = G.vis[0], r = v.rider, T = THREE, N = 640, RB = AX.RiderBatch;
  const p = v.root.getWorldPosition(new T.Vector3()), cam = new T.PerspectiveCamera(55, 1, 0.5, 200); cam.position.set(p.x, p.y + 22, p.z); cam.up.set(1, 0, 0); cam.lookAt(p); cam.updateMatrixWorld();
  const rt = window.__rt || (window.__rt = new T.WebGLRenderTarget(N, N)), buf = new Uint8Array(N * N * 4);
  const grab = () => { R.shadowMap.needsUpdate = true; R.setRenderTarget(rt); R.render(sc, cam); R.setRenderTarget(null); R.readRenderTargetPixels(rt, 0, 0, N, N, buf); return buf.slice(); };
  const diff = (a, b) => { let d = 0; for (let k = 0; k < a.length; k += 4) if (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]) > 6) d++; return d; };
  const off = (list) => { const k = []; for (const o of list) o.traverse((x) => { if (x.isMesh) { k.push([x, x.castShadow]); x.castShadow = false; } }); return () => k.reverse().forEach(([x, c]) => x.castShadow = c); };      // (backwards: a mesh met twice gets its first value back)
  const shIms = Object.values(RB.shIms || {});
  const own = new Set(); v.root.traverse((o) => own.add(o)); r.group.traverse((o) => own.add(o)); Object.values(RB.ims).forEach((o) => own.add(o)); shIms.forEach((o) => own.add(o));
  const quiet = []; sc.traverse((o) => { if (o.isMesh && o.castShadow && !own.has(o)) { quiet.push(o); o.castShadow = false; } });
  const out = { pov: r.pov, torsoVis: r.torso.visible, helmetVis: r.helmet.visible, shImsHidden: shIms.every((o) => !o.visible), shInst: shIms.reduce((a, o) => a + o.count, 0) };
  try {
    const base = grab(); out.again = diff(grab(), base);
    { const back = off([r.helmet]); out.helmet = diff(grab(), base); back(); }
    { const back = off([r.torso]); out.torso = diff(grab(), base); back(); }
    { const back = off(shIms); out.hiddenLimbs = diff(grab(), base); back(); }
    { const back = off([v.root, r.group, ...Object.values(RB.ims), ...shIms]); out.shadow = diff(grab(), base); back(); }
    out.after = { torsoVis: r.torso.visible, helmetVis: r.helmet.visible, shImsHidden: shIms.every((o) => !o.visible) };
    if (${
!!shots}) { const cv = document.createElement('canvas'); cv.width = cv.height = N; const cx = cv.getContext('2d'), id = cx.createImageData(N, N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const s = ((N - 1 - y) * N + x) * 4, d = (y * N + x) * 4; id.data[d] = base[s]; id.data[d + 1] = base[s + 1]; id.data[d + 2] = base[s + 2]; id.data[d + 3] = 255; }
      cx.putImageData(id, 0, 0); window.__img = cv.toDataURL(); }
  } finally { quiet.forEach((o) => o.castShadow = true); }
  return out; })()`;

const srv = await startServer();
let pg;
try {
  pg = await openGame(srv.port, {
    settings: {
      track: 'capovento',
      bike: 'corsa',
      mode: 'tt',
      pick: 'tt',
      lang: 'de',
      cam: 'chase',
      sky: 'clear',
      quality: 'high',
      vol: 0,
    },
    size: [960, 540],
  });
  await pg.waitFor(MENU, 240000);
  await pg.ev(
      'APEX._ms.tab = "fahren"; APEX._ui.renderMain(); APEX._ui.startFromMenu()');
  await pg.waitFor(
      'APEX.state === "countdown" || APEX.state === "race"', 300000);
  await pg.ev('APEX._manual = true');
  await sleep(300);
  await pg.ev('APEX._r.resetClock(); window.__ft = performance.now()');
  await pg.ev(
      '(() => { let t = window.__ft; APEX._noRender = true; while (APEX.state === "countdown") { t += 1000 / 60; APEX._r.frame(t); } APEX._noRender = false; window.__ft = t; })()');
  // Headless Chrome takes seconds to draw a frame: the steps run undrawn,
  // only the last few are drawn.
  const step = (n, keys = [], drawn = 3) => pg.ev(
      `(() => { const G = APEX, key = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c, bubbles: true }));
    let t = window.__ft; ${keys.map((k) => `key('keydown', '${k}');`).join('')}
    for (let i = 0; i < ${n}; i++) { G._noRender = i < ${n} - ${
          drawn}; t += 1000 / 60; G._r.frame(t); } G._noRender = false; ${
          keys.map((k) => `key('keyup', '${k}');`)
              .join(
                  '')} window.__ft = t; return { state: G.state, speed: G.player.speed, crashed: G.player.crashed }; })()`);
  const ride = await step(150, ['KeyW']);
  ok(ride.state === 'race' && ride.speed > 10 && !ride.crashed,
     'riding on Capo Vento (' + JSON.stringify(ride) + ')');
  const M = {};
  for (const c of CAMS) {
    await pg.ev('APEX._settings.cam = ' + JSON.stringify(c));
    await step(30);
    M[c] = await pg.ev(MEASURE);
    if (shots) {
      fs.mkdirSync(shots, {recursive: true});
      fs.writeFileSync(
          shots + '/pov-shadow-' + c + '.png',
          Buffer.from((await pg.ev('window.__img')).split(',')[1], 'base64'));
      await pg.shot(shots + '/pov-shadow-view-' + c + '.png');
    }
  }
  const area0 = M.chase.shadow;
  for (const c of CAMS) {
    const m = M[c];
    const tag = c + ': ';
    const inner = c === 'pov' || c === 'chest';
    ok(m.again === 0,
       tag + 'the same frame drawn twice is the same (' + m.again + ')');
    ok(m.helmet > 100 && m.torso > 100,
       tag + 'the helmet and the torso throw a shadow (' + m.helmet + ' / ' +
           m.torso + ' px)');
    ok(m.shadow >= 0.92 * area0,
       tag + 'the rider\'s and the bike\'s shadow as big as in VERFOLGER (' +
           m.shadow + ' px, VERFOLGER ' + area0 + ')');
    if (inner) {
      ok(m.shInst > 0 && m.hiddenLimbs > 50,
         tag + 'the limbs the camera hides throw theirs too (' + m.shInst +
             ' pieces, ' + m.hiddenLimbs + ' px)');
    } else {
      ok(m.shInst === 0,
         tag + 'no limb needs the shadow-only pieces here (' + m.shInst + ')');
    }
    ok(m.torsoVis === !inner && m.helmetVis === !inner &&
           m.after.torsoVis === !inner && m.after.helmetVis === !inner &&
           m.shImsHidden && m.after.shImsHidden,
       tag + 'what the camera sees as before (torso / helmet ' +
           (inner ? 'hidden' : 'shown') + ', the shadow-only pieces hidden; ' +
           JSON.stringify({
             pov: m.pov,
             t: m.torsoVis,
             h: m.helmetVis,
             after: m.after,
             sh: m.shImsHidden,
           }) +
           ')');
  }
  ok(!pg.errors().some((e) => e.startsWith('exception')),
     'no exception in the page (' +
         pg.errors().filter((e) => e.startsWith('exception')).join(' | ') +
         ')');
} catch (e) {
  ok(false, 'ran through: ' + (e && e.message));
} finally {
  try {
    if (pg) await pg.close();
  } catch (e) { /* closed */
  }
  srv.stop();
}
console.log(bad ? bad + ' FAIL' : 'pov shadow checks passed');
process.exit(bad ? 1 : 0);
