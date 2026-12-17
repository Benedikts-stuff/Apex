/**
 * @fileoverview APEX hosting: the game on its own server instead of Vercel
 * (the release plan's item 6). One small Node process, no dependencies.
 *
 * - The game files (server/public.js says which), from memory, compressed
 *   ahead (br, gzip: server/precompress.js), with the cache rules vercel.json
 *   gave Vercel: anything asked for with ?v= is kept a year (a new version is
 *   a new URL), the pages are asked for again.
 * - The API functions in api/ (run, board, ghost, player, ranks, challenge,
 *   config, time), unchanged, in worker threads (server/worker.js): a time
 *   ridden again (api/run.js) can take seconds of physics, and must not hold
 *   up the files or the board. Two pools: 'run' (one job a worker, up to 60 s
 *   like vercel.json's maxDuration) and the rest (many jobs a worker, they
 *   wait on the database).
 *
 * Behind nginx (TLS, the client's address in X-Real-IP): it listens on
 * APEX_HOST:APEX_PORT (in the container 0.0.0.0:8080, published on 127.0.0.1
 * only). Secrets come from the environment (SUPABASE_URL, SUPABASE_SECRET_KEY,
 * CHAIN_SECRET, SUPABASE_PUBLISHABLE_KEY), never from the repo. Nothing a
 * player sends is logged.
 *
 *     node server/server.js   (from the repo: serves it on
 *                              http://127.0.0.1:8650)
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const os = require('os');
const {Worker} = require('worker_threads');
const pub = require('./public.js');

const ROOT = path.resolve(process.env.APEX_ROOT || path.join(__dirname, '..'));
const PRE = process.env.APEX_PRECOMPRESSED || path.join(ROOT, '.precompressed');
const HOST = process.env.APEX_HOST || '127.0.0.1';
const PORT = +process.env.APEX_PORT || 8650;
const ROUTES =
    ['run', 'board', 'ghost', 'player', 'ranks', 'challenge', 'config', 'time'];
// [ms] a function may take (vercel.json: run.js 60 s).
const LIMIT = {
  run: 60000,
};
const LIMIT_DEFAULT = 30000;
// Vercel's request body limit.
const MAX_BODY = 4.5 * 1024 * 1024;
// The files only, /api/* 404 (as serve.py: the UI checks in tools/ui ride
// offline).
const NO_API = process.env.APEX_NO_API === '1';
const log = (...a) => console.log(new Date().toISOString(), ...a);

// ---------------- The files

// '/js/game.js' -> { type, etag, raw, br, gz }
const FILES = new Map();
// Reads every public file into FILES; takes the precompressed br/gz copies
// when the manifest's hash matches, else compresses here.
function loadFiles() {
  let manifest = {};
  try {
    manifest =
        JSON.parse(fs.readFileSync(path.join(PRE, 'manifest.json'), 'utf8'));
  } catch (e) {
    // None: compressed here.
  }
  let pre = 0;
  let here = 0;
  let bytes = 0;
  for (const rel of pub.list(ROOT)) {
    const raw = fs.readFileSync(path.join(ROOT, rel));
    const hash = crypto.createHash('sha256').update(raw).digest('hex');
    const f = {
      type: pub.typeOf(rel),
      etag: '"' + hash.slice(0, 20) + '"',
      raw,
      br: null,
      gz: null,
    };
    if (pub.compressible(rel) && raw.length > 512) {
      if (manifest[rel] === hash) {
        f.br = fs.readFileSync(path.join(PRE, rel + '.br'));
        f.gz = fs.readFileSync(path.join(PRE, rel + '.gz'));
        pre++;
      } else {
        f.br = zlib.brotliCompressSync(
            raw, {params: {[zlib.constants.BROTLI_PARAM_QUALITY]: 5}});
        f.gz = zlib.gzipSync(raw, {level: 6});
        here++;
      }
    }
    bytes += raw.length;
    FILES.set('/' + rel, f);
  }
  log(`files: ${FILES.size} (${
      (bytes / 1048576).toFixed(1)} MB), compressed ahead ${pre}, here ${
      here}`);
}

// Whether the client's Accept-Encoding takes enc (not with q=0).
function accepts(req, enc) {
  const h = String(req.headers['accept-encoding'] || '');
  const m =
      new RegExp('(?:^|,)\\s*' + enc + '\\s*(?:;\\s*q\\s*=\\s*([0-9.]+))?', 'i')
          .exec(h);
  return !!m && !(m[1] !== undefined && parseFloat(m[1]) === 0);
}
// vercel.json's headers: ?v= a year (immutable); the pages no-cache; anything
// else Vercel's default (asked again, 304 when unchanged).
function cacheOf(pathname, params) {
  if (params.has('v')) return 'public, max-age=31536000, immutable';
  if (/^\/(index|impressum|datenschutz|credits|about|kesselberg|oberjoch)\.html$/
          .test(pathname) ||
      pathname === '/') {
    return 'no-cache';
  }
  return 'public, max-age=0, must-revalidate';
}
// Serves a game file from memory: br or gzip as asked, a 304 on an unchanged
// ETag (one ETag per encoding).
function serveFile(req, res, u) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {Allow: 'GET, HEAD'});
    return res.end();
  }
  const p = u.pathname === '/' ? '/index.html' : u.pathname;
  const f = FILES.get(p);
  if (!f) {
    res.writeHead(404, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    return res.end('404: not found\n');
  }
  const enc = f.br && accepts(req, 'br') ? 'br' :
      f.gz && accepts(req, 'gzip')       ? 'gzip' :
                                           null;
  const body = enc === 'br' ? f.br : enc === 'gzip' ? f.gz : f.raw;
  const etag = enc ? f.etag.slice(0, -1) + '-' + enc + '"' : f.etag;
  const h = {
    'Content-Type': f.type,
    'Cache-Control': cacheOf(u.pathname, u.searchParams),
    ETag: etag,
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*',
  };
  if (f.br) h.Vary = 'Accept-Encoding';
  if (enc) h['Content-Encoding'] = enc;
  const inm = String(req.headers['if-none-match'] || '');
  if (inm &&
      inm.split(',').some((t) => t.trim().replace(/^W\//, '') === etag)) {
    res.writeHead(304, h);
    return res.end();
  }
  h['Content-Length'] = body.length;
  res.writeHead(200, h);
  res.end(req.method === 'HEAD' ? undefined : body);
}

// ---------------- The functions, in worker threads

/**
 * A pool of worker threads (server/worker.js) that run the API functions,
 * with a queue (at most 500 waiting: then 503 'busy') and a time limit per
 * job. A worker that exits is replaced; its jobs answer 500.
 */
