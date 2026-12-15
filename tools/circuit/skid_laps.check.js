/**
 * @fileoverview Checks that the tyre marks on the road are still there when
 * the rider comes round again.
 *
 * The tyre marks (js/fx.js SkidMarks) are a ring buffer of quads shared by
 * every bike; when it is full the oldest quad gives way. The oldest are the
 * ones laid a buffer ago, so if the buffer holds about a lap, they vanish
 * right where you are as you come back to them. On the wet road (sky 'rain')
 * six bikes lay 10 000 - 11 000 quads a lap on the Waldring, keyboard style;
 * 9000 held less than a lap.
 *
 * This rides a 3-lap wet race on the Waldring headless, the player on the AI
 * with keyboard keys (gas and brake 0 or 1, the rear brake with every hard
 * stop), using the game's own frames (not drawn, as a hidden tab) so the
 * marks reach the GPU as in the game, and checks:
 * - every quad the player's wheels laid in lap 1 is still in the buffer when
 *   he comes back to it in lap 2 and at the end of the run;
 * - the picture: from a camera over the densest cluster of lap-1 marks, drawn
 *   as he comes back to it, the lines change pixels (the GPU copy is up to
 *   date: a block goes up whole when it gets new quads, js/fx.js flush);
 * - no page errors.
 *
 * Usage (about a minute; sound off; needs Chrome and Playwright):
 *     node tools/circuit/skid_laps.check.js [folder]
 *         folder: the pictures go there.
 *     SPOT=x,z node tools/circuit/skid_laps.check.js folder
 *         The pictures at x, z: the same place before and after a change.
 */
'use strict';
const {chromium} = require(
    '/Users/benedikt/Documents/armarest/frontend/node_modules/playwright');
