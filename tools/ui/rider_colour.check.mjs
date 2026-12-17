/**
 * @fileoverview Checks that the riders' limbs keep their colours.
 *
 * Arms, legs, boots and gloves are drawn by AX.RiderBatch (js/models.js): a
 * few InstancedMeshes sharing one material, coloured per instance
 * (instanceColor). FAHRERSICHT and BRUSTKAMERA add shadow-only instances of
 * the pieces they hide (shIm), on the same material. three.js r128 keeps
 * one current program per material and does not check instanceColor when it
 * draws; renderer.compile() (START from the menu on the same world) goes
 * through hidden objects too. A shadow-only piece without instance colours
 * met last left every limb drawn without its colour: plain white (the baked
 * shading alone) for the rest of the session.
 *
 * The real game in headless Chrome (sound off), Capo Vento: a run in
 * FAHRERSICHT, then VERFOLGER, back to the menu and START again; then the
 * scene compiled once more by hand. Checks after each step:
 * - the program the limbs' material is drawn with has instance colours
 * - every InstancedMesh on that material carries instance colours
 *
 * SHOTS=dir writes rider-colour-<step>.png.
 *
 *     node tools/ui/rider_colour.check.mjs   (exit 1 if a check fails)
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
const PROBE =
    `(() => { const R = APEX._r.renderer, gl = R.getContext(), RB = AX.RiderBatch, m = RB.mat;
  if (!m) return { mat: false };
  const p = R.properties.get(m).currentProgram, src = p ? gl.getShaderSource(p.vertexShader) : '';
  let ims = 0, bare = 0; APEX.world.scene.traverse((o) => { if (o.isInstancedMesh && o.material === m) { ims++; if (!o.instanceColor) bare++; } });
  return { mat: true, prog: !!p, colour: src.includes('#define USE_INSTANCING_COLOR'), ims, bare, shIms: Object.keys(RB.shIms).length, state: APEX.state }; })()`;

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
      cam: 'pov',
      sky: 'clear',
      quality: 'high',
      vol: 0,
    },
    size: [960, 540],
  });
  // Headless Chrome takes seconds to draw a frame: the steps run undrawn,
  // only the last few are drawn.
  const step = (n, drawn = 2) =>
      pg.ev(`(() => { const G = APEX; let t = window.__ft;
    for (let i = 0; i < ${n}; i++) { G._noRender = i < ${n} - ${
          drawn}; t += 1000 / 60; G._r.frame(t); }
    G._noRender = false; window.__ft = t; return G.state; })()`);
  const start = async () => {
    await pg.ev(
        'APEX._ms.tab = "fahren"; APEX._ui.renderMain(); APEX._ui.startFromMenu()');
    await pg.waitFor(
        'APEX.state === "countdown" || APEX.state === "race"', 300000);
    await pg.ev(
        'APEX._manual = true; APEX._r.resetClock(); window.__ft = performance.now()');
  };
  const look = async (tag) => {
    const m = await pg.ev(PROBE);
    ok(m.mat && m.prog && m.colour,
       tag + ': the limbs are drawn with their colours (' + JSON.stringify(m) +
           ')');
    ok(m.ims > 0 && m.bare === 0,
       tag + ': every instanced piece on their material has colours (' +
           m.bare + ' of ' + m.ims + ' without)');
    if (shots) {
      fs.mkdirSync(shots, {recursive: true});
      await pg.shot(shots + '/rider-colour-' + tag + '.png');
    }
    return m;
  };
  await pg.waitFor(MENU, 240000);
  await start();
  await step(20);
  const first = await look('pov');
  ok(first.shIms > 0,
     'FAHRERSICHT made the shadow-only pieces (' + first.shIms + ')');
  await pg.ev('APEX._settings.cam = "chase"');
  await step(20);
  await look('chase');
  await pg.ev('APEX._ui.toMenu()');
  await step(5);
  await start();
  await sleep(300);
  await step(20);
  await look('start-again');
  await pg.ev('APEX._r.renderer.compile(APEX.world.scene, APEX._r.camera)');
  await step(5);
  await look('compiled');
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
console.log(bad ? bad + ' FAIL' : 'rider colour checks passed');
process.exit(bad ? 1 : 0);
