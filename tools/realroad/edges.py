"""What stands beside a real road: barrier type, rideable verge band and a strip of ground heights, per sample and side.

The game reads these baked values instead of deriving barriers from the terrain at load (see the design spec, section on
barriers). Everything is decided here, from the ground heights, the land cover and OSM.

Side 0 is the left, side 1 the right of the travel direction. With x east and z south the right-hand normal of the tangent
(tx, tz) is (-tz, tx), the same as the game's (nx, nz) for side +1. `off` is the lateral distance from the centre line to
the barrier (or the end of the verge band), `verge` the rideable width in front of it (off - half width).

Types: 0 rail, 1 bales, 2 wall, 3 rock, 4 bank, 5 house, 6 none (verge band only).

The rule, first match wins (at the sample's edge, half width hw):
  parking   an OSM parking lot within PARK_REACH (8 m) of the edge: type 6, the verge runs to the lot's far outline (at most to
            the ground strip's edge, 16 m: the physics has no ground past it), with the lot's surface (where a grass strip lies
            between, the game draws an access apron of the lot's surface across it)
  house     a building within 3 m of the edge: type 5, at the facade
  OSM       a guard_rail within 3 m: rail; a wall or retaining wall: wall (at the mapped line)
  survey    a stretch of the track's survey (tools/realroad/tracks/<id>.survey.json, read by eye from street-level images) that
            covers the sample: its kind - rail, wall (a low wall on the valley side, VALLEY_WALL_H high), retaining (a wall
            holding the hillside, as high as the cut it holds: the ground's rise within 3 m behind it, RETAINING_MIN to
            RETAINING_MAX, or the height `h` the stretch gives where the image shows it; between two stretches of one wall with
            different heights its top runs from one to the other over WALL_RAMP metres; at its ends it comes down to the cut it
            holds there, END_OVER over it, rising by 1 m per END_RUN m from there), rock, bank or none (type 6 by the
            verge rules below). A rock stretch may say `net`: rockfall netting hangs over the face. Where no stretch covers a
            sample the terrain rule decides
  drop      the ground falls more than 1.5 m within 4 m of the edge: rail
  rise      the ground rises more than 2 m within 3 m: rock where the cover is rock or scree, else bank
  none      type 6 with a verge: the distance until the ground slope exceeds 0.6 m/m, or another leg of the road comes
            within 2 m, or 15 m, at least 1.5 m; forest cover ends it at the tree line (first forest cell), at least 2.0 m,
            so the crash line and the trees coincide; the surface stays grass
  bales     on the outside of corners tighter than 25 m radius, over type 6 and bank (race dressing, no real rail is replaced)
Whatever the type, a barrier never lies past the midpoint between this leg and another leg of the road (hairpin insides), nor
past the centre of a bend on its inside; a verge out to a parking lot not past FOLD x the bend's radius less FOLD_GAP there.
Types are voted over a short window so a single odd sample does not make a run of its own. A wall's height and whether it
holds the hillside (hold 1) or stands on the valley side (hold 0) go out with it (wall_h, hold).
"""
import numpy as np
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon

import geo

RAIL, BALES, WALL, ROCK, BANK, HOUSE, NONE = range(7)
SURF_ROAD, SURF_GRASS, SURF_GRAVEL = 0, 2, 3
ROCK_COVER = (9, 10)  # rock, scree
WATER_COVER = 11
FOREST_COVER = (1, 2, 3)
FOREST_MIN = 2.0      # m of shoulder in front of the trees

STEP = 0.5            # lateral sampling of the ground beside the road
VERGE_MAX = 15.0
VERGE_MIN = 1.5
SLOPE_MAX = 0.6       # m/m: steeper ground ends the verge
OTHER_LEG_GAP = 2.0   # m between the road edge and another leg of the road
OWN_SPAN = 25.0       # road within this many metres along the line counts as the same leg
DROP, DROP_REACH = 1.5, 4.0
RISE, RISE_REACH = 2.0, 3.0
HOUSE_REACH = 3.0
RAIL_REACH = 3.0
BALES_RADIUS = 25.0
OFF_RAIL, OFF_WALL, OFF_BALES, OFF_BANK = 1.0, 1.25, 1.2, 1.0  # barrier offsets from the road edge, like the game's armco/wall
MIN_BEYOND_EDGE = 0.3
VALLEY_WALL_H = 0.7   # m: a low stone or concrete wall on the valley side (the survey's "wall")
RETAINING_MIN, RETAINING_MAX = 1.0, 3.0  # m: a retaining wall is as high as the cut behind it, within these
WALL_REAR = 3.0       # m behind a wall in which the cut it holds is measured
WALL_RAMP = 20.0      # m over which a wall's top runs from one surveyed height to the next along one wall
END_OVER, END_RUN = 0.3, 2.0  # (Task 8a) a retaining wall's end: no more than END_OVER m over the cut it holds there, its top
                              # rising from that by 1 m per END_RUN m toward the run's middle
