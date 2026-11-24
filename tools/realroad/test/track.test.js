/* Track reads a baked real road: heights, edges, verge, ground strip. Run: node tools/realroad/test/track.test.js */
'use strict';
const assert = require('assert');
const path = require('path');
const ROOT = path.resolve(__dirname, '../../..');
require(path.join(ROOT, 'js/core.js')); require(path.join(ROOT, 'js/track.js')); require(path.join(ROOT, 'js/replay.js'));
const AX = globalThis.AX;

// the old tracks must keep their fingerprints (recorded before Task 5)
const OLD = { pass: '8b3621cc8c4b2f8c', waldring: '14945d405e08baf7', waldmoto: 'e953692262f189a2' };
for (const id of Object.keys(OLD)) assert.strictEqual(AX.trackPrint(new AX.Track(id)), OLD[id], 'trackPrint changed for ' + id);

require(path.join(ROOT, 'tracks/kesselberg.road.js'));
const def = AX.TRACKS.kesselberg;
const bakedLen = (def.pts.length - 1) * 2;

// (c) spy: the derived barrier pass must not run for a real road
let zonesOpenCalls = 0;
const orig = AX.Track.prototype._zonesOpen;
AX.Track.prototype._zonesOpen = function () { zonesOpenCalls++; return orig.apply(this, arguments); };
const t = new AX.Track('kesselberg');
AX.Track.prototype._zonesOpen = orig;
assert.strictEqual(zonesOpenCalls, 0, '_zonesOpen ran for a real track');

// (a) builds, open, length within 1 % of the baked length
assert.ok(t.open);
assert.ok(Math.abs(t.length - bakedLen) / bakedLen < 0.01, 'length ' + t.length + ' vs ' + bakedLen);
const k = bakedLen / t.length;                         // baked metres per Track metre
assert.strictEqual(t.startIdx, 70); assert.strictEqual(t.finishIdx, t.n - 150);

// (b) heights follow the baked y
for (let q = 0; q < 20; q++) {
  const i = Math.round((t.n - 1) * q / 19), f = Math.min(i * t.ds * k / 2, def.pts.length - 1), a = Math.floor(f), b = Math.min(a + 1, def.pts.length - 1);
  const y = def.pts[a][2] + (def.pts[b][2] - def.pts[a][2]) * (f - a);
  assert.ok(Math.abs(t.py[i] - y) < 0.05, 'py[' + i + '] ' + t.py[i] + ' vs ' + y);
}
assert.ok(t.gr && t.gr.length === t.n && t.gr.every(Number.isFinite));

// (c) edges become bar / barType / verge
const runs = [[], []];
for (const e of def.edges) runs[e[2]].push(e);
let checked = 0, bars = 0;
for (let i = 0; i < t.n; i++) for (let sd = 0; sd < 2; sd++) {
  const sb = i * t.ds * k, e = runs[sd].find((r) => sb >= r[0] && sb < r[1]) || (sb >= runs[sd][runs[sd].length - 1][1] ? runs[sd][runs[sd].length - 1] : null);
  assert.ok(e, 'no edge at ' + sb);
  if (runs[sd].some((r) => Math.abs(sb - r[0]) < 1e-3 || Math.abs(sb - r[1]) < 1e-3)) continue;
  assert.strictEqual(t.barType[sd][i], e[3]);
  assert.strictEqual(t.bar[sd][i], Math.fround(e[4]));
  assert.strictEqual(t.vergeSurf[sd][i], e[6]);
  assert.strictEqual(t.verge[sd][i], e[3] === 6 ? Math.fround(e[4]) : 0);
  assert.strictEqual(t.kerb[sd][i], 0);
  if (e[3] === 6) checked++; else bars++;
}
assert.ok(checked > 1000 && bars > 100, 'edge coverage ' + checked + '/' + bars);

// surfaceAt: road inside hw, the verge's surface outside
assert.strictEqual(t.surfaceAt(500, 0), AX.SURF.ROAD);
{ const i = 500, e = runs[1].find((r) => i * t.ds * k >= r[0] && i * t.ds * k < r[1]); assert.strictEqual(t.surfaceAt(i, t.hw + 1), e[6]); }

