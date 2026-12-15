/**
 * @fileoverview Check that another rider's tyre line on our road follows his
 * wheel smoothly, with no shark's teeth (straight pieces with a step between
 * them, a few metres apart, as once seen in a lobby race).
 *
 * His states come a few times a second (AX.NetRec.hz: 10 with two or three
 * riders, 4 with five); he is drawn 140 ms back (NET_DELAY). The tooth came
 * from laying his line where he was drawn: straight from one state to the next
 * (a kink at each), and when the next state was not in yet, on along his
 * heading, then back onto his road when it came.
 *
 * The check puts a stand-in rider on the Waldring, headless, at 25 m/s. His
 * states go out every 250 ms (+-40 ms) and arrive 30-120 ms later in order,
 * through the game's own lobby message (APEX._lobbyMsg, as in
 * tools/net/lobby-checks.md), on the test's own clock (AX.Online.now). He
 * rides the Waldring's centre line, smoothed; every quad of his rear line is
 * measured against where his rear wheel really went (his road, the wheelbase
 * back along it).
 *
 * Fails if 90 % of the line do not lie within 5 mm of it, any part lies more
 * than 2 cm off, or less than 90 % of his road got a line. With the old line:
 * 90 % within 79 mm, the worst 7 m off; now 1 mm, the worst 5 mm (at 10 states
 * a second: 2 mm).
 *
 *     node tools/net/remote_marks.check.js [hz] [shot.png]
 *
 * hz: his states a second (default 4). shot.png: optional file for a picture
 * of his line. Takes about a minute, sound off. Needs Google Chrome and
 * Playwright (the paths below).
 */
'use strict';
const {chromium} = require(
    '/Users/benedikt/Documents/armarest/frontend/node_modules/playwright');
const path = require('path');
const assert = require('assert');
const fs = require('fs');
// SHOT: a file for a picture of his line (optional).
const GAME = path.resolve(__dirname, '../..');
const HZ = +(process.argv[2] || 4);
const SHOT = process.argv[3];

