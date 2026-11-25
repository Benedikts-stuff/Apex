import os
import sys
import unittest

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import heights  # noqa: E402

SLOPE = 0.08
WIDTH = 6.5


def road(n=1200, step=1.0):
    """A straight road along +x, 1200 m long (the DEM below varies along x only, so the shape of the road is irrelevant)."""
    return np.array([[i * step, 0.0] for i in range(n + 1)])


def plane(x, z):
    return SLOPE * x


class ProfileTest(unittest.TestCase):
    def test_profile_follows_slope(self):
        s, y, rep = heights.road_profile(road(), plane, WIDTH)
        self.assertAlmostEqual(rep["max_grade"], SLOPE, delta=0.002)
        self.assertAlmostEqual(rep["gain_m"], SLOPE * rep["length_m"], delta=0.5)
        self.assertAlmostEqual(rep["length_m"], 1200, delta=2)
        self.assertAlmostEqual(s[1] - s[0], 2.0, places=6)

    def test_spike_removed(self):
        def bumpy(x, z):  # a culvert wall: 1.2 m high, 2 m wide, at s = 300
            return plane(x, z) + np.where((x >= 299) & (x <= 301), 1.2, 0.0)

        s, y, rep = heights.road_profile(road(), bumpy, WIDTH)
        i = int(np.argmin(abs(s - 300)))
        self.assertLess(abs(y[i] - plane(s[i], 0)), 0.15)
        self.assertLessEqual(rep["max_grade_change_10m"], 0.02)

    def test_crest_kept(self):
        def crest(x, z):  # a smooth 3 m hump, 60 m long
            u = (x - 600) / 30.0
            return plane(x, z) + np.where(abs(u) < 1, 3.0 * (1 - u * u) ** 2, 0.0)

        s, y, rep = heights.road_profile(road(), crest, WIDTH)
        self.assertGreaterEqual(float((y - SLOPE * s).max()), 2.7)

    def test_untagged_culvert_dip_filled(self):
        def dip(x, z):  # the DEM shows the stream gully, not the bridge: 5 m deep, 16 m wide
            return plane(x, z) - np.where((x >= 592) & (x <= 608), 5.0, 0.0)

        s, y, rep = heights.road_profile(road(), dip, WIDTH)
        self.assertLess(float(abs(y - SLOPE * s).max()), 0.3)
        self.assertEqual(rep["filled_dips"], 1)

    def test_sloped_gully_leaves_no_kink(self):
        def gully(x, z):  # what the real DEM shows: flanks that slope over 4 m each side, 5 m deep, 12 m flat bottom
            u = np.clip((abs(x - 600) - 6) / 4.0, 0.0, 1.0)  # 0 inside the bottom, 1 outside
            return plane(x, z) - 5.0 * (1 - u)

        s, y, rep = heights.road_profile(road(), gully, WIDTH)
        self.assertLessEqual(rep["max_grade_change_10m"], 0.02)
        self.assertAlmostEqual(rep["max_grade"], SLOPE, delta=0.01)

    def test_bridge_is_bridged_linearly(self):
        def dip(x, z):  # the river valley under a bridge: ground 8 m below the deck
            return plane(x, z) - np.where((x >= 400) & (x <= 480), 8.0, 0.0)

        s, y, _ = heights.road_profile(road(), dip, WIDTH, bridges=[(400.0, 480.0)])
        i = int(np.argmin(abs(s - 440)))
        self.assertLess(abs(y[i] - plane(440, 0)), 0.5)

    def test_bridge_over_sloped_gully_leaves_no_kink(self):
        def gully(x, z):  # the span ends where the flanks begin, as OSM tags them; flanks 4 m wide, 8 m deep
            u = np.clip((abs(x - 440) - 40) / 4.0, 0.0, 1.0)
            return plane(x, z) - 8.0 * (1 - u)

        s, y, rep = heights.road_profile(road(), gully, WIDTH, bridges=[(400.0, 480.0)])
        self.assertLessEqual(rep["max_grade_change_10m"], 0.02)


class PitchTest(unittest.TestCase):
    """Task 11e: the smoothing must not flatten a real short pitch. Over 50 m windows clear of the gully fills the baked grade
    stays within 1 point of the raw lane median's (the DGM1 under the road, no smoothing)."""

    def test_short_pitch_kept(self):
        def pitch(x, z):  # 8 % road with a 40 m pitch at 14 % (eased in and out over 10 m each)
            u = np.clip((x - 600) / 40.0, 0.0, 1.0)
            return plane(x, z) + 0.06 * 40.0 * (u - np.sin(2 * np.pi * u) / (2 * np.pi))

        s, y, rep = heights.road_profile(road(), pitch, WIDTH)
        self.assertLessEqual(rep["pitch_loss_50m"], 0.01)
        i0, i1 = int(np.argmin(abs(s - 595))), int(np.argmin(abs(s - 645)))
        real = float(pitch(s[i1], 0) - pitch(s[i0], 0)) / (s[i1] - s[i0])      # 12.8 % over the 50 m round the pitch
        self.assertGreater((y[i1] - y[i0]) / (s[i1] - s[i0]), real - 0.01)

    def test_pitch_loss_measures_flattening(self):
        s = np.arange(0, 400, 2.0)
        raw = np.where(s < 200, 0.06 * s, 12 + 0.12 * (s - 200))
        flat = 0.09 * s  # a profile smoothed into one grade: the 12 % half lost 3 points
        self.assertAlmostEqual(heights.pitch_loss(s, raw, flat, np.zeros(len(s), bool)), 0.03, places=6)
        # a window touching a fill is not compared (the gully is not a pitch)
        fill = s >= 200
        self.assertLess(heights.pitch_loss(s, raw, flat, fill), 0.01)


if __name__ == "__main__":
    unittest.main()
