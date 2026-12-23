/**
 * @fileoverview Renders the track pictures for the FAHREN track card from the
 * game itself.
 *
 * Per track one headless page (tools/ui/lib.mjs, sound off): quality high,
 * the golden-hour sky (ABENDSONNE, the game's 'violet'), START builds the
 * world behind the loading screen as for a ride. Then the frames stop, every
 * bike and rider is hidden, the camera stands where tools/ui/trackshots.json
 * says, one frame is drawn (the game's own post-processing, no HUD: the
 * canvas alone) and kept as assets/tracks/<id>.webp, 640 x 360, its quality
 * lowered from 0.9 in steps of 0.05 until the file is at most 120 000 bytes.
 *
 *     node tools/ui/trackshots.mjs [id ...]
 *         the tracks named, or all 8
 *     node tools/ui/trackshots.mjs --sheet <file.png>
 *         only a contact sheet of the 8 pictures as they are on disk (a grid,
 *         named)
 *
 * trackshots.json, per track: { s: metres along the track, side: metres off
 * the centre line (+ right of the riding direction), h: the camera's height
 * over the ground under it [m], yawDeg: the view's direction relative to the
 * track's direction there (+ right), fov: the vertical field of view [deg],
 * pitchDeg (optional, default 0): up (+) or down (-) from level }.
 * Changing a spot is one line in the JSON and a run for that track. The card
 * shows the picture at about 1.45:1 (its sides cut off): keep the subject in
 * the middle 80 % of the frame.
 *
 * As a module: renderTrack(port, id, spots) -> [{ webp: Buffer, q }].
 */
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {startServer, openGame, sleep, ROOT} from './lib.mjs';

/** @const {!Array<string>} The ids of the 8 tracks, in card order. */
export const IDS = [
  'waldmoto',
  'waldring',
  'pass',
  'mesaroja',
  'downs',
  'capovento',
  'kesselberg',
  'oberjoch',
];
/**
 * Picture size [px] and the largest WebP file [bytes].
 * @const {number}
 */
export const W = 640;
export const H = 360;
export const MAX_BYTES = 120000;
/** @const {!Object<string, !Object>} Camera spot per track id. */
export const SPOTS = JSON.parse(fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'trackshots.json'),
    'utf8'));

// In the page, the world built: the camera at the spot, one frame drawn, the
// canvas as WebP (as small as needed). Gives a data URL and its quality.
const frameAt = (spot) => `(() => {
  const G = APEX, t = G.track, cam = G._r.camera, post = G._r.post, sp = ${
    JSON.stringify(spot)}, R = Math.PI / 180;
  for (const v of G.vis.concat(G.ghostVis ? [G.ghostVis] : [])) { v.root.visible = false; v.rider.group.visible = false; }      // no bike, no rider
  const tri = G.world.scene.getObjectByName('photoTripod'); if (tri) tri.visible = false;
  AX.Models.contactUpdate([]);      // (nor the shade under a bike's tyres)
  const i = t.wr(Math.round(sp.s / t.ds)), yaw = t.yaw[i] + sp.yawDeg * R, pitch = (sp.pitchDeg || 0) * R;
  const ground = (x, z) => G.world.heightAt ? G.world.heightAt(x, z) : t.py ? t.py[i] : 0;
  const x = t.px[i] + t.nx[i] * sp.side, z = t.pz[i] + t.nz[i] * sp.side, y = ground(x, z) + sp.h;
  const dx = Math.cos(yaw) * Math.cos(pitch), dy = Math.sin(pitch), dz = Math.sin(yaw) * Math.cos(pitch);
  cam.position.set(x, y, z); cam.up.set(0, 1, 0); cam.lookAt(x + dx, y + dy, z + dz);
  cam.fov = sp.fov; cam.aspect = ${W / H}; cam.updateProjectionMatrix();
  const fx = x + Math.cos(yaw) * 25, fz = z + Math.sin(yaw) * 25, focus = new THREE.Vector3(fx, ground(fx, fz), fz);      // the shadows and the sky around what is in view
  G.camLook.copy(focus); G.camPos.copy(cam.position); post.tilt = 0; post.focusY = 0.5; post.mFinal.uniforms.uHzA.value = 0;
  const draw = () => { G.world.update(focus, G.time); if (G.world.styled) AX.PassStyle.update(G.world, cam.position); G.world.scene.updateMatrixWorld(); AX.RiderBatch.flush(G.world.scene); post.render(G.world.scene, cam); };
  for (let k = 0; k < 3; k++) draw();      // (the first frames compile, upload and settle the shadow map)
  const c = document.createElement('canvas'); c.width = ${W}; c.height = ${
    H}; const g = c.getContext('2d'), src = G._r.renderer.domElement;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, src.width, src.height, 0, 0, ${
    W}, ${H});      // (read in the same task as the frame)
  let q = 0.9, url = c.toDataURL('image/webp', q);
  while (q > 0.3 && (url.length - url.indexOf(',') - 1) * 3 / 4 > ${
    MAX_BYTES}) { q = Math.round((q - 0.05) * 100) / 100; url = c.toDataURL('image/webp', q); }
  return { url, q };
})()`;

