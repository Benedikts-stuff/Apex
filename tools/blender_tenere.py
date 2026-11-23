"""APEX adventure bike: a Yamaha Ténéré 700 (the fifth bike, for the Dakar map), built frame-first in stages like the Motard, so that every
step can be checked on its own. Shapes, proportions and colours follow the real bike (Icon Blue, 2021-24: blue rims, gold KYB fork, black
frame and engine); its badges and word marks are left off.

  STAGES   list of stages to build: 'chassis' (frame, swingarm with linkage, shock, fork, wire wheels with knobby tyres, brakes)
           -> 'engine' (CP2 twin, cooling, exhaust, final drive, skid plate) -> 'body' (tank, tower with lights and screen, shrouds, seat, tail, fenders)
           -> 'controls' (bars, hand guards, levers, lines, dash, footrests)
  SHOTS    list of preview views to render into blender/renders/<PREFIX>_<view>.png
  EXPORT   True: bake AO into vertex colours and export the game assemblies to blender/bike_tenere_<assembly>.glb (needs all four stages)
  ROOT     the Apex folder (defaults to the main checkout; pass it when working from a worktree)

Assemblies (the Motard's set): body (frame, engine, bodywork) · swing (swingarm, pivots at PIV) · link (rocker, turns on the frame) · rod (dog bones)
  front (steered: clamps, outer fork tubes, bars, fender) · fork (steered + slides along the fork: stanchions, axle lugs, calipers, axle)
  wheelF / wheelR · shockU (damper body, turns about its top eye S0) · shockL (shaft, lower collar) · spring · leverR / leverL (split off at export)
Coordinates and material prefixes: see tools/blender_kit.py."""
import bpy, bmesh, math
from mathutils import Vector, Matrix

ROOT = globals().get('ROOT', '/Users/benedikt/Desktop/Apex/')
OUT = globals().get('OUT', ROOT + 'blender/')
STAGES = globals().get('STAGES', ['chassis']); SHOTS = globals().get('SHOTS', []); EXPORT = globals().get('EXPORT', False); PREFIX = globals().get('PREFIX', 'tn')
SCENE, OBJPRE = 'Tenere', 'tn_'
KIT = globals().get('KIT', ROOT + 'tools/blender_kit.py')
exec(compile(open(KIT).read(), KIT, 'exec'), globals())
res = {}

# ------------------------------------------------------------------ geometry (metres): a tall, long bike on a 21-inch front and an 18-inch rear
WB = 1.59; HX = WB / 2                       # wheelbase
RF, RR = 0.348, 0.334                        # tyre radii (90/90-21 and 150/70-18 knobbies)
WF, WR = 0.046, 0.076                        # tyre half widths
RIMF, RIMR = 0.2667, 0.2286                  # bead seat radii (21 and 18 inch)
KNOB = 0.009                                 # height of the tread blocks (the carcass lies that much inside RF / RR)
CHZ = -0.106                                 # the chain line: just clear of the rear tyre
RAKE = math.radians(27.0); OFFSET = 0.035    # steering head angle, fork offset
F = (HX, RF); A = (-HX, RR)                  # axles
U = (-math.sin(RAKE), math.cos(RAKE))        # up along the fork
N = (math.cos(RAKE), math.sin(RAKE))         # forward, square to the fork
FZ = 0.105                                   # fork tubes: half spacing
PIV = (-0.19, 0.48)                          # swingarm pivot
S0, S1 = (-0.095, 0.83, 0.0), (-0.21, 0.41, 0.0)        # shock: top eye on the frame, bottom eye on the linkage rocker
def fp(s, z=0.0): return (F[0] + U[0] * s, F[1] + U[1] * s, z)                                    # point on the fork tube line, s metres above the axle
def sp(s, z=0.0): return (F[0] - N[0] * OFFSET + U[0] * s, F[1] - N[1] * OFFSET + U[1] * s, z)    # same on the steering axis
def pol(c, r, a, z=0.0): return (c[0] + r * math.cos(a), c[1] + r * math.sin(a), z)
def side(q, s): return (q[0], q[1], q[2] * s)
def fwd(q, d, z=None): return (q[0] + N[0] * d, q[1] + N[1] * d, q[2] if z is None else z)

# ------------------------------------------------------------------ materials (names of their own where the colour is this bike's)
FRAME = mat('G_tnframe', '141518'); X_alu = mat('X_alu', 'b9bdc2'); X_steel = mat('X_steel', 'd6d8db'); X_cast = mat('X_cast', '7d8188'); X_dark = mat('X_tndark', '26282d')
X_swing = mat('X_tnswing', '1d1f23'); C_chrome = mat('C_chrome', 'e4e7ea'); M_dark = mat('M_dark', '1c1e22'); M_tyre = mat('M_tyre', '1a1a1c'); M_tyre.diffuse_color = (0.006, 0.006, 0.007, 1); M_disc = mat('M_disc', 'a9adb2')
G_rim = mat('G_tnrim', '1b4fc4'); M_hub = mat('X_tnhub', '202226'); X_gold = mat('X_tngold', 'c9a23a'); X_spoke = mat('X_tnspoke', 'c9ccd0'); M_cal = mat('M_tncaliper', '1f2126'); M_spring = mat('M_tnspring', '1a1b1e')
X_shock = mat('X_tnshock', '8e9299'); X_sprocket = mat('X_tnsprocket', '3b3e44'); X_chain = mat('X_chain', '55585e'); G_blue = mat('G_tnblue', '1b4fc4'); G_black = mat('G_tnplastic', '141518')
M_black = mat('M_tnblack', '17181b'); M_rubber = mat('M_tnrubber', '121214')

def tight(G, f=0.16):
    """repeat a control grid's outer rows and columns a little way in: after smoothing, the panel's edges and corners stay crisp instead of going round"""
    def mix(a, b, t): return tuple(a[k] + (b[k] - a[k]) * t for k in range(3))
    G = [[row[0], mix(row[0], row[1], f)] + list(row[1:-1]) + [mix(row[-1], row[-2], f), row[-1]] for row in G]
    return [G[0], [mix(a, b, f) for a, b in zip(G[0], G[1])]] + G[1:-1] + [[mix(a, b, f) for a, b in zip(G[-1], G[-2])], G[-1]]

def coons(top, bot, left, right, bulge=0.0):
    """control grid of a panel from its four edges (top and bot run the same way, left and right too; they share the corners), bellied outwards by `bulge`"""
    n, m = len(top), len(left); G = []
    for i in range(m):
        v = i / (m - 1); row = []
        for k in range(n):
            u = k / (n - 1)
            q = [(1 - v) * top[k][c] + v * bot[k][c] + (1 - u) * left[i][c] + u * right[i][c]
                 - ((1 - u) * (1 - v) * top[0][c] + u * (1 - v) * top[-1][c] + (1 - u) * v * bot[0][c] + u * v * bot[-1][c]) for c in range(3)]
            q[2] += bulge * math.sin(math.pi * u) * math.sin(math.pi * v); row.append(tuple(q))
        G.append(row)
    return G

def many(name, m, asm, build, smooth=50):
    """several small parts in one object: build(bm) adds them to a fresh mesh"""
    bm = bmesh.new(); build(bm); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj_from_bm(bm, name, m, asm, smooth)
def bm_tube(bm, a, b, r, seg=6, caps=True):
    A_, B_ = V(*a), V(*b); t = (B_ - A_).normalized(); up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0)); e1 = t.cross(up).normalized(); e2 = t.cross(e1); rings = []
    for (c, rr) in ((A_, r[0] if isinstance(r, (list, tuple)) else r), (B_, r[1] if isinstance(r, (list, tuple)) else r)):
        rings.append([bm.verts.new(c + (e1 * math.cos(k / seg * 6.2832) + e2 * math.sin(k / seg * 6.2832)) * rr) for k in range(seg)])
    for k in range(seg): bm.faces.new([rings[0][k], rings[0][(k + 1) % seg], rings[1][(k + 1) % seg], rings[1][k]])
    if caps: bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[1])
def bolts(name, pts, r, length, m, asm, axis=(0, 0, 1), seg=6):
    """a row of bolt heads: short cylinders from each point along `axis`"""
    ax = Vector(axis).normalized()
    many(name, m, asm, lambda bm: [bm_tube(bm, p, tuple(Vector(p) + ax * length), r, seg) for p in pts], 40)

