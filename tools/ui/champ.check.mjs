/**
 * @fileoverview Checks the weekly winner's emblem (js/champ.js; Task 5 of
 * docs/superpowers/plans/2026-12-13-wochen-challenge.md) in the real game page
 * (headless Chrome, sound off).
 *
 * Checks:
 * - For 1, 2, 3, 5, 8 and 12 wins the small drawing, an <img> from
 *   AX.Champ.img(n), decodes at 30 x 24 (an SVG image without its namespace
 *   would not), with its stage's class on it and a glow (style.css
 *   .champ.champ-s<stage>).
 * - The big drawing, AX.Champ.svg(n), draws (its content's box not empty),
 *   with its stage's glow (.champ-big.champ-s<stage>).
 * - From Diamant (5 wins) on its rays turn (chSpin, 30 s, around the middle)
 *   on the page's clock: they start at js/champ.js's delay, not the
 *   stylesheet's 0, go on with the clock (a turn in 30 s), and drawn again
 *   later start as much further on in the turn as the clock went on.
 * - No exception in the page.
 *
 * SHOTS=dir writes champ-stages.png (the big ones at 120 and 44 px, the small
 * ones at 20 px). Exits with 1 if a check fails:
 *     node tools/ui/champ.check.mjs < /dev/null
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
const N = [1, 2, 3, 5, 8, 12];
const srv = await startServer();
let page;
try {
  page = await openGame(srv.port, {size: [960, 540]});
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu"', 120000);
  ok(await page.ev('!!(window.AX && AX.Champ)'), 'AX.Champ in the page');
  // A board of its own over the menu: the big ones at 120 and 44 px, the
  // small ones at 20 px high, as in the approved drawing.
  await page.ev(`(() => { const b = document.createElement('div'); b.id = 'champCheck';
    b.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#1f2125;padding:20px 24px;display:flex;flex-direction:column;gap:18px';
    const row = (html) => { const r = document.createElement('div'); r.style.cssText = 'display:flex;gap:26px;align-items:center'; r.innerHTML = html; b.appendChild(r); return r; };
    row(${
      JSON.stringify(
          N)}.map((n) => AX.Champ.svg(n)).join('')).querySelectorAll('svg').forEach((s) => { s.style.width = s.style.height = '120px'; });
    row(${
      JSON.stringify(
          N)}.map((n) => AX.Champ.svg(n)).join('')).querySelectorAll('svg').forEach((s) => { s.style.width = s.style.height = '44px'; });
    row(${
      JSON.stringify(
          N)}.map((n) => AX.Champ.img(n)).join('')).querySelectorAll('img').forEach((i) => { i.style.height = '20px'; i.style.width = 'auto'; });
    document.body.appendChild(b); })()`);
  for (const n of N) {
    const st = n >= 8 ? 5 : n >= 5 ? 4 : n >= 3 ? 3 : n;
    const r = await page.ev(
        `(async () => { const box = document.createElement('div'); box.innerHTML = AX.Champ.img(${
            n}); const im = box.firstChild;
      document.getElementById('champCheck').appendChild(box); let err = ''; try { await im.decode(); } catch (e) { err = String(e); }
      const f = getComputedStyle(im).filter; box.remove();
      return { tag: im.tagName, cls: im.className, alt: im.getAttribute('alt'), w: im.naturalWidth, h: im.naturalHeight, err, f }; })()`);
    ok(r.tag === 'IMG' && r.cls === 'champ champ-s' + st && r.alt === '' &&
           !r.err && r.w === 30 && r.h === 24,
       'img(' + n + '): decodes at 30 x 24, champ-s' + st + ', alt "" (' +
           JSON.stringify(r) + ')');
    ok(/drop-shadow/.test(r.f), 'img(' + n + '): a glow (' + r.f + ')');
    const s = await page.ev(
        `(() => { const svg = document.querySelectorAll('#champCheck svg.champ-big')[${
            N.indexOf(n)}], b = svg.getBBox();
      return { cls: svg.getAttribute('class'), w: b.width, h: b.height, f: getComputedStyle(svg).filter }; })()`);
    ok(s.cls === 'champ-big champ-s' + st && s.w > 30 && s.h > 30,
       'svg(' + n + '): draws, champ-s' + st + ' (its box ' + s.w.toFixed(1) +
           ' x ' + s.h.toFixed(1) + ')');
    ok(/drop-shadow/.test(s.f), 'svg(' + n + '): a glow (' + s.f + ')');
  }
  // The rays: one drawing, then one drawn 1.5 s later. A turn starts with the
  // next frame, and this page's frames come late at times (seconds, in
  // headless Chrome), so the second drawing is compared with the page's clock
  // rather than with the first one's angle: its delay (from js/champ.js, not
  // the stylesheet's 0) is as much more negative as the clock went on.
  const ray =
      `(() => { const b = document.createElement('div'); b.innerHTML = AX.Champ.svg(8); const t = performance.now(); b.firstChild.style.cssText = 'width:44px;height:44px';
    document.getElementById('champCheck').appendChild(b); const g = b.querySelector('.ch-rays'), a = g.getAnimations()[0], cs = getComputedStyle(g);
    return { g, a, t, delay: a ? a.effect.getTiming().delay : null, inline: parseFloat(g.style.animationDelay), name: cs.animationName, dur: cs.animationDuration, origin: cs.transformOrigin, n: g.getAnimations().length }; })()`;
  const at = `((a) => a.effect.getComputedTiming().progress)`;
  const r0 = await page.ev(
      `(async () => { const r = window.__ray0 = ${ray}; await r.a.ready;
    return { name: r.name, dur: r.dur, origin: r.origin, n: r.n, delay: r.delay, inline: r.inline, p: ${
          at}(r.a), tl: document.timeline.currentTime,
      rays4: !!document.querySelector('#champCheck svg.champ-s4 .ch-rays'), rays3: !!document.querySelector('#champCheck svg.champ-s3 .ch-rays') }; })()`);
  ok(r0.name === 'chSpin' && r0.dur === '30s' && r0.origin === '32px 32px' &&
         r0.n === 1,
     'the rays turn: chSpin, 30 s, around the middle (' + JSON.stringify(r0) +
         ')');
  ok(Number.isFinite(r0.inline) && r0.delay === r0.inline,
     'the turn starts at the delay js/champ.js gives (' + r0.delay +
         ' ms), not the stylesheet\'s 0');
  ok(r0.rays4 && !r0.rays3, 'rays from Diamant on, none at Topas');
  await sleep(1500);
  // Afterwards the two drawings are taken out of the picture again.
  const r1 = await page.ev(`(async () => { const r = ${
      ray}, o = window.__ray0; await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));      // (a frame: the turn's time is the last frame's)
    const res = { p: ${
      at}(o.a), tl: document.timeline.currentTime, dt: r.t - o.t, dd: o.delay - r.delay }; for (const x of [o, r]) x.g.closest('div').remove(); return res; })()`);
  // How far from 0 on a 30 s turn [ms].
  const off = (ms) => {
    const d = ((ms % 30000) + 30000) % 30000;
    return Math.min(d, 30000 - d);
  };
  ok(r1.tl - r0.tl >= 1500 && off((r1.p - r0.p) * 30000 - (r1.tl - r0.tl)) < 50,
     'the first rays moved on with the clock, a turn in 30 s (' +
         r0.p.toFixed(3) + ' -> ' + r1.p.toFixed(3) + ' in ' +
         Math.round(r1.tl - r0.tl) + ' ms)');
  ok(off(r1.dd - r1.dt) < 20,
     'drawn again ' + Math.round(r1.dt) +
         ' ms later, the rays start that much further on in their 30 s turn (the delay ' +
         r1.dd +
         ' ms more negative): where the page\'s clock is, not at the start');
  if (shots) {
    fs.mkdirSync(shots, {recursive: true});
    await sleep(300);
    await page.shot(path.join(shots, 'champ-stages.png'));
  }
  const ex = page.errors().filter((e) => e.startsWith('exception'));
  ok(ex.length === 0,
     'no exception in the page' + (ex.length ? ': ' + ex.join(' | ') : ''));
} finally {
  if (page) await page.close();
  srv.stop();
}
console.log(bad ? bad + ' FAILED' : 'champ checks passed');
process.exit(bad ? 1 : 0);
