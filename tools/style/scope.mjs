/**
 * @fileoverview Which files follow the Google JavaScript style guide: every
 * .js and .mjs file git tracks, except the ones below. Shared by
 * eslint.config.mjs and tools/style/check.mjs.
 */
import path from 'path';

/**
 * Not ours, data, or written by a tool (formatting them by hand would be
 * undone by the next run of that tool).
 * @const {!Array<string>}
 */
export const IGNORE = [
  'three.min.js',
  'js/vendor/**',
  'assets/**',       // model packs (tools/pack_*.py)
  'tracks/**',       // real-road bakes (tools/realroad/)
  'js/physv.js',     // tools/physv.js
  'js/sizes.js',     // tools/sizes.js
  'js/profiles.js',  // tools/phys/profiles.js
  '_alpha_backup/**',
  '_stash/**',
  '**/node_modules/**',
];

/**
 * Files still in their old style, taken in one by one. Empty once done.
 * @const {!Array<string>}
 */
export const NOT_YET = [
  // The physics files: hashed whole into the physics fingerprint (api/_lib.js
  // PHYSICS), so they move over last, in one go with js/physv.js.
  'js/core.js',
  'js/track.js',
  'js/input.js',
  'js/physics.js',
  'js/replay.js',
  'goatcounter-dashboard/**',
];

/**
 * The tools that apply the style, which are already in it.
 * @const {!Array<string>}
 */
export const ALWAYS = ['eslint.config.mjs', 'tools/style/**'];

/**
 * Whether a repo path is one the style applies to.
 * @param {string} file A path relative to the repo root.
 * @return {boolean}
 */
export function inScope(file) {
  if (!/\.m?js$/.test(file)) return false;
  const hit = (globs) => globs.some((g) => path.matchesGlob(file, g));
  if (hit(ALWAYS)) return true;
  return !hit(IGNORE) && !hit(NOT_YET);
}
