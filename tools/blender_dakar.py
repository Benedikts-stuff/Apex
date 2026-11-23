"""APEX Dakar (working title RALLY 450) - a 450 cc single-cylinder rally-raid bike of our own design in the style of the factory Dakar bikes,
built step by step so that every stage can be judged on its own. No real make's bodywork, colours or lettering are copied.

  STAGES   list of stages to build: 'chassis' (frame, subframe, swingarm with linkage, shock, fork, spoked wheels on desert tyres, brakes)
           -> later: 'engine' (engine, wiring, lines, bars, brake controls) -> 'body' (bodywork, seat, rally tower)
  SHOTS    list of preview views to render into blender/renders/<PREFIX>_<view>.png
  ROOT     the checkout to read the kit from and write into (default: the main checkout)

Assemblies (the supermoto's set): body (frame, subframe) · swing (swingarm, pivots at PIV) · link (rocker, turns on the frame) · rod (dog bones)
  front (steered: clamps, outer fork tubes) · fork (steered + slides along the fork: stanchions, axle lugs, caliper, axle)
  wheelF / wheelR · shockU (damper body, turns about its top eye S0) · shockL (shaft, lower collar) · spring
Coordinates and material prefixes: see tools/blender_kit.py."""
import bpy, bmesh, math
from mathutils import Vector, Matrix

ROOT = globals().get('ROOT', '/Users/benedikt/Desktop/Apex/'); OUT = ROOT + 'blender/'
STAGES = globals().get('STAGES', ['chassis']); SHOTS = globals().get('SHOTS', []); PREFIX = globals().get('PREFIX', 'dk')
SCENE, OBJPRE = 'Dakar', 'dk_'
KIT = globals().get('KIT', ROOT + 'tools/blender_kit.py')
exec(compile(open(KIT).read(), KIT, 'exec'), globals())
res = {}

# ------------------------------------------------------------------ geometry (metres): long, tall and narrow, 21/18-inch wheels, 300 mm of travel
WB = 1.535; HX = WB / 2                      # wheelbase
RF, RR = 0.355, 0.347                        # tyre radii over the knobs (90/90-21 and 140/80-18 desert tyres)
WF, WR = 0.047, 0.071                        # tyre half widths
KF, KR = 0.011, 0.014                        # knob heights
RIMF, RIMR = 0.2667, 0.2286                  # bead seat radii (21 and 18 inch)
CHZ = -0.086                                 # the chain line: between the rear hub and the left swingarm arm
RAKE = math.radians(27.0); OFFSET = 0.022    # steering head angle, fork offset
F = (HX, RF); A = (-HX, RR)                  # axles
U = (-math.sin(RAKE), math.cos(RAKE))        # up along the fork
N = (math.cos(RAKE), math.sin(RAKE))         # forward, square to the fork
FZ = 0.104                                   # fork tubes: half spacing
PIV = (-0.18, 0.50)                          # swingarm pivot
S0, S1 = (-0.12, 0.80, 0.0), (-0.27, 0.42, 0.0)          # shock: top eye on the frame, bottom eye on the linkage rocker (it passes behind the pivot axle)
RK0, RK2, LF = (-0.43, 0.395), (-0.255, 0.305), (-0.205, 0.34)    # dog-bone eye on the swingarm, dog-bone eye on the rocker, rocker pivot on the frame
def fp(s, z=0.0): return (F[0] + U[0] * s, F[1] + U[1] * s, z)                                    # point on the fork tube line, s metres above the axle
def sp(s, z=0.0): return (F[0] - N[0] * OFFSET + U[0] * s, F[1] - N[1] * OFFSET + U[1] * s, z)    # same on the steering axis
def pol(c, r, a, z=0.0): return (c[0] + r * math.cos(a), c[1] + r * math.sin(a), z)
def side(q, s): return (q[0], q[1], q[2] * s)

