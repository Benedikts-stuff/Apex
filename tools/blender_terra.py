"""APEX adventure bike TERRA 1250: a big boxer-twin adventure bike on a bought-in base model (a Sketchfab model of a BMW R 1250 GS by
arunachaljob.in, CC BY 4.0 - stage 2 puts the credit line into CREDITS.md and the game's credits), restyled into a bike of our own: no make's
name, roundel or model badge, an own livery, and far lighter than the source. Built in stages like the other bikes:

  STAGES   'base' (read the OBJ, set it in game space at its real size, split it into the game's parts and make it light: new tyres and brake
           discs, the rest decimated where the camera never comes close) -> 'body' (the badges taken off, the bodywork split into panels by its
           pieces, the livery) -> 'rig' (TODO stage 2: measure what the game's rig needs into blender/renders/terra_export.json)
  EXPORT   TODO stage 2: bake AO into vertex colours and export the assemblies to blender/bike_terra_<assembly>.glb, then
           python3 tools/pack_bikes.py terra
  SHOTS    views to render into blender/renders/<PREFIX>_<view>.png (Eevee, neutral studio): side, sideL, front, rear, q1 (front 3/4),
           q3 (rear 3/4), tank (the tank side close up), variants (the two liveries side by side)
  LIVERY   'A' (Dune: sand, charcoal, terracotta) or 'B' (Basalt: warm grey, black, ochre) - the materials keep their names, only the colours change
  ROOT     the checkout to read from and write into (default: the main checkout); SRC: the OBJ (default: the main checkout's assets/src/terra)

Game coordinates as in tools/blender_kit.py: x forward, y up, z lateral (right = +z), origin on the ground at mid wheelbase. Blender: X = x, Y = -z, Z = y.
The OBJ (imported with forward_axis='NEGATIVE_Z', up_axis='Y') comes as 19 objects in metres at real size, its front to -Y; every face keeps the
number of its piece (connected island) in its object as the face attribute 'isl', so parts can be picked by piece like tools/blender_rr.py does."""
import bpy, bmesh, math
import numpy as np
from mathutils import Vector, Matrix

ROOT = globals().get('ROOT', '/Users/benedikt/Desktop/Apex/'); OUT = ROOT + 'blender/'
SRC = globals().get('SRC', '/Users/benedikt/Desktop/Apex/assets/src/terra/model.obj')
STAGES = globals().get('STAGES', ['base']); SHOTS = globals().get('SHOTS', []); PREFIX = globals().get('PREFIX', 'terra'); EXPORT = globals().get('EXPORT', False)
LIVERY = globals().get('LIVERY', 'A')
SCENE, OBJPRE = 'Terra', 'terra_'
KIT = globals().get('KIT', ROOT + 'tools/blender_kit.py')
exec(compile(open(KIT).read(), KIT, 'exec'), globals())          # scene, V(), mat(), the primitives (and it clears everything named terra_*)
for me_ in [m for m in bpy.data.meshes if m.name.startswith(OBJPRE) and m.users == 0]: bpy.data.meshes.remove(me_)     # what the last run left
res = {}

# ------------------------------------------------------------------ base: read the model and set it in game space
def tris_of(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)

def islands(me):
    """the connected piece of every face (0..n-1, numbered in a fixed order) and n"""
    nv = len(me.vertices); par = np.arange(nv)
    ev = np.zeros(len(me.edges) * 2, dtype=np.int64); me.edges.foreach_get('vertices', ev); ev = ev.reshape(-1, 2)
    def find(a):
        r = a
        while par[r] != r: r = par[r]
        while par[a] != r: par[a], a = r, par[a]
        return r
    for a, b in ev:
        ra, rb = find(a), find(b)
        if ra != rb: par[ra] = rb
    roots = np.array([find(i) for i in range(nv)])
    ls = np.zeros(len(me.polygons), dtype=np.int64); me.polygons.foreach_get('loop_start', ls)
    lv = np.zeros(len(me.loops), dtype=np.int64); me.loops.foreach_get('vertex_index', lv)
    u, inv = np.unique(roots[lv[ls]], return_inverse=True)
    return inv.astype(np.int32), len(u)

