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
