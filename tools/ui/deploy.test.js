/**
 * @fileoverview Checks that everything the live page needs is deployed.
 *
 * Vercel uploads the folder minus .vercelignore. This applies its rules to
 * every file the page loads and fails on any that would be dropped. The rules
 * have gitignore semantics: a pattern without a slash matches a name at any
 * depth, one with a slash is anchored at the root, a trailing slash matches
 * directories only, the last matching rule wins, '!' re-includes, and nothing
 * is re-included under an excluded directory. And as Vercel walks folders by
 * their bare name, a folder-only re-include ('!x/') does not reopen a folder
 * an earlier rule excludes.
 *
 * The list of files is not kept by hand; it is read from the code:
 * - index.html: its scripts, styles and the pages it links;
 * - js/game.js: the pages the settings open (openLegal), the track pictures
 *   (TRACK_PICS, assets/tracks/<id>.webp);
 * - the pages above: their own local links and styles;
 * - js/assets.js run on the catalogue (js/core.js, js/track.js, the
 *   tracks/*.road.js index.html loads): every bike's file (bikeFile) and every
 *   real track's ground (worldFile);
 * - js/sizes.js: every file the loading screen counts.
 *
 * Runs in Node (exit 1 if a test fails):
 *     node tools/ui/deploy.test.js
 */
'use strict';
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '../..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// ---- .vercelignore as gitignore rules

// A gitignore glob as regular expression source ('**/' any folders, '*' and
// '?' within one name, [...] classes, a backslash escapes).
function globRe(g) {
  let s = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') {
      if (g[i + 2] === '/') {
        s += '(?:.*/)?';
        i += 2;
      } else {
        s += '.*';
        i += 1;
      }
    } else if (c === '*') {
      s += '[^/]*';
    } else if (c === '?') {
      s += '[^/]';
    } else if (c === '[') {
      const j = g.indexOf(']', i + 1);
      if (j < 0) {
        s += '\\[';
      } else {
        s += '[' + g.slice(i + 1, j).replace(/^!/, '^') + ']';
        i = j;
      }
    } else if (c === '\\' && i + 1 < g.length) {
      s += g[++i].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    } else {
      s += c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    }
  }
  return s;
}
// The rules of an ignore file, in order: {neg, dirOnly, anchored, re, src}.
function parseIgnore(text) {
  const rules = [];
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/(?<!\\)\s+$/, '');
    if (!line || line.startsWith('#')) continue;
    let neg = false;
    if (line.startsWith('!')) {
      neg = true;
      line = line.slice(1);
    }
    let dirOnly = false;
    if (line.endsWith('/')) {
      dirOnly = true;
      line = line.slice(0, -1);
    }
    const anchored = line.includes('/');
    if (line.startsWith('/')) line = line.slice(1);
    rules.push({
      neg,
      dirOnly,
      anchored,
      re: new RegExp('^' + globRe(line) + '$'),
      src: (neg ? '!' : '') + line + (dirOnly ? '/' : ''),
    });
  }
  return rules;
}
// The rule that decides one path (a directory or a file; null: none matches).
function decide(rules, p, isDir) {
  let hit = null;
  const base = p.slice(p.lastIndexOf('/') + 1);
  for (const r of rules) {
    if ((!r.dirOnly || isDir) && r.re.test(r.anchored ? p : base)) hit = r;
  }
  return hit;
}
// Why a file would not be uploaded (null: it is uploaded).
function dropped(rules, file) {
  const parts = file.split('/');
  for (let i = 1; i <= parts.length; i++) {
    const p = parts.slice(0, i).join('/');
    const r = decide(rules, p, i < parts.length);
    if (r && !r.neg) {
      return (i < parts.length ? 'its folder ' + p + '/ is excluded by ' :
                                 'excluded by ') +
          r.src;
    }
    // Vercel walks the folders and asks about each one by its name without a
    // trailing slash, so a folder-only re-include ('!assets/tracks/') does not
    // save a folder an earlier rule excludes ('assets/*'): the walk never goes
    // in (seen live).
    if (i < parts.length) {
      const w = decide(rules, p, false);
      if (w && !w.neg) {
        return 'Vercel skips the folder ' + p + ' (excluded by ' + w.src +
            '; a re-include needs no trailing slash)';
      }
    }
  }
  return null;
}

