/**
 * @fileoverview Check that the API fails closed without a server secret.
 *
 * Runs in Node, no browser, no database; exits with 1 if any test fails:
 *
 *     node tools/net/secrets.check.js
 *
 * What it proves, each in a Node of its own with a clean environment:
 * - No secret set (no CHAIN_SECRET, SUPABASE_SECRET_KEY, ...): api/_chain.js
 *   is not ok, make throws 503 and read gives null; api/_lib.js ipKey throws
 *   503. Nothing is signed or hashed with a key anyone could read in the code.
 * - SUPABASE_SECRET_KEY set (as on the root server): the chain signs and
 *   reads its own token back, and ipKey is the same hash as before
 *   (sha256 of 'apex-ip:' + secret + ':' + address, 24 hex characters), so
 *   the live rate-limit keys do not change.
 * - CHAIN_SECRET wins over SUPABASE_SECRET_KEY for both, as before.
 */
'use strict';
const assert = require('node:assert');
const crypto = require('crypto');
const path = require('path');
const {execFileSync} = require('child_process');
const ROOT = path.resolve(__dirname, '../..');

// The environment without any of the API's settings, plus extra.
const cleanEnv = (extra) => {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (!/^(APEX_|NEXT_PUBLIC_APEX_|SUPABASE_|CHAIN_SECRET$)/.test(k)) {
      e[k] = v;
    }
  }
  return Object.assign(e, extra);
};
// Runs the probe in a fresh Node with that environment; its JSON answer.
const probe = (extra) =>
    JSON.parse(execFileSync(process.execPath, ['-e', PROBE], {
                 cwd: ROOT,
                 env: cleanEnv(extra),
               }).toString());
const PROBE = `
const lib = require('./api/_lib.js');
const chain = require('./api/_chain.js');
const out = {ok: chain.ok};
const req = {headers: {'x-real-ip': '203.0.113.7'}};
try {
  out.ip = lib.ipKey(req);
} catch (e) {
  out.ipErr = e.status + ' ' + e.message;
}
const who = {pid: 'p', track: 't', hash: 'h', bike: 'b'};
try {
  const tok = chain.make(who, {at: 5});
  out.back = chain.read(tok, who);
} catch (e) {
  out.makeErr = e.status + ' ' + e.message;
}
out.readForged = chain.read('e30.x', who);
process.stdout.write(JSON.stringify(out));
`;
const ipHash = (salt) => crypto.createHash('sha256')
                             .update('apex-ip:' + salt + ':203.0.113.7')
                             .digest('hex')
                             .slice(0, 24);

const T = {
  'no secret: the chain is off, make 503, ipKey 503': () => {
    const o = probe({});
    assert.strictEqual(o.ok, false);
    assert.strictEqual(o.makeErr, '503 chain');
    assert.strictEqual(o.ipErr, '503 no server secret');
    assert.strictEqual(o.ip, undefined);
    assert.strictEqual(o.readForged, null);
  },
  'SUPABASE_SECRET_KEY set: the chain round-trips, ipKey as before': () => {
    const o = probe({APEX_SUPABASE_SECRET_KEY: 'sb_check'});
    assert.strictEqual(o.ok, true);
    assert.deepStrictEqual(o.back, {at: 5});
    assert.strictEqual(o.ip, ipHash('sb_check'));
    assert.strictEqual(o.readForged, null);
  },
  'CHAIN_SECRET wins for the IP salt, as before': () => {
    const o = probe(
        {APEX_SUPABASE_SECRET_KEY: 'sb_check', APEX_CHAIN_SECRET: 'chain_c'});
    assert.strictEqual(o.ok, true);
    assert.strictEqual(o.ip, ipHash('chain_c'));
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