SRCO = {}
if 'base' in STAGES:
    with bpy.context.temp_override(scene=scene, view_layer=scene.view_layers[0], collection=scene.collection):
        bpy.ops.wm.obj_import(filepath=SRC, forward_axis='NEGATIVE_Z', up_axis='Y')
    TURN = Matrix.Rotation(math.pi / 2, 4, 'Z')                     # the model's front (-Y) to +X
    for o in list(scene.objects):
        if o.type != 'MESH' or not o.name.startswith('object_'): continue
        n = int(o.name.split('.')[0].split('_')[1]); o.data.transform(TURN @ o.matrix_world); o.matrix_world = Matrix.Identity(4)
        o.data.materials.clear(); o.name = o.data.name = OBJPRE + 'src_%d' % n; SRCO[n] = o
    for m in [m for m in bpy.data.materials if m.users == 0 and m.name.startswith('object_')]: bpy.data.materials.remove(m)
    for o in SRCO.values():                                          # (the OBJ is all triangles; make sure)
        if any(len(p.vertices) != 3 for p in o.data.polygons):
            bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.to_mesh(o.data); bm.free()
    res['src_tris'] = {n: tris_of(o) for n, o in sorted(SRCO.items())}; res['src_total'] = sum(res['src_tris'].values())
    def vco(o):
        c = np.zeros(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', c); return c.reshape(-1, 3)
    # the axles: the brake discs (object 9: the front pair and the rear one) are exact circles round them. The wheelbase comes out at 1.517 m
    # (the real bike: 1.514-1.525), the tyres 640 and 653 mm across (120/70-19: 650, 170/60-17: 636 nominal; the rear's tread stands proud):
    # the model is at real size and is not scaled. Ground: the lowest point of the tyres
    D_ = vco(SRCO[9]); xm_ = D_[:, 0].mean(); cF_ = (D_[D_[:, 0] > xm_].min(0) + D_[D_[:, 0] > xm_].max(0)) / 2; cR_ = (D_[D_[:, 0] < xm_].min(0) + D_[D_[:, 0] < xm_].max(0)) / 2
    MID = (cF_[0] + cR_[0]) / 2; GND = min(vco(SRCO[4])[:, 2].min(), vco(SRCO[5])[:, 2].min())
    for o in SRCO.values(): o.data.transform(Matrix.Translation((-MID, 0, -GND)))
    WB = float(cF_[0] - cR_[0]); F = (WB / 2, float(cF_[2] - GND)); A = (-WB / 2, float(cR_[2] - GND))
    def tyre_rl(o, C):
        """the tyre's points about its axle C: (radius, lateral)"""
        P = vco(o); return np.hypot(P[:, 0] - C[0], P[:, 2] - C[1]), -P[:, 1]
    RF = float(np.percentile(tyre_rl(SRCO[5], F)[0], 99.9)); RR = float(np.percentile(tyre_rl(SRCO[4], A)[0], 99.9))
    res['base'] = dict(wb=round(WB, 4), RF=round(RF, 4), RR=round(RR, 4), F=[round(c, 4) for c in F], A=[round(c, 4) for c in A])
    for n, o in SRCO.items():
        inv, k = islands(o.data); a = o.data.attributes.new('isl', 'INT', 'FACE'); a.data.foreach_set('value', inv)

    # ---- every piece's place: the face data of each source object and the bounding box of each of its pieces, in game coordinates
    FD = {}
    for n, o in SRCO.items():
        me = o.data; nf = len(me.polygons)
        isl = np.zeros(nf, np.int32); me.attributes['isl'].data.foreach_get('value', isl)
        ls = np.zeros(nf, np.int64); me.polygons.foreach_get('loop_start', ls)
        lv = np.zeros(len(me.loops), np.int64); me.loops.foreach_get('vertex_index', lv)
        co = vco(o); tri = lv[ls[:, None] + np.arange(3)]; g = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1); P = g[tri]; k = int(isl.max()) + 1
        bmin = np.full((k, 3), 9.0); bmax = np.full((k, 3), -9.0); np.minimum.at(bmin, isl, P.min(1)); np.maximum.at(bmax, isl, P.max(1))
        FD[n] = dict(isl=isl, co=co, tri=tri, bmin=bmin, bmax=bmax, cnt=np.bincount(isl, minlength=k), k=k)
    def inside(n, lo, hi, maxn=None):
        """the pieces of object n whose bounding box lies inside lo..hi (game x, y, z), as a boolean per piece"""
        d = FD[n]; m = np.all(d['bmin'] >= np.array(lo) - 1e-6, 1) & np.all(d['bmax'] <= np.array(hi) + 1e-6, 1)
        return m & (d['cnt'] <= maxn) if maxn else m
    for n_, lo_, hi_ in globals().get('QUERY', []):                  # (for picking pieces: QUERY = [(object, lo, hi)] lists the pieces in a box)
        d_ = FD[n_]; res.setdefault('query', []).append({int(i): [int(d_['cnt'][i])] + d_['bmin'][i].round(3).tolist() + d_['bmax'][i].round(3).tolist()
                                                          for i in np.where(inside(n_, lo_, hi_))[0]})
    def mirror_of(n, i, tol=0.003):
        """the piece of object n that is piece i seen in a mirror (z -> -z), or None"""
        d = FD[n]; lo, hi = d['bmin'][i].copy(), d['bmax'][i].copy(); lo[2], hi[2] = -hi[2], -lo[2]
        j = np.where(np.all(np.abs(d['bmin'] - lo) < tol, 1) & np.all(np.abs(d['bmax'] - hi) < tol, 1) & (d['cnt'] == d['cnt'][i]))[0]
        j = [x for x in j if x != i]; return int(j[0]) if j else None

