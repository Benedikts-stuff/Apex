"""APEX superbike 'RR' (working title): a four-cylinder superbike on a bought-in base model (an Artlantis object, assets/BMW S 1000RR SBK.atlo),
restyled into a bike of our own - own side panels and nose, own livery, no makes' badges. Built in stages like the other bikes:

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
# the livery: black gloss, brushed aluminium, neon. Slots 13.. of the base mesh; LIV picks them per face
G_black = mat('G_rrblack', '111214'); G_neon = mat('G_rrneon', 'd7f20a'); X_brush = mat('X_rrbrushed', 'b7bbc0'); M_vent = mat('M_rrvent', '070708')
LIVMATS = [G_black, X_brush, G_neon]; BLACK, BRUSH, NEON = 13, 14, 15
LIV = {}
def base_mesh(name, faces, pred=None):
    """the model's faces (indices into POLYS) as one object in game space, its materials by slot (or the livery's, LIV)"""
    bm = bmesh.new(); vm = {}
    for k in faces:
        s, idx = POLYS[k]; s = LIV.get(k, s)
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
    for m in LIVMATS: me.materials.append(m)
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

# ---- overlay parts: own panels laid over the old fairing where it is the old make's (the louvred side inserts, the keyhole nose). Each is drawn
# in a view onto the bike (a Frame): (u, v) the drawing plane, w the height off it towards the viewer. Its surface is one stiff fit through the
# fairing round it, lifted so its edge always lies on top; the edge rolls over into a flange tucked under the fairing; what is left of the old
# fairing under it is cut away or pressed in.
class Frame:
    def __init__(self, to_g, of_g, wfar, wmin): self.to_g, self.of_g, self.wfar, self.wmin = to_g, of_g, wfar, wmin
    def B(self, u, v, w): return V(*self.to_g(u, v, w))
    def ray(self, u, v):
        o = self.B(u, v, self.wfar); return o, (self.B(u, v, self.wfar - 1) - o).normalized()
    def uvw(self, co): return self.of_g(co.x, co.z, -co.y)            # a Blender point in this frame
SIDEF = {sg: Frame(lambda u, v, w, sg=sg: (u, v, w * sg), lambda x, y, z, sg=sg: (x, y, z * sg), 1.0, 0.1) for sg in (-1, 1)}
NOSEF = Frame(lambda u, v, w: (w, v, u), lambda x, y, z: (z, y, x), 2.0, 0.55)      # seen from the front: u = across (right +), v = up, w = forward

# the side panel: it replaces the louvred insert. The top runs up along the fairing's crease to the front, the front edge is swept back
# parallel to the fork, the bottom and the rear tip follow the fairing's own lower edge
S_TOP = [(-0.02, 0.600), (0.10, 0.630), (0.20, 0.660), (0.28, 0.688), (0.35, 0.707), (0.43, 0.721), (0.515, 0.728)]
S_FRT = [(0.515, 0.728), (0.527, 0.695), (0.505, 0.648), (0.47, 0.59), (0.425, 0.522), (0.375, 0.465)]
S_BOT = [(0.078, 0.497), (0.16, 0.449), (0.27, 0.438), (0.375, 0.465)]
S_RER = [(-0.02, 0.600), (0.028, 0.545), (0.078, 0.497)]
# the nose cap: closes the keyhole (the dark recess under the screen and the channel down to the chin) in one smooth piece
N_L = [(-0.092, 0.952), (-0.089, 0.90), (-0.075, 0.862), (-0.058, 0.835), (-0.056, 0.76), (-0.056, 0.70)]
N_TOP = [(-0.092, 0.952), (-0.045, 0.958), (0.0, 0.96), (0.045, 0.958), (0.092, 0.952)]
N_R = [(u * -1, v) for (u, v) in N_L]; N_R[0] = N_TOP[-1]
N_BOT = [(-0.056, 0.70), (-0.028, 0.692), (0.0, 0.688), (0.028, 0.692), (0.056, 0.70)]
def outline(top, frt, bot, rer): return top + frt[1:] + bot[::-1][1:] + rer[::-1][1:-1]
OVER = [dict(name='sidepanel%d' % sg, edges=(S_TOP, S_FRT, S_BOT, S_RER), fr=SIDEF[sg], grid=(29, 19)) for sg in (-1, 1)] + \
       [dict(name='nosecap', edges=(N_TOP, N_R, N_BOT, N_L), fr=NOSEF, grid=(17, 25))]
for ov in OVER: ov['out'] = outline(*ov['edges'])
SIDE = OVER[0]['out']
if 'base' in STAGES:
    cut = set()
    if 'body' in STAGES:
        for ov in OVER:
            inner = shrink(ov['out'], 0.012); fr = ov['fr']
            for k in FAIR:
                ps = [fr.of_g(*G(PTS[i])) for i in POLYS[k][1]]
                if all(inpoly((p[0], p[1]), inner) for p in ps) and sum(p[2] for p in ps) / 3 > fr.wmin: cut.add(k)
        # the livery by part: the fairing and front fender black, tank, frame and swingarm brushed aluminium, the wheels neon
        for fs in ISL:
            P = [G(PTS[i]) for k in fs[:400] for i in POLYS[k][1]]; x0, x1 = min(p[0] for p in P), max(p[0] for p in P); y0, y1 = min(p[1] for p in P), max(p[1] for p in P)
            for k in fs:
                sl = SLOTNAMES[POLYS[k][0]]
                if sl == 'White': LIV[k] = BRUSH if (-0.25 < x0 and x1 < 0.3 and y0 > 0.6 and y1 > 0.95) else BLACK       # the tank's rear cover / the rest (its raised front cover too)
                elif sl == 'Charcoal' and len(fs) > 1500 and x0 > -0.25 and x1 < 0.5: LIV[k] = BRUSH                    # the twin-spar frame
                elif sl == 'Charcoal' and len(fs) > 300 and x0 < -0.7 and x1 > -0.15 and y1 < 0.6: LIV[k] = BRUSH        # the swingarm
                elif sl == 'rims': LIV[k] = NEON
    BASE = base_mesh('base', [k for k in range(len(POLYS)) if k not in cut])
    CUT = cut; res['cut'] = len(cut)

# ================================================================== body: the restyled bodywork
if 'body' in STAGES:
    from mathutils.bvhtree import BVHTree
    import numpy as np
    def tree(faces):
        fv, ft, vm = [], [], {}
        for k in faces:
            tri = []
            for i in POLYS[k][1]:
                if i not in vm: vm[i] = len(fv); fv.append(V(*G(PTS[i])))
                tri.append(vm[i])
            ft.append(tri)
        return BVHTree.FromPolygons(fv, ft)
    KTREE = tree(FAIR - CUT)                                            # what is left of the old fairing
    def surf_w(fr, u, v, T=None):
        """the surface's height w at (u, v) in frame fr (the old fairing unless T is given), or None (a hole, nothing there)"""
        o, d = fr.ray(u, v); hit = (T or KTREE).ray_cast(o, d)
        if hit[0] is None: return None
        w = fr.uvw(hit[0])[2]
        return w if w > fr.wmin else None
    def along(pl, t):
        L = [0.0]
        for a, b in zip(pl, pl[1:]): L.append(L[-1] + math.dist(a, b))
        u = t * L[-1]
        for i in range(len(pl) - 1):
            if L[i] <= u <= L[i + 1] + 1e-9: f = (u - L[i]) / max(L[i + 1] - L[i], 1e-9); return (pl[i][0] + (pl[i + 1][0] - pl[i][0]) * f, pl[i][1] + (pl[i + 1][1] - pl[i][1]) * f)
        return pl[-1]
    # the old fairing round the parts is drawn in big triangles: split them finely there, so it can be pressed in cleanly
    bm = bmesh.new(); bm.from_mesh(BASE.data)
    def near(e):
        if not any(f.material_index in (4, BLACK) for f in e.link_faces): return False
        for ov in OVER:
            fr = ov['fr']; a, b = fr.uvw(e.verts[0].co), fr.uvw(e.verts[1].co)
            if a[2] < fr.wmin or b[2] < fr.wmin: continue
            if min(odist((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t), ov['out']) for t in (0, 0.25, 0.5, 0.75, 1)) < 0.012: return True
        return False
    for rep in range(6):
        es = [e for e in bm.edges if e.calc_length() > 0.006 and near(e)]
        if not es: break
        bmesh.ops.subdivide_edges(bm, edges=es, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    res['split'] = len(bm.faces); bm.to_mesh(BASE.data); bm.free()

    def overlay(ov, m):
        fr, OUT_ = ov['fr'], ov['out']; top, frt, bot, rer = ov['edges']; NU, NV = ov['grid']; GAP = 0.002
        # a Coons patch over the four edges of the outline
        T = [along(top, k / (NU - 1)) for k in range(NU)]; Bt = [along(bot, k / (NU - 1)) for k in range(NU)]
        Lr = [along(rer, i / (NV - 1)) for i in range(NV)]; Rf = [along(frt, i / (NV - 1)) for i in range(NV)]; UV = []
        for i in range(NV):
            v = i / (NV - 1); row = []
            for k in range(NU):
                u = k / (NU - 1)
                row.append(tuple((1 - v) * T[k][c] + v * Bt[k][c] + (1 - u) * Lr[i][c] + u * Rf[i][c] - ((1 - u) * (1 - v) * T[0][c] + u * (1 - v) * T[-1][c] + (1 - u) * v * Bt[0][c] + u * v * Bt[-1][c]) for c in (0, 1)))
            UV.append(row)
        # S: one stiff surface (a cubic in u, v) through the old fairing in a ring just outside the outline (6 to 20 mm out)
        RS = []; cu_ = sum(p[0] for p in OUT_) / len(OUT_); cv_ = sum(p[1] for p in OUT_) / len(OUT_)
        for t in range(0, 400):
            x, y = along(OUT_ + [OUT_[0]], t / 400)
            for d in (0.006, 0.012, 0.02):
                for (dx, dy) in ((d, 0), (-d, 0), (0, d), (0, -d), (d * .7, d * .7), (-d * .7, d * .7), (d * .7, -d * .7), (-d * .7, -d * .7)):
                    q = (x + dx, y + dy)
                    if 0.005 < odist(q, OUT_) < 0.022:
                        w = surf_w(fr, *q)
                        if w is not None: RS.append((q[0], q[1], w))
        RS = np.array(RS)
        def mono(a, b): return np.stack([np.ones_like(a), a, b, a * a, a * b, b * b, a ** 3, a * a * b, a * b * b, b ** 3], -1)
        cs = np.linalg.lstsq(mono(RS[:, 0] - cu_, RS[:, 1] - cv_), RS[:, 2], rcond=None)[0]
        rr_ = RS[:, 2] - mono(RS[:, 0] - cu_, RS[:, 1] - cv_) @ cs
        res.setdefault('ring', []).append([ov['name'], len(RS), round(float(np.abs(rr_).mean()) * 1000, 1), round(float(rr_.min()) * 1000, 1), round(float(rr_.max()) * 1000, 1)])
        def S_at(u, v): return float(mono(np.array(u - cu_), np.array(v - cv_)) @ cs)
        # the edge always lies on top of the old fairing: round the outline find how far the fairing (0 to 9 mm out) rises above S, smooth that
        # along the outline and lift the panel by it - harmonic inward, so the panel stays one smooth surface
        ring = [(0, k) for k in range(NU)] + [(i, NU - 1) for i in range(1, NV)] + [(NV - 1, k) for k in range(NU - 2, -1, -1)] + [(i, 0) for i in range(NV - 2, 0, -1)]
        def outdir(i, k):
            ii = i if 0 < i < NV - 1 else min(max(i, 1), NV - 2); kk = k if 0 < k < NU - 1 else min(max(k, 1), NU - 2)
            dx, dy = UV[i][k][0] - UV[ii][kk][0], UV[i][k][1] - UV[ii][kk][1]; L = math.hypot(dx, dy) or 1; return dx / L, dy / L
        need = []
        for (i, k) in ring:
            (x, y), (dx, dy) = UV[i][k], outdir(i, k); mx = 0.0
            for d in (-0.003, 0.0, 0.003, 0.006, 0.009):
                w = surf_w(fr, x + dx * d, y + dy * d)
                if w is not None: mx = max(mx, w - S_at(x + dx * d, y + dy * d))
            need.append(mx)
        need = np.array(need); lift = need.copy()
        for it in range(6): lift = np.maximum(need, (np.roll(lift, 1) + 2 * lift + np.roll(lift, -1)) / 4)
        DL = np.zeros((NV, NU))
        for n, (i, k) in enumerate(ring): DL[i, k] = lift[n]
        for it in range(1500): DL[1:-1, 1:-1] = (DL[:-2, 1:-1] + DL[2:, 1:-1] + DL[1:-1, :-2] + DL[1:-1, 2:]) / 4
        res.setdefault('edge_lift_mm', []).append([ov['name'], round(float(need.max()) * 1000, 1), round(float(need.mean()) * 1000, 1)])
        G_ = [[(UV[i][k][0], UV[i][k][1], S_at(*UV[i][k]) + DL[i, k] + GAP) for k in range(NU)] for i in range(NV)]
        # the flange: two rows, 4 and 9 mm outside the outline, the last 4 mm under the fairing there (or just rolled over, where nothing is there)
        def lip(q, ref, d, dz):
            dx, dy = q[0] - ref[0], q[1] - ref[1]; L = math.hypot(dx, dy) or 1; x, y = q[0] + dx / L * d, q[1] + dy / L * d
            wf = surf_w(fr, x, y); w = q[2] - dz
            if wf is not None and d > 0.005: w = min(w, wf - 0.004)
            return (x, y, w)
        L1, L2 = (0.004, 0.003), (0.009, 0.010)
        NI, NK = len(G_), len(G_[0])
        R_ = [[lip(G_[0][k], G_[1][k], *L2) for k in range(NK)], [lip(G_[0][k], G_[1][k], *L1) for k in range(NK)]] + [list(r) for r in G_] + \
             [[lip(G_[-1][k], G_[-2][k], *L1) for k in range(NK)], [lip(G_[-1][k], G_[-2][k], *L2) for k in range(NK)]]
        for i, r in enumerate(R_):
            gi = min(max(i - 2, 0), NI - 1); gi2 = gi if 2 <= i <= NI + 1 else (1 if i < 2 else NI - 2)     # corners: away from the diagonal neighbour
            r.insert(0, lip(G_[gi][0], G_[gi2][1], *L1)); r.insert(0, lip(G_[gi][0], G_[gi2][1], *L2))
            r.append(lip(G_[gi][-1], G_[gi2][-2], *L1)); r.append(lip(G_[gi][-1], G_[gi2][-2], *L2))
        sp = panel(ov['name'], [[fr.to_g(*q) for q in r] for r in R_], 0.004, m, 'body', subsurf=2)
        # everything under the finished panel (the old fairing, a bolt) is pressed in 7 mm below its face; under the flange it is left as it is
        PT = BVHTree.FromObject(sp, bpy.context.evaluated_depsgraph_get()); moved = 0
        U0, U1 = min(p[0] for p in OUT_) - 0.01, max(p[0] for p in OUT_) + 0.01; V0, V1 = min(p[1] for p in OUT_) - 0.01, max(p[1] for p in OUT_) + 0.01
        for vx in BASE.data.vertices:
            u, v, w = fr.uvw(vx.co)
            if w < fr.wmin or not (U0 < u < U1 and V0 < v < V1) or odist((u, v), OUT_) > 0.0: continue
            o, d = fr.ray(u, v); h = PT.ray_cast(o, d)
            if h[0] is None: continue
            wn = min(w, fr.uvw(h[0])[2] - 0.007)
            if wn < w - 1e-5: vx.co = fr.B(u, v, wn); moved += 1
        BASE.data.update()
        res.setdefault('pressed', []).append([ov['name'], moved])
        return sp, PT

    def opening(sp, PT, fr, name, shape, dark=M_vent, rim=None):
        """a real opening in a finished panel: shape(sh) is its outline in the frame's view, shrunk by sh. A bezel round it (rim material), and a
        dark duct behind"""
        PROF = [(-0.002, 0.0002), (-0.0006, 0.0021), (0.0014, 0.0026), (0.003, 0.0012), (0.0032, -0.002), (0.0036, -0.009)]
        rings = []
        for (sh, lift) in PROF:
            ring = []
            for (u, v) in shape(sh):
                o, d = fr.ray(u, v); h = PT.ray_cast(o, d); ring.append(h[0] + h[1] * lift)
            rings.append(ring)
        # the duct's floor is flat (a curved fan of triangles would shade in a star)
        R = rings[-1]; c0 = sum(R, Vector()) / len(R); nrm = Vector()
        for i in range(len(R)): a, b = R[i] - c0, R[(i + 1) % len(R)] - c0; nrm += a.cross(b)
        nrm.normalize(); rings[-1] = [p_ - nrm * (p_ - c0).dot(nrm) for p_ in R]
        bm = bmesh.new(); bm.from_mesh(sp.data); hole = shape(0.001)
        dead = [f for f in bm.faces if inpoly(fr.uvw(f.calc_center_median())[:2], hole)]
        bmesh.ops.delete(bm, geom=dead, context='FACES'); bm.to_mesh(sp.data); bm.free()
        for part, rr, m in (('bezel', rings[:4], rim or X_brush), ('duct', rings[3:], dark)):
            bm = bmesh.new(); R = [[bm.verts.new(p) for p in ring] for ring in rr]; N = len(R[0])
            for i in range(len(R) - 1):
                for k in range(N): bm.faces.new([R[i][k], R[i][(k + 1) % N], R[i + 1][(k + 1) % N], R[i + 1][k]])
            if part == 'duct':
                c = bm.verts.new(sum((v.co for v in R[-1]), Vector()) / N)
                for k in range(N): bm.faces.new([R[-1][k], R[-1][(k + 1) % N], c])
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            obj_from_bm(bm, name + part, m, 'body', 50, 1 if part == 'bezel' else 0)

    def stadium(cx, cy, L, Hh, ang, n=20):
        """a slot with round ends (centre, length, height, angle of its axis), as an outline function of the shrink"""
        def f(sh):
            r = max(Hh / 2 - sh, 0.001); a = L / 2 - Hh / 2; ca, sa = math.cos(ang), math.sin(ang); out = []
            m = max(2, int(2 * a / 0.005))                       # the straight runs in 5 mm steps, so the bezel follows the panel's curve
            for k in range(n + 1):
                t = -math.pi / 2 + math.pi * k / n; out.append((a + r * math.cos(t), r * math.sin(t)))
            out += [(a - 2 * a * j / m, r) for j in range(1, m)]
            for k in range(n + 1):
                t = math.pi / 2 + math.pi * k / n; out.append((-a + r * math.cos(t), r * math.sin(t)))
            out += [(-a + 2 * a * j / m, -r) for j in range(1, m)]
            return [(cx + u * ca - v * sa, cy + u * sa + v * ca) for (u, v) in out]
        return f
    def facets(P, r=0.0025, arc=5, step=0.005):
        """a convex polygon (corners in the view) with small rounded corners, as an outline function of the shrink: every edge moves in by sh, the
        corner radius goes with it, and every shrink gives the same number of points (so outlines can be lofted into each other)"""
        if sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P))) < 0: P = P[::-1]
        n = len(P); steps = [max(1, int(math.dist(P[i], P[(i + 1) % n]) / step)) for i in range(n)]
        def f(sh):
            L = []
            for i in range(n):                                       # edge i moved in by sh: point + direction
                a, b = P[i], P[(i + 1) % n]; dx, dy = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dy); dx, dy = dx / l, dy / l
                L.append(((a[0] - dy * sh, a[1] + dx * sh), (dx, dy)))
            C = []
            for i in range(n):                                       # corner i: where edges i-1 and i meet
                (p1, d1), (p2, d2) = L[i - 1], L[i]; den = d1[0] * d2[1] - d1[1] * d2[0]
                t = ((p2[0] - p1[0]) * d2[1] - (p2[1] - p1[1]) * d2[0]) / den; C.append(((p1[0] + d1[0] * t, p1[1] + d1[1] * t), d1, d2))
            rr = max(r - sh, 0.0006); out = []
            for i in range(n):
                (c, d1, d2) = C[i]; cosang = max(-1.0, min(1.0, -(d1[0] * d2[0] + d1[1] * d2[1]))); half = math.acos(cosang) / 2
                tt = rr / max(math.tan(half), 1e-3); A = (c[0] - d1[0] * tt, c[1] - d1[1] * tt); Bq = (c[0] + d2[0] * tt, c[1] + d2[1] * tt)
                for j in range(arc + 1):                             # the round corner (a quadratic Bezier through the sharp one)
                    q = j / arc; out.append(((1 - q) ** 2 * A[0] + 2 * q * (1 - q) * c[0] + q * q * Bq[0], (1 - q) ** 2 * A[1] + 2 * q * (1 - q) * c[1] + q * q * Bq[1]))
                cn = C[(i + 1) % n]; tn = rr / max(math.tan(math.acos(max(-1.0, min(1.0, -(cn[1][0] * cn[2][0] + cn[1][1] * cn[2][1])))) / 2), 1e-3)
                E = (cn[0][0] - cn[1][0] * tn, cn[0][1] - cn[1][1] * tn)
                out += [(Bq[0] + (E[0] - Bq[0]) * j / steps[i], Bq[1] + (E[1] - Bq[1]) * j / steps[i]) for j in range(1, steps[i])]
            return out
        return f
    def slot(cx, cy, L, Hh, ang, sweep):
        """a slot along the axis at angle ang, its ends cut parallel to the direction `sweep` (a parallelogram)"""
        ax = (math.cos(ang), math.sin(ang)); nn = (-ax[1], ax[0]); e = (sweep[0] / math.hypot(*sweep), sweep[1] / math.hypot(*sweep))
        k = (Hh / 2) / (e[0] * nn[0] + e[1] * nn[1]); P = []
        for sgn_end in (1, -1):
            ex, ey = cx + ax[0] * L / 2 * sgn_end, cy + ax[1] * L / 2 * sgn_end
            P += [(ex - e[0] * k, ey - e[1] * k), (ex + e[0] * k, ey + e[1] * k)] if sgn_end == 1 else [(ex + e[0] * k, ey + e[1] * k), (ex - e[0] * k, ey - e[1] * k)]
        return facets(P, r=0.003)
    def ellipse(cx, cy, a, b, n=64, sq=2.0):
        """a superellipse (sq = 2: an ellipse) with half axes a, b, as an outline function of the shrink"""
        def f(sh):
            out = []
            for k in range(n):
                t = 2 * math.pi * k / n; c, s_ = math.cos(t), math.sin(t)
                out.append((cx + (a - sh) * math.copysign(abs(c) ** (2 / sq), c), cy + (b - sh) * math.copysign(abs(s_) ** (2 / sq), s_)))
            return out
        return f

    def decal(name, shape, PT, fr, lift, m, rings=6):
        """a thin patch laid on a finished panel: shape(0) is its outline in the frame's view"""
        P = shape(0.0); cu_ = sum(p[0] for p in P) / len(P); cv_ = sum(p[1] for p in P) / len(P); bm = bmesh.new(); R = []
        for j in range(rings):
            f = 1 - j / rings; ring = []
            for (u, v) in P:
                o, d = fr.ray(cu_ + (u - cu_) * f, cv_ + (v - cv_) * f); h = PT.ray_cast(o, d); ring.append(bm.verts.new(h[0] + h[1] * lift))
            R.append(ring)
        o, d = fr.ray(cu_, cv_); h = PT.ray_cast(o, d); c = bm.verts.new(h[0] + h[1] * lift); N = len(P)
        for j in range(rings - 1):
            for k in range(N): bm.faces.new([R[j][k], R[j][(k + 1) % N], R[j + 1][(k + 1) % N], R[j + 1][k]])
        for k in range(N): bm.faces.new([R[-1][k], R[-1][(k + 1) % N], c])
        bm.normal_update(); toward = -fr.ray(cu_, cv_)[1]
        for f_ in bm.faces:
            if f_.normal.dot(toward) < 0: f_.normal_flip()
        return obj_from_bm(bm, name, m, 'body', 60)
    def lettering(name, text, PT, fr, c, h, m, flip=1, lift=0.0016, shear=0.18, bold=0.01, track=1.0):
        """start numbers and lettering as real geometry: set in Blender's own typeface, every point dropped onto the panel along the frame's
        view and lifted a hair. c = centre (u, v), h = letter height, flip = -1 where the frame's u runs against the reader's right"""
        cu = bpy.data.curves.new(OBJPRE + 'txt', 'FONT'); cu.body = text; cu.size = 1.0; cu.shear = shear; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'
        cu.resolution_u = 4; cu.offset = bold; cu.space_character = track
        ob = bpy.data.objects.new(OBJPRE + 'txt', cu); scene.collection.objects.link(ob)
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob); bpy.data.curves.remove(cu)
        bm = bmesh.new(); bm.from_mesh(me); bpy.data.meshes.remove(me); k = h / 0.72; bad = []
        for vv in bm.verts:
            o, d = fr.ray(c[0] + vv.co.x * k * flip, c[1] + vv.co.y * k); hh = PT.ray_cast(o, d)
            if hh[0] is not None: vv.co = hh[0] + hh[1] * lift
            else: bad.append(vv)
        if bad: bmesh.ops.delete(bm, geom=bad, context='VERTS')
        bm.normal_update(); toward = -fr.ray(*c)[1]
        for f_ in bm.faces:
            if f_.normal.dot(toward) < 0: f_.normal_flip()
        return obj_from_bm(bm, name, m, 'body', 80)

    # the side panels with two vents each in their front half, rising with the top edge, the lower one shorter and set forward
    VENT_ANG = math.atan(0.2)
    for ov in OVER[:2]:
        sp, PT = overlay(ov, G_black)
        for n, (cx, cy, L, Hh) in enumerate([(0.372, 0.657, 0.20, 0.025), (0.402, 0.607, 0.15, 0.025)]):
            opening(sp, PT, ov['fr'], 'vent%d_%s' % (n, ov['name']), slot(cx, cy, L, Hh, VENT_ANG, (0.045, 0.068)))     # ends swept like the panel's front edge
    # the nose cap with an oval ram-air intake at the chin
    nc, NPT = overlay(OVER[2], G_black)
    # the intake: a faceted shield, wide and flat on top, chamfered, narrowing to the chin
    opening(nc, NPT, NOSEF, 'ramair', facets([(-0.04, 0.806), (0.04, 0.806), (0.046, 0.79), (0.04, 0.742), (0.017, 0.714), (-0.017, 0.714), (-0.04, 0.742), (-0.046, 0.79)], r=0.004))
    # and a number field above it, between the intake and the screen: neon, the start number in black
    NUMBER = globals().get('NUMBER', '27')
    decal('numfield', facets([(-0.06, 0.926), (0.06, 0.926), (0.066, 0.912), (0.058, 0.85), (-0.058, 0.85), (-0.066, 0.912)], r=0.005), NPT, NOSEF, 0.0009, G_neon)
    lettering('numnose', NUMBER, NPT, NOSEF, (0.0, 0.886), 0.052, G_black, flip=-1, lift=0.0018)

    # ---- a neon speed stripe along the belly pan's flank, rising to the front: the fairing is cut along its edges, so they are crisp
    def stripe(o, frm, to, a, b, hh, xe):
        bm = bmesh.new(); bm.from_mesh(o.data); dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy); dx, dy = dx / L, dy / L; nx, ny = -dy, dx
        for (co, no) in ((V(a[0] + nx * hh, a[1] + ny * hh), V(nx, ny)), (V(a[0] - nx * hh, a[1] - ny * hh), V(nx, ny)), (V(xe, 0), V(1, 0))):
            fs = [f for f in bm.faces if f.material_index == frm]; es = list({e for f in fs for e in f.edges}); vs = list({v for f in fs for v in f.verts})
            bmesh.ops.bisect_plane(bm, geom=vs + es + fs, dist=1e-6, plane_co=co, plane_no=no)
        n = 0
        for f in bm.faces:
            if f.material_index != frm: continue
            c = f.calc_center_median(); x, y = c.x, c.z
            if abs((x - a[0]) * nx + (y - a[1]) * ny) < hh and x < xe: f.material_index = to; n += 1
        bm.to_mesh(o.data); bm.free(); return n
    res['stripe'] = stripe(BASE, BLACK, NEON, (-0.10, 0.205), (0.40, 0.262), 0.009, 0.38)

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