# ================================================================== STAGE 1: rolling chassis
if 'chassis' in STAGES:
    # ---- steering head
    rod('headtube', sp(0.62), sp(0.82), 0.032, FRAME, 'body', seg=24)
    for s0, s1 in ((0.608, 0.622), (0.818, 0.832)): rod('headcup%.2f' % s0, sp(s0), sp(s1), 0.036, X_steel, 'body', seg=24)

    # ---- main frame: tubular steel, black. Two main tubes run back from the head over the engine and drop to the forged pivot plates. Two down
    # tubes leave the head and fall steeply in front of the engine; the bolt-on cradle rails continue from their feet under the engine to the pivot plates.
    # The seat frame is part of it: long top rails to the tail, braced to the pivot plates. (Ténéré 700: double-cradle steel frame, engine as a stressed member.)
    SPAR = [(0.40, 1.015, 0.03), (0.29, 0.985, 0.082), (0.14, 0.945, 0.108), (0.0, 0.90, 0.113), (-0.12, 0.83, 0.112), (-0.175, 0.69, 0.106), (-0.19, 0.57, 0.102)]
    for s in (-1, 1): sweep('spar%d' % s, [side(q, s) for q in SPAR], 0.015, [0.021, 0.02, 0.019, 0.018, 0.018, 0.018, 0.018], FRAME, 'body', e=2.6, ring=16, smooth=6, sa=60)
    DT = [(0.45, 0.87, 0.03), (0.47, 0.77, 0.07), (0.475, 0.62, 0.088), (0.455, 0.47, 0.092), (0.428, 0.375, 0.094)]
    for s in (-1, 1): tube('downtube%d' % s, [side(q, s) for q in DT], [0.017, 0.017, 0.0165, 0.016, 0.016], FRAME, 'body', seg=16, smooth=5)
    CR = [(0.428, 0.375, 0.094), (0.40, 0.315, 0.108), (0.30, 0.285, 0.125), (0.10, 0.278, 0.132), (-0.08, 0.288, 0.128), (-0.17, 0.35, 0.114), (-0.19, 0.415, 0.104)]
    for s in (-1, 1): tube('cradle%d' % s, [side(q, s) for q in CR], 0.0135, FRAME, 'body', seg=14, smooth=6)
    # the cradle rails bolt to the down tubes: a lug each side
    for s in (-1, 1):
        plate('cradlelug%d' % s, hull(circ(0.428, 0.385, 0.022, 12) + circ(0.41, 0.325, 0.018, 12)), 0.012, FRAME, 'body', off=s * 0.094, bevel=0.002)
        cyl('cradlebolt%d' % s, 0.007, 0.018, (0.418, 0.355, s * 0.102), X_steel, 'body', seg=6, bevel=0.002)
    # head gussets: a web each side between spar and down tube, lightened
    GUS = [(0.465, 0.895), (0.415, 1.005), (0.32, 0.98), (0.29, 0.95), (0.455, 0.76), (0.48, 0.77)]
    for s in (-1, 1): cutplate('gusset%d' % s, GUS, [circ(0.405, 0.92, 0.03, 20), circ(0.365, 0.86, 0.016, 14)], 0.004, FRAME, 'body', off=s * 0.03)
    # pivot plates: forged, the spars and the cradle rails run into them; the pivot axle passes through
    for s in (-1, 1):
        cutplate('pivplate%d' % s, hull(circ(PIV[0], PIV[1], 0.045) + circ(-0.185, 0.57, 0.026) + circ(-0.18, 0.39, 0.024) + circ(-0.235, 0.52, 0.02) + circ(-0.235, 0.44, 0.02)), [circ(-0.222, 0.545, 0.011, 12), circ(-0.222, 0.43, 0.011, 12)],
                 0.012, FRAME, 'body', off=s * 0.102)
        cyl('pivbossF%d' % s, 0.03, 0.02, (PIV[0], PIV[1], s * 0.102), FRAME, 'body', seg=20, bevel=0.003)
    cyl('pivaxle', 0.0105, 0.36, (PIV[0], PIV[1], 0), X_steel, 'body', seg=12, bevel=0)
    for s in (-1, 1): cyl('pivnut%d' % s, 0.018, 0.012, (PIV[0], PIV[1], s * 0.176), X_steel, 'body', seg=6, bevel=0.002)
    # cross members: the shock hangs from the upper one, the linkage pulls on the lower one; one more across the down tubes
    rod('xshock', (S0[0], S0[1], -0.112), (S0[0], S0[1], 0.112), 0.015, FRAME, 'body', seg=14)
    rod('xlower', (-0.08, 0.288, -0.128), (-0.08, 0.288, 0.128), 0.0135, FRAME, 'body', seg=12)
    rod('xcradle', (0.30, 0.285, -0.125), (0.30, 0.285, 0.125), 0.011, FRAME, 'body', seg=10)
    rod('xdown', (0.475, 0.62, -0.088), (0.475, 0.62, 0.088), 0.011, FRAME, 'body', seg=10)
    for s in (-1, 1):
        plate('shk_lugT%d' % s, hull(circ(S0[0], S0[1], 0.02, 14) + circ(S0[0] - 0.012, S0[1] - 0.034, 0.014, 12)), 0.006, FRAME, 'body', off=s * 0.021, bevel=0.0015)
        plate('link_lugF%d' % s, hull(circ(-0.08, 0.288, 0.018, 12) + circ(-0.128, 0.345, 0.015, 12)), 0.006, FRAME, 'body', off=s * 0.034, bevel=0.0015)

    # ---- seat frame: long top rails from the spars to the tail, struts from the pivot plates, a loop at the tail (the Ténéré's tail stands high and long)
    for s in (-1, 1):
        tube('sub_top%d' % s, [(-0.10, 0.855, s * 0.113), (-0.30, 0.865, s * 0.108), (-0.55, 0.885, s * 0.09), (-0.84, 0.91, s * 0.065)], 0.012, FRAME, 'body', seg=12, smooth=5)
        tube('sub_strut%d' % s, [(-0.185, 0.59, s * 0.107), (-0.38, 0.73, s * 0.105), (-0.55, 0.881, s * 0.09)], 0.012, FRAME, 'body', seg=12, smooth=5)
        tube('sub_diag%d' % s, [(-0.30, 0.861, s * 0.106), (-0.38, 0.73, s * 0.105)], 0.0085, FRAME, 'body', seg=10)
        # luggage rails: a flat bar along the outside of the top rail at the tail
        sweep('sub_rail%d' % s, [(-0.46, 0.898, s * 0.11), (-0.64, 0.912, s * 0.1), (-0.84, 0.924, s * 0.082)], 0.004, 0.014, FRAME, 'body', e=5.0, ring=8, smooth=3)
    tube('sub_loop', [(-0.84, 0.91, -0.065), (-0.88, 0.912, -0.035), (-0.888, 0.913, 0.0), (-0.88, 0.912, 0.035), (-0.84, 0.91, 0.065)], 0.012, FRAME, 'body', seg=12, smooth=5)
    rod('sub_x1', (-0.30, 0.861, -0.106), (-0.30, 0.861, 0.106), 0.009, FRAME, 'body', seg=10)
    rod('sub_x2', (-0.55, 0.883, -0.088), (-0.55, 0.883, 0.088), 0.009, FRAME, 'body', seg=10)

    # ---- swingarm: aluminium box section, black. Deep at the pivot, slim at the axle, a bridge ahead of the tyre; the brake caliper rides on a bracket on the right
    ARM = {}
    for s in (-1, 1):
        ARM[s] = sweep('arm%d' % s, [(PIV[0] + 0.006, PIV[1], s * 0.135), (-0.33, 0.462, s * 0.138), (-0.52, 0.415, s * 0.142), (-0.70, 0.36, s * 0.142), (-0.835, 0.322, s * 0.142)],
              [0.02, 0.0195, 0.0175, 0.016, 0.016], [0.045, 0.058, 0.05, 0.038, 0.03], X_swing, 'swing', e=6.5, ring=20, smooth=5)
        cyl('pivboss%d' % s, 0.036, 0.046, (PIV[0], PIV[1], s * 0.135), X_swing, 'swing', seg=22, bevel=0.004)
        box('axleblock%d' % s, (0.07, 0.046, 0.008), (A[0] - 0.008, A[1], s * 0.162), X_cast, 'swing', bevel=0.003)
        cyl('axlenut%d' % s, 0.02, 0.014, (A[0], A[1], s * 0.172), X_steel, 'swing', seg=6, bevel=0.002)
        rod('adjbolt%d' % s, (A[0] - 0.075, A[1], s * 0.142), (A[0] - 0.047, A[1], s * 0.142), 0.005, X_steel, 'swing', seg=6)
    sweep('armbridge', [(-0.40, 0.45, -0.138), (-0.40, 0.45, 0.138)], 0.032, 0.046, X_swing, 'swing', e=4.6, ring=16)
    sweep('armbridge_web', [(-0.40, 0.395, -0.075), (-0.40, 0.395, 0.075)], 0.02, 0.018, X_swing, 'swing', e=4.0, ring=12)
    cyl('axleR', 0.0115, 0.36, (A[0], A[1], 0), X_steel, 'swing', seg=12, bevel=0)
    # rear caliper above the axle on the right, on a bracket that rides on the axle and is held by a torque stay to the arm
    RCA = math.radians(112)
    plate('rcarrier', hull(circ(A[0], A[1], 0.032) + circ(*pol(A, 0.1, RCA)[:2], 0.022)), 0.008, X_cast, 'swing', off=0.108, bevel=0.002)
    plate('rcaliper', hull(circ(*pol(A, 0.112, RCA - 0.16)[:2], 0.027) + circ(*pol(A, 0.112, RCA + 0.16)[:2], 0.027)), 0.046, M_cal, 'swing', off=0.092, bevel=0.008)
    rod('rtorque', (A[0] + 0.03, A[1] + 0.045, 0.125), (-0.62, 0.42, 0.125), 0.006, X_steel, 'swing', seg=8)

    # ---- rear suspension: one shock behind the engine, worked through a linkage (rising rate). The rocker turns on the frame's lower cross member (LF)
    # and carries the shock's lower eye (S1); two dog bones tie its other eye (RK2) to the swingarm under the bridge (RK0). Rocker and dog bones are
    # assemblies of their own ('link', 'rod'): the game solves the four-bar every frame (js/models.js, SPRUNG.linkage - same four points).
    RK0, RK2, LF = (-0.385, 0.395, 0.0), (-0.189, 0.30, 0.0), (-0.135, 0.345, 0.0)
    ASM.setdefault('link', []); ASM.setdefault('rod', [])
    for s in (-1, 1):
        plate('rocker%d' % s, hull(circ(LF[0], LF[1], 0.019, 14) + circ(S1[0], S1[1], 0.018, 14) + circ(RK2[0], RK2[1], 0.016, 14)), 0.007, X_cast, 'link', off=s * 0.021, bevel=0.002)
        rod('dogbone%d' % s, (RK2[0], RK2[1], s * 0.041), (RK0[0], RK0[1], s * 0.041), [0.011, 0.0085, 0.0085, 0.011], X_alu, 'rod', seg=10)
        plate('rk_lug%d' % s, hull(circ(RK0[0], RK0[1], 0.017, 12) + circ(-0.39, 0.44, 0.02, 12)), 0.006, X_swing, 'swing', off=s * 0.032, bevel=0.0015)
    for (c, r, w, asm) in ((LF, 0.009, 0.082, 'link'), (S1, 0.009, 0.06, 'link'), (RK2, 0.008, 0.098, 'link'), (RK0, 0.008, 0.098, 'swing')): cyl('rk_pin%.3f' % c[0], r, w, (c[0], c[1], 0), X_steel, asm, seg=10, bevel=0.0015)
    sd = (S1[0] - S0[0], S1[1] - S0[1]); sl = math.hypot(*sd)
    def shp(f): return (S0[0] + sd[0] * f, S0[1] + sd[1] * f, 0.0)
    cyl('shk_eyeT', 0.015, 0.036, S0, X_steel, 'body', seg=14, bevel=0.002); cyl('shk_eyeB', 0.014, 0.036, S1, X_steel, 'swing', seg=14, bevel=0.002)
    rod('shk_body', shp(0.05), shp(0.52), [0.024, 0.027, 0.027, 0.027], X_shock, 'shockU', seg=18)
    rod('shk_shaft', shp(0.28), shp(0.95), 0.0085, C_chrome, 'shockL', seg=14)
    rod('shk_collarT', shp(0.12), shp(0.155), 0.042, X_dark, 'shockU', seg=22); rod('shk_collarB', shp(0.85), shp(0.885), 0.04, X_dark, 'shockL', seg=22)
    coil('shk_spring', shp(0.155), shp(0.85), 0.034, 0.007, 8.5, M_spring, 'spring')
    rod('shk_res', (S0[0] - 0.06, S0[1] - 0.01, -0.052), (S0[0] - 0.115, S0[1] - 0.13, -0.052), 0.021, X_shock, 'shockU', seg=16)
    rod('shk_resneck', (S0[0] - 0.012, S0[1] - 0.014, -0.012), (S0[0] - 0.064, S0[1] - 0.02, -0.052), 0.01, X_shock, 'shockU', seg=10)
    # the remote preload adjuster: a knob on a hose, clamped to the left seat rail
    cyl('preload', 0.022, 0.03, (-0.30, 0.79, -0.15), X_dark, 'body', axis='z', seg=16, bevel=0.003)
    tube('preload_hose', [(-0.30, 0.79, -0.135), (-0.25, 0.81, -0.07), (-0.16, 0.81, -0.03), (S0[0] - 0.02, S0[1] - 0.03, -0.03)], 0.005, M_rubber, 'body', seg=6, smooth=4)

    # ---- fork: 43 mm upside-down KYB, 210 mm travel. Gold outer tubes in two clamps, long chrome stanchions, black cast axle lugs, fork guards later
    FORKO = {}
    for s in (-1, 1):
        z = s * FZ
        FORKO[s] = tube('forkO%d' % s, [fp(0.37, z), fp(0.59, z), fp(0.63, z), fp(0.89, z)], [0.0335, 0.0335, 0.0298, 0.0298], X_gold, 'front', seg=22)
        rod('forkseal%d' % s, fp(0.358, z), fp(0.372, z), 0.031, M_dark, 'front', seg=22)
        rod('forkcap%d' % s, fp(0.89, z), fp(0.902, z), [0.026, 0.023], X_alu, 'front', seg=18)
        rod('forkadj%d' % s, fp(0.902, z), fp(0.914, z), [0.0125, 0.0125, 0.0105], X_dark, 'front', seg=10)
        rod('forkadjscrew%d' % s, fp(0.914, z), fp(0.917, z), 0.0048, X_steel, 'front', seg=8)
        rod('forkS%d' % s, fp(0.10, z), fp(0.74, z), 0.0215, C_chrome, 'fork', seg=28)
        tube('forkfoot%d' % s, [fp(-0.05, z), fp(-0.036, z), fp(0.03, z), fp(0.12, z), fp(0.135, z)], [0.022, 0.033, 0.034, 0.029, 0.025], X_dark, 'fork', seg=20)
        cyl('axleboss%d' % s, 0.034, 0.05, (F[0], F[1], z), X_dark, 'fork', seg=20, bevel=0.004)
        for k, sv in enumerate((-0.024, 0.024)): cyl('lugbolt%d_%d' % (s, k), 0.0055, 0.016, (fp(sv)[0] + N[0] * 0.036, fp(sv)[1] + N[1] * 0.036, z), X_steel, 'fork', axis='z', seg=8, bevel=0)
        # twin-piston axial caliper behind each leg, on two lugs of the axle lug (two discs: one each side)
        plate('callug%d' % s, hull(circ(F[0], F[1], 0.03) + circ(*pol(F, 0.108, math.radians(150))[:2], 0.013) + circ(*pol(F, 0.108, math.radians(190))[:2], 0.013)), 0.02, X_dark, 'fork', off=s * 0.09, bevel=0.003)
        FCA = (152, 168, 184)
        plate('caliperF%d' % s, hull([q for a in FCA for q in circ(*pol(F, 0.128, math.radians(a))[:2], 0.03)]), 0.046, M_cal, 'fork', off=s * 0.06, bevel=0.008)
        for a in FCA[::2]: cyl('calpist%d_%d' % (s, a), 0.013, 0.008, pol(F, 0.128, math.radians(a), s * 0.085), X_alu, 'fork', seg=12, bevel=0.002)
        box('calbridge%d' % s, (0.03, 0.012, 0.03), pol(F, 0.158, math.radians(168), s * 0.06), M_cal, 'fork', bevel=0.003)
    cyl('axleF', 0.0125, 0.28, (F[0], F[1], 0), X_steel, 'fork', seg=12, bevel=0)
    cyl('axlenutF', 0.019, 0.012, (F[0], F[1], 0.142), X_steel, 'fork', seg=6, bevel=0.002)
    # triple clamps (forged) and stem
    yoke = lambda rt, rs: hull(circ(0, 0, rs) + circ(OFFSET, -FZ, rt) + circ(OFFSET, FZ, rt))
    plate('clampL', yoke(0.046, 0.04), 0.036, X_dark, 'front', origin=sp(0.62), ex=(N[0], N[1], 0), ey=(0, 0, 1), bevel=0.006)
    plate('clampU', yoke(0.044, 0.037), 0.026, X_dark, 'front', origin=sp(0.845), ex=(N[0], N[1], 0), ey=(0, 0, 1), bevel=0.005)
    rod('stem', sp(0.60), sp(0.86), 0.015, X_steel, 'front', seg=12); rod('stemnut', sp(0.856), sp(0.87), 0.021, X_steel, 'front', seg=6)
    for s in (-1, 1):
        for k, sv in enumerate((0.62, 0.845)):
            for dz in ((-0.009, 0.009) if k == 0 else (0.0,)):
                cyl('pinch%d_%d_%.3f' % (s, k, dz), 0.006, 0.02, (fp(sv + dz)[0] + N[0] * 0.048, fp(sv + dz)[1] + N[1] * 0.048, s * FZ), X_steel, 'front', axis='z', seg=8, bevel=0)

    # ---- wire wheels: blue rims, 36 stainless spokes laced three-cross, black hubs, knobby tyres
    def wheel(asm, R, W, rr, hw, c2, hh, fr, discs=(), sprocket=None, rows=22, cols=2):
        cx, cy = c2; c = (cx, cy, 0); Rc = R - KNOB; H = Rc - rr
        # carcass: a round profile; the tread blocks stand on it
        half = [(rr + 0.004, hw - 0.004), (rr + 0.016, hw + 0.004), (rr + 0.2 * H, W * 0.9), (rr + 0.4 * H, W * 0.98), (rr + 0.58 * H, W), (rr + 0.74 * H, W * 0.95), (rr + 0.86 * H, W * 0.82),
                (rr + 0.94 * H, W * 0.6), (rr + 0.985 * H, W * 0.32), (Rc, 0.0)]
        lathe(asm + '_tyre', [(r, -z) for (r, z) in half[:-1]] + [(r, z) for (r, z) in reversed(half)], M_tyre, asm, 72, c, 80)
        tread = [q for q in half if q[0] >= rr + 0.5 * H - 1e-9]
        def rz(z):                                   # radius of the carcass at the lateral position z
            a = abs(z)
            for (r0, z0), (r1, z1) in zip(tread, tread[1:]):
                if z1 - 1e-9 <= a <= z0 + 1e-9: return r0 + (r1 - r0) * (z0 - a) / max(z0 - z1, 1e-9)
            return tread[0][0]
        def slope(z):                                # how much the carcass falls away sideways there (dr/dz)
            return (rz(abs(z) + 0.003) - rz(abs(z) - 0.003)) / 0.006 * math.copysign(1, z)
        def knobs(bm):
            # the pattern of a 50/50 trail tyre: rows of blocks across the tread, by turns a centre block with two shoulder blocks and two
            # intermediate blocks, the next row half a step on. Each block is a shallow frustum standing square on the carcass, its top a little
            # smaller than its foot (u along the circumference, v across; the shoulder blocks lean out with the carcass).
            for k in range(rows):
                th0 = k / rows * 6.2832
                if cols == 2: lay = [(0.0, 0.015, 0.014), (-0.74, 0.012, 0.012), (0.74, 0.012, 0.012)] if k % 2 == 0 else [(-0.37, 0.013, 0.013), (0.37, 0.013, 0.013)]
                else: lay = [(0.0, 0.017, 0.017), (-0.76, 0.015, 0.016), (0.76, 0.015, 0.016)] if k % 2 == 0 else [(-0.38, 0.016, 0.016), (0.38, 0.016, 0.016)]
                for (f, du, dv) in lay:
                    z0 = f * W; r0 = rz(z0) - 0.002; sl = slope(z0); L = math.hypot(1, sl); tr, tz = sl / L, 1 / L; nr, nz = 1 / L, -sl / L      # tangent across and normal, in (radial, lateral)
                    def P(u, v, h):
                        rho = r0 + tr * v + nr * h; zz = z0 + tz * v + nz * h; th = th0 + u / rho
                        return bm.verts.new(V(cx + rho * math.cos(th), cy + rho * math.sin(th), zz))
                    hb = KNOB + 0.002; sh = 0.74
                    b = [P(-du, -dv, 0), P(du, -dv, 0), P(du, dv, 0), P(-du, dv, 0)]; t = [P(-du * sh, -dv * sh, hb), P(du * sh, -dv * sh, hb), P(du * sh, dv * sh, hb), P(-du * sh, dv * sh, hb)]
                    bm.faces.new(t)
                    for i in range(4): bm.faces.new([b[i], b[(i + 1) % 4], t[(i + 1) % 4], t[i]])
        many(asm + '_knobs', M_tyre, asm, knobs, 70)
        # rim: the lips either side, and the well between them that one sees through the spokes
        rim = [(rr + 0.019, hw + 0.002), (rr + 0.02, hw + 0.0075), (rr + 0.012, hw + 0.011), (rr - 0.002, hw + 0.0105), (rr - 0.011, hw * 0.94), (rr - 0.017, hw * 0.55), (rr - 0.0215, hw * 0.22), (rr - 0.022, 0.0)]
        lathe(asm + '_rim', [(r, -z) for (r, z) in rim[:-1]] + [(r, z) for (r, z) in reversed(rim)], G_rim, asm, 72, c, 50)
        # hub: a spool with a flange each side for the spokes
        hub = [(0.017, hh + 0.016), (0.026, hh + 0.014), (0.03, hh + 0.006), (fr, hh + 0.004), (fr, hh - 0.003), (0.033, hh - 0.012), (0.028, hh * 0.5), (0.027, 0.0)]
        lathe(asm + '_hub', [(r, -z) for (r, z) in hub[:-1]] + [(r, z) for (r, z) in reversed(hub)], M_hub, asm, 36, c, 40)
        # spokes: 18 from each flange, alternately leading and trailing, to rim holes 10 degrees apart; a nipple at each
        rs = rr - 0.02
        def lace(bm, nip):
            for sgn in (-1, 1):
                for j in range(18):
                    th = math.radians(20 * j + (10 if sgn > 0 else 0)); lead = 1 if j % 2 == 0 else -1; tr = th + lead * math.radians(60)
                    a = (cx + (fr - 0.004) * math.cos(th), cy + (fr - 0.004) * math.sin(th), sgn * (hh + (0.004 if lead > 0 else -0.003)))
                    b = (cx + rs * math.cos(tr), cy + rs * math.sin(tr), sgn * hw * 0.16)
                    d = Vector(b) - Vector(a); L = d.length; d.normalize(); m = tuple(Vector(b) - d * 0.016)
                    if nip: bm_tube(bm, m, tuple(Vector(b) + d * 0.004), [0.0042, 0.0036], 6)
                    else: bm_tube(bm, a, m, 0.0021, 5, caps=False)
        many(asm + '_spokes', X_spoke, asm, lambda bm: lace(bm, False), 80); many(asm + '_nipples', X_alu, asm, lambda bm: lace(bm, True), 60)
        for di, (ro, ri, z, nb) in enumerate(discs):
            # wave disc: the outer edge swings in and out eight times round, the inner edge is scalloped between the buttons; two rings of drillings
            outer = [pol(c2, ro - 0.007 * (0.5 - 0.5 * math.cos(8 * k / 96 * 6.2832)), k / 96 * 6.2832)[:2] for k in range(96)]
            inner = [pol(c2, ri + 0.004 * (0.5 - 0.5 * math.cos(nb * k / 60 * 6.2832)), k / 60 * 6.2832)[:2] for k in range(60)]
            holes = [circ(*pol(c2, ri + (ro - ri) * f, (k + (0.5 if f > 0.5 else 0.0) + f * 0.6) / n * 6.2832)[:2], 0.0042, 7) for (f, n) in ((0.32, 24), (0.68, 24)) for k in range(n)]
            cutplate(asm + '_disc%d' % di, outer, [inner] + holes, 0.0048, M_disc, asm, off=z)
            rc0, rc1 = fr + 0.012, ri + 0.004; star = []
            for k in range(nb):
                a0 = k / nb * 6.2832
                star += [pol(c2, rc1, a0 - 0.085)[:2], pol(c2, rc1, a0 + 0.085)[:2], pol(c2, rc0 + 0.02, a0 + 0.5 / nb * 6.2832 - 0.16)[:2], pol(c2, rc0 + 0.02, a0 + 0.5 / nb * 6.2832 + 0.16)[:2]]
            cutplate(asm + '_carrier%d' % di, star, [circ(cx, cy, rc0 - 0.01, 28)], 0.0055, X_dark, asm, off=z + math.copysign(0.0045, -z))
            many(asm + '_buttons%d' % di, X_alu, asm, lambda bm: [bm_tube(bm, pol(c2, ri + 0.002, k / nb * 6.2832, z - 0.005), pol(c2, ri + 0.002, k / nb * 6.2832, z + 0.005), 0.0062, 8) for k in range(nb)], 50)
            lathe(asm + '_dcone%d' % di, [(0.03, math.copysign(hh + 0.004, z)), (rc0 - 0.008, z + math.copysign(0.004, -z)), (rc0 - 0.008, z + math.copysign(0.009, -z)), (0.03, math.copysign(hh - 0.002, z))], X_dark, asm, 28, c, 40)
        if sprocket:
            z, nt, rp = sprocket; teeth = [pol(c2, rp + (0.0052 if k % 2 else -0.0035), k / (2 * nt) * 6.2832)[:2] for k in range(2 * nt)]
            cutplate(asm + '_sprocket', teeth, [circ(cx, cy, 0.06, 28)] + [circ(*pol(c2, 0.09, (k + 0.5) / 8 * 6.2832)[:2], 0.011, 10) for k in range(8)], 0.007, X_sprocket, asm, off=z)
            # cush-drive hub: a drum behind the sprocket with the rubber dampers inside
            lathe(asm + '_scone', [(0.03, math.copysign(hh + 0.004, z)), (0.07, z + math.copysign(0.005, -z)), (0.07, z + math.copysign(0.012, -z)), (0.03, math.copysign(hh - 0.002, z))], M_hub, asm, 28, c, 40)
            many(asm + '_spb', X_steel, asm, lambda bm: [bm_tube(bm, pol(c2, 0.066, k / 6 * 6.2832, z - 0.006), pol(c2, 0.066, k / 6 * 6.2832, z + 0.006), 0.0055, 6) for k in range(6)], 40)
    wheel('wheelF', RF, WF, RIMF, 0.046, F, 0.03, 0.04, discs=((0.141, 0.112, -0.058, 6), (0.141, 0.112, 0.058, 6)), rows=34, cols=2)
    wheel('wheelR', RR, WR, RIMR, 0.07, A, 0.052, 0.048, discs=((0.1225, 0.095, 0.082, 5),), sprocket=(CHZ, 46, 0.117), rows=30, cols=3)

