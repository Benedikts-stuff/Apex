import os
import sys
import unittest

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import heights  # noqa: E402
import road_step  # noqa: E402
import vscale  # noqa: E402

REF = 700.0


class Src:
    tiles = {"a": 1}

    def __init__(self, fn):
        self.sample = fn

    def tiles_for(self, bbox):
        return ("loaded", bbox)


def plane(x, z):
    return REF + 0.05 * np.asarray(x, float) + 0.0 * np.asarray(z, float)


def gully(x, z):
    x = np.asarray(x, float)
    return plane(x, z) - 6.0 * (np.abs(x - 600.0) < 7.5)


def road(n=1200):
    return np.array([[float(i), 0.0] for i in range(n + 1)])


class VScaleTest(unittest.TestCase):
    def test_identity_at_one(self):
        src = Src(plane)
        self.assertIs(vscale.wrap(src, 1.0, REF), src)

    def test_scales_around_ref(self):
        src = Src(lambda E, N: 700.0 + 0.1 * np.asarray(E, float))
        w = vscale.wrap(src, 1.3, 700.0)
        self.assertAlmostEqual(float(w.sample(100.0, 0)), 713.0)
        np.testing.assert_allclose(w.sample(np.array([0.0, 100.0]), 0), [700.0, 713.0])
        self.assertTrue(np.isnan(vscale.wrap(Src(lambda E, N: np.array([np.nan, 710.0])), 1.3, 700.0).sample(0, 0)[0]))

    def test_forwards_attributes(self):
        src = Src(plane)
        w = vscale.wrap(src, 1.3, 0)
        self.assertIs(w.tiles, src.tiles)
        self.assertEqual(w.tiles_for((1, 2, 3, 4)), ("loaded", (1, 2, 3, 4)))

    def test_reference(self):
        self.assertEqual(vscale.reference(Src(lambda E, N: E + N), (3.0, 4.0)), 7.0)

    def test_profile_grade_scales(self):
        w = vscale.wrap(Src(plane), 1.3, REF)
        _, _, rep = heights.road_profile(road(), w.sample, 6.5, [])
        self.assertAlmostEqual(rep["max_grade"], 0.065, delta=0.002)

    def test_dip_fill_scale_invariant(self):
        res = {}
        for k in (1.0, 1.3):
            w = vscale.wrap(Src(gully), k, REF)
            s, y, rep = heights.road_profile(road(), w.sample, 6.5, [(592.0, 608.0)])
            res[k] = (rep["filled_dips"], s, y)
            m = (s > 585) & (s < 615)
            self.assertLess(np.abs(np.diff(y[m], 2)).max(), 1e-3)
        self.assertEqual(res[1.0][0], res[1.3][0])

    def test_subtitle(self):
        self.assertEqual(road_step.subtitle("B 11", 4.472), {"de": "Bergrennen · B11 · 4,5 km", "en": "Hill climb · B11 · 4.5 km"})
        self.assertEqual(road_step.subtitle("B 308", 5.286)["en"], "Hill climb · B308 · 5.3 km")


if __name__ == "__main__":
    unittest.main()
