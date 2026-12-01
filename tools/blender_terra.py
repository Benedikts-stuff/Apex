"""APEX adventure bike TERRA 1250: a big boxer-twin adventure bike on a bought-in base model (a Sketchfab model of a BMW R 1250 GS by
arunachaljob.in, CC BY 4.0 - stage 2 puts the credit line into CREDITS.md and the game's credits), restyled into a bike of our own: no make's
name, roundel or model badge, an own livery, and far lighter than the source. Built in stages like the other bikes:

  STAGES   'base' (read the OBJ, set it in game space at its real size, split it into the game's parts and make it light: new tyres and brake
           discs, the rest decimated where the camera never comes close) -> 'body' (the badges taken off, the bodywork split into panels by its
           pieces, the livery) -> 'rig' (TODO stage 2: measure what the game's rig needs into blender/renders/terra_export.json)
  EXPORT   TODO stage 2: bake AO into vertex colours and export the assemblies to blender/bike_terra_<assembly>.glb, then
           python3 tools/pack_bikes.py terra
  SHOTS    views to render into blender/renders/<PREFIX>_<view>.png (Eevee, neutral studio): side, sideL, front, rear, q1 (front 3/4),
           q3 (rear 3/4), tank (the tank side close up), face (the head, head-on), variants (the two liveries side by side), clayhead (this
           build's head in clay, kept as terra_cmp_<CMP_TAG>_*), compare (the GS's head from the raw import | the kept CMP_PREV heads | this
           build's, in clay, side by side)
  LIVERY   'B' (Basalt: warm grey, black, ochre; the default) or 'A' (Dune: sand, charcoal, terracotta) - the materials keep their names, only
           the colours change
  RESHAPE  True (default with 'body'): the GS's own features made our own (stage 1b): a shorter, blunter, square beak cap, one symmetric
           headlight face instead of the asymmetric twin, simple own panels over the side scoops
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
LIVERY = globals().get('LIVERY', 'B')                            # B (Basalt) chosen by Benedikt 2026-12-01; A (Dune) stays selectable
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

# stage 1b: what goes with the GS's face - the asymmetric twin headlight and its housing, the grille under it and the U-shaped trims round it
# (object 0: every piece inside the box; object 8: its splinters there; object 15: the trims); the new face is built in their place below
FACEOFF = [(0, ((0.60, 0.84, -0.145), (0.80, 1.12, 0.145))), (8, ((0.60, 0.84, -0.145), (0.80, 1.12, 0.145), 3)), (15, list(range(30, 40))),
           (10, [0]), (0, [1503])]                                # the twin headlight's glass; the beak's long lip

BODY = 'body' in STAGES                    # without it the parts come out light and split, but unpainted (one grey) and with their badges on
if 'base' in STAGES:
    ROLE = {n: np.array([SRCROLE[n] if BODY or n in (4, 5, 9) else 'raw'] * FD[n]['k'], dtype=object) for n in FD}
    PANEL = {n: np.array([''] * FD[n]['k'], dtype=object) for n in FD}
    for name, n, ids, role in (PANELS if BODY else []):
        ids = range(FD[n]['k']) if ids == 'all' else list(ids) + [j for j in (mirror_of(n, i) for i in ids) if j is not None]
        for i in ids: ROLE[n][i] = role; PANEL[n][i] = name
    for n, ids, role in (RECOLOR if BODY else []):
        ROLE[n][slice(None) if ids == 'all' else list(ids)] = role
    RESHAPE = BODY and globals().get('RESHAPE', True)
    for n, sel in (BADGES if BODY else []) + (FACEOFF if RESHAPE else []):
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

# ================================================================== reshape (stage 1b): the GS's own features made our own
# Overlay parts as in tools/blender_rr.py: each is drawn in a view onto the bike (a Frame: (u, v) the drawing plane, w the height off it towards
# the viewer). Its surface is one stiff fit (a cubic) through the fairing in a ring round its outline, lifted so its edge always lies on top; the
# edge rolls over into a flange tucked under the fairing; what is left of the old fairing under it is pressed in.
XT = globals().get('XT', 0.885)            # the new beak's tip (the GS's: 0.964)
if 'base' in STAGES and RESHAPE:
    from mathutils.bvhtree import BVHTree
    def inpoly(p, poly):
        x, y = p; c = False; n = len(poly)
        for i in range(n):
            x1, y1 = poly[i]; x2, y2 = poly[(i + 1) % n]
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: c = not c
        return c
    def odist(p, poly):
        """signed distance from p to the outline (negative inside)"""
        d = 1e9; n = len(poly)
        for i in range(n):
            a, b = poly[i], poly[(i + 1) % n]; ex, ey = b[0] - a[0], b[1] - a[1]; L2 = ex * ex + ey * ey or 1e-12
            t = max(0.0, min(1.0, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / L2)); d = min(d, math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ey * t))
        return -d if inpoly(p, poly) else d
    def along(pl, t):
        L = [0.0]
        for a, b in zip(pl, pl[1:]): L.append(L[-1] + math.dist(a, b))
        u = t * L[-1]
        for i in range(len(pl) - 1):
            if L[i] <= u <= L[i + 1] + 1e-9: f = (u - L[i]) / max(L[i + 1] - L[i], 1e-9); return (pl[i][0] + (pl[i + 1][0] - pl[i][0]) * f, pl[i][1] + (pl[i + 1][1] - pl[i][1]) * f)
        return pl[-1]
    class Frame:
        def __init__(self, to_g, of_g, wfar, wmin): self.to_g, self.of_g, self.wfar, self.wmin = to_g, of_g, wfar, wmin
        def B(self, u, v, w): return V(*self.to_g(u, v, w))
        def ray(self, u, v):
            o = self.B(u, v, self.wfar); return o, (self.B(u, v, self.wfar - 1) - o).normalized()
        def uvw(self, co): return self.of_g(co.x, co.z, -co.y)            # a Blender point in this frame
    TOPF = Frame(lambda u, v, w: (u, w, v), lambda x, y, z: (x, z, y), 2.0, 0.7)                     # seen from above: u = forward, v = right, w = up
    SIDEF = {sg: Frame(lambda u, v, w, sg=sg: (u, v, w * sg), lambda x, y, z, sg=sg: (x, y, z * sg), 1.0, 0.1) for sg in (-1, 1)}
    def tree(parts):
        """a BVH of the faces of (object, test on the face centre in game coordinates) pairs"""
        P_, F_ = [], []
        for o, ok in parts:
            vs = o.data.vertices
            for p in o.data.polygons:
                c = p.center
                if ok(c.x, c.z, -c.y): F_.append([len(P_) + k for k in range(len(p.vertices))]); P_ += [vs[i].co.copy() for i in p.vertices]
        return BVHTree.FromPolygons(P_, F_)
    def cut(o, ok, planes=()):
        """split the object's faces along planes (point, normal; Blender coordinates), then delete those whose centre (game x, y, z) passes ok"""
        bm = bmesh.new(); bm.from_mesh(o.data)
        for co, no in planes:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6, plane_co=co, plane_no=no)
        dead = [f for f in bm.faces if ok(*(lambda c: (c.x, c.z, -c.y))(f.calc_center_median()))]
        bmesh.ops.delete(bm, geom=dead, context='FACES'); bm.to_mesh(o.data); bm.free(); return len(dead)

    def overlay(name, edges, fr, KT, grid, m, press, lips=None, rise=None, GAP=0.002, surf=None, sub=1):
        """an own panel over the fairing (KT: its BVH) inside the outline edges = (top, frt, bot, rer) in the frame's (u, v); lips: per edge
        ((d, dz) of the two flange rows: how far out and how far down); rise(u, v): an extra lift (to change the line); press: objects pressed in;
        surf(u, v): the panel's surface given outright (instead of the stiff fit: where the fairing under it is cut away)"""
        top, frt, bot, rer = edges; NU, NV = grid; OUT_ = top + frt[1:] + bot[::-1][1:] + rer[::-1][1:-1]
        lips = dict({'top': ((0.004, 0.003), (0.009, 0.010)), 'bot': ((0.004, 0.003), (0.009, 0.010)), 'rer': ((0.004, 0.003), (0.009, 0.010)),
                     'frt': ((0.004, 0.003), (0.009, 0.010))}, **(lips or {}))
        def surf_w(u, v):
            o, d = fr.ray(u, v); hit = KT.ray_cast(o, d)
            if hit[0] is None: return None
            w = fr.uvw(hit[0])[2]; return w if w > fr.wmin else None
        T = [along(top, k / (NU - 1)) for k in range(NU)]; Bt = [along(bot, k / (NU - 1)) for k in range(NU)]
        Lr = [along(rer, i / (NV - 1)) for i in range(NV)]; Rf = [along(frt, i / (NV - 1)) for i in range(NV)]; UV = []
        for i in range(NV):
            v = i / (NV - 1); row = []
            for k in range(NU):
                u = k / (NU - 1)
                row.append(tuple((1 - v) * T[k][c] + v * Bt[k][c] + (1 - u) * Lr[i][c] + u * Rf[i][c] - ((1 - u) * (1 - v) * T[0][c] + u * (1 - v) * T[-1][c] + (1 - u) * v * Bt[0][c] + u * v * Bt[-1][c]) for c in (0, 1)))
            UV.append(row)
        RS = []; cu_ = sum(p[0] for p in OUT_) / len(OUT_); cv_ = sum(p[1] for p in OUT_) / len(OUT_)
        for t in range(0, 300):
            x, y = along(OUT_ + [OUT_[0]], t / 300)
            for d in (0.006, 0.012, 0.02):
                for (dx, dy) in ((d, 0), (-d, 0), (0, d), (0, -d), (d * .7, d * .7), (-d * .7, d * .7), (d * .7, -d * .7), (-d * .7, -d * .7)):
                    q = (x + dx, y + dy)
                    if 0.005 < odist(q, OUT_) < 0.022:
                        w = surf_w(*q)
                        if w is not None: RS.append((q[0], q[1], w))
        RS = np.array(RS)
        def mono(a, b): return np.stack([np.ones_like(a), a, b, a * a, a * b, b * b, a ** 3, a * a * b, a * b * b, b ** 3], -1)
        if surf is None: cs = np.linalg.lstsq(mono(RS[:, 0] - cu_, RS[:, 1] - cv_), RS[:, 2], rcond=None)[0]
        def S_at(u, v):
            base_ = surf(u, v) if surf else float(mono(np.array(u - cu_), np.array(v - cv_)) @ cs)
            return base_ + (rise(u, v) if rise else 0.0)
        # the edge lies on top of the old fairing: round the outline, how far the fairing rises above the surface; smoothed, lifted, harmonic inward
        ring = [(0, k) for k in range(NU)] + [(i, NU - 1) for i in range(1, NV)] + [(NV - 1, k) for k in range(NU - 2, -1, -1)] + [(i, 0) for i in range(NV - 2, 0, -1)]
        def outdir(i, k):
            ii = i if 0 < i < NV - 1 else min(max(i, 1), NV - 2); kk = k if 0 < k < NU - 1 else min(max(k, 1), NU - 2)
            dx, dy = UV[i][k][0] - UV[ii][kk][0], UV[i][k][1] - UV[ii][kk][1]; L = math.hypot(dx, dy) or 1; return dx / L, dy / L
        need = []
        for (i, k) in ring:
            (x, y), (dx, dy) = UV[i][k], outdir(i, k); mx = 0.0
            for d in (-0.003, 0.0, 0.003, 0.006, 0.009):
                w = surf_w(x + dx * d, y + dy * d)
                if w is not None: mx = max(mx, w - S_at(x + dx * d, y + dy * d))
            need.append(mx)
        need = np.array(need); lift = need.copy()
        for it in range(6): lift = np.maximum(need, (np.roll(lift, 1) + 2 * lift + np.roll(lift, -1)) / 4)
        DL = np.zeros((NV, NU))
        for n_, (i, k) in enumerate(ring): DL[i, k] = lift[n_]
        for it in range(1500): DL[1:-1, 1:-1] = (DL[:-2, 1:-1] + DL[2:, 1:-1] + DL[1:-1, :-2] + DL[1:-1, 2:]) / 4
        G_ = [[(UV[i][k][0], UV[i][k][1], S_at(*UV[i][k]) + DL[i, k] + GAP) for k in range(NU)] for i in range(NV)]
        def lip(q, ref, d, dz):
            dx, dy = q[0] - ref[0], q[1] - ref[1]; L = math.hypot(dx, dy) or 1; x, y = q[0] + dx / L * d, q[1] + dy / L * d
            wf = surf_w(x, y); w = q[2] - dz
            if wf is not None and d > 0.005: w = min(w, wf - 0.004)
            return (x, y, w)
        NI, NK = len(G_), len(G_[0]); (t1, t2), (b1, b2), (r1, r2), (f1, f2) = lips['top'], lips['bot'], lips['rer'], lips['frt']
        R_ = [[lip(G_[0][k], G_[1][k], *t2) for k in range(NK)], [lip(G_[0][k], G_[1][k], *t1) for k in range(NK)]] + [list(r) for r in G_] + \
             [[lip(G_[-1][k], G_[-2][k], *b1) for k in range(NK)], [lip(G_[-1][k], G_[-2][k], *b2) for k in range(NK)]]
        for i, r in enumerate(R_):
            gi = min(max(i - 2, 0), NI - 1); gi2 = gi if 2 <= i <= NI + 1 else (1 if i < 2 else NI - 2)
            r.insert(0, lip(G_[gi][0], G_[gi2][1], *r1)); r.insert(0, lip(G_[gi][0], G_[gi2][1], *r2))
            r.append(lip(G_[gi][-1], G_[gi2][-2], *f1)); r.append(lip(G_[gi][-1], G_[gi2][-2], *f2))
        sp = panel(name, [[fr.to_g(*q) for q in r] for r in R_], 0.004, m, 'body', subsurf=sub)     # (subsurf 1: the triangle budget)
        PT = BVHTree.FromObject(sp, bpy.context.evaluated_depsgraph_get()); moved = 0
        U0, U1 = min(p[0] for p in OUT_) - 0.01, max(p[0] for p in OUT_) + 0.01; V0, V1 = min(p[1] for p in OUT_) - 0.01, max(p[1] for p in OUT_) + 0.01
        for o in press:
            for vx in o.data.vertices:
                u, v, w = fr.uvw(vx.co)
                if w < fr.wmin or not (U0 < u < U1 and V0 < v < V1) or odist((u, v), OUT_) > 0.0: continue
                o_, d_ = fr.ray(u, v); h = PT.ray_cast(o_, d_)
                if h[0] is None: continue
                wn = min(w, fr.uvw(h[0])[2] - 0.007)
                if wn < w - 1e-5: vx.co = fr.B(u, v, wn); moved += 1
            o.data.update()
        res.setdefault('overlay', []).append([name, len(RS), round(float(need.max()) * 1000, 1), moved])
        return sp, PT, OUT_

    O = {k[1] or k[0]: o for k, o in OUTS.items()}
    BEAK = globals().get('BEAK', 'snout')     # 'snout' (stage 1c) or 'cap' (stage 1b: a blunt cap and a flat headlight mask)
    SN_X0 = 0.64; SN_LAMP_Y = globals().get('SN_LAMP_Y', 0.975)
    if BEAK == 'cap':
        # ---- the beak: the GS's long pointed beak cut back to XT; an own cap over its front: shorter, blunt and square at the tip, its line
        # rising to the tip (the beak points less down). The old beak's lip goes (FACEOFF), its shell and underside are cut off 20 mm behind the cap's
        # rear edge, so nothing of the GS's beak shows under it
        B_TOP = [(0.745, -0.150), (0.80, -0.142), (0.855, -0.122), (XT - 0.012, -0.104), (XT, -0.090)]
        B_BOT = [(u, -v) for (u, v) in B_TOP]
        B_FRT = [(XT, -0.090), (XT + 0.004, -0.03), (XT + 0.004, 0.03), (XT, 0.090)]
        B_RER = [(0.745, -0.150), (0.75, 0.0), (0.745, 0.150)]
        B_OUT = B_TOP + B_FRT[1:] + B_BOT[::-1][1:] + B_RER[::-1][1:-1]
        def in_beak(x, y, z): return x > 0.70 and 0.72 < y < 0.97 and abs(z) < 0.21
        for o in (O['tanktop'], O['body']):
            cut(o, lambda x, y, z: in_beak(x, y, z) and x > 0.765, planes=[(V(0.765, 0.9, 0), Vector((1, 0, 0)))])
        KT = tree([(O['tanktop'], in_beak)])
        # the cap's surface: across, a much flatter crown than the GS's beak (whose sides stand up round its notch: fitted at the cap's rear edge,
        # then a third of its curve, its middle raised 22 mm); along, a flatter angle than the GS's (BEAK_SLOPE; the GS's: about -0.6)
        hs_ = []
        for v in np.linspace(-0.15, 0.15, 31):
            o_, d_ = TOPF.ray(0.75, v); h_ = KT.ray_cast(o_, d_)
            if h_[0] is not None: hs_.append((v, TOPF.uvw(h_[0])[2]))
        hs_ = np.array(hs_); rc_ = np.polyfit(hs_[:, 0] ** 2, hs_[:, 1], 1)
        SLOPE = globals().get('BEAK_SLOPE', -0.40)
        cap, CPT, _ = overlay('beakcap', (B_TOP, B_FRT, B_BOT, B_RER), TOPF, KT, (15, 11), role_mat('accent'), [O['tanktop'], O['body']],
                              lips={'top': ((0.004, 0.014), (0.008, 0.034)), 'bot': ((0.004, 0.014), (0.008, 0.034)), 'frt': ((0.003, 0.025), (0.005, 0.055))},
                              surf=lambda u, v: rc_[1] + 0.022 + 0.35 * rc_[0] * v * v + SLOPE * (u - 0.75),
                              rise=lambda u, v: 0.010 * max(0.0, (u - 0.80) / (XT - 0.80)) ** 2)
        res['beak_root'] = [round(float(c), 4) for c in rc_] + [len(hs_)]
        cap['asm'] = 'body'

        # ---- the headlight: one wide light, symmetric, in a plain mask that fills the face between the cowls, from the beak up to the screen
        LEAN = math.radians(globals().get('HL_LEAN', 22)); P0 = (0.738, 0.99, 0.0); EY = (-math.sin(LEAN), math.cos(LEAN), 0.0)
        def chamf(pts, r=0.012):
            out = []
            for i, p in enumerate(pts):
                a, b = pts[i - 1], pts[(i + 1) % len(pts)]
                da, db = math.dist(p, a), math.dist(p, b)
                out += [(p[0] + (a[0] - p[0]) * r / da, p[1] + (a[1] - p[1]) * r / da), (p[0] + (b[0] - p[0]) * r / db, p[1] + (b[1] - p[1]) * r / db)]
            return out
        def rrect(w, h, r, cy=0.0, n=6):
            out = []
            for (cx_, cy_, a0) in ((w - r, h - r, 0), (-w + r, h - r, 90), (-w + r, -h + r, 180), (w - r, -h + r, 270)):
                out += [(cx_ + r * math.cos(math.radians(a0 + 90 * k / n)), cy + cy_ + r * math.sin(math.radians(a0 + 90 * k / n))) for k in range(n + 1)]
            return out
        MASK = chamf([(-0.128, 0.088), (0.128, 0.088), (0.150, 0.0), (0.140, -0.125), (-0.140, -0.125), (-0.150, 0.0)], 0.018)
        LAMP = rrect(0.092, 0.030, 0.022, cy=-0.012); DRL = rrect(0.070, 0.0055, 0.005, cy=0.050)
        hl = []
        hl.append(cutplate('hlmask', MASK, [rrect(0.108, 0.046, 0.032, cy=-0.012), DRL], 0.008, role_mat('paint'), 'body', origin=P0, ex=(0, 0, -1), ey=EY, off=0.0))
        hl.append(cutplate('hlrecess', rrect(0.110, 0.048, 0.033, cy=-0.012), [LAMP], 0.006, role_mat('cowl'), 'body', origin=P0, ex=(0, 0, -1), ey=EY, off=-0.002))
        hl.append(cutplate('hlbezel', rrect(0.098, 0.036, 0.026, cy=-0.012), [LAMP], 0.004, role_mat('alu'), 'body', origin=P0, ex=(0, 0, -1), ey=EY, off=0.005))
        hl.append(plate('hllens', rrect(0.094, 0.032, 0.024, cy=-0.012), 0.004, role_mat('lens'), 'body', origin=P0, ex=(0, 0, -1), ey=EY, off=-0.008, bevel=0.0015))
        hl.append(plate('hldrl', rrect(0.072, 0.0075, 0.006, cy=0.050), 0.004, role_mat('lens'), 'body', origin=P0, ex=(0, 0, -1), ey=EY, off=-0.006, bevel=0.001))
        hl.append(plate('hlback', [(x * 1.02, y) for (x, y) in MASK], 0.004, role_mat('dark'), 'body', origin=P0, ex=(0, 0, -1), ey=EY, off=-0.03, bevel=0.0))
        hl.append(plate('hldrlback', rrect(0.074, 0.009, 0.008, cy=0.050), 0.004, role_mat('cowl'), 'body', origin=P0, ex=(0, 0, -1), ey=EY, off=-0.009, bevel=0.0))
        for o in hl: o['asm'] = 'body'
    # ---- stage 1c (default): the beak as a long, slim snout that grows out of the headlight cowl (Benedikt 2026-12-01: the blunt cap of 1b
    # "looks cut off"; orientation: the Multistrada V4's front - its flowing, integrated shape, not its outlines). One closed shell from the
    # screen's foot to the tip: its top runs forward and down out of the cowl into the beak, narrowing to a slightly down-turned point ahead of
    # and just above the front fender; a crease runs along each flank back into the scoop panels; the underside is flat, its edge a sharp line;
    # the lower flank of the snout's front half is the ochre lip. In the cowl's face, low above the beak: one wide slim headlight under a sharp
    # brow of light (the DRL), symmetric.
    else:
        def nondark(o, f): return o.data.materials[f.material_index].name[2:] in ('terrapaint', 'terradark', 'terracowl')
        for o in (O['tanktop'], O['body']):                   # the old sand beak and its underside, from where the snout starts
            bm = bmesh.new(); bm.from_mesh(o.data)
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6, plane_co=V(SN_X0, 0.9, 0), plane_no=Vector((1, 0, 0)))
            dead = [f for f in bm.faces if nondark(o, f) and (lambda c: c.x > SN_X0 and 0.72 < c.z < 1.0 + 0.5 * (c.x - 0.70) and abs(c.y) < 0.21)(f.calc_center_median())]
            bmesh.ops.delete(bm, geom=dead, context='FACES'); bm.to_mesh(o.data); bm.free()
        # side view: the top's centre line (Yc), the flank's lower edge (Ye), the half width (W) at stations along x; between them a smooth curve
        SN = [(0.640, 1.066, 0.862, 0.150), (0.700, 1.058, 0.861, 0.146), (0.750, 1.022, 0.858, 0.138), (0.800, 0.958, 0.853, 0.112),
              (0.850, 0.906, 0.845, 0.084), (0.900, 0.866, 0.833, 0.062), (0.945, 0.832, 0.816, 0.042), (0.980, 0.806, 0.797, 0.024),
              (1.002, 0.789, 0.784, 0.008)]
        SN, par_ = catmull([Vector(q) for q in SN], 6)
        # the section, half: (t across 0..1, h up 0..1) - the cowl's face is broad with round shoulders, the snout's top narrows to a ridge; the
        # crease at t 0.72 (top and flank meet at an angle: a sharp edge in the shading)
        FACE_P = [(0.0, 1.0), (0.25, 0.99), (0.45, 0.965), (0.6, 0.93), (0.72, 0.88), (0.80, 0.70), (0.88, 0.45), (0.95, 0.18), (1.0, 0.0)]
        BEAK_P = [(0.0, 1.0), (0.25, 0.95), (0.45, 0.86), (0.6, 0.76), (0.72, 0.66), (0.80, 0.52), (0.88, 0.34), (0.95, 0.14), (1.0, 0.0)]
        bm = bmesh.new(); rings = []; NP = len(FACE_P)
        for st in SN:
            x, yc, ye, w = st; k = min(1.0, max(0.0, (x - 0.74) / 0.12)); k = k * k * (3 - 2 * k)
            half = [(FACE_P[i][0] * (1 - k) + BEAK_P[i][0] * k, FACE_P[i][1] * (1 - k) + BEAK_P[i][1] * k) for i in range(NP)]
            top = [(-t, h) for (t, h) in reversed(half[1:])] + half                       # left edge .. crown .. right edge
            yb = ye + 0.004
            ring = [V(x, ye + (yc - ye) * h, w * t) for (t, h) in top] + [V(x, yb, w * t * 0.9) for t in (0.6, 0.2, -0.2, -0.6)]
            rings.append([bm.verts.new(p) for p in ring])
        NR = len(rings[0]); faces = []
        for i in range(len(rings) - 1):
            for j in range(NR):
                f = bm.faces.new([rings[i][j], rings[i][(j + 1) % NR], rings[i + 1][(j + 1) % NR], rings[i + 1][j]]); faces.append((f, i, j))
        bm.faces.new(list(reversed(rings[0])))
        tipc = bm.verts.new(sum((v.co for v in rings[-1]), Vector()) / NR + Vector((0.004, 0, -0.001)))
        for j in range(NR): bm.faces.new([rings[-1][j], rings[-1][(j + 1) % NR], tipc])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        # the ochre lip: the lower flank band (the outer two strips of the section on each side) and the underside, from x 0.84 to the tip
        lip_j = {0, 1, 2 * (NP - 1) - 2, 2 * (NP - 1) - 1} | set(range(2 * (NP - 1), NR))
        for f, i, j in faces:
            if f.calc_center_median().x > 0.84 and j in lip_j: f.material_index = 1
        for f in bm.faces:
            if f.material_index == 0 and f.calc_center_median().x > 0.97: f.material_index = 1
        sn = obj_from_bm(bm, 'snout', role_mat('paint'), 'body', 26); sn.data.materials.append(role_mat('accent')); sn['asm'] = 'body'
        # the headlight, laid onto the cowl's face: a frame at the face's centre (u across, v up the face, w out of it)
        ST = BVHTree.FromObject(sn, bpy.context.evaluated_depsgraph_get())
        h_ = ST.ray_cast(V(2.0, SN_LAMP_Y, 0.0), Vector((-1, 0, 0))); C_ = (h_[0].x, h_[0].z); N_ = Vector((h_[1].x, h_[1].z)).normalized(); EY_ = Vector((-N_.y, N_.x))
        FACEF = Frame(lambda u, v, w: (C_[0] + EY_.x * v + N_.x * w, C_[1] + EY_.y * v + N_.y * w, u),
                      lambda x, y, z: (z, (x - C_[0]) * EY_.x + (y - C_[1]) * EY_.y, (x - C_[0]) * N_.x + (y - C_[1]) * N_.y), 0.5, -0.2)
        def onstrip(name, top, bot, lift, m, n=8, rows=4):
            """a thin band on the snout's face between two lines (FACEF's (u, v)), split n times along each segment and rows times across,
            so it follows the face"""
            def fine(pl): return [(pl[i][0] + (pl[i + 1][0] - pl[i][0]) * k / n, pl[i][1] + (pl[i + 1][1] - pl[i][1]) * k / n) for i in range(len(pl) - 1) for k in range(n)] + [pl[-1]]
            T_, B_ = fine(top), fine(bot); bm = bmesh.new()
            def put(q): o_, d_ = FACEF.ray(*q); h = ST.ray_cast(o_, d_); return bm.verts.new(h[0] + h[1] * lift)
            G = [[put((b_[0] + (t_[0] - b_[0]) * r / rows, b_[1] + (t_[1] - b_[1]) * r / rows)) for t_, b_ in zip(T_, B_)] for r in range(rows + 1)]
            for r in range(rows):
                for k in range(len(T_) - 1): bm.faces.new([G[r][k], G[r][k + 1], G[r + 1][k + 1], G[r + 1][k]])
            bm.normal_update(); toward = -FACEF.ray(0, 0)[1]
            for f_ in bm.faces:
                if f_.normal.dot(toward) < 0: f_.normal_flip()
            o = obj_from_bm(bm, name, m, 'body', 80); o['asm'] = 'body'; return o
        # the face: a dark visor band across it, its top edge sweeping up at the ends (the brow), the wide slim lamp in it, the light strip
        # (DRL) along the brow
        def visor(w, y0, y1, yb, sweep):
            top = [(-w, y1 + sweep), (-w * 0.7, y1 + sweep * 0.35), (-w * 0.35, y1), (w * 0.35, y1), (w * 0.7, y1 + sweep * 0.35), (w, y1 + sweep)]
            bot = [(-w * 0.97, yb + sweep * 0.5), (-w * 0.7, y0), (-w * 0.35, y0), (w * 0.35, y0), (w * 0.7, y0), (w * 0.97, yb + sweep * 0.5)]
            return top, bot
        onstrip('hlvisor', *visor(0.134, -0.030, 0.034, -0.026, 0.018), 0.0016, role_mat('cowl'), n=10)
        def pill(w, hh, r, cy, n=48):
            """a rounded slot as two lines (top, bottom) over the same u: for onstrip, which follows the face's curve both ways"""
            us = np.linspace(-w, w, n); hs = [hh if abs(u) <= w - r else (hh - r) + math.sqrt(max(0.0, r * r - (abs(u) - (w - r)) ** 2)) for u in us]
            return [(float(u), cy + h) for u, h in zip(us, hs)], [(float(u), cy - h) for u, h in zip(us, hs)]
        onstrip('hllens', *pill(0.112, 0.0135, 0.010, -0.006), 0.0036, role_mat('lens'), n=1, rows=6)
        drl_t, drl_b = visor(0.128, 0.026, 0.031, 0.024, 0.017)
        onstrip('hldrl', drl_t, [(u, v - 0.004) for (u, v) in drl_t], 0.0036, role_mat('lens'), n=10, rows=1)
        res['snout'] = dict(face_centre=[round(C_[0], 3), round(C_[1], 3)], face_normal=[round(N_.x, 3), round(N_.y, 3)])

    # ---- the side scoops beside the headlight: an own plain panel over each, straight-edged, its top parallel to the beak's line
    S_TOP = [(0.455, 0.962), (0.58, 0.933), (0.70, 0.905)]
    S_FRT = [(0.70, 0.905), (0.712, 0.868), (0.716, 0.832)]
    S_BOT = [(0.448, 0.832), (0.58, 0.828), (0.716, 0.832)]
    S_RER = [(0.455, 0.962), (0.449, 0.90), (0.448, 0.832)]
    def in_scoop(sg): return lambda x, y, z: 0.38 < x < 0.80 and 0.74 < y < 1.06 and z * sg > 0.08
    for sg in (-1, 1):
        KS = tree([(O['cowl'], in_scoop(sg)), (O['tanktop'], in_scoop(sg))])
        sc_, _, _ = overlay('scoop%d' % sg, (S_TOP, S_FRT, S_BOT, S_RER), SIDEF[sg], KS, (13, 8), role_mat('cowl'), [O['cowl'], O['body'], O['tanktop']])
        sc_['asm'] = 'body'
    res['reshape'] = dict(beak=BEAK, tip=XT if BEAK == 'cap' else 1.002)
    res['tris'] = {o.name: tris_of(o) for o in sorted(scene.objects, key=lambda o: o.name) if o.type == 'MESH'}
    res['tris_total'] = sum(res['tris'].values())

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
             'tail': ((-1.9, 1.15, 0.9), (-0.85, 0.85, 0.0), 50), 'face': ((4.0, 1.0, 0.0), (0.70, 0.93, 0.0), 150),
             'cq': ((1.9, 1.15, 1.0), (0.66, 0.92, 0.0), 50), 'cs': ((0.62, 0.95, 2.6), (0.62, 0.95, 0.0), 50)}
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
        if v in ('compare', 'clayhead'):   # heads in plain clay, 3/4 (cq) and side (cs): 'clayhead' keeps this build's as terra_cmp_<CMP_TAG>_*.png;
            # 'compare' puts the GS's (the raw import) | the kept ones of CMP_PREV (if there) | this build's side by side
            clay = bpy.data.materials.get(OBJPRE + 'clay') or bpy.data.materials.new(OBJPRE + 'clay'); clay.use_nodes = True
            cb = clay.node_tree.nodes['Principled BSDF']; cb.inputs['Base Color'].default_value = (0.2, 0.2, 0.21, 1); cb.inputs['Roughness'].default_value = 0.5
            vl = scene.view_layers[0]; vl.material_override = clay
            tag = globals().get('CMP_TAG', 'new') if v == 'clayhead' else 'new'
            mine_ = {c: render(c, OUT + 'renders/%s_cmp_%s_%s.png' % (PREFIX, tag, c)) for c in ('cq', 'cs')}
            if v == 'clayhead': vl.material_override = None; done += list(mine_.values()); continue
            mine = [o for o in scene.objects if o.type == 'MESH' and not o.name.startswith(OBJPRE + 'st_')]
            for o in mine: o.hide_render = True
            with bpy.context.temp_override(scene=scene, view_layer=vl, collection=scene.collection):
                bpy.ops.wm.obj_import(filepath=SRC, forward_axis='NEGATIVE_Z', up_axis='Y')
            raw = [o for o in scene.objects if o.type == 'MESH' and o.name.startswith('object_')]
            for o in raw:
                o.name = o.data.name = OBJPRE + 'cmp_' + o.name; o.data.transform(Matrix.Translation((-MID, 0, -GND)) @ TURN @ o.matrix_world); o.matrix_world = Matrix.Identity(4)
            gs_ = {c: render(c, OUT + 'renders/%s_cmp_gs_%s.png' % (PREFIX, c)) for c in ('cq', 'cs')}
            for o in raw: me_ = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me_)
            for m_ in [m_ for m_ in bpy.data.materials if m_.users == 0 and m_.name.startswith('object_')]: bpy.data.materials.remove(m_)
            for o in mine: o.hide_render = False
            vl.material_override = None
            def px_(fn, keep=False):
                im = bpy.data.images.load(fn, check_existing=False); W_, H_ = im.size; a_ = np.array(im.pixels[:], np.float32).reshape(H_, W_, 4)
                bpy.data.images.remove(im)
                if not keep: os.remove(fn)
                return a_
            prev = globals().get('CMP_PREV', 'prev'); cols = [gs_]
            if os.path.exists(OUT + 'renders/%s_cmp_%s_cq.png' % (PREFIX, prev)):
                cols.append({c: OUT + 'renders/%s_cmp_%s_%s.png' % (PREFIX, prev, c) for c in ('cq', 'cs')})
            cols.append(mine_)
            rows = [np.concatenate([px_(col[c], keep=(col is not gs_ and col is not mine_)) for col in cols], 1) for c in ('cs', 'cq')]   # bottom row first
            both = np.concatenate(rows, 0); H2, W2 = both.shape[:2]
            im = bpy.data.images.new(OBJPRE + 'compare', W2, H2); im.pixels = both.ravel(); im.filepath_raw = OUT + 'renders/%s_compare.png' % PREFIX
            im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im); done.append(OUT + 'renders/%s_compare.png' % PREFIX)
            continue
        done.append(render(v, OUT + 'renders/%s_%s.png' % (PREFIX, v)))
    for o in [o for o in scene.objects if o.name.startswith(OBJPRE + 'st_')]: bpy.data.objects.remove(o)
    res['shots'] = done
result = res
