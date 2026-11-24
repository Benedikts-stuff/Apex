import json
import math
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import osm  # noqa: E402

FX = json.load(open(os.path.join(HERE, "fixtures", "junction.json")))
NODES = {e["id"]: (e["lon"], e["lat"]) for e in FX["elements"] if e["type"] == "node"}


def metres(a, b):
    return math.hypot((a[0] - b[0]) * 111320 * math.cos(math.radians(a[1])), (a[1] - b[1]) * 110540)


class ChainTest(unittest.TestCase):
    def test_chain_follows_ref_through_junction(self):
        start, end = NODES[1], NODES[7]
        pts = osm.chain_road(FX, "B 11", start, end)
        self.assertEqual(pts, [NODES[i] for i in range(1, 8)])
        self.assertLess(metres(pts[0], start), 1)
        self.assertLess(metres(pts[-1], end), 1)
        for side in (NODES[8], NODES[9]):
            self.assertNotIn(side, pts)

    def test_chain_cuts_at_start_end(self):
        # start halfway along way 1, end halfway along way 3, both a few metres off the road
        start = ((NODES[1][0] + NODES[2][0]) / 2, NODES[1][1] + 0.00003)
        end = ((NODES[6][0] + NODES[7][0]) / 2, NODES[6][1] - 0.00003)
        pts = osm.chain_road(FX, "B 11", start, end)
        self.assertEqual(pts[1:-1], [NODES[i] for i in range(2, 7)])
        self.assertAlmostEqual(pts[0][0], start[0], places=9)
        self.assertAlmostEqual(pts[0][1], NODES[1][1], places=9)
        self.assertAlmostEqual(pts[-1][0], end[0], places=9)

    def test_bridge_way_becomes_span(self):
        pts, bridges = osm.chain_road_ex(FX, "B 11", NODES[1], NODES[7])
        # way 102 joins nodes 3..5 = points 2..4
        self.assertEqual(bridges, [[2, 4]])
        self.assertEqual(pts[2], NODES[3])
        self.assertEqual(pts[4], NODES[5])


if __name__ == "__main__":
    unittest.main()
