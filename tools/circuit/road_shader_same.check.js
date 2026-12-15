/**
 * @fileoverview Checks that the road shader of tracks without an apron is
 * byte-identical to the baseline from before the apron was drawn.
 *
 * Builds roadMat's shader strings with apron undefined from both versions and
 * compares them (THREE, the palette and the shared GLSL stubbed, as
 * tools/realroad/test/terrain_shader_same.check.js does for the terrain):
 * loop and open roads, dry and wet (every graphics level), dirt on and off,
 * the real road's dash. Also the program's cache key, the uniforms and the
 * material's own settings. Then, on the working tree only: apron false / 0 is
 * the same as undefined, and an apron changes the loop road's shader (aAp,
 * vAp).
 *
 * Sand (the canyon's drifts, roadMat's 9th argument): without it (undefined,
 * null, false) every case above, with and without an apron, is byte-identical
 * to SAND_BASE (the last commit before the sand); sand on an open road changes
 * nothing (it is a circuit's); sand on a loop road adds aSd / vSd / vPw and uT
 * and gets its own cache key, dry and at every wet level.
 *
 * Usage:
 *     node tools/circuit/road_shader_same.check.js [baseline-rev]
 * The baseline defaults to 06d4545 (before the apron) while that commit still
 * exists, else the merge-base with main, as
 * tools/realroad/test/terrain_shader_same.check.js does.
 */
'use strict';
const assert = require('assert');
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
const base = process.argv[2] || (() => {
               try {
                 cp.execFileSync(
                     'git', ['cat-file', '-e', '06d4545^{commit}'],
                     {cwd: root, stdio: 'ignore'});
                 return '06d4545';
               } catch (e) {
                 return cp
                     .execFileSync(
                         'git', ['merge-base', 'main', 'HEAD'],
                         {cwd: root, encoding: 'utf8'})
                     .trim();
               }
             })();
const srcOf = (rev) =>
    (rev === 'work' ?
         fs.readFileSync(path.join(root, 'js/passstyle.js'), 'utf8') :
         cp.execFileSync(
             'git', ['show', rev + ':js/passstyle.js'],
             {cwd: root, encoding: 'utf8', maxBuffer: 1e8}));

/**
 * Where a line starting with the given code is in a source, whatever its
 * indentation (the baseline and the working tree are laid out differently).
 * @param {string} src
 * @param {string} code
 * @param {number=} from Search from here.
 * @return {number} The start of that line, or -1.
 */
function lineAt(src, code, from = 0) {
  const re = new RegExp(
      '^[ \\t]*' + code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'mg');
  re.lastIndex = from;
  const m = re.exec(src);
  return m ? m.index : -1;
}

// roadMat and what it reads from around it (WETQ, MIRB), cut out of the
// source up to the protected '// dry-stone wall' line and built with stubs:
// every colour and shared chunk becomes a marker string, so the comparison
// sees the shader's own text.
function loadRoadMat(src) {
  const a = lineAt(src, 'const WETQ');
  const b = lineAt(src, 'function roadMat');
  const c = lineAt(src, 'let STONE_TEX', b);
  assert(a > 0 && b > a && c > b, 'markers');
  const P = new Proxy({}, {
    get: (_, k) => ({toString: () => 'P_' + String(k), r: 'P_' + String(k)}),
  });
  const THREE = {
    DoubleSide: 'DoubleSide',
    MeshStandardMaterial: function(o) {
      this.params = o;
      this.userData = {};
    },
  };
  const f = new Function(
      'THREE', 'P', 'C', 'v3', 'GLSL_NOISE', 'SUNV', 'MATTE', 'AX',
      src.slice(a, c) + '\nreturn roadMat;');
  return f(
      THREE, P, (h) => ({hex: h}),
      (x) => 'V3(' + (x && x.hex ? 'C_' + x.hex : String(x)) + ')', '/*NOISE*/',
      'SUNV', (s) => 'MATTE(' + s + ')', {windT: {value: 0}});
}
const SH = () => ({
  uniforms: {},
  vertexShader: '#include <common>\n#include <begin_vertex>',
  fragmentShader:
      '#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_end>',
});
// One JSON string per material: [vertex shader, fragment shader, uniform
// names, program cache key, material params].
function build(roadMat, args) {
  const m = roadMat(...args);
  const sh = SH();
  m.onBeforeCompile(sh);
  return JSON.stringify([
    sh.vertexShader,
    sh.fragmentShader,
    Object.keys(sh.uniforms).sort(),
    m.customProgramCacheKey(),
    m.params,
  ]);
}
// The cases: [hw, loop, kw, lapLen, dirt, wet, dash].
const DIRT = {
  tex: 'TEX',
  range: 'RANGE',
};
const WET = (q) => ({
  q,
  K: {top: 1, topSun: 2, hazeWarm: 3, hazeCool: 4, sunDisc: 5, grad: 6},
  mir: {uMirror: {value: null}},
});
const cases = [];
for (const wet of [null, 'high', 'medium', 'low', 'ultra', 'trash']) {
  for (const dirt of [null, DIRT]) {
    cases.push(['loop', [6, true, 1.35, 3164.37, dirt, wet && WET(wet)]]);
    cases.push(['loop partner', [6, true, 1.35, 1e6, dirt, wet && WET(wet)]]);
    cases.push(['open', [4, false, 0.8, 1e6, dirt, wet && WET(wet), null]]);
    cases.push([
      'open real',
      [3.1, false, 0.8, 5123.5, dirt, wet && WET(wet), [6, 18]],
    ]);
  }
}
const B = loadRoadMat(srcOf(base));
const W = loadRoadMat(srcOf('work'));
let n = 0;
for (const [name, args] of cases) {
  const what = name + ' wet=' + (args[5] ? args[5].q : 'dry') +
      ' dirt=' + (args[4] ? 'on' : 'off');
  const x = build(B, args);
  const y = build(W, args);
  assert.strictEqual(
      y, x, 'road shader text differs from ' + base + ' for ' + what);
  for (const ap of [undefined, false, 0, null]) {
    assert.strictEqual(
        build(W, [...args.slice(0, 6), args[6], ap]), x,
        'apron=' + ap + ' differs for ' + what);
  }
  n++;
}
console.log(
    n +
    ' cases (loop and open, dry and every wet level, dirt on and off): identical to ' +
    base + ' with apron undefined, false, 0 and null');