# ================================================================== STAGE 2: engine, cooling, exhaust, final drive, skid plate
if 'engine' in STAGES:
    X_case = mat('X_tncase', '1e2024'); G_cover = mat('G_tncover', '17181b'); X_cyl = mat('X_tncyl', '26282c'); X_pipe = mat('X_tnpipe', 'b6b1a6'); X_can = mat('X_tncan', 'c3c6c9')
    X_case2 = mat('X_tncase2', '2a2c31'); M_seam = mat('M_tnseam', '0c0c0d'); M_core = mat('M_tncore', '101113'); M_bore = mat('M_bore', '050506'); X_skid = mat('X_tnskid', 'b4b8bd')
    # CP2: a liquid-cooled 689 cc parallel twin, the cylinders leaning 18 degrees forward. Crank ahead, gearbox behind it, output shaft just ahead of the swingarm pivot.
    EC = (0.10, 0.455); TILT = math.radians(18); ED = (math.sin(TILT), math.cos(TILT)); EP = (math.cos(TILT), -math.sin(TILT))      # crank centre, cylinder axis, forward normal
    def ept(u, v=0.0, z=0.0): return (EC[0] + ED[0] * u + EP[0] * v, EC[1] + ED[1] * u + EP[1] * v, z)
    SPR = (-0.105, 0.455); CL = (-0.03, 0.44); WP = (0.185, 0.385)                                                                 # output sprocket, clutch centre, water pump
    # crankcase: black, one casting as wide as the cradle allows; the two halves meet on the centre line - a seam all the way round
    CASE = hull(circ(EC[0], EC[1], 0.108) + circ(-0.05, 0.445, 0.095) + circ(-0.11, 0.40, 0.06) + circ(0.0, 0.335, 0.055) + circ(0.17, 0.355, 0.05))
    plate('crankcase', CASE, 0.29, X_case, 'body', bevel=0.014, seg=3)
    plate('sump', hull(circ(0.0, 0.31, 0.03, 12) + circ(0.15, 0.31, 0.03, 12)), 0.19, X_case, 'body', bevel=0.01)
    plate('caseseam', hull(circ(EC[0], EC[1], 0.1092) + circ(-0.05, 0.445, 0.0962) + circ(-0.11, 0.40, 0.0612) + circ(0.0, 0.335, 0.0562) + circ(0.17, 0.355, 0.0512)), 0.0028, M_seam, 'body', bevel=0)
    # right side: the clutch cover (a big round boss with a machined rim), the water pump ahead of it low down; left: the generator cover on the crank
    plate('coverR', hull(circ(CL[0], CL[1], 0.108) + circ(WP[0], WP[1], 0.054) + circ(0.10, 0.345, 0.045)), 0.014, X_case2, 'body', off=0.152, bevel=0.004)
    plate('coverR_seam', hull(circ(CL[0], CL[1], 0.1092) + circ(WP[0], WP[1], 0.0552) + circ(0.10, 0.345, 0.0462)), 0.002, M_seam, 'body', off=0.146, bevel=0)
    plate('coverL', hull(circ(EC[0], EC[1], 0.098) + circ(0.0, 0.36, 0.045) + circ(-0.04, 0.44, 0.05)), 0.014, X_case2, 'body', off=-0.152, bevel=0.004)
    plate('coverL_seam', hull(circ(EC[0], EC[1], 0.0992) + circ(0.0, 0.36, 0.0462) + circ(-0.04, 0.44, 0.0512)), 0.002, M_seam, 'body', off=-0.146, bevel=0)
    many('coverbolts', X_steel, 'body', lambda bm: [bm_tube(bm, (x, y, sg * 0.157), (x, y, sg * 0.163), 0.0048, 6) for (sg, pts) in
          ((1, [pol(CL, 0.1, math.radians(a))[:2] for a in (60, 100, 140, 185, 230, 275)] + [pol(WP, 0.047, math.radians(a))[:2] for a in (-60, 10, 70)] + [(0.10, 0.31), (0.05, 0.325)]),
           (-1, [pol(EC, 0.09, math.radians(a))[:2] for a in (10, 60, 110, 160, 215, 260)] + [(0.0, 0.33), (-0.05, 0.40)])) for (x, y) in pts], 40)
    lathe('clutchcover', [(0.09, 0.158), (0.09, 0.168), (0.083, 0.172), (0.074, 0.186), (0.045, 0.193), (0.0, 0.194)], G_cover, 'body', 36, (CL[0], CL[1], 0), 40)
    lathe('clutchrim', [(0.094, 0.158), (0.094, 0.1645), (0.09, 0.168)], X_dark, 'body', 36, (CL[0], CL[1], 0), 40)
    many('clutchbolts', X_steel, 'body', lambda bm: [bm_tube(bm, pol(CL, 0.085, (k + 0.5) / 7 * 6.2832, 0.168), pol(CL, 0.085, (k + 0.5) / 7 * 6.2832, 0.176), 0.0046, 6) for k in range(7)], 40)
    lathe('waterpump', [(0.042, 0.158), (0.042, 0.176), (0.034, 0.184), (0.0, 0.185)], X_case, 'body', 24, (WP[0], WP[1], 0), 40)
    lathe('oilfilter', [(0.032, 0.158), (0.032, 0.185), (0.026, 0.19), (0.0, 0.19)], X_dark, 'body', 18, (0.13, 0.345, 0), 40)
    lathe('gencover', [(0.082, -0.158), (0.082, -0.17), (0.07, -0.186), (0.035, -0.193), (0.0, -0.193)], G_cover, 'body', 32, (EC[0], EC[1], 0), 40)
    lathe('genrim', [(0.086, -0.158), (0.086, -0.1645), (0.082, -0.168)], X_dark, 'body', 32, (EC[0], EC[1], 0), 40)
    many('genbolts', X_steel, 'body', lambda bm: [bm_tube(bm, pol(EC, 0.075, k / 6 * 6.2832, -0.168), pol(EC, 0.075, k / 6 * 6.2832, -0.176), 0.0045, 6) for k in range(6)], 40)
    lathe('sprocketF', [(0.012, CHZ - 0.0055), (0.0335, CHZ - 0.0045), (0.0335, CHZ + 0.0035), (0.012, CHZ + 0.0045)], X_steel, 'body', 20, (SPR[0], SPR[1], 0), 30)
    plate('sprocketguard', hull(circ(SPR[0], SPR[1], 0.058) + circ(SPR[0] + 0.05, SPR[1] + 0.03, 0.032)), 0.01, M_black, 'body', off=CHZ - 0.02, bevel=0.004)
    # the twin block, head and cam cover, stacked up the tilted cylinder axis; joint lines as thin dark bands; the cam chain tunnel on the right
    sweep('cylinder', [ept(0.09), ept(0.205)], 0.128, 0.068, X_cyl, 'body', e=4.5, ring=24)
    for (u, w, h) in ((0.098, 0.138, 0.078), (0.205, 0.131, 0.071), (0.312, 0.134, 0.08)): sweep('joint%.3f' % u, [ept(u - 0.0014), ept(u + 0.0014)], w, h, M_seam, 'body', e=4.6, ring=24)
    sweep('cylbase', [ept(0.083), ept(0.098)], 0.137, 0.077, X_case, 'body', e=5.0, ring=24)
    sweep('head', [ept(0.205), ept(0.22), ept(0.30), ept(0.312)], [0.13, 0.138, 0.138, 0.132], [0.07, 0.084, 0.084, 0.078], X_cyl, 'body', e=4.5, ring=24)
    sweep('camcover', [ept(0.312), ept(0.322), ept(0.35), ept(0.362)], [0.128, 0.13, 0.126, 0.11], [0.076, 0.079, 0.074, 0.058], G_cover, 'body', e=4.0, ring=24)
    sweep('camtunnel', [ept(0.06, 0.0, 0.136), ept(0.30, 0.0, 0.142)], 0.013, 0.032, X_cyl, 'body', e=5.0, ring=12)
    many('headbolts', X_steel, 'body', lambda bm: [bm_tube(bm, ept(0.312, v, z), ept(0.321, v, z), 0.006, 6) for v in (-0.066, 0.066) for z in (-0.095, 0.0, 0.095)], 40)
    # starter motor across the top of the gearbox, behind the block
    cyl('starter', 0.032, 0.12, (-0.03, 0.57, -0.02), X_dark, 'body', axis='z', seg=18, bevel=0.004); cyl('starter_end', 0.028, 0.02, (-0.03, 0.57, -0.088), G_cover, 'body', axis='z', seg=18, bevel=0.004)
    # intake: two throttle bodies out of the back of the head, rubber boots up into the airbox under the tank
    for s in (-1, 1):
        z = s * 0.045
        rod('throttlebody%d' % s, ept(0.27, -0.075, z), ept(0.30, -0.16, z), [0.028, 0.027, 0.027, 0.028], X_dark, 'body', seg=16)
        rod('intakeboot%d' % s, ept(0.30, -0.16, z), ept(0.335, -0.235, z), [0.031, 0.034, 0.036, 0.04], M_rubber, 'body', seg=16)
        box('injector%d' % s, (0.02, 0.046, 0.02), ept(0.32, -0.12, z + s * 0.02), X_dark, 'body', rot=(0, 0, -0.5), bevel=0.004)
        rod('exhport%d' % s, ept(0.255, 0.07, z), ept(0.26, 0.095, z), 0.027, X_cyl, 'body', seg=16)
    # the engine hangs in the frame: head stays to the spars, front mounts to the down tubes, the pivot plates behind
    for sg in (-1, 1):
        cutplate('headstay%d' % sg, hull(circ(*ept(0.30, -0.06)[:2], 0.016, 12) + circ(0.08, 0.90, 0.016, 12) + circ(0.01, 0.87, 0.014, 12)), [circ(0.06, 0.85, 0.011, 10)], 0.006, FRAME, 'body', off=sg * 0.11)
        plate('mountF%d' % sg, hull(circ(0.46, 0.50, 0.016, 12) + circ(0.26, 0.47, 0.015, 12)), 0.006, FRAME, 'body', off=sg * 0.1, bevel=0.0015)
        plate('mountB%d' % sg, hull(circ(-0.08, 0.288, 0.014, 12) + circ(-0.06, 0.315, 0.013, 12)), 0.006, FRAME, 'body', off=sg * 0.12, bevel=0.0015)
    for (x, y, w) in ((0.26, 0.47, 0.21), (-0.06, 0.315, 0.25), (ept(0.30, -0.06)[0], ept(0.30, -0.06)[1], 0.23)): cyl('mountpin%.2f' % x, 0.0065, w, (x, y, 0), X_steel, 'body', seg=8, bevel=0)

    # ---- cooling: one wide radiator in front of the block, behind the down tubes, leaning back a little; a fan behind it on the left; hoses to pump and head
    RZ = math.radians(-8); crz, srz = math.cos(RZ), math.sin(RZ); RO = (0.435, 0.70, 0.0)
    def rpt(lx, ly, dz=0.0): return (RO[0] + lx * crz - ly * srz, RO[1] + lx * srz + ly * crz, RO[2] + dz)      # a point in the radiator's own (tilted) frame
    box('rad_core', (0.03, 0.25, 0.30), RO, M_core, 'body', rot=(0, 0, RZ), bevel=0.002)
    for k, ly in enumerate((0.135, -0.135)): box('rad_tank%d' % k, (0.038, 0.026, 0.31), rpt(0, ly), X_dark, 'body', rot=(0, 0, RZ), bevel=0.006)
    many('rad_fins', X_alu, 'body', lambda bm: [bm_tube(bm, rpt(fx, -0.112 + 0.0175 * k, -0.148), rpt(fx, -0.112 + 0.0175 * k, 0.148), 0.0016, 4) for fx in (0.0165, -0.0165) for k in range(14)], 80)
    lathe('rad_fan', [(0.0, 0.0), (0.085, 0.0), (0.085, 0.02), (0.07, 0.03), (0.0, 0.03)], M_black, 'body', 32, (0.0, 0.0, 0.0), 40)
    bpy.data.objects[OBJPRE + 'rad_fan'].matrix_world = Matrix.Translation(V(*rpt(-0.03, -0.02, -0.07))) @ Matrix.Rotation(math.pi / 2, 4, 'Y') @ Matrix.Rotation(RZ, 4, 'Y')
    cyl('rad_cap', 0.017, 0.018, rpt(0.0, 0.155, 0.09), X_alu, 'body', axis='y', seg=14, bevel=0.003)
    tube('hose_pump', [(WP[0] + 0.02, WP[1] + 0.032, 0.17), (0.30, 0.43, 0.17), (0.39, 0.5, 0.16), (0.41, 0.56, 0.15)], 0.013, M_rubber, 'body', seg=10, smooth=6)
    tube('hose_head', [ept(0.28, 0.06, -0.06), (0.35, 0.77, -0.08), (0.40, 0.82, -0.10), (0.42, 0.835, -0.11)], 0.013, M_rubber, 'body', seg=10, smooth=6)
    rod('rad_bottle', (0.46, 0.57, 0.17), (0.47, 0.68, 0.17), 0.025, mat('M_tnbottle', 'd5d3c6'), 'body', seg=14)

    # ---- exhaust: two headers out of the front of the head, swinging down and round the right of the block into a collector; a pre-chamber under the
    # swingarm pivot on the right, then the tail pipe climbs behind the rider's leg to a stainless silencer under the seat, pointing up and back
    HD = {}
    for s in (-1, 1):
        E0 = ept(0.26, 0.095, s * 0.045)
        HD[s] = [E0, (0.33, 0.6, 0.06 + s * 0.045), (0.34, 0.5, 0.11 + s * 0.03), (0.30, 0.40, 0.16 + s * 0.012), (0.20, 0.33, 0.185), (0.06, 0.29, 0.19)]
        tube('header%d' % s, HD[s], [0.019, 0.019, 0.019, 0.0195, 0.02, 0.02], X_pipe, 'body', seg=16, smooth=8)
        rod('hdr_flange%d' % s, E0, (E0[0] + EP[0] * 0.012, E0[1] + EP[1] * 0.012, E0[2]), 0.028, X_steel, 'body', seg=16)
    tube('collector', [(0.06, 0.29, 0.19), (-0.06, 0.285, 0.195), (-0.16, 0.30, 0.198)], [0.026, 0.028, 0.03], X_pipe, 'body', seg=18, smooth=4)
    PC0, PC1 = (-0.17, 0.30, 0.198), (-0.40, 0.325, 0.205)
    sweep('prechamber', [PC0, (-0.20, 0.303, 0.199), (-0.37, 0.322, 0.204), PC1], [0.03, 0.055, 0.055, 0.03], [0.03, 0.06, 0.06, 0.03], X_pipe, 'body', e=2.4, ring=22, smooth=3)
    tube('tailpipe', [PC1, (-0.46, 0.36, 0.205), (-0.52, 0.47, 0.21), (-0.51, 0.60, 0.215), (-0.465, 0.685, 0.215)], [0.026, 0.026, 0.027, 0.028, 0.028], X_pipe, 'body', seg=16, smooth=6)
    C0, C1 = (-0.46, 0.69, 0.215), (-0.86, 0.875, 0.19); cd = Vector(C1) - Vector(C0); cl = cd.length; cd.normalize()
    def cpt(f): return tuple(Vector(C0) + cd * (cl * f))
    sweep('can_cone', [cpt(0.0), cpt(0.12)], [0.03, 0.05], [0.03, 0.066], X_can, 'body', e=[2.0, 2.8], ring=24)
    CAN = sweep('can', [cpt(0.12), cpt(0.92)], 0.05, 0.066, X_can, 'body', e=2.8, ring=24)
    sweep('can_band0', [cpt(0.125), cpt(0.155)], 0.0515, 0.0675, X_dark, 'body', e=2.8, ring=24); sweep('can_band1', [cpt(0.85), cpt(0.88)], 0.0515, 0.0675, X_dark, 'body', e=2.8, ring=24)
    sweep('can_end', [cpt(0.92), cpt(0.97), cpt(1.0)], [0.05, 0.046, 0.034], [0.066, 0.06, 0.044], G_cover, 'body', e=[2.8, 2.6, 2.2], ring=24, caps=False)
    spin('can_outlet', cpt(0.94), cpt(1.012), [(0.0, 0.0), (0.0, 0.02), (1.0, 0.02), (1.0, 0.024), (0.86, 0.024)], M_bore, 'body', seg=18)
    spin('can_tip', cpt(0.985), cpt(1.016), [(0.0, 0.029), (1.0, 0.026), (1.0, 0.0205), (0.0, 0.0205)], X_steel, 'body', seg=18)
    # heat shields: a black shell over the tail pipe where the leg passes, a perforated guard along the silencer's inner side
    sweep('heatshield', [(-0.47, 0.40, 0.236), (-0.535, 0.49, 0.242), (-0.52, 0.60, 0.246)], 0.006, 0.034, G_black, 'body', e=3.0, ring=10, smooth=4)
    plate('can_bracket', hull(circ(-0.55, 0.883, 0.014, 10) + circ(*cpt(0.45)[:2], 0.014, 10)), 0.005, FRAME, 'body', off=0.125, bevel=0.0015)
    rod('can_stud', (cpt(0.45)[0], cpt(0.45)[1], 0.12), (cpt(0.45)[0], cpt(0.45)[1], 0.16), 0.007, X_steel, 'body', seg=8)
    plate('can_bracket2', hull(circ(-0.84, 0.91, 0.013, 10) + circ(*cpt(0.9)[:2], 0.013, 10)), 0.005, FRAME, 'body', off=0.11, bevel=0.0015)
    rod('can_stud2', (cpt(0.9)[0], cpt(0.9)[1], 0.105), (cpt(0.9)[0], cpt(0.9)[1], 0.145), 0.007, X_steel, 'body', seg=8)

    # ---- final drive: chain round both sprockets (a stand-in here, the game draws it link by link), slider on the arm, guide ahead of the sprocket, a guard on top
    r1, r2 = 0.0365, 0.117; dx, dy = SPR[0] - A[0], SPR[1] - A[1]; Dc = math.hypot(dx, dy); phi = math.atan2(dy, dx); al = math.acos((r2 - r1) / Dc); loop = []
    for k in range(21): loop.append(pol(A, r2, phi + al + (2 * math.pi - 2 * al) * k / 20, CHZ))
    for k in range(13): loop.append(pol(SPR, r1, phi - al + 2 * al * k / 12, CHZ))
    loop.append(loop[0])
    sweep('chain', loop, 0.0085, 0.0062, X_chain, 'swing', e=4.0, ring=8, caps=False)['noexport'] = 1
    sweep('chainslider', [(-0.21, 0.527, -0.135), (-0.30, 0.52, -0.137), (-0.40, 0.498, -0.139)], 0.014, 0.007, M_black, 'swing', e=3.0, ring=10, smooth=3)
    plate('chainguide', [(-0.66, 0.30), (-0.60, 0.30), (-0.59, 0.258), (-0.665, 0.244)], 0.03, M_black, 'swing', off=CHZ - 0.003, bevel=0.005)
    plate('guidemount', [(-0.64, 0.36), (-0.605, 0.36), (-0.60, 0.296), (-0.645, 0.296)], 0.006, X_swing, 'swing', off=-0.125, bevel=0.0015)
    rows = [[(x, y + 0.012, CHZ - 0.034), (x, y + 0.026, CHZ - 0.02), (x, y + 0.03, CHZ), (x, y + 0.026, CHZ + 0.02)] for (x, y) in ((-0.30, 0.525), (-0.45, 0.50), (-0.60, 0.46), (-0.72, 0.43))]
    panel('chainguard', tight(rows, 0.2), 0.003, M_black, 'swing')

    # ---- skid plate: aluminium, from under the down tubes' feet back below the whole engine, its sides turned up round the cradle rails
    # (rally style: it reaches up the sides of the cases, with three slots cut into each flank ahead of the pegs)
    SK = [(0.49, 0.40, 0.10, 0.0), (0.45, 0.30, 0.13, 0.04), (0.30, 0.265, 0.15, 0.10), (0.10, 0.258, 0.155, 0.11), (-0.08, 0.265, 0.15, 0.1), (-0.20, 0.30, 0.14, 0.07), (-0.27, 0.34, 0.13, 0.03)]
    panel('skidplate', tight([[(x, y + h * 1.9, -w), (x, y + h * 0.6, -w * 0.92), (x, y, -w * 0.5), (x, y, 0.0), (x, y, w * 0.5), (x, y + h * 0.6, w * 0.92), (x, y + h * 1.9, w)] for (x, y, w, h) in SK], 0.15), 0.004, X_skid, 'body')
    for sg in (-1, 1): many('skidslots%d' % sg, M_bore, 'body', lambda bm: [bm_tube(bm, (0.30 - 0.0 * k, 0.40 - 0.03 * k, sg * 0.147), (0.14, 0.39 - 0.03 * k, sg * 0.152), 0.006, 4) for k in range(3)], 40)
    bolts('skidbolts', [(0.40, 0.30 + 0.025, s * 0.125) for s in (-1, 1)] + [(-0.10, 0.268 + 0.03, s * 0.142) for s in (-1, 1)], 0.006, 0.008, X_steel, 'body', axis=(0, 0.3, 0.95), seg=8)