# ------------------------------------------------------------------ materials
FRAME = mat('G_dkframe', '1f3561'); X_alu = mat('X_dkalu', 'b9bdc2'); X_steel = mat('X_dksteel', 'd6d8db'); X_cast = mat('X_dkcast', '7d8188'); X_dark = mat('X_dkdark', '2a2c31')
X_swing = mat('X_dkswing', 'b8bcc1'); C_chrome = mat('C_dkchrome', 'e4e7ea'); M_dark = mat('M_dkdark', '1c1e22'); M_tyre = mat('M_dktyre', '1b1b1d'); M_tyre.diffuse_color = (0.007, 0.007, 0.008, 1)
M_disc = mat('M_dkdisc', 'a9adb2'); G_rim = mat('G_dkrim', '16171b'); X_hub = mat('X_dkhub', 'a7abb1'); X_spoke = mat('X_dkspoke', 'c9ccd0'); X_cal = mat('X_dkcaliper', '3a3d42')
X_forkO = mat('X_dkforkO', '1d1e22'); X_gold = mat('X_dkstanchion', 'b48d3f'); X_shock = mat('X_dkshock', '2e3035'); M_spring = mat('M_dkspring', 'e8e5de'); X_sprocket = mat('X_dksprocket', '3b3e44')

def many(name, m, asm, build, smooth=50):
    """several small parts in one object: build(bm) adds them to a fresh mesh"""
    bm = bmesh.new(); build(bm); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj_from_bm(bm, name, m, asm, smooth)
def bm_tube(bm, a, b, r, seg=6, caps=True):
    A_, B_ = V(*a), V(*b); t = (B_ - A_).normalized(); up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0)); e1 = t.cross(up).normalized(); e2 = t.cross(e1); rings = []
    for (c, rr) in ((A_, r[0] if isinstance(r, (list, tuple)) else r), (B_, r[1] if isinstance(r, (list, tuple)) else r)):
        rings.append([bm.verts.new(c + (e1 * math.cos(k / seg * 6.2832) + e2 * math.sin(k / seg * 6.2832)) * rr) for k in range(seg)])
    for k in range(seg): bm.faces.new([rings[0][k], rings[0][(k + 1) % seg], rings[1][(k + 1) % seg], rings[1][k]])
    if caps: bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[1])
def wave(c2, ro, depth, n, pts=240):
    """outline of a wave disc: the rim is scalloped n times"""
    return [pol(c2, ro - depth * (0.5 + 0.5 * math.cos(n * k / pts * 6.2832)), k / pts * 6.2832)[:2] for k in range(pts)]

