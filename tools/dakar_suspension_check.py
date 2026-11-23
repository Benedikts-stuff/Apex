"""Suspension check for the Dakar 450 (tools/blender_dakar.py): run it in Blender after a build (all stages). It works on the built scene, after LIFT.

Rear: the swingarm is turned about its pivot through the wheel's travel; at every step the linkage is solved (the rocker turns about its frame pin
until the dog bones are their own length again), and the shock's length, its stroke, the rate (shock stroke per wheel travel) and the spring's
coil gap are read off. The wheel, the swingarm and the dog bones are then put in that pose and tested against everything fixed to the frame.
Front: the wheel and the fork's sliding parts are pushed up the fork through its travel, straight and at lock, and tested against the frame side
and the steered parts (fender, clamps).

Set before exec'ing: TRAVEL_R (m of rear wheel travel, default 0.30), TRAVEL_F (default 0.30), LOCK (deg, default 30), POSE (None, or 'rear'/'front'
to leave the scene in full compression for a render; 'reset' puts it back). The result is a dict (assign `result`)."""
import bpy, math
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

TRAVEL_R = globals().get('TRAVEL_R', 0.30); TRAVEL_F = globals().get('TRAVEL_F', 0.30); LOCK = globals().get('LOCK', 30.0); POSE = globals().get('POSE')
sc = bpy.data.scenes['Dakar']; PRE = 'dk_'
WB = 1.535; HX = WB / 2; RF, RR = 0.355, 0.347; RAKE = math.radians(27.0); OFFSET = 0.022; LIFT = 0.05
U = (-math.sin(RAKE), math.cos(RAKE)); N = (math.cos(RAKE), math.sin(RAKE)); D = (U[0] * LIFT, U[1] * LIFT)
def up(q): return (q[0] + D[0], q[1] + D[1])
PIV = up((-0.18, 0.50)); A = (-HX, RR); F = (HX, RF)
S0, S1 = up((-0.1211, 0.7813)), up((-0.294, 0.3854)); LF, RK2 = up((-0.1909, 0.42)), up((-0.1865, 0.355))
RK0p = (-0.3302, 0.3458)
AL = Vector((A[0] - PIV[0], A[1] - PIV[1])); ALn = AL.length
def swing_k(x, y):
    P0 = (-0.18, 0.50); AL0 = Vector((A[0] - P0[0], A[1] - P0[1])); d = ((x - P0[0]) * AL0.x + (y - P0[1]) * AL0.y) / AL0.length
    return 1.0 - min(1.0, max(0.0, (d - 0.20) / (AL0.length - 0.26)))
k0 = swing_k(*RK0p); RK0 = (RK0p[0] + D[0] * k0, RK0p[1] + D[1] * k0)

def V2(p): return Vector((p[0], p[1]))
def rot(p, c, a):
    ca, sa = math.cos(a), math.sin(a); x, y = p[0] - c[0], p[1] - c[1]; return (c[0] + x * ca - y * sa, c[1] + x * sa + y * ca)
L_db = (V2(RK2) - V2(RK0)).length; L0 = (V2(S1) - V2(S0)).length

def solve_rocker(rk0, phi=0.0):
    """rocker angle at which the dog bones are their own length again (Newton from the last answer)"""
    for _ in range(40):
        f = (V2(rot(RK2, LF, phi)) - V2(rk0)).length - L_db
        h = 1e-6; df = ((V2(rot(RK2, LF, phi + h)) - V2(rk0)).length - L_db - f) / h
        if abs(df) < 1e-12: break
        phi -= f / df
        if abs(f) < 1e-10: break
    return phi, f

def axle_at(th): return rot(A, PIV, th)
# swingarm angle for a given vertical wheel travel (rear wheel goes up = the arm turns clockwise in this view, angle < 0)
def theta_for(dy):
    lo, hi = -1.0, 0.0
    for _ in range(60):
        m = (lo + hi) / 2
        if axle_at(m)[1] - A[1] > dy: lo = m
        else: hi = m
    return (lo + hi) / 2

res = {'rear': [], 'front': {}}
phi = 0.0; prev_len = L0; steps = 12
for i in range(steps + 1):
    dy = TRAVEL_R * i / steps; th = theta_for(dy)
    phi, err = solve_rocker(rot(RK0, PIV, th), phi)
    s1 = rot(S1, LF, phi); L = (V2(s1) - V2(S0)).length
    res['rear'].append(dict(travel=round(dy, 3), arm_deg=round(math.degrees(th), 2), rocker_deg=round(math.degrees(phi), 2), shock=round(L, 4), stroke=round(L0 - L, 4),
                            rate=round((prev_len - L) / (TRAVEL_R / steps), 3) if i else None, err=abs(err)))
    prev_len = L
