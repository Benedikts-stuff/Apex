/**
 * @fileoverview Online check: the LENKHILFE (steer assist) mark on the board.
 *
 * Runs in Node, no browser, no database; exits with 1 if any test fails:
 *
 *     node tools/net/steer-assist.check.js
 *
 * The steer assist helps (tools/phys/padassist.check.js), so the board marks a
 * run ridden with it. The server reads that off the verified tape
 * (api/_verify.js steerAssistOf), strictly: one step with the leanAssist flag
 * (AX.packFlags 4) makes it a run with it, as the pause menu can switch it
 * along the way. Nothing the browser claims beside the tape counts. Checked
 * here: a tape with it, one without, one with it for a single step; what
 * reaches apex_submit (p_steer_assist); what api/board.js hands the game; and
 * the backfill for the stored tapes (tools/net/backfill-steer-assist.js).
 */
'use strict';
const assert = require('node:assert');
const zlib = require('zlib');
// A database made up here (see the fetch stand-in below).
process.env.APEX_SUPABASE_URL = 'http://db.test';
process.env.APEX_SUPABASE_SECRET_KEY = 'sb_test';
const {AX, track, PHYSICS, sha} = require('../../api/_lib.js');
const {verify, deviceOf, steerAssistOf} = require('../../api/_verify.js');
const {markOf} = require('./backfill-steer-assist.js');
require('../../js/ai.js');
Math.random = AX.RNG(12345);
const H = 1 / 120;

// The AI up the pass on the pad, taped the way the game does; la(i): the
// LENKHILFE flag in step i.
function record(la) {
  const tr = track('pass');
  const t = tr.t;
  const b = new AX.Bike(
      AX.BIKES.corsa, t, {assist: AX.makeAssist('pro'), isPlayer: true});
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
  for (let i = 0; i < 120 * 300 && time == null; i++) {
    const a = ai.update(H, [b], i * H);
    Object.assign(
        a,
        {analog: true, steerAnalog: true, leanAssist: la(i), autoHang: la(i)});
    AX.quantInput(a, q);
    b.step(H, q);
    inp.push(q.steer, q.throttle, q.brake, q.rearBrake, q.bodyX, q.bodyY);
    fl.push(AX.packFlags(q));
    if (i % 4 === 0) {
      for (const k of AX.TAPE_ST) {
        st.push(b[k] || 0);
      }
    }
    if (b.sPrev >= t.finishS) {
      const over = b.sPrev - t.finishS;
      time = b.time - (b.speed > 1 ? over / b.speed : 0);
    }
  }
  assert(time != null, 'the AI did not finish');
  return {
    tr,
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
  };
}
const withLH = record(() => true);
const without = record(() => false);
const once = record((i) => i === 900);
const zip = (o) => 'gz:' + zlib.gzipSync(JSON.stringify(o)).toString('base64');

let bad = 0;
const T = {
  'all three tapes verify (the flag is ridden again as it was)': () => {
    for (const r of [withLH, without, once]) {
      const v = verify(r.tr, 'corsa', r.packed, r.time);
      assert(v.ok && v.snaps === 0, JSON.stringify(v));
    }
  },
  'with the LENKHILFE all along: with it': () =>
      assert.strictEqual(steerAssistOf(withLH.packed), true),
  'without it: without': () =>
      assert.strictEqual(steerAssistOf(without.packed), false),
  'with it for a single step (switched in the pause menu and back): with it':
      () => {
        assert.strictEqual(
            once.packed.ch[6].filter((v, i) => i % 2 === 1 && (v & 4)).length,
            1, 'one change to it on the tape');
        assert.strictEqual(steerAssistOf(once.packed), true);
      },
  'the device is read apart from it (all three are pad runs)': () => {
    for (const r of [withLH, without, once]) {
      assert.strictEqual(deviceOf(r.packed), 'pad');
    }
  },
  'only bit 4 counts; anything odd is without': () => {
    const p = JSON.parse(JSON.stringify(without.packed));
    p.ch[6] = [
      0,
      AX.packFlags(
          {analog: true, steerAnalog: true, autoHang: true, wheelie: true}),
    ];
    assert.strictEqual(steerAssistOf(p), false);
    p.ch[6] = [0, 0, 500, AX.packFlags({leanAssist: true}), 501, 0];
    assert.strictEqual(steerAssistOf(p), true);
    for (const x
             of [null, {}, {ch: 5}, {ch: [[], [], [], [], [], [], 'x']},
                 {ch: [[], [], [], [], [], [], [0, '4']]},
                 {ch: [[], [], [], [], [], [], [4, 0]]}]) {
      assert.strictEqual(steerAssistOf(x), false, JSON.stringify(x));
    }
  },
  'backfill: a stored tape (gzip or plain JSON) gives the same mark; none or a broken one stays null':
      () => {
        for (const r of [withLH, without, once]) {
          assert.strictEqual(
              markOf(zip(r.packed), steerAssistOf), steerAssistOf(r.packed));
          assert.strictEqual(
              markOf(JSON.stringify(r.packed), steerAssistOf),
              steerAssistOf(r.packed));
        }
        for (const d
                 of [undefined, null, '', 'gz:nonsense', '{"n":3}',
                     JSON.stringify({ch: [[], [], [], [], [], [], []]})]) {
          assert.strictEqual(markOf(d, steerAssistOf), null, String(d));
        }
      },
};
for (const [n, f] of Object.entries(T)) {
  try {
    f();
    console.log('ok   ' + n);
  } catch (e) {
    bad++;
    console.log('FAIL ' + n + ': ' + e.message);
  }
}