class Pool {
  /**
   * @param {string} name The pool's name, for the log.
   * @param {number} size How many workers.
   * @param {number} perWorker How many jobs a worker takes at once.
   * @param {boolean} kill Whether a worker whose job runs past its time is
   *     terminated (and replaced): for physics that may be stuck.
   */
  constructor(name, size, perWorker, kill) {
    Object.assign(
        this, {name, size, perWorker, kill, workers: [], queue: [], seq: 0});
    for (let i = 0; i < size; i++) {
      this.spawn();
    }
  }
  /** Starts one more worker. */
  spawn() {
    const w = new Worker(
        path.join(__dirname, 'worker.js'),
        {workerData: {apiDir: path.join(ROOT, 'api')}});
    const slot = {w, jobs: new Map(), ready: false};
    w.on('message', (m) => {
      if (m.ready) {
        slot.ready = true;
        return this.pump();
      }
      const job = slot.jobs.get(m.id);
      if (!job) return;
      slot.jobs.delete(m.id);
      clearTimeout(job.timer);
      job.done(m);
      this.pump();
    });
    w.on('error', (e) => log(`worker ${this.name} error: ${e && e.message}`));
    w.on('exit', (code) => {
      this.workers = this.workers.filter((s) => s !== slot);
      for (const job of slot.jobs.values()) {
        clearTimeout(job.timer);
        job.done({
          status: 500,
          headers: {},
          body: JSON.stringify({error: 'server'}),
        });
      }
      slot.jobs.clear();
      if (!this.closing) {
        if (code) log(`worker ${this.name} exited (${code}), new one`);
        this.spawn();
      }
    });
    this.workers.push(slot);
  }
  /**
   * Queues a request for a worker.
   * @param {!Object} msg The request: { name, method, url, headers, body, ip }.
   * @param {number} limit How long it may take [ms].
   * @return {!Promise<!Object>} The answer: { status, headers, body }.
   */
  run(msg, limit) {
    return new Promise((done) => {
      if (this.queue.length >= 500) {
        return done(
            {status: 503, headers: {}, body: JSON.stringify({error: 'busy'})});
      }
      this.queue.push({msg: Object.assign({id: ++this.seq}, msg), limit, done});
      this.pump();
    });
  }
  /** Hands queued jobs to the least busy ready workers with room. */
  pump() {
    while (this.queue.length) {
      const free =
          this.workers.filter((s) => s.ready && s.jobs.size < this.perWorker)
              .sort((a, b) => a.jobs.size - b.jobs.size)[0];
      if (!free) return;
      const job = this.queue.shift();
      // Past its time, as Vercel cuts a function off: 504; a worker stuck in
      // physics is replaced.
      job.timer = setTimeout(() => {
        if (!free.jobs.delete(job.msg.id)) return;
        job.done({
          status: 504,
          headers: {},
          body: JSON.stringify({error: 'timeout'}),
        });
        if (this.kill) {
          free.w.terminate();
        } else {
          this.pump();
        }
      }, job.limit);
      free.jobs.set(job.msg.id, job);
      free.w.postMessage(job.msg);
    }
  }
  /**
   * @return {number} Jobs waiting or running.
   */
  busy() {
    return this.queue.length +
        this.workers.reduce((n, s) => n + s.jobs.size, 0);
  }
  /**
   * Stops every worker; none is started again.
   * @return {!Promise<!Array<number>>}
   */
  close() {
    this.closing = true;
    return Promise.all(this.workers.map((s) => s.w.terminate()));
  }
}
const CPUS =
    os.availableParallelism ? os.availableParallelism() : os.cpus().length;