// ---- what the page loads, read from the code
const local = (u) => !/^(?:[a-z]+:|\/\/|#|data:)/i.test(u);
const clean = (u) => u.replace(/[?#].*$/, '').replace(/^\.?\//, '');
// A page's local scripts, styles and links.
function refsOf(html) {
  return [
    ...html.matchAll(
        /<(?:script|link|a|img)\b[^>]*?\b(?:src|href)="([^"]+)"/gi),
  ].map((m) => m[1])
      .filter(local)
      .map(clean);
}
// Every file the page loads, read from the code: file -> where it is asked
// for.
function needed() {
  const need = new Map();
  const add = (f, why) => {
    if (!need.has(f)) need.set(f, why);
  };
  const index = read('index.html');
  add('index.html', 'the page');
  for (const f of refsOf(index)) {
    add(f, 'index.html');
  }
  const game = read('js/game.js');
  for (const m of game.matchAll(/openLegal\('([^']+)'\)/g)) {
    add(clean(m[1]), 'js/game.js openLegal');
  }
  // Pages: their own links and styles (one level is enough, as they only link
  // back and to style.css; still, loop until nothing is new).
  for (let grew = true; grew;) {
    grew = false;
    for (const f of [...need.keys()].filter(
             (f) => f.endsWith('.html') && f !== 'index.html')) {
      if (!fs.existsSync(path.join(ROOT, f))) continue;
      for (const g of refsOf(read(f))) {
        if (!need.has(g)) {
          add(g, f);
          grew = true;
        }
      }
    }
  }
  // The track pictures.
  const tp = /const TRACK_PICS = \[([^\]]*)\]/.exec(game);
  assert(tp, 'no TRACK_PICS in js/game.js');
  assert(
      game.includes('\'assets/tracks/\' + id + \'.webp\''),
      'js/game.js no longer builds \'assets/tracks/\' + id + \'.webp\': update this test');
  for (const m of tp[1].matchAll(/'([a-z0-9]+)'/g)) {
    add('assets/tracks/' + m[1] + '.webp', 'js/game.js trackPic');
  }
  // The bikes' and real tracks' files, from the loader itself.
  const ctx = {console};
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  const run = (f) => vm.runInContext(read(f), ctx, {filename: f});
  run('js/core.js');
  run('js/track.js');
  for (const f of refsOf(index).filter(
           (f) => /^tracks\/[a-z0-9]+\.road\.js$/.test(f))) {
    run(f);
  }
  run('js/assets.js');
  const AX = ctx.AX;
  for (const id of Object.keys(AX.BIKES)) {
    const f = AX.Assets.bikeFile(id);
    if (f) add(f, 'bike ' + id);
  }
  for (const id of Object.keys(AX.TRACKS)) {
    const f = AX.Assets.worldFile(id);
    if (f) add(f, 'track ' + id);
  }
  run('js/sizes.js');
  for (const f of Object.keys(ctx.AX.FILE_SIZES)) {
    add(f, 'js/sizes.js');
  }
  return need;
}

const rules = parseIgnore(read('.vercelignore'));
const T = {
  // The reader itself, on the cases the file uses.
  'the rules read as gitignore: anchored, any depth, directories, last match wins, no re-include under an excluded folder':
      () => {
        const R = parseIgnore(
            'tools/\n*.html\n!index.html\nassets/*\n!assets/pack_*.js\n!assets/keep/\n!assets/open\nx/\n!x/y.js\n');
        assert.strictEqual(dropped(R, 'index.html'), null);
        assert(dropped(R, 'credits.html'));
        assert(dropped(R, 'docs/a.html'), '*.html at any depth');
        assert(dropped(R, 'tools/ui/a.js'), 'a folder rule takes its files');
        assert.strictEqual(dropped(R, 'assets/pack_rider.js'), null);
        assert(dropped(R, 'assets/bike_gp.js'));
        assert(
            dropped(R, 'assets/tracks/a.webp'),
            'assets/* takes the folder assets/tracks/');
        assert(
            dropped(R, 'assets/keep/a.webp'),
            '!assets/keep/ (trailing slash) does not bring the folder back on Vercel');
        assert.strictEqual(
            dropped(R, 'assets/open/a.webp'), null,
            '!assets/open (no slash) brings the folder back');
        assert(
            dropped(R, 'x/y.js'),
            'no file is re-included under an excluded folder');
      },
  'the list of files the page loads is read from the code, and each of them is in the repository':
      () => {
        const need = needed();
        for (const f
                 of ['index.html', 'style.css', 'three.min.js', 'js/game.js',
                     'assets/pack_rider.js', 'assets/bike_fumo.js',
                     'assets/bike_gp.js', 'assets/bike_terra.js',
                     'credits.html', 'impressum.html', 'datenschutz.html',
                     'assets/tracks/waldring.webp',
                     'tracks/kesselberg.world.js']) {
          assert(need.has(f), 'not found in the code: ' + f);
        }
        const missing =
            [...need.keys()].filter((f) => !fs.existsSync(path.join(ROOT, f)));
        assert.deepStrictEqual(
            missing, [], 'asked for but not in the repository');
      },
  'every file the page loads is deployed (.vercelignore drops none of them)':
      () => {
        const need = needed();
        const bad = [];
        for (const [f, why] of need) {
          const d = dropped(rules, f);
          if (d) bad.push(f + ' (' + why + '): ' + d);
        }
        assert.deepStrictEqual(bad, [], 'would be missing on the live site');
      },
  'what is not part of the game stays off the site': () => {
    for (const f
             of ['tools/sizes.js', 'blender/renders/gp_export.json',
                 'lookdev.html', 'soundlab.html', 'README.md', 'serve.py',
                 'assets/amaturen/Left_Clip_On_Assem1.stl',
                 '.superpowers/sdd/x.md']) {
      assert(dropped(rules, f), 'would be uploaded: ' + f);
    }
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
