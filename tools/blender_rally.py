"""APEX rally bike (working title RALLY 450): a Dakar-style rally bike for the Dakar map, built on the bought-in KTM 450 EXC model
(assets/offroad/ktm-450-exc (1)/source/KTM 450 EXC Final.blend) the way a factory rally bike is built on an enduro: its rolling chassis,
engine and exhaust are kept, the enduro plastics, tank, seat and headlight mask come off and the rally kit goes on - navigation tower
with lights and a tall screen, a big front tank with side panels, a tall flat seat, rear tank, skid plate. Our own colours, no badges.

  STAGES   'base' (the EXC: levelled, steering straightened, sorted into the game's moving assemblies, recoloured, stripped of what the kit
           replaces) -> 'kit' (tower, tanks, seat, skid plate, pad) -> 'controls' (lines, dash)
  SHOTS    preview views into blender/renders/<PREFIX>_<view>.png; DEBUG = True colours every piece by its assembly
  EXPORT   bake AO into vertex colours and export blender/bike_rally_<assembly>.glb
  ROOT     the Apex folder (pass it when working from a worktree)

The EXC file is one object per material, each a heap of loose pieces (3 100 in all). Every piece is sorted by where it sits: in the wheels,
on the fork below the clamps (slides with the wheel), on the steered front, on the swingarm, on the shock, or on the frame. The file has
the bike parked on its stand, leaning 3.5 degrees with the bars turned 23 degrees: it is set upright and the steering is turned straight
about the real steering axis (the fork tubes' axis, 22 mm behind them).
Game coordinates and material prefixes: see tools/blender_kit.py."""
import bpy, bmesh, math, collections, re
from mathutils import Vector, Matrix

ROOT = globals().get('ROOT', '/Users/benedikt/Desktop/Apex/')
OUT = globals().get('OUT', ROOT + 'blender/'); SRC = globals().get('SRC', ROOT + 'assets/offroad/ktm-450-exc (1)/source/KTM 450 EXC Final.blend')
STAGES = globals().get('STAGES', ['base']); SHOTS = globals().get('SHOTS', []); EXPORT = globals().get('EXPORT', False); PREFIX = globals().get('PREFIX', 'rl'); DEBUG = globals().get('DEBUG', False)
SCENE, OBJPRE = 'Rally', 'rl_'
KIT = globals().get('KIT', ROOT + 'tools/blender_kit.py')
exec(compile(open(KIT).read(), KIT, 'exec'), globals())
res = {}

# ------------------------------------------------------------------ our materials: the EXC's, renamed and recoloured (prefix = the game's shader)
LIV = globals().get('LIV', dict(plastic='1b4fc4', frame='1d1f23', rim='1b4fc4', seat='1a1b1e'))      # blue and black: our own colours, not the EXC's orange
MAP = {'Orange Plastics': ('G_rlplastic', LIV['plastic']), 'Orange Metal': ('G_rlframe', LIV['frame']), 'Black Seat': ('M_rlseat', LIV['seat']), 'Rims': ('G_rlrim', LIV['rim']),
       'Dull Aluminium': ('X_alu', 'b9bdc2'), 'Shiny Aluminium': ('X_rlshiny', 'd0d3d6'), 'Steel': ('X_steel', 'd6d8db'), 'Dark Metal': ('X_rldark', '2a2c31'), 'Shock Metal': ('X_rlshock', '8e9299'),
       'Dark Plastics': ('M_rldark', '1c1e22'), 'Black': ('M_rlblack', '141518'), 'Tyres': ('M_tyre', '1a1a1c'), 'Exhaust': ('X_rlpipe', 'b6b1a6'), 'Radiator': ('M_rlcore', '101113'),
       'Glass': ('G_rllens', 'e9f1f8'), 'Red Reflector': ('L_rltail', 'ff2a1e'), 'Fuel Tank': ('M_rltank', '2a2c31'), 'Chain': ('X_chain', '55585e')}
MATS2 = {k: mat(*v) for k, v in MAP.items()}
mat('M_tyre', '1a1a1c').diffuse_color = (0.006, 0.006, 0.007, 1)
DBG = {a: mat('M_dbg_' + a, c) for a, c in (('body', '9a9a9a'), ('front', 'e03030'), ('fork', 'f0a020'), ('wheelF', '30a030'), ('wheelR', '208080'), ('swing', '3060e0'), ('shockU', 'c030c0'), ('shockL', 'e080e0'), ('spring', 'ffe040'), ('drop', '202020'), ('shock', 'c030c0'))}