# ================================================================== STAGE 1: rolling chassis
if 'chassis' in STAGES:
    # ---- steering head
    rod('headtube', sp(0.695), sp(0.862), 0.031, FRAME, 'body', seg=24)
    for s0, s1 in ((0.683, 0.697), (0.86, 0.874)): rod('headcup%.2f' % s0, sp(s0), sp(s1), 0.035, X_steel, 'body', seg=24)

    # ---- main frame: chrome-moly steel tubes. Two oval spars leave the head, spread round where the cylinder head and airbox will sit and drop
    # behind the engine into forged pivot plates. One down tube leans back from the head (clear of the front tyre over the whole fork travel),
    # forks into two cradle rails under the engine, and they run back up into the pivot plates.
    SPAR = [(0.385, 1.062, 0.022), (0.25, 1.0, 0.075), (0.08, 0.925, 0.10), (-0.06, 0.85, 0.105), (-0.14, 0.76, 0.101), (-0.172, 0.65, 0.097), (-0.18, 0.56, 0.096)]
    for s in (-1, 1):
        sweep('spar%d' % s, [side(q, s) for q in SPAR], 0.015, [0.026, 0.025, 0.024, 0.022, 0.021, 0.02, 0.02], FRAME, 'body', e=2.6, ring=16, smooth=6, sa=60)
    DT = [(0.428, 0.965, 0.0), (0.36, 0.86, 0.0), (0.285, 0.74, 0.0), (0.262, 0.60, 0.0), (0.255, 0.50, 0.0)]
    tube('downtube', DT, [0.0225, 0.0225, 0.022, 0.0215, 0.021], FRAME, 'body', seg=18, smooth=5)
    CR = [(0.258, 0.505, 0.018), (0.247, 0.40, 0.07), (0.19, 0.325, 0.09), (0.02, 0.305, 0.095), (-0.10, 0.315, 0.095), (-0.155, 0.37, 0.092), (-0.178, 0.44, 0.09)]
    for s in (-1, 1): tube('cradle%d' % s, [side(q, s) for q in CR], 0.015, FRAME, 'body', seg=14, smooth=6)
    plate('dt_yoke', hull(circ(0.26, 0.51, 0.027, 12) + circ(0.252, 0.43, 0.02, 12)), 0.08, FRAME, 'body', bevel=0.01)
    # head gussets, lightened, and a brace each side from spar to down tube: the head is a stiff triangle
    GUS = [(0.447, 0.975), (0.395, 1.088), (0.25, 1.006), (0.236, 0.985), (0.33, 0.83), (0.372, 0.85)]
    for s in (-1, 1):
        cutplate('gusset%d' % s, GUS, [circ(0.338, 0.95, 0.032, 20), circ(0.302, 0.888, 0.015, 14)], 0.004, FRAME, 'body', off=s * 0.021)
        tube('brace%d' % s, [(0.18, 0.969, s * 0.083), (0.25, 0.86, s * 0.05), (0.31, 0.762, s * 0.018)], 0.0115, FRAME, 'body', seg=12, smooth=4)
    # pivot plates: forged; spars and cradle rails run into them, the swingarm pivot axle passes through
    for s in (-1, 1):
        cutplate('pivplate%d' % s, hull(circ(PIV[0], PIV[1], 0.043) + circ(-0.174, 0.625, 0.026) + circ(-0.158, 0.375, 0.024) + circ(-0.232, 0.55, 0.02) + circ(LF[0], LF[1], 0.022)),
                 [circ(-0.205, 0.585, 0.013, 12), circ(-0.19, 0.425, 0.01, 10)], 0.012, FRAME, 'body', off=s * 0.091)
        cyl('pivbossF%d' % s, 0.028, 0.02, (PIV[0], PIV[1], s * 0.091), FRAME, 'body', seg=20, bevel=0.003)
        # footpeg brackets, welded to the foot of the plates (the pegs come with the controls)
        plate('pegbrk%d' % s, hull(circ(-0.152, 0.392, 0.021, 12) + circ(-0.128, 0.43, 0.017, 12) + circ(-0.175, 0.43, 0.015, 12)), 0.026, FRAME, 'body', off=s * 0.108, bevel=0.004)
    cyl('pivaxle', 0.011, 0.31, (PIV[0], PIV[1], 0), X_steel, 'body', seg=12, bevel=0)
    for s in (-1, 1): cyl('pivnut%d' % s, 0.018, 0.012, (PIV[0], PIV[1], s * 0.15), X_steel, 'body', seg=6, bevel=0.002)
    # cross members: the shock hangs from the upper one, the rocker turns on the lower one
    rod('xshock', (S0[0], S0[1], -0.104), (S0[0], S0[1], 0.104), 0.016, FRAME, 'body', seg=14)
    rod('xlower', (LF[0], LF[1], -0.094), (LF[0], LF[1], 0.094), 0.014, FRAME, 'body', seg=12)
    rod('xcradle', (0.19, 0.325, -0.09), (0.19, 0.325, 0.09), 0.011, FRAME, 'body', seg=10)
    for s in (-1, 1):
        plate('shk_lugT%d' % s, hull(circ(S0[0], S0[1], 0.021, 14) + circ(S0[0] - 0.012, S0[1] - 0.034, 0.015, 12)), 0.006, FRAME, 'body', off=s * 0.022, bevel=0.0015)
        plate('link_lugF%d' % s, hull(circ(LF[0], LF[1], 0.019, 12) + circ(LF[0] - 0.006, LF[1] + 0.014, 0.016, 12)), 0.006, FRAME, 'body', off=s * 0.036, bevel=0.0015)

    # ---- subframe: steel, bolted on behind the spars; long and stout because it will carry the rear fuel tanks, the seat and the tail.
    # No loop across the back: with 300 mm of travel the tyre comes up between the rails.
    for s in (-1, 1):
        tube('sub_top%d' % s, [(-0.04, 0.86, s * 0.10), (-0.25, 0.874, s * 0.10), (-0.50, 0.905, s * 0.088), (-0.70, 0.95, s * 0.068)], 0.0125, FRAME, 'body', seg=12, smooth=5)
        tube('sub_strut%d' % s, [(-0.174, 0.625, s * 0.097), (-0.36, 0.76, s * 0.098), (-0.55, 0.912, s * 0.085)], 0.012, FRAME, 'body', seg=12, smooth=5)
        rod('sub_web%d' % s, (-0.30, 0.874, s * 0.10), (-0.36, 0.76, s * 0.098), 0.0095, FRAME, 'body', seg=10)
        for (bx, by) in ((-0.04, 0.86), (-0.174, 0.625)): cyl('sub_bolt%d_%.2f' % (s, by), 0.011, 0.01, (bx, by, s * 0.114), X_steel, 'body', seg=6, bevel=0.002)
        plate('sub_tab%d' % s, hull(circ(-0.70, 0.95, 0.016, 10) + circ(-0.735, 0.957, 0.013, 10)), 0.005, FRAME, 'body', off=s * 0.068, bevel=0.0015)
        plate('tank_tab%d' % s, hull(circ(-0.42, 0.885, 0.014, 10) + circ(-0.42, 0.855, 0.012, 10)), 0.004, FRAME, 'body', off=s * 0.106, bevel=0.0012)
    rod('sub_x1', (-0.25, 0.874, -0.1), (-0.25, 0.874, 0.1), 0.0095, FRAME, 'body', seg=10)
    rod('sub_x2', (-0.50, 0.905, -0.088), (-0.50, 0.905, 0.088), 0.0095, FRAME, 'body', seg=10)

    # ---- swingarm: cast and pressed aluminium, left raw. Deep at the pivot, tapering to the axle; a bridge ahead of the tyre
    for s in (-1, 1):
        sweep('arm%d' % s, [(PIV[0] + 0.006, PIV[1], s * 0.118), (-0.33, 0.465, s * 0.116), (-0.55, 0.405, s * 0.109), (-0.72, 0.36, s * 0.108), (-0.80, 0.343, s * 0.108)],
              [0.02, 0.019, 0.017, 0.015, 0.015], [0.043, 0.05, 0.042, 0.032, 0.027], X_swing, 'swing', e=6.5, ring=20, smooth=5)
        cyl('pivboss%d' % s, 0.037, 0.046, (PIV[0], PIV[1], s * 0.12), X_swing, 'swing', seg=22, bevel=0.004)
        box('axleblock%d' % s, (0.064, 0.044, 0.009), (A[0] - 0.006, A[1], s * 0.128), X_cast, 'swing', bevel=0.003)
        cyl('axlenut%d' % s, 0.02, 0.014, (A[0], A[1], s * 0.139), X_steel, 'swing', seg=6, bevel=0.002)
        rod('adjbolt%d' % s, (A[0] - 0.074, A[1], s * 0.108), (A[0] - 0.042, A[1], s * 0.108), 0.0055, X_steel, 'swing', seg=6)
    sweep('armbridge', [(-0.385, 0.447, -0.114), (-0.385, 0.447, 0.114)], 0.028, 0.042, X_swing, 'swing', e=4.6, ring=16)
    sweep('armbridge_web', [(-0.37, 0.4, -0.06), (-0.37, 0.4, 0.06)], 0.018, 0.016, X_swing, 'swing', e=4.0, ring=12)
    cyl('axleR', 0.0125, 0.29, (A[0], A[1], 0), X_steel, 'swing', seg=12, bevel=0)
    for s in (-1, 1): cyl('spacerR%d' % s, 0.018, 0.023, (A[0], A[1], s * 0.0815), X_alu, 'swing', seg=16, bevel=0.0015)        # wheel spacers, hub to swingarm
    # rear caliper: on a carrier between hub and right arm, hanging under the swingarm
    RCA = (262, 290)
    plate('rcarrier', hull(circ(A[0], A[1], 0.032) + circ(*pol(A, 0.1, math.radians(276))[:2], 0.022) + circ(*pol(A, 0.07, math.radians(320))[:2], 0.014)), 0.008, X_cast, 'swing', off=0.084, bevel=0.002)
    plate('rcaliper', hull([q for a in RCA for q in circ(*pol(A, 0.104, math.radians(a))[:2], 0.022)]), 0.036, X_cal, 'swing', off=0.068, bevel=0.007)

    # ---- rear suspension: one shock on the centre line, worked through a linkage (rising rate), as on the supermoto: the rocker turns on the
    # frame's lower cross member (LF) and carries the shock's lower eye (S1); two dog bones tie its other eye (RK2) to the swingarm (RK0).
    ASM.setdefault('link', []); ASM.setdefault('rod', [])
    for s in (-1, 1):
        plate('rocker%d' % s, hull(circ(LF[0], LF[1], 0.02, 14) + circ(S1[0], S1[1], 0.019, 14) + circ(RK2[0], RK2[1], 0.017, 14)), 0.008, X_cast, 'link', off=s * 0.022, bevel=0.002)
        rod('dogbone%d' % s, (RK2[0], RK2[1], s * 0.043), (RK0[0], RK0[1], s * 0.043), [0.012, 0.009, 0.009, 0.012], X_alu, 'rod', seg=10)
        plate('rk_lug%d' % s, hull(circ(RK0[0], RK0[1], 0.018, 12) + circ(RK0[0] + 0.01, RK0[1] + 0.04, 0.022, 12)), 0.006, X_swing, 'swing', off=s * 0.034, bevel=0.0015)
    for (c, r, w, asm) in ((LF, 0.0095, 0.084, 'link'), (S1[:2], 0.0095, 0.062, 'link'), (RK2, 0.0085, 0.102, 'link'), (RK0, 0.0085, 0.102, 'swing')):
        cyl('rk_pin%.3f' % c[0], r, w, (c[0], c[1], 0), X_steel, asm, seg=10, bevel=0.0015)
    sd = (S1[0] - S0[0], S1[1] - S0[1])
    def shp(f): return (S0[0] + sd[0] * f, S0[1] + sd[1] * f, 0.0)
    cyl('shk_eyeT', 0.016, 0.038, S0, X_steel, 'body', seg=14, bevel=0.002); cyl('shk_eyeB', 0.015, 0.038, S1, X_steel, 'link', seg=14, bevel=0.002)
    rod('shk_head', shp(0.03), shp(0.1), 0.028, X_shock, 'shockU', seg=18)
    rod('shk_body', shp(0.1), shp(0.52), 0.0255, X_shock, 'shockU', seg=18)
    rod('shk_shaft', shp(0.3), shp(0.95), 0.009, C_chrome, 'shockL', seg=14)
    rod('shk_collarT', shp(0.13), shp(0.165), 0.044, X_dark, 'shockU', seg=22); rod('shk_collarB', shp(0.86), shp(0.895), 0.042, X_dark, 'shockL', seg=22)
    rod('shk_bump', shp(0.8), shp(0.86), 0.015, M_dark, 'shockL', seg=12)
    coil('shk_spring', shp(0.165), shp(0.86), 0.036, 0.0074, 8.5, M_spring, 'spring')
    # piggyback reservoir beside the shock head, the compression clickers on its cap
    rod('shk_res', (S0[0] - 0.05, S0[1] + 0.004, 0.056), (S0[0] - 0.098, S0[1] - 0.16, 0.056), 0.022, X_shock, 'shockU', seg=16)
    rod('shk_rescap', (S0[0] - 0.047, S0[1] + 0.014, 0.056), (S0[0] - 0.051, S0[1] + 0.0, 0.056), 0.0235, X_dark, 'shockU', seg=16)
    rod('shk_resneck', (S0[0] - 0.008, S0[1] - 0.02, 0.012), (S0[0] - 0.056, S0[1] - 0.02, 0.05), 0.011, X_shock, 'shockU', seg=10)

    # ---- fork: long-travel upside-down, 52 mm stanchions. Black outer tubes in two machined clamps, gold-coated stanchions, cast axle lugs
    for s in (-1, 1):
        z = s * FZ
        tube('forkO%d' % s, [fp(0.40, z), fp(0.60, z), fp(0.64, z), fp(0.905, z)], [0.0315, 0.0315, 0.0292, 0.0292], X_forkO, 'front', seg=24)
        rod('forkseal%d' % s, fp(0.386, z), fp(0.402, z), 0.0298, M_dark, 'front', seg=22)
        rod('forkcap%d' % s, fp(0.905, z), fp(0.918, z), [0.026, 0.023], X_alu, 'front', seg=18)
        rod('forkadj%d' % s, fp(0.918, z), fp(0.93, z), [0.012, 0.012, 0.010], mat('X_dkadj', '2456a8'), 'front', seg=10)
        rod('forkS%d' % s, fp(0.11, z), fp(0.76, z), 0.026, X_gold, 'fork', seg=28)
        tube('forkfoot%d' % s, [fp(-0.05, z), fp(-0.038, z), fp(0.03, z), fp(0.12, z), fp(0.135, z)], [0.023, 0.034, 0.035, 0.031, 0.0275], X_cast, 'fork', seg=20)
        cyl('axleboss%d' % s, 0.035, 0.052, (F[0], F[1], z), X_cast, 'fork', seg=20, bevel=0.004)
        for k, sv in enumerate((-0.022, 0.022)): cyl('lugbolt%d_%d' % (s, k), 0.0055, 0.016, (fp(sv)[0] + N[0] * 0.037, fp(sv)[1] + N[1] * 0.037, z), X_steel, 'fork', axis='z', seg=8, bevel=0)
    cyl('axleF', 0.013, 0.275, (F[0], F[1], 0), X_steel, 'fork', seg=12, bevel=0)
    cyl('axlenutF', 0.019, 0.012, (F[0], F[1], 0.138), X_steel, 'fork', seg=6, bevel=0.002)
    for s in (-1, 1): cyl('spacerF%d' % s, 0.017, 0.012, (F[0], F[1], s * 0.0655), X_alu, 'fork', seg=16, bevel=0.0015)        # wheel spacers, hub to axle lug
    # two-piston floating caliper behind the left leg, on a bracket bolted to the axle lug
    FCA = (166, 192)
    plate('calbrk', hull(circ(F[0], F[1], 0.03) + circ(*pol(F, 0.112, math.radians(158))[:2], 0.014) + circ(*pol(F, 0.112, math.radians(200))[:2], 0.014)), 0.012, X_cast, 'fork', off=-0.082, bevel=0.003)
    plate('caliperF', hull([q for a in FCA for q in circ(*pol(F, 0.132, math.radians(a))[:2], 0.026)]), 0.046, X_cal, 'fork', off=-0.062, bevel=0.008)
    for a in FCA: cyl('calpist%d' % a, 0.012, 0.006, pol(F, 0.132, math.radians(a), -0.087), X_alu, 'fork', seg=12, bevel=0.002)
    # triple clamps (machined from billet) and stem
    yoke = lambda rt, rs: hull(circ(0, 0, rs) + circ(OFFSET, -FZ, rt) + circ(OFFSET, FZ, rt))
    plate('clampL', yoke(0.046, 0.042), 0.036, X_dark, 'front', origin=sp(0.665), ex=(N[0], N[1], 0), ey=(0, 0, 1), bevel=0.006)
    plate('clampU', yoke(0.044, 0.037), 0.026, X_dark, 'front', origin=sp(0.888), ex=(N[0], N[1], 0), ey=(0, 0, 1), bevel=0.005)
    rod('stem', sp(0.645), sp(0.905), 0.016, X_steel, 'front', seg=12); rod('stemnut', sp(0.9), sp(0.914), 0.022, X_steel, 'front', seg=6)
    for s in (-1, 1):
        for k, sv in enumerate((0.665, 0.888)):
            for dz in ((-0.009, 0.009) if k == 0 else (0.0,)):
                cyl('pinch%d_%d_%.3f' % (s, k, dz), 0.006, 0.02, (fp(sv + dz)[0] + N[0] * 0.049, fp(sv + dz)[1] + N[1] * 0.049, s * FZ), X_steel, 'front', axis='z', seg=8, bevel=0)

    # ---- wheels: black rims, 36 steel spokes laced three-cross on silver hubs, desert tyres with big square blocks
    def wheel(asm, c2, R, W, kh, rr, hw, hh, fr, rows, pattern, disc=None, sprocket=None):
        cx, cy = c2; c = (cx, cy, 0); Rc = R - kh; H = Rc - rr; rc0 = rr + 0.42 * H; ar = Rc - rc0; e = 2.3
        def cs(phi):                                     # carcass section: (radius, lateral) at phi, 0 = crown .. pi/2 = widest point
            co, si = math.cos(phi), math.sin(phi)
            return (rc0 + ar * abs(co) ** (2 / e), W * abs(si) ** (2 / e))
        def nrm(phi):                                    # outward normal of the section at phi, as (radial, lateral)
            a, b = cs(max(phi - 0.01, 0.0)), cs(min(phi + 0.01, math.pi / 2)); tr, tz = b[0] - a[0], b[1] - a[1]; L = math.hypot(tr, tz)
            return (tz / L, -tr / L)
        half = [(rr + 0.004, hw - 0.003), (rr + 0.016, hw + 0.004), (rr + 0.12 * H, W * 0.86), (rr + 0.27 * H, W * 0.97)] + [cs(math.pi / 2 * (1 - k / 12)) for k in range(13)]
        lathe(asm + '_tyre', [(r, -z) for (r, z) in half[:-1]] + [(r, z) for (r, z) in reversed(half)], M_tyre, asm, 72, c, 80)
        # the blocks: by turns a row with a centre block and two shoulder blocks, and a row with two blocks in between; each a tapered
        # box standing on the carcass along its normal
        def knob(bm, phi, sg, th, lt, lw):
            r, z = cs(phi); nr, nz = nrm(phi); z *= sg; nz *= sg
            er = Vector((math.cos(th), math.sin(th), 0.0)); T = Vector((-math.sin(th), math.cos(th), 0.0)); Ez = Vector((0, 0, 1.0))
            Nn = (er * nr + Ez * nz).normalized(); B = Nn.cross(T).normalized(); P = Vector((cx, cy, 0)) + er * r + Ez * z
            vs = []
            for (d, k) in ((-0.003, 1.0), (kh, 0.82)):
                for (a, b) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    q = P + Nn * d + T * (a * lt * k) + B * (b * lw * k); vs.append(bm.verts.new(V(q.x, q.y, q.z)))
            for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)): bm.faces.new([vs[i] for i in f])
        def tread(bm):
            for j in range(rows):
                th = j / rows * 6.2832
                for (phi, lt, lw, both) in pattern[j % 2]:
                    for sg in ((-1, 1) if both else (1,)): knob(bm, phi, sg, th, lt, lw)
        many(asm + '_knobs', M_tyre, asm, tread, 40)
        # rim: the lips either side and the deep well between them
        rim = [(rr + 0.017, hw + 0.002), (rr + 0.018, hw + 0.0065), (rr + 0.011, hw + 0.0095), (rr - 0.002, hw + 0.009), (rr - 0.012, hw * 0.9), (rr - 0.019, hw * 0.5), (rr - 0.024, hw * 0.2), (rr - 0.025, 0.0)]
        lathe(asm + '_rim', [(r, -z) for (r, z) in rim[:-1]] + [(r, z) for (r, z) in reversed(rim)], G_rim, asm, 72, c, 50)
        # hub: a spool with a flange each side for the spokes
        hub = [(0.018, hh + 0.018), (0.027, hh + 0.016), (0.031, hh + 0.006), (fr, hh + 0.004), (fr, hh - 0.003), (0.034, hh - 0.012), (0.029, hh * 0.5), (0.028, 0.0)]
        lathe(asm + '_hub', [(r, -z) for (r, z) in hub[:-1]] + [(r, z) for (r, z) in reversed(hub)], X_hub, asm, 36, c, 40)
        rs = rr - 0.022
        def lace(bm, nip):
            for sgn in (-1, 1):
                for j in range(18):
                    th = math.radians(20 * j + (10 if sgn > 0 else 0)); lead = 1 if j % 2 == 0 else -1; tr = th + lead * math.radians(62)
                    a = (cx + (fr - 0.004) * math.cos(th), cy + (fr - 0.004) * math.sin(th), sgn * (hh + (0.004 if lead > 0 else -0.003)))
                    b = (cx + rs * math.cos(tr), cy + rs * math.sin(tr), sgn * hw * 0.16)
                    d = Vector(b) - Vector(a); d.normalize(); m = tuple(Vector(b) - d * 0.016)
                    if nip: bm_tube(bm, m, tuple(Vector(b) + d * 0.004), [0.0044, 0.0037], 6)
                    else: bm_tube(bm, a, m, 0.0023, 5, caps=False)
        many(asm + '_spokes', X_spoke, asm, lambda bm: lace(bm, False), 80); many(asm + '_nipples', X_alu, asm, lambda bm: lace(bm, True), 60)
        if disc:
            ro, z, nb = disc; ri = 0.045
            holes = [circ(*pol(c2, ri + 0.034, (k + 0.5) / nb * 6.2832)[:2], 0.017, 14) for k in range(nb)] + \
                    [circ(*pol(c2, ro - 0.016 - 0.01 * (k % 2), (k + 0.25) / (3 * nb) * 6.2832)[:2], 0.0042, 7) for k in range(3 * nb)]
            cutplate(asm + '_disc', wave(c2, ro, 0.007, 24), [circ(cx, cy, ri, 32)] + holes, 0.0042, M_disc, asm, off=z)
            many(asm + '_dbolts', X_steel, asm, lambda bm: [bm_tube(bm, pol(c2, ri + 0.01, k / nb * 6.2832, z - 0.006), pol(c2, ri + 0.01, k / nb * 6.2832, z + 0.006), 0.0055, 6) for k in range(nb)], 40)
        if sprocket:
            z, nt, rp = sprocket; teeth = [pol(c2, rp + (0.0055 if k % 2 else -0.0038), k / (2 * nt) * 6.2832)[:2] for k in range(2 * nt)]
            cutplate(asm + '_sprocket', teeth, [circ(cx, cy, 0.05, 28)] + [circ(*pol(c2, 0.085, (k + 0.5) / 6 * 6.2832)[:2], 0.02, 14) for k in range(6)], 0.006, X_sprocket, asm, off=z)
            many(asm + '_spb', X_steel, asm, lambda bm: [bm_tube(bm, pol(c2, 0.058, k / 6 * 6.2832, z - 0.006), pol(c2, 0.058, k / 6 * 6.2832, z + 0.006), 0.0055, 6) for k in range(6)], 40)
    # tread patterns per row type: (section angle, half length round the tyre, half width across it, mirrored to both sides)
    PF = [[(0.0, 0.011, 0.012, False), (1.18, 0.0105, 0.0085, True)], [(0.62, 0.011, 0.0105, True)]]
    PR = [[(0.0, 0.015, 0.019, False), (1.22, 0.014, 0.011, True)], [(0.58, 0.015, 0.0145, True)]]
    wheel('wheelF', F, RF, WF, KF, RIMF, 0.021, 0.042, 0.033, 46, PF, disc=(0.15, -0.062, 6))
    wheel('wheelR', A, RR, WR, KR, RIMR, 0.0275, 0.052, 0.041, 40, PR, disc=(0.12, 0.068, 6), sprocket=(CHZ, 50, 0.1264))
    res['chassis'] = len([o for L in ASM.values() for o in L])

