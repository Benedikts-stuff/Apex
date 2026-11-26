import math
import os
import sys
import unittest

import numpy as np
from shapely.geometry import LineString, Polygon, box

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import edges  # noqa: E402

W = 6.5
HW = W / 2


def straight(n=60):
    """A road running east (t = +x); its right side is +z."""
    return np.array([[2.0 * i, 0.0] for i in range(n)])


def flat(x, z):
    return np.zeros_like(np.asarray(x, float))


def meadow(x, z):
    return np.full(np.shape(x), 4, np.uint8)


class EdgeTest(unittest.TestCase):
    def run_edges(self, xz, ground=flat, cover=meadow, **kw):
        return edges.compute(xz, np.zeros(len(xz)), W, ground, cover, **kw)

    def test_drop_gets_rail(self):
        # the ground falls 3 m within 3 m on the right (+z), stays level on the left
        ground = lambda x, z: -3.0 * np.clip((np.asarray(z) - HW) / 3.0, 0, 1)  # noqa: E731
        r = self.run_edges(straight(), ground)
        mid = slice(10, 50)
        self.assertTrue((r["type"][1, mid] == edges.RAIL).all())
        self.assertTrue((r["type"][0, mid] == edges.NONE).all())

    def test_meadow_verge(self):
        r = self.run_edges(straight())
        mid = slice(10, 50)
        for side in (0, 1):
            self.assertTrue((r["type"][side, mid] == edges.NONE).all())
            np.testing.assert_allclose(r["off"][side, mid], HW + 15.0)
            self.assertTrue((r["surf"][side, mid] == 2).all())
        runs = edges.runs(r)
        none = [x for x in runs if x[3] == edges.NONE]
        self.assertEqual(none[0][5], 15.0)                 # verge 15 m, written to 0.1
        self.assertAlmostEqual(none[0][4], HW + 15.0, delta=0.06)

    def test_hairpin_inside_clipped(self):
        # 180 degree hairpin of radius 12 with a 60 m leg on each side: the legs are 24 m apart
        R = 12.0
        pts = [[-60 + 2.0 * i, 0.0] for i in range(30)]
        a = np.linspace(-math.pi / 2, math.pi / 2, int(math.pi * R / 2))
        pts += [[R * math.cos(t), R + R * math.sin(t)] for t in a]
        pts += [[-2.0 * i, 2 * R] for i in range(1, 31)]
        xz = np.array(pts)
        r = self.run_edges(xz)
        # travelling east then turning north and back west on z = 24: with z south that is a left turn on the screen's map,
        # whichever side the bend is on, take the side where the centre of the circle lies
        n_right = np.array([0.0, 1.0])
        inside = 1 if np.dot(n_right, [0, R]) > 0 else 0
        mid = HW + (2 * R - W) / 2          # midpoint between the two legs' edges, from the centre line
        self.assertLessEqual(r["off"][inside].max(), mid + 1e-6)
        self.assertGreater(r["off"][inside].max(), HW + 3)   # and it does use the room
        self.assertGreater(r["off"][1 - inside].max(), HW + 14)  # outside keeps the full band

    def test_parking_bay_surface(self):
        # an asphalt lot from the right edge out to 12 m, along the road
        lot = box(-10, HW - 0.5, 150, 12.0)
        r = self.run_edges(straight(), parking=[(lot, 0)])
        mid = slice(10, 50)
        self.assertTrue((r["type"][1, mid] == edges.NONE).all())
        self.assertTrue((r["surf"][1, mid] == 0).all())
        np.testing.assert_allclose(r["off"][1, mid], 12.0)
        self.assertTrue((r["surf"][0, mid] == 2).all())      # the left side is still meadow

    def test_parking_lot_off_the_edge(self):
        # (Task 11b) a gravel lot 5 m off the edge (a grass strip between, the game draws an apron across it) still makes the
        # verge run to its far outline, with its surface; a lot 9 m off does not
        near = box(-10, HW + 5.0, 150, HW + 12.0)
        r = self.run_edges(straight(), parking=[(near, 3)])
        mid = slice(10, 50)
        self.assertTrue((r["type"][1, mid] == edges.NONE).all())
        self.assertTrue((r["surf"][1, mid] == 3).all())
        np.testing.assert_allclose(r["off"][1, mid], min(HW + 12.0, edges.STRIP_HALF))      # (never past the ground strip)
        far = box(-10, HW + 9.0, 150, HW + 16.0)
        r = self.run_edges(straight(), parking=[(far, 3)])
        self.assertTrue((r["surf"][1, mid] == 2).all() and (r["off"][1, mid] < HW + 16.0 - 0.5).all())      # (the meadow's own band)

    def test_parking_sliver_under_the_asphalt_keeps_the_verge(self):
        # (Task 11c) a lot lying almost entirely under the asphalt (far outline 1 m past the edge) must not narrow the verge
        # the minimum verge (the lot's own surface is kept; the verge end is floored at the edge + VERGE_MIN)
        sliver = box(-10, 1.0, 150, HW + 1.0)
        r = self.run_edges(straight(), parking=[(sliver, 0)])
        mid = slice(10, 50)
        self.assertTrue((r["off"][1, mid] >= HW + edges.VERGE_MIN - 1e-9).all())

    def test_strip_relative(self):
        # a sloping, bumpy ground and a road that sits 0.4 m off it (a filled dip): the centre of the strip stays 0
        ground = lambda x, z: 0.05 * np.asarray(x) + 0.3 * np.asarray(z) + 0.4  # noqa: E731
        xz = straight()
        y = 0.05 * xz[:, 0]
        st = edges.strip(xz, y, W, ground)
        self.assertEqual(st.shape, (len(xz), 33))
        self.assertTrue((np.abs(st[:, 16]) <= 2).all())
        # well beside the road the real ground shows: 0.3 m per metre to the right, 0.4 m up
        self.assertAlmostEqual(st[5, 16 + 10] / 100.0, 0.3 * 10 + 0.4, delta=0.02)

    def test_osm_rail_and_house(self):
        rail = LineString([(-10, HW + 1.2), (150, HW + 1.2)])
        house = box(-10, -HW - 2.5, 150, -HW - 9)
        r = self.run_edges(straight(), rails=[rail], buildings=[house])
        mid = slice(10, 50)
        self.assertTrue((r["type"][1, mid] == edges.RAIL).all())
        np.testing.assert_allclose(r["off"][1, mid], HW + 1.2, atol=1e-6)
        self.assertTrue((r["type"][0, mid] == edges.HOUSE).all())

    def test_bales_on_tight_outside(self):
        # a semicircle of radius 15 on flat meadow: bales on the outside only
        a = np.linspace(-math.pi / 2, math.pi / 2, 24)
        xz = np.array([[15 * math.cos(t), 15 * math.sin(t)] for t in a])
        r = self.run_edges(xz)
        counts = [(r["type"][s] == edges.BALES).sum() for s in (0, 1)]
        self.assertTrue(min(counts) == 0 and max(counts) > 10, counts)

    def test_runs_merge_and_cover_the_road(self):
        r = self.run_edges(straight())
        runs = edges.runs(r)
        for side in (0, 1):
            rs = [x for x in runs if x[2] == side]
            self.assertEqual(rs[0][0], 0)
            self.assertAlmostEqual(rs[-1][1], r["s"][-1])
            for a, b in zip(rs, rs[1:]):
                self.assertAlmostEqual(a[1], b[0])

    def test_runs_verge_is_written_off_minus_half_width(self):
        # a half width off the 5 cm grid (8.25 m road): rounding off and verge apart left them up to 0.1 m inconsistent
        n = 4
        res = {"s": np.arange(n) * 2.0, "hw": 4.125, "type": np.full((2, n), edges.NONE), "surf": np.full((2, n), 2),
               "off": np.array([[10.25, 10.25, 9.87, 9.87], [5.63, 5.63, 5.63, 5.63]])}
        for r in edges.runs(res):
            self.assertAlmostEqual(r[4] - res["hw"], r[5], delta=1e-6)

    # (Task 11e) survey stretches read from street-level images override the terrain rule
    def test_survey_overrides_the_terrain_rule(self):
        drop = lambda x, z: -3.0 * np.clip((np.asarray(z) - HW) / 3.0, 0, 1)  # noqa: E731  (a drop on the right: rail by the rule)
        survey = [{"s0": 20, "s1": 100, "side": 1, "kind": "none"}, {"s0": 20, "s1": 100, "side": 0, "kind": "rail"}]
        r = self.run_edges(straight(), drop, survey=survey)
        mid = slice(15, 45)
        self.assertTrue((r["type"][1, mid] == edges.NONE).all())     # the image shows no barrier: verge by the verge rules
        self.assertTrue((r["off"][1, mid] >= HW + edges.VERGE_MIN - 1e-9).all())
        self.assertTrue((r["type"][0, mid] == edges.RAIL).all())     # the image shows a rail on level meadow
        np.testing.assert_allclose(r["off"][0, mid], HW + edges.OFF_RAIL)
        self.assertTrue((r["type"][1, 52:] == edges.RAIL).all())     # past the stretch the rule again

    def test_survey_walls_carry_their_height(self):
        rise = lambda x, z: np.where(np.asarray(z) < -HW, 2.4 * np.clip((-np.asarray(z) - HW - 1.0) / 1.0, 0, 1), 0.0)  # noqa: E731
        drop = lambda x, z: -3.0 * np.clip((np.asarray(z) - HW) / 3.0, 0, 1)  # noqa: E731
        ground = lambda x, z: rise(x, z) + drop(x, z)  # noqa: E731  (a 2.4 m cut on the left, a drop on the right)
        survey = [{"s0": 0, "s1": 200, "side": 0, "kind": "retaining"}, {"s0": 0, "s1": 200, "side": 1, "kind": "wall"}]
        r = self.run_edges(straight(), ground, survey=survey)
        mid = slice(10, 50)
        self.assertTrue((r["type"][:, mid] == edges.WALL).all())
        np.testing.assert_allclose(r["off"][:, mid], HW + edges.OFF_WALL)
        np.testing.assert_allclose(r["wall_h"][0, mid], 2.4, atol=0.05)     # the cut it holds
        self.assertTrue((r["hold"][0, mid] == 1).all())
        np.testing.assert_allclose(r["wall_h"][1, mid], edges.VALLEY_WALL_H)
        self.assertTrue((r["hold"][1, mid] == 0).all())
        high = lambda x, z: np.where(np.asarray(z) < -HW, 6.0 * np.clip((-np.asarray(z) - HW - 1.0) / 1.0, 0, 1), 0.0)  # noqa: E731
        r = self.run_edges(straight(), high, survey=survey[:1])
        np.testing.assert_allclose(r["wall_h"][0, mid], edges.RETAINING_MAX)      # a higher cut: the wall up to 3 m, rock above
        runs = edges.runs(r)
        w = [x for x in runs if x[3] == edges.WALL]
        self.assertTrue(w and all(len(x) == 9 and x[7] == edges.RETAINING_MAX and x[8] == 1 for x in w))
        self.assertTrue(all(len(x) == 7 for x in runs if x[3] != edges.WALL))
        # a height read from the image wins over the cut (a 1.5 m wall with a grass slope above it)
        r = self.run_edges(straight(), high, survey=[dict(survey[0], h=1.5)])
        np.testing.assert_allclose(r["wall_h"][0, mid], 1.5)

    def test_survey_wall_heights_ramp_and_fill_from_the_nearest(self):
        # (Task 7) two stretches of one retaining wall with different heights: the top runs from one to the other over WALL_RAMP
        # metres round their meeting, and a sample the vote made wall past the last stretch takes the nearest stretch's height
        high = lambda x, z: np.where(np.asarray(z) < -HW, 6.0 * np.clip((-np.asarray(z) - HW - 1.0) / 1.0, 0, 1), 0.0)  # noqa: E731
        survey = [{"s0": 0, "s1": 60, "side": 0, "kind": "retaining", "h": 3.0}, {"s0": 62, "s1": 100, "side": 0, "kind": "retaining", "h": 1.5},
                  {"s0": 106, "s1": 200, "side": 0, "kind": "rock"}]
        r = self.run_edges(straight(), high, survey=survey)
        s, h = r["s"], r["wall_h"][0]
        on = r["type"][0] == edges.WALL
        np.testing.assert_allclose(h[on & (s < 40)], 3.0)
        np.testing.assert_allclose(h[on & (s > 82) & (s <= 100)], 1.5)
        mid = on & (s > 50) & (s < 72)
        self.assertTrue(mid.any() and (np.diff(h[mid]) <= 1e-9).all() and (np.abs(np.diff(h[on & (s < 100)])) < 0.25).all())
        self.assertTrue((h[on & (s > 100)] == 1.5).all())      # (not the run's median, 3 m, as before)

    def test_retaining_wall_comes_down_to_the_cut_at_its_ends(self):
        # (Task 8a) a 4 m retaining wall the image shows, on a cut that runs out along it: at the end where the cut is gone the top
        # comes down to END_OVER over it (at least RETAINING_MIN) and rises by 1 m per END_RUN m from there; where the cut is as high
        # as the wall it keeps its height to its end
        fade = lambda x, z: np.where(np.asarray(z) < -HW, 4.5 * np.clip((100.0 - np.asarray(x)) / 30.0, 0, 1) * np.clip((-np.asarray(z) - HW - 1.0) / 1.0, 0, 1), 0.0)  # noqa: E731
        survey = [{"s0": 10, "s1": 108, "side": 0, "kind": "retaining", "h": 4.0}]
        r = self.run_edges(straight(), fade, survey=survey)
        s, h, on = r["s"], r["wall_h"][0], r["type"][0] == edges.WALL
        k = np.flatnonzero(on)
        self.assertTrue(len(k) > 40)
        a, b = k[0], k[-1]
        np.testing.assert_allclose(h[a], 4.0)                                   # the cut holds 4.5 m there: the image's height
        self.assertAlmostEqual(h[b], edges.RETAINING_MIN, delta=0.05)           # no cut at the far end: down to the least wall
        far = on & (s > s[b] - 6 * edges.END_RUN)
        self.assertTrue((h[far] <= edges.RETAINING_MIN + (s[b] - s[far]) / edges.END_RUN + 1e-6).all())
        self.assertTrue((np.abs(np.diff(h[on])) <= 2.0 / edges.END_RUN + 1e-6).all())      # no step along its top
        self.assertTrue((h[on & (s < 60)] == 4.0).all())

    def test_wall_end_taper_per_kind_in_a_mixed_run(self):
        # (Task 8a fix) a valley wall that a retaining wall follows on the same side is one WALL run of two kinds (the game draws them
        # apart): the retaining stretch comes down at its own far end where its cut runs out, the valley wall keeps its height
        fade = lambda x, z: np.where((np.asarray(z) < -HW) & (np.asarray(x) >= 48.0), 4.5 * np.clip((100.0 - np.asarray(x)) / 20.0, 0, 1) * np.clip((-np.asarray(z) - HW - 1.0) / 1.0, 0, 1), 0.0)  # noqa: E731
        survey = [{"s0": 10, "s1": 50, "side": 0, "kind": "wall"}, {"s0": 50, "s1": 108, "side": 0, "kind": "retaining", "h": 3.0}]
        r = self.run_edges(straight(), fade, survey=survey)
        s, h, on, hd = r["s"], r["wall_h"][0], r["type"][0] == edges.WALL, r["hold"][0]
        k = np.flatnonzero(on & (hd == 1))
        self.assertTrue(len(k) > 15 and (on & (hd == 0)).any())
        self.assertAlmostEqual(h[k[-1]], edges.RETAINING_MIN, delta=0.05)                    # its own end, where the cut is gone
        np.testing.assert_allclose(h[on & (hd == 0) & (s < 44)], edges.VALLEY_WALL_H)       # the valley wall keeps its own height
        # (not the retaining wall's 3 m filled in from the image of the other kind; its last samples take the 5-sample median)
        self.assertTrue((h[on & (hd == 1) & (s > 56) & (s < 70)] == 3.0).all())             # the cut holds at its start: the image's height

    def test_parking_verge_short_of_a_bends_fold(self):
        # (Task 7) a lot on the inside of a 16 m bend: its verge ends short of FOLD x the radius (the cross-sections fold there)
        a = np.linspace(0, np.pi, 26)
        xz = np.stack([16 * np.sin(a), 16 - 16 * np.cos(a)], 1)      # a half circle of radius 16 m round (0, 16): a right-hand bend
        r = self.run_edges(xz, parking=[(box(1, 6, 12, 26), 0)])
        mid = slice(6, 20)
        self.assertTrue((r["type"][1, mid] == edges.NONE).all())
        self.assertTrue((r["off"][1, mid] <= edges.FOLD * 16 - edges.FOLD_GAP + 0.3).all() and (r["off"][1, mid] > 8).all())

    def test_survey_rock_carries_its_netting(self):
        # (Part E) a rock stretch the survey saw rockfall netting on: its runs say so ([.., net]), the others carry net 0
        survey = [{"s0": 0, "s1": 60, "side": 0, "kind": "rock", "net": True}, {"s0": 60, "s1": 200, "side": 0, "kind": "rock"}]
        r = self.run_edges(straight(), survey=survey)
        self.assertTrue((r["type"][0, 5:55] == edges.ROCK).all())
        self.assertTrue((r["net"][0, 5:28] == 1).all() and (r["net"][0, 32:55] == 0).all())
        rock = [x for x in edges.runs(r) if x[3] == edges.ROCK]
        self.assertTrue(rock and all(len(x) == 8 for x in rock))
        self.assertEqual(sorted({x[7] for x in rock}), [0, 1])

    def test_parking_wins_over_the_survey(self):
        lot = box(-10, HW - 0.5, 150, 12.0)
        r = self.run_edges(straight(), parking=[(lot, 0)], survey=[{"s0": 0, "s1": 200, "side": 1, "kind": "rail"}])
        self.assertTrue((r["type"][1, 10:50] == edges.NONE).all())
        self.assertTrue((r["surf"][1, 10:50] == 0).all())

    def test_forest_ends_verge(self):
        # forest from 5 m past the edge on both sides: the band ends at the tree line
        forest = lambda x, z: np.where(np.abs(np.asarray(z)) > HW + 5.0, 1, 4).astype(np.uint8)  # noqa: E731
        r = self.run_edges(straight(), cover=forest)
        mid = slice(10, 50)
        for side in (0, 1):
            self.assertTrue((r["type"][side, mid] == edges.NONE).all())
            np.testing.assert_allclose(r["off"][side, mid] - HW, 5.0, atol=0.5)
            self.assertTrue((r["surf"][side, mid] == 2).all())

    def test_forest_touching_road_keeps_a_shoulder(self):
        r = self.run_edges(straight(), cover=lambda x, z: np.full(np.shape(x), 2, np.uint8))
        np.testing.assert_allclose(r["off"][:, 10:50] - HW, 2.0, atol=1e-6)


