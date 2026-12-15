/**
 * @fileoverview Checks that the settings scroll in a low window (by pad, keys
 * and wheel), that a change is kept only by BESTÄTIGEN, and that the controls
 * page (STEUERUNG) fits narrow screens and an iPad.
 *
 * The real game in headless Chrome (sound off), an Xbox pad through page.pad,
 * the frames driven by the tool. Needs python3 and Chrome (see ./lib.mjs).
 *
 * EINSTELLUNGEN in the menu and in the pause, at 640x360, 1280x600 and
 * 1920x1080:
 * - the panel inside the window; its heading (the back arrow / the pause's
 *   heading) on screen and clear of the list; the note and keys too
 * - BESTÄTIGEN and ZURÜCK under the list, side by side, on screen all the
 *   time; Left / Right goes between them
 * - the D-pad down walks every row to ZURÜCK: the chosen row always whole
 *   inside the list's box, the list scrolling down step by step (never back
 *   up, never more than about a row per step) and, from 600 px high, keeping
 *   its height (the notes do not make it jump)
 * - the D-pad up walks back to the first row, the list back at the top
 * - the wheel over the list scrolls it and does not turn the garage camera
 *
 * A change is kept only by BESTÄTIGEN: LENKHILFE, VIBRATIONSSTÄRKE and
 * SPRACHE changed, then Escape (menu), pad B (pause) or ZURÜCK: all as
 * before, and saved so; changed and BESTÄTIGEN: kept. The language shows at
 * once while trying it.
 *
 * STEUERUNG at 640x360, 1024x768, 768x1024, 1180x820, 820x1180, 1280x720 and
 * 1920x1080: the sheet inside the window and clear of the back arrow; where
 * it is still too tall it scrolls, and the pad's D-pad scrolls it to its end.
 *
 * Usage (exit 1 if a check fails; SHOTS=dir writes the pictures):
 *     node tools/ui/settings_scroll.check.mjs
 */
import path from 'path';
import fs from 'fs';
import {startServer, openGame, sleep} from './lib.mjs';

let fails = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) fails++;
};
const shots = process.env.SHOTS;
if (shots) fs.mkdirSync(shots, {recursive: true});
const XB = (b = []) => {
  const a = new Array(17).fill(0);
  for (const i of b) {
    a[i] = 1;
  }
  return {
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    mapping: 'standard',
    buttons: a,
    axes: [0, 0, 0, 0],
  };
};

// The layout of a settings list: rects in screen px, which row is chosen,
// how far the list has scrolled.
const LAYOUT = (list, panel, head) => `(() => {
  const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const L = document.querySelector('${
    list}'), Pn = L.nextElementSibling, P = document.querySelector('${
    panel}'), H = document.querySelector('${
    head}'), items = [...L.children, ...Pn.children];
  const sel = items.findIndex((e) => e.classList.contains('sel'));
  return { vw: innerWidth, vh: innerHeight, list: r(L), panel: r(P), head: r(H), note: r(Pn.nextElementSibling), keys: r(document.querySelector('${
    panel} .m-keys:not(.hidden)')),
    n: items.length, sel, item: r(items[sel]), pinned: sel >= L.children.length, pins: [...Pn.children].map((e) => [e.textContent, r(e)]), y: L.scrollTop, max: L.scrollHeight - L.clientHeight, last: items[items.length - 1].textContent };
})()`;
const inside = (a, b, e = 0.5) => a && b && a.t >= b.t - e && a.b <= b.b + e &&
    a.l >= b.l - e && a.r <= b.r + e;
const win = (s) => ({l: 0, t: 0, r: s.vw, b: s.vh});

