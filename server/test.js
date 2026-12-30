/**
 * @fileoverview APEX hosting: the server (server/server.js) tested against
 * what Vercel did, end to end over HTTP.
 *
 * No real database: a made-up Supabase (PostgREST) here answers the calls the
 * functions make, and the same functions run once more in this process, by
 * Vercel's rules (server/shim.js), against the same made-up database. Each
 * answer through the server must match that one (status and body).
 *
 *     node server/test.js   (exits with 1 if a test fails)
 *
 * Checked: the files (every script index.html loads, the pages, the track
 * pictures; tools/, api/ sources, plans, .git, server/ 404), the cache rules
 * of vercel.json, br / gzip / none, 304 on an unchanged ETag; every route's
 * answer as in-process (time, config, board, ghost, player new and renamed,
 * ranks, challenge, run: a real ride up the Pass and a lap of Capo Vento
 * ridden again, a bad player, a wrong method); the body limit (413); the
 * client's address from X-Real-IP for the rate limits; a ride being checked
 * does not hold up the files or the other routes. The server's log must hold
 * no secret.
 */
'use strict';
const assert = require('node:assert');
const http = require('http');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const {spawn} = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const calls = [];
const PID = '11111111-2222-4333-8444-555555555555';
const SECRET = 'a'.repeat(48);

// ---- The made-up database

let DBURL;
const sha = (s) =>
    require('crypto').createHash('sha256').update(String(s)).digest('hex');
// Answers the PostgREST calls the functions make (with apikey 'sb_test'),
// and records each in `calls`.
const db = http.createServer((req, res) => {
  let b = '';
  req.on('data', (c) => (b += c));
  req.on('end', () => {
    const q = req.url.replace('/rest/v1/', '');
    const body = b ? JSON.parse(b) : null;
    calls.push({q, body, method: req.method});
    const ok = (o) => {
      res.writeHead(200, {'Content-Type': 'application/json'});
      res.end(o === undefined ? '' : JSON.stringify(o));
    };
    if (req.headers.apikey !== 'sb_test') {
      res.writeHead(401);
      return res.end('{}');
    }
    if (q.startsWith('players?select=id,name,secret_hash')) {
      return ok(
          q.includes(PID) ?
              [{id: PID, name: 'Tester', secret_hash: sha(SECRET)}] :
              []);
    }
    if (q.startsWith('players?select=name')) return ok([{name: 'Tester'}]);
    // A new player, a rename.
    if (q.startsWith('players')) return ok(undefined);
    if (q.startsWith('runs?select=id,bike')) {
      return ok(
          q.includes('id=eq.7') ? [{
            id: 7,
            bike: 'corsa',
            weather: 'dry',
            level: 'pro',
            elec: null,
            time_ms: 61234,
            player_id: PID,
            track: 'pass',
          }] :
                                  []);
    }
    if (q.startsWith('tapes?')) {
      return ok(
          q.includes('run_id=eq.7') ? [{
            data: 'gz:' +
                zlib.gzipSync(JSON.stringify({n: 3, demo: true}))
                    .toString('base64'),
          }] :
                                      []);
    }
    if (q.startsWith('runs?')) return ok([]);
    const f = /^rpc\/(\w+)/.exec(q) || [];
    if (f[1] === 'apex_hit') return ok(true);
    if (f[1] === 'apex_board') {
      return ok([{
        rank: 1,
        run_id: 7,
        name: 'Tester',
        player_id: PID,
        bike: 'corsa',
        weather: 'dry',
        device: 'keys',
        steer_assist: true,
        level: 'pro',
        elec: null,
        time_ms: 61234,
        created_at: '2026-12-14T10:00:00Z',
      }]);
    }
    if (f[1] === 'apex_rank') {
      return ok([{rank: 1, total: 1, run_id: 7, time_ms: 61234}]);
    }
    if (f[1] === 'apex_submit') {
      return ok([{o_run_id: 8, o_improved: true, o_best_ms: body.p_time_ms}]);
    }
    return ok([]);
  });
});