# ================================================================== STAGE 3: bodywork
# Rally-raid Ténéré: a tall, narrow black tower with four LED lights under a very tall clear screen, white number cheeks either side of it, the blue
# tank shroud running from the tower back to the seat with one hard crease along its lower edge, a white lower shroud with louvres, a black panel
# over the engine, a long flat seat high above the engine, blue and white tail panels and an upswept rear fender. Every panel is a flat facet with
# a slight belly, the way the real bike's plastics are creased. Badges and word marks are left off.
if 'body' in STAGES:
    M_seat = mat('M_tnseat', '1a1b1e'); S_screen = mat('S_tnscreen', 'dfe7ee'); S_screen.diffuse_color = (*lin('dfe7ee'), 0.18); G_lens = mat('G_tnlens', 'e9f1f8'); L_tail = mat('L_tntail', 'ff2a1e')
    G_amber = mat('G_tnamber', 'ff9a1a'); G_glass = mat('G_tnglass', '0b0c10'); G_white = mat('G_tnwhite', 'eef0ee'); X_plate = mat('X_tnplate', 'e8e9e6')
    def lerp(a, b, n=5): return [tuple(a[k] + (b[k] - a[k]) * i / (n - 1) for k in range(3)) for i in range(n)]
    def facet(name, a, b, c, d, m, asm, sg, bulge=0.01, th=0.005):
        """a creased plastic panel: the quad a (front top) - b (rear top) - c (rear bottom) - d (front bottom), straight edges, bellied out a little"""
        return panel(name, tight([[side(q, sg) for q in row] for row in coons(lerp(a, b), lerp(d, c), lerp(a, d), lerp(b, c), bulge)], 0.08), th, m, asm, subsurf=1)
    # ---- tank cover: blue, flat on top, the big rally filler ahead of the seat; it runs up to the tower in front
    loft('tank', [dict(x=0.47, y=1.045, w=0.045, ht=0.022, hb=0.04, e=2.8), dict(x=0.36, y=1.04, w=0.135, ht=0.03, hb=0.10, e=3.6), dict(x=0.22, y=1.02, w=0.18, ht=0.032, hb=0.14, e=4.0),
                  dict(x=0.06, y=0.997, w=0.175, ht=0.03, hb=0.13, e=3.8), dict(x=-0.06, y=0.972, w=0.125, ht=0.022, hb=0.09, e=3.2), dict(x=-0.12, y=0.962, w=0.085, ht=0.012, hb=0.05, e=2.6)], G_blue, 'body', ring=22, subsurf=2)
    cyl('fuelcap', 0.04, 0.016, (0.27, 1.056, 0), M_black, 'body', axis='y', seg=24, bevel=0.004); cyl('fuelcap_top', 0.03, 0.008, (0.27, 1.067, 0), X_alu, 'body', axis='y', seg=20, bevel=0.002)
    bolts('fuelcapbolts', [(0.27 + 0.035 * math.cos(k / 6 * 6.2832 + 0.3), 1.064, 0.035 * math.sin(k / 6 * 6.2832 + 0.3)) for k in range(6)], 0.003, 0.004, X_steel, 'body', axis=(0, 1, 0))
    # airbox and the boxes under the seat: black, they fill the frame between the rails
    loft('airbox', [dict(x=-0.02, y=0.84, w=0.09, ht=0.06, hb=0.08, e=3.4), dict(x=-0.15, y=0.83, w=0.1, ht=0.03, hb=0.09, e=3.6), dict(x=-0.35, y=0.82, w=0.1, ht=0.035, hb=0.07, e=3.6), dict(x=-0.52, y=0.845, w=0.085, ht=0.03, hb=0.04, e=3.2)], M_black, 'body', ring=16, subsurf=1)
    # ---- side panels, front: blue shroud from the tower to the seat (creased along its bottom), white lower shroud with louvres, black panel over the engine
    for sg in (-1, 1):
        facet('shroud%d' % sg, (0.49, 1.05, 0.142), (-0.02, 0.985, 0.165), (0.02, 0.83, 0.215), (0.58, 0.86, 0.19), G_blue, 'body', sg, 0.012)
        facet('shroud_low%d' % sg, (0.58, 0.86, 0.19), (0.02, 0.83, 0.215), (0.12, 0.64, 0.175), (0.57, 0.63, 0.165), G_white, 'body', sg, 0.006)
        facet('enginepanel%d' % sg, (0.57, 0.63, 0.165), (0.12, 0.64, 0.175), (0.20, 0.53, 0.15), (0.53, 0.52, 0.14), G_black, 'body', sg, 0.004)
        many('louvres%d' % sg, M_black, 'body', lambda bm: [bm_tube(bm, (0.52, 0.775 - 0.032 * k, sg * (0.186 - 0.004 * k)), (0.40, 0.765 - 0.032 * k, sg * (0.194 - 0.004 * k)), 0.0045, 4) for k in range(3)], 40)
        # ---- tower cheeks: white, flat, carry the start number (js/models.js SPRUNG.tenere.side)
        facet('cheek%d' % sg, (0.575, 1.31, 0.138), (0.47, 1.30, 0.142), (0.465, 1.06, 0.142), (0.585, 1.05, 0.138), G_white, 'body', sg, 0.0, 0.004)
        box('indicatorF%d' % sg, (0.03, 0.022, 0.045), (0.49, 1.075, sg * 0.158), G_amber, 'body', bevel=0.004)
    # ---- rally tower: a narrow black nacelle carried on the frame, flat-faced with the four LED lights (the upper pair the bigger), the dash in its top
    TOW = loft('tower', [dict(x=0.605, y=1.18, w=0.122, ht=0.128, hb=0.128, e=7.0), dict(x=0.59, y=1.18, w=0.134, ht=0.135, hb=0.135, e=7.0), dict(x=0.53, y=1.18, w=0.136, ht=0.135, hb=0.13, e=6.0),
                         dict(x=0.505, y=1.18, w=0.136, ht=0.135, hb=0.125, e=6.0), dict(x=0.49, y=1.18, w=0.136, ht=0.085, hb=0.12, e=5.5), dict(x=0.45, y=1.18, w=0.134, ht=0.08, hb=0.10, e=5.0), dict(x=0.41, y=1.19, w=0.125, ht=0.06, hb=0.07, e=4.0)], G_black, 'body', ring=36, subsurf=0)
    for (y, z, r) in ((1.24, 0.056, 0.04), (1.24, -0.056, 0.04), (1.13, 0.052, 0.034), (1.13, -0.052, 0.034)):
        spin('lampbezel%.3f_%.2f' % (y, z), (0.585, y, z), (0.62, y, z), [(0.0, r + 0.006), (1.0, r + 0.006), (1.0, r)], M_black, 'body', seg=24)
        spin('lampbowl%.3f_%.2f' % (y, z), (0.604, y, z), (0.619, y, z), [(0.0, 0.0), (0.0, r * 0.45), (1.0, r)], C_chrome, 'body', seg=24)
        spin('lamplens%.3f_%.2f' % (y, z), (0.618, y, z), (0.622, y, z), [(0.0, 0.0), (0.0, r), (1.0, r), (1.0, 0.0)], G_lens, 'body', seg=24)
    box('towerstay', (0.14, 0.03, 0.05), (0.47, 1.10, 0), X_dark, 'body', bevel=0.005)
    for sg in (-1, 1): rod('towerstrut%d' % sg, (0.42, 1.04, sg * 0.03), (0.48, 1.26, sg * 0.09), 0.007, X_dark, 'body', seg=8)
    # ---- screen: very tall and clear, on the tower's top edge, raked back; two struts hold its middle
    rows = []
    for (x, y, w, c) in ((0.58, 1.31, 0.15, 0.02), (0.54, 1.40, 0.15, 0.02), (0.49, 1.50, 0.145, 0.016), (0.435, 1.60, 0.135, 0.012)):
        rows.append([(x - c * (1 - (k / 3) ** 2), y, w * (k / 3)) for k in (-3, -2, -1, 0, 1, 2, 3)])
    panel('screen', tight(rows, 0.2), 0.004, S_screen, 'body')
    for sg in (-1, 1): rod('screenstay%d' % sg, (0.515, 1.30, sg * 0.1), (0.53, 1.43, sg * 0.1), 0.006, X_dark, 'body', seg=8)
    # ---- dash: a portrait display in a black housing, let into the tower's top behind the screen, leaning back (its live picture is the game's: js/game.js makeDash)
    DC = (0.465, 1.29); DT = math.radians(70); dn = (-math.sin(DT), math.cos(DT)); du = (math.cos(DT), math.sin(DT))
    def dp(u, z, n): return (DC[0] + du[0] * u + dn[0] * n, DC[1] + du[1] * u + dn[1] * n, z)
    plate('dash', [(-0.052, -0.07), (0.052, -0.07), (0.058, -0.058), (0.058, 0.04), (0.048, 0.052), (-0.048, 0.052), (-0.058, 0.04), (-0.058, -0.058)], 0.024, M_black, 'body', origin=dp(0, 0, -0.013), ex=(0, 0, 1), ey=(du[0], du[1], 0), bevel=0.004)
    plate('dashglass', [(-0.046, -0.06), (0.046, -0.06), (0.046, 0.042), (-0.046, 0.042)], 0.002, G_glass, 'body', origin=dp(0, 0, 0.0), ex=(0, 0, 1), ey=(du[0], du[1], 0), bevel=0.0006)
    bolts('dashbtn', [dp(0.0, s * 0.062, -0.008) for s in (-1, 1)], 0.005, 0.01, X_dark, 'body', axis=(0, 0, 1), seg=8)
    res['dash'] = [DC[0], DC[1], math.degrees(DT)]
    # ---- seat: long, flat and high, one piece for rider and pillion
    SEAT = loft('seat', [dict(x=-0.02, y=0.945, w=0.075, ht=0.02, hb=0.03, e=2.6), dict(x=-0.12, y=0.935, w=0.12, ht=0.03, hb=0.04, e=3.1), dict(x=-0.30, y=0.925, w=0.14, ht=0.032, hb=0.045, e=3.3),
                  dict(x=-0.50, y=0.925, w=0.14, ht=0.032, hb=0.045, e=3.3), dict(x=-0.70, y=0.935, w=0.12, ht=0.03, hb=0.04, e=3.1), dict(x=-0.86, y=0.95, w=0.075, ht=0.02, hb=0.03, e=2.8), dict(x=-0.90, y=0.955, w=0.03, ht=0.01, hb=0.015, e=2.4)], M_seat, 'body', ring=18, subsurf=2)
    # ---- side panels, rear: a blue panel under the seat, a white one below it tapering to the tail; the muffler hangs outside the right ones
    for sg in (-1, 1):
        facet('tailcover%d' % sg, (-0.08, 0.935, 0.13), (-0.86, 0.95, 0.08), (-0.86, 0.90, 0.08), (-0.12, 0.845, 0.14), G_blue, 'body', sg, 0.008)
        facet('tailcover_low%d' % sg, (-0.12, 0.845, 0.14), (-0.86, 0.90, 0.08), (-0.64, 0.82, 0.11), (-0.14, 0.75, 0.14), G_white, 'body', sg, 0.006)
    # rear inner fender between the rails over the tyre; the upswept rear fender with the tail light under its tip; a short plate hanger with indicators
    RIF = [(-0.36, 0.78, 0.10), (-0.50, 0.805, 0.10), (-0.65, 0.835, 0.095), (-0.80, 0.865, 0.085), (-0.90, 0.88, 0.07)]
    panel('innerfender', tight([[(x, y - 0.03, -w), (x, y, -w * 0.6), (x, y + 0.01, 0.0), (x, y, w * 0.6), (x, y - 0.03, w)] for (x, y, w) in RIF], 0.2), 0.004, M_black, 'body')
    FR = [(-0.78, 0.935, 0.09, 0.012), (-0.90, 0.95, 0.08, 0.014), (-1.02, 0.97, 0.065, 0.012), (-1.12, 0.99, 0.045, 0.008), (-1.17, 1.0, 0.025, 0.005)]
    panel('fender_rear', tight([[(x, y - 0.035 * w / 0.09, -w), (x, y, -w * 0.9), (x, y + c, 0.0), (x, y, w * 0.9), (x, y - 0.035 * w / 0.09, w)] for (x, y, w, c) in FR], 0.2), 0.005, G_blue, 'body')
    box('taillight', (0.012, 0.025, 0.07), (-1.1, 0.962, 0.0), L_tail, 'body', rot=(0, 0, -0.1), bevel=0.003)
    sweep('hanger', [(-1.0, 0.95, 0.0), (-1.06, 0.88, 0.0), (-1.12, 0.78, 0.0), (-1.14, 0.73, 0.0)], 0.04, 0.006, G_black, 'body', e=4.0, ring=10, smooth=4)
    plate('numberplate', [(-0.09, -0.065), (0.09, -0.065), (0.09, 0.065), (-0.09, 0.065)], 0.003, X_plate, 'body', origin=(-1.12, 0.79, 0), ex=(0, 0, 1), ey=(-0.5, 0.87, 0), off=0.0, bevel=0.001)
    for sg in (-1, 1):
        rod('indstalk%d' % sg, (-1.07, 0.86, sg * 0.025), (-1.085, 0.855, sg * 0.09), 0.006, M_black, 'body', seg=8)
        box('indicatorR%d' % sg, (0.028, 0.022, 0.04), (-1.09, 0.855, sg * 0.105), G_amber, 'body', bevel=0.004)
    # ---- front fender: high, blue, carried under the bottom clamp - long and nearly straight, narrow between the fork legs, broad ahead of them, drooping only at the tip
    FF = [(0.40, 0.825, 0.06, 0.008, 0.006), (0.50, 0.835, 0.066, 0.012, 0.01), (0.60, 0.84, 0.068, 0.016, 0.014), (0.72, 0.84, 0.09, 0.022, 0.02), (0.88, 0.825, 0.095, 0.024, 0.02),
          (1.04, 0.79, 0.085, 0.02, 0.018), (1.18, 0.745, 0.06, 0.012, 0.01), (1.26, 0.71, 0.03, 0.006, 0.005)]
    panel('fender_front', tight([[(x, y - d, -w), (x, y, -w * 0.86), (x, y + c * 0.62, -w * 0.4), (x, y + c, 0.0), (x, y + c * 0.62, w * 0.4), (x, y, w * 0.86), (x, y - d, w)] for (x, y, w, c, d) in FF], 0.2), 0.005, G_blue, 'front')
    box('fendermount', (0.06, 0.03, 0.08), (0.50, 0.858, 0.0), X_dark, 'front', rot=(0, 0, RAKE - math.pi / 2 + 0.2), bevel=0.004)
    for sg in (-1, 1): rod('fender_stay%d' % sg, (0.45, 0.838, sg * 0.05), (sp(0.62)[0] + N[0] * 0.03, sp(0.62)[1] + N[1] * 0.03 - 0.018, sg * 0.05), 0.007, M_black, 'front', seg=8)
    # ---- fork guards: white shells over the front of the stanchions, moving with the wheel
    for sg in (-1, 1):
        rows = []
        for (s2, r) in ((0.04, 0.04), (0.16, 0.046), (0.28, 0.046), (0.40, 0.042)):
            c = fp(s2, sg * FZ); rows.append([(c[0] + N[0] * math.cos(a) * r, c[1] + N[1] * math.cos(a) * r, c[2] + sg * math.sin(a) * r) for a in (math.radians(d) for d in (-40, -8, 24, 56, 88, 118))])
        panel('forkguard%d' % sg, tight(rows, 0.2), 0.004, G_white, 'fork')
    res['tail'] = [-1.1, 0.962]; res['screen'] = [0.52, 1.45]