const path = require('path');
const assert = require('assert');
const fs = require('fs');
// SHOT: a folder for the pictures (optional).
const GAME = path.resolve(__dirname, '../..');
const SHOT = process.argv[2];
// SPOT=x,z: the pictures there, not at the densest cluster (before / after).
const SPOT = process.env.SPOT ? process.env.SPOT.split(',').map(Number) : null;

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
    const p = await b.newPage({viewport: {width: 960, height: 540}});
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    // A seeded Math.random: the same start lights and riders every time, as
    // far as the page allows.
    await p.addInitScript(() => {
      let a = 12345;
      Math.random = () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    });
    await p.addInitScript(
        (s) => localStorage.setItem('apex3_settings', JSON.stringify(s)), {
          lang: 'de',
          quality: 'low',
          bike: 'strada',
          vol: 0,
          mode: 'race',
          track: 'waldring',
          laps: 3,
          opp: 5,
          diff: 1,
          sky: 'rain',
          cam: 'chase',
        });
    await p.goto(
        'file://' + path.join(GAME, 'index.html'),
        {waitUntil: 'commit', timeout: 600000});
    await p.waitForFunction(
        () => window.APEX && window.APEX.state === 'menu' && window.APEX._ready,
        null, {timeout: 600000});
    // A fixed clock for the start: the game seeds the riders' choices from it
    // (tools/perfbench.js).
    await p.evaluate(() => {
      const G = window.APEX;
      const dn = Date.now;
      G._manual = true;
      G._noRender = true;
      Date.now = () => 1700000000000;
      G._ui.startFromMenu();
      Date.now = dn;
    });
    await p.waitForFunction(
        () => window.APEX.state === 'countdown' || window.APEX.state === 'race',
        null, {timeout: 300000});
    const r = await p.evaluate((SPOT) => {
      const G = window.APEX;
      const K = G.skid;
      const P = G.player;
      const T = window.THREE;
      const ai = G.ai[0] = new AX.AIRider(P, G.track, 0.82, 5);
      const up = ai.update.bind(ai);
      ai.update = (...a) => {
        const o = Object.assign({}, up(...a));
        o.throttle = o.throttle > 0.2 ? 1 : 0;
        o.brake = o.brake > 0.2 ? 1 : 0;
        o.analog = false;
        if (o.brake) o.rearBrake = 1;
        return o;
      };
      const mine = [];
      const m0 = K.mark.bind(K);
      let written = 0;
      // Records every quad the player's wheels (id < 2) write. K.last is the
      // quad written: a full ring writes behind the camera (js/fx.js).
      K.mark = function(id, x, z, w, a, y) {
        const c0 = K.cur;
        m0(id, x, z, w, a, y);
        if (K.cur === c0) return;
        written++;
        const q = K.last != null ? K.last : c0;
        if (id < 2) {
          mine.push({
            q,
            x: K.pos[q * 12 + 6],
            y: K.pos[q * 12 + 7],
            z: K.pos[q * 12 + 8],
            lap: P.lap,
          });
        }
      };
      const there = (m) => Math.abs(K.pos[m.q * 12 + 6] - m.x) < 1e-4 &&
          Math.abs(K.pos[m.q * 12 + 8] - m.z) < 1e-4 &&
          K.alpha[m.q * 4 + 2] > 0;
      const cv = G._r.renderer.domElement;
      const c2 = document.createElement('canvas');
      c2.width = cv.width;
      c2.height = cv.height;
      const x2 = c2.getContext('2d', {willReadFrequently: true});
      const grab = () => {
        x2.clearRect(0, 0, c2.width, c2.height);
        x2.drawImage(cv, 0, 0);
        return x2.getImageData(0, 0, c2.width, c2.height).data;
      };
      const top = new T.PerspectiveCamera(50, cv.width / cv.height, 0.1, 500);
      const shots = [];
      // Pixels the marks change, seen from the camera overhead (drawn without
      // them, then with them).
      const linePx = (tag) => {
        G.world.scene.updateMatrixWorld();
        K.mesh.visible = false;
        G._r.post.render(G.world.scene, top);
        const a = grab();
        K.mesh.visible = true;
        G._r.post.render(G.world.scene, top);
        const bb = grab();
        shots.push({tag, url: c2.toDataURL('image/png')});
        let n = 0;
        for (let i = 0; i < a.length; i += 4) {
          if (Math.abs(a[i] - bb[i]) + Math.abs(a[i + 1] - bb[i + 1]) +
                  Math.abs(a[i + 2] - bb[i + 2]) >
              24) {
            n++;
          }
        }
        return n;
      };
      let t = performance.now();
      G._r.resetClock();
      t = performance.now();
      const frame = () => {
        t += 1000 / 60;
        G._r.frame(t);
      };
      let n = 0;
      while (G.state === 'countdown' && n++ < 1000) {
        frame();
      }
      const out = {perLap: [], back: 0, backOf: 0};
      let lastLap = P.lap;
      let w0 = 0;
      let pend = null;
      let tgt = null;
      // At most 330 s: a scripted rider stuck in the gravel ends it; the
      // checks below say what came of it.
      for (let s = 0; s < 60 * 330 && P.lap < 3 && G.state === 'race'; s++) {
        frame();
        if (P.lap !== lastLap) {
          out.perLap.push({lap: lastLap, quads: written - w0});
          w0 = written;
          lastLap = P.lap;
          if (P.lap === 2) {
            pend = mine.filter((m) => m.lap === 1);
            out.lap1 = pend.length;
            const tr = G.track;
            const onRoad = (m) => {
              const i = tr.nearest(m.x, m.z, -1);
              return tr.surfaceAt(i, tr.lateral(i, m.x, m.z)) === AX.SURF.ROAD;
            };
            // The densest cluster of lap-1 lines on the asphalt (not a kerb).
            const l1 =
                pend.filter((m) => K.alpha[m.q * 4 + 2] > 0.4 && onRoad(m));
            let best = 0;
            for (let i = 0; i < l1.length; i += 3) {
              const k =
                  l1.filter((o) => Math.hypot(o.x - l1[i].x, o.z - l1[i].z) < 5)
                      .length;
              if (k > best) {
                best = k;
                tgt = l1[i];
              }
            }
            if (SPOT) {
              tgt = {
                x: SPOT[0],
                z: SPOT[1],
                y: G.track.roadY ? G.track.roadY(
                                       SPOT[0], SPOT[1],
                                       G.track.nearest(SPOT[0], SPOT[1], -1)) :
                                   P.y,
              };
            }
          }
        }
        if (pend && s % 2 === 0) {
          for (let i = pend.length - 1; i >= 0; i--) {
            if (Math.hypot(P.x - pend[i].x, P.z - pend[i].z) < 25) {
              out.backOf++;
              if (there(pend[i])) out.back++;
              pend.splice(i, 1);
            }
          }
        }
        if (tgt && !tgt.seen && Math.hypot(P.x - tgt.x, P.z - tgt.z) < 15) {
          tgt.seen = 1;
          top.position.set(tgt.x, tgt.y + 7, tgt.z + 0.01);
          top.lookAt(tgt.x, tgt.y, tgt.z);
          top.updateMatrixWorld();
          out.topPx = linePx('lap2_overhead');
          out.topAt = [+tgt.x.toFixed(1), +tgt.z.toFixed(1)];
        }
        // The picture for people: from 20 m before the spot, at a rider's eye
        // height, looking along the road.
        if (tgt && !tgt.eye && Math.hypot(P.x - tgt.x, P.z - tgt.z) < 15) {
          tgt.eye = 1;
          const tr = G.track;
          const n = tr.px.length;
          let j = tr.nearest(tgt.x, tgt.z, -1);
          let k = 0;
          while (k++ < n &&
                 Math.hypot(tr.px[j] - tgt.x, tr.pz[j] - tgt.z) < 20) {
            j = (j - 1 + n) % n;
          }
          const ey = tr.roadY ? tr.roadY(tr.px[j], tr.pz[j], j) : tgt.y;
          top.far = G._camera.far;
          top.updateProjectionMatrix();
          top.position.set(tr.px[j], ey + 1.7, tr.pz[j]);
          top.lookAt(tgt.x, tgt.y, tgt.z);
          top.updateMatrixWorld();
          G.world.scene.updateMatrixWorld();
          G._r.post.render(G.world.scene, top);
          grab();
          shots.push({tag: 'lap2_eye', url: c2.toDataURL('image/png')});
        }
      }
      out.perLap.push({lap: lastLap, quads: written - w0});
      const l1 = mine.filter((m) => m.lap === 1);
      out.lap1End = l1.filter(there).length;
      out.Q = K.Q;
      out.written = written;
      out.hair = {Q: K.hair.Q, cur: K.hair.cur, used: K.hair.used};
      out.lapNow = P.lap;
      out.state = G.state;
      return Object.assign(out, {shots});
    }, SPOT);
    if (SHOT) {
      for (const s of r.shots) {
        fs.writeFileSync(
            path.join(SHOT, s.tag + '.png'),
            Buffer.from(s.url.split(',')[1], 'base64'));
      }
    }
    delete r.shots;
    console.log(JSON.stringify(r));
    assert.deepStrictEqual(errs, [], 'page errors');
    assert(
        r.lap1 > 2000,
        'lap 1 laid lines (keyboard, wet): ' + r.lap1 + ' quads');
    assert(
        r.backOf >= 0.95 * r.lap1,
        'the rider came back past his lap-1 lines: ' + r.backOf + ' of ' +
            r.lap1);
    assert.strictEqual(
        r.back, r.backOf,
        'lap-1 lines still there as he comes back in lap 2: ' + r.back +
            ' of ' + r.backOf + ' (buffer ' + r.Q + ' quads, ' + r.written +
            ' written)');
    assert.strictEqual(
        r.lap1End, r.lap1,
        'lap-1 lines still there at the end (lap ' + r.lapNow +
            '): ' + r.lap1End + ' of ' + r.lap1);
    assert(
        r.topPx > 300,
        'the lap-1 lines are drawn as he comes back (overhead camera at ' +
            r.topAt + '): ' + r.topPx + ' pixels');
    console.log('tyre marks stay for the race: passed');
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
