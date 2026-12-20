/**
 * @fileoverview TERRA 1250 in the game: loads without errors, rides a lap
 * and a hill climb cleanly, and its parts sit where they belong.
 *
 * The AI rides it a lap of a circuit (Waldring) and up Kesselberg without a
 * crash or a broken number (NaN). It also checks that:
 * - no chain is drawn (shaft drive);
 * - the Telelever's A-arm follows its ball joint as the fork works (its end
 *   within 1.2 cm of it, inside the sliders' bridge);
 * - the rider sits on the seat (his hips where SPRUNG.terra.fit puts them);
 * - the wheels stand on the road (upright, both on the ground: the tyre's
 *   bottom within 4 cm of the road's height).
 *
 * Runs the real game in headless Chrome (tools/ui/lib.mjs: sound off, vol 0
 * before the page loads, --mute-audio).
 *
 *     node tools/terra_ingame.check.js [track ...]
 *
 * Default tracks: waldring kesselberg.
 */
'use strict';
const assert = require('assert');
const TRACKS = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs in the page once per probed frame and gathers into window.__tr: NaN,
// crashed frames, both wheels' height over the road (upright, not in the air)
// and the rider's hips.
const PROBE =
    `(() => {      // the probe of one drawn frame: NaN, both wheels on the road (upright, not in the air), the rider's hips
  const G = APEX, p = G.player, v = G.vis[0], T = THREE, R = window.__tr || (window.__tr = { frames: 0, nan: 0, crash: 0, wheel: [], hip: [], lap: 0 });
  R.frames++; if (![p.x, p.y, p.z, p.speed, p.lean, p.yaw].every(Number.isFinite)) R.nan++; if (p.crashed) R.crash++;
  if (!p.crashed && Math.abs(p.lean) < 0.08 && !p.airF && !p.airR && p.speed > 2) {
    for (const [w, r] of [[v.wheelF, v.Rf], [v.wheelR, v.Rr]]) {
      const c = w.getWorldPosition(new T.Vector3()), g = AX.Models.standY(p.track, p.idx, c.x, c.z);
      R.wheel.push(+(c.y - r * v.scale * Math.cos(p.lean) - g).toFixed(4));
    }
  }
  if (!p.crashed) { const h = v.rider.torso.position; R.hip.push([+h.x.toFixed(3), +h.y.toFixed(3)]); }
  R.lap = p.lap; return R.frames; })()`;

// Rides the TERRA on one track in its own page; returns the grid, the A-arm
// sweep, the end state, the probe results and the page errors.
async function run(lib, port, track) {
  const page = await lib.openGame(port, {
    host: '127.0.0.1',
    settings: {
      lang: 'de',
      quality: 'low',
      bike: 'terra',
      cam: 'chase',
      mode: 'tt',
      track,
      // js/game.js moves a stored pass without a best once: not here
      trackMoved: 1,
      sky: 'violet',
      assist: 'sport',
    },
  });
  const ev = page.ev;
  try {
    await page.waitFor(
        'window.APEX && APEX._ready && APEX.state === "menu"', 600000);
    const set = JSON.parse(await ev(
        'JSON.stringify({ vol: APEX._settings.vol, track: APEX._settings.track, bike: APEX._settings.bike })'));
    if (set.vol !== 0 || set.track !== track || set.bike !== 'terra') {
      throw new Error('settings not taken: ' + JSON.stringify(set));
    }
    await ev(
        '(() => { const G = APEX; G._manual = true; G._noRender = true; G._ui.startFromMenu(); })()');
    for (let k = 0; k < 1200; k++) {
      await sleep(500);
      if (await ev('APEX.state === "countdown" || APEX.state === "race"')) {
        break;
      }
    }
    // What stands on the grid: the bike, no chain, the A-arm, the rider's hips
    // over the seat.
    const grid = JSON.parse(await ev(
        `JSON.stringify((() => { const G = APEX, v = G.vis[0], S = v.susp; let inst = 0; v.root.traverse((o) => { if (o.isInstancedMesh) inst++; });
      return { id: G.player.spec.id, inOrder: AX.BIKE_ORDER.includes('terra'), track: G.track.id, chain: S ? S.chain : 'no susp', instanced: inst, tele: !!(S && S.tele), exits: v.exhaustCount, hoses: S ? S.hoses.length : -1 }; })())`));
    // The A-arm against the fork: the arm's own length (pivot to ball at
    // rest) and its tip's distance from the ball with the fork pushed in by
    // 0 .. 10 cm.
    const arm = JSON.parse(await ev(
        `JSON.stringify((() => { const G = APEX, v = G.vis[0], S = v.susp, T = THREE, out = []; if (!S || !S.tele) return out;
      const t = S.tele, d0 = S.forkG.position.y; S.forkG.position.y = 0; v.root.updateMatrixWorld(true);
      const b0 = t.ball.getWorldPosition(new T.Vector3()); v.susG.worldToLocal(b0); const len = Math.hypot(b0.x - t.P.x, b0.y - t.P.y);      // (the arm as modelled: pivot to ball, the fork at rest)
      for (const d of [0, 0.03, 0.06, 0.1]) {
        S.forkG.position.y = d; S.forkG.updateMatrixWorld(true); const b = t.ball.getWorldPosition(new T.Vector3()); v.susG.worldToLocal(b);
        t.g.rotation.z = Math.atan2(b.y - t.P.y, b.x - t.P.x) - t.a0;      // (as syncBike turns it)
        const tip = new T.Vector3(Math.cos(t.a0 + t.g.rotation.z) * len, Math.sin(t.a0 + t.g.rotation.z) * len, 0).add(t.P);
        out.push({ d, turn: +t.g.rotation.z.toFixed(4), off: +Math.hypot(tip.x - b.x, tip.y - b.y).toFixed(4), stretch: +(Math.hypot(b.x - t.P.x, b.y - t.P.y) - len).toFixed(4) });
      }
      S.forkG.position.y = d0; return out; })())`));
    await ev(
        '(() => { const G = APEX; G.ai[0] = new AX.AIRider(G.player, G.track, 0.97, 5); G.ai[0].react = 0; G.player.assist = AX.ASSISTS.ai; G.lightsT = G.goT - 0.02; window.__tr = null; })()');
    let st = null;
    for (let k = 0; k < 900; k++) {
      st = JSON.parse(await ev(
          `JSON.stringify((() => { const G = APEX; for (let q = 0; q < 60; q++) { window.__tf = (window.__tf || performance.now()) + 16.7; G._r.frame(window.__tf); if (q % 3 === 0) ${
              PROBE}; } return { lap: G.player.lap, st: G.state, fin: !!G.player.finished, t: G.raceTime }; })())`));
      if (st.lap > 1 || st.fin || (st.st !== 'race' && st.st !== 'countdown')) {
        break;
      }
    }
    const R = JSON.parse(await ev('JSON.stringify(window.__tr)'));
    return {track, grid, arm, end: st, R, errs: page.errors()};
  } finally {
    await page.close();
  }
}