# ================================================================== STAGE 1: the EXC as a rolling chassis
if 'base' in STAGES:
    # ---- read the file: every object, as its evaluated mesh, in world space
    before = {k: set(getattr(bpy.data, k)) for k in ('objects', 'meshes', 'materials', 'images', 'node_groups', 'textures')}
    with bpy.data.libraries.load(SRC, link=False) as (src, dst): dst.objects = list(src.objects)
    tmp = bpy.data.collections.new('rl_tmp'); scene.collection.children.link(tmp)
    for o in dst.objects:
        if o is not None: tmp.objects.link(o)
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
    # ---- game space: forward = -Y of the file, up = Z, right = -X; the ground under the tyres, the origin mid wheelbase; then level the 3.5 degrees of lean
    T0 = Matrix.Rotation(math.radians(90), 4, 'Z')
    raw = []                                                                        # (material, [face vertex lists in Blender-game space])
    for o in [o for o in dst.objects if o and o.type == 'MESH']:
        me = o.evaluated_get(dg).to_mesh(); M = T0 @ o.matrix_world; mname = re.sub(r'\.\d+$', '', o.data.materials[0].name) if o.data.materials else 'Black'      # (.001 and the like, when the file was read before)
        vs = [M @ v.co for v in me.vertices]; fs = [tuple(p.vertices) for p in me.polygons]
        raw.append((mname, vs, fs)); o.evaluated_get(dg).to_mesh_clear()
    def gp(v): return (v.x, v.z, -v.y)                                              # Blender-game -> game (x, y, z)
    tyres = [(vs, fs) for (m, vs, fs) in raw if m == 'Tyres']
    ground = min(v.z for vs, fs in tyres for v in vs)
    # the rear rim's axle, from its ring of vertices: the bike leans by the angle this axle makes with the lateral
    def pca_small(pts):
        n = len(pts); m = sum(pts, Vector()) / n; cov = [[sum((p[a] - m[a]) * (p[b] - m[b]) for p in pts) / n for b in range(3)] for a in range(3)]
        tr = cov[0][0] + cov[1][1] + cov[2][2]; cv2 = [[(tr if a == b else 0) - cov[a][b] for b in range(3)] for a in range(3)]; v = Vector((0.3, 0.5, 0.8))
        for _ in range(80): v = Vector((sum(cv2[a][b] * v[b] for b in range(3)) for a in range(3))).normalized()
        return m, v
    def islands(vs, fs):
        par = list(range(len(vs)))
        def find(a):
            while par[a] != a: par[a] = par[par[a]]; a = par[a]
            return a
        for f in fs:
            for i in range(len(f)):
                a, b = find(f[i]), find(f[(i + 1) % len(f)])
                if a != b: par[a] = b
        g = collections.defaultdict(list)
        for f in fs: g[find(f[0])].append(f)
        return list(g.values())
    rims = [(vs, fs) for (m, vs, fs) in raw if m == 'Rims'][0]
    rimisl = sorted(islands(*rims), key=lambda L: -len(L))
    def ipts(vs, L): return [vs[i] for i in {i for f in L for i in f}]
    rearring = max((L for L in rimisl if sum(vs.x for vs in ipts(rims[0], L)) / len(ipts(rims[0], L)) < 0), key=len)
    cR, axR = pca_small(ipts(rims[0], rearring))
    if axR.y > 0: axR = -axR                                                       # Blender-game: the axle points to -Y (the right)
    lean = math.atan2(axR.z, -axR.y)                                                # how far the axle is off the lateral, about the bike's long axis
    T1 = axR.rotation_difference(Vector((0, -1, 0))).to_matrix().to_4x4() @ Matrix.Translation((0, -cR.y, -(cR.z)))     # about the rear axle, which then sits at y = 0 (lateral)
    for (m, vs, fs) in raw:
        for i, v in enumerate(vs): vs[i] = T1 @ v
    ground = min(v.z for vs, fs in [(vs, fs) for (m, vs, fs) in raw if m == 'Tyres'] for v in vs)
    tyl = [(vs, fs) for (m, vs, fs) in raw if m == 'Tyres'][0]; tyisl = sorted(islands(*tyl), key=lambda L: -len(L))
    cent = lambda P: sum(P, Vector()) / len(P)
    cF = cent(ipts(tyl[0], [L for L in tyisl if cent(ipts(tyl[0], L)).x > 0][0])); cRr = cent(ipts(tyl[0], [L for L in tyisl if cent(ipts(tyl[0], L)).x < 0][0]))
    midx = (cF.x + cRr.x) / 2
    T2 = Matrix.Translation((-midx, 0, -ground))
    for (m, vs, fs) in raw:
        for i, v in enumerate(vs): vs[i] = T2 @ v
    cF = T2 @ cF; cRr = T2 @ cRr
    WB = cF.x - cRr.x; HX = WB / 2; F = (cF.x, cF.z); A = (cRr.x, cRr.z)
    RF = max(v.z for v in ipts(tyl[0], [L for L in tyisl if cent(ipts(tyl[0], L)).x > 0][0])) - F[1]; RR = max(v.z for v in ipts(tyl[0], [L for L in tyisl if cent(ipts(tyl[0], L)).x < 0][0])) - A[1]
    # ---- the fork: its two long tubes carry the 'Shock Metal' material. Their common axis is the steering axis' direction; the steering axis runs 22 mm behind them
    shk = [(vs, fs) for (m, vs, fs) in raw if m == 'Shock Metal'][0]
    tubes = [L for L in islands(*shk) if cent(ipts(shk[0], L)).x > 0.25 and (max(v.z for v in ipts(shk[0], L)) - min(v.z for v in ipts(shk[0], L))) > 0.4]
    tubes = sorted(tubes, key=lambda L: -len(L))[:2]                               # (the two with the most faces: the outer tubes; the file has lesser long pieces beside them)
    assert len(tubes) == 2, len(tubes)
    def pca_big(pts):
        n = len(pts); m = sum(pts, Vector()) / n; cov = [[sum((p[a] - m[a]) * (p[b] - m[b]) for p in pts) / n for b in range(3)] for a in range(3)]; v = Vector((0.3, 0.5, 0.8))
        for _ in range(80): v = Vector((sum(cov[a][b] * v[b] for b in range(3)) for a in range(3))).normalized()
        return m, v
    (m1, u1), (m2, u2) = pca_big(ipts(shk[0], tubes[0])), pca_big(ipts(shk[0], tubes[1]))
    if u1.z < 0: u1 = -u1
    if u2.z < 0: u2 = -u2
    u = (u1 + u2).normalized()                                                      # up along the fork
    if m1.y < m2.y: m1, m2 = m2, m1                                                 # m1: the left tube (Blender +Y is the bike's left)
    w = m2 - m1; w = (w - u * w.dot(u)).normalized()                                # across the steered front, towards the right
    fwd_s = u.cross(w).normalized()                                                 # forward, as the steered front stands now
    right_t = Vector((0, -1, 0)); right_t = (right_t - u * right_t.dot(u)).normalized()
    theta = math.atan2(w.cross(right_t).dot(u), w.dot(right_t))                     # turn the front by this about the axis: the bars straight
    # the axis runs a little behind the tubes (the clamps' offset): just so far that the front wheel comes to stand in the bike's middle plane
    cFw = Vector((cF.x, cF.y, cF.z))
    def wheel_y(d):
        P = (m1 + m2) / 2 - fwd_s * d; return ((Matrix.Translation(P) @ Matrix.Rotation(theta, 4, u) @ Matrix.Translation(-P)) @ cFw).y
    lo, hi = -0.05, 0.1
    for _ in range(40):
        md = (lo + hi) / 2
        if (wheel_y(lo) < 0) == (wheel_y(md) < 0): lo = md
        else: hi = md
    OFFSET = (lo + hi) / 2; P0 = (m1 + m2) / 2 - fwd_s * OFFSET                   # a point on the steering axis
    RS = Matrix.Translation(P0) @ Matrix.Rotation(theta, 4, u) @ Matrix.Translation(-P0)
    RAKE = math.atan2(-u.x, u.z); FZ = (m2 - m1).length / 2
    def ax_x(y): return P0.x + (y - P0.z) * u.x / u.z                              # x of the steering axis at height y (Blender-game: z up)
    def ftube_x(y): return (m1.x + m2.x) / 2 + (y - (m1.z + m2.z) / 2) * u.x / u.z    # same for the fork tubes' plane (before straightening)
    # ---- sort every piece: steered or not, and which assembly. Positions are in Blender-game space (x forward, y left, z up)
    SPIV = globals().get('PIV_GUESS', (-0.176, 0.478))                                # where the swingarm pivot roughly is (checked below against the swingarm's front)
    def in_wheel(c, axle, R, mname, sz):
        """a piece of a wheel: inside the tyre's circle and in the wheel's plane (the fork legs and the caliper stand beside it)"""
        d = math.hypot(c.x - axle[0], c.z - axle[1])
        if d > R + 0.05: return False
        if mname in ('Tyres', 'Rims'): return abs(c.y) < 0.09
        if d < 0.03 and sz.z < 0.1: return True                                     # hub, spacers
        if d < 0.04 and sz.y < 0.04 and abs(sz.x - sz.z) < 0.03 and sz.x > 0.1: return True      # the brake discs and the sprocket: round plates on the axle
        return abs(c.y) < 0.06 and sz.z < 0.25 and mname not in ('Dark Plastics', 'Shock Metal', 'Orange Plastics')
    def steered(cs, sz, mname):
        """cs: the piece's centre as it stands once the front is turned straight"""
        if in_wheel(cs, F, RF, mname, sz): return 'wheelF'
        if cs.z > 1.0: return 'front' if abs(cs.x - ax_x(cs.z)) < 0.45 else None    # bars, guards, levers, mask: anything up there ahead of the frame's head
        if cs.z > 0.62: return 'front' if abs(cs.x - ax_x(cs.z)) < 0.17 and abs(cs.y) < 0.3 else None
        return 'fork' if abs(cs.x - ax_x(cs.z)) < 0.13 and abs(cs.y) < 0.2 else None  # below the clamps: on the fork legs (either side)
    stats = collections.Counter(); pieces = []; shock = []
    for (mname, vs, fs) in raw:
        for L in islands(vs, fs):
            P = ipts(vs, L); mn = Vector((min(p.x for p in P), min(p.y for p in P), min(p.z for p in P))); mx = Vector((max(p.x for p in P), max(p.y for p in P), max(p.z for p in P))); c = (mn + mx) / 2; sz = mx - mn
            cs = RS @ c; asm = steered(cs, sz, mname)
            if mname == 'Chain': asm = 'drop'                                       # the game draws the chain
            elif mname in ('Fuel Tank', 'Black Seat', 'Glass'): asm = 'drop'        # the rally kit brings its own tank and seat; the headlight goes with the mask
            elif mname == 'Orange Plastics' and 0.5 < c.x < 0.8 and 0.3 < c.z < 0.72 and sz.z > 0.3 and not steered(cs, sz, mname): asm = 'drop'      # the radiator shrouds: under the rally tank's side panels
            elif asm:
                if mname == 'Orange Plastics' and cs.z > 0.95 and abs(cs.y) < 0.12 and sz.x < 0.3: asm = 'drop'          # the headlight mask and number plate: the tower takes their place
                if mname in ('Shock Metal', 'Dull Aluminium', 'Dark Plastics') and cs.z > 0.95 and abs(cs.y) < 0.1 and max(sz) < 0.16 and abs(cs.x - ax_x(cs.z)) > 0.05: asm = 'drop'     # the headlight's reflector and bucket
            else:
                if in_wheel(c, A, RR, mname, sz): asm = 'wheelR'
                elif c.y > 0.06 and c.z < 0.45 and sz.z > 0.25 and sz.y < 0.22 and sz.x < 0.12 and abs(c.x) < 0.45: asm = 'drop'       # the side stand
                elif c.z < 0.05 and c.y > 0.1: asm = 'drop'                          # its foot
                elif -0.44 < c.x < -0.1 and 0.33 < c.z < 0.88 and abs(c.y) < 0.09 and sz.x < 0.26 and mname in ('Shock Metal', 'Steel', 'Black', 'Dull Aluminium', 'Shiny Aluminium', 'Dark Metal'): asm = 'shock'
                elif c.x < SPIV[0] + 0.02 and c.z < 0.52 and abs(c.y) < 0.2 and mname in ('Dull Aluminium', 'Dark Metal', 'Dark Plastics', 'Steel', 'Black', 'Shiny Aluminium') and not (abs(c.y) > 0.12 and c.z < SPIV[1] - 0.04 and c.x > SPIV[0] - 0.1): asm = 'swing'      # (not the pegs and pedals beside the pivot)
                else: asm = 'body'
            pieces.append([mname, asm, L, vs, c, sz]); stats[asm] += len(L)
    # the shock: one PDS unit from the frame straight to the swingarm. Its spring is the piece with the most faces; the body above the spring's middle turns
    # about the top eye (shockU), what is below slides with the swingarm (shockL)
    shk = [p for p in pieces if p[1] == 'shock']
    if shk:
        spring = max(shk, key=lambda p: len(p[2])); zmid = spring[4].z
        sm, su = pca_big(ipts(spring[3], spring[2]))
        if su.z < 0: su = -su
        allp = [v for p in shk for v in ipts(p[3], p[2])]; ts = [(v - sm).dot(su) for v in allp]
        top = sm + su * (max(ts) - 0.015); bot = sm + su * (min(ts) + 0.015)
        for p in shk: p[1] = 'spring' if p is spring else 'shockU' if (p[4] - sm).dot(su) > 0 else 'shockL'
        S0 = (top.x, top.z); S1 = (bot.x, bot.z); res['shock_axis'] = [round(v, 3) for v in su]
    else: S0 = S1 = (0, 0)
    # the swingarm's front end: the pivot. Its box is the biggest piece on the arm
    arm = max([p for p in pieces if p[1] == 'swing' and p[0] == 'Dull Aluminium'], key=lambda p: p[5].x)       # the longest piece on the arm: the arm itself
    armP = ipts(arm[3], arm[2]); PIV = (max(p.x for p in armP) - 0.03, (max(p.z for p in armP if p.x > max(q.x for q in armP) - 0.06) + min(p.z for p in armP if p.x > max(q.x for q in armP) - 0.06)) / 2)
    # ---- build the game's objects: one per (assembly, material), the steered ones turned straight
    built = collections.defaultdict(list)
    for (mname, asm, L, vs, c, sz) in pieces:
        st = asm in ('front', 'fork', 'wheelF')
        built[(asm, mname)].append((L, vs, st))
    for (asm, mname), items in built.items():
        if asm == 'drop' and not DEBUG: continue
        bm = bmesh.new(); vm = {}
        for (L, vs, st) in items:
            for f in L:
                vv = []
                for i in f:
                    key = (id(vs), i)
                    if key not in vm: vm[key] = bm.verts.new((RS @ vs[i]) if st else vs[i])
                    vv.append(vm[key])
                try: bm.faces.new(vv)
                except ValueError: pass
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        m = DBG[asm] if DEBUG else MATS2.get(mname, M_dark if 'M_dark' in globals() else mat('M_dark', '1c1e22'))
        obj_from_bm(bm, 'exc_%s_%s' % (asm, mname.replace(' ', '').replace('.', '')), m, 'body' if asm == 'drop' else asm, 40)
    # tidy: the file's own datablocks go again
    for o in [o for o in dst.objects if o]: bpy.data.objects.remove(o)
    bpy.data.collections.remove(tmp)
    for k in ('meshes', 'materials', 'images', 'node_groups', 'textures'):
        for d in [d for d in getattr(bpy.data, k) if d not in before[k] and d.users == 0]:
            try: getattr(bpy.data, k).remove(d)
            except Exception: pass
    res['tall_left'] = [dict(m=p[0], a=p[1], c=[round(v, 3) for v in p[4]], sz=[round(v, 3) for v in p[5]], f=len(p[2])) for p in pieces if p[4].y > 0.04 and p[4].z < 0.5 and p[5].z > 0.2 and p[1] not in ('wheelR', 'wheelF', 'fork', 'front')][:12]
    # ---- measurements for the rally kit and the game's rig (game coordinates), from the pieces as they now stand
    def gc(p):                                                                      # a piece's centre, game space, steered ones turned straight
        c = RS @ p[4] if p[1] in ('front', 'fork', 'wheelF') else p[4]; return (c.x, c.z, -c.y)
    def gpts(p): return [((RS @ v) if p[1] in ('front', 'fork', 'wheelF') else v) for v in ipts(p[3], p[2])]
    body = [p for p in pieces if p[1] == 'body']; front = [p for p in pieces if p[1] == 'front']
    prof = {}
    for xb in range(-18, 13):
        x0 = xb * 0.05; top = -1; bot = 9; wid = 0
        for p in body:
            for v in gpts(p):
                if x0 <= v.x < x0 + 0.05:
                    if abs(v.y) < 0.06 and v.z > top: top = v.z
                    if abs(v.y) < 0.15 and v.z < bot: bot = v.z
                    if 0.55 < v.z < 1.0 and abs(v.y) > wid: wid = abs(v.y)
        prof[round(x0, 2)] = [round(top, 3), round(bot, 3), round(wid, 3)]
    grips = [p for p in front if abs(gc(p)[2]) > 0.28 and 0.1 < p[5].length < 0.2 and p[0] in ('Black', 'Dark Plastics')]
    pegs = [p for p in body if abs(gc(p)[2]) > 0.13 and 0.3 < gc(p)[1] < 0.46 and -0.32 < gc(p)[0] < -0.1 and p[5].x > 0.05]
    spr = [p for p in body if p[5].y < 0.02 and abs(p[5].x - p[5].z) < 0.02 and 0.06 < p[5].x < 0.1 and -0.2 < gc(p)[0] < 0.0 and 0.38 < gc(p)[1] < 0.52]
    exh = max([p for p in body if p[0] == 'Exhaust'], key=lambda p: p[5].x); eP = gpts(exh); etail = min(eP, key=lambda v: v.x)
    clamp = [p for p in front if p[0] == 'Shiny Aluminium' and p[5].y > 0.2 and gc(p)[1] > 1.0]
    discF = [p for p in pieces if p[1] == 'wheelF' and p[0] == 'Shiny Aluminium' and p[5].x > 0.2]; discR = [p for p in pieces if p[1] == 'wheelR' and p[0] == 'Shiny Aluminium' and p[5].x > 0.18]
    res['measure'] = dict(profile=prof, grips=[(gc(p), [round(v, 3) for v in p[5]]) for p in grips][:4], pegs=[(gc(p), [round(v, 3) for v in p[5]]) for p in pegs][:4], sprocket=[(gc(p), [round(v, 3) for v in p[5]]) for p in spr][:3],
                          exhaust_tail=[round(etail.x, 3), round(etail.z, 3), round(-etail.y, 3)], exhaust_box=[[round(v, 3) for v in (exh[4] - exh[5] / 2)], [round(v, 3) for v in (exh[4] + exh[5] / 2)]],
                          clamp=[(gc(p), [round(v, 3) for v in p[5]]) for p in clamp][:3], discF=[(gc(p), [round(v, 3) for v in p[5]]) for p in discF][:2], discR=[(gc(p), [round(v, 3) for v in p[5]]) for p in discR][:2],
                          bar_top=max((gc(p)[1] for p in front), default=0))
    # check: the front rim's axle must be lateral now
    rimF = max([p for p in pieces if p[1] == 'wheelF' and p[0] == 'Rims'], key=lambda p: len(p[2])); cFr, axF = pca_small([RS @ v for v in ipts(rimF[3], rimF[2])])
    res['base'] = dict(WB=round(WB, 4), F=[round(v, 4) for v in F], A=[round(v, 4) for v in A], RF=round(RF, 4), RR=round(RR, 4), rake=round(math.degrees(RAKE), 2), FZ=round(FZ, 4), lean=round(math.degrees(lean), 2), steer=round(math.degrees(theta), 2),
                       head=[round(P0.x, 4), round(P0.z, 4)], offset=round(OFFSET, 4), PIV=[round(v, 4) for v in PIV], S0=[round(v, 4) for v in S0], S1=[round(v, 4) for v in S1], axleF=[round(v, 3) for v in axF], frontwheel=[round(v, 3) for v in cFr], faces={k: v for k, v in stats.items()})


