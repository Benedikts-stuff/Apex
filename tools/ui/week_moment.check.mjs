/**
 * @fileoverview Checks the one-time 'SIEG IN KW n' moment (WOCHE; Task 9 of
 * docs/superpowers/plans/2026-12-13-wochen-challenge.md).
 *
 * The real game runs in headless Chrome (sound off). The server is a stand-in
 * inside the page: /api/config answers, /api/board answers no rows,
 * /api/player makes the new player NEW, and /api/ranks answers whoever asks
 * with what localStorage __wm says ({wins, lastWin, status, hold}): wins 0
 * when unset, status 500 is an error, hold keeps the answer until
 * window.__release(). The check sets __wm and apex3_wins_seen in the page,
 * then reloads.
 *
 * Checks:
 * - Two visits: a boot with wins 0 and nothing seen writes seen {ME, 0}, no
 *   box. A reload with wins 1, lastWin 0 shows #nameBox.win with
 *   svg.champ-big.champ-s1, SIEG IN KW 53 and NEUE STUFE: SMARAGD. Enter
 *   closes it, seen {ME, 1}. A reload after that: no box.
 * - Stages: seen 1, wins 2, lastWin 3: SIEG IN KW 3 and NEUE STUFE: SAPHIR;
 *   seen 3, wins 4: no stage line.
 * - No false moments: nothing seen and wins 3 (no box, seen {ME, 3}); seen for
 *   another id (no box, rewritten); seen 2 and wins 1, or an answer without
 *   wins (no box, seen kept at 2), then wins 2 again (no box); /api/ranks
 *   answering 500 (nothing written).
 * - Pad and keys (a named player: no #nameBox before the moment): pad A
 *   closes it, pad B after another reload; APEX.nameOpen false afterwards.
 *   The D-pad leaves MS.row as it was while the box is open; pad Start while
 *   it is open starts no ride.
 * - Deferred: the loading screen up, or the lobby screen, when your standing
 *   arrives: no box and no write; the box once that ends.
 * - A new player (nameless boot, EN, 640x360): the name gives seen {NEW, 0};
 *   a reload with wins 1 shows the box, WIN IN WEEK 53, fully in the window;
 *   a click on OK closes it.
 * - No page error.
 *
 * SHOTS=dir writes week-moment-1280.png. Exit 1 if a check fails.
 *
 *     node tools/ui/week_moment.check.mjs < /dev/null
 */
import fs from 'fs';
import path from 'path';
import {startServer, openGame, sleep} from './lib.mjs';

let fails = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) fails++;
};
const shots = process.env.SHOTS;
const ME = '0b5a4c1e-1111-4222-8333-944455556666';
const NEW = '4e3e4e3e-5555-4666-8777-988899990000';
const OTHER = '7a7a7a7a-6666-4777-8888-9999aaaabbbb';
const PLAYER = {
  id: ME,
  secret: 'c0ffee12'.repeat(6),
  name: 'Mira',
};
const SET = {
  track: 'pass',
  bike: 'corsa',
  lang: 'de',
  quality: 'trash',
};
const STAND_IN = `(() => {
  const real = window.fetch.bind(window);
  const json = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } });
  const cfg = () => { try { return JSON.parse(localStorage.getItem('__wm') || '{}') || {}; } catch (e) { return {}; } };
  const ranks = (s) => {
    const c = cfg(), q = new URL(s, location.href).searchParams, players = {};
    if (c.status) return json({ error: 'down' }, c.status);
    let me = {}; try { me = JSON.parse(localStorage.getItem('apex_online_v1')) || {}; } catch (e) { /* none */ }
    for (const id of (q.get('ids') || '').split(',')) if (id) players[id] = Object.assign({ name: id === me.id ? me.name : 'X', badge: 'expert', tiers: {}, bests: {} }, c.wins >= 1 ? { wins: c.wins, lastWin: c.lastWin } : {});
    return json({ players });
  };
  window.fetch = (u, o) => {
    const s = String(u && u.url || u);
    if (s.includes('/api/config')) return Promise.resolve(json({ physics: window.AX && AX.PHYSICS }));
    if (s.includes('/api/ranks')) {
      if (cfg().hold) return new Promise((r) => { window.__release = () => r(ranks(s)); });
      return Promise.resolve(ranks(s));
    }
    if (s.includes('/api/player')) return Promise.resolve(json({ id: ${
    JSON.stringify(
        NEW)}, secret: 'd1'.repeat(24), name: JSON.parse(o.body).name }));
    if (s.includes('/api/board')) { const q = new URL(s, location.href).searchParams; return Promise.resolve(json({ track: q.get('track'), bike: q.get('bike'), riders: 0, me: null, rows: [] })); }
    if (s.includes('/api/')) return Promise.reject(new TypeError('offline'));
    return real(u, o);
  };
})();`;
const MENU =
    'window.AX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")';
