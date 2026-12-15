/**
 * @fileoverview Checks the physics version and the input device of an online
 * run. Runs in Node, no browser, no database:
 *
 *     node tools/net/version-device.check.js    (exit 1 if any test fails)
 *
 * A run ridden on older physics than the server re-rides it with came back
 * "Lauf weicht ab". So the browser says which physics it rides (js/physv.js,
 * AX.PHYSICS, made by tools/physv.js from the very files the server
 * fingerprints), and a run from other physics is turned away as 'version'
 * ("new version, reload") instead of being re-ridden into a drift. The board
 * shows what a run was ridden with: the server reads it off the tape (every
 * step's flags say whether a pad gave the inputs), not from anything the
 * browser claims beside it.
 */
'use strict';
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
// A database made up here: see global.fetch below.
process.env.APEX_SUPABASE_URL = 'http://db.test';
process.env.APEX_SUPABASE_SECRET_KEY = 'sb_test';
const {AX, track, PHYSICS, sha} = require('../../api/_lib.js');
const {verify, deviceOf, versionOk} = require('../../api/_verify.js');
require('../../js/ai.js');
Math.random = AX.RNG(12345);
const H = 1 / 120;

/**
 * Rides the AI up the pass, taped the way the game does.
 * @param {boolean} pad As a pad (analog flags, fractional trigger), else on
 *     the keys.
 * @return {{tr: !Object, packed: !Object, time: number}} The track, the packed
 *     tape and the finish time [s].
 */
function record(pad) {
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
    if (pad) {
      Object.assign(a, {
        analog: true,
        steerAnalog: true,
        leanAssist: false,
        autoHang: false,
        throttle: Math.max(
            0,
            Math.min(1, (a.throttle || 0) * 0.97 + Math.sin(i * 0.37) * 0.013)),
      });
    } else {
      Object.assign(a, {analog: false, steerAnalog: false});
    }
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
const pad = record(true);
const keys = record(false);

const T = {
  'js/physv.js is the physics the server fingerprints (run tools/physv.js after changing it)':
      () => {
        const src =
            fs.readFileSync(path.join(__dirname, '../../js/physv.js'), 'utf8');
        const m = /AX\.PHYSICS = '([0-9a-f]+)'/.exec(src);
        assert(m, 'js/physv.js sets AX.PHYSICS');
        assert.strictEqual(m[1], PHYSICS);
      },
  'the same physics passes, other physics is turned away, no physics given (an older browser) is ridden as before':
      () => {
        assert.strictEqual(versionOk(PHYSICS), true);
        assert.strictEqual(versionOk('0123456789ab'), false);
        assert.strictEqual(versionOk(undefined), true);
        for (const v of [7, '', {}, null]) {
          assert.strictEqual(
              versionOk(v), v === null || v === undefined, JSON.stringify(v));
        }
      },
  'a pad tape and a keys tape both verify (a pad rides the same run on the server)':
      () => {
        for (const r of [pad, keys]) {
          const v = verify(r.tr, 'corsa', r.packed, r.time);
          assert(v.ok && v.snaps === 0, JSON.stringify(v));
        }
      },
  'the device is read off the tape: a pad run says pad, a keys run keys':
      () => {
        assert.strictEqual(deviceOf(pad.packed), 'pad');
        assert.strictEqual(deviceOf(keys.packed), 'keys');
      },
  'one step on the pad makes it a pad run; anything odd in the flags is keys':
      () => {
        const p = JSON.parse(JSON.stringify(keys.packed));
        p.ch[6].push(500, AX.packFlags({analog: true}), 501, AX.packFlags({}));
        assert.strictEqual(deviceOf(p), 'pad');
        for (const bad
                 of [null, {}, {ch: 5}, {ch: [[], [], [], [], [], [], 'x']},
                     {ch: [[], [], [], [], [], [], [0, 'pad']]}]) {
          assert.strictEqual(deviceOf(bad), 'keys', JSON.stringify(bad));
        }
      },
};
// POST /api/run end to end, against a made-up database: what reaches
// apex_submit, and what comes back.
const runApi = require('../../api/run.js');
const PID = '0b5a4c1e-1111-4222-8333-944455556666';
const SECRET = 'a-secret-of-twenty-chars';
let calls = [];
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
      q === 'rpc/apex_rank' ? [{rank: 1, total: 1}] :
                              null;
  return {ok: true, status: 200, text: async () => JSON.stringify(ans)};
};
/**
 * Posts a taped run to the /api/run handler.
 * @param {{tr: !Object, packed: !Object, time: number}} rec A run from
 *     record().
 * @param {string|undefined} physics The physics version the browser claims;
 *     undefined sends none (a browser from before the fingerprint).
 * @return {!Promise<{out: !Object, submit: (!Object|undefined)}>} The
 *     handler's answer and the apex_submit call, if one was made.
 */
async function post(rec, physics) {
  calls = [];
  const res = {
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    end(t) {
      this.out = JSON.parse(t);
    },
  };
  const body = {
    player: {id: PID, secret: SECRET},
    track: 'pass',
    bike: 'corsa',
    time: rec.time,
    tape: rec.packed,
  };
  if (physics !== undefined) body.physics = physics;
  await runApi({method: 'POST', body, headers: {}}, res);
  return {out: res.out, submit: calls.find((c) => c.q === 'rpc/apex_submit')};
}
const A = {
  'a pad run with this physics is kept, as a pad run': async () => {
    const r = await post(pad, PHYSICS);
    assert(r.out.ok && r.out.kept, JSON.stringify(r.out));
    assert.strictEqual(r.submit.body.p_device, 'pad');
    assert.strictEqual(r.submit.body.p_physics, PHYSICS);
  },
  'a keys run is kept as keys': async () => {
    const r = await post(keys, PHYSICS);
    assert(r.out.ok, JSON.stringify(r.out));
    assert.strictEqual(r.submit.body.p_device, 'keys');
  },
  'a run from other physics is turned away as version, before it is ridden or written':
      async () => {
        const r = await post(pad, 'ffffffffffff');
        assert.deepStrictEqual(r.out, {ok: false, reason: 'version'});
        assert(!r.submit);
      },
  'a browser from before the fingerprint (no physics) is ridden as before':
      async () => {
        const r = await post(keys, undefined);
        assert(r.out.ok, JSON.stringify(r.out));
        assert.strictEqual(r.submit.body.p_device, 'keys');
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
