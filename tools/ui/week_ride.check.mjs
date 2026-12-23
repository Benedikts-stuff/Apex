/**
 * @fileoverview Checks riding the week (WOCHE): START rides the week's track,
 * bike and weather as a time trial, your own settings come back after it, and
 * the times go to the server with the week's index (Task 8 of
 * the weekly challenge plan).
 *
 * Runs the real game in headless Chrome (sound off). The page's clock starts at
 * Saturday 19.12.2026 13:00 UTC (KW 51) whatever day the check runs
 * (localStorage __at; __shift and window.__dt move it).
 *
 * The server is a stand-in inside the page:
 * - /api/challenge answers the week of window.__setWeek(index, into), its
 *   clock 'into' ms past the week's start (13 h unless said); it can be held
 *   from the page's load on (localStorage __holdWk, let go by window.__relWk);
 * - /api/player makes a new player; held the same way (localStorage __holdPl,
 *   window.__relPl);
 * - /api/run keeps each body (window.__bodies) and answers window.__run;
 * - /api/ranks gives your standing as window.__ranks says it;
 * - /api/board an empty board; /api/config answers; anything else under /api/
 *   fails as a network error;
 * - tracks/kesselberg.world.js answers 404 while window.__noWorld is set.
 * Your own: the Pass, the Strada, golden hour (WOCHE chosen); a player with a
 * name.
 *
 * Checks (UI text in German):
 * - START in WOCHE (KW 51: Capo Vento, the Saetta, clear) by Enter: G.week
 *   KW 51 (index 0: week 0, no test week), S the week's; the ride (its
 *   chain with the week, weekTag 0); a save() in it (C, the camera) leaves
 *   your own in apex3_settings; a reload in it gives S your own. START by
 *   the pad's Start: the ride; toMenu: S your own, G.week null, the pick
 *   still WOCHE, the Saetta on the stand, the week asked again.
 * - A failed world load (KW 1, the Kesselberg's world file 404): START (a
 *   click) gives 'Streckendaten fehlen', the menu, G.week null, your own in S
 *   and stored; a second START the same; ZEITFAHREN then rides the Pass,
 *   weekTag null; the file back: START rides the Kesselberg, the Duetto, clear,
 *   and toMenu gives your own back.
 * - START after the end (the server's clock past KW 51's end): G.week the next
 *   week (KW 52, Mesa Roja, the TERRA, golden hour); dropped at once (toMenu
 *   while it loads): your own back.
 * - An open road's week (index 7, KW 5): the body has week 7; the results' line
 *   after the moment (.res-up) and before NEUE BESTZEIT: place 1 of 4
 *   PLATZ 1 DER WOCHE in bold, place 3 of 9 WOCHE · Platz 3 von 9, late
 *   NEUE WOCHE · DIESE ZEIT ZÄHLT NUR IN DER BESTENLISTE, off and error
 *   WOCHENLISTE GERADE NICHT VERFÜGBAR, combo and copy nothing; the kicker
 *   WOCHE · KW 5; a counted, better week asks the week again.
 * - A plain ZEITFAHREN run: no week in the body, no week line, the kicker
 *   ZEITFAHREN.
 * - Laps (G.chain.week 0, through chainPump): a lap that is no best but the
 *   week's better place: a purple PLATZ 1 DER WOCHE, the body week 0; a kept,
 *   better lap with a better week: only the week's toast (WOCHE · Platz 2 von
 *   5, no BESTENLISTE · Platz), the tier's toast 2.2 s or more later; two late
 *   laps: one warn toast.
 * - START waits: online, the week's first answer held, the clock two days
 *   ahead (the browser alone: KW 52): START reads LADE …, nothing rides; the
 *   answer let go within 3 s: the server's KW 51. Held and never let go: after
 *   3 s the browser's own week.
 * - Nameless and online (WOCHE needs a name): START opens the name box (its
 *   hint the usual one: Esc: abbrechen); a name starts the ride (its laps
 *   count: a chain); START again nameless, Escape: the box closes and nothing
 *   rides - the menu on WOCHE as before START, S and apex3_settings your own,
 *   G.week null. A late answer (/api/player held): Enter, Esc, then the name
 *   saved - the name is yours, nothing rides; Enter, Esc, START again, the
 *   first name saved - the second box stays open, nothing rides. The online
 *   check not answered yet (AX.Online.up null) when the week's 3 s are over:
 *   the name box, not the ride.
 * - No secret in any request or log, no exception in the page.
 *
 * Usage (exit 1 if a check fails):
 *     node tools/ui/week_ride.check.mjs < /dev/null
 * SHOTS=dir writes week-ride-results.png (the results with PLATZ 1 DER WOCHE).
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
const ME = '0b5a4c1e-1111-4222-8333-944455556666';
const SECRET = 'c0ffee12'.repeat(6);
const NAME = 'Tester';
const NEW = '5e1f0a2b-3333-4444-8555-966677778888';
const NEW_SECRET = 'abad1dea'.repeat(6);
const AT = Date.parse('2026-12-19T13:00:00Z');
const DAY = 86400000;
const INIT = `(() => {
  const real = Date.now.bind(Date), r0 = real(), at = +localStorage.getItem('__at') || 0, sh = +localStorage.getItem('__shift') || 0;
  Date.now = () => (at ? at + real() - r0 : real()) + sh + (window.__dt || 0);
  try { sessionStorage.setItem('apex_name_asked', '1'); } catch (e) { /* (no welcome box: START opens the name box itself) */ }
  const rf = window.fetch.bind(window); window.__asked = []; window.__urls = []; window.__bodies = []; window.__run = null; window.__week = null; window.__noWorld = false;
  window.__ranks = { badge: 'intermediate', tiers: {}, bests: {} };
  const res = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } }), json = (o, st) => Promise.resolve(res(o, st));
  window.__setWeek = (index, into) => { const w = AX.Challenge.at(index); window.__week = { srv: w.start + (into == null ? 13 * 3600e3 : into), set: Date.now(), body: { available: true, week: w, rows: [], me: null, of: 0, prev: null } }; };
  window.fetch = (u, o) => {
    const s = String(u && u.url || u);
    if (window.__noWorld && s.includes('tracks/kesselberg.world.js')) return Promise.resolve(new Response('', { status: 404 }));
    if (!s.includes('/api/')) return rf(u, o);
    window.__urls.push(s);
    if (s.includes('/api/config')) return json({ physics: window.AX && AX.PHYSICS });
    if (s.includes('/api/challenge')) {
      window.__asked.push(s); if (!window.__week) window.__setWeek(0);
      const w = window.__week, answer = () => res(Object.assign({}, w.body, { now: w.srv + (Date.now() - w.set) }));
      if (localStorage.getItem('__holdWk')) return new Promise((r) => { window.__relWk = () => { window.__relWk = null; r(answer()); }; });
      return Promise.resolve(answer());
    }
    if (s.includes('/api/player')) { const b = JSON.parse(o.body), answer = () => res({ id: ${
    JSON.stringify(
        NEW)}, secret: ${JSON.stringify(NEW_SECRET)}, name: b.name });
      if (localStorage.getItem('__holdPl')) return new Promise((r) => { window.__relPl = () => { window.__relPl = null; r(answer()); }; });
      return json({ id: ${JSON.stringify(NEW)}, secret: ${
    JSON.stringify(NEW_SECRET)}, name: b.name }); }
    if (s.includes('/api/run')) { window.__bodies.push(JSON.parse(o.body)); return window.__run ? json(window.__run) : json({ error: 'no answer set' }, 500); }
    if (s.includes('/api/ranks')) { const ids = (new URL(s, location.href).searchParams.get('ids') || '').split(','), players = {};
      for (const id of ids) if (AX.Online.me && id === AX.Online.me.id) players[id] = Object.assign({ name: AX.Online.me.name }, JSON.parse(JSON.stringify(window.__ranks)));
      return json({ players }); }
    if (s.includes('/api/board')) { const q = new URL(s, location.href).searchParams; return json({ track: q.get('track'), bike: q.get('bike'), riders: 0, me: null, rows: [] }); }
    return Promise.reject(new TypeError('Failed to fetch'));
  };
})();`;
// A tape as the session would hand it over (only its shape matters: the
// stand-in does not ride it).
const TAPE =
    `({ n: 24, inp: new Array(144).fill(0), fl: new Array(24).fill(0), st: new Array(120).fill(0), ev: [], snap: { x: 0 }, level: 'pro', elec0: { tc: 1, abs: 1, wc: 1, eb: 1 } })`;
const GEN = {
  id: 'Standard Gamepad',
  mapping: 'standard',
  buttons: [],
};
const held = (base, ...idx) => Object.assign({}, base, {
  buttons: Array.from(
      {length: Math.max(...idx) + 1}, (_, i) => (idx.includes(i) ? 1 : 0)),
});
const ready = (pg) => pg.waitFor(
    'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
    180000);
const RIDING =
    '(APEX.state === "race" || APEX.state === "countdown") && document.getElementById("loading").classList.contains("hidden")';
// 'riding' once the ride has begun (its countdown, or a circuit's flying
// start) within ms; else what the page shows. The long default: a real road's
// world takes minutes to build in software rendering.
const ride = async (pg, ms = 300000) => {
  try {
    await pg.waitFor(RIDING, ms);
    return 'riding';
  } catch (e) {
    return pg.ev(
        'JSON.stringify({ state: APEX.state, loading: document.getElementById("loadText").textContent, track: APEX._settings.track, world: AX.Assets.worldReady(APEX._settings.track) })');
  }
};

const srv = await startServer();
let page;
const urls = [];
const logs = [];
const errs = [];
try {
  page = await openGame(srv.port, {
    // Your own track: the Pass, not the week's (a new rider starts on Capo
    // Vento, which is KW 51's track).
    settings: {lang: 'de', pick: 'week', track: 'pass', bike: 'strada'},
    storage: {
      apex_online_v1: {id: ME, secret: SECRET, name: NAME},
      __at: String(AT),
    },
    init: INIT,
  });
  await ready(page);
  // Your own, stored as the game stores them (lib.mjs puts back only lang,
  // pick and vol at each load: a reload reads what the game saved).
  await page.ev(
      '(() => { const o = JSON.parse(localStorage.getItem("apex3_settings") || "{}"); Object.assign(o, { track: "pass", bike: "strada", sky: "violet" }); localStorage.setItem("apex3_settings", JSON.stringify(o)); })()');
  await page.waitFor(
      'AX.Online.up === true && APEX._week.j && !APEX._week.loading', 30000);
  const S = (k) => page.ev('APEX._settings.' + k);
  const mine = () => page.ev(
      '(() => { const S = APEX._settings, o = JSON.parse(localStorage.getItem("apex3_settings") || "{}"); return [S.track, S.bike, S.sky, o.track, o.bike, o.sky].join(); })()');
  const OWN = 'pass,strada,violet,pass,strada,violet';
  const cur = () => page.ev(
      '[APEX._settings.track, APEX._settings.bike, APEX._settings.sky].join()');
  const week = () => page.ev(
      'APEX.week ? JSON.stringify({ index: APEX.week.index, kw: APEX.week.kw, test: APEX.week.test, combo: APEX.week.combo }) : null');
  const tag = () => page.ev('APEX._ui.weekTag()');
  const started = () => page.ev(
      '!document.getElementById("loading").classList.contains("hidden") || APEX.state !== "menu"');
  const toMenu = async () => {
    await page.ev('APEX._ui.toMenu()');
    await page.waitFor(
        'APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
        30000);
  };
  const enterStart = () => page.ev(
      '(() => { APEX._ui.goScr("main"); APEX._ms.row = "start"; APEX._ui.renderMain(); for (const t of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(t, { code: "Enter", key: "Enter", bubbles: true, cancelable: true })); })()');
  const clickStart = () => page.ev(
      '(() => { APEX._ui.goScr("main"); document.querySelector("#mMain [data-start]").click(); })()');
  const startLabel = () => page.ev(
      '(document.querySelector("#mMain .act-start") || {}).textContent');
  const setWeek = async (index, into = 'undefined') => {
    await page.waitFor('!APEX._week.loading', 10000);
    await page.ev(`(() => { window.__setWeek(${index}, ${
        into}); APEX._week.t = 0; APEX._ui.renderMain(); })()`);
    await page.waitFor(
        `!APEX._week.loading && APEX._week.j && APEX._week.j.week.index === ${
            index}`,
        10000);
    await sleep(100);
  };
  const collect = async () => {
    urls.push(...page.requests(), ...(await page.ev('window.__urls || []')));
    logs.push(...page.logs());
    errs.push(...page.errors());
  };
  // The toasts from now on, each change as { t (ms), text, cls }.
  const watchToasts = () => page.ev(
      `(() => { window.__toasts = []; const e = document.getElementById('toast'), t0 = performance.now(); if (window.__mo) window.__mo.disconnect();
    window.__mo = new MutationObserver(() => { const L = window.__toasts, s = { t: Math.round(performance.now() - t0), text: e.textContent, cls: e.className }, p = L[L.length - 1]; if (!p || p.text !== s.text || p.cls !== s.cls) L.push(s); });
    window.__mo.observe(e, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] }); })()`);
  const toasts = () =>
      page.ev('window.__toasts.filter((s) => s.cls.includes("show"))');

  ok(await S('pick') === 'week' && await mine() === OWN &&
         await page.ev('APEX._week.j.week.index') === 0,
     'it opens on WOCHE with your Pass, Strada and golden hour, the server on KW 51 (' +
         await mine() + ')');

  // ---- START in WOCHE (KW 51): the week's combination, your own kept.
  await enterStart();
  const w51 = await week();
  ok(w51 === JSON.stringify({
    index: 0,
    kw: 51,
    test: false,
    combo: {track: 'capovento', bike: 'saetta', sky: 'blue'},
  }),
     'Enter on START: G.week is KW 51, index 0, not a test week, Capo Vento / Saetta / clear (' +
         w51 + ')');
  ok(await cur() === 'capovento,saetta,blue' && await started(),
     '... S holds the week\'s combination, and the ride starts (' +
         await cur() + ')');
  ok(await page.ev(
         '(() => { const o = JSON.parse(localStorage.getItem("apex3_settings")); return [o.track, o.bike, o.sky, o.pick, o.mode].join(); })()') ===
         'pass,strada,violet,week,tt',
     '... stored: still your own, the pick WOCHE, the mode tt');
  ok(await ride(page) === 'riding', 'the ride of KW 51 begins');
  ok(await tag() === 0 &&
         await page.ev(
             '!!APEX.chain && APEX.chain.week === 0 && APEX.chain.track === "capovento" && APEX.chain.bike === "saetta"'),
     'riding: weekTag() 0, the laps\' chain carries week 0 on the week\'s track and bike');
  const cam0 = await page.ev(
      'JSON.parse(localStorage.getItem("apex3_settings")).cam || "chase"');
  await page.key('KeyC');
  const sv = await page.ev(
      '(() => { const o = JSON.parse(localStorage.getItem("apex3_settings")); return { cam: o.cam, own: [o.track, o.bike, o.sky].join(), s: [APEX._settings.track, APEX._settings.bike, APEX._settings.sky].join() }; })()');
  ok(sv.cam !== cam0 && sv.own === 'pass,strada,violet' &&
         sv.s === 'capovento,saetta,blue',
     'a save() during the ride (C: the camera): apex3_settings holds pass, strada, violet, S still the week\'s (' +
         JSON.stringify(sv) + ')');
  await collect();
  await page.reload();
  await ready(page);
  ok(await mine() === OWN && await S('pick') === 'week' &&
         await week() === null,
     'a reload during the ride: S your own, the pick WOCHE, no week (' +
         await mine() + ')');
  await page.waitFor(
      'AX.Online.up === true && APEX._week.j && !APEX._week.loading', 30000);
  // START by the pad's Start (frames by hand: the pad is read in the frame).
  await page.ev(
      'APEX._ui.goScr("main"); APEX._manual = true; APEX._noRender = true');
  await sleep(300);
  await page.ev('APEX._r.resetClock()');
  const frames = (n) =>
      page.ev(`(() => { let t = performance.now(); for (let i = 0; i < ${
          n}; i++) { t += 1000 / 60; APEX._r.frame(t); } })()`);
  await page.pad(GEN);
  await frames(3);
  await page.pad(held(GEN, 9));
  await frames(3);
  await page.pad(null);
  await frames(2);
  ok(await started() && JSON.parse(await week() || '{}').index === 0 &&
         await cur() === 'capovento,saetta,blue',
     'the pad\'s Start: the ride of KW 51 (' + await week() + ')');
  await page.ev(
      'APEX._manual = false; APEX._noRender = false; APEX._r.frame(performance.now())');
  ok(await ride(page) === 'riding' && await tag() === 0,
     'riding again: weekTag() 0');
  const n0 = await page.ev('window.__asked.length');
  await toMenu();
  await page.waitFor('AX.Garage.id === "saetta"', 20000).catch(() => {});
  ok(await mine() === OWN && await week() === null && await tag() === null,
     'toMenu: S your own again (and stored), G.week null, weekTag() null (' +
         await mine() + ', ' + await week() + ')');
  ok(await S('pick') === 'week' && await page.ev('APEX._ms.scr') === 'main' &&
         await page.ev('AX.Garage.id') === 'saetta',
     '... the pick still WOCHE, the Saetta on the stand (' +
         await page.ev('AX.Garage.id') + ')');
  await page.waitFor('window.__asked.length > ' + n0, 5000).catch(() => {});
  ok(await page.ev('window.__asked.length') > n0,
     '... the week asked again (WEEK.t = 0)');

  // ---- A failed world load (KW 1: the Kesselberg, its world file 404).
  await setWeek(3);
  await page.ev('window.__noWorld = true');
  ok(!(await page.ev('AX.Assets.worldReady("kesselberg")')),
     'the Kesselberg\'s world is not in yet');
  for (const [n, how] of [[1, clickStart], [2, enterStart]]) {
    await page.ev('document.getElementById("toast").textContent = ""');
    await how();
    await page
        .waitFor(
            'document.getElementById("toast").textContent === "Streckendaten fehlen" && document.getElementById("loading").classList.contains("hidden")',
            60000)
        .catch(() => {});
    const f = await page.ev(
        '({ toast: document.getElementById("toast").textContent, state: APEX.state, week: APEX.week || null })');
    ok(f.toast === 'Streckendaten fehlen' && f.state === 'menu' &&
           f.week === null,
       'START ' + n +
           ' with the world file missing: Streckendaten fehlen, the menu, G.week null (' +
           JSON.stringify(f) + ')');
    ok(await mine() === OWN,
       '... S and apex3_settings your own (' + await mine() + ')');
  }
  await page.ev('document.querySelector("#mMain [data-pick=tt]").click()');
  await clickStart();
  ok(await ride(page) === 'riding', 'ZEITFAHREN: the ride begins');
  ok(await S('track') === 'pass' && await S('bike') === 'strada' &&
         await tag() === null && await week() === null,
     'ZEITFAHREN then rides your Pass, weekTag() null (' + await cur() + ')');
  await toMenu();
  await page.ev(
      'document.querySelector("#mMain [data-pick=week]").click(); window.__noWorld = false');
  await clickStart();
  ok(JSON.parse(await week() || '{}').index === 3 &&
         await cur() === 'kesselberg,duetto,blue',
     'the world file back: START rides KW 1, the Kesselberg, the Duetto, clear (' +
         await week() + ')');
  const kr = await ride(page, 600000);
  ok(kr === 'riding' &&
         await page.ev('APEX.track && APEX.track.id') === 'kesselberg' &&
         await tag() === 3,
     '... riding the Kesselberg, weekTag() 3 (' + kr + ')');
  await toMenu();
  ok(await mine() === OWN && await week() === null,
     '... after toMenu your own again (' + await mine() + ')');

  // ---- START after the end: the server's clock past KW 51's end.
  await setWeek(0, '7 * 86400e3 + 60e3');
  await enterStart();
  const nx = await week();
  const nxc = await cur();
  ok(nx === JSON.stringify({
    index: 1,
    kw: 52,
    test: false,
    combo: {track: 'mesaroja', bike: 'terra', sky: 'violet'},
  }) && nxc === 'mesaroja,terra,violet',
     'START after the week\'s end: the next week, KW 52, Mesa Roja / TERRA / golden hour (' +
         nx + ', ' + nxc + ')');
  await toMenu();
  ok(await mine() === OWN && await week() === null,
     '... dropped at once (toMenu while it loads): your own back, no week (' +
         await mine() + ')');
  await setWeek(0);

  // ---- An open road's week (index 7, KW 5): the body, the results' line, the
  // kicker.
  const M = await page.ev('AX.Medals.times("saetta", "pass")');
  const T1 = Math.round((M.g - 0.2) * 1000) / 1000;
  const RUN = (wk, improved) => JSON.stringify(Object.assign(
      {
        ok: true,
        time: T1,
        kept: true,
        improved,
        best: Math.round(T1 * 1000),
        runId: 'r1',
        snaps: 2,
        rank: {place: 2, of: 5},
        rankAll: {place: 2, of: 5},
      },
      wk ? {week: wk} : {}));
  const ON =
      `(() => { const on = document.getElementById('resOnline'), kids = [...on.children], at = (s) => kids.findIndex((e) => e.textContent.includes(s));
    return { text: on.textContent, up: kids.findIndex((e) => e.classList.contains('res-up')), first: at('PLATZ 1 DER WOCHE'), bold: !!on.querySelector('b') && [...on.querySelectorAll('b')].some((b) => b.textContent === 'PLATZ 1 DER WOCHE'), best: at('NEUE BESTZEIT IN DER BESTENLISTE'),
      kicker: document.getElementById('resSub').textContent }; })()`;
  const results = async (wk, improved, sub) => {
    await page.ev(`(() => { APEX.week = ${
        sub ?
            JSON.stringify(sub) :
            'null'}; AX.Online.mine = { badge: 'intermediate', tiers: { pass: 's' }, bests: {}, t: Date.now() };
      window.__ranks = { badge: 'expert', tiers: { pass: 'g' }, bests: {} }; window.__run = ${
        RUN(wk, improved)};
      APEX.lastFinish = ${T1}; APEX.prevBestT = ${
        T1 + 1}; APEX.subArgs = { track: 'pass', bike: 'saetta', time: ${
        T1}, tape: ${TAPE}${
        sub ? ', week: ' + sub.index : ''} }; APEX.sub = null;
      document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults(); APEX._ui.submitRun(); })()`);
    await page.waitFor('APEX.sub && APEX.sub.state === "ok"', 15000);
    if (improved) {
      await page.waitFor('document.querySelector("#resOnline .res-up")', 10000)
          .catch(() => {});
    }
    await sleep(200);
    return page.ev(ON);
  };
  const W5 = await page.ev(
      '(() => { const w = AX.Challenge.at(7); return { index: w.index, kw: w.kw, test: w.test, combo: w.combo }; })()');
  const asked0 = await page.ev('window.__asked.length');
  const runs0 = await page.ev('window.__bodies.length');
  let r = await results(
      {
        index: 7,
        counted: true,
        improved: true,
        best: Math.round(T1 * 1000),
        place: 1,
        of: 4,
      },
      true, W5);
  const body = await page.ev('window.__bodies[window.__bodies.length - 1]');
  ok(await page.ev('window.__bodies.length') === runs0 + 1 && body.week === 7 &&
         body.track === 'pass' && body.bike === 'saetta',
     'an open road\'s WOCHE run: the body has week 7 (' +
         JSON.stringify({week: body.week, track: body.track}) + ')');
  ok(r.up === 0 && r.first > r.up && r.best > r.first && r.bold,
     'place 1 of 4: PLATZ 1 DER WOCHE in bold, after the moment (.res-up) and before NEUE BESTZEIT IN DER BESTENLISTE (' +
         JSON.stringify({up: r.up, first: r.first, best: r.best}) + ')');
  ok(r.kicker.startsWith('WOCHE · KW 5 · '),
     'the kicker: WOCHE · KW 5 · ... (' + r.kicker + ')');
  await page.waitFor('window.__asked.length > ' + asked0, 5000).catch(() => {});
  ok(await page.ev('window.__asked.length') > asked0,
     'a counted, better week: the week asked again');
  if (shots) {
    fs.mkdirSync(shots, {recursive: true});
    await page.shot(path.join(shots, 'week-ride-results.png'));
  }
  const WT = [
    'PLATZ 1 DER WOCHE',
    'WOCHE · Platz',
    'NEUE WOCHE',
    'WOCHENLISTE GERADE NICHT VERFÜGBAR',
  ];
  for (const [what, wk, want] of [
           [
             'place 3 of 9',
             {
               index: 7,
               counted: true,
               improved: false,
               best: 80000,
               place: 3,
               of: 9,
             },
             'WOCHE · Platz 3 von 9',
           ],
           [
             'late',
             {index: 7, counted: false, reason: 'late'},
             'NEUE WOCHE · DIESE ZEIT ZÄHLT NUR IN DER BESTENLISTE',
           ],
           [
             'off',
             {index: 7, counted: false, reason: 'off'},
             'WOCHENLISTE GERADE NICHT VERFÜGBAR',
           ],
           [
             'error',
             {index: 7, counted: false, reason: 'error'},
             'WOCHENLISTE GERADE NICHT VERFÜGBAR',
           ],
           ['combo', {index: 7, counted: false, reason: 'combo'}, null],
           ['copy', {index: 7, counted: false, reason: 'copy'}, null]]) {
    await toMenu();
    r = await results(wk, false, W5);
    const has = WT.filter((t) => r.text.includes(t));
    const line = want && r.text.indexOf(want);
    const sub = r.text.indexOf('Keine neue Bestzeit');
    ok(want ? has.length === 1 && line >= 0 && line < sub : has.length === 0,
       what + ': ' +
           (want ? want + ', before the board\'s line' : 'no week line') +
           ' (' + r.text.slice(0, 120) + ')');
  }
  await toMenu();

  // ---- A plain ZEITFAHREN run: no week in the body, the results as before.
  r = await results(null, true, null);
  const pb = await page.ev('window.__bodies[window.__bodies.length - 1]');
  ok(!('week' in pb) && pb.track === 'pass',
     'ZEITFAHREN: no week in the body (' + Object.keys(pb).join(',') + ')');
  ok(!WT.some((t) => r.text.includes(t)) && r.up === 0 && r.best === 1 &&
         r.kicker.startsWith('ZEITFAHREN · '),
     '... no week line: the moment, then NEUE BESTZEIT; the kicker ZEITFAHREN (' +
         r.kicker + ' | ' + r.text.slice(0, 80) + ')');
  await toMenu();

  // ---- Laps (G.chain.week 0, through chainPump).
  const MW = await page.ev('AX.Medals.times("saetta", "capovento")');
  const TL = Math.round((MW.g - 0.3) * 1000) / 1000;
  const chain = (q, run) => page.ev(
      `(() => { AX.Online.mine = { badge: 'intermediate', tiers: { capovento: 's' }, bests: {}, t: Date.now() }; window.__ranks = { badge: 'expert', tiers: { capovento: 'g' }, bests: {} }; window.__run = ${
          run};
    APEX.chain = { token: null, at: 0, q: ${
          q}, busy: false, broken: false, tries: 0, tape: ${
          TAPE}, track: 'capovento', bike: 'saetta', best: Infinity, week: 0 }; APEX._ui.chainPump(); })()`);
  await watchToasts();
  await chain(`[{ lap: 1, time: ${TL}, k: 12, best: false }]`, JSON.stringify({
    ok: true,
    time: TL,
    kept: false,
    chain: 'c1',
    at: 12,
    week: {
      index: 0,
      counted: true,
      improved: true,
      best: Math.round(TL * 1000),
      place: 1,
      of: 3,
    },
  }));
  await page.waitFor('APEX.chain.q.length === 0', 10000).catch(() => {});
  await sleep(300);
  let L = await toasts();
  const lb = await page.ev('window.__bodies[window.__bodies.length - 1]');
  ok(L.length === 1 && L[0].text === 'PLATZ 1 DER WOCHE' &&
         L[0].cls.includes('purple') && lb.week === 0 && lb.lap === 1,
     'a lap that is no best, place 1 of the week: a purple PLATZ 1 DER WOCHE, the body has week 0 (' +
         JSON.stringify(L) + ', ' + lb.week + ')');
  await watchToasts();
  await chain(`[{ lap: 2, time: ${TL}, k: 12, best: true }]`, JSON.stringify({
    ok: true,
    time: TL,
    kept: true,
    improved: true,
    best: Math.round(TL * 1000),
    runId: 'w1',
    snaps: 1,
    chain: 'c2',
    at: 12,
    rank: {place: 3, of: 9},
    rankAll: {place: 3, of: 9},
    week: {
      index: 0,
      counted: true,
      improved: true,
      best: Math.round(TL * 1000),
      place: 2,
      of: 5,
    },
  }));
  const UPT = 'GOLD AUF CAPO VENTO · NEUER RANG: EXPERT';
  await page
      .waitFor(
          `window.__toasts.some((s) => s.text === ${JSON.stringify(UPT)})`,
          15000)
      .catch(() => {});
  L = await toasts();
  const iW = L.findIndex((s) => s.text === 'WOCHE · Platz 2 von 5');
  const iU = L.findIndex((s) => s.text === UPT);
  ok(iW === 0 && !L.some((s) => /^BESTENLISTE · Platz/.test(s.text)) &&
         !L[0].cls.includes('purple'),
     'a kept, better lap with a better week: only the week\'s toast, WOCHE · Platz 2 von 5, no BESTENLISTE · Platz (' +
         JSON.stringify(L) + ')');
  ok(iU > iW && L[iU].t - L[iW].t >= 2200 && L[iU].cls.includes('purple'),
     '... the tier\'s toast 2.2 s or more after it (' +
         JSON.stringify({week: iW >= 0 && L[iW].t, tier: iU >= 0 && L[iU].t}) +
         ')');
  await watchToasts();
  const LATE = JSON.stringify({
    ok: true,
    time: TL,
    kept: false,
    chain: 'c3',
    at: 6,
    week: {index: 0, counted: false, reason: 'late'},
  });
  await chain(
      `[{ lap: 1, time: ${TL}, k: 5, best: false }, { lap: 2, time: ${
          TL}, k: 12, best: false }]`,
      LATE);
  await page.waitFor('APEX.chain.q.length === 0', 10000).catch(() => {});
  await sleep(300);
  L = await toasts();
  ok(L.length === 1 &&
         L[0].text === 'NEUE WOCHE · DIESE ZEIT ZÄHLT NUR IN DER BESTENLISTE' &&
         L[0].cls.includes('warn') &&
         await page.ev('APEX.chain.q.length') === 0,
     'two late laps: one warn toast, NEUE WOCHE · ... (' + JSON.stringify(L) +
         ')');
  await page.ev('window.__mo.disconnect(); APEX.chain = null');

  // ---- START waits for the week's first answer (the clock two days ahead:
  // the browser alone would say KW 52).
  await collect();
  await page.ev(
      'localStorage.setItem("__holdWk", "1"); localStorage.setItem("__shift", String(2 * ' +
      DAY + '))');
  await page.reload();
  await ready(page);
  await page.waitFor(
      'AX.Online.up === true && typeof window.__relWk === "function"', 30000);
  ok(await page.ev(
         'APEX._week.j === null && APEX._week.loading && AX.Challenge.week(Date.now()).index === 1'),
     'the week\'s first answer held, the browser\'s own clock on KW 52');
  await enterStart();
  await sleep(1000);
  const wt = await page.ev(
      '({ week: APEX.week || null, state: APEX.state, loading: !document.getElementById("loading").classList.contains("hidden") })');
  ok(await startLabel() === 'LADE …' && wt.week === null &&
         wt.state === 'menu' && !wt.loading,
     'START waits: it reads LADE …, nothing rides yet (' + await startLabel() +
         ', ' + JSON.stringify(wt) + ')');
  await page.ev('localStorage.removeItem("__holdWk"); window.__relWk()');
  await page.waitFor('!!APEX.week', 5000).catch(() => {});
  ok(JSON.parse(await week() || '{}').index === 0 &&
         await cur() === 'capovento,saetta,blue' && await started(),
     'the answer let go within 3 s: the server\'s KW 51 rides, not the clock\'s KW 52 (' +
         await week() + ')');
  await toMenu();
  ok(await mine() === OWN && await startLabel() === 'START',
     '... dropped: your own back, START reads START');
  // Held and never let go: after 3 s the browser's own week.
  await page.ev(
      'localStorage.setItem("__holdWk", "1"); APEX._week.j = null; APEX._week.t = 0');
  const t0 = Date.now();
  await enterStart();
  await sleep(1500);
  const hl = await startLabel();
  const hw = await week();
  ok(hl === 'LADE …' && hw === null,
     'held again: LADE … after 1.5 s (' + hl + ', ' + hw + ', ' +
         (Date.now() - t0) + ' ms)');
  await page.waitFor('!!APEX.week', 4000).catch(() => {});
  ok(JSON.parse(await week() || '{}').index === 1 &&
         await cur() === 'mesaroja,terra,violet',
     '... never answered: after 3 s the browser\'s own week, KW 52 (' +
         await week() + ')');
  await toMenu();
  // The clock back without a reload: __dt takes the two days off again; the
  // held ask let go.
  await page.ev(
      'localStorage.removeItem("__holdWk"); localStorage.removeItem("__shift"); window.__dt = -2 * ' +
      DAY + '; window.__relWk && window.__relWk()');
  await page.waitFor('!APEX._week.loading', 10000);
  await setWeek(0);
  ok(await page.ev('AX.Challenge.week(Date.now()).index') === 0,
     'the clock back on KW 51');

  // ---- Nameless and online: the name box first; a name starts the ride,
  // Escape does not.
  await page.ev('AX.Online.me = null');
  await enterStart();
  ok(await page.ev(
         'APEX.nameOpen === true && !document.getElementById("nameBox").classList.contains("hidden")') &&
         await week() === null && !(await started()),
     'nameless and online: START opens the name box, nothing rides yet');
  const hint = await page.ev('document.getElementById("nameHint").textContent');
  ok(hint === '2 bis 16 Zeichen · Enter: OK · Esc: abbrechen',
     '... its hint is the usual one: Esc cancels (' + hint + ')');
  await page.ev(
      '(() => { const i = document.getElementById("nameIn"); i.value = "Neuling"; i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true })); })()');
  await page.waitFor('!!APEX.week', 10000).catch(() => {});
  ok(await page.ev('AX.Online.me && AX.Online.me.name') === 'Neuling' &&
         JSON.parse(await week() || '{}').index === 0 && await started(),
     'a name: the ride of KW 51 starts (' + await week() + ')');
  ok(await ride(page) === 'riding' &&
         await page.ev('!!APEX.chain && APEX.chain.week === 0'),
     '... its laps count (the chain, week 0)');
  await toMenu();
  await page.ev('AX.Online.me = null');
  await enterStart();
  ok(await page.ev('APEX.nameOpen === true') && await week() === null,
     'nameless again: the name box');
  const before = await page.ev(
      'JSON.stringify({ scr: APEX._ms.scr, tab: APEX._ms.tab, row: APEX._ms.row, pick: APEX._settings.pick, mode: APEX._settings.mode, stored: localStorage.getItem("apex3_settings") })');
  await page.ev(
      'document.getElementById("nameIn").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }))');
  // Time for a ride that should not start.
  await sleep(1500);
  const after = await page.ev(
      'JSON.stringify({ scr: APEX._ms.scr, tab: APEX._ms.tab, row: APEX._ms.row, pick: APEX._settings.pick, mode: APEX._settings.mode, stored: localStorage.getItem("apex3_settings") })');
  ok(await page.ev(
         'APEX.nameOpen === false && document.getElementById("nameBox").classList.contains("hidden")') &&
         await week() === null && await page.ev('APEX.state') === 'menu' &&
         !(await started()),
     'Escape: the box closes, nothing rides (G.state menu, G.week null, no loading screen)');
  ok(await mine() === OWN && after === before &&
         JSON.parse(after).pick === 'week' &&
         await page.ev('APEX.wkBack') == null,
     '... the menu on WOCHE as before START: S and apex3_settings your own, G.wkBack null (' +
         await mine() + ', ' + after.slice(0, 80) + ')');
  const nm = await page.ev(
      'JSON.stringify({ me: AX.Online.me, named: AX.Online.hasName() })');
  ok(nm === JSON.stringify({me: null, named: false}),
     '... still nameless (' + nm + ')');

  // ---- A late answer: the name saved after Esc does not start the ride.
  const typeName = (v) => page.ev(
      `(() => { const i = document.getElementById("nameIn"); i.value = ${
          JSON.stringify(
              v)}; i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true })); })()`);
  const esc = () => page.ev(
      'document.getElementById("nameIn").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }))');
  const quiet = async () => await page.ev('APEX.state') === 'menu' &&
      await week() === null && !(await started()) &&
      await page.ev('APEX.wkBack') == null && await mine() === OWN;
  await page.ev('localStorage.setItem("__holdPl", "1")');
  await enterStart();
  await typeName('Spaet');
  const h1 = await page.ev('document.getElementById("nameHint").textContent');
  await esc();
  ok(h1 === '…' &&
         await page.ev(
             'APEX.nameOpen === false && typeof window.__relPl === "function"'),
     'a late answer: Enter (the hint …, the name asked), Esc closes the box (' +
         h1 + ')');
  await page.ev('window.__relPl()');
  await page.waitFor('AX.Online.hasName()', 5000).catch(() => {});
  // Time for a ride that should not start.
  await sleep(1500);
  ok(await page.ev('AX.Online.me && AX.Online.me.name') === 'Spaet' &&
         await page.ev('APEX.nameOpen === false') && await quiet(),
     '... the name saved after Esc: the name is yours, nothing rides (G.state ' +
         await page.ev('APEX.state') + ', G.week ' + await week() + ')');
  // Back to the menu if a failed case left the game elsewhere, so the next
  // case starts from the menu.
  const back = async () => {
    if (await page.ev(
            'APEX.state !== "menu" || !!APEX.week || !document.getElementById("loading").classList.contains("hidden")')) {
      await toMenu();
    }
  };
  await back();
  await page.ev('AX.Online.me = null');
  await enterStart();
  await typeName('Erster');
  await esc();
  await enterStart();
  ok(await page.ev(
         'APEX.nameOpen === true && !document.getElementById("nameBox").classList.contains("hidden")') &&
         await week() === null,
     'Enter, Esc, START again: a second name box');
  await page.ev('window.__relPl()');
  await page.waitFor('AX.Online.hasName()', 5000).catch(() => {});
  await sleep(1500);
  ok(await page.ev('AX.Online.me && AX.Online.me.name') === 'Erster' &&
         await page.ev(
             'APEX.nameOpen === true && !document.getElementById("nameBox").classList.contains("hidden")') &&
         await quiet(),
     '... the first name saved: the second box stays open, nothing rides (nameOpen ' +
         await page.ev('APEX.nameOpen') + ', G.week ' + await week() + ')');
  await esc();
  await sleep(500);
  ok(await page.ev('APEX.nameOpen === false') && await quiet(),
     '... its Esc: closed, nothing rides');
  await back();
  await page.ev(
      'localStorage.removeItem("__holdPl"); if (APEX.nameOpen) document.getElementById("nameIn").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))');

  // ---- The online check not answered yet: after the week's 3 s the name
  // box, not the ride.
  await page.ev(
      'localStorage.setItem("__holdWk", "1"); AX.Online.me = null; AX.Online.up = null; APEX._week.j = null; APEX._week.t = 0');
  await enterStart();
  await page.waitFor('APEX.nameOpen === true || !!APEX.week', 5000)
      .catch(() => {});
  ok(await page.ev(
         'APEX.nameOpen === true && !document.getElementById("nameBox").classList.contains("hidden")') &&
         await week() === null && !(await started()),
     'AX.Online.up null after the 3 s: the name box, nothing rides (G.week ' +
         await week() + ')');
  await esc();
  await sleep(500);
  ok(await page.ev('APEX.nameOpen === false') && await quiet(),
     '... its Esc: closed, nothing rides');
  await back();
  await page.ev(
      'localStorage.removeItem("__holdWk"); AX.Online.up = true; window.__relWk && window.__relWk()');

  // ---- Health.
  await collect();
  ok(!urls.some((u) => u.includes(SECRET) || u.includes(NEW_SECRET)) &&
         !logs.some((l) => l.includes(SECRET) || l.includes(NEW_SECRET)),
     'no secret in any request or log');
  const ex = errs.filter((e) => /^exception/.test(e));
  ok(ex.length === 0,
     'no exception in the page (' + ex.join(' | ').slice(0, 300) + ')');
} catch (e) {
  bad++;
  console.log('FAIL threw: ' + (e && e.stack || e));
} finally {
  if (page) await page.close();
  srv.stop();
}
console.log(bad ? 'week_ride: ' + bad + ' FAILED' : 'week_ride: ok');
process.exit(bad ? 1 : 0);
