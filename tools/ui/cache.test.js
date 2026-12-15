/**
 * @fileoverview Checks that the second visit loads from the browser's cache.
 * Every file index.html loads carries ?v=, and vercel.json lets the browser
 * keep anything asked for with ?v= for a year (a new version is a new ?v=, so
 * a new URL), while the page itself is asked for again every time.
 *
 *     node tools/ui/cache.test.js    (exit 1 if a test fails)
 */
'use strict';
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const vercel =
    JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const cacheOf = (h) =>
    ((h.headers || []).find((x) => x.key.toLowerCase() === 'cache-control') ||
     {}).value;
const T = {
  'anything with ?v= is kept a year, immutable': () => {
    const h =
        (vercel.headers || [])
            .find(
                (x) => x.source === '/(.*)' && Array.isArray(x.has) &&
                    x.has.some((c) => c.type === 'query' && c.key === 'v'));
    assert(h, 'no headers entry for /(.*) with has: query v');
    assert.strictEqual(cacheOf(h), 'public, max-age=31536000, immutable');
  },
  '/ and /index.html are asked for again (no-cache)': () => {
    for (const src of ['/', '/index.html']) {
      const h = (vercel.headers || []).find((x) => x.source === src && !x.has);
      assert(h, 'no headers entry for ' + src);
      assert.strictEqual(cacheOf(h), 'no-cache', src);
    }
  },
  'every <script src> in index.html carries ?v=': () => {
    const srcs =
        [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
    assert(srcs.length > 10, 'only ' + srcs.length + ' scripts found');
    const bare =
        srcs.filter((s) => !/[?&]v=\d+/.test(s) && !/^https?:/.test(s));
    assert.deepStrictEqual(bare, [], 'without ?v=: ' + bare.join(' '));
  },
};
let bad = 0;
for (const [n, f] of Object.entries(T)) {
  try {
    f();
    console.log('ok   ' + n);
  } catch (e) {
    bad++;
    console.log('FAIL ' + n + ': ' + e.message);
  }
}
process.exit(bad ? 1 : 0);