// ---- The same functions in this process (as Vercel would run them)

let inproc;
// Sets up `inproc(name, method, url, headers, body)`: runs api/<name>.js here
// through server/shim.js, resolving to its answer.
function loadInproc() {
  process.env.APEX_SUPABASE_URL = DBURL;
  process.env.APEX_SUPABASE_SECRET_KEY = 'sb_test';
  process.env.APEX_CHAIN_SECRET = 'chain-test';
  const {makeReq, makeRes} = require('./shim.js');
  inproc = (name, method, url, headers, body) => new Promise((done) => {
    const res = makeRes(done);
    require(path.join(ROOT, 'api', name + '.js'))(
        makeReq({method, url, headers: headers || {}, body, ip: '127.0.0.1'}),
        res);
  });
}

// ---- A ride, taped the way the game does

// Records the AI riding trackId on bike, as tools/net/challenge.check.js
// does: up the Pass, or one lap of a circuit (Capo Vento). Returns { packed,
// time [s], physics }.
function record(trackId, bike) {
  const lib = require(path.join(ROOT, 'api/_lib.js'));
  require(path.join(ROOT, 'js/ai.js'));
  const AX = lib.AX;
  const H = 1 / 120;
  const t = lib.track(trackId).t;
  const b = new AX.Bike(
      AX.BIKES[bike], t,
      {assist: AX.makeAssist('pro'), isPlayer: true, weather: 'dry'});
  b.placeOnGrid(0);
  const ai = new AX.AIRider(b, t, 0.85, 3);
  ai.react = 0;
  const e0 = Object.assign({}, b.assist.elec);
  const snap = AX.snapBike(b);
  const inp = [];
  const fl = [];
  const st = [];
  const q = {};
  let time = null;
  if (!t.open) {
    b.onLap = (_, lap, lapTime) => {
      if (lap === 1 && lapTime > 0) time = lapTime;
    };
  }
  for (let i = 0; i < 120 * 400 && time == null; i++) {
    const a = ai.update(H, [b], i * H);
    Object.assign(a, {analog: false, steerAnalog: false});
    AX.quantInput(a, q);
    b.step(H, q);
    inp.push(q.steer, q.throttle, q.brake, q.rearBrake, q.bodyX, q.bodyY);
    fl.push(AX.packFlags(q));
    if (i % 4 === 0) {
      for (const k of AX.TAPE_ST) {
        st.push(b[k] || 0);
      }
    }
    if (t.open && b.sPrev >= t.finishS) {
      const over = b.sPrev - t.finishS;
      time = b.time - (b.speed > 1 ? over / b.speed : 0);
    }
  }
  assert(time != null, 'the AI did not finish ' + trackId);
  return {
    packed: AX.packTape({
      n: fl.length,
      snap,
      inp,
      fl,
      st,
      ev: [],
      level: 'pro',
      elec0: e0,
      weather: 'dry',
    }),
    time,
    physics: lib.PHYSICS,
  };
}

// ---- HTTP to the server

