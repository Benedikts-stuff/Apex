"""The `world` step of bake.py: corridor tiles, far rings, cover and features -> tracks/<id>.world.js (+ npz/json for later steps).

World file layout: tiles.list[k] = {x0, z0, min, h (uint16 cm), c (uint8 cover at 4 m)}; far.rings[r] = {step, x0, z0, nx, nz,
min, h (uint16 dm)}, and ring 0 (20 m) also has c: uint8 cover, one class per ring node (row-major, z rows), the same classes
as the tiles (cover.py). With a height scale (config `vscale` != 1) also `vscale` and `ref` (vscale.py: the raw DGM1 height at
the start the scale is taken round), so the game can work out the real altitude."""
import base64
import json
import os
import time

import numpy as np
from shapely.geometry import LineString, Polygon

import cover
import dem
import features
import geo
import glo30
import osm
import vscale
import world
import writejs

SIZES_NOTE = 6_000_000  # the world file must stay below this many bytes


def _log(t0, msg):
    print("[%5.0fs] %s" % (time.time() - t0, msg), flush=True)


def _dgm_keys(origin, line, dist):
    """1 km DGM1 tiles (e_km, n_km) whose square lies within dist of the line."""
    from shapely.geometry import box
    xz = np.array(line.coords)
    E, N = origin[0] + xz[:, 0], origin[1] - xz[:, 1]
    keys = []
    for e in range(int((E.min() - dist) // 1000), int((E.max() + dist) // 1000) + 1):
        for n in range(int((N.min() - dist) // 1000), int((N.max() + dist) // 1000) + 1):
            b = box(e * 1000 - origin[0], -((n + 1) * 1000 - origin[1]), (e + 1) * 1000 - origin[0], -(n * 1000 - origin[1]))
            if b.distance(line) <= dist:
                keys.append((e, n))
    return keys


def run(cfg, cd, out_dir):
    t0 = time.time()
    with open(os.path.join(cd, "profile.json")) as f:
        prof = json.load(f)
    origin = geo.UTM.transform(*cfg["start"])
    if max(abs(origin[0] - prof["origin_utm"][0]), abs(origin[1] - prof["origin_utm"][1])) > 0.01:
        raise SystemExit("profile.json was baked for another origin: re-run --step heights")
    alt0 = prof["y"][0]
    xz = np.array([prof["x"], prof["z"]]).T
    line = LineString(xz)
    corridor = cfg["corridor_m"]
    far_km = cfg["far_km"]
    rings = [(st, reach if reach else far_km * 1000) for st, reach in world.RINGS]

    # ---- elevation sources
    d = dem.Dgm1Bayern(cd)
    keys = _dgm_keys(origin, line, rings[0][1])
    for k in keys:
        d.tiles_for((k[0] * 1000, k[1] * 1000, k[0] * 1000, k[1] * 1000))
    _log(t0, "DGM1: %d tiles loaded (all tiles within %d m of the road)" % (len(keys), rings[0][1]))
    g = glo30.Glo30(cd)
    k = cfg.get("vscale", 1.0)
    ref = vscale.reference(d, origin)
    d, g = vscale.wrap(d, k, ref), vscale.wrap(g, k, ref)
    if k != 1.0:
        _log(t0, "vscale %g (reference %.1f m)" % (k, ref))
    terrain = world.Terrain(d, g, origin, alt0)
    # GLO-30 is a surface model: measure how far it sits above the ground where DGM1 has both, and lower it by that
    gx, gz = np.meshgrid(np.arange(xz[:, 0].min() - 2500, xz[:, 0].max() + 2500, 100.0),
                         np.arange(xz[:, 1].min() - 2500, xz[:, 1].max() + 2500, 100.0))
    bias, spread = terrain.calibrate(gx.ravel(), gz.ravel())
    _log(t0, "GLO-30 minus DGM1 over the DGM1 area: median %.1f m, 10-90%% %.1f .. %.1f m" % (bias, *spread))

    # ---- corridor tiles
    origins = world.tiles_for_line(xz, corridor)
    n = world.TILE // world.H_STEP + 1
    nc = world.TILE // world.C_STEP + 1
    heights = []
    for x0, z0 in origins:
        heights.append(world.grid(terrain, x0, z0, n, n, world.H_STEP, True))
    _log(t0, "%d corridor tiles; %d cells filled from GLO-30 where DGM1 had no data" % (len(origins), terrain.fallback_cells))

    # ---- far rings
    far = []
    for st, reach in rings:
        x0, z0, nx, nz = world.ring_bounds(xz, reach, st)
        # ring cells only come from DGM1 for the finest ring (the only one whose reach the loaded tiles cover)
        h = world.grid(terrain, x0, z0, nx, nz, st, use_dgm=(st <= 60 and reach <= rings[0][1]))
        far.append({"step": st, "x0": x0, "z0": z0, "nx": nx, "nz": nz, "h": h})
        _log(t0, "ring %d m to %d km: %d x %d" % (st, reach // 1000, nx, nz))

    # ---- OSM: corridor query and the wider water query
    xs, zs = xz[:, 0], xz[:, 1]
    def bbox_ll(pad):
        lo = geo.to_lonlat(xs.min() - pad, zs.max() + pad, origin)
        hi = geo.to_lonlat(xs.max() + pad, zs.min() - pad, origin)
        return (lo[1], lo[0], hi[1], hi[0])
    tx = [o[0] for o in origins]
    tz = [o[1] for o in origins]
    cor_bbox = bbox_ll(corridor + world.TILE)
    water_reach = rings[0][1]
    osm_cor = osm.overpass(features.corridor_query(cor_bbox), os.path.join(cd, "osm_corridor.json"))
    osm_water = osm.overpass(features.water_query(bbox_ll(water_reach)), os.path.join(cd, "osm_water.json"))
    items = features.parse(osm_cor, origin)
    water_items = features.parse(osm_water, origin)
    _log(t0, "OSM: %d elements in the corridor, %d water elements" % (len(osm_cor["elements"]), len(osm_water["elements"])))

    # ---- cover raster on the 4 m grid of all tiles, then sliced per tile
    gx0, gz0 = min(tx), min(tz)
    gnx = int((max(tx) + world.TILE - gx0) // world.C_STEP) + 1
    gnz = int((max(tz) + world.TILE - gz0) // world.C_STEP) + 1
    citems = features.cover_items(items) + features.cover_items(water_items)
    raster = cover.rasterize(citems, gx0, gz0, gnx, gnz, world.C_STEP)
    covers = []
    for x0, z0 in origins:
        c0, r0 = (x0 - gx0) // world.C_STEP, (z0 - gz0) // world.C_STEP
        covers.append(raster[r0:r0 + nc, c0:c0 + nc])
    hist = np.bincount(np.concatenate([c.ravel() for c in covers]), minlength=len(cover.CLASSES))

    # ---- the coarse cover of the 20 m ring (far.rings[0].c): one class per ring node, from the ground polygons of a wider query
    # (no buildings, no road strips: at 20 m they are noise). The game tints the far forest with it and stands cheap trees on it
    r0 = far[0]
    osm_far = osm.overpass(features.cover_query(bbox_ll(rings[0][1])), os.path.join(cd, "osm_cover_far.json"))
    far_items = features.cover_items(features.parse(osm_far, origin)) + features.cover_items(water_items)
    r0["c"] = world.far_cover(far_items, r0["x0"], r0["z0"], r0["nx"], r0["nz"], r0["step"])
    _log(t0, "far cover: %d OSM elements, %d polygons on %d x %d nodes, %.0f%% forest" % (
        len(osm_far["elements"]), len(far_items), r0["nx"], r0["nz"], 100.0 * np.isin(r0["c"], (1, 2, 3)).mean()))

    # ---- features
    big_lakes = [p for t, g in water_items for p in features._polys(g) if p.area > 1e5]
    geo_offset = world.lake_geo_offset(terrain, big_lakes)
    _log(t0, "DGM1 minus GLO-30 over lakes with both: %.2f m (added to lakes without DGM1)" % geo_offset)
    level_at = lambda p: world.water_level(terrain, p, geo_offset)  # noqa: E731
    wat = features.water(water_items, line, water_reach, level_at)
    park = features.parking(items, line, corridor)
    bld = features.buildings(items, line, corridor)
    _log(t0, "features: %d water, %d parking, %d buildings" % (len(wat), len(park), len(bld)))

    # ---- parking lots graded into the corridor tiles (grade.py): level at the road's height, cut and filled round them. The
    # road step samples its ground strip from these tiles, so the physics rides the same graded lots
    import edges
    import grade
    nat = edges.stitch(tx, tz, np.array(heights), world.H_STEP, np.nan)
    surfs = grade.surfaces([Polygon(p["poly"]) for p in park], xz, np.array(prof["y"]) - alt0, cfg["width"], lambda x, z: nat.at(x, z))
    drop = grade.clashes(surfs)
    if drop:
        # (a lot its neighbour's graded shoulder would stand a cliff against, or one reaching toward a tight bend's centre:
        # left out, grade.clashes)
        _log(t0, "parking: %d lot(s) left out (a cliff to a neighbour, or inside a tight bend): %s" % (len(drop), drop))
        park = [p for k, p in enumerate(park) if k not in drop]
        surfs = grade.surfaces([Polygon(p["poly"]) for p in park], xz, np.array(prof["y"]) - alt0, cfg["width"], lambda x, z: nat.at(x, z))
    moved = sum(grade.grade(h, x0, z0, world.H_STEP, surfs) for (x0, z0), h in zip(origins, heights))
    _log(t0, "parking graded: %d tile nodes; falls %s" % (moved, " ".join("%+.1f%%%s" % (100 * S["fall"], "" if S["near"] else "(off)") for S in surfs)))

    # ---- write
    tiles = []
    for (x0, z0), h, c in zip(origins, heights, covers):
        mn, q = world.encode_tile(h)
        tiles.append({"x0": x0, "z0": z0, "min": mn, "h": writejs.b64(q), "c": writejs.b64(c)})
    rings_js = []
    for r in far:
        mn, q = world.encode_ring(r["h"])
        r["q"], r["min"] = q, mn
        rings_js.append({"step": r["step"], "x0": r["x0"], "z0": r["z0"], "nx": r["nx"], "nz": r["nz"], "min": mn, "h": writejs.b64(q)})
        if "c" in r:
            rings_js[-1]["c"] = writejs.b64(r["c"])
    feat = {"water": wat, "parking": park, "buildings": bld, "landmarks": []}
    obj = {"v": 1, "alt0": round(alt0, 3)}
    if k != 1.0:
        # the height scale and its reference (raw DGM1 at the start, m above sea): the game takes the scale out again where it
        # needs the real altitude (the tree line and the snow on the far mountains): real = ref + (alt0 + y - ref) / vscale
        obj.update({"vscale": float(k), "ref": round(float(ref), 3)})
    obj.update({"origin": [round(origin[0], 3), round(origin[1], 3)],
                "tiles": {"size": world.TILE, "step": world.H_STEP, "list": tiles}, "far": {"rings": rings_js}, **feat})
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, cfg["id"] + ".world.js")
    header = ("generated by tools/realroad/bake.py %s; OSM data (c) OpenStreetMap contributors, ODbL; %s; %s; see tracks/LICENSE-DATA.md"
              % (cfg["id"], dem.LICENCE, glo30.LICENCE))
    writejs.write(path, "AX.TRACK_WORLD.%s" % cfg["id"], obj, header)
    size = os.path.getsize(path)

    # ---- python copy for the next step
    npz = {"alt0": alt0, "origin": np.array(origin), "tile_x0": np.array(tx), "tile_z0": np.array(tz),
           "tile_h": np.array([world.decode_tile(t["min"], np.frombuffer(base64.b64decode(t["h"]), "<u2").reshape(n, n)) for t in tiles], "float32"),
           "tile_c": np.array(covers, "uint8")}
    for i, r in enumerate(far):
        npz.update({"far%d_step" % i: r["step"], "far%d_x0" % i: r["x0"], "far%d_z0" % i: r["z0"],
                    "far%d_h" % i: world.decode_tile(r["min"], r["q"], 0.1).astype("float32")})
        if "c" in r:
            npz["far%d_c" % i] = r["c"]
    np.savez_compressed(os.path.join(cd, "world.npz"), **npz)
    with open(os.path.join(cd, "features.json"), "w") as f:
        json.dump(feat, f)

    parts = {"tiles h": sum(len(t["h"]) for t in tiles), "tiles cover": sum(len(t["c"]) for t in tiles),
             "far rings": sum(len(r["h"]) for r in rings_js), "far cover": sum(len(r.get("c", "")) for r in rings_js), "water+parking+buildings": len(json.dumps(feat))}
    print("%s: %d bytes (%.2f MB)" % (path, size, size / 1e6))
    for k, v in parts.items():
        print("  %-26s %9d bytes" % (k, v))
    print("cover histogram (4 m cells over all tiles):")
    for i, name in enumerate(cover.CLASSES):
        print("  %2d %-17s %8d  %5.1f%%" % (i, name, hist[i], 100.0 * hist[i] / hist.sum()))
    if size > SIZES_NOTE:
        raise SystemExit("world file is %.1f MB: over the %.0f MB budget, report sizes per part" % (size / 1e6, SIZES_NOTE / 1e6))
