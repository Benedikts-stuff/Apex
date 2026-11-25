import os
import sys
import unittest

import numpy as np
from shapely.geometry import Polygon, box

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import grade  # noqa: E402


class GradeTest(unittest.TestCase):
    """A road along x (z = 0, climbing 6 %), 7.5 m wide; on its right (z > 0, x east z south: the right of travel) the hillside
    falls 15 % away from it, with a gully 8 m deep crossing at x 60..80. A lot 6..14 m past the road's edge, x 30..110."""
    W = 7.5

    def ground(self, x, z):
        x, z = np.asarray(x, float), np.asarray(z, float)
        g = 0.06 * x - 0.15 * np.maximum(np.abs(z) - 3.75, 0)
        return g - 8.0 * np.exp(-((x - 70) / 8.0) ** 2) * (z > 4)

    def setUp(self):
        self.xz = np.stack([np.arange(0, 201, 2.0), np.zeros(101)], 1)
        self.y = 0.06 * self.xz[:, 0]
        self.lot = box(30, 3.75 + 6, 110, 3.75 + 14)
        self.S = grade.surfaces([self.lot], self.xz, self.y, self.W, self.ground)
        # one tile of 2 m nodes over all of it
        self.x0, self.z0 = -10.0, -40.0
        gx, gz = np.meshgrid(np.arange(-10, 211, 2.0), np.arange(-40, 81, 2.0))
        self.gx, self.gz = gx, gz
        self.H0 = self.ground(gx, gz)
        self.H = self.H0.copy()
        grade.grade(self.H, self.x0, self.z0, 2.0, self.S)

    def at(self, x, z):
        return self.H[int(round((z - self.z0) / 2)), int(round((x - self.x0) / 2))]

    def test_lot_is_road_continued_with_bounded_fall(self):
        S = self.S[0]
        self.assertTrue(S["near"])
        self.assertAlmostEqual(abs(S["fall"]), grade.NEAR_FALL)       # the 15 % hillside is held to a drainage fall
        for x in range(32, 109, 2):
            for z in (10.0, 12.0, 16.0):
                self.assertAlmostEqual(self.at(x, z), 0.06 * x - grade.NEAR_FALL * (z - 3.75), places=3, msg=(x, z))
        # across the lot (z 10 -> 16) it falls at most that, over the gully too
        for x in range(32, 109, 2):
            self.assertLessEqual(abs(self.at(x, 16.0) - self.at(x, 10.0)) / 6.0, grade.NEAR_FALL + 1e-9)

    def test_round_the_lot_a_batter_then_the_natural_ground(self):
        inside = np.array([self.lot.contains(__import__("shapely").geometry.Point(p)) for p in zip(self.gx.ravel(), self.gz.ravel())]).reshape(self.gx.shape)
        h = self.S[0]["h"](np.stack([self.gx.ravel(), self.gz.ravel()], 1)).reshape(self.gx.shape)
        dist = np.array([self.S[0]["poly"].distance(__import__("shapely").geometry.Point(p)) for p in zip(self.gx.ravel(), self.gz.ravel())]).reshape(self.gx.shape)
        r = np.maximum(0, dist - grade.SHOULDER)
        room = grade.BATTER * r + grade.CURVE * r * r
        self.assertTrue((np.abs(self.H - h) <= room + 1e-6)[(self.gz >= 3.75) & (dist <= grade.MARGIN)].all())      # (MARGIN: as far as it grades)
        # the gully beside the lot is filled to the batter, the meadow far below it left alone
        self.assertGreater(self.at(70, 20) - self.H0[int((20 - self.z0) / 2), int((70 - self.x0) / 2)], 3.0)
        self.assertEqual(self.at(150, 60), self.ground(150, 60))
        self.assertFalse(inside[self.gz < 3.75].any())

    def test_access_strip_to_the_road_is_graded(self):
        lot = Polygon([(80, 9.75), (110, 15.75), (110, 23.75), (80, 17.75)])      # its nearest point (80, 9.75): 6 m off the edge
        S = grade.surfaces([lot], self.xz, self.y, self.W, self.ground)
        H = self.H0.copy()
        grade.grade(H, self.x0, self.z0, 2.0, S)
        for x in (78.0, 80.0, 82.0):
            for z in (4.0, 6.0, 8.0):
                want = S[0]["h"](np.array([[x, z]]))[0]
                self.assertAlmostEqual(H[int(round((z - self.z0) / 2)), int(round((x - self.x0) / 2))], want, places=4, msg=(x, z))
        # further along the road, between it and the lot, the hillside keeps its natural fall
        self.assertEqual(H[int((6 - self.z0) / 2), int((104 - self.x0) / 2)], self.H0[int((6 - self.z0) / 2), int((104 - self.x0) / 2)])

    def test_no_step_behind_a_kink(self):
        # the road turns 4 degrees at x = 100 (to the right, toward +z): 25 m out on the inside the nearest point of the 2 m
        # polyline jumps metres along the road; the lot's surface must not
        a = np.radians(4)
        xz = np.concatenate([np.stack([np.arange(0, 100, 2.0), np.zeros(50)], 1),
                             np.stack([100 + np.arange(0, 100, 2.0) * np.cos(a), np.arange(0, 100, 2.0) * np.sin(a)], 1)])
        s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(xz, axis=0).T))])
        S = grade.surfaces([box(80, 10, 120, 32)], xz, 0.08 * s, self.W, self.ground)[0]
        self.assertTrue(S["near"])
        x = np.arange(80, 120.01, 0.5)
        h = S["h"](np.stack([x, np.full_like(x, 27.0)], 1))
        self.assertLess(np.abs(np.diff(h)).max(), 0.08 * 0.5 * 1.5 + 0.015 * 0.5)

    def test_road_and_far_side_untouched(self):
        far = self.gz <= 3.75 - grade.UNDER - 1e-9
        self.assertTrue(np.array_equal(self.H[far], self.H0[far]))

    def test_far_lot_is_a_plane_held_to_slope_max(self):
        lot = box(60, 150, 90, 170)       # 146 m off the road: not reached from it
        S = grade.surfaces([lot], self.xz, self.y, self.W, self.ground)[0]
        self.assertFalse(S["near"])
        self.assertAlmostEqual(S["fall"], grade.SLOPE_MAX)
        P = np.array([[61.0, 151.0], [89.0, 151.0], [61.0, 169.0], [89.0, 169.0]])
        hs = S["h"](P)
        self.assertLessEqual(abs(hs[1] - hs[0]) / 28, grade.SLOPE_MAX + 1e-9)
        self.assertLessEqual(np.hypot((hs[1] - hs[0]) / 28, (hs[2] - hs[0]) / 18), grade.SLOPE_MAX + 1e-9)
        # level on average with the ground it stands on
        nat = self.ground(np.arange(60, 91, 1.0)[:, None], np.arange(150, 171, 1.0)[None, :])
        self.assertLess(abs(np.mean(S["h"](np.stack(np.meshgrid(np.arange(60, 91, 1.0), np.arange(150, 171, 1.0), indexing="ij"), -1).reshape(-1, 2))) - nat.mean()), 0.3)

    def test_no_cliff_where_the_hillside_is_steeper_than_the_batter(self):
        # beyond a lot the hillside falls 90 % (steeper than any batter: a fill slope from the lot never meets it): the graded
        # ground must still come back to the hillside without a step, by the edge of what is graded at the latest
        steep = lambda x, z: 0.06 * np.asarray(x, float) - 0.9 * np.maximum(np.asarray(z, float) - 3.75, 0)  # noqa: E731
        S = grade.surfaces([box(30, 9.75, 110, 17.75)], self.xz, self.y, self.W, steep)
        gx, gz = np.meshgrid(np.arange(-10, 211, 2.0), np.arange(-40, 81, 2.0))
        H0 = steep(gx, gz)
        H = H0.copy()
        grade.grade(H, -10.0, -40.0, 2.0, S)
        slope = lambda A: max(np.abs(np.diff(A, axis=0)).max(), np.abs(np.diff(A, axis=1)).max()) / 2.0  # noqa: E731
        # (a fill flank where the cone meets the hillside is steep, about 2.5 m per m between 2 m nodes; a cliff where the
        # grading stops was 13)
        self.assertLess(slope(H), 3.0)
        self.assertTrue(np.array_equal(H[gz >= 17.75 + grade.MARGIN + 2], H0[gz >= 17.75 + grade.MARGIN + 2]))

    def test_lot_past_the_road_end_graded_all_round(self):
        lot = box(212, -6, 236, 6)        # straight on past the road's last point (x 200), across its line
        S = grade.surfaces([lot], self.xz, self.y, self.W, self.ground)
        self.assertFalse(S[0]["near"])
        x0, z0 = 190.0, -30.0
        gx, gz = np.meshgrid(np.arange(190, 261, 2.0), np.arange(-30, 31, 2.0))
        H0 = self.ground(gx, gz)
        H = H0.copy()
        grade.grade(H, x0, z0, 2.0, S)
        inside = (gx >= 212) & (gx <= 236) & (gz >= -6) & (gz <= 6)
        want = S[0]["h"](np.stack([gx[inside], gz[inside]], 1))
        self.assertLess(np.abs(H[inside] - want).max(), 1e-9)
        # the road's last metres and FAR_CLEAR beside them keep their ground
        near = np.hypot(np.maximum(gx - 200, 0), np.maximum(np.abs(gz) - 0, 0)) < 3.75 + grade.FAR_CLEAR
        near &= gx <= 200
        self.assertTrue(np.array_equal(H[near], H0[near]))

    def test_lot_on_the_left_grades_the_left(self):
        lot = box(30, -(3.75 + 12), 110, -(3.75 + 4))
        S = grade.surfaces([lot], self.xz, self.y, self.W, self.ground)
        H = self.H0.copy()
        grade.grade(H, self.x0, self.z0, 2.0, S)
        right = self.gz >= -(3.75 - grade.UNDER) + 1e-9
        self.assertTrue(np.array_equal(H[right], self.H0[right]))
        self.assertEqual(S[0]["side"], -1)




