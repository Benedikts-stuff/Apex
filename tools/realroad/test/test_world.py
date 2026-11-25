import math
import os
import sys
import unittest

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import cover  # noqa: E402
import features  # noqa: E402
import world  # noqa: E402
import writejs  # noqa: E402


class TileTest(unittest.TestCase):
    def test_tiles_cover_corridor(self):
        # L-shaped line: 500 m east, then 400 m south
        line = np.array([[0, 0], [500, 0], [500, 400]], float)
        corridor, size = 300, 128
        tiles = world.tiles_for_line(line, corridor, size)
        boxes = [box(x0, z0, x0 + size, z0 + size) for x0, z0 in tiles]
        L = LineString(line)
        rng = np.random.default_rng(1)
        for p in rng.uniform([-400, -400], [900, 800], (4000, 2)):
            if L.distance(Point(p)) <= corridor:
                self.assertTrue(any(b.covers(Point(p)) for b in boxes), p)
        for b in boxes:
            self.assertLessEqual(b.distance(L), corridor + size)
        # tile corners sit on the global size grid, so neighbours share edges exactly
        for x0, z0 in tiles:
            self.assertEqual((x0 % size, z0 % size), (0, 0))

    def test_uint16_roundtrip(self):
        rng = np.random.default_rng(2)
        h = rng.uniform(-120, 280, (65, 65))  # spans 400 m
        mn, enc = world.encode_tile(h)
        back = world.decode_tile(mn, enc)
        self.assertLess(np.abs(back - h).max(), 0.01)
        s = writejs.b64(enc)
        self.assertTrue(np.array_equal(np.frombuffer(__import__("base64").b64decode(s), "<u2").reshape(65, 65), enc))


class CoverTest(unittest.TestCase):
    def raster(self, items):
        return cover.rasterize(items, x0=0, z0=0, nx=10, nz=10, step=4)

    def test_cover_raster(self):
        square = Polygon([(0, 0), (40, 0), (40, 40), (0, 40)])
        self.assertEqual(self.raster([(square, cover.class_of({"landuse": "forest", "leaf_type": "needleleaved"}))])[5, 5], 2)
        self.assertEqual(cover.class_of({"landuse": "forest"}), 1)
        self.assertEqual(cover.class_of({"natural": "wood", "leaf_type": "broadleaved"}), 3)
        self.assertEqual(cover.class_of({"landuse": "meadow"}), 4)
        self.assertEqual(self.raster([(square, 4)])[5, 5], 4)

    def test_overlap_priority(self):
        sq = Polygon([(0, 0), (40, 0), (40, 40), (0, 40)])
        order = ["meadow", "forest", "rock", "residential", "paved", "water"]
        cls = {"meadow": 4, "forest": 1, "rock": 9, "residential": 12, "paved": 13, "water": 11}
        # stacked in any input order, the higher class wins
        for i in range(1, len(order)):
            items = [(sq, cls[n]) for n in order[:i + 1]]
            for items_ in (items, items[::-1]):
                self.assertEqual(self.raster(items_)[3, 3], cls[order[i]])

    def test_raster_orientation(self):
        # z grows down the rows, x along the columns; cell (r, c) is sampled at (x0 + 4c, z0 + 4r)
        p = Polygon([(20, 8), (40, 8), (40, 20), (20, 20)])
        r = self.raster([(p, 9)])
        self.assertEqual(r[3, 6], 9)
        self.assertEqual(r[0, 6], 0)
        self.assertEqual(r[3, 1], 0)


ORIGIN = (676644.0, 5278689.0)


class FakeDgm:
    """Height 700 everywhere except no data (NaN) for x > 1000 east of the origin."""
    def sample(self, E, N):
        E = np.asarray(E, float)
        return np.where(E - ORIGIN[0] > 1000, np.nan, 700.0 + 0 * E)


class FakeGlo:
    def sample(self, lon, lat):
        return np.full(np.shape(lon), 707.0)