# ================================================================== STAGE 2: the rally kit
# A factory rally kit the way they are made: a big front tank wrapping the frame down to the radiators, its front edge following the fork;
# a tall flat seat; a navigation tower on the steering head with two lamps, a roadbook deck and a very tall screen, white number plates
# either side; an aluminium skid plate; a bar pad. Blue and white, black seat, no badges.
if 'kit' in STAGES:
    G_blue = MATS2['Orange Plastics']; G_white = mat('G_rlwhite', 'eef0ee'); M_seat = MATS2['Black Seat']; G_black = mat('G_rlblack', '141518'); X_skid = mat('X_rlskid', 'b4b8bd'); M_black = MATS2['Black']
    S_screen = mat('S_rlscreen', 'dfe7ee'); S_screen.diffuse_color = (*lin('dfe7ee'), 0.18); G_lens = MATS2['Glass']; G_glass = mat('G_rlglass', '0b0c10'); X_dark = MATS2['Dark Metal']; X_alu = MATS2['Dull Aluminium']; X_steel = MATS2['Steel']; C_chrome = mat('C_chrome', 'e4e7ea')
    hx_ = res['base']['head']; RK = math.radians(res['base']['rake']); UX, UY = -math.sin(RK), math.cos(RK)
    def axis_x(y): return hx_[0] + (y - hx_[1]) * UX / UY                                # x of the steering axis at height y (game space)
    def tight(G, f=0.16):
        def mix(a, b, t): return tuple(a[k] + (b[k] - a[k]) * t for k in range(3))
        G = [[row[0], mix(row[0], row[1], f)] + list(row[1:-1]) + [mix(row[-1], row[-2], f), row[-1]] for row in G]
        return [G[0], [mix(a, b, f) for a, b in zip(G[0], G[1])]] + G[1:-1] + [[mix(a, b, f) for a, b in zip(G[-1], G[-2])], G[-1]]
    def lerp(a, b, n=5): return [tuple(a[k] + (b[k] - a[k]) * i / (n - 1) for k in range(3)) for i in range(n)]
    def coons(top, bot, left, right, bulge=0.0):
        n, m = len(top), len(left); G = []
        for i in range(m):
            v = i / (m - 1); row = []
            for k in range(n):
                u = k / (n - 1)
                q = [(1 - v) * top[k][c] + v * bot[k][c] + (1 - u) * left[i][c] + u * right[i][c] - ((1 - u) * (1 - v) * top[0][c] + u * (1 - v) * top[-1][c] + (1 - u) * v * bot[0][c] + u * v * bot[-1][c]) for c in range(3)]
                q[2] += bulge * math.sin(math.pi * u) * math.sin(math.pi * v); row.append(tuple(q))
            G.append(row)
        return G
    def facet(name, a, b, c, d, m, asm, sg, bulge=0.01, th=0.005):
        return panel(name, tight([[side(q, sg) for q in row] for row in coons(lerp(a, b), lerp(d, c), lerp(a, d), lerp(b, c), bulge)], 0.08), th, m, asm, subsurf=1)
    def many(name, m, asm, build, smooth=50):
        bm = bmesh.new(); build(bm); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj_from_bm(bm, name, m, asm, smooth)
    def bm_tube(bm, a, b, r, seg=6, caps=True):
        A_, B_ = V(*a), V(*b); t = (B_ - A_).normalized(); up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0)); e1 = t.cross(up).normalized(); e2 = t.cross(e1); rings = []
        for (c, rr) in ((A_, r), (B_, r)): rings.append([bm.verts.new(c + (e1 * math.cos(k / seg * 6.2832) + e2 * math.sin(k / seg * 6.2832)) * rr) for k in range(seg)])
        for k in range(seg): bm.faces.new([rings[0][k], rings[0][(k + 1) % seg], rings[1][(k + 1) % seg], rings[1][k]])
        if caps: bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[1])
    def side(q, s): return (q[0], q[1], q[2] * s)
    # ---- front tank: one shell over the frame spine, the radiators and the cylinder head, down to the cradle. Its front sections sit lower and lower:
    # the front edge runs parallel to the fork, a hand's breadth behind the tubes, so they clear it when the bars are turned
    TANK = loft('tank', [dict(x=0.47, y=0.60, w=0.17, ht=0.06, hb=0.08, e=3.2), dict(x=0.42, y=0.66, w=0.225, ht=0.13, hb=0.13, e=3.6), dict(x=0.34, y=0.78, w=0.24, ht=0.19, hb=0.24, e=3.8),
                         dict(x=0.24, y=0.80, w=0.25, ht=0.21, hb=0.26, e=3.8), dict(x=0.10, y=0.79, w=0.245, ht=0.215, hb=0.22, e=3.8), dict(x=-0.03, y=0.82, w=0.22, ht=0.18, hb=0.14, e=3.6),
                         dict(x=-0.11, y=0.88, w=0.17, ht=0.11, hb=0.07, e=3.2), dict(x=-0.15, y=0.92, w=0.12, ht=0.06, hb=0.04, e=2.6)], G_blue, 'body', ring=28, subsurf=2)
    # the lower side panels in white: the shell is cut along a crease that falls towards the front, and what lies below it changes colour
    def split_below(o, name, a, b, m, asm):
        bm = bmesh.new(); bm.from_mesh(o.data); dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy); n = V(-dy / L, dx / L, 0)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6, plane_co=V(a[0], a[1], 0), plane_no=n, clear_inner=False, clear_outer=False); bm.to_mesh(o.data); bm.free()
        dst = obj_from_bm(bmesh.new(), name, m, asm, 50)
        give(o, dst, lambda x, y: (x - a[0]) * (-dy / L) + (y - a[1]) * (dx / L) > 0)      # (the normal points down: the faces below the crease)
        return dst
    split_below(TANK, 'tank_low', (0.50, 0.69), (-0.16, 0.78), G_white, 'body')
    cyl('fuelcap', 0.045, 0.018, (0.18, 1.01, 0), M_black, 'body', axis='y', seg=24, bevel=0.004); cyl('fuelcap_top', 0.034, 0.008, (0.18, 1.022, 0), X_alu, 'body', axis='y', seg=20, bevel=0.002)
    # the louvres over the radiators, let into the tank's flanks
    for sg in (-1, 1): many('louvres%d' % sg, M_black, 'body', lambda bm: [bm_tube(bm, (0.45, 0.70 - 0.03 * k, sg * 0.228), (0.35, 0.72 - 0.03 * k, sg * 0.242), 0.005, 4) for k in range(4)], 40)
    # ---- seat: flat and tall, from the tank's back to the tail, a step down to the pillion end
    loft('seat', [dict(x=-0.12, y=0.95, w=0.14, ht=0.045, hb=0.09, e=2.8), dict(x=-0.28, y=0.95, w=0.15, ht=0.048, hb=0.1, e=3.2), dict(x=-0.46, y=0.952, w=0.145, ht=0.048, hb=0.07, e=3.2),
                  dict(x=-0.62, y=0.96, w=0.125, ht=0.042, hb=0.045, e=3.0), dict(x=-0.74, y=0.975, w=0.085, ht=0.03, hb=0.025, e=2.8), dict(x=-0.79, y=0.985, w=0.04, ht=0.012, hb=0.012, e=2.4)], M_seat, 'body', ring=18, subsurf=2)
    # ---- navigation tower: a black nacelle on the steering head ahead of the clamps, flat-faced, with two lamps; the roadbook deck steps down behind the lamp box
    TOW = loft('tower', [dict(x=0.525, y=1.18, w=0.105, ht=0.13, hb=0.125, e=7.0), dict(x=0.51, y=1.18, w=0.12, ht=0.135, hb=0.13, e=7.0), dict(x=0.46, y=1.18, w=0.125, ht=0.135, hb=0.11, e=6.0),
                         dict(x=0.425, y=1.18, w=0.125, ht=0.085, hb=0.09, e=5.5), dict(x=0.38, y=1.18, w=0.122, ht=0.08, hb=0.06, e=5.0), dict(x=0.34, y=1.19, w=0.11, ht=0.06, hb=0.045, e=4.0)], G_black, 'body', ring=36, subsurf=0)
    for (y, z, r) in ((1.19, 0.054, 0.046), (1.19, -0.054, 0.046)):
        spin('lampbezel%.2f' % z, (0.505, y, z), (0.54, y, z), [(0.0, r + 0.006), (1.0, r + 0.006), (1.0, r)], M_black, 'body', seg=24)
        spin('lampbowl%.2f' % z, (0.524, y, z), (0.539, y, z), [(0.0, 0.0), (0.0, r * 0.45), (1.0, r)], C_chrome, 'body', seg=24)
        spin('lamplens%.2f' % z, (0.538, y, z), (0.542, y, z), [(0.0, 0.0), (0.0, r), (1.0, r), (1.0, 0.0)], G_lens, 'body', seg=24)
    box('towerstay', (0.12, 0.03, 0.05), (0.38, 1.13, 0), X_dark, 'body', bevel=0.005)
    for sg in (-1, 1):
        rod('towerstrut%d' % sg, (0.30, 1.09, sg * 0.03), (0.42, 1.26, sg * 0.09), 0.007, X_dark, 'body', seg=8)
        # the number plates: white, flat, from the nacelle's sides back and down onto the tank
        facet('cheek%d' % sg, (0.50, 1.31, 0.126), (0.375, 1.30, 0.13), (0.345, 1.05, 0.13), (0.505, 1.06, 0.126), G_white, 'body', sg, 0.0, 0.004)
    # the screen: very tall and clear, on the nacelle's top edge, raked back; two struts to its middle
    rows = []
    for (x, y, w, c) in ((0.50, 1.31, 0.15, 0.02), (0.455, 1.41, 0.15, 0.02), (0.405, 1.51, 0.145, 0.016), (0.35, 1.61, 0.135, 0.012)):
        rows.append([(x - c * (1 - (k / 3) ** 2), y, w * (k / 3)) for k in (-3, -2, -1, 0, 1, 2, 3)])
    panel('screen', tight(rows, 0.2), 0.004, S_screen, 'body')
    for sg in (-1, 1): rod('screenstay%d' % sg, (0.43, 1.29, sg * 0.1), (0.445, 1.43, sg * 0.1), 0.006, X_dark, 'body', seg=8)
    # the roadbook and its display on the deck: a black housing leaning back, the live picture is the game's (js/game.js makeDash)
    DC = (0.395, 1.29); DT = math.radians(68); dn = (-math.sin(DT), math.cos(DT)); du = (math.cos(DT), math.sin(DT))
    def dp(u, z, n): return (DC[0] + du[0] * u + dn[0] * n, DC[1] + du[1] * u + dn[1] * n, z)
    plate('dash', [(-0.06, -0.07), (0.06, -0.07), (0.066, -0.058), (0.066, 0.045), (0.056, 0.057), (-0.056, 0.057), (-0.066, 0.045), (-0.066, -0.058)], 0.03, M_black, 'body', origin=dp(0, 0, -0.016), ex=(0, 0, 1), ey=(du[0], du[1], 0), bevel=0.004)
    plate('dashglass', [(-0.052, -0.06), (0.052, -0.06), (0.052, 0.047), (-0.052, 0.047)], 0.002, G_glass, 'body', origin=dp(0, 0, 0.0), ex=(0, 0, 1), ey=(du[0], du[1], 0), bevel=0.0006)
    many('dashbtn', X_dark, 'body', lambda bm: [bm_tube(bm, dp(0.0, s * 0.07, -0.008), dp(0.0, s * 0.082, -0.008), 0.005, 8) for s in (-1, 1)], 40)
    res['dash'] = [DC[0], DC[1], math.degrees(DT)]
    # ---- skid plate: aluminium, under the whole engine from the down tube back past the pegs, its flanks turned up over the cases
    SK = [(0.46, 0.44, 0.10, 0.0), (0.42, 0.345, 0.13, 0.04), (0.30, 0.325, 0.15, 0.09), (0.10, 0.325, 0.155, 0.1), (-0.08, 0.325, 0.15, 0.09), (-0.20, 0.34, 0.14, 0.05), (-0.26, 0.36, 0.12, 0.02)]
    panel('skidplate', tight([[(x, y + h * 1.9, -w), (x, y + h * 0.6, -w * 0.92), (x, y, -w * 0.5), (x, y, 0.0), (x, y, w * 0.5), (x, y + h * 0.6, w * 0.92), (x, y + h * 1.9, w)] for (x, y, w, h) in SK], 0.15), 0.004, X_skid, 'body')
    for sg in (-1, 1): many('skidslots%d' % sg, mat('M_bore', '050506'), 'body', lambda bm: [bm_tube(bm, (0.30, 0.46 - 0.03 * k, sg * 0.147), (0.14, 0.45 - 0.03 * k, sg * 0.152), 0.006, 4) for k in range(3)], 40)
    # ---- bar pad, and the tail light's small plate hanger stays as the EXC has it
    BARC = globals().get('BARC', (0.223, 1.203)); bx, by = BARC[0] + 0.0, BARC[1] + 0.005
    sweep('barpad', [(bx, by + 0.012, -0.08), (bx, by + 0.012, 0.08)], 0.036, 0.034, G_black, 'front', e=4.0, ring=16)
    res['kit'] = dict(tank_top=1.01, seat_top=1.0, tower_front=0.525)

