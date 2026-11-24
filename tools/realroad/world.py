"""Terrain of one real road: 128 m tiles at 2 m along the corridor, coarser rings of far terrain, all relative to the start.

Heights are metres above `alt0` (the road's altitude at s = 0). Grids are sampled at nodes: height(i, j) is at
(x0 + i*step, z0 + j*step), stored row-major with j (z, southwards) as the row index.
"""
import math

import numpy as np
from shapely.geometry import LineString, box

TILE = 128  # tile edge in metres; 2 m heights -> 65 x 65 nodes (edges shared with the neighbour), 4 m cover -> 33 x 33
H_STEP = 2
C_STEP = 4
# far terrain: (cell size, reach from the road). DGM1 only where the cell is inside a loaded tile, else Copernicus GLO-30
RINGS = [(20, 3000), (60, 12000), (240, None)]  # None = far_km from the config


def tiles_for_line(xz, corridor, size=TILE):
    """Origins (x0, z0) of every size-grid tile whose rectangle lies within `corridor` metres of the polyline xz."""
    xz = np.asarray(xz, float)
    line = LineString(xz)
    i0, i1 = np.floor((xz.min(0) - corridor) / size).astype(int), np.floor((xz.max(0) + corridor) / size).astype(int)
    out = []
    for j in range(i0[1], i1[1] + 1):
        for i in range(i0[0], i1[0] + 1):
            if box(i * size, j * size, (i + 1) * size, (j + 1) * size).distance(line) <= corridor:
                out.append((i * size, j * size))
    return out


def encode_tile(h, unit=0.01):
    """Heights (m) -> (min, uint16 array of (h - min) in units): 0.01 m gives 655 m of range per tile."""
    h = np.asarray(h, float)
    if not np.isfinite(h).all():
        raise ValueError("tile has %d cells without height" % (~np.isfinite(h)).sum())
    mn = math.floor(float(h.min()) / unit) * unit
    q = np.rint((h - mn) / unit)
    if q.max() > 65535:
        raise ValueError("tile spans %.0f m: too much for uint16 at %g m" % (h.max() - mn, unit))
    return round(mn, 4), q.astype("<u2")


def decode_tile(mn, q, unit=0.01):
    return mn + np.asarray(q, float) * unit


class Terrain:
    """Heights relative to alt0 at game coordinates: DGM1 where it has data, GLO-30 elsewhere."""

    def __init__(self, dgm, glo, origin, alt0):
        self.dgm, self.glo, self.origin, self.alt0 = dgm, glo, origin, alt0
        self.bias = 0.0  # GLO-30 minus DGM1 over the area both cover (a surface model sits above the ground), see calibrate
        self.fallback_cells = 0

    def _dgm(self, x, z):
        return self.dgm.sample(self.origin[0] + x, self.origin[1] - z)

    def _glo(self, x, z):
        import geo
        lon, lat = geo.to_lonlat(x, z, self.origin)
        return self.glo.sample(lon, lat) - self.bias

    def height(self, x, z, use_dgm=True):
        x, z = np.asarray(x, float), np.asarray(z, float)
        h = self._dgm(x, z) if use_dgm else np.full(x.shape, np.nan)
        bad = ~np.isfinite(h)
        if bad.any():
            h = h.copy()
            h[bad] = self._glo(x[bad], z[bad])
            if use_dgm:
                self.fallback_cells += int(bad.sum())
        return h - self.alt0

    def dgm_height(self, x, z):
        """DGM1 only (NaN where it has no data), relative to alt0."""
        return self._dgm(np.asarray(x, float), np.asarray(z, float)) - self.alt0

    def glo_raw(self, x, z):
        """GLO-30 without the surface-model correction, relative to alt0 (water surfaces are not biased)."""
        return self._glo(np.asarray(x, float), np.asarray(z, float)) + self.bias - self.alt0

    def calibrate(self, x, z):
        """Median of GLO-30 minus DGM1 at points where both exist; GLO-30 is lowered by it so the rings meet the DGM1 area."""
        d = self._glo(x, z) + self.bias - self._dgm(x, z)
        d = d[np.isfinite(d)]
        self.bias = float(np.median(d)) if len(d) else 0.0
        return self.bias, (float(np.percentile(d, 10)), float(np.percentile(d, 90))) if len(d) else (0, 0)


def grid(terrain, x0, z0, nx, nz, step, use_dgm):
    X, Z = np.meshgrid(x0 + step * np.arange(nx), z0 + step * np.arange(nz))
    return terrain.height(X, Z, use_dgm)


def ring_bounds(xz, reach, step):
    """Grid (x0, z0, nx, nz) of `step` cells covering the line's bounding box plus reach, aligned to multiples of step."""
    lo, hi = xz.min(0) - reach, xz.max(0) + reach
    x0, z0 = math.floor(lo[0] / step) * step, math.floor(lo[1] / step) * step
    return x0, z0, int((hi[0] - x0) // step) + 2, int((hi[1] - z0) // step) + 2


def far_cover(items, x0, z0, nx, nz, step):
    """The coarse cover raster of a far ring: uint8 [nz, nx], node (i, j) holds the class at (x0 + i*step, z0 + j*step) - the
    ring's own nodes, so the game reads it with the ring's indices (ring 0: 20 m, out to 3 km)."""
    import cover
    return cover.rasterize(items, x0, z0, nx, nz, step)


def encode_ring(h):
    """Decimetre uint16 relative to a floored 0.1 m minimum."""
    mn, q = encode_tile(h, 0.1)
    return mn, q


def water_level(terrain, p, geo_offset=0.0, big=1e5):
    """Surface height (relative to alt0) of a water polygon.

    Where DGM1 has data over the water it shows the surface itself, so its median wins: the plane then sits exactly on the
    ground mesh and never below it. Without DGM1 the level comes from GLO-30 (flat over water) plus geo_offset, the
    DGM1-minus-GLO difference measured over lakes that have both (a fraction of a metre of geoid/datum difference).
    Small ponds are not flat in GLO-30 (30 m cells), so they take the lowest DGM1 shore vertex."""
    import shapely
    minx, minz, maxx, maxz = p.bounds
    step = max(10.0, math.sqrt(p.area / 300))
    X, Z = np.meshgrid(np.arange(minx, maxx, step), np.arange(minz, maxz, step))
    m = shapely.contains_xy(p, X, Z)
    if m.sum() < 3:
        v = terrain.height(*np.array(p.exterior.coords).T)
        return float(np.nanmin(v))
    d = terrain.dgm_height(X[m], Z[m])
    d = d[np.isfinite(d)]
    if len(d) >= 3:
        return float(np.median(d))
    if p.area > big:
        return float(np.nanmedian(terrain.glo_raw(X[m], Z[m]))) + geo_offset
    return float(np.nanmedian(terrain.height(X[m], Z[m])))


def lake_geo_offset(terrain, polys):
    """Median of DGM1 minus raw GLO-30 over the interiors of all given polygons where both have data (0 if none)."""
    import shapely
    diffs = []
    for p in polys:
        minx, minz, maxx, maxz = p.bounds
        step = max(10.0, math.sqrt(p.area / 300))
        X, Z = np.meshgrid(np.arange(minx, maxx, step), np.arange(minz, maxz, step))
        m = shapely.contains_xy(p, X, Z)
        if m.any():
            diffs.append(terrain.dgm_height(X[m], Z[m]) - terrain.glo_raw(X[m], Z[m]))
    d = np.concatenate(diffs) if diffs else np.array([])
    d = d[np.isfinite(d)]
    return float(np.median(d)) if len(d) else 0.0