class TerrainTest(unittest.TestCase):
    def terrain(self, bias=0.0):
        t = world.Terrain(FakeDgm(), FakeGlo(), ORIGIN, 650.0)
        t.bias = bias
        return t

    def test_height_subtracts_alt0_on_both_paths(self):
        t = self.terrain(bias=5.0)
        h = t.height(np.array([0.0, 2000.0]), np.array([0.0, 0.0]))
        self.assertAlmostEqual(h[0], 700 - 650)          # DGM1 path
        self.assertAlmostEqual(h[1], 707 - 5 - 650)      # GLO path: surface-model bias removed, then alt0
        self.assertEqual(t.fallback_cells, 1)

    def test_calibrate_measures_glo_minus_dgm(self):
        t = self.terrain()
        bias, _ = t.calibrate(np.array([0.0, 10.0]), np.array([0.0, 0.0]))
        self.assertAlmostEqual(bias, 7.0)

    def test_water_level_on_dgm_surface_never_below_ground(self):
        # lake where DGM1 shows the surface at 700 and GLO-30 reads 707 (raw): the plane must follow DGM1
        t = self.terrain(bias=5.0)
        lake = Polygon([(0, 0), (600, 0), (600, 600), (0, 600)])
        y = world.water_level(t, lake, geo_offset=-3.0)
        ground = t.height(np.array([300.0]), np.array([300.0]))[0]
        self.assertGreaterEqual(y, ground)
        self.assertAlmostEqual(y, 700 - 650)

    def test_water_level_without_dgm_uses_glo_plus_offset(self):
        t = self.terrain(bias=5.0)
        lake = Polygon([(3000, 0), (3600, 0), (3600, 600), (3000, 600)])
        self.assertAlmostEqual(world.water_level(t, lake, geo_offset=-0.5), 707 - 650 - 0.5)

    def test_lake_geo_offset(self):
        t = self.terrain(bias=5.0)
        both = Polygon([(0, 0), (600, 0), (600, 600), (0, 600)])
        glo_only = Polygon([(3000, 0), (3600, 0), (3600, 600), (3000, 600)])
        self.assertAlmostEqual(world.lake_geo_offset(t, [both, glo_only]), 700 - 707)

    def test_encode_rejects_missing_heights(self):
        h = np.zeros((3, 3))
        h[1, 1] = np.nan
        with self.assertRaises(ValueError):
            world.encode_tile(h)

    def test_encode_ring_roundtrip(self):
        rng = np.random.default_rng(3)
        h = rng.uniform(-30, 2400, (40, 50))
        mn, q = world.encode_ring(h)
        self.assertEqual(q.dtype, np.dtype("<u2"))
        self.assertLess(np.abs(world.decode_tile(mn, q, 0.1) - h).max(), 0.1)


def sq(x, z, n, **tags):
    return (tags, Polygon([(x, z), (x + n, z), (x + n, z + n), (x, z + n)]))


class FeatureTest(unittest.TestCase):
    LINE = LineString([(0, 0), (0, 1000)])

    def test_building_height_levels_roof(self):
        self.assertEqual(features._height({"height": "12,5 m"}), 12.5)
        self.assertEqual(features._height({"building:levels": "3"}), 9.0)
        self.assertEqual(features._height({}), 6.0)
        b = features.buildings([sq(20, 20, 10, building="yes", **{"roof:shape": "hipped", "height": "8"}),
                                sq(25, 500, 10, building="yes", **{"roof:shape": "weird"}),
                                sq(900, 20, 10, building="yes"),      # outside the corridor
                                sq(20, 100, 10, building="no"),       # not a building
                                sq(20, 200, 1, building="yes")],      # too small
                               self.LINE, 300)
        self.assertEqual([(x["h"], x["roof"]) for x in b], [(8.0, "hipped"), (6.0, "gabled")])
        self.assertTrue(Polygon(b[0]["poly"]).exterior.is_ccw)

    def test_parking_surface_and_filters(self):
        p = features.parking([sq(20, 20, 30, amenity="parking", surface="gravel"),
                              sq(20, 100, 30, amenity="parking"),
                              sq(20, 200, 30, amenity="parking", parking="underground")], self.LINE, 300)
        self.assertEqual([x["surf"] for x in p], ["gravel", "asphalt"])

    def test_water_filters_and_level(self):
        w = features.water([sq(100, 100, 50, natural="water"), sq(5000, 0, 50, natural="water"),
                            sq(100, 300, 5, natural="water")], self.LINE, 3000, lambda p: 12.345)
        self.assertEqual(len(w), 1)
        self.assertEqual(w[0]["y"], 12.35)

    def test_multipolygon_assembly_with_hole(self):
        def way(role, pts):
            return {"type": "way", "role": role, "geometry": [{"lon": 11.35 + x * 1e-5, "lat": 47.63 + z * 1e-5} for x, z in pts]}
        rel = {"type": "relation", "tags": {"type": "multipolygon", "natural": "water"}, "members": [
            way("outer", [(0, 0), (200, 0), (200, 100)]), way("outer", [(200, 100), (200, 200), (0, 200), (0, 0)]),
            way("inner", [(50, 50), (100, 50), (100, 100), (50, 100), (50, 50)])]}
        (tags, g), = features.parse({"elements": [rel]}, (676644.0, 5278689.0))
        self.assertEqual(len(g.interiors), 1)  # the two outer pieces were stitched into one ring with the island cut out
        self.assertGreater(g.area, 0)

    def test_cover_items_skip_building_no(self):
        items = features.cover_items([sq(0, 0, 20, building="no"), sq(30, 0, 20, building="yes")])
        self.assertEqual([c for _, c in items], [cover.RESIDENTIAL])