let BASE;
// A request to the server: { status, h (headers), raw, text (decompressed),
// ms }. o: { method, headers, body }.
function get(p, o) {
  o = o || {};
  return new Promise((done, fail) => {
    const u = new URL(p, BASE);
    const t0 = Date.now();
    const r = http.request(
        u, {method: o.method || 'GET', headers: o.headers || {}}, (res) => {
          const parts = [];
          res.on('data', (c) => parts.push(c));
          res.on('end', () => {
            const buf = Buffer.concat(parts);
            const enc = res.headers['content-encoding'];
            const plain = !buf.length ? buf :
                enc === 'br'          ? zlib.brotliDecompressSync(buf) :
                enc === 'gzip'        ? zlib.gunzipSync(buf) :
                                        buf;
            done({
              status: res.statusCode,
              h: res.headers,
              raw: buf,
              text: plain.toString('utf8'),
              ms: Date.now() - t0,
            });
          });
        });
    r.on('error', fail);
    if (o.body != null) r.write(o.body);
    r.end();
  });
}
const post = (p, body, headers) => get(p, {
  method: 'POST',
  body: typeof body === 'string' ? body : JSON.stringify(body),
  headers: Object.assign({'Content-Type': 'application/json'}, headers),
});
const json = (r) => JSON.parse(r.text);
// The server's answer must be the in-process one: status, body and
// cache-control (volatile fields dropped by `drop`).
async function same(name, method, p, body, drop) {
  const hdr = {'content-type': 'application/json', 'x-real-ip': '203.0.113.9'};
  const s = method === 'GET' ?
      await get(p) :
      await post(p, body, {'X-Real-IP': '203.0.113.9'});
  const i = await inproc(
      name, method, p, hdr,
      method === 'GET' ? undefined : (typeof body === 'string' ? body : body));
  const clean = (t) => {
    const o = JSON.parse(t);
    (drop || []).forEach((k) => delete o[k]);
    return o;
  };
  assert.strictEqual(
      s.status, i.status,
      name + ' status ' + s.status + ' vs ' + i.status + ': ' + s.text);
  assert.deepStrictEqual(clean(s.text), clean(String(i.body)), name + ' body');
  assert.strictEqual(
      s.h['cache-control'], i.headers['cache-control'],
      name + ' cache-control');
  return json(s);
}