# ================================================================== STAGE 4: controls, lines and footrests
if 'controls' in STAGES:
    PARTS = globals().get('PARTS', ROOT + 'tools/blender_parts.py'); exec(compile(open(PARTS).read(), PARTS, 'exec'), globals())
    M_grip = mat('M_tngrip', '3a3d44'); M_line = mat('M_tnline', '121316'); HOSES = []
    # ---- handlebar: a wide tapered aluminium bar on two tall risers over the top clamp (no cross bar), black
    BC = fwd(sp(0.915), 0.012)
    HB = [(0.0, 0.0, 0.0), (0.0, 0.0, 0.075), (-0.004, 0.038, 0.16), (-0.012, 0.06, 0.245), (-0.028, 0.066, 0.34), (-0.048, 0.064, 0.425)]      # one half of the bar, relative to its centre
    def bar(z, dx=0.0, dy=0.0):                            # point on the bar at lateral position z (either side)
        a = min(abs(z), HB[-1][2])
        for k in range(len(HB) - 1):
            if HB[k][2] <= a <= HB[k + 1][2] + 1e-9:
                f = (a - HB[k][2]) / (HB[k + 1][2] - HB[k][2]); return (BC[0] + HB[k][0] + (HB[k + 1][0] - HB[k][0]) * f + dx, BC[1] + HB[k][1] + (HB[k + 1][1] - HB[k][1]) * f + dy, z)
    half = [(BC[0] + q[0], BC[1] + q[1], q[2]) for q in HB]
    tube('handlebar', [(q[0], q[1], -q[2]) for q in reversed(half[1:])] + half, [0.011, 0.011, 0.0115, 0.013, 0.0143, 0.0143, 0.0143, 0.013, 0.0115, 0.011, 0.011], X_dark, 'front', seg=12, smooth=5)
    for s in (-1, 1):
        rod('riser%d' % s, fwd(sp(0.858, s * 0.045), 0.012), (BC[0], BC[1] - 0.006, s * 0.045), [0.018, 0.016, 0.017], X_dark, 'front', seg=14)
        cyl('barclamp%d' % s, 0.025, 0.036, (BC[0], BC[1], s * 0.045), X_dark, 'front', seg=20, bevel=0.004)
        bolts('barclampbolts%d' % s, [(BC[0] + dx, BC[1] + 0.025, s * 0.045 + dz) for dx in (-0.016, 0.016) for dz in (-0.011, 0.011)], 0.0045, 0.004, X_steel, 'front', axis=(0, 1, 0))
    sweep('barpad', [(BC[0] - 0.002, BC[1] + 0.018, -0.075), (BC[0] - 0.002, BC[1] + 0.018, 0.075)], 0.036, 0.032, G_black, 'front', e=4.0, ring=16)
    LVP = {}
    for s in (-1, 1):
        # grip, flange and end
        tube('grip%d' % s, [bar(s * 0.31), bar(s * 0.423)], 0.0168, M_grip, 'front', seg=14)
        tube('gripflange%d' % s, [bar(s * 0.303), bar(s * 0.31)], 0.0215, M_grip, 'front', seg=14)
        tube('barend%d' % s, [bar(s * 0.423), (bar(s * 0.423)[0] - 0.003, bar(s * 0.423)[1], s * 0.431)], 0.0155, M_dark, 'front', seg=12)
        # master cylinder and lever: the bought-in CAD part (tools/blender_parts.py), clamped round the bar inboard of the grip; the reservoir sits on top of the master cylinder (below)
        LVP[s] = lever_set('ctl%d' % s, s, bar(s * 0.25), tuple(Vector(bar(s * 0.29)) - Vector(bar(s * 0.235))), (X_cast, X_alu, mat('M_tnresv', 'c9c6b4'), M_dark), 'front', yaw=0.06, roll=-0.2, resv=False)
        # hand guard: a black shield in front of lever and hand, on an arm clamped to the bar inboard of the master cylinder; wraps round the bar end
        rows = [[(bar(s * z)[0] + f + b * t, bar(s * z)[1] - 0.006 + dy * t, s * z) for (z, f, t) in ((0.22, 0.088, 0.75), (0.29, 0.112, 1.0), (0.37, 0.108, 0.95), (0.445, 0.058, 0.55))] for (dy, b) in ((0.05, -0.034), (0.03, -0.004), (0.0, 0.008), (-0.032, -0.004), (-0.052, -0.034))]
        panel('handguard%d' % s, tight(rows, 0.2), 0.004, G_black, 'front')
        tube('guardarm%d' % s, [bar(s * 0.168), (bar(s * 0.172)[0] + 0.05, bar(s * 0.172)[1] - 0.006, s * 0.176), (bar(s * 0.228)[0] + 0.094, bar(s * 0.228)[1] - 0.006, s * 0.226)], 0.0065, M_dark, 'front', seg=8, smooth=4)
        tube('guardclamp%d' % s, [bar(s * 0.159), bar(s * 0.177)], 0.0165, M_dark, 'front', seg=12)
    # the fluid reservoirs on top of the two master cylinders (brake right, clutch left: the Ténéré's clutch is hydraulic too). Right: throttle housing. Left: switch cube.
    for sg in (-1, 1):
        rv = LVP[sg](0.029, -0.028, 0.03)
        box('resv%d' % sg, (0.036, 0.024, 0.04), rv, X_cast, 'front', bevel=0.005)
        box('resvcap%d' % sg, (0.039, 0.007, 0.043), (rv[0], rv[1] + 0.0145, rv[2]), M_dark, 'front', bevel=0.002)
    tube('throttle', [bar(0.285), bar(0.303)], 0.021, M_dark, 'front', seg=12)
    rod('throttle_out', (bar(0.293)[0] + 0.012, bar(0.293)[1] - 0.016, 0.293), (bar(0.293)[0] + 0.042, bar(0.293)[1] - 0.03, 0.285), 0.0065, M_dark, 'front', seg=8)
    box('switchR', (0.03, 0.03, 0.03), (bar(0.285)[0] - 0.008, bar(0.285)[1] - 0.012, 0.283), M_dark, 'front', bevel=0.004)
    tube('switchL', [bar(-0.285), bar(-0.303)], 0.02, M_dark, 'front', seg=12)
    box('switchLbox', (0.04, 0.034, 0.036), (bar(-0.285)[0] - 0.014, bar(-0.285)[1] - 0.008, -0.282), M_dark, 'front', bevel=0.004)
    cyl('switchbtn', 0.006, 0.008, (bar(-0.293)[0] - 0.012, bar(-0.293)[1] + 0.018, -0.293), mat('G_tnred', 'c8161c'), 'front', axis='y', seg=10, bevel=0.002)
    # ---- lines on the bars. Brake: braided line from the master cylinder down past the tower to a splitter on the lower clamp, then one line down the back of each
    # leg to its caliper (those last pieces flex with the fork: stand-ins here, the game draws them).
    G0 = fwd(fp(0.59), 0.052, 0.0)
    hose('brakeline', [LVP[1](*q) for q in LEVER_PORT] + [(BC[0] + 0.1, BC[1] - 0.04, 0.11), fwd(fp(0.79), 0.046, 0.04), fwd(fp(0.67), 0.05, 0.015), G0], 0.0046, X_chain, 'front', fit=X_alu)
    box('splitter', (0.016, 0.024, 0.03), G0, M_dark, 'front', rot=(0, 0, RAKE), bevel=0.003)
    for sg in (-1, 1):
        HP = [fwd(fp(0.59), 0.052, sg * 0.012), fwd(fp(0.47), 0.03, sg * 0.06), fwd(fp(0.36), -0.03, sg * 0.084), fwd(fp(0.2), -0.05, sg * 0.09), pol(F, 0.175, math.radians(160), sg * 0.086)]
        tube('brakeleg%d' % sg, HP, 0.0045, X_chain, 'front', seg=8, smooth=6)['noexport'] = 1
        d = Vector(HP[-2]) - Vector(HP[-1]); d.normalize(); rod('brakeleg_fit%d' % sg, tuple(Vector(HP[-1]) - d * 0.004), tuple(Vector(HP[-1]) + d * 0.018), 0.0078, X_alu, 'fork', seg=8)
        if sg > 0: HOSES.append([list(q) for q in HP])
    # clutch line and throttle cables: in a bow over the clamps, past the steering head into the frame
    JL, JR = fwd(sp(0.71), 0.046, -0.03), fwd(sp(0.71), 0.046, 0.032)
    hose('clutchline', [LVP[-1](*q) for q in LEVER_PORT] + [(BC[0] + 0.1, BC[1] - 0.03, -0.1), fwd(fp(0.78), 0.04, -0.045), JL], 0.0042, X_chain, 'front', fit=X_alu)
    hose('throttlecable_a', [(bar(0.293)[0] + 0.042, bar(0.293)[1] - 0.03, 0.285), (BC[0] + 0.1, BC[1] - 0.05, 0.15), fwd(fp(0.76), 0.04, 0.06), JR], 0.0036, M_line, 'front')
    # ---- lines round the engine
    if 'engine' in STAGES:
        hose('clutchline_b', [(0.44, 0.96, -0.04), (0.36, 0.88, -0.09), (0.25, 0.72, -0.13), (0.12, 0.60, -0.15), (0.03, 0.535, -0.158)], 0.0038, X_chain, 'body')
        cyl('clutchslave', 0.022, 0.016, (0.01, 0.52, -0.158), X_cast, 'body', seg=14, bevel=0.003)
        tb = ept(0.285, -0.12, 0.08)
        hose('throttlecable_b', [(0.44, 0.97, 0.035), (0.33, 0.93, 0.06), (0.16, 0.88, 0.07), (tb[0] + 0.02, tb[1] + 0.03, 0.08), tb], 0.0036, M_line, 'body')
        cyl('throttlepulley', 0.017, 0.012, tb, X_dark, 'body', seg=14, bevel=0.002)
        # ignition coils on the left spar, the loom along it and down to the generator cover; the regulator on the right down tube
        box('coil', (0.06, 0.03, 0.026), (0.0, 0.85, 0.08), M_dark, 'body', rot=(0, 0, 0.5), bevel=0.006)
        tube('loom', [(0.34, 1.015, -0.06), (0.22, 0.98, -0.1), (0.08, 0.92, -0.118), (-0.05, 0.83, -0.118), (-0.12, 0.74, -0.11)], 0.0065, M_line, 'body', seg=8, smooth=5)
        tube('loom_gen', [(-0.05, 0.83, -0.118), (-0.02, 0.70, -0.13), (0.02, 0.58, -0.15), (0.06, 0.52, -0.16)], 0.005, M_line, 'body', seg=8, smooth=5)
        for k, q in enumerate(((0.22, 0.98, -0.1), (0.08, 0.92, -0.118), (-0.05, 0.83, -0.118))): cyl('loomtie%d' % k, 0.0085, 0.005, q, X_steel, 'body', axis='x', seg=8, bevel=0)
        box('regulator', (0.03, 0.09, 0.08), (0.49, 0.50, 0.0), X_alu, 'body', rot=(0, 0, 0.1), bevel=0.004)
        tube('breather', [ept(0.33, -0.045, 0.06), ept(0.35, -0.085, 0.08), ept(0.26, -0.125, 0.1), ept(0.08, -0.13, 0.12), ept(-0.06, -0.10, 0.11)], 0.006, M_rubber, 'body', seg=8, smooth=6)
        inj = ept(0.34, -0.135, 0.045)
        hose('fuelline', [(0.03, 0.85, 0.03), (0.0, 0.82, 0.04), (inj[0] - 0.012, inj[1] + 0.03, 0.04), inj], 0.0052, M_line, 'body', fit=X_alu)
        rc = rpt(0.0, 0.155, 0.09)
        tube('overflow', [(rc[0] + 0.012, rc[1] - 0.004, rc[2]), (rc[0] + 0.03, rc[1] - 0.05, rc[2] - 0.01), (0.47, 0.70, 0.17), (0.47, 0.60, 0.17)], 0.0042, M_rubber, 'body', seg=6, smooth=5)
    tube('tankvent', [(0.25, 1.056, 0.0), (0.27, 1.078, 0.0), (0.33, 1.088, 0.004), (0.38, 1.093, 0.004)], 0.0038, M_rubber, 'body', seg=6, smooth=5)
    # ---- footrests: wide serrated steel pegs on brackets under the pivot plates; brake pedal with its master cylinder on the right, gear lever on the left
    PEG = (-0.26, 0.37)
    for s in (-1, 1):
        plate('pegbracket%d' % s, hull(circ(-0.19, 0.42, 0.022, 12) + circ(PEG[0], PEG[1] + 0.004, 0.018, 12) + circ(-0.235, 0.455, 0.016, 12)), 0.008, FRAME, 'body', off=s * 0.112, bevel=0.002)
        box('peg%d' % s, (0.058, 0.014, 0.084), (PEG[0], PEG[1], s * 0.165), X_steel, 'body', bevel=0.003)
        many('pegteeth%d' % s, X_steel, 'body', lambda bm: [bm_tube(bm, (PEG[0] + dx, PEG[1] + 0.006, s * 0.126), (PEG[0] + dx, PEG[1] + 0.006, s * 0.205), 0.0038, 5) for dx in (-0.024, -0.008, 0.008, 0.024)], 40)
        cyl('pegpin%d' % s, 0.006, 0.03, (PEG[0], PEG[1] - 0.002, s * 0.12), X_steel, 'body', seg=8, bevel=0)
        # pillion pegs, folded up on the seat-frame struts
        box('ppegmount%d' % s, (0.03, 0.05, 0.012), (-0.50, 0.73, s * 0.112), FRAME, 'body', bevel=0.003)
        box('ppeg%d' % s, (0.024, 0.065, 0.014), (-0.50, 0.775, s * 0.122), X_dark, 'body', bevel=0.003)
    sweep('brakepedal', [(PEG[0] + 0.012, PEG[1] - 0.024, 0.124), (-0.18, 0.35, 0.13), (-0.11, 0.365, 0.15), (-0.09, 0.372, 0.162)], 0.0045, [0.011, 0.009, 0.008, 0.008], X_alu, 'body', e=3.0, ring=8, smooth=4)
    box('braketoe', (0.03, 0.012, 0.038), (-0.088, 0.375, 0.18), X_steel, 'body', bevel=0.003)
    rod('rmaster', (-0.262, 0.44, 0.124), (-0.27, 0.515, 0.124), [0.0115, 0.011, 0.0095], X_cast, 'body', seg=12)
    rod('rmaster_rod', (PEG[0] + 0.004, PEG[1] - 0.012, 0.124), (-0.262, 0.44, 0.124), 0.004, X_steel, 'body', seg=6)
    cyl('rresv', 0.014, 0.03, (-0.272, 0.533, 0.124), mat('M_tnresv', 'c9c6b4'), 'body', axis='y', seg=14, bevel=0.003); cyl('rresv_cap', 0.0155, 0.008, (-0.272, 0.552, 0.124), M_dark, 'body', axis='y', seg=14, bevel=0.002)
    rcal = pol(A, 0.112, RCA, 0.092)
    hose('rbrakeline', [(-0.28, 0.50, 0.124), (-0.31, 0.51, 0.13), (-0.42, 0.50, 0.135), (-0.60, 0.455, 0.13), (-0.72, 0.43, 0.115), (rcal[0] + 0.02, rcal[1] + 0.03, 0.1), (rcal[0] + 0.004, rcal[1] + 0.028, 0.097)], 0.0042, X_chain, 'swing', fit=X_alu)
    for k, q in enumerate(((-0.42, 0.50, 0.135), (-0.60, 0.455, 0.13))): box('rbrakeclip%d' % k, (0.014, 0.012, 0.014), q, M_dark, 'swing', bevel=0.003)
    sweep('gearlever', [(0.0, 0.36, -0.165), (-0.05, 0.352, -0.175), (-0.11, 0.345, -0.18)], 0.0045, [0.011, 0.008, 0.007], X_alu, 'body', e=3.0, ring=8, smooth=4)
    cyl('gearshaft', 0.011, 0.016, (0.0, 0.36, -0.164), X_steel, 'body', seg=10, bevel=0.002)
    rod('geartip', (-0.11, 0.345, -0.178), (-0.11, 0.345, -0.215), 0.0085, M_grip, 'body', seg=10)
    # side stand, folded up along the left cradle rail
    rod('sidestand', (-0.17, 0.30, -0.14), (-0.50, 0.37, -0.16), [0.012, 0.012, 0.01, 0.009], X_dark, 'body', seg=10)
    cyl('standpivot', 0.014, 0.02, (-0.17, 0.30, -0.142), X_steel, 'body', seg=10, bevel=0.002)
    box('standfoot', (0.04, 0.012, 0.04), (-0.51, 0.372, -0.165), X_dark, 'body', bevel=0.003)

    # ---- what the game's rig has to know (js/models.js, SPRUNG): grips, lever pivot (measured on the CAD part), hose, rider fit
    r4 = lambda v: [round(float(x), 4) for x in v]
    gm = bar(0.3665); ga = Vector(bar(0.42)) - Vector(bar(0.31)); ga.normalize()
    # the lever pivot: the part's own frame at its clamp, as lever_set() builds it (see tools/blender_parts.py)
    bm_ = bmesh.new(); bm_.from_mesh(clipon_mesh()); isl_ = _islands(bm_); stub_ = max(isl_, key=lambda t: t[1][3])
    r_ = (stub_[1][1] - stub_[1][0]) / 2; cx_ = (stub_[1][0] + stub_[1][1]) / 2; inn_ = [a.co for a in stub_[0] if a.co.y < 0.0]; low_ = min((a.co for a in stub_[0]), key=lambda c: c.z)
    A_ = Vector((cx_, sum(c.y for c in inn_) / len(inn_), (min(c.z for c in inn_) + max(c.z for c in inn_)) / 2)); u_ = (Vector((cx_, low_.y, low_.z + r_)) - A_).normalized(); C_ = A_ + u_ * ((LEVER_CLAMP_Y - A_.y) / u_.y)
    px_ = (Vector((1, 0, 0)) - u_ * u_.x).normalized(); pz_ = px_.cross(u_); bm_.free()
    pv_ = Vector((LEVER_PIVOT[0], LEVER_PIVOT[1], C_.z)) - C_; loc_ = (pv_.dot(px_), pv_.dot(u_), pv_.dot(pz_)); ax_ = (pz_.dot(px_), pz_.dot(u_), pz_.dot(pz_))
    P0 = LVP[1](*loc_); P1 = LVP[1](loc_[0] + ax_[0], loc_[1] + ax_[1], loc_[2] + ax_[2]); pax = (Vector(P1) - Vector(P0)).normalized()
    if pax.y < 0: pax = -pax
    res['sprung'] = dict(
        wb=WB, Rr=RR, Rf=RF, rake=27, head=r4(sp(0.62)[:2]), PIV=r4(PIV), S0=r4(S0[:2]), S1=r4(S1[:2]), SPR=r4(SPR) if 'engine' in STAGES else None, chain=[0.0365, 0.117, round(CHZ, 4), 0],
        hose=[r4((q[0], q[1], abs(q[2]))) for q in HOSES[0]], hoseSides=[-1, 1], travel=2.0, forkMax=0.2, link=0.36, linkage=dict(F0=r4(LF[:2]), R0=r4(RK0[:2]), R2=r4(RK2[:2])),
        tyre=dict(ar=round((RR - RIMR) / 2, 4), br=WR, af=round((RF - RIMF) / 2, 4), bf=WF), clear=True, gripFollow=True, steerMax=0.45,
        bar=r4(bar(0.37)), grip=r4(list(gm) + list(ga)), lever=[0.050, -0.013], leverPiv=r4(list(P0) + list(pax)), dash=r4(res['dash'] + [0.55]) if 'dash' in res else None,
        fit=dict(hip=[-0.22, 1.01], sh=[-0.02, 1.49, 0.12, 1.41], foot=[PEG[0] + 0.005, PEG[1] + 0.075, 0.18], leanVis=1.05, pov=[-0.22, 1.68, 0.36], chest=[0.125, 0.55, 0.42]))
    if 'engine' in STAGES:
        Lc = math.hypot(SPR[0] - A[0], SPR[1] - A[1]); clen = 2 * Lc + math.pi * (0.0365 + 0.117) + (0.117 - 0.0365) ** 2 / Lc
        res['sprung']['chain'][3] = int(round(clen / 0.01634 / 2)) * 2
        res['sprung']['ex'] = [r4(cpt(1.0)), r4(cd), 0.0205]; res['sprung']['heat'] = dict(f=[0.112, 0.141, 0.058], r=[0.095, 0.1225, 0.082], glow=[[r4(Vector(cpt(1.0)) - cd * 0.03), r4(cd), 0.02]])
    import json
    open(OUT + 'renders/tenere_export.json', 'w').write(json.dumps(res['sprung'], indent=1))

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
    scene.world = bpy.data.worlds.get('tnPrev') or bpy.data.worlds.new('tnPrev'); scene.world.color = lin('d9dade')
    scene.render.resolution_x, scene.render.resolution_y = globals().get('RES', (1800, 1100)); scene.render.image_settings.file_format = 'PNG'
    C = V(0, 0.62, 0)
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
    for o in [o for o in ASM['front'] if o.name.endswith('_lever')]:
        a2 = 'leverL' if o.name.endswith('-1_lever') else 'leverR'; ASM['front'].remove(o); ASM.setdefault(a2, []).append(o); o['asm'] = a2
    for k in ASM: ASM[k] = [o for o in ASM[k] if not o.get('noexport')]
    for o in [o for o in scene.objects if o.get('noexport')]: o.hide_render = True
    allobj = [o for k, L in ASM.items() for o in L]
    for o in allobj:
        me = o.data
        for a in list(me.color_attributes): me.color_attributes.remove(a)
        ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER'); me.color_attributes.active_color = ca
        for p in ca.data: p.color = (1, 1, 1, 1)
    gme = bpy.data.meshes.new('tn_ground'); gme.from_pydata([(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], [], [(0, 1, 2, 3)])
    gnd = bpy.data.objects.new('tn_ground', gme); scene.collection.objects.link(gnd)
    scene.render.engine = 'CYCLES'
    try: scene.cycles.device = 'GPU'
    except Exception: pass
    scene.cycles.samples = 64
    if not scene.world: scene.world = bpy.data.worlds.new('tnW')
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
        bpy.ops.export_scene.gltf(filepath=OUT + 'bike_tenere_' + asm + '.glb', export_format='GLB', use_selection=True, use_active_scene=True, export_apply=True,
                                  export_vertex_color='ACTIVE', export_yup=True, export_normals=True, export_texcoords=False, export_materials='EXPORT')
        for o in L: o.location = (0, 0, 0)
    res['exported'] = sorted(k for k, L in ASM.items() if L)
result = res
