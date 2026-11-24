# realroad: bake real roads into the game

Offline tool. It fetches road line, elevation and land cover for one real road and writes files the game reads; the game
never fetches map data itself. Design: `docs/superpowers/specs/2026-11-24-real-hillclimb-roads-design.md`.

    python3 -m venv tools/realroad/.venv
    tools/realroad/.venv/bin/pip install -r tools/realroad/requirements.txt
    tools/realroad/.venv/bin/python tools/realroad/bake.py kesselberg --step line   # -> cache/kesselberg/line.json
    tools/realroad/.venv/bin/python tools/realroad/bake.py kesselberg --step map    # -> cache/kesselberg/map.png
    tools/realroad/.venv/bin/python -m unittest discover tools/realroad/test -v

- `tracks/<id>.json`: per-road config (ref, start/end lon/lat, width, region, corridor, seed, photo corner).
- `cache/<id>/`: downloaded and intermediate data (git-ignored).
- `osm.py`: Overpass fetch (cached) and chaining the ways of one ref into one line, with bridge spans.
- `geo.py`: lon/lat to the game's local metres (ETRS89 / UTM 32N).
- `bake.py <id> --step world` (`world_step.py`, `world.py`, `cover.py`, `features.py`, `glo30.py`, `writejs.py`): terrain
  tiles (DGM1, 2 m, 128 m tiles along the corridor), far rings (DGM1 to 3 km, Copernicus GLO-30 beyond), land cover and OSM
  features -> `tracks/<id>.world.js`, plus `cache/<id>/world.npz` and `features.json` for later steps.
  Data attribution: see `tracks/LICENSE-DATA.md` (OSM ODbL, DGM1 Bayern CC BY 4.0, Copernicus GLO-30).
- `bake.py <id> --step road` (`road_step.py`, `edges.py`): per sample and side the barrier type (rail, bales, wall, rock, bank,
  house, none), the verge band with its surface, a 33-column strip of ground heights, the photo spot -> `tracks/<id>.road.js`.
  The rule is documented at the top of `edges.py`. Guard rails and walls come from OSM (`cache/<id>/osm_barriers.json`).
- `mapillary.py <id>` (Task 11e): street-level images along the road from Mapillary (token in `tools/realroad/.mapillary_token`,
  git-ignored; images cached in `cache/<id>/mapillary/`), about one per 50 m and direction, laid out as labelled contact sheets.
  What stands beside the road is read from them by eye into `tracks/<id>.survey.json` (stretches with s, side, kind and the
  image ids); the road step takes those stretches over the terrain rule. Imagery (c) Mapillary contributors, CC BY-SA 4.0.