// POST /api/run and GET /api/board end to end, against a made-up database.
const runApi = require('../../api/run.js');
const boardApi = require('../../api/board.js');
const PID = '0b5a4c1e-1111-4222-8333-944455556666';
const SECRET = 'a-secret-of-twenty-chars';
let calls = [];
let boardRows = [];
global.fetch = async (url, o) => {
  const q = String(url).replace('http://db.test/rest/v1/', '');
  const body = o && o.body ? JSON.parse(o.body) : null;
  calls.push({q, body});
  const ans = q.startsWith('players?') ?
      [{id: PID, name: 'Kollege', secret_hash: sha(SECRET)}] :
      q === 'rpc/apex_hit' ?
      true :
      q === 'rpc/apex_submit' ?
      [{o_run_id: 7, o_improved: true, o_best_ms: body.p_time_ms}] :
      q === 'rpc/apex_rank'  ? [{rank: 1, total: 1}] :
      q === 'rpc/apex_board' ? boardRows :
                               null;
  return {ok: true, status: 200, text: async () => JSON.stringify(ans)};
};
const resOf = () => ({
  headers: {},
  setHeader(k, v) {
    this.headers[k] = v;
  },
  end(t) {
    this.out = JSON.parse(t);
  },
});
// Posts a recorded run to api/run.js; returns its answer and the apex_submit
// call it made.
async function post(rec, extra) {
  calls = [];
  const res = resOf();
  await runApi(
      {
        method: 'POST',
        body: Object.assign(
            {
              player: {id: PID, secret: SECRET},
              track: 'pass',
              bike: 'corsa',
              time: rec.time,
              tape: rec.packed,
              physics: PHYSICS,
            },
            extra),
        headers: {},
      },
      res);
  return {out: res.out, submit: calls.find((c) => c.q === 'rpc/apex_submit')};
}
const row = (id, sa) => ({
  rank: id,
  run_id: id,
  player_id: PID,
  name: 'R' + id,
  bike: 'corsa',
  level: 'pro',
  elec: null,
  time_ms: 60000 + id,
  created_at: '2026-12-03',
  weather: 'dry',
  device: 'pad',
  ...(sa === undefined ? {} : {steer_assist: sa}),
});
const A = {
  'a run with the LENKHILFE reaches apex_submit as with it': async () => {
    const r = await post(withLH);
    assert(r.out.ok && r.out.kept, JSON.stringify(r.out));
    assert.strictEqual(r.submit.body.p_steer_assist, true);
    assert.strictEqual(r.submit.body.p_device, 'pad');
  },
  'one without, as without': async () => {
    const r = await post(without);
    assert(r.out.ok, JSON.stringify(r.out));
    assert.strictEqual(r.submit.body.p_steer_assist, false);
  },
  'one with it for a single step, as with it': async () => {
    const r = await post(once);
    assert(r.out.ok, JSON.stringify(r.out));
    assert.strictEqual(r.submit.body.p_steer_assist, true);
  },
  'what the browser says beside the tape does not count': async () => {
    const r = await post(
        withLH, {steerAssist: false, p_steer_assist: false, kbAssist: 'off'});
    assert.strictEqual(r.submit.body.p_steer_assist, true);
  },
  'the board hands the game true, false, or null (not known, also from a database before the SQL)':
      async () => {
        boardRows = [row(1, true), row(2, false), row(3, null), row(4)];
        const res = resOf();
        await boardApi(
            {method: 'GET', query: {track: 'pass', bike: 'all'}, headers: {}},
            res);
        assert.deepStrictEqual(
            res.out.rows.map((r) => r.steerAssist), [true, false, null, null]);
      },
};
(async () => {
  for (const [n, f] of Object.entries(A)) {
    try {
      await f();
      console.log('ok   ' + n);
    } catch (e) {
      bad++;
      console.log('FAIL ' + n + ': ' + e.message);
    }
  }
  console.log(bad ? bad + ' failed' : 'all passed');
  process.exit(bad ? 1 : 0);
})();