# ---- what every piece becomes: its paint (ROLE) and its assembly. Pieces are picked by number (stable: the OBJ is read the same way every
# time) or by where they lie. The source objects already group the model's original materials: 8 = the main paint (tank top, beak), 15 = the
# second colour (tank side panels, trims), 0 = everything else (frame, engine, plastics, seat ...), 12 = crash bars, rack, pegs and brackets
SRCROLE = {0: 'dark', 1: 'tail', 2: 'seattop', 3: 'pipe', 4: 'rubber', 5: 'rubber', 6: 'plate', 7: 'engine', 8: 'paint', 9: 'disc', 10: 'screen',
           11: 'ind', 12: 'alu', 13: 'dark', 14: 'spring', 15: 'panel', 16: 'rim', 17: 'mirror', 18: 'glass'}
# named panels of the bodywork (name, object, pieces, paint; the other side's twin of each listed piece comes along): each becomes an object of
# its own, terra_p_<name> (the fender rides on the fork and goes into terra_fork)
PANELS = [('tanktop', 8, 'all', 'paint'), ('tankside', 15, [21, 25], 'panel'), ('trim', 15, list(range(30, 40)), 'accent'),
          ('cowl', 0, [2720, 2718], 'cowl'), ('cowllow', 0, [3210, 3206], 'cowl'), ('beaklip', 0, [1503], 'accent'),
          ('fender', 0, [4276, 4274], 'paint'), ('tail', 0, [3790, 3835], 'paint'),
          ('seat', 0, [3427, 3384, 3380, 3383, 3379, 3388, 3386, 3424, 3435, 3477, 3475, 3455, 3461, 3453], 'seat'), ('seattop', 2, 'all', 'seattop')]
# single pieces in another paint: the make's round badge seats (both radiator cowls, the bar clamp) stay as plain caps in the cowls' colour (taken
# off, they leave a hole into the cowl); the radiator cores (flat quads that had a texture); the headlight's face; the cockpit's side pieces
RECOLOR = [(13, 'all', 'cowl'), (8, [0, 1], 'dark'), (0, [1537], 'lens'), (15, [27, 28, 29], 'cowl')]
# badges and lettering taken off (object, pieces or a box (lo, hi[, most triangles]) round them)
BADGES = [(15, [13, 14, 18, 19, 20, 26, 15, 16, 17, 22, 23, 24]),            # the raised 'GS' on both tank side panels
          (0, ((0.2, 1.118, -0.02), (0.235, 1.135, 0.02))), (12, ((0.2, 1.118, -0.02), (0.235, 1.135, 0.02))),   # the emblem in front of the filler cap
          (0, ((-1.051, 0.816, -0.087), (-1.026, 0.864, 0.084), 16)),            # 'MOTO3D' on the number plate
          (0, ((-1.09, 0.49, -0.03), (-1.076, 0.511, 0.033))),                   # 'GS' on the back of the rear hugger
          (0, [3218, 3219, 3220, 3221, 3222, 3223, 3252, 3253, 3254, 3255, 3256, 3257, 3258, 3352, 3353])]   # 'GS' on the right tail cover

