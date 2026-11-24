"""APEX superbike 'RR' (working title): a four-cylinder superbike on a bought-in base model (an Artlantis object, assets/BMW S 1000RR SBK.atlo),
restyled into a bike of our own - own side panels, nose and tail, own livery, no makes' badges. Built in stages like the other bikes:

  STAGES   'base' (read the .atlo, set it in game space at its real size) -> 'body' (the restyled bodywork and livery)
  SHOTS    preview views to render into blender/renders/<PREFIX>_<view>.png
  ROOT     the checkout to read from and write into (default: the main checkout); SRC: the .atlo (default ROOT + assets/...)

Game coordinates as in tools/blender_kit.py: x forward, y up, z lateral (right = +z), origin on the ground at mid wheelbase. Blender: X = x, Y = -z, Z = y.
The .atlo holds its geometry as text: <Points> (x y z in cm: x across, the bike's right = +x; y along it, the front = +y; z up) and <Polygons>
('o<TAB>slot n i0 [I] i1 [I] i2', 'I' flags a hidden edge); its first 13 <Property> entries are the slots' materials."""
import bpy, bmesh, math, re
from mathutils import Vector, Matrix

ROOT = globals().get('ROOT', '/Users/benedikt/Desktop/Apex/'); OUT = ROOT + 'blender/'
SRC = globals().get('SRC', '/Users/benedikt/Desktop/Apex/assets/BMW S 1000RR SBK.atlo')
STAGES = globals().get('STAGES', ['base']); SHOTS = globals().get('SHOTS', []); PREFIX = globals().get('PREFIX', 'rr')
SCENE, OBJPRE = 'RR', 'rr_'
KIT = globals().get('KIT', ROOT + 'tools/blender_kit.py')
exec(compile(open(KIT).read(), KIT, 'exec'), globals())          # scene, V(), mat(), the primitives (and it clears everything named rr_*)
res = {}

# ------------------------------------------------------------------ base: read the model and set it in game space
WB = 1.44                       # the real bike's wheelbase; the model is drawn about 19 % large - the wheels come out at 120/70-17 and 190/55-17
raw = open(SRC, 'rb').read().decode('latin1')
p0 = raw.index('<Points><![CDATA['); p1 = raw.index(']]>', p0)
PTS = [tuple(map(float, l.split())) for l in raw[p0 + 17:p1].split('\n')[1:] if len(l.split()) == 3]
q0 = raw.index('<Polygons><![CDATA['); q1 = raw.index(']]>', q0); POLYS = []
for l in raw[q0 + 19:q1].split('\n')[1:]:
    t = l.split()
    if len(t) < 3: continue
    idx = [int(x) for x in t[3:] if x != 'I']
    if len(idx) == int(t[2]): POLYS.append((int(t[1]), idx))
PROPS = re.findall(r'<Property\b.*?</Property>', raw[raw.index('<Properties>'):], re.S)
SLOTNAMES = [re.search(r'<Name en="([^"]*)"', p).group(1).replace('&lt;', '').replace('&gt;', '') for p in PROPS][:13]

# the two tyres are slot 3 ('Burnt Umber1'); their centres give the axles and the scale
def island_faces():
    adj = {}
    for k, (s, idx) in enumerate(POLYS):
        for i in idx: adj.setdefault(i, []).append(k)
    seen = [False] * len(POLYS); out = []
    for k in range(len(POLYS)):
        if seen[k]: continue
        st = [k]; seen[k] = True; fs = []
        while st:
            a = st.pop(); fs.append(a)
            for i in POLYS[a][1]:
                for b in adj[i]:
                    if not seen[b]: seen[b] = True; st.append(b)
        out.append(fs)
    return out
ISL = island_faces()
tyres = sorted([fs for fs in ISL if POLYS[fs[0]][0] == 3 and len(fs) > 300], key=lambda fs: -len(fs))[:2]
def bbox(fs):
    vs = {i for k in fs for i in POLYS[k][1]}; P = [PTS[i] for i in vs]
    return [(min(p[a] for p in P), max(p[a] for p in P)) for a in range(3)]
