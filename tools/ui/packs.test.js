/**
 * @fileoverview Tests that the bike packs are sealed (tools/pack_seal.py,
 * unseal in js/assets.js; required by the CGTrader Royalty Free licence,
 * 21A.3).
 *
 * - Every model in every assets/bike_*.js is marked "enc": 1, as the loader
 *   sees it (the file run as the browser runs it).
 * - None is a glTF as stored: the bytes under its base64 hold no "glTF" magic,
 *   no JSON chunk tag where a glb has it, no glTF JSON.
 * - The unseal in js/assets.js opens each into a valid glb (magic, version 2,
 *   length, chunks, a JSON chunk that parses), and that JSON is the model's
 *   own: nodes, meshes and materials named as in blender/bike_<model>.glb,
 *   the export it was packed from.
 * - Round trip: the opened glb sealed again by tools/pack_seal.py (what
 *   tools/pack_bikes.py writes) gives the pack's line exactly.
 * - Unseal is quick: the time to open each pack in Node is printed (the
 *   largest, assets/bike_gp.js, must stay under 60 ms).
 *
 * Needs Node, and python3 for the round trip. Exits with 1 if any test fails:
 *     node tools/ui/packs.test.js
 */
'use strict';
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const {execFileSync} = require('child_process');
const ROOT = path.resolve(__dirname, '../..');
const files = fs.readdirSync(path.join(ROOT, 'assets'))
                  .filter((f) => /^bike_[a-z0-9]+\.js$/.test(f))
                  .sort();

// The unseal of js/assets.js as it is in the file, cut out between its
// 'seal: begin' and 'seal: end' lines.
const src = fs.readFileSync(path.join(ROOT, 'js/assets.js'), 'utf8');
const part = /\/\* seal: begin[\s\S]*?\/\* seal: end \*\//.exec(src);
assert.ok(part, 'js/assets.js has its seal: begin / seal: end lines');
const {unseal} = new Function(part[0] + '\nreturn { unseal };')();
const open = (b64, name) => {
  const b = Buffer.from(b64, 'base64');
  const u = new Uint8Array(new ArrayBuffer(b.length));
  u.set(b);
  return unseal(u, name);
};

// Each pack run as the browser runs it: what it puts in APEX_PACK.models.
const packs = {};
for (const f of files) {
  const ctx = {window: {}};
  vm.runInNewContext(
      fs.readFileSync(path.join(ROOT, 'assets', f), 'utf8'), ctx);
  packs[f] = ctx.window.APEX_PACK.models;
}
// The JSON of a glb, with its header and chunks checked.
function glbJSON(u) {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  assert.strictEqual(dv.getUint32(0, true), 0x46546C67, 'the glTF magic');
  assert.strictEqual(dv.getUint32(4, true), 2, 'version 2');
  assert.strictEqual(dv.getUint32(8, true), u.byteLength, 'its length field');
  let off = 12;
  let json = null;
  let n = 0;
  while (off < u.byteLength) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    if (n === 0) {
      assert.strictEqual(type, 0x4E4F534A, 'the first chunk is JSON');
      json = JSON.parse(
          Buffer.from(u.buffer, u.byteOffset + off + 8, len).toString('utf8'));
    }
    off += 8 + len;
    n++;
  }
  assert.strictEqual(off, u.byteLength, 'the chunks end at its end');
  return json;
}
const names = (j) => ({
  nodes: (j.nodes || []).map((n) => n.name || ''),
  meshes:
      (j.meshes || []).map((m) => (m.name || '') + ':' + m.primitives.length),
  materials: (j.materials || []).map((m) => m.name || ''),
});