const BOX =
    '(() => { const b = document.getElementById("nameBox"); return !!b && !b.classList.contains("hidden") && b.classList.contains("win"); })()';
const SHUT =
    '(() => { const b = document.getElementById("nameBox"); return !b || b.classList.contains("hidden"); })()';
const READ =
    `(() => { const b = document.getElementById("nameBox"), a = document.getElementById("nameArt"), sv = a && a.querySelector("svg"); return { mode: b && b.mode, cls: sv ? sv.getAttribute("class") : null,
  ask: (document.getElementById("nameAsk") || {}).textContent, why: (document.getElementById("nameWhy") || {}).textContent, ok: [...document.querySelectorAll("#nameBox .take-btns .pbtn")].map((e) => e.textContent),
  input: (() => { const i = document.getElementById("nameIn"), r = i && i.getBoundingClientRect(); return r ? r.width * r.height : -1; })() }; })()`;
const seen = (p) => p.ev('localStorage.getItem("apex3_wins_seen")')
                        .then((s) => (s ? JSON.parse(s) : null));
const same = (s, id, wins) => !!s && s.id === id && s.wins === wins;
const keyIn = (p, k) => p.ev(
    `(() => { const t = document.getElementById("nameIn"); if (t) for (const ty of ['keydown', 'keyup']) t.dispatchEvent(new KeyboardEvent(ty, { key: ${
        JSON.stringify(k)}, code: ${
        JSON.stringify(k)}, bubbles: true, cancelable: true })); })()`);
const press = async (p, i, ms = 300) => {
  const b = [];
  b[i] = 1;
  for (let k = 0; k < 17; k++) {
    b[k] = b[k] || 0;
  }
  await p.pad({id: 'Standard Gamepad', buttons: b});
  await sleep(ms);
  await p.pad({id: 'Standard Gamepad', buttons: []});
  await sleep(400);
};
/**
 * One visit: sets __wm and the seen mark, reloads and waits for the menu and
 * your standing (with wm.hold: the menu only).
 * @param {!Object} p The page handle from openGame.
 * @param {!Object} wm The stand-in's /api/ranks answer: {wins, lastWin,
 *     status, hold}.
 * @param {?Object=} sn The seen mark {id, wins}; undefined leaves it as it
 *     is, null removes it.
 * @return {!Promise<void>}
 */
async function visit(p, wm, sn) {
  await p.ev(`(() => { localStorage.setItem('__wm', ${
      JSON.stringify(JSON.stringify(wm))}); ${
      sn === undefined ? '' :
          sn === null  ? 'localStorage.removeItem("apex3_wins_seen");' :
                         'localStorage.setItem("apex3_wins_seen", ' +
              JSON.stringify(JSON.stringify(sn)) + ');'} })()`);
  await p.reload();
  await sleep(500);
  await p.waitFor(MENU, 300000);
  await p.waitFor('AX.Online.up === true', 20000);
  if (!wm.hold && !wm.status) await p.waitFor('AX.Online.mine', 20000);
  if (wm.status) await sleep(2500);
  // More than the moment's own interval (400 ms).
  await sleep(900);
}

