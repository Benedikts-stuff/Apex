"""Parking lots graded into the ground (the world step, before the tiles are written).

A parking lot beside a mountain road lies on ground that was cut and filled flat for it, at about the road's height. DGM1 has
that where the lot really is, but an OSM outline often runs past the graded part (over a gully, up a bank), and nothing in the
data levels a lot across. Drawn on the bare ground such a lot stood on the slope like a slab, or rode as a second lane at its
own height. So every lot gets a graded surface, and the ground under it and round it is cut or filled to that surface:

  surface   a lot within REACH of the road's edge (the lots you can ride onto: tools/realroad/edges.py PARK_REACH) is the road
            continued sideways: at each point the road's height at the nearest station plus a cross-fall c times the distance
            past the edge. So it joins the edge at the road's height and climbs or falls along the road with it. c is the median
            fall of the natural ground across the lot (robust against the part of an outline that runs over a gully), held to
            NEAR_FALL either way: a drainage fall, no more. (Past the ground strip's edge, 16 m, the physics holds the strip's last
            value level and the game's fine ground eases from it into these tiles: a lot reaching past it must be nearly level
            across there, or the ease tilts it. And the 1.5 m shoulder at the asphalt's edge steepens a fall by half.) A lot further
            off is a plane fitted to its natural ground, its fall held to SLOPE_MAX.
  under     inside the outline, the ground between it and the road wherever it lies within REACH of the asphalt's edge
            (where js/realworld.js bayOutline draws a lay-by's road side or a lot's apron) and SHOULDER metres round them the
            ground is the surface (the tiles' nodes are 2 m apart: a node within a cell's diagonal of the outline must be level too)
  round     beyond that the natural ground stays, except where it lies further above or below the surface than a slope from
            the shoulder allows: there it is cut down or filled up to that slope (a cone round the lot, so a deep gully gets a
            broad fill and level ground is not touched). The slope starts at BATTER and steepens by CURVE per metre out, so it
            meets a hillside steeper than BATTER too (a straight batter never would: the fill would run on to the edge of what
            is graded and stop there as a cliff); over the last FADE metres of MARGIN the change fades out all the same
Lots closer than TOUCH to each other are graded as one surface (groups); each lot's own ground and shoulder stays its surface
whatever a later neighbour's cut or fill reaches (grade); and a lot left out (clashes) where only a cliff could join it to a
neighbour, or where it reaches toward the centre of a tight bend on its inside (Task 7).
Round a lot near the road only ground on the lot's own side of its own stretch of road is changed, and under the asphalt only
its outer UNDER metres (the strip's columns at the asphalt's edge are read between the tiles' 2 m nodes, one of them under the
asphalt: left natural, a bank there would tilt the lot's edge); the middle of the road and the far side keep their ground.
Round a lot away from the road (or past its ends) everything is graded but the road and FAR_CLEAR metres beside it. The strip
the physics rides (edges.strip) is sampled from these graded tiles, so the drawn ground and the physics agree on the lot."""
import numpy as np
import shapely
import shapely.ops
from shapely.geometry import LineString

SLOPE_MAX = 0.04     # m per m: the most a lot away from the road falls
NEAR_FALL = 0.015    # m per m: the most a lot near the road falls across
REACH = 8.0          # m past the road's edge: within this a lot is the road continued sideways (edges.py PARK_REACH)
SHOULDER = 3.0       # m of level ground round the outline
BATTER = 0.5         # m per m: the cut or fill slope from the shoulder down or up to the natural ground, at the shoulder
CURVE = 0.05        # the cut or fill slope steepens by 2 * CURVE per metre out: room = BATTER * r + CURVE * r^2
FADE = 6.0           # m: the change fades out over the last FADE metres of MARGIN
UNDER = 2.5          # m under the asphalt's edge, on the lot's side, that is graded too
FAR_CLEAR = 3.0      # m past the asphalt's edge that a lot away from the road leaves alone
MARGIN = 30.0        # m round a lot that may be graded (a 12 m deep gully needs 25 m of fill slope)
SMOOTH = 3           # samples either way: the line the stations are read from is a moving average of the road's points
BEND = 0.75          # a lot near the road reaching past this share of a bend's radius toward its centre is left out (clashes)
TOUCH = 2 * SHOULDER  # m: lots closer than this to each other are graded as one (their shoulders would overlap)
CLASH, CLASH_DH = 4.0, 0.3  # m: two lots whose shoulders come closer than CLASH at heights a BATTER slope cannot join (CLASH_DH to
                            # spare): the smaller is left out (clashes)


