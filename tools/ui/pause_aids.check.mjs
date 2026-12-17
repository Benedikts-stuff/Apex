/**
 * @fileoverview Check: the rider aids in the pause (FAHRHILFEN), in headless
 * Chrome (tools/ui/lib.mjs).
 *
 * The pause has FAHRHILFEN after WEITER: GARAGE's rows (aidRows).
 * - TC, ABS, WC and the engine brake apply at once and go onto the tape as an
 *   'elec' event at the step the game stands still on, as the keys 1-4 do.
 *   The camera applies at once. The level (Easy/Sport/Pro) only from the next
 *   start: the server checks it per run.
 * - The run is then ridden on, packed as the browser sends it and ridden again
 *   in Node the way the server does (api/_verify.js: its grid bike, readTape,
 *   the strict Replayer): no correction, and it ends where the browser's bike
 *   stands.
 * - The keys 1-4 with the aids open: the panel shows the new value.
 * - The pause's aids are GARAGE's panel (.as-panel: the same rows, labels,
 *   width and even bars) with ZURÜCK under it, by keys, mouse and pad; it fits
 *   at 640x360, 1280x720 and 1920x1080.
 * - A new rider (no level saved) starts on SPORT with cornering ABS.
 * - GARAGE's preset row: VOLL, AUS and SPORT set their electronics; SPORT's
 *   ABS is the cornering one (js/game.js ELEC_PRESET).
 *
 * Usage:
 *     node tools/ui/pause_aids.check.mjs
 * With SHOTS=dir it also writes task-10-garage-sport-1280.png and
 * task-10-pause-aids-{640,1280,1920}.png there.
 */
import fs from 'fs';
import path from 'path';
import {createRequire} from 'module';
import {startServer, openGame, sleep} from './lib.mjs';

const require = createRequire(import.meta.url);
const {AX, track} = require('../../api/_lib.js');
const {readTape, gridBike, MAX_STEPS} = require('../../api/_verify.js');

let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const shots = process.env.SHOTS;
const BIKE = 'corsa';
const TRACK = 'waldring';

/**
 * The server's re-ride of a piece of tape from the grid (verifyLap's first
 * piece, without waiting for a lap to end).
 * @param {!Object} packed The tape as AX.packTape packs it.
 * @return {?{b: !Object, R: !Object}} The bike and the Replayer after the last
 *     step, or null when the tape does not read.
 */
function reride(packed) {
  const t = track(TRACK).t;
  const tape = readTape(packed, MAX_STEPS);
  if (!tape) return null;
  const {b, snap} = gridBike(
      t, AX.BIKES[BIKE], packed.level, packed.elec0, packed, true,
      packed.weather || 'dry');
  tape.snap = snap;
  tape.level = packed.level;
  tape.elec0 = packed.elec0;
  const R = new AX.Replayer(tape, b, {strict: true});
  while (R.step()) {
    // every step of the tape
  }
  return {b, R};
}

// In the page: the aids panel under root. Its rows' keys and labels in order,
// its title, width, the bars' and their fields' widths, the focused row, the
// ZURÜCK under it and the preset row's note.
const PANEL = (root) => `(() => { const p = document.querySelector('${
    root} .as-panel'); if (!p) return null; const W = (e) => Math.round(e.getBoundingClientRect().width * 10) / 10;
  const rows = [...p.querySelectorAll('[data-row]')], bars = [...p.querySelectorAll('.seg')], w = bars.map(W), f = bars.map((b) => [...b.querySelectorAll('[data-ov]')].map(W));
  const even = bars.length === 5 && Math.max(...w) - Math.min(...w) <= 1 && f.every((x) => x.length > 1 && Math.max(...x) - Math.min(...x) <= 1);
  const fo = p.querySelector('.as-row.focus'), back = document.querySelector('${
    root} [data-back]'), note = p.querySelector('[data-row=assist] .as-note');
  return { rows: rows.map((r) => r.dataset.row).join(), labels: rows.map((r) => r.querySelector('.lab').textContent).join('|'), title: p.querySelector('.as-title').textContent,
    width: W(p), w, even, focus: fo ? fo.dataset.row : null, back: back ? back.textContent : null, note: note ? note.textContent : null }; })()`;
