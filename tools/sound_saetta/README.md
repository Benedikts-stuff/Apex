# Saetta 1000 engine samples

How `assets/snd_saetta.js` was made from S 1000 RR recordings (not in the repo: a mountain-pass ride, two 0-300 km/h pulls, a road test, as 44.1 kHz mono wavs).

1. `track2.py rec.wav track.npz` - the rev track of each recording (lowest strong line plus harmonics).
2. `eq.py 0.9 6` - every recording evened, moment by moment, to the tone and level the pass recording has at the same revs and load (`*_eq.wav`).
3. `eq2.py` - above 8000 rpm the pass recording gets the tonal shape of the pulls.
4. `calib.py` - the rev-driven five-band tone curve (`body.npy`, in core.js as `engine.sample.tune.body`).
5. `subset.py 170 4` - the parts that ship (load state x 500 rpm cells, runs of 1-4 s).
6. `export.py assets/snd_saetta.js` - the pack: mp3, revs and flags per 10 ms, fingerprint.

`vs.py` is the offline model of the player (audio.js `Sampled` is its real-time port); `rsamp.js ROOT curve.json out.wav` renders the game's voice in Node.
`smooth.py`, `gaps.py`, `dull.py`, `mod.py`, `byrpm.py` are the measures used to judge it (cycle likeness, gaps, dull moments, level swings, tone per rpm).
Paths inside the scripts are relative to the folder they ran in.