res['shock_eye_to_eye'] = round(L0, 4); res['dogbone'] = round(L_db, 4)
# the shock's own limits (as built): the body ends 52 % of the way from the top eye, the bump stop starts at 80 % on the shaft's side
res['shock_stroke_available'] = round((0.80 - 0.48) * L0, 4)
res['spring'] = dict(free=round((0.86 - 0.165) * L0, 4), solid=round(8.5 * 2 * 0.0074 + 0.0148, 4))

# ------------------------------------------------------------------ collision tests (meshes in world space, BVH overlap)
def objs(pred): return [o for o in sc.objects if o.type == 'MESH' and o.get('asm') and pred(o)]
def bvh(olist, M=Matrix.Identity(4)):
    verts, polys = [], []
    for o in olist:
        W = M @ o.matrix_world; b = len(verts)
        verts += [W @ v.co for v in o.data.vertices]; polys += [[b + i for i in p.vertices] for p in o.data.polygons]
    return BVHTree.FromPolygons(verts, polys) if polys else None
def names_hit(tree, olist, M=Matrix.Identity(4)):
    hits = set()
    for o in olist:
        t = bvh([o], M)
        if t and tree.overlap(t): hits.add(o.name[len(PRE):])
    return sorted(hits)

frame_side = objs(lambda o: o['asm'] in ('body',) and not o.get('noexport'))
rear_moving = objs(lambda o: o['asm'] in ('wheelR',))
swing = objs(lambda o: o['asm'] == 'swing' and o.name not in (PRE + 'chain',))
B = Vector((0, 0, 0))
def M2(c, a, dx=0.0, dy=0.0):
    """rotation about the lateral axis through c (game x, y) by a, then a shift - in Blender space (X = x, Z = y)"""
    C = Vector((c[0], 0.0, c[1])); return Matrix.Translation(Vector((dx, 0, dy)) + C) @ Matrix.Rotation(-a, 4, 'Y') @ Matrix.Translation(-C)
# per-object trees on the fixed side; a pose's new contacts are the pairs that touch in the pose and did not touch at rest (bearings, pins and
# parts built into each other are not collisions)
FIX = [(o, bvh([o])) for o in frame_side]
def pairs(moving, M, fixed=FIX):
    out = set()
    for o in moving:
        t = bvh([o], M)
        if not t: continue
        for f, ft in fixed:
            if ft and t.overlap(ft): out.add((o.name[len(PRE):], f.name[len(PRE):]))
    return out
def rear_mats(dy):
    """where every rear moving group goes at a wheel travel dy: swingarm and wheel turn about the pivot, the rocker about its frame pin, the
    shock body about its top eye, the shaft follows the lower eye, the coil is squeezed between them, the dog bones span their two eyes"""
    th = theta_for(dy); ph, _ = solve_rocker(rot(RK0, PIV, th))
    s1 = rot(S1, LF, ph); d0 = V2(S1) - V2(S0); d1 = V2(s1) - V2(S0); a = math.atan2(d1.y, d1.x) - math.atan2(d0.y, d0.x)
    Ms = M2(S0, a); sh = d1.length - d0.length; dv = d1.normalized()
    top = Vector((S0[0], 0, S0[1])); ax = Vector((d0.x, 0, d0.y)).normalized(); f = 1 + sh / ((0.86 - 0.165) * L0)
    P = Matrix(((ax.x * ax.x, ax.x * ax.y, ax.x * ax.z, 0), (ax.y * ax.x, ax.y * ax.y, ax.y * ax.z, 0), (ax.z * ax.x, ax.z * ax.y, ax.z * ax.z, 0), (0, 0, 0, 0)))
    Msp = Ms @ Matrix.Translation(top) @ (Matrix.Identity(4) + (f - 1) * P) @ Matrix.Translation(-top)
    p0, q0 = V2(RK2), V2(RK0); p1, q1 = V2(rot(RK2, LF, ph)), V2(rot(RK0, PIV, th))
    ar = math.atan2((q1 - p1).y, (q1 - p1).x) - math.atan2((q0 - p0).y, (q0 - p0).x)
    return {'swing': M2(PIV, th), 'wheelR': M2(PIV, th), 'link': M2(LF, ph), 'shockU': Ms, 'spring': Msp,
            'shockL': Matrix.Translation(Vector((dv.x * sh, 0, dv.y * sh))) @ Ms, 'rod': Matrix.Translation(Vector((p1.x - p0.x, 0, p1.y - p0.y))) @ M2(RK2, ar)}