const RUNS = new Pool(
    'run', +process.env.APEX_RUN_WORKERS || Math.max(1, Math.min(4, CPUS - 2)),
    1, true);
const REST = new Pool('api', +process.env.APEX_API_WORKERS || 2, 32, false);

// The request body as a string; past MAX_BODY it is read on and dropped, then
// rejected with status 413.
function readBody(req) {
  return new Promise((ok, no) => {
    const parts = [];
    let n = 0;
    req.on('data', (c) => {
      n += c.length;
      if (n <= MAX_BODY) parts.push(c);
    });
    req.on(
        'end',
        () => n > MAX_BODY ?
            no(Object.assign(new Error('too large'), {status: 413})) :
            ok(Buffer.concat(parts).toString('utf8')));
    req.on('error', no);
  });
}
// Runs an API function in its pool and sends its answer, compressed when
// large.
async function serveApi(req, res, name) {
  let body = null;
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      body = await readBody(req);
    }
  } catch (e) {
    if (!res.headersSent) {
      res.writeHead(e.status || 400, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({error: e.status === 413 ? 'too large' : 'body'}));
    }
    return;
  }
  const ip = req.socket.remoteAddress;
  const r = await (name === 'run' ? RUNS : REST)
                .run(
                    {
                      name,
                      method: req.method,
                      url: req.url,
                      headers: req.headers,
                      body,
                      ip,
                    },
                    LIMIT[name] || LIMIT_DEFAULT);
  if (res.destroyed) return;
  const h = Object.assign(
      {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      },
      r.headers);
  let out = Buffer.isBuffer(r.body) ?
      r.body :
      Buffer.from(
          r.body == null                 ? '' :
              typeof r.body === 'string' ? r.body :
                                           Buffer.from(r.body));
  // A board or a ghost's tape: compressed on the way out.
  if (out.length > 1024 && !h['content-encoding']) {
    h.vary = 'Accept-Encoding';
    if (accepts(req, 'br')) {
      out = zlib.brotliCompressSync(
          out, {params: {[zlib.constants.BROTLI_PARAM_QUALITY]: 4}});
      h['content-encoding'] = 'br';
    } else if (accepts(req, 'gzip')) {
      out = zlib.gzipSync(out, {level: 5});
      h['content-encoding'] = 'gzip';
    }
  }
  h['content-length'] = out.length;
  res.writeHead(r.status || 200, h);
  res.end(req.method === 'HEAD' ? undefined : out);
}

// ---------------- The server

const server = http.createServer((req, res) => {
  let u;
  // The files have plain names: no decoding.
  try {
    u = new URL(req.url, 'http://x');
  } catch (e) {
    res.writeHead(400);
    return res.end();
  }
  if (u.pathname === '/healthz') {
    res.writeHead(
        200, {'Content-Type': 'text/plain', 'Cache-Control': 'no-store'});
    return res.end('ok ' + RUNS.busy() + ' ' + REST.busy() + '\n');
  }
  const a = /^\/api\/([a-z]+)\/?$/.exec(u.pathname);
  if (a && ROUTES.includes(a[1]) && !NO_API) {
    return serveApi(req, res, a[1]).catch((e) => {
      log('api error: ' + e.message);
      if (!res.headersSent) {
        res.writeHead(500);
        res.end();
      }
    });
  }
  if (u.pathname.startsWith('/api/')) {
    res.writeHead(404, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    return res.end(JSON.stringify({error: 'not found'}));
  }
  serveFile(req, res, u);
});
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
server.requestTimeout = 120000;

loadFiles();
server.listen(
    PORT, HOST,
    () => log(`APEX on http://${HOST}:${PORT} (workers: run ${RUNS.size}, api ${
        REST.size})`));
// docker stop: no new requests, the ones under way (a time being ridden
// again) finish (at most 60 s more), then out.
let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  log('stopping');
  server.close();
  server.closeIdleConnections && server.closeIdleConnections();
  const t0 = Date.now();
  const wait = setInterval(() => {
    if ((RUNS.busy() + REST.busy() === 0) || Date.now() - t0 > 60000) {
      clearInterval(wait);
      Promise.all([RUNS.close(), REST.close()]).then(() => process.exit(0));
    }
  }, 200);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