FOLD, FOLD_GAP = 0.8, 1.0  # on the inside of a bend a parking verge ends FOLD x its radius less FOLD_GAP m out (sections fold)
SURVEY_KINDS = {"rail": RAIL, "wall": WALL, "retaining": WALL, "rock": ROCK, "bank": BANK, "none": NONE}
PARK_REACH = 8.0      # a parking lot this close to the edge is reached from the road (js/realworld.js draws the apron)
STRIP_HALF = 16.0     # the ground strip's half width (strip below): the physics has no ground past it, no verge ends past it
VOTE = 7              # samples in the type vote window


def barrier_query(bbox):
    """Overpass query for the barriers inside bbox = (s, w, n, e): guard rails and walls."""
    return ('[out:json][timeout:120];way["barrier"~"^(guard_rail|wall|retaining_wall)$"](%f,%f,%f,%f);out geom;' % bbox)


def parse_barriers(osm_json, origin):
    """-> (rails, walls) as lists of shapely LineStrings in game metres."""
    rails, walls = [], []
    for el in osm_json.get("elements", []):
        if el.get("type") != "way" or len(el.get("geometry", [])) < 2:
            continue
        line = LineString([geo.to_local(p["lon"], p["lat"], origin) for p in el["geometry"]])
        (rails if el["tags"].get("barrier") == "guard_rail" else walls).append(line)
    return rails, walls


class Raster:
    """A regular grid of values, sampled at nodes (x0 + i*step, z0 + j*step), row index j. NaN/fill outside."""

    def __init__(self, x0, z0, step, a, fill=np.nan):
        self.x0, self.z0, self.step, self.a, self.fill = x0, z0, step, a, fill

    def at(self, x, z):
        """Bilinear value at (x, z), arrays of any shape."""
        fx, fz = (np.asarray(x, float) - self.x0) / self.step, (np.asarray(z, float) - self.z0) / self.step
        nz, nx = self.a.shape
        out = (fx >= 0) & (fz >= 0) & (fx <= nx - 1) & (fz <= nz - 1)
        i0 = np.clip(np.floor(fx).astype(int), 0, nx - 2)
        j0 = np.clip(np.floor(fz).astype(int), 0, nz - 2)
        u, v = np.clip(fx - i0, 0, 1), np.clip(fz - j0, 0, 1)
        a = self.a
        h = (a[j0, i0] * (1 - u) * (1 - v) + a[j0, i0 + 1] * u * (1 - v) + a[j0 + 1, i0] * (1 - u) * v + a[j0 + 1, i0 + 1] * u * v)
        return np.where(out, h, self.fill)

    def nearest(self, x, z):
        i = np.rint((np.asarray(x, float) - self.x0) / self.step).astype(int)
        j = np.rint((np.asarray(z, float) - self.z0) / self.step).astype(int)
        nz, nx = self.a.shape
        ok = (i >= 0) & (j >= 0) & (i < nx) & (j < nz)
        return np.where(ok, self.a[np.clip(j, 0, nz - 1), np.clip(i, 0, nx - 1)], self.fill)


