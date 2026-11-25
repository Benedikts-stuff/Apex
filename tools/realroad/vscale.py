"""Optional per-track height scale: h' = ref + k * (h - ref) around the height at the start point.

A track config may set `vscale` (default 1.0) to steepen its whole world. Wrapping the elevation sources (DGM1, GLO-30)
scales everything derived from them: profile, terrain, far rings, water levels, graded parking and the road's ground strip.
At k == 1.0 `wrap` returns the source itself, so such a bake is bit-identical to one without this module."""


class _Scaled:
    def __init__(self, src, k, ref):
        self._src, self._k, self._ref = src, k, ref

    def sample(self, *a):
        return self._ref + self._k * (self._src.sample(*a) - self._ref)

    def __getattr__(self, name):  # only reached for names not found on the wrapper: tiles_for, tiles, ...
        return getattr(self._src, name)


def wrap(src, k, ref):
    if k == 1.0:
        return src
    return _Scaled(src, float(k), float(ref))


def reference(dgm, origin_utm):
    """The raw DGM1 height at the start point (its tile must be loaded)."""
    return dgm.sample(origin_utm[0], origin_utm[1])