BODY = 'body' in STAGES                    # without it the parts come out light and split, but unpainted (one grey) and with their badges on
if 'base' in STAGES:
    ROLE = {n: np.array([SRCROLE[n] if BODY or n in (4, 5, 9) else 'raw'] * FD[n]['k'], dtype=object) for n in FD}
    PANEL = {n: np.array([''] * FD[n]['k'], dtype=object) for n in FD}
    for name, n, ids, role in (PANELS if BODY else []):
        ids = range(FD[n]['k']) if ids == 'all' else list(ids) + [j for j in (mirror_of(n, i) for i in ids) if j is not None]
        for i in ids: ROLE[n][i] = role; PANEL[n][i] = name
    for n, ids, role in (RECOLOR if BODY else []):
        ROLE[n][slice(None) if ids == 'all' else list(ids)] = role
    for n, sel in (BADGES if BODY else []):
        if sel == 'all': ROLE[n][:] = None
        elif isinstance(sel, tuple): ROLE[n][inside(n, *sel)] = None
        else: ROLE[n][list(sel)] = None
    res['badges_off'] = {n: int(sum(1 for r in ROLE[n] if r is None)) for n in FD}
    # the wheels' metal (object 16): the rims run right round the wheel, the hubs sit inside 12 cm, the rest are spokes
    d = FD[16]; ext = (d['bmax'] - d['bmin'])[:, 1]
    for i in (range(d['k']) if BODY else []):
        C = F if d['bmin'][i][0] > 0 else A
        rmax = max(math.hypot(x - C[0], y - C[1]) for x in (d['bmin'][i][0], d['bmax'][i][0]) for y in (d['bmin'][i][1], d['bmax'][i][1]))
        ROLE[16][i] = 'rim' if ext[i] > 0.4 else 'hub' if rmax < 0.125 else 'spoke'
    # the fork's sliders (Telelever: they slide on the fixed upper tubes) in gold (LIVERY B: black)
    for i in ((512, 535) if BODY else ()): ROLE[12][i] = 'gold'

    # ---- the moving parts (the game's assemblies). wheelF / wheelR: the tyres, rims, spokes, hubs, discs; fork: the Telelever's sliders with
    # the axle, calipers, fork guards and the low front fender; tele: the A-arm (pivots on the engine, ball joint on the sliders' bridge);
    # swing: the single-sided Paralever arm (left), its final drive, the rear caliper and the hugger; shock / spring: the rear shock;
    # front: what turns with the bars (bars, levers, mirrors, hand guards, the upper fork tubes)
    ASMI = {n: np.array(['body'] * FD[n]['k'], dtype=object) for n in FD}
    for n in (4, 5, 9, 16):
        ASMI[n][:] = np.where(FD[n]['bmin'][:, 0] > 0, 'wheelF', 'wheelR')
    for n in (0, 12, 14, 15):
        ASMI[n][inside(n, (0.42, 0.18, -0.15), (0.98, 0.72, 0.15))] = 'fork'
        c_ = (FD[n]['bmin'][:, 0] + FD[n]['bmax'][:, 0]) / 2
        ASMI[n][inside(n, (-1.13, 0.2, -0.2), (-0.10, 0.62, -0.06)) & (c_ < -0.3)] = 'swing'
        ASMI[n][inside(n, (-0.42, 0.38, -0.06), (-0.24, 0.66, 0.06))] = 'shock' if n != 14 else 'spring'
        ASMI[n][inside(n, (0.12, 1.11, -0.5), (0.5, 1.46, 0.5)) & (ROLE[n] != 'paint')] = 'front'
    for i in (3021, 2918): ASMI[0][i] = 'swing'
    for i in (750, 1269, 882): ASMI[0][i] = 'tele'
    for i in (3652, mirror_of(0, 3652)):
        if i is not None: ASMI[0][i] = 'front'
    ASMI[17][:] = 'front'
    for n in (10, 18): ASMI[n][:] = 'body'                            # screen and dash sit on the frame
    for n in FD:                                                       # a named panel stays in the body, whatever its place (the fender rides on the fork)
        if n not in (4, 5, 9, 16): ASMI[n][(PANEL[n] != '') & (PANEL[n] != 'fender')] = 'body'

# ------------------------------------------------------------------ the livery: one material per paint ROLE; LIVERY picks the colours
# (prefixes as in tools/blender_kit.py: G_ gloss, M_ matte, X_ metal, C_ chrome, S_ screen, L_ light)
LIV = {'paint': ('G_', 'c8b48e', '8e8a83'),        # tank top, beak, fender, tail: sand | warm grey
       'panel': ('G_', 'ab9268', '2d2e32'),        # tank side panels: deeper sand | charcoal
       'accent': ('G_', 'c2501f', 'e2a124'),       # beak lip, headlight trims: terracotta | ochre
       'cowl': ('G_', '303135', '1d1e21'),         # radiator cowls: charcoal | black
       'dark': ('M_', '26272b', '222326'),         # frame, plastics, brackets
       'engine': ('X_', '4a4d53', '3e4146'), 'alu': ('X_', 'b7bbc0', 'b7bbc0'), 'gold': ('X_', 'c39a42', '2a2b2f'),
       'pipe': ('X_', 'a29b90', '8f9196'), 'seat': ('M_', '18191b', '18191b'), 'seattop': ('M_', '34302b', '2c2d31'),
       'rubber': ('M_', '1b1b1d', '1b1b1d'), 'rim': ('G_', '17181b', '17181b'), 'spoke': ('X_', 'c9ccd0', 'c9ccd0'), 'hub': ('X_', '8d9197', '8d9197'),
       'disc': ('M_', 'a9adb2', 'a9adb2'), 'screen': ('S_', 'cfdae2', 'cfdae2'), 'glass': ('G_', '1c252b', '1c252b'), 'mirror': ('C_', 'e4e7ea', 'e4e7ea'),
       'lens': ('G_', 'e9f1f8', 'e9f1f8'), 'tail': ('L_', 'ff2a1e', 'ff2a1e'), 'ind': ('G_', 'f29a1a', 'f29a1a'), 'plate': ('M_', 'e3dfd3', 'e3dfd3'),
       'spring': ('X_', 'c2501f', 'e2a124'), 'raw': ('M_', '9a9ca0', '9a9ca0')}
def role_mat(r):
    pre, a, b = LIV[r]; m = mat(pre + 'terra' + r, a if LIVERY == 'A' else b)
    c = lin(a if LIVERY == 'A' else b); m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*c, 1); m['apex_col'] = c; m.diffuse_color = (*c, 1)
    return m
