/**
 * @fileoverview Physics tests: runs the catalogue of manoeuvres.
 *
 *     node tools/phys/run.js alt          print the results of the old physics
 *     node tools/phys/run.js alt --write  ... and store them as the reference
 *                                         (tools/phys/ref_alt.json)
 *     node tools/phys/run.js alt --check  compare against the stored
 *                                         reference (must be identical)
 *
 * Options: --only=accel,brake  --bikes=corsa,strada  --pass (adds the AI climb
 * of the pass, slow).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const {M, BIKES} = require('./manoeuvres.js');
const L = require('./lib.js');
const args = process.argv.slice(2);
const eng = args.find((a) => !a.startsWith('--')) || 'alt';
const opt = (k) => {
  const a = args.find((x) => x.startsWith('--' + k));
  return a ? (a.includes('=') ? a.split('=')[1] : true) : null;
};
const only = opt('only') ? opt('only').split(',') : Object.keys(M);
const bikes = opt('bikes') ? opt('bikes').split(',') : BIKES;
const REF = path.join(__dirname, 'ref_' + eng + '.json');
if (!L.ENGINES[eng]) {
  console.error('engine "' + eng + '" is not available');
  process.exit(2);
}

const out = {};
for (const id of only) {
  out[id] = {};
  for (const b of bikes) {
    if (id === 'aiLap') {
      out[id][b] = {kiefern: M.aiLap(eng, b, 'kiefern')};
      if (opt('pass')) out[id][b].pass = M.aiLap(eng, b, 'pass');
    } else if (id === 'keysLap') {
      out[id][b] = {
        pass: M.keysLap(eng, b, 'pass'),
        kiefern: M.keysLap(eng, b, 'kiefern'),
      };
    } else {
      out[id][b] = M[id](eng, b);
    }
  }
}
// Keyboard identity run: a fixed sequence of key presses on the Kiefernring;
// the hash covers every step.
if (!opt('only')) {
  const keysAt = (t) => {
    const p = Math.floor(t / 0.7) % 9;
    return {
      analog: false,
      steerAnalog: false,
      leanAssist: true,
      autoHang: true,
      throttle: p !== 4 && p !== 8 ? 1 : 0,
      brake: p === 4 ? 1 : 0,
      rearBrake: p === 8 ? 1 : 0,
      steer: p === 2 || p === 3 ? 1 :
          p === 6               ? -1 :
                                  0,
      bodyY: p === 5 ? -1 : 0,
    };
  };
  out.keysHash = {};
  for (const b of bikes) {
    for (const as of ['easy', 'pro']) {
      const o = L.run(
          eng, b,
          {assist: as, track: 'kiefern', T: 40, through: true, script: keysAt});
      out.keysHash[b + '_' + as] =
          L.hash(o.tr) + (o.crash ? ' ' + o.crash.type + '@' + o.crash.t : '');
    }
  }
}
const text = JSON.stringify(out, null, 1);
if (opt('write')) {
  fs.writeFileSync(REF, text + '\n');
  console.log('reference written:', path.relative(process.cwd(), REF));
} else if (opt('check')) {
  const ref = fs.readFileSync(REF, 'utf8').trim();
  if (ref === text) {
    console.log('identical to the reference');
  } else {
    console.log('DIFFERENT from the reference');
    const a = ref.split('\n');
    const b = text.split('\n');
    let n = 0;
    for (let i = 0; i < Math.max(a.length, b.length) && n < 20; i++) {
      if (a[i] !== b[i]) {
        console.log(' ref', a[i], '\n now', b[i]);
        n++;
      }
    }
    process.exit(1);
  }
} else {
  console.log(text);
}
