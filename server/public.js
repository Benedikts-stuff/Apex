/**
 * @fileoverview APEX hosting: which files of the repo the public may load.
 *
 * The same set .vercelignore let Vercel serve. Everything else (tools/,
 * supabase/, the plans, api/ (run as functions, never served as files),
 * server/ itself, .git) answers 404, wherever the server runs. Used by
 * server/server.js (what it serves) and server/precompress.js (what goes into
 * the image's compressed copies).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT_FILES = new Set([
  'index.html',
  'impressum.html',
  'datenschutz.html',
  'credits.html',
  'style.css',
  'three.min.js',
  'CREDITS.md',
  'tracks/LICENSE-DATA.md',
  'robots.txt',
  'sitemap.xml',
  'og.jpg',
  // The site icon (tab, search results, home screen).
  'favicon.ico',
  'favicon.svg',
  'favicon-96.png',
  'favicon-192.png',
  'apple-touch-icon.png',
  // The about pages (search engines read these; the game is one canvas).
  'about.html',
  'kesselberg.html',
  'oberjoch.html',
  'pages.css',
]);
// Never public anywhere below the folders that follow, as in .vercelignore.
const NEVER = /\.(md|py|html|png|pdf|mp3|wav|blend|blend1|command|map)$/i;
/**
 * Whether the public may load a file.
 * @param {string} rel The file's path relative to the repo root (either
 *     separator).
 * @return {boolean} True for a public file.
 */
function isPublic(rel) {
  rel = rel.split(path.sep).join('/');
  if (ROOT_FILES.has(rel)) return true;
  if (rel.split('/').some((p) => p.startsWith('.') || p === '')) return false;
  if (NEVER.test(rel)) return false;
  if (/^js\/.+\.js$/.test(rel) || /^tracks\/[^/]+\.js$/.test(rel)) return true;
  // The packs, the bikes, the garage: every script at the top of assets/.
  if (/^assets\/[^/]+\.js$/.test(rel)) return true;
  if (/^assets\/tracks\/[^/]+\.(webp|jpg|jpeg)$/.test(rel)) return true;
  // The about pages' pictures.
  if (/^img\/[^/]+\.(webp|jpg|jpeg)$/.test(rel)) return true;
  return false;
}
/**
 * Every public file under root.
 * @param {string} root The repo root.
 * @return {!Array<string>} Paths relative to root with '/', sorted.
 */
function list(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(
             path.join(root, dir), {withFileTypes: true})) {
      const rel = dir ? dir + '/' + e.name : e.name;
      if (e.isDirectory()) {
        if (!dir && !['js', 'tracks', 'assets', 'img'].includes(e.name)) {
          continue;
        }
        if (dir === 'assets' && e.name !== 'tracks') continue;
        walk(rel);
      } else if (e.isFile() && isPublic(rel)) {
        out.push(rel);
      }
    }
  };
  walk('');
  return out.sort();
}
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};
/**
 * @param {string} rel A file's path.
 * @return {string} Its Content-Type, by extension.
 */
const typeOf = (rel) =>
    TYPES[path.extname(rel).toLowerCase()] || 'application/octet-stream';
/**
 * @param {string} rel A file's path.
 * @return {boolean} Whether it is text worth compressing.
 */
const compressible = (rel) => /\.(html|js|css|md|json|txt|xml|svg)$/i.test(rel);
module.exports = {
  isPublic,
  list,
  typeOf,
  compressible,
};