TB = sorted([bbox(fs) for fs in tyres], key=lambda b: -(b[1][0] + b[1][1]))       # front first (larger y)
yF, yR = sum(TB[0][1]) / 2, sum(TB[1][1]) / 2; zF, zR = sum(TB[0][2]) / 2, sum(TB[1][2]) / 2
SC = WB / ((yF - yR) / 100.0)                                                  # model cm -> game m
xc = sum(sum(b[0]) / 2 for b in TB) / 2; ym = (yF + yR) / 2; zg = min(TB[0][2][0], TB[1][2][0])
def G(p):
    """a model point in game space: (forward, up, right)"""
    return ((p[1] - ym) / 100.0 * SC, (p[2] - zg) / 100.0 * SC, (p[0] - xc) / 100.0 * SC)
RF, RR = (TB[0][2][1] - TB[0][2][0]) / 200.0 * SC, (TB[1][2][1] - TB[1][2][0]) / 200.0 * SC
F, A = (WB / 2, (zF - zg) / 100.0 * SC), (-WB / 2, (zR - zg) / 100.0 * SC)
res['base'] = dict(scale=round(SC, 4), RF=round(RF, 4), RR=round(RR, 4), F=[round(c, 4) for c in F], A=[round(c, 4) for c in A], islands=len(ISL))

COL = {'Charcoal': '2a2b2d', 'Color_C01': 'b0855f', 'DimGray': '3a3c40', 'Burnt Umber1': '18181a', 'White': 'eeeeec', 'Color_A01': '9a0a14', 'Color_004': 'c8cbd0',
       'Translucent_Glass_Gray': 'b8c4cc', 'chrome1': 'dcdee0', 'Color_008': '151516', 'silver1': 'b9bbbd', 'rims': '8a8e94', 'seat': '222224'}
def base_mesh(name, faces, pred=None):
    """the model's faces (indices into POLYS) as one object in game space, its materials by slot"""
    bm = bmesh.new(); vm = {}
    for k in faces:
        s, idx = POLYS[k]
        if pred and not pred(k): continue
        vs = []
        for i in idx:
            if i not in vm: vm[i] = bm.verts.new(V(*G(PTS[i])))
            vs.append(vm[i])
        try: f = bm.faces.new(vs); f.material_index = s; f.smooth = True
        except ValueError: pass
    bm.normal_update()
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(40): e.smooth = False
    me = bpy.data.meshes.new(OBJPRE + name); bm.to_mesh(me); bm.free()
    for s in range(13): me.materials.append(mat('M_rr' + re.sub(r'\W', '', SLOTNAMES[s]), COL.get(SLOTNAMES[s], '888888')))
    o = bpy.data.objects.new(OBJPRE + name, me); scene.collection.objects.link(o); return o

FAIR = set(max([fs for fs in ISL if POLYS[fs[0]][0] == 4], key=len))          # the fairing: the biggest white piece (nose, upper and side panels in one)

def inpoly(p, poly):
    x, y = p; c = False; n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]; x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
    return c
def shrink(poly, d):
    """the outline moved d inwards (towards its centroid, good enough for the convex-ish outlines used here)"""
    cx_ = sum(p[0] for p in poly) / len(poly); cy_ = sum(p[1] for p in poly) / len(poly)
    out = []
    for (x, y) in poly:
        dx, dy = cx_ - x, cy_ - y; L = math.hypot(dx, dy) or 1; out.append((x + dx / L * d, y + dy / L * d))
    return out

def odist(p, poly):
    """signed distance from p to the outline (negative inside)"""
    d = 1e9; n = len(poly)
    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]; ex, ey = b[0] - a[0], b[1] - a[1]; L2 = ex * ex + ey * ey or 1e-12
        t = max(0.0, min(1.0, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / L2)); d = min(d, math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ey * t))
    return -d if inpoly(p, poly) else d