REAR_ASM = ('swing', 'wheelR', 'link', 'shockU', 'shockL', 'spring', 'rod')
rear_objs = objs(lambda o: o['asm'] in REAR_ASM and o.name not in (PRE + 'chain',) and not o.name.startswith(PRE + 'rbrake'))
def rear_pairs(dy):
    """touching pairs at travel dy: every rear moving part against the frame side and against every rear part of another group"""
    Ms = rear_mats(dy); trees = [(o, bvh([o], Ms[o['asm']])) for o in rear_objs]
    out = set()
    for i, (o, t) in enumerate(trees):
        if not t: continue
        for f, ft in FIX:
            if ft and t.overlap(ft): out.add((o.name[len(PRE):], f.name[len(PRE):]))
        for q, qt in trees[i + 1:]:
            if qt and q['asm'] != o['asm'] and t.overlap(qt): out.add((o.name[len(PRE):], q.name[len(PRE):]))
    return out
REST_R = rear_pairs(0.0)
def rear_new(dy): return sorted(rear_pairs(dy) - REST_R)
def rear_pose(dy): return rear_mats(dy)['swing']
res['rear_full'] = dict(new_contacts=rear_new(TRAVEL_R))
lo, hi = 0.0, TRAVEL_R
if res['rear_full']['new_contacts']:
    for _ in range(9):
        m = (lo + hi) / 2
        if rear_new(m): hi = m
        else: lo = m
    res['rear_full']['clear_up_to'] = round(lo, 3); res['rear_full']['first_contacts'] = rear_new(hi)
th = theta_for(TRAVEL_R); Ma = rear_pose(TRAVEL_R)

# front: wheel + fork sliders up the fork, at straight and at lock; tested against the frame side and the steered parts (the stanchions slide
# inside the outer tubes by design)
fork_moving = objs(lambda o: o['asm'] in ('fork', 'wheelF') and o.name != PRE + 'brakeleg')
steered = objs(lambda o: o['asm'] == 'front' and o.name != PRE + 'brakeleg')
ax0 = Vector((F[0] - N[0] * OFFSET + D[0], 0, F[1] - N[1] * OFFSET + D[1])); axd = Vector((U[0], 0, U[1]))
def front_new(tr, lock):
    Rl = Matrix.Translation(ax0) @ Matrix.Rotation(math.radians(lock), 4, axd) @ Matrix.Translation(-ax0)
    fixed = FIX + [(o, bvh([o], Rl)) for o in steered]
    rest = pairs(fork_moving, Rl, fixed)
    # the stanchions slide inside the outer tubes, through the clamps' bores: only the cap can stop them
    return sorted(q for q in pairs(fork_moving, Rl @ Matrix.Translation(axd * tr), fixed) - rest if not (q[0].startswith('forkS') and q[1].startswith(('clampL', 'clampU', 'forkO', 'forkseal'))))
for lock in (0.0, LOCK, -LOCK):
    c = front_new(TRAVEL_F, lock); e = dict(new_contacts=c)
    if c:
        lo, hi = 0.0, TRAVEL_F
        for _ in range(9):
            m = (lo + hi) / 2
            if front_new(m, lock): hi = m
            else: lo = m
        e['clear_up_to'] = round(lo, 3); e['first_contacts'] = front_new(hi, lock)
    res['front']['lock%+d' % lock] = e
# fork's own travel: stanchion exposed between the axle lug and the seal
res['front']['exposed_stanchion'] = round((0.40 + LIFT) - 0.135, 3)

if POSE in ('rear', 'front', 'reset'):
    for o in sc.objects:
        if 'rest' not in o: o['rest'] = [list(r) for r in o.matrix_world]
        o.matrix_world = Matrix(o['rest'])
    if POSE == 'rear':
        Ms = rear_mats(TRAVEL_R)
        for o in rear_objs + objs(lambda o: o.name in (PRE + 'chain',) or o.name.startswith(PRE + 'rbrake')): o.matrix_world = Ms[o['asm']] @ o.matrix_world
    elif POSE == 'front':
        for o in fork_moving: o.matrix_world = Matrix.Translation(axd * TRAVEL_F) @ o.matrix_world
result = res
