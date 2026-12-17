/**
 * @fileoverview Checks the TASTENLEGENDE AN/AUS row on the settings page: AUS
 * hides the rows of keys (the menus' footers, the pause's, the hint at a
 * run's start).
 *
 * Runs the real game in headless Chrome (via ./lib.mjs). Proves:
 * - the row is there, AN by default, and the legends show;
 * - Right on the row sets AUS at once: the settings page's own footer goes;
 * - BACK puts it back (as every setting), BESTÄTIGEN keeps and saves it;
 * - with AUS the main screen has no footer, and after a reload it is still
 *   AUS (a saved choice stays);
 * - with AUS the run's start shows no hint and the pause's FAHRHILFEN no
 *   footer; AN from the pause's settings brings the legends back at once and
 *   BESTÄTIGEN keeps it.
 *
 * Usage:
 *     node tools/ui/legend_setting.check.mjs
 * With SHOTS=dir it writes dir/legend-setting.png (the row on AUS) and
 * dir/legend-off-menu.png (the main screen without the legend).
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
if (shots) fs.mkdirSync(shots, {recursive: true});

const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, {
    settings: {track: 'pass', bike: 'corsa', pick: 'tt', mode: 'tt', lang: 'de'},
    size: [1280, 720],
  });
  const ready = () => page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  await ready();
  // Shown: in the layout and not display: none (offsetParent is null for a
  // hidden element or one inside a hidden one).
  const shown = (id) =>
      page.ev(`(() => { const e = document.getElementById('${
          id}'); return !!e && !!e.offsetParent && e.offsetHeight > 0; })()`);
  const val = () => page.ev(
      `(() => { const r = [...document.querySelectorAll('#mList .m-item')].find((e) => e.querySelector('.lab') && e.querySelector('.lab').textContent === 'TASTENLEGENDE'); return r ? r.querySelector('.val span').textContent : null; })()`);
  const saved = () =>
      page.ev('JSON.parse(localStorage.getItem("apex3_settings")).legend');

  ok(await page.ev('APEX._settings.legend') === 'on',
     'TASTENLEGENDE is AN by default');
  ok(await shown('mFoot'), 'AN: the main screen shows its footer of keys');

  await page.ev('APEX._ui.goScr("settings")');
  await sleep(200);
  ok(await val() === 'AN', 'the settings page has the row, showing AN');
  ok(await shown('mKeys'), 'AN: the settings page shows its footer of keys');
  const i = await page.ev(
      `APEX._ui.menuItems().findIndex((it) => it.k === 'legend')`);
  for (let k = 0; k < i; k++) {
    await page.key('ArrowDown');
    await sleep(80);
  }
  await page.key('ArrowRight');
  await sleep(150);
  ok(await page.ev('APEX._settings.legend') === 'off' && await val() === 'AUS',
     'keys: Right on the row sets AUS');
  ok(!await shown('mKeys') &&
         await page.ev('document.body.classList.contains("no-legend")'),
     'AUS: the settings page\'s footer goes at once');
  if (shots) await page.shot(path.join(shots, 'legend-setting.png'));

  // BACK puts it back, as every setting.
  await page.ev('APEX._ui.menuItem("back")');
  await sleep(200);
  ok(await page.ev('APEX._settings.legend') === 'on' && await shown('mFoot'),
     'BACK: AN again, the main screen\'s footer is there');

  // AUS kept by BESTÄTIGEN.
  await page.ev('APEX._ui.goScr("settings")');
  await sleep(200);
  await page.ev(
      `[...document.querySelectorAll('#mList .m-item')].find((e) => e.querySelector('.lab').textContent === 'TASTENLEGENDE').querySelector('[data-d="1"]').click()`);
  await sleep(150);
  ok(await val() === 'AUS', 'mouse: a click on › sets AUS');
  await page.ev('APEX._ui.menuItem("confirm")');
  await sleep(300);
  ok(await page.ev('APEX._settings.legend') === 'off' && await saved() === 'off',
     'BESTÄTIGEN: AUS kept and saved');
  ok(!await shown('mFoot'), 'AUS: the main screen has no footer of keys');
  if (shots) {
    await sleep(600);
    await page.shot(path.join(shots, 'legend-off-menu.png'));
  }

  // A saved choice stays.
  await page.reload();
  await ready();
  ok(await page.ev('APEX._settings.legend') === 'off' && !await shown('mFoot'),
     'after a reload: still AUS, no footer');

  // A run's start and the pause.
  await page.ev('APEX._ui.startFromMenu()');
  await page.waitFor(
      'APEX.state === "countdown" || APEX.state === "race"', 120000);
  await sleep(300);
  ok(await page.ev('document.getElementById("hint").innerHTML !== ""') &&
         !await shown('hint'),
     'AUS: the run\'s start has its hint, not shown');
  // The pause's footer of keys is on its FAHRHILFEN page.
  const aids = () => page.ev(
      `APEX._ui.pauseItems().find((q) => q.id === 'aids').run()`);
  await page.ev('APEX._ui.togglePause()');
  await sleep(300);
  await aids();
  await sleep(200);
  ok(await page.ev('document.getElementById("pKeys").innerHTML !== ""') &&
         !await shown('pKeys'),
     'AUS: the pause\'s FAHRHILFEN have their footer, not shown');
  // The pause's settings: its row's › sets AN at once.
  await page.ev('APEX._ui.togglePause()');
  await sleep(200);
  await page.ev('APEX._ui.togglePause()');
  await sleep(200);
  await page.ev(
      `APEX._ui.pauseItems().find((q) => q.label === 'EINSTELLUNGEN').run()`);
  await sleep(200);
  await page.ev(
      `[...document.querySelectorAll('#pList .m-item')].find((e) => e.querySelector('.lab') && e.querySelector('.lab').textContent === 'TASTENLEGENDE').querySelector('[data-d="1"]').click()`);
  await sleep(200);
  ok(await page.ev(
         'APEX._settings.legend === "on" && !document.body.classList.contains("no-legend")'),
     'AN from the pause\'s settings: the legends are back at once');
  // BESTÄTIGEN keeps it (leaving the pause would put it back).
  await page.ev(
      `APEX._ui.pauseItems().find((q) => q.id === 'confirm').run()`);
  await sleep(200);
  await aids();
  await sleep(200);
  ok(await shown('pKeys'), 'AN: the pause\'s FAHRHILFEN show their footer');
} catch (e) {
  console.log('FAIL ' + (e && e.stack || e));
  bad++;
} finally {
  if (page) await page.close();
  srv.stop();
}
console.log(bad ? bad + ' FAILED' : 'all ok');
process.exit(bad ? 1 : 0);