const srv = await startServer();
let A;
let B;
try {
  A = await openGame(srv.port, {
    storage: {apex_online_v1: PLAYER},
    settings: SET,
    init: STAND_IN,
    size: [1280, 720],
  });
  await A.waitFor(MENU, 300000);
  await A.waitFor('AX.Online.up === true', 20000);

  // ---- two visits
  await visit(A, {}, null);
  ok(same(await seen(A), ME, 0) && await A.ev(SHUT),
     'a first boot with wins 0: seen { ME, 0 }, no box (' +
         JSON.stringify(await seen(A)) + ')');
  await visit(A, {wins: 1, lastWin: 0});
  await A.waitFor(BOX, 5000).catch(() => {});
  let r = await A.ev(READ);
  ok(await A.ev(BOX), 'wins 1 after seen 0: #nameBox.win open');
  ok(r.mode === 'win' && r.cls === 'champ-big champ-s1',
     'the big emblem in #nameArt: svg.champ-big.champ-s1 (' + r.cls + ')');
  ok(r.ask === 'SIEG IN KW 53' && r.why === 'NEUE STUFE: SMARAGD',
     'SIEG IN KW 53 · NEUE STUFE: SMARAGD (' + r.ask + ' · ' + r.why + ')');
  ok(r.ok.length === 1 && r.ok[0] === 'OK' && r.input <= 1,
     'one OK button, the input out of sight (' + JSON.stringify(r.ok) + ', ' +
         r.input + ')');
  if (shots) {
    fs.mkdirSync(shots, {recursive: true});
    await sleep(600);
    await A.shot(path.join(shots, 'week-moment-1280.png'));
  }
  await keyIn(A, 'Enter');
  await A.waitFor(SHUT, 3000).catch(() => {});
  ok(await A.ev(SHUT) && !(await A.ev('APEX.nameOpen')) &&
         same(await seen(A), ME, 1),
     'Enter closes it, seen { ME, 1 } (' + JSON.stringify(await seen(A)) + ')');
  await visit(A, {wins: 1, lastWin: 0});
  ok(await A.ev(SHUT) && same(await seen(A), ME, 1),
     'a reload after that: no box');

  // ---- stages
  await visit(A, {wins: 2, lastWin: 3}, {id: ME, wins: 1});
  await A.waitFor(BOX, 5000).catch(() => {});
  r = await A.ev(READ);
  ok(await A.ev(BOX) && r.ask === 'SIEG IN KW 3' &&
         r.why === 'NEUE STUFE: SAPHIR' && r.cls === 'champ-big champ-s2',
     'seen 1, wins 2: SIEG IN KW 3 · NEUE STUFE: SAPHIR, champ-s2 (' + r.ask +
         ' · ' + r.why + ' · ' + r.cls + ')');
  await keyIn(A, 'Escape');
  await A.waitFor(SHUT, 3000).catch(() => {});
  ok(await A.ev(SHUT) && same(await seen(A), ME, 2),
     'Escape closes it, seen { ME, 2 }');
  await visit(A, {wins: 4, lastWin: 5}, {id: ME, wins: 3});
  await A.waitFor(BOX, 5000).catch(() => {});
  r = await A.ev(READ);
  ok(await A.ev(BOX) && r.ask === 'SIEG IN KW 5' && r.why === '' &&
         r.cls === 'champ-big champ-s3',
     'seen 3, wins 4: no stage line (' + r.ask + ' · "' + r.why + '" · ' +
         r.cls + ')');
  await keyIn(A, 'Enter');
  await A.waitFor(SHUT, 3000).catch(() => {});

  // ---- no false moments
  await visit(A, {wins: 3, lastWin: 2}, null);
  ok(await A.ev(SHUT) && same(await seen(A), ME, 3),
     'nothing seen, wins 3: no box, seen { ME, 3 } (' +
         JSON.stringify(await seen(A)) + ')');
  await visit(A, {wins: 3, lastWin: 2}, {id: OTHER, wins: 0});
  ok(await A.ev(SHUT) && same(await seen(A), ME, 3),
     'seen for another id: no box, rewritten (' +
         JSON.stringify(await seen(A)) + ')');
  // Fewer wins than seen, or none in an answer (the server could not count
  // them and leaves them out, as for a player without any): the seen mark is
  // never lowered, so the wins back again bring no moment and no false
  // NEUE STUFE.
  await visit(A, {wins: 1, lastWin: 2}, {id: ME, wins: 2});
  ok(await A.ev(SHUT) && same(await seen(A), ME, 2),
     'seen 2, wins 1: no box, seen kept at 2 (' +
         JSON.stringify(await seen(A)) + ')');
  await visit(A, {}, {id: ME, wins: 2});
  ok(await A.ev(SHUT) && same(await seen(A), ME, 2),
     'seen 2, an answer without wins: no box, seen kept at 2 (' +
         JSON.stringify(await seen(A)) + ')');
  await visit(A, {wins: 2, lastWin: 2});
  await A.waitFor(BOX, 2500).catch(() => {});
  ok(await A.ev(SHUT) && same(await seen(A), ME, 2),
     'then wins 2 again: no box (' + JSON.stringify(await seen(A)) + ')');
  await visit(A, {status: 500}, null);
  ok(await A.ev(SHUT) && (await seen(A)) === null &&
         (await A.ev('AX.Online.mine')) === null,
     '/api/ranks answering 500: nothing written, no box');

  // ---- pad and keys: no #nameBox before the moment (held), then the pad
  await visit(A, {wins: 1, lastWin: 0, hold: true}, {id: ME, wins: 0});
  ok(!(await A.ev('!!document.getElementById("nameBox")')),
     'a named player: no #nameBox before the moment');
  await A.ev('window.__release()');
  await A.waitFor(BOX, 5000).catch(() => {});
  const row = await A.ev('APEX._ms.row');
  // Each press read on its own: Down then Up would land back on the same row
  // even if the D-pad got through.
  await press(A, 13);
  const rowDown = await A.ev('APEX._ms.row');
  await press(A, 12);
  const rowUp = await A.ev('APEX._ms.row');
  ok(await A.ev(BOX) && rowDown === row && rowUp === row,
     'the D-pad leaves MS.row as it was while the box is open (' + row +
         ' · down ' + rowDown + ' · up ' + rowUp + ')');
  await press(A, 9);
  await sleep(800);
  ok(await A.ev(BOX) &&
         await A.ev(
             'APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden") && !APEX.week'),
     'pad Start while it is open starts no ride');
  await press(A, 0);
  await A.waitFor(SHUT, 3000).catch(() => {});
  ok(await A.ev(SHUT) && !(await A.ev('APEX.nameOpen')) &&
         same(await seen(A), ME, 1),
     'pad A closes it; APEX.nameOpen false');
  await visit(A, {wins: 1, lastWin: 0}, {id: ME, wins: 0});
  await A.waitFor(BOX, 5000).catch(() => {});
  ok(await A.ev(BOX), 'seeded again: the box');
  await press(A, 1);
  await A.waitFor(SHUT, 3000).catch(() => {});
  ok(await A.ev(SHUT) && !(await A.ev('APEX.nameOpen')),
     'pad B closes it; APEX.nameOpen false');

  // ---- deferred: the loading screen, the lobby
  await visit(A, {wins: 1, lastWin: 0, hold: true}, {id: ME, wins: 0});
  await A.ev('document.getElementById("loading").classList.remove("hidden")');
  await A.ev('window.__release()');
  await A.waitFor('AX.Online.mine', 5000);
  await sleep(1200);
  ok(await A.ev(SHUT) && same(await seen(A), ME, 0),
     'the loading screen up when your standing arrives: no box, no write');
  await A.ev('document.getElementById("loading").classList.add("hidden")');
  await A.waitFor(BOX, 3000).catch(() => {});
  ok(await A.ev(BOX) && same(await seen(A), ME, 1),
     'the loading screen gone: the box');
  await keyIn(A, 'Enter');
  await A.waitFor(SHUT, 3000).catch(() => {});
  await visit(A, {wins: 1, lastWin: 0, hold: true}, {id: ME, wins: 0});
  await A.ev('APEX._ui.goScr("lobby")');
  await A.ev('window.__release()');
  await A.waitFor('AX.Online.mine', 5000);
  await sleep(1200);
  ok(await A.ev(SHUT) && same(await seen(A), ME, 0),
     'the lobby screen when your standing arrives: no box, no write');
  await A.ev('APEX._ui.goScr("main")');
  await A.waitFor(BOX, 3000).catch(() => {});
  ok(await A.ev(BOX) && same(await seen(A), ME, 1), 'the lobby left: the box');
  await keyIn(A, 'Enter');
  await A.waitFor(SHUT, 3000).catch(() => {});
  const ea = A.errors();
  ok(!ea.length, 'no page error (' + ea.slice(0, 3).join(' | ') + ')');

  // ---- a new player, in English, at 640x360
  B = await openGame(srv.port, {
    settings: Object.assign({}, SET, {lang: 'en'}),
    init: STAND_IN,
    size: [640, 360],
  });
  await B.waitFor(MENU, 300000);
  await B.waitFor('AX.Online.up === true', 20000);
  await B
      .waitFor(
          'document.getElementById("nameBox") && !document.getElementById("nameBox").classList.contains("hidden") && document.getElementById("nameBox").mode === "name"',
          10000)
      .catch(() => {});
  await B.ev('document.getElementById("nameIn").value = "Neu"');
  await keyIn(B, 'Enter');
  await B
      .waitFor(
          'AX.Online.me && AX.Online.me.id === ' + JSON.stringify(NEW), 5000)
      .catch(() => {});
  await sleep(300);
  ok(same(await seen(B), NEW, 0),
     'a new player\'s name: seen { NEW, 0 } (' + JSON.stringify(await seen(B)) +
         ')');
  await visit(B, {wins: 1, lastWin: 0});
  await B.waitFor(BOX, 5000).catch(() => {});
  r = await B.ev(READ);
  ok(await B.ev(BOX) && r.ask === 'WIN IN WEEK 53' &&
         r.why === 'NEW STAGE: EMERALD',
     'a reload with wins 1: the box, WIN IN WEEK 53 · NEW STAGE: EMERALD (' +
         r.ask + ' · ' + r.why + ')');
  const fit = await B.ev(
      '(() => { const W = innerWidth, H = innerHeight, els = [...document.querySelectorAll("#nameBox .ov > *")].filter((e) => getComputedStyle(e).display !== "none" && e.id !== "nameIn"); return els.map((e) => { const q = e.getBoundingClientRect(); return { id: e.id || e.className, l: q.left, t: q.top, r: q.right, b: q.bottom, in: q.left >= 0 && q.top >= 0 && q.right <= W && q.bottom <= H }; }); })()');
  ok(fit.length >= 5 && fit.every((q) => q.in),
     '640x360: the box fully on screen (' +
         fit.map(
                (q) => q.id + ':' + Math.round(q.t) + '-' + Math.round(q.b) +
                    (q.in ? '' : '!'))
             .join(' ') +
         ')');
  const art = await B.ev(
      '(() => { const q = document.querySelector("#nameArt svg").getBoundingClientRect(); return [q.width, q.height]; })()');
  ok(art[0] >= 48 && art[1] >= 48,
     '640x360: the emblem drawn big (' + art.join('x') + ')');
  await B.ev('document.querySelector("#nameBox .take-btns .pbtn").click()');
  await B.waitFor(SHUT, 3000).catch(() => {});
  ok(await B.ev(SHUT) && !(await B.ev('APEX.nameOpen')),
     'a click on OK closes it');
  const eb = B.errors();
  ok(!eb.length, 'no page error (' + eb.slice(0, 3).join(' | ') + ')');
} catch (e) {
  ok(false, 'ran through: ' + (e && e.stack || e));
} finally {
  if (A) await A.close();
  if (B) await B.close();
  srv.stop();
}
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