# ---- the new side panel: it replaces the original's louvred insert (the 'gills'). Outline in the side view (x, y); its surface follows the
# fairing round it: a smooth fit through the fairing's own surface outside the louvres, 4 mm proud
# its four edges: the top runs up along the fairing's crease to the front, the front edge is swept back parallel to the fork, the bottom
# and the rear tip follow the old insert's lower edge
S_TOP = [(-0.02, 0.600), (0.10, 0.630), (0.20, 0.660), (0.28, 0.688), (0.35, 0.707), (0.43, 0.721), (0.515, 0.728)]
S_FRT = [(0.515, 0.728), (0.527, 0.695), (0.505, 0.648), (0.47, 0.59), (0.425, 0.522), (0.375, 0.465)]
S_BOT = [(0.078, 0.497), (0.16, 0.449), (0.27, 0.438), (0.375, 0.465)]
S_RER = [(-0.02, 0.600), (0.028, 0.545), (0.078, 0.497)]
SIDE = S_TOP + S_FRT[1:] + S_BOT[::-1][1:] + S_RER[::-1][1:-1]
if 'base' in STAGES:
    cut = set()
    if 'body' in STAGES:
        inner = shrink(SIDE, 0.012)
        for k in FAIR:
            ps = [G(PTS[i]) for i in POLYS[k][1]]
            if all(inpoly((p[0], p[1]), inner) for p in ps) and abs(sum(p[2] for p in ps) / 3) > 0.12: cut.add(k)
    BASE = base_mesh('base', [k for k in range(len(POLYS)) if k not in cut])
    CUT = cut; res['cut'] = len(cut)

