/* APEX: the launch basics (Task 12): the legal pages are served, their links sit in the main screen's foot (new tab, noopener) and on the
   settings page, and the notice on phones shows for a coarse pointer without a pad (touch answers it) but not on a desktop page.
   Writes shots/task-12-footer.png and shots/task-12-phone.png when run with SHOTS=dir.   node tools/ui/legal.check.mjs */
import fs from 'fs';
import path from 'path';
import { startServer, openGame, sleep } from './lib.mjs';

let bad = 0;
const ok = (c, msg) => { process.stderr.write((c ? 'ok   ' : 'FAIL ') + msg + '\n'); if (!c) bad++; };
const shots = process.env.SHOTS; if (shots) fs.mkdirSync(shots, { recursive: true });
const srv = await startServer();
let page, ph;
try {
  for (const f of ['impressum.html', 'datenschutz.html']) { const r = await fetch('http://127.0.0.1:' + srv.port + '/' + f); const t = await r.text(); ok(r.ok && t.includes('Text folgt') && t.includes('index.html') && t.includes('style.css'), f + ' is served, with the placeholder, the look and a link back'); }
  page = await openGame(srv.port, { settings: { track: 'waldring', bike: 'corsa', pick: 'tt', lang: 'de' }, size: [1280, 720] });
  await page.waitFor('window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")', 120000);
  ok(await page.ev('document.getElementById("phone").classList.contains("hidden")'), 'no phone notice on a desktop page');
  const links = await page.ev(`Array.from(document.querySelectorAll('#mLegal a')).map((a) => ({ t: a.textContent, h: a.getAttribute('href'), tg: a.target, rel: a.rel, vis: a.getBoundingClientRect().width > 0 && a.getBoundingClientRect().bottom <= innerHeight }))`);
  ok(links.length === 2 && links[0].t === 'IMPRESSUM' && links[1].t === 'DATENSCHUTZ' && links.every((l) => l.tg === '_blank' && l.rel.includes('noopener') && l.vis), 'the main screen shows IMPRESSUM and DATENSCHUTZ as links opening in a new tab');
  ok(await page.ev('APEX._ms.scr') === 'main', 'on the main screen');
  const noCorner = await page.ev(`Array.from(document.querySelectorAll('.mm-corner span')).every((s) => !/IMPRESSUM|DATENSCHUTZ/.test(s.textContent))`);
  ok(noCorner, 'the corner is not given more items');
  // small window too
  const clear = await page.ev(`(() => { const a = document.getElementById('mLegal').getBoundingClientRect(), b = document.getElementById('mCredits'); if (b.classList.contains('hidden')) return true; const q = b.getBoundingClientRect(); return a.top >= q.bottom - 1; })()`);
  ok(clear, 'the legal line and the credits line do not overlap');
  if (shots) await page.shot(path.join(shots, 'task-12-footer.png'));
  await page.ev(`APEX._ui.goScr('settings')`); await sleep(300);
  const ids = await page.ev(`['impressum','datenschutz'].map((i) => { let opened = null; const o = window.open; window.open = (u, t, f) => { opened = [u, t, f]; return null; }; const r = APEX._ui.menuItem(i); window.open = o; return [r, opened]; })`);
  ok(ids[0][0] && ids[0][1][0] === 'impressum.html' && ids[0][1][1] === '_blank' && ids[1][0] && ids[1][1][0] === 'datenschutz.html', 'the settings page items open both pages in a new tab');
} catch (e) { ok(false, 'threw ' + e.message); }
try {
  ph = await openGame(srv.port, { settings: { track: 'waldring', bike: 'corsa', lang: 'de' }, size: [375, 812] });
  // touch: a coarse pointer, set before the game boots (the page is reloaded once under emulation)
  await ph.cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await ph.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'hover', value: 'none' }] });
  await ph.cdp('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await ph.reload(); await sleep(1500);
  await ph.waitFor('window.matchMedia("(pointer: coarse)").matches && !document.getElementById("phone").classList.contains("hidden")', 60000);
  ok(await ph.ev('document.getElementById("phoneText").textContent') === 'APEX braucht Tastatur oder Gamepad – am besten am Computer.', 'the notice shows its text on a coarse pointer');
  ok(await ph.ev('document.getElementById("phoneGo").textContent') === 'trotzdem ansehen', 'with the button "trotzdem ansehen"');
  if (shots) await ph.shot(path.join(shots, 'task-12-phone.png'));
  const r = await ph.ev(`(() => { const b = document.getElementById('phoneGo').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  await ph.cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r[0], y: r[1] }] }); await ph.cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(300);
  ok(await ph.ev('document.getElementById("phone").classList.contains("hidden")'), 'a touch on it closes the notice');
  await ph.reload(); await sleep(2500);
  ok(await ph.ev('document.getElementById("phone").classList.contains("hidden")'), 'it stays closed for the session (a reload)');
} catch (e) { ok(false, 'threw ' + e.message); }
if (page) await page.close(); if (ph) await ph.close(); srv.stop();
process.exit(bad ? 1 : 0);