/**
 * Opens one page for one track: START builds its world, then each spot gives
 * one picture.
 * @param {number} port Port of the local game server.
 * @param {string} id Track id.
 * @param {!Array<!Object>} spots Camera spots as in trackshots.json.
 * @return {!Promise<!Array<{webp: !Buffer, q: number}>>} One WebP per spot and
 *     the quality it was saved at.
 */
export async function renderTrack(port, id, spots) {
  const page = await openGame(port, {
    settings: {
      track: id,
      sky: 'violet',
      quality: 'high',
      mode: 'tt',
      pick: 'tt',
      cam: 'chase',
      lang: 'de',
    },
    size: [W, H],
  });
  try {
    // Drawn at 1280 x 720, kept at 640 x 360.
    await page.cdp(
        'Emulation.setDeviceMetricsOverride',
        {width: W, height: H, deviceScaleFactor: 2, mobile: false});
    await page.waitFor(
        'window.APEX && APEX._ready && APEX.state === "menu" && document.getElementById("loading").classList.contains("hidden")',
        180000);
    // No automatic step down of the resolution in a slow headless browser.
    await page.ev(
        'APEX.dyn = 1; APEX.dynLocked = true; APEX._ui.startFromMenu()');
    await page.waitFor(
        '(APEX.state === "countdown" || APEX.state === "race") && APEX.world && APEX.track.id === ' +
            JSON.stringify(id),
        300000);
    // The game's own frames stop.
    await page.ev('APEX._manual = true; APEX._noRender = true');
    await sleep(500);
    await page.ev('APEX.dyn = 1; window.dispatchEvent(new Event("resize"))');
    const out = [];
    for (const sp of spots) {
      const r = await page.ev(frameAt(sp));
      out.push({
        webp: Buffer.from(r.url.slice(r.url.indexOf(',') + 1), 'base64'),
        q: r.q,
      });
    }
    // serve.py has no /api.
    const errs = page.errors().filter((e) => !/\/api\//.test(e));
    if (errs.length) {
      console.log('  console errors on ' + id + ': ' + errs.join(' | '));
    }
    return out;
  } finally {
    await page.close();
  }
}

// The 8 pictures on disk in a grid of 640 x 360 cells, each named, as a PNG.
async function sheet(port, file) {
  const cols = 2;
  const rows = Math.ceil(IDS.length / cols);
  const page = await openGame(port, {size: [W * cols, H * rows]});
  try {
    await page.waitFor('window.APEX && APEX._ready', 180000);
    const url = await page.ev(`(async () => { const ids = ${
        JSON.stringify(IDS)}, c = document.createElement('canvas'); c.width = ${
        W * cols}; c.height = ${H * rows};
      const g = c.getContext('2d'); g.fillStyle = '#14171c'; g.fillRect(0, 0, c.width, c.height); g.font = '600 22px Arial, sans-serif';
      for (let k = 0; k < ids.length; k++) {
        const im = new Image(); im.src = 'assets/tracks/' + ids[k] + '.webp?t=' + Date.now(); await im.decode();
        const x = (k % ${cols}) * ${W}, y = Math.floor(k / ${cols}) * ${
        H}; g.drawImage(im, x, y, ${W}, ${H});
        g.strokeStyle = 'rgba(255,255,255,0.35)'; g.setLineDash([6, 6]); g.strokeRect(x + ${
        W} * 0.1 + 0.5, y + 0.5, ${W} * 0.8 - 1, ${
        H} - 1); g.setLineDash([]);      // (the card's crop, about 1.45:1)
        g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x, y, 200, 34); g.fillStyle = '#f3efe6'; g.fillText(ids[k], x + 10, y + 25);
      }
      return c.toDataURL('image/png'); })()`);
    fs.writeFileSync(
        file, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
  } finally {
    await page.close();
  }
}

if (process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const si = args.indexOf('--sheet');
  const srv = await startServer();
  let bad = 0;
  try {
    if (si >= 0) {
      await sheet(srv.port, path.resolve(args[si + 1]));
      console.log('sheet: ' + args[si + 1]);
    } else {
      const ids = args.length ? args : IDS;
      for (const id of ids) {
        if (!SPOTS[id]) {
          console.log('FAIL ' + id + ': no spot in trackshots.json');
          bad++;
          continue;
        }
        const t0 = Date.now();
        try {
          const [r] = await renderTrack(srv.port, id, [SPOTS[id]]);
          const f = path.join(ROOT, 'assets/tracks', id + '.webp');
          fs.mkdirSync(path.dirname(f), {recursive: true});
          fs.writeFileSync(f, r.webp);
          console.log(
              'ok   ' + id + ': ' + r.webp.length + ' bytes, quality ' + r.q +
              ', ' + Math.round((Date.now() - t0) / 1000) + ' s');
        } catch (e) {
          bad++;
          console.log('FAIL ' + id + ': ' + e.message);
        }
      }
    }
  } finally {
    srv.stop();
  }
  process.exit(bad ? 1 : 0);
}
