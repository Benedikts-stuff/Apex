/**
 * @fileoverview The ranks' moments in the real game: the Alien medal on the
 * results, a better medal or a new rank after a verified run (on the results;
 * on a circuit, where a lap has no results, a toast), and the next goal on
 * FAHREN's track card. Design G, Task 4 of
 * the ranks plan.
 *
 * Runs the game in headless Chrome (sound off) through ./lib.mjs, which needs
 * python3 and Chrome (CHROME=<path>). The server is a stand-in inside the
 * page: /api/config answers, /api/board gives a few rows, /api/ranks your
 * standing as the check sets it (or 503, or held until the check lets it go),
 * /api/run the answer the check sets.
 *
 * Checks (German unless said, 1280x720 unless said):
 *   - standingUp(old, now, track): what got better (this track's tier, the
 *     rank); nulls when nothing did, when old or now is unknown, or for a
 *     word that is no tier or rank. Beginner is where everyone starts: never
 *     a new rank.
 *   - The results take the screen as before (HUD and start lights hidden).
 *     Their medal row: four tiers ALIEN GOLD SILBER BRONZE (EN: ALIEN GOLD
 *     SILVER BRONZE), ALIEN in purple, the other three in their colours, each
 *     lit when the time reaches it; each tier drawn as the rank emblem it
 *     stands for (Alien, Expert, Intermediate, Beginner), no disc left.
 *   - An open road's run (the Pass), kept and a new best; standing before:
 *     intermediate with silver there, after: expert with gold. One .res-up on
 *     the results: GOLD AUF SCHWARZHORNPASS (Gold's emblem, expert) and NEUER
 *     RANG: EXPERT with the expert emblem (no <title>), in view with the
 *     buttons. It plays when it comes in; drawn again (the results again, a
 *     board coming in) it stays one and goes on where it was or stands still,
 *     never from the start again. An answer that comes before the results
 *     show plays once they do. At 900x600 and 640x360 its lines whole, the
 *     buttons in view. English: GOLD ON SCHWARZHORNPASS, NEW RANK: EXPERT.
 *   - Your own row on the results' board carries the emblem of the server's
 *     standing now (expert), though the board's row is a minute old
 *     (intermediate): AX.Online.mine is fresher than /api/board's standings.
 *   - No better standing -> no moment; /api/ranks failing (503) -> no moment,
 *     your standing as it was, no error; a run that is no new best asks
 *     nothing.
 *   - A circuit's lap (Waldring), kept and a new best, gold there now and
 *     expert: the lap's own toast (BESTENLISTE · Platz 3 von 9) is not
 *     replaced before about 2.3 s, then a purple toast GOLD AUF WALDRING ·
 *     NEUER RANG: EXPERT for about 3.5 s.
 *   - The track card's next goal (.tk-next) for the chosen bike: no time ->
 *     its Bronze and the time; this browser's record over Gold -> the gap
 *     rounded up to 0.1 s (0.8 s bis GOLD); slower than Bronze -> the seconds
 *     to Bronze. The server's best (AX.Online.mine.bests) counts when faster
 *     than the record, not when slower, not when it is no number. At Alien:
 *     CORSA · ALIEN geholt with its disc, the same height. No server best: this
 * browser's records in either weather, the faster (the tiers do not depend on
 * the weather: NASS chosen with a record at Gold in the dry -> on to Alien, not
 *     BRONZE bei ...). In English too. It slides with the card's other parts
 *     on a change of track. At 1280x720, 900x600, 960x540 and 800x600: shown
 *     and whole for every bike and the longest texts (no time; TEMPESTA
 *     123.4 s from Bronze; a line away for want of room fails), inside the
 *     card, the weather row inside the left column, START clear. At 640x360
 *     hidden (no room), the weather row and START in view.
 *   - Wide, low windows (1280x580, 1920x600 alone; 1280x600, 1366x600 as a
 *     guest, the host's card locked) with your place far down the board
 *     (DU · 12 under the top 3): the weather row's words and icons clear of
 *     the footer's keys (#mFoot) and START, the row inside the left column.
 *     Where it does not fit there even without the next goal (as before the
 *     line), the line goes away and the row stands where it would without
 *     it, never lower. At 1280x720 the line shows.
 *   - /api/ranks is asked with your public id alone, no secret in any
 *     address, no exception in the page.
 *
 * SHOTS=dir writes ranks-moment-1280.png and ranks-moment-640.png (the results
 * with the moment), ranks-next-1280.png and ranks-next-640.png (FAHREN), and
 * ranks-next-du12-1280x580.png and ranks-next-guest-1366x600.png (the wide,
 * low windows).
 *
 *     node tools/ui/ranks_moment.check.mjs < /dev/null
 *
 * Exits 1 if a check fails.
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
// With SHOTS set: a picture of the window into that folder.
const shot = async (page, name) => {
  if (!shots) return;
  fs.mkdirSync(shots, {recursive: true});
  await sleep(400);
  await page.shot(path.join(shots, name));
};
const ME = '3c1d5e7f-1111-4222-8333-9444aaaa5555';
const SECRET = 'feedc0de'.repeat(6);
const NAME = 'Testfahrer';
// The moment's animation [ms], as long as style.css .res-up.fresh.
const UP_MS = 1200;
// The server stand-in, put into the page before the game's scripts. The
// check steers it through window.__ranks (mode 'ok', 503 or 'hold' and the
// standing p), window.__run (the /api/run answer) and window.__far (your
// place far down the board); window.__asked lists every /api/ address asked.
const STAND_IN = `(() => {
  const real = window.fetch.bind(window); window.__asked = []; window.__runs = 0; window.__run = null;
  window.__ranks = { mode: 'ok', p: { badge: 'intermediate', tiers: { pass: 's', waldring: 's', waldmoto: 's', capovento: 's' }, bests: {} } };
  const json = (o, st) => Promise.resolve(new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } }));
  const ROWS = [['Ace', 'alien'], ['Bea', 'expert'], [${
    JSON.stringify(NAME)}, 'intermediate'], ['Dot', null], ['Eli', 'beginner']];
  window.fetch = (u, o) => {
    const s = String(u && u.url || u);
    if (s.includes('/api/')) window.__asked.push(s);
    if (s.includes('/api/config')) return json({ physics: window.AX && AX.PHYSICS });
    if (s.includes('/api/ranks')) {
      const R = window.__ranks, ids = (new URL(s, location.href).searchParams.get('ids') || '').split(','), make = () => { const players = {}; for (const id of ids) if (id === ${
    JSON.stringify(ME)}) players[id] = Object.assign({ name: ${
    JSON.stringify(
        NAME)} }, JSON.parse(JSON.stringify(window.__ranks.p))); return new Response(JSON.stringify({ players }), { status: 200, headers: { 'Content-Type': 'application/json' } }); };
      if (R.mode === 503) return json({ error: 'down' }, 503);
      if (R.mode === 'hold') return new Promise((r) => { window.__release = () => { window.__release = null; r(make()); }; });
      return Promise.resolve(make());
    }
    if (s.includes('/api/run')) { window.__runs++; return window.__run ? json(window.__run) : json({ error: 'no answer set' }, 500); }
    if (s.includes('/api/board')) {
      const q = new URL(s, location.href).searchParams, track = q.get('track');
      if (window.__far) {      // (your place far down: six rows without you, you 12th of 40)
        const rows = ['Ace', 'Bea', 'Cid', 'Dot', 'Eli', 'Fay'].map((name, i) => ({ place: i + 1, runId: track + (i + 1), name, me: false, bike: 'corsa', weather: 'dry', device: 'keys', steerAssist: false, level: 'pro', time: 60 + i * 2.5, when: '2026-12-13', badge: 'expert' }));
        return json({ track, bike: q.get('bike'), riders: 40, me: { place: 12, of: 40, time: 90, runId: track + 12 }, rows });
      }
      const rows = ROWS.map(([name, badge], i) => ({ place: i + 1, runId: track + (i + 1), name, me: name === ${
    JSON.stringify(
        NAME)}, bike: 'corsa', weather: 'dry', device: 'keys', steerAssist: false, level: 'pro', time: 60 + i * 2.5, when: '2026-12-13', badge }));
      return json({ track, bike: q.get('bike'), riders: rows.length, me: { place: 3, of: rows.length, time: 65, runId: track + 3 }, rows });
    }
    if (s.includes('/api/')) return Promise.reject(new TypeError('offline'));
    return real(u, o);
  };
})();`;
// A tape as the session would hand it over (only its shape matters: the
// stand-in does not ride it).
const TAPE =
    `({ n: 24, inp: new Array(144).fill(0), fl: new Array(24).fill(0), st: new Array(120).fill(0), ev: [], snap: { x: 0 }, level: 'pro', elec0: { tc: 1, abs: 1, wc: 1, eb: 1 } })`;
// Emulates a window of w x h CSS pixels.
const size = async (page, w, h) => {
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: w, height: h, deviceScaleFactor: 1, mobile: false});
  await sleep(400);
};
const exceptions = (page) =>
    page.errors().filter((e) => e.startsWith('exception'));
// m:ss.s, as a medal time is shown (a tenth of a second at most).
const fmt1 = (t) => {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
};
// A standing as AX.Online.mine holds it, as JS source for page.ev.
const mine = (badge, tiers, bests) =>
    JSON.stringify({badge, tiers, bests: bests || {}, t: Date.now()});

const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, {
    settings: {
      track: 'pass',
      bike: 'corsa',
      lang: 'de',
      pick: 'tt',
      mode: 'tt',
      sky: 'violet',
    },
    size: [1280, 720],
    storage: {apex_online_v1: {id: ME, secret: SECRET, name: NAME}},
  });
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', {source: STAND_IN});
  await page.reload();
  await sleep(300);
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      180000);
  await page
      .waitFor(
          'AX.Online.mine && AX.Online.mine.badge === "intermediate"', 20000)
      .catch(() => {});
  ok(await page.ev(
         '!!(AX.Online.mine && AX.Online.mine.badge === "intermediate")'),
     'boot: your standing from the server (intermediate)');
  const M = await page.ev('AX.Medals.times("corsa", "pass")');
  const MW = await page.ev('AX.Medals.times("corsa", "waldring")');
  // loadMine watched, not changed: window.__lmDone counts the asks that have
  // come back.
  await page.ev(
      '(() => { const O = AX.Online, lm = O.loadMine; window.__lmDone = 0; O.loadMine = function () { const p = lm.apply(O, arguments); p.then(() => { window.__lmDone++; }); return p; }; })()');
  const hooks = await page.ev(
      '["submitRun", "renderSub", "chainPump", "standingUp"].filter((k) => typeof APEX._ui[k] !== "function")');
  ok(!hooks.length,
     'the hooks for the tools (APEX._ui.submitRun, renderSub, chainPump, standingUp)' +
         (hooks.length ? ' (missing: ' + hooks.join(', ') + ')' : ''));

  // ---- standingUp: what got better.
  try {
    const su = await page.ev(
        `(() => { const f = APEX._ui.standingUp, o = (badge, tiers) => ({ badge, tiers, bests: {}, t: 1 }), j = (x) => JSON.stringify(x); return {
      nullOld: j(f(null, o('expert', { pass: 'g' }), 'pass')), nullNow: j(f(o('beginner', {}), null, 'pass')), first: j(f(o('beginner', {}), o('beginner', { pass: 'b' }), 'pass')),
      noTiers: j(f({ badge: 'beginner' }, o('beginner', { pass: 's' }), 'pass')), same: j(f(o('expert', { pass: 'g' }), o('expert', { pass: 'g' }), 'pass')),
      down: j(f(o('expert', { pass: 'g' }), o('intermediate', { pass: 's' }), 'pass')), other: j(f(o('intermediate', { pass: 's' }), o('intermediate', { pass: 's', waldring: 'g' }), 'pass')),
      both: j(f(o('intermediate', { pass: 's' }), o('expert', { pass: 'g' }), 'pass')), alien: j(f(o('expert', { pass: 'g' }), o('alien', { pass: 'a' }), 'pass')),
      odd: j(f(o(null, { pass: 'constructor' }), o('beginner', { pass: 'toString' }), 'pass')), oddBadge: j(f(o('legend', {}), o('constructor', {}), 'pass')),
      fromNull: j(f(o(null, {}), o('beginner', {}), 'pass')), fromOdd: j(f(o('legend', {}), o('expert', {}), 'pass')) }; })()`);
    const N = '{"tier":null,"badge":null}';
    ok(su.nullOld === N && su.nullNow === N,
       'standingUp: nothing known before or after -> nulls (' + su.nullOld +
           ' ' + su.nullNow + ')');
    ok(su.first === '{"tier":"b","badge":null}' &&
           su.noTiers === '{"tier":"s","badge":null}',
       'standingUp: a first medal on the track (' + su.first + ' ' +
           su.noTiers + ')');
    ok(su.same === N && su.down === N && su.other === N,
       'standingUp: the same, worse, or better on another track only -> nulls (' +
           [su.same, su.down, su.other].join(' ') + ')');
    ok(su.both === '{"tier":"g","badge":"expert"}' &&
           su.alien === '{"tier":"a","badge":"alien"}',
       'standingUp: a better tier and a new rank (' + su.both + ' ' + su.alien +
           ')');
    ok(su.odd === N && su.oddBadge === N && su.fromNull === N,
       'standingUp: words that are no tier or rank, and Beginner (where everyone starts) -> nulls (' +
           [su.odd, su.oddBadge, su.fromNull].join(' ') + ')');
    ok(su.fromOdd === '{"tier":null,"badge":"expert"}',
       'standingUp: from an unknown rank to expert counts as new (' +
           su.fromOdd + ')');
  } catch (e) {
    ok(false, 'standingUp: callable (' + (e && e.message).slice(0, 200) + ')');
  }

  // ---- The results' medal row: four tiers as their emblems, ALIEN first.
  // Shows the results for a run of time tf [s] and reads the row.
  const medals = (tf) => page.ev(
      `(() => { const S = APEX._settings; S.track = 'pass'; S.bike = 'corsa'; S.mode = 'tt'; APEX.lastFinish = ${
          tf}; APEX.prevBestT = 0; APEX.sub = null; APEX.subArgs = null;
    document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults();
    return [...document.querySelectorAll('#resMedals .medal')].map((m) => ({ k: [...m.classList].filter((c) => c !== 'medal' && c !== 'got').join(' '), got: m.classList.contains('got'), n: m.querySelector('.n').textContent, t: m.querySelector('.t').textContent, color: getComputedStyle(m).color,
      emb: [...((m.querySelector('.logo svg') || {}).classList || [])].find((c) => c !== 'emb' && c.startsWith('emb-')) || null, disc: !!m.querySelector('.disc') })); })()`);
  // The results take the screen as before: the HUD and the start lights go
  // (a ride's are on as it ends).
  const scr = await page.ev(
      `(() => { const S = APEX._settings; S.track = 'pass'; S.bike = 'corsa'; S.mode = 'tt'; APEX.lastFinish = ${
          M.g}; APEX.prevBestT = 0; APEX.sub = null; APEX.subArgs = null;
    for (const id of ['hud', 'lights']) document.getElementById(id).classList.remove('hidden'); document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults();
    const h = (id) => document.getElementById(id).classList.contains('hidden'); return { results: !h('results'), hud: h('hud'), lights: h('lights'), state: APEX.state }; })()`);
  ok(scr.results && scr.hud && scr.lights && scr.state === 'results',
     'the results take the screen: the HUD and the start lights hidden (' +
         JSON.stringify(scr) + ')');
  await page.ev('APEX._ui.toMenu()');
  await sleep(300);
  const COL = {
    a: 'rgb(195, 164, 255)',
    g: 'rgb(230, 190, 90)',
    s: 'rgb(207, 211, 216)',
    b: 'rgb(201, 138, 88)',
  };
  for (const [tf, tag] of [
           [M.g - 0.05, 'a gold run'], [M.a - 0.1, 'an alien run'],
           [M.b + 1, 'a run slower than bronze']]) {
    const md = await medals(tf);
    const F = await page.ev(
        '[AX.formatTime(' + M.a + '), AX.formatTime(' + M.g +
        '), AX.formatTime(' + M.s + '), AX.formatTime(' + M.b + ')]');
    ok(md.map((m) => m.k).join(' ') === 'a g s b' &&
           md.map((m) => m.n).join(' ') === 'ALIEN GOLD SILBER BRONZE' &&
           md.map((m) => m.t).join(' ') === F.join(' '),
       tag + ': four discs ALIEN GOLD SILBER BRONZE with their times (' +
           JSON.stringify(md.map((m) => m.k + ':' + m.n + ':' + m.t)) + ')');
    ok(md.length === 4 && md.every((m) => m.color === COL[m.k]),
       tag + ': ALIEN in the purple, the others in their colours (' +
           md.map((m) => m.k + ' ' + m.color).join(', ') + ')');
    ok(md.length === 4 && md.every((m) => m.got === (tf <= M[m.k])),
       tag + ': each tier lit when the time reaches it (' +
           md.map((m) => m.k + ':' + m.got).join(' ') + ')');
    ok(md.map((m) => m.emb).join(' ') ===
               'emb-alien emb-expert emb-intermediate emb-beginner' &&
           md.every((m) => !m.disc),
       tag +
           ': each tier as its emblem (Alien, Expert, Intermediate, Beginner), no disc left (' +
           md.map((m) => m.k + ':' + m.emb + (m.disc ? '+disc' : ''))
               .join(' ') +
           ')');
  }
  await page.ev('APEX._ui.toMenu()');
  await sleep(300);

  // ---- An open road's run: the moment on the results.
  // An /api/run answer for a kept run of time t [s].
  const RUN = (t, improved) => JSON.stringify({
    ok: true,
    time: t,
    kept: true,
    improved,
    best: Math.round(t * 1000),
    runId: 'r' + Math.round(t * 1000),
    snaps: 2,
    rank: {place: 2, of: 5},
    rankAll: {place: 2, of: 5},
  });
  const T1 = Math.round((M.g - 0.2) * 1000) / 1000;
  // Reads the moment (.res-up) on the results: its text, emblems and
  // animation.
  const UPREAD =
      `(() => { const e = [...document.querySelectorAll('#resOnline .res-up')], u = e[0], tier = u && u.querySelector('.ru-tier'), bd = u && u.querySelector('.ru-badge'), svg = bd && bd.querySelector('svg'), tsvg = tier && tier.querySelector('svg'), a = u ? u.getAnimations() : [], r = u && u.getBoundingClientRect(), L = document.getElementById('rList').getBoundingClientRect(), on = document.getElementById('resOnline');
    return { n: e.length, tier: tier ? tier.textContent : null, badge: bd ? bd.textContent : null, emb: svg ? [...svg.classList].find((k) => k !== 'emb' && k.startsWith('emb-')) || null : null, temb: tsvg ? [...tsvg.classList].find((k) => k !== 'emb' && k.startsWith('emb-')) || null : null, titles: u ? u.querySelectorAll('title').length : 0,
      anims: a.length, progress: a[0] ? a[0].effect.getComputedTiming().progress : null, t0: APEX.sub && APEX.sub.up ? APEX.sub.up.t0 || null : null, age: APEX.sub && APEX.sub.up && APEX.sub.up.t0 ? performance.now() - APEX.sub.up.t0 : null,
      first: !!u && on.firstElementChild === u, inView: !!r && r.top >= 0 && r.bottom <= innerHeight && L.bottom <= innerHeight + 0.5, rest: on.textContent.includes('NEUE BESTZEIT IN DER BESTENLISTE') }; })()`;
  // Sets your standing before, /api/ranks' answer after and /api/run's
  // answer, and a finished run of T1 on the Pass to submit.
  const setup = (before, after, run) => page.ev(
      `(() => { const S = APEX._settings; S.track = 'pass'; S.bike = 'corsa'; S.mode = 'tt'; AX.Online.mine = ${
          before}; window.__ranks = ${after}; window.__run = ${run};
    APEX.lastFinish = ${T1}; APEX.prevBestT = ${
          T1 + 1}; APEX.subArgs = { track: 'pass', bike: 'corsa', time: ${
          T1}, tape: ${TAPE} }; APEX.sub = null; return window.__lmDone; })()`);
  const UP_BEFORE = mine(
      'intermediate',
      {pass: 's', waldring: 'g', waldmoto: 'g', capovento: 'g', mesaroja: 'g'});
  const UP_AFTER = (mode) => JSON.stringify({
    mode,
    p: {
      badge: 'expert',
      tiers: {
        pass: 'g',
        waldring: 'g',
        waldmoto: 'g',
        capovento: 'g',
        mesaroja: 'g',
      },
      bests: {pass: {corsa: T1}},
    },
  });
  try {
    await size(page, 1280, 720);
    // The results on screen, then the server's answer.
    await setup(UP_BEFORE, UP_AFTER('hold'), RUN(T1, true));
    await page.ev(
        `(() => { document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults(); APEX._ui.submitRun(); })()`);
    await page.waitFor('typeof window.__release === "function"', 15000);
    await page.waitFor('APEX.sub && APEX.sub.state === "ok"', 15000);
    ok((await page.ev(UPREAD)).n === 0,
       'open road: no moment before your standing came back');
    const lm0 = await page.ev('window.__lmDone');
    await page.ev('window.__release()');
    await page
        .waitFor(
            'window.__lmDone > ' + lm0 +
                ' && document.querySelector("#resOnline .res-up")',
            10000)
        .catch(() => {});
    const u1 = await page.ev(UPREAD);
    ok(u1.n === 1 && u1.tier === 'GOLD AUF SCHWARZHORNPASS' &&
           u1.badge === 'NEUER RANG: EXPERT' && u1.emb === 'emb-expert' &&
           u1.temb === 'emb-expert' && !u1.titles,
       'open road: one moment, GOLD AUF SCHWARZHORNPASS with Gold\'s emblem (expert) and NEUER RANG: EXPERT with the expert emblem, no <title> (' +
           JSON.stringify(u1) + ')');
    ok(u1.first && u1.rest && u1.inView,
       'open road: the moment first in the online part, above NEUE BESTZEIT, in view with the buttons (' +
           JSON.stringify(u1) + ')');
    ok(u1.t0 != null &&
           (u1.age >= UP_MS ||
            (u1.anims === 1 && u1.progress != null &&
             Math.abs(u1.progress - u1.age / UP_MS) < 0.15)),
       'open road: it plays from the moment it comes in (' + JSON.stringify({
         anims: u1.anims,
         progress: u1.progress,
         age: u1.age && Math.round(u1.age),
       }) + ')');
    // Drawn again 400 ms into it (a board coming in): it goes on where it
    // was. Its clock is set back here, as the results' photo alone takes
    // seconds in a software renderer.
    const u2 = await page.ev(
        `(() => { APEX.sub.up.t0 = performance.now() - 400; APEX._ui.renderSub(); return ${
            UPREAD}; })()`);
    ok(u2.n === 1 && u2.tier === u1.tier && u2.badge === u1.badge,
       'drawn again: still one moment, the same (' +
           JSON.stringify([u2.n, u2.tier, u2.badge]) + ')');
    ok(u2.anims === 1 && u2.progress != null &&
           Math.abs(u2.progress - u2.age / UP_MS) < 0.1 && u2.progress > 0.2,
       'drawn again 400 ms into it: the moment goes on where it was, not from the start (' +
           JSON.stringify(
               {age: u2.age && Math.round(u2.age), progress: u2.progress}) +
           ')');
    const u2b = await page.ev(
        `(() => { APEX._ui.showResults(); return ${UPREAD}; })()`);
    ok(u2b.n === 1 && u2b.tier === u1.tier &&
           (u2b.anims === 0 ||
            (u2b.anims === 1 && u2b.progress != null &&
             Math.abs(u2b.progress - Math.min(1, u2b.age / UP_MS)) < 0.1)),
       'the results shown again: one moment, going on or standing still, never from the start (' +
           JSON.stringify({
             n: u2b.n,
             anims: u2b.anims,
             progress: u2b.progress,
             age: u2b.age && Math.round(u2b.age),
           }) +
           ')');
    // Later, a board coming in: it stands still.
    await page
        .waitFor(
            'APEX.sub && APEX.sub.up && APEX.sub.up.t0 && performance.now() - APEX.sub.up.t0 > ' +
                (UP_MS + 400),
            10000)
        .catch(() => {});
    await page.ev('APEX._board["pass|all"].t = 0; APEX._ui.showResults()');
    await page
        .waitFor(
            '!APEX._board["pass|all"].loading && APEX._board["pass|all"].t > 0',
            10000)
        .catch(() => {});
    await sleep(200);
    const u3 = await page.ev(UPREAD);
    ok(u3.n === 1 && u3.tier === u1.tier && u3.badge === u1.badge &&
           u3.anims === 0,
       'a board coming in later: one moment, standing still, not played again (' +
           JSON.stringify([u3.n, u3.anims, u3.progress]) + ')');
    // Your own row on the results' board: the emblem your standing has now
    // (expert), not the board's row a minute old (intermediate).
    const own = await page.ev(
        `(() => { const rows = [...document.querySelectorAll('#resOnline table.board tr')].filter((r) => r.querySelector('.emb-slot')), em = (r) => { const s = r.querySelector('.emb-slot svg'); return s ? [...s.classList].find((k) => k !== 'emb' && k.startsWith('emb-')) : null; };
      const me = rows.find((r) => r.classList.contains('me')); return { me: me ? em(me) : 'no own row', board: ((APEX._board['pass|all'].j || { rows: [] }).rows.find((r) => r.me) || {}).badge, others: rows.filter((r) => r !== me).map((r) => em(r) || '-').join(' ') }; })()`);
    ok(own.me === 'emb-expert' && own.board === 'intermediate' &&
           own.others === 'emb-alien emb-expert -',
       'the results\' board: your own row with the emblem your standing has now (expert, the board\'s row says intermediate), the others as their rows say (' +
           JSON.stringify(own) + ')');
    await shot(page, 'ranks-moment-1280.png');
    // Smaller windows: the buttons in view, each line of the moment whole on
    // one line, inside the results' column.
    for (const [w, h] of [[900, 600], [640, 360]]) {
      await size(page, w, h);
      const z = await page.ev(
          `(() => { APEX._ui.renderSub(); const u = document.querySelector('#resOnline .res-up'), L = document.getElementById('rList').getBoundingClientRect(), m = document.querySelector('#results .res-main').getBoundingClientRect();
        if (!u) return null; const lines = [...u.children].map((d) => { const r = d.getBoundingClientRect(), lh = parseFloat(getComputedStyle(d).lineHeight); return { whole: d.scrollWidth <= d.clientWidth + 0.5 && r.right <= m.right + 0.5, one: r.height <= Math.max(lh, d.querySelector('.emb-slot') ? d.querySelector('.emb-slot').getBoundingClientRect().height : 0) + 1 }; });
        return { lines, buttons: L.bottom <= innerHeight + 0.5 && L.top >= 0 }; })()`);
      ok(!!z && z.buttons && z.lines.length === 2 &&
             z.lines.every((l) => l.whole && l.one),
         w + 'x' + h +
             ': the results with the moment: its lines whole on one line each, the buttons in view (' +
             JSON.stringify(z) + ')');
      if (w === 640) await shot(page, 'ranks-moment-640.png');
    }
    await size(page, 1280, 720);
    await page.ev('APEX._ui.toMenu()');
    await sleep(300);

    // The answer while the results are not shown yet (the 2.6 s after the
    // line): it plays once they are.
    await setup(UP_BEFORE, UP_AFTER('ok'), RUN(T1, true));
    const lm1 = await page.ev('window.__lmDone');
    await page.ev('APEX._ui.submitRun()');
    await page.waitFor('window.__lmDone > ' + lm1, 15000).catch(() => {});
    await sleep(200);
    const h1 = await page.ev(
        `(() => ({ state: APEX.state, up: APEX.sub && APEX.sub.up ? JSON.stringify({ tier: APEX.sub.up.tier, badge: APEX.sub.up.badge }) : null, t0: APEX.sub && APEX.sub.up ? APEX.sub.up.t0 || null : null }))()`);
    ok(h1.state !== 'results' && h1.up === '{"tier":"g","badge":"expert"}' &&
           !h1.t0,
       'before the results show: the moment known, not started (' +
           JSON.stringify(h1) + ')');
    await sleep(UP_MS + 300);
    const h2 = await page.ev(
        `(() => { document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults(); return ${
            UPREAD}; })()`);
    ok(h2.n === 1 && h2.tier === 'GOLD AUF SCHWARZHORNPASS' && h2.anims === 1 &&
           h2.progress != null && h2.progress < 0.3,
       'the results shown after the answer: the moment plays from its start then (' +
           JSON.stringify([h2.n, h2.anims, h2.progress]) + ')');
    await page.ev('APEX._ui.toMenu()');
    await sleep(300);

    // No better standing: no moment.
    const same = mine('expert', {
      pass: 'g',
      waldring: 'g',
      waldmoto: 'g',
      capovento: 'g',
      mesaroja: 'g',
    });
    await setup(same, UP_AFTER('ok'), RUN(T1, true));
    const lm2 = await page.ev('window.__lmDone');
    await page.ev(
        `(() => { document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults(); APEX._ui.submitRun(); })()`);
    await page
        .waitFor(
            'window.__lmDone > ' + lm2 +
                ' && APEX.sub && APEX.sub.state === "ok"',
            15000)
        .catch(() => {});
    await sleep(300);
    const n1 = await page.ev(UPREAD);
    ok(n1.n === 0 && n1.rest,
       'the same standing after the run: no moment, the rest as before (' +
           JSON.stringify([n1.n, n1.rest]) + ')');
    await page.ev('APEX._ui.toMenu()');
    await sleep(300);

    // /api/ranks failing: no moment, your standing as it was, no error.
    await setup(UP_BEFORE, JSON.stringify({mode: 503, p: {}}), RUN(T1, true));
    const lm3 = await page.ev('window.__lmDone');
    const ex0 = exceptions(page).length;
    await page.ev(
        `(() => { document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults(); APEX._ui.submitRun(); })()`);
    await page
        .waitFor(
            'window.__lmDone > ' + lm3 +
                ' && APEX.sub && APEX.sub.state === "ok"',
            15000)
        .catch(() => {});
    await sleep(300);
    const f1 = await page.ev(UPREAD);
    const fm = await page.ev('AX.Online.mine && AX.Online.mine.badge');
    ok(f1.n === 0 && f1.rest && fm === 'intermediate' &&
           exceptions(page).length === ex0,
       '/api/ranks at 503: no moment, your standing as it was, no error (' +
           JSON.stringify([f1.n, fm]) + ')');
    await page.ev('APEX._ui.toMenu()');
    await sleep(300);

    // A run that is no new best: nothing asked.
    await setup(UP_BEFORE, UP_AFTER('ok'), RUN(T1, false));
    const rk0 = (await page.ev(
        'window.__asked.filter((s) => s.includes("/api/ranks")).length'));
    const runs0 = await page.ev('window.__runs');
    await page.ev(
        `(() => { document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults(); APEX._ui.submitRun(); })()`);
    await page
        .waitFor(
            'window.__runs > ' + runs0 +
                ' && APEX.sub && APEX.sub.state === "ok"',
            15000)
        .catch(() => {});
    await sleep(500);
    const o1 = await page.ev(UPREAD);
    const rk1 = await page.ev(
        'window.__asked.filter((s) => s.includes("/api/ranks")).length');
    ok(o1.n === 0 && rk1 === rk0,
       'a run that is no new best: no moment, /api/ranks not asked (' +
           JSON.stringify([o1.n, rk1 - rk0]) + ')');
    await page.ev('APEX._ui.toMenu()');
    await sleep(300);
  } catch (e) {
    ok(false,
       'open road: ran through (' + (e && e.message).slice(0, 300) + ')');
    try {
      await page.ev('APEX._ui.toMenu()');
    } catch (e2) { /* as it is */
    }
  }

  // ---- A circuit's lap: the lap's toast, then the moment's.
  try {
    const TL = Math.round((MW.g - 0.3) * 1000) / 1000;
    await page.ev(
        `(() => { const S = APEX._settings; S.track = 'waldring'; S.bike = 'corsa'; AX.Online.mine = ${
            mine('intermediate', {
              pass: 'g',
              waldring: 's',
              waldmoto: 'g',
              capovento: 'g',
              mesaroja: 'g',
            })};
      window.__ranks = ${JSON.stringify({
          mode: 'ok',
          p: {
            badge: 'expert',
            tiers: {
              pass: 'g',
              waldring: 'g',
              waldmoto: 'g',
              capovento: 'g',
              mesaroja: 'g',
            },
            bests: {waldring: {corsa: TL}},
          },
        })};
      window.__run = { ok: true, time: ${
            TL}, kept: true, improved: true, best: ${
            Math.round(
                TL *
                1000)}, runId: 'w1', snaps: 1, chain: 'c1', at: 12, rank: { place: 3, of: 9 }, rankAll: { place: 3, of: 9 } };
      window.__toasts = []; const e = document.getElementById('toast'), t0 = performance.now(); if (window.__mo) window.__mo.disconnect();
      window.__mo = new MutationObserver(() => { const L = window.__toasts, s = { t: Math.round(performance.now() - t0), text: e.textContent, cls: e.className }, p = L[L.length - 1]; if (!p || p.text !== s.text || p.cls !== s.cls) L.push(s); });
      window.__mo.observe(e, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      APEX.chain = { token: null, at: 0, q: [{ lap: 1, time: ${
            TL}, k: 12, best: true }], busy: false, broken: false, tries: 0, tape: ${
            TAPE}, track: 'waldring', bike: 'corsa', best: Infinity };
      APEX._ui.chainPump(); })()`);
    const LAP = 'BESTENLISTE · Platz 3 von 9';
    const UPT = 'GOLD AUF WALDRING · NEUER RANG: EXPERT';
    await page
        .waitFor(
            `(() => { const L = window.__toasts, i = L.findIndex((s) => s.text === ${
                JSON.stringify(
                    UPT)} && s.cls.includes('show')); return i >= 0 && L.slice(i + 1).some((s) => !s.cls.includes('show') || s.text !== ${
                JSON.stringify(UPT)}); })()`,
            20000)
        .catch(() => {});
    const L = await page.ev('window.__mo.disconnect(), window.__toasts');
    const c = await page.ev(
        '({ q: APEX.chain && APEX.chain.q.length, token: APEX.chain && APEX.chain.token })');
    const iL = L.findIndex((s) => s.text === LAP && s.cls.includes('show'));
    const iU = L.findIndex((s) => s.text === UPT && s.cls.includes('show'));
    const tL = iL >= 0 ? L[iL].t : null;
    const tU = iU >= 0 ? L[iU].t : null;
    const between = iL >= 0 && iU > iL ?
        L.slice(iL, iU).filter((s) => s.t < tL + 2200) :
        [];
    ok(c.q === 0 && c.token === 'c1',
       'circuit: the lap taken, the chain goes on (' + JSON.stringify(c) + ')');
    ok(iL >= 0 && iU > iL && tU - tL >= 2200,
       'circuit: the lap\'s toast first, the moment\'s after about 2.3 s (' +
           JSON.stringify({lap: tL, up: tU}) + ')');
    ok(between.length > 0 &&
           between.every((s) => s.text === LAP && s.cls.includes('show')),
       'circuit: the lap\'s toast stays until then, nothing over it (' +
           JSON.stringify(between) + ')');
    const end = iU >= 0 ?
        L.slice(iU + 1).find((s) => s.text !== UPT || !s.cls.includes('show')) :
        null;
    ok(iU >= 0 && L[iU].cls.includes('purple') && !!end && end.t - tU >= 3300,
       'circuit: the moment\'s toast purple, for about 3.5 s (' +
           JSON.stringify({up: L[iU], end}) + ')');
    await page.ev('APEX.chain = null; APEX._settings.track = "pass"');
  } catch (e) {
    ok(false, 'circuit: ran through (' + (e && e.message).slice(0, 300) + ')');
  }

  // ---- FAHREN's track card: the next goal for the chosen bike.
  // Reads the next goal (.tk-next), where it sits in the card, the weather
  // row and START.
  const CARD =
      `(() => { APEX._ms.tab = 'fahren'; APEX._ms.row = 'start'; APEX._ui.renderMain(); const c = document.querySelector('#mMain .tk-card'), e = c && c.querySelector('.tk-next'), wx = document.querySelector('#mMain .mm-weather'), col = document.getElementById('mLeft'), st = document.querySelector('#mMain .act-start');
    if (!e) return { missing: true }; const r = e.getBoundingClientRect(), rc = c.getBoundingClientRect(), rw = wx.getBoundingClientRect(), rl = col.getBoundingClientRect(), rs = st.getBoundingClientRect(), f = c.querySelector('.tk-facts').getBoundingClientRect(), tb = c.querySelector('.tb'), tbs = tb && getComputedStyle(tb).display !== 'none';
    const shown = getComputedStyle(e).display !== 'none' && r.height > 0;
    return { text: e.textContent, h: Math.round(r.height * 10) / 10, shown, whole: e.scrollWidth <= e.clientWidth + 0.5, medal: [...e.querySelectorAll('b')].map((b) => b.className).join(' '),
      inCard: !shown || (r.left >= rc.left - 0.5 && r.right <= rc.right + 0.5 && r.top >= f.bottom - 0.5 && (!tbs || r.bottom <= tb.getBoundingClientRect().top + 0.5)),
      after: e.previousElementSibling && e.previousElementSibling.classList.contains('tk-facts'), wxIn: rw.bottom <= rl.bottom + 0.5 && rw.top >= rc.bottom - 0.5 && rw.top >= 0 && rw.bottom <= innerHeight,
      startClear: rs.top >= rw.bottom - 0.5 && rs.bottom <= innerHeight + 0.5 }; })()`;
  // This browser's record t [s] in the chosen weather (0: none, either
  // weather).
  const rec = (t) => page.ev(
      `(() => { const S = APEX._settings, w = AX.weatherOf(S.sky); for (const x of ['dry', 'wet']) localStorage.removeItem(AX.recKey(S.track, S.bike, x, () => '')); if (${
          t} > 0) localStorage.setItem(AX.recKey(S.track, S.bike, w, () => ''), JSON.stringify({ t: ${
          t}, v: 6 })); return true; })()`);
  // The server's best on the Pass for CORSA (undefined: none).
  const server = (best) => page.ev(
      `(() => { AX.Online.mine = { badge: 'intermediate', tiers: {}, bests: ${
          best === undefined ? '{}' :
                               '{ pass: { corsa: ' + JSON.stringify(best) +
                  ' } }'}, t: Date.now() }; return true; })()`);
  try {
    await page.ev(
        'APEX._settings.track = "pass"; APEX._settings.bike = "corsa"; APEX._settings.sky = "violet"; APEX._ui.goScr("main")');
    const cases = [
      ['no time', null, undefined, 'CORSA · BRONZE bei ' + fmt1(M.b), 'tn-b'],
      [
        'a record 0.8 s over Gold',
        M.g + 0.8,
        undefined,
        'CORSA · 0.8 s bis GOLD',
        'tn-g',
      ],
      [
        'a record 0.71 s over Gold (up to 0.8)',
        M.g + 0.71,
        undefined,
        'CORSA · 0.8 s bis GOLD',
        'tn-g',
      ],
      [
        'a record 0.79 s over Silver',
        M.s + 0.79,
        undefined,
        'CORSA · 0.8 s bis SILBER',
        'tn-s',
      ],
      [
        'a record 5.04 s slower than Bronze',
        M.b + 5.04,
        undefined,
        'CORSA · 5.1 s bis BRONZE',
        'tn-b',
      ],
      [
        'a record at Gold',
        M.g,
        undefined,
        'CORSA · ' + (Math.ceil((M.g - M.a) * 10 - 1e-6) / 10).toFixed(1) +
            ' s bis ALIEN',
        'tn-a',
      ],
      [
        'the server\'s best faster than the record',
        M.g + 0.71,
        M.g + 0.3,
        'CORSA · 0.3 s bis GOLD',
        'tn-g',
      ],
      [
        'the server\'s best slower than the record',
        M.g + 0.71,
        M.g + 2,
        'CORSA · 0.8 s bis GOLD',
        'tn-g',
      ],
      [
        'the server\'s best alone',
        null,
        M.s + 0.05,
        'CORSA · 0.1 s bis SILBER',
        'tn-s',
      ],
      [
        'the server\'s best not a number',
        M.g + 0.71,
        String(M.g - 5),
        'CORSA · 0.8 s bis GOLD',
        'tn-g',
      ],
    ];
    let hText = null;
    for (const [tag, t, best, want, cls] of cases) {
      await rec(t || 0);
      await server(best);
      const r = await page.ev(CARD);
      ok(!r.missing && r.text === want && r.medal === cls && r.shown &&
             r.whole && r.after,
         'the next goal, ' + tag + ': ' + JSON.stringify(want) + ' (' +
             JSON.stringify(r) + ')');
      if (r.h) hText = r.h;
    }
    await rec(M.a - 0.1);
    await server(undefined);
    const ra = await page.ev(CARD);
    ok(!ra.missing && ra.text === 'CORSA · ALIEN geholt' &&
           ra.medal === 'tn-a' && ra.shown && hText != null &&
           Math.abs(ra.h - hText) <= 0.5,
       'the next goal at Alien: ALIEN geholt with its disc, the same height (' +
           JSON.stringify({h: ra.h, hText, text: ra.text, medal: ra.medal}) +
           ')');
    await rec(M.a - 0.1);
    await server(M.a + 3);
    const rb = await page.ev(CARD);
    ok(rb.text === 'CORSA · ALIEN geholt',
       'the next goal at Alien here, the server\'s best slower: still ALIEN geholt (' +
           JSON.stringify(rb.text) + ')');
    // No server best (offline, nothing known): this browser's records in
    // either weather, the faster; the tiers do not depend on the weather
    // (spec G).
    const recW = (dry, wet) => page.ev(
        `(() => { const S = APEX._settings; for (const [x, t] of [['dry', ${
            dry}], ['wet', ${
            wet}]]) { const k = AX.recKey(S.track, S.bike, x, () => ''); if (t > 0) localStorage.setItem(k, JSON.stringify({ t, v: 6 })); else localStorage.removeItem(k); } return true; })()`);
    const toAlien = 'CORSA · ' +
        (Math.ceil((M.g - M.a) * 10 - 1e-6) / 10).toFixed(1) + ' s bis ALIEN';
    for (const [tag, sky, dry, wet, want] of [
             [
               'NASS chosen, a record at Gold in the dry only',
               'rain',
               M.g,
               0,
               toAlien,
             ],
             [
               'ABENDSONNE chosen, a record 0.71 s over Gold in the wet only',
               'violet',
               0,
               M.g + 0.71,
               'CORSA · 0.8 s bis GOLD',
             ],
             [
               'NASS chosen, both: the faster, the dry one',
               'rain',
               M.g + 0.71,
               M.s + 0.79,
               'CORSA · 0.8 s bis GOLD',
             ],
             [
               'ABENDSONNE chosen, both: the faster, the wet one',
               'violet',
               M.s + 0.79,
               M.g,
               toAlien,
             ]]) {
      await recW(dry, wet);
      await page.ev(
          'AX.Online.mine = null; APEX._settings.sky = ' + JSON.stringify(sky) +
          '; true');
      const r = await page.ev(CARD);
      ok(r.text === want,
         'the next goal without a server best, ' + tag + ': ' +
             JSON.stringify(want) + ' (' + JSON.stringify(r.text) + ')');
    }
    await recW(0, 0);
    await page.ev('APEX._settings.sky = "violet"; true');
    await rec(M.g + 0.71);
    await server(undefined);
    // English.
    await page.ev('APEX._settings.lang = "en"; APEX._ui.goScr("main")');
    const en1 = await page.ev(CARD);
    await rec(0);
    const en2 = await page.ev(CARD);
    ok(en1.text === 'CORSA · 0.8 s to GOLD' &&
           en2.text === 'CORSA · BRONZE at ' + fmt1(M.b),
       'English: ' + JSON.stringify([en1.text, en2.text]));
    const mdEn = await medals(M.g - 0.05);
    ok(mdEn.map((m) => m.n).join(' ') === 'ALIEN GOLD SILVER BRONZE',
       'English: the medal row ALIEN GOLD SILVER BRONZE (' +
           mdEn.map((m) => m.n).join(' ') + ')');
    const upEn = await page.ev(
        `(() => { APEX.subArgs = { track: 'pass', bike: 'corsa', time: ${
            T1}, tape: null }; APEX.sub = { state: 'ok', r: JSON.parse(${
            JSON.stringify(RUN(
                T1,
                true))}), up: { tier: 'g', badge: 'expert', track: 'pass' } };
      APEX._ui.showResults(); const u = document.querySelector('#resOnline .res-up'); return u ? [...u.children].map((d) => d.textContent) : null; })()`);
    ok(JSON.stringify(upEn) ===
           JSON.stringify(['GOLD ON SCHWARZHORNPASS', 'NEW RANK: EXPERT']),
       'English: the moment ' + JSON.stringify(upEn));
    await page.ev('APEX._ui.toMenu()');
    await sleep(300);
    await page.ev('APEX._settings.lang = "de"; APEX._ui.goScr("main")');
    // It slides with the card's other parts.
    await rec(M.g + 0.71);
    const sl = await page.ev(
        `(() => { APEX._ms.tab = 'fahren'; APEX._ms.tkDir = 1; APEX._ui.renderMain(); const e = document.querySelector('#mMain .tk-next'), f = document.querySelector('#mMain .tk-facts'); return [e ? e.getAnimations().length : -1, f ? f.getAnimations().length : -1]; })()`);
    ok(sl[0] >= 1 && sl[1] >= 1,
       'a change of track: the next goal slides in with the facts (' +
           JSON.stringify(sl) + ')');
    await sleep(400);
    // Sizes: whole and inside the card, the weather row in the column, START
    // clear; the longest text of every bike.
    for (const [w, h] of [
             [1280, 720], [900, 600], [960, 540], [800, 600], [640, 360]]) {
      await size(page, w, h);
      await rec(M.g + 0.71);
      const r = await page.ev(CARD);
      if (h > 520) {
        ok(r.shown && r.whole && r.inCard && r.wxIn && r.startClear,
           w + 'x' + h +
               ': the next goal whole, inside the card, the weather row inside the left column, START clear (' +
               JSON.stringify(r) + ')');
      } else {
        ok(!r.shown && r.wxIn && r.startClear,
           w + 'x' + h +
               ': the next goal hidden (no room), the weather row and START in view (' +
               JSON.stringify(r) + ')');
      }
      if (w === 1280) await shot(page, 'ranks-next-1280.png');
      if (w === 640) await shot(page, 'ranks-next-640.png');
      if (h > 520) {
        // Every bike with no time (BRONZE bei ...), and the widest a line
        // gets: TEMPESTA (the longest short name) 123.4 s from Bronze (as the
        // server's best, so on every track). At these sizes every line
        // shows: one away for want of room (game.js nextFit,
        // .tk-next.no-room) fails, as it was never measured.
        const wide = await page.ev(
            `(() => { const S = APEX._settings, b0 = S.bike, t0 = S.track, m0 = AX.Online.mine, out = [], far = [], away = [];
          const look = (tr, b) => { APEX._ms.tab = 'fahren'; APEX._ui.renderMain(); const e = document.querySelector('#mMain .tk-next'), c = document.querySelector('#mMain .tk-card').getBoundingClientRect(), r = e.getBoundingClientRect();
            if (getComputedStyle(e).display === 'none') away.push(tr + '/' + b); if (!(e.scrollWidth <= e.clientWidth + 0.5) || r.right > c.right + 0.5) out.push(tr + '/' + b + ': ' + e.textContent + ' ' + e.clientWidth + '/' + e.scrollWidth); return e.textContent; };
          for (const tr of ['oberjoch', 'kesselberg', 'pass']) {
            for (const b of AX.BIKE_ORDER) { S.track = tr; S.bike = b; AX.Online.mine = null; look(tr, b); }
            S.bike = 'tempesta'; AX.Online.mine = { badge: 'beginner', tiers: {}, bests: { [tr]: { tempesta: AX.Medals.times('tempesta', tr).b + 123.4 } }, t: Date.now() }; far.push(look(tr, 'tempesta 123.4 s'));
          }
          S.bike = b0; S.track = t0; AX.Online.mine = m0; APEX._ui.renderMain(); return { out, far, away }; })()`);
        ok(!wide.out.length && !wide.away.length && wide.far.length === 3 &&
               wide.far.every((t) => t === 'TEMPESTA · 123.4 s bis BRONZE'),
           w + 'x' + h +
               ': every bike\'s next goal shown and whole on the real roads and the Pass (no time; TEMPESTA 123.4 s from Bronze: the widest)' +
               (wide.out.length ? ' (' + wide.out.join(', ') + ')' : '') +
               ' (' + JSON.stringify(wide.far) +
               (wide.away.length ? ', away for want of room, not measured: ' +
                        wide.away.join(' ') :
                                   '') +
               ')');
      }
    }
    await size(page, 1280, 720);
  } catch (e) {
    ok(false,
       'the track card: ran through (' + (e && e.message).slice(0, 300) + ')');
  }

  // ---- Wide, low windows: the next goal never pushes the weather row onto
  // the footer's keys or out of the left column. Your place far down the
  // board (DU · 12 under the top 3), alone and as a guest (a lobby of four
  // put into the page, no channel: the host's card, locked, with its note).
  //
  // LOBBY4 makes you a guest in that lobby (true when you are not the host);
  // LEAVE takes you out of it, back to the main screen.
  const LOBBY4 = `(() => { const L = AX.Online.Lobby;
    const P = (id, name, bike, x) => Object.assign({ id, name, bike, joined: 0, st: 'lobby', ready: false, race: 0, best: null, wet: false, dev: 'keys' }, x);
    const ps = [P('p1', 'Maximilian Huber', 'duetto', { joined: 1, best: 101234, wet: true, dev: 'ps', track: 'pass', laps: 3, sky: 'violet' }), P('p2', ${
      JSON.stringify(
          NAME)}, 'saetta', { joined: 2, ready: true, best: 99999, wet: true, dev: 'xbox' }),
      P('p3', 'Annegret Schulze', 'duetto', { joined: 3, watch: true, dev: 'switch' }), P('p4', 'Ottokar Brennecke', 'saetta', { joined: 4, dev: 'generic', best: 75500, wet: true })];
    L.status = 'in'; L.code = 'TESTA'; L.meta = Object.assign({}, ps[0]); L.peers = {}; for (const p of ps) L.peers[p.id] = p; APEX._ms.endedRace = 0; APEX._ui.goScr('lobby');
    L.meta = Object.assign({}, L.peers.p2); APEX._ui.renderMain(); return !L.isHost(); })()`;
  const LEAVE =
      '(() => { const L = AX.Online.Lobby; L.status = "off"; L.code = null; L.meta = null; L.peers = {}; APEX._ui.goScr("main"); return true; })()';
  // The weather row as drawn (away: with the next goal forced out of the
  // page, to know where the row stands without it): inside the left column,
  // its words and icons against the footer's keys (each hint: its keys and
  // word) and START, in the window.
  const ROOM = (away) => `(() => { let s = document.getElementById('__away'); if (${
      away} && !s) { s = document.createElement('style'); s.id = '__away'; s.textContent = '#mMain .tk-next { display: none !important; }'; document.head.appendChild(s); } if (!${
      away} && s) s.remove();
    APEX._ms.tab = 'fahren'; APEX._ms.row = 'start'; APEX._ui.renderMain();
    const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none', R = (e) => e.getBoundingClientRect(), over = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
    const e = document.querySelector('#mMain .tk-next'), wx = document.querySelector('#mMain .mm-weather'), foot = document.getElementById('mFoot'), du = document.querySelector('#mMain .tk-card .tb .tb-me');
    const rw = R(wx), rl = R(document.getElementById('mLeft')), rs = R(document.querySelector('#mMain .act-start'));
    const marks = [...wx.querySelectorAll('em, .wx-i')].map(R).filter((r) => r.width > 0 && r.height > 0), keys = vis(foot) ? [...foot.querySelectorAll('span, kbd')].map(R).filter((r) => r.width > 0 && r.height > 0) : [];
    return { shown: vis(e) && R(e).height > 0, du: du ? du.textContent : null, locked: !!document.querySelector('#mMain .tk-card.locked .lock-note'), wxB: Math.round(rw.bottom * 10) / 10, colB: Math.round(rl.bottom * 10) / 10,
      footT: vis(foot) ? Math.round(R(foot).top * 10) / 10 : null, inCol: rw.bottom <= rl.bottom + 0.5, keysHit: marks.some((a) => keys.some((b) => over(a, b))), startClear: !over(rw, rs), inWin: rw.top >= 0 && rw.bottom <= innerHeight }; })()`;
  try {
    await page.ev(
        'window.__far = true; for (const k in APEX._board) APEX._board[k].t = 0; const S = APEX._settings; S.track = "pass"; S.bike = "tempesta"; S.sky = "violet"; AX.Online.mine = null; APEX._ui.goScr("main"); true');
    await page.waitFor(
        '(() => { const B = APEX._board["pass|all"]; return !!(B && B.j && B.j.me && B.j.me.place === 12); })()',
        15000);
    for (const [who, w, h] of [
             ['solo', 1280, 580], ['solo', 1920, 600], ['guest', 1280, 600],
             ['guest', 1366, 600], ['solo', 1280, 720], ['guest', 1280, 720]]) {
      await size(page, w, h);
      await page.ev(who === 'guest' ? LOBBY4 : LEAVE);
      const r0 = await page.ev(ROOM(true));
      const r = await page.ev(ROOM(false));
      const tag = w + 'x' + h + ' ' + who + ': ';
      ok(/^DU · 12/.test(r.du || '') && (who === 'solo' || r.locked),
         tag + 'your place under the top 3 (' + JSON.stringify(r.du) + ')' +
             (who === 'guest' ? ', the host\'s card locked with its note' :
                                ''));
      ok(!r.keysHit && r.startClear && r.inWin,
         tag +
             'the weather row\'s words and icons clear of the footer\'s keys and START, in the window (' +
             JSON.stringify(r) + ')');
      ok(r.inCol || (!r0.inCol && !r.shown && Math.abs(r.wxB - r0.wxB) <= 0.5),
         tag +
             'the weather row inside the left column - or, where it is not even without the next goal, the line away and the row where it stands without it (' +
             JSON.stringify({drawn: r, without: r0}) + ')');
      if (h === 720) {
        ok(r.shown && r.inCol,
           tag +
               'the next goal shows, the weather row inside the left column (' +
               JSON.stringify(r) + ')');
      }
      if (shots && who === 'solo' && w === 1280 && h === 580) {
        await shot(page, 'ranks-next-du12-1280x580.png');
      }
      if (shots && who === 'guest' && w === 1366) {
        await shot(page, 'ranks-next-guest-1366x600.png');
      }
    }
  } catch (e) {
    ok(false,
       'wide, low windows: ran through (' + (e && e.message).slice(0, 300) +
           ')');
  } finally {
    try {
      await page.ev(LEAVE);
      await page.ev(
          'window.__far = false; for (const k in APEX._board) APEX._board[k].t = 0; APEX._settings.bike = "corsa"; true');
      await size(page, 1280, 720);
    } catch (e) { /* as it is */
    }
  }

  // ---- What was asked: public ids only.
  const asked = await page.ev('window.__asked.slice()');
  const rk = asked.filter((s) => s.includes('/api/ranks'));
  ok(rk.length >= 4 && rk.every((s) => s.endsWith('/api/ranks?ids=' + ME)),
     '/api/ranks asked with your public id alone (' + rk.length + ' asks)');
  ok(!asked.some((s) => s.includes(SECRET)),
     'no secret in any request\'s address');
  ok(!exceptions(page).length,
     'no exception in the page (' + exceptions(page).join(' | ').slice(0, 400) +
         ')');
} catch (e) {
  ok(false, 'ran through: ' + (e && e.message));
} finally {
  try {
    if (page) await page.close();
  } catch (e) { /* closed */
  }
  srv.stop();
}
console.log(fails ? fails + ' FAIL' : 'ranks moment checks passed');
process.exit(fails ? 1 : 0);
