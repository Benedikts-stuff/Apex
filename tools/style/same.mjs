/**
 * @fileoverview Proves that a style change left the code doing the same
 * thing: the files as they are now against a git revision, as syntax trees.
 *
 *   node tools/style/same.mjs [--rev=HEAD] [--tokens] [files...]
 *
 * With no files, every in-scope file that differs from the revision.
 * Comments, layout, quotes, parentheses and trailing commas are not in the
 * tree. Beyond that the trees are compared after the rewrites that
 * tools/style/check.mjs may make, each of which keeps what the code does:
 *   - braces added around a lone statement (`if (a) b;` and `if (a) {b;}`),
 *   - one declaration split into one per variable,
 *   - `let` that is never reassigned made `const` (ESLint's prefer-const;
 *     assigning to a const would throw, and the checks would see it).
 * --tokens is stricter: the token streams must be equal, so only comments
 * and whitespace may differ (for a change that should touch comments only).
 */
import * as acorn from 'acorn';
import {execFileSync} from 'child_process';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

import {inScope} from './scope.mjs';

const ROOT =
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * Parses a file's text as a script (CommonJS, or a classic browser script)
 * or, for .mjs or when that fails, as a module.
 * @param {string} text
 * @param {string} file
 * @return {!Object} The ESTree program.
 */
export function parse(text, file) {
  const opts = {
    ecmaVersion: 'latest',
    allowHashBang: true,
    allowReturnOutsideFunction: true,
  };
  if (!file.endsWith('.mjs')) {
    try {
      return acorn.parse(text, {...opts, sourceType: 'script'});
    } catch (e) {
      // a module after all (import/export in a .js file)
    }
  }
  return acorn.parse(text, {...opts, sourceType: 'module'});
}

const LISTS = {
  Program: 'body',
  BlockStatement: 'body',
  StaticBlock: 'body',
  SwitchCase: 'consequent',
};
const BODIES = {
  IfStatement: ['consequent', 'alternate'],
  ForStatement: ['body'],
  ForInStatement: ['body'],
  ForOfStatement: ['body'],
  WhileStatement: ['body'],
  DoWhileStatement: ['body'],
};

/**
 * A statement list with every multi-variable declaration split in one per
 * variable.
 * @param {!Array<!Object>} list
 * @return {!Array<!Object>}
 */
function split(list) {
  const out = [];
  for (const s of list) {
    const decl = s.type === 'ExportNamedDeclaration' ? s.declaration : s;
    if (decl && decl.type === 'VariableDeclaration' &&
        decl.declarations.length > 1) {
      // (`export const a = 1, b = 2;` splits into one export per variable)
      for (const d of decl.declarations) {
        const one = {...decl, declarations: [d]};
        out.push(decl === s ? one : {...s, declaration: one});
      }
    } else {
      out.push(s);
    }
  }
  return out;
}

/**
 * A lone statement for a body in braces that holds exactly one statement
 * that is not a declaration (which braces would scope).
 * @param {?Object} body
 * @return {?Object}
 */
function unbrace(body) {
  if (!body || body.type !== 'BlockStatement' || body.body.length !== 1) {
    return body;
  }
  const s = body.body[0];
  const scoped = s.type === 'ClassDeclaration' ||
      s.type === 'FunctionDeclaration' ||
      (s.type === 'VariableDeclaration' && s.kind !== 'var');
  return scoped ? body : s;
}

/**
 * The tree without positions and raw text, normalized as described above.
 * @param {*} node
 * @return {*}
 */
export function norm(node) {
  if (Array.isArray(node)) return node.map(norm);
  if (!node || typeof node !== 'object') return node;
  const n = {...node};
  delete n.start;
  delete n.end;
  delete n.loc;
  delete n.range;
  if (n.type === 'Literal') {
    delete n.raw;
    if (n.regex) delete n.value;
    if (typeof n.bigint === 'string') delete n.value;
  }
  if (LISTS[n.type]) n[LISTS[n.type]] = split(n[LISTS[n.type]]);
  for (const k of BODIES[n.type] || []) {
    n[k] = unbrace(n[k]);
  }
  if (n.type === 'VariableDeclaration' && n.kind === 'const') n.kind = 'let';
  const out = {};
  for (const k of Object.keys(n)) {
    out[k] = norm(n[k]);
  }
  return out;
}

/**
 * The tokens of a text, as type and value, without comments.
 * @param {string} text
 * @param {string} file
 * @return {!Array<string>}
 */
function tokens(text, file) {
  const sourceType = file.endsWith('.mjs') ? 'module' : 'script';
  const out = [];
  try {
    for (const t of acorn.tokenizer(text, {
           ecmaVersion: 'latest',
           allowHashBang: true,
           allowReturnOutsideFunction: true,
           sourceType,
         })) {
      out.push(t.type.label + ' ' + JSON.stringify(t.value));
    }
  } catch (e) {
    if (sourceType === 'script') return tokens(text, file + '.mjs');
    throw e;
  }
  return out;
}

/**
 * The first place two normalized trees differ, as a path of keys.
 * @param {*} a
 * @param {*} b
 * @param {string} at
 * @return {?string}
 */
function firstDiff(a, b, at) {
  if (a === b) return null;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) {
    return at + ': ' + JSON.stringify(a) + ' vs ' + JSON.stringify(b);
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const d = firstDiff(a[k], b[k], at + '.' + k);
    if (d) return d;
  }
  return null;
}

const args = process.argv.slice(2);
const rev = (args.find((a) => a.startsWith('--rev=')) || '--rev=HEAD').slice(6);
const strict = args.includes('--tokens');
let files = args.filter((a) => !a.startsWith('--'))
                .map((f) => path.relative(ROOT, path.resolve(f)));
if (!files.length) {
  files = execFileSync(
              'git', ['diff', '--name-only', rev, '--', '*.js', '*.mjs'],
              {cwd: ROOT})
              .toString()
              .trim()
              .split('\n')
              .filter((f) => f && inScope(f));
}
let bad = 0;
for (const f of files) {
  let old;
  try {
    old = execFileSync('git', ['show', rev + ':' + f], {
            cwd: ROOT,
            maxBuffer: 1 << 28,
          }).toString();
  } catch (e) {
    console.log('new  ' + f);
    continue;
  }
  const now = fs.readFileSync(path.join(ROOT, f), 'utf8');
  let why = null;
  try {
    if (strict) {
      const a = tokens(old, f);
      const b = tokens(now, f);
      const i = a.findIndex((t, k) => t !== b[k]);
      if (i >= 0 || a.length !== b.length) {
        const k = i >= 0 ? i : Math.min(a.length, b.length);
        why = 'token ' + k + ': ' + a[k] + ' vs ' + b[k];
      }
    } else {
      why = firstDiff(norm(parse(old, f)), norm(parse(now, f)), 'program');
    }
  } catch (e) {
    why = 'does not parse: ' + e.message;
  }
  if (why) {
    bad++;
    console.log('DIFF ' + f + '\n     ' + why.slice(0, 400));
  } else {
    console.log('same ' + f);
  }
}
console.log(
    bad ? bad + ' of ' + files.length + ' files differ' :
          'all ' + files.length + ' files the same');
process.exit(bad ? 1 : 0);
