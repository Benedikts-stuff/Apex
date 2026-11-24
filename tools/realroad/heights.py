"""Road height profile from a DEM.

The DEM is a bare-earth model, so it holds the road surface but also kerbs, culvert walls, ditches and (under bridges)
the valley floor. We therefore sample across the whole lane, take the median, and smooth robustly; bridge spans are
cut out and replaced by a straight line between their ends.
"""
import numpy as np
from scipy.ndimage import binary_dilation, gaussian_filter1d, median_filter

STEP = 2.0  # metres between profile samples
LANE_POINTS = 5  # samples across the lane, from -width/2 to +width/2
MEDIAN_N = 9  # samples (18 m): wider than any culvert wall or kerb, narrower than any real crest
TREND_N = 41  # samples (80 m): the median over this is the road's own trend, a 20-30 m gully does not move it
MIN_DIP_M = 1.0  # a dip below the trend by less than this is a real vertical curve and stays
DIP_MARGIN = 4  # samples (8 m) added each side, so the fill is anchored on level road and not on the gully's flank
SIGMA_M = 6.0  # Gaussian smoothing after the median
PITCH_WINDOW_M = 50.0  # pitch_loss compares grades over windows this long (Task 11e: the smoothing keeps real pitches)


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


def pitch_loss(s, raw, y, filled, window=PITCH_WINDOW_M):
    """The most a profile y flattens a real pitch: over every window of `window` metres (one per sample) that touches no
    filled sample, how far the grade of y falls short of the grade of raw (the lane median before any filtering), as a
    fraction (0.01 = 1 point). A gully or bridge fill is not a pitch, so windows touching `filled` are left out."""
    k = int(round(window / (s[1] - s[0])))
    if len(s) <= k:
        return 0.0
    bad = np.convolve(filled.astype(int), np.ones(k + 1, int), "valid") > 0
    g_raw, g_y = np.abs(raw[k:] - raw[:-k]) / window, np.abs(y[k:] - y[:-k]) / window
    loss = (g_raw - g_y)[~bad]
    return float(max(loss.max(), 0.0)) if len(loss) else 0.0


def road_profile(xz, sample_fn, width, bridges=()):
    """-> (s, y, report). `xz` is the road line in metres, `sample_fn(x, z)` the (vectorised) DEM height,
    `bridges` a list of (s0, s1) spans, in metres along `xz`, where the DEM shows ground and not the deck.
    Report: `max_grade_change_10m` is the largest difference between the grade at s and the grade 10 m further on
    (grades measured over 2 m); the plan asks for <= 0.02. `pitch_loss_50m` is how far the smoothing flattens the real grade
    over 50 m (pitch_loss): on the Kesselberg 0.002, so the median and the Gaussian keep every real pitch."""
    s, P = resample(xz)
    n = _normals(P)
    offsets = np.linspace(-width / 2, width / 2, LANE_POINTS)
    cross = np.stack([sample_fn(P[:, 0] + o * n[:, 0], P[:, 1] + o * n[:, 1]) for o in offsets])
    y = np.median(cross, axis=0)
    raw = y.copy()

    deck = np.zeros(len(s), bool)  # tagged bridges: the DEM shows the ground below, not the deck
    for s0, s1 in bridges:
        deck |= (s >= s0) & (s <= s1)

    # Odd reflection continues a slope past the ends; "nearest" would flatten the first and last metres into a fake kink
    # (and make the closing below see dips there).
    pad = MEDIAN_N + TREND_N + int(4 * SIGMA_M / STEP)
    y = np.pad(y, pad, mode="reflect", reflect_type="odd")
    deck = np.pad(deck, pad, mode="edge")
    idx = np.arange(len(y), dtype=float)

    # The DEM has no bridges or culverts that OSM does not tag: the road then dips 3-6 m over 10-20 m, steeper than any
    # road is built. Such a dip lies well below the road's trend (a wide median); the dip and its steep flanks are
    # replaced by a straight line between the road on either side, which keeps the grade of the road around it.
    trend = median_filter(y, size=TREND_N, mode="nearest")
    # The tagged bridges join the same fill: the span in OSM ends at the abutments, but the DEM's gully flanks start
    # there, so anchoring on the span's own ends would put a ramp into the road.
    dips = binary_dilation((trend - y > MIN_DIP_M) | deck, iterations=DIP_MARGIN)
    if dips.any():
        y[dips] = np.interp(idx[dips], idx[~dips], y[~dips])
    # number of separate fills (bridges included) (a fill that starts at the very first sample has no rising edge to count)
    report_dips = int(np.count_nonzero(np.diff(dips[pad:-pad].astype(int)) == 1) + dips[pad])

    y = gaussian_filter1d(median_filter(y, size=MEDIAN_N, mode="nearest"), SIGMA_M / STEP, mode="nearest")[pad:-pad]
    filled = dips[pad:-pad]

    g = np.diff(y) / STEP
    k = int(round(10 / STEP))
    report = {
        "length_m": float(s[-1]),
        "gain_m": float(np.clip(np.diff(y), 0, None).sum()),
        "filled_dips": report_dips,
        "max_grade": float(abs(g).max()),
        "min_radius_m": _min_radius(P),
        "max_grade_change_10m": float(abs(g[k:] - g[:-k]).max()) if len(g) > k else 0.0,
        "pitch_loss_50m": pitch_loss(s, raw, y, filled),
    }
    return s, y, report
