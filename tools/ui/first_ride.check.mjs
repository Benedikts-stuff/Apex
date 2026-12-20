/**
 * @fileoverview Check: a new rider's first ride, in headless Chrome
 * (tools/ui/lib.mjs).
 *
 * - With nothing saved but the sound the game starts on CAPO VENTO (a wide
 *   circuit, not the Schwarzhornpass with its hairpins), the STRADA, a time
 *   trial, SPORT; the track card shows it.
 * - START builds that track and rides it.
 * - A saved track stays as it is.
 *
 *     node tools/ui/first_ride.check.mjs
 * With SHOTS=dir it also writes first-ride-{menu,race}.png there.
 */
import fs from 'fs';
import path from 'path';
import {startServer, openGame, sleep} from './lib.mjs';

const shots = process.env.SHOTS;
const MENU =
    'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")';
let bad = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) bad++;
};
const srv = await startServer();
let page;
try {
  if (shots) fs.mkdirSync(shots, {recursive: true});
  page = await openGame(srv.port, {settings: {lang: 'de'}, size: [1280, 720]});
  await page.waitFor(MENU, 120000);
  const set = await page.ev(
      '["track", "bike", "mode", "assist"].map((k) => APEX._settings[k]).join()');
  ok(set === 'capovento,strada,tt,sport',
     'a new rider: Capo Vento, STRADA, time trial, SPORT (' + set + ')');
  await page.ev('APEX._ui.setTab("fahren"); APEX._ui.renderMain()');
  const card = await page.ev(
      'document.querySelector("#mMain [data-row=track]").textContent');
  ok(card.includes('CAPO VENTO'), 'the track card shows CAPO VENTO');
  await sleep(500);
  if (shots) await page.shot(path.join(shots, 'first-ride-menu.png'));
  await page.ev('APEX._ms.row = "start"');
  await page.key('Enter');
  await page.waitFor('APEX.state === "race"', 180000);
  ok(await page.ev('APEX.track.id') === 'capovento', 'START rides Capo Vento');
  await sleep(1500);
  if (shots) await page.shot(path.join(shots, 'first-ride-race.png'));
  ok(page.errors.length === 0,
     'no errors in the page' +
         (page.errors.length ? ': ' + page.errors.join(' | ') : ''));
  await page.close();

  page = await openGame(srv.port, {settings: {track: 'pass'}});
  await page.waitFor(MENU, 120000);
  ok(await page.ev('APEX._settings.track') === 'pass', 'a saved track stays');
} catch (e) {
  bad++;
  console.log('FAIL ' + e.message);
} finally {
  if (page) await page.close();
  srv.stop();
}
process.exit(bad ? 1 : 0);
