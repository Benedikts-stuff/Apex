/* APEX: the rider aids in the pause (Phase 1 design C). The pause has FAHRHILFEN after WEITER: the SETUP rows (bikeSet without the
   bike). TC, ABS, WC and the engine brake apply at once and go onto the tape as an 'elec' event at the step the game stands still on,
   as the keys 1-4 do; the camera at once; the level (Easy/Sport/Pro) only from the next start - the server checks it per run.
   The run is then ridden on, packed as the browser sends it and ridden again in Node the way the server does (api/_verify.js: its
   grid bike, readTape, the strict Replayer): no correction, and it ends where the browser's bike stands.
   The keys 1-4 with the aids list open: the list shows the new value.
   Writes shots/task-6-pause-aids.png when run with SHOTS=dir.   node tools/ui/pause_aids.check.mjs */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { startServer, openGame, sleep } from './lib.mjs';

const require = createRequire(import.meta.url);
const { AX, track } = require('../../api/_lib.js');
const { readTape, gridBike, MAX_STEPS } = require('../../api/_verify.js');

let bad = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) bad++; };
const shots = process.env.SHOTS;
const BIKE = 'corsa', TRACK = 'waldring';

/* the server's re-ride of a piece of tape from the grid (verifyLap's first piece, without waiting for a lap to end) */
function reride(packed) {
  const t = track(TRACK).t, tape = readTape(packed, MAX_STEPS);
  if (!tape) return null;
  const { b, snap } = gridBike(t, AX.BIKES[BIKE], packed.level, packed.elec0, packed, true, packed.weather || 'dry');
  tape.snap = snap; tape.level = packed.level; tape.elec0 = packed.elec0;
  const R = new AX.Replayer(tape, b, { strict: true });
  while (R.step()) { /* every step of the tape */ }
  return { b, R };
}