(async () => {
  const lib = await import('./ui/lib.mjs');
  const srv = await lib.startServer();
  let bad = 0;
  try {
    const out = await Promise.all(
        (TRACKS.length ? TRACKS : ['waldring', 'kesselberg'])
            .map(
                (t) => run(lib, srv.port, t)
                           .catch((e) => ({track: t, err: e.message}))));
    for (const r of out) {
      if (r.err) {
        bad++;
        console.log('FAIL ' + r.track + ': ' + r.err);
        continue;
      }
      const w = r.R.wheel;
      const hips = r.R.hip;
      const mean = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
      const wMax = w.length ? Math.max(...w.map(Math.abs)) : null;
      const hx = mean(hips.map((h) => h[0]));
      const hy = mean(hips.map((h) => h[1]));
      const sum = {
        track: r.track,
        grid: r.grid,
        arm: r.arm,
        end: r.end,
        frames: r.R.frames,
        nan: r.R.nan,
        crashFrames: r.R.crash,
        wheelSamples: w.length,
        wheelMean: +mean(w).toFixed(4),
        wheelMaxOff: wMax,
        hipMean: [+hx.toFixed(3), +hy.toFixed(3)],
        errs: r.errs,
      };
      console.log(JSON.stringify(sum));
      const why = [];
      // serve.py has no /api: the online config's 404 is expected here.
      const errs = r.errs.filter((e) => !/\/api\/config/.test(e));
      if (errs.length) why.push('page errors: ' + errs.slice(0, 3).join(' | '));
      if (r.grid.id !== 'terra' || !r.grid.inOrder) {
        why.push('not the TERRA / not in AX.BIKE_ORDER');
      }
      if (r.grid.chain !== null || r.grid.instanced) {
        why.push('a chain is drawn');
      }
      if (!r.grid.tele) why.push('no A-arm');
      // 1.2 cm: the arm follows the joint's angle, but the joint comes up to
      // 1.1 cm nearer the pivot mid-travel (inside the sliders' bridge).
      if (r.arm.some((a) => a.off > 0.012)) {
        why.push('the A-arm leaves its ball joint: ' + JSON.stringify(r.arm));
      }
      if (r.R.nan) why.push(r.R.nan + ' frames with a broken number');
      if (r.R.crash) why.push('crashed (' + r.R.crash + ' frames)');
      if (!(r.end.lap > 1 || r.end.fin || r.end.st === 'finish' ||
            r.end.st === 'results')) {
        why.push('did not finish: ' + JSON.stringify(r.end));
      }
      if (!w.length || wMax > 0.04) {
        why.push('wheels off the road: max ' + wMax);
      }
      if (Math.abs(hx - -0.27) > 0.06 || Math.abs(hy - 0.955) > 0.06) {
        why.push(
            'the rider is not on the seat: hips at ' + hx.toFixed(3) + ', ' +
            hy.toFixed(3));
      }
      if (why.length) bad++;
      console.log(
          (why.length ? 'FAIL ' : 'ok   ') + r.track +
          (why.length ? ': ' + why.join('; ') : ''));
    }
  } finally {
    srv.stop();
  }
  console.log(
      bad ? 'terra in-game: ' + bad + ' FAILED' :
            'terra in-game checks passed');
  process.exit(bad ? 1 : 0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
