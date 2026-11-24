"""Road height profile from a DEM.

The DEM is a bare-earth model, so it holds the road surface but also kerbs, culvert walls, ditches and (under bridges)
the valley floor. We therefore sample across the whole lane, take the median, and smooth robustly; bridge spans are
cut out and replaced by a straight line between their ends.
"""
import numpy as np
from scipy.ndimage import binary_dilation, gaussian_filter1d, grey_closing, median_filter

STEP = 2.0  # metres between profile samples
LANE_POINTS = 5  # samples across the lane, from -width/2 to +width/2
MEDIAN_N = 9  # samples (18 m): wider than any culvert wall or kerb, narrower than any real crest
CLOSE_N = 21  # samples (40 m): the widest unmarked bridge or culvert gap we fill
MIN_DIP_M = 1.0  # a dip shallower than this is a real vertical curve and stays
SIGMA_M = 6.0  # Gaussian smoothing after the median


def resample(xz, step=STEP):
    """Points every `step` metres of arc length along the polyline (the OSM nodes can be 100 m apart)."""
    xz = np.asarray(xz, float)
    seg = np.hypot(*np.diff(xz, axis=0).T)
    cum = np.concatenate([[0.0], np.cumsum(seg)])
    s = np.arange(0.0, cum[-1] + 1e-9, step)
    return s, np.column_stack([np.interp(s, cum, xz[:, 0]), np.interp(s, cum, xz[:, 1])])


def _normals(P):
    t = np.gradient(P, axis=0)
    t /= np.maximum(np.hypot(t[:, 0], t[:, 1]), 1e-9)[:, None]
    return np.column_stack([-t[:, 1], t[:, 0]])


def _min_radius(P, span=5):
    """Smallest circumradius of three points `span` samples apart (10 m: finer than the smoothed line's own noise)."""
    a, b, c = P[:-2 * span], P[span:-span], P[2 * span:]
    ab, bc, ca = (np.hypot(*(u - v).T) for u, v in ((a, b), (b, c), (c, a)))
    area2 = abs((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]))
    with np.errstate(divide="ignore"):
        r = ab * bc * ca / (2 * np.maximum(area2, 1e-9))
    return float(r.min())


def road_profile(xz, sample_fn, width, bridges=()):
    """-> (s, y, report). `xz` is the road line in metres, `sample_fn(x, z)` the (vectorised) DEM height,
    `bridges` a list of (s0, s1) spans, in metres along `xz`, where the DEM shows ground and not the deck."""
    s, P = resample(xz)
    n = _normals(P)
    offsets = np.linspace(-width / 2, width / 2, LANE_POINTS)
    cross = np.stack([sample_fn(P[:, 0] + o * n[:, 0], P[:, 1] + o * n[:, 1]) for o in offsets])
    y = np.median(cross, axis=0)

    # Bridges first: a median would otherwise smear the valley floor into the approaches.
    for s0, s1 in bridges:
        inside = (s >= s0) & (s <= s1)
        if inside.any() and (~inside).any():
            y[inside] = np.interp(s[inside], s[~inside], y[~inside])

    # Odd reflection continues a slope past the ends; "nearest" would flatten the first and last metres into a fake kink
    # (and make the closing below see dips there).
    pad = MEDIAN_N + CLOSE_N + int(4 * SIGMA_M / STEP)
    y = np.pad(y, pad, mode="reflect", reflect_type="odd")
    idx = np.arange(len(y), dtype=float)

    # The DEM has no bridges or culverts that OSM does not tag: the road then dips 3-6 m over 10-20 m, steeper than any
    # road is built. A morphological closing finds such narrow dips (and leaves crests and gentle sags alone); the
    # dip, with its steep flanks, is then replaced by a straight line between the road on either side.
    dips = binary_dilation(grey_closing(y, size=CLOSE_N, mode="nearest") - y > MIN_DIP_M, iterations=3)
    if dips.any():
        y[dips] = np.interp(idx[dips], idx[~dips], y[~dips])
    report_dips = int(np.count_nonzero(np.diff(dips[pad:-pad].astype(int)) == 1) + dips[pad])

    y = gaussian_filter1d(median_filter(y, size=MEDIAN_N, mode="nearest"), SIGMA_M / STEP, mode="nearest")[pad:-pad]

    g = np.diff(y) / STEP
    k = int(round(10 / STEP))
    report = {
        "length_m": float(s[-1]),
        "gain_m": float(np.clip(np.diff(y), 0, None).sum()),
        "filled_dips": report_dips,
        "max_grade": float(abs(g).max()),
        "min_radius_m": _min_radius(P),
        "max_grade_change_10m": float(abs(g[k:] - g[:-k]).max()) if len(g) > k else 0.0,
    }
    return s, y, report
