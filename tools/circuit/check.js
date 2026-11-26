/* APEX circuit check: builds a circuit with only core.js and track.js and checks it against the targets in its def.
     node tools/circuit/check.js <id>      one line per check, "ok|FAIL|skip <name> <value> <target>"; exit 1 when one fails
   The def's targets:  target = { km, relief, icons: [[name, s0, s1, minRise, maxRise, minGrade, maxGrade], ...] }, turns = [[s, 'NAME'], ...].
   Checks that need something a def does not have (no target, no apron yet, no cut) print "skip" and do not fail. */
'use strict';
const { AX } = require('./lib.js');

const fmt = (v) => (typeof v === 'number' ? String(+v.toFixed(3)) : String(v));
const wrapI = (t, i) => ((i % t.n) + t.n) % t.n;

/* is the kerb at sample i on side s the inside or the outside of the bend it belongs to? (+1 inside, -1 outside, 0 no bend to tell by) */
function kerbRole(t, s, i) {
  let kc = 0;
  for (let o = -40; o <= 40; o += 2) { const v = t.k[wrapI(t, i + o)]; if (Math.abs(v) > Math.abs(kc)) kc = v; }
  if (Math.abs(kc) < 1 / 450) return 0;
  return (kc > 0) === (s === 1) ? 1 : -1;
}
const spanOf = (c) => (Array.isArray(c) ? [c[0], c[1]] : [c.s0 != null ? c.s0 : c.from, c.s1 != null ? c.s1 : c.to]);
const sAt = (t, i) => i * t.ds;
const idxAt = (t, s) => wrapI(t, Math.round(s / t.ds));

// the time a bike takes over the samples i0..i1 at the speeds v
const spanTime = (t, v, i0, i1) => { let T = 0; for (let i = i0; i < i1; i++) T += t.ds / Math.max(1, v[wrapI(t, i)]); return T; };

/* the shortest line through [s0, s1] inside the road, the kerbs and the apron: the offsets are pulled straight (2000 passes), the two ends stay on the racing line */
function shortestLine(t, i0, i1) {
  const N = t.n, d = Float32Array.from(t.ld), m = 40, a = i0 - m, b = i1 + m;
  const lim = (s, i) => (t.kerb[s][wrapI(t, i)] ? t.kerbWd[s][wrapI(t, i)] : 0) + (t.apronW ? t.apronW[s][wrapI(t, i)] : 0);
  const lo = [], hi = [];
  for (let i = a; i <= b; i++) { lo.push(-(t.hw + lim(0, i))); hi.push(t.hw + lim(1, i)); }
  const x = []; for (let i = a; i <= b; i++) x.push(d[wrapI(t, i)]);
  for (let p = 0; p < 2000; p++) for (let q = 1; q < x.length - 1; q++) x[q] = Math.max(lo[q], Math.min(hi[q], (x[q - 1] + x[q + 1]) / 2));
  for (let i = a; i <= b; i++) d[wrapI(t, i)] = x[i - a];
  return d;
}