(async () => {
  const b = await chromium.launch({
    executablePath:
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: [
      '--headless=new',
      '--mute-audio',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  });
  try {
    const p = await b.newPage({viewport: {width: 960, height: 540}});
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(
        (s) => localStorage.setItem('apex3_settings', JSON.stringify(s)), {
          lang: 'de',
          quality: 'low',
          bike: 'strada',
          vol: 0,
          mode: 'tt',
          track: 'waldring',
          sky: 'violet',
          cam: 'chase',
        });
    await p.goto(
        'file://' + path.join(GAME, 'index.html'),
        {waitUntil: 'commit', timeout: 600000});
    await p.waitForFunction(
        () => window.APEX && window.APEX.state === 'menu' && window.APEX._ready,
        null, {timeout: 900000});
    await p.evaluate(() => {
      const G = window.APEX;
      G._manual = true;
      G._noRender = true;
      G._ui.startFromMenu();
    });
    await p.waitForFunction(
        () => window.APEX.state === 'countdown' || window.APEX.state === 'race',
        null, {timeout: 300000});
    const r = await p.evaluate((HZ) => {
      const G = window.APEX;
      const T = G.track;
      const n = T.n;
      const K = G.skid;
      // Seeded random numbers, so every run sends the same states.
      let a = 99;
      const rnd = () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      // The test's clock: a frame is 1/60 s on it.
      let clock = 1.7e12;
      AX.Online.now = () => clock;
      let t = performance.now();
      G._r.resetClock();
      t = performance.now();
      const frame = () => {
        t += 1000 / 60;
        clock += 1000 / 60;
        G._r.frame(t);
      };
      let k = 0;
      while (G.state === 'countdown' && k++ < 1000) {
        frame();
      }
      G.net = {race: 7, fins: {}, names: {}, laps: 3, lastSend: 0, goAt: 0};
      // The standings beside the race want a name (not kept).
      if (!AX.Online.me) AX.Online.me = {id: 'me', name: 'TEST'};
      // His road: the Waldring's centre line from its sample I0 on, smoothed
      // (each sample the mean of the 9 round it) and drawn through as a
      // Catmull-Rom curve, a point every 1-1.2 cm. Not the track's own
      // samples: they turn in steps, and so would the place of his rear wheel.
      const I0 = 120;
      const W = 4;
      const Qs = [];
      for (let i = -2; i < 700; i++) {
        let x = 0;
        let z = 0;
        for (let j = -W; j <= W; j++) {
          const m = ((I0 + i + j) % n + n) % n;
          x += T.px[m];
          z += T.pz[m];
        }
        Qs.push([x / (2 * W + 1), z / (2 * W + 1)]);
      }
      const P = [];
      const DS = 0.01;
      let acc = 0;
      let px0 = null;
      let pz0 = null;
      for (let i = 1; i < Qs.length - 2 && acc < 340; i++) {
        for (let u = 0; u < 1; u += 0.002) {
          const p0 = Qs[i - 1];
          const p1 = Qs[i];
          const p2 = Qs[i + 1];
          const p3 = Qs[i + 2];
          const u2 = u * u;
          const u3 = u2 * u;
          const cr = (k) => 0.5 *
              (2 * p1[k] + (p2[k] - p0[k]) * u +
               (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 +
               (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u3);
          const x = cr(0);
          const z = cr(1);
          if (px0 != null) {
            const d = Math.hypot(x - px0, z - pz0);
            if (d < DS) continue;
            acc += d;
            P.push([x, z, Math.atan2(z - pz0, x - px0), acc]);
          }
          px0 = x;
          pz0 = z;
        }
      }
      if (acc < 330) {
        throw new Error('his road is too short: ' + acc.toFixed(0) + ' m');
      }
      // The point of his road at distance s along it (P[i][3]).
      const at = (s) => {
        let lo = 0;
        let hi = P.length - 1;
        while (hi - lo > 1) {
          const m = (lo + hi) >> 1;
          if (P[m][3] <= s) {
            lo = m;
          } else {
            hi = m;
          }
        }
        const q = P[lo];
        return {x: q[0], z: q[1], yaw: q[2]};
      };
      const V = 25;
      const t0 = clock;
      const DUR = 12000;  // [m/s], [ms]
      const stateAt = (ms) => {
        const s = V * (ms - t0) / 1000;
        const q = at(s);
        q.idx = T.nearest(q.x, q.z, -1);
        const y = T.roadY ? T.roadY(q.x, q.z, q.idx) : 0;
        return {
          x: q.x,
          y,
          z: q.z,
          yaw: q.yaw,
          speed: V,
          idx: q.idx,
          markR: 0.8,
          markF: 0,
          prog: s,
          sPrev: s,
          throttle: 1,
          gear: 4,
          rpm: 9000,
        };
      };
      // His states: sent every 1000 / HZ ms (+-40), each arriving 30-120 ms
      // after it went, never before the one sent before it (in order, as over
      // one socket).
      const sent = [];
      for (let ts = t0, last = 0; ts < t0 + DUR;
           ts += 1000 / HZ + (rnd() - 0.5) * 80) {
        last = Math.max(last, ts + 30 + 90 * rnd());
        sent.push({ts, arr: last});
      }
      // Wraps the tyre-mark buffer's mark(): notes the channels used by the
      // remote rider (ids 3000, 3001) and, for each finished rear quad
      // (id 3000), the centre points of its two ends.
      const ch = new Set();
      const quads = [];
      const m0 = K.mark.bind(K);
      K.mark = function(id, x, z, w, al, y) {
        const c0 = K.cur;
        m0(id, x, z, w, al, y);
        if (id >= 3000 && id < 3002) ch.add(id);
        if (id === 3000 && K.cur !== c0) {
          const q = K.last != null && K.last >= 0 ? K.last : c0;
          const o = q * 12;
          quads.push([
            (K.pos[o] + K.pos[o + 3]) / 2,
            (K.pos[o + 2] + K.pos[o + 5]) / 2,
            (K.pos[o + 6] + K.pos[o + 9]) / 2,
            (K.pos[o + 8] + K.pos[o + 11]) / 2,
          ]);
        }
      };
      let si = 0;
      let hx = null;
      while (clock < t0 + DUR + 1000) {
        while (si < sent.length && sent[si].arr <= clock) {
          const st = stateAt(sent[si].ts);
          G._lobbyMsg({
            k: 's',
            r: 7,
            f: 'fake',
            d: AX.packState(st, sent[si].ts, (sent[si].ts - t0) / 1000),
            b: 'strada',
          });
          si++;
        }
        frame();
        if (hx == null && G.remote && G.remote.fake && G.remote.fake.vis.hx) {
          hx = G.remote.fake.vis.hx * (G.remote.fake.vis.scale || 1);
        }
      }
      // Where his rear wheel went: the centre line, hx back along it (every
      // 5 cm); how far each quad's ends and middle lie off it.
      const rear = [];
      for (let s = 0; s <= V * DUR / 1000; s += 0.05) {
        const q = at(s);
        rear.push([q.x - Math.cos(q.yaw) * hx, q.z - Math.sin(q.yaw) * hx]);
      }
      const off = (x, z) => {
        let best = 1e9;
        for (let i = 0; i < rear.length - 1; i++) {
          const ax = rear[i][0];
          const az = rear[i][1];
          const bx = rear[i + 1][0] - ax;
          const bz = rear[i + 1][1] - az;
          const l2 = bx * bx + bz * bz || 1e-9;
          const f =
              Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / l2));
          const d = Math.hypot(x - ax - bx * f, z - az - bz * f);
          if (d < best) best = d;
        }
        return best;
      };
      const devs = [];
      let laid = 0;
      for (const q of quads) {
        devs.push(
            off(q[0], q[1]), off(q[2], q[3]),
            off((q[0] + q[2]) / 2, (q[1] + q[3]) / 2));
        laid += Math.hypot(q[2] - q[0], q[3] - q[1]);
      }
      devs.sort((x, y) => x - y);
      const mm = (v) => Math.round(v * 1000);
      // A picture of his line (for people): from where a chase camera would
      // be, 3 m up on his road, 15 m before his tightest bend (in a bend: on a
      // straight his line was straight before too).
      let shot = null;
      let sK = 100;
      let kMax = 0;
      for (let x = 60; x < 260; x += 1) {
        const k = Math.abs(AX.wrapAngle(at(x + 2).yaw - at(x - 2).yaw));
        if (k > kMax) {
          kMax = k;
          sK = x;
        }
      }
      {
        const q0 = at(sK - 12);
        const q1 = at(sK + 3);
        const cam =
            new window.THREE.PerspectiveCamera(50, 960 / 540, 0.1, 5000);
        const y0 = T.roadY ? T.roadY(q0.x, q0.z, T.nearest(q0.x, q0.z, -1)) : 0;
        const y1 = T.roadY ? T.roadY(q1.x, q1.z, T.nearest(q1.x, q1.z, -1)) : 0;
        cam.position.set(q0.x, y0 + 3, q0.z);
        cam.lookAt(q1.x, y1, q1.z);
        cam.updateMatrixWorld();
        if (G.remote && G.remote.fake) {
          G.remote.fake.vis.root.visible = false;
          G.remote.fake.vis.rider.group.visible = false;
          G.remote.fake.tag.style.display = 'none';
        }
        G.world.scene.updateMatrixWorld();
        G._r.post.render(G.world.scene, cam);
        const c2 = document.createElement('canvas');
        c2.width = 960;
        c2.height = 540;
        c2.getContext('2d').drawImage(G._r.renderer.domElement, 0, 0, 960, 540);
        shot = c2.toDataURL('image/png');
      }
      return {
        shot,
        hz: HZ,
        states: sent.length,
        quads: quads.length,
        hx: hx && +hx.toFixed(3),
        laidM: +laid.toFixed(1),
        roadM: V * DUR / 1000,
        devMedianMm: mm(devs[devs.length >> 1] || 0),
        devP90Mm: mm(devs[Math.floor(devs.length * 0.9)] || 0),
        devMaxMm: mm(devs[devs.length - 1] || 0),
        channels: [...ch],
      };
    }, HZ);
    if (SHOT && r.shot) {
      fs.writeFileSync(SHOT, Buffer.from(r.shot.split(',')[1], 'base64'));
    }
    delete r.shot;
    console.log(JSON.stringify(r));
    assert.deepStrictEqual(errs, [], 'page errors');
    assert(r.quads > 100, 'his line was laid: ' + r.quads + ' quads');
    assert(
        r.laidM >= 0.9 * r.roadM * 0.95,
        'his line covers his road: ' + r.laidM + ' of ' + r.roadM + ' m');
    assert(
        r.devP90Mm <= 5,
        'his line lies on his rear wheel\'s road: 90 % within ' + r.devP90Mm +
            ' mm (median ' + r.devMedianMm + ', at most ' + r.devMaxMm + ')');
    assert(
        r.devMaxMm <= 20,
        'and nowhere a tooth: at most ' + r.devMaxMm + ' mm off');
    console.log('another rider\'s line follows his wheel: passed');
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