// The tests, by name.
const T = {
  'every script and style index.html loads is there, br when asked, kept a year with ?v=':
      async () => {
        const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
        const srcs = [...html.matchAll(/(?:src|href)="([^"#:]+\?v=\d+)"/g)].map(
            (m) => m[1]);
        assert(srcs.length > 30, 'only ' + srcs.length);
        for (const s of srcs) {
          const r = await get(
              '/' + s, {headers: {'Accept-Encoding': 'gzip, deflate, br'}});
          assert.strictEqual(r.status, 200, s);
          assert.strictEqual(
              r.h['cache-control'], 'public, max-age=31536000, immutable', s);
          assert.strictEqual(
              r.text, fs.readFileSync(path.join(ROOT, s.split('?')[0]), 'utf8'),
              s + ' content');
          if (r.raw.length > 600) {
            assert.strictEqual(r.h['content-encoding'], 'br', s);
          }
        }
      },
  'the bikes, the worlds and the track pictures load (what js/assets.js asks for)':
      async () => {
        for (const f of fs.readdirSync(path.join(ROOT, 'assets'))
                 .filter((f) => f.endsWith('.js'))
                 .map((f) => 'assets/' + f)
                 .concat(fs.readdirSync(path.join(ROOT, 'tracks'))
                             .filter((f) => f.endsWith('.js'))
                             .map((f) => 'tracks/' + f))
                 .concat(fs.readdirSync(path.join(ROOT, 'assets/tracks'))
                             .map((f) => 'assets/tracks/' + f))) {
          const r = await get(
              '/' + f + '?v=1', {headers: {'Accept-Encoding': 'gzip'}});
          assert.strictEqual(r.status, 200, f);
          assert(
              r.raw.length < fs.statSync(path.join(ROOT, f)).size ||
                  f.endsWith('.webp'),
              f + ' not compressed');
        }
      },
  'robots.txt, sitemap.xml and the link preview og.jpg are served with their types; the sitemap names the site and robots.txt points to it':
      async () => {
        const r = await get('/robots.txt');
        assert.strictEqual(r.status, 200);
        assert(/^text\/plain/.test(r.h['content-type']), r.h['content-type']);
        assert(/Sitemap: https:\/\/apex-moto\.online\/sitemap\.xml/.test(
            r.raw.toString()));
        const m = await get('/sitemap.xml');
        assert.strictEqual(m.status, 200);
        assert(/xml/.test(m.h['content-type']), m.h['content-type']);
        assert(
            m.raw.toString().includes('<loc>https://apex-moto.online/</loc>'));
        const o = await get('/og.jpg');
        assert.strictEqual(o.status, 200);
        assert.strictEqual(o.h['content-type'], 'image/jpeg');
        const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
        assert(html.includes(
            '<meta property="og:image" content="https://apex-moto.online/og.jpg?v=3">'));
      },
  'the site icon is a file at the root (Google shows no data: icon), in the sizes its name says, linked from every page':
      async () => {
        // A PNG's size from its IHDR; an .ico's from its directory.
        const png = (b) => {
          assert.strictEqual(
              b.subarray(1, 4).toString('latin1'), 'PNG', 'not a PNG');
          return [b.readUInt32BE(16), b.readUInt32BE(20)];
        };
        const want = {
          'favicon.ico': 'image/x-icon',
          'favicon.svg': 'image/svg+xml',
          'favicon-96.png': 'image/png',
          'favicon-192.png': 'image/png',
          'apple-touch-icon.png': 'image/png',
        };
        for (const [f, type] of Object.entries(want)) {
          const r = await get('/' + f);
          assert.strictEqual(r.status, 200, f);
          assert.strictEqual(r.h['content-type'], type, f);
          // No ?v= on them: a changed icon must not sit in a cache.
          assert.strictEqual(
              r.h['cache-control'], 'public, max-age=0, must-revalidate', f);
          assert(r.raw.length <= 8 * 1024, f + ' over 8 KB');
          const n = /-(\d+)\.png$/.exec(f);
          if (n) assert.deepStrictEqual(png(r.raw), [+n[1], +n[1]], f);
        }
        assert.deepStrictEqual(
            png((await get('/apple-touch-icon.png')).raw), [180, 180]);
        const ico = (await get('/favicon.ico')).raw;
        assert.strictEqual(ico.readUInt16LE(2), 1, 'favicon.ico: no icon');
        const sizes = [];
        for (let i = 0; i < ico.readUInt16LE(4); i++) {
          const e = 6 + 16 * i;
          sizes.push(ico[e] || 256);
          // Each entry an RGBA PNG (colour type 6), as its 32 bpp says:
          // some ico readers take no palette PNG there.
          const p = ico.subarray(
              ico.readUInt32LE(e + 12),
              ico.readUInt32LE(e + 12) + ico.readUInt32LE(e + 8));
          assert.deepStrictEqual(png(p), [ico[e], ico[e]], 'favicon.ico entry');
          assert.strictEqual(ico.readUInt16LE(e + 6), 32, 'favicon.ico bpp');
          assert.strictEqual(p[25], 6, 'favicon.ico entry not RGBA');
        }
        assert.deepStrictEqual(sizes, [16, 32, 48], 'favicon.ico sizes');
        const svg = (await get('/favicon.svg')).raw.toString();
        assert(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
        for (const p
                 of ['index.html', 'about.html', 'kesselberg.html',
                     'oberjoch.html', 'credits.html', 'impressum.html',
                     'datenschutz.html']) {
          const html = (await get('/' + p)).raw.toString();
          assert(
              html.includes(
                  '<link rel="icon" href="favicon.ico" sizes="16x16 32x32 48x48">'),
              p + ' links favicon.ico');
          assert(
              html.includes(
                  '<link rel="icon" href="favicon.svg" type="image/svg+xml">'),
              p + ' links favicon.svg');
          assert(
              html.includes(
                  '<link rel="apple-touch-icon" href="apple-touch-icon.png">'),
              p + ' links apple-touch-icon.png');
          assert(!/<link rel="icon" href="data:/.test(html), p + ' data: icon');
        }
      },
  'the about pages (about, kesselberg, oberjoch), their look and pictures are served and in the sitemap; index.html carries its VideoGame JSON-LD':
      async () => {
        const m = (await get('/sitemap.xml')).raw.toString();
        for (const p of ['about.html', 'kesselberg.html', 'oberjoch.html']) {
          const r = await get('/' + p);
          assert.strictEqual(r.status, 200, p);
          assert(/^text\/html/.test(r.h['content-type']), p);
          assert.strictEqual(r.h['cache-control'], 'no-cache', p);
          assert(
              m.includes('<loc>https://apex-moto.online/' + p + '</loc>'), p);
          const html = r.raw.toString();
          assert(
              html.includes(
                  '<link rel="canonical" href="https://apex-moto.online/' + p +
                  '">'),
              p + ' canonical');
          // Every local file the page loads is served.
          for (const [, src] of html.matchAll(/(?:src|href)="([^":#]+)"/g)) {
            const f = await get('/' + src);
            assert.strictEqual(f.status, 200, p + ' loads ' + src);
            if (src.startsWith('img/')) {
              assert.strictEqual(f.h['content-type'], 'image/jpeg', src);
              assert(f.raw.length <= 200 * 1024, src + ' over 200 KB');
            }
          }
        }
        const k = (await get('/kesselberg.html')).raw.toString();
        assert(k.includes('href="https://apex-moto.online/?track=kesselberg"'));
        const c = await get('/pages.css', {headers: {'Accept-Encoding': 'br'}});
        assert.strictEqual(c.status, 200);
        assert(/^text\/css/.test(c.h['content-type']));
        // Pictures only, at the top of img/: nothing else there is public.
        const {isPublic} = require('./public.js');
        assert(isPublic('img/a.jpg') && isPublic('img/a.webp'));
        assert(
            !isPublic('img/a.png') && !isPublic('img/a.html') &&
            !isPublic('img/x/a.jpg'));
        const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
        const ld = JSON.parse(
            html.split('<script type="application/ld+json">')[1].split(
                '</script>')[0]);
        assert.strictEqual(ld['@type'], 'VideoGame');
        assert.strictEqual(ld.url, 'https://apex-moto.online/');
        assert.strictEqual(ld.offers.price, '0');
        // Google's list has GameApplication; a trailer is the player
        // (embedUrl), not a watch page given as the video file (contentUrl).
        assert.strictEqual(ld.applicationCategory, 'GameApplication');
        assert(ld.trailer.embedUrl && !ld.trailer.contentUrl);
        // A plain link to the about pages from the game's own page (in
        // <noscript>, outside the menu foot that legal.check.mjs pins).
        assert(html.includes('<noscript><p class="nojs">'));
        for (const p of ['about.html', 'kesselberg.html', 'oberjoch.html']) {
          assert(
              html.includes('<a href="' + p + '">'), 'index.html links ' + p);
        }
      },
  'the pages are asked for again; no compression asked: none sent; an unchanged file answers 304':
      async () => {
        for (const p
                 of ['/', '/index.html', '/impressum.html', '/datenschutz.html',
                     '/credits.html', '/about.html', '/kesselberg.html',
                     '/oberjoch.html']) {
          const r = await get(p);
          assert.strictEqual(r.status, 200, p);
          assert.strictEqual(r.h['cache-control'], 'no-cache', p);
          assert(!r.h['content-encoding'], p);
        }
        const a =
            await get('/js/game.js', {headers: {'Accept-Encoding': 'br'}});
        assert.strictEqual(
            a.h['cache-control'], 'public, max-age=0, must-revalidate');
        const b = await get(
            '/js/game.js',
            {headers: {'Accept-Encoding': 'br', 'If-None-Match': a.h.etag}});
        assert.strictEqual(b.status, 304);
        assert.strictEqual(b.raw.length, 0);
        const c = await get(
            '/js/game.js',
            {headers: {'Accept-Encoding': 'gzip', 'If-None-Match': a.h.etag}});
        assert.strictEqual(c.status, 200, 'the br tag is not the gzip one');
        const h = await get('/index.html', {method: 'HEAD'});
        assert.strictEqual(h.status, 200);
        assert.strictEqual(h.raw.length, 0);
      },
  'nothing outside the game is served': async () => {
    for (const p
             of ['/tools/smoke.js', '/api/_lib.js', '/api/run.js',
                 '/RELEASE_PLAN.md', '/LAUNCH_CHECKLIST.md', '/.git/config',
                 '/.gitignore', '/server/server.js', '/supabase/schema.sql',
                 '/serve.py', '/vercel.json',
                 '/blender/renders/terra_export.json', '/js/../RELEASE_PLAN.md',
                 '/%2e%2e/etc/passwd', '/assets/offroad/x', '/api/_verify',
                 '/api/nope', '/goatcounter-dashboard/server.js',
                 '/goatcounter-dashboard/README.md']) {
      assert.strictEqual((await get(p)).status, 404, p);
    }
    assert.strictEqual((await post('/index.html', {})).status, 405);
  },
  'time and config as Vercel answered them': async () => {
    const t = json(await get('/api/time'));
    assert(Math.abs(t.t - Date.now()) < 5000);
    const c = await same('config', 'GET', '/api/config');
    assert.strictEqual(
        c.physics, require(path.join(ROOT, 'api/_lib.js')).PHYSICS);
    assert.strictEqual(c.url, DBURL);
  },
  'board, ghost, ranks, challenge: the same answers as in-process':
      async () => {
        const b = await same('board', 'GET', '/api/board?track=pass&bike=all');
        assert.strictEqual(b.rows[0].name, 'Tester');
        assert.strictEqual(
            (await get('/api/board?track=pass&bike=all')).h['cache-control'],
            'public, s-maxage=10');
        await same(
            'board', 'GET',
            '/api/board?track=capovento&bike=corsa&player=' + PID);
        await same('board', 'GET', '/api/board?track=nowhere');
        const g = await same('ghost', 'GET', '/api/ghost?run=7');
        assert.deepStrictEqual(g.tape, {n: 3, demo: true});
        await same('ghost', 'GET', '/api/ghost?run=99');
        await same('ghost', 'GET', '/api/ghost?run=x');
        await same('ranks', 'GET', '/api/ranks?ids=' + PID);
        await same('challenge', 'GET', '/api/challenge', null, ['now']);
        await same(
            'challenge', 'GET', '/api/challenge?player=' + PID, null, ['now']);
        assert.strictEqual(
            (await get('/api/board?track=pass', {method: 'POST'})).status, 405);
      },
  'player: a new one, a rename, a bad name; the address the rate limit counts is the client\'s (X-Real-IP)':
      async () => {
        calls.length = 0;
        const n = json(await post(
            '/api/player', {name: 'Neu Fahrer'},
            {'X-Real-IP': '198.51.100.7'}));
        assert(n.id && n.secret && n.name === 'Neu Fahrer');
        const m = json(await post(
            '/api/player', {name: 'Neu Fahrer'},
            {'X-Real-IP': '198.51.100.8'}));
        const keys = calls.filter((c) => c.q === 'rpc/apex_hit')
                         .map((c) => c.body.p_key);
        assert.strictEqual(keys.length, 2);
        assert.notStrictEqual(
            keys[0], keys[1],
            'two addresses, one key: X-Real-IP not passed on');
        assert(
            !JSON.stringify(calls).includes('198.51.100'),
            'an address in the database');
        assert(m.id !== n.id);
        await same(
            'player', 'POST', '/api/player',
            {name: 'Umbenannt', player: {id: PID, secret: SECRET}});
        await same('player', 'POST', '/api/player', {name: 'x'});
        await same('player', 'POST', '/api/player', '{not json');
      },
  'run: a ride up the Pass ridden again through the server, as in-process; a bad player; a lap of Capo Vento with its chain':
      async () => {
        const r = record('pass', 'corsa');
        const body = {
          player: {id: PID, secret: SECRET},
          track: 'pass',
          bike: 'corsa',
          time: r.time,
          tape: r.packed,
          physics: r.physics,
        };
        const s = await same('run', 'POST', '/api/run', body);
        assert.strictEqual(s.ok, true, JSON.stringify(s));
        assert(Math.abs(s.time - r.time) < 1e-6);
        assert.strictEqual(s.kept, true);
        const z = json(await post('/api/run', Object.assign({}, body, {
          tape: undefined,
          tz: zlib.gzipSync(JSON.stringify(r.packed)).toString('base64'),
        })));
        assert.strictEqual(z.ok, true, 'compressed tape: ' + JSON.stringify(z));
        await same('run', 'POST', '/api/run', Object.assign({}, body, {
          player: {id: PID, secret: 'b'.repeat(48)},
        }));
        await same(
            'run', 'POST', '/api/run',
            Object.assign({}, body, {physics: 'other'}));
        const l = record('capovento', 'corsa');
        const lap = json(await post('/api/run', {
          player: {id: PID, secret: SECRET},
          track: 'capovento',
          bike: 'corsa',
          time: l.time,
          lap: 1,
          tape: l.packed,
          best: true,
          physics: l.physics,
        }));
        assert.strictEqual(lap.ok, true, JSON.stringify(lap));
        assert(typeof lap.chain === 'string' && lap.chain.length > 20);
      },
  'a body over 4.5 MB is turned away (413), as on Vercel': async () => {
    const r = await post(
        '/api/run',
        '{"x":"' +
            'a'.repeat(5 * 1024 * 1024) + '"}');
    assert.strictEqual(r.status, 413);
  },
  'while rides are checked the files and the board answer at once':
      async () => {
        const r = record('pass', 'corsa');
        const body = {
          player: {id: PID, secret: SECRET},
          track: 'pass',
          bike: 'corsa',
          time: r.time,
          tape: r.packed,
          physics: r.physics,
        };
        const t0 = Date.now();
        const runs = [1, 2, 3, 4, 5, 6].map(() => post('/api/run', body));
        await new Promise((ok) => setTimeout(ok, 150));
        const quick = await Promise.all([
          get('/api/time'),
          get('/js/game.js?v=1'),
          get('/api/board?track=pass'),
          get('/index.html'),
        ]);
        const done = await Promise.all(runs);
        const runMs = Date.now() - t0;
        for (const d of done) {
          assert.strictEqual(json(d).ok, true);
        }
        for (const q of quick) {
          assert(q.ms < 400, q.ms + ' ms (rides took ' + runMs + ' ms)');
        }
        console.log(
            '     (6 rides checked in ' + runMs +
            ' ms; meanwhile the others answered in ' +
            quick.map((q) => q.ms).join(', ') + ' ms)');
      },
};

(async () => {
  await new Promise((ok) => db.listen(0, '127.0.0.1', ok));
  DBURL = 'http://127.0.0.1:' + db.address().port;
  loadInproc();
  const port = 18000 + Math.floor(Math.random() * 1000);
  BASE = 'http://127.0.0.1:' + port;
  const srv = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
    env: Object.assign({}, process.env, {
      APEX_PORT: String(port),
      APEX_SUPABASE_URL: DBURL,
      APEX_SUPABASE_SECRET_KEY: 'sb_test',
      APEX_CHAIN_SECRET: 'chain-test',
      APEX_RUN_WORKERS: '3',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  srv.stdout.on('data', (c) => (out += c));
  srv.stderr.on('data', (c) => (out += c));
  for (let i = 0; i < 100 && !/APEX on/.test(out); i++) {
    await new Promise((ok) => setTimeout(ok, 100));
  }
  let bad = 0;
  for (const [n, f] of Object.entries(T)) {
    try {
      await f();
      console.log('ok   ' + n);
    } catch (e) {
      bad++;
      console.log('FAIL ' + n + ': ' + e.message);
    }
  }
  srv.kill('SIGTERM');
  await new Promise((ok) => srv.on('exit', ok));
  if (/secret|[0-9a-f]{48}/i.test(out.replace(/SECRET_KEY/g, ''))) {
    bad++;
    console.log('FAIL the server log holds a secret');
  }
  if (bad) console.log(out);
  db.close();
  process.exit(bad ? 1 : 0);
})();