const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, { settings: { track: TRACK, bike: BIKE, pick: 'tt', assist: 'sport', tc: 0, abs: 0, wc: 0, eb: 1, cam: 'chase', sky: 'violet', lang: 'de' }, size: [1280, 720] });
  await page.waitFor('window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")', 120000);

  /* GARAGE's preset row (Task 10): VOLL, AUS and SPORT each set their electronics; SPORT is TC 1, ABS front only, wheelie 2, engine
     brake medium, and the panel shows them */
  const elec = () => page.ev('JSON.stringify({ tc: APEX._settings.tc, abs: APEX._settings.abs, wc: APEX._settings.wc, eb: APEX._settings.eb })');
  await page.ev('APEX._ui.setTab("garage"); APEX._ms.row = "assist"; APEX._ui.renderMain()');
  await page.key('ArrowLeft');
  ok(await page.ev('APEX._settings.assist') === 'easy' && await elec() === '{"tc":3,"abs":2,"wc":3,"eb":3}', 'GARAGE: VOLL sets TC 3, ABS 2, WC 3, EB 3 (' + await elec() + ')');
  await page.key('ArrowRight'); await page.key('ArrowRight');
  ok(await page.ev('APEX._settings.assist') === 'pro' && await elec() === '{"tc":0,"abs":0,"wc":0,"eb":1}', 'GARAGE: AUS sets TC 0, ABS 0, WC 0, EB 1 (' + await elec() + ')');
  await page.key('ArrowLeft');
  ok(await page.ev('APEX._settings.assist') === 'sport' && await elec() === '{"tc":1,"abs":1,"wc":2,"eb":2}', 'GARAGE: SPORT sets TC 1, ABS 1, WC 2, EB 2 (' + await elec() + ')');
  const shown = await page.ev('["tc", "abs", "wc", "eb"].map((k) => document.querySelector("#mMain .as-panel [data-row=" + k + "] .seg .on").textContent).join(" / ")');
  ok(shown === '1 / NUR VORNE / 2 / MITTEL', 'GARAGE shows SPORT\'s TC 1 / NUR VORNE / 2 / MITTEL (' + shown + ')');
  if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.shot(path.join(shots, 'task-10-garage-sport-1280.png')); }
  // (the ride below starts from the seeded electronics: sport, all off)
  await page.ev('Object.assign(APEX._settings, { assist: "sport", tc: 0, abs: 0, wc: 0, eb: 1 }); APEX._ui.setTab("fahren")');

  await page.ev('APEX._ms.row = "start"'); await page.key('Enter');
  await page.waitFor('APEX.state === "race"', 180000);
  await sleep(1000);
  await page.key('Escape');
  ok(await page.ev('APEX.state') === 'paused', 'Escape pauses');
  const main = await page.ev('JSON.stringify(APEX._ui.pauseItems().map((i) => i.id || i.label))');
  ok(await page.ev('APEX._ui.pauseItems()[1].id') === 'aids', 'the pause has the aids item after WEITER (' + main + ')');
  await page.ev('APEX._ui.pauseItems().find((i) => i.id === "aids").run()');
  const rows = await page.ev('APEX._ui.pauseItems().map((i) => i.k || i.label).join()');
  ok(rows === 'assist,tc,abs,wc,eb,cam,ZURÜCK', 'the aids list: the SETUP rows without the bike, then ZURÜCK (' + rows + ')');
  ok(await page.ev('document.getElementById("pauseH").textContent') === 'FAHRHILFEN', 'its heading: FAHRHILFEN');
  if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.shot(path.join(shots, 'task-6-pause-aids.png')); }

  // TC: at once, onto the tape at the step the game stands on
  const n0 = await page.ev('APEX.tape.n'), e0 = await page.ev('APEX.tape.ev.length');
  await page.key('ArrowDown'); await page.key('ArrowRight');
  let last = await page.ev('APEX.tape.ev[APEX.tape.ev.length - 1]');
  ok(await page.ev('APEX.tape.ev.length') === e0 + 1 && last.type === 'elec' && last.elec.tc === 1 && last.n === n0, 'TC right: an elec event with tc 1 at the frozen step ' + n0 + ' (' + JSON.stringify(last) + ')');
  ok(await page.ev('APEX._settings.tc === 1 && APEX.player.assist.elec.tc === 1'), 'TC 1 is set and on the bike');

  // the level: only from the next start
  await page.key('ArrowUp'); await page.key('ArrowRight');
  ok(await page.ev('APEX._settings.assist') === 'pro', 'level right: pro chosen');
  const note = await page.ev('document.getElementById("pNote").textContent');
  ok(note === 'gilt ab Neustart', 'the note says so (' + note + ')');
  ok(await page.ev('APEX.tape.level') === 'sport' && await page.ev('APEX.tape.ev.length') === e0 + 1, 'the tape keeps its level, no event for it');
  ok(await page.ev('APEX._settings.tc') === 1, 'the electronics stay as they are until the next start');

  // the engine brake after the level change: the bike keeps the run's level
  for (let k = 0; k < 4; k++) await page.key('ArrowDown');
  await page.key('ArrowRight');
  last = await page.ev('APEX.tape.ev[APEX.tape.ev.length - 1]');
  ok(last.type === 'elec' && last.elec.eb === 2 && last.elec.tc === 1 && last.n === n0, 'engine brake right: elec event eb 2 (' + JSON.stringify(last) + ')');
  ok(await page.ev('JSON.stringify(APEX.player.assist) === JSON.stringify(AX.makeAssist("sport", APEX.player.assist.elec))'), 'the bike rides on with the run\'s level (sport), the new electronics');
  ok(await page.ev('JSON.stringify(AX.makeAssist("sport", APEX.player.assist.elec)) !== JSON.stringify(AX.makeAssist("pro", APEX.player.assist.elec))'), '(sport and pro differ)');

  // the camera: at once, not taped
  const evN = await page.ev('APEX.tape.ev.length');
  await page.key('ArrowDown'); await page.key('ArrowRight');
  ok(await page.ev('APEX._settings.cam') === 'pole' && await page.ev('APEX.tape.ev.length') === evN, 'camera right: HECKKAMERA, nothing taped');

  // Esc: back to the pause's first list; WEITER
  await page.key('Escape');
  ok(await page.ev('APEX.state') === 'paused' && await page.ev('APEX._ui.pauseItems()[1].id') === 'aids', 'Esc in the aids: back to the pause');
  await page.ev('APEX._ui.pauseItems()[0].run()');
  ok(await page.ev('APEX.state') === 'race', 'WEITER: riding');

  /* ride on: a second on the throttle, then one off it (the engine brake works), then the pause again. Headless Chrome draws a frame
     in seconds, not 60 a second (it would ride a few dozen steps): the tool drives the frames itself, 60 to the second, undrawn
     (G._manual, G._noRender) - the same frame() and physics steps, the keys read as each frame begins */
  await page.ev('APEX._manual = true; APEX._noRender = true'); await sleep(300);      // (the browser's own frames stop)
  await page.ev(`(() => { const G = APEX, key = (t, c) => window.dispatchEvent(new KeyboardEvent(t, { code: c, key: c, bubbles: true })); G._r.resetClock(); let t = performance.now();
    for (let i = 0; i < 120; i++) { if (i === 0) key('keydown', 'KeyW'); if (i === 60) key('keyup', 'KeyW'); t += 1000 / 60; G._r.frame(t); } })()`);
  await page.key('Escape');
  const live = JSON.parse(await page.ev('JSON.stringify({ packed: AX.packTape(APEX.tape), n: APEX.tape.n, x: APEX.player.x, z: APEX.player.z, speed: APEX.player.speed, crashed: APEX.player.crashed })'));
  ok(live.n >= n0 + 200 && !live.crashed, 'rode on ' + (live.n - n0) + ' steps after the change');

  // the server's re-ride
  const r = reride(live.packed);
  ok(!!r, 'the packed tape reads (readTape)');
  if (r) {
    const d = Math.hypot(r.b.x - live.x, r.b.z - live.z);
    ok(r.R.snaps === 0 && r.R.maxDrift === 0, 'ridden again: no correction (snaps ' + r.R.snaps + ', drift ' + r.R.maxDrift + ')');
    ok(d < 1e-6 && Math.abs(r.b.speed - live.speed) < 1e-6, 'ends where the browser\'s bike stands (' + d.toExponential(2) + ' m, speed ' + r.b.speed.toFixed(4) + ' / ' + live.speed.toFixed(4) + ')');
    ok(JSON.stringify(r.b.assist.elec) === JSON.stringify({ tc: 1, abs: 0, wc: 0, eb: 2 }), 'the re-ride ends with the pause\'s electronics (' + JSON.stringify(r.b.assist.elec) + ')');
    // and the change mattered: without its events the re-ride ends elsewhere
    const q = reride(Object.assign({}, live.packed, { ev: [] }));
    const dq = Math.hypot(q.b.x - live.x, q.b.z - live.z) + Math.abs(q.b.speed - live.speed);
    ok(dq > 1e-4, 'without the elec events the re-ride differs (' + dq.toExponential(2) + ')');
    // ... and so does one that takes them a step late: the step the game stood on is the one that counts
    const s1 = reride(Object.assign({}, live.packed, { ev: live.packed.ev.map((e) => Object.assign({}, e, { n: e.n + 1 })) }));
    const d1 = Math.hypot(s1.b.x - live.x, s1.b.z - live.z) + Math.abs(s1.b.speed - live.speed);
    ok(d1 > 1e-9, 'the elec events a step late: the re-ride differs too (' + d1.toExponential(2) + ')');
  }

  // NEUSTART: the new level, with its electronics
  await page.ev('APEX._ui.restart()');
  await page.waitFor('APEX.state === "race" && APEX.tape', 60000);
  ok(await page.ev('APEX.tape.level') === 'pro', 'after the restart the tape has the new level (' + await page.ev('APEX.tape.level') + ')');
  const el = await page.ev('JSON.stringify({ tc: APEX._settings.tc, abs: APEX._settings.abs, wc: APEX._settings.wc, eb: APEX._settings.eb })');
  ok(el === JSON.stringify(await page.ev('AX.ELEC_PRESET.pro')), 'and the level\'s electronics (' + el + ')');
  ok(await page.ev('JSON.stringify(APEX.player.assist) === JSON.stringify(AX.makeAssist("pro", AX.ELEC_PRESET.pro))'), 'the bike rides pro');

  // the key 1 (TC) with the pause's aids open: the list shows the new value at once (final review M7)
  await page.key('Escape'); await page.ev('APEX._ui.pauseItems().find((i) => i.id === "aids").run()');
  const tcRow = 'document.querySelectorAll("#pList .m-item")[1].querySelector(".val span").textContent';
  const tc0 = await page.ev('APEX._settings.tc'), shown0 = await page.ev(tcRow);
  await page.key('Digit1');
  const tc1 = await page.ev('APEX._settings.tc'), want = await page.ev('(() => { const r = APEX._ui.pauseItems()[1]; return r.opts.find((o) => o[0] === APEX._settings.tc)[1]; })()');
  ok(tc1 !== tc0 && await page.ev(tcRow) === want, 'key 1 in the open aids list: TC ' + shown0 + ' > ' + await page.ev(tcRow) + ' shown (' + tc0 + ' > ' + tc1 + ')');
} catch (e) { bad++; console.log('FAIL ' + e.message); }
finally { if (page) await page.close(); srv.stop(); }
process.exit(bad ? 1 : 0);
