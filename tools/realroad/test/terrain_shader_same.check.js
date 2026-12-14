// Task 11g fix: the terrain shader text the old tracks and the ring get must be byte-identical to the baseline (before the rock colouring).
// Builds terrainMat's shader strings (THREE and the shared GLSL stubbed) for real = false and 'ring' from both versions and compares.
// Usage: node tools/realroad/test/terrain_shader_same.check.js [baseline-rev]
// The baseline is the argument; without one it is 10c8390 (the last commit before the rock colouring) while that commit still exists,
// else the merge-base with main (which, after a squash merge, is the merged state: the shaders then should be identical to it).
// Note: main from before this branch has the old ring shader (no forest canopy), so against it the 'ring' case differs on purpose.
// (Task 7b) The 'ring' shader (the real roads' 20 m ring) now also has the tree line and the snow by real altitude (ALPINE_RING and
// ALPINE_SNOW in js/passstyle.js, a uniform uAlt, cache key ps-terrain5fa): the old tracks never get it, so real=false must still be
// identical. For 'ring' the check takes exactly those additions out again (and asserts each is there, once) and compares the rest
// with the baseline: everything else of the ring shader must still be byte-identical.
// (Task 7b fix) The ring also takes its own copy of the haze chunk (hazeKeep: snow and rock hold off part of the haze): the stub's
// fragment shader now ends in #include <fog_fragment>, so real=false is checked to keep the shared haze untouched, and for 'ring'
// the copy (the rock greyed by psGrey, the haze mix cut by psKeep, once) is turned back into the include before the comparison.
const assert = require('assert'), cp = require('child_process'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../../..'), base = process.argv[2] || (() => { try { cp.execFileSync('git', ['cat-file', '-e', '10c8390^{commit}'], { cwd: root, stdio: 'ignore' }); return '10c8390'; } catch (e) { return cp.execFileSync('git', ['merge-base', 'main', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } })();
const srcOf = (rev) => (rev === 'work' ? fs.readFileSync(path.join(root, 'js/passstyle.js'), 'utf8') : cp.execFileSync('git', ['show', rev + ':js/passstyle.js'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }));
// (Task 7 of the circuits) terrainMat(box, wet, real, alt, look): a circuit's look (js/passstyle.js LOOKS, def.look) brings its own palette
// and the surf where its sea meets the cliffs. Without a look (undefined or null), dry and wet, the shader must be byte-identical to the
// baseline; with one it differs and has its own cache key. build(src, real, look, wet). That baseline is 82f4a1c (the commit before the
// looks; it has the wet argument, 10c8390 has not) while it exists, else the merge-base with main
// the shared haze chunk as the stub has it: only its mix line matters (js/passstyle.js hazeKeep looks for it)
const FOG = '/*HAZE*/ gl_FragColor.rgb = mix(gl_FragColor.rgb, hzC, clamp(hzF, 0.0, 0.86)); /*END*/';
function build(src, real, look, wet) {
  const a = src.indexOf('  const ROCK_BAND'), c = src.indexOf('  function terrainMat'), d = src.indexOf('  function roadMat');
  let b = src.indexOf('  const CANOPY'); if (b < 0 || b > c) b = c;      // a baseline from before the canopy constants moved above terrainMat (main) has none
  assert(b > 0 && c >= b && d > c, 'markers');
  const rockDefs = a > 0 && a < b ? src.slice(a, b) : '';
  const code = rockDefs + src.slice(b, d) + '\nreturn terrainMat;';
  const P = new Proxy({}, { get: (_, k) => 'P_' + String(k) });
  const stub = { MeshStandardMaterial: function () { this.userData = {}; }, ShaderChunk: { fog_fragment: FOG } };
  const f = new Function('THREE', 'C', 'v3', 'P', 'MATTE', 'GLSL_NOISE', 'GLSL_GROUND', 'AX', 'GLSL_WET', 'WET', 'wetJS', 'wetV', 'groundGLSL', code);
  const tm = f({ ...stub }, (h) => 'C_' + h, (x) => 'V3(' + x + ')', P, (s) => s, '/*NOISE*/', '/*GROUND*/', { windT: 1 }, '/*WET*/', P, (c) => 'WETJS(' + c + ')', (w) => 'WETV(' + w + ')',
    (Q) => '/*GROUND ' + ['gDeep', 'gWarm', 'gDry'].map((k) => Q[k]).join(' ') + '*/');
  // (since the merge with the weather: terrainMat(box, wet, real); before it terrainMat(box, real). Dry unless wet is given; a look only
  // with the fifth argument, which the baseline does not have)
  const m = arguments.length > 2 ? (look !== undefined ? tm(null, wet || 0, real, undefined, look) : tm(null, wet || 0, real)) : /function terrainMat\(box, wet, real(, alt)?(, look)?\)/.test(src) ? tm(null, 0, real) : tm(null, real);
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <fog_fragment>' };
  m.onBeforeCompile(sh);
  return JSON.stringify([sh.vertexShader, sh.fragmentShader, m.customProgramCacheKey()]);
}
// (Task 7b) the ring's tree line and snow, taken out of a built ring shader: the uniform's declaration, the four lines of the
// two blocks (each must be there exactly once) and the cache key's suffix. A baseline from before Task 7b has none of them
function noAlpine(json) {
  const [vs, fs, key] = JSON.parse(json);
  if (!/uAlt/.test(fs)) return json;
  const once = (s, re, what) => { const n = (s.match(re) || []).length; assert.strictEqual(n, 1, what + ' expected once in the ring shader, found ' + n); return s.replace(re, ''); };
  let f = once(fs, / uniform vec2 uAlt;/g, 'the uAlt uniform');
  f = once(f, /\n {10}float altR = uAlt\.x \+ vW\.y \* uAlt\.y \+ [^\n]*/g, 'the real altitude');
  f = once(f, /\n {10}float tln = smoothstep\([\d.]+, [\d.]+, altR\)[^\n]*/g, 'the tree line');
  f = once(f, /\n {10}g = mix\(g, mix\(V3\(P_rock\), V3\(P_rockLight\), 0\.5 \+ 0\.5 \* rk\), tln\);[^\n]*/g, 'the rock above the tree line');
  f = once(f, /\n {10}float snw = smoothstep\([\d.]+, [\d.]+, altR\) \* smoothstep\([\d.]+, [\d.]+, vWN\.y\);[^\n]*/g, 'the snow weight');
  f = once(f, /\n {10}g = mix\(g, V3\(P_snow\), snw\);[^\n]*/g, 'the snow');
  f = once(f, /\n {10}float psKeep = [\d.]+ \* snw \+ [\d.]+ \* tln \* \(1\.0 - snw\);[^\n]*/g, 'the haze keep');
  f = once(f, /\n {10}float psGrey = [\d.]+ \* tln \* \(1\.0 - snw\);[^\n]*/g, 'the rock\'s grey');
  const kept = 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722))), psGrey);      // (Task 7b: the rock greyer)\n' +
    FOG.replace('clamp(hzF, 0.0, 0.86));', 'clamp(hzF, 0.0, 0.86) * (1.0 - psKeep));      // (Task 7b: snow and rock hold out)');
  assert.strictEqual(f.split(kept).length, 2, 'the ring\'s own haze (the rock greyed by psGrey, the mix cut by psKeep) expected once'); f = f.replace(kept, '#include <fog_fragment>');
  assert(!/altR|tln|uAlt|P_snow|snw|psKeep|psGrey|HAZE/.test(f), 'Task 7b leftovers in the ring shader');
  assert.strictEqual(key, 'ps-terrain5fa'); return JSON.stringify([vs, f, 'ps-terrain5f']);
}
const b0 = srcOf(base), w0 = srcOf('work');
for (const real of [false, 'ring']) {
  const x = build(b0, real), y0 = build(w0, real), y = real === 'ring' ? noAlpine(y0) : y0;
  if (real === false) assert(!/uAlt|altR|P_snow|psKeep|HAZE/.test(y0) && /#include <fog_fragment>/.test(y0), 'the old tracks must not get the tree line, the snow or a haze of their own');
  else assert(y !== y0, 'the ring shader has the tree line and the snow (Task 7b)');
  assert.strictEqual(y, x, 'shader text differs for real=' + real + (real === 'ring' ? ' (besides the tree line and the snow)' : ''));
  console.log('real=' + real + ': identical (' + x.length + ' chars)' + (real === 'ring' ? ' besides the Task 7b tree line and snow (' + (y0.length - y.length) + ' chars more)' : ''));
}
const r1 = build(w0, true); assert(/vRock/.test(r1) && r1 !== build(w0, false)); console.log('real=true differs (has the rock block): ok');
// (Task 7 of the circuits) no look is the old shader, dry and wet; a look changes the palette, adds the surf only with a sea, keys its own program
{
  const bL = srcOf((() => { try { cp.execFileSync('git', ['cat-file', '-e', '82f4a1c^{commit}'], { cwd: root, stdio: 'ignore' }); return '82f4a1c'; } catch (e) { return cp.execFileSync('git', ['merge-base', 'main', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } })());
  const LOOK = { id: 'coast', pal: { gDeep: 'L_gDeep', gWarm: 'L_gWarm', gDry: 'L_gDry', earth: 'L_earth', forestFloor: 'L_forestFloor', rock: 'L_rock', rockLight: 'L_rockLight' }, sea: -12 };
  for (const wet of [0, 1]) {
    const x = build(bL, false, undefined, wet), keyOf = (j) => JSON.parse(j)[2];
    for (const none of [undefined, null]) assert.strictEqual(build(w0, false, none, wet), x, 'no look (' + none + ') must be the baseline shader, wet=' + wet);
    const y = build(w0, false, LOOK, wet), z = build(w0, false, { ...LOOK, sea: null }, wet);
    assert(y !== x && z !== x && y !== z, 'a look changes the shader, the sea adds the surf');
    for (const k of ['gDeep', 'gWarm', 'gDry', 'earth', 'forestFloor', 'rock', 'rockLight']) assert(y.includes('L_' + k) && !y.includes('P_' + k), 'the look\'s ' + k + ' replaces the palette\'s');
    assert(/uSeaY/.test(y) && !/uSeaY/.test(z), 'the surf only with a sea');
    assert.strictEqual(keyOf(y), 'ps-terrain5-coast-sea' + (wet ? '-wet' : '')); assert.strictEqual(keyOf(z), 'ps-terrain5-coast' + (wet ? '-wet' : '')); assert.strictEqual(keyOf(x), 'ps-terrain5' + (wet ? '-wet' : ''));
  }
  console.log('no look: identical dry and wet; look coast: own palette, surf with the sea, own cache keys: ok');
  // the ground's colour function (stubbed above as GROUND): GLSL_GROUND = groundGLSL(P) must be the baseline's GLSL_GROUND string byte for byte
  const groundOf = (src) => {
    const fn = src.indexOf('  const groundGLSL = '), a = fn >= 0 ? fn : src.indexOf('  const GLSL_GROUND = `'), e = src.indexOf('`;', a) + 2;
    if (fn >= 0) assert(src.includes('  const GLSL_GROUND = groundGLSL(P);'), 'GLSL_GROUND must be groundGLSL(P)');
    const code = src.slice(a, e) + (fn >= 0 ? '\nconst GLSL_GROUND = groundGLSL(P);' : ''); assert(a > 0 && /groundCol/.test(code), 'GLSL_GROUND not found');
    const P = new Proxy({}, { get: (_, k) => 'P_' + String(k) });
    return new Function('v3', 'P', 'GLSL_NOISE', code + '\nreturn GLSL_GROUND;')((x) => 'V3(' + x + ')', P, '/*NOISE*/');
  };
  const gB = groundOf(bL), gW = groundOf(w0);
  assert(/groundCol/.test(gW) && /forestM/.test(gW)); assert.strictEqual(gW, gB, 'GLSL_GROUND (groundGLSL(P)) differs from the baseline');
  console.log('GLSL_GROUND = groundGLSL(P): identical to the baseline (' + gW.length + ' chars): ok');
}
// (Task 8 of the circuits) the canyon (a look with bands) must not change the coast: its shader text, dry and wet, with its sea and without,
// is the one of 3d4da00 (the coast before the canyon came) while that commit exists, else the merge-base with main. The canyon's own:
// the banded rock (bandC) in place of the plain rock, its own palette and cache key, no surf; no other look or none has bandC
{
  const bC = srcOf((() => { try { cp.execFileSync('git', ['cat-file', '-e', '3d4da00^{commit}'], { cwd: root, stdio: 'ignore' }); return '3d4da00'; } catch (e) { return cp.execFileSync('git', ['merge-base', 'main', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } })());
  const PAL = { gDeep: 'L_gDeep', gWarm: 'L_gWarm', gDry: 'L_gDry', earth: 'L_earth', forestFloor: 'L_forestFloor', rock: 'L_rock', rockLight: 'L_rockLight' };
  const COAST = { id: 'coast', pal: PAL, sea: -12 }, CANYON = { id: 'canyon', pal: { ...PAL, band1: 'L_band1', band2: 'L_band2', bandPale: 'L_bandPale' }, sea: null, bands: true };
  let n = 0;
  for (const wet of [0, 1]) {
    for (const sea of [-12, null]) for (const bands of [undefined, false]) {
      const x = build(bC, false, { ...COAST, sea }, wet), y = build(w0, false, { ...COAST, sea, bands }, wet);
      assert.strictEqual(y, x, 'the coast\'s shader (sea ' + sea + ', bands ' + bands + ', wet=' + wet + ') must be the one of 3d4da00'); assert(!/bandC/.test(y)); n++;
    }
    const z = build(w0, false, CANYON, wet), keyOf = (j) => JSON.parse(j)[2];
    assert(/vec3 bandC\(vec3 w, float rk\)/.test(z) && /g = mix\(g, bandC\(vW, rk\), steep\);/.test(z), 'the canyon has the banded rock');
    for (const k of ['band1', 'band2', 'bandPale']) assert(z.includes('V3(L_' + k + ')'), 'the canyon\'s ' + k);
    assert(!z.includes('mix(V3(L_rock), V3(L_rockLight), 0.5 + 0.5 * rk), steep)'), 'the canyon\'s steep ground is the banded rock, not the plain');
    assert(!/uSeaY/.test(z), 'no surf without a sea'); assert.strictEqual(keyOf(z), 'ps-terrain5-canyon' + (wet ? '-wet' : ''));
    for (const none of [undefined, null]) assert(!/bandC/.test(build(w0, false, none, wet)), 'no look has no bands');
  }
  console.log('look coast: identical to 3d4da00 (' + n + ' cases: dry and wet, with and without its sea); look canyon: banded rock, own palette and keys: ok');
}
console.log('terrain shader same ok');
