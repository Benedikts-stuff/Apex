/**
 * @fileoverview UI check: FAHREN shows the chosen mode at once.
 *
 * Runs the real game in headless Chrome (tools/ui/lib.mjs; needs python3 and
 * Chrome, CHROME=<path> otherwise the usual place).
 *
 * ZEITFAHREN: under the mode bar a small read-only leaderboard of the track
 * (all bikes: place, name, bike, time; your own place at the end when it is
 * not among the places that fit; offline your own bests from this browser).
 * It is not a focus row (Down from the mode row is START); a click on it opens
 * the big page, so does Enter on the mode row and a click on ZEITFAHREN while
 * it is chosen (from another mode the first click chooses it); it redraws for
 * another track.
 *
 * RENNEN: the race settings as GARAGE's panel (.as-panel: RUNDEN, GEGNER,
 * KI-STÄRKE; no RUNDEN on an open road). Up / Down walk its rows, Left / Right
 * and a click change them, Enter on the mode row moves into it, and START
 * starts with its values. Right from ZEITFAHREN is WOCHE, its list under the
 * bar (tools/ui/week_menu.check.mjs); RENNEN is one further.
 *
 * MULTIPLAYER: nothing under the bar.
 *
 * At 640x360, 1280x720 and 1920x1080 the preview and the panel stay inside
 * the right column, clear of START, the corner and the left column.
 *
 * Usage:
 *     node tools/ui/fahren_preview.check.mjs
 *     SHOTS=dir node tools/ui/fahren_preview.check.mjs
 * With SHOTS=dir it writes task-13-fahren-{tt,race}-{640,1280,1920}.png there.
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

const srv = await startServer();
let page;
try {
  // A best time of your own on waldring with the corsa, for the offline board.
  page = await openGame(srv.port, {
    settings: {
      track: 'waldring',
      bike: 'corsa',
      pick: 'tt',
      lang: 'de',
      sky: 'violet',
    },
    storage: {apex2_best_waldring_corsa: {t: 82.1}},
    size: [1280, 720],
  });
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  const manual = async (on) => {
    await page.ev(
        on ?
            'APEX._manual = true; APEX._noRender = true' :
            'APEX._manual = false; APEX._noRender = false; APEX._r.frame(performance.now())');
    if (on) {
      await sleep(300);
      await page.ev('APEX._r.resetClock()');
    }
  };
  await manual(true);
  const S = (k) => page.ev('APEX._settings.' + k);
  const row = () => page.ev('APEX._ms.row');
  const scr = () => page.ev('APEX._ms.scr');
  // What a failed key press needs to explain itself.
  const why = () => page.ev(
      'JSON.stringify({ row: APEX._ms.row, scr: APEX._ms.scr, tab: APEX._ms.tab, pick: APEX._settings.pick, track: APEX._settings.track, state: APEX.state, ready: APEX._ready, loading: !document.getElementById("loading").classList.contains("hidden"), nameOpen: !!APEX.nameOpen, linkLobby: !!APEX.linkLobby })');
  const foot = () => page.ev(
      'document.getElementById("mFoot").dataset.hint + "|" + document.getElementById("mFoot").textContent');
  const prev = () => page.ev(
      '(() => { const b = document.querySelector("#mRight .fb-prev"); return b ? b.textContent : null; })()');
  const prevRows = () => page.ev(
      '[...document.querySelectorAll("#mRight .fb-prev tbody tr")].map((r) => r.className + "|" + r.textContent)');
  const panelRows = () => page.ev(
      '[...document.querySelectorAll("#mRight .as-panel [data-row]")].map((e) => e.dataset.row).join()');
  const shot = async (name) => {
    if (!shots) return;
    fs.mkdirSync(shots, {recursive: true});
    await manual(false);
    await sleep(2500);
    await page.shot(path.join(shots, name));
    await manual(true);
  };
  const size = async (w, h) => {
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: w, height: h, deviceScaleFactor: 1, mobile: false});
    await sleep(500);
    await page.ev('APEX._ui.renderMain()');
  };
  // The box (preview or panel) inside the right column, off START, the
  // corner and the left column; every place drawn whole.
  const clear = (sel) => page.ev(
      `(() => { const R = (q) => { const e = document.querySelector(q); return e && e.getBoundingClientRect(); }, b = R(${
          JSON.stringify(
              sel)}), c = R('#mRight'), l = R('#mLeft'), s = R('#mMain .act-start'), k = R('#mMain .mm-corner');
    if (!b) return 'missing'; const hit = (x, y) => x && b.left < y.right - 0.5 && b.right > y.left + 0.5 && b.top < y.bottom - 0.5 && b.bottom > y.top + 0.5;
    const bad = []; if (b.left < c.left - 0.5 || b.right > c.right + 0.5 || b.bottom > c.bottom + 0.5 || b.top < c.top - 0.5) bad.push('outside the column');
    if (hit(true, s)) bad.push('over START'); if (k && hit(true, k)) bad.push('over the corner'); if (hit(true, l)) bad.push('over the left column');
    const box = document.querySelector(${
          JSON.stringify(
              sel)}); const cut = [...box.querySelectorAll('tr')].filter((r) => r.getBoundingClientRect().bottom > b.bottom + 0.5);
    if (cut.length) bad.push(cut.length + ' places cut'); if (box.scrollHeight > box.clientHeight + 1 && box.matches('.fb-prev')) bad.push('clipped');
    return bad.join(', ') || 'ok'; })()`);

  // ---- ZEITFAHREN, offline (nothing answers: the local board).
  ok(await S('pick') === 'tt' && await scr() === 'main',
     'the menu opens on FAHREN with ZEITFAHREN chosen');
  await page.waitFor(
      'document.querySelector("#mRight .fb-prev") && /OFFLINE/.test(document.querySelector("#mRight .fb-prev").textContent)',
      20000);
  const off = await prev();
  ok(/OFFLINE/.test(off) && /Corsa|CORSA/i.test(off) && /1:22\.1/.test(off),
     'offline: the local board with your best on the corsa, 1:22.1 (' + off +
         ')');
  ok(await page.ev('document.querySelectorAll("#mRight .as-panel").length') ===
             0 &&
         await page.ev(
             'document.querySelectorAll("#mRight .fb-prev [data-row]").length') ===
             0,
     'no panel, no row inside the preview');

  // ---- A stubbed board: 24 riders, you 20th (a track not asked yet: the
  // stub answers for it). The boards fetched at boot, offline, are marked
  // stale (t = 0).
  await page.ev(
      `AX.Online.up = true; AX.Online.check = async () => true; AX.Online.hasName = () => true; AX.Online.me = { id: 'me', name: 'DUDE' };
    AX.Online.board = async (track, bike) => ({ track, bike, riders: 24, me: { place: 20, of: 24, time: 100.5, runId: 'me' },
      rows: Array.from({ length: 24 }, (_, i) => ({ place: i + 1, runId: 'r' + i, name: i === 19 ? 'DUDE' : 'R' + (i + 1) + '-' + track, me: i === 19, bike: ['corsa', 'strada', 'duetto'][i % 3], weather: 'dry', level: 'pro', device: 'keys', time: 70 + i * 1.5 })) });
    for (const k in APEX._board) APEX._board[k].t = 0`);
  // The boot's own late work (welcomeName 700 ms after the menu is ready, the
  // first check of the server) has to be over before keys are pressed: a key
  // is handled at once or, under a loading screen or the name box, dropped.
  // Wait for the menu to be settled; say why when it is not.
  try {
    await page.waitFor(
        'APEX._ready && !APEX.nameOpen && document.getElementById("loading").classList.contains("hidden") && APEX._ms.scr === "main" && APEX._ms.row === "start"',
        30000);
  } catch (e) {
    ok(false, 'the menu settled before the keys (' + await why() + ')');
  }
  await sleep(1500);
  await page.key('ArrowUp');
  await page.key('ArrowUp');
  await page.key('ArrowUp');
  ok(await row() === 'track', 'the track row by keys (' + await why() + ')');
  await page.key('ArrowRight');
  await sleep(300);
  const t1 = await S('track');
  await page.waitFor(
      `/R1-${t1}/.test(document.querySelector("#mRight .fb-prev").textContent)`,
      20000);
  const rows = await prevRows();
  ok(rows.length >= 3 && rows.length < 24,
     'the board of ' + t1 + ': some of its places, not all (' + rows.length +
         ')');
  ok(/^ ?p1\|1R1-/.test(rows[0]) && rows[0].includes('1:10.0'),
     'first place first, its time 1:10.0 (' + rows[0] + ')');
  ok(rows[rows.length - 2].startsWith('gap') &&
         rows[rows.length - 1].startsWith('me') &&
         /^me\|20DUDE/.test(rows[rows.length - 1]),
     'your place 20 pinned at the end after a gap (' +
         rows.slice(-2).join(' / ') + ')');
  ok(/24 Fahrer/.test(await prev()) && /BESTENLISTE/.test(await prev()),
     'the head: BESTENLISTE and 24 Fahrer');
  const hasDev = await page.ev(
      '/Pro|PRO|keys|Tastatur/i.test(document.querySelector("#mRight .fb-prev").textContent)');
  ok(!hasDev, 'no assist / device / gap columns');
  await page.key('ArrowRight');
  await sleep(300);
  const t2 = await S('track');
  await page.waitFor(
      `/R1-${t2}/.test(document.querySelector("#mRight .fb-prev").textContent)`,
      20000);
  ok(t2 !== t1 && !(await prev()).includes('R1-' + t1),
     'another track redraws the board (' + t1 + ' > ' + t2 + ') ' +
         await why());
  await page.ev('APEX._settings.track = "waldring"; APEX._ui.renderMain()');

  // Not a focus row; a click and Enter open the big page.
  await page.ev('APEX._ms.row = "mode"; APEX._ui.renderMain()');
  await page.key('ArrowDown');
  ok(await row() === 'start',
     'Down from the mode row: START, not the board (' + await row() + ')');
  await page.key('ArrowUp');
  ok(await row() === 'mode', 'Up from START: the mode row');
  await page.ev('document.querySelector("#mRight .fb-prev").click()');
  ok(await scr() === 'tt',
     'a click on the board opens the big ZEITFAHREN page');
  await page.key('Escape');
  ok(await scr() === 'main', 'Escape: back on FAHREN');
  await page.ev('APEX._ms.row = "mode"; APEX._ui.renderMain()');
  await page.key('Enter');
  ok(await scr() === 'tt', 'Enter on the mode row: the big page');
  await page.key('Escape');
  // The mouse itself on the mode bar: ZEITFAHREN and WOCHE, when chosen, open
  // their page, as Enter does; another mode is chosen first.
  const press = async (pick) => {
    const at = await page.ev(
        '(() => { const r = document.querySelector("#mRight [data-pick=' +
        pick +
        ']").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()');
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await page.cdp(
          'Input.dispatchMouseEvent',
          {type, x: at.x, y: at.y, button: 'left', clickCount: 1});
    }
    await sleep(200);
    return await scr() + ' ' + await S('pick');
  };
  const seen = [];
  for (const pick of ['tt', 'race', 'race', 'tt', 'tt', 'week', 'week']) {
    const r = await press(pick);
    seen.push(r);
    if (!r.startsWith('main')) await page.key('Escape');
  }
  ok(seen.join() ===
         'tt tt,main race,main race,main tt,tt tt,main week,week week',
     'mouse clicks on the mode bar: ZEITFAHREN chosen opens its page, so does WOCHE; RENNEN and a first click only choose (' +
         seen.join() + ')');
  await page.ev('APEX._settings.pick = "tt"; APEX._ui.goScr("main")');

  // ---- Every size: the preview in its column.
  for (const [w, h] of [[640, 360], [1280, 720], [1920, 1080]]) {
    await size(w, h);
    const c = await clear('#mRight .fb-prev');
    const n = (await prevRows()).length;
    ok(c === 'ok',
       w + 'x' + h +
           ': the board inside its column, off START, the corner and the left column, no place cut (' +
           c + ', ' + n + ' places)');
    ok(/^me\|/.test((await prevRows()).slice(-1)[0] || ''),
       w + 'x' + h + ': your place still pinned at the end');
    await shot('task-13-fahren-tt-' + w + '.png');
  }
  await size(1280, 720);

  // ---- WOCHE (tools/ui/week_menu.check.mjs), then RENNEN.
  await page.ev('APEX._ms.row = "mode"; APEX._ui.renderMain()');
  await page.key('ArrowRight');
  ok(await S('pick') === 'week' && await scr() === 'main' &&
         await prev() !== null && /WOCHENLISTE/.test(await prev()),
     'Right on the mode row: WOCHE chosen, its list under the bar, no page');
  await page.key('ArrowRight');
  ok(await S('pick') === 'race' && await scr() === 'main',
     'Right again: RENNEN chosen, no page');
  ok(await prev() === null &&
         await page.ev(
             'document.querySelectorAll("#mRight .as-panel").length') === 1,
     'the preview gone, one panel instead');
  ok(await page.ev(
         'document.querySelector("#mRight .as-panel .as-title").textContent') ===
         'RENNEN',
     'its title: RENNEN');
  ok(await panelRows() === 'laps,opp,diff',
     'rows in order RUNDEN, GEGNER, KI-STÄRKE (' + await panelRows() + ')');
  ok(await page.ev(
         '[...document.querySelectorAll("#mRight .as-panel .lab")].map((e) => e.textContent).join()') ===
         'RUNDEN,GEGNER,KI-STÄRKE',
     'with their labels');
  ok(await page.ev(
         'AX.MenuNav.rows("fahren", { race: true, laps: true }).join()') ===
             'track,weather,mode,laps,opp,diff,start,corner' &&
         await page.ev(
             '[...document.querySelectorAll("#mMain [data-row]")].map((e) => e.dataset.row).join()') ===
             'track,weather,mode,laps,opp,diff,start,corner',
     'the DOM rows are MenuNav.rows');
  const even = () => page.ev(
      `(() => { const W = (e) => e.getBoundingClientRect().width, p = document.querySelector('#mRight .as-panel'), bars = [...p.querySelectorAll('.seg')], w = bars.map(W);
    const f = bars.map((b) => [...b.querySelectorAll('[data-ov]')].map(W)); return { n: bars.length, w, f, same: Math.max(...w) - Math.min(...w) <= 1, fields: f.every((x) => Math.max(...x) - Math.min(...x) <= 1) }; })()`);
  const ev = await even();
  ok(ev.n === 3 && ev.same && ev.fields,
     'all bars one width and the fields of a bar one width (' +
         ev.w.map((x) => Math.round(x)) + ')');
  await page.key('ArrowDown');
  ok(await row() === 'laps',
     'Down from the mode row: RUNDEN (' + await row() + ')');
  ok(await page.ev(
         'document.querySelector("#mRight .as-panel [data-row=laps]").classList.contains("focus")'),
     'the row has the focus style');
  await page.key('ArrowDown');
  const o0 = await S('opp');
  await page.key('ArrowRight');
  const o1 = await S('opp');
  const lit = await page.ev(
      'document.querySelector("#mRight .as-panel [data-row=opp] .seg .on").textContent');
  ok(o1 !== o0 && lit === String(o1),
     'Right on GEGNER: ' + o0 + ' > ' + o1 + ', the lit field ' + lit);
  await page.key('ArrowLeft');
  ok(await S('opp') === o0, 'Left turns it back');
  await page.key('ArrowDown');
  await page.ev(
      'document.querySelector("#mRight .as-panel [data-row=diff] [data-ov=\\"3\\"]").click()');
  ok(await S('diff') === 3 &&
         await page.ev(
             'document.querySelector("#mRight .as-panel [data-row=diff] .seg .on").textContent') ===
             'PROFI',
     'a click on a KI-STÄRKE field sets it (PROFI)');
  await page.ev(
      'document.querySelector("#mRight .as-panel [data-row=laps] [data-ov=\\"3\\"]").click()');
  ok(await S('laps') === 5, 'a click on a RUNDEN field sets it (5)');
  const fAid = await foot();
  // GARAGE: an aids row.
  await page.key('KeyQ');
  await page.key('ArrowDown');
  await page.key('ArrowUp');
  const fGar = await foot();
  await page.key('KeyE');
  ok(fAid === fGar && fAid.length > 0,
     'the footer on a race row is the one on a GARAGE aids row (' + fAid + ')');
  // Enter on the mode row: into the panel.
  await page.ev('APEX._ms.row = "mode"; APEX._ui.renderMain()');
  await page.key('Enter');
  ok(await scr() === 'main' && await row() === 'laps',
     'Enter on the mode row with RENNEN: the focus on RUNDEN, no page (' +
         await scr() + ' / ' + await row() + ')');
  // The sizes.
  for (const [w, h] of [[640, 360], [1280, 720], [1920, 1080]]) {
    await size(w, h);
    const c = await clear('#mRight .as-panel');
    const e2 = await even();
    ok(c === 'ok' || /^$/.test(c),
       w + 'x' + h +
           ': the panel inside its column, off START, the corner and the left column (' +
           c + ')');
    ok(e2.same && e2.fields, w + 'x' + h + ': bars and fields even');
    await shot('task-13-fahren-race-' + w + '.png');
  }
  await size(1280, 720);
  // An open road: no RUNDEN; the row that vanished falls back to START.
  await page.ev(
      'APEX._ms.row = "laps"; APEX._settings.track = "pass"; APEX._ui.renderMain()');
  ok(await panelRows() === 'opp,diff' && await row() === 'start',
     'an open road: no RUNDEN row, the vanished row falls back to START (' +
         await panelRows() + ' / ' + await row() + ')');
  await page.ev(
      'APEX._settings.track = "waldring"; APEX._ms.row = "mode"; APEX._ui.renderMain()');

  // ---- MULTIPLAYER: nothing under the bar.
  await page.key('ArrowRight');
  ok(await S('pick') === 'friends' &&
         await page.ev('document.getElementById("mRight").children.length') ===
             1,
     'MULTIPLAYER: nothing under the bar');
  await page.key('ArrowLeft');
  await page.key('ArrowLeft');
  await page.key('ArrowLeft');
  ok(await S('pick') === 'tt' && await prev() !== null,
     'Left three times (RENNEN, WOCHE): ZEITFAHREN and its board again');

  // ---- START starts the race with the values.
  await page.key('ArrowRight');
  await page.key('ArrowRight');
  await page.ev(
      'APEX._settings.laps = 2; APEX._settings.opp = 7; APEX._settings.diff = 1; APEX._ms.row = "start"; APEX._ui.renderMain()');
  await page.key('Enter');
  ok(await S('mode') === 'race' && await S('laps') === 2 &&
         await S('opp') === 7 && await S('diff') === 1,
     'START with RENNEN: mode race, 2 laps, 7 opponents, MITTEL');
  const errs = page.errors().filter(
      (e) => !/Failed to load resource|favicon|404|offline/i.test(e));
  ok(!errs.length,
     'no console errors (' + errs.join(' | ').slice(0, 200) + ')');
} catch (e) {
  console.log('FAIL ' + e.message);
  bad++;
} finally {
  if (page) await page.close();
  srv.stop();
}
console.log(bad ? bad + ' FAILED' : 'all ok');
process.exit(bad ? 1 : 0);