def _road(line, s_line, y_line):
    """station s, distance d and side (+1 right of travel, x east z south) of points [k, 2] to the road line, and the road's
    height at s. The station is the nearest point's on a smoothed copy of the line (densified to 25 cm, each point carrying the
    station of the road point it was averaged round): on the 2 m polyline itself the nearest point jumps from one segment to
    the next a few metres out wherever the line kinks, and a lot 25 m out would get a step of the road's climb over the jump"""
    from scipy.spatial import cKDTree
    xz = np.array(line.coords)
    n = len(xz)
    sm = np.array([xz[max(0, i - SMOOTH):i + SMOOTH + 1].mean(0) for i in range(n)])
    f = np.arange(0, n - 1 + 1e-9, 0.125)
    i0 = np.minimum(f.astype(int), n - 2)
    u = f - i0
    dense = sm[i0] * (1 - u)[:, None] + sm[i0 + 1] * u[:, None]
    ds = s_line[i0] * (1 - u) + s_line[i0 + 1] * u
    tree = cKDTree(dense)

    def at(P):
        pts = shapely.points(P[:, 0], P[:, 1])
        s = ds[tree.query(P)[1]]
        d = shapely.distance(line, pts)
        # the side: the cross product of the line's direction at its nearest point with the offset from that point
        sn = shapely.line_locate_point(line, pts)
        a, b = shapely.line_interpolate_point(line, np.maximum(sn - 0.5, 0)), shapely.line_interpolate_point(line, np.minimum(sn + 0.5, line.length))
        ax, az, bx, bz = shapely.get_x(a), shapely.get_y(a), shapely.get_x(b), shapely.get_y(b)
        c = shapely.line_interpolate_point(line, sn)
        cx, cz = shapely.get_x(c), shapely.get_y(c)
        cross = (bx - ax) * (P[:, 1] - cz) - (bz - az) * (P[:, 0] - cx)
        return s, d, np.where(cross >= 0, 1, -1), np.interp(s, s_line, y_line)
    return at


def groups(lots):
    """The lots in groups that are graded as one: lots closer than TOUCH to each other (one car park mapped as two or three
    areas). Graded one after the other, each one's shoulder and slope cut into its neighbour's surface and tilted it (the
    Oberjoch's two pairs at the pass). -> [[index, ...], ...] in the order of their first lot; a lone lot is a group of one"""
    n = len(lots)
    up = list(range(n))

    def root(a):
        while up[a] != a:
            up[a] = up[up[a]]
            a = up[a]
        return a
    for a in range(n):
        for b in range(a + 1, n):
            if lots[a].distance(lots[b]) < TOUCH:
                up[root(b)] = root(a)
    out = {}
    for a in range(n):
        out.setdefault(root(a), []).append(a)
    return sorted(out.values(), key=lambda g: g[0])


