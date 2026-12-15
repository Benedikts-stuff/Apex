/**
 * @fileoverview Circuit preview: a plain SVG (1200 x 900, no dependencies) of
 * a circuit's plan and height profile.
 *
 *     node tools/circuit/preview.js <id>    writes tools/circuit/out/<id>.svg
 *
 * Top: the centre line coloured by height (blue low, orange high), the kerbs
 * as red/white ticks, the apron in green, the corners named (def.turns, or
 * t.corners as T1, T2 ... where a def has none). Bottom: height over distance
 * with the grade as a thin line, the icons shaded.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const {AX} = require('./lib.js');

const W = 1200;
const H = 900;
const PLAN = {
  x: 30,
  y: 60,
  w: 1140,
  h: 560,
};
const PROF = {
  x: 70,
  y: 690,
  w: 1090,
  h: 150,
};
const esc = (s) => String(s)
                       .replace(/&/g, '&amp;')
                       .replace(/</g, '&lt;')
                       .replace(/>/g, '&gt;');
const f1 = (v) => (+v.toFixed(1)).toString();
const mix = (a, b, u) => a.map((c, i) => Math.round(c + (b[i] - c) * u));
const heat = (u) => {
  const c = mix([40, 110, 230], [255, 150, 30], Math.max(0, Math.min(1, u)));
  return 'rgb(' + c.join(',') + ')';
};

/**
 * Draws a circuit's plan and height profile as an SVG document.
 * @param {string} id Track id, a key of AX.TRACKS.
 * @return {string} The SVG source, ending in a newline.
 */
