#!/usr/bin/env python3
"""Bake one real road into tools/realroad/cache/<id>/.

  python bake.py kesselberg --step line

Steps run in order (line -> map -> heights -> world -> road); `all` runs every step that exists. Later steps read what earlier ones wrote
into the cache, so a step can be re-run alone after fixing its inputs.
"""
import argparse
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import osm  # noqa: E402

STEPS = ["line", "map", "heights", "world", "road"]
MAX_GAP_M = 100.0  # OSM puts few nodes on straights, so 30-70 m is normal; far more means a way is missing


def load_config(track_id):
    with open(os.path.join(HERE, "tracks", track_id + ".json")) as f:
        cfg = json.load(f)
    for k in ("id", "name", "ref", "start", "end", "width", "region", "corridor_m", "far_km", "seed", "dgm"):
        if k not in cfg:
            raise SystemExit("config %s lacks %r" % (track_id, k))
    if not cfg.get("vscale", 1.0) > 0:
        raise SystemExit("config %s: vscale must be positive" % track_id)
    return cfg


def cache_dir(track_id):
    d = os.path.join(HERE, "cache", track_id)
    os.makedirs(d, exist_ok=True)
    return d


def planar(points):
    """Metres around the first point: only for lengths and gaps, not the game frame (that is geo.to_local)."""
    lat0 = points[0][1]
    return [osm._planar(lon, lat, lat0) for lon, lat in points]


def _cum(P):
    out = [0.0]
    for a, b in zip(P, P[1:]):
        out.append(out[-1] + math.dist(a, b))
    return out


def point_at(points, s):
    """lon/lat of the point s metres along the line."""
    cum = _cum(planar(points))
    for i in range(1, len(cum)):
        if cum[i] >= s:
            t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) or 1)
            a, b = points[i - 1], points[i]
            return a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])
    return points[-1]


def step_line(cfg):
    cd = cache_dir(cfg["id"])
    lons, lats = [p[0] for p in (cfg["start"], cfg["end"])], [p[1] for p in (cfg["start"], cfg["end"])]
    pad = 0.03  # ~2-3 km around the two points, so a detour through a junction still finds its way
    bbox = (min(lats) - pad, min(lons) - pad, max(lats) + pad, max(lons) + pad)
    data = osm.fetch(bbox, cd, cfg["ref"])
    pts, bridges = osm.chain_road_ex(data, cfg["ref"], tuple(cfg["start"]), tuple(cfg["end"]))
    cum = _cum(planar(pts))
    gaps = [b - a for a, b in zip(cum, cum[1:])]
    if max(gaps) > MAX_GAP_M:
        raise SystemExit("gap of %.0f m in the line: a way is missing" % max(gaps))
    with open(os.path.join(cd, "line.json"), "w") as f:
        json.dump({"points": [[round(x, 7), round(y, 7)] for x, y in pts], "bridges": bridges}, f)
    print("%s: %d points, %.0f m, longest gap %.0f m, %d bridge spans" % (cfg["id"], len(pts), cum[-1], max(gaps), len(bridges)))