function checkTrack(id) {
  const lines = []; let ok = true;
  const out = (state, name, value, target) => { if (state === 'FAIL') ok = false; lines.push(state + ' ' + name + ' ' + fmt(value) + (target != null ? ' ' + target : '')); };
  const test = (name, pass, value, target) => out(pass ? 'ok' : 'FAIL', name, value, target);
  const skip = (name, why) => lines.push('skip ' + name + ' (' + why + ')');
  if (!AX.TRACKS[id]) { out('FAIL', 'build', 'no such track: ' + id); return { ok, lines }; }
  const def = AX.TRACKS[id], T = def.target;
  let t;
  try { t = new AX.Track(id); } catch (e) { out('FAIL', 'build', e.message); return { ok, lines }; }
  const N = t.n, ds = t.ds;

  if (T && T.km != null) test('length', Math.abs(t.length / 1000 - T.km) <= 0.3, t.length / 1000, T.km + ' +-0.3 km'); else skip('length', 'no def.target.km');
  if (def.turns) test('turns', def.turns.length >= 8 && def.turns.length <= 10, def.turns.length, '8-10'); else skip('turns', 'no def.turns');
  let lo = 1e9, hi = -1e9; if (t.py) for (let i = 0; i < N; i++) { lo = Math.min(lo, t.py[i]); hi = Math.max(hi, t.py[i]); }
  if (T && T.relief != null) test('relief', Math.abs(hi - lo - T.relief) <= 10, hi - lo, T.relief + ' +-10 m'); else skip('relief', 'no def.target.relief');

  // the lap seam: no step in height, no change of kerb or apron across s = 0
  {
    let big = 0, seam = Math.abs(t.py[0] - t.py[N - 1]);
    for (let i = 1; i < N; i++) big = Math.max(big, Math.abs(t.py[i] - t.py[i - 1]));
    let flags = 0; for (let s = 0; s < 2; s++) { if (t.kerb[s][0] !== t.kerb[s][N - 1]) flags++; if (t.apronW && Math.abs(t.apronW[s][0] - t.apronW[s][N - 1]) > 0.5) flags++; }
    test('seam_smooth', seam <= big * 1.5 && flags === 0, seam, '<= ' + fmt(big * 1.5) + ' m, flags ' + flags);
  }

  // kerb widths: inside 2.0-3.0, outside 1.5-2.4, wherever there is a kerb
  {
    let bad = 0, first = null;
    for (let s = 0; s < 2; s++) for (let i = 0; i < N; i++) {
      if (!t.kerb[s][i]) continue;
      const r = kerbRole(t, s, i), w = t.kerbWd[s][i];
      const good = r === 1 ? w >= 2.0 - 1e-3 && w <= 3.0 + 1e-3 : r === -1 ? w >= 1.5 - 1e-3 && w <= 2.4 + 1e-3 : true;
      if (!good) { bad++; if (first == null) first = fmt(sAt(t, i)) + ' m side ' + s + ' ' + (r === 1 ? 'inside' : 'outside') + ' ' + fmt(w); }
    }
    test('kerb_widths', bad === 0, bad, 'inside 2.0-3.0, outside 1.5-2.4' + (first ? ' first at ' + first : ''));
  }

  // the apron behind every outside kerb (5 m), but for 15 m at each end of the kerb where it eases in and out
  if (t.apronW) {
    let bad = 0, first = null; const near = Math.ceil(15 / ds);
    for (let s = 0; s < 2; s++) for (let i = 0; i < N; i++) {
      if (!t.kerb[s][i] || kerbRole(t, s, i) !== -1) continue;
      let end = false; for (let o = -near; o <= near && !end; o++) if (!t.kerb[s][wrapI(t, i + o)]) end = true;
      if (end) continue;
      if (t.apronW[s][i] < 4.9) { bad++; if (first == null) first = fmt(sAt(t, i)) + ' m side ' + s; }
    }
    test('apron_behind_outside', bad === 0, bad, 'apronW >= 4.9' + (first ? ' first at ' + first : ''));
  } else skip('apron_behind_outside', 'needs Task 3');

  // the icons: rise and grade between s0 and s1 (rise signed, negative = drop; grade = the steepest the way the road goes, signed)
  if (T && T.icons) for (const [name, s0, s1, minRise, maxRise, minGrade, maxGrade] of T.icons) {
    const i0 = idxAt(t, s0), i1 = idxAt(t, s1), rise = t.py[wrapI(t, i1)] - t.py[i0];
    let peak = rise >= 0 ? -1e9 : 1e9;
    for (let i = i0; i <= i1; i++) { const g = t.gr[wrapI(t, i)]; peak = rise >= 0 ? Math.max(peak, g) : Math.min(peak, g); }
    test('icon_grades ' + name, rise >= minRise && rise <= maxRise && peak >= minGrade && peak <= maxGrade, 'rise ' + fmt(rise) + ' peak grade ' + fmt(peak), 'rise ' + minRise + '..' + maxRise + ' grade ' + minGrade + '..' + maxGrade);
  } else skip('icon_grades', 'no def.target.icons');

  // the grid: level, straight road, and 150 m before the first swell on the straight after the line
  {
    const sw = def.rough && def.rough.swells;
    if (!sw || !sw.length) skip('grid_clear_of_crest', 'no swells');
    else {
      const sc = def.elev ? t.length / (def.elevLen || 2983) : 1;
      let run = 0; while (run < N && Math.abs(t.k[run]) < 1 / 400) run++;      // the straight after the line
      const straightEnd = run * ds;
      const onStraight = sw.map((e) => e[0] * sc).filter((s) => s > 0 && s <= straightEnd + 1e-6).sort((a, b) => a - b);
      let bad = 0, worst = '';
      for (let n = 0; n < 6; n++) {
        const i = t.gridSlot(n)[3];
        if (!(Math.abs(t.k[i]) < 1 / 400 && Math.abs(t.gr[i]) < 0.03)) { bad++; worst = 'slot ' + n + ' k ' + fmt(t.k[i]) + ' gr ' + fmt(t.gr[i]); continue; }
        if (onStraight.length) { const si = i * ds > t.length / 2 ? i * ds - t.length : i * ds; if (onStraight[0] - si < 150) { bad++; worst = 'slot ' + n + ' only ' + fmt(onStraight[0] - si) + ' m before the crest'; } }
      }
      test('grid_clear_of_crest', bad === 0, bad, 'level, straight, 150 m before the crest' + (worst ? ' (' + worst + ')' : ''));
    }
  }

  // a cut of a chicane must need steering, and must gain 0.2-0.5 s on the strada
  const cuts = def.cut || [];
  if (!cuts.length) { skip('cut_needs_steering', 'no def.cut'); skip('cut_gain', 'no def.cut'); }
  else {
    if (!AX.trackUtil.cutNeedsSteering) skip('cut_needs_steering', 'needs Task 3');
    else for (const c of cuts) { const [s0, s1] = spanOf(c); test('cut_needs_steering ' + fmt(s0) + '-' + fmt(s1), !!AX.trackUtil.cutNeedsSteering(t, s0, s1), '', 'no straight chord stays on road, kerb and apron'); }
    if (!t.apronW) skip('cut_gain', 'needs Task 3');
    else {
      const spec = AX.BIKES.strada, base = t.speedProfile(spec);
      for (const c of cuts) {
        const [s0, s1] = spanOf(c), i0 = idxAt(t, s0), i1 = idxAt(t, s1);
        const d = shortestLine(t, i0, i1), vCut = t.speedProfile(spec, 1, t.lineCurvature(d));
        const gain = spanTime(t, base, i0, i1) - spanTime(t, vCut, i0, i1);
        test('cut_gain ' + fmt(s0) + '-' + fmt(s1), gain >= 0.2 && gain <= 0.5, gain, '0.2-0.5 s');
      }
    }
  }

  lines.push('ok print ' + AX.trackPrint(t));
  return { ok, lines };
}
module.exports = { checkTrack, kerbRole };

if (require.main === module) {
  const id = process.argv[2];
  if (!id) { console.log('usage: node tools/circuit/check.js <id>'); process.exit(2); }
  try { require('../../tracks/roads.js'); } catch (e) { /* the real roads are optional here */ }
  const r = checkTrack(id);
  console.log(r.lines.join('\n'));
  console.log(r.ok ? 'circuit ' + id + ': all checks ok' : 'circuit ' + id + ': FAILED');
  process.exit(r.ok ? 0 : 1);
}
