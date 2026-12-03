/* APEX online, once: the LENKHILFE mark for the runs from before 2026-12-03 (supabase/2026-12-03-steer-assist.sql). Their tapes are
   stored (tapes.data, 'gz:' + gzip base64, older ones plain JSON); this reads each one and sets runs.steer_assist the way the server
   does for a new run (api/_verify.js steerAssistOf: one step with the flag = with it). A run whose tape is missing or cannot be read
   stays null (not known: no mark on the board). Only runs that are still null are touched, so it can run again.
   It writes to the production database - only with Benedikt's OK. Without --write it only counts (a dry run).
     APEX_SUPABASE_URL=... APEX_SUPABASE_SECRET_KEY=... node tools/net/backfill-steer-assist.js [--write]
   or with the env file 'vercel env pull ~/apex-prod.env --environment=production' makes (outside the repo: .env files are not
   git-ignored here, the secret key must never land in a commit):  node tools/net/backfill-steer-assist.js --env ~/apex-prod.env [--write]
   (the key is only read, never printed) */
'use strict';
const fs = require('fs'), zlib = require('zlib');

/* a stored tape, unpacked (as api/ghost.js does); null if it cannot be read */
function readStored(d) {
  try { return typeof d === 'string' ? (d.startsWith('gz:') ? JSON.parse(zlib.gunzipSync(Buffer.from(d.slice(3), 'base64'), { maxOutputLength: 32 << 20 }).toString('utf8')) : JSON.parse(d)) : null; } catch (e) { return null; }
}
/* the mark for one stored tape: true / false, or null when there is no tape that reads (an empty flag channel is a broken tape too) */
function markOf(d, steerAssistOf) {
  const t = readStored(d);
  if (!t || !Array.isArray(t.ch) || !Array.isArray(t.ch[6]) || !t.ch[6].length) return null;
  return steerAssistOf(t);
}

function loadEnv(file) {
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line); if (!m || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
  }
}

async function main() {
  const args = process.argv.slice(2), write = args.includes('--write'), ei = args.indexOf('--env');
  if (ei >= 0) loadEnv(args[ei + 1]);
  const { db } = require('../../api/_lib.js'), { steerAssistOf } = require('../../api/_verify.js');
  const n = { runs: 0, with: 0, without: 0, unknown: 0 };
  let after = 0;
  for (;;) {
    const runs = await db('runs?select=id&steer_assist=is.null&id=gt.' + after + '&order=id&limit=200') || [];
    if (!runs.length) break;
    after = runs[runs.length - 1].id;
    for (let i = 0; i < runs.length; i += 20) {      // (tapes are big: a few at a time)
      const ids = runs.slice(i, i + 20).map((r) => r.id);
      const tapes = await db('tapes?select=run_id,data&run_id=in.(' + ids.join(',') + ')') || [];
      const byId = new Map(tapes.map((t) => [t.run_id, t.data]));
      const set = { true: [], false: [] };
      for (const id of ids) {
        n.runs++; const m = markOf(byId.get(id), steerAssistOf);
        if (m === null) { n.unknown++; continue; }
        if (m) n.with++; else n.without++;
        set[m].push(id);
      }
      if (write) for (const v of [true, false]) if (set[v].length) await db('runs?id=in.(' + set[v].join(',') + ')&steer_assist=is.null', { method: 'PATCH', body: { steer_assist: v }, prefer: 'return=minimal' });
    }
  }
  console.log((write ? 'written: ' : 'dry run (nothing written; --write to set them): ') + n.runs + ' runs without the mark - ' + n.with + ' with the LENKHILFE, ' + n.without + ' without, ' + n.unknown + ' with no tape that reads (stay null)');
}

if (require.main === module) main().catch((e) => { console.error('failed: ' + (e && e.message)); process.exit(1); });
module.exports = { readStored, markOf };
