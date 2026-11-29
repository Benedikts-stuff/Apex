"""Fit the FUMO's synth voice to the recordings' colour (tools/sound/analyze.py): render steady voices at the middle of each band of revs
(tools/sound/render_voice.js), measure them the same way, and search the tune knobs coordinate by coordinate (each x1.4 and /1.4, kept when
the mean band difference in dB gets smaller). Run with Blender's Python (numpy), isolated:
  <blender python> -I tools/sound/fit.py rec.json out_tune.json [rounds]"""
import sys, os, json, subprocess, tempfile, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import analyze

KNOBS = ['boom', 'bark', 'barkHz', 'crack', 'edge', 'edgeHz', 'dullHz', 'low', 'intake', 'rasp', 'top', 'hiss', 'vnoise']
CORE = json.loads(subprocess.check_output(['node', '-e', "global.window=global;require('%s/../../js/core.js');process.stdout.write(JSON.stringify(AX.BIKES.fumo.engine.multi.tune))" % HERE]))

def render_measure(tune, rec, tmp):
    err, n = 0.0, 0
    for key, b in rec['bins'].items():
        lo, hi = map(int, key.split('-')); rpm = (lo + hi) / 2; fn = os.path.join(tmp, 'v.wav')
        subprocess.check_call(['node', os.path.join(HERE, 'render_voice.js'), 'fumo', fn, '--rpm=%d' % rpm, '--thr=1', '--sec=1.5', '--tune=' + json.dumps(tune)], stdout=subprocess.DEVNULL)
        m = analyze.measure([fn], rpm)
        if key not in m: continue
        d = np.abs(np.array(m[key]['bands'])[:-2] - np.array(b['bands'])[:-2]); w = min(1.0, b['n'] / 100) + 0.3      # bins with few frames count less
        err += w * d.mean(); n += w
    return err / max(n, 1e-9)

if __name__ == '__main__':
    rec = json.load(open(sys.argv[1])); out = sys.argv[2]; rounds = int(sys.argv[3]) if len(sys.argv) > 3 else 2
    tmp = tempfile.mkdtemp(); tune = {k: CORE.get(k, 0) for k in KNOBS}
    best = render_measure(tune, rec, tmp); print('start', round(best, 3), flush=True)
    for r in range(rounds):
        for k in KNOBS:
            for f in (1.4, 1 / 1.4):
                t2 = dict(tune); t2[k] = round((t2[k] or (0.05 if f > 1 else 0)) * f, 5)
                e = render_measure(t2, rec, tmp)
                if e < best - 0.01: best, tune = e, t2; print(r, k, t2[k], round(e, 3), flush=True); break
    json.dump(dict(err=best, tune=tune), open(out, 'w'), indent=1); print('done', round(best, 3), json.dumps(tune))
