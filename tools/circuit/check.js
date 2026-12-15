/**
 * @fileoverview Circuit check: builds a circuit with only core.js and
 * track.js and checks it against the targets in its def.
 *
 *     node tools/circuit/check.js <id>
 *
 * Prints one line per check, "ok|FAIL|skip <name> <value> <target>"; exit 1
 * when one fails.
 *
 * The def's targets:
 *     target = {km, relief,
 *               icons: [[name, s0, s1, minRise, maxRise, minGrade,
 *                        maxGrade], ...]}
 *     turns = [[s, 'NAME'], ...]
 *     cut = [[s0, s1], ...]  (metres from the line, the chicane's span)
 *
 * With def.kerbs or def.apron also: every kerb at least 0.8 m inside the
 * barrier (kerb_clear_of_barrier). With def.apron: the apron's end at least
 * 1.2 m inside it (apron_clear_of_barrier), gravel only from 0.5 m behind the
 * apron (gravel_behind_apron) and no apron on a bend's inside outside the cut
 * spans (apron_not_on_inside).
 *
 * Checks that need something a def does not have (no target, no kerbs, no
 * apron, no cut) print "skip" and do not fail.
 */
'use strict';
const {AX} = require('./lib.js');

const fmt = (v) => (typeof v === 'number' ? String(+v.toFixed(3)) : String(v));
const wrapI = (t, i) => ((i % t.n) + t.n) % t.n;

/**
 * Whether the kerb at sample i on side s is on the inside or the outside of
 * the bend it belongs to (the strongest curvature within +-40 samples).
 * @param {!Object} t The built track (AX.Track).
 * @param {number} s The side, 0 or 1.
 * @param {number} i The sample index.
 * @return {number} +1 inside, -1 outside, 0 when there is no bend to tell by
 *     (none tighter than R 450 m).
 */
function kerbRole(t, s, i) {
  let kc = 0;
  for (let o = -40; o <= 40; o += 2) {
    const v = t.k[wrapI(t, i + o)];
    if (Math.abs(v) > Math.abs(kc)) kc = v;
  }
  if (Math.abs(kc) < 1 / 450) return 0;
  return (kc > 0) === (s === 1) ? 1 : -1;
}
const sAt = (t, i) => i * t.ds;
const idxAt = (t, s) => wrapI(t, Math.round(s / t.ds));

// The time [s] a bike takes over the samples i0..i1 at the speeds v [m/s].
const spanTime = (t, v, i0, i1) => {
  let T = 0;
  for (let i = i0; i < i1; i++) {
    T += t.ds / Math.max(1, v[wrapI(t, i)]);
  }
  return T;
};

// The strada's speeds along a line relaxed (AX.trackUtil.relaxLine, then
// smoothed as the racing line) within the bounds lo/hi. With the racing
// line's own bounds the line is the racing line.
const lineSpeeds = (t, lo, hi) => t.speedProfile(
    AX.BIKES.strada, 1,
    t.lineCurvature(
        AX.trackUtil.smoothLoop(AX.trackUtil.relaxLine(t, lo, hi), 3, 2)));

/**
 * Builds the track and runs every check against its def's targets.
 * @param {string} id The track id in AX.TRACKS.
 * @return {{ok: boolean, lines: !Array<string>}} Whether all checks passed,
 *     and one line per check ("ok|FAIL|skip <name> <value> <target>").
 */
