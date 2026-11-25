"""DGM1 Bayern: the 1 m terrain model of the Bavarian state survey, as 1 km GeoTIFF tiles in ETRS89 / UTM 32N.

Source:  https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=dgm1  (Bayerische Vermessungsverwaltung, Open Data)
Files:   https://download1.bayernwolke.de/a/dgm/dgm1/<E>_<N>.tif   where E, N are the tile's south-west corner in km
         (the tile holding easting 676644, northing 5278689 is 676_5278.tif; about 2.6 MB each)
Licence: CC BY 4.0, "(c) Bayerische Vermessungsverwaltung, www.geodaten.bayern.de" (state the source wherever the data shows).
"""
import math
import os

import numpy as np
import rasterio
import requests

URL = "https://download1.bayernwolke.de/a/dgm/dgm1/%d_%d.tif"
UA = {"User-Agent": "apex-realroad-bake/1.0"}
LICENCE = "DGM1 (c) Bayerische Vermessungsverwaltung, www.geodaten.bayern.de, CC BY 4.0"
TILE_M = 1000


class Dgm1Bayern:
    def __init__(self, cache_dir):
        self.cache_dir = os.path.join(cache_dir, "dgm1")
        os.makedirs(self.cache_dir, exist_ok=True)
        self.tiles = {}  # (e_km, n_km) -> float32 array [row 0 = north edge], NaN for no data

    def tiles_for(self, bbox_utm):
        """Make sure every tile touching (emin, nmin, emax, nmax) is downloaded and loaded; returns their keys."""
        emin, nmin, emax, nmax = bbox_utm
        keys = [(e, n) for e in range(int(emin // TILE_M), int(emax // TILE_M) + 1)
                for n in range(int(nmin // TILE_M), int(nmax // TILE_M) + 1)]
        for k in keys:
            if k not in self.tiles:
                self.tiles[k] = self._load(k)
        return keys

    def _load(self, key):
        path = os.path.join(self.cache_dir, "%d_%d.tif" % key)
        if not os.path.exists(path):
            r = requests.get(URL % key, headers=UA, timeout=120)
            r.raise_for_status()
            with open(path + ".part", "wb") as f:
                f.write(r.content)
            os.replace(path + ".part", path)
        with rasterio.open(path) as ds:
            a = ds.read(1).astype("float32")
            if ds.nodata is not None:
                a[a == ds.nodata] = np.nan
            b = ds.bounds
            if a.shape != (TILE_M, TILE_M) and (round(b.left), round(b.top)) == (key[0] * TILE_M, (key[1] + 1) * TILE_M) \
                    and a.shape[0] <= TILE_M and a.shape[1] <= TILE_M:
                # border tile: the survey ends at the state border (the Oberjoch tile 608_5261 stops at the Austrian
                # border); the missing part is NaN, so the world step fills it from GLO-30
                full = np.full((TILE_M, TILE_M), np.nan, dtype="float32")
                full[:a.shape[0], :a.shape[1]] = a
                return full
            if (round(b.left), round(b.bottom)) != (key[0] * TILE_M, key[1] * TILE_M) or a.shape != (TILE_M, TILE_M):
                raise ValueError("%s: unexpected extent/size %s %s" % (path, tuple(b), a.shape))
        return a

    def _cell(self, e, n):
        """Height of the cell holding integer metre indices (e, n) = floor of the coordinates; NaN outside the loaded tiles."""
        out = np.full(np.shape(e), np.nan, dtype="float64")
        for (te, tn), a in self.tiles.items():
            m = (e // TILE_M == te) & (n // TILE_M == tn)
            if m.any():
                out[m] = a[TILE_M - 1 - (n[m] - tn * TILE_M), e[m] - te * TILE_M]
        return out

    def sample(self, E, N):
        """Bilinear height in metres at UTM easting/northing (scalars or arrays). Heights are cell-centre values, so
        the interpolation grid is shifted half a metre. Tiles must have been loaded with tiles_for first."""
        scalar = np.ndim(E) == 0
        E, N = np.atleast_1d(np.asarray(E, float)), np.atleast_1d(np.asarray(N, float))
        x, y = E - 0.5, N - 0.5
        x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
        fx, fy = x - x0, y - y0
        h = ((1 - fx) * (1 - fy) * self._cell(x0, y0) + fx * (1 - fy) * self._cell(x0 + 1, y0)
             + (1 - fx) * fy * self._cell(x0, y0 + 1) + fx * fy * self._cell(x0 + 1, y0 + 1))
        return float(h[0]) if scalar else h
