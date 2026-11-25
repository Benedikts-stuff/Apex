import os
import sys
import tempfile
import unittest

import numpy as np
import rasterio
from rasterio.transform import from_origin

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import dem  # noqa: E402


class BorderTile(unittest.TestCase):
    def test_partial_tile_is_padded_with_nan(self):
        with tempfile.TemporaryDirectory() as td:
            os.makedirs(os.path.join(td, "dgm1"))
            with rasterio.open(os.path.join(td, "dgm1", "608_5261.tif"), "w", driver="GTiff", height=1000, width=437,
                               count=1, dtype="float32", transform=from_origin(608000, 5262000, 1, 1)) as ds:
                ds.write(np.full((1, 1000, 437), 900.0, dtype="float32"))
            d = dem.Dgm1Bayern(td)
            d.tiles_for((608100, 5261100, 608100, 5261100))
            a = d.tiles[(608, 5261)]
            self.assertEqual(a.shape, (1000, 1000))
            self.assertEqual(float(a[0, 0]), 900.0)
            self.assertTrue(np.isnan(a[:, 437:]).all())
            self.assertFalse(np.isnan(a[:, :437]).any())


if __name__ == "__main__":
    unittest.main()