// (d) ground height
const S = def.strip, raw = Buffer.from(S.y, 'base64'), cols = Math.round(2 * S.w / S.step) + 1;
const cell = (r, c) => raw.readInt16LE((r * cols + c) * 2) / 100;
for (const i of [10, 400, 1000, 1500, t.n - 20]) {
  assert.ok(Math.abs(t.groundAt(i, 0) - t.heightAt(i, 0)) < 0.01);
  const rr = i * t.ds * k / S.ds, r0 = Math.floor(rr), r1 = Math.min(r0 + 1, def.pts.length - 1), fr = rr - r0;
  for (const d of [t.hw + 5, -(t.hw + 5)]) {
    const cc = (d + S.w) / S.step, c0 = Math.floor(cc), fc = cc - c0;
    const v = (cell(r0, c0) * (1 - fc) + cell(r0, c0 + 1) * fc) * (1 - fr) + (cell(r1, c0) * (1 - fc) + cell(r1, c0 + 1) * fc) * fr;
    assert.ok(Math.abs(t.groundAt(i, d) - (t.py[i] + v)) < 0.02, 'groundAt ' + i + ' ' + d);
  }
}
// terrainH near the road is groundAt-based, far away stays finite (nearest strip edge)
{ const i = 800, x = t.px[i] + t.nx[i] * 9, z = t.pz[i] + t.nz[i] * 9; assert.ok(Math.abs(t.terrainH(x, z) - t.groundAt(t.nearest(x, z, -1), t.lateral(t.nearest(x, z, -1), x, z))) < 0.01);
  assert.ok(Number.isFinite(t.terrainH(t.px[i] + 3000, t.pz[i] - 3000))); }

// photo: metres along Track's own samples
const t2 = new AX.Track('kesselberg');
assert.ok(Math.abs(t2.def.photo.fire - def.photo.fire / k) < 1e-6);
assert.strictEqual(AX.TRACKS.kesselberg.photo.fire, 710, 'the def itself must not be rewritten');

// the old hook trk.groundY(x, z) must not exist on plain tracks (models.js standY tests for it)
for (const id of ['pass', 'waldring']) assert.strictEqual(typeof new AX.Track(id).groundY, 'undefined', id);
assert.strictEqual(typeof t.groundY, 'undefined');

// shoulder: no step at the asphalt edge, the strip itself from hw + 1.5 on
for (let q = 0; q < 50; q++) {
  const i = Math.round((t.n - 1) * q / 49);
  for (const sg of [-1, 1]) assert.ok(Math.abs(t.groundAt(i, sg * (t.hw + 0.01)) - t.heightAt(i, 0)) < 0.02, 'step at ' + i);
}
const stripAt = (i, d) => { const rr = i * t.ds * k / S.ds, r0 = Math.floor(rr), fr = rr - r0, cc = (d + S.w) / S.step, c0 = Math.floor(cc), fc = cc - c0;
  return (cell(r0, c0) * (1 - fc) + cell(r0, c0 + 1) * fc) * (1 - fr) + (cell(r0 + 1, c0) * (1 - fc) + cell(r0 + 1, c0 + 1) * fc) * fr; };
{ const i = 1200, d = -(t.hw + 2); assert.strictEqual(t.barType[0][i], 6); assert.ok(Math.abs(t.groundAt(i, d) - (t.py[i] + stripAt(i, d))) < 0.02); }

// (Task 11b) a flat shoulder in front of a rail (type 0) or bales (1): the road's height out to the barrier and its depth, the
// strip's own ground 1.5 m behind that, no jump anywhere across; the barrier line (bar) itself is untouched
{
  let rails = 0, bales = 0;
  for (let i = 5; i < t.n - 5; i++) for (const sd of [0, 1]) {
    const T = t.barType[sd][i], sg = sd ? 1 : -1; if (T > 1) continue;
    let run = true; for (let o = -4; o <= 4; o++) run = run && t.barType[sd][i + o] === T; if (!run) continue;
    const B = t.bar[sd][i] + (T === 1 ? 0.6 : 0.2);
    for (let d = t.hw; d <= B; d += 0.1) assert.ok(Math.abs(t.groundAt(i, sg * d) - t.py[i]) < 1e-4, 'shoulder not flat at ' + i + ' ' + sd + ' ' + d.toFixed(1));
    for (const d of [B + 1.5, B + 3, t.hw + 9]) assert.ok(Math.abs(t.groundAt(i, sg * d) - (t.py[i] + stripAt(i, sg * d))) < 0.02, 'strip behind the barrier ' + i);
    let prev = t.groundAt(i, sg * t.hw); for (let d = t.hw; d <= t.hw + 6; d += 0.002) { const g = t.groundAt(i, sg * d); assert.ok(Math.abs(g - prev) < 0.06, 'jump at ' + i + ' ' + d.toFixed(2)); prev = g; }
    if (T === 0) rails++; else bales++;
  }
  assert.ok(rails > 500 && bales > 10, 'flat shoulders checked ' + rails + ' / ' + bales);
}

// (e) the print sees an edge change
const p0 = AX.trackPrint(t);
const e0 = def.edges[5], keep = e0[4]; e0[4] += 0.5;
const p1 = AX.trackPrint(new AX.Track('kesselberg')); e0[4] = keep;
assert.notStrictEqual(p0, p1, 'trackPrint ignores edges');
assert.strictEqual(AX.trackPrint(new AX.Track('kesselberg')), p0);
for (const id of Object.keys(OLD)) assert.strictEqual(AX.trackPrint(new AX.Track(id)), OLD[id]);
console.log('track.test.js ok');
