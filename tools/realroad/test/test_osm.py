import json
import math
import os
import sys
import tempfile
import unittest
from unittest import mock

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


class FakeResp:
    def __init__(self, status, body):
        self.status_code, self._body = status, body

    def json(self):
        return self._body


class OverpassCacheTest(unittest.TestCase):
    def run_overpass(self, replies, retries=2):
        d = tempfile.mkdtemp()
        path = os.path.join(d, "q.json")
        with mock.patch.object(osm.requests, "post", side_effect=replies) as post, mock.patch.object(osm.time, "sleep"):
            try:
                out = osm.overpass("q", path, retries=retries)
            except osm.OverpassError:
                out = None
        return out, os.path.exists(path), post.call_count

    def test_runtime_error_remark_is_not_cached(self):
        partial = FakeResp(200, {"elements": [{"id": 1}], "remark": "runtime error: Query timed out in \"query\" at line 3"})
        out, cached, calls = self.run_overpass([partial] * 3)
        self.assertIsNone(out)
        self.assertFalse(cached)
        self.assertEqual(calls, 3)

    def test_retries_then_caches_good_answer(self):
        partial = FakeResp(200, {"elements": [], "remark": "runtime error: out of memory"})
        good = FakeResp(200, {"elements": [{"id": 2}]})
        out, cached, calls = self.run_overpass([osm.requests.ConnectionError("down"), partial, good])
        self.assertEqual(out, {"elements": [{"id": 2}]})
        self.assertTrue(cached)
        self.assertEqual(calls, 3)

    def test_non_json_answer_is_retried(self):
        class Html(FakeResp):
            def json(self):
                raise ValueError("no json")
        good = FakeResp(200, {"elements": []})
        out, cached, calls = self.run_overpass([Html(200, None), good])
        self.assertEqual(out, {"elements": []})
        self.assertEqual(calls, 2)

    def test_client_error_is_not_retried(self):
        out, cached, calls = self.run_overpass([FakeResp(400, {})])
        self.assertIsNone(out)
        self.assertEqual(calls, 1)


if __name__ == "__main__":
    unittest.main()
