// Task 11g fix: the terrain shader text the old tracks and the ring get must be byte-identical to 330d54f (before the rock colouring).
// Builds terrainMat's shader strings (THREE and the shared GLSL stubbed) for real = false and 'ring' from both versions and compares.
// Usage: node tools/realroad/test/terrain_shader_same.check.js [baseline-rev]   (default 330d54f; the head is the working tree)
const assert = require('assert'), cp = require('child_process'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../../..'), base = process.argv[2] || '330d54f';
const srcOf = (rev) => (rev === 'work' ? fs.readFileSync(path.join(root, 'js/passstyle.js'), 'utf8') : cp.execFileSync('git', ['show', rev + ':js/passstyle.js'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }));
function build(src, real) {
  const a = src.indexOf('  const ROCK_BAND'), b = src.indexOf('  const CANOPY'), c = src.indexOf('  function terrainMat'), d = src.indexOf('  // dash: [line, period]');
  assert(b > 0 && c > b && d > c, 'markers');
  const rockDefs = a > 0 && a < b ? src.slice(a, b) : '';
  const code = rockDefs + src.slice(b, d) + '\nreturn terrainMat;';
  const P = new Proxy({}, { get: (_, k) => 'P_' + String(k) });
  const stub = { MeshStandardMaterial: function () { this.userData = {}; } };
  const f = new Function('THREE', 'C', 'v3', 'P', 'MATTE', 'GLSL_NOISE', 'GLSL_GROUND', 'AX', code);
  const m = f({ ...stub }, (h) => 'C_' + h, (x) => 'V3(' + x + ')', P, (s) => s, '/*NOISE*/', '/*GROUND*/', { windT: 1 })(null, real);
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' };
  m.onBeforeCompile(sh);
  return JSON.stringify([sh.vertexShader, sh.fragmentShader, m.customProgramCacheKey()]);
}
const b0 = srcOf(base), w0 = srcOf('work');
for (const real of [false, 'ring']) {
  const x = build(b0, real), y = build(w0, real);
  assert.strictEqual(y, x, 'shader text differs for real=' + real);
  console.log('real=' + real + ': identical (' + x.length + ' chars)');
}
const r1 = build(w0, true); assert(/vRock/.test(r1) && r1 !== build(w0, false)); console.log('real=true differs (has the rock block): ok');
console.log('terrain shader same ok');
