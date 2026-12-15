/**
 * @fileoverview APEX: the helmet camera in a wheelie keeps the rider's head
 * where it is (the head stays about where it is when riding level; the camera
 * must not wander up near the tipping point).
 *
 * The real game in headless Chrome (sound off), the DUETTO on Waldring, the AI
 * riding; the bike is drawn at a fixed pitch for each sample (0 .. 100 deg),
 * the camera given time to settle. Checks:
 *   - the eye climbs no more than 12 cm over its height with the bike level
 *   - past the tipping point it goes back and down with the bike, not up
 *   - the view turns up no more than 9 deg from where it looks with the bike
 *     level (not a share of the pitch: that gave 25 deg at 85)
 *   - hanging off (the body keys) still moves the eye out to the side,
 *     wheelie or not: looking past the tank is the player's own
 *
 *     node tools/ui/wheelie_cam.check.mjs   (exit 1 if a check fails)
 */
import {startServer, openGame} from './lib.mjs';

let fails = 0;
const ok = (c, msg) => {
  console.log((c ? 'ok   ' : 'FAIL ') + msg);
  if (!c) fails++;
};
const srv = await startServer();
const page = await openGame(srv.port, {
  host: '127.0.0.1',
  settings: {
    lang: 'de',
    quality: 'low',
    bike: 'duetto',
    cam: 'pov',
    mode: 'tt',
    track: 'waldring',
    sky: 'violet',
    assist: 'sport',
  },
});
const ev = page.ev;
try {
  await page.waitFor(
      'window.APEX && APEX._ready && APEX.state === "menu"', 600000);
  await ev(
      '(() => { const G = APEX; G._manual = true; G._noRender = true; G._ui.startFromMenu(); })()');
  await page.waitFor(
      'APEX.state === "countdown" || APEX.state === "race"', 600000);
  // An AI rides the player's bike; syncBike is wrapped so that the drawn
  // bike takes the pitch and hang-off set by at() (window.__pitch, __hang).
  await ev(
      `(() => { const G = APEX; G.ai[0] = new AX.AIRider(G.player, G.track, 0.97, 5); G.ai[0].react = 0; G.player.assist = AX.ASSISTS.ai; G.lightsT = G.goT - 0.02;
    const o = AX.Models.syncBike; AX.Models.syncBike = (vis, p, dt, t) => { if (vis === G.vis[0] && window.__pitch != null) { p.pitch = window.__pitch; p.lean = 0; p.hang = window.__hang; } return o(vis, p, dt, t); }; })()`);
  // Draws the bike at `deg` of pitch and `hang` (-1 .. 1), runs 90 frames to
  // let the camera settle, and returns the eye relative to the bike [m]:
  // back, y (up), out (sideways), and the view's up angle [deg].
  const at = (deg, hang) => ev(`(() => { const G = APEX; window.__pitch = ${
      deg} * Math.PI / 180; window.__hang = ${hang};
    for (let q = 0; q < 90; q++) { window.__tf = (window.__tf || performance.now()) + 16.7; G._r.frame(window.__tf); }
    const c = G._camera, v = G.vis[0], f = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion), side = new THREE.Vector3(-Math.sin(G.player.yaw), 0, Math.cos(G.player.yaw));
    const fw = new THREE.Vector3(Math.cos(G.player.yaw), 0, Math.sin(G.player.yaw));
    return { back: -c.position.clone().sub(v.root.position).dot(fw), y: c.position.y - v.root.position.y, up: Math.asin(f.y) * 180 / Math.PI, out: c.position.clone().sub(v.root.position).dot(side), cam: G._settings.cam }; })()`);
  // The first call only settles the camera.
  await at(0, 0);
  const base = await at(0, 0);
  console.log(
      'level: eye ' + base.y.toFixed(3) + ' m over the bike, view ' +
      base.up.toFixed(1) + ' deg');
  ok(base.cam === 'pov', 'the helmet camera is on');
  const seen = {};
  for (const d of [30, 60, 75, 85, 95, 100]) {
    const r = seen[d] = await at(d, 0);
    console.log(
        d + ' deg: eye ' + (r.y - base.y >= 0 ? '+' : '') +
        (r.y - base.y).toFixed(3) + ' m, ' + (r.back - base.back).toFixed(2) +
        ' m back, view +' + (r.up - base.up).toFixed(1) + ' deg');
    ok(r.y - base.y < 0.12, d + ' deg of wheelie: the eye does not climb');
    // The cap is 6 deg; the road's slope under the AI adds a little.
    ok(r.up - base.up < 9, d + ' deg of wheelie: the view does not swing up');
  }
  ok(seen[100].y < seen[85].y - 0.1 && seen[85].y < seen[75].y &&
         seen[100].back > seen[75].back + 0.2,
     'past the tipping point the eye goes back and down with the bike');
  const mid = await at(60, 0);
  const right = await at(60, 1);
  const left = await at(60, -1);
  console.log(
      '60 deg, hanging off: sideways ' + left.out.toFixed(3) + ' / ' +
      mid.out.toFixed(3) + ' / ' + right.out.toFixed(3) + ' m');
  ok(right.out - mid.out > 0.08 && mid.out - left.out > 0.08,
     'hanging off moves the eye out to that side in a wheelie');
  const errs = page.errors().filter((e) => !/\/api\/config/.test(e));
  ok(!errs.length,
     'no page errors' +
         (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
} finally {
  await page.close();
  srv.stop();
}
console.log(fails ? fails + ' FAILED' : 'wheelie camera checks passed');
process.exit(fails ? 1 : 0);
