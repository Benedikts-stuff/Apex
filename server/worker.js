/**
 * @fileoverview APEX hosting: one worker thread that runs the API functions in
 * api/ exactly as Vercel ran them: the same files, unchanged, each a
 * (req, res) handler.
 *
 * The main thread (server/server.js) hands over
 * {id, name, method, url, headers, body} and gets back
 * {id, status, headers, body}. Each worker loads the game's physics once
 * (api/_lib.js) and keeps its module state (caches) between requests, like a
 * warm Vercel instance.
 */
'use strict';
const {parentPort, workerData} = require('worker_threads');
const path = require('path');

const API = workerData.apiDir;
const loaded = {};
const handler = (name) =>
    loaded[name] || (loaded[name] = require(path.join(API, name + '.js')));
// Warm up: the shared library (physics, tracks) is loaded before the first
// request, not during it.
try {
  require(path.join(API, '_lib.js'));
} catch (e) {
  console.error('api/_lib.js did not load: ' + e.message);
}

const {makeReq, makeRes} = require('./shim.js');

parentPort.on('message', async (m) => {
  // Only the first answer goes back; a late error after it is dropped.
  let sent = false;
  const post = (r) => {
    if (sent) return;
    sent = true;
    parentPort.postMessage(Object.assign({id: m.id}, r));
  };
  const fail = (st, msg) => post({
    status: st,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
    body: JSON.stringify({error: msg}),
  });
  try {
    const res = makeRes(post);
    await handler(m.name)(makeReq(m), res);
    // A handler that returned without answering.
    if (!res.writableEnded) fail(500, 'server');
  } catch (e) {
    console.error('api/' + m.name + ': ' + (e && e.stack || e));
    fail(500, 'server');
  }
});
parentPort.postMessage({ready: true});