# ------------------------------------------------------------------ what the game's rig has to know (js/models.js, SPRUNG), from the measurements above
if 'base' in STAGES:
    B = res['base']; M = res['measure']; r4 = lambda v: [round(float(x), 4) for x in v]
    g = M['grips'][0]; grip_c = (g[0][0], g[0][1], abs(g[0][2])); ga = Vector((-0.17, -0.05, 0.984)).normalized()
    SPR = M['sprocket'][0][0] if M['sprocket'] else (-0.095, 0.4785, -0.10); CHZ = round(SPR[2], 4)
    r1, r2 = 0.035, 0.13; Lc = math.hypot(SPR[0] - B['A'][0], SPR[1] - B['A'][1]); clen = 2 * Lc + math.pi * (r1 + r2) + (r2 - r1) ** 2 / Lc
    hz = -0.052; F_ = B['F']; RF_ = B['RF']
    def fp_(s, ahead, z):                                                             # points down the left fork leg: s up the fork from the axle, ahead of the leg
        ux, uy = -math.sin(math.radians(B['rake'])), math.cos(math.radians(B['rake'])); return [round(F_[0] + ux * s + uy * ahead, 4), round(F_[1] + uy * s - ux * ahead, 4), z]
    et = M['exhaust_tail']
    res['sprung'] = dict(
        wb=B['WB'], Rr=B['RR'], Rf=B['RF'], rake=B['rake'], head=B['head'], PIV=B['PIV'], S0=B['S0'], S1=B['S1'], SPR=[round(SPR[0], 4), round(SPR[1], 4)], chain=[r1, r2, CHZ, int(round(clen / 0.01634 / 2)) * 2],
        hose=[fp_(0.62, 0.05, 0.02), fp_(0.50, 0.06, 0.07), fp_(0.36, 0.0, 0.09), fp_(0.2, -0.04, 0.095), fp_(0.11, -0.07, 0.085)], hoseSides=[-1],
        travel=2.2, forkMax=0.2, link=0.0, tyre=dict(ar=round((B['RR'] - 0.2286) / 2, 4), br=0.07, af=round((B['RF'] - 0.2667) / 2, 4), bf=0.045), clear=True, gripFollow=True,
        ex=[r4(et), [-0.93, 0.36, 0.0], 0.03], heat=dict(f=[0.095, 0.12, 0.05], r=[0.085, 0.11, 0.069], glow=[[r4((et[0] + 0.03, et[1] - 0.012, et[2])), [-0.93, 0.36, 0.0], 0.028]]),
        bar=r4(grip_c), grip=r4(list(grip_c) + list(ga)), lever=[0.05, -0.013], dash=r4(res['dash'] + [0.5]) if 'dash' in res else None, side=[0.42, 1.17, 0.134, 0.1, 0],
        fit=dict(hip=[-0.25, 1.05], sh=[-0.02, 1.52, 0.12, 1.44], foot=[round(M['pegs'][0][0][0], 3), round(M['pegs'][0][0][1] + 0.07, 3), round(abs(M['pegs'][0][0][2]) + 0.03, 3)] if M['pegs'] else [-0.16, 0.47, 0.17], leanVis=1.05, pov=[-0.25, 1.72, 0.36], chest=[0.125, 0.55, 0.42]))
    import json
    open(OUT + 'renders/rally_export.json', 'w').write(json.dumps(res['sprung'], indent=1))