function preview(id) {
  const def = AX.TRACKS[id];
  if (!def) throw new Error('no such track: ' + id);
  const t = new AX.Track(id);
  const N = t.n;
  const ds = t.ds;
  const hw = t.hw;
  let lo = 1e9;
  let hi = -1e9;
  let gUp = -1e9;
  let gDn = 1e9;
  let kMax = 0;
  for (let i = 0; i < N; i++) {
    lo = Math.min(lo, t.py[i]);
    hi = Math.max(hi, t.py[i]);
    gUp = Math.max(gUp, t.gr[i]);
    gDn = Math.min(gDn, t.gr[i]);
    kMax = Math.max(kMax, Math.abs(t.k[i]));
  }
  // Plan: fit the bounds (with a margin for the kerbs and the apron) into the
  // box, z pointing down as on the map.
  const m = 30;
  const b = t.bounds;
  const sc = Math.min(
      (PLAN.w) / (b.maxX - b.minX + 2 * m), PLAN.h / (b.maxZ - b.minZ + 2 * m));
  const ox = PLAN.x + (PLAN.w - (b.maxX - b.minX) * sc) / 2 - b.minX * sc;
  const oz = PLAN.y + (PLAN.h - (b.maxZ - b.minZ) * sc) / 2 - b.minZ * sc;
  const X = (x) => ox + x * sc;
  const Z = (z) => oz + z * sc;
  const o = [];
  o.push(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H +
      '" viewBox="0 0 ' + W + ' ' + H +
      '" font-family="Helvetica, Arial, sans-serif">');
  o.push('<rect width="' + W + '" height="' + H + '" fill="#14171c"/>');
  // The apron (green) and the road edge, as a band on each side.
  for (let s = 0; s < 2; s++) {
    if (!t.apronW) break;
    const sg = s ? 1 : -1;
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        o.push(
            '<polyline points="' + run.join(' ') +
            '" fill="none" stroke="#3f9a4d" stroke-width="' +
            f1(Math.max(1.5, 5 * sc)) +
            '" stroke-linecap="butt" opacity="0.85"/>');
      }
      run = [];
    };
    for (let i = 0; i < N; i++) {
      if (t.apronW[s][i] > 0.5 && t.kerb[s][i]) {
        const d = sg * (hw + (t.kerbWd[s][i] || 0) + t.apronW[s][i] / 2);
        run.push(
            f1(X(t.px[i] + t.nx[i] * d)) + ',' + f1(Z(t.pz[i] + t.nz[i] * d)));
      } else {
        flush();
      }
    }
    flush();
  }
  // The road as a wide dark line, then the centre line coloured by height.
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const j = i % N;
    pts.push(f1(X(t.px[j])) + ',' + f1(Z(t.pz[j])));
  }
  o.push(
      '<polyline points="' + pts.join(' ') +
      '" fill="none" stroke="#2c323b" stroke-width="' +
      f1(Math.max(3, 2 * hw * sc)) + '" stroke-linejoin="round"/>');
  for (let i = 0; i < N; i += 2) {
    const j = (i + 2) % N;
    o.push(
        '<line x1="' + f1(X(t.px[i])) + '" y1="' + f1(Z(t.pz[i])) + '" x2="' +
        f1(X(t.px[j])) + '" y2="' + f1(Z(t.pz[j])) + '" stroke="' +
        heat((t.py[i] - lo) / Math.max(1e-6, hi - lo)) +
        '" stroke-width="2.4" stroke-linecap="round"/>');
  }
  // Kerbs: ticks across the kerb, red and white by turns every 6 m.
  for (let s = 0; s < 2; s++) {
    const sg = s ? 1 : -1;
    for (let i = 0; i < N; i += 2) {
      if (!t.kerb[s][i]) continue;
      const w = t.kerbWd[s][i] || 1.5;
      const a = hw;
      const c = hw + w;
      const red = Math.floor(i * ds / 6) % 2 === 0;
      o.push(
          '<line x1="' + f1(X(t.px[i] + t.nx[i] * sg * a)) + '" y1="' +
          f1(Z(t.pz[i] + t.nz[i] * sg * a)) + '" x2="' +
          f1(X(t.px[i] + t.nx[i] * sg * c)) + '" y2="' +
          f1(Z(t.pz[i] + t.nz[i] * sg * c)) + '" stroke="' +
          (red ? '#e8392f' : '#f2f2f2') + '" stroke-width="2"/>');
    }
  }
  // Start line and corner names.
  {
    const i = t.startIdx;
    o.push(
        '<line x1="' + f1(X(t.px[i] - t.nx[i] * hw)) + '" y1="' +
        f1(Z(t.pz[i] - t.nz[i] * hw)) + '" x2="' +
        f1(X(t.px[i] + t.nx[i] * hw)) + '" y2="' +
        f1(Z(t.pz[i] + t.nz[i] * hw)) + '" stroke="#fff" stroke-width="3"/>');
  }
  const labels = def.turns ?
      def.turns.map(([s, name]) => [s, name]) :
      t.corners.map((c, q) => [c.apex * ds, 'T' + (q + 1)]);
  for (const [s, name] of labels) {
    // The label goes on the outside of the bend.
    const i = ((Math.round(s / ds) % N) + N) % N;
    const side = -Math.sign(t.k[i]) || 1;
    const d = side * (hw + 22 / sc * 0.6 + 8);
    const lx = X(t.px[i] + t.nx[i] * d);
    const lz = Z(t.pz[i] + t.nz[i] * d);
    o.push(
        '<text x="' + f1(lx) + '" y="' + f1(lz) +
        '" fill="#e9edf2" font-size="13" font-weight="600" text-anchor="middle" dominant-baseline="middle">' +
        esc(name) + '</text>');
  }
  // Title and the numbers.
  o.push(
      '<text x="30" y="30" fill="#fff" font-size="20" font-weight="700">' +
      esc(def.name || id) + '</text>');
  o.push(
      '<text x="30" y="50" fill="#9aa4b2" font-size="14">length ' +
      (t.length / 1000).toFixed(2) + ' km    relief ' + f1(hi - lo) +
      ' m    steepest up ' + (gUp * 100).toFixed(1) + ' %    steepest down ' +
      (gDn * 100).toFixed(1) + ' %    tightest radius ' +
      Math.round(1 / Math.max(kMax, 1e-6)) + ' m    ' + labels.length +
      ' corners</text>');
  // Profile: height over distance, the grade as a thin line, the icons shaded.
  o.push(
      '<rect x="' + PROF.x + '" y="' + PROF.y + '" width="' + PROF.w +
      '" height="' + PROF.h + '" fill="#1b2027"/>');
  const Sx = (s) => PROF.x + s / t.length * PROF.w;
  const Sy = (y) =>
      PROF.y + PROF.h - 10 - (y - lo) / Math.max(1e-6, hi - lo) * (PROF.h - 20);
  const T = def.target;
  if (T && T.icons) {
    for (const [name, s0, s1] of T.icons) {
      o.push(
          '<rect x="' + f1(Sx(s0)) + '" y="' + PROF.y + '" width="' +
          f1(Sx(s1) - Sx(s0)) + '" height="' + PROF.h +
          '" fill="#f0b429" opacity="0.18"/>');
      o.push(
          '<text x="' + f1((Sx(s0) + Sx(s1)) / 2) + '" y="' + (PROF.y + 14) +
          '" fill="#f0b429" font-size="11" text-anchor="middle">' + esc(name) +
          '</text>');
    }
  }
  // Grade to y: +-17 % spans the box.
  const gy = (g) => PROF.y + PROF.h / 2 - g * PROF.h * 3;
  o.push(
      '<line x1="' + PROF.x + '" y1="' + f1(gy(0)) + '" x2="' +
      (PROF.x + PROF.w) + '" y2="' + f1(gy(0)) +
      '" stroke="#39424e" stroke-width="1" stroke-dasharray="3 4"/>');
  const gp = [];
  const hp = [];
  for (let i = 0; i < N; i += 2) {
    gp.push(f1(Sx(i * ds)) + ',' + f1(gy(t.gr[i])));
    hp.push(f1(Sx(i * ds)) + ',' + f1(Sy(t.py[i])));
  }
  o.push(
      '<polyline points="' + gp.join(' ') +
      '" fill="none" stroke="#6fb7ff" stroke-width="0.8" opacity="0.8"/>');
  o.push(
      '<polyline points="' + hp.join(' ') +
      '" fill="none" stroke="#ff9a2e" stroke-width="2"/>');
  for (const [s, name] of labels) {
    o.push(
        '<line x1="' + f1(Sx(s)) + '" y1="' + (PROF.y + PROF.h) + '" x2="' +
        f1(Sx(s)) + '" y2="' + (PROF.y + PROF.h + 6) +
        '" stroke="#9aa4b2"/><text x="' + f1(Sx(s)) + '" y="' +
        (PROF.y + PROF.h + 18) +
        '" fill="#9aa4b2" font-size="10" text-anchor="middle">' + esc(name) +
        '</text>');
  }
  o.push(
      '<text x="' + (PROF.x - 6) + '" y="' + f1(Sy(hi) + 4) +
      '" fill="#9aa4b2" font-size="11" text-anchor="end">' + f1(hi) +
      ' m</text>');
  o.push(
      '<text x="' + (PROF.x - 6) + '" y="' + f1(Sy(lo) + 4) +
      '" fill="#9aa4b2" font-size="11" text-anchor="end">' + f1(lo) +
      ' m</text>');
  o.push(
      '<text x="' + PROF.x + '" y="' + (PROF.y - 8) +
      '" fill="#9aa4b2" font-size="12">height (orange) and grade (blue, thin), start line at the left edge</text>');
  o.push('</svg>');
  return o.join('\n') + '\n';
}
module.exports = {preview};

if (require.main === module) {
  const id = process.argv[2];
  if (!id) {
    console.log('usage: node tools/circuit/preview.js <id>');
    process.exit(2);
  }
  try {
    require('../../tracks/roads.js');
  } catch (e) { /* optional */
  }
  const dir = path.join(__dirname, 'out');
  fs.mkdirSync(dir, {recursive: true});
  const file = path.join(dir, id + '.svg');
  fs.writeFileSync(file, preview(id));
  console.log('written ' + path.relative(process.cwd(), file));
}