def surfaces(lots, xz, y, width, ground):
    """One graded surface per lot (or group of lots that touch, groups()): [{poly, h(P) -> heights of points [k, 2], side, s0,
    s1, near}].

    lots: [Polygon], xz [n, 2] / y [n] the road line and its heights (the tiles' datum), ground(x, z) the natural ground."""
    xz, y = np.asarray(xz, float), np.asarray(y, float)
    line = LineString(xz)
    s_line = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(xz, axis=0).T))])
    road = _road(line, s_line, y)
    hw = width / 2
    # the line's curvature (over +-3 points, positive turning left), for a lot on the inside of a tight bend (below)
    n = len(xz)
    tg = np.gradient(xz, axis=0)
    th = np.unwrap(np.arctan2(tg[:, 1], tg[:, 0]))
    kap = np.array([-(th[min(n - 1, i + 3)] - th[max(0, i - 3)]) / max(s_line[min(n - 1, i + 3)] - s_line[max(0, i - 3)], 1e-6) for i in range(n)])
    out = []
    # (a lone lot is its own polygon as before; a group the union of its lots)
    for members in groups(lots):
        poly = lots[members[0]] if len(members) == 1 else shapely.unary_union([lots[k] for k in members])
        x0, z0, x1, z1 = poly.bounds
        gx, gz = np.meshgrid(np.arange(np.floor(x0), x1 + 1, 1.0), np.arange(np.floor(z0), z1 + 1, 1.0))
        P = np.stack([gx.ravel(), gz.ravel()], 1)
        P = P[shapely.contains_xy(poly, P[:, 0], P[:, 1])]
        if len(P) < 3:
            P = np.concatenate([np.array(p.exterior.coords)[:-1] for p in getattr(poly, "geoms", [poly])])
        nat = ground(P[:, 0], P[:, 1])
        ok = np.isfinite(nat)
        P, nat = P[ok], nat[ok]
        s, d, side, yr = road(P)
        near = poly.distance(line) - hw <= REACH
        if near:
            u = d - hw
            far = u >= 1.0
            c = float(np.median((nat[far] - yr[far]) / u[far])) if far.any() else 0.0
            c = float(np.clip(c, -NEAR_FALL, NEAR_FALL))
            h = (lambda c: lambda Q: (lambda s_, d_, sd_, yr_: yr_ + c * (d_ - hw))(*road(Q)))(c)
            info = {"fall": c}
            # (Task 7) how far it reaches toward the centre of a bend on its inside, as a share of the bend's radius (clashes)
            k_ = np.interp(s, s_line, kap)
            info["bend"] = float(np.where(((k_ > 0) == (side < 0)) & (np.abs(k_) > 1e-3), d * np.abs(k_), 0.0).max())
        else:
            A = np.stack([P[:, 0], P[:, 1], np.ones(len(P))], 1)
            gxz = np.linalg.lstsq(A, nat, rcond=None)[0][:2]
            g = float(np.hypot(*gxz))
            if g > SLOPE_MAX:
                gxz = gxz * SLOPE_MAX / g
            a = float(np.mean(nat - P @ gxz))
            h = (lambda gxz, a: lambda Q: a + Q @ gxz)(gxz, a)
            info = {"fall": float(np.hypot(*gxz))}
        area = poly
        if near:
            # the ground between the road and the lot, wherever the lot lies within REACH of the asphalt's edge: each point of
            # its outline (every metre) that close joined to the asphalt's edge straight in toward the road, a metre either side
            # (js/realworld.js bayOutline pulls a lay-by's road side to the road and lays a lot's access apron somewhere there)
            Q = np.concatenate([np.array(p.exterior.segmentize(1.0).coords)[:-1] for p in getattr(poly, "geoms", [poly])])
            pts = shapely.points(Q[:, 0], Q[:, 1])
            dq = shapely.distance(line, pts)
            foot = shapely.line_interpolate_point(line, shapely.line_locate_point(line, pts))
            fx, fz = shapely.get_x(foot), shapely.get_y(foot)
            segs = [shapely.LineString([(qx, qz), (cx + (qx - cx) * hw / d, cz + (qz - cz) * hw / d)])
                    for (qx, qz), cx, cz, d in zip(Q, fx, fz, dq) if hw < d <= hw + REACH]
            if segs:
                area = poly.union(shapely.MultiLineString(segs).buffer(1.0))
        out.append({"poly": area, "h": h, "side": int(np.sign(np.median(side))), "s0": float(s.min()), "s1": float(s.max()),
                    "near": bool(near), "hw": hw, "road": road, "lots": members, "lot_poly": poly, **info})
    return out


