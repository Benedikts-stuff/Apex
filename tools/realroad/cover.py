"""Land cover classes and their rasterisation from OSM polygons.

The table is shared with js/realworld.js (it copies it): keep the numbers in step.
"""
import numpy as np
import shapely

CLASSES = ["none", "forest_mixed", "forest_conifer", "forest_broadleaf", "meadow", "scrub", "heath", "wetland",
           "vineyard", "rock", "scree", "water", "residential", "paved"]
NONE, FOREST_MIXED, FOREST_CONIFER, FOREST_BROADLEAF, MEADOW, SCRUB, HEATH, WETLAND, VINEYARD, ROCK, SCREE, WATER, \
    RESIDENTIAL, PAVED = range(14)

# painted in this order, so the later class wins where polygons overlap:
# water > paved > residential > rock > (scree, wetland, scrub, heath, vineyard) > forest > meadow
_ORDER = [MEADOW, FOREST_MIXED, FOREST_CONIFER, FOREST_BROADLEAF, VINEYARD, HEATH, SCRUB, WETLAND, SCREE, ROCK,
          RESIDENTIAL, PAVED, WATER]
RANK = {c: i for i, c in enumerate(_ORDER)}

_LANDUSE = {"forest": FOREST_MIXED, "meadow": MEADOW, "grass": MEADOW, "farmland": MEADOW, "orchard": MEADOW,
            "village_green": MEADOW, "recreation_ground": MEADOW, "vineyard": VINEYARD, "quarry": ROCK,
            "residential": RESIDENTIAL, "commercial": RESIDENTIAL, "industrial": RESIDENTIAL, "retail": RESIDENTIAL,
            "garages": RESIDENTIAL, "reservoir": WATER, "basin": WATER}
_NATURAL = {"wood": FOREST_MIXED, "grassland": MEADOW, "scrub": SCRUB, "heath": HEATH, "wetland": WETLAND,
            "bare_rock": ROCK, "scree": SCREE, "water": WATER}
_LEISURE = {"park": MEADOW, "pitch": MEADOW, "garden": MEADOW, "golf_course": MEADOW}


def class_of(tags):
    """Cover class of one OSM element's tags, or None when it says nothing about the ground."""
    c = _LANDUSE.get(tags.get("landuse")) or _NATURAL.get(tags.get("natural")) or _LEISURE.get(tags.get("leisure"))
    if c is None and tags.get("waterway") == "riverbank":
        c = WATER
    if c == FOREST_MIXED:
        leaf = tags.get("leaf_type", "")
        c = FOREST_CONIFER if leaf == "needleleaved" else FOREST_BROADLEAF if leaf == "broadleaved" else FOREST_MIXED
    return c


def rasterize(items, x0, z0, nx, nz, step):
    """items = [(shapely geometry in game metres, class)] -> uint8 [nz, nx]; cell (r, c) is sampled at (x0 + c*step, z0 + r*step)."""
    out = np.zeros((nz, nx), np.uint8)
    xs = x0 + step * np.arange(nx)
    zs = z0 + step * np.arange(nz)
    for g, c in sorted(items, key=lambda it: RANK[it[1]]):
        minx, minz, maxx, maxz = g.bounds
        c0, c1 = max(0, int(np.ceil((minx - x0) / step))), min(nx, int(np.floor((maxx - x0) / step)) + 1)
        r0, r1 = max(0, int(np.ceil((minz - z0) / step))), min(nz, int(np.floor((maxz - z0) / step)) + 1)
        if c0 >= c1 or r0 >= r1:
            continue
        X, Z = np.meshgrid(xs[c0:c1], zs[r0:r1])
        m = shapely.contains_xy(g, X, Z)
        out[r0:r1, c0:c1][m] = c
    return out
