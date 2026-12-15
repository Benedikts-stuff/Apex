/**
 * @fileoverview Checks (or fixes) the Google JavaScript style of the repo.
 *
 *   npm run style                 clang-format and ESLint, no changes
 *   npm run style:fix [files]     apply both until nothing changes
 *
 * The layout is clang-format's (.clang-format), the rest ESLint's
 * (eslint.config.mjs); the files in scope are in tools/style/scope.mjs. A fix
 * only reformats and rewrites code in ways that keep it doing the same thing;
 * tools/style/same.mjs proves that against a git revision.
 */
import {execFileSync} from 'child_process';
import crypto from 'crypto';
import {ESLint} from 'eslint';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

import {inScope} from './scope.mjs';

const ROOT =
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CLANG = path.join(ROOT, 'node_modules/.bin/clang-format');

/**
 * The files in scope: the ones given, or every one git tracks.
 * @param {!Array<string>} args Paths from the command line.
 * @return {!Array<string>}
 */
function filesOf(args) {
  const all = args.length ?
      args.map((f) => path.relative(ROOT, path.resolve(f))) :
      execFileSync('git', ['ls-files', '*.js', '*.mjs'], {cwd: ROOT})
          .toString()
          .trim()
          .split('\n');
  return all.filter(inScope);
}

/**
 * A hash of the files' contents, to see when a fix pass changed nothing.
 * @param {!Array<string>} files
 * @return {string}
 */
function hashOf(files) {
  const h = crypto.createHash('sha256');
  for (const f of files) {
    h.update(fs.readFileSync(path.join(ROOT, f)));
  }
  return h.digest('hex');
}

/**
 * Runs clang-format on the files, in batches.
 * @param {!Array<string>} files
 * @param {!Array<string>} flags
 * @return {boolean} Whether it exited cleanly for every batch.
 */
function clang(files, flags) {
  let ok = true;
  for (let i = 0; i < files.length; i += 50) {
    try {
      execFileSync(
          CLANG, [...flags, ...files.slice(i, i + 50)],
          {cwd: ROOT, stdio: 'inherit'});
    } catch (e) {
      ok = false;
    }
  }
  return ok;
}

const fix = process.argv.includes('--fix');
const files = filesOf(process.argv.slice(2).filter((a) => a !== '--fix'));
const eslint = new ESLint({cwd: ROOT, fix, warnIgnored: false});
let ok = true;
if (fix) {
  // clang-format and ESLint's fixes feed each other (a brace added by ESLint
  // is laid out by clang-format, a literal clang-format wrapped gets its
  // trailing comma from ESLint): repeat until a pass changes nothing.
  for (let pass = 0; pass < 6; pass++) {
    const before = hashOf(files);
    clang(files, ['-i']);
    await ESLint.outputFixes(await eslint.lintFiles(files));
    if (hashOf(files) === before) break;
  }
}
ok = clang(files, ['--dry-run', '--Werror']) && ok;
const results = await eslint.lintFiles(files);
const text = (await eslint.loadFormatter('stylish')).format(results);
if (text) console.log(text);
if (results.some((r) => r.errorCount > 0)) ok = false;
console.log(ok ? 'style: ' + files.length + ' files ok' : 'style: FAILED');
process.exit(ok ? 0 : 1);
