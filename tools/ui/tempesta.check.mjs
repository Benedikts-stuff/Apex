/**
 * @fileoverview Check: the TEMPESTA GP in the game
 * (docs/superpowers/plans/2026-12-01-tempesta-gp.md, Task 4).
 *
 * Headless Chrome (tools/ui/lib.mjs, sound off), 1280x720:
 * (a) it is in AX.BIKE_ORDER, right after the FUMO;
 * (b) its GARAGE card reads TEMPESTA GP and 1000 cm³ · V4, its weight
 *     (153 kg), the four bars with DURCHZUG as measured (0.66) and the credit
 *     line of its CC BY model in the FUMO's and the TERRA's words; nothing of
 *     the card cut off (the label fit of menu_tabs.check.mjs);
 * (c) on the stand: AX.Garage.id 'tempesta', the bike's lowest point -5 mm to
 *     2 cm above the floor;
 * (f) its clear-coat paint (SPRUNG.gp.coat) loses its sharp highlight in the
 *     styled looks (PassStyle / Look tameBike) as every other bike's shine
 *     does; no other bike has a clear-coat material (so the looks treat them
 *     as before);
 * (d) START on the Waldring, 3 s on the throttle: the player rides the
 *     tempesta, no errors;
 * (g) the bars are never drawn turned past its steering lock (0.22 rad;
 *     further, the clip-ons pass into the cowl), neither in a crash nor in a
 *     tank-slapper; the Strada's bars as before (0.5 rad in a crash, the
 *     slapper on top of its 0.4 rad lock);
 * (e) a rider online on a TEMPESTA, seen by a page that has no such bike
 *     (AX.BIKES.tempesta deleted before he turns up): he is drawn on a bike
 *     the page has, no error.
 *
 * Usage:
 *     node tools/ui/tempesta.check.mjs
 * SHOTS=dir also takes pictures (task-4-*.png, 1280x720 and 1920x1080): the
 * GARAGE card with the bike on the stand, the chase camera on Capo Vento, the
 * tail camera, the starting grid, the helmet camera's view of the cockpit,
 * and (1280x720 only) the exhaust glow at dusk down each outlet
 * (task-4-glow-upper / -lower-1280.png). With SHOTS, SHOTS_ONLY=1 takes the
 * pictures alone, without the checks; SHOTS_GLOW=1 takes only the two glow
 * pictures.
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
// the TEMPESTA's steering lock [rad]
const LOCK = 0.22;

const srv = await startServer();
if (!process.env.SHOTS_ONLY) await check();
if (shots && !bad) {
  try {
    await pictures(shots);
  } catch (e) {
    bad++;
    console.log('FAIL shots: ' + e.message);
  }
}
srv.stop();
process.exit(bad ? 1 : 0);

/**
 * The checks (a) to (g) in one page; a failure counts into bad.
 * @return {!Promise<void>}
 */