const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, {
    settings: {track: 'waldring', bike: 'corsa', pick: 'tt', lang: 'de'},
    size: [1280, 720],
    storage: {
      apex_online_v1: {
        id: '0b5a4c1e-1111-4222-8333-944455556666',
        secret: 'secret-of-twenty-chars',
        name: 'Tester',
      },
    },
  });
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
      120000);
  await page.ev('APEX._manual = true');
  const frames = (n) => page.ev(
      `(() => { const G = APEX; G._r.resetClock(); let t = performance.now(); for (let i = 0; i < ${
          n}; i++) { t += 1000 / 60; G._r.frame(t); } })()`);
  const size = async (w, h) => {
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: w, height: h, deviceScaleFactor: 1, mobile: false});
    await page.waitFor(
        'innerWidth === ' + w + ' && innerHeight === ' + h, 10000);
    await sleep(300);
  };
  // One D-pad press, then a wait for the smooth scroll to settle.
  const tap = async (btn) => {
    await page.pad(XB([btn]));
    await frames(2);
    await page.pad(XB());
    await frames(2);
    await sleep(450);
  };

  async function walk(where, L, panel, head, w, h) {
    let s = await page.ev(LAYOUT(L, panel, head));
    const tag = where + ' ' + w + 'x' + h;
    ok(inside(s.panel, win(s)),
       tag + ': the panel inside the window (' + JSON.stringify(s.panel) + ')');
    // The back arrow above the panel or beside it; the pause's heading above
    // its list.
    const apart = s.head.b <= s.panel.t + 0.5 || s.head.r <= s.panel.l + 0.5 ||
        (where === 'pause' && s.head.b <= s.list.t + 0.5);
    ok(inside(s.head, win(s)) && apart,
       tag + ': the heading on screen, clear of the list (' +
           JSON.stringify(s.head) + ' / panel ' + JSON.stringify(s.panel) +
           ')');
    ok(s.list.t >= s.panel.t - 0.5 && s.list.b <= s.panel.b + 0.5 &&
           inside(s.list, win(s)),
       tag + ': the list inside the panel, from top to bottom');
    ok(!s.note || (s.note.t >= s.list.b - 0.5 && s.note.b <= s.vh + 0.5),
       tag + ': the note under the list, on screen');
    const pinsOk = (q) => q.pins.length === 2 &&
        /BESTÄTIGEN/.test(q.pins[0][0]) && /ZURÜCK/.test(q.pins[1][0]) &&
        q.pins.every(
            ([, b]) => inside(b, win(q)) && inside(b, q.panel) &&
                b.t >= q.list.b - 0.5) &&
        Math.abs(q.pins[0][1].t - q.pins[1][1].t) < 20;
    ok(pinsOk(s),
       tag +
           ': BESTÄTIGEN and ZURÜCK under the list, side by side, on screen (' +
           JSON.stringify(s.pins) + ')');
    let pinned = true;
    ok(!s.keys || inside(s.keys, win(s)), tag + ': the keys on screen');
    ok(s.sel === 0 && s.y === 0 && inside(s.item, s.list),
       tag + ': starts on the first row, at the top (sel ' + s.sel + ', y ' +
           s.y + ')');
    const rowH = s.item.b - s.item.t;
    let mono = true;
    let calm = true;
    let whole = true;
    let y0 = s.y;
    const box = s.list.b - s.list.t;
    const seq = [];
    for (let i = 1; i < s.n; i++) {
      await tap(13);
      s = await page.ev(LAYOUT(L, panel, head));
      seq.push(
          s.sel + ':' + Math.round(s.y) +
          (inside(s.item, s.list, 1) ? '' : '!'));
      if (s.sel !== i) {
        whole = false;
        break;
      }
      if (!(s.pinned ? inside(s.item, win(s)) : inside(s.item, s.list, 1))) {
        whole = false;
      }
      if (!pinsOk(s) && pinned) {
        pinned = false;
        console.log(
            '     ' + tag + ' step ' + i + ': ' +
            JSON.stringify(
                {pins: s.pins, list: s.list, panel: s.panel, vh: s.vh}));
      }
      if (s.y < y0 - 0.5) mono = false;
      if (s.y - y0 > rowH * 2) calm = false;
      y0 = s.y;
      // The list keeps its height row by row: nothing jumps. In a very low
      // window the two longest notes may still take a line or two more.
      if (h >= 600 && Math.abs(s.list.b - s.list.t - box) > 0.5) calm = false;
    }
    if (!(whole && mono && calm)) {
      console.log(
          '     ' + tag +
          ' steps (row:scroll, ! = not whole): ' + seq.join(' '));
    }
    ok(s.sel === s.n - 1 && /ZURÜCK/.test(s.last),
       tag + ': the D-pad reaches the last row, ZURÜCK (' + s.sel + ' of ' +
           s.n + ')');
    ok(whole,
       tag +
           ': every chosen row whole inside the list on the way (BESTÄTIGEN, ZURÜCK on screen under it)');
    ok(pinned, tag + ': BESTÄTIGEN and ZURÜCK on screen at every step');
    await tap(14);
    const lft = await page.ev(LAYOUT(L, panel, head));
    await tap(15);
    const rgt = await page.ev(LAYOUT(L, panel, head));
    ok(lft.sel === s.n - 2 && rgt.sel === s.n - 1,
       tag + ': D-pad left goes to BESTÄTIGEN, right back to ZURÜCK (' +
           lft.sel + ', ' + rgt.sel + ')');
    ok(mono && calm,
       tag +
           ': scrolling down step by step, never back, at most about a row a step' +
           (h >= 600 ? ', the list keeping its height' : '') +
           (s.max > 0 ? ' (' + s.max + ' px to scroll)' :
                        ' (no scrolling needed)'));
    if (shots) {
      await page.ev('APEX._noRender = false');
      await frames(1);
      await page.shot(path.join(
          shots, 'settings-' + where + '-' + w + 'x' + h + '-last.png'));
      await page.ev('APEX._noRender = true');
    }
    for (let i = s.n - 1; i > 0; i--) {
      await tap(12);
    }
    s = await page.ev(LAYOUT(L, panel, head));
    ok(s.sel === 0 && s.y === 0 && inside(s.item, s.list),
       tag +
           ': the D-pad up walks back to the first row, the list at the top (sel ' +
           s.sel + ', y ' + s.y + ')');
    return s;
  }

  // The garage is not drawn on the tool's frames: too slow in software.
  await page.pad(XB());
  await page.ev('APEX._noRender = true');
  await frames(3);
  for (const [w, h] of [[640, 360], [1280, 600], [1920, 1080]]) {
    await size(w, h);
    await page.ev('APEX._ui.goScr("main"); APEX._ui.goScr("settings")');
    await frames(3);
    const s = await walk('menu', '#mList', '#menu .m-col', '#mBack', w, h);
    // At 640x360: the wheel over the list scrolls it, not the camera.
    if (w === 640) {
      const yaw0 = await page.ev('APEX._orbit.yaw');
      const x = (s.list.l + s.list.r) / 2;
      const y = (s.list.t + s.list.b) / 2;
      await page.cdp(
          'Input.dispatchMouseEvent',
          {type: 'mouseWheel', x, y, deltaX: 0, deltaY: 200});
      await sleep(500);
      await frames(3);
      const y1 = await page.ev('document.getElementById("mList").scrollTop');
      const yaw1 = await page.ev('APEX._orbit.yaw');
      ok(y1 > 0 && yaw1 === yaw0,
         'menu 640x360: the wheel scrolls the list (' + y1 +
             ' px), the camera stays (' + yaw0 + ' -> ' + yaw1 + ')');
    }
  }

  // A change is kept only by BESTÄTIGEN: Escape puts all back (and saved so),
  // BESTÄTIGEN keeps them.
  const SEL = (list) => `[...document.querySelectorAll('${list} > .m-item, ${
      list} + .m-pin > .m-item')].findIndex((e) => e.classList.contains('sel'))`;
  const toRow = async (list, k, items) => {
    const i = await page.ev(
        items + '.findIndex((it) => it.k === "' + k + '" || it.id === "' + k +
        '")');
    let c = await page.ev(SEL(list));
    for (let n = 0; c !== i && n < 30; n++) {
      await page.key(c < i ? 'ArrowDown' : 'ArrowUp');
      c = await page.ev(SEL(list));
    }
    return c === i;
  };
  // The values, whether they are saved so (one never saved is the default),
  // and the page's language.
  const vals = () => page.ev(
      '(() => { const S = APEX._settings, L = JSON.parse(localStorage.getItem("apex3_settings")); return JSON.stringify([S.kbAssist, S.rumbleK, S.lang, ["kbAssist", "rumbleK", "lang"].every((k) => (L[k] === undefined ? S[k] : L[k]) === S[k]), document.documentElement.lang]); })()');
  await page.ev('APEX._ui.goScr("main"); APEX._ui.goScr("settings")');
  await frames(2);
  const v0 = await vals();
  for (const k of ['kbAssist', 'rumbleK', 'lang']) {
    await toRow('#mList', k, 'APEX._ui.menuItems()');
    await page.key('ArrowRight');
  }
  const v1 = await vals();
  const en = await page.ev('document.querySelector("#mBack span").textContent');
  ok(v1 !== v0 && JSON.parse(v1)[2] === 'en' && en === 'SETTINGS',
     'menu: LENKHILFE, VIBRATIONSSTÄRKE, SPRACHE changed, tried at once (' +
         v0 + ' -> ' + v1 + ', heading ' + en + ')');
  ok(await page.ev(
         'document.querySelector("#mPin .act-go").classList.contains("pend")'),
     'menu: BESTÄTIGEN marks the changes waiting');
  await page.key('Escape');
  await frames(2);
  ok(await page.ev('APEX._ms.scr') !== 'settings' && await vals() === v0,
     'menu: Escape without BESTÄTIGEN puts all of them back, saved so (' +
         await vals() + ')');
  await page.ev('APEX._ui.goScr("settings")');
  await frames(2);
  ok(await page.ev('document.querySelector("#mBack span").textContent') ===
         'EINSTELLUNGEN',
     'menu: the page in German again');
  await toRow('#mList', 'kbAssist', 'APEX._ui.menuItems()');
  await page.key('ArrowRight');
  await toRow('#mList', 'back', 'APEX._ui.menuItems()');
  await page.key('Enter');
  await frames(2);
  ok(await vals() === v0, 'menu: ZURÜCK puts it back too');
  await page.ev('APEX._ui.goScr("settings")');
  await frames(2);
  await toRow('#mList', 'kbAssist', 'APEX._ui.menuItems()');
  await page.key('ArrowRight');
  const v2 = await vals();
  await toRow('#mList', 'confirm', 'APEX._ui.menuItems()');
  await page.key('Enter');
  await frames(2);
  ok(v2 !== v0 && await vals() === v2 &&
         await page.ev('APEX._ms.scr') !== 'settings',
     'menu: BESTÄTIGEN keeps the change (' + await vals() + ')');
  await page.ev('APEX._ui.goScr("settings")');
  await frames(2);
  await toRow('#mList', 'kbAssist', 'APEX._ui.menuItems()');
  await page.key('ArrowRight');
  await toRow('#mList', 'confirm', 'APEX._ui.menuItems()');
  await page.key('Enter');
  await frames(2);
  ok(await vals() === v0, 'menu: and changed back the same way');

  // STEUERUNG: inside the window, clear of the back arrow; scrolling (with the
  // pad) only where even the smaller sheet is too tall.
  for (const [w, h] of [
           [640, 360], [1024, 768], [768, 1024], [1180, 820], [820, 1180],
           [1280, 720], [1920, 1080]]) {
    await size(w, h);
    await page.ev('APEX._ui.goScr("main"); APEX._ui.goScr("controls")');
    await frames(3);
    const c = await page.ev(
        `(() => { const r = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; }; const C = document.getElementById('mControls');
      const over = [...C.querySelectorAll('.r .d, .r .ks, .tip')].filter((e) => { const b = e.getBoundingClientRect(), p = C.getBoundingClientRect(); return b.right > p.right + 0.5 || b.left < p.left - 0.5; }).length;
      return { vw: innerWidth, vh: innerHeight, c: r(C), back: r(document.getElementById('mBack')), scrolls: C.classList.contains('scrolls'), one: C.classList.contains('one'), max: C.scrollHeight - C.clientHeight, z: getComputedStyle(C).zoom, over }; })()`);
    const tag = 'controls ' + w + 'x' + h + ' (' +
        (c.one ? 'one column' : 'two columns') + ', zoom ' + (+c.z).toFixed(2) +
        (c.scrolls ? ', scrolls' : '') + ')';
    const clear = c.c.t >= c.back.b - 0.5 || c.c.l >= c.back.r - 0.5;
    ok(inside(c.c, win(c)) && clear,
       tag + ': the sheet inside the window and clear of the back arrow (' +
           JSON.stringify(c.c) + ' / back ' + JSON.stringify(c.back) + ')');
    ok(c.over === 0,
       tag + ': nothing of it sticks out at the sides (' + c.over + ')');
    ok(+c.z >= 0.72 - 1e-3, tag + ': never smaller than 72 %');
    if (c.scrolls) {
      for (let i = 0; i < 12; i++) {
        await tap(13);
      }
      const y = await page.ev('document.getElementById("mControls").scrollTop');
      ok(y >= c.max - 1,
         tag + ': the D-pad scrolls it to its end (' + y + ' of ' + c.max +
             ')');
      for (let i = 0; i < 12; i++) {
        await tap(12);
      }
      ok(await page.ev('document.getElementById("mControls").scrollTop') === 0,
         tag + ': and back to the top');
    } else {
      ok(c.max <= 1, tag + ': not scrolling, all of it shown');
    }
    if (shots) {
      await page.ev('APEX._noRender = false');
      await frames(1);
      await page.shot(path.join(shots, 'controls-' + w + 'x' + h + '.png'));
      await page.ev('APEX._noRender = true');
    }
  }

  // The pause: the same settings over a race.
  await size(1280, 720);
  // The start runs on the page's own frames.
  await page.ev(
      'APEX._manual = false; APEX._noRender = false; APEX._ui.goScr("main"); APEX._ui.setTab("fahren"); APEX._ms.row = "start"');
  await page.key('Enter');
  await page.waitFor('APEX.state === "race"', 180000);
  await sleep(500);
  // The world is not drawn on the tool's frames: too slow in software.
  await page.ev('APEX._manual = true; APEX._noRender = true');
  await sleep(200);
  await frames(3);
  await page.key('Escape');
  ok(await page.ev('APEX.state') === 'paused', 'Escape pauses');
  await page.ev('APEX._ui.pauseItems()[2].run()');
  ok(await page.ev(
         'document.getElementById("pause").classList.contains("set-mode")'),
     'the pause shows EINSTELLUNGEN');
  for (const [w, h] of [[640, 360], [1280, 600], [1920, 1080]]) {
    await size(w, h);
    await page.ev(
        'APEX._ui.pauseItems()[APEX._ui.pauseItems().length - 1].run(); APEX._ui.pauseItems()[2].run()');
    await frames(3);
    await walk('pause', '#pList', '#pause .ov', '#pauseH', w, h);
  }
  // The pause: changed, then pad B: all back; changed and BESTÄTIGEN: kept.
  const p0 = await vals();
  await toRow('#pList', 'kbAssist', 'APEX._ui.pauseItems()');
  await page.key('ArrowRight');
  await toRow('#pList', 'rumbleK', 'APEX._ui.pauseItems()');
  await page.key('ArrowRight');
  const p1 = await vals();
  await page.pad(XB([1]));
  await frames(2);
  await page.pad(XB());
  await frames(2);
  ok(p1 !== p0 && await vals() === p0 &&
         await page.ev('APEX._ui.pauseItems()[2].id') !== 'confirm',
     'pause: pad B without BESTÄTIGEN puts the changes back (' + p1 + ' -> ' +
         await vals() + ')');
  await page.ev('APEX._ui.pauseItems()[2].run()');
  await frames(2);
  await toRow('#pList', 'kbAssist', 'APEX._ui.pauseItems()');
  await page.key('ArrowRight');
  const p2 = await vals();
  await toRow('#pList', 'confirm', 'APEX._ui.pauseItems()');
  await page.key('Enter');
  await frames(2);
  ok(await vals() === p2 && p2 !== p0, 'pause: BESTÄTIGEN keeps it');
  await page.ev('APEX._ui.pauseItems()[2].run()');
  await frames(2);
  await toRow('#pList', 'kbAssist', 'APEX._ui.pauseItems()');
  await page.key('ArrowRight');
  await page.key('Escape');
  await frames(2);
  ok(await vals() === p2 &&
         !await page.ev(
             'document.getElementById("pause").classList.contains("set-mode")'),
     'pause: Escape puts it back as well, and leaves the settings');
  await page.ev('APEX._ui.pauseItems()[2].run()');
  await frames(2);
  await page.ev(
      'APEX._ui.pauseItems()[APEX._ui.pauseItems().length - 1].run()');
  ok(await page.ev(
         '!document.getElementById("pause").classList.contains("set-mode")'),
     'ZURÜCK: the pause list again, not in settings mode');
  await page.pad(null);
  // serve.py has no /api.
  const errs = page.errors().filter((e) => !/\/api\//.test(e));
  ok(errs.length === 0,
     'no errors in the page' +
         (errs.length ? ' (' + errs.join(' | ') + ')' : ''));
} catch (e) {
  ok(false, 'threw: ' + e.message);
} finally {
  if (page) await page.close();
  srv.stop();
}
console.log(
    fails ? 'settings_scroll: ' + fails + ' FAILED' : 'settings_scroll: ok');
process.exit(fails ? 1 : 0);