# ------------------------------------------------------------------ preview renders (workbench, quick)
if SHOTS:
    cam = bpy.data.objects.new(OBJPRE + 'cam', bpy.data.cameras.new(OBJPRE + 'cam')); scene.collection.objects.link(cam); scene.camera = cam; cam.data.clip_end = 200
    scene.render.engine = 'BLENDER_WORKBENCH'; sh = scene.display.shading
    sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.cavity_type = 'BOTH'; sh.show_shadows = False
    sh.show_object_outline = True; sh.object_outline_color = (0.05, 0.05, 0.06); sh.show_specular_highlight = True; sh.show_backface_culling = True
    try: scene.display.render_aa = '16'
    except Exception: pass
    scene.view_settings.view_transform = 'Standard'
    scene.world = bpy.data.worlds.get('dkPrev') or bpy.data.worlds.new('dkPrev'); scene.world.color = lin('d9dade')
    scene.render.resolution_x, scene.render.resolution_y = globals().get('RES', (1800, 1100)); scene.render.image_settings.file_format = 'PNG'
    C = V(0, 0.64, 0)
    DIRS = {'side': ((0, 0.0, 1), 0), 'sideL': ((0, 0.0, -1), 0), 'front': ((1, 0.03, 0), 0), 'rear': ((-1, 0.05, 0), 0), 'top': ((0.001, 1, 0), 0),
            'q1': ((0.8, 0.32, 1), 1), 'q2': ((0.8, 0.32, -1), 1), 'low': ((0.5, -0.12, 1), 1), 'q3': ((-0.85, 0.36, 1), 1), 'q4': ((-0.85, 0.36, -1), 1)}
    CLOSE = {'head': ((1.4, 1.4, 0.9), (0.38, 0.98, 0.0), 75), 'link': ((-0.9, 0.15, -1.0), (-0.22, 0.4, 0.0), 80), 'linkR': ((-0.6, 0.5, 1.3), (-0.2, 0.5, 0.0), 70),
             'wheelF': ((1.8, 0.65, -1.05), (0.77, 0.36, 0.0), 85), 'wheelR': ((-1.85, 0.7, 1.05), (-0.77, 0.35, 0.0), 85), 'bay': ((0.75, 0.8, 1.6), (0.05, 0.6, 0.0), 60)}
    CLOSE.update(globals().get('VIEWS', {}))
    for v in SHOTS:
        d, persp = DIRS.get(v, ((1, 0.3, 1), 1)); dv = V(*d).normalized(); ortho = not persp
        cam.data.type = 'ORTHO' if ortho else 'PERSP'; cam.data.ortho_scale = 2.7; cam.data.lens = 200
        cam.location = C + dv * (20 if ortho else 16.5)
        cam.rotation_euler = (C - cam.location).to_track_quat('-Z', 'Y').to_euler()
        if v == 'top': cam.location = C + Vector((0, 0, 20)); cam.rotation_euler = (0, 0, 0)
        if v in ('front', 'rear'): cam.data.ortho_scale = 1.7
        if v in CLOSE: eye, tgt, lens = CLOSE[v]; cam.data.type = 'PERSP'; cam.data.lens = lens; cam.location = V(*eye); cam.rotation_euler = (V(*tgt) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = OUT + 'renders/' + PREFIX + '_' + v + '.png'; bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)
    res['shots'] = SHOTS
result = res
