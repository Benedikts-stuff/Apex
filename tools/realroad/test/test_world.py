import math
import os
import sys
import unittest

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import cover  # noqa: E402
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


if __name__ == "__main__":
    unittest.main()