class BakedWaterTest(unittest.TestCase):
    """On the real bake: no water plane lies below the terrain under its own water-cover cells."""
    CD = os.path.join(os.path.dirname(HERE), "cache", "kesselberg")

    @unittest.skipUnless(os.path.exists(os.path.join(CD, "world.npz")), "needs a baked kesselberg world")
    def test_water_plane_not_below_ground(self):
        import json
        z = np.load(os.path.join(self.CD, "world.npz"))
        with open(os.path.join(self.CD, "features.json")) as f:
            feat = json.load(f)
        for w in feat["water"]:
            poly = Polygon(w["poly"])
            if poly.area < 1e4:
                continue
            hs = []
            for k in range(len(z["tile_x0"])):
                c = z["tile_c"][k]
                rr, cc = np.nonzero(c == cover.WATER)
                px, pz = z["tile_x0"][k] + 4 * cc, z["tile_z0"][k] + 4 * rr
                inside = np.array([poly.contains(Point(a, b)) for a, b in zip(px, pz)], bool)
                # tile heights are every 2 m, cover every 4 m: cover cell (r, c) sits at height node (2r, 2c)
                hs.extend(z["tile_h"][k][2 * rr[inside], 2 * cc[inside]])
            if hs:
                self.assertGreaterEqual(w["y"], float(np.median(hs)) - 0.05, w["y"])


class FarCoverTest(unittest.TestCase):
    """The coarse cover raster on the 20 m ring: one class per ring node, at the node's own place."""

    def test_far_cover_on_ring_nodes(self):
        xz = np.array([[0, 0], [500, 300]], float)
        x0, z0, nx, nz = world.ring_bounds(xz, 3000, 20)
        forest = Polygon([(-1210, -404), (-610, -404), (-610, 210), (-1210, 210)])
        lake = Polygon([(1000, 1000), (1400, 1000), (1400, 1300)])
        c = world.far_cover([(forest, cover.FOREST_MIXED), (lake, cover.WATER)], x0, z0, nx, nz, 20)
        self.assertEqual((c.shape, c.dtype), ((nz, nx), np.dtype("uint8")))
        for j in range(0, nz, 3):
            for i in range(0, nx, 3):
                p = Point(x0 + 20 * i, z0 + 20 * j)
                want = cover.WATER if lake.contains(p) else cover.FOREST_MIXED if forest.contains(p) else 0
                self.assertEqual(c[j, i], want, (i, j))
        # node (i, j) of the ring at x0 + 20 i, z0 + 20 j: the forest's corner (-1210, -404) lies between nodes
        i, j = (-1200 - x0) // 20, (-400 - z0) // 20
        self.assertEqual((c[j, i], c[j - 1, i], c[j, i - 1]), (1, 0, 0))

    WORLD = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(HERE))), "tracks", "kesselberg.world.js")

    @unittest.skipUnless(os.path.exists(WORLD), "needs the baked kesselberg world file")
    def test_baked_far_cover_aligned_with_ring_and_tiles(self):
        import base64
        import json
        with open(self.WORLD) as f:
            src = f.read()
        W = json.loads(src[src.index("AX.TRACK_WORLD.kesselberg = ") + len("AX.TRACK_WORLD.kesselberg = "):].rstrip().rstrip(";"))
        R = W["far"]["rings"][0]
        self.assertEqual(R["step"], 20)
        self.assertTrue("c" in R, "ring 0 carries no cover raster")
        c = np.frombuffer(base64.b64decode(R["c"]), np.uint8)
        self.assertEqual(len(c), R["nx"] * R["nz"])
        c = c.reshape(R["nz"], R["nx"])
        self.assertTrue(set(np.unique(c)) <= set(range(len(cover.CLASSES))))
        # where a ring node falls on a corridor tile's 4 m cover node, the two say the same about forest (the ring has no
        # buildings and no road strips, and the wider query can bring a polygon or two more: not every node, nearly all)
        same = n = 0
        size, cn = W["tiles"]["size"], W["tiles"]["size"] // world.C_STEP + 1
        for T in W["tiles"]["list"]:
            tc = np.frombuffer(base64.b64decode(T["c"]), np.uint8).reshape(cn, cn)
            # node to node: the ring's nodes (multiples of its step from x0, z0) that fall on this tile
            fx = R["x0"] + -(-(T["x0"] - R["x0"]) // 20) * 20
            fz = R["z0"] + -(-(T["z0"] - R["z0"]) // 20) * 20
            for z in range(fz, T["z0"] + size + 1, 20):
                for x in range(fx, T["x0"] + size + 1, 20):
                    i, j = (x - R["x0"]) // 20, (z - R["z0"]) // 20
                    self.assertEqual(((x - R["x0"]) % 20, (z - R["z0"]) % 20, (x - T["x0"]) % 4, (z - T["z0"]) % 4), (0, 0, 0, 0))
                    a, b = tc[(z - T["z0"]) // 4, (x - T["x0"]) // 4], c[j, i]
                    if a in (cover.RESIDENTIAL, cover.PAVED):
                        continue
                    n += 1
                    same += (a in (1, 2, 3)) == (b in (1, 2, 3))
        self.assertGreater(n, 1000)
        self.assertGreater(same / n, 0.95, "%d of %d" % (same, n))
        # and the far forest is there: most of the Kesselberg's slopes within 1 km of the road are wooded
        self.assertGreater(np.isin(c, (1, 2, 3)).mean(), 0.2)


if __name__ == "__main__":
    unittest.main()
