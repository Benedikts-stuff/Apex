/**
 * @fileoverview Check that tyres and bike stay out of the road, leaned over
 * and in a crash (a tyre used to sink a little into the ground in a crash or
 * at a deep lean).
 *
 * The AI rides Oberjoch on a bike (default the DUETTO). Leaned over past
 * 30 deg, each tyre's lowest points may lie at most a few mm in the road as
 * drawn (raycast against the drawn surface; upright the old centimetre stays:
 * a loaded tyre's flat). Then a lowside in a deep corner: while it goes down
 * and while it lies, no part of the bike (the rider aside) may be more than
 * 2 cm in the road or the ground beside it.
 *
 * Before the fix: leaned over, the front tyre was 0.7 cm in on average, up to
 * 1.8; going down the front wheel 5-7 cm, the lying bike 15-19 cm, on the
 * verge up to 50 cm.
 *
 * Runs the real game in headless Chrome, not drawn (tools/ui/lib.mjs: sound
 * off, vol 0 before the page loads, --mute-audio; needs python3 and Chrome).
 *
 *     node tools/tyre_ground.check.js [bike] [track]
 *
 * bike and track default to duetto and oberjoch.
 */
'use strict';
const BIKE = process.argv[2] || 'duetto';
const TRACK = process.argv[3] || 'oberjoch';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// How far into the drawn surface the bike's lowest points are [m], per part
// (front wheel, rear wheel, the rest): the 80 points nearest the road's plane,
// raycast down.
const PROBE = `(() => {
  const G = APEX, p = G.player, v = G.vis[0], T = THREE; v.root.updateMatrixWorld(true);
  const rc = window.__rc || (window.__rc = new T.Raycaster()), down = new T.Vector3(0, -1, 0), o = new T.Vector3(), w = new T.Vector3();
  const own = (m) => { for (let a = m; a; a = a.parent) if (a === v.root || a === v.rider.group) return true; return false; };
  const targets = window.__tg || (window.__tg = (() => { const out = [], all = []; v.root.parent.traverse((m) => { if (!m.isMesh || m.isInstancedMesh || !m.visible || own(m) || !m.receiveShadow) return; all.push(m); if (/^(psRoad|rwVerge|rwTile|rwKerb|rwParking)$/.test(m.name)) out.push(m); }); return out.length ? out : all; })());      // (the road, the verge and the ground: not the trees and houses, far too slow to cast against)
  const part = (m) => { for (let a = m; a && a !== v.root; a = a.parent) { if (a === v.wheelF) return 'F'; if (a === v.wheelR) return 'R'; } return 'body'; };
  const pts = [];
  v.root.traverse((m) => { if (!m.isMesh || !m.visible || m.isInstancedMesh || !m.geometry.attributes.position) return; for (let a = m; a; a = a.parent) if (a === v.rider.group) return;
    const P = m.geometry.attributes.position, st = Math.max(1, Math.floor(P.count / 4000));
    for (let i = 0; i < P.count; i += st) { w.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); pts.push([w.x, w.y, w.z, w.y - AX.Models.standY(p.track, p.idx, w.x, w.z), m]); } });
  pts.sort((a, b) => a[3] - b[3]);
  const pen = { F: -1, R: -1, body: -1 };
  for (const q of pts.slice(0, 80)) { o.set(q[0], q[1] + 1.5, q[2]); rc.set(o, down); rc.far = 3; const h = rc.intersectObjects(targets, false)[0]; if (h) { const k = part(q[4]); pen[k] = Math.max(pen[k], h.point.y - q[1]); } }
  return { lean: p.lean, crashed: p.crashed, riderOn: p.riderOn, pen };
})()`;