def clashes(surfs):
    """The lots to leave out (Task 7):
      - of two lots (or groups) whose shoulders come within CLASH of each other at heights a BATTER slope between them cannot
        join, the smaller. Each lot's own ground and shoulder is level at its surface (grade), so the slope between them would
        stand as a cliff - the Oberjoch's 68 m2 lot on the hillside 7 m from the one at hairpin 3198 and 7 m above it
      - a lot near the road that reaches past BEND of a bend's radius toward its centre on the inside: the road continued
        sideways folds there (the nearest station jumps round the arc), and no surface both joins the road's edge and lies
        within a drainage fall across it - the Oberjoch's lot inside the 16 m bend at s 240, on a 6 % climb
    -> sorted lot indices"""
    drop = set()
    for S in surfs:
        if S.get("bend", 0.0) > BEND:
            drop.update(S["lots"])
    for a in range(len(surfs)):
        for b in range(a + 1, len(surfs)):
            A, B = surfs[a], surfs[b]
            gap = A["lot_poly"].distance(B["lot_poly"])
            if gap >= 2 * SHOULDER + CLASH:
                continue
            pa, pb = shapely.ops.nearest_points(A["lot_poly"], B["lot_poly"])
            ha, hb = float(A["h"](np.array([[pa.x, pa.y]]))[0]), float(B["h"](np.array([[pb.x, pb.y]]))[0])
            if abs(ha - hb) > BATTER * max(0.0, gap - 2 * SHOULDER) + CLASH_DH:
                drop.update((B if B["lot_poly"].area < A["lot_poly"].area else A)["lots"])
    return sorted(drop)


def grade(H, x0, z0, step, surfs):
    """Grade one tile of heights H [nz, nx] (node (j, i) at x0 + i * step, z0 + j * step) to the lots' surfaces, in place.
    Returns the number of nodes changed."""
    nz, nx = H.shape
    changed = 0
    level = []      # (per lot: its own nodes, the outline and SHOULDER round it, and their surface)
    for S in surfs:
        poly = S["poly"]
        bx0, bz0, bx1, bz1 = poly.bounds
        i0, i1 = int(max(0, np.floor((bx0 - MARGIN - x0) / step))), int(min(nx - 1, np.ceil((bx1 + MARGIN - x0) / step)))
        j0, j1 = int(max(0, np.floor((bz0 - MARGIN - z0) / step))), int(min(nz - 1, np.ceil((bz1 + MARGIN - z0) / step)))
        if i0 > i1 or j0 > j1:
            continue
        gi, gj = np.meshgrid(np.arange(i0, i1 + 1), np.arange(j0, j1 + 1))
        P = np.stack([x0 + gi.ravel() * step, z0 + gj.ravel() * step], 1).astype(float)
        delta = shapely.distance(poly, shapely.points(P[:, 0], P[:, 1]))
        keep = delta <= MARGIN
        s, d, side, _ = S["road"](P)
        if S["near"]:
            # the lot's own side of its own stretch of road, under the asphalt only next to its edge
            keep &= (side == S["side"]) & (s >= S["s0"] - MARGIN) & (s <= S["s1"] + MARGIN) & (d >= S["hw"] - UNDER)
        else:
            # a lot away from the road (or past its ends, where side and station mean nothing): all round it, but never on the
            # road or its shoulder
            keep &= d >= S["hw"] + FAR_CLEAR
        if not keep.any():
            continue
        P, delta, J, I = P[keep], delta[keep], gj.ravel()[keep], gi.ravel()[keep]
        h = S["h"](P)
        r = np.maximum(0.0, delta - SHOULDER)
        room = BATTER * r + CURVE * r * r
        t = np.clip((delta - (MARGIN - FADE)) / FADE, 0.0, 1.0)
        old = H[J, I]
        new = old + (np.clip(old, h - room, h + room) - old) * (1.0 - t * t * (3.0 - 2.0 * t))
        new = np.where(np.isfinite(old), new, old)
        changed += int((np.abs(new - old) > 1e-6).sum())
        H[J, I] = new
        own = (delta <= SHOULDER) & np.isfinite(old)
        level.append((J[own], I[own], h[own]))
    # (Task 7) each lot's own ground and shoulder is its surface whatever came after it: the cut or fill round a later lot nearby
    # (MARGIN reaches 30 m) clipped an earlier one's surface toward its own and stood a bank in it - the Oberjoch's lot on the
    # hillside 4 m from the one at hairpin 3198 lifted its west part by up to 3.5 m. Only nodes a later lot moved are set again
    for J, I, h in level:
        moved = np.abs(H[J, I] - h) > 1e-6
        H[J[moved], I[moved]] = h[moved]
    return changed
