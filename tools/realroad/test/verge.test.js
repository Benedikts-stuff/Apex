/**
 * @fileoverview Tests riding a real road's verge, and the offroad crash past
 * it, on Kesselberg and Oberjoch.
 *
 * Usage:
 *     node tools/realroad/test/verge.test.js
 */
'use strict';
const assert = require('assert');
const path = require('path');
const ROOT = path.resolve(__dirname, '../../..');
const L = require(path.join(ROOT, 'tools/phys/lib.js'));
require(path.join(ROOT, 'tracks/kesselberg.road.js'));
require(path.join(ROOT, 'tracks/oberjoch.road.js'));
const AX = L.AX;
const H = L.H;
const SURF = AX.SURF;
// The track under test (set per id below).
let t;
// Where each road has a wide enough meadow verge to ride, for (a):
// [width beyond the asphalt [m], samples, radius [m]]. (b) needs a verge a
// bike can cross.
const RIDE = {
  kesselberg: {a: [4, 60, 600]},
  oberjoch: {a: [4, 25, 300]},
};
const BASE = Object.assign({}, L.BASE);

function run(id) {
  // A stretch of n samples from i on one side where every sample has the
  // edge type, the side's barrier / verge end at least `wide` out and the
  // centre line nearly straight, radius above R (so a bike going straight
  // keeps about its angle to the road).
  function stretch(type, wide, n, from, R) {
    for (let i = from || 200; i < t.n - n - 200; i++) {
      for (let s = 0; s < 2; s++) {
        let ok = true;
        for (let j = i; j < i + n && ok; j++) {
          ok = t.barType[s][j] === type && t.bar[s][j] >= wide &&
              Math.abs(t.k[j]) < 1 / (R || 600);
        }
        if (ok) return {i, s, sg: s ? 1 : -1};
      }
    }
    throw new Error('no stretch of type ' + type);
  }
  // A bike at sample i, d metres out, heading `ang` radians off the road's
  // direction towards side sg, rolling at v [m/s].
  function bikeAt(i, d, ang, v, sg) {
    const b = new AX.Bike(
        AX.BIKES.strada, t, {assist: AX.ASSISTS.sport, isPlayer: true});
    const yaw = t.yaw[i] + sg * ang;
    b.reset(t.px[i] + t.nx[i] * d, t.pz[i] + t.nz[i] * d, yaw, i);
    b.vx = Math.cos(yaw) * v;
    b.vz = Math.sin(yaw) * v;
    b.speed = b.vf = v;
    b.gear = 0;
    const g = b.spec.gears;
    while (b.gear < g.length - 1 && v > g[b.gear] * 0.8) {
      b.gear++;
    }
    return b;
  }
  const roll = (b, T, each) => {
    for (let n = 0; n < Math.round(T / H); n++) {
      b.step(H, BASE);
      if (each && each(b) === false) break;
    }
  };

  // roadY off the asphalt: the ground on that side (the strip), from the
  // sample the point belongs to.
  {
    let differ = 0;
    for (let q = 0; q < 40; q++) {
      const i = 100 + Math.round((t.n - 300) * q / 39);
      for (const d
               of [-(t.hw + 3), t.hw + 3, -(t.hw + 0.7), t.hw + 0.7,
                   -(t.hw + 9), t.hw + 9]) {
        const x = t.px[i] + t.nx[i] * d;
        const z = t.pz[i] + t.nz[i] * d;
        const j = t.nearest(x, z, i);
        assert.ok(
            Math.abs(t.roadY(x, z, i) - t.groundAt(j, t.lateral(j, x, z))) <
                0.03,
            'roadY off the road at ' + i + ' ' + d);
      }
      if (Math.abs(t.groundAt(i, t.hw + 3) - t.groundAt(i, -(t.hw + 3))) >
          0.5) {
        differ++;
      }
    }
    assert.ok(
        differ > 5, 'the two sides should differ somewhere (' + differ + ')');
    // On the asphalt nothing changes: the road's own height between the two
    // cross-sections.
    for (const i of [300, Math.round(t.n * 0.16), Math.round(t.n * 0.36)]) {
      const x = t.px[i] + t.nx[i] * (t.hw - 0.2);
      const z = t.pz[i] + t.nz[i] * (t.hw - 0.2);
      assert.ok(Math.abs(t.roadY(x, z, i) - t.py[i]) < 0.05);
    }
  }

  // (a) verge_rides: drifting gently off the asphalt onto a wide type-6
  // verge, the bike rides on, on grass, and slows quicker than on the road.
  {
    const {i, s, sg} =
        stretch(6, t.hw + RIDE[id].a[0], RIDE[id].a[1], 0, RIDE[id].a[2]);
    const b = bikeAt(i, sg * (t.hw - 0.3), 2.5 / 57.3, 15, sg);
    let onVerge = 0;
    let grass = 0;
    let worstY = 0;
    roll(b, 2.2, (bk) => {
      assert.ok(
          !bk.crashed,
          'crashed on the verge (' + bk.crashType + ') at d ' +
              bk.d.toFixed(2));
      if (Math.abs(bk.d) > t.hw + 0.05) {
        onVerge += H;
        if (bk.surf === SURF.GRASS) grass++;
        assert.ok(Math.abs(bk.d) < t.verge[s][bk.idx]);
        worstY = Math.max(worstY, Math.abs(bk.y - t.roadY(bk.x, bk.z, bk.idx)));
      }
    });
    assert.ok(onVerge >= 1, 'only ' + onVerge.toFixed(2) + ' s on the verge');
    assert.ok(grass / (onVerge / H) > 0.99, 'not on grass');
    assert.ok(worstY < 0.03, 'bike height off the verge ground by ' + worstY);
    assert.ok(
        Math.abs(b.y - t.groundAt(b.idx, b.d)) < 0.1,
        'y ' + b.y + ' vs ground ' + t.groundAt(b.idx, b.d));
    // The same roll on the asphalt.
    const r = bikeAt(i, 0, 0, 15, sg);
    roll(r, 2.2);
    assert.ok(!r.crashed);
    assert.ok(
        15 - b.speed > (15 - r.speed) + 0.5,
        'verge ' + b.speed.toFixed(2) + ' vs road ' + r.speed.toFixed(2));
  }

  // (b) past_verge_crashes: straight out across the verge -> an offroad
  // crash at its end, the bike not thrown back.
  const out = stretch(6, t.hw + 2, 30, 600);
  {
    const {i, s, sg} = out;
    const b = bikeAt(i, sg * (t.hw + 0.3), 20 / 57.3, 15, sg);
    let atCrash = null;
    roll(b, 2, (bk) => {
      if (bk.crashed) {
        atCrash = {
          d: Math.abs(bk.d),
          end: t.verge[s][bk.idx],
          vn: (bk.vx * t.nx[bk.idx] + bk.vz * t.nz[bk.idx]) * sg,
        };
        return false;
      }
      assert.ok(
          Math.abs(bk.d) <= t.verge[s][bk.idx] + 1,
          'past the verge end without a crash');
    });
    assert.ok(atCrash, 'no crash');
    assert.strictEqual(b.crashType, 'offroad');
    assert.ok(
        atCrash.d < atCrash.end + 1,
        'crashed at ' + atCrash.d + ', verge end ' + atCrash.end);
    assert.ok(atCrash.vn > 0, 'thrown back off the verge end');

    // (d) respawn_on_road: the bike comes back by itself, on the asphalt,
    // upright.
    let back = false;
    roll(b, 6, (bk) => {
      if (!bk.crashed) {
        back = true;
        return false;
      }
    });
    assert.ok(back, 'no respawn');
    assert.ok(
        Math.abs(t.lateral(b.idx, b.x, b.z)) < t.hw - 0.5,
        'respawned at d ' + t.lateral(b.idx, b.x, b.z));
    assert.ok(
        Math.abs(b.lean) < 1e-6 && Math.abs(b.pitch) < 1e-6, 'not upright');
    roll(b, 1);
    assert.ok(
        !b.crashed, 'crashed again after the respawn (' + b.crashType + ')');
    assert.ok(
        Math.abs(b.d) < t.hw &&
        Math.abs(b.y - t.roadY(b.x, b.z, b.idx)) < 0.03);
  }
  // The respawn the game calls itself (js/game.js playerRespawn ->
  // Bike.respawn) from out on the verge.
  {
    const {i, sg} = stretch(6, t.hw + 6, 10);
    const b = bikeAt(i, sg * (t.hw + 5), 0, 5, sg);
    b.lean = 0.3;
    b.respawn();
    assert.ok(
        Math.abs(t.lateral(b.idx, b.x, b.z)) < t.hw - 0.5 && b.lean === 0);
  }

  // (c) rail_still_bounces: a 3 m/s side contact with a guard rail does not
  // crash, the rail keeps the bike in.
  {
    // Radius 150: the rails stand in bends.
    const {i, s, sg} = stretch(0, t.hw + 0.5, 40, 200, 150);
    const v = 12;
    const b = bikeAt(i, sg * (t.bar[s][i] - 1.2), Math.asin(3 / v), v, sg);
    let hit = 0;
    roll(b, 1.5, (bk) => {
      if (bk.fx.wallHit > 0) hit++;
      assert.ok(Math.abs(bk.d) <= t.bar[s][bk.idx] + 0.05, 'through the rail');
    });
    assert.ok(hit > 0, 'never touched the rail');
    assert.ok(!b.crashed, 'crashed at the rail (' + b.crashType + ')');
  }

  // A bank (type 4) still stops a bike like a wall: a hard hit crashes
  // ('wall'), not 'offroad'.
  {
    const {i, s, sg} = stretch(4, t.hw + 0.5, 30, 200, 150);
    const b = bikeAt(i, sg * (t.bar[s][i] - 1.2), 40 / 57.3, 15, sg);
    roll(b, 1.5, (bk) => (bk.crashed ? false : undefined));
    assert.ok(b.crashed && b.crashType === 'wall', 'bank: ' + b.crashType);
  }
}
for (const id of ['kesselberg', 'oberjoch']) {
  t = L.track(id);
  run(id);
  console.log('verge.test.js ' + id + ' ok');
}
console.log('verge.test.js ok');
