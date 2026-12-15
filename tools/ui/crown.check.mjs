/**
 * @fileoverview Checks the record crown (the release plan's item 4) in the real
 * game in headless Chrome (sound off).
 *
 * The crown sits after the name, never before it: gold on the track's record
 * over every bike and weather, NASS blue on the wet record; the track card
 * names the wet record when it is not among its top 3.
 *
 *     node tools/ui/crown.check.mjs < /dev/null
 *
 * Exits 1 if a check fails. SHOTS=dir writes crown-fahren-1280.png,
 * crown-fahren-1440.png, crown-fahren-640.png, crown-zeitfahren-1280.png and
 * crown-lobby-1280.png.
 *
 * The server is a stand-in inside the page: /api/config answers; /api/board
 * answers by track (rec as api/board.js sends it):
 * - Pass: 7 rows, the record (1001, a 16-character name) place 1, the wet
 *   record (1005, Rain) place 5, a slower wet run of Rain's (1007), yours
 *   place 6; a bike's board (strada, saetta) only that bike's rows, the same
 *   rec.
 * - Waldring: 3 dry rows, the record place 1, the wet record (Nebel) not
 *   among the rows sent.
 * - Capo Vento: the record is a wet run (wet null): one gold crown only.
 * - Kesselberg: the wet record place 2 (in the card's top 3: no extra line).
 * - Mesa Roja: no rec (an older server): no crown anywhere.
 * /api/ranks answers your standing; with a lobby code and track=pass Anna
 * (proven) 'top', Bert (not proven) 'wet', you (proven) 'both'; with any
 * other track no crown.
 *
 * Checks (DE):
 * - FAHREN's small board, the track card's top 3, ZEITFAHREN's board (all
 *   bikes, strada, saetta) and the results board: a crown exactly on the
 *   record's and the wet record's rows (.crown-top / .crown-wet), right
 *   after the name, its tooltip 'Streckenrekord' / 'Rekord bei Nässe'; none
 *   on any other row; a row's text unchanged by it; no animation.
 * - A row with a crown as high as the rows without one (within theirs,
 *   0.5 px).
 * - The card: 'Rekord nass: <name>' with its time and a blue crown below the
 *   top 3 where the wet record is not among them (Pass, Waldring), none
 *   where it is (Kesselberg) or there is none (Capo Vento, Mesa Roja).
 * - The crowns whole (not cut by the name's ellipsis) and in their row; at
 *   1280x720, 1440x900, 900x600 and 640x360 the card clear of the weather
 *   row, the weather row and the lists in the window and clear of START.
 * - The lobby (put in by hand): crown-top at Anna, none at Bert (not
 *   proven), both at you; the ranks asked with track=pass. The lobby's track
 *   changed: no crown until the server answers for it (it answers none for
 *   that track); back on the Pass: the crowns again. The lobby race's
 *   results the same.
 * - No secret in any request or log, no exception in the page.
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
const NAME = 'Tester';
const LONG = 'Wolfgang-Amadeus';
const ANNA = 'a11ce0a0-2222-4333-8444-955566667777';
const BERT = 'be27be27-3333-4444-8555-966677778888';
const PF = {
  me: 'ab'.repeat(16),
  anna: 'cd'.repeat(16),
  bert: 'ef'.repeat(16),
};
const TIP = {
  top: 'Streckenrekord',
  wet: 'Rekord bei Nässe',
};
// The boards: [runId, name, bike, weather, time, me].
const B = {
  pass: {
    rows: [
      [1001, LONG, 'saetta', 'dry', 92.412],
      [1002, 'Bea', 'strada', 'dry', 93.1],
      [1003, 'Cid', 'duetto', 'dry', 93.9],
      [1004, 'Dot', 'corsa', 'dry', 94.2],
      [1005, 'Rain', 'strada', 'wet', 96.5],
      [1006, NAME, 'corsa', 'dry', 97, true],
      [1007, 'Rain', 'saetta', 'wet', 99.25],
    ],
    rec: {
      top: 1001,
      wet: {runId: 1005, name: 'Rain', bike: 'strada', time: 96.5},
    },
    me: 6,
  },
  waldring: {
    rows: [
      [2001, 'Ace', 'corsa', 'dry', 61.2],
      [2002, 'Bea', 'strada', 'dry', 62.4],
      [2003, 'Cid', 'duetto', 'dry', 63],
    ],
    rec: {
      top: 2001,
      wet: {runId: 2099, name: 'Nebel', bike: 'terra', time: 99.1},
    },
  },
  capovento: {
    rows: [
      [3001, 'Gischt', 'corsa', 'wet', 80.5],
      [3002, 'Bea', 'strada', 'dry', 81],
      [3003, 'Cid', 'duetto', 'dry', 82],
    ],
    rec: {top: 3001, wet: null},
  },
  kesselberg: {
    rows: [
      [4001, 'Ace', 'corsa', 'dry', 300],
      [4002, 'Nass', 'strada', 'wet', 301],
      [4003, 'Cid', 'duetto', 'dry', 302],
      [4004, 'Dot', 'corsa', 'dry', 303],
    ],
    rec: {
      top: 4001,
      wet: {runId: 4002, name: 'Nass', bike: 'strada', time: 301},
    },
  },
  mesaroja: {
    rows:
        [[5001, 'Ace', 'corsa', 'dry', 70], [5002, 'Bea', 'strada', 'wet', 71]],
    rec: null,
  },
};
// Where the crowns belong on a track's all-bikes board:
// runId -> 'top' | 'wet'.
const want = (t) => {
  const r = B[t].rec;
  const w = {};
  if (r) {
    if (r.top != null) w[r.top] = 'top';
    if (r.wet) w[r.wet.runId] = 'wet';
  }
  return w;
};
const STAND_IN = `(() => {
  const real = window.fetch.bind(window); window.__asked = [];
  const json = (o, st) => Promise.resolve(new Response(JSON.stringify(o), { status: st || 200, headers: { 'Content-Type': 'application/json' } }));
  const B = ${JSON.stringify(B)};
  const SRV = { ${JSON.stringify(ME)}: { name: ${
    JSON.stringify(NAME)}, badge: 'expert', proven: true, crown: 'both' }, ${
    JSON.stringify(
        ANNA)}: { name: 'Anna', badge: 'alien', proven: true, crown: 'top' },
    ${
    JSON.stringify(
        BERT)}: { name: 'Bert', badge: 'expert', proven: false, crown: 'wet' } };
  window.fetch = (u, o) => {
    const s = String(u && u.url || u);
    if (s.includes('/api/')) window.__asked.push(s);
    if (s.includes('/api/config')) return json({ physics: window.AX && AX.PHYSICS });
    if (s.includes('/api/ranks')) {
      const q = new URL(s, location.href).searchParams, code = q.get('code'), players = {};
      for (const id of (q.get('ids') || '').split(',')) { const p = SRV[id]; if (!p) continue;
        players[id] = { name: p.name, badge: p.badge, tiers: {}, bests: {} }; if (code != null) players[id].proven = code === 'TESTA' && p.proven; if (q.get('track') === 'pass') players[id].crown = p.crown; }
      return json({ players });
    }
    if (s.includes('/api/board')) {
      const q = new URL(s, location.href).searchParams, track = q.get('track'), bike = q.get('bike'), b = B[track] || { rows: [], rec: null };
      const rows = b.rows.filter((r) => bike === 'all' || r[2] === bike).map(([runId, name, bk, weather, time, me], i) => ({ place: i + 1, runId, name, me: !!me, bike: bk, weather, device: 'keys', steerAssist: false, level: 'pro', time, when: '2026-12-13', badge: 'intermediate' }));
      const mine = rows.find((r) => r.me);
      return json(Object.assign({ track, bike, riders: rows.length, me: mine ? { place: mine.place, of: rows.length, time: mine.time, runId: mine.runId } : null, rows }, b.rec ? { rec: b.rec } : {}));
    }
    if (s.includes('/api/')) return Promise.reject(new TypeError('offline'));
    return real(u, o);
  };
})();`;

// A list's rows: the run (data from the name), the crowns (their kind,
// tooltip, whether right after the name's text, whole and in the row,
// animated), the row's text with and without them.
const READ = (rowSel, nameSel) => `(() => [...document.querySelectorAll(${
    JSON.stringify(
        rowSel)})].filter((r) => !r.classList.contains('gap') && !r.classList.contains('ph')).map((r) => {
  const nc = r.querySelector(${
    JSON.stringify(
        nameSel)}) || r, cr = [...r.querySelectorAll('.crown')], c = r.cloneNode(true); c.querySelectorAll('.crown').forEach((e) => e.remove());
  const cell = (e) => { let p = e.parentElement; while (p && p !== r && getComputedStyle(p).overflow === 'visible') p = p.parentElement; return (p || r).getBoundingClientRect(); };
  const txt = [...(nc.querySelector('.nm') || nc).childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).pop();
  return { text: r.textContent, plain: c.textContent, name: txt ? txt.textContent.trim() : '', h: Math.round(r.getBoundingClientRect().height * 10) / 10,
    crowns: cr.map((e) => { const b = e.getBoundingClientRect(), k = cell(e), prev = e.previousSibling;
      return { k: e.classList.contains('crown-top') ? 'top' : e.classList.contains('crown-wet') ? 'wet' : '?', tip: e.getAttribute('title'), afterName: !!prev && (prev.nodeType === 3 || prev.classList.contains('crown') || prev.classList.contains('nm') || prev.classList.contains('lb-name')),
        whole: b.width >= 6 && b.height >= 4 && b.left >= k.left - 0.5 && b.right <= k.right + 0.5 && b.top >= k.top - 0.5 && b.bottom <= k.bottom + 0.5,
        still: getComputedStyle(e).animationName === 'none' && [...e.querySelectorAll('*')].every((x) => getComputedStyle(x).animationName === 'none') }; }) };
}))()`;
// Judges a list against the crowns it should have, by the name in its row
// (names are unique per board here except Rain's two runs: told apart by
// bike). Rows with a crown must be as high as the rows without one
// (within their range, 0.5 px).
function judge(tag, rows, wantBy) {
  if (!rows || !rows.length) {
    ok(false, tag + ': rows to read');
    return;
  }
  const got =
      rows.map((r) => ({who: r.name, ks: r.crowns.map((c) => c.k).join('+')}));
  ok(rows.every(
         (r, i) => r.crowns.map((c) => c.k).join('+') === (wantBy(r, i) || '')),
     tag + ': the crowns exactly where they belong (' + JSON.stringify(got) +
         ')');
  const all = [].concat(...rows.map((r) => r.crowns));
  ok(all.every((c) => c.afterName && c.tip === TIP[c.k]),
     tag + ': each right after the name, with its tooltip (' +
         JSON.stringify(all.map((c) => c.k + ':' + c.afterName + ':' + c.tip)) +
         ')');
  ok(all.every((c) => c.whole),
     tag + ': each crown whole, in its row (' +
         JSON.stringify(all.map((c) => c.whole)) + ')');
  ok(all.every((c) => c.still), tag + ': no animation');
  ok(rows.every((r) => r.text === r.plain),
     tag + ': a row\'s text unchanged by the crown');
  const hc = rows.filter((r) => r.crowns.length).map((r) => r.h);
  const hn =
      rows.filter((r) => !r.crowns.length && !r.text.includes('Rekord nass'))
          .map((r) => r.h);
  if (hc.length && hn.length) {
    ok(Math.min(...hc) >= Math.min(...hn) - 0.5 &&
           Math.max(...hc) <= Math.max(...hn) + 0.5,
       tag + ': a row with a crown as high as one without (' + hc.join(' ') +
           ' / ' + hn.join(' ') + ')');
  }
}
const size = async (page, w, h) => {
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: w, height: h, deviceScaleFactor: 1, mobile: false});
  await sleep(400);
};
const fahren = (page, track) => page.ev(`APEX._settings.track = ${
    JSON.stringify(
        track)}; APEX._settings.pick = 'tt'; APEX._settings.bbike = 'all'; APEX._ui.goScr('main'); APEX._ms.tab = 'fahren'; APEX._ms.row = 'start'; APEX._ui.renderMain()`);
const boardIn = (page, t, b) => page.waitFor(
    'APEX._board[' + JSON.stringify(t + '|' + (b || 'all')) +
        '] && APEX._board[' + JSON.stringify(t + '|' + (b || 'all')) + '].j',
    15000);
const zeitfahren = async (page, track, bike) => {
  await page.ev(`APEX._settings.track = ${
      JSON.stringify(track)}; APEX._settings.bbike = ${
      JSON.stringify(bike)}; APEX._ui.goScr('tt')`);
  await boardIn(page, track, bike);
  await page.ev('APEX._ui.goScr("tt")');
  await sleep(200);
};
const exceptions = (page) =>
    page.errors().filter((e) => e.startsWith('exception'));
const results = async (page, track) => {
  await page.ev(`(() => { APEX._settings.track = ${
      JSON.stringify(
          track)}; APEX._settings.mode = 'tt'; APEX.subArgs = { track: ${
      JSON.stringify(track)}, bike: 'corsa', time: 97 };
    APEX.sub = { state: 'ok', r: { ok: true, time: 97, kept: true, improved: true, best: 97000, rank: { place: 6, of: 7 }, rankAll: { place: 6, of: 7 } } };
    document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults(); })()`);
  await page
      .waitFor(
          'document.querySelectorAll("#resOnline table.board tr").length >= 3',
          10000)
      .catch(() => {});
  const rows =
      await page.ev(READ('#resOnline table.board tr', 'td:nth-child(2)'));
  await page.ev('APEX._ui.toMenu()');
  await sleep(300);
  return rows;
};
// By the board's rows: the crown a row of track t should carry (Rain's runs
// told apart by the bike in the row).
const byRow = (t) => {
  const w = want(t);
  return (r) => {
    const row = B[t].rows.find(
        (x) => x[1] === r.name &&
            (x[1] !== 'Rain' ||
             r.text.toUpperCase().includes(
                 x[2] === 'strada' ? 'STRADA' : 'SAETTA')));
    return row ? w[row[0]] : '';
  };
};
// The card's extra line, the card's bottom against the weather row, the
// weather row and the lists in the window and clear of START.
const CARD =
    `(() => { const tb = document.querySelector('#mMain .tk-card .tb'), rec = tb && tb.querySelector('.tb-rec'), card = document.querySelector('#mMain .tk-card'), sky = document.querySelector('#mMain [data-row="weather"]'), st = document.querySelector('#mMain .act-start');
  const box = (e) => e && e.getBoundingClientRect(), over = (a, b) => !!a && !!b && a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5, inWin = (b) => !b || (b.left >= -0.5 && b.top >= -0.5 && b.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5);
  const cr = rec && rec.querySelector('.crown'), sp = rec && rec.querySelector('span');
  return { shown: !!tb && getComputedStyle(tb).display !== 'none' && box(tb).height > 0, rec: rec ? rec.textContent : null, recCrown: cr ? cr.className + '|' + cr.getAttribute('title') : null, recWhole: !sp || sp.scrollWidth <= sp.clientWidth + 0.5,
    cardSky: !over(box(card), box(sky)), skyIn: inWin(box(sky)), skyStart: !over(box(sky), box(st)), cardStart: !over(box(card), box(st)), cardIn: inWin(box(card)),
    prevIn: inWin(box(document.querySelector('#mRight .fb-prev'))) }; })()`;
const LOBBY =
    `[...document.querySelectorAll('#mMain .lobby-panel .lb-pl')].map((r) => { const nm = r.querySelector('.lb-name'), cr = [...r.querySelectorAll('.crown')];
  return { name: nm.textContent, ks: cr.map((e) => (e.classList.contains('crown-top') ? 'top' : 'wet')).join('+'), after: !cr.length || cr[0].previousElementSibling === nm, tips: cr.map((e) => e.getAttribute('title')).join('|') }; })`;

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
    size: [1280, 720],
    storage: {apex_online_v1: {id: ME, secret: SECRET, name: NAME}},
  });
  await page.cdp('Page.addScriptToEvaluateOnNewDocument', {source: STAND_IN});
  await page.reload();
  await sleep(300);
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);

  // ---- FAHREN and the card at each size, every track
  for (const [w, h] of [[1280, 720], [1440, 900], [900, 600], [640, 360]]) {
    const tag = w + 'x' + h + ' ';
    await size(page, w, h);
    for (const t of Object.keys(B)) {
      await fahren(page, t);
      await boardIn(page, t);
      await fahren(page, t);
      await sleep(200);
      judge(
          tag + t + ': FAHREN\'s small board',
          await page.ev(READ('#mRight .fb-prev tbody tr', '.c1')), byRow(t));
      const c = await page.ev(CARD);
      if (c.shown) {
        judge(
            tag + t + ': the card\'s top 3',
            await page.ev(READ('#mMain .tk-card .tb .tb-row', 'span')),
            byRow(t));
        const r = B[t].rec;
        const line = r && r.wet &&
            !B[t].rows.slice(0, 3).some((x) => x[0] === r.wet.runId);
        const fmt = (s) => {
          const m = Math.floor(s / 60);
          return m + ':' + (s - m * 60).toFixed(3).padStart(6, '0');
        };
        ok(line ? c.rec === 'Rekord nass: ' + r.wet.name + fmt(r.wet.time) &&
                   c.recCrown === 'crown crown-wet|' + TIP.wet && c.recWhole :
                  c.rec === null,
           tag + t + ': the card\'s wet record line ' +
               (line ? 'with the blue crown' : 'not there') + ' (' +
               JSON.stringify(c.rec) + ', ' + c.recCrown + ')');
      } else if (t === 'pass') {
        console.log(
            '     ' + tag +
            '(the card\'s top 3 are not shown in a window this low)');
      }
      ok(c.cardSky && c.skyIn && c.skyStart && c.cardStart && c.cardIn &&
             c.prevIn,
         tag + t +
             ': the card clear of the weather row and START, all in the window (' +
             JSON.stringify(c) + ')');
      if (t === 'pass' && w !== 900) {
        await shot(page, 'crown-fahren-' + w + '.png');
      }
    }
  }
  await size(page, 1280, 720);

  // ---- ZEITFAHREN: all bikes, a bike's board (the same rec)
  await zeitfahren(page, 'pass', 'all');
  judge(
      'ZEITFAHREN (Pass, all bikes)',
      await page.ev(READ('.pg-board .bb-scroll tbody tr', '.c1')),
      byRow('pass'));
  await shot(page, 'crown-zeitfahren-1280.png');
  await zeitfahren(page, 'pass', 'strada');
  judge(
      'ZEITFAHREN (Pass, STRADA: the wet record\'s bike)',
      await page.ev(READ('.pg-board .bb-scroll tbody tr', '.c1')),
      byRow('pass'));
  await zeitfahren(page, 'pass', 'saetta');
  judge(
      'ZEITFAHREN (Pass, SAETTA: the record\'s bike, Rain\'s slower wet run none)',
      await page.ev(READ('.pg-board .bb-scroll tbody tr', '.c1')),
      byRow('pass'));
  await zeitfahren(page, 'mesaroja', 'all');
  judge(
      'ZEITFAHREN (Mesa Roja: no rec, no crown)',
      await page.ev(READ('.pg-board .bb-scroll tbody tr', '.c1')), () => '');
  await page.ev('APEX._settings.bbike = "all"');

  // ---- the results board
  judge('the results board (Pass)', await results(page, 'pass'), byRow('pass'));
  judge(
      'the results board (Capo Vento: the record wet, one gold crown)',
      await results(page, 'capovento'), byRow('capovento'));

  // ---- the lobby, put in by hand: you, Anna (proven, top), Bert (not
  // proven, wet)
  await page.ev(
      `(() => { const L = AX.Online.Lobby, P = (id, name, j, x) => Object.assign({ id, name, bike: 'corsa', joined: j, st: 'lobby', ready: false, race: 0, res: null, best: null, wet: false, dev: 'keys' }, x);
    L.status = 'in'; L.code = 'TESTA'; L.meta = P(${JSON.stringify(ME)}, ${
          JSON.stringify(
              NAME)}, 1, { track: 'pass', laps: 3, sky: 'violet', pf: ${
          JSON.stringify(PF.me)} });
    L.peers = { [L.meta.id]: Object.assign({}, L.meta), ${
          JSON.stringify(ANNA)}: P(${JSON.stringify(ANNA)}, 'Anna', 2, { pf: ${
          JSON.stringify(PF.anna)} }), ${JSON.stringify(BERT)}: P(${
          JSON.stringify(
              BERT)}, 'Bert', 3, { pf: ${JSON.stringify(PF.bert)} }) };
    APEX._ms.tab = 'fahren'; APEX._ms.row = 'start'; APEX._ui.goScr('lobby'); L.onchange(); })()`);
  await page
      .waitFor('document.querySelector("#mMain .lobby-panel .crown")', 10000)
      .catch(() => {});
  const lw = {[NAME]: 'top+wet', Anna: 'top', Bert: ''};
  let lb = await page.ev(LOBBY);
  ok(lb.length === 3 && lb.every((x) => x.ks === lw[x.name] && x.after),
     'the lobby: crown-top at Anna, none at Bert (not proven), both at you, right after the name (' +
         JSON.stringify(lb) + ')');
  ok(lb.every(
         (x) => x.tips ===
             x.ks.split('+').filter(Boolean).map((k) => TIP[k]).join('|')),
     'the lobby: the crowns\' tooltips');
  ok(await page.ev(
         'window.__asked.some((s) => s.includes("/api/ranks") && s.includes("code=TESTA") && s.includes("track=pass"))'),
     'the lobby: the ranks asked with the lobby\'s track');
  await shot(page, 'crown-lobby-1280.png');
  // The lobby's track changed: no crown until the server answers for that
  // track (none there).
  await page.ev(
      `(() => { const L = AX.Online.Lobby; L.meta.track = 'waldring'; L.peers[L.meta.id].track = 'waldring'; L.onchange(); APEX._ui.renderMain(); })()`);
  await sleep(150);
  lb = await page.ev(LOBBY);
  ok(lb.every((x) => x.ks === ''),
     'the lobby on another track: no crown at once (' +
         JSON.stringify(lb.map((x) => x.ks)) + ')');
  await page
      .waitFor(
          'window.__asked.some((s) => s.includes("/api/ranks") && s.includes("track=waldring"))',
          10000)
      .catch(() => {});
  ok(await page.ev(
         'window.__asked.some((s) => s.includes("/api/ranks") && s.includes("track=waldring"))'),
     'the lobby on another track: the ranks asked again for it');
  await page.ev(
      `(() => { const L = AX.Online.Lobby; L.meta.track = 'pass'; L.peers[L.meta.id].track = 'pass'; L.onchange(); })()`);
  await page
      .waitFor(
          'document.querySelectorAll("#mMain .lobby-panel .crown").length === 3',
          10000)
      .catch(() => {});
  lb = await page.ev(LOBBY);
  ok(lb.every((x) => x.ks === lw[x.name]),
     'the lobby back on the Pass: the crowns again (' +
         JSON.stringify(lb.map((x) => x.name + ':' + x.ks)) + ')');
  // The lobby race's results.
  await page.ev(`(() => { APEX.net = { race: 1, names: { ${
      JSON.stringify(
          ME)}: ${JSON.stringify(NAME)}, ${JSON.stringify(ANNA)}: 'Anna', ${
      JSON.stringify(
          BERT)}: 'Bert' }, pfs: {}, fins: { ${JSON.stringify(ANNA)}: 80.25, ${
      JSON.stringify(ME)}: 81.5, ${JSON.stringify(BERT)}: 82 }, ended: true };
    APEX.remote = {}; APEX.spectate = false; document.getElementById('menu').classList.add('hidden'); APEX._ui.showResults(); })()`);
  await sleep(300);
  const nr = await page.ev(READ('#resTable tr', 'td:nth-child(2)'));
  judge(
      'the lobby race\'s results', nr,
      (r) => ({Anna: 'top', [NAME]: 'top+wet'})[r.name] || '');

  // ---- no secret out, no exception
  const reqs = page.requests();
  const logs = page.logs();
  ok(!reqs.some((u) => u.includes(SECRET)) &&
         !logs.some((l) => l.includes(SECRET)),
     'no secret in any request or log');
  ok(!exceptions(page).length,
     'no exception in the page (' + exceptions(page).join(' | ') + ')');
} catch (e) {
  ok(false, 'ran through: ' + (e && e.message));
} finally {
  try {
    if (page) await page.close();
  } catch (e) { /* closed */
  }
  srv.stop();
}
console.log(fails ? fails + ' FAIL' : 'crown checks passed');
process.exit(fails ? 1 : 0);