def stitch(x0s, z0s, tiles, step, fill):
    """Tiles [n, rows, cols] with origins (x0, z0) -> one Raster. Neighbouring height tiles share their edge nodes; cover
    tiles overlap the same way, so overwriting is right in both cases."""
    n, r, c = tiles.shape
    size = (c - 1) * step
    gx0, gz0 = min(x0s), min(z0s)
    nx = int((max(x0s) - gx0) // size) * (c - 1) + c
    nz = int((max(z0s) - gz0) // size) * (r - 1) + r
    a = np.full((nz, nx), fill, tiles.dtype if tiles.dtype != np.uint8 else np.uint8)
    for x0, z0, t in zip(x0s, z0s, tiles):
        i, j = int((x0 - gx0) // step), int((z0 - gz0) // step)
        a[j:j + r, i:i + c] = t
    return Raster(gx0, gz0, step, a, fill)


def _normals(xz):
    t = np.gradient(xz, axis=0)
    t /= np.hypot(t[:, 0], t[:, 1])[:, None]
    return t, np.stack([-t[:, 1], t[:, 0]], 1)  # tangent, right normal


def _ray(p, nrm, side, a, b):
    sg = 1.0 if side else -1.0
    return LineString([p + nrm * sg * a, p + nrm * sg * b])


def _first_hit(ray, geoms, tree):
    """Distance along ray of the nearest intersection with any of geoms, or None."""
    if tree is None:
        return None
    best = None
    for k in tree.query(ray):
        g = geoms[k].intersection(ray)
        if g.is_empty:
            continue
        # the nearest point of the overlap (a facade can lie along the ray, a rail crosses it in one point)
        d = min(ray.project(Point(c)) for c in _coords(g))
        best = d if best is None else min(best, d)
    return best


def _coords(g):
    if hasattr(g, "geoms"):
        return [c for s in g.geoms for c in _coords(s)]
    return list(g.coords)


def _vote(types, n):
    """Most frequent type in a centred window of n samples; ties keep the sample's own type."""
    h = n // 2
    out = types.copy()
    for i in range(len(types)):
        w = types[max(0, i - h):i + h + 1]
        c = np.bincount(w, minlength=7)
        if c[types[i]] < c.max():
            out[i] = int(np.argmax(c))
    return out


def _median(a, n):
    h = n // 2
    return np.array([np.median(a[max(0, i - h):i + h + 1]) for i in range(len(a))])


def survey_at(survey, s):
    """The survey's kind per side and sample ([2, n] of kind names, None where no stretch covers it), the wall height read from
    the image (NaN where none is given) and whether it saw rockfall netting (0/1). A later stretch wins where two overlap."""
    out, h, net = np.full((2, len(s)), None, object), np.full((2, len(s)), np.nan), np.zeros((2, len(s)), np.int64)
    for st in survey:
        if st["kind"] not in SURVEY_KINDS:
            raise ValueError("survey kind %r" % st["kind"])
        on = (s >= st["s0"]) & (s <= st["s1"])
        out[int(st["side"]), on] = st["kind"]
        h[int(st["side"]), on] = st.get("h", np.nan)
        net[int(st["side"]), on] = 1 if st.get("net") else 0
    return out, h, net


def compute(xz, y, width, ground, cover, rails=(), walls=(), buildings=(), parking=(), survey=(), strip_half=STRIP_HALF):
    """Per sample and side: types, off, surf, wall_h, hold (arrays [2, n]).

    xz [n, 2] metres, y [n] road height (same datum as ground), ground(x, z) and cover(x, z) vectorised,
    rails / walls: LineStrings, buildings: Polygons, parking: [(Polygon, surf)] (surf 0 asphalt, 3 gravel),
    survey: [{s0, s1, side, kind}] (s in metres along xz), strip_half: the ground strip's half width (strip, the track's config
    `strip_half`, default STRIP_HALF)."""
    from scipy.spatial import cKDTree

    xz, y = np.asarray(xz, float), np.asarray(y, float)
    n, hw = len(xz), width / 2
    t, nrm = _normals(xz)
    s = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(xz, axis=0).T))])
    sv, sv_h, net = survey_at(survey, s)
    # the road resampled at 1 m: nearest point of another leg, for hairpin insides
    sd = np.arange(0, s[-1] + 1e-9, 1.0)
    dense = np.stack([np.interp(sd, s, xz[:, 0]), np.interp(sd, s, xz[:, 1])], 1)
    tree = cKDTree(dense)

    # signed curvature (positive: turning left) over +-3 samples
    k = np.zeros(n)
    th = np.unwrap(np.arctan2(t[:, 1], t[:, 0]))
    m = min(3, n - 1)
    for i in range(n):
        a, b = max(0, i - m), min(n - 1, i + m)
        # a heading that grows with a right turn in x-east/z-south axes: left turn is a falling angle
        k[i] = -(th[b] - th[a]) / max(s[b] - s[a], 1e-6)
    # the same over +-2 samples (the bend's own curvature, for where the cross-sections fold: a parking verge, below)
    k2 = np.zeros(n)
    for i in range(n):
        a, b = max(0, i - 2), min(n - 1, i + 2)
        k2[i] = -(th[b] - th[a]) / max(s[b] - s[a], 1e-6)

    offs = hw + STEP * np.arange(int(VERGE_MAX / STEP) + 1)          # [K] lateral offsets of the ground probes
    K = len(offs)
    mk = lambda geoms: (list(geoms), STRtree(list(geoms)) if len(geoms) else None)  # noqa: E731
    rl, rt = mk(rails)
    wl, wt = mk(walls)
    bl, bt = mk(buildings)
    pl, pt = mk([p for p, _ in parking])
    psurf = [sf for _, sf in parking]

    cand = np.full((2, n), NONE, np.int64)      # type per sample, before voting
    off_of = np.zeros((7, 2, n))                # the offset each type would have at the sample
    verge_off = np.zeros((2, n))                # end of the verge band (type 6)
    park_off = np.full((2, n), np.nan)          # parking verge end, where a lot touches
    park_surf = np.zeros((2, n), np.int64)
    bound = np.zeros((2, n))                    # midpoint clip
    surf_band = np.zeros((2, n), np.int64)
    wall_h, hold = np.zeros((2, n)), np.zeros((2, n), np.int64)   # a wall's height and kind at each sample, used where it is one
    cuts = np.zeros((2, n))                     # the cut a wall would hold at the sample
    for side in (0, 1):
        sg = 1.0 if side else -1.0
        Q = xz[:, None, :] + nrm[:, None, :] * sg * offs[None, :, None]       # [n, K, 2]
        G = ground(Q[..., 0], Q[..., 1]) - y[:, None]
        G = np.where(np.isfinite(G), G, 0.0)
        C = cover(Q[..., 0], Q[..., 1])
        # the other leg: nearest dense point more than OWN_SPAN along the line from this sample
        dist, idx = tree.query(Q.reshape(-1, 2), k=min(64, len(dense)))
        dist, idx = dist.reshape(n, K, -1), idx.reshape(n, K, -1)
        other = np.abs(sd[idx] - s[:, None, None]) > OWN_SPAN
        dother = np.where(other, dist, np.inf).min(axis=2)                      # [n, K]
        past_mid = dother < offs[None, :]                                        # beyond the midpoint between the legs
        near_leg = dother < np.maximum(offs[None, :], hw + OTHER_LEG_GAP)
        def first(mask, default):
            any_ = mask.any(axis=1)
            return np.where(any_, mask.argmax(axis=1), default)
        km = first(past_mid, K)
        bound[side] = np.where(km > 0, offs[np.clip(km - 1, 0, K - 1)], offs[0])
        bound[side] = np.where(km >= K, offs[-1] + 100, bound[side])
        # on the inside of a bend nothing lies past the centre of the curve (the legs of a hairpin meet there)
        inside = (k > 0) == (side == 0)
        centre = np.where(inside & (np.abs(k) > 1e-3), 1.0 / np.maximum(np.abs(k), 1e-9), np.inf)
        bound[side] = np.minimum(bound[side], centre)
        # a verge out to a parking lot: short of where the cross-sections fold on the inside of a bend, by the bend's curvature
        # over +-2 samples (js/realworld.js drapeReach pulls the verge mesh in at 0.9 of the radius, and there the physics' ground
        # is no ground any more). The lot on the inside of the 16 m bend at the Oberjoch's s 240 put the verge at its centre
        inside2 = (k2 > 0) == (side == 0)
        fold = np.where(inside2 & (np.abs(k2) > 1e-3), FOLD / np.maximum(np.abs(k2), 1e-9) - FOLD_GAP, np.inf)
        # verge band: stops at steep ground, water, the other leg
        steep = np.zeros_like(G, bool)
        steep[:, 1:] = np.abs(np.diff(G, axis=1)) / STEP > SLOPE_MAX
        stop = steep | near_leg | (C == WATER_COVER)
        ks = first(stop[:, 1:], K - 1) + 1       # first probe that is already past the band (index into offs)
        band = offs[np.clip(ks - 1, 0, K - 1)]
        # forest ends the verge at the tree line, but a shoulder of FOREST_MIN stays even where the polygon touches the road
        forest = np.isin(C, FOREST_COVER)
        tree_line = np.where(forest.any(axis=1), offs[forest.argmax(axis=1)], np.inf)
        verge_off[side] = np.where(tree_line <= band, np.maximum(tree_line, hw + FOREST_MIN), np.maximum(band, hw + VERGE_MIN))
        # surface of the band: rock and scree make gravel, else grass
        for i in range(n):
            band = C[i, :max(2, int(round((verge_off[side][i] - hw) / STEP)) + 1)]
            surf_band[side, i] = SURF_GRAVEL if np.isin(band, ROCK_COVER).mean() > 0.5 else SURF_GRASS

        reach_drop = offs <= hw + DROP_REACH + 1e-9
        reach_rise = offs <= hw + RISE_REACH + 1e-9
        # a wall: the cut it would hold is the ground's rise within WALL_REAR behind it. The survey says which kind it is; an
        # OSM wall holds the hillside where there is a cut of half a metre
        rear = (offs >= hw + OFF_WALL - 1e-9) & (offs <= hw + OFF_WALL + WALL_REAR + 1e-9)
        cut = G[:, rear].max(axis=1)
        cuts[side] = cut
        holds = np.where(sv[side] == "retaining", True, np.where(sv[side] == "wall", False, cut > 0.5))
        hold[side] = holds
        wall_h[side] = np.where(holds, np.clip(cut, RETAINING_MIN, RETAINING_MAX), VALLEY_WALL_H)
        wall_h[side] = np.where(np.isfinite(sv_h[side]), sv_h[side], wall_h[side])      # a height the image shows wins
        for i in range(n):
            p = xz[i]
            # parking lots touching the edge or within PARK_REACH of it
            ray = _ray(p, nrm[i], side, hw, hw + 40.0)
            hits = []
            if pt is not None:
                for kk in pt.query(ray):
                    g = pl[kk].intersection(ray)
                    if g.is_empty:
                        continue
                    seg = sorted(ray.project(Point(c)) for c in _coords(g))
                    if seg[0] <= PARK_REACH:
                        hits.append((seg[-1], psurf[kk]))
            if hits:
                far, sf = max(hits)
                park_off[side, i], park_surf[side, i] = min(hw + far, strip_half, fold[i]), sf
                continue          # cand stays NONE
            ray = _ray(p, nrm[i], side, hw, hw + max(HOUSE_REACH, RAIL_REACH))
            hb = _first_hit(_ray(p, nrm[i], side, hw, hw + HOUSE_REACH), bl, bt)
            if hb is not None:
                cand[side, i] = HOUSE
                off_of[HOUSE, side, i] = hw + max(hb, MIN_BEYOND_EDGE)
                continue
            hr = _first_hit(ray, rl, rt)
            hwl = _first_hit(ray, wl, wt)
            if hr is not None or hwl is not None:
                if hwl is not None and (hr is None or hwl < hr):
                    cand[side, i] = WALL
                    off_of[WALL, side, i] = hw + max(hwl, MIN_BEYOND_EDGE)
                else:
                    cand[side, i] = RAIL
                    off_of[RAIL, side, i] = hw + max(hr, MIN_BEYOND_EDGE)
                continue
            if sv[side, i] is not None:
                cand[side, i] = SURVEY_KINDS[sv[side, i]]
                continue
            if G[i, reach_drop].min() < -DROP:
                cand[side, i] = RAIL
                continue
            if G[i, reach_rise].max() > RISE:
                cand[side, i] = ROCK if np.isin(C[i, reach_rise], ROCK_COVER).any() else BANK
                continue
            cand[side, i] = NONE

    # bales on the outside of tight corners; a left turn (k > 0) has its outside on the right (side 1)
    tight = np.abs(k) > 1.0 / BALES_RADIUS
    for side in (0, 1):
        outside = tight & ((k > 0) == (side == 1))
        cand[side] = np.where(outside & np.isin(cand[side], (NONE, BANK)), BALES, cand[side])

    types = np.stack([_vote(cand[0], VOTE), _vote(cand[1], VOTE)])
    off = np.zeros((2, n))
    surf = np.full((2, n), SURF_GRASS, np.int64)
    for side in (0, 1):
        v = _median(verge_off[side], 5)
        for i in range(n):
            ty = types[side, i]
            surf[side, i] = surf_band[side, i]
            if ty == NONE:
                if np.isfinite(park_off[side, i]):
                    # a lot's far outline sets the verge end and its surface, but never narrower than the minimum verge: a
                    # sliver lying mostly under the asphalt would otherwise leave a few decimetres of rideable verge
                    off[side, i], surf[side, i] = max(park_off[side, i], hw + VERGE_MIN), park_surf[side, i]
                else:
                    off[side, i] = max(v[i], hw + VERGE_MIN)
            else:
                default = {RAIL: OFF_RAIL, WALL: OFF_WALL, BALES: OFF_BALES, ROCK: OFF_BANK, BANK: OFF_BANK, HOUSE: 1.5}[ty]
                o = off_of[ty, side, i]
                off[side, i] = o if o > 0 else hw + default
        # nothing lies past the midpoint between this leg and another one (checked after the smoothing)
        off[side] = np.minimum(off[side], np.maximum(bound[side], hw + MIN_BEYOND_EDGE))
    # a wall's height along it: a median over 5 samples, so one odd ground sample does not put a step in its top. Where the
    # vote made a wall of a sample the survey gave no height (a gap between two stretches, a stretch's end), it takes the
    # height the image showed for the rest of its run
    for side in (0, 1):
        wall_h[side] = _median(wall_h[side], 5)
        i = 0
        while i < n:
            if types[side, i] != WALL:
                i += 1
                continue
            j = i
            while j + 1 < n and types[side, j + 1] == WALL:
                j += 1
            seen = np.isfinite(sv_h[side, i:j + 1])
            if seen.any() and not seen.all():
                # (the nearest sample the image gave a height for: where a run spans two stretches of different heights, their
                # median put the lower one's last samples back up to the taller one's height, a step at the run's end)
                # (Task 8a fix: of the sample's own kind - a valley wall followed by a retaining wall took the retaining wall's 3 m)
                kd = hold[side, i:j + 1]
                for kind in (0, 1):
                    k = np.flatnonzero(seen & (kd == kind)); miss = ~seen & (kd == kind)
                    if not len(k) or not miss.any():
                        continue
                    near = k[np.abs(np.arange(j + 1 - i)[:, None] - k[None, :]).argmin(axis=1)]
                    wall_h[side, i:j + 1][miss] = sv_h[side, i:j + 1][near[miss]]
            # where the images give two heights along one wall (a tall cutting, then a lower wall) its top runs from one to the other
            # over WALL_RAMP metres: a step of a metre and more within a sample stood as a ledge in the ground carried over its top
            # (one kind of wall only: a parapet and a retaining wall are drawn as runs of their own)
            h, sw, hd = wall_h[side, i:j + 1].copy(), s[i:j + 1], hold[side, i:j + 1]
            for m in np.flatnonzero(seen[1:] & seen[:-1] & (hd[1:] == hd[:-1]) & (np.abs(np.diff(sv_h[side, i:j + 1])) > 1e-6)):
                a, b, mid = sv_h[side, i + m], sv_h[side, i + m + 1], (sw[m] + sw[m + 1]) / 2
                on = np.abs(sw - mid) <= WALL_RAMP / 2
                h[on] = a + (b - a) * (sw[on] - mid + WALL_RAMP / 2) / WALL_RAMP
            # (Task 8a) a retaining wall comes down at its ends to the cut it holds there: a survey height kept to the end stood as a
            # 4 m pier over a meadow where the cut had run out, a slab of bank and a stone wing beside it (the Oberjoch's s 590). Its
            # top no more than END_OVER over the cut at each end (the median of the end's three samples, at least RETAINING_MIN),
            # rising from there by a metre every END_RUN metres along the wall
            # (Task 8a fix: per stretch of one kind - the run may go from a valley wall into a retaining wall, as the game draws them
            # apart; the ends are the retaining stretch's own, and its three end samples lie inside it)
            a = i
            while a <= j:
                b = a
                while b + 1 <= j and hd[b + 1 - i] == hd[a - i]:
                    b += 1
                if hd[a - i]:
                    for e in (a, b):
                        ends = slice(e, min(e + 3, b + 1)) if e == a else slice(max(a, e - 2), e + 1)
                        lo = max(RETAINING_MIN, float(np.median(cuts[side, ends])) + END_OVER)
                        on = slice(a - i, b + 1 - i)
                        h[on] = np.minimum(h[on], lo + np.abs(sw[on] - s[e]) / END_RUN)
                a = b + 1
            wall_h[side, i:j + 1] = h
            i = j + 1
    return {"type": types, "off": off, "surf": surf, "s": s, "hw": hw, "wall_h": wall_h, "hold": hold, "net": net}


