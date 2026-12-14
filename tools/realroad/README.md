# realroad: bake real roads into the game

Offline tool. It fetches road line, elevation and land cover for one real road and writes files the game reads; the game
never fetches map data itself. Design: `docs/superpowers/specs/2026-11-24-real-hillclimb-roads-design.md`.

    python3 -m venv tools/realroad/.venv
    tools/realroad/.venv/bin/pip install -r tools/realroad/requirements.txt
    tools/realroad/.venv/bin/python tools/realroad/bake.py kesselberg --step line   # -> cache/kesselberg/line.json
    tools/realroad/.venv/bin/python tools/realroad/bake.py kesselberg --step map    # -> cache/kesselberg/map.png
    tools/realroad/.venv/bin/python -m unittest discover tools/realroad/test -v

- `tracks/<id>.json`: per-road config (ref, start/end lon/lat, width, region, corridor, seed, photo corner; optional `strip_half`, default 16: the ground strip's half width in metres, to cover a track's widest rideable verge; optional `vscale`, default 1.0: scales every height around the start point's DGM1 height, `h' = ref + k*(h - ref)`, in the heights and world steps via `vscale.py`; buildings and survey walls are not scaled).
- `cache/<id>/`: downloaded and intermediate data (git-ignored).
- `osm.py`: Overpass fetch (cached) and chaining the ways of one ref into one line, with bridge spans.
- `geo.py`: lon/lat to the game's local metres (ETRS89 / UTM 32N).
- `bake.py <id> --step world` (`world_step.py`, `world.py`, `cover.py`, `features.py`, `glo30.py`, `writejs.py`): terrain
  tiles (DGM1, 2 m, 128 m tiles along the corridor), far rings (DGM1 to 3 km, Copernicus GLO-30 beyond), land cover and OSM
  features -> `tracks/<id>.world.js`, plus `cache/<id>/world.npz` and `features.json` for later steps. With a `vscale` the world file
  also carries `vscale` and `ref` (m above sea), so the game can take the scale out where it needs the real altitude (the tree
  line and the snow on the far mountains, js/realworld.js `RW.alt`).
  Data attribution: see `tracks/LICENSE-DATA.md` (OSM ODbL, DGM1 Bayern CC BY 4.0, Copernicus GLO-30).
- `bake.py <id> --step road` (`road_step.py`, `edges.py`): per sample and side the barrier type (rail, bales, wall, rock, bank,
  house, none), the verge band with its surface, a 33-column strip of ground heights, the photo spot -> `tracks/<id>.road.js`.
  The rule is documented at the top of `edges.py`. Guard rails and walls come from OSM (`cache/<id>/osm_barriers.json`).
- `mapillary.py <id>` (Task 11e): street-level images along the road from Mapillary (token in `tools/realroad/.mapillary_token`,
  git-ignored; images cached in `cache/<id>/mapillary/`), about one per 50 m and direction, laid out as labelled contact sheets.
  What stands beside the road is read from them by eye into `tracks/<id>.survey.json` (stretches with s, side, kind and the
  image ids); the road step takes those stretches over the terrain rule. Imagery (c) Mapillary contributors, CC BY-SA 4.0.

## Running the checks

    tools/realroad/.venv/bin/python -m unittest discover tools/realroad/test -v          # Python (bake rules)
    for f in tools/realroad/test/*.test.js; do node $f; done                              # node tests (Track, edges, flora, server ...)
    node tools/realroad/test/terrain_shader_same.check.js [baseline-rev]                  # the old tracks' terrain shader is unchanged
    node tools/phys/run.js alt --check                                                    # the old tracks ride bit for bit as before

`terrain_shader_same.check.js` compares against the given revision (default 10c8390 while it exists, else the merge-base with main).
The other `*.check.js` files (ground, world, dressing) are run by hand the same way: `node tools/realroad/test/<name>.check.js`.

Browser checks: `python3 serve.py 8651`, set `vol: 0` in `localStorage.apex3_settings`, start a race on the Kesselberg, then paste
`tools/realroad/test/ground.check.js`, `world.check.js` or `dressing.check.js` into the console (or add as a script tag) and run
`APEXGROUND.run()`, `APEXWORLD.run()` or `APEXDRESS.run()`. Each reads the game state (`window.APEX`) only and reports pass/fail.

## Baking

`bake.py <id> --step all` runs line, world and road in order. `--step line|map|world|road` runs one. `mapillary.py` is optional:
the survey (`tracks/<id>.survey.json`) is committed, so the road step needs no token. Only to re-survey, put a Mapillary token in
`tools/realroad/.mapillary_token` (git-ignored, never committed).