def set_livery(v):
    """recolour the materials in place (the renders of both liveries)"""
    global LIVERY
    LIVERY = v
    for r in LIV: role_mat(r)

OUTS = {}
if 'base' in STAGES:
    # ---- split the model into the game's parts: one object per assembly (terra_<asm>) and one per named body panel (terra_p_<name>); every face
    # keeps its source object ('src') and piece ('isl'), so stage 2 can still pick by piece
    groups = {}
    for n, d in FD.items():
        if n in (4, 5, 9): continue                                    # the tyres and discs are made new (below)
        fr = ROLE[n][d['isl']]; fa = ASMI[n][d['isl']]; fp = PANEL[n][d['isl']]
        keep = np.array([r is not None for r in fr])
        for key in set(zip(fa[keep], np.where(fa[keep] == 'body', fp[keep], ''))):
            m_ = keep & (fa == key[0]) & ((fp == key[1]) if key[0] == 'body' else True)
            groups.setdefault(key, []).append((n, np.where(m_)[0]))
    def build(name, parts, asm):
        V_, F_, R_, I_, S_ = [], [], [], [], []; off = 0
        for n, fidx in parts:
            d = FD[n]; tri = d['tri'][fidx]; u, inv = np.unique(tri, return_inverse=True)
            V_.append(d['co'][u]); F_.append(inv.reshape(-1, 3) + off); off += len(u)
            R_ += list(ROLE[n][d['isl'][fidx]]); I_.append(d['isl'][fidx]); S_.append(np.full(len(fidx), n, np.int32))
        V_, F_ = np.concatenate(V_), np.concatenate(F_)
        me = bpy.data.meshes.new(OBJPRE + name); me.from_pydata(V_.tolist(), [], F_.tolist())
        roles = sorted(set(R_)); [me.materials.append(role_mat(r)) for r in roles]
        me.polygons.foreach_set('material_index', np.array([roles.index(r) for r in R_], np.int32))
        for an, arr in (('isl', np.concatenate(I_)), ('src', np.concatenate(S_))):
            me.attributes.new(an, 'INT', 'FACE').data.foreach_set('value', arr.astype(np.int32))
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
        try: me.set_sharpness_by_angle(angle=math.radians(40))
        except Exception: pass
        o = bpy.data.objects.new(OBJPRE + name, me); scene.collection.objects.link(o); o['asm'] = asm; return o
    for (asm, pn), parts in sorted(groups.items()):
        OUTS[(asm, pn)] = build(('p_' + pn) if pn else asm, parts, asm)

    # ---- the tyres, new: the carcass is the old tyre's outer shape (measured round its axle, lathed) less the tread's depth, with three rows of
    # blocks round the crown (the old tyre: 51k triangles of fine sipes each)
    def tyre(name, C, n_src, d_=0.0035, seg=64, nb=30):
        r, l = tyre_rl(SRCO[n_src], C); l = np.abs(l); W = float(np.percentile(l, 99.8)); rb = float(np.percentile(r, 0.5))
        ls_ = np.linspace(0, W, 13); env = []
        for k in range(len(ls_)):
            m_ = np.abs(l - ls_[k]) < W / 20; env.append(float(np.percentile(r[m_], 97)) if m_.sum() > 20 else None)
        env = [e if e is not None else env[k - 1] for k, e in enumerate(env)]
        env = [max(env[k], env[min(k + 1, 12)]) if k > 9 else env[k] for k in range(13)]     # the shoulder never dips
        def E(x): return float(np.interp(abs(x), ls_, env))
        def carc(x): return E(x) - (d_ if abs(x) < 0.84 * W else d_ * max(0.0, 1 - (abs(x) - 0.84 * W) / (0.12 * W)))
        half = [(rb, 0.80 * W), (rb + 0.25 * (E(W) - rb), 0.97 * W), (rb + 0.6 * (E(W) - rb), W)] + [(carc(x), x) for x in np.linspace(W * 0.98, 0, 12)]
        prof = half + [(rr_, -x) for (rr_, x) in reversed(half[:-1])]
        o = lathe(name, prof, role_mat('rubber'), 'body', seg=seg, center=(C[0], C[1], 0), smooth=35)
        bm = bmesh.new(); bm.from_mesh(o.data)
        for (lc, hw, ph) in ((0.0, 0.16 * W, 0.0), (0.52 * W, 0.17 * W, 0.5), (-0.52 * W, 0.17 * W, 0.5)):
            for k in range(nb):
                a0 = (k + ph) / nb * 2 * math.pi; ha = 0.3 * 2 * math.pi / nb; sk = 0.25 * ha * (1 if lc >= 0 else -1)
                vs = []
                for (da, dl) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    x = lc + dl * hw; a = a0 + da * ha + sk * dl
                    for rr_ in (E(x) - 0.0002, carc(x) - 0.0008):
                        vs.append(bm.verts.new(V(C[0] + rr_ * math.cos(a), C[1] + rr_ * math.sin(a), x)))
                t_, b_ = vs[0::2], vs[1::2]
                bm.faces.new(t_)
                for i_ in range(4): bm.faces.new([t_[i_], b_[i_], b_[(i_ + 1) % 4], t_[(i_ + 1) % 4]])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(o.data); bm.free()
        return o, dict(W=round(W, 4), bead=round(rb, 4), crown=round(env[0], 4))
    # ---- the brake discs, new: a wave-edged ring with slots on a carrier with six windows (the old ones: 7k triangles each, drilled)
    def disc(name, C, z, r_out, r_band, r_hub, lobes):
        outer = [((r_out - 0.0035 * (0.5 - 0.5 * math.cos(lobes * t))) * math.cos(t), (r_out - 0.0035 * (0.5 - 0.5 * math.cos(lobes * t))) * math.sin(t))
                 for t in np.linspace(0, 2 * math.pi, lobes * 4, endpoint=False)]
        holes = [circ(0, 0, r_hub, 32)]
        for k in range(6): a0 = k * math.pi / 3; holes.append(sector((0, 0), r_hub + 0.007, r_band - 0.004, a0 + 0.16, a0 + math.pi / 3 - 0.16, 4))
        rm = (r_band + r_out) / 2 - 0.001
        for k in range(lobes // 2):
            a = (k + 0.5) / (lobes // 2) * 2 * math.pi; ca, sa = math.cos(a + 0.5), math.sin(a + 0.5)
            holes.append([(rm * math.cos(a) + 0.011 * ca * math.cos(t) - 0.0028 * sa * math.sin(t), rm * math.sin(a) + 0.011 * sa * math.cos(t) + 0.0028 * ca * math.sin(t))
                          for t in np.linspace(0, 2 * math.pi, 8, endpoint=False)])
        return cutplate(name, outer, holes, 0.005, role_mat('disc'), 'body', origin=(C[0], C[1], 0), off=z)
    ASM.setdefault('tele', []); ASM.setdefault('shock', [])
    tF, res['tyreF'] = tyre('tyreF', F, 5); tR, res['tyreR'] = tyre('tyreR', A, 4)
    dF = [disc('discF%d' % k, F, z, 0.1474, 0.112, 0.0747, 24) for k, z in enumerate((0.0633, -0.0624))]
    dR = [disc('discR', A, -0.0627, 0.1171, 0.085, 0.0543, 20)]
    def join(dst, srcs):
        bm = bmesh.new(); bm.from_mesh(dst.data)
        for s in srcs:
            k0 = len(bm.faces); sm = []
            for m_ in s.data.materials:
                if m_.name not in [x.name for x in dst.data.materials]: dst.data.materials.append(m_)
                sm.append([x.name for x in dst.data.materials].index(m_.name))
            bm.from_mesh(s.data); bm.faces.ensure_lookup_table()
            for f in bm.faces[k0:]: f.material_index = sm[f.material_index]
            me_ = s.data; bpy.data.objects.remove(s); bpy.data.meshes.remove(me_)
        bm.to_mesh(dst.data); bm.free()
    join(OUTS[('wheelF', '')], [tF] + dF); join(OUTS[('wheelR', '')], [tR] + dR)
    for k in list(ASM): ASM[k] = []                                  # (the kit's lists: the new parts are joined into the wheels now)

    # ---- lighter: what the camera never sees up close is decimated (the frame, engine, brackets, wheels' hubs, the bars' switchgear);
    # the panels, seat, screen, tank, crash bars and rack keep every triangle (their outlines are the bike)
    DECI = globals().get('DECI', {'body': 0.5, 'front': 0.5, 'fork': 0.6, 'swing': 0.6, 'tele': 0.7, 'shock': 0.7, 'spring': 1.0, 'wheelF': 0.5, 'wheelR': 0.5})
    res['tris_before_decimate'] = {o.name: tris_of(o) for o in OUTS.values()}
    THIN = ('dark', 'engine', 'hub', 'raw')
    for (asm, pn), o in OUTS.items():
        r_ = DECI.get(asm, 1.0) if not pn else 1.0
        if r_ >= 1.0: continue
        # crash bars, rack, pipes, rims keep their shape: only the dark parts, engine and hubs are thinned (split off, decimated, joined back)
        thin = [i for i, m_ in enumerate(o.data.materials) if m_.name[2:] in ['terra' + t for t in THIN]]
        if not thin: continue
        bm = bmesh.new(); bm.from_mesh(o.data)
        part = [f for f in bm.faces if f.material_index in thin]
        bt = bmesh.new(); vm = {}; LA = [(bm.faces.layers.int[k_], bt.faces.layers.int.new(k_)) for k_ in ('isl', 'src') if k_ in bm.faces.layers.int]
        for f in part:
            nf = bt.faces.new([vm[v] if v in vm else vm.setdefault(v, bt.verts.new(v.co)) for v in f.verts]); nf.material_index = f.material_index; nf.smooth = True
            for la, lb in LA: nf[lb] = f[la]
        bmesh.ops.delete(bm, geom=part, context='FACES'); bm.to_mesh(o.data); bm.free()
        me_t = bpy.data.meshes.new(o.name + '_thin'); bt.to_mesh(me_t); bt.free()
        for m_ in o.data.materials: me_t.materials.append(m_)
        ot = bpy.data.objects.new(o.name + '_thin', me_t); scene.collection.objects.link(ot)
        md = ot.modifiers.new('lighter', 'DECIMATE'); md.decimate_type = 'COLLAPSE'; md.ratio = r_; md.use_collapse_triangulate = True
        dg = bpy.context.evaluated_depsgraph_get(); me2 = bpy.data.meshes.new_from_object(ot.evaluated_get(dg)); ot.modifiers.clear(); ot.data = me2; bpy.data.meshes.remove(me_t)
        try: me2.set_sharpness_by_angle(angle=math.radians(40))
        except Exception: pass
        join(o, [ot])
    res['tris'] = {o.name: tris_of(o) for o in sorted(scene.objects, key=lambda o: o.name) if o.type == 'MESH' and not o.name.startswith(OBJPRE + 'src')}
    res['tris_total'] = sum(res['tris'].values())
    for o in SRCO.values(): me_ = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me_)   # the raw import is not needed any more

# ================================================================== body: the restyle (done inside 'base', which splits the model by it)
# With 'body' in STAGES the base build above takes the badges off (BADGES), splits the named panels out (PANELS: terra_p_<name>) and paints
# every piece by its ROLE in the livery (LIV, LIVERY); without it the parts come out in one grey with the badges still on.
if BODY:
    res['body'] = dict(livery=LIVERY, panels=[p[0] for p in PANELS], badges=len(BADGES))

# ------------------------------------------------------------------ rig: TODO stage 2
# Measure what the game's rig needs (like tools/blender_rr.py 'rig') into blender/renders/terra_export.json for js/models.js SPRUNG.terra:
# axles (F, A above), the steering axis and rake (from the upper fork tubes, terra_front), the Telelever (A-arm pivot on the engine and its
# ball joint on the sliders' bridge: terra_tele; the game's fork model needs a 'tele' mode or an approximation by a plain telescopic fork),
# the Paralever pivot and its torque strut (terra_swing; the strut is in the swing for now), the rear shock's eyes (terra_shock /
# terra_spring), the bars and grips (terra_front), pegs, seat (rider hip at ~850 mm seat height), dash, exhaust mouth, brake hoses.
if 'rig' in STAGES:
    raise NotImplementedError('TERRA rig: stage 2')

# ------------------------------------------------------------------ export: TODO stage 2
# Bake AO into vertex colours and export the assemblies to blender/bike_terra_<asm>.glb as tools/blender_rr.py does (body = terra_body and
# all terra_p_*; wheelF / wheelR moved to their axles; fork, front, swing, tele, shock, spring), then python3 tools/pack_bikes.py terra.
if EXPORT:
    raise NotImplementedError('TERRA export: stage 2')

# ------------------------------------------------------------------ renders for judging: Eevee, a neutral studio (grey floor, soft key light)
if SHOTS:
    import os
    os.makedirs(OUT + 'renders', exist_ok=True)
    for o in [o for o in scene.objects if o.name.startswith(OBJPRE + 'st_')]: bpy.data.objects.remove(o)
    for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        try: scene.render.engine = eng; break
        except Exception: pass
    try: scene.eevee.taa_render_samples = globals().get('SAMPLES', 48)
    except Exception: pass
    for k_, v_ in (('use_shadows', True), ('use_raytracing', False), ('use_gtao', True), ('use_shadow_jitter_viewport', True)):
        try: setattr(scene.eevee, k_, v_)
        except Exception: pass
    scene.view_settings.view_transform = 'AgX'; scene.view_settings.exposure = -0.1
    try: scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    scene.render.resolution_x, scene.render.resolution_y = globals().get('RES', (1280, 800)); scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'; scene.render.film_transparent = False
    w = bpy.data.worlds.get(OBJPRE + 'studio') or bpy.data.worlds.new(OBJPRE + 'studio'); w.use_nodes = True; scene.world = w
    bg = w.node_tree.nodes.get('Background'); bg.inputs['Color'].default_value = (0.62, 0.63, 0.65, 1); bg.inputs['Strength'].default_value = 0.9
    # the materials' finish for the render (the kit sets only the viewport's): metal, chrome, gloss, the screen see-through, the tail light glowing
    for m_ in {m_ for o in scene.objects if o.type == 'MESH' for m_ in o.data.materials}:
        b_ = m_.node_tree.nodes.get('Principled BSDF')
        if not b_: continue
        p_ = m_.name[0]; b_.inputs['Metallic'].default_value = {'X': 0.85, 'C': 1.0}.get(p_, 0.0)
        b_.inputs['Roughness'].default_value = {'X': 0.35, 'C': 0.08, 'G': 0.22, 'S': 0.05, 'L': 0.3}.get(p_, 0.6)
        if p_ == 'S':
            b_.inputs['Alpha'].default_value = 0.28
            try: m_.surface_render_method = 'BLENDED'
            except Exception: pass
        if p_ == 'L':
            b_.inputs['Emission Color'].default_value = (*m_['apex_col'], 1); b_.inputs['Emission Strength'].default_value = 3.0
    fm = bpy.data.materials.get(OBJPRE + 'floor') or bpy.data.materials.new(OBJPRE + 'floor'); fm.use_nodes = True
    fb = fm.node_tree.nodes['Principled BSDF']; fb.inputs['Base Color'].default_value = (0.55, 0.56, 0.58, 1); fb.inputs['Roughness'].default_value = 0.85
    fme = bpy.data.meshes.new(OBJPRE + 'st_floor'); fme.from_pydata([(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [], [(0, 1, 2, 3)]); fme.materials.append(fm)
    scene.collection.objects.link(bpy.data.objects.new(OBJPRE + 'st_floor', fme))
    def light(name, kind, loc, aim, energy, size=1.0):
        ld = bpy.data.lights.new(OBJPRE + name, kind); ld.energy = energy
        if kind == 'AREA': ld.size = size
        if kind == 'SUN': ld.angle = math.radians(8)
        lo = bpy.data.objects.new(OBJPRE + name, ld); scene.collection.objects.link(lo); lo.location = loc
        lo.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return lo
    light('st_sun', 'SUN', (2.0, -3.0, 6.0), (0, 0, 0), 3.2)
    light('st_key', 'AREA', (3.0, -4.0, 3.2), (0, 0, 0.7), 750, 3.0)
    light('st_fill', 'AREA', (-3.5, 3.5, 2.6), (0, 0, 0.7), 450, 4.0)
    light('st_rim', 'AREA', (-4.0, -1.0, 3.0), (0, 0, 0.8), 300, 2.0)
    cam = bpy.data.objects.new(OBJPRE + 'st_cam', bpy.data.cameras.new(OBJPRE + 'st_cam')); scene.collection.objects.link(cam); scene.camera = cam
    cam.data.clip_end = 100
    # views: game coordinates (eye, target, lens)
    VIEWS = {'side': ((0.0, 0.72, 9.0), (0.0, 0.66, 0.0), 95), 'sideL': ((0.0, 0.72, -9.0), (0.0, 0.66, 0.0), 95),
             'q1': ((3.6, 1.45, 3.4), (0.05, 0.62, 0.0), 55), 'q3': ((-3.7, 1.55, -3.2), (-0.05, 0.62, 0.0), 55),
             'front': ((6.0, 0.9, 0.0), (0.0, 0.7, 0.0), 85), 'rear': ((-6.0, 1.0, 0.0), (0.0, 0.7, 0.0), 85),
             'tank': ((0.32, 1.02, 1.05), (0.06, 0.9, 0.18), 50), 'tankL': ((0.32, 1.02, -1.05), (0.06, 0.9, -0.18), 50),
             'tail': ((-1.9, 1.15, 0.9), (-0.85, 0.85, 0.0), 50)}
    VIEWS.update(globals().get('MOREVIEWS', {}))
    def render(v, fn):
        eye, tgt, lens = VIEWS[v]; cam.data.lens = lens; cam.location = V(*eye)
        cam.rotation_euler = (V(*tgt) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = fn; bpy.ops.render.render(write_still=True, scene=scene.name); return fn
    done = []
    for v in SHOTS:
        if v == 'variants':          # the two liveries side by side (side view each), one picture
            keep = LIVERY; ims = []
            for lv in ('A', 'B'):
                set_livery(lv); fn = OUT + 'renders/%s_side%s.png' % (PREFIX, lv); render('side', fn); ims.append(fn)
            set_livery(keep)
            px = []
            for fn in ims:
                im = bpy.data.images.load(fn, check_existing=False); W_, H_ = im.size
                px.append(np.array(im.pixels[:], np.float32).reshape(H_, W_, 4)); bpy.data.images.remove(im)
            both = np.concatenate([px[1], px[0]], 0)             # A on top (rows run bottom-up)
            im = bpy.data.images.new(OBJPRE + 'variants', W_, 2 * H_); im.pixels = both.ravel(); im.filepath_raw = OUT + 'renders/%s_variants.png' % PREFIX
            im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im); done.append(OUT + 'renders/%s_variants.png' % PREFIX)
            continue
        done.append(render(v, OUT + 'renders/%s_%s.png' % (PREFIX, v)))
    for o in [o for o in scene.objects if o.name.startswith(OBJPRE + 'st_')]: bpy.data.objects.remove(o)
    res['shots'] = done
result = res