// An apron changes the loop road's shader, dry and wet, and only by adding to
// it: what was there stays in order.
for (const wet of [null, WET('high')]) {
  const x = build(W, [6, true, 1.35, 3164.37, null, wet]);
  const y = build(W, [6, true, 1.35, 3164.37, null, wet, null, true]);
  assert(
      y !== x && /attribute vec2 aAp/.test(y) && /vAp/.test(y) &&
          !/aAp/.test(x),
      'an apron must add aAp / vAp (wet=' + !!wet + ')');
  assert(
      JSON.parse(y)[3] !== JSON.parse(x)[3],
      'an apron needs its own program cache key');
}
console.log(
    'with an apron: the loop road gets aAp and its own cache key, dry and wet: ok');
// Sand: pinned against the last commit before it (when that commit exists;
// else skipped, with a note).
const SAND_BASE = 'fcb3019';
const hasSB = (() => {
  try {
    cp.execFileSync(
        'git', ['cat-file', '-e', SAND_BASE + '^{commit}'],
        {cwd: root, stdio: 'ignore'});
    return true;
  } catch (e) {
    return false;
  }
})();
const SAND = {
  col: {hex: '#c4a974'},
  wind: [0.7071, 0.7071],
};
if (hasSB) {
  const SB = loadRoadMat(srcOf(SAND_BASE));
  let k = 0;
  for (const [name, args] of cases) {
    for (const ap of [undefined, true]) {
      const x = build(SB, [...args.slice(0, 6), args[6], ap]);
      for (const sd of [undefined, null, false]) {
        assert.strictEqual(
            build(W, [...args.slice(0, 6), args[6], ap, sd]), x,
            'sand=' + sd + ' differs from ' + SAND_BASE + ' for ' + name +
                ' apron=' + !!ap + ' wet=' + (args[5] ? args[5].q : 'dry') +
                ' dirt=' + (args[4] ? 'on' : 'off'));
      }
      k++;
    }
  }
  console.log(
      k +
      ' cases (every case above, with and without an apron): without sand identical to ' +
      SAND_BASE);
} else {
  console.log(
      'note: ' + SAND_BASE +
      ' not in this repository: the no-sand pin against it skipped');
}
for (const [name, args] of cases) {
  if (!args[1]) {
    assert.strictEqual(
        build(W, [...args.slice(0, 6), args[6], undefined, SAND]),
        build(W, args),
        'sand on an open road must change nothing (' + name + ')');
  }
}
for (const wet of [null, 'high', 'medium', 'low', 'ultra', 'trash']) {
  for (const ap of [undefined, true]) {
    const a = [6, true, 1.35, 3379.99, null, wet && WET(wet), null, ap];
    const x = build(W, a);
    const y = build(W, [...a, SAND]);
    assert(
        y !== x && /attribute vec3 aSd/.test(y) && /vSd/.test(y) &&
            /vPw/.test(y) && !/aSd|vSd|vPw/.test(x),
        'sand must add aSd / vSd / vPw (wet=' + wet + ')');
    assert(
        JSON.parse(y)[2].includes('uT') && !JSON.parse(x)[2].includes('uT'),
        'sand needs uT (the veil), and only sand');
    assert(
        JSON.parse(y)[3] !== JSON.parse(x)[3],
        'sand needs its own program cache key');
  }
}
console.log(
    'with sand: open roads unchanged; the loop road gets aSd, uT and its own cache key, dry and at every wet level: ok');
console.log('road shader same ok');