// a bar's lit field
const ON = (k) => `document.querySelector('#pList .as-panel [data-row=${
    k}] .seg .on').textContent`;
// the field of the value set
const OPT = (k) => `document.querySelector('#pList .as-panel [data-row=${
    k}] .seg [data-ov="' + ({ tc: [0, 1, 2, 3], abs: [0, 1, 2], wc: [0, 1, 2, 3], eb: [1, 2, 3] })['${
    k}'].indexOf(APEX._settings.${k}) + '"]').textContent`;
const FOCUS =
    `(() => { const f = document.querySelector('#pList .as-panel .as-row.focus'); return f ? f.dataset.row : null; })()`;
// The layout at this size: each row and ZURÜCK, scrolled into view, lies
// inside the window and its scroll box; labels whole or with an ellipsis; the
// panel's box apart from the heading's and the footer's.
const LAYOUT =
    `(() => { const box = document.getElementById('pList'), vb = box.getBoundingClientRect(), miss = [], cut = [];
  const inView = (e) => { const r = e.getBoundingClientRect(); return r.top >= Math.max(0, vb.top) - 0.5 && r.bottom <= Math.min(innerHeight, vb.bottom) + 0.5 && r.left >= -0.5 && r.right <= innerWidth + 0.5; };
  for (const e of [...box.querySelectorAll('.as-panel [data-row]'), box.querySelector('[data-back]')]) { e.scrollIntoView({ block: 'nearest' }); if (!inView(e)) miss.push(e.dataset.row || 'back'); }
  box.scrollTop = 0;
  for (const e of box.querySelectorAll('.as-title, .lab, .seg span, .as-pick b, .as-note, [data-back]')) { const cs = getComputedStyle(e); if (e.scrollWidth > e.clientWidth + 0.5 && cs.textOverflow !== 'ellipsis') cut.push(e.textContent + ' ' + e.clientWidth + '/' + e.scrollWidth); }
  const R = (id) => { const e = document.getElementById(id); const r = e.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom), l: Math.round(r.left), r: Math.round(r.right), on: getComputedStyle(e).display !== 'none' && r.height > 0 }; };
  const pl = R('pList'), hh = R('pauseH'), ft = R('pKeys'), apart = (a, b) => !b.on || a.b <= b.t + 0.5 || b.b <= a.t + 0.5 || a.r <= b.l || b.r <= a.l;
  const bars = [...box.querySelectorAll('.as-panel .seg')], W = (e) => Math.round(e.getBoundingClientRect().width * 10) / 10, w = bars.map(W), f = bars.map((b) => [...b.querySelectorAll('[data-ov]')].map(W));
  return { reach: miss.length === 0, miss, cut, clear: apart(pl, hh) && apart(pl, ft) && pl.b <= innerHeight + 0.5 && pl.t >= -0.5, boxes: { pl, hh, ft }, w,
    even: bars.length === 5 && Math.max(...w) - Math.min(...w) <= 1 && f.every((x) => Math.max(...x) - Math.min(...x) <= 1) }; })()`;