def runs(res, ds=2.0, length=None):
    """Merge samples into runs [s0, s1, side, type, off, verge, surf], equal (side, type, verge, surf), the verge to 0.1 m and off = hw + verge.
    A wall's run carries two more: [..., wall height (0.1 m), hold] (hold 1: it holds the hillside, 0: on the valley side); a
    rock run one more: [..., net] (1: the survey saw rockfall netting over the face).
    A sample covers half a step either way; the first run starts at 0, the last ends at the road's end."""
    s, hw = res["s"], res["hw"]
    end = length if length is not None else float(s[-1])
    out = []
    for side in (0, 1):
        cur = None
        for i in range(len(s)):
            # the verge to 0.1 m and off = hw + verge exactly, whatever the half width (8.25 m: hw 4.125 is off the 5 cm grid,
            # rounding off and verge apart left them up to 0.1 m inconsistent)
            verge = round(float(res["off"][side, i]) - hw, 1)
            ty = int(res["type"][side, i])
            key = (side, ty, round(hw + verge, 3), verge, int(res["surf"][side, i]))
            if ty == WALL and "wall_h" in res:
                key += (round(float(res["wall_h"][side, i]), 1), int(res["hold"][side, i]))
            if ty == ROCK and "net" in res:
                key += (int(res["net"][side, i]),)
            s0 = 0.0 if i == 0 else (i - 0.5) * ds     # the profile's own grid (every ds), not the chord sums
            s1 = end if i == len(s) - 1 else (i + 0.5) * ds
            if cur is not None and cur[2:] == list(key):
                cur[1] = s1
            else:
                cur = [round(s0, 2), round(s1, 2), *key]
                out.append(cur)
    out.sort(key=lambda r: (r[0], r[2]))
    return out


