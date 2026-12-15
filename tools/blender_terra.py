"""APEX adventure bike TERRA 1250: a big boxer-twin adventure bike on a bought-in base model (a Sketchfab model of a BMW R 1250 GS by
arunachaljob.in, CC BY 4.0 - stage 2 puts the credit line into CREDITS.md and the game's credits), restyled into a bike of our own: no make's
name, roundel or model badge, an own livery, and far lighter than the source. Built in stages like the other bikes:

  STAGES   'base' (read the OBJ, set it in game space at its real size, split it into the game's parts and make it light: new tyres and brake
           discs, the rest decimated where the camera never comes close) -> 'body' (the badges taken off, the bodywork split into panels by its
           pieces, the livery; stage 2a: an own slip-on, the rack off) -> 'rig' (measure what the game's rig needs into
           blender/renders/terra_export.json, copied into js/models.js SPRUNG.terra)
  EXPORT   bake AO into vertex colours and export the assemblies to blender/bike_terra_<assembly>.glb (body, front, fork, wheelF, wheelR, swing,
           tele, shockU, shockL, spring; about 25 s, inside the MCP call), then pack_bikes.py terra (private pack tools)
  SHOTS    views to render into blender/renders/<PREFIX>_<view>.png (Eevee, neutral studio): side, sideL, front, rear, q1 (front 3/4),
           q3 (rear 3/4, right: the slip-on), q3L (rear 3/4, left: the Paralever), tank (the tank side close up), face (the head, head-on), tail / tailR
           (the tail close, left / right rear 3/4), tailU (the tail from below), rearC (the tail straight from behind, close), exhaust_logo (the slip-on's
           logo side, close), screen (the screen from the front), variants (the two liveries side by side), clayhead (this
           build's head in clay, kept as terra_cmp_<CMP_TAG>_*), compare (the GS's head from the raw import | the kept CMP_PREV heads (default
           'prev' = 1b, 'snout' = 1c) | this build's, in clay, side by side)
  LIVERY   'B' (Basalt: warm grey, black, ochre; the default) or 'A' (Dune: sand, charcoal, terracotta) - the materials keep their names, only
           the colours change
  RESHAPE  True (default with 'body'): the GS's own features made our own. BEAK picks how: 'deform' (stage 1d, the default: the GS's own
           beak, cowl and scoops reshaped by smooth deformations - a longer, slimmer beak, the scoops tucked in, the front in one paint - and our
           own symmetric headlight unit in the opening), 'snout' (1c: a lofted snout shell) or 'cap' (1b: a blunt cap); the D_* globals tune 1d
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
           (10, [0])]                                             # the twin headlight's glass
BEAK = globals().get('BEAK', 'deform')     # 'deform' (stage 1d, default): the GS's own beak, cowl and scoops reshaped; 'snout' (1c) / 'cap' (1b)
if BEAK != 'deform': FACEOFF.append((0, [1503]))                  # 1b/1c: the beak's long lip goes (their new shells take its place)

# stage 2a (Benedikt 2026-12-01): the stock silencer goes for an own slip-on (SLIPON, built below), the luggage rack and grab rails come off
# (NORACK). EXHOFF: the can, its end caps and outlets (object 3), its heat shield, hanger and the black link pipe from the collector box
# (object 0); the collector under the swingarm pivot stays and the slip-on's link pipe starts at its outlet. RACKOFF: the rack, its plate and grab
# rails (object 12 above and behind the seat; the number plate's bolts are put back). Stage 3 (Benedikt 2026-12-02: "Ja auch Gepäckträger"):
# the whole original tail is back - the rack and grab rails on their own tubes (no cut), the tail cover, tail light, plate holder with its
# blank plate, the indicators and the hugger as in stage 1; NORACK=True still takes the rack off (and cuts and caps its tubes)
SLIPON = globals().get('SLIPON', True); NORACK = globals().get('NORACK', False)
EXHOFF = [(3, ((-0.95, 0.38, 0.075), (-0.43, 0.82, 0.215))), (0, ((-0.95, 0.38, 0.075), (-0.37, 0.775, 0.209))),
          (0, ((-0.52, 0.30, 0.09), (-0.27, 0.48, 0.19))), (0, ((-0.95, 0.38, 0.075), (-0.70, 0.83, 0.209))),
          (0, [928, 2386, 2387, 2599])]                                   # (and a thin rod left floating over the can)
RACKOFF = [(12, ((-1.17, 0.775, -0.25), (-0.42, 1.10, 0.25))), (0, [1391, 1396, 1397, 1401, 3217])]      # (and the plugs of its mounts, left floating)
BODY = 'body' in STAGES                    # without it the parts come out light and split, but unpainted (one grey) and with their badges on
if 'base' in STAGES:
    ROLE = {n: np.array([SRCROLE[n] if BODY or n in (4, 5, 9) else 'raw'] * FD[n]['k'], dtype=object) for n in FD}
    PANEL = {n: np.array([''] * FD[n]['k'], dtype=object) for n in FD}
    for name, n, ids, role in (PANELS if BODY else []):
        ids = range(FD[n]['k']) if ids == 'all' else list(ids) + [j for j in (mirror_of(n, i) for i in ids) if j is not None]
        for i in ids: ROLE[n][i] = role; PANEL[n][i] = name
    for n, ids, role in (RECOLOR if BODY else []):
        ROLE[n][slice(None) if ids == 'all' else list(ids)] = role
    # stage 1d: the front in one colour (Benedikt 2026-12-01: "einheitliche Farbe") - the beak's lip, the radiator cowls with the side scoops and
    # their badge caps in the bodywork's paint; the scoops' intake inserts dark (the vents)
    for n, ids, role in (((0, [2720, 2718, 1503], 'paint'), (13, 'all', 'paint'), (8, [2, 3], 'dark')) if BODY and BEAK == 'deform' else ()):
        ROLE[n][slice(None) if ids == 'all' else list(ids)] = role
    RESHAPE = BODY and globals().get('RESHAPE', True)
    for n, sel in (BADGES if BODY else []) + (FACEOFF if RESHAPE else []) + (EXHOFF + globals().get('EXTRA_OFF', []) if BODY and SLIPON else []) + (RACKOFF if BODY and NORACK else []):
        if sel == 'all': ROLE[n][:] = None
        elif isinstance(sel, tuple): ROLE[n][inside(n, *sel)] = None
        else: ROLE[n][list(sel)] = None
    for i in ((584, 585, 586) if BODY and NORACK else ()): ROLE[12][i] = 'alu'      # (the number plate's bolts stay)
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
    ASMI[0][inside(0, (-0.90, 0.24, -0.20), (-0.69, 0.49, 0.0))] = 'swing'      # (stage 2: the final drive's inner parts round the rear hub turn with the arm)
    for i in (750, 1269, 882): ASMI[0][i] = 'tele'
    for i in (490, 499, 501, 502, 504): ASMI[12][i] = 'front'           # (stage 2: the top yoke and bar clamps turn with the bars)
    ASMI[13][0] = 'front'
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
       'lens': ('G_', 'e9f1f8', 'e9f1f8'), 'drl': ('G_', 'f4f8ff', 'f4f8ff'), 'tail': ('L_', 'ff2a1e', 'ff2a1e'), 'ind': ('G_', 'f29a1a', 'f29a1a'), 'plate': ('M_', 'e3dfd3', 'e3dfd3'),
       'spring': ('X_', 'c2501f', 'e2a124'), 'raw': ('M_', '9a9ca0', '9a9ca0'),
       'ti': ('X_', 'aaa69e', 'aaa69e'), 'carbon': ('G_', '161719', '161719'), 'bore': ('M_', '0c0c0d', '0c0c0d'),
       'tiheat': ('X_', '8f7d72', '8f7d72'), 'boremid': ('X_', '2b2724', '2b2724'),      # the slip-on: satin titanium, carbon, the outlets' bores
       'badge': ('X_', 'cfccc4', 'cfccc4'), 'logo': ('M_', '141416', '141416'),          # stage 3: its badge plate (polished titanium) and the lettering
       'screenrim': ('T_', '2b3036', '2b3036')}          # stage 3: the screen's smoked rim (T_: drawn as the screen's darker edge in the game)
def role_mat(r):
    pre, a, b = LIV[r]; m = mat(pre + 'terra' + r, a if LIVERY == 'A' else b)
    c = lin(a if LIVERY == 'A' else b); m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*c, 1); m['apex_col'] = c; m.diffuse_color = (*c, 1)
    return m
def set_tint(o, fn):
    """a colour multiplier per face corner, the plain FLOAT_VECTOR attribute 'tint' (stage 3: the slip-on's brushing, heat tint and carbon weave).
    The export's AO bake multiplies it into the vertex colours; the renders read it in the material (attribute node). fn(face centre, face normal,
    corner point - game space, numpy) -> (r, g, b)"""
    me = o.data; a = me.attributes.get('tint') or me.attributes.new('tint', 'FLOAT_VECTOR', 'CORNER')
    co = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); G_ = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)
    li_v = np.zeros(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li_v); vals = np.ones((len(me.loops), 3), np.float32)
    for p in me.polygons:
        c, n = p.center, p.normal; fc, fn_ = np.array((c.x, c.z, -c.y)), np.array((n.x, n.z, -n.y))
        for li in p.loop_indices: vals[li] = fn(fc, fn_, G_[li_v[li]])
    a.data.foreach_set('vector', vals.ravel())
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
    # stage 2a: with the rack gone the subframe's rear tubes, which carried it, ran on past the seat and ended in nothing (Benedikt 2026-12-01):
    # cut at x RACK_CUT, under the seat's rear, and capped
    if BODY and NORACK:
        XC = globals().get('RACK_CUT', -0.83); cutk = {(0, i) for i in (933, 935, 787, 776, 733, 3417, 1317, 1322, 727, 729, 732, 873, 908)}
        o = OUTS[('body', '')]; bm = bmesh.new(); bm.from_mesh(o.data); la, ls_ = bm.faces.layers.int['isl'], bm.faces.layers.int['src']
        sel = [f for f in bm.faces if (f[ls_], f[la]) in cutk]; vs = list({v for f in sel for v in f.verts}); es = list({e for f in sel for e in f.edges})
        r_ = bmesh.ops.bisect_plane(bm, geom=vs + es + sel, dist=1e-6, plane_co=V(XC, 0.9, 0), plane_no=Vector((1, 0, 0)))
        cutv = {v for v in r_['geom_cut'] if isinstance(v, bmesh.types.BMVert)}
        dead = [f for f in bm.faces if (f[ls_], f[la]) in cutk and f.calc_center_median().x < XC]
        bmesh.ops.delete(bm, geom=dead, context='FACES')
        rim = [e for e in bm.edges if e.is_boundary and e.verts[0] in cutv and e.verts[1] in cutv]
        capped = bmesh.ops.holes_fill(bm, edges=rim, sides=0)['faces'] if rim else []
        for f in capped:
            f.smooth = False; nb_ = [l.link_loop_radial_next.face for l in f.loops if l.link_loop_radial_next.face is not f]
            if nb_: f.material_index = nb_[0].material_index
        bm.to_mesh(o.data); bm.free(); o.data.update(); res['rack_cut'] = dict(faces_off=len(dead), caps=len(capped))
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
    # ---- stage 1c: the beak as a long, slim snout that grows out of the headlight cowl (Benedikt 2026-12-01: the blunt cap of 1b
    # "looks cut off"; orientation: the Multistrada V4's front - its flowing, integrated shape, not its outlines). One closed shell from the
    # screen's foot to the tip: its top runs forward and down out of the cowl into the beak, narrowing to a slightly down-turned point ahead of
    # and just above the front fender; a crease runs along each flank back into the scoop panels; the underside is flat, its edge a sharp line;
    # the lower flank of the snout's front half is the ochre lip. In the cowl's face, low above the beak: one wide slim headlight under a sharp
    # brow of light (the DRL), symmetric.
    elif BEAK == 'snout':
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

    # ---- stage 1d (default): the GS's own beak, headlight cowl and scoops reshaped by smooth deformations instead of a new shell (Benedikt
    # 2026-12-01: 1b's cap looks cut off, 1c's snout a paper blade stuck on; orientation still the Multistrada V4's long integrated beak, not its
    # outlines). The beak's shell, lip and underside are welded into one surface and smoothed (the GS's facets, the lip's step and its toothed
    # front rolled away), then one space warp acts on all the bodywork alike, so every seam stays closed: the beak longer and slimmer to a
    # rounded point, its underside lifted into one clean line (no hook), the scoops' front edges tucked in and their outer walls slimmed. In the
    # opening of the GS's twin headlight sits our own symmetric unit.
    else:
        def sstep(a, b, t):
            k = np.clip((t - a) / (b - a), 0.0, 1.0); return k * k * (3 - 2 * k)
        D_X0, D_XT = globals().get('D_X0', 0.58), 0.965
        D_DX = globals().get('D_DX', 0.06); D_LIFT = globals().get('D_LIFT', 0.35); D_YR = globals().get('D_YR', 0.86); D_NZ = globals().get('D_NZ', 0.22)
        D_TUCK = globals().get('D_TUCK', 0.03); D_SLIM = globals().get('D_SLIM', 0.35); D_UP = globals().get('D_UP', 0.014)
        def dwarp(P):
            """the smooth space warp of the beak and the scoops (game x, y, z per row)"""
            x, y, z = P[:, 0].copy(), P[:, 1].copy(), P[:, 2].copy()
            u = np.clip((x - D_X0) / (D_XT - D_X0), 0.0, 1.0); f = u * u
            wy = 1.0 - sstep(0.97, 1.06, y)
            wb = wy * (1.0 - sstep(0.17, 0.24, np.abs(z)))            # the beak (not the scoops' outer walls)
            lo = np.where(y < D_YR, 1.0, 0.0)
            y2 = y + (D_YR - y) * D_LIFT * f * lo * wb
            y2 = y2 + D_UP * f * wb * sstep(0.785, 0.84, y2)          # the top near the tip raised a little: a fuller nose, a flatter line
            z2 = z * (1.0 - D_NZ * f * wb)
            # the scoops: their front edges tucked in towards the beak (the outer walls more than the inner)
            g = sstep(0.36, 0.70, x) * wy * sstep(0.10, 0.20, np.abs(z)) * sstep(0.62, 0.76, y)
            az = np.abs(z2); az = az - D_TUCK * g - D_SLIM * g * np.maximum(0.0, az - 0.15)
            z2 = np.sign(z) * az
            x2 = x + D_DX * f * wy
            return np.stack([x2, y2, z2], 1)
        # ---- the beak as one surface: its shell (the tank-top paint's pieces forward of the headlight), the lip and the underside welded together,
        # split once and smoothed (Taubin, the seams to the rest held), so the GS's facets, the lip's step and its notch roll into one smooth beak.
        # Then every face goes back into its own object (paint, lip, underside keep their colours)
        def piece_keys(o):
            me = o.data; nf = len(me.polygons)
            isl = np.zeros(nf, np.int32); me.attributes['isl'].data.foreach_get('value', isl)
            src = np.zeros(nf, np.int32); me.attributes['src'].data.foreach_get('value', src)
            c = np.zeros(nf * 3); me.polygons.foreach_get('center', c); c = c.reshape(-1, 3); g = np.stack([c[:, 0], c[:, 2], -c[:, 1]], 1)
            return src * 100000 + isl, g
        BEAKSET = {'tanktop': None, 'beaklip': None, 'body': {1480, 1482}}
        SM_IT = globals().get('D_SMIT', 3)
        if SM_IT:
            bmB = bmesh.new(); L_obj = bmB.faces.layers.int.new('obj'); L_isl = bmB.faces.layers.int.new('isl'); L_src = bmB.faces.layers.int.new('src')
            taken = {}
            for k_, (nm, only) in enumerate(BEAKSET.items()):
                o = O[nm]; taken[k_] = o
                key, g = piece_keys(o)
                sel = np.zeros(len(key), bool)
                for kk in np.unique(key):
                    m_ = key == kk; P_ = g[m_]
                    if only is not None: ok = (kk % 100000) in only and kk // 100000 == 0
                    else: ok = P_[:, 0].max() > 0.62 and 0.74 < P_[:, 1].mean() < 1.02 and np.abs(P_[:, 2]).max() < 0.26
                    sel |= m_ & ok
                bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
                li, ls_ = bm.faces.layers.int['isl'], bm.faces.layers.int['src']; vm = {}; dead = []
                for fi in np.where(sel)[0]:
                    f = bm.faces[int(fi)]
                    nf = bmB.faces.new([vm[v] if v in vm else vm.setdefault(v, bmB.verts.new(v.co)) for v in f.verts])
                    nf[L_obj] = k_; nf[L_isl] = f[li]; nf[L_src] = f[ls_]; nf.material_index = 0; nf.smooth = True
                    nf.material_index = [x.name for x in o.data.materials].index(o.data.materials[f.material_index].name) + 100 * k_
                    dead.append(f)
                bmesh.ops.delete(bm, geom=dead, context='FACES'); bm.to_mesh(o.data); bm.free()
            bmesh.ops.remove_doubles(bmB, verts=bmB.verts[:], dist=globals().get('D_WELD', 0.0015))
            if globals().get('D_SUB', 1): bmesh.ops.subdivide_edges(bmB, edges=bmB.edges[:], cuts=1, use_grid_fill=True)
            bmB.verts.ensure_lookup_table()
            # Taubin smoothing: the boundary and everything behind x 0.60 held, eased in to x 0.68
            P = np.array([v.co[:] for v in bmB.verts]); nb = [[e.other_vert(v).index for e in v.link_edges] for v in bmB.verts]
            gx = P[:, 0]; wgt = np.clip((gx - 0.60) / 0.08, 0, 1); wgt[[v.is_boundary for v in bmB.verts]] = 0.0
            for it in range(SM_IT):
                for lam in (0.55, -0.58):
                    A = np.array([P[n].mean(0) if n else P[i] for i, n in enumerate(nb)]); P = P + lam * wgt[:, None] * (A - P)
            # the lip: smoothed much harder (plain Laplacian, its edges held where they meet the shell and the underside): its facets, the shelf
            # and the step roll into one smooth band
            Lo_ = bmB.faces.layers.int['obj']; lipv = np.zeros(len(P), bool)
            for f in bmB.faces:
                if f[Lo_] == 1:
                    for v in f.verts: lipv[v.index] = True
            wl = wgt * lipv
            # the free edges forward of the headlight (the lip's toothed front, the shell's ragged inner edges) smoothed along themselves first
            bnb = [[e.other_vert(v).index for e in v.link_edges if e.is_boundary] for v in bmB.verts]
            wbd = np.array([1.0 if v.is_boundary and len(bnb[v.index]) == 2 else 0.0 for v in bmB.verts]) * np.clip((P[:, 0] - globals().get('D_EDGEX', 0.66)) / 0.06, 0, 1)
            for it in range(globals().get('D_EDGEIT', 25)):
                A = np.array([P[n].mean(0) if len(n) == 2 else P[i] for i, n in enumerate(bnb)]); P = P + 0.5 * wbd[:, None] * (A - P)
            wl = np.maximum(wl, 0) 
            for it in range(globals().get('D_LIPIT', 20)):
                A = np.array([P[n].mean(0) if n else P[i] for i, n in enumerate(nb)]); P = P + 0.5 * wl[:, None] * (A - P)
            P0_ = np.array([v.co[:] for v in bmB.verts])
            res['beaksm'] = dict(verts=len(bmB.verts), faces=len(bmB.faces), bnd=int(sum(v.is_boundary for v in bmB.verts)), free=int((wgt > 0).sum()),
                                 move_mm=[round(float(q), 1) for q in np.percentile(np.linalg.norm(P - P0_, axis=1) * 1000, [50, 90, 99])])
            for v, p in zip(bmB.verts, P): v.co = p
            # a panel gap where the lip meets the shell and the underside (one paint now: the line keeps the structure): those edges pressed in
            bmB.normal_update(); Lo_ = bmB.faces.layers.int['obj']
            seam = [v for v in bmB.verts if len({f[Lo_] for f in v.link_faces}) > 1 and v.co.x > 0.70]
            for v in seam: v.co -= v.normal * globals().get('D_GAP', 0.0025)
            res['beaksm']['gap_verts'] = len(seam)
            # back into the objects
            for k_, o in taken.items():
                bk = bmB.copy(); lo_ = bk.faces.layers.int['obj']
                bmesh.ops.delete(bk, geom=[f for f in bk.faces if f[lo_] != k_], context='FACES')
                for f in bk.faces: f.material_index -= 100 * k_
                bk.faces.layers.int.remove(lo_)
                me_n = bpy.data.meshes.new(o.name + '_bk'); bk.to_mesh(me_n); bk.free()
                for m_ in o.data.materials: me_n.materials.append(m_)
                on = bpy.data.objects.new(o.name + '_bk', me_n); scene.collection.objects.link(on); join(o, [on])
            bmB.free()
            for o in (O['tanktop'], O['beaklip']):
                try: o.data.set_sharpness_by_angle(angle=math.radians(globals().get('D_SHARP', 30)))   # the creases stay crisp
                except Exception: pass
        D_ROLES = ('terrapaint', 'terraaccent', 'terracowl', 'terradark', 'terrapanel')
        dmoved = {}
        for o in [o for o in scene.objects if o.type == 'MESH' and o.name.startswith(OBJPRE) and o.get('asm') == 'body']:
            me = o.data; nv = len(me.vertices)
            ok_m = np.array([m_.name[2:] in D_ROLES for m_ in me.materials] or [False])
            mi = np.zeros(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi)
            ls = np.zeros(len(me.polygons), np.int64); me.polygons.foreach_get('loop_start', ls)
            lt = np.zeros(len(me.polygons), np.int64); me.polygons.foreach_get('loop_total', lt)
            lv = np.zeros(len(me.loops), np.int64); me.loops.foreach_get('vertex_index', lv)
            fo = np.repeat(ok_m[mi], lt); vok = np.zeros(nv, bool); vok[lv[fo]] = True
            co = np.zeros(nv * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
            G = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1); G2 = dwarp(G)
            G2[~vok] = G[~vok]
            n_ = int((np.abs(G2 - G).max(1) > 1e-6).sum())
            if n_:
                co2 = np.stack([G2[:, 0], -G2[:, 2], G2[:, 1]], 1); me.vertices.foreach_set('co', co2.ravel()); me.update(); dmoved[o.name] = n_
        res['deform'] = dmoved
        # stage 2a: the layered step at the tip gone - the shell's two prongs that ran on a centimetre above the lip are laid down onto the lip's
        # surface towards their ends (eased in from x D_TIP0), so the shell flows into the lip
        from mathutils.bvhtree import BVHTree as BVH_
        LT = BVH_.FromObject(O['beaklip'], bpy.context.evaluated_depsgraph_get()); T0, T1 = globals().get('D_TIP', (0.90, 0.975)); tipn = 0
        for vx in O['tanktop'].data.vertices:
            x = vx.co.x
            if x <= T0 or vx.co.z < 0.80: continue
            k = float(sstep(T0, T1, x)); hit = LT.find_nearest(vx.co)
            if hit[0] is None or hit[3] > 0.03: continue
            nn_ = hit[1].normalized(); nn_ = -nn_ if nn_.z < 0 else nn_
            vx.co = vx.co.lerp(hit[0] + nn_ * 0.0012, k); tipn += 1
        O['tanktop'].data.update(); res['tip_laid'] = tipn

        # ---- the headlight: our own symmetric unit in the cowl's opening (the GS's asymmetric twin is gone, FACEOFF): a dark surround that fills the
        # opening, its rim rolled back under the beak's edges; one wide slim lamp let into it (a pocket with a chrome reflector, two projector lenses and a
        # clear cover flush with the surround); a slim light strip (DRL) as a brow along its top. Built in the opening's own frame (u across, v up the
        # face, w out of it; leaning back HL_LEAN)
        HL_C = globals().get('HL_C', (0.718, 0.985)); HL_LEAN = math.radians(globals().get('HL_LEAN', 15)); HL_W0 = globals().get('HL_W0', -0.02)
        EV = (-math.sin(HL_LEAN), math.cos(HL_LEAN)); EN = (math.cos(HL_LEAN), math.sin(HL_LEAN))
        def hlg(u, v, w): return V(HL_C[0] + v * EV[0] + w * EN[0], HL_C[1] + v * EV[1] + w * EN[1], u)
        def hl_w(u, v): return HL_W0 + 0.013 * (1 - min(1.0, (u / 0.16) ** 2)) + 0.004 * (1 - min(1.0, (v / 0.11) ** 2))
        # the surround's outline (half, bottom to top; mirrored) and the lamp's
        HL_OUT = globals().get('HL_OUT', [(0.0, -0.098), (0.040, -0.097), (0.062, -0.085), (0.092, -0.055), (0.118, -0.018), (0.134, 0.022), (0.140, 0.060),
                                          (0.132, 0.088), (0.100, 0.097), (0.0, 0.099)])
        def hl_poly(half):
            return [(u, v) for (u, v) in half] + [(-u, v) for (u, v) in reversed(half[1:-1])]
        def lamp_poly(n=40, w=0.106, vb=0.006, vt=0.046, rise=0.016):
            """a wide slim slot, its ends rounded and lifted a little (the outer ends sweep up)"""
            top, bot = [], []
            for k in range(n + 1):
                u = -w + 2 * w * k / n; t = abs(u) / w; lift = rise * t ** 2
                hh = (vt - vb) / 2 * math.sqrt(max(0.0, 1 - max(0.0, (t - 0.86) / 0.14) ** 2)); vc = (vt + vb) / 2 + lift
                top.append((u, vc + hh)); bot.append((u, vc - hh))
            return bot + top[::-1][1:-1]
        def ray_poly(poly, c, ang):
            """where the ray from c at angle ang leaves the (star-shaped round c) polygon"""
            dx, dy = math.cos(ang), math.sin(ang); best = None
            for i in range(len(poly)):
                (x1, y1), (x2, y2) = poly[i], poly[(i + 1) % len(poly)]
                ex, ey = x2 - x1, y2 - y1; den = dx * ey - dy * ex
                if abs(den) < 1e-12: continue
                t = ((x1 - c[0]) * ey - (y1 - c[1]) * ex) / den; s_ = ((x1 - c[0]) * dy - (y1 - c[1]) * dx) / den
                if t > 0 and -1e-9 <= s_ <= 1 + 1e-9 and (best is None or t < best): best = t
            return (c[0] + dx * best, c[1] + dy * best)
        OUTP = hl_poly(HL_OUT); LMP = lamp_poly(); LC = (0.0, 0.034)
        NA = 128; KF = 7
        bm = bmesh.new(); rows = []; rmat = []
        angs = [2 * math.pi * k / NA - math.pi / 2 for k in range(NA)]
        Lr = [ray_poly(LMP, LC, a) for a in angs]; Or = [ray_poly(OUTP, LC, a) for a in angs]
        def ring(pts, wf): return [bm.verts.new(hlg(u, v, wf(u, v))) for (u, v) in pts]
        # the lamp's pocket: walls going in, a reflector at the back
        rows.append(ring([(LC[0] + (u - LC[0]) * 0.93, LC[1] + (v - LC[1]) * 0.80) for (u, v) in Lr], lambda u, v: hl_w(u, v) - 0.020)); rmat.append(2)
        rows.append(ring([(LC[0] + (u - LC[0]) * 0.985, LC[1] + (v - LC[1]) * 0.96) for (u, v) in Lr], lambda u, v: hl_w(u, v) - 0.010)); rmat.append(1)
        rows.append(ring(Lr, lambda u, v: hl_w(u, v) - 0.002)); rmat.append(1)
        for k in range(KF + 1):                                           # the surround's face, from the lamp's edge out to the outline
            s_ = k / KF; s_ = s_ ** 1.15
            rows.append(ring([(a[0] + (b[0] - a[0]) * s_, a[1] + (b[1] - a[1]) * s_) for a, b in zip(Lr, Or)], hl_w)); rmat.append(0)
        def grow(p, d): return (p[0] + (p[0] - LC[0]) * d / max(1e-6, math.hypot(p[0] - LC[0], p[1] - LC[1])), p[1] + (p[1] - LC[1]) * d / max(1e-6, math.hypot(p[0] - LC[0], p[1] - LC[1])))
        rows.append(ring([grow(p, 0.007) for p in Or], lambda u, v: hl_w(u, v) - 0.007)); rmat.append(0)    # the rim rolls back under the beak's edges
        rows.append(ring([grow(p, 0.010) for p in Or], lambda u, v: hl_w(u, v) - 0.030)); rmat.append(0)
        for i in range(len(rows) - 1):
            for k in range(NA):
                f = bm.faces.new([rows[i][k], rows[i][(k + 1) % NA], rows[i + 1][(k + 1) % NA], rows[i + 1][k]]); f.material_index = rmat[i + 1] if rmat[i + 1] != 0 or rmat[i] == 0 else 1
        cb_ = bm.verts.new(hlg(LC[0], LC[1], hl_w(*LC) - 0.021))
        for k in range(NA):
            f = bm.faces.new([rows[0][(k + 1) % NA], rows[0][k], cb_]); f.material_index = 2
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        hl = obj_from_bm(bm, 'hlunit', role_mat('cowl'), 'body', 50)
        for r in ('dark', 'mirror'): hl.data.materials.append(role_mat(r))
        # the clear cover over the lamp, flush with the surround
        bm = bmesh.new(); cr = [bm.verts.new(hlg(u, v, hl_w(u, v) - 0.0015)) for (u, v) in Lr]; cc = bm.verts.new(hlg(LC[0], LC[1], hl_w(*LC) + 0.001))
        for k in range(NA): bm.faces.new([cr[k], cr[(k + 1) % NA], cc])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        obj_from_bm(bm, 'hlcover', role_mat('screen'), 'body', 60)
        # two projector lenses and an LED bar between them, in the pocket
        for su in (-1, 1):
            uc = su * 0.058; vc = 0.029 + 0.016 * (0.058 / 0.106) ** 2
            bm = bmesh.new(); n_ = 28; R_ = 0.0135
            def cring(r, w): return [bm.verts.new(hlg(uc + r * math.cos(2 * math.pi * k / n_), vc + r * math.sin(2 * math.pi * k / n_), w)) for k in range(n_)]
            w0 = hl_w(uc, vc) - 0.019; ra = cring(R_ * 1.15, w0); rb = cring(R_ * 1.15, w0 + 0.010); rc = cring(R_, w0 + 0.011); rd = cring(R_ * 0.9, w0 + 0.013)
            for A_, B_, mi_ in ((ra, rb, 1), (rb, rc, 1), (rc, rd, 0)):
                for k in range(n_): f = bm.faces.new([A_[k], A_[(k + 1) % n_], B_[(k + 1) % n_], B_[k]]); f.material_index = mi_
            f = bm.faces.new(rd); f.material_index = 0
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
            pj = obj_from_bm(bm, 'hlproj%d' % (su + 1), role_mat('glass'), 'body', 40); pj.data.materials.append(role_mat('mirror'))
        bm = bmesh.new(); pts = [(u, 0.030 + 0.016 * (abs(u) / 0.106) ** 2) for u in np.linspace(-0.032, 0.032, 9)]
        top_ = [bm.verts.new(hlg(u, v + 0.004, hl_w(u, v) - 0.012)) for u, v in pts]; bot_ = [bm.verts.new(hlg(u, v - 0.004, hl_w(u, v) - 0.012)) for u, v in pts]
        for k in range(len(pts) - 1): bm.faces.new([bot_[k], bot_[k + 1], top_[k + 1], top_[k]])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        obj_from_bm(bm, 'hlled', role_mat('drl'), 'body', 40)
        # the DRL: a slim light bar as a brow along the surround's top, its ends sweeping down along the sides
        DRL = globals().get('DRL', [(-0.128, 0.040), (-0.118, 0.066), (-0.090, 0.079), (-0.045, 0.083), (0.0, 0.084)])
        DRL = DRL + [(-u, v) for (u, v) in reversed(DRL[:-1])]
        bm = bmesh.new(); dl = []
        for i in range(len(DRL) - 1):
            for t in np.linspace(0, 1, 8, endpoint=False): dl.append((DRL[i][0] + (DRL[i + 1][0] - DRL[i][0]) * t, DRL[i][1] + (DRL[i + 1][1] - DRL[i][1]) * t))
        dl.append(DRL[-1]); DH = 0.0042
        sec = [(-DH, 0.0), (-DH, 0.0035), (DH, 0.0035), (DH, 0.0)]                                   # (across, out) - a low bar on the surround
        R2 = []
        for i, (u, v) in enumerate(dl):
            a, b = dl[max(0, i - 1)], dl[min(len(dl) - 1, i + 1)]; tx, ty = b[0] - a[0], b[1] - a[1]; L_ = math.hypot(tx, ty) or 1; nx, ny = -ty / L_, tx / L_
            R2.append([bm.verts.new(hlg(u + nx * s, v + ny * s, hl_w(u, v) + o_ - 0.001)) for (s, o_) in sec])
        for i in range(len(R2) - 1):
            for j in range(3): bm.faces.new([R2[i][j], R2[i][j + 1], R2[i + 1][j + 1], R2[i + 1][j]])
        bm.faces.new(R2[0][::-1]); bm.faces.new(R2[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        obj_from_bm(bm, 'hldrl', role_mat('drl'), 'body', 50)
        # the opening's frame: a rolled lip in the bodywork's paint right round the surround, standing proud of it (the headlight sits a step in)
        FR_G, FR_W, FR_H = globals().get('HL_FRAME', (0.006, 0.0065, 0.013))
        fo = [grow(p, FR_G) for p in Or]; sec = [(-FR_W, -0.004), (-FR_W * 0.95, 0.4 * FR_H), (-FR_W * 0.55, 0.85 * FR_H), (0.0, FR_H), (FR_W * 0.55, 0.85 * FR_H),
                                                (FR_W * 0.95, 0.4 * FR_H), (FR_W, -0.004)]
        bm = bmesh.new(); R3 = []
        for i, (u, v) in enumerate(fo):
            a, b = fo[i - 1], fo[(i + 1) % NA]; tx, ty = b[0] - a[0], b[1] - a[1]; L_ = math.hypot(tx, ty) or 1; nx, ny = ty / L_, -tx / L_
            R3.append([bm.verts.new(hlg(u + nx * s_, v + ny * s_, hl_w(u, v) - 0.004 + o_)) for (s_, o_) in sec])
        for i in range(NA):
            for j in range(len(sec) - 1): bm.faces.new([R3[i][j], R3[i][j + 1], R3[(i + 1) % NA][j + 1], R3[(i + 1) % NA][j]])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        obj_from_bm(bm, 'hlframe', role_mat('paint'), 'body', 50)
        # a fine ochre line under the light strip (the brow's trim)
        bm = bmesh.new(); R4 = []
        for i, (u, v) in enumerate(dl):
            a, b = dl[max(0, i - 1)], dl[min(len(dl) - 1, i + 1)]; tx, ty = b[0] - a[0], b[1] - a[1]; L_ = math.hypot(tx, ty) or 1; nx, ny = -ty / L_, tx / L_
            R4.append([bm.verts.new(hlg(u + nx * s_, v + ny * s_, hl_w(u, v) + o_ - 0.001)) for (s_, o_) in ((-DH - 0.0045, 0.0), (-DH - 0.0045, 0.0022), (-DH - 0.001, 0.0022), (-DH - 0.001, 0.0))])
        for i in range(len(R4) - 1):
            for j in range(3): bm.faces.new([R4[i][j], R4[i][j + 1], R4[i + 1][j + 1], R4[i + 1][j]])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        obj_from_bm(bm, 'hltrim', role_mat('accent'), 'body', 50)
        # stage 2a: the bodywork's ragged inner edges round the opening's lower corners pressed back behind the surround: every point of the
        # bodywork that lies inside the opening (grown to the frame's outer edge) and in front of the surround's back is set just behind its face, so
        # the frame's rolled lip makes the one clean edge
        def hl_uvw(x, y, z): dx, dy = x - HL_C[0], y - HL_C[1]; return z, dx * EV[0] + dy * EV[1], dx * EN[0] + dy * EN[1]
        OUTG = [grow(p, FR_G + FR_W + 0.002) for p in Or]
        def in_out(u, v): return inpoly((u, v), OUTG)
        pressed = 0
        for o in [o for o in scene.objects if o.type == 'MESH' and o.get('asm') == 'body' and o.name.startswith(OBJPRE) and not o.name.startswith(OBJPRE + 'hl')]:
            me = o.data; ch = False
            for vx in me.vertices:
                g_ = (vx.co.x, vx.co.z, -vx.co.y)
                if not (0.55 < g_[0] < 0.90 and 0.82 < g_[1] < 1.12 and abs(g_[2]) < 0.17): continue
                u, v, w = hl_uvw(*g_); wl = hl_w(u, v)
                if wl - 0.03 < w < wl + 0.03 and in_out(u, v):
                    w2 = wl - 0.012
                    if w2 < w: vx.co = hlg(u, v, w2); pressed += 1; ch = True
            if ch: me.update()
        res['hl_pressed'] = pressed
        # and their free edges just outside the opening's lower half laid onto one clean curve tucked under the frame's lip (the GS's cowl edges
        # wander there): each boundary point within 2.5 cm of the frame goes to the outline grown by FR_G + FR_W * 0.6, straight out from the lamp
        UNDER = [grow(p, FR_G + FR_W * 0.6) for p in Or]; tucked = 0
        for o in [o for o in scene.objects if o.type == 'MESH' and o.get('asm') == 'body' and o.name.startswith(OBJPRE) and not o.name.startswith(OBJPRE + 'hl')]:
            bm = bmesh.new(); bm.from_mesh(o.data); ch = False
            for vx in bm.verts:
                if not vx.is_boundary: continue
                g_ = (vx.co.x, vx.co.z, -vx.co.y)
                if not (0.55 < g_[0] < 0.90 and 0.82 < g_[1] < 1.12 and abs(g_[2]) < 0.20): continue
                u, v, w = hl_uvw(*g_); wl = hl_w(u, v)
                if v > 0.03 or not (wl - 0.03 < w < wl + 0.035) or in_out(u, v) or odist((u, v), OUTG) > 0.025: continue
                un, vn = ray_poly(UNDER, LC, math.atan2(v - LC[1], u - LC[0]))
                vx.co = hlg(un, vn, min(w, hl_w(un, vn) + 0.002)); tucked += 1; ch = True
            if ch: bm.to_mesh(o.data); o.data.update()
            bm.free()
        res['hl_tucked'] = tucked
        # the beak's flank edges that stand in front of the opening's lower corners (up to 6 cm proud of the surround): laid onto the frame's curve
        # head-on, then their depth smoothed along the edge, so each flank ends in one clean line beside the headlight
        flank = 0
        for o in (O['tanktop'], O['beaklip'], O['cowl'], O['body']):
            bm = bmesh.new(); bm.from_mesh(o.data); cand = {}
            for vx in bm.verts:
                if not vx.is_boundary: continue
                g_ = (vx.co.x, vx.co.z, -vx.co.y); u, v, w = hl_uvw(*g_)
                if not (0.55 < g_[0] < 0.95) or v > 0.035 or not (0.06 < abs(u) < 0.15): continue
                dw = w - hl_w(u, v)
                if -0.005 < dw < 0.08 and abs(odist((u, v), OUTG)) < 0.02: cand[vx.index] = [u, v, dw]
            if cand:
                bm.verts.ensure_lookup_table()
                for i, q in cand.items(): q[0], q[1] = ray_poly(UNDER, LC, math.atan2(q[1] - LC[1], q[0] - LC[0]))
                nbr = {i: [e.other_vert(bm.verts[i]).index for e in bm.verts[i].link_edges if e.is_boundary and e.other_vert(bm.verts[i]).index in cand] for i in cand}
                for it in range(12):
                    new_ = {i: (sum(cand[j][2] for j in nbr[i]) / len(nbr[i]) if len(nbr[i]) == 2 else cand[i][2]) for i in cand}
                    for i in cand: cand[i][2] = 0.5 * cand[i][2] + 0.5 * new_[i]
                for i, (u, v, dw) in cand.items(): bm.verts[i].co = hlg(u, v, hl_w(u, v) + dw); flank += 1
                bm.to_mesh(o.data); o.data.update()
            bm.free()
        res['hl_flank'] = flank
        # stage 2a: the lower surround given structure - an air intake under the lamp: a raised gunmetal bezel round a wide trapezoid that echoes
        # the lamp's sweep, a matt black field inside it and three slats across
        def intake_poly(d=0.0, n=10):
            top = [(u, -0.024 + 0.008 * (abs(u) / 0.082) ** 2 + d) for u in np.linspace(-0.082 - d, 0.082 + d, 2 * n + 1)]
            return [(-0.050 - d, -0.074 - d), (-0.082 - d, -0.016 + d)] + top[1:-1] + [(0.082 + d, -0.016 + d), (0.050 + d, -0.074 - d)]
        IKO, IKI = intake_poly(0.005), intake_poly(0.0)
        bm = bmesh.new()
        ro = [bm.verts.new(hlg(u, v, hl_w(u, v) + 0.0005)) for (u, v) in IKO]
        rt = [bm.verts.new(hlg(u, v, hl_w(u, v) + 0.0032)) for (u, v) in [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(IKO, IKI)]]
        ri = [bm.verts.new(hlg(u, v, hl_w(u, v) + 0.0012)) for (u, v) in IKI]
        nI = len(IKO)
        for A_, B_ in ((ro, rt), (rt, ri)):
            for k in range(nI): bm.faces.new([A_[k], A_[(k + 1) % nI], B_[(k + 1) % nI], B_[k]])
        f = bm.faces.new(ri); f.material_index = 1
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        ik = obj_from_bm(bm, 'hlintake', role_mat('engine'), 'body', 35); ik.data.materials.append(role_mat('bore'))
        bm = bmesh.new()
        for vs in (-0.036, -0.049, -0.062):
            uw = 0.082 - (0.082 - 0.050) * (-0.016 - vs) / 0.058 - 0.004
            P8 = [bm.verts.new(hlg(su * uw, vs + sv * 0.0028, hl_w(su * uw, vs) + 0.0013 + sw)) for (su, sv, sw) in
                  ((-1, -1, 0), (1, -1, 0), (1, 1, 0.0035), (-1, 1, 0.0035), (-1, -1, 0.004), (1, -1, 0.004), (1, 1, 0.0045), (-1, 1, 0.0045))]
            for q in ((0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)): bm.faces.new([P8[i] for i in q])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        obj_from_bm(bm, 'hlslats', role_mat('dark'), 'body', 35)
        for o in scene.objects:
            if o.name.startswith(OBJPRE + 'hl'): o['asm'] = 'body'
        res['hl'] = dict(tris=sum(tris_of(o) for o in scene.objects if o.name.startswith(OBJPRE + 'hl')))
    # ---- the side scoops beside the headlight (1b, 1c): an own plain panel over each, straight-edged, its top parallel to the beak's line
    S_TOP = [(0.455, 0.962), (0.58, 0.933), (0.70, 0.905)]
    S_FRT = [(0.70, 0.905), (0.712, 0.868), (0.716, 0.832)]
    S_BOT = [(0.448, 0.832), (0.58, 0.828), (0.716, 0.832)]
    S_RER = [(0.455, 0.962), (0.449, 0.90), (0.448, 0.832)]
    def in_scoop(sg): return lambda x, y, z: 0.38 < x < 0.80 and 0.74 < y < 1.06 and z * sg > 0.08
    for sg in ((-1, 1) if BEAK in ('cap', 'snout') else ()):
        KS = tree([(O['cowl'], in_scoop(sg)), (O['tanktop'], in_scoop(sg))])
        sc_, _, _ = overlay('scoop%d' % sg, (S_TOP, S_FRT, S_BOT, S_RER), SIDEF[sg], KS, (13, 8), role_mat('cowl'), [O['cowl'], O['body'], O['tanktop']])
        sc_['asm'] = 'body'
    res['reshape'] = dict(beak=BEAK, tip=XT if BEAK == 'cap' else 1.002)
    res['tris'] = {o.name: tris_of(o) for o in sorted(scene.objects, key=lambda o: o.name) if o.type == 'MESH'}
    res['tris_total'] = sum(res['tris'].values())

# ================================================================== stage 2a: an own slip-on silencer (Benedikt 2026-12-01: an SC Project
# CR-T style can, as on his photos of a GS - no maker's lettering): a satin titanium can of a rounded hexagonal section, 47 cm long, a short
# carbon end cap with two round outlets side by side, a thin carbon clamp band near the front, a short link pipe from the stock mid-pipe's end
# (which stays) into the can's inlet cone, and a flat hanger strap up to the frame where the stock hanger was. Where the stock can sat: right
# side, rising to the rear (SLIP_ANG degrees), its inner face 2 cm outside the rear tyre at any travel
if 'base' in STAGES and BODY and SLIPON:
    def nrm(v): v = np.asarray(v, float); return v / np.linalg.norm(v)
    PIPE_END, PIPE_DIR, PIPE_R = np.array((-0.446, 0.425, 0.134)), nrm((-0.881, 0.416, 0.223)), 0.029     # the mid-pipe's end (measured on the source)
    SA = math.radians(globals().get('SLIP_ANG', 34.5)); SL = globals().get('SLIP_LEN', 0.47)
    CD = np.array((-math.cos(SA), math.sin(SA), 0.0)); CY = np.array((math.sin(SA), math.cos(SA), 0.0)); CZ = np.array((0.0, 0.0, 1.0))   # along, up, out
    C0 = np.array(globals().get('SLIP_AT', (-0.505, 0.475, 0.160)))  # the can body's front centre
    HW, HH, HR = 0.050, 0.060, 0.018                                 # half width (out), half height, corner rounding of the section
    def section(sc=1.0):
        """the rounded hexagon (flat top and bottom) as (out, up) offsets: 6 corners, each rounded through 3 points"""
        Q = [(HW, 0.0), (0.62 * HW, HH), (-0.62 * HW, HH), (-HW, 0.0), (-0.62 * HW, -HH), (0.62 * HW, -HH)]
        out = []
        for i, q in enumerate(Q):
            a, b = np.array(Q[i - 1]), np.array(Q[(i + 1) % 6]); q = np.array(q)
            pa = q + (a - q) / np.linalg.norm(a - q) * HR; pb = q + (b - q) / np.linalg.norm(b - q) * HR
            for t in (0.0, 0.5, 1.0): out.append(tuple(sc * ((1 - t) ** 2 * pa + 2 * (1 - t) * t * q + t * t * pb)))
        # stage 3: every step round it in SUB (fine lengthwise brushing streaks and a fine carbon weave are painted per point / per face)
        SUB = globals().get('SLIP_SUB', 4); n_ = len(out)
        return [tuple(np.array(out[i]) + (np.array(out[(i + 1) % n_]) - np.array(out[i])) * (j / SUB)) for i in range(n_) for j in range(SUB)]
    SEC = section()
    def gpt(t, o, u, sc=1.0): return C0 + CD * t + CZ * o * sc + CY * u * sc
    def rings_obj(name, stations, m_of, close0=False, close1=False):
        """a closed shell through rings of the section: stations = (t along the can, scale, centre offset (out, up)); m_of(i): material slot of band i"""
        bm = bmesh.new(); R_ = []
        for (t, sc, (oo, uu)) in stations:
            R_.append([bm.verts.new(V(*(C0 + CD * t + CZ * (o * sc + oo) + CY * (u * sc + uu)))) for (o, u) in SEC])
        n_ = len(SEC)
        for i in range(len(R_) - 1):
            for k in range(n_):
                f = bm.faces.new([R_[i][k], R_[i][(k + 1) % n_], R_[i + 1][(k + 1) % n_], R_[i + 1][k]]); f.material_index = m_of(i)
        if close0: f = bm.faces.new(list(reversed(R_[0]))); f.material_index = m_of(0)
        if close1: f = bm.faces.new(R_[-1]); f.material_index = m_of(len(R_) - 2)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); return bm
    mTi, mCb, mBore = role_mat('ti'), role_mat('carbon'), role_mat('bore')
    # the can: an inlet cone from the link pipe's size, the body, the end cap (carbon) rolling in to a flat back
    CAPT = SL - 0.07                                                 # the carbon end cap: 7 cm, tapering to a flat back that carries the outlets
    st_ = [(-0.045, 0.52, (0, 0)), (-0.016, 0.90, (0, 0)), (0.0, 1.0, (0, 0)), (CAPT, 1.0, (0, 0)), (CAPT + 0.004, 1.015, (0, 0)), (CAPT + 0.02, 1.0, (0, 0))]
    st_ += [(CAPT + 0.02 + k * 0.005, 1.0 - 0.045 * k / 6, (0, 0)) for k in range(1, 6)]       # (stage 3: rings every 5 mm along the cap: its weave)
    st_ += [(SL - 0.02, 0.955, (0, 0)), (SL - 0.005, 0.915, (0, 0)), (SL, 0.90, (0, 0))]
    bm = rings_obj('slipcan', st_, lambda i: 1 if i >= 3 else 0, close0=False, close1=False)
    can = obj_from_bm(bm, 'slipcan', mTi, 'body', 40); can.data.materials.append(mCb)
    # the clamp band near the front
    bm = rings_obj('slipclamp', [(0.050, 1.0, (0, 0)), (0.052, 1.045, (0, 0)), (0.066, 1.045, (0, 0)), (0.068, 1.0, (0, 0))], lambda i: 0)
    obj_from_bm(bm, 'slipclamp', mCb, 'body', 40)
    # two big round outlets one above the other in the back (Benedikt: "übereinander ... viel größer"), filling most of the cap's face, and
    # real holes (his next round: "keine dunklen Scheiben"; as the TEMPESTA's open bores): the cap's back is a carbon plate with two round
    # cut-outs; through each a titanium tube, standing 1.6 cm proud, a 4 mm wall rolled over at the mouth; inside it a dark recess 2.4 cm deep
    # with a step in to the inner pipe, set 6.5 mm back from the mouth with a lip of its own, whose bore runs 8 cm into the can and closes there.
    # The insides face inwards and darken towards the back: heat-tinted titanium at the mouths, dark metal, then soot (and the baked AO)
    OR_, OW_, OY_ = 0.0225, 0.004, 0.0255                            # outer radius, wall, centre above / below the can's axis
    RI_ = 0.014                                                        # the inner pipe's radius
    sec9 = [(o * 0.90, u * 0.90) for (o, u) in SEC]                   # the cap's last ring, as its back plate's outline
    holes_ = [[(OR_ * math.cos(2 * math.pi * k / 24), so * OY_ + OR_ * math.sin(2 * math.pi * k / 24)) for k in range(24)] for so in (-1, 1)]
    cutplate('slipback', sec9, holes_, 0.003, mCb, 'body', origin=tuple(C0 + CD * SL), ex=(0.0, 0.0, 1.0), ey=tuple(CY), off=-0.0015)
    mHeat, mDark = role_mat('tiheat'), role_mat('boremid')
    for so in (-1, 1):
        oc = C0 + CD * SL + CY * (so * OY_); n_ = 24; bm = bmesh.new()
        def oring(t, r): return [bm.verts.new(V(*(oc + CD * t + (CZ * math.cos(2 * math.pi * k / n_) + CY * math.sin(2 * math.pi * k / n_)) * r))) for k in range(n_)]
        IW = OR_ - OW_
        # (t from the cap's face, radius, the material of the band from this ring to the next: 0 titanium, 1 heat-tinted, 2 dark metal, 3 soot)
        prof = [(-0.006, OR_, 0), (0.013, OR_, 0), (0.0158, OR_ - 0.0012, 0), (0.0165, OR_ - OW_ / 2, 0), (0.0158, IW + 0.0012, 1), (0.013, IW, 1),
                (0.002, IW, 2), (-0.008, IW, 2), (-0.008, RI_ + 0.0015, 1), (0.0085, RI_ + 0.0015, 1), (0.0095, RI_ + 0.0006, 1), (0.0095, RI_ - 0.0006, 1),
                (0.0085, RI_ - 0.0012, 2), (-0.015, RI_ - 0.0012, 3), (-0.040, RI_ - 0.0015, 3), (-0.071, RI_ - 0.0018, 3)]
        R_ = [oring(t, r) for (t, r, m_) in prof]
        for i in range(len(R_) - 1):
            for k in range(n_):
                f = bm.faces.new([R_[i][k], R_[i][(k + 1) % n_], R_[i + 1][(k + 1) % n_], R_[i + 1][k]]); f.material_index = prof[i][2]
        cb = bm.verts.new(V(*(oc + CD * -0.072)))
        for k in range(n_): f = bm.faces.new([R_[-1][k], R_[-1][(k + 1) % n_], cb]); f.material_index = 3
        # one sheet from the outer wall over the lip into the bore: its faces agree in turn, the outer wall faces out (so the bore faces in)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.faces.ensure_lookup_table(); A0, D0 = V(*oc), V(*CD).normalized(); f0 = bm.faces[0]; rel = f0.calc_center_median() - A0; rad = rel - D0 * rel.dot(D0)
        if rad.dot(f0.normal) < 0:
            for f in bm.faces: f.normal_flip()
        ot_ = obj_from_bm(bm, 'slipout%d' % (so + 1), mTi, 'body', 50)
        for m_ in (mHeat, mDark, mBore): ot_.data.materials.append(m_)
    # the link pipe: from inside the mid-pipe's end (a sleeve over it) along its line, bending into the inlet cone
    a_, b_ = PIPE_END - PIPE_DIR * 0.012, C0 + CD * (-0.040)
    L_ = float(np.linalg.norm(b_ - a_)); pts = []
    for t in np.linspace(0, 1, 7):
        c1, c2 = a_ + PIPE_DIR * L_ * 0.45, b_ - CD * L_ * 0.45
        pts.append(tuple((1 - t) ** 3 * a_ + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t * t * c2 + t ** 3 * b_))
    tube('sliplink', pts, PIPE_R + 0.002, mTi, 'body', seg=14, closed_ends=False)
    # the hanger: a flat dark strap from the can's top (a quarter along) up to the frame lug where the stock hanger was, a rubber block under it
    top_ = gpt(0.10, 0.0, HH) + CY * 0.002; lug_ = np.array((-0.402, 0.622, 0.136)); ax_ = nrm(lug_ - top_); wv_ = CZ * 0.012; th_ = nrm(np.cross(ax_, CZ)) * 0.0025
    bm = bmesh.new(); P8 = [bm.verts.new(V(*(p + s1 * wv_ + s2 * th_))) for p in (top_ - ax_ * 0.01, lug_ + ax_ * 0.012) for (s1, s2) in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for q in ((0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)): bm.faces.new([P8[i] for i in q])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); obj_from_bm(bm, 'sliphanger', role_mat('dark'), 'body', 30)
    # ---- stage 3 (Benedikt 2026-12-02: "Kannst du beim Auspuff noch ein Logo und etwas Textur hinzufügen?"). Textures as colour per point / face
    # (the bike's pipeline has vertex colours and no textures; set_tint): the titanium brushed lengthwise - streaks round the can, one value per
    # point of its section, the same all along it; a light heat tint, blue-violet on the link pipe from the mid-pipe, straw where it meets the can
    # and on the can's front up to the clamp; the carbon a fine 2/2 twill (5 mm tows: two tones of near-black, checked diagonally per face)
    rng_ = np.random.default_rng(1250); STRK = 1.0 + 0.075 * (rng_.random(len(SEC)) * 2 - 1) + 0.035 * np.sin(np.arange(len(SEC)) * 2.3)
    ANG = np.array([math.atan2(u / HH, o / HW) for (o, u) in SEC])
    def l3(h): return np.array(lin(h))
    TI = l3(LIV['ti'][2]); STRAW = l3('c9aa72') / TI; BLUE = l3('6d6a9c') / TI      # (the heat colours as multipliers of the titanium)
    def heat(t):          # along the can [m from its body's front]: straw from the inlet cone to just past the clamp
        w_ = 0.55 * (1 - min(1, max(0, (t - 0.02) / 0.09))); return 1 + (STRAW - 1) * w_
    def brushed(p):       # the streak of the nearest section point round the can
        q = p - C0; a_ = math.atan2(float(q @ CY) / HH, float(q @ CZ) / HW); return STRK[int(np.argmin(np.abs((ANG - a_ + math.pi) % (2 * math.pi) - math.pi)))]
    CB_LO, CB_HI = 0.85, 1.65
    def weave(fc, fn_):   # 2/2 twill: on the cap's sides by (along, round), on its back plate by (out, up)
        q = fc - C0
        if abs(float(fn_ @ CD)) > 0.7: i_, j_ = math.floor(float(q @ CZ) / 0.005), math.floor(float(q @ CY) / 0.005)
        else: i_, j_ = math.floor(float(q @ CD) / 0.005), math.floor(math.atan2(float(q @ CY) / HH, float(q @ CZ) / HW) * 0.062 / 0.005)
        return CB_HI if (i_ + j_) % 4 < 2 else CB_LO
    def can_tint(fc, fn_, p):
        if float((fc - C0) @ CD) > CAPT + 0.001: return (weave(fc, fn_),) * 3            # the carbon cap
        return tuple(brushed(p) * heat(float((p - C0) @ CD)))
    set_tint(can, can_tint)
    set_tint(scene.objects[OBJPRE + 'slipclamp'], lambda fc, fn_, p: (weave(fc, fn_),) * 3)
    set_tint(scene.objects[OBJPRE + 'slipback'], lambda fc, fn_, p: (weave(fc, fn_),) * 3)
    LA_, LB_ = a_, b_                                                   # the link pipe: blue-violet from the mid-pipe, straw into the can
    def link_tint(fc, fn_, p):
        u_ = min(1.0, max(0.0, float((p - LA_) @ (LB_ - LA_)) / float((LB_ - LA_) @ (LB_ - LA_))))
        c_ = BLUE + (STRAW - BLUE) * min(1.0, u_ * 1.6); w_ = 0.75 - 0.25 * u_; return tuple((1 + (c_ - 1) * w_) * (1 + 0.04 * math.sin(u_ * 40)))
    set_tint(scene.objects[OBJPRE + 'sliplink'], link_tint)
    for so in (-1, 1): set_tint(scene.objects[OBJPRE + 'slipout%d' % (so + 1)], lambda fc, fn_, p: (1.0, 1.0, 1.0))
    # ---- the logo: our own (no maker's): APEX in a bold sans, TITANIO small under it, near black on a polished titanium badge plate with a rivet at
    # each end, 16 x 4.4 cm, on the can's upper outer face (the side the chase camera and the garage look at), reading from the back to the front.
    # Every point is dropped onto the can along the face's normal, the plate 1.2 mm proud with a rim down to the can, the letters on it
    from mathutils.geometry import delaunay_2d_cdt
    FA_, FB_ = np.array((HW, 0.0)), np.array((0.62 * HW, HH)); FL_ = float(np.linalg.norm(FB_ - FA_)); EW_ = (FB_ - FA_) / FL_; FN_ = np.array((EW_[1], -EW_[0]))
    N3 = CZ * FN_[0] + CY * FN_[1]; LT0, LW0 = globals().get('LOGO_AT', 0.225), FL_ / 2      # the plate's centre: along the can, across the face
    def drop(u, w, lift):
        """(u: along the reading direction, from the front of the bike's view - towards the bike's front; w: up the face) -> a point on the can"""
        sec_ = FA_ + EW_ * (LW0 + w); P_ = C0 + CD * (LT0 - u) + CZ * sec_[0] + CY * sec_[1] + N3 * 0.04
        ok, loc, nrm_, idx = can.ray_cast(V(*P_), -V(*N3)); assert ok, ('logo', u, w)
        return loc + V(*N3) * lift
    PU, PW, PR = 0.080, 0.022, 0.007
    def rrect(hu, hw, r, n=6):
        out = []
        for cu, cw, a0 in ((hu - r, hw - r, 0), (-(hu - r), hw - r, 90), (-(hu - r), -(hw - r), 180), (hu - r, -(hw - r), 270)):
            for k in range(n + 1): a = math.radians(a0 + 90 * k / n); out.append((cu + r * math.cos(a), cw + r * math.sin(a)))
        return out
    OL = rrect(PU, PW, PR); inner = [(u, w) for u in np.arange(-PU + 0.004, PU - 0.002, 0.005) for w in np.arange(-PW + 0.004, PW - 0.002, 0.005) if inpoly((u, w), rrect(PU - 0.002, PW - 0.002, PR))]
    vin = [Vector(q) for q in OL + inner]; ein = [(i, (i + 1) % len(OL)) for i in range(len(OL))]
    vc_, ed_, fc_, ov_, oe_, of_ = delaunay_2d_cdt(vin, ein, [], 0, 1e-7)
    bm = bmesh.new(); top_ = [bm.verts.new(drop(v.x, v.y, 0.0012)) for v in vc_]
    for f in fc_:
        c_ = (sum(vc_[i].x for i in f) / len(f), sum(vc_[i].y for i in f) / len(f))
        if inpoly(c_, OL): bm.faces.new([top_[i] for i in f])
    base_ = [bm.verts.new(drop(u, w, -0.0004)) for (u, w) in OL]; ix_ = [min(range(len(vc_)), key=lambda i: (vc_[i].x - u) ** 2 + (vc_[i].y - w) ** 2) for (u, w) in OL]
    for k in range(len(OL)): bm.faces.new([top_[ix_[k]], base_[k], base_[(k + 1) % len(OL)], top_[ix_[(k + 1) % len(OL)]]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.normal_update()
    if sum((f.normal.dot(V(*N3)) for f in bm.faces if len(f.verts) == 3)) < 0:
        for f in bm.faces: f.normal_flip()
    obj_from_bm(bm, 'slipbadge', role_mat('badge'), 'body', 30)
    def word(name, text, h, wc, track, lift=0.0021, bold=0.02):
        cu = bpy.data.curves.new(OBJPRE + 'txt', 'FONT'); cu.body = text; cu.size = 1.0; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.resolution_u = 3; cu.offset = bold; cu.space_character = track
        ob = bpy.data.objects.new(OBJPRE + 'txt', cu); scene.collection.objects.link(ob)
        me_ = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob); bpy.data.curves.remove(cu)
        bm = bmesh.new(); bm.from_mesh(me_); bpy.data.meshes.remove(me_); k_ = h / 0.72
        for v in bm.verts: v.co = drop(v.co.x * k_, wc + v.co.y * k_, lift)
        bm.normal_update()
        for f in bm.faces:
            if f.normal.dot(V(*N3)) < 0: f.normal_flip()
        res.setdefault('logo', {})[name] = round(max(v.co.x for v in bm.verts) - min(v.co.x for v in bm.verts), 3)
        return obj_from_bm(bm, name, role_mat('logo'), 'body', 80)
    word('sliplogo', 'APEX', 0.020, 0.0045, 1.35, bold=0.055)
    word('sliplogo2', 'TITANIO', 0.0062, -0.0125, 2.0, bold=0.045)
    for su in (-1, 1):                                                  # the two rivets: low domes, r 2.8 mm
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=6, radius=0.0028); n_ = V(*N3).normalized()
        P_ = drop(su * (PU - 0.0085), 0.0, 0.0012)
        for v in bm.verts: d_ = v.co.dot(n_); v.co = P_ + (v.co - n_ * d_) + n_ * (d_ * 0.45)
        obj_from_bm(bm, 'sliprivet%d' % (su + 1), role_mat('mirror'), 'body', 60)
    for o in scene.objects:
        if o.name.startswith(OBJPRE + 'slip'): o['asm'] = 'body'
    res['slipon'] = dict(tris=sum(tris_of(o) for o in scene.objects if o.name.startswith(OBJPRE + 'slip')), end=[round(float(c), 3) for c in C0 + CD * SL])

# ================================================================== stage 3: a see-through screen (Benedikt 2026-12-02: "sonst sieht man ja nix"). The
# model's screen is a sheet with two skins (front and back, about 3 mm apart), and in the game each is drawn from both sides: four layers of
# tinted plastic read as an opaque grey-white panel. The back skin goes; the front one keeps the screen's paint (S_: a light smoked clear in the
# game, models.js MD.clear 'smoke'), and a 1.2 cm band round its edge (inset in the sheet) gets the darker, more opaque rim (T_)
if 'base' in STAGES and BODY and globals().get('CLEARSCREEN', True):
    o = scene.objects[OBJPRE + 'body']; me = o.data
    si = [i for i, m in enumerate(me.materials) if m and m.name.startswith('S_')]
    if si:
        si = si[0]; bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
        fs = {f for f in bm.faces if f.material_index == si}; seen = set(); skins = []
        for f in fs:
            if f in seen: continue
            st, comp = [f], []; seen.add(f)
            while st:
                g = st.pop(); comp.append(g)
                for e in g.edges:
                    for h in e.link_faces:
                        if h in fs and h not in seen: seen.add(h); st.append(h)
            skins.append(comp)
        def facing(comp): return sum(((f.normal * f.calc_area()).x for f in comp))      # (Blender x = the game's x: the front skin faces forward)
        back = [f for comp in skins if facing(comp) < 0 for f in comp]; front = [f for comp in skins if facing(comp) >= 0 for f in comp]
        bmesh.ops.delete(bm, geom=back, context='FACES')
        me.materials.append(role_mat('screenrim')); ri = len(me.materials) - 1
        rim = bmesh.ops.inset_region(bm, faces=front, thickness=globals().get('SCREEN_RIM', 0.012), depth=0.0, use_even_offset=True, use_boundary=True)['faces']
        for f in rim: f.material_index = ri
        bm.to_mesh(me); bm.free()
        res['screen'] = dict(skins=len(skins), back_off=len(back), front=len(front), rim=len(rim))

# ================================================================== body: the restyle (done inside 'base', which splits the model by it)
# With 'body' in STAGES the base build above takes the badges off (BADGES), splits the named panels out (PANELS: terra_p_<name>) and paints
# every piece by its ROLE in the livery (LIV, LIVERY); without it the parts come out in one grey with the badges still on.
if BODY:
    res['body'] = dict(livery=LIVERY, panels=[p[0] for p in PANELS], badges=len(BADGES))

# ------------------------------------------------------------------ rig: what the game's rig has to know (js/models.js SPRUNG.terra), measured
# on the finished model into blender/renders/terra_export.json (copied into SPRUNG.terra by hand, like the other bikes)
#   steering: the Telelever's upper fork tubes run on the steering axis (their line passes through the top yoke's middle): their axis is the
#     game's steering axis and the line the sliders (terra_fork) slide along - a plain telescopic fork in the game, as decided for stage 2
#   tele: the A-arm (terra_tele, an assembly of its own) turns about its pivot on the engine [x, y] and follows the ball joint on the sliders'
#     bridge [x, y] (models.js turns it every frame, so it neither clips nor comes loose at full travel)
#   PIV: the Paralever's pivot (the round covers both sides of it); S0 / S1: the shock's eyes (frame / swingarm: it acts on the arm directly, link 0)
#   chain: none - shaft drive (models.js draws no chain without one); hose: none (the model's lines stay where they are)
#   exits: the slip-on's two outlets; heat: the discs' friction rings and the glow in both outlets; bar / grip: the right grip's middle and
#   its tube's way; dash: the TFT's glass; fit: the rider on the seat (hips 4.5 cm over its top), boots on the pegs
if 'rig' in STAGES or EXPORT:
    F, A = tuple(res['base']['F']), tuple(res['base']['A'])          # (the axles: A and F are reused as scratch names above)
if 'rig' in STAGES:
    import json
    def mverts(o, keys=None):
        """game-space points of an object (or of its pieces keys = [(src, isl)])"""
        me = o.data; co = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); g = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)
        if keys is None: return g
        nf = len(me.polygons); isl = np.zeros(nf, np.int32); me.attributes['isl'].data.foreach_get('value', isl); src = np.zeros(nf, np.int32); me.attributes['src'].data.foreach_get('value', src)
        sel = np.where(np.isin(src * 100000 + isl, [s * 100000 + i for s, i in keys]))[0]; vi = set()
        for f in sel: vi.update(me.polygons[int(f)].vertices)
        return g[sorted(vi)]
    def grip_fit(o, lt):
        """the grip behind the lever's outer end lt: the middle of the rubber tube (dark faces) and its axis outwards"""
        me = o.data; P = []
        for f in me.polygons:
            if me.materials[f.material_index].name[2:] != 'terradark': continue
            for i in f.vertices:
                c = me.vertices[i].co; g = np.array((c.x, c.z, -c.y))
                if lt[0] - 0.11 < g[0] < lt[0] and abs(g[1] - lt[1]) < 0.035 and lt[2] - 0.093 < g[2] < lt[2] + 0.047: P.append(g)
        P = np.unique(np.round(np.array(P), 5), axis=0)
        for _ in range(4):      # (drop what lies off the tube: the switch housing, the hand guard's foot)
            c = P.mean(0); ax = np.linalg.svd(P - c)[2][0]; t = (P - c) @ ax; P = P[np.linalg.norm((P - c) - np.outer(t, ax), axis=1) < 0.026]
        c = P.mean(0); ax = np.linalg.svd(P - c)[2][0]; ax = ax if ax[2] > 0 else -ax; t = (P - c) @ ax
        q = (P - c) - np.outer(t, ax); mid = (q.min(0) + q.max(0)) / 2; mid -= ax * (mid @ ax)
        return c + mid + ax * (t.min() + t.max()) / 2, ax
    def pca(P, up=1):
        c = P.mean(0); u_, sv, vt = np.linalg.svd(P - c); d = vt[0]; return c, (d if d[up] > 0 else -d), vt
    r4 = lambda v: [round(float(x), 4) for x in v]
    OB = {o.name[len(OBJPRE):]: o for o in scene.objects if o.type == 'MESH' and o.name.startswith(OBJPRE)}
    # steering axis: the two upper fork tubes (terra_front pieces 0:3652 and its twin), their middle line
    tubes = [pca(mverts(OB['front'], [k])) for k in ((0, 3652), (0, 3654))]
    d_ = (tubes[0][1] + tubes[1][1]) / 2; d_ /= np.linalg.norm(d_); c_ = (tubes[0][0] + tubes[1][0]) / 2
    rake = math.degrees(math.atan2(-d_[0], d_[1])); kh = (1.10 - c_[1]) / d_[1]; head = c_ + d_ * kh             # a point on it at the top yoke's height
    off = float((F[0] - c_[0]) * d_[1] - (F[1] - c_[1]) * d_[0])                                         # the front axle's distance from that line (the fork's offset)
    # the A-arm: its rear end (pivot on the engine) and front end (ball joint on the sliders' bridge), each the middle of its last 3 cm
    T_ = mverts(OB['tele']); tp = T_[T_[:, 0] < T_[:, 0].min() + 0.03].mean(0); tb = T_[T_[:, 0] > T_[:, 0].max() - 0.03].mean(0)
    # the swingarm pivot: the round aluminium covers either side of it (body pieces 12:278 / 12:279)
    pv = np.concatenate([mverts(OB['body'], [(12, 278)]), mverts(OB['body'], [(12, 279)])]); PIV_ = (pv.min(0) + pv.max(0)) / 2
    # the shock: its axis (body and spring together); the eyes 12 mm inside its ends
    SH = np.concatenate([mverts(OB['shock']), mverts(OB['spring'])]); sc_, sd_, _ = pca(SH); st_ = (SH - sc_) @ sd_
    S0_ = sc_ + sd_ * (st_.max() - 0.012); S1_ = sc_ + sd_ * (st_.min() + 0.012)
    # the right grip: the rubber on the bar's end, a tube fitted to the dark faces just behind the brake lever (front piece 12:489 is the
    # LEVER, not the bar: measured on it, the hands held the lever 5.6 cm ahead of the grip and reached through bar and hand guard - 02.12.)
    LV = mverts(OB['front'], [(12, 489)]); lt = LV[LV[:, 2] > LV[:, 2].max() - 0.075].mean(0)      # (the lever's outer end)
    go, bd_ = grip_fit(OB['front'], lt)
    # the dash: the TFT's glass (body piece 18:0): its middle, how far it leans back from upright, its width
    DS = mverts(OB['body'], [(18, 0)]); dc_, _, dv_ = pca(DS); dn_ = dv_[2] if dv_[2][1] > 0 else -dv_[2]; dn_ = np.array((-abs(dn_[0]), dn_[1], 0.0)); dlean = math.degrees(math.atan2(dn_[1], -dn_[0]))
    dW = float(DS[:, 2].max() - DS[:, 2].min())
    # the footpegs (body 12:264 / 265 / 267, the right one) and the seat's top where the rider sits
    PG = mverts(OB['body'], [(12, 264), (12, 265), (12, 267)]); peg = (PG.min(0) + PG.max(0)) / 2
    SE = np.concatenate([mverts(OB['p_seat']), mverts(OB['p_seattop'])]); stop = float(SE[np.abs(SE[:, 0] + 0.27) < 0.03][:, 1].max())
    # the tyres' cross-sections (half axes: the sidewall's height / 2 over the bead, the half width) and the discs' friction rings
    tyF, tyR = res.get('tyreF') or {}, res.get('tyreR') or {}
    tyre = dict(ar=round((RR - tyR.get('bead', RR - 0.1)) / 2, 4), br=tyR.get('W', 0.085), af=round((RF - tyF.get('bead', RF - 0.08)) / 2, 4), bf=tyF.get('W', 0.06))
    # the slip-on's two outlets (stage 2a): the mouths, the way they point, the bore
    exits = [[r4(C0 + CD * (SL + 0.0095) + CY * (so * 0.0255)), r4(CD), 0.0134] for so in (1, -1)] if SLIPON else []      # (the inner pipes' mouths)
    hip = (-0.27, stop + 0.045)
    SP = dict(wb=round(WB, 4), Rr=round(RR, 4), Rf=round(RF, 4), rake=round(rake, 2), head=r4(head[:2]), PIV=r4(PIV_[:2]), S0=r4(S0_[:2]), S1=r4(S1_[:2]), SPR=r4(PIV_[:2]),
              chain=None, hose=None, tele=[r4(tp[:2]), r4(tb[:2])], travel=1.5, forkMax=0.10, link=0, tyre=tyre, clear='smoke',
              ex=exits[0] if exits else None, exits=exits,
              heat=dict(f=[0.112, 0.1474, 0.0629], r=[0.085, 0.1171, -0.0627], glow=[[r4(np.array(e[0]) - CD * 0.045), e[1], 0.012] for e in exits]),
              bar=r4(go), grip=r4(list(go) + list(bd_)), lever=[0.065, 0.006], dash=[round(float(dc_[0] + dn_[0] * 0.004), 4), round(float(dc_[1] + dn_[1] * 0.004), 4), round(dlean, 1), round(dW / 0.17 * 0.9, 3)],
              povMove=[0.18, 0.06, 0.08], steerMax=0.4, gripFollow=True,
              fit=dict(hip=r4(hip), sh=r4((hip[0] + 0.19, hip[1] + 0.49, hip[0] + 0.33, hip[1] + 0.41)), foot=r4((peg[0], peg[1] + 0.07)) + [0.215], leanVis=0.84,
                       pov=r4((hip[0], hip[1] + 0.69)) + [0.36], chest=[0.125, 0.55, 0.42]),
              _measured=dict(axle_off=round(off, 4), seat_top=round(stop, 4), peg=r4(peg), tubes=[r4(t[0]) for t in tubes], dash_w=round(dW, 4), F=r4(F), A=r4(A)))
    res['sprung'] = SP
    open(OUT + 'renders/terra_export.json', 'w').write(json.dumps(SP, indent=1))