res.update({k: sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in L) for k, L in ASM.items() if L})

# ------------------------------------------------------------------ preview shots (workbench: quick, clean, shows the form)
if SHOTS:
    cam = bpy.data.objects.new(OBJPRE + 'cam', bpy.data.cameras.new(OBJPRE + 'cam')); scene.collection.objects.link(cam); scene.camera = cam; cam.data.clip_end = 200
    scene.render.engine = 'BLENDER_WORKBENCH'; sh = scene.display.shading
    sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.cavity_type = 'BOTH'; sh.show_shadows = False
    sh.show_object_outline = True; sh.object_outline_color = (0.05, 0.05, 0.06); sh.show_specular_highlight = True; sh.show_backface_culling = True
    try: scene.display.render_aa = '16'
    except Exception: pass
    scene.view_settings.view_transform = 'Standard'
    scene.world = bpy.data.worlds.get('rlPrev') or bpy.data.worlds.new('rlPrev'); scene.world.color = lin('d9dade')
    scene.render.resolution_x, scene.render.resolution_y = globals().get('RES', (1800, 1100)); scene.render.image_settings.file_format = 'PNG'
    C = V(0, 0.6, 0)
    DIRS = {'side': ((0, 0.0, 1), 0), 'sideL': ((0, 0.0, -1), 0), 'front': ((1, 0.03, 0), 0), 'rear': ((-1, 0.05, 0), 0), 'top': ((0.001, 1, 0), 0),
            'q1': ((0.8, 0.32, 1), 1), 'q2': ((0.8, 0.32, -1), 1), 'low': ((0.5, -0.12, 1), 1), 'q3': ((-0.85, 0.36, 1), 1), 'q4': ((-0.85, 0.36, -1), 1)}
    CLOSE = {'head': ((1.45, 1.4, 0.9), (0.42, 0.95, 0.0), 75), 'pivot': ((-0.55, 0.8, -1.5), (-0.22, 0.48, 0.0), 80), 'pivotR': ((-0.55, 0.8, 1.5), (-0.22, 0.48, 0.0), 80),
             'wheelF': ((1.85, 0.65, -1.05), (0.78, 0.35, 0.0), 85), 'wheelR': ((-1.9, 0.7, -1.05), (-0.78, 0.34, 0.0), 85), 'wheelRR': ((-1.9, 0.7, 1.05), (-0.78, 0.34, 0.0), 85), 'link': ((-0.95, 0.15, -1.0), (-0.25, 0.4, 0.0), 80),
             'bay': ((0.8, 0.8, 1.6), (0.12, 0.55, 0.0), 75), 'bayL': ((0.8, 0.8, -1.6), (0.12, 0.55, 0.0), 75), 'pipe': ((-1.7, 1.15, 1.35), (-0.45, 0.75, 0.1), 75), 'front34': ((1.8, 1.0, 1.0), (0.3, 0.75, 0.0), 60),
             'bars': ((1.35, 1.7, 0.8), (0.35, 1.2, 0.0), 70), 'cock': ((-0.5, 1.75, 0.25), (0.4, 1.2, 0.0), 50), 'pegR': ((-0.3, 0.65, 1.35), (-0.2, 0.45, 0.0), 80), 'pegL': ((-0.3, 0.65, -1.35), (-0.2, 0.45, 0.0), 80),
             'tail': ((-1.8, 1.3, 1.0), (-0.55, 0.8, 0.0), 75), 'nose': ((2.0, 1.1, 0.6), (0.6, 0.9, 0.0), 75)}
    CLOSE.update(globals().get('VIEWS', {}))                # more close-ups from outside: name -> (eye, target, lens), game space
    for v in SHOTS:
        d, persp = DIRS.get(v, ((1, 0.3, 1), 1)); dv = V(*d).normalized(); ortho = not persp
        cam.data.type = 'ORTHO' if ortho else 'PERSP'; cam.data.ortho_scale = 2.7; cam.data.lens = 200
        cam.location = C + dv * (20 if ortho else 15.5)
        cam.rotation_euler = (C - cam.location).to_track_quat('-Z', 'Y').to_euler()
        if v == 'top': cam.location = C + Vector((0, 0, 20)); cam.rotation_euler = (0, 0, 0)
        if v in ('front', 'rear'): cam.data.ortho_scale = 1.7
        if v in CLOSE: eye, tgt, lens = CLOSE[v]; cam.data.type = 'PERSP'; cam.data.lens = lens; cam.location = V(*eye); cam.rotation_euler = (V(*tgt) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = OUT + 'renders/' + PREFIX + '_' + v + '.png'; bpy.ops.render.render(write_still=True, scene=scene.name)
    bpy.data.objects.remove(cam)
# ------------------------------------------------------------------ bake AO into vertex colours and export the game assemblies
if EXPORT:
    # the hand levers are assemblies of their own (leverR: front brake, leverL: clutch): the game swings them about their pivot bolts (js/models.js, SPRUNG.leverPiv)
    for k in ASM: ASM[k] = [o for o in ASM[k] if not o.get('noexport')]
    for o in [o for o in scene.objects if o.get('noexport')]: o.hide_render = True
    allobj = [o for k, L in ASM.items() for o in L]
    for o in allobj:
        me = o.data
        for a in list(me.color_attributes): me.color_attributes.remove(a)
        ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER'); me.color_attributes.active_color = ca
        for p in ca.data: p.color = (1, 1, 1, 1)
    gme = bpy.data.meshes.new('rl_ground'); gme.from_pydata([(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], [], [(0, 1, 2, 3)])
    gnd = bpy.data.objects.new('rl_ground', gme); scene.collection.objects.link(gnd)
    scene.render.engine = 'CYCLES'
    try: scene.cycles.device = 'GPU'
    except Exception: pass
    scene.cycles.samples = 64
    if not scene.world: scene.world = bpy.data.worlds.new('rlW')
    scene.world.light_settings.distance = 0.22
    scene.render.bake.target = 'VERTEX_COLORS'
    vl = bpy.context.view_layer
    for o in scene.objects: o.select_set(False)
    for o in allobj: o.select_set(True)
    vl.objects.active = allobj[0]
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS', use_clear=True)
    for o in allobj:
        m = o.data.materials[0]; base = (1, 1, 1) if m.name.startswith('P_') or m.name.startswith('L_') else m['apex_col']
        flat = o.name.startswith(OBJPRE + 'ad_') or m.name.startswith('S_'); ca = o.data.color_attributes['Col']      # the screen is clear: it takes no shade
        for lp in o.data.loops:
            p = ca.data[lp.index]; a = 1.0 if flat else 0.35 + 0.65 * p.color[0]
            p.color = (base[0] * a, base[1] * a, base[2] * a, 1)
    bpy.data.objects.remove(gnd)
    for asm, L in ASM.items():
        if not L: continue
        shift = -V(F[0], F[1], 0) if asm == 'wheelF' else -V(A[0], A[1], 0) if asm == 'wheelR' else Vector((0, 0, 0))
        for o in L: o.location = shift
        for sc2 in bpy.data.scenes:
            for vl2 in sc2.view_layers:
                for o in sc2.objects:
                    try: o.select_set(False, view_layer=vl2)
                    except Exception: pass
        for o in L: o.select_set(True)
        vl.objects.active = L[0]
        bpy.ops.export_scene.gltf(filepath=OUT + 'bike_rally_' + asm + '.glb', export_format='GLB', use_selection=True, use_active_scene=True, export_apply=True,
                                  export_vertex_color='ACTIVE', export_yup=True, export_normals=True, export_texcoords=False, export_materials='EXPORT')
        for o in L: o.location = (0, 0, 0)
    res['exported'] = sorted(k for k, L in ASM.items() if L)
result = res
