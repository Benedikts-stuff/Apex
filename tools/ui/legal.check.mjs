/**
 * @fileoverview Checks the launch basics of APEX: legal pages, credits and
 * the contact links.
 *
 * - The legal pages are served with real text.
 * - credits.html and CREDITS.md credit every CC BY bike (FUMO, TEMPESTA,
 *   TERRA) alike with its GARAGE card's credit line.
 * - Their links sit in the main screen's foot (new tab, noopener) and on the
 *   settings page.
 * - DISCORD, FEEDBACK (the repo's GitHub Issues), KONTAKT and SPENDEN (also
 *   on the results screen) join them only once their address is filled in
 *   (CONTACT, APEX._contact; empty: hidden, no dead link). Filled in, all
 *   seven fit the foot at 1280x720, 900x600 and 640x360 beside a real road's
 *   credits line.
 * - The notice on phones shows for a coarse pointer without a pad (a touch
 *   answers it), but not on a desktop page.
 *
 * Run (needs python3 and Chrome; CHROME=<path> if Chrome is not in its usual
 * place, see tools/ui/lib.mjs):
 *
 *     node tools/ui/legal.check.mjs
 *
 * With SHOTS=dir it also writes task-6-footer-1280.png,
 * merge3-footer-contact-{1280,900,640}.png and task-12-phone.png into dir.
 */
import fs from 'fs';
import path from 'path';
import {spawnSync} from 'child_process';
import {startServer, openGame, sleep, ROOT} from './lib.mjs';
import {createRequire} from 'module';

const req = createRequire(import.meta.url);
// The bike data, as the page has it.
req(path.join(ROOT, 'js/core.js'));
const AXN = globalThis.AX;