# ================================================================== body: the restyled bodywork
if 'body' in STAGES:
    from mathutils.bvhtree import BVHTree
    import numpy as np
    G_black = mat('G_rrblack', '111214'); G_neon = mat('G_rrneon', 'd7f20a'); X_brush = mat('X_rrbrushed', 'b7bbc0'); M_vent = mat('M_rrvent', '070708')
    # the fairing as it was (all of it, to fit its overall shape) and what is left of it (the panel has to clear that)
    def tree(faces):
        fv, ft, vm = [], [], {}
        for k in faces:
            tri = []
            for i in POLYS[k][1]:
                if i not in vm: vm[i] = len(fv); fv.append(V(*G(PTS[i])))
                tri.append(vm[i])
            ft.append(tri)
        return BVHTree.FromPolygons(fv, ft)
    FTREE = tree(FAIR); KTREE = tree(FAIR - CUT)
    def surf_z(x, y, sg, T=FTREE):
        """the fairing's outer surface at (x, y) seen from side sg, as a distance from the centre plane, or None (a hole, or nothing there)"""
        hit = T.ray_cast(V(x, y, sg * 1.0), Vector((0, sg, 0)))
        if hit[0] is None: return None
        z = -hit[0].y * sg
        return z if z > 0.1 else None
    # the old fairing round the panel is drawn in big triangles: split them finely there, so it can be blended and pressed in cleanly
    bm = bmesh.new(); bm.from_mesh(BASE.data)
    def near(e):
        a, b = e.verts[0].co, e.verts[1].co
        if abs(a.y) < 0.1 or abs(b.y) < 0.1 or not any(f.material_index == 4 for f in e.link_faces): return False
        return min(odist((a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t), SIDE) for t in (0, 0.25, 0.5, 0.75, 1)) < 0.012
    for rep in range(6):
        es = [e for e in bm.edges if e.calc_length() > 0.006 and near(e)]
        if not es: break
        bmesh.ops.subdivide_edges(bm, edges=es, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    res['split'] = len(bm.faces); bm.to_mesh(BASE.data); bm.free()
    VENTS = [(0.372, 0.657, 0.20, 0.025), (0.402, 0.607, 0.15, 0.025)]; VENT_ANG = math.atan(0.2)
    def stadium(cx, cy, L, Hh, ang, sh, n=20):
        """outline of a slot with round ends, shrunk by sh (negative: grown), in the side view"""
        r = max(Hh / 2 - sh, 0.001); a = L / 2 - Hh / 2; ca, sa = math.cos(ang), math.sin(ang); out = []
        m = max(2, int(2 * a / 0.005))                               # the straight runs in 5 mm steps, so the bezel follows the panel's curve
        for k in range(n + 1):                                       # front end (bottom to top), top run, rear end, bottom run
            t = -math.pi / 2 + math.pi * k / n; out.append((a + r * math.cos(t), r * math.sin(t)))
        out += [(a - 2 * a * j / m, r) for j in range(1, m)]
        for k in range(n + 1):
            t = math.pi / 2 + math.pi * k / n; out.append((-a + r * math.cos(t), r * math.sin(t)))
        out += [(-a + 2 * a * j / m, -r) for j in range(1, m)]
        return [(cx + u * ca - v * sa, cy + u * sa + v * ca) for (u, v) in out]
    def vent(sp, PT, name, cx, cy, L, Hh, ang, sg):
        # profile across the bezel and duct, from outside in: (shrink, lift off the panel face)
        PROF = [(-0.002, 0.0002), (-0.0006, 0.0021), (0.0014, 0.0026), (0.003, 0.0012), (0.0032, -0.002), (0.0036, -0.0065)]
        rings = []
        for (sh, lift) in PROF:
            ring = []
            for (x, y) in stadium(cx, cy, L, Hh, ang, sh):
                h = PT.ray_cast(V(x, y, sg * 1.0), Vector((0, sg, 0)))
                ring.append(h[0] + h[1] * lift)
            rings.append(ring)
        # the opening: the panel's faces inside the slot (shrunk 1 mm) go
        bm = bmesh.new(); bm.from_mesh(sp.data); hole = stadium(cx, cy, L, Hh, ang, 0.001)
        dead = [f for f in bm.faces if inpoly((f.calc_center_median().x, f.calc_center_median().z), hole)]
        bmesh.ops.delete(bm, geom=dead, context='FACES'); bm.to_mesh(sp.data); bm.free()
        for part, rr, m in (('bezel', rings[:4], X_brush), ('duct', rings[3:], M_vent)):
            bm = bmesh.new(); R = [[bm.verts.new(p) for p in ring] for ring in rr]; N = len(R[0])
            for i in range(len(R) - 1):
                for k in range(N): bm.faces.new([R[i][k], R[i][(k + 1) % N], R[i + 1][(k + 1) % N], R[i + 1][k]])
            if part == 'duct':
                c = bm.verts.new(sum((v.co for v in R[-1]), Vector()) / N)
                for k in range(N): bm.faces.new([R[-1][k], R[-1][(k + 1) % N], c])
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            obj_from_bm(bm, name + part, m, 'body', 50, 1 if part == 'bezel' else 0)
    for sg in (-1, 1):
        # a smooth surface z(x, y) through the fairing round the insert: quadratic least squares on what the rays find (the louvres' holes give nothing)
        S = []
        for x in np.linspace(-0.04, 0.5, 24):
            for y in np.linspace(0.38, 0.76, 18):
                z = surf_z(x, y, sg, KTREE) if odist((x, y), SIDE) > 0.02 else None
                if z is not None: S.append((x, y, z))
        S = np.array(S); Aq = np.c_[np.ones(len(S)), S[:, 0], S[:, 1], S[:, 0] ** 2, S[:, 0] * S[:, 1], S[:, 1] ** 2]
        cq = np.linalg.lstsq(Aq, S[:, 2], rcond=None)[0]
        def zfit(x, y): return float(cq @ np.array([1, x, y, x * x, x * y, y * y]))
        res.setdefault('fit', []).append([round(c, 4) for c in cq])
        top, bot, frt, rer = S_TOP, S_BOT, S_FRT, S_RER
        def along(pl, t):
            L = [0.0]
            for a, b in zip(pl, pl[1:]): L.append(L[-1] + math.dist(a, b))
            u = t * L[-1]
            for i in range(len(pl) - 1):
                if L[i] <= u <= L[i + 1] + 1e-9: f = (u - L[i]) / max(L[i + 1] - L[i], 1e-9); return (pl[i][0] + (pl[i + 1][0] - pl[i][0]) * f, pl[i][1] + (pl[i + 1][1] - pl[i][1]) * f)
            return pl[-1]
        # a Coons patch over the four edges of the outline (top, front, bottom, rear), so the panel covers exactly what was cut away
        NU, NV = 29, 19; XY = []
        T = [along(top, k / (NU - 1)) for k in range(NU)]; B = [along(bot, k / (NU - 1)) for k in range(NU)]
        Lr = [along(rer, i / (NV - 1)) for i in range(NV)]; Rf = [along(frt, i / (NV - 1)) for i in range(NV)]
        for i in range(NV):
            v = i / (NV - 1); row = []
            for k in range(NU):
                u = k / (NU - 1)
                row.append(tuple((1 - v) * T[k][c] + v * B[k][c] + (1 - u) * Lr[i][c] + u * Rf[i][c] - ((1 - u) * (1 - v) * T[0][c] + u * (1 - v) * T[-1][c] + (1 - u) * v * B[0][c] + u * v * B[-1][c]) for c in (0, 1)))
            XY.append(row)
        # the new surface S(x, y), on a 5 mm grid over the outline: outside it (from RIM on) the old fairing as it is, inside the smoothest surface
        # that meets it (harmonic on top of the fit). The panel lies on S, so its edge meets the fairing all round; what is left of the old fairing
        # under it is pressed in below S, so nothing shows through
        GAP = 0.002
        # S: one stiff surface (a cubic in x, y) through the old fairing in a ring just outside the outline (6 to 20 mm out). Where it runs a few mm
        # above or below the fairing the panel's rolled edge stands proud or tucks in - like a real panel; a softer fit would ripple
        RS = []
        for t in range(0, 400):
            x, y = along(SIDE + [SIDE[0]], t / 400)
            for d in (0.006, 0.012, 0.02):
                for (dx, dy) in ((d, 0), (-d, 0), (0, d), (0, -d), (d * .7, d * .7), (-d * .7, d * .7), (d * .7, -d * .7), (-d * .7, -d * .7)):
                    q = (x + dx, y + dy)
                    if 0.005 < odist(q, SIDE) < 0.022:
                        z = surf_z(q[0], q[1], sg, KTREE)
                        if z is not None: RS.append((q[0], q[1], z))
        RS = np.array(RS); ux, uy = RS[:, 0] - 0.25, RS[:, 1] - 0.58
        def mono(ux, uy): return np.stack([np.ones_like(ux), ux, uy, ux * ux, ux * uy, uy * uy, ux ** 3, ux * ux * uy, ux * uy * uy, uy ** 3], -1)
        cs = np.linalg.lstsq(mono(ux, uy), RS[:, 2], rcond=None)[0]
        rr_ = RS[:, 2] - mono(ux, uy) @ cs
        res.setdefault('ring', []).append([len(RS), round(float(np.abs(rr_).mean()) * 1000, 1), round(float(rr_.min()) * 1000, 1), round(float(rr_.max()) * 1000, 1)])
        def S_at(x, y): return float(mono(np.array(x - 0.25), np.array(y - 0.58)) @ cs)
        if globals().get('RINGDBG'):
            dbg = []
            for t in range(0, 60):
                x, y = along(SIDE + [SIDE[0]], t / 60); row = ['%5.3f %5.3f' % (x, y)]
                for d in (-0.01, 0.0, 0.008, 0.016, 0.03):
                    # along the outward normal (from the centroid, rough)
                    cx_ = sum(p[0] for p in SIDE) / len(SIDE); cy_ = sum(p[1] for p in SIDE) / len(SIDE); L = math.hypot(x - cx_, y - cy_)
                    q = (x + (x - cx_) / L * d, y + (y - cy_) / L * d); z = surf_z(q[0], q[1], sg, KTREE)
                    row.append('%4s' % (round((z - S_at(*q)) * 1000) if z is not None else '..'))
                dbg.append(' '.join(row))
            res.setdefault('ringdbg', []).append(dbg)
        X0, X1 = min(p[0] for p in SIDE) - 0.05, max(p[0] for p in SIDE) + 0.05; Y0, Y1 = min(p[1] for p in SIDE) - 0.05, max(p[1] for p in SIDE) + 0.05
        # the panel's edge always lies on top of the old fairing: round the outline find how far the fairing (0 to 9 mm out) rises above S, smooth
        # that along the outline and lift the panel by it - harmonic inward, so the panel stays one smooth surface
        ring = [(0, k) for k in range(NU)] + [(i, NU - 1) for i in range(1, NV)] + [(NV - 1, k) for k in range(NU - 2, -1, -1)] + [(i, 0) for i in range(NV - 2, 0, -1)]
        def outdir(i, k):
            ii = min(max(i, 1), NV - 2); kk = min(max(k, 1), NU - 2)
            if 0 < i < NV - 1: ii = i
            if 0 < k < NU - 1: kk = k
            dx, dy = XY[i][k][0] - XY[ii][kk][0], XY[i][k][1] - XY[ii][kk][1]; L = math.hypot(dx, dy) or 1; return dx / L, dy / L
        need = []
        for (i, k) in ring:
            (x, y), (dx, dy) = XY[i][k], outdir(i, k); m = 0.0
            for d in (-0.003, 0.0, 0.003, 0.006, 0.009):
                z = surf_z(x + dx * d, y + dy * d, sg, KTREE)
                if z is not None: m = max(m, z - S_at(x + dx * d, y + dy * d))
            need.append(m)
        need = np.array(need); lift = need.copy()
        for it in range(6):                                     # smooth it along the outline, never below what is needed
            lift = np.maximum(need, (np.roll(lift, 1) + 2 * lift + np.roll(lift, -1)) / 4)
        DL = np.zeros((NV, NU)); fixed = np.zeros((NV, NU), bool)
        for n, (i, k) in enumerate(ring): DL[i, k] = lift[n]; fixed[i, k] = True
        for it in range(1500):
            DL[1:-1, 1:-1] = (DL[:-2, 1:-1] + DL[2:, 1:-1] + DL[1:-1, :-2] + DL[1:-1, 2:]) / 4
        res.setdefault('edge_lift_mm', []).append([round(float(need.max()) * 1000, 1), round(float(need.mean()) * 1000, 1)])
        G_ = [[(XY[i][k][0], XY[i][k][1], S_at(*XY[i][k]) + DL[i, k] + GAP) for k in range(NU)] for i in range(NV)]
        # the edge rolls over into a flange: two rows, 4 and 9 mm outside the outline, the last 4 mm under the fairing there - so the panel reads as a
        # moulded part laid over the fairing and covers the seam
        def lip(q, ref, d, dz):
            dx, dy = q[0] - ref[0], q[1] - ref[1]; L = math.hypot(dx, dy) or 1; x, y = q[0] + dx / L * d, q[1] + dy / L * d
            zf = surf_z(x, y, sg, KTREE); z = q[2] - dz
            if zf is not None and d > 0.005: z = min(z, zf - 0.004)
            return (x, y, z)
        L1, L2 = (0.004, 0.003), (0.009, 0.010)
        NI, NK = len(G_), len(G_[0])
        R_ = [[lip(G_[0][k], G_[1][k], *L2) for k in range(NK)], [lip(G_[0][k], G_[1][k], *L1) for k in range(NK)]] + [list(r) for r in G_] + \
             [[lip(G_[-1][k], G_[-2][k], *L1) for k in range(NK)], [lip(G_[-1][k], G_[-2][k], *L2) for k in range(NK)]]
        for i, r in enumerate(R_):
            gi = min(max(i - 2, 0), NI - 1); gi2 = gi if 2 <= i <= NI + 1 else (1 if i < 2 else NI - 2)     # corners: away from the diagonal neighbour
            r.insert(0, lip(G_[gi][0], G_[gi2][1], *L1)); r.insert(0, lip(G_[gi][0], G_[gi2][1], *L2))
            r.append(lip(G_[gi][-1], G_[gi2][-2], *L1)); r.append(lip(G_[gi][-1], G_[gi2][-2], *L2))
        sp = panel('sidepanel%d' % sg, [[(q[0], q[1], q[2] * sg) for q in r] for r in R_], 0.004, G_black, 'body', subsurf=2)
        # everything under the finished panel (the old fairing, a bolt) is pressed in 7 mm below its face; under the flange it is left as it is (the flange tucks into it)
        PT = BVHTree.FromObject(sp, bpy.context.evaluated_depsgraph_get()); moved = 0
        for vx in BASE.data.vertices:
            x, y, z = vx.co.x, vx.co.z, -vx.co.y * sg
            if z < 0.1 or not (X0 < x < X1 and Y0 < y < Y1): continue
            dd = odist((x, y), SIDE)
            if dd > 0.0: continue
            h = PT.ray_cast(V(x, y, sg * 1.0), Vector((0, sg, 0)))
            if h[0] is None: continue
            zn = min(z, -h[0].y * sg - 0.007)
            if zn < z - 1e-5: vx.co.y = -zn * sg; moved += 1
        BASE.data.update()
        res.setdefault('pressed', []).append(moved)
        # two vents in the panel's front half, rising with its top edge, the lower one shorter and set forward: real openings, each in a brushed
        # aluminium bezel, with a dark duct behind
        for n, (cx, cy, L, Hh) in enumerate(VENTS):
            vent(sp, PT, 'vent%d_%d' % (n, sg), cx, cy, L, Hh, VENT_ANG, sg)
    res['body'] = True

# ------------------------------------------------------------------ preview renders (workbench, quick)
if SHOTS:
    cam = bpy.data.objects.new(OBJPRE + 'cam', bpy.data.cameras.new(OBJPRE + 'cam')); scene.collection.objects.link(cam); scene.camera = cam; cam.data.clip_end = 200
    scene.render.engine = 'BLENDER_WORKBENCH'; sh = scene.display.shading
    sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.cavity_type = 'BOTH'; sh.show_shadows = False
    sh.show_object_outline = True; sh.object_outline_color = (0.05, 0.05, 0.06); sh.show_specular_highlight = True; sh.show_backface_culling = False
    try: scene.display.render_aa = '16'
    except Exception: pass
    scene.view_settings.view_transform = 'Standard'
    scene.world = bpy.data.worlds.get('rrPrev') or bpy.data.worlds.new('rrPrev'); scene.world.color = lin('d9dade')
    scene.render.resolution_x, scene.render.resolution_y = globals().get('RES', (1800, 1100)); scene.render.image_settings.file_format = 'PNG'
    C = V(0, 0.6, 0)
    DIRS = {'side': ((0, 0.0, 1), 0), 'sideL': ((0, 0.0, -1), 0), 'front': ((1, 0.03, 0), 0), 'rear': ((-1, 0.05, 0), 0), 'top': ((0.001, 1, 0), 0),
            'q1': ((0.8, 0.32, 1), 1), 'q2': ((0.8, 0.32, -1), 1), 'q3': ((-0.85, 0.36, 1), 1), 'q4': ((-0.85, 0.36, -1), 1)}
    CLOSE = {'nose': ((1.9, 1.0, 0.75), (0.55, 0.85, 0.0), 55), 'noseF': ((2.4, 0.95, 0.0), (0.6, 0.85, 0.0), 60), 'gills': ((0.5, 0.75, 1.9), (0.15, 0.62, 0.0), 50),
             'tail': ((-1.8, 1.25, 1.1), (-0.65, 0.85, 0.0), 50)}
    CLOSE.update(globals().get('VIEWS', {}))
    for v in SHOTS:
        d, persp = DIRS.get(v, ((1, 0.3, 1), 1)); dv = V(*d).normalized(); ortho = not persp
        cam.data.type = 'ORTHO' if ortho else 'PERSP'; cam.data.ortho_scale = 2.5; cam.data.lens = 200
        cam.location = C + dv * (20 if ortho else 15.5)
        cam.rotation_euler = (C - cam.location).to_track_quat('-Z', 'Y').to_euler()
        if v == 'top': cam.location = C + Vector((0, 0, 20)); cam.rotation_euler = (0, 0, 0)
        if v in ('front', 'rear'): cam.data.ortho_scale = 1.6
        if v in CLOSE: eye, tgt, lens = CLOSE[v]; cam.data.type = 'PERSP'; cam.data.lens = lens; cam.location = V(*eye); cam.rotation_euler = (V(*tgt) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = OUT + 'renders/' + PREFIX + '_' + v + '.png'; bpy.ops.render.render(write_still=True, scene=scene.name)
    bpy.data.objects.remove(cam)
    res['shots'] = SHOTS
result = res
