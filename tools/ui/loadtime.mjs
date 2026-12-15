/**
 * @fileoverview How long the game takes to load on a "weak laptop" (CPU 4x
 * slower, 20 Mbit/s, 40 ms latency), per track.
 *
 * cold = the first visit (empty browser cache); warm = the page loaded a
 * second time in the same browser. Per load it prints:
 *   toMenuS  navigation -> the menu is up and the loading screen gone.
 *   toRideS  START -> the countdown or the race begins. START is pressed when
 *            the page can take it; a page still busy behind the menu answers
 *            late, so this can come out short.
 *   totalS   navigation -> the countdown or the race begins: menu plus START,
 *            with such a build in it. The number to compare.
 *   buildMs  the world's own build time (APEX._buildMs: the last buildWorld,
 *            from START; the boot builds none).
 *   stall    during START -> ride: the longest gap between two frames and the
 *            longest long task [ms]; a frozen progress bar.
 *
 *     node tools/ui/loadtime.mjs [--root <folder of a checkout>]
 *         [--tracks capovento,oberjoch] [--loads cold]
 *
 * --loads cold: no warm visit. The folder is served the way Vercel serves it:
 * gzip for text, ETag + 304, Cache-Control from that folder's vercel.json
 * (without a rule: Vercel's default, public, max-age=0, must-revalidate). So an
 * older checkout can be measured against the same page. Needs Chrome
 * (CHROME=<path>, see tools/ui/lib.mjs).
 */
import http from 'http';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import {openGame, ROOT} from './lib.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i > 0 ? process.argv[i + 1] : d;
};
const root = path.resolve(arg('root', ROOT));
const tracks = arg('tracks', 'capovento,oberjoch').split(',');
const loads = arg('loads', 'cold,warm').split(',');
const PROFILE = {
  cpu: 4,
  net: {mbit: 20, latencyMs: 40},
};
const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};
const TEXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg']);

// What the server sent since the last reset: the files in full, the 304s,
// the MB.
const SENT = {
  files: 0,
  n304: 0,
  mb: 0,
};

/**
 * Serves a checkout folder over HTTP the way Vercel does (see the overview).
 * @param {string} dir The folder to serve.
 * @return {!Promise<{port: number, stop: function()}>} The port it listens on
 *     (127.0.0.1) and a function that stops the server.
 */
function serve(dir) {
  let rules = [];
  try {
    rules = JSON.parse(fs.readFileSync(path.join(dir, 'vercel.json'), 'utf8'))
                .headers ||
        [];
  } catch (e) { /* none */
  }
  // The vercel.json rules this server knows: "/(.*)" with a query key, or one
  // exact path.
  const cacheFor = (pathname, q) => {
    for (const r of rules) {
      const cc =
          (r.headers.find((h) => h.key.toLowerCase() === 'cache-control') ||
           {}).value;
      if (!cc) continue;
      if (r.source === '/(.*)' && r.has &&
          r.has.every((c) => c.type === 'query' && q.has(c.key))) {
        return cc;
      }
      if (r.source === pathname && !r.has) return cc;
    }
    return 'public, max-age=0, must-revalidate';
  };
  const memo = new Map();
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    if (p === '/') p = '/index.html';
    const f = path.join(dir, p);
    if (!f.startsWith(dir) || !fs.existsSync(f) || !fs.statSync(f).isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    const ext = path.extname(f);
    const gz =
        TEXT.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    const key = f + (gz ? '#gz' : '');
    const st = fs.statSync(f);
    let m = memo.get(key);
    if (!m || m.mt !== st.mtimeMs) {
      let b = fs.readFileSync(f);
      if (gz) b = zlib.gzipSync(b);
      m = {
        mt: st.mtimeMs,
        b,
        etag: '"' + crypto.createHash('md5').update(b).digest('hex') + '"',
      };
      memo.set(key, m);
    }
    const h = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      ETag: m.etag,
      'Cache-Control': cacheFor(u.pathname === '/' ? '/' : p, u.searchParams),
      Vary: 'Accept-Encoding',
    };
    if (req.headers['if-none-match'] === m.etag) {
      SENT.n304++;
      res.writeHead(304, h);
      res.end();
      return;
    }
    if (gz) h['Content-Encoding'] = 'gzip';
    h['Content-Length'] = m.b.length;
    SENT.files++;
    SENT.mb += m.b.length / 1e6;
    res.writeHead(200, h);
    res.end(m.b);
  });
  return new Promise(
      (r) => srv.listen(
          0, '127.0.0.1',
          () => r({port: srv.address().port, stop: () => srv.close()})));
}

