/**
 * @fileoverview Checks that the time trial's leaderboard scrolls with the pad.
 *
 * The real game in headless Chrome (sound off); the server is a stand-in
 * inside the page: /api/board answers with 40 places, everything else is
 * offline. On the ZEITFAHREN page with an Xbox pad:
 *   - the right stick down scrolls the board down, steadily and within
 *     2.5 s to the end; up scrolls it back to the top
 *   - a light push scrolls slower than a full one; at rest nothing moves
 *   - the stick does not tilt the garage camera there (its pitch stays)
 *   - the left stick / D-pad still walk the page's rows; the main screen's
 *     right stick still turns the camera
 * Headless Chrome draws a few frames a second, so the check drives the frames
 * itself, 60 to the second.
 *
 *     node tools/ui/board_pad.check.mjs   (exit 1 if a check fails)
 */
import {startServer, openGame, sleep} from './lib.mjs';

let fails = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) fails++;
};
const STAND_IN = `(() => {
  const real = window.fetch.bind(window);
  const json = (o) => Promise.resolve(new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  window.fetch = (u, o) => {
    const s = String(u && u.url || u);
    if (s.includes('/api/config')) return json({ physics: window.AX && AX.PHYSICS });
    if (s.includes('/api/board')) {
      const q = new URL(s, location.href).searchParams, track = q.get('track'), bike = q.get('bike');
      const rows = Array.from({ length: 40 }, (_, i) => ({ place: i + 1, runId: 100 + i, name: 'R' + (i + 1), me: false, bike: i % 2 ? 'strada' : 'corsa', weather: 'dry', device: 'pad', level: 'pro', time: 61.234 + i * 0.8, when: '2026-12-03' }));
      return json({ track, bike, riders: 40, me: null, rows });
    }
    if (s.includes('/api/')) return Promise.reject(new TypeError('offline'));
    return real(u, o);
  };
})();`;
const XB = (axes, b = []) => {
  const a = new Array(17).fill(0);
  for (const i of b) {
    a[i] = 1;
  }
  return {
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    mapping: 'standard',
    buttons: a,
    axes,
  };
};

const srv = await startServer();
let page;
try {
  // A name is stored, so no name box over the menu takes the keys.
  page = await openGame(srv.port, {
    settings: {track: 'waldring', lang: 'de', bbike: 'all'},
    size: [1280, 720],
    storage: {
      apex_online_v1: {
        id: '0b5a4c1e-1111-4222-8333-944455556666',
        secret: 'secret-of-twenty-chars',
        name: 'Tester',
      },
    },
  });
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', {source: STAND_IN});
  await page.reload();
  await sleep(300);
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  const frames = (n) => page.ev(
      `(() => { const G = APEX; G._r.resetClock(); let t = performance.now(); for (let i = 0; i < ${
          n}; i++) { t += 1000 / 60; G._r.frame(t); } })()`);
  await page.ev('APEX._manual = true');
  await page.ev('APEX._ui.goScr("tt")');
  await page.waitFor(
      'document.querySelectorAll(".pg-board .bb-scroll tbody tr").length >= 40',
      30000);
  ok(!(await page.ev('APEX.nameOpen')), 'no name box open');
  const st = () => page.ev(
      '(() => { const sc = document.querySelector(".pg-board .bb-scroll"); return { y: sc.scrollTop, max: sc.scrollHeight - sc.clientHeight, pitch: APEX._orbit ? APEX._orbit.pitch : null, scr: APEX._ms.scr, prow: APEX._ms.prow, rows: document.querySelectorAll("#mMain .pg-row").length, start: !!document.querySelector("#mMain .act-start.focus") }; })()');
  await page.pad(XB([0, 0, 0, 0]));
  await frames(10);
  const s0 = await st();
  ok(s0.max > 300 && s0.y === 0,
     'the board is taller than its box and starts at the top (' +
         JSON.stringify(s0) + ')');
  await frames(60);
  ok((await st()).y === 0, 'the stick at rest: nothing moves');

  // A light push, then a full one: half a second each.
  await page.pad(XB([0, 0, 0, 0.45]));
  await frames(30);
  const s1 = await st();
  await page.pad(XB([0, 0, 0, 0]));
  await frames(2);
  const a = s1.y;
  await page.pad(XB([0, 0, 0, 1]));
  await frames(30);
  const s2 = await st();
  const b = s2.y - a;
  ok(a > 5 && b > 2 * a,
     'right stick down scrolls the board down, a light push slower than a full one (' +
         a + ' px, then ' + b + ' px in 0.5 s)');
  ok(s2.pitch === s0.pitch,
     'the garage camera does not tilt meanwhile (pitch ' + s0.pitch + ' -> ' +
         s2.pitch + ')');
  await frames(120);
  const s3 = await st();
  ok(s3.y >= s3.max - 1,
     'held down: at the end of the board within 2.5 s (' + s3.y + ' of ' +
         s3.max + ')');
  await page.pad(XB([0, 0, 0, -1]));
  await frames(180);
  const s4 = await st();
  ok(s4.y === 0, 'right stick up: back to the top (' + s4.y + ')');
  await page.pad(XB([0, 0, 0, 0]));
  await frames(5);

  // The D-pad still walks the page's rows (here: down onto START).
  const r0 = (await st()).prow;
  await page.pad(XB([0, 0, 0, 0], [13]));
  await frames(3);
  await page.pad(XB([0, 0, 0, 0]));
  await frames(3);
  const r1 = await st();
  ok(r1.prow === r0 + 1 && r1.y === 0,
     'the D-pad down still moves the page focus (' + r0 + ' -> ' +
         JSON.stringify(r1) + '), the board stays');

  // Back on the main screen the right stick turns the camera again.
  await page.ev('APEX._ui.goScr("main")');
  await frames(5);
  const p0 = await page.ev('APEX._orbit && APEX._orbit.pitch');
  await page.pad(XB([0, 0, 0, 1]));
  await frames(30);
  await page.pad(XB([0, 0, 0, 0]));
  const p1 = await page.ev('APEX._orbit && APEX._orbit.pitch');
  ok(p0 != null && p1 !== p0,
     'the main screen: the right stick tilts the camera as before (' + p0 +
         ' -> ' + p1 + ')');
  await page.pad(null);
  const errs = await page.ev('(window.__errors || []).length').catch(() => 0);
  ok(!errs, 'no errors in the page');
} catch (e) {
  ok(false, 'threw: ' + e.message);
} finally {
  if (page) await page.close();
  srv.stop();
}
console.log(fails ? 'board_pad: ' + fails + ' FAILED' : 'board_pad: ok');
process.exit(fails ? 1 : 0);