const T = {
  'there are the nine bikes\' packs': () => {
    assert.deepStrictEqual(files.map((f) => f.slice(5, -3)), [
      'corsa600',
      'duetto',
      'fumo',
      'gp',
      'rally',
      'rr',
      'stradav4',
      'supermoto',
      'terra',
    ]);
  },
  'every model of every pack is marked enc 1 (as the loader sees it, and in the file\'s text)':
      () => {
        for (const f of files) {
          const m = packs[f];
          const text = fs.readFileSync(path.join(ROOT, 'assets', f), 'utf8');
          assert.ok(
              Object.keys(m).length >= 10,
              f + ': ' + Object.keys(m).length + ' models');
          for (const [k, e] of Object.entries(m)) {
            assert.strictEqual(e.enc, 1, f + ' ' + k + ' is not marked');
            assert.ok(
                typeof e.glb === 'string' && e.glb.length > 0, f + ' ' + k);
          }
          assert.strictEqual(
              (text.match(/P\.models\[/g) || []).length,
              (text.match(/\{"glb":"[A-Za-z0-9+/=]+","enc":1\};/g) ||
               []).length,
              f + ': a line without the mark');
        }
      },
  'no model is a glTF as stored (base64 and the bytes under it)': () => {
    for (const f of files) {
      for (const [k, e] of Object.entries(packs[f])) {
        const b = Buffer.from(e.glb, 'base64');
        assert.ok(
            !b.includes('glTF'), f + ' ' + k + ': the glTF magic in its bytes');
        assert.ok(
            b.toString('latin1', 16, 20) !== 'JSON' &&
                !b.includes('{"asset"') && !b.includes('"meshes"'),
            f + ' ' + k + ': glTF JSON in its bytes');
        assert.ok(
            !e.glb.startsWith(
                Buffer.from('glTF').toString('base64').slice(0, 5)),
            f + ' ' + k + ': its base64 starts as a glb\'s');
      }
    }
  },
  'unseal opens each into a valid glb, its JSON the model\'s own (as exported from Blender)':
      () => {
        for (const f of files) {
          for (const [k, e] of Object.entries(packs[f])) {
            const j = glbJSON(open(e.glb, k));
            const from =
                path.join(ROOT, 'blender', 'bike_' + k.slice(5) + '.glb');
            assert.strictEqual(
                j.asset && j.asset.version, '2.0', k + ': asset.version');
            assert.ok(fs.existsSync(from), k + ': no ' + from);
            assert.deepStrictEqual(
                names(j), names(glbJSON(new Uint8Array(fs.readFileSync(from)))),
                k + ': its nodes, meshes or materials are not those of ' +
                    path.basename(from));
          }
        }
      },
  'the round trip: opened, then sealed by tools/pack_seal.py, gives each line of the pack':
      () => {
        const plain = {};
        const lines = {};
        for (const f of files) {
          for (const [k, e] of Object.entries(packs[f])) {
            plain[k] = Buffer.from(open(e.glb, k)).toString('base64');
          }
          for (const l of fs.readFileSync(path.join(ROOT, 'assets', f), 'utf8')
                   .split('\n')) {
            const m = /^P\.models\["([^"]+)"\]/.exec(l);
            if (m) lines[m[1]] = l;
          }
        }
        const py =
            'import base64, json, sys\nsys.path.insert(0, sys.argv[1])\nimport pack_seal\n' +
            'd = json.load(sys.stdin)\njson.dump({k: pack_seal.line(k, base64.b64decode(v)) for k, v in d.items()}, sys.stdout)';
        const out = JSON.parse(
            execFileSync(
                'python3', ['-I', '-c', py, path.join(ROOT, 'tools')],
                {input: JSON.stringify(plain), maxBuffer: 1 << 28})
                .toString());
        assert.strictEqual(Object.keys(out).length, Object.keys(lines).length);
        for (const k of Object.keys(lines)) {
          assert.ok(
              out[k] === lines[k],
              k + ': pack_seal.line differs from the pack\'s line');
        }
      },
  'unseal and seal are one XOR: twice gives the bytes back, any length': () => {
    for (const n of [0, 1, 2, 3, 4, 5, 7, 8, 1001]) {
      const a = new Uint8Array(n).map((_, i) => (i * 37 + 11) & 255);
      const b = Uint8Array.from(a);
      unseal(b, 'bike/test_body');
      if (n >= 4) assert.notDeepStrictEqual(b, a);
      unseal(b, 'bike/test_body');
      assert.deepStrictEqual(b, a, 'length ' + n);
    }
    const a = new Uint8Array(64);
    const b = new Uint8Array(64);
    unseal(a, 'bike/a_body');
    unseal(b, 'bike/b_body');
    assert.notDeepStrictEqual(a, b, 'each model its own keystream');
  },
  'unseal is quick (Node; the largest pack, bike_gp.js, under 60 ms)': () => {
    const row = [];
    for (const f of files) {
      const bufs = Object.entries(packs[f]).map(([k, e]) => {
        const b = Buffer.from(e.glb, 'base64');
        const u = new Uint8Array(new ArrayBuffer(b.length));
        u.set(b);
        return [k, u];
      });
      let best = Infinity;
      for (let r = 0; r < 3; r++) {
        const t = process.hrtime.bigint();
        for (const [k, u] of bufs) {
          unseal(u, k);
        }
        best = Math.min(best, Number(process.hrtime.bigint() - t) / 1e6);
      }
      row.push(
          f.slice(5, -3) + ' ' + best.toFixed(1) + ' ms (' +
          (bufs.reduce((s, [, u]) => s + u.length, 0) / 1e6).toFixed(2) +
          ' MB)');
      if (f === 'bike_gp.js') {
        assert.ok(best < 60, 'bike_gp.js: ' + best.toFixed(1) + ' ms');
      }
    }
    console.log('     unseal per pack: ' + row.join(', '));
  },
};
let bad = 0;
for (const [n, f] of Object.entries(T)) {
  try {
    f();
    console.log('ok   ' + n);
  } catch (e) {
    bad++;
    console.log('FAIL ' + n + ': ' + e.message);
  }
}
process.exit(bad ? 1 : 0);
