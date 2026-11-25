"""Copernicus GLO-30: the 30 m global surface model, as 1 degree COG GeoTIFFs on a public S3 bucket (WGS84, EGM2008 heights).

Source:  https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N47_00_E011_00_DEM/Copernicus_DSM_COG_10_N47_00_E011_00_DEM.tif
         (~42 MB each). Tile name = south-west corner (latitude 2 digits, longitude 3 digits).
Licence: "Contains modified Copernicus DEM GLO-30 data (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018
         provided under COPERNICUS by the European Union and ESA; all rights reserved."
It is a surface model (tree tops, roofs), so the game uses it only for the far rings, never near the road.
"""
import math
import os

import numpy as np
import rasterio
import requests

URL = ("https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N%02d_00_E%03d_00_DEM/"
       "Copernicus_DSM_COG_10_N%02d_00_E%03d_00_DEM.tif")
UA = {"User-Agent": "apex-realroad-bake/1.0"}
LICENCE = ("Contains modified Copernicus DEM GLO-30 data (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH "
           "2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved")


class Glo30:
    def __init__(self, cache_dir):
        self.cache_dir = os.path.join(cache_dir, "glo30")
        os.makedirs(self.cache_dir, exist_ok=True)
        self.tiles = {}  # (lat, lon) of the south-west corner -> (array [row 0 = north], affine (a, c, e, f))

    def _load(self, key):
        lat, lon = key
        url = URL % (lat, lon, lat, lon)
        path = os.path.join(self.cache_dir, os.path.basename(url))
        if not os.path.exists(path):
            with requests.get(url, headers=UA, timeout=300, stream=True) as r:
                r.raise_for_status()
                with open(path + ".part", "wb") as f:
                    for chunk in r.iter_content(1 << 20):
                        f.write(chunk)
            os.replace(path + ".part", path)
        with rasterio.open(path) as ds:
            a = ds.read(1).astype("float32")
            if ds.nodata is not None:
                a[a == ds.nodata] = np.nan
            t = ds.transform
            return a, (t.a, t.c, t.e, t.f)

    def sample(self, lon, lat):
        """Bilinear heights (m) at arrays of lon/lat; NaN where the tile has no data (sea, or not in the bucket)."""
        lon, lat = np.asarray(lon, float), np.asarray(lat, float)
        out = np.full(lon.shape, np.nan)
        tl, tn = np.floor(lat).astype(int), np.floor(lon).astype(int)
        for key in set(zip(tl.ravel().tolist(), tn.ravel().tolist())):
            if key not in self.tiles:
                try:
                    self.tiles[key] = self._load(key)
                except requests.HTTPError:
                    self.tiles[key] = None  # ocean tiles are simply absent from the bucket
            t = self.tiles[key]
            if t is None:
                continue
            a, (ta, tc, te, tf) = t
            m = (tl == key[0]) & (tn == key[1])
            c = (lon[m] - tc) / ta - 0.5  # pixel centres sit half a pixel in
            r = (lat[m] - tf) / te - 0.5
            c = np.clip(c, 0, a.shape[1] - 1.001)
            r = np.clip(r, 0, a.shape[0] - 1.001)
            c0, r0 = np.floor(c).astype(int), np.floor(r).astype(int)
            fc, fr = c - c0, r - r0
            out[m] = ((1 - fc) * (1 - fr) * a[r0, c0] + fc * (1 - fr) * a[r0, c0 + 1]
                      + (1 - fc) * fr * a[r0 + 1, c0] + fc * fr * a[r0 + 1, c0 + 1])
        return out