const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, {
    settings: {
      track: TRACK,
      bike: BIKE,
      pick: 'tt',
      // no level and no electronics: the game starts as for a new rider
      cam: 'chase',
      sky: 'violet',
      lang: 'de',
    },
    size: [1280, 720],
  });
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);

  const elec = () => page.ev(
      'JSON.stringify({ tc: APEX._settings.tc, abs: APEX._settings.abs, wc: APEX._settings.wc, eb: APEX._settings.eb })');
  // A new rider starts on SPORT with cornering ABS (Benedikt 17.12.: the
  // middle aids, the bike slides; ABS 2 keeps the front down).
  ok(await page.ev('APEX._settings.assist') === 'sport' &&
         await elec() === '{"tc":1,"abs":2,"wc":2,"eb":2}',
     'a new rider starts on SPORT: TC 1, ABS 2, WC 2, EB 2 (' + await elec() +
         ')');
  // GARAGE's preset row: VOLL, AUS and SPORT each set their electronics.
  // SPORT is TC 1, cornering ABS, wheelie 2, engine brake medium, and the
  // panel shows them.
  await page.ev(
      'APEX._ui.setTab("garage"); APEX._ms.row = "assist"; APEX._ui.renderMain()');
  await page.key('ArrowLeft');
  ok(await page.ev('APEX._settings.assist') === 'easy' &&
         await elec() === '{"tc":3,"abs":2,"wc":3,"eb":3}',
     'GARAGE: VOLL sets TC 3, ABS 2, WC 3, EB 3 (' + await elec() + ')');
  await page.key('ArrowRight');
  await page.key('ArrowRight');
  ok(await page.ev('APEX._settings.assist') === 'pro' &&
         await elec() === '{"tc":0,"abs":0,"wc":0,"eb":1}',
     'GARAGE: AUS sets TC 0, ABS 0, WC 0, EB 1 (' + await elec() + ')');
  await page.key('ArrowLeft');
  ok(await page.ev('APEX._settings.assist') === 'sport' &&
         await elec() === '{"tc":1,"abs":2,"wc":2,"eb":2}',
     'GARAGE: SPORT sets TC 1, ABS 2, WC 2, EB 2 (' + await elec() + ')');
  const shown = await page.ev(
      '["tc", "abs", "wc", "eb"].map((k) => document.querySelector("#mMain .as-panel [data-row=" + k + "] .seg .on").textContent).join(" / ")');
  ok(shown === '1 / KURVEN-ABS / 2 / MITTEL',
     'GARAGE shows SPORT\'s TC 1 / KURVEN-ABS / 2 / MITTEL (' + shown + ')');
  if (shots) {
    fs.mkdirSync(shots, {recursive: true});
    await page.shot(path.join(shots, 'task-10-garage-sport-1280.png'));
  }
  // the garage's panel at 1280x720: the pause's must be the same
  const garage = await page.ev(PANEL('#mMain'));
  // the ride below starts from the seeded electronics: sport, all off
  await page.ev(
      'Object.assign(APEX._settings, { assist: "sport", tc: 0, abs: 0, wc: 0, eb: 1 }); APEX._ui.setTab("fahren")');

  await page.ev('APEX._ms.row = "start"');
  await page.key('Enter');
  await page.waitFor('APEX.state === "race"', 180000);
  await sleep(1000);
  await page.key('Escape');
  ok(await page.ev('APEX.state') === 'paused', 'Escape pauses');
  const main = await page.ev(
      'JSON.stringify(APEX._ui.pauseItems().map((i) => i.id || i.label))');
  ok(await page.ev('APEX._ui.pauseItems()[1].id') === 'aids',
     'the pause has the aids item after WEITER (' + main + ')');
  // FAHRHILFEN by keys
  await page.key('ArrowDown');
  await page.key('Enter');
  const pause = await page.ev(PANEL('#pList'));
  ok(!!pause && pause.rows === 'assist,tc,abs,wc,eb,cam' &&
         pause.rows === garage.rows,
     'FAHRHILFEN opens the garage\'s .as-panel, its rows in order (' +
         (pause && pause.rows) + ')');
  ok(!!pause && pause.labels === garage.labels && pause.title === garage.title,
     'the same labels as in GARAGE (' + (pause && pause.labels) + ')');
  ok(!!pause && Math.abs(pause.width - garage.width) <= 1,
     'as wide as GARAGE\'s panel (' + (pause && pause.width) + ' / ' +
         garage.width + ')');
  ok(!!pause && pause.even,
     'every bar one width, the fields within a bar one width (' +
         JSON.stringify(pause && pause.w) + ')');
  ok(!!pause && pause.focus === 'assist' && pause.back === 'ZURÜCK',
     'the preset row has the focus, ZURÜCK under the panel (' +
         JSON.stringify(pause && [pause.focus, pause.back]) + ')');
  ok(!!pause && pause.note === 'gilt ab Neustart',
     'under the preset row the note "gilt ab Neustart" (' +
         (pause && pause.note) + ')');
  ok(await page.ev('document.getElementById("pauseH").textContent') ===
         'FAHRHILFEN',
     'its heading: FAHRHILFEN');
  const foot = await page.ev('document.getElementById("pKeys").textContent');
  ok(/WÄHLEN/.test(foot) && /ÄNDERN/.test(foot) && /Esc/.test(foot),
     'the footer hint: the keys (' + foot + ')');

  // TC: at once, onto the tape at the step the game stands on
  const n0 = await page.ev('APEX.tape.n');
  const e0 = await page.ev('APEX.tape.ev.length');
  await page.key('ArrowDown');
  await page.key('ArrowRight');
  let last = await page.ev('APEX.tape.ev[APEX.tape.ev.length - 1]');
  ok(await page.ev('APEX.tape.ev.length') === e0 + 1 && last.type === 'elec' &&
         last.elec.tc === 1 && last.n === n0,
     'TC right: an elec event with tc 1 at the frozen step ' + n0 + ' (' +
         JSON.stringify(last) + ')');
  ok(await page.ev(
         'APEX._settings.tc === 1 && APEX.player.assist.elec.tc === 1'),
     'TC 1 is set and on the bike');
  ok(await page.ev(ON('tc')) === '1' && await page.ev(FOCUS) === 'tc',
     'the panel shows TC 1 on the focused row');

  // the level: only from the next start
  await page.key('ArrowUp');
  await page.key('ArrowRight');
  ok(await page.ev('APEX._settings.assist') === 'pro',
     'level right: pro chosen');
  const note = await page.ev(
      '(() => { const n = document.querySelector("#pList .as-panel [data-row=assist] .as-note"); return n && n.getBoundingClientRect().height > 0 ? n.textContent : null; })()');
  ok(note === 'gilt ab Neustart' && await page.ev(ON('assist')) === 'AUS',
     'the panel shows AUS, the note is visible (' + note + ')');
  ok(await page.ev('APEX.tape.level') === 'sport' &&
         await page.ev('APEX.tape.ev.length') === e0 + 1,
     'the tape keeps its level, no event for it');
  ok(await page.ev('APEX._settings.tc') === 1,
     'the electronics stay as they are until the next start');

  // the engine brake after the level change: the bike keeps the run's level
  for (let k = 0; k < 4; k++) {
    await page.key('ArrowDown');
  }
  await page.key('ArrowRight');
  last = await page.ev('APEX.tape.ev[APEX.tape.ev.length - 1]');
  ok(last.type === 'elec' && last.elec.eb === 2 && last.elec.tc === 1 &&
         last.n === n0,
     'engine brake right: elec event eb 2 (' + JSON.stringify(last) + ')');
  ok(await page.ev(
         'JSON.stringify(APEX.player.assist) === JSON.stringify(AX.makeAssist("sport", APEX.player.assist.elec))'),
     'the bike rides on with the run\'s level (sport), the new electronics');
  ok(await page.ev(
         'JSON.stringify(AX.makeAssist("sport", APEX.player.assist.elec)) !== JSON.stringify(AX.makeAssist("pro", APEX.player.assist.elec))'),
     '(sport and pro differ)');

  // the camera: at once, not taped
  const evN = await page.ev('APEX.tape.ev.length');
  await page.key('ArrowDown');
  await page.key('ArrowRight');
  ok(await page.ev('APEX._settings.cam') === 'pole' &&
         await page.ev('APEX.tape.ev.length') === evN,
     'camera right: HECKKAMERA, nothing taped');
  ok(await page.ev(
         'document.querySelector("#pList .as-panel [data-row=cam] .as-pick b").textContent') ===
         'HECKKAMERA',
     'the chooser shows HECKKAMERA');

  // Esc: back to the pause's first list; WEITER
  await page.key('Escape');
  ok(await page.ev('APEX.state') === 'paused' &&
         await page.ev('APEX._ui.pauseItems()[1].id') === 'aids' &&
         !await page.ev('!!document.querySelector("#pList .as-panel")'),
     'Esc in the aids: back to the pause list');
  ok(await page.ev('APEX._ui.pauseItems()[1].id') === 'aids' &&
         await page.ev(
             'document.querySelector("#pList .m-item.sel") === document.querySelectorAll("#pList .m-item")[1]'),
     '... with FAHRHILFEN chosen');
  await page.ev('APEX._ui.pauseItems()[0].run()');
  ok(await page.ev('APEX.state') === 'race', 'WEITER: riding');

  // Ride on: a second on the throttle, then one off it (the engine brake
  // works), then the pause again. Headless Chrome takes seconds per frame,
  // not 60 frames a second (it would ride only a few dozen steps), so the
  // tool drives the frames itself, 60 to the second, undrawn (G._manual,
  // G._noRender): the same frame() and physics steps, the keys read as each
  // frame begins.
  // The browser's own frames stop.
  await page.ev('APEX._manual = true; APEX._noRender = true');
  await sleep(300);
  await page.ev(
      `(() => { const G = APEX, key = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c, bubbles: true })); G._r.resetClock(); let t = performance.now();
    for (let i = 0; i < 120; i++) { if (i === 0) key('keydown', 'KeyW'); if (i === 60) key('keyup', 'KeyW'); t += 1000 / 60; G._r.frame(t); } })()`);
  await page.key('Escape');
  const live = JSON.parse(await page.ev(
      'JSON.stringify({ packed: AX.packTape(APEX.tape), n: APEX.tape.n, x: APEX.player.x, z: APEX.player.z, speed: APEX.player.speed, crashed: APEX.player.crashed })'));
  ok(live.n >= n0 + 200 && !live.crashed,
     'rode on ' + (live.n - n0) + ' steps after the change');

  // the server's re-ride
  const r = reride(live.packed);
  ok(!!r, 'the packed tape reads (readTape)');
  if (r) {
    const d = Math.hypot(r.b.x - live.x, r.b.z - live.z);
    ok(r.R.snaps === 0 && r.R.maxDrift === 0,
       'ridden again: no correction (snaps ' + r.R.snaps + ', drift ' +
           r.R.maxDrift + ')');
    ok(d < 1e-6 && Math.abs(r.b.speed - live.speed) < 1e-6,
       'ends where the browser\'s bike stands (' + d.toExponential(2) +
           ' m, speed ' + r.b.speed.toFixed(4) + ' / ' + live.speed.toFixed(4) +
           ')');
    ok(JSON.stringify(r.b.assist.elec) ===
           JSON.stringify({tc: 1, abs: 0, wc: 0, eb: 2}),
       'the re-ride ends with the pause\'s electronics (' +
           JSON.stringify(r.b.assist.elec) + ')');
    // and the change mattered: without its events the re-ride ends elsewhere
    const q = reride(Object.assign({}, live.packed, {ev: []}));
    const dq = Math.hypot(q.b.x - live.x, q.b.z - live.z) +
        Math.abs(q.b.speed - live.speed);
    ok(dq > 1e-4,
       'without the elec events the re-ride differs (' + dq.toExponential(2) +
           ')');
    // ... and so does one that takes them a step late: the step the game
    // stood on is the one that counts
    const s1 = reride(Object.assign(
        {}, live.packed,
        {ev: live.packed.ev.map((e) => Object.assign({}, e, {n: e.n + 1}))}));
    const d1 = Math.hypot(s1.b.x - live.x, s1.b.z - live.z) +
        Math.abs(s1.b.speed - live.speed);
    ok(d1 > 1e-9,
       'the elec events a step late: the re-ride differs too (' +
           d1.toExponential(2) + ')');
  }

  // NEUSTART: the new level, with its electronics
  await page.ev('APEX._ui.restart()');
  await page.waitFor('APEX.state === "race" && APEX.tape', 60000);
  ok(await page.ev('APEX.tape.level') === 'pro',
     'after the restart the tape has the new level (' +
         await page.ev('APEX.tape.level') + ')');
  const el = await page.ev(
      'JSON.stringify({ tc: APEX._settings.tc, abs: APEX._settings.abs, wc: APEX._settings.wc, eb: APEX._settings.eb })');
  ok(el === JSON.stringify(await page.ev('AX.ELEC_PRESET.pro')),
     'and the level\'s electronics (' + el + ')');
  ok(await page.ev(
         'JSON.stringify(APEX.player.assist) === JSON.stringify(AX.makeAssist("pro", AX.ELEC_PRESET.pro))'),
     'the bike rides pro');

  // the key 1 (TC) and the key 3 (wheelie) with the pause's aids open: the
  // panel shows the new value at once
  await page.key('Escape');
  await page.key('ArrowDown');
  await page.key('Enter');
  for (const [key, k] of [['Digit1', 'tc'], ['Digit3', 'wc']]) {
    const v0 = await page.ev('APEX._settings.' + k);
    const shown0 = await page.ev(ON(k));
    await page.key(key);
    const v1 = await page.ev('APEX._settings.' + k);
    const want = await page.ev(OPT(k));
    ok(v1 !== v0 && await page.ev(ON(k)) === want &&
           await page.ev('APEX.player.assist.elec.' + k) === v1,
       'key ' + key.slice(5) + ' in the open panel: ' + k + ' ' + shown0 +
           ' > ' + await page.ev(ON(k)) + ' shown, on the bike (' + v0 + ' > ' +
           v1 + ')');
  }

  // the mouse: a field sets its value, the chooser's arrows step the camera,
  // the focus goes to the row clicked
  const click = async (sel) => {
    const r = await page.ev(
        '(() => { const e = document.querySelector(' + JSON.stringify(sel) +
        '); if (!e) return null; e.scrollIntoView({ block: "nearest" }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()');
    if (!r) return false;
    for (const type of ['mousePressed', 'mouseReleased']) {
      await page.cdp(
          'Input.dispatchMouseEvent',
          {type, x: r.x, y: r.y, button: 'left', clickCount: 1});
    }
    return true;
  };
  await click('#pList .as-panel [data-row=abs] .seg [data-ov="2"]');
  ok(await page.ev('APEX._settings.abs') === 2 &&
         await page.ev('APEX.player.assist.elec.abs') === 2 &&
         await page.ev(ON('abs')) === 'KURVEN-ABS' &&
         await page.ev(FOCUS) === 'abs',
     'click on KURVEN-ABS: set, on the bike, shown, its row focused');
  const cam0 = await page.ev('APEX._settings.cam');
  await click('#pList .as-panel [data-row=cam] [data-od="1"]');
  const cam1 = await page.ev('APEX._settings.cam');
  await click('#pList .as-panel [data-row=cam] [data-od="-1"]');
  ok(cam1 !== cam0 && await page.ev('APEX._settings.cam') === cam0 &&
         await page.ev(FOCUS) === 'cam',
     'the camera chevrons: ' + cam0 + ' > ' + cam1 + ' > back');
  await click('#pList [data-back]');
  ok(await page.ev('APEX.state') === 'paused' &&
         !await page.ev('!!document.querySelector("#pList .as-panel")') &&
         await page.ev('APEX._ui.pauseItems()[1].id') === 'aids',
     'a click on ZURÜCK: the pause list');

  // ZURÜCK by keys: Down past the camera, Enter
  // FAHRHILFEN is chosen: open it again
  await page.key('Enter');
  for (let k = 0; k < 8; k++) {
    await page.key('ArrowDown');
  }
  ok(await page.ev('!!document.querySelector("#pList [data-back].sel")') &&
         await page.ev(FOCUS) === null,
     'Down from the camera: ZURÜCK, and there it stays');
  await page.key('ArrowLeft');
  ok(await page.ev('!!document.querySelector("#pList .as-panel")'),
     'Left on ZURÜCK changes nothing');
  await page.key('Enter');
  ok(await page.ev('APEX.state') === 'paused' &&
         !await page.ev('!!document.querySelector("#pList .as-panel")'),
     'Enter on ZURÜCK: the pause list');

  // the pad: D-pad down and right change the TC, B goes back; the footer shows
  // the pad's symbols
  const PAD = {
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    mapping: 'standard',
  };
  const frames = (n) =>
      page.ev(`(() => { let t = performance.now(); for (let i = 0; i < ${
          n}; i++) { t += 1000 / 60; APEX._r.frame(t); } })()`);
  const pad = async (...idx) => {
    await page.pad(Object.assign({}, PAD, {
      buttons: Array.from({length: 16}, (_, i) => (idx.includes(i) ? 1 : 0)),
    }));
    await frames(3);
    await page.pad(Object.assign({}, PAD, {buttons: []}));
    await frames(3);
  };
  await page.key('Enter');
  const tcP = await page.ev('APEX._settings.tc');
  await pad(13);
  await pad(15);
  ok(await page.ev(FOCUS) === 'tc' &&
         await page.ev('APEX._settings.tc') !== tcP &&
         await page.ev(ON('tc')) === await page.ev(OPT('tc')),
     'pad: D-pad down to TC, right changes it (' + tcP + ' > ' +
         await page.ev('APEX._settings.tc') + ')');
  const padFoot = await page.ev('document.getElementById("pKeys").textContent');
  ok(await page.ev('APEX.device') === 'pad' && /D-Pad/.test(padFoot) &&
         !/Esc/.test(padFoot),
     'the footer hint follows the pad (' + padFoot + ')');
  await pad(1);
  ok(await page.ev('APEX.state') === 'paused' &&
         !await page.ev('!!document.querySelector("#pList .as-panel")') &&
         await page.ev('APEX._ui.pauseItems()[1].id') === 'aids',
     'pad B: the pause list');
  // a key: the keys' hints again
  await page.pad(null);
  await page.key('Enter');

  // the window sizes: the panel and ZURÜCK on screen or reached by scrolling,
  // no label cut without its ellipsis, nothing over the heading or the footer
  for (const [w, h] of [[640, 360], [1280, 720], [1920, 1080]]) {
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: w, height: h, deviceScaleFactor: 1, mobile: false});
    await sleep(300);
    // drawn again at this size
    await page.key('ArrowUp');
    await page.key('ArrowDown');
    const L = await page.ev(LAYOUT);
    ok(L.reach,
       w + 'x' + h +
           ': every row and ZURÜCK on screen, or brought there by scrolling (' +
           JSON.stringify(L.miss) + ')');
    ok(L.cut.length === 0,
       w + 'x' + h + ': no label cut off without an ellipsis' +
           (L.cut.length ? ' (' + L.cut.join(', ') + ')' : ''));
    ok(L.clear,
       w + 'x' + h + ': the panel clear of the heading and the footer (' +
           JSON.stringify(L.boxes) + ')');
    ok(L.even,
       w + 'x' + h + ': the bars one width, the fields one width (' +
           JSON.stringify(L.w) + ')');
    if (shots) {
      await page.ev(
          'document.querySelector("#pList").scrollTop = 0; APEX._manual = false; APEX._noRender = false; APEX._r.frame(performance.now())');
      await sleep(2500);
      await page.shot(path.join(shots, 'task-10-pause-aids-' + w + '.png'));
      await page.ev('APEX._manual = true; APEX._noRender = true');
      await sleep(300);
    }
  }
  // serve.py has no /api
  const errs = page.errors().filter((e) => !/\/api\//.test(e));
  ok(errs.length === 0,
     'no errors in the page' +
         (errs.length ? ' (' + errs.join(' | ') + ')' : ''));
} catch (e) {
  bad++;
  console.log('FAIL ' + e.message);
} finally {
  if (page) await page.close();
  srv.stop();
}
process.exit(bad ? 1 : 0);