async function check() {
  let page;
  try {
    page = await openGame(srv.port, {
      settings: {
        track: 'waldring',
        bike: 'tempesta',
        mode: 'tt',
        pick: 'tt',
        lang: 'de',
        cam: 'chase',
        sky: 'clear',
      },
      size: [1280, 720],
    });
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
    await page.waitFor(MENU, 240000);

    // (a) in the list, after the FUMO
    const order = await page.ev('AX.BIKE_ORDER');
    ok(order.indexOf('tempesta') > 0 &&
           order[order.indexOf('tempesta') - 1] === 'fumo',
       'AX.BIKE_ORDER has tempesta right after fumo (' + order.join(', ') +
           ')');

    // (b) its GARAGE card: name and engine line, nothing cut off or out of its
    // column
    const card = await page.ev(
        `(() => { APEX._ms.tab = 'garage'; APEX._settings.bike = 'tempesta'; APEX._ui.renderMain();
    const c = document.querySelector('#mMain .bk-card'); if (!c) return null;
    const cut = [...c.querySelectorAll('.bk-name h3, .bk-count, .bk-kind, .bk-bars span, .bk-load')].filter((s) => { const col = s.closest('.mm-col').getBoundingClientRect(), r = s.getBoundingClientRect();
      return s.scrollWidth > s.clientWidth + 0.5 || r.left < col.left - 0.5 || r.right > col.right + 0.5; }).map((s) => s.textContent + ' ' + s.clientWidth + '/' + s.scrollWidth);
    const bars = [...c.querySelectorAll('.bk-bars span')].map((e) => [e.title, (e.nextElementSibling && e.nextElementSibling.style.getPropertyValue('--v')) || '']);
    return { id: c.dataset.bike, name: (c.querySelector('.bk-name h3') || {}).textContent, kind: (c.querySelector('.bk-kind') || {}).textContent, count: (c.querySelector('.bk-count') || {}).textContent, cut, bars, credit: (c.querySelector('.bk-credit') || {}).textContent || null }; })()`);
    ok(!!card && card.id === 'tempesta' && card.name === 'TEMPESTA GP',
       'the GARAGE card is the TEMPESTA GP (' + JSON.stringify(card) + ')');
    ok(!!card && card.kind.includes('1000 cm³ · V4'),
       'the card\'s engine line reads 1000 cm³ · V4 (' + (card && card.kind) +
           ')');
    // the card's weight (the bike alone, without the 75 kg rider) and its four
    // bars, DURCHZUG as measured (tools/phys/pull.check.js: 0.66 of the
    // TERRA's)
    ok(!!card && card.kind.includes('188 kW · 153 kg'),
       'the card names its power and weight, 188 kW · 153 kg (' +
           (card && card.kind) + ')');
    ok(!!card && JSON.stringify(card.bars) === JSON.stringify([
      ['GESCHWINDIGKEIT', '100%'],
      ['BESCHLEUNIGUNG', '100%'],
      ['DREHMOMENT', '66%'],
      ['HANDLING', '82%'],
    ]),
       'its four bars: GESCHWINDIGKEIT 100, BESCHLEUNIGUNG 100, DREHMOMENT 66, HANDLING 82 (' +
           JSON.stringify(card && card.bars) + ')');
    // its model is Kenny Vertex's CC BY 4.0 MotoGP model: the card credits it
    // in the same words as the FUMO's and the TERRA's (CREDITS.md)
    ok(!!card &&
           card.credit ===
               '3D-Modell: Kenny Vertex (Sketchfab) · CC BY 4.0 · umgestaltet',
       'the card\'s credit line: ' + (card && card.credit));
    const pattern = await page.ev(
        `['fumo', 'tempesta', 'terra'].map((b) => (AX.BIKES[b].credit || {}).de.replace(/: .* \\(Sketchfab\\)/, ': * (Sketchfab)') + ' | ' + (AX.BIKES[b].credit || {}).en.replace(/: .* \\(Sketchfab\\)/, ': * (Sketchfab)'))`);
    ok(new Set(pattern).size === 1,
       'the FUMO, TEMPESTA and TERRA credit lines worded alike (' + pattern[0] +
           ')');
    ok(!!card && card.cut.length === 0 && !/^0 \//.test(card.count),
       '1280x720: nothing of the card cut off, its count ' +
           (card && card.count) +
           (card && card.cut.length ? ' (' + card.cut.join(', ') + ')' : ''));

    // (c) on the stand, standing on the floor
    await page.waitFor('AX.Garage.id === "tempesta"', 300000);
    const low = await page.ev(
        `(() => { const T = THREE, v = new T.Vector3(), b = AX.Garage.bike; let m = Infinity; b.root.updateWorldMatrix(true, true);
    b.root.traverseVisible((q) => { if (!q.isMesh || q.isInstancedMesh || q.userData.shadowProxy) return; const p = q.geometry.attributes.position; if (!p) return;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(q.matrixWorld); if (v.y < m) m = v.y; } });
    return m - AX.Garage.floorY(); })()`);
    ok(low >= -0.005 && low <= 0.02,
       'on the stand: its lowest point ' + (low * 100).toFixed(2) +
           ' cm above the floor (want -0.5 .. 2 cm)');
    ok(await page.ev('AX.Garage.bike.spec.id') === 'tempesta' &&
           await page.ev('AX.Assets.has("bike/gp_body")'),
       'the stand shows the TEMPESTA with its own model (bike/gp_body)');

    // (f) the clear coat in the styled looks; no other bike has clear coat
    await page.waitFor(
        'AX.BIKE_ORDER.every((id) => AX.Assets.bikeReady(id)) && AX.Assets.bikeReady("tempesta")',
        300000);
    // js/look.js, the older look, is not loaded by index.html: loaded here for
    // its tameBike (it only defines functions)
    await page.ev(
        'AX.Look || new Promise((r, j) => { const s = document.createElement("script"); s.src = "js/look.js"; s.onload = r; s.onerror = j; document.head.appendChild(s); })');
    const coat = await page.ev(
        `(() => { const T = THREE, out = { coat: null, ps: null, look: null, others: {} };
    const mats = (root) => { const s = new Set(); root.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) s.add(m); }); return [...s]; };
    const tame = (fn, m) => { const g = new T.Group(), c = m.clone(); g.add(new T.Mesh(new T.BufferGeometry(), c)); fn(g); return { cc: c.clearcoat, ccr: c.clearcoatRoughness, r: c.roughness, env: c.envMapIntensity }; };
    for (const id of new Set(AX.BIKE_ORDER.concat(['tempesta']))) {
      const v = AX.Models.buildBike(AX.BIKES[id], AX.RIDERS[0], { env: null, batch: false }), cc = mats(v.root).filter((m) => m.clearcoat > 0);
      if (id === 'tempesta') { const m = cc[0]; if (m) { out.coat = { n: cc.length, cc: m.clearcoat, ccr: m.clearcoatRoughness, r: m.roughness }; out.ps = tame(AX.PassStyle.tameBike, m); out.look = tame(AX.Look.tameBike, m); } }
      else out.others[id] = cc.length;
      AX.Models.disposeBike(v);
    }
    return out; })()`);
    ok(!!coat.coat && coat.coat.cc >= 0.9 && coat.coat.ccr <= 0.1,
       'the TEMPESTA\'s paint is clear-coated (' + JSON.stringify(coat.coat) +
           ')');
    for (const [k, q] of [['PassStyle', coat.ps], ['Look', coat.look]]) {
      ok(!!q && q.ccr >= (k === 'Look' ? 0.82 : 0.6) && q.cc <= 0.5 &&
             q.r >= (k === 'Look' ? 0.82 : 0.6),
         k + '.tameBike tames the clear coat as the paint (' +
             JSON.stringify(q) + ')');
    }
    ok(Object.values(coat.others).every((n) => n === 0),
       'no other bike has a clear-coat material (' +
           JSON.stringify(coat.others) + ')');

    // (d) START on the Waldring, 3 s on the throttle
    await page.ev(
        'APEX._ms.tab = "fahren"; APEX._ui.renderMain(); APEX._ui.startFromMenu()');
    await page.waitFor(RIDE, 300000);
    await page.ev('APEX._manual = true; APEX._noRender = true');
    await sleep(300);
    const ride = await page.ev(
        `(() => { const G = APEX, key = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c, bubbles: true })); G._r.resetClock(); let t = performance.now();
    for (let i = 0; i < 900 && G.state === 'countdown'; i++) { t += 1000 / 60; G._r.frame(t); }
    key('keydown', 'KeyW'); for (let i = 0; i < 180; i++) { t += 1000 / 60; G._r.frame(t); } key('keyup', 'KeyW'); window.__ft = t;
    return { state: G.state, id: G.player.spec.id, speed: G.player.speed, crashed: G.player.crashed, n: G.vis[0].exhaustCount }; })()`);
    ok(ride.state === 'race' && ride.id === 'tempesta' && ride.speed > 10 &&
           !ride.crashed,
       'START on the Waldring, 3 s on the throttle: rides the tempesta (' +
           JSON.stringify(ride) + ')');
    ok(ride.n === 2,
       'two exhaust ends (under the tail, low on the right): ' + ride.n);
    // serve.py has no /api: the game's online parts fail to load, as they
    // should
    const pageErrs = () => page.errors().filter((e) => !/\/api\//.test(e));
    let errs = pageErrs();
    ok(errs.length === 0,
       'no errors so far' +
           (errs.length ? ' (' + errs.join(' | ').slice(0, 600) + ')' : ''));

    // (g) the bars within the lock: crash pose and tank-slapper (the TEMPESTA),
    // as before (the Strada)
    const steer =
        await page.ev(`(() => { const G = APEX, p0 = G.player, out = {};
    for (const id of ['tempesta', 'strada']) {
      const v = AX.Models.buildBike(AX.BIKES[id], AX.RIDERS[0], { env: null, batch: false }), r = {}, hold = new THREE.Group(); hold.add(v.root);      // (a crash puts the rider beside the bike: its parent)
      for (const [k, set] of [['crash', { crashed: true, riderOn: false, crashSide: 1, headShake: 0 }], ['crashL', { crashed: true, riderOn: false, crashSide: -1, headShake: 0 }],
        ['slapper', { crashed: false, riderOn: true, headShake: 1, slipAngle: 0.4, speed: 20 }], ['slapperL', { crashed: false, riderOn: true, headShake: 1, slipAngle: -0.4, speed: 20 }]]) {
        const q = Object.assign({}, p0, set, { spec: AX.BIKES[id] }); let most = 0;
        for (let i = 0; i < 120; i++) { AX.Models.syncBike(v, q, 1 / 60, 10 + i / 60); most = Math.max(most, Math.abs(v.steerG.rotation.y)); }
        r[k] = +most.toFixed(4);
      }
      out[id] = r; AX.Models.disposeBike(v);
    }
    return out; })()`);
    const T4 = steer.tempesta;
    const ST = steer.strada;
    ok(Math.max(T4.crash, T4.crashL, T4.slapper, T4.slapperL) <= LOCK + 1e-6,
       'the TEMPESTA\'s bars stay within ' + LOCK +
           ' rad in a crash and a tank-slapper (' + JSON.stringify(T4) + ')');
    ok(Math.abs(ST.crash - 0.5) < 0.01 && Math.abs(ST.crashL - 0.5) < 0.01 &&
           ST.slapper > 0.45 && ST.slapperL > 0.45,
       'the Strada\'s as before: 0.5 rad in a crash, the slapper past its 0.4 lock (' +
           JSON.stringify(ST) + ')');

    // (e) a rider on a TEMPESTA, on a page that has no such bike
    const net = await page.ev(
        `(() => { const G = APEX, S = G._settings, p = G.player, b0 = S.bike, spec = AX.BIKES.tempesta, net0 = G.net;
    S.bike = 'strada'; delete AX.BIKES.tempesta;      // (a page from before the TEMPESTA: its saved bike one it has)
    const L = AX.Online.Lobby; L.peers.fake = { id: 'fake', name: 'GAST', bike: 'tempesta', joined: 1 };
    if (!AX.Online.me) AX.Online.me = { id: 'me', name: 'TEST' };
    G.net = { race: 7, fins: {}, names: {}, laps: 3, lastSend: 0, goAt: 0 };
    let t = window.__ft || performance.now(), err = null;
    try {
      for (let i = 0; i < 30; i++) {
        const now = AX.Online.now(); G._lobbyMsg({ k: 's', r: 7, f: 'fake', d: AX.packState(p, now, 1 + i / 60), b: 'tempesta' });
        t += 1000 / 60; G._r.frame(t);
      }
    } catch (e) { err = String(e && e.stack || e); }
    const r = G.remote && G.remote.fake, out = { err, drawn: !!(r && r.vis && r.vis.root), bike: r && r.b.spec.id, vis: r && r.vis.spec && r.vis.spec.id };
    AX.BIKES.tempesta = spec; S.bike = b0; delete L.peers.fake; G.net = net0;
    return out; })()`);
    ok(!net.err && net.drawn && net.bike && net.bike !== 'tempesta' &&
           !!net.vis,
       'a rider on a TEMPESTA, seen by a page without it: drawn on its ' +
           net.bike + ', no error (' + JSON.stringify(net) + ')');
    errs = pageErrs();
    ok(errs.length === 0,
       'no page errors' +
           (errs.length ? ' (' + errs.join(' | ').slice(0, 600) + ')' : ''));
  } catch (e) {
    bad++;
    console.log('FAIL ' + e.message);
  } finally {
    if (page) await page.close();
  }
}

/**
 * Takes the pictures (SHOTS=dir), SPORT aids at the preset's own values.
 * Each window size: a solo time trial on Capo Vento (the GARAGE card, then on
 * the road the chase camera, the tail camera, the helmet camera) and a race
 * there (the starting grid). At 1280x720 also a race at dusk (ABENDSONNE) for
 * the exhaust glow, looking straight down each outlet (SHOTS_GLOW=1: the glow
 * pictures alone).
 * @param {string} dir The folder the pictures go to.
 * @return {!Promise<void>}
 */
async function pictures(dir) {
  fs.mkdirSync(dir, {recursive: true});
  // Headless Chrome takes seconds to draw a frame of the race: the steps run
  // undrawn, only the last three before a picture are drawn.
  const step = (pg, n, keys = [], drawn = 3) => pg.ev(
      `(() => { const G = APEX, key = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c, bubbles: true }));
    let t = window.__ft || performance.now(); ${
          keys.map((k) => `key('keydown', '${k}');`).join('')}
    for (let i = 0; i < ${n}; i++) { G._noRender = i < ${n} - ${
          drawn}; t += 1000 / 60; G._r.frame(t); } G._noRender = false; ${
          keys.map((k) => `key('keyup', '${k}');`)
              .join(
                  '')} window.__ft = t; return { state: G.state, speed: G.player && G.player.speed, pitch: G.player && G.player.pitch, crashed: G.player && G.player.crashed }; })()`);
  const cam = async (pg, c) => {
    await pg.ev('APEX._settings.cam = ' + JSON.stringify(c));
    await step(pg, 45);
  };
  const open = async (w, h, sky, mode) => {
    const pg = await openGame(srv.port, {
      settings: {
        track: 'capovento',
        bike: 'tempesta',
        mode,
        pick: mode,
        opp: 5,
        lang: 'de',
        cam: 'chase',
        sky,
        quality: 'high',
        assist: 'sport',
        tc: 1,
        abs: 1,
        wc: 2,
        eb: 2,
      },
      size: [w, h],
    });
    await pg.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: w, height: h, deviceScaleFactor: 1, mobile: false});
    await pg.waitFor(MENU, 240000);
    await pg.waitFor('AX.Garage.id === "tempesta"', 300000);
    return pg;
  };
  const go = async (pg) => {
    await pg.ev(
        'APEX._ms.tab = "fahren"; APEX._ui.renderMain(); APEX._ui.startFromMenu()');
    await pg.waitFor(RIDE, 300000);
    await pg.ev('APEX._manual = true');
    await sleep(300);
    await pg.ev('APEX._r.resetClock(); window.__ft = performance.now()');
  };
  const noCount =
      '(() => { let t = window.__ft; APEX._noRender = true; while (APEX.state === "countdown") { t += 1000 / 60; APEX._r.frame(t); } APEX._noRender = false; window.__ft = t; })()';
  for (const [w, h] of process.env.SHOTS_GLOW ? [] :
                                                [[1280, 720], [1920, 1080]]) {
    let pg;
    try {
      pg = await open(w, h, 'blue', 'tt');
      await pg.ev(
          'APEX._ms.tab = "garage"; APEX._ms.row = "bike"; APEX._ui.renderMain(); APEX._ui.orbitHome()');
      await sleep(3000);
      await pg.shot(path.join(dir, 'task-4-garage-' + w + '.png'));
      await go(pg);
      await pg.ev(noCount);
      console.log(
          '  ' + w + ': ridden', JSON.stringify(await step(pg, 90, ['KeyW'])));
      await step(pg, 20, ['KeyW']);
      await pg.shot(path.join(dir, 'task-4-chase-' + w + '.png'));
      await cam(pg, 'pole');
      await pg.shot(path.join(dir, 'task-4-tail-' + w + '.png'));
      await cam(pg, 'pov');
      await pg.shot(path.join(dir, 'task-4-helmet-' + w + '.png'));
      await pg.ev('APEX._settings.cam = "chase"');
    } finally {
      if (pg) await pg.close();
    }
    try {
      pg = await open(w, h, 'blue', 'race');
      await go(pg);
      await step(pg, 60);
      await pg.shot(path.join(dir, 'task-4-grid-' + w + '.png'));
    } finally {
      if (pg) await pg.close();
    }
  }
  // The exhaust glow at dusk: on the grid, the engine held near the limiter
  // through the countdown and on (the pipes warm with revs and load). Then
  // cameras of our own, each looking straight down an outlet's bore from half
  // a metre out along its axis (SPRUNG.gp.exits: the upper one points back and
  // about 20 degrees up, the lower one back and 26 degrees up), drawn by the
  // game's own renderer.
  let pg;
  try {
    pg = await open(1280, 720, 'violet', 'race');
    await go(pg);
    const te = await pg.ev(
        `(() => { const G = APEX, key = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c, bubbles: true })); let t = window.__ft;
      key('keydown', 'KeyW'); key('keydown', 'Space'); G._noRender = true; for (let i = 0; i < 900 && G.vis[0].heat.te < 0.8; i++) { t += 1000 / 60; G._r.frame(t); } G._noRender = false; window.__ft = t;
      return { te: G.vis[0].heat.te, state: G.state, rpm: G.player.rpm, speed: G.player.speed, near: G._r.camera.near }; })()`);
    console.log('  glow: ' + JSON.stringify(te));
    // gp_export.json exits: place, direction
    const EXITS = {
      upper: [[-0.9142, 0.848, 0.1501], [-0.9396, 0.342, 0.0118]],
      lower: [[-0.4221, 0.3605, 0.223], [-0.8881, 0.4421, 0.1263]],
    };
    for (const [k, [P, D]] of Object.entries(EXITS)) {
      const url = await pg.ev(
          `(() => { const G = APEX, T = THREE, v = G.vis[0], post = G._r.post, R = G._r.renderer, P = ${
              JSON.stringify(P)}, D = ${JSON.stringify(D)};
        v.root.updateMatrixWorld(true); const at = (x, y, z) => new T.Vector3(x, y, z).applyMatrix4(v.susG.matrixWorld), dl = Math.hypot(...D);
        const cam = new T.PerspectiveCamera(30, 16 / 9, Math.min(0.1, G._r.camera.near), G._r.camera.far);      // (the game camera's depth range: the sky lies far out)
        cam.position.copy(at(P[0] + D[0] / dl * 0.5, P[1] + D[1] / dl * 0.5, P[2] + D[2] / dl * 0.5)); cam.up.copy(new T.Vector3(0, 1, 0)); cam.lookAt(at(P[0] - D[0] / dl * 0.05, P[1] - D[1] / dl * 0.05, P[2] - D[2] / dl * 0.05)); cam.updateMatrixWorld();
        for (const o of G.vis.slice(1)) { o.root.visible = false; o.rider.group.visible = false; }
        const focus = at(-0.5, 0.5, 0); for (let k = 0; k < 3; k++) { G.world.update(focus, G.time); if (G.world.styled) AX.PassStyle.update(G.world, cam.position); G.world.scene.updateMatrixWorld(); if (AX.RiderBatch) AX.RiderBatch.flush(G.world.scene); post.render(G.world.scene, cam); }
        const c = document.createElement('canvas'); c.width = 1280; c.height = 720; c.getContext('2d').drawImage(R.domElement, 0, 0, 1280, 720); return c.toDataURL('image/png'); })()`);
      fs.writeFileSync(
          path.join(dir, 'task-4-glow-' + k + '-1280.png'),
          Buffer.from(url.split(',')[1], 'base64'));
    }
  } finally {
    if (pg) await pg.close();
  }
}
