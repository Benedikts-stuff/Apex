/**
 * @fileoverview Checks the FUMO 500 in the game
 * (Task 4 of its plan in the private planning notes).
 *
 * It loads, has four exhaust ends where the model has them
 * (blender/renders/fumo_export.json), its steering damper strokes as the bars
 * turn, its bars' lock is the export's and a hard stop, its two-stroke smoke
 * lands on the ground under it, and the Corsa keeps its single pipe. Headless
 * Chrome, sound off; needs Playwright and Google Chrome.
 *
 *     node tools/fumo_ingame.check.js
 */
'use strict';
const {chromium} = require(
    '/Users/benedikt/Documents/armarest/frontend/node_modules/playwright');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const GAME = path.resolve(__dirname, '..');
const EXP = JSON.parse(fs.readFileSync(
    path.join(GAME, 'blender/renders/fumo_export.json'), 'utf8'));

/**
 * Starts a time trial on the pass with the given bike and runs a probe in the
 * page once the race is on.
 * @param {!Object} b The Playwright browser.
 * @param {string} bike The bike id.
 * @param {function(): !Object} probe Runs in the page; returns what it found.
 * @return {!Promise<!Object>} The probe's result, with errs (page errors).
 */
async function ride(b, bike, probe) {
  const p = await b.newPage({viewport: {width: 960, height: 540}});
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(
      (s) => localStorage.setItem('apex3_settings', JSON.stringify(s)), {
        lang: 'de',
        quality: 'low',
        bike,
        vol: 0,
        mode: 'tt',
        track: 'pass',
        // js/game.js moves a stored pass without a best once: not here
        trackMoved: 1,
        cam: 'chase',
      });
  await p.goto(
      'file://' + path.join(GAME, 'index.html'),
      {waitUntil: 'commit', timeout: 600000});
  await p.waitForFunction(
      () => window.APEX && window.APEX.state === 'menu' && window.APEX._ready,
      null, {timeout: 600000});
  await p.evaluate(() => {
    const G = window.APEX;
    G._manual = true;
    G._noRender = true;
    G._ui.startFromMenu();
  });
  await p.waitForFunction(
      () => window.APEX.state === 'countdown' || window.APEX.state === 'race',
      null, {timeout: 300000});
  const out = await p.evaluate(probe);
  await p.close();
  return Object.assign(out, {errs});
}