class BakedFileTest(unittest.TestCase):
    PATH = os.path.join(HERE, "..", "..", "..", "tracks", "kesselberg.road.js")

    def load(self):
        import json
        if not os.path.exists(self.PATH):
            self.skipTest("tracks/kesselberg.road.js not baked")
        txt = open(self.PATH).read()
        return json.loads(txt[txt.index("AX.TRACKS.kesselberg = ") + len("AX.TRACKS.kesselberg = "):].rstrip().rstrip(";"))

    def test_invariants(self):
        import base64
        d = self.load()
        hw, L = d["width"] / 2, (len(d["pts"]) - 1) * d["strip"]["ds"]
        st = np.frombuffer(base64.b64decode(d["strip"]["y"]), "<i2").reshape(len(d["pts"]), 33)
        self.assertTrue((st[:, 16] == 0).all())
        for side in (0, 1):
            rs = sorted(r for r in d["edges"] if r[2] == side)
            self.assertEqual(rs[0][0], 0)
            self.assertAlmostEqual(rs[-1][1], L, delta=0.01)
            for a, b in zip(rs, rs[1:]):
                self.assertAlmostEqual(a[1], b[0], delta=1e-6)
        for r in d["edges"]:
            if r[3] == edges.NONE:
                self.assertAlmostEqual(r[4], hw + r[5], delta=0.06)


if __name__ == "__main__":
    unittest.main()