// The page's own clock: when it saw the menu, and (from START on) the frames
// and long tasks, until the countdown or race begins.
const MENU =
    'window.APEX && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")';
const WATCH =
    `(() => { const w = window.__w = { t0: performance.now(), last: performance.now(), gap: 0, longTask: 0, rideAt: null };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) w.longTask = Math.max(w.longTask, Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); } catch (e) { /* none */ }
  // (the clock read in the callback, not rAF's own time stamp: after a long task - a build after START - that stamp can be older than the
  // task's end, and the ride came out shorter than the build itself)
  const tick = () => { const t = performance.now(); if (w.rideAt === null) { w.gap = Math.max(w.gap, t - w.last); w.last = t; if (APEX.state === 'countdown' || APEX.state === 'race') w.rideAt = t; requestAnimationFrame(tick); } };
  requestAnimationFrame(tick); APEX._ui.startFromMenu(); })()`;
// Returns performance.now() of the page at the first time expr is true.
const poll = async (page, expr, ms, what) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await page.ev(`(${expr}) ? performance.now() : -1`);
      if (r >= 0) return r;
    } catch (e) { /* loading */
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('timed out waiting for ' + what);
};
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

/**
 * Opens the game on one track and measures each load in --loads.
 * @param {number} port The port of the server from serve().
 * @param {string} track The track id, e.g. 'capovento'.
 * @return {!Promise<!Object>} {track, buildMs, cold?, warm?}, each load with
 *     toMenuS, toRideS, totalS, startedAtS, sent and stall.
 */
async function measure(port, track) {
  SENT.files = SENT.n304 = SENT.mb = 0;
  const page =
      await openGame(port, {settings: {track, mode: 'tt'}, ...PROFILE});
  try {
    const out = {track};
    for (const load of loads) {
      if (load === 'warm') {
        SENT.files = SENT.n304 = SENT.mb = 0;
        const o = await page.ev('performance.timeOrigin');
        await page.reload();
        await page.waitFor('performance.timeOrigin !== ' + o, 20000);
      }
      const toMenu = await poll(page, MENU, 240000, 'the menu');
      await page.ev(WATCH);
      await poll(page, '__w.rideAt !== null', 240000, 'the ride');
      const w = await page.ev(
          '({ s: (__w.rideAt - __w.t0) / 1000, total: __w.rideAt / 1000, startedAt: __w.t0 / 1000, gap: __w.gap, lt: __w.longTask, ms: APEX._buildMs != null ? APEX._buildMs : APEX.world && APEX.world.styleInfo ? APEX.world.styleInfo.ms : null })');
      out[load] = {
        toMenuS: round(toMenu / 1000),
        toRideS: round(w.s),
        totalS: round(w.total),
        startedAtS: round(w.startedAt),
        sent: {files: SENT.files, n304: SENT.n304, mb: round(SENT.mb)},
        stall: {maxFrameGapMs: Math.round(w.gap), longTaskMs: w.lt},
      };
      if (out.buildMs === undefined || load === 'cold') out.buildMs = w.ms;
    }
    return out;
  } finally {
    await page.close();
  }
}

const s = await serve(root);
try {
  for (const t of tracks) {
    console.log(JSON.stringify(await measure(s.port, t)));
  }
} catch (e) {
  console.log('FAIL ' + e.message);
  process.exitCode = 1;
} finally {
  s.stop();
}