class LotsTogetherTest(unittest.TestCase):
    """(Task 7) lots near each other: graded as one where they touch, each one's own ground kept against a later neighbour's cut,
    and the smaller of two that only a cliff could join left out; a lot reaching toward a tight bend's centre left out"""
    W = 7.5

    def setUp(self):
        self.xz = np.stack([np.arange(0, 301, 2.0), np.zeros(151)], 1)
        self.y = np.zeros(151)

    def test_touching_lots_are_one_surface(self):
        a, b = box(-60, 40, -40, 60), box(-38, 40, -20, 60)      # 2 m apart, away from the road (past its start)
        self.assertEqual(grade.groups([a, b]), [[0, 1]])
        S = grade.surfaces([a, b], self.xz, self.y, self.W, lambda x, z: 0.1 * np.asarray(x, float))
        self.assertEqual(len(S), 1)
        self.assertEqual(S[0]["lots"], [0, 1])

    def test_a_later_lot_does_not_tilt_an_earlier_one(self):
        # two far lots 8 m apart on a hillside rising 0.5 m per metre in x: the second's cut and fill reaches the first
        ground = lambda x, z: 0.5 * np.asarray(x, float)  # noqa: E731
        a, b = box(100, 40, 120, 60), box(128, 40, 148, 60)
        S = grade.surfaces([a, b], self.xz, self.y, self.W, ground)
        gx, gz = np.meshgrid(np.arange(80, 171, 2.0), np.arange(20, 81, 2.0))
        H = ground(gx, gz)
        grade.grade(H, 80.0, 20.0, 2.0, S)
        inside = np.array([a.contains(__import__("shapely").geometry.Point(p)) for p in zip(gx.ravel(), gz.ravel())]).reshape(gx.shape)
        want = S[0]["h"](np.stack([gx[inside], gz[inside]], 1))
        np.testing.assert_allclose(H[inside], want, atol=1e-6)
        self.assertEqual(grade.clashes(S), [0])      # (a 4 % plane each, 14 m apart in height across 8 m: one out - equal, the first)

    def test_lot_inside_a_tight_bend_is_left_out(self):
        a = np.linspace(0, np.pi, 26)
        xz = np.stack([16 * np.sin(a), 16 - 16 * np.cos(a)], 1)
        S = grade.surfaces([box(1, 6, 12, 26)], xz, np.zeros(26), self.W, lambda x, z: np.zeros(np.shape(x)))
        self.assertTrue(S[0]["near"] and S[0]["bend"] > grade.BEND)
        self.assertEqual(grade.clashes(S), [0])


if __name__ == "__main__":
    unittest.main()