(async () => {
  const lib = await import('./ui/lib.mjs');
  const srv = await lib.startServer();
  const why = [];
  const page = await lib.openGame(srv.port, {
    host: '127.0.0.1',
    settings: {
      lang: 'de',
      quality: 'low',
      bike: BIKE,
      cam: 'chase',
      mode: 'tt',
      track: TRACK,
      sky: 'violet',
      assist: 'sport',
    },
  });
  const ev = page.ev;
  const frames = (n) => ev(`(() => { const G = APEX; for (let q = 0; q < ${
      n}; q++) { window.__tf = (window.__tf || performance.now()) + 16.7; G._r.frame(window.__tf); } return 1; })()`);
  try {
    await page.waitFor(
        'window.APEX && APEX._ready && APEX.state === "menu"', 600000);
    await ev(
        '(() => { const G = APEX; G._manual = true; G._noRender = true; G._ui.startFromMenu(); })()');
    for (let k = 0; k < 1200; k++) {
      await sleep(500);
      if (await ev('APEX.state === "countdown" || APEX.state === "race"')) {
        break;
      }
    }
    await ev(
        '(() => { const G = APEX; G.ai[0] = new AX.AIRider(G.player, G.track, 0.97, 5); G.ai[0].react = 0; G.player.assist = AX.ASSISTS.ai; G.lightsT = G.goT - 0.02; })()');
    // Leaned over (|lean| > 0.52 rad, 30 deg): every half second for a
    // minute. Limits: 4 mm in on average, 1.5 cm at most.
    const F = [];
    const R = [];
    for (let k = 0; k < 120; k++) {
      await frames(30);
      const r = await ev(
          `Math.abs(APEX.player.lean) > 0.52 && !APEX.player.crashed ? ${
              PROBE} : null`);
      if (r) {
        F.push(r.pen.F);
        R.push(r.pen.R);
      }
    }
    const mean = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
    const mx = (a) => Math.max(...a);
    const lean = {
      samples: F.length,
      F: [+mean(F).toFixed(4), +mx(F).toFixed(4)],
      R: [+mean(R).toFixed(4), +mx(R).toFixed(4)],
    };
    console.log('leaned over (mean, max) [m]: ' + JSON.stringify(lean));
    if (F.length < 20) why.push('too few leaned-over samples: ' + F.length);
    if (mean(F) > 0.004 || mean(R) > 0.004) {
      why.push('a tyre sits in the road leaned over: ' + JSON.stringify(lean));
    }
    if (mx(F) > 0.015 || mx(R) > 0.015) {
      why.push(
          'a tyre goes into the road leaned over: ' + JSON.stringify(lean));
    }
    // A lowside in the next deep corner (|lean| > 0.92 rad): going down,
    // sliding, lying (on the road and wherever it slides to). Limit: 2 cm.
    for (let k = 0; k < 400; k++) {
      await frames(4);
      if (Math.abs(await ev('APEX.player.lean')) > 0.92) break;
    }
    await ev('APEX.player.crash("lowside")');
    let worst = {pen: -1};
    let n = 0;
    for (let k = 0; k < 40; k++) {
      await frames(5);
      const r = await ev(PROBE);
      if (!r.crashed) break;
      n++;
      const m = Math.max(r.pen.F, r.pen.R, r.pen.body);
      if (m > worst.pen) {
        worst = {
          pen: +m.toFixed(4),
          at: k,
          lean: +r.lean.toFixed(2),
          riderOn: r.riderOn,
          parts: r.pen,
        };
      }
    }
    console.log('crash: ' + n + ' samples, deepest ' + JSON.stringify(worst));
    if (n < 10) why.push('the crash was over too soon: ' + n + ' samples');
    if (worst.pen > 0.02) {
      why.push(
          'the crashed bike goes into the ground: ' + JSON.stringify(worst));
    }
    // serve.py has no /api: the online config's 404 is expected here.
    const errs = page.errors().filter((e) => !/\/api\/config/.test(e));
    if (errs.length) why.push('page errors: ' + errs.slice(0, 3).join(' | '));
  } finally {
    await page.close();
    srv.stop();
  }
  console.log(
      why.length ? 'FAIL ' + BIKE + ' ' + TRACK + ': ' + why.join('; ') :
                   'tyre-ground checks passed (' + BIKE + ', ' + TRACK + ')');
  process.exit(why.length ? 1 : 0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
