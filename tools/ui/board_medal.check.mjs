/**
 * @fileoverview Check: the medal of each time on the leaderboards (a board's
 * rows carry the rank emblem before the name; the medal the time itself
 * earns, AX.Medals on the row's bike and the board's track, sits before the
 * time as a small disc in the medal's colour, so the two are not taken for
 * one another).
 *
 * The real game runs in headless Chrome (sound off). The server is a stand-in
 * inside the page:
 * - /api/config answers.
 * - /api/board on the Pass answers six rows: an Alien time (SAETTA: Gold on
 *   the chosen CORSA), a Gold one (Bea, rank intermediate), yours a Silver
 *   one (1:10.706 on the CORSA, rank beginner: the case that started it), a
 *   Bronze one in the wet (also the wet record), one with no medal and a
 *   Bronze one on the STRADA without a rank (none on the CORSA). On Waldring
 *   three rows and your place 77 of 80 below them, with no bike (as
 *   api/board.js sends it).
 * - /api/ranks answers your id as beginner, your server best the CORSA's
 *   1:10.706 on the Pass.
 * - /api/challenge answers this week (js/challenge.js, a counted one) with
 *   four places on its combination's medal times: gold, silver, none, and
 *   yours (silver) below them; the week before's winner Gold on the Pass.
 *
 * Checks (DE; 1440x900, 1280x720, 640x360):
 * - FAHREN's small board (.fb-prev), the track card's top 3 (.tk-card .tb),
 *   ZEITFAHREN's board (.pg-board) and the results board (#resOnline): one
 *   .md-slot in each row's time cell, md-a / md-g / md-s / md-b exactly where
 *   the time earns it, empty (no class, no tooltip) where it earns none, its
 *   tooltip MEDAILLE: <the medal>; no svg in it and not an .emb-slot; the
 *   slots of one width (the times in line); the cell's text the time alone;
 *   the time not cut; the slots 6 px wide at least.
 * - The track card: the wet record's line Bronze (its STRADA); the next
 *   medal (GOLD) with its disc.
 * - The results board on the Pass while the chosen track is Waldring (its
 *   own track's medals); the moment's new Silver: its emblem's tooltip
 *   MEDAILLE: SILBER, not the rank's.
 * - The rank emblems keep their place before the names, their tooltip
 *   RANG: <the rank>.
 * - Waldring: your own lines (FAHREN's pinned row, the card's DU line,
 *   ZEITFAHREN's .bb-me) carry an empty slot while the bike is not known
 *   (all bikes, no record in this browser), Silver on the CORSA's board,
 *   and Silver on all bikes once the server's CORSA best (AX.Online.mine)
 *   or this browser's CORSA record is that time. Your line's disc under the
 *   rows' (1440, 1280, 1024, 640 wide).
 * - WOCHE: the week's page and FAHREN's week list the same, on the week's
 *   bike and track; your line's disc under the rows'; the card's winner of
 *   the week before Gold.
 * - English: MEDAL: SILVER, RANK: BEGINNER.
 * - No exception in the page.
 *
 * SHOTS=dir writes medal-fahren-<w>.png and medal-zeitfahren-<w>.png (1440,
 * 1280), medal-woche-1280.png and medal-alien-card.png. Exits 1 if a check
 * fails:
 *
 *     node tools/ui/board_medal.check.mjs < /dev/null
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
const shot = async (page, name) => {
  if (!shots) return;
  fs.mkdirSync(shots, {recursive: true});
  await sleep(400);
  await page.shot(path.join(shots, name));
};
const ME = '0b5a4c1e-1111-4222-8333-944455556666';
const SECRET = 'c0ffee12'.repeat(6);
const NAME = 'Benedikt';
// The Pass's rows: [name, bike, weather, time, badge, the time's medal].
// Medal times on the Pass (js/medals.js): CORSA a 62.8 g 69.7 s 75.8 b 88,
// STRADA b 89.2, SAETTA a 63.5. Ace and Eva tell the row's bike from the
// chosen one (the CORSA): Gold and none on it.
const ROWS = [
  ['Ace', 'saetta', 'dry', 62.9, 'alien', 'a'],
  ['Bea', 'corsa', 'dry', 69.5, 'intermediate', 'g'],
  [NAME, 'corsa', 'dry', 70.706, 'beginner', 's'],
  ['Cid', 'strada', 'wet', 80, 'expert', 'b'],
  ['Dot', 'corsa', 'dry', 95, 'intermediate', null],
  ['Eva', 'strada', 'dry', 89, null, 'b'],
];
const WANT = Object.fromEntries(ROWS.map((r, i) => [i + 1, r[5]]));
const RANK = {
  1: 'RANG: ALIEN',
  2: 'RANG: INTERMEDIATE',
  3: 'RANG: BEGINNER',
  4: 'RANG: EXPERT',
  5: 'RANG: INTERMEDIATE',
  6: null,
};
const MEDAL = {
  a: 'ALIEN',
  g: 'GOLD',
  s: 'SILBER',
  b: 'BRONZE',
};
// Waldring: CORSA s 70.5, g 64.8: 66 is Silver.
const FAR = 66;
const STAND_IN = `(() => {
  const real = window.fetch.bind(window);
  const json = (o, st) => Promise.resolve(new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } }));
  const ROWS = ${JSON.stringify(ROWS)};
  window.fetch = (u, o) => {
    const s = String(u && u.url || u);
    if (s.includes('/api/config')) return json({ physics: window.AX && AX.PHYSICS });
    if (s.includes('/api/ranks')) return json({ players: { ${
    JSON.stringify(ME)}: { name: ${
    JSON.stringify(
        NAME)}, badge: 'beginner', tiers: { pass: 's' }, bests: { pass: { corsa: 70.706 } } } } });
    if (s.includes('/api/challenge')) {
      // this week, its places on its combination's medal times
      const w = AX.Challenge.week(Date.now()), m = AX.Medals.times(w.combo.bike, w.combo.track);
      const t = [m.g - 0.25, m.s - 0.25, m.b + 4];
      window.__wk = { combo: w.combo, want: ['g', 's', null], me: 's' };
      // the week before: its winner on the Pass with the CORSA, a Gold time
      const prev = { kw: 50, combo: { track: 'pass', bike: 'corsa', sky: 'blue' }, winner: { name: 'Vic', time: 69.5, wins: 1 } };
      // (a counted week, not the season's first: the card shows the week before)
      return json({ available: true, week: Object.assign({}, w, { test: false, index: Math.max(1, w.index) }), now: Date.now(), of: 40, prev, me: { place: 40, of: 40, time: m.s - 0.1 },
        rows: t.map((x, i) => ({ place: i + 1, name: 'W' + (i + 1), me: false, time: x, level: 'pro', device: 'keys', steerAssist: false, badge: ['expert', 'intermediate', null][i] })) });
    }
    if (s.includes('/api/board')) {
      const q = new URL(s, location.href).searchParams, track = q.get('track');
      if (track === 'waldring') {
        const rows = [['Ann', 'corsa', 63], ['Ben', 'corsa', 64.5], ['Cat', 'strada', 90]].map(([name, bike, time], i) => ({ place: i + 1, runId: 'w' + i, name, me: false, bike, weather: 'dry', device: 'keys', steerAssist: false, level: 'pro', time, when: '2026-12-13', badge: 'expert' }));
        return json({ track, bike: q.get('bike'), riders: 80, me: { place: 77, of: 80, time: ${
    FAR}, runId: 'w77' }, rows });
      }
      if (track !== 'pass') return json({ track, bike: q.get('bike'), riders: 0, me: null, rows: [] });
      const rows = ROWS.map(([name, bike, weather, time, badge], i) => Object.assign({ place: i + 1, runId: 'p' + i, name, me: name === ${
    JSON.stringify(
        NAME)}, bike, weather, device: 'keys', steerAssist: false, level: 'pro', time, when: '2026-12-13' }, badge ? { badge } : {}));
      // the wet record (Cid's, Bronze on the STRADA): the card's line under the 3
      return json({ track, bike: q.get('bike'), riders: rows.length, me: { place: 3, of: rows.length, time: 70.706, runId: 'p2' }, rows,
        rec: { top: 'p0', wet: { runId: 'p3', name: 'Cid', bike: 'strada', time: 80 } } });
    }
    if (s.includes('/api/')) return Promise.reject(new TypeError('offline'));
    return real(u, o);
  };
})();`;

// A board's rows (no gap): its place, the time cell's medal slots, the rank
// slot's tooltip, the cell's text, whether the time is cut.
const READ = (rowSel, placeSel, timeSel) => `(() => [...document.querySelectorAll(${
    JSON.stringify(
        rowSel)})].filter((r) => !r.classList.contains('gap')).map((r) => {
  const c = r.querySelector(${
    JSON.stringify(
        timeSel)}), m = c ? c.querySelectorAll('.md-slot') : [], s = m[0], b = s && s.getBoundingClientRect(), e = r.querySelector('.emb-slot');
  return { place: parseInt((r.querySelector(${
    JSON.stringify(
        placeSel)}) || {}).textContent.replace(/[^0-9]/g, ''), 10), n: m.length, tier: s ? ([...s.classList].find((k) => /^md-[abgs]$/.test(k)) || '').slice(3) || null : null,
    tip: s ? s.getAttribute('title') : null, svg: s ? s.querySelectorAll('*').length : -1, emb: s ? s.classList.contains('emb-slot') : true,
    w: b ? Math.round(b.width * 10) / 10 : 0, text: c ? c.textContent : '', cut: !!c && c.scrollWidth > c.clientWidth + 0.5,
    bg: s ? getComputedStyle(s).backgroundColor : '', rank: e ? e.getAttribute('title') : null };
}))()`;
const fmt = (t) => {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(3);
};
const judge = (tag, rows, want, times, rank) => {
  ok(rows.length >= 3,
     tag + ': the rows drawn (' + rows.map((r) => r.place).join(' ') + ')');
  const bad = rows.filter(
      (r) => r.n !== 1 || r.tier !== (want[r.place] || null) ||
          r.tip !== (r.tier ? 'MEDAILLE: ' + MEDAL[r.tier] : null) ||
          r.svg !== 0 || r.emb);
  ok(!bad.length,
     tag +
         ': one medal slot per time, the medal where the time earns it, its tooltip, no svg (' +
         rows.map((r) => r.place + ':' + r.tier + ':' + r.tip).join(' ') + ')');
  const W = rows.map((r) => r.w);
  ok(Math.max(...W) - Math.min(...W) <= 0.5 && Math.min(...W) >= 5.9,
     tag + ': the slots of one width (6 px at least), medal or not (' +
         W.join(' ') + ')');
  if (times) {
    ok(rows.every((r) => r.text === fmt(times[r.place])),
       tag + ': the cell\'s text the time alone (' +
           rows.map((r) => JSON.stringify(r.text)).join(' ') + ')');
  }
  ok(rows.every((r) => !r.cut),
     tag + ': no time cut (' +
         rows.filter((r) => r.cut).map((r) => r.place).join(' ') + ')');
  const colours = new Set(rows.filter((r) => r.tier).map((r) => r.bg));
  ok(colours.size ===
         new Set(rows.filter((r) => r.tier).map((r) => r.tier)).size,
     tag + ': each medal in its own colour (' + [...colours].join(' ') + ')');
  if (rank) {
    ok(rows.every((r) => r.rank === (rank[r.place] || null)),
       tag + ': the rank emblem\'s tooltip RANG: <rank> (' +
           rows.map((r) => r.place + ':' + r.rank).join(' ') + ')');
  }
};
const TIMES = Object.fromEntries(ROWS.map((r, i) => [i + 1, r[3]]));
const size = async (page, w, h) => {
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: w, height: h, deviceScaleFactor: 1, mobile: false});
  await sleep(400);
};
const fahren = (page, track, pick) => page.ev(`APEX._settings.track = ${
    JSON.stringify(track)}; APEX._settings.pick = ${
    JSON.stringify(
        pick ||
        'tt')}; APEX._ui.goScr('main'); APEX._ms.tab = 'fahren'; APEX._ms.row = 'start'; APEX._ui.renderMain()`);
const zeit = async (page, bike) => {
  await page.ev(
      'APEX._settings.bbike = ' + JSON.stringify(bike || 'all') +
      '; APEX._ui.goScr("tt")');
  await page.waitFor(
      'document.querySelectorAll(".pg-board .bb-scroll tbody tr").length >= 3',
      10000);
  await sleep(200);
};
const OWN = (sel) => `(() => { const e = document.querySelector(${
    JSON.stringify(
        sel)}); if (!e) return null; const s = e.querySelectorAll('.md-slot'); return { n: s.length, tier: s[0] ? ([...s[0].classList].find((k) => /^md-[abgs]$/.test(k)) || '').slice(3) || null : null, tip: s[0] ? s[0].getAttribute('title') : null, text: e.textContent }; })()`;

// A big board's medal column: the rows' slots' left edges (their spread) and
// your own line's.
const COL =
    `(() => { const r = [...document.querySelectorAll('.pg-board .bb-scroll td.c4 .md-slot')].map((s) => s.getBoundingClientRect().left), o = document.querySelector('.pg-board .bb-me > span .md-slot');
  return r.length && o ? { rows: Math.round(r[0] * 10) / 10, spread: Math.round((Math.max(...r) - Math.min(...r)) * 10) / 10, me: Math.round(o.getBoundingClientRect().left * 10) / 10 } : null; })()`;

const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, {
    settings: {
      track: 'pass',
      bike: 'corsa',
      lang: 'de',
      bbike: 'all',
      pick: 'tt',
      mode: 'tt',
    },
    size: [1440, 900],
    storage: {apex_online_v1: {id: ME, secret: SECRET, name: NAME}},
    init: STAND_IN,
  });
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  await page.waitFor(
      '["pass", "waldring"].every((t) => APEX._board[t + "|all"] && APEX._board[t + "|all"].j)',
      30000);
  await page.waitFor('AX.Online.mine && AX.Online.mine.badge', 15000)
      .catch(() => {});

  for (const [w, h] of [[1440, 900], [1280, 720], [640, 360]]) {
    const tag = w + 'x' + h + ' ';
    await size(page, w, h);
    await fahren(page, 'pass');
    await sleep(300);
    judge(
        tag + 'FAHREN\'s small board',
        await page.ev(READ('#mRight .fb-prev tbody tr', '.c0', '.c4')), WANT,
        TIMES, RANK);
    // (style.css hides the card's top 3 in a window this low: 520 px)
    const card =
        await page.ev(
            'document.querySelector("#mMain .tk-card .tb") && document.querySelector("#mMain .tk-card .tb").offsetHeight > 0') ?
        await page.ev(READ('#mMain .tk-card .tb .tb-row', 'b', 'i')) :
        [];
    if (card.length) {
      judge(
          tag + 'the track card\'s top 3', card, {1: 'a', 2: 'g', 3: 's'},
          TIMES, RANK);
      const rec = await page.ev(OWN('#mMain .tk-card .tb .tb-rec i'));
      ok(!!rec && rec.n === 1 && rec.tier === 'b' &&
             rec.tip === 'MEDAILLE: BRONZE' && rec.text === fmt(80),
         tag + 'the card\'s wet record line: Bronze on its STRADA (' +
             JSON.stringify(rec) + ')');
    } else {
      console.log(
          '     ' + tag +
          '(the track card\'s top 3 are not shown in a window this low)');
    }
    // The card's next medal (the server's CORSA best 1:10.706: Gold next)
    // with the boards' disc before its name.
    const nx = await page.ev(OWN('#mMain .tk-card .tk-next b'));
    ok(!!nx && nx.n === 1 && nx.tier === 'g' && nx.text === 'GOLD',
       tag + 'the card\'s next medal: GOLD with its disc (' +
           JSON.stringify(nx) + ')');
    if (w !== 640) await shot(page, 'medal-fahren-' + w + '.png');
    await zeit(page);
    judge(
        tag + 'ZEITFAHREN\'s board',
        await page.ev(READ('.pg-board .bb-scroll tbody tr', '.c0', '.c4')),
        WANT, TIMES, RANK);
    const hd = await page.ev(
        `(() => { const a = document.querySelector('.pg-board .bb-thead th.c4'), b = document.querySelector('.pg-board .bb-scroll td.c4');
      return a && b ? Math.abs(a.getBoundingClientRect().right - b.getBoundingClientRect().right) : 99; })()`);
    ok(hd <= 1,
       tag + 'ZEITFAHREN: ZEIT over the times (right edges ' + hd + ' px)');
    if (w !== 640) await shot(page, 'medal-zeitfahren-' + w + '.png');
  }
  await size(page, 1280, 720);

  // ---- The results board (an open road's verified run).
  await page.ev(
      `(() => { APEX._settings.track = 'waldring'; APEX._settings.mode = 'tt'; APEX.subArgs = { track: 'pass', bike: 'corsa', time: 70.706 };
    APEX.sub = { state: 'ok', up: { tier: 's', badge: null, track: 'pass' }, r: { ok: true, time: 70.706, kept: true, improved: true, best: 70706, rank: { place: 3, of: 6 }, rankAll: { place: 3, of: 6 } } };
    document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults(); })()`);
  await page
      .waitFor(
          'document.querySelectorAll("#resOnline table.board tr").length >= 5',
          10000)
      .catch(() => {});
  judge(
      'the results board',
      await page.ev(
          READ('#resOnline table.board tr', 'td:first-child', 'td.t')),
      WANT, TIMES, RANK);
  // The moment's Silver on the Pass: the medal's picture, its tooltip the
  // medal's (not RANG: INTERMEDIATE).
  const up = await page.ev(
      '(() => { const s = document.querySelector("#resOnline .res-up .ru-tier .emb-slot"); return s ? s.getAttribute("title") : null; })()');
  ok(up === 'MEDAILLE: SILBER',
     'the results\' new medal: its emblem\'s tooltip MEDAILLE: SILBER (' + up +
         ')');
  await page.ev('APEX._ui.toMenu()');
  await sleep(300);

  // ---- Waldring: your own lines, 77 of 80, no bike from the server.
  await fahren(page, 'waldring');
  await sleep(300);
  const pinned = async () => {
    const r = await page.ev(READ('#mRight .fb-prev tbody tr', '.c0', '.c4'));
    return r[r.length - 1] || {};
  };
  let p = await pinned();
  ok(p.place === 77 && p.n === 1 && p.tier === null && p.tip === null,
     'Waldring, no record here: FAHREN\'s pinned own row with an empty slot (' +
         JSON.stringify(p) + ')');
  let c = await page.ev(OWN('#mMain .tk-card .tb .tb-me'));
  ok(!!c && c.n === 1 && c.tier === null,
     'Waldring, no record here: the card\'s DU line with an empty slot (' +
         JSON.stringify(c) + ')');
  await zeit(page);
  let m = await page.ev(OWN('.pg-board .bb-me > span'));
  ok(!!m && m.n === 1 && m.tier === null && m.text === fmt(FAR),
     'Waldring, all bikes: ZEITFAHREN\'s own line with an empty slot, the time alone (' +
         JSON.stringify(m) + ')');
  await zeit(page, 'corsa');
  m = await page.ev(OWN('.pg-board .bb-me > span'));
  ok(!!m && m.n === 1 && m.tier === 's' && m.tip === 'MEDAILLE: SILBER',
     'Waldring, the CORSA\'s board: ZEITFAHREN\'s own line Silver (' +
         JSON.stringify(m) + ')');
  // The server's CORSA best on Waldring is that time (set on another
  // device): all bikes know it.
  await page.ev(
      'AX.Online.mine.bests = Object.assign({}, AX.Online.mine.bests, { waldring: { corsa: ' +
      FAR + ' } }); true');
  await zeit(page);
  m = await page.ev(OWN('.pg-board .bb-me > span'));
  ok(!!m && m.n === 1 && m.tier === 's',
     'Waldring, all bikes, your CORSA best on the server: ZEITFAHREN\'s own line Silver (' +
         JSON.stringify(m) + ')');
  // Your line's medal under the rows' (and so its time under theirs).
  for (const [w, h] of [[1440, 900], [1280, 720], [1024, 640], [640, 360]]) {
    await size(page, w, h);
    await zeit(page);
    const col = await page.ev(COL);
    ok(!!col && Math.abs(col.me - col.rows) <= 1 && col.spread <= 1,
       w + 'x' + h + ' ZEITFAHREN: your line\'s medal under the rows\' (x ' +
           JSON.stringify(col) + ')');
  }
  await size(page, 1280, 720);
  await fahren(page, 'waldring');
  await sleep(300);
  p = await pinned();
  ok(p.place === 77 && p.tier === 's',
     'Waldring, your CORSA best on the server: FAHREN\'s pinned own row Silver (' +
         JSON.stringify(p) + ')');
  c = await page.ev(OWN('#mMain .tk-card .tb .tb-me'));
  ok(!!c && c.tier === 's',
     'Waldring, your CORSA best on the server: the card\'s DU line Silver (' +
         JSON.stringify(c) + ')');
  // The top medal won (an Alien time with the chosen CORSA): the card's next
  // line says so with its disc instead of vanishing.
  await page.ev(
      'AX.Online.mine.bests.waldring = { corsa: AX.Medals.times(\'corsa\', \'waldring\').a - 0.3 }; true');
  await fahren(page, 'waldring');
  await sleep(300);
  const top = await page.ev(
      `(() => { const e = document.querySelector('#mMain .tk-card .tk-next'), b = e && e.querySelector('b'), d = b && b.querySelector('.md-slot');
      return e ? { text: e.textContent.trim(), tier: d ? d.className : '', b: b ? b.textContent.trim() : '' } : null; })()`);
  ok(!!top && top.b === 'ALIEN' && /md-a/.test(top.tier) &&
         /ALIEN geholt$/.test(top.text),
     'Waldring, an Alien time on the CORSA: the card says ALIEN geholt with the purple disc (' +
         JSON.stringify(top) + ')');
  await shot(page, 'medal-alien-card.png');
  await page.ev('delete AX.Online.mine.bests.waldring; true');
  // This browser's CORSA record on Waldring is that time: all bikes know it.
  await page.ev(
      `localStorage.setItem(AX.recKey('waldring', 'corsa', 'dry', () => { throw new Error('no print'); }), JSON.stringify({ t: ${
          FAR} })); true`);
  await zeit(page);
  m = await page.ev(OWN('.pg-board .bb-me > span'));
  ok(!!m && m.n === 1 && m.tier === 's',
     'Waldring, all bikes, your CORSA record here: ZEITFAHREN\'s own line Silver (' +
         JSON.stringify(m) + ')');
  await fahren(page, 'waldring');
  await sleep(300);
  p = await pinned();
  ok(p.place === 77 && p.tier === 's',
     'Waldring, your CORSA record here: FAHREN\'s pinned own row Silver (' +
         JSON.stringify(p) + ')');
  c = await page.ev(OWN('#mMain .tk-card .tb .tb-me'));
  ok(!!c && c.tier === 's',
     'Waldring, your CORSA record here: the card\'s DU line Silver (' +
         JSON.stringify(c) + ')');

  // ---- WOCHE: the week's list on its bike and track.
  await fahren(page, 'pass', 'week');
  await page
      .waitFor(
          'window.__wk && document.querySelectorAll("#mRight .fb-prev tbody tr").length >= 3',
          15000)
      .catch(() => {});
  const wk = await page.ev('window.__wk');
  const wkWant =
      wk ? {1: wk.want[0], 2: wk.want[1], 3: wk.want[2], 40: 's'} : {};
  const wkRows = await page.ev(READ('#mRight .fb-prev tbody tr', '.c0', '.c4'));
  judge(
      'WOCHE (' + (wk && wk.combo.track + ' ' + wk.combo.bike) +
          '): FAHREN\'s week list',
      wkRows, wkWant);
  await page.ev('APEX._ui.goScr("week")');
  await page
      .waitFor(
          'document.querySelectorAll(".pg-board .bb-scroll tbody tr").length >= 3',
          10000)
      .catch(() => {});
  judge(
      'WOCHE: the week\'s page',
      await page.ev(READ('.pg-board .bb-scroll tbody tr', '.c0', '.c4')),
      wkWant);
  m = await page.ev(OWN('.pg-board .bb-me > span'));
  ok(!!m && m.tier === 's',
     'WOCHE: the week\'s own line Silver (' + JSON.stringify(m) + ')');
  for (const [w, h] of [[1440, 900], [1280, 720], [640, 360]]) {
    await size(page, w, h);
    const col = await page.ev(COL);
    ok(!!col && Math.abs(col.me - col.rows) <= 1 && col.spread <= 1,
       w + 'x' + h + ' WOCHE: your line\'s medal under the rows\' (x ' +
           JSON.stringify(col) + ')');
  }
  await size(page, 1280, 720);
  await shot(page, 'medal-woche-1280.png');
  // The week card's winner of the week before: Gold on its Pass and CORSA.
  await fahren(page, 'pass', 'week');
  await sleep(300);
  const pv = await page.ev(OWN('#mMain .wk-prev .wk-wn span'));
  ok(!!pv && pv.n === 1 && pv.tier === 'g' && pv.text === fmt(69.5),
     'WOCHE\'s card: the week before\'s winner Gold (' + JSON.stringify(pv) +
         (pv ? '' :
               ' ' +
                  await page.ev(
                      '(document.querySelector("#mMain .wk-prev") || {}).textContent')) +
         ')');
  await page.ev('APEX._settings.pick = "tt"; APEX._ui.goScr("main")');

  const ex = page.errors().filter((e) => e.startsWith('exception'));
  ok(!ex.length, 'no exception in the page (' + ex.join(' | ') + ')');
  await page.close();
  page = null;

  // ---- English: the two tooltips.
  page = await openGame(srv.port, {
    settings: {
      track: 'pass',
      bike: 'corsa',
      lang: 'en',
      bbike: 'all',
      pick: 'tt',
      mode: 'tt',
    },
    size: [1280, 720],
    storage: {apex_online_v1: {id: ME, secret: SECRET, name: NAME}},
    init: STAND_IN,
  });
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && APEX._board["pass|all"] && APEX._board["pass|all"].j',
      120000);
  await fahren(page, 'pass');
  await sleep(300);
  const en = await page.ev(READ('#mRight .fb-prev tbody tr', '.c0', '.c4'));
  const me = en.find((r) => r.place === 3) || {};
  ok(me.tip === 'MEDAL: SILVER' && me.rank === 'RANK: BEGINNER',
     'English: MEDAL: SILVER at the time, RANK: BEGINNER at the name (' +
         JSON.stringify(me) + ')');
} catch (e) {
  ok(false, 'ran through (' + (e && e.stack) + ')');
} finally {
  if (page) await page.close();
  srv.stop();
}
console.log(fails ? fails + ' FAILED' : 'all ok');
process.exit(fails ? 1 : 0);