let bad = 0;
const ok = (c, msg) => {
  process.stderr.write((c ? 'ok   ' : 'FAIL ') + msg + '\n');
  if (!c) bad++;
};
const shots = process.env.SHOTS;
if (shots) fs.mkdirSync(shots, {recursive: true});
const srv = await startServer();
let page;
let ph;
try {
  {
    const r = await fetch('http://127.0.0.1:' + srv.port + '/credits.html');
    const t = await r.text();
    ok(r.ok && t.includes('index.html') && t.includes('style.css'),
       'credits.html is served, with the look and a link back');
    for (const k
             of ['Kenny Vertex', 'CC BY 4.0', 'haryaabima_visualgarage',
                 'arunachaljob.in', 'OpenStreetMap',
                 'Ducati Lenovo Team - MotoGP26',
                 'MICK DOOHAN NSR 500 #4 -@HARYAABIMA_VISUALGARAGE',
                 'BMW Motorcycle 3D']) {
      ok(t.includes(k), 'credits.html names ' + k);
    }
    const hrefs = Array.from(t.matchAll(/href="([^"]+)"/g)).map((m) => m[1]);
    for (
        const h of
            ['https://sketchfab.com/3d-models/ducati-lenovo-team-motogp26-497ac78767344110a0046a3ab4a5d058',
             'https://sketchfab.com/3d-models/mick-doohan-nsr-500-4-haryaabima-visualgarage-ad35fccc59d64949b5b99aa72984b36f',
             'https://sketchfab.com/3d-models/bmw-motorcycle-3d-13ad7929db284c5b9bc55c6ba95d0bd4']) {
      ok(hrefs.includes(h), 'link to the model source ' + h.slice(0, 50));
    }
    ok(hrefs.filter((h) => h === 'https://creativecommons.org/licenses/by/4.0/')
               .length >= 6,
       'each model links the licence (CC BY 4.0), in both languages');
    ok(!/Eigenbau|own build/i.test(t),
       'credits.html makes no origin claim about other bikes');
    ok(t.includes('three.js') && t.includes('MIT'),
       'credits.html credits three.js (MIT)');
    ok(!/ducati|lenovo|honda|bmw|r ?1250|\bgs\b/i.test(t.replace(
           /Ducati Lenovo Team - MotoGP26|ducati-lenovo-team-motogp26|BMW Motorcycle 3D|bmw-motorcycle-3d/g,
           '')),
       'credits.html uses no brand name beyond the source titles');
    // One attribution pattern for every bike made from someone else's CC BY
    // model (ruling M-1): the GARAGE card's credit line, worded alike
    // ('3D-Modell: <author> (Sketchfab) · CC BY 4.0 · umgestaltet', en
    // '3D model: ...restyled'), quoted in its CREDITS.md row, and the bike on
    // credits.html.
    const md = fs.readFileSync(path.join(ROOT, 'CREDITS.md'), 'utf8');
    const CCBY = {
      fumo: [
        'haryaabima_visualgarage',
        'MICK DOOHAN NSR 500 #4 -@HARYAABIMA_VISUALGARAGE',
      ],
      tempesta: ['Kenny Vertex', 'Ducati Lenovo Team - MotoGP26'],
      terra: ['arunachaljob.in', 'BMW Motorcycle 3D'],
    };
    const credited = AXN.BIKE_ORDER.filter((b) => AXN.BIKES[b].credit);
    ok(credited.slice().sort().join() === Object.keys(CCBY).sort().join(),
       'the bikes with a GARAGE credit line are the CC BY ones: ' +
           credited.join(', '));
    for (const [id, [who, title]] of Object.entries(CCBY)) {
      const c = AXN.BIKES[id].credit || {};
      const name = AXN.BIKES[id].name;
      ok(c.de ===
                 '3D-Modell: ' + who +
                     ' (Sketchfab) · CC BY 4.0 · umgestaltet' &&
             c.en ===
                 '3D model: ' + who + ' (Sketchfab) · CC BY 4.0 · restyled',
         name + ': the card\'s credit line in the one pattern (' +
             JSON.stringify(c) + ')');
      // The TERRA's row names the base bike in brackets after the title.
      const row = md.split('\n').find(
          (l) => l.startsWith('| "' + title + '"') &&
              l.includes(' by ' + who + ' (Sketchfab, https://sketchfab.com/'));
      ok(!!row && row.includes('CC BY 4.0') && row.includes('"' + c.de + '"') &&
             row.includes('"' + c.en + '"') && row.includes(name.split(' ')[0]),
         name +
             ': its CREDITS.md row names the source title, Sketchfab, CC BY 4.0 and quotes the card\'s line in both languages');
      ok(t.includes(name + ': ') &&
             (t.match(new RegExp(
                  title.replace(/[.*+?^${}()|[\]\\#@-]/g, '\\$&'), 'g')) ||
              []).length >= 2,
         name + ': on credits.html in both languages with its source title');
    }
  }
  {
    const r = spawnSync(
        process.execPath, [path.join(ROOT, 'tools/ui/deploy.test.js')],
        {encoding: 'utf8'});
    ok(r.status === 0,
       'the legal pages, the credits page and every other file the page loads survive .vercelignore (tools/ui/deploy.test.js)' +
           (r.status ? '\n' + r.stdout : ''));
  }
  // The legal texts: real text, no placeholder;
  // the Impressum as on benedikt-engel.me/imprint, the privacy text naming
  // every data flow.
  const LEGAL = {
    'impressum.html': [
      'Benedikt Engel',
      '&sect; 5 DDG',
      'Europaring 90',
      '53757 Sankt Augustin',
      'mailto:',
      'datenschutz.html',
    ],
    'datenschutz.html': [
      'Benedikt Engel',
      'Europaring 90',
      'Supabase',
      'GoatCounter',
      'localStorage',
      'itch.io',
      'impressum.html',
    ],
  };
  for (const [f, need] of Object.entries(LEGAL)) {
    const r = await fetch('http://127.0.0.1:' + srv.port + '/' + f);
    const t = await r.text();
    ok(r.ok && !/Text folgt|class="todo"/.test(t) &&
           t.includes('href="index.html"') && t.includes('style.css'),
       f + ' is served, with real text (no placeholder), the look and a link back');
    const miss = need.filter((k) => !t.includes(k));
    ok(!miss.length,
       f + ' names ' + need.join(', ') +
           (miss.length ? ' (missing: ' + miss.join(', ') + ')' : ''));
  }
  page = await openGame(srv.port, {
    settings: {track: 'waldring', bike: 'corsa', pick: 'tt', lang: 'de'},
    size: [1280, 720],
  });
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  ok(await page.ev(
         'document.getElementById("phone").classList.contains("hidden")'),
     'no phone notice on a desktop page');
  const links = await page.ev(
      `Array.from(document.querySelectorAll('#mLegal a')).map((a) => ({ t: a.textContent, h: a.getAttribute('href'), tg: a.target, rel: a.rel, vis: a.getBoundingClientRect().width > 0 && a.getBoundingClientRect().bottom <= innerHeight }))`);
  const shown = links.filter((l) => l.vis);
  // DISCORD, FEEDBACK, KONTAKT and SPENDEN: only once their address is filled
  // in (CONTACT in js/game.js), no dead link before.
  const contact = await page.ev('JSON.stringify(APEX._contact)');
  const C = JSON.parse(contact);
  // Then DISCORD, FEEDBACK, KONTAKT (a mailto, no new tab) and SPENDEN, those
  // filled in.
  const legal3 = shown.slice(0, 3);
  ok(links.length === 7 &&
         shown.length ===
             3 +
                 [C.discord, C.feedback, C.mail, C.donate]
                     .filter(Boolean)
                     .length &&
         legal3[0].t === 'IMPRESSUM' && legal3[1].t === 'DATENSCHUTZ' &&
         legal3[2].t === 'CREDITS' && legal3[2].h === 'credits.html' &&
         legal3.every((l) => l.tg === '_blank' && l.rel.includes('noopener')),
     'the main screen shows IMPRESSUM, DATENSCHUTZ and CREDITS as links opening in a new tab, then the filled-in contacts');
  ok(links[3].t === 'DISCORD' && links[3].vis === !!C.discord &&
         links[4].t === 'FEEDBACK' && links[4].vis === !!C.feedback &&
         links[4].tg === '_blank' && links[4].rel.includes('noopener') &&
         links[5].t === 'KONTAKT' && links[5].vis === !!C.mail &&
         links[6].t === 'SPENDEN' && links[6].vis === !!C.donate,
     'DISCORD, FEEDBACK (a new tab), KONTAKT and SPENDEN are shown exactly when their address is filled in (' +
         contact + ')');
  ok(await page.ev(
         'document.getElementById("resDonate").classList.contains("hidden")') ===
         !C.donate,
     'the results screen has its SPENDEN link exactly when the donation page is filled in');
  if (!C.discord || !C.feedback || !C.mail || !C.donate || !C.site) {
    process.stderr.write(
        'WARN not filled in yet in CONTACT (js/game.js), so not shown: ' +
        [
          !C.discord && 'DISCORD',
          !C.feedback && 'FEEDBACK',
          !C.mail && 'KONTAKT',
          !C.donate && 'SPENDEN',
          !C.site && 'the address on the photos (site)',
        ].filter(Boolean)
            .join(', ') +
        '\n');
  }
  if (C.donate) {
    ok(/^https:\/\/[\w.-]+\/\S+$/.test(C.donate) &&
           !/PLATZHALTER/i.test(C.donate),
       'SPENDEN is a link (' + C.donate + ')');
  }
  if (C.site) {
    ok(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(C.site) &&
           !/vercel\.app$/.test(C.site),
       'the photos\' address is a bare domain (' + C.site + ')');
  }
  if (C.discord) {
    ok(/^https:\/\/discord\.gg\/\w+$/.test(C.discord),
       'DISCORD is an invite link (' + C.discord + ')');
  }
  if (C.feedback) {
    ok(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues(\/new\S*)?$/.test(
           C.feedback),
       'FEEDBACK is the GitHub Issues page (' + C.feedback + ')');
  }
  if (C.mail) {
    ok(/^[^@\s:]+@[^@\s]+\.[a-z]{2,}$/i.test(C.mail) &&
           !/\.invalid$|PLATZHALTER/i.test(C.mail),
       'KONTAKT is a real mail address (' + C.mail + ')');
  }
  ok(await page.ev('APEX._ms.scr') === 'main', 'on the main screen');
  const noCorner = await page.ev(
      `Array.from(document.querySelectorAll('.mm-corner span')).every((s) => !/IMPRESSUM|DATENSCHUTZ|CREDITS/.test(s.textContent))`);
  ok(noCorner, 'the corner is not given more items');
  // Small window too.
  const clear = await page.ev(
      `(() => { const a = document.getElementById('mLegal').getBoundingClientRect(), b = document.getElementById('mCredits'); if (b.classList.contains('hidden')) return true; const q = b.getBoundingClientRect(); return a.top >= q.bottom - 1; })()`);
  ok(clear, 'the legal line and the credits line do not overlap');
  if (shots) await page.shot(path.join(shots, 'task-6-footer-1280.png'));
  await page.ev(`APEX._ui.goScr('settings')`);
  await sleep(300);
  const ids = await page.ev(
      `['impressum','datenschutz','credits'].map((i) => { let opened = null; const o = window.open; window.open = (u, t, f) => { opened = [u, t, f]; return null; }; const r = APEX._ui.menuItem(i); window.open = o; return [r, opened]; })`);
  ok(ids[0][0] && ids[0][1][0] === 'impressum.html' &&
         ids[0][1][1] === '_blank' && ids[1][0] &&
         ids[1][1][0] === 'datenschutz.html' && ids[2][0] &&
         ids[2][1][0] === 'credits.html' && ids[2][1][1] === '_blank',
     'the settings page items open all three pages in a new tab');
  const has = (id) => page.ev(
      `!!APEX._ui.menuItems().find((i) => i.id === ${JSON.stringify(id)})`);
  ok(await has('discord') === !!C.discord &&
         await has('feedback') === !!C.feedback &&
         await has('kontakt') === !!C.mail &&
         await has('donate') === !!C.donate,
     'the settings page has DISCORD, FEEDBACK, KONTAKT and SPENDEN exactly when their address is filled in');
  // Filled in (here with test addresses): the links come, open the right
  // place, and the foot still fits at 1280x720, 900x600 and 640x360, on a
  // real road whose credits line shares the foot.
  await page.ev(
      `Object.assign(APEX._contact, { discord: 'https://discord.gg/apextest', feedback: 'https://github.com/example/apex/issues', mail: 'kontakt@example.com', donate: 'https://ko-fi.com/apextest' }); APEX._settings.track = 'kesselberg'; APEX._ui.goScr('settings')`);
  await sleep(200);
  const dis = await page.ev(
      `(() => { let opened = null; const o = window.open; window.open = (u, t) => { opened = [u, t]; return null; }; const r = APEX._ui.menuItem('discord'); window.open = o; return [r, opened]; })()`);
  ok(dis[0] && dis[1][0] === 'https://discord.gg/apextest' &&
         dis[1][1] === '_blank',
     'filled in: the settings page has DISCORD, opening the invite in a new tab');
  const fb = await page.ev(
      `(() => { let opened = null; const o = window.open; window.open = (u, t) => { opened = [u, t]; return null; }; const r = APEX._ui.menuItem('feedback'); window.open = o; return [r, opened]; })()`);
  ok(fb[0] && fb[1][0] === 'https://github.com/example/apex/issues' &&
         fb[1][1] === '_blank',
     'filled in: the settings page has FEEDBACK, opening the GitHub Issues in a new tab');
  ok(await has('kontakt'), 'and KONTAKT');
  for (const [w, h] of [[1280, 720], [900, 600], [640, 360]]) {
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: w, height: h, deviceScaleFactor: 1, mobile: false});
    await page.ev(`APEX._ui.goScr('main')`);
    await sleep(300);
    const f = await page.ev(
        `(() => { const as = Array.from(document.querySelectorAll('#mLegal a')).filter((a) => a.getClientRects().length), c = document.getElementById('mCredits');
      const r = as.map((a) => a.getBoundingClientRect()), q = c.classList.contains('hidden') ? null : c.getBoundingClientRect(), t = c.firstChild && document.createRange();
      if (t) t.selectNodeContents(c); const tx = t ? Array.from(t.getClientRects()) : [];
      const hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      return { n: as.length, texts: as.map((a) => a.textContent), hrefs: as.map((a) => a.getAttribute('href')), inside: r.every((b) => b.left >= -0.5 && b.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5),
        apart: r.every((b, i) => !i || b.left >= r[i - 1].right + 4), credits: !!q, clear: tx.every((x) => r.every((b) => !hit(x, b))) }; })()`);
    ok(f.n === 7 &&
           f.texts.join() ===
               'IMPRESSUM,DATENSCHUTZ,CREDITS,DISCORD,FEEDBACK,KONTAKT,SPENDEN' &&
           f.hrefs[3] === 'https://discord.gg/apextest' &&
           f.hrefs[4] === 'https://github.com/example/apex/issues' &&
           f.hrefs[5] === 'mailto:kontakt@example.com' &&
           f.hrefs[6] === 'https://ko-fi.com/apextest',
       w + 'x' + h +
           ', filled in: the foot shows all seven links, DISCORD the invite, FEEDBACK the GitHub Issues, KONTAKT a mailto, SPENDEN the donation page (' +
           f.texts.join(' ') + ')');
    ok(f.inside && f.apart && f.credits && f.clear,
       w + 'x' + h +
           ': all seven in the window, apart, and clear of the real road\'s credits line (' +
           JSON.stringify(f) + ')');
    if (shots) {
      await page.shot(path.join(shots, 'merge3-footer-contact-' + w + '.png'));
    }
  }
  await page.ev(`Object.assign(APEX._contact, ${
      contact}); APEX._settings.track = 'waldring'; APEX._ui.goScr('main')`);
} catch (e) {
  ok(false, 'threw ' + e.message);
}
try {
  ph = await openGame(srv.port, {
    settings: {track: 'waldring', bike: 'corsa', lang: 'de'},
    size: [375, 812],
  });
  // Touch: a coarse pointer, set before the game boots (the page is reloaded
  // once under emulation).
  await ph.cdp(
      'Emulation.setTouchEmulationEnabled', {enabled: true, maxTouchPoints: 5});
  await ph.cdp('Emulation.setEmulatedMedia', {
    features:
        [{name: 'pointer', value: 'coarse'}, {name: 'hover', value: 'none'}],
  });
  await ph.cdp(
      'Emulation.setDeviceMetricsOverride',
      {width: 375, height: 812, deviceScaleFactor: 2, mobile: true});
  await ph.reload();
  await sleep(1500);
  await ph.waitFor(
      'window.matchMedia("(pointer: coarse)").matches && !document.getElementById("phone").classList.contains("hidden")',
      60000);
  ok(await ph.ev('document.getElementById("phoneText").textContent') ===
         'APEX braucht Tastatur oder Gamepad – am besten am Computer.',
     'the notice shows its text on a coarse pointer');
  ok(await ph.ev('document.getElementById("phoneGo").textContent') ===
         'trotzdem ansehen',
     'with the button "trotzdem ansehen"');
  if (shots) await ph.shot(path.join(shots, 'task-12-phone.png'));
  const r = await ph.ev(
      `(() => { const b = document.getElementById('phoneGo').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  await ph.cdp(
      'Input.dispatchTouchEvent',
      {type: 'touchStart', touchPoints: [{x: r[0], y: r[1]}]});
  await ph.cdp('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
  await sleep(300);
  ok(await ph.ev(
         'document.getElementById("phone").classList.contains("hidden")'),
     'a touch on it closes the notice');
  await ph.reload();
  await sleep(2500);
  ok(await ph.ev(
         'document.getElementById("phone").classList.contains("hidden")'),
     'it stays closed for the session (a reload)');
} catch (e) {
  ok(false, 'threw ' + e.message);
}
// The credits page in each language: only that language's text is shown (no
// German span in English, no English one in German).
for (const lang of ['de', 'en']) {
  let cp;
  try {
    cp = await openGame(srv.port, {settings: {lang}, size: [1280, 720]});
    await cp.cdp(
        'Page.navigate',
        {url: 'http://localhost:' + srv.port + '/credits.html'});
    await cp.waitFor(
        'location.pathname === "/credits.html" && document.readyState === "complete" && document.documentElement.lang === ' +
            JSON.stringify(lang),
        30000);
    const r = await cp.ev(
        `(() => { const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
      const els = Array.from(document.querySelectorAll('main [lang]'));
      return { other: els.filter((e) => e.lang !== ${
            JSON.stringify(
                lang)} && shown(e)).map((e) => e.textContent.slice(0, 40)),
        mine: els.filter((e) => e.lang === ${
            JSON.stringify(
                lang)}).length, hidden: els.filter((e) => e.lang === ${
            JSON.stringify(
                lang)} && !shown(e)).map((e) => e.textContent.slice(0, 40)) }; })()`);
    ok(r.other.length === 0,
       'credits.html in ' + lang + ': no text of the other language is shown' +
           (r.other.length ? ' (' + r.other.join(' | ') + ')' : ''));
    ok(r.mine > 0 && r.hidden.length === 0,
       'credits.html in ' + lang + ': all ' + r.mine +
           ' of its own texts are shown' +
           (r.hidden.length ? ' (hidden: ' + r.hidden.join(' | ') + ')' : ''));
  } catch (e) {
    ok(false, 'credits.html in ' + lang + ' threw ' + e.message);
  }
  if (cp) await cp.close();
}
if (page) await page.close();
if (ph) await ph.close();
srv.stop();
process.exit(bad ? 1 : 0);
