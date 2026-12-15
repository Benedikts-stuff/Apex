/**
 * @fileoverview APEX hosting: compresses the game files ahead, once per image
 * (server/Dockerfile).
 *
 * Brotli at its best (11) and gzip -9, so a first visit's ~33 MB go out as
 * small as they get without the server spending a CPU second on them per
 * visitor. Files of 512 bytes or less are skipped. Writes <out>/<file>.br,
 * <out>/<file>.gz and <out>/manifest.json (each file's sha256: server/server.js
 * uses a compressed copy only while the file is unchanged).
 *
 *     node server/precompress.js [root] [out]
 *
 * Defaults: root is the repo, out is <root>/.precompressed.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const pub = require('./public.js');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const OUT = path.resolve(process.argv[3] || path.join(ROOT, '.precompressed'));
// raw, br, gz: total bytes before and after
const manifest = {};
let raw = 0;
let br = 0;
let gz = 0;
for (const rel of pub.list(ROOT)) {
  if (!pub.compressible(rel)) continue;
  const buf = fs.readFileSync(path.join(ROOT, rel));
  if (buf.length <= 512) continue;
  const b = zlib.brotliCompressSync(buf, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
      [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length,
    },
  });
  const g = zlib.gzipSync(buf, {level: 9});
  fs.mkdirSync(path.dirname(path.join(OUT, rel)), {recursive: true});
  fs.writeFileSync(path.join(OUT, rel + '.br'), b);
  fs.writeFileSync(path.join(OUT, rel + '.gz'), g);
  manifest[rel] = crypto.createHash('sha256').update(buf).digest('hex');
  raw += buf.length;
  br += b.length;
  gz += g.length;
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest));
const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
console.log(`precompressed ${Object.keys(manifest).length} files: ${
    mb(raw)} -> br ${mb(br)}, gzip ${mb(gz)}`);
