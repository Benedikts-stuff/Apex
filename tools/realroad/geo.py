"""Coordinates: WGS84 lon/lat in, the game's local metres out.

The game works in metres around the track start. We use ETRS89 / UTM 32N (EPSG:25832) because it is also the grid of the
Bavarian elevation models, so heights and the road line share one frame without a second conversion.
"""
import numpy as np
from pyproj import Transformer

# always_xy: arguments are (lon, lat), results (easting, northing)
UTM = Transformer.from_crs("EPSG:4326", "EPSG:25832", always_xy=True)


def to_local(lon, lat, origin_utm):
    """(lon, lat) -> (x, z) in metres. x grows east, z grows south (the game's z axis points the other way than north)."""
    e, n = UTM.transform(lon, lat)
    return e - origin_utm[0], -(n - origin_utm[1])


UTM_INV = Transformer.from_crs("EPSG:25832", "EPSG:4326", always_xy=True)


def to_lonlat(x, z, origin_utm):
    """Inverse of to_local, for arrays: (x, z) game metres -> (lon, lat)."""
    return UTM_INV.transform(origin_utm[0] + np.asarray(x, float), origin_utm[1] - np.asarray(z, float))
