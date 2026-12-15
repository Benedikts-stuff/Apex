/**
 * @fileoverview Checks that the weather (sky) is chosen on the track card of
 * the main screen, not in the settings.
 *
 * Left/Right on the weather row cycles violet -> blue -> rain -> violet,
 * saves, builds nothing; START with the rain sky builds it (wet world, wet
 * bike). Writes task-5-weather-dry.png and -wet.png into SHOTS=dir when set.
 * Runs the game in headless Chrome (tools/ui/lib.mjs: python3 and Chrome).
 *
 *     node tools/ui/weather.check.mjs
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
  page = await openGame(
      srv.port, {settings: {track: 'waldmoto', sky: 'violet', lang: 'de'}});
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  const b0 = await page.ev('APEX._builds');
  ok(await page.ev('APEX._ms.row') === 'start' &&
         await page.ev('APEX._ms.tab') === 'fahren',
     'the menu opens on FAHREN, START (' + await page.ev('APEX._ms.row') + ')');
  for (let k = 0; k < 2; k++) {
    await page.key('ArrowUp');
  }
  ok(await page.ev('APEX._ms.row') === 'weather',
     'ArrowUp x2 (mode, weather): the weather row');
  if (shots) {
    fs.mkdirSync(shots, {recursive: true});
    await page.shot(path.join(shots, 'task-5-weather-dry.png'));
  }
  await page.key('ArrowRight');
  ok(await page.ev('APEX._settings.sky') === 'blue', 'right: blue');
  await page.key('ArrowRight');
  ok(await page.ev('APEX._settings.sky') === 'rain', 'right: rain');
  await page.key('ArrowRight');
  ok(await page.ev('APEX._settings.sky') === 'violet', 'right: back to violet');
  await page.key('ArrowLeft');
  ok(await page.ev('APEX._settings.sky') === 'rain', 'left: rain');
  const labels = await page.ev(
      '[...document.querySelectorAll(".mm-weather span")].map((s) => s.textContent + (s.classList.contains("on") ? "*" : "")).join("|")');
  ok(labels === 'ABENDSONNE|KLAR|NASS*',
     'three labels, NASS on (' + labels + ')');
  ok(await page.ev('APEX._builds') === b0,
     'choosing the weather builds nothing');
  const iconsSmall = await page.ev(
      '[...document.querySelectorAll(".mm-weather svg.wx-i")].filter((i) => i.getBoundingClientRect().width > 0).length');
  ok(iconsSmall === 0,
     '640x360: the weather icons fold away, the row stays one line (' +
         iconsSmall + ' shown)');
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
  await sleep(200);
  const icons = await page.ev(
      '[...document.querySelectorAll(".mm-weather span")].map((s) => !!s.querySelector("svg.wx-i") && s.querySelector("svg.wx-i").getBoundingClientRect().width >= 12).join("|")');
  ok(icons === 'true|true|true',
     'each weather field has its icon, drawn at least 12 px wide (' + icons +
         ')');
  await page.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 640, height: 360, deviceScaleFactor: 1, mobile: false});
  await sleep(200);
  await page.ev(
      'document.querySelector(".mm-weather [data-sky=\\"violet\\"] svg").dispatchEvent(new MouseEvent("click", { bubbles: true }))');
  ok(await page.ev('APEX._settings.sky') === 'violet',
     'a click on the icon itself picks its weather');
  // Back to NASS for the shot below.
  await page.ev(
      'document.querySelector(".mm-weather [data-sky=\\"rain\\"]").click()');
  if (shots) await page.shot(path.join(shots, 'task-5-weather-wet.png'));
  // A click on a label picks it.
  await page.ev(
      'document.querySelector(".mm-weather [data-sky=\\"blue\\"]").click()');
  ok(await page.ev('APEX._settings.sky') === 'blue' &&
         await page.ev('APEX._ms.row') === 'weather',
     'click on KLAR picks blue');
  await page.ev(
      'document.querySelector(".mm-weather [data-sky=\\"rain\\"]").click()');
  ok(await page.ev('APEX._builds') === b0, 'clicking builds nothing');
  // No sky row in the settings.
  await page.ev('APEX._ui.goScr("settings")');
  ok(await page.ev('APEX._ui.menuItems().some((i) => i.k === "sky")') === false,
     'the settings screen has no sky row');
  ok(await page.ev('APEX._ui.menuItems().some((i) => i.k === "quality")') ===
         true,
     '... and still the quality row');
  await page.ev('APEX._ui.goScr("main")');
  // START builds the rain sky once.
  await page.ev('APEX._ms.row = "start"');
  await page.key('Enter');
  await page.waitFor(
      'APEX.state === "countdown" || APEX.state === "race"', 120000);
  ok(await page.ev('APEX._builds') === b0 + 1,
     'START built once (' + b0 + ' -> ' + await page.ev('APEX._builds') + ')');
  ok(await page.ev('APEX.player.weather') === 'wet' &&
         !!await page.ev('APEX.world.wet'),
     'rain: wet bike and wet world');
  // The pause settings have no sky row either.
  await page.key('Escape');
  await sleep(200);
  // Pause menu: WEITER, FAHRHILFEN, EINSTELLUNGEN.
  await page.key('ArrowDown');
  await page.key('ArrowDown');
  await page.key('Enter');
  await sleep(200);
  const items = await page.ev(
      'JSON.stringify(APEX._ui.pauseItems().map((i) => i.k || i.id || i.label))');
  ok(items.includes('quality') && !items.includes('sky'),
     'the pause settings have no sky row (' + items + ')');
} catch (e) {
  bad++;
  console.log('FAIL ' + e.message);
} finally {
  if (page) await page.close();
  srv.stop();
}
process.exit(bad ? 1 : 0);