# ------------------------------------------------------------------ bake AO into vertex colours and export the game's assemblies (blender/bike_terra_<asm>.glb)
# body: terra_body, the panels (terra_p_*, not the fender), the headlight unit (terra_hl*), the slip-on (terra_slip*); fork: the sliders and the
# fender; wheelF / wheelR moved onto their axles; front, swing, tele, spring as they are; the shock split across its axis into shockU (the body,
# on the frame eye) and shockL (the shaft's end, on the swingarm eye). Then: pack_bikes.py terra (private pack tools)
if EXPORT:
    import json
    open(OUT + 'renders/terra_export_started.json', 'w').write(json.dumps({'stages': STAGES}))      # (the glbs are newer than this file when done)
    OB = {o.name[len(OBJPRE):]: o for o in scene.objects if o.type == 'MESH' and o.name.startswith(OBJPRE) and not o.name.startswith(OBJPRE + 'st_')}
    parts = {}
    for k, o in OB.items():
        asm = 'fork' if k == 'p_fender' else o.get('asm', 'body')
        if asm == 'shock': continue
        parts.setdefault(asm, []).append(o)
    # the shock: split at 45 % of its length from the bottom eye
    SHO = OB['shock']; Pz = np.zeros(len(SHO.data.vertices) * 3); SHO.data.vertices.foreach_get('co', Pz); Pz = Pz.reshape(-1, 3)
    Gs = np.stack([Pz[:, 0], Pz[:, 2], -Pz[:, 1]], 1); c__ = Gs.mean(0); _, _, vt__ = np.linalg.svd(Gs - c__); ax__ = vt__[0] if vt__[0][1] > 0 else -vt__[0]
    tt__ = (Gs - c__) @ ax__; cutT = tt__.min() + 0.45 * (tt__.max() - tt__.min())
    for nm_, keep in (('shockU', lambda t: t >= cutT), ('shockL', lambda t: t < cutT)):
        bm = bmesh.new(); bm.from_mesh(SHO.data)
        dead = [f for f in bm.faces if not keep(float((np.array((lambda c: (c.x, c.z, -c.y))(f.calc_center_median())) - c__) @ ax__))]
        bmesh.ops.delete(bm, geom=dead, context='FACES'); me_ = bpy.data.meshes.new(OBJPRE + 'x_' + nm_); bm.to_mesh(me_); bm.free()
        for m_ in SHO.data.materials: me_.materials.append(m_)
        o_ = bpy.data.objects.new(OBJPRE + 'x_' + nm_, me_); scene.collection.objects.link(o_); parts[nm_] = [o_]
    SHO.hide_render = True
    allobj = [o for L_ in parts.values() for o in L_]
    for o in allobj:
        me = o.data
        for a_ in list(me.color_attributes): me.color_attributes.remove(a_)
        ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER'); me.color_attributes.active_color = ca
    gme = bpy.data.meshes.new(OBJPRE + 'xground'); gme.from_pydata([(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], [], [(0, 1, 2, 3)])
    gnd = bpy.data.objects.new(OBJPRE + 'xground', gme); scene.collection.objects.link(gnd)
    scene.render.engine = 'CYCLES'
    try: scene.cycles.device = 'GPU'
    except Exception: pass
    scene.cycles.samples = globals().get('BAKE_SAMPLES', 48)
    if not scene.world: scene.world = bpy.data.worlds.get(OBJPRE + 'studio') or bpy.data.worlds.new(OBJPRE + 'studio')
    scene.world.light_settings.distance = 0.2
    win = bpy.context.window; was = win.scene if win else None
    try:
        if win: win.scene = scene                                            # (the bake works on the window's scene; put back below)
        vl = scene.view_layers[0]
        for o in scene.objects: o.select_set(False)
        for o in allobj: o.select_set(True)
        vl.objects.active = allobj[0]
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS', use_clear=True)
        for o in allobj:      # each face's material colour shaded by the AO (light and DRL: white), times its tint where it has one (set_tint)
            me = o.data; ca = me.color_attributes['Col']; tn = me.attributes.get('tint')
            if tn: tv = np.zeros(len(me.loops) * 3); tn.data.foreach_get('vector', tv); tv = tv.reshape(-1, 3)
            for poly in me.polygons:
                m = me.materials[poly.material_index]; base = (1, 1, 1) if m.name[:2] in ('L_', 'P_') or m.name == 'G_terradrl' else m['apex_col']
                for li in poly.loop_indices:
                    pc = ca.data[li]; a_ = 0.35 + 0.65 * pc.color[0]; t_ = tv[li] if tn else (1, 1, 1)
                    pc.color = (min(1.0, base[0] * a_ * t_[0]), min(1.0, base[1] * a_ * t_[1]), min(1.0, base[2] * a_ * t_[2]), 1)
        bpy.data.objects.remove(gnd)
        for asm, L_ in parts.items():
            shift = -V(F[0], F[1], 0) if asm == 'wheelF' else -V(A[0], A[1], 0) if asm == 'wheelR' else Vector((0, 0, 0))
            for o in L_: o.location = shift
            for o in scene.objects: o.select_set(False)
            for o in L_: o.select_set(True)
            vl.objects.active = L_[0]
            bpy.ops.export_scene.gltf(filepath=OUT + 'bike_terra_' + asm + '.glb', export_format='GLB', use_selection=True, use_active_scene=True, export_apply=True,
                                      export_vertex_color='ACTIVE', export_yup=True, export_normals=True, export_texcoords=False, export_materials='EXPORT')
            for o in L_: o.location = (0, 0, 0)
    finally:
        if win and was: win.scene = was
    res['exported'] = {asm: [o.name for o in L_] for asm, L_ in parts.items()}
    res['export_tris'] = {asm: sum(tris_of(o) for o in L_) for asm, L_ in parts.items()}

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
        if p_ in ('S', 'T'):              # the screen a light smoked clear, its rim darker (as the game draws them: models.js smoke / smokeRim)
            b_.inputs['Alpha'].default_value = 0.2 if p_ == 'S' else 0.6
            if p_ == 'S': b_.inputs['Base Color'].default_value = (0.42, 0.46, 0.5, 1)
            try: m_.surface_render_method = 'BLENDED'
            except Exception: pass
        if m_.name in ('X_terrati', 'G_terracarbon') and not m_.node_tree.nodes.get('tint'):      # the slip-on's tint (set_tint) on its colour
            nt = m_.node_tree; at_ = nt.nodes.new('ShaderNodeAttribute'); at_.name = 'tint'; at_.attribute_name = 'tint'; at_.attribute_type = 'GEOMETRY'
            mx_ = nt.nodes.new('ShaderNodeVectorMath'); mx_.operation = 'MULTIPLY'; mx_.inputs[0].default_value = b_.inputs['Base Color'].default_value[:3]
            nt.links.new(at_.outputs['Vector'], mx_.inputs[1]); nt.links.new(mx_.outputs['Vector'], b_.inputs['Base Color'])
        if m_.name == 'G_terradrl':      # the headlight's light strip (DRL) and LED bar lit for the render
            b_.inputs['Emission Color'].default_value = (*m_['apex_col'], 1); b_.inputs['Emission Strength'].default_value = 4.0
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
             'q1': ((3.6, 1.45, 3.4), (0.05, 0.62, 0.0), 55), 'q3': ((-3.7, 1.55, 3.2), (-0.05, 0.62, 0.0), 55), 'q3L': ((-3.7, 1.55, -3.2), (-0.05, 0.62, 0.0), 55),
             'front': ((6.0, 0.9, 0.0), (0.0, 0.7, 0.0), 85), 'rear': ((-6.0, 1.0, 0.0), (0.0, 0.7, 0.0), 85),
             'tank': ((0.32, 1.02, 1.05), (0.06, 0.9, 0.18), 50), 'tankL': ((0.32, 1.02, -1.05), (0.06, 0.9, -0.18), 50),
             'tail': ((-1.9, 1.05, -1.0), (-0.92, 0.82, 0.0), 45), 'tailR': ((-1.9, 1.05, 1.0), (-0.92, 0.82, 0.0), 45), 'tailU': ((-1.6, 0.35, -0.55), (-0.95, 0.85, 0.0), 45),
             'rearC': ((-3.0, 0.95, 0.0), (-0.95, 0.8, 0.0), 45), 'exhaust_logo': ((-0.62, 0.92, 1.15), (-0.69, 0.62, 0.19), 50), 'screen': ((1.9, 1.5, 0.9), (0.55, 1.2, 0.0), 45), 'exhaust': ((-1.34, 1.07, 0.30), (-0.905, 0.75, 0.16), 75), 'exhaustS': ((-1.45, 0.95, 0.62), (-0.89, 0.74, 0.16), 55), 'face': ((4.0, 1.0, 0.0), (0.70, 0.93, 0.0), 150),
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
            prevs = globals().get('CMP_PREV', ['prev', 'snout']); cols = [gs_]
            for prev in ([prevs] if isinstance(prevs, str) else prevs):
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
