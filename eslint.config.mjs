/**
 * @fileoverview ESLint for the Google JavaScript style guide: the rules that
 * are about code rather than layout (clang-format does the layout; see
 * .clang-format). Development only: `npm run style`.
 */
import stylistic from '@stylistic/eslint-plugin';
import jsdoc from 'eslint-plugin-jsdoc';
import globals from 'globals';

import google from './tools/style/eslint-google.mjs';
import {ALWAYS, IGNORE, NOT_YET} from './tools/style/scope.mjs';

/**
 * The public surface that needs JSDoc (Google style 7): classes, functions
 * hung on the game's namespace `AX`, and exported functions.
 * @const {!Array<string>}
 */
const PUBLIC = [
  'ClassDeclaration',
  'ExportNamedDeclaration > FunctionDeclaration',
  'ExportDefaultDeclaration > FunctionDeclaration',
  'Program > ExpressionStatement > AssignmentExpression' +
      '[left.object.name="AX"] > :function',
  'ExpressionStatement > AssignmentExpression[left.object.name="AX"]' +
      '[left.property.type="Identifier"] > :function',
  'AssignmentExpression[left.object.name="module"]' +
      '[left.property.name="exports"] > :function',
];

export default [
  {
    // ('dir/**/*' rather than 'dir/**', so that ALWAYS can take files back)
    ignores: [
      ...IGNORE,
      ...NOT_YET.map((p) => p.replace(/\/\*\*$/, '/**/*')),
      ...ALWAYS.map((p) => '!' + p.replace(/\/\*\*$/, '/**/*')),
    ],
  },
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: {...globals.browser, ...globals.node, THREE: 'readonly'},
    },
    linterOptions: {reportUnusedDisableDirectives: 'error'},
    plugins: {'@stylistic': stylistic, jsdoc, google},
    settings: {
      jsdoc: {
        mode: 'closure',
        tagNamePreference: {
          file: 'fileoverview',
          constant: 'const',
          returns: 'return',
        },
      },
    },
    rules: {
      // 5.1 Local variable declarations: const and let, one per declaration.
      'no-var': 'error',
      'prefer-const': ['error', {destructuring: 'all'}],
      'one-var': ['error', {var : 'never', let : 'never', const : 'never'}],
      // 4.1.1 Braces are used for all control structures.
      'google/curly': 'error',
      // 5.2.1, 5.3.1 Trailing commas in multi-line array and object literals.
      '@stylistic/comma-dangle': [
        'error',
        {
          arrays: 'always-multiline',
          objects: 'always-multiline',
          imports: 'always-multiline',
          exports: 'always-multiline',
          functions: 'never',
        },
      ],
      // 5.2.2, 5.3.2 No Array or Object constructors.
      'no-array-constructor': 'error',
      'no-object-constructor': 'error',
      // 5.11 Disallowed features.
      'no-with': 'error',
      'no-new-wrappers': 'error',
      // 7 JSDoc on the public surface, with Closure types.
      'jsdoc/require-jsdoc': [
        'error',
        {
          require: {FunctionDeclaration: false},
          contexts: PUBLIC,
          // (a fix would only add an empty block, which says nothing)
          enableFixer: false,
        },
      ],
      'jsdoc/valid-types': 'error',
      'jsdoc/check-param-names': 'error',
      'jsdoc/require-param-type': 'error',
      'jsdoc/require-returns-type': 'error',
      'jsdoc/check-tag-names': 'error',
      'jsdoc/no-undefined-types': 'off',
    },
  },
  {
    files: ['**/*.mjs', 'eslint.config.mjs'],
    languageOptions: {sourceType: 'module'},
  },
];