def strip(xz, y, width, ground, half=STRIP_HALF, step=1):
    """Ground height minus road height [cm, int16], rows by sample, columns lateral -half..+half in `step` m (left negative).
    The error between the DEM under the centre line and the road height (a bridge, a filled gully) is faded out across the
    road width, so the value at lateral 0 is exactly 0 and beside the road the real ground shows."""
    xz, y = np.asarray(xz, float), np.asarray(y, float)
    _, nrm = _normals(xz)
    d = np.arange(-half, half + 1, step, dtype=float)
    Q = xz[:, None, :] + nrm[:, None, :] * d[None, :, None]
    g = ground(Q[..., 0], Q[..., 1]) - y[:, None]
    g = np.where(np.isfinite(g), g, 0.0)
    c = int(np.argmin(np.abs(d)))
    taper = np.clip(1 - np.abs(d) / (width / 2), 0, 1)
    g = g - g[:, c:c + 1] * taper[None, :]
    return np.clip(np.rint(g * 100), -32768, 32767).astype(np.int16)


def photo(cfg_photo, res, ds=2.0):
    """Photo spot for the game: tripod 15 m after the corner mark, shutter 10 m before it (tuned by eye later), `back` metres
    behind the barrier: 1.4 behind a rail or anything solid, 2.5 past the verge band where nothing stands."""
    s0, side = cfg_photo["s"], cfg_photo["side"]
    stand = s0 + 15
    i = int(np.clip(round(stand / ds), 0, len(res["s"]) - 1))
    ty = int(res["type"][0 if side < 0 else 1, i])
    return {"fire": s0 - 10, "stand": stand, "side": side, "back": 2.5 if ty == NONE else 1.4, "name": cfg_photo["name"]}