def step_map(cfg):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    cd = cache_dir(cfg["id"])
    with open(os.path.join(cd, "line.json")) as f:
        pts = json.load(f)["points"]
    P = planar(pts)
    ox, oy = P[0]  # metres from the start, so the axes read small
    P = [(x - ox, y - oy) for x, y in P]
    fig, ax = plt.subplots(figsize=(9, 11))
    ax.plot([p[0] for p in P], [p[1] for p in P], "-", color="#444", lw=2)

    def mark(lonlat, label, color, marker):
        x, y = osm._planar(lonlat[0], lonlat[1], pts[0][1])
        x, y = x - ox, y - oy
        ax.plot([x], [y], marker, color=color, ms=11, zorder=5)
        ax.annotate(label, (x, y), xytext=(8, 6), textcoords="offset points", fontsize=10, color=color, weight="bold")

    mark(pts[0], "START", "#1a7f37", "o")
    mark(pts[-1], "FINISH", "#b42318", "s")
    for i, c in enumerate(cfg.get("photo_candidates", [])):
        mark(point_at(pts, c["s"]), "%s (s=%d)" % (c["id"], c["s"]), "#1d4ed8", "^")
    cum = _cum(P)
    for k in range(0, int(cum[-1]) + 1, 500):
        x, y = osm._planar(*point_at(pts, k), pts[0][1])
        x, y = x - ox, y - oy
        ax.plot([x], [y], ".", color="#888")
        ax.annotate("%.1f km" % (k / 1000), (x, y), xytext=(-30, -4), textcoords="offset points", fontsize=7, color="#888")
    ax.set_aspect("equal")
    ax.set_title("%s: %s, %.2f km (north is up)" % (cfg["name"], cfg["ref"], cum[-1] / 1000))
    ax.set_xlabel("east, m from start")
    ax.set_ylabel("north, m from start")
    ax.grid(alpha=0.3)
    out = os.path.join(cd, "map.png")
    fig.savefig(out, dpi=110, bbox_inches="tight")
    print("wrote", out)


def step_heights(cfg):
    import numpy as np

    import dem
    import geo
    import heights
    import vscale

    cd = cache_dir(cfg["id"])
    with open(os.path.join(cd, "line.json")) as f:
        line = json.load(f)
    origin = geo.UTM.transform(*cfg["start"])  # also the track origin of the later steps
    xz = np.array([geo.to_local(lon, lat, origin) for lon, lat in line["points"]])
    cum = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(xz, axis=0).T))])
    bridges = [(cum[a], cum[b]) for a, b in line["bridges"]]

    # UTM easting = origin + x, northing = origin - z (z points south)
    E, N = origin[0] + xz[:, 0], origin[1] - xz[:, 1]
    d = dem.Dgm1Bayern(cd)
    pad = cfg["width"] + 5
    d.tiles_for((E.min() - pad, N.min() - pad, E.max() + pad, N.max() + pad))
    k = cfg.get("vscale", 1.0)
    ref = vscale.reference(d, origin)
    d = vscale.wrap(d, k, ref)
    if k != 1.0:
        print("vscale %g (reference %.1f m)" % (k, ref))
    sample = lambda x, z: d.sample(origin[0] + x, origin[1] - z)  # noqa: E731
    s, y, report = heights.road_profile(xz, sample, cfg["width"], bridges)
    _, P = heights.resample(xz)
    if not np.isfinite(y).all():
        raise SystemExit("DGM1 has no data under part of the road")
    out = {"s": [round(float(v), 2) for v in s], "x": [round(float(v), 3) for v in P[:, 0]],
           "z": [round(float(v), 3) for v in P[:, 1]], "y": [round(float(v), 3) for v in y],
           "origin_utm": [origin[0], origin[1]], "report": report, "source": dem.LICENCE}
    with open(os.path.join(cd, "profile.json"), "w") as f:
        json.dump(out, f)
    print("%s heights: y %.1f -> %.1f m above sea level" % (cfg["id"], y[0], y[-1]))
    for k, v in report.items():
        print("  %-22s %.4f" % (k, v))


def step_world(cfg):
    import world_step
    world_step.run(cfg, cache_dir(cfg["id"]), os.path.join(HERE, "..", "..", "tracks"))


def step_road(cfg):
    import road_step
    road_step.run(cfg, cache_dir(cfg["id"]), os.path.join(HERE, "..", "..", "tracks"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("id")
    ap.add_argument("--step", default="all", choices=STEPS + ["all"])
    a = ap.parse_args()
    cfg = load_config(a.id)
    for s in (STEPS if a.step == "all" else [a.step]):
        {"line": step_line, "map": step_map, "heights": step_heights, "world": step_world, "road": step_road}[s](cfg)


if __name__ == "__main__":
    main()
