/* APEX: when the tyre-mark buffer is full, a line gives way where nobody sees it - behind the camera - never in front of you
   (Benedikt, 2026-11-30: "wenn der Puffer voll ist, Striche dort löschen, wo gerade niemand ist - erst etwas hinter dem Fahrer").
   A full ring buffer used to give up its oldest quad, and the oldest is the one laid a buffer ago - right where the rider is now.
   This rides a wet race on the Waldring headless (the player on the AI with keyboard keys, as tools/circuit/skid_laps.check.js) with
   the buffers made small (9000 quads - about a wet lap - and knee lines 1500) and watches every quad that gives way in two laps:
   where it lay against the camera of the frame before. Fails if any gave way inside the picture (the camera's frustum) within 200 m
   (knee lines: 45 m, where they have faded out),
   or if fewer than 3000 gave way at all (then this checked nothing).
     node tools/circuit/skid_evict.check.js       (about two minutes; sound off) */
'use strict';
const { chromium } = require('/Users/benedikt/Documents/armarest/frontend/node_modules/playwright');
const path = require('path'), assert = require('assert');
const GAME = path.resolve(__dirname, '../..');

(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--headless=new', '--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const p = await b.newPage({ viewport: { width: 960, height: 540 } });
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript((s) => localStorage.setItem('apex3_settings', JSON.stringify(s)), { lang: 'de', quality: 'low', bike: 'strada', vol: 0, mode: 'race', track: 'waldring', laps: 3, opp: 5, diff: 1, sky: 'rain', cam: 'chase' });
    await p.goto('file://' + path.join(GAME, 'index.html'), { waitUntil: 'commit', timeout: 600000 });
    await p.waitForFunction(() => window.APEX && window.APEX.state === 'menu' && window.APEX._ready, null, { timeout: 600000 });
    await p.evaluate(() => { const G = window.APEX, dn = Date.now; G._manual = true; G._noRender = true; Date.now = () => 1700000000000; G._ui.startFromMenu(); Date.now = dn; });
    await p.waitForFunction(() => window.APEX.state === 'countdown' || window.APEX.state === 'race', null, { timeout: 300000 });
    const r = await p.evaluate(() => {
      const G = window.APEX, P = G.player, T = window.THREE, sc = G.world.scene;
      sc.remove(G.skid.mesh); if (G.skid.hair) sc.remove(G.skid.hair.mesh);
      G.skid = new AX.SkidMarks(sc, 9000, { hair: 1500 });      // about a lap of lines (the size before 2026-11-30): what gives way is a lap old, where the rider is again
      const ai = G.ai[0] = new AX.AIRider(P, G.track, 0.82, 5), up = ai.update.bind(ai);
      ai.update = (...a) => { const o = Object.assign({}, up(...a)); o.throttle = o.throttle > 0.2 ? 1 : 0; o.brake = o.brake > 0.2 ? 1 : 0; o.analog = false; if (o.brake) o.rearBrake = 1; return o; };
      const cam = G._camera, fr = new T.Frustum(), M = new T.Matrix4(), v = new T.Vector3();
      const out = { gone: 0, inView: 0, behind: [], nearest: 1e9, hairGone: 0, hairInView: 0 };
      const watch = (K, hair) => {
        const at = new Float32Array(K.Q * 2).fill(NaN), m0 = K.mark.bind(K);      // where each quad lies now (NaN: never written)
        K.mark = function (id, x, z, w, a, y) {
          const c0 = K.cur; m0(id, x, z, w, a, y); if (K.cur === c0) return;      // nothing laid
          const q = K.last != null ? K.last : c0;      // the slot written (K.last: js/fx.js; before, always the oldest, at cur)
          if (!Number.isNaN(at[q * 2])) {      // it took a quad's place: where did that one lie?
            const ox = at[q * 2], oz = at[q * 2 + 1], oy = K.pos[q * 12 + 7]; v.set(ox, oy, oz);
            cam.updateMatrixWorld(); M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(M);
            const d = cam.position.distanceTo(v), seen = d < (hair ? 45 : 200) && fr.containsPoint(v);      // (the knee lines fade out by 45 m, js/fx.js)
            if (hair) { out.hairGone++; if (seen) out.hairInView++; }
            else { out.gone++; if (seen) out.inView++; if (d < out.nearest) out.nearest = d;
              const fw = cam.getWorldDirection(new T.Vector3()); out.behind.push((v.x - cam.position.x) * fw.x + (v.z - cam.position.z) * fw.z); }      // (how far ahead of the camera it lay: < 0 behind)
          }
          at[q * 2] = K.pos[q * 12 + 6]; at[q * 2 + 1] = K.pos[q * 12 + 8];
        };
      };
      watch(G.skid, false); watch(G.skid.hair, true);
      let t = performance.now(); G._r.resetClock(); t = performance.now();
      const frame = () => { t += 1000 / 60; G._r.frame(t); };
      let n = 0; while (G.state === 'countdown' && n++ < 1000) frame();
      for (let s = 0; s < 60 * 260 && P.lap < 3 && G.state === 'race'; s++) frame();      // to the end of lap 2
      out.ahead = out.behind.filter((d) => d > 0).length; out.aheadNear = out.behind.filter((d) => d > 0 && d < 300).length;      // (ahead of the camera, but out of the picture)
      const bh = out.behind.sort((a, b) => a - b); out.behindMedian = bh.length ? +bh[bh.length >> 1].toFixed(1) : null; out.behindMax = bh.length ? +bh[bh.length - 1].toFixed(1) : null; delete out.behind;
      out.nearest = +out.nearest.toFixed(1); out.lap = P.lap; out.Q = G.skid.Q;
      return out;
    });
    console.log(JSON.stringify(r));
    assert.deepStrictEqual(errs, [], 'page errors');
    assert(r.gone >= 3000, 'the buffer was full and gave way: ' + r.gone + ' quads');
    assert.strictEqual(r.inView, 0, 'lines gone inside the picture (within 200 m): ' + r.inView + ' of ' + r.gone);
    assert.strictEqual(r.hairInView, 0, 'knee lines gone inside the picture (within 45 m): ' + r.hairInView + ' of ' + r.hairGone);
    console.log('a full buffer gives way out of sight: passed');
  } finally { await b.close(); }
})().catch((e) => { console.error(e.message); process.exit(1); });