function checkTrack(id) {
  const lines = [];
  let ok = true;
  const out = (state, name, value, target) => {
    if (state === 'FAIL') ok = false;
    lines.push(
        state + ' ' + name + ' ' + fmt(value) +
        (target != null ? ' ' + target : ''));
  };
  const test = (name, pass, value, target) =>
      out(pass ? 'ok' : 'FAIL', name, value, target);
  const skip = (name, why) => lines.push('skip ' + name + ' (' + why + ')');
  if (!AX.TRACKS[id]) {
    out('FAIL', 'build', 'no such track: ' + id);
    return {ok, lines};
  }
  const def = AX.TRACKS[id];
  const T = def.target;
  let t;
  try {
    t = new AX.Track(id);
  } catch (e) {
    out('FAIL', 'build', e.message);
    return {ok, lines};
  }
  const N = t.n;
  const ds = t.ds;

  if (T && T.km != null) {
    test(
        'length', Math.abs(t.length / 1000 - T.km) <= 0.3, t.length / 1000,
        T.km + ' +-0.3 km');
  } else {
    skip('length', 'no def.target.km');
  }
  if (def.turns) {
    test(
        'turns', def.turns.length >= 8 && def.turns.length <= 10,
        def.turns.length, '8-10');
  } else {
    skip('turns', 'no def.turns');
  }
  let lo = 1e9;
  let hi = -1e9;
  if (t.py) {
    for (let i = 0; i < N; i++) {
      lo = Math.min(lo, t.py[i]);
      hi = Math.max(hi, t.py[i]);
    }
  }
  if (T && T.relief != null) {
    test(
        'relief', Math.abs(hi - lo - T.relief) <= 10, hi - lo,
        T.relief + ' +-10 m');
  } else {
    skip('relief', 'no def.target.relief');
  }

  // The lap seam: no step in height. With def.kerbs (whose start line sits on
  // a kerb-free straight) also kerb, kerbWd and apronW the same at samples
  // N-1 and 0 on both sides; any difference fails, so a kerb cut at the seam
  // (_despeckle does not wrap) shows.
  {
    let big = 0;
    const seam = Math.abs(t.py[0] - t.py[N - 1]);
    for (let i = 1; i < N; i++) {
      big = Math.max(big, Math.abs(t.py[i] - t.py[i - 1]));
    }
    const diffs = [];
    if (def.kerbs) {
      for (let s = 0; s < 2; s++) {
        for (const k of ['kerb', 'kerbWd', 'apronW']) {
          const a = t[k][s][N - 1];
          const b = t[k][s][0];
          if (a !== b) {
            diffs.push('side ' + s + ' ' + k + ' ' + fmt(a) + ' -> ' + fmt(b));
          }
        }
      }
    }
    const flags = diffs.length;
    test(
        'seam_smooth', seam <= big * 1.5 && flags === 0, seam,
        '<= ' + fmt(big * 1.5) + ' m' +
            (def.kerbs ? ', flags ' + flags +
                     (flags ? ' (' + diffs.join(', ') + ')' : '') :
                         ''));
  }

  // Kerb widths [m]: inside 2.0-3.0, outside 1.5-2.4, wherever there is a
  // kerb (a def with def.kerbs).
  if (!def.kerbs) {
    skip('kerb_widths', 'no def.kerbs');
  } else {
    let bad = 0;
    let first = null;
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < N; i++) {
        if (!t.kerb[s][i]) continue;
        const r = kerbRole(t, s, i);
        const w = t.kerbWd[s][i];
        const good = r === 1 ? w >= 2.0 - 1e-3 && w <= 3.0 + 1e-3 :
            r === -1         ? w >= 1.5 - 1e-3 && w <= 2.4 + 1e-3 :
                               true;
        if (!good) {
          bad++;
          if (first == null) {
            first = fmt(sAt(t, i)) + ' m side ' + s + ' ' +
                (r === 1 ? 'inside' : 'outside') + ' ' + fmt(w);
          }
        }
      }
    }
    test(
        'kerb_widths', bad === 0, bad,
        'inside 2.0-3.0, outside 1.5-2.4' +
            (first ? ' first at ' + first : ''));
  }

  // A kerb never runs into the barrier: wherever there is one, its outer edge
  // at least 0.8 m inside it. Checked with def.kerbs, or with def.apron (the
  // Waldring keeps its old kerbs; only its barriers moved out).
  if (!def.kerbs && !def.apron) {
    skip('kerb_clear_of_barrier', 'no def.kerbs or def.apron');
  } else {
    let bad = 0;
    let worst = 1e9;
    let first = null;
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < N; i++) {
        if (!t.kerb[s][i]) continue;
        const room = t.bar[s][i] - t.kerbEdge(s, i);
        worst = Math.min(worst, room);
        if (room < 0.8 - 1e-6) {
          bad++;
          if (first == null) first = fmt(sAt(t, i)) + ' m side ' + s;
        }
      }
    }
    test(
        'kerb_clear_of_barrier', bad === 0, bad,
        'bar - kerbEdge >= 0.8 (least ' + fmt(worst) + ')' +
            (first ? ' first at ' + first : ''));
  }

  // The apron (5 m) behind every outside kerb, but for 15 m at each end of
  // the kerb where it eases in and out. There is none on a bend's inside
  // right there (apexIn: k smoothed over +-5 m, two passes, tighter than
  // R 60 m toward that side; not in a def.cut span or within 15 m of one), so
  // none is expected there and for 15 m round it either.
  const near = Math.ceil(15 / ds);
  const kl = AX.trackUtil.smoothLoop(t.k, 5, 2);
  const cutNear = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (t.cutAt(i)) {
      for (let o = -near; o <= near; o++) {
        cutNear[wrapI(t, i + o)] = 1;
      }
    }
  }
  const apexIn = (s, i) =>
      !cutNear[i] && Math.abs(kl[i]) > 1 / 60 && (kl[i] > 0) === (s === 1);
  if (def.apron) {
    let bad = 0;
    let first = null;
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < N; i++) {
        if (!t.kerb[s][i] || kerbRole(t, s, i) !== -1) continue;
        let end = false;
        for (let o = -near; o <= near && !end; o++) {
          const j = wrapI(t, i + o);
          if (!t.kerb[s][j] || apexIn(s, j)) end = true;
        }
        if (end) continue;
        if (t.apronW[s][i] < 4.9) {
          bad++;
          if (first == null) first = fmt(sAt(t, i)) + ' m side ' + s;
        }
      }
    }
    test(
        'apron_behind_outside', bad === 0, bad,
        'apronW >= 4.9' + (first ? ' first at ' + first : ''));
    // The apron's end at least 1.2 m inside the barrier, and gravel only
    // behind it (from 0.5 m past its end).
    let bc = 0;
    let gb = 0;
    let least = 1e9;
    let fc = null;
    let fg = null;
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < N; i++) {
        const a = t.apronW[s][i];
        if (!(a > 0)) continue;
        const end = t.kerbEdge(s, i) + a;
        const room = t.bar[s][i] - end;
        least = Math.min(least, room);
        if (room < 1.2 - 1e-4) {
          bc++;
          if (fc == null) fc = fmt(sAt(t, i)) + ' m side ' + s;
        }
        if (t.g0[s][i] > 0 && t.g0[s][i] < end + 0.5 - 1e-4) {
          gb++;
          if (fg == null) fg = fmt(sAt(t, i)) + ' m side ' + s;
        }
      }
    }
    test(
        'apron_clear_of_barrier', bc === 0, bc,
        'bar - apron end >= 1.2 (least ' + fmt(least) + ')' +
            (fc ? ' first at ' + fc : ''));
    test(
        'gravel_behind_apron', gb === 0, gb,
        'g0 >= apron end + 0.5' + (fg ? ' first at ' + fg : ''));
    // No apron on a bend's inside right there (apexIn), except in the def.cut
    // spans and 15 m round them, where the inside is meant to have one.
    {
      let ib = 0;
      let fi = null;
      let most = 0;
      for (let s = 0; s < 2; s++) {
        for (let i = 0; i < N; i++) {
          if (apexIn(s, i) && t.apronW[s][i] > 0) {
            ib++;
            most = Math.max(most, t.apronW[s][i]);
            if (fi == null) fi = fmt(sAt(t, i)) + ' m side ' + s;
          }
        }
      }
      test(
          'apron_not_on_inside', ib === 0, ib,
          'apronW 0 where the bend is tighter than R 60 m toward it, outside the cut spans' +
              (fi ? ' first at ' + fi + ', most ' + fmt(most) : ''));
    }
  } else {
    skip('apron_behind_outside', 'no def.apron');
    skip('apron_clear_of_barrier', 'no def.apron');
    skip('gravel_behind_apron', 'no def.apron');
    skip('apron_not_on_inside', 'no def.apron');
  }

  // The icons: rise and grade between s0 and s1 (rise [m] signed, negative =
  // drop; grade = the steepest the way the road goes, signed).
  if (T && T.icons) {
    for (const [name, s0, s1, minRise, maxRise, minGrade, maxGrade] of T
             .icons) {
      // A span across the seam runs on past N.
      const i0 = idxAt(t, s0);
      const i1 = idxAt(t, s1) + (idxAt(t, s1) < i0 ? N : 0);
      const rise = t.py[wrapI(t, i1)] - t.py[i0];
      let peak = rise >= 0 ? -1e9 : 1e9;
      for (let i = i0; i <= i1; i++) {
        const g = t.gr[wrapI(t, i)];
        peak = rise >= 0 ? Math.max(peak, g) : Math.min(peak, g);
      }
      test(
          'icon_grades ' + name,
          rise >= minRise && rise <= maxRise && peak >= minGrade &&
              peak <= maxGrade,
          'rise ' + fmt(rise) + ' peak grade ' + fmt(peak),
          'rise ' + minRise + '..' + maxRise + ' grade ' + minGrade + '..' +
              maxGrade);
    }
  } else {
    skip('icon_grades', 'no def.target.icons');
  }

  // The grid: level, straight road, and 150 m before the first swell on the
  // straight after the line.
  {
    const sw = def.rough && def.rough.swells;
    if (!sw || !sw.length) {
      skip('grid_clear_of_crest', 'no swells');
    } else {
      const sc = def.elev ? t.length / (def.elevLen || 2983) : 1;
      // The straight after the line.
      let run = 0;
      while (run < N && Math.abs(t.k[run]) < 1 / 400) {
        run++;
      }
      const straightEnd = run * ds;
      const onStraight = sw.map((e) => e[0] * sc)
                             .filter((s) => s > 0 && s <= straightEnd + 1e-6)
                             .sort((a, b) => a - b);
      let bad = 0;
      let worst = '';
      for (let n = 0; n < 6; n++) {
        const i = t.gridSlot(n)[3];
        if (!(Math.abs(t.k[i]) < 1 / 400 && Math.abs(t.gr[i]) < 0.03)) {
          bad++;
          worst = 'slot ' + n + ' k ' + fmt(t.k[i]) + ' gr ' + fmt(t.gr[i]);
          continue;
        }
        if (onStraight.length) {
          const si = i * ds > t.length / 2 ? i * ds - t.length : i * ds;
          if (onStraight[0] - si < 150) {
            bad++;
            worst = 'slot ' + n + ' only ' + fmt(onStraight[0] - si) +
                ' m before the crest';
          }
        }
      }
      test(
          'grid_clear_of_crest', bad === 0, bad,
          'level, straight, 150 m before the crest' +
              (worst ? ' (' + worst + ')' : ''));
    }
  }

  // A cut of a chicane must still bend, and must gain 0.2-0.5 s on the
  // strada. The cut line: relaxed with its bounds widened over the span to
  // the road, kerb and apron (0.5 m short of their edge, as surfaceAt has
  // them: RUNOFF out to kerbEdge + apronW where there is a kerb or an apron,
  // else grass from the road's edge; elsewhere the racing line's bounds, 1.5 m
  // inside the road).
  // cut_still_bends: inside the span it still turns at least 1/60 [1/m]
  // (R 60 m) both ways, one for each of the chicane's bends (the cut does not
  // straighten the chicane out).
  // cut_gain: its time against the racing line's, over the span and 80 m
  // either side of it (the braking before, the drive out).
  const cuts = def.cut || [];
  if (!cuts.length) {
    skip('cut_still_bends', 'no def.cut');
    skip('cut_gain', 'no def.cut');
  } else {
    const m = Math.round(80 / ds);
    const lo = new Float64Array(N).fill(-(t.hw - 1.5));
    const hi = new Float64Array(N).fill(t.hw - 1.5);
    const vBase = lineSpeeds(t, lo, hi);
    const U = AX.trackUtil;
    const edge = (s, j) => (
        t.kerb[s][j] || t.apronW[s][j] > 0 ? t.kerbEdge(s, j) + t.apronW[s][j] :
                                             t.hw);
    for (const [s0, s1] of cuts) {
      const i0 = idxAt(t, s0);
      const i1 = idxAt(t, s1) + (idxAt(t, s1) < idxAt(t, s0) ? N : 0);
      const wlo = Float64Array.from(lo);
      const whi = Float64Array.from(hi);
      for (let i = i0; i <= i1; i++) {
        const j = wrapI(t, i);
        wlo[j] = Math.min(lo[j], -(edge(0, j) - 0.5));
        whi[j] = Math.max(hi[j], edge(1, j) - 0.5);
      }
      const kCut =
          t.lineCurvature(U.smoothLoop(U.relaxLine(t, wlo, whi), 3, 2));
      let kR = 0;
      let kL = 0;
      for (let i = i0; i <= i1; i++) {
        const k = kCut[wrapI(t, i)];
        kR = Math.max(kR, k);
        kL = Math.max(kL, -k);
      }
      const rad = (k) => fmt(1 / Math.max(k, 1e-6));
      test(
          'cut_still_bends ' + fmt(s0) + '-' + fmt(s1),
          kR >= 1 / 60 && kL >= 1 / 60,
          'tightest right ' + rad(kR) + ' m, left ' + rad(kL) + ' m',
          'both <= 60 m');
      const gain = spanTime(t, vBase, i0 - m, i1 + m) -
          spanTime(t, t.speedProfile(AX.BIKES.strada, 1, kCut), i0 - m, i1 + m);
      test(
          'cut_gain ' + fmt(s0) + '-' + fmt(s1), gain >= 0.2 && gain <= 0.5,
          gain, '0.2-0.5 s');
    }
  }

  lines.push('ok print ' + AX.trackPrint(t));
  return {ok, lines};
}
module.exports = {
  checkTrack,
  kerbRole,
};

if (require.main === module) {
  const id = process.argv[2];
  if (!id) {
    console.log('usage: node tools/circuit/check.js <id>');
    process.exit(2);
  }
  try {
    require('../../tracks/roads.js');
  } catch (e) { /* the real roads are optional here */
  }
  const r = checkTrack(id);
  console.log(r.lines.join('\n'));
  console.log(
      r.ok ? 'circuit ' + id + ': all checks ok' :
             'circuit ' + id + ': FAILED');
  process.exit(r.ok ? 0 : 1);
}