(async () => {
  const b = await chromium.launch({
    executablePath:
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: [
      '--headless=new',
      '--mute-audio',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  });
  try {
    const f = await ride(b, 'fumo', () => {
      const G = window.APEX;
      const v = G.vis[0];
      const T = window.THREE;
      const out = {
        id: G.player.spec.id,
        inOrder: AX.BIKE_ORDER.includes('fumo'),
        n: v.exhaustCount,
        ends: [],
      };
      v.root.updateMatrixWorld(true);
      for (let i = 0; i < (v.exhaustCount || 0); i++) {
        const w = v.exhaustAt(i, new T.Vector3());
        v.susG.worldToLocal(w);
        out.ends.push([w.x, w.y, w.z]);
      }
      // Smoke on the grid: count the blue puffs over 2 s; then a crashed bike
      // gives none. The floor a puff lands on, left over from an earlier run,
      // can be hundreds of metres off: set it stale and see each puff get the
      // bike's own.
      let puffs = 0;
      let floorOff = 0;
      const sp = G.smoke.spawn.bind(G.smoke);
      G.smoke.spawn = function(...a) {
        if (a[8] === 0.78) {
          puffs++;
          floorOff =
              Math.max(floorOff, Math.abs(G.smoke.floor - (G.player.y || 0)));
        }
        return sp(...a);
      };
      G.smoke.floor = 500;
      out.state = G.state;
      G._step(240);
      out.gridPuffs = puffs;
      out.floorOff = floorOff;
      G.player.crashed = true;
      puffs = 0;
      G._step(120);
      out.crashPuffs = puffs;
      G.player.crashed = false;
      out.steerMax = v.steerMax;
      out.steerStop = v.steerStop;
      // Over the drawn lock (-steerMax, 0, +steerMax): the eyes' distance, the
      // gold housing's length and the rod's (their centre lines' ends).
      if (v.damper) {
        const span = (m) => {
          const c = m.userData.hose.c;
          const n = c.length - 3;
          return Math.hypot(c[n] - c[0], c[n + 1] - c[1], c[n + 2] - c[2]);
        };
        out.damp = [-1, 0, 1].map((k) => {
          v.steerG.rotation.y = k * v.steerMax;
          v.root.updateMatrixWorld(true);
          v.damper.update();
          return {
            len: v.damper.length(),
            hous: span(v.damper.hous),
            rod: span(v.damper.rod),
          };
        });
        v.steerG.rotation.y = 0;
        v.root.updateMatrixWorld(true);
        v.damper.update();
      }
      return out;
    });
    const c = await ride(b, 'corsa', () => ({
                                       id: window.APEX.player.spec.id,
                                       n: window.APEX.vis[0].exhaustCount,
                                     }));
    console.log(JSON.stringify({fumo: f, corsa: c}));
    assert.deepStrictEqual(f.errs, [], 'page errors (fumo)');
    assert.deepStrictEqual(c.errs, [], 'page errors (corsa)');
    assert.strictEqual(f.id, 'fumo');
    assert(f.inOrder, 'fumo in AX.BIKE_ORDER');
    assert.strictEqual(f.n, 4, 'four exhaust ends');
    f.ends.forEach((e, i) => {
      const x = EXP.exits[i][0];
      assert(
          Math.hypot(e[0] - x[0] * 1.0, e[1] - x[1], e[2] - x[2]) < 0.1,
          'end ' + i + ' at ' + e + ', model ' + x);
    });
    // The damper strokes like one: its eyes move apart and together over the
    // lock, the gold housing stays one length, the rod slides in and out of it.
    assert(f.damp && f.damp.length === 3, 'damper drawn');
    const dl = f.damp.map((q) => q.len);
    const dh = f.damp.map((q) => q.hous);
    const dr = f.damp.map((q) => q.rod);
    assert(
        Math.max(...dl) - Math.min(...dl) > 0.015,
        'damper strokes over the lock: eyes ' + dl.join(' / '));
    assert(
        Math.max(...dh) - Math.min(...dh) < 0.0005,
        'the housing keeps its length: ' + dh.join(' / '));
    assert(
        Math.max(...dr) - Math.min(...dr) > 0.015,
        'the rod slides: ' + dr.join(' / '));
    // The clip-ons sit right under the top yoke (Task 7 of the TEMPESTA plan):
    // the bars' drawn lock is the export's, and a hard one (steerStop), so a
    // crash or a tank-slapper does not turn them into the cowl either.
    assert.strictEqual(
        f.steerMax, EXP.steerMax,
        'steerMax as exported: ' + f.steerMax + ' vs ' + EXP.steerMax);
    assert.strictEqual(f.steerStop, true, 'steerStop set on the FUMO');
    assert(
        f.gridPuffs > 20 && f.gridPuffs <= 150,
        'smoke on the grid, 2 s: ' + f.gridPuffs +
            ' puffs (4 ends x 18/s at most: a full grid of ten peaks near 800 of the 1600)');
    assert.strictEqual(f.crashPuffs, 0, 'no smoke from a crashed bike');
    assert(
        f.floorOff < 3,
        'grid smoke lands on the ground under the bike, not on a floor left from an earlier run: off by ' +
            f.floorOff);
    assert.strictEqual(c.id, 'corsa');
    assert.strictEqual(c.n, 1, 'the Corsa keeps one exhaust end');
    console.log('fumo in-game checks passed');
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
