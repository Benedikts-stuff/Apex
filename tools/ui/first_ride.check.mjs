/**
 * @fileoverview Check: a new rider's first ride, in headless Chrome
 * (tools/ui/lib.mjs).
 *
 * - With nothing saved but the sound the game starts on KESTREL DOWNS (the
 *   newest circuit, not the Schwarzhornpass with its hairpins), the CORSA 600
 *   (easier than the STRADA), a time trial, SPORT; the track card shows it,
 *   with the NEW ribbon until its day (and on no other track's card).
 * - START builds that track and rides it on that bike; a saved bike stays.
 * - Riders from before: the pass stored without a best on any track goes to
 *   Kestrel Downs, once; with a best, another track or the pass picked later it
 *   stays.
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
  ok(set === 'downs,corsa,tt,sport',
     'a new rider: Kestrel Downs, CORSA, time trial, SPORT (' + set + ')');
  await page.ev('APEX._ui.setTab("fahren"); APEX._ui.renderMain()');
  const card = await page.ev(
      'document.querySelector("#mMain [data-row=track]").textContent');
  ok(card.includes('KESTREL DOWNS'), 'the track card shows KESTREL DOWNS');
  const RIB =
      '[...document.querySelectorAll("#mMain .tk-new")].map((e) => e.textContent).join()';
  const rib = async (track, at) => {
    await page.ev(`(() => {
      APEX._settings.track = "${track}";
      const now = Date.now;
      Date.now = () => ${at};
      APEX._ui.renderMain();
      Date.now = now;
    })()`);
    return page.ev(RIB);
  };
  const day = Date.UTC(2027, 0, 10);
  const ribs = [
    await rib('downs', day),
    await rib('capovento', day),
    await rib('downs', Date.UTC(2027, 1, 2)),
  ].join('|');
  ok(ribs === 'NEU||',
     'the ribbon NEU: on Kestrel Downs, not on Capo Vento, gone in February (' +
         ribs + ')');
  await page.ev('APEX._settings.track = "downs"; APEX._ui.renderMain()');
  await sleep(500);
  if (shots) await page.shot(path.join(shots, 'first-ride-menu.png'));
  await page.ev('APEX._ms.row = "start"');
  await page.key('Enter');
  await page.waitFor('APEX.state === "race"', 180000);
  ok(await page.ev('APEX.track.id') === 'downs', 'START rides Kestrel Downs');
  const rides = await page.ev('APEX.player.spec.id');
  ok(rides === 'corsa', 'on the CORSA (' + rides + ')');
  await sleep(1500);
  if (shots) await page.shot(path.join(shots, 'first-ride-race.png'));
  // The check's server has no api/: that 404 is its own.
  const errs = page.errors().filter((e) => !e.includes('/api/'));
  ok(errs.length === 0,
     'no errors in the page' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await page.close();

  // Riders from before: what the game opens on and what it stores.
  const STORED =
      '(() => { const o = JSON.parse(localStorage.getItem("apex3_settings")); return [APEX._settings.track, o.track, o.trackMoved, o.bike].join(); })()';
  const opens = async (settings, storage = {}, pick = '') => {
    page = await openGame(srv.port, {settings, storage});
    await page.waitFor(MENU, 120000);
    let r = await page.ev(STORED);
    // Picked in the menu: from the track it opened on, so many keys left.
    if (pick) {
      await page.ev(
          'APEX._ui.setTab("fahren"); APEX._ms.row = "track"; APEX._ui.renderMain()');
      for (let i = 0; i < 7; i++) {
        if (await page.ev('APEX._settings.track') === pick) break;
        await page.key('ArrowLeft');
      }
      r += ' ' + await page.ev(STORED);
    }
    await page.close();
    page = null;
    return r;
  };
  const best = {apex2_best_pass_corsa_v2: {time: 99}};
  const old = (track) => ({track, bike: 'corsa', trackMoved: 0});
  let r = await opens(old('pass'), {}, 'pass');
  ok(r === 'downs,downs,1,corsa pass,pass,1,corsa',
     'the pass stored, no best yet: Kestrel Downs, stored, the bike kept; the pass picked then is stored as seen to (' +
         r + ')');
  r = await opens(old('pass'), best);
  ok(r === 'pass,pass,1,corsa',
     'the pass stored, a best: it stays (' + r + ')');
  r = await opens(old('waldring'));
  ok(r === 'waldring,waldring,1,corsa',
     'another track stored, no best: it stays (' + r + ')');
  // The bike here is the STRADA: a saved one stays, also without a best.
  r = await opens({track: 'pass', bike: 'strada', trackMoved: 1});
  ok(r === 'pass,pass,1,strada',
     'the pass picked after that and the STRADA, no best: both stay (' + r +
         ')');
} catch (e) {
  bad++;
  console.log('FAIL ' + e.message);
} finally {
  if (page) await page.close();
  srv.stop();
}
process.exit(bad ? 1 : 0);
