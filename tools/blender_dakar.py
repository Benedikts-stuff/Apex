"""APEX Dakar (working title RALLY 450) - a 450 cc single-cylinder rally-raid bike of our own design in the style of the factory Dakar bikes,
built step by step so that every stage can be judged on its own. No real make's bodywork, colours or lettering are copied.

  STAGES   list of stages to build: 'chassis' (frame, subframe, swingarm with linkage, shock, fork, spoked wheels on desert tyres, brakes)
           -> 'engine' (engine, cooling, exhaust, final drive) -> 'controls' (bars, levers and master cylinders, wiring, lines, pegs, pedals)
           -> 'body' (front and rear tanks, seat, tail, skid plate, fenders, guards, navigation tower with screen and road book)
  LIFT     how far the sprung part is raised along the steering axis for ground clearance (default 0.05)
  SHOTS    list of preview views to render into blender/renders/<PREFIX>_<view>.png
  ROOT     the checkout to read the kit from and write into (default: the main checkout)
  EXPORT   True: bake AO into vertex colours and export the game assemblies to blender/bike_rally_<assembly>.glb (needs all four stages); the rig's
           measured points go to blender/renders/rally_export.json (js/models.js SPRUNG.rally)

Assemblies (the supermoto's set): body (frame, subframe) · swing (swingarm, pivots at PIV) · link (rocker, turns on the frame) · rod (dog bones)
  front (steered: clamps, outer fork tubes) · fork (steered + slides along the fork: stanchions, axle lugs, caliper, axle)
  wheelF / wheelR · shockU (damper body, turns about its top eye S0) · shockL (shaft, lower collar) · spring
Coordinates and material prefixes: see tools/blender_kit.py."""
import bpy, bmesh, math
from mathutils import Vector, Matrix

ROOT = globals().get('ROOT', '/Users/benedikt/Desktop/Apex/'); OUT = ROOT + 'blender/'
STAGES = globals().get('STAGES', ['chassis']); SHOTS = globals().get('SHOTS', []); PREFIX = globals().get('PREFIX', 'dk'); EXPORT = globals().get('EXPORT', False)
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
# rear linkage (rocker on the frame, dog bones to the swingarm), found by a search over the travel (tools/dakar_suspension_check.py checks it):
# over 300 mm of wheel travel the shock strokes 121 mm, the rate rising smoothly from 0.32 to 0.46; the dog bones never come near their dead
# point (43..90 degrees to the rocker); the shock's line passes 6 cm behind the pivot axle
S0, S1 = (-0.1211, 0.7813, 0.0), (-0.294, 0.3854, 0.0)   # shock: top eye on a cross member between the spars, bottom eye on the rocker
RK0, RK2, LF = (-0.3302, 0.3458), (-0.1865, 0.355), (-0.1909, 0.42)    # dog-bone eye on the swingarm, dog-bone eye on the rocker, rocker pivot on the frame
# Ground clearance: everything above is drawn for the frame at its base height. LIFT then raises the sprung part (frame, engine, clamps, shock,
# linkage) along the steering axis - so rake and trail stay as they are, and the fork comes out longer by the same amount - and the swingarm is
# bent round to the raised pivot (see the end of the build). +5 cm: 33 cm under the frame instead of 29.
LIFT = globals().get('LIFT', 0.05); D = (U[0] * LIFT, U[1] * LIFT)
def up(q): return (q[0] + D[0], q[1] + D[1]) + tuple(q[2:])                                          # a frame point where it ends up after the lift
def fp(s, z=0.0): return (F[0] + U[0] * s, F[1] + U[1] * s, z)                                    # point on the fork tube line, s metres above the axle
def sp(s, z=0.0): return (F[0] - N[0] * OFFSET + U[0] * s, F[1] - N[1] * OFFSET + U[1] * s, z)    # same on the steering axis
def pol(c, r, a, z=0.0): return (c[0] + r * math.cos(a), c[1] + r * math.sin(a), z)
def side(q, s): return (q[0], q[1], q[2] * s)
def fwd(q, d, z=None): return (q[0] + N[0] * d, q[1] + N[1] * d, q[2] if z is None else z)       # q moved d square to the fork, forwards

# ------------------------------------------------------------------ materials
FRAME = mat('G_dkframe', '1b1c20'); X_alu = mat('X_dkalu', 'b9bdc2'); X_steel = mat('X_dksteel', 'd6d8db'); X_cast = mat('X_dkcast', '7d8188'); X_dark = mat('X_dkdark', '2a2c31')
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

def label(name, text, target, c, h, sd, m, asm, tilt=0.0, shear=0.26, bold=0.012, lift=0.0016, track=1.02):
    """sponsor lettering and start numbers as real geometry (the supermoto's helper): the word is set in Blender's own typeface, slanted and
    emboldened, then every point of it is dropped onto `target` from the side `sd` (+1 right, -1 left) and lifted a hair. c = centre in the side
    view, h = letter height, tilt = angle of the base line."""
    cu = bpy.data.curves.new(OBJPRE + 'txt', 'FONT'); cu.body = text; cu.size = 1.0; cu.shear = shear; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.resolution_u = 3; cu.offset = bold; cu.space_character = track
    ob = bpy.data.objects.new(OBJPRE + 'txt', cu); scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob); bpy.data.curves.remove(cu)
    bm = bmesh.new(); bm.from_mesh(me); bpy.data.meshes.remove(me); ct, st = math.cos(tilt), math.sin(tilt); bad = []; k = h / 0.72
    for v in bm.verts:
        u, w = v.co.x * k * sd, v.co.y * k
        ok, loc, nrm, idx = target.ray_cast(V(c[0] + u * ct - w * st * sd, c[1] + u * st * sd + w * ct, sd * 0.8), Vector((0, sd, 0)))
        if ok: v.co = loc + nrm * lift
        else: bad.append(v)
    if bad: bmesh.ops.delete(bm, geom=bad, context='VERTS')
    out = V(0, 0, sd); bm.normal_update()
    for f in bm.faces:
        if f.normal.dot(out) < 0: f.normal_flip()
    return obj_from_bm(bm, name, m, asm, 80)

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
        rod('dogbone%d' % s, (RK2[0], RK2[1], s * 0.05), (RK0[0], RK0[1], s * 0.05), [0.012, 0.009, 0.009, 0.012], X_alu, 'rod', seg=10)
        plate('rk_lug%d' % s, hull(circ(RK0[0], RK0[1], 0.018, 12) + circ(-0.35, 0.41, 0.022, 12)), 0.007, X_swing, 'swing', off=s * 0.036, bevel=0.0015)
    sweep('linkbridge', [(-0.35, 0.412, -0.104), (-0.35, 0.412, 0.104)], 0.016, 0.02, X_swing, 'swing', e=4.0, ring=12)
    for (c, r, w, asm) in ((LF, 0.0095, 0.084, 'link'), (S1[:2], 0.0095, 0.062, 'link'), (RK2, 0.0085, 0.118, 'link'), (RK0, 0.0085, 0.118, 'swing')):
        cyl('rk_pin%.3f' % c[0], r, w, (c[0], c[1], 0), X_steel, asm, seg=10, bevel=0.0015)
    sd = (S1[0] - S0[0], S1[1] - S0[1])
    def shp(f): return (S0[0] + sd[0] * f, S0[1] + sd[1] * f, 0.0)
    cyl('shk_eyeT', 0.016, 0.038, S0, X_steel, 'body', seg=14, bevel=0.002); cyl('shk_eyeB', 0.015, 0.038, S1, X_steel, 'link', seg=14, bevel=0.002)
    rod('shk_head', shp(0.03), shp(0.1), 0.028, X_shock, 'shockU', seg=18)
    rod('shk_body', shp(0.1), shp(0.48), 0.0255, X_shock, 'shockU', seg=18)
    rod('shk_shaft', shp(0.46), shp(0.95), 0.009, C_chrome, 'shockL', seg=14)          # (its top stays inside the body over the whole stroke)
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
        rod('forkadj%d' % s, fp(0.918, z), fp(0.93, z), [0.012, 0.012, 0.010], mat('X_dkadj', '13a8a8'), 'front', seg=10)
        rod('forkS%d' % s, fp(0.11, z), fp(0.64, z), 0.026, X_gold, 'fork', seg=28)          # (its top stays below the cap at full travel)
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

# ================================================================== STAGE 2a: engine, cooling, exhaust, final drive
# Liquid-cooled 450 four-stroke single, cylinder leaning 8 degrees forward, between the cradle rails. The output shaft sits level with the
# swingarm pivot and just ahead of it, so the chain's top run clears the pivot axle.
EC = (0.06, 0.455); TILT = math.radians(8); ED = (math.sin(TILT), math.cos(TILT)); EP = (math.cos(TILT), -math.sin(TILT))      # crank centre, cylinder axis, forward normal
def ept(u, v=0.0, z=0.0): return (EC[0] + ED[0] * u + EP[0] * v, EC[1] + ED[1] * u + EP[1] * v, z)
SPR = (-0.10, 0.50); CL = (-0.03, 0.447); WP = (0.127, 0.407)                    # output sprocket, clutch centre, water pump
RZ = -0.35; crz, srz = math.cos(RZ), math.sin(RZ)                               # the radiators lean forward with the down tube
def rpt(o, lx, ly, dz=0.0): return (o[0] + lx * crz - ly * srz, o[1] + lx * srz + ly * crz, o[2] + dz)
RADO = (0.305, 0.77)                                                             # radiator centre (side view); they stand at z +-0.108
M_rubber = mat('M_dkrubber', '121214'); M_line = mat('M_dkline', '131417'); X_chain = mat('X_dkchain', '55585e')
if 'engine' in STAGES:
    X_case = mat('X_dkcase', '9a9ea5'); X_case2 = mat('X_dkcase2', '82868d'); G_cover = mat('G_dkcover', '1a1b1e'); X_cyl = mat('X_dkcyl', 'aeb2b8'); M_seam = mat('M_dkseam', '0c0c0d')
    X_pipe = mat('X_dkpipe', 'a49a8a'); X_can = mat('M_dkcarbon', '24262a'); X_ti = mat('X_dkti', '8f9298'); M_core = mat('M_dkcore', '101113'); M_bore = mat('M_dkbore', '050506')
    M_plug = mat('M_dkplug', 'c8331d')
    CASE = hull(circ(EC[0], EC[1], 0.104) + circ(-0.085, 0.485, 0.07) + circ(-0.03, 0.385, 0.052) + circ(0.165, 0.39, 0.046))
    plate('crankcase', CASE, 0.168, X_case, 'body', bevel=0.012, seg=3)
    plate('caseseam', hull(circ(EC[0], EC[1], 0.1052) + circ(-0.085, 0.485, 0.0712) + circ(-0.03, 0.385, 0.0532) + circ(0.165, 0.39, 0.0472)), 0.0028, M_seam, 'body', bevel=0)
    # right: clutch under a big round cover, water pump ahead of it, oil filter cap below. Left: generator cover on the crank, sprocket behind it
    plate('coverR', hull(circ(CL[0], CL[1], 0.107) + circ(WP[0], WP[1], 0.052) + circ(0.07, 0.37, 0.04)), 0.013, X_case2, 'body', off=0.0885, bevel=0.004)
    plate('coverR_seam', hull(circ(CL[0], CL[1], 0.1082) + circ(WP[0], WP[1], 0.0532) + circ(0.07, 0.37, 0.0412)), 0.002, M_seam, 'body', off=0.083, bevel=0)
    plate('coverL', hull(circ(EC[0], EC[1], 0.093) + circ(-0.01, 0.39, 0.042)), 0.013, X_case2, 'body', off=-0.0885, bevel=0.004)
    plate('coverL_seam', hull(circ(EC[0], EC[1], 0.0942) + circ(-0.01, 0.39, 0.0432)), 0.002, M_seam, 'body', off=-0.083, bevel=0)
    many('coverbolts', X_steel, 'body', lambda bm: [bm_tube(bm, (x, y, sg * 0.093), (x, y, sg * 0.099), 0.0048, 6) for (sg, pts) in
          ((1, [pol(CL, 0.1, math.radians(a))[:2] for a in (95, 140, 185, 230, 275)] + [pol(WP, 0.046, math.radians(a))[:2] for a in (-60, 10, 70)] + [(0.07, 0.335)]),
           (-1, [pol(EC, 0.0865, math.radians(a))[:2] for a in (10, 60, 110, 160, 215)] + [(-0.03, 0.36)])) for (x, y) in pts], 40)
    lathe('clutchcover', [(0.09, 0.093), (0.09, 0.103), (0.083, 0.107), (0.076, 0.123), (0.047, 0.131), (0.0, 0.132)], G_cover, 'body', 36, (CL[0], CL[1], 0), 40)
    lathe('clutchrim', [(0.094, 0.093), (0.094, 0.0995), (0.09, 0.103)], X_alu, 'body', 36, (CL[0], CL[1], 0), 40)
    many('clutchbolts', X_steel, 'body', lambda bm: [bm_tube(bm, pol(CL, 0.085, (k + 0.5) / 7 * 6.2832, 0.103), pol(CL, 0.085, (k + 0.5) / 7 * 6.2832, 0.111), 0.0046, 6) for k in range(7)], 40)
    # the covers' faces: a turned groove and radial ribs on the clutch cover, the same on the generator cover, three ribs over the pump
    lathe('clutchgroove', [(0.0625, 0.1295), (0.0625, 0.1305), (0.0595, 0.1308), (0.0595, 0.1298)], M_seam, 'body', 36, (CL[0], CL[1], 0), 40)
    many('clutchribs', G_cover, 'body', lambda bm: [bm_tube(bm, pol(CL, 0.05, (k + 0.25) / 6 * 6.2832, 0.1315), pol(CL, 0.075, (k + 0.25) / 6 * 6.2832, 0.1245), 0.0032, 6) for k in range(6)], 40)
    lathe('gengroove', [(0.05, -0.1255), (0.05, -0.1265), (0.047, -0.1268), (0.047, -0.1258)], M_seam, 'body', 32, (EC[0], EC[1], 0), 40)
    many('genribs', G_cover, 'body', lambda bm: [bm_tube(bm, pol(EC, 0.036, (k + 0.1) / 5 * 6.2832, -0.1275), pol(EC, 0.064, (k + 0.1) / 5 * 6.2832, -0.1205), 0.0032, 6) for k in range(5)], 40)
    lathe('genboss', [(0.022, -0.126), (0.022, -0.133), (0.016, -0.135), (0.0, -0.135)], X_alu, 'body', 20, (EC[0], EC[1], 0), 40)
    lathe('waterpump', [(0.041, 0.093), (0.041, 0.112), (0.033, 0.12), (0.0, 0.121)], X_case, 'body', 24, (WP[0], WP[1], 0), 40)
    many('pumpribs', X_case, 'body', lambda bm: [bm_tube(bm, (WP[0] - 0.024, WP[1] + dy, 0.1215), (WP[0] + 0.024, WP[1] + dy, 0.1215), 0.003, 6) for dy in (-0.014, 0.0, 0.014)], 40)
    lathe('oilfilter', [(0.026, 0.093), (0.026, 0.104), (0.02, 0.108), (0.0, 0.108)], X_alu, 'body', 18, (0.06, 0.362, 0), 40)
    lathe('gencover', [(0.076, -0.093), (0.076, -0.104), (0.065, -0.12), (0.032, -0.127), (0.0, -0.127)], G_cover, 'body', 32, (EC[0], EC[1], 0), 40)
    lathe('genrim', [(0.08, -0.093), (0.08, -0.0995), (0.076, -0.103)], X_alu, 'body', 32, (EC[0], EC[1], 0), 40)
    many('genbolts', X_steel, 'body', lambda bm: [bm_tube(bm, pol(EC, 0.07, k / 5 * 6.2832, -0.103), pol(EC, 0.07, k / 5 * 6.2832, -0.111), 0.0045, 6) for k in range(5)], 40)
    lathe('sprocketF', [(0.012, CHZ - 0.0055), (0.0335, CHZ - 0.0045), (0.0335, CHZ + 0.0035), (0.012, CHZ + 0.0045)], X_steel, 'body', 20, (SPR[0], SPR[1], 0), 30)
    plate('sprocketguard', hull(circ(SPR[0], SPR[1], 0.055) + circ(SPR[0] + 0.05, SPR[1] - 0.02, 0.035)), 0.008, G_cover, 'body', off=CHZ - 0.018, bevel=0.003)
    # cylinder, head and cam cover stacked up the cylinder axis; joint lines between them; the cam chain tunnel on the left
    sweep('cylinder', [ept(0.085), ept(0.20)], 0.064, 0.063, X_cyl, 'body', e=4.5, ring=20)
    for (u, w, h) in ((0.0925, 0.0738, 0.0718), (0.2, 0.0672, 0.0672), (0.297, 0.0705, 0.0745)): sweep('joint%.3f' % u, [ept(u - 0.0014), ept(u + 0.0014)], w, h, M_seam, 'body', e=4.6, ring=20)
    sweep('cylbase', [ept(0.078), ept(0.092)], 0.073, 0.071, X_case, 'body', e=5.0, ring=20)
    sweep('head', [ept(0.20), ept(0.214), ept(0.285), ept(0.297)], [0.066, 0.074, 0.074, 0.068], [0.066, 0.079, 0.079, 0.072], X_cyl, 'body', e=4.5, ring=20)
    sweep('camcover', [ept(0.297), ept(0.305), ept(0.332), ept(0.342)], [0.064, 0.066, 0.063, 0.05], [0.07, 0.073, 0.068, 0.05], G_cover, 'body', e=4.0, ring=20)
    sweep('camtunnel', [ept(0.06, 0.0, -0.072), ept(0.29, 0.0, -0.079)], 0.012, 0.03, X_cyl, 'body', e=5.0, ring=12)
    many('headbolts', X_steel, 'body', lambda bm: [bm_tube(bm, ept(0.297, v, z), ept(0.306, v, z), 0.006, 6) for v in (-0.062, 0.062) for z in (-0.05, 0.05)], 40)
    # ---- the castings' edges and ribs, so the engine does not read as smooth blocks
    # a flange round the case joint, standing proud of both halves
    plate('caseflange', hull(circ(EC[0], EC[1], 0.1075) + circ(-0.085, 0.485, 0.0735) + circ(-0.03, 0.385, 0.0555) + circ(0.165, 0.39, 0.0495)), 0.012, X_case2, 'body', bevel=0.002)
    # stiffening ribs cast into the case sides where no cover hides them: fanned over the front of the case, a pair under the cylinder
    def ribs(name, paths, z):
        for k, p in enumerate(paths): sweep('%s%d' % (name, k), [(x, y, z) for (x, y) in p], 0.0045, 0.0035, X_case, 'body', e=3.0, ring=8, smooth=3 if len(p) > 2 else 1)
    for sg in (-1, 1):
        ribs('caserib%d_' % sg, [[(0.205, 0.37), (0.17, 0.44), (0.142, 0.488)], [(0.18, 0.348), (0.135, 0.37)], [(0.208, 0.405), (0.19, 0.46)]], sg * 0.086)
    ribs('caseribL_', [[(-0.04, 0.545), (-0.075, 0.553)], [(0.10, 0.535), (0.14, 0.51)]], -0.086)
    # cylinder: two machined grooves round the barrel; head: three fins round it; cam cover: two ribs over its top
    for u in (0.118, 0.158): sweep('cylgroove%.3f' % u, [ept(u - 0.0013), ept(u + 0.0013)], 0.0648, 0.0638, M_seam, 'body', e=4.5, ring=20)
    for u in (0.228, 0.249, 0.27): sweep('headfin%.3f' % u, [ept(u - 0.0032), ept(u + 0.0032)], 0.081, 0.086, X_cyl, 'body', e=4.5, ring=20)
    for z in (-0.026, 0.026): sweep('camrib%.3f' % z, [ept(0.3405, -0.05, z), ept(0.3405, 0.05, z)], 0.004, 0.006, G_cover, 'body', e=3.0, ring=8)
    # cylinder base nuts on their studs, in the corners of the base flange
    many('basenuts', X_steel, 'body', lambda bm: [bm_tube(bm, ept(0.092, v, z), ept(0.104, v, z), 0.0075, 6) for v in (-0.058, 0.058) for z in (-0.056, 0.056)], 30)
    # exhaust flange studs
    many('exhstuds', X_steel, 'body', lambda bm: [bm_tube(bm, ept(0.256 + du, 0.092), ept(0.256 + du, 0.104), 0.0045, 6) for du in (-0.034, 0.034)], 30)
    # starter motor across the top of the gearbox
    cyl('starter', 0.031, 0.105, (-0.057, 0.573, -0.012), X_alu, 'body', axis='z', seg=18, bevel=0.004); cyl('starter_end', 0.027, 0.02, (-0.057, 0.573, -0.07), G_cover, 'body', axis='z', seg=18, bevel=0.004)
    # intake: the throttle body points up and back from the head, a rubber boot on up to where the airbox will sit, clear over the shock's top eye
    TB0, TB1, TB2 = ept(0.268, -0.07), (-0.005, 0.80, 0.0), (-0.06, 0.875, 0.0)
    rod('throttlebody', TB0, TB1, [0.03, 0.028, 0.028, 0.03], X_alu, 'body', seg=18)
    rod('intakeboot', TB1, TB2, [0.033, 0.036, 0.038, 0.041], M_rubber, 'body', seg=18)
    box('injector', (0.022, 0.045, 0.022), (0.03, 0.79, 0.0), X_dark, 'body', rot=(0, 0, 0.7), bevel=0.005)
    rod('exhport', ept(0.25, 0.066), ept(0.256, 0.09), 0.03, X_cyl, 'body', seg=16)
    # engine mounts: head stays to the spars, a plate pair from the down tube to the front of the case, one under it to the cradle, one at the back to the pivot plates
    HS = ept(0.30, -0.058)
    for sg in (-1, 1):
        cutplate('headstay%d' % sg, hull(circ(HS[0], HS[1], 0.016, 12) + circ(0.03, 0.895, 0.016, 12) + circ(-0.03, 0.862, 0.014, 12)), [circ(0.012, 0.86, 0.011, 10)], 0.006, FRAME, 'body', off=sg * 0.085)
        plate('mountF%d' % sg, hull(circ(0.262, 0.565, 0.017, 12) + circ(0.19, 0.42, 0.015, 12)), 0.006, FRAME, 'body', off=sg * 0.03, bevel=0.0015)
        plate('mountB%d' % sg, hull(circ(0.02, 0.31, 0.014, 12) + circ(0.0, 0.352, 0.013, 12)), 0.006, FRAME, 'body', off=sg * 0.09, bevel=0.0015)
        plate('mountR%d' % sg, hull(circ(-0.12, 0.535, 0.015, 12) + circ(-0.19, 0.56, 0.016, 12)), 0.006, FRAME, 'body', off=sg * 0.087, bevel=0.0015)
    for (x, y, w) in ((0.19, 0.42, 0.075), (0.0, 0.352, 0.192), (-0.12, 0.535, 0.186), (HS[0], HS[1], 0.183)): cyl('mountpin%.2f' % x, 0.0065, w, (x, y, 0), X_steel, 'body', seg=8, bevel=0)

    # ---- cooling: a big radiator either side of the down tube, leaning with it; hoses from the pump, from the head, and across under the tube
    for sg in (-1, 1):
        o = (RADO[0], RADO[1], sg * 0.108)
        box('rad_core%d' % sg, (0.028, 0.23, 0.104), o, M_core, 'body', rot=(0, 0, RZ), bevel=0.002)
        for k, ly in enumerate((0.127, -0.127)): box('rad_tank%d_%d' % (sg, k), (0.036, 0.026, 0.112), rpt(o, 0, ly), X_alu, 'body', rot=(0, 0, RZ), bevel=0.006)
        many('rad_fins%d' % sg, X_alu, 'body', lambda bm: [bm_tube(bm, rpt(o, fx, -0.1 + 0.0182 * k, -0.05), rpt(o, fx, -0.1 + 0.0182 * k, 0.05), 0.0016, 4) for fx in (0.0155, -0.0155) for k in range(12)], 80)
        for k, ly in enumerate((0.07, -0.07)): plate('rad_brk%d_%d' % (sg, k), hull(circ(*rpt(o, -0.016, ly)[:2], 0.012, 10) + circ(*rpt(o, -0.035, ly)[:2], 0.01, 10)), 0.005, FRAME, 'body', off=sg * 0.058, bevel=0.0015)
    RC = rpt((RADO[0], RADO[1], 0.108), 0.0, 0.155)
    cyl('rad_cap', 0.016, 0.018, RC, X_alu, 'body', axis='y', seg=14, bevel=0.003)
    RBR, RBL, RTL = rpt((RADO[0], RADO[1], 0.108), -0.01, -0.14), rpt((RADO[0], RADO[1], -0.108), -0.01, -0.14), rpt((RADO[0], RADO[1], -0.108), -0.01, 0.14)
    tube('hose_pump', [(WP[0] + 0.025, WP[1] + 0.02, 0.105), (0.19, 0.47, 0.11), (0.235, 0.55, 0.11), RBR], 0.0125, M_rubber, 'body', seg=10, smooth=6)
    tube('hose_cross', [RBR, (RBR[0] - 0.02, RBR[1] - 0.06, 0.06), (RBR[0] - 0.025, RBR[1] - 0.075, 0.0), (RBL[0] - 0.02, RBL[1] - 0.06, -0.06), RBL], 0.011, M_rubber, 'body', seg=10, smooth=6)
    tube('hose_head', [ept(0.275, 0.035, -0.074), (0.19, 0.76, -0.088), (0.27, 0.86, -0.1), RTL], 0.0125, M_rubber, 'body', seg=10, smooth=6)

    # ---- exhaust: as on the factory rally bikes the header leaves the front of the head, curls down round the right of the cylinder and runs back
    # low, outside the clutch cover and the pivot, to a titanium silencer climbing along the outside of the right swingarm arm - the space under
    # the seat belongs to the rear tank
    E0 = ept(0.256, 0.09)
    HDR = [E0, (0.228, 0.665, 0.012), (0.25, 0.59, 0.055), (0.235, 0.52, 0.11), (0.17, 0.47, 0.15), (0.06, 0.445, 0.168), (-0.06, 0.43, 0.172), (-0.18, 0.42, 0.174), (-0.30, 0.418, 0.18), (-0.42, 0.425, 0.19), (-0.48, 0.434, 0.197)]
    tube('header', HDR, [0.0205, 0.0205, 0.0205, 0.021, 0.0215, 0.022, 0.0225, 0.0225, 0.0235, 0.0245, 0.0245], X_pipe, 'body', seg=18, smooth=8)
    rod('hdr_flange', E0, (E0[0] + EP[0] * 0.012, E0[1] + EP[1] * 0.012, 0), 0.03, X_steel, 'body', seg=16)
    C0, C1 = (-0.50, 0.445, 0.2), (-0.99, 0.715, 0.21); cdv = Vector(C1) - Vector(C0); cl = cdv.length; cdv.normalize()
    def cpt(f): return tuple(Vector(C0) + cdv * (cl * f))
    rod('can_joint', (-0.465, 0.432, 0.195), cpt(0.05), [0.0255, 0.027, 0.03], X_ti, 'body', seg=18)
    sweep('can_cone', [cpt(0.02), cpt(0.12)], [0.03, 0.05], [0.032, 0.064], X_ti, 'body', e=[2.0, 3.6], ring=24)
    sweep('can', [cpt(0.12), cpt(0.88)], 0.05, 0.064, X_ti, 'body', e=3.6, ring=24)
    sweep('can_band0', [cpt(0.125), cpt(0.15)], 0.0515, 0.0655, X_steel, 'body', e=3.6, ring=24); sweep('can_band1', [cpt(0.85), cpt(0.875)], 0.0515, 0.0655, X_steel, 'body', e=3.6, ring=24)
    sweep('can_end', [cpt(0.88), cpt(0.94), cpt(1.0)], [0.051, 0.047, 0.036], [0.065, 0.06, 0.045], X_can, 'body', e=[3.6, 3.0, 2.4], ring=24, caps=False)
    spin('can_outlet', cpt(0.93), cpt(1.012), [(0.0, 0.0), (0.0, 0.021), (1.0, 0.021), (1.0, 0.0245), (0.86, 0.0245)], M_bore, 'body', seg=18)
    spin('can_tip', cpt(0.985), cpt(1.015), [(0.0, 0.03), (1.0, 0.027), (1.0, 0.0215), (0.0, 0.0215)], X_ti, 'body', seg=18)
    # one stay up to the subframe, inside the rear tank's line
    rod('can_stay', (cpt(0.55)[0], cpt(0.55)[1] + 0.04, 0.15), (-0.56, 0.90, 0.10), 0.007, FRAME, 'body', seg=8)
    rod('can_clamp', (cpt(0.55)[0], cpt(0.55)[1] + 0.03, 0.155), (cpt(0.55)[0], cpt(0.55)[1] + 0.07, 0.15), 0.011, X_steel, 'body', seg=10)

    # ---- final drive: chain round both sprockets (a stand-in, the game draws it link by link), slider on the left arm, guide at the back
    r1, r2 = 0.0335, 0.1264; dx, dy = SPR[0] - A[0], SPR[1] - A[1]; Dc = math.hypot(dx, dy); phi = math.atan2(dy, dx); al = math.acos((r2 - r1) / Dc); loop = []
    for k in range(21): loop.append(pol(A, r2, phi + al + (2 * math.pi - 2 * al) * k / 20, CHZ))
    for k in range(13): loop.append(pol(SPR, r1, phi - al + 2 * al * k / 12, CHZ))
    loop.append(loop[0])
    sweep('chain', loop, 0.0085, 0.0062, X_chain, 'swing', e=4.0, ring=8, caps=False)['noexport'] = 1
    sweep('chainslider', [(-0.24, 0.537, -0.106), (-0.30, 0.523, -0.105), (-0.38, 0.501, -0.104)], 0.013, 0.007, M_dark, 'swing', e=3.0, ring=10, smooth=3)
    plate('chainguide', [(-0.62, 0.285), (-0.55, 0.30), (-0.54, 0.255), (-0.625, 0.235)], 0.03, M_dark, 'swing', off=CHZ - 0.002, bevel=0.005)
    plate('guidemount', [(-0.60, 0.355), (-0.565, 0.36), (-0.56, 0.29), (-0.6, 0.285)], 0.006, X_swing, 'swing', off=-0.106, bevel=0.0015)
    res['engine'] = True

# ================================================================== STAGE 2b: bars, controls, wiring and lines
if 'controls' in STAGES:
    PARTS = globals().get('PARTS', ROOT + 'tools/blender_parts.py'); exec(compile(open(PARTS).read(), PARTS, 'exec'), globals())
    M_grip = mat('M_dkgrip', '3a3d44'); M_red = mat('G_dkred', 'c2141a'); M_wire = mat('M_dkwire', '1d1e21'); M_wred = mat('M_dkwirered', 'a3201b'); X_sw = mat('M_dkswitch', '2a2c31')
    # ---- handlebar: a wide, tall rally bend on high risers (the rider stands most of the day), a damper on the top clamp under it
    BC = fwd(sp(0.965), 0.02)
    HB = [(0.0, 0.0, 0.0), (0.0, 0.0, 0.07), (-0.004, 0.042, 0.15), (-0.012, 0.07, 0.235), (-0.026, 0.078, 0.335), (-0.042, 0.078, 0.43)]      # one half, relative to the centre
    def bar(z, dx=0.0, dy=0.0):
        a = min(abs(z), HB[-1][2])
        for k in range(len(HB) - 1):
            if HB[k][2] <= a <= HB[k + 1][2] + 1e-9:
                f = (a - HB[k][2]) / (HB[k + 1][2] - HB[k][2]); return (BC[0] + HB[k][0] + (HB[k + 1][0] - HB[k][0]) * f + dx, BC[1] + HB[k][1] + (HB[k + 1][1] - HB[k][1]) * f + dy, z)
    half = [(BC[0] + q[0], BC[1] + q[1], q[2]) for q in HB]
    tube('handlebar', [(q[0], q[1], -q[2]) for q in reversed(half[1:])] + half, [0.011, 0.011, 0.0115, 0.013, 0.0143, 0.0143, 0.0143, 0.013, 0.0115, 0.011, 0.011], X_dark, 'front', seg=12, smooth=5)
    for s in (-1, 1):
        rod('riser%d' % s, fwd(sp(0.899, s * 0.045), 0.012), (BC[0], BC[1] - 0.008, s * 0.045), [0.019, 0.0165, 0.017], X_dark, 'front', seg=14)
        cyl('barclamp%d' % s, 0.025, 0.036, (BC[0], BC[1], s * 0.045), X_dark, 'front', seg=20, bevel=0.004)
    sweep('barpad', [(BC[0] - 0.002, BC[1] + 0.017, -0.072), (BC[0] - 0.002, BC[1] + 0.017, 0.072)], 0.034, 0.03, M_dark, 'front', e=4.0, ring=16)
    # steering damper: a rotary damper on the top clamp, behind the stem between the risers (its link to the frame sits under it, out of sight)
    SD = fwd(sp(0.913), -0.032)
    box('stdamper', (0.06, 0.026, 0.056), SD, X_alu, 'front', rot=(0, 0, RAKE), bevel=0.008)
    cyl('stdamper_knob', 0.011, 0.012, (SD[0] - 0.008, SD[1] + 0.018, 0.0), mat('X_dkadj', '13a8a8'), 'front', axis='y', seg=12, bevel=0.002)
    LVP = {}
    for s in (-1, 1):
        tube('grip%d' % s, [bar(s * 0.318), bar(s * 0.43)], 0.0168, M_grip, 'front', seg=14)
        tube('gripflange%d' % s, [bar(s * 0.311), bar(s * 0.318)], 0.0215, M_grip, 'front', seg=14)
        tube('barend%d' % s, [bar(s * 0.43), (bar(s * 0.43)[0] - 0.003, bar(s * 0.43)[1], s * 0.438)], 0.0155, M_dark, 'front', seg=12)
        # master cylinder and lever: the bought-in CAD part (tools/blender_parts.py), clamped round the bar inboard of the grip - brake on the right, clutch (hydraulic) on the left
        LVP[s] = lever_set('ctl%d' % s, s, bar(s * 0.255), tuple(Vector(bar(s * 0.295)) - Vector(bar(s * 0.24))), (X_cast, X_alu, mat('M_dkresv', 'c9c6b4'), M_dark), 'front', yaw=0.06, roll=-0.2, resv=False)
    for sg in (-1, 1):
        rv = LVP[sg](0.029, -0.028, 0.03)
        box('resv%d' % sg, (0.036, 0.024, 0.04), rv, X_cast, 'front', bevel=0.005)
        box('resvcap%d' % sg, (0.039, 0.007, 0.043), (rv[0], rv[1] + 0.0145, rv[2]), M_dark, 'front', bevel=0.002)
    # right: throttle housing with the starter button. Left: switch block, and the road-book remote - three big buttons the rider finds with a glove on
    tube('throttle', [bar(0.29), bar(0.31)], 0.021, M_dark, 'front', seg=12)
    rod('throttle_out', (bar(0.298)[0] + 0.012, bar(0.298)[1] - 0.016, 0.298), (bar(0.298)[0] + 0.042, bar(0.298)[1] - 0.03, 0.29), 0.0065, M_dark, 'front', seg=8)
    cyl('startbtn', 0.0065, 0.008, (bar(0.3)[0] - 0.014, bar(0.3)[1] + 0.016, 0.3), M_red, 'front', axis='y', seg=10, bevel=0.002)
    tube('switchL', [bar(-0.29), bar(-0.307)], 0.02, M_dark, 'front', seg=12)
    RB = bar(-0.205, 0.004, 0.028)
    box('rbremote', (0.05, 0.03, 0.05), RB, X_sw, 'front', bevel=0.006)
    tube('rbclamp', [bar(-0.185), bar(-0.225)], 0.0165, X_sw, 'front', seg=12)
    for k, (dx, dz) in enumerate(((-0.012, -0.012), (-0.012, 0.012), (0.012, 0.0))):
        cyl('rbbtn%d' % k, 0.0072, 0.008, (RB[0] + dx, RB[1] + 0.017, RB[2] + dz), mat('M_dkbtn', '2d6fd1') if k < 2 else M_red, 'front', axis='y', seg=10, bevel=0.002)

    # ---- lines on the bars. Brake: braided line from the right master cylinder in a bow over the clamp to a guide on the lower clamp, then down
    # the back of the left leg to the caliper (that last piece flexes with the fork: a stand-in here). Clutch: a hydraulic line the same way on the left.
    G0 = fwd(fp(0.62), 0.05, -0.056)
    hose('brakeline', [LVP[1](*q) for q in LEVER_PORT] + [(BC[0] + 0.12, BC[1] - 0.03, 0.12), fwd(fp(0.84), 0.04, 0.03), fwd(fp(0.72), 0.045, -0.04), G0], 0.0046, X_chain, 'front', fit=X_alu)
    box('brakeguide', (0.014, 0.022, 0.018), G0, M_dark, 'front', rot=(0, 0, RAKE), bevel=0.003)
    HP = [G0, fwd(fp(0.50), 0.02, -0.06), fwd(fp(0.38), -0.042, -0.084), fwd(fp(0.2), -0.054, -0.09), pol(F, 0.165, math.radians(158), -0.074)]
    tube('brakeleg', HP, 0.0045, X_chain, 'front', seg=8, smooth=6)['noexport'] = 1
    d = Vector(HP[-2]) - Vector(HP[-1]); d.normalize(); rod('brakeleg_fit', tuple(Vector(HP[-1]) - d * 0.004), tuple(Vector(HP[-1]) + d * 0.018), 0.0078, X_alu, 'fork', seg=8)
    JL, JR = fwd(sp(0.72), 0.05, -0.034), fwd(sp(0.72), 0.05, 0.036)
    hose('clutchline_a', [LVP[-1](*q) for q in LEVER_PORT] + [(BC[0] + 0.13, BC[1] - 0.02, -0.1), fwd(fp(0.85), 0.04, -0.05), JL], 0.0044, X_chain, 'front', fit=X_alu)
    hose('throttlecable_a', [(bar(0.298)[0] + 0.042, bar(0.298)[1] - 0.03, 0.29), (BC[0] + 0.12, BC[1] - 0.05, 0.15), fwd(fp(0.83), 0.04, 0.06), JR], 0.0036, M_line, 'front')
    # the switch looms from both bar ends, bundled in the middle and down past the head into the frame
    JW = fwd(sp(0.74), 0.06, 0.0)
    tube('barloomR', [(bar(0.29)[0] + 0.01, bar(0.29)[1] - 0.02, 0.28), (BC[0] + 0.07, BC[1] - 0.05, 0.12), (BC[0] + 0.08, BC[1] - 0.07, 0.03), JW], 0.0042, M_wire, 'front', seg=6, smooth=5)
    tube('barloomL', [(RB[0] + 0.02, RB[1] - 0.02, RB[2] + 0.02), (BC[0] + 0.07, BC[1] - 0.05, -0.12), (BC[0] + 0.08, BC[1] - 0.07, -0.03), JW], 0.0048, M_wire, 'front', seg=6, smooth=5)
    if 'engine' in STAGES:
        # ---- lines round the engine: clutch line down the left of the frame to the slave cylinder on the case; throttle cables to the throttle body
        SL = (-0.06, 0.53, -0.098)
        cyl('clutchslave', 0.017, 0.022, SL, X_cast, 'body', seg=14, bevel=0.003)
        hose('clutchline_b', [(0.405, 0.905, -0.04), (0.31, 0.94, -0.08), (0.16, 0.885, -0.098), (0.02, 0.80, -0.104), (-0.05, 0.68, -0.1), (SL[0] + 0.004, SL[1] + 0.04, -0.1), (SL[0], SL[1] + 0.012, -0.1)], 0.0044, X_chain, 'body', fit=X_alu)
        tb = (TB0[0] - 0.005, TB0[1] + 0.03, 0.034)
        hose('throttlecable_b', [(0.40, 0.915, 0.035), (0.30, 0.88, 0.06), (0.15, 0.84, 0.05), (tb[0] + 0.02, tb[1] + 0.04, 0.045), tb], 0.0036, M_line, 'body')
        cyl('throttlepulley', 0.017, 0.012, tb, X_dark, 'body', seg=14, bevel=0.002)
        # ---- wiring: the main loom runs along the left spar from the head (where the tower's instruments will plug in) back to the ECU and the
        # battery under the seat; branches to the generator, the ignition coil on the plug, the injector, the starter. Starter cable in red.
        BAT, ECU = (-0.33, 0.775, 0.0), (-0.28, 0.865, -0.03)
        box('battery', (0.075, 0.095, 0.13), BAT, M_dark, 'body', bevel=0.006)
        box('battery_top', (0.077, 0.012, 0.132), (BAT[0], BAT[1] + 0.05, 0.0), X_sw, 'body', bevel=0.003)
        box('ecu', (0.1, 0.022, 0.07), ECU, X_alu, 'body', bevel=0.004)
        for sg in (-1, 1): plate('batstrap%d' % sg, [(BAT[0] - 0.04, BAT[1] + 0.06), (BAT[0] + 0.04, BAT[1] + 0.06), (BAT[0] + 0.045, BAT[1] - 0.05), (BAT[0] - 0.045, BAT[1] - 0.05)], 0.003, M_rubber, 'body', off=sg * 0.067, bevel=0.001)
        LOOM = [JW, (0.36, 0.96, -0.03), (0.25, 0.975, -0.07), (0.10, 0.905, -0.094), (-0.04, 0.84, -0.098), (-0.16, 0.835, -0.085), (ECU[0] + 0.05, ECU[1], -0.03)]
        tube('loom', LOOM, 0.0068, M_wire, 'body', seg=8, smooth=5)
        for k, q in enumerate(LOOM[2:5]): cyl('loomtie%d' % k, 0.0092, 0.005, q, X_steel, 'body', axis='x', seg=8, bevel=0)
        tube('loom_gen', [(-0.04, 0.84, -0.098), (-0.02, 0.70, -0.096), (0.0, 0.6, -0.1), (0.03, 0.53, -0.11)], 0.005, M_wire, 'body', seg=8, smooth=5)
        rod('plugcoil', ept(0.335), ept(0.385), [0.014, 0.013, 0.016, 0.018], M_dark, 'body', seg=12)
        box('plugcoil_head', (0.036, 0.022, 0.03), ept(0.395), M_plug, 'body', rot=(0, 0, -TILT), bevel=0.004)
        tube('loom_coil', [ept(0.395, 0.0, -0.015), ept(0.41, -0.03, -0.05), (0.06, 0.875, -0.09)], 0.0035, M_wire, 'body', seg=6, smooth=4)
        tube('loom_inj', [(0.03, 0.80, -0.012), (0.03, 0.83, -0.05), (0.03, 0.87, -0.09)], 0.003, M_wire, 'body', seg=6, smooth=4)
        tube('startcable', [(BAT[0] + 0.02, BAT[1] + 0.055, 0.04), (BAT[0] + 0.06, BAT[1] + 0.03, 0.06), (-0.17, 0.66, 0.035), (-0.10, 0.62, 0.0), (-0.057, 0.605, 0.0)], 0.0055, M_wred, 'body', seg=8, smooth=5)
        tube('earthcable', [(BAT[0] - 0.02, BAT[1] + 0.055, -0.04), (BAT[0] + 0.02, BAT[1] + 0.02, -0.075), (-0.2, 0.68, -0.09), (-0.175, 0.62, -0.092)], 0.005, M_wire, 'body', seg=8, smooth=5)
        # fuel: from the front tank's pump (the tank comes with the bodywork) down to the injector; breather from the cam cover down behind the engine
        hose('fuelline', [(0.12, 0.88, 0.05), (0.09, 0.86, 0.045), (0.045, 0.83, 0.03), (0.035, 0.805, 0.015)], 0.0052, M_line, 'body', fit=X_alu)
        tube('breather', [ept(0.33, -0.045, 0.035), ept(0.35, -0.085, 0.05), ept(0.26, -0.13, 0.075), ept(0.08, -0.135, 0.08), ept(-0.08, -0.11, 0.07)], 0.006, M_rubber, 'body', seg=8, smooth=6)
        # radiator overflow: from the filler neck in to the down tube and down its back to below the engine
        tube('overflow', [(RC[0] - 0.012, RC[1] - 0.004, RC[2] - 0.01), (RC[0] - 0.03, RC[1] - 0.03, 0.05), (0.33, 0.80, 0.028), (0.268, 0.68, 0.026), (0.245, 0.55, 0.03), (0.236, 0.42, 0.034), (0.228, 0.35, 0.034)], 0.0042, M_rubber, 'body', seg=6, smooth=5)

    # ---- footrests: wide toothed pegs on the brackets; brake pedal with its master cylinder on the right, gear lever on the left
    PEG = (-0.158, 0.372)
    for s in (-1, 1):
        box('peg%d' % s, (0.058, 0.014, 0.082), (PEG[0], PEG[1], s * 0.166), X_steel, 'body', bevel=0.003)
        many('pegteeth%d' % s, X_steel, 'body', lambda bm: [bm_tube(bm, (PEG[0] + dx, PEG[1] + 0.006, s * 0.128), (PEG[0] + dx, PEG[1] + 0.006, s * 0.205), 0.0038, 5) for dx in (-0.024, -0.008, 0.008, 0.024)], 40)
        cyl('pegpin%d' % s, 0.006, 0.03, (PEG[0], PEG[1] - 0.002, s * 0.118), X_steel, 'body', seg=8, bevel=0)
        cyl('pegspring%d' % s, 0.007, 0.022, (PEG[0] + 0.012, PEG[1] + 0.004, s * 0.118), M_spring, 'body', seg=8, bevel=0)
    sweep('brakepedal', [(PEG[0] + 0.012, PEG[1] - 0.026, 0.128), (-0.10, 0.352, 0.136), (-0.05, 0.37, 0.15), (-0.03, 0.378, 0.158)], 0.0045, [0.011, 0.009, 0.008, 0.008], X_alu, 'body', e=3.0, ring=8, smooth=4)
    box('braketoe', (0.03, 0.012, 0.04), (-0.026, 0.381, 0.176), X_steel, 'body', bevel=0.003)
    if 'engine' in STAGES:
        rod('rmaster', (-0.112, 0.395, 0.13), (-0.118, 0.468, 0.13), [0.0115, 0.011, 0.0095], X_cast, 'body', seg=12)
        rod('rmaster_rod', (-0.11, 0.352, 0.134), (-0.112, 0.395, 0.13), 0.004, X_steel, 'body', seg=6)
        cyl('rresv', 0.014, 0.03, (-0.1195, 0.486, 0.13), mat('M_dkresv', 'c9c6b4'), 'body', axis='y', seg=14, bevel=0.003); cyl('rresv_cap', 0.0155, 0.008, (-0.1195, 0.505, 0.13), M_dark, 'body', axis='y', seg=14, bevel=0.002)
        # rear brake line: from the master cylinder back past the pivot (where it can ride with the arm) along the outside of the right arm, down to the caliper
        rcal = pol(A, 0.104, math.radians(276), 0.07)
        hose('rbrakeline', [(-0.118, 0.47, 0.13), (-0.13, 0.482, 0.134), (-0.18, 0.478, 0.146),(-0.27, 0.488, 0.142), (-0.42, 0.452, 0.137), (-0.60, 0.405, 0.13), (-0.70, 0.37, 0.124), (-0.725, 0.31, 0.112), (rcal[0] + 0.012, rcal[1] + 0.03, 0.09), (rcal[0] + 0.006, rcal[1] + 0.02, 0.082)], 0.0042, X_chain, 'swing', fit=X_alu)
        for k, q in enumerate(((-0.42, 0.452, 0.137), (-0.60, 0.405, 0.13))): box('rbrakeclip%d' % k, (0.014, 0.012, 0.012), q, M_dark, 'swing', bevel=0.003)
    sweep('gearlever', [(0.04, 0.36, -0.108), (-0.01, 0.362, -0.124), (-0.075, 0.368, -0.136)], 0.0045, [0.011, 0.008, 0.007], X_alu, 'body', e=3.0, ring=8, smooth=4)
    cyl('gearshaft', 0.011, 0.016, (0.04, 0.36, -0.104), X_steel, 'body', seg=10, bevel=0.002)
    rod('geartip', (-0.075, 0.368, -0.134), (-0.075, 0.368, -0.176), 0.0085, M_grip, 'body', seg=10)
    res['controls'] = True

# ================================================================== STAGE 3: bodywork, seat, rally tower
# The factory-rally layout (KTM 450 Rally, Kove 450 Rally as references): slim motocross-style shrouds with a pointed nose high beside the fork;
# under them two low black front tanks either side of the engine's front; a slim tank under the seat's nose, the seat running all the way forward
# onto it; a big rear tank under the seat that drops down behind the engine; a long thin tail. A small rounded light mask under a tall, curved
# screen, the navigation tower's black side plates showing behind it - the tower is carried on the frame and does not steer.
# Livery: white with a navy blade and a yellow pinstripe, black lower tanks, the frame's blue showing between.
# Everything here is drawn in the frame's own coordinates (before LIFT).
if 'body' in STAGES:
    G_white = mat('G_dkwhite', 'efefea'); G_navy = mat('G_dknavy', '1f2f5c'); G_turq = mat('G_dkturq', '13a8a8'); G_yel = mat('G_dkyellow', 'f2a900'); M_seat = mat('M_dkseat', '17181b'); M_skid = mat('M_dkskid', '2b2c30')
    G_black = mat('G_dkblack', '141518'); S_screen = mat('S_dkscreen', 'cfdae2'); S_screen.diffuse_color = (*lin('cfdae2'), 0.25); G_lens = mat('G_dklens', 'e9f1f8'); L_tail = mat('L_dktail', 'ff2a1e')
    M_paper = mat('M_dkpaper', 'ece6d2'); X_tdark = mat('X_dktower', '2a2c31'); G_red = mat('G_dkred', 'd7261e')
    T_white = mat('G_dktxtwhite', 'f4f4f0'); T_navy = mat('G_dktxtnavy', '1f2f5c'); T_black = mat('G_dktxtblack', '101114')
    def lerp(a, b, n=5): return [tuple(a[k] + (b[k] - a[k]) * i / (n - 1) for k in range(3)) for i in range(n)]
    def tight(G, f=0.16):
        """repeat a control grid's outer rows and columns a little way in: after smoothing, edges and corners stay crisp"""
        def mix(a, b, t): return tuple(a[k] + (b[k] - a[k]) * t for k in range(3))
        G = [[row[0], mix(row[0], row[1], f)] + list(row[1:-1]) + [mix(row[-1], row[-2], f), row[-1]] for row in G]
        return [G[0], [mix(a, b, f) for a, b in zip(G[0], G[1])]] + G[1:-1] + [[mix(a, b, f) for a, b in zip(G[-1], G[-2])], G[-1]]
    def coons(top, bot, left, right, bulge=0.0):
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
    def facet(name, a, b, c, d, m, asm, sg, bulge=0.01, th=0.006, sub=1):
        """a panel on side sg: the quad a (front top) - b (rear top) - c (rear bottom) - d (front bottom), straight edges, bellied out a little"""
        return panel(name, tight([[side(q, sg) for q in row] for row in coons(lerp(a, b), lerp(d, c), lerp(a, d), lerp(b, c), bulge)], 0.08), th, m, asm, subsurf=sub)
    def across(name, path, m, asm, th=0.005, crown=0.02, n=3):
        """a panel across the bike: path = [(x, y, half width)] front to back, each row crowned up in the middle by `crown`"""
        rows = [[(x, y - crown * (k / n) ** 2 + crown, w * k / n) for k in range(-n, n + 1)] for (x, y, w) in path]
        return panel(name, tight(rows, 0.1), th, m, asm, subsurf=1)
    def off(a, b, d):                                      # the line a-b moved d to its left (in the side view)
        dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy); return (a[0] - dy / L * d, a[1] + dx / L * d), (b[0] - dy / L * d, b[1] + dx / L * d)

    # ---- tank: slim, between the spars under the seat's nose; the filler just ahead of the seat
    loft('tank', [dict(x=0.275, y=0.99, w=0.03, ht=0.02, hb=0.04, e=2.6), dict(x=0.23, y=0.99, w=0.065, ht=0.035, hb=0.07, e=2.8), dict(x=0.14, y=0.97, w=0.09, ht=0.04, hb=0.085, e=2.9),
                  dict(x=0.03, y=0.935, w=0.095, ht=0.035, hb=0.08, e=2.8), dict(x=-0.06, y=0.91, w=0.075, ht=0.022, hb=0.06, e=2.6), dict(x=-0.12, y=0.90, w=0.05, ht=0.012, hb=0.04, e=2.4)], G_black, 'body', ring=20, subsurf=2)
    cyl('filler', 0.027, 0.016, (0.245, 1.022, 0), G_black, 'body', axis='y', seg=22, bevel=0.004); cyl('filler_top', 0.02, 0.006, (0.245, 1.032, 0), X_alu, 'body', axis='y', seg=18, bevel=0.002)
    tube('filler_vent', [(0.245, 1.036, 0.0), (0.27, 1.05, 0.0), (0.33, 1.04, 0.01)], 0.0032, mat('M_dkvent', 'e6c21a'), 'body', seg=6, smooth=4)
    # airbox under the seat, between the frame rails; the intake boot runs into its front
    loft('airbox', [dict(x=-0.03, y=0.865, w=0.07, ht=0.04, hb=0.05, e=3.4), dict(x=-0.12, y=0.86, w=0.085, ht=0.035, hb=0.05, e=3.6), dict(x=-0.22, y=0.86, w=0.08, ht=0.03, hb=0.035, e=3.2)], G_black, 'body', ring=16, subsurf=1)

    # ---- seat: long, flat at the back, climbing onto the tank all the way to the filler
    SEATS = [dict(x=0.215, y=1.03, w=0.035, ht=0.008, hb=0.01, e=2.4), dict(x=0.15, y=1.022, w=0.065, ht=0.014, hb=0.016, e=2.8), dict(x=0.06, y=0.99, w=0.09, ht=0.02, hb=0.025, e=3.2),
             dict(x=-0.05, y=0.955, w=0.11, ht=0.022, hb=0.035, e=3.6), dict(x=-0.18, y=0.928, w=0.12, ht=0.022, hb=0.03, e=3.8), dict(x=-0.35, y=0.915, w=0.122, ht=0.02, hb=0.018, e=3.8),
             dict(x=-0.52, y=0.922, w=0.11, ht=0.02, hb=0.018, e=3.6), dict(x=-0.62, y=0.945, w=0.09, ht=0.016, hb=0.012, e=3.2), dict(x=-0.70, y=0.972, w=0.062, ht=0.011, hb=0.01, e=2.8)]
    loft('seat', SEATS, M_seat, 'body', ring=18, subsurf=2)
    def seat_top(x):
        S = SEATS
        for a, b in zip(S, S[1:]):
            if b['x'] <= x <= a['x']: f = (a['x'] - x) / (a['x'] - b['x']); return a['y'] + a['ht'] + (b['y'] + b['ht'] - a['y'] - a['ht']) * f
        return S[-1]['y'] + S[-1]['ht']
    many('seatribs', mat('M_dkseatrib', '2b2d33'), 'body', lambda bm: [bm_tube(bm, (x, seat_top(x) - 0.002, -0.075 if x > 0.0 else -0.09), (x, seat_top(x) - 0.002, 0.075 if x > 0.0 else 0.09), 0.003, 5) for x in [0.12 - 0.035 * k for k in range(21)]], 50)

    def wrap(G, top=(0.0, 0.0), bot=(0.0, 0.0), first=(0.0, 0.0), last=(0.0, 0.0)):
        """roll a panel's edges in, so it reads as a moulded part with soft, rounded edges and not as a sheet: G rows run top to bottom, columns
        first to last, on the right-hand side; each pair says how far that edge turns in (towards the middle) and how far it runs on (up, down,
        back, forward)"""
        R = [list(r) for r in G]
        if top[0]: R.insert(0, [(x, y + top[1], z - top[0]) for (x, y, z) in R[0]])
        if bot[0]: R.append([(x, y - bot[1], z - bot[0]) for (x, y, z) in R[-1]])
        if first[0]: R = [[(r[0][0] - first[1], r[0][1], r[0][2] - first[0])] + r for r in R]
        if last[0]: R = [r + [(r[-1][0] + last[1], r[-1][1], r[-1][2] - last[0])] for r in R]
        return R
    def moulded(name, G, m, asm, sg, th=0.005, **rolls):
        return panel(name, [[side(q, sg) for q in row] for row in wrap(G, **rolls)], th, m, asm, subsurf=2)

    # ---- side skin: one moulded part each side from the pointed nose beside the fork over the front of the tank, under the seat, down over the
    # rear tank behind the engine and up into the tail's tip - it flows in one piece as on the factory bikes; its edges roll in under the seat and
    # the tail deck. Columns run from the tail's tip to the nose; the dip in its bottom edge at the frame is where the black side cover shows.
    SK_top = [(-1.0, 1.025, 0.02), (-0.935, 1.018, 0.045), (-0.86, 1.003, 0.065), (-0.75, 0.975, 0.085), (-0.63, 0.935, 0.10), (-0.50, 0.922, 0.112), (-0.35, 0.918, 0.117),
              (-0.20, 0.917, 0.12), (-0.08, 0.925, 0.13), (0.05, 0.937, 0.138), (0.18, 0.95, 0.15), (0.33, 0.955, 0.167), (0.51, 0.93, 0.176)]
    SK_bot = [(-1.0, 1.017, 0.024), (-0.935, 1.0, 0.07), (-0.86, 0.975, 0.1), (-0.75, 0.94, 0.125), (-0.63, 0.83, 0.124), (-0.53, 0.71, 0.13), (-0.40, 0.625, 0.133),
              (-0.27, 0.586, 0.134), (-0.16, 0.58, 0.132), (-0.06, 0.80, 0.14), (0.10, 0.795, 0.16), (0.26, 0.77, 0.175), (0.36, 0.73, 0.179)]
    SK_nose = [(0.51, 0.93, 0.176), (0.47, 0.88, 0.179), (0.43, 0.83, 0.181), (0.39, 0.775, 0.181), (0.36, 0.73, 0.179)]
    SA, SB = (0.10, 0.79), (0.52, 0.905)                   # the front slash: black below it
    PA, PB = (-0.62, 0.79), (-0.15, 0.62)                  # the rear slash: black below it - the two meet in a V over the frame
    for sg in (-1, 1):
        sk = moulded('skin%d' % sg, coons(SK_top, SK_bot, lerp(SK_top[0], SK_bot[0]), SK_nose, 0.02), G_turq, 'body', sg, 0.005, top=(0.02, 0.006), bot=(0.03, 0.005), last=(0.028, 0.008))
        # livery: turquoise, black below a V of two slashes, each edged by a white stripe and a thin black pin; a white field for the start number (the game prints the rider's),
        # the brand big on the front (all names made up). Lettering first, while the skin is whole.
        label('ad_apex%d' % sg, 'APEX', sk, (0.21, 0.888), 0.052, sg, T_white, 'body', tilt=0.04 * sg)
        label('ad_model%d' % sg, 'RALLY 450', sk, (0.31, 0.787), 0.019, sg, T_white, 'body', tilt=0.267 * sg)
        label('ad_korvex%d' % sg, 'KORVEX', sk, (-0.47, 0.703), 0.02, sg, T_white, 'body', tilt=-0.347 * sg)
        label('ad_oktan%d' % sg, 'OKTAN 98', sk, (-0.235, 0.85), 0.016, sg, T_white, 'body', tilt=0.0)
        for nm, (a, b) in (('F', (SA, SB)), ('R', (PA, PB))): band([sk], 'skin_black%s%d' % (nm, sg), *off(a, b, -0.1), 0.1, 0.9, G_black, 'body')
        for nm, (a, b) in (('F', (SA, SB)), ('R', (PA, PB))):
            band([sk], 'skin_white%s%d' % (nm, sg), *off(a, b, 0.014), 0.007, 0.9, G_white, 'body')
            band([sk], 'skin_pin%s%d' % (nm, sg), *off(a, b, 0.029), 0.0024, 0.9, G_black, 'body')
        fld = band([sk], 'skin_field%d' % sg, (-0.75, 0.83), (0.0, 0.83), 0.055, -0.325, G_white, 'body')
        band([fld], 'skin_fieldback%d' % sg, (-0.75, 0.83), (0.0, 0.83), 0.06, -0.475, G_turq, 'body')

        # ---- lower front tank: black, low beside the engine's front, outside the radiators' foot and above the header, rolled under all round
        top = lerp((-0.02, 0.75, 0.163), (0.38, 0.73, 0.176)); bot = lerp((0.03, 0.575, 0.158), (0.27, 0.55, 0.168))
        moulded('tankL%d' % sg, coons(top, bot, lerp(top[0], bot[0]), lerp(top[-1], bot[-1]), 0.016), G_black, 'body', sg, top=(0.02, 0.006), bot=(0.04, 0.006), first=(0.035, 0.008), last=(0.04, 0.006))
        cyl('tankL_cap%d' % sg, 0.018, 0.01, (0.2, 0.66, sg * 0.186), mat('X_dkadj', '13a8a8'), 'body', axis='z', seg=14, bevel=0.002)
        # ---- side cover: black, over the frame and the cylinder's flank, closing the bodywork between the front and the rear tanks
        top = lerp((-0.14, 0.83, 0.122), (0.03, 0.785, 0.146)); bot = lerp((-0.17, 0.60, 0.125), (0.03, 0.578, 0.146))
        moulded('sidecover%d' % sg, coons(top, bot, lerp(top[0], bot[0]), lerp(top[-1], bot[-1]), 0.006), G_black, 'body', sg, 0.004, bot=(0.02, 0.004))
        tube('grab%d' % sg, [(-0.70, 0.955, sg * 0.094), (-0.715, 0.99, sg * 0.094), (-0.80, 1.012, sg * 0.083), (-0.825, 0.995, sg * 0.078)], 0.0075, X_tdark, 'body', seg=10, smooth=4)
    cyl('fillerR', 0.022, 0.012, (-0.57, 0.936, -0.098), G_black, 'body', axis='y', seg=18, bevel=0.003)

    # ---- tail: its deck, crowned, meets the skin's top edge, so tail and tank are one shape; black underneath; tail light under the tip, the plate below
    TD = [(-0.56, 0.926, 0.106), (-0.63, 0.935, 0.10), (-0.75, 0.975, 0.085), (-0.86, 1.003, 0.065), (-0.935, 1.018, 0.045), (-1.0, 1.025, 0.02)]
    panel('taildeck', [[(x, y + 0.016 * (1 - (k / 3) ** 2), w * k / 3) for k in range(-3, 4)] for (x, y, w) in TD], 0.005, G_turq, 'body', subsurf=2)
    across('tailunder', [(-0.66, 0.94, 0.122), (-0.75, 0.958, 0.122), (-0.83, 0.982, 0.105), (-0.91, 1.0, 0.075), (-0.99, 1.017, 0.026)], G_black, 'body', 0.004, 0.008)
    box('taillight', (0.03, 0.016, 0.06), (-0.955, 0.993, 0.0), L_tail, 'body', rot=(0, 0, 0.15), bevel=0.004)
    plate('plateholder', [(-0.03, -0.06), (0.03, -0.06), (0.03, 0.0), (-0.03, 0.0)], 0.004, G_black, 'body', origin=(-0.955, 0.99, 0.0), ex=(0, 0, 1), ey=(0.45, 0.89, 0), bevel=0.001)
    plate('numberplate', [(-0.08, -0.045), (0.08, -0.045), (0.08, 0.045), (-0.08, 0.045)], 0.003, G_white, 'body', origin=(-0.968, 0.935, 0.0), ex=(0, 0, 1), ey=(0.45, 0.89, 0), bevel=0.0015)          # (high and leaning back: clear of the tyre at full travel)

    # ---- skid plate: a shell under the engine, up its sides and over the front of the frame; a tool box let into its front
    across('skid_bottom', [(0.27, 0.284, 0.112), (0.12, 0.282, 0.118), (-0.02, 0.282, 0.118), (-0.14, 0.29, 0.105)], M_skid, 'body', 0.006, -0.004)
    across('skid_front', [(0.30, 0.44, 0.12), (0.285, 0.36, 0.118), (0.27, 0.284, 0.112)], M_skid, 'body', 0.006, -0.01)          # (it stays behind the front tyre at full travel)
    for sg in (-1, 1): facet('skid_side%d' % sg, (0.30, 0.44, 0.122), (0.02, 0.435, 0.137), (0.02, 0.29, 0.122), (0.27, 0.284, 0.114), M_skid, 'body', sg, 0.004, 0.006)
    box('toolbox', (0.045, 0.085, 0.12), (0.285, 0.36, 0.0), G_black, 'body', rot=(0, 0, -0.2), bevel=0.008)
    many('skidbolts', X_steel, 'body', lambda bm: [bm_tube(bm, (x, y, sg * 0.13), (x, y, sg * 0.142), 0.005, 6) for (x, y) in ((0.28, 0.42), (0.06, 0.41), (0.25, 0.31)) for sg in (-1, 1)], 30)

    # ---- front fender: high and long under the lower clamp, short behind so it clears the radiators at full lock
    # (domed over the wheel with a raised spine and turned-down edges, as on the supermoto; broadest ahead of the fork, then running to a point)
    FF = [(0.43, 0.87, 0.045, 0.004, 0.0), (0.50, 0.90, 0.06, 0.012, 0.006), (0.60, 0.912, 0.08, 0.022, 0.016), (0.71, 0.905, 0.092, 0.027, 0.022), (0.81, 0.885, 0.09, 0.026, 0.022),
          (0.89, 0.862, 0.066, 0.02, 0.016), (0.95, 0.842, 0.032, 0.01, 0.008), (0.975, 0.835, 0.008, 0.003, 0.002)]
    panel('fenderF', tight([[(x, y - d, -w), (x, y, -w * 0.86), (x, y + c * 0.62, -w * 0.4), (x, y + c, 0.0), (x, y + c * 0.62, w * 0.4), (x, y, w * 0.86), (x, y - d, w)] for (x, y, w, c, d) in FF], 0.2), 0.0045, G_white, 'front')
    for sg in (-1, 1): rod('fender_stay%d' % sg, (0.47, 0.895, sg * 0.042), (sp(0.655)[0] + N[0] * 0.03, sp(0.655)[1] + N[1] * 0.03 - 0.014, sg * 0.05), 0.007, M_dark, 'front', seg=8)

    # ---- navigation tower: a forged bracket off the steering head between the clamps (narrow enough for the fork legs at full lock) carries two
    # black side plates, lightened; between them the road book, tilted to the rider, a trip meter either side; in front a small rounded light
    # LED module, all behind a big clear screen wrapped round the tower (after the factory rally bikes)
    TDY = 0.06                                                              # how far the road book stands above the first draft
    plate('towerbrk', hull(circ(0.43, 1.025, 0.022) + circ(0.63, 1.035, 0.03) + circ(0.60, 1.105, 0.022)), 0.036, X_tdark, 'body', bevel=0.004)
    for sg in (-1, 1):
        cutplate('towerside%d' % sg, hull(circ(0.615, 1.0, 0.03) + circ(0.555, 1.31, 0.03) + circ(0.60, 1.33, 0.02) + circ(0.66, 1.02, 0.02)),
                 [circ(0.60, 1.08, 0.02, 14), circ(0.585, 1.17, 0.02, 14), circ(0.575, 1.25, 0.018, 14)], 0.005, X_tdark, 'body', off=sg * 0.088)
    # the tower's spine: a carbon web on the centre line from the bracket up behind the light, and the nav holder's lightened plate on top
    M_carbon = mat('M_dkcarbon', '24262a')
    plate('towerspine', hull(circ(0.625, 1.04, 0.03) + circ(0.655, 1.28, 0.025) + circ(0.60, 1.40, 0.025) + circ(0.56, 1.12, 0.03)), 0.034, M_carbon, 'body', bevel=0.006)
    cutplate('navtop', [(-0.11, -0.055), (0.11, -0.055), (0.12, 0.0), (0.11, 0.055), (-0.11, 0.055), (-0.12, 0.0)],
             [circ(-0.06, 0.0, 0.025, 6), circ(0.0, 0.0, 0.025, 6), circ(0.06, 0.0, 0.025, 6)], 0.005, X_tdark, 'body', origin=(0.60, 1.47, 0.0), ex=(0, 0, 1), ey=(0.96, 0.28, 0))
    for sg in (-1, 1): rod('navpost%d' % sg, (0.565, 1.39, sg * 0.088), (0.585, 1.465, sg * 0.1), 0.006, X_tdark, 'body', seg=8)
    # the light: a narrow, chamfered LED module with two projectors stacked and a daylight bar between them, in a turquoise frame, leaning back
    # with the screen; it stands on the spine's front edge, inside the screen
    HLC = Vector((0.69, 1.165)); HEY = Vector((-0.2, 0.98)).normalized(); HN = Vector((HEY.y, -HEY.x))          # centre, up the face, out of the face
    def hl(v, n, z=0.0): q = HLC + HEY * v + HN * n; return (q.x, q.y, z)
    OCT = [(-0.034, -0.105), (0.034, -0.105), (0.05, -0.08), (0.05, 0.07), (0.04, 0.105), (-0.04, 0.105), (-0.05, 0.07), (-0.05, -0.08)]
    plate('headlight_frame', [(u * 1.16, v * 1.1) for (u, v) in OCT], 0.044, G_turq, 'body', origin=hl(0, -0.004), ex=(0, 0, 1), ey=(HEY.x, HEY.y, 0), bevel=0.006)
    plate('headlight', OCT, 0.05, mat('X_dkhead', '232529'), 'body', origin=hl(0, 0.0), ex=(0, 0, 1), ey=(HEY.x, HEY.y, 0), bevel=0.004)
    for k, v in enumerate((-0.052, 0.052)):
        r = 0.025
        spin('hl_bezel%d' % k, hl(v, 0.018), hl(v, 0.029), [(0.0, r + 0.006), (1.0, r + 0.006), (1.0, r)], G_black, 'body', seg=24)
        spin('hl_bowl%d' % k, hl(v, 0.016), hl(v, 0.024), [(0.0, 0.0), (0.0, r * 0.4), (1.0, r)], C_chrome, 'body', seg=24)
        spin('hl_lens%d' % k, hl(v, 0.024), hl(v, 0.029), [(0.0, 0.0), (0.0, r * 0.98), (1.0, r * 0.9), (1.0, 0.0)], G_lens, 'body', seg=24)
    plate('hl_drl', [(-0.032, -0.0045), (0.032, -0.0045), (0.032, 0.0045), (-0.032, 0.0045)], 0.004, G_lens, 'body', origin=hl(0.0, 0.026), ex=(0, 0, 1), ey=(HEY.x, HEY.y, 0), bevel=0.001)
    many('hl_bolts', X_steel, 'body', lambda bm: [bm_tube(bm, hl(v, 0.024, u), hl(v, 0.029, u), 0.0035, 6) for (u, v) in ((-0.034, -0.088), (0.034, -0.088), (-0.036, 0.0), (0.036, 0.0), (-0.034, 0.088), (0.034, 0.088))], 30)
    # the screen: big and clear, from just above the fender up past the road book, wrapped round the tower's front and sides and rounded at the top;
    # its wings stay ahead of the hand levers' sweep at full lock. Rows: (height, front, half width, how far the sides reach back, droop of the top corners)
    SCR = [(1.00, 0.765, 0.10, 0.10, 0.0), (1.08, 0.762, 0.14, 0.15, 0.0), (1.20, 0.745, 0.155, 0.16, 0.0), (1.32, 0.715, 0.16, 0.14, 0.0), (1.44, 0.68, 0.16, 0.12, 0.012),
           (1.54, 0.65, 0.15, 0.10, 0.03), (1.60, 0.63, 0.115, 0.07, 0.05)]
    rows = [[(xf - d * (1 - math.cos(a)), y - dr * (1 - math.cos(a)), w * math.sin(a)) for a in [math.pi / 2 * k / 4 for k in range(-4, 5)]] for (y, xf, w, d, dr) in SCR]
    panel('screen', tight(rows, 0.06), 0.004, S_screen, 'body', subsurf=2)
    for sg in (-1, 1): rod('screenstay%d' % sg, (0.60, 1.33, sg * 0.09), (0.60, 1.33, sg * 0.152), 0.005, X_tdark, 'body', seg=8)
    # the cockpit (after the factory rally bikes): a big landscape display standing nearly upright on the tower just above the bars - the game draws its
    # live dash on the glass (SPRUNG.rally.dash) - and under it, right over the bar clamp, a small trip computer whose LCD shows the speed (SPRUNG.rally.ico).
    # Both are carried by the tower and stay put while the bars turn under them.
    G_glass = mat('G_dkglass', '1c252b'); M_lcd = mat('M_dklcd', '9aa394')
    DSP, DUP = (0.49, 1.388), (math.cos(math.radians(65)), math.sin(math.radians(65)))          # display: centre of its glass, the way its face points up
    DN = (-DUP[1], DUP[0])                                                                     # out of its face, towards the rider
    def dsp(v, n, z=0.0): return (DSP[0] + DUP[0] * v + DN[0] * n, DSP[1] + DUP[1] * v + DN[1] * n, z)
    EY = (DUP[0], DUP[1], 0.0)
    plate('display', [(-0.112, -0.078), (0.112, -0.078), (0.12, -0.068), (0.12, 0.068), (0.112, 0.078), (-0.112, 0.078), (-0.12, 0.068), (-0.12, -0.068)], 0.032, G_black, 'body', origin=dsp(0, -0.016), ex=(0, 0, 1), ey=EY, bevel=0.005)
    plate('display_glass', [(-0.104, -0.062), (0.104, -0.062), (0.104, 0.062), (-0.104, 0.062)], 0.002, G_glass, 'body', origin=dsp(0, 0.0), ex=(0, 0, 1), ey=EY, bevel=0.0005)
    many('display_btn', X_alu, 'body', lambda bm: [bm_tube(bm, dsp(-0.07, -0.002, z), dsp(-0.07, 0.004, z), 0.0045, 10) for z in (-0.075, -0.045, 0.045, 0.075)], 30)          # (on the face under the glass: the hand guards pass close by its sides at full lock)
    plate('display_mount', hull(circ(0.0, 0.0, 0.03) + circ(0.06, -0.02, 0.02)), 0.05, X_tdark, 'body', origin=dsp(-0.03, -0.045), ex=(DUP[0], DUP[1], 0), ey=(DN[0], DN[1], 0), bevel=0.004)
    # the trip computer: a small black box with a grey LCD, leaning back a little more, on a short arm from the tower's bracket
    ICO, IUP = (0.43, 1.262), (math.cos(math.radians(60)), math.sin(math.radians(60))); IN_ = (-IUP[1], IUP[0])
    def icp(v, n, z=0.0): return (ICO[0] + IUP[0] * v + IN_[0] * n, ICO[1] + IUP[1] * v + IN_[1] * n, z)
    plate('ico', [(-0.056, -0.026), (0.056, -0.026), (0.056, 0.026), (-0.056, 0.026)], 0.03, G_black, 'body', origin=icp(0, -0.015), ex=(0, 0, 1), ey=(IUP[0], IUP[1], 0), bevel=0.005)
    plate('ico_lcd', [(-0.042, -0.016), (0.042, -0.016), (0.042, 0.016), (-0.042, 0.016)], 0.002, M_lcd, 'body', origin=icp(0.002, 0.0), ex=(0, 0, 1), ey=(IUP[0], IUP[1], 0), bevel=0.0005)
    many('ico_btn', X_dark, 'body', lambda bm: [bm_tube(bm, icp(-0.02, -0.004, z), icp(-0.02, 0.003, z), 0.004, 8) for z in (-0.049, 0.049)], 30)
    rod('ico_arm', icp(0, -0.03), (0.575, 1.21, 0.0), 0.009, X_tdark, 'body', seg=10)
    # ---- guards: plastic sleeves over the front of the stanchions (they slide with the fork), hand guards on the bars
    FG = mat('G_dkguard', '1b1c20')
    for sg in (-1, 1):
        rows = []
        for s in (0.02, 0.055, 0.09, 0.125):                 # (short: at full travel the outer tube comes down to 0.15 above the axle lug)
            c = Vector(fp(s, sg * FZ)); rows.append([tuple(c + Vector((N[0], N[1], 0)) * (math.cos(a) * 0.037) + Vector((0, 0, sg)) * (math.sin(a) * 0.037)) for a in [math.radians(d) for d in (-115, -70, -25, 20, 65, 110)]])
        panel('forkguard%d' % sg, tight(rows, 0.1), 0.003, FG, 'fork', subsurf=1)
    if 'controls' in STAGES:
        for s in (-1, 1):
            rows = [[(bar(s * z)[0] + f + b * t, bar(s * z)[1] - 0.006 + dy * t, s * z) for (z, f, t) in ((0.225, 0.092, 0.8), (0.298, 0.114, 1.0), (0.375, 0.11, 0.95), (0.448, 0.068, 0.6))]
                    for (dy, b) in ((0.042, -0.03), (0.027, -0.004), (0.0, 0.006), (-0.029, -0.004), (-0.046, -0.03))]
            panel('handguard%d' % s, tight(rows, 0.2), 0.004, G_white, 'front')
            tube('guardarm%d' % s, [bar(s * 0.168), (bar(s * 0.172)[0] + 0.05, bar(s * 0.172)[1] - 0.006, s * 0.176), (bar(s * 0.228)[0] + 0.096, bar(s * 0.228)[1] - 0.006, s * 0.228)], 0.0065, M_dark, 'front', seg=8, smooth=4)
            tube('guardclamp%d' % s, [bar(s * 0.16), bar(s * 0.178)], 0.0165, M_dark, 'front', seg=12)
    res['body'] = True

# ------------------------------------------------------------------ the lift (see LIFT): frame side up the steering axis, the swingarm bent to meet it
if LIFT:
    DL = Vector((D[0], 0.0, D[1]))                                      # D in Blender space
    AL = Vector((A[0] - PIV[0], A[1] - PIV[1])); ALn = AL.length
    def swing_k(x, y):
        """share of the lift a point on the swingarm takes: all of it round the pivot, none round the axle, in between along the arm"""
        d = ((x - PIV[0]) * AL.x + (y - PIV[1]) * AL.y) / ALn
        return 1.0 - min(1.0, max(0.0, (d - 0.20) / (ALn - 0.26)))
    def bend(o, a, ka, b, kb):
        """a part that joins two things which moved by different shares: each point takes its share by where it lies between a and b"""
        ab = Vector((b[0] - a[0], b[1] - a[1])); L2 = ab.length_squared
        for v in o.data.vertices:
            t = min(1.0, max(0.0, ((v.co.x - a[0]) * ab.x + (v.co.z - a[1]) * ab.y) / L2)); v.co += DL * (ka + (kb - ka) * t)
    for o in [o for o in scene.objects if o.get('asm')]:
        nm = o.name[len(OBJPRE):]; asm = o['asm']
        if asm in ('wheelF', 'wheelR', 'fork') and nm != 'brakeleg': continue
        if nm.startswith('dogbone'): bend(o, RK2, 1.0, RK0, swing_k(*RK0))
        elif nm == 'brakeleg': bend(o, fwd(fp(0.62), 0.05), 1.0, pol(F, 0.165, math.radians(158)), 0.0)
        elif asm == 'swing':
            for v in o.data.vertices: v.co += DL * swing_k(v.co.x, v.co.z)
        else: o.data.transform(Matrix.Translation(DL))
        o.data.update()
    res['lift'] = {'pivot': [round(c, 4) for c in up(PIV)], 'S0': [round(c, 4) for c in up(S0)], 'ground_frame': round(0.289 + D[1], 3)}


# ------------------------------------------------------------------ what the game's rig has to know (js/models.js, SPRUNG.rally), measured on the finished model
if all(k in STAGES for k in ('chassis', 'engine', 'controls', 'body')):
    r4 = lambda v: [round(float(x), 4) for x in v]
    def L(q): return up(q)                                                   # a frame-side point after the lift (2D or 3D)
    Dv = Vector((D[0], D[1], 0.0))
    # the right lever's pivot bolt: the bought-in part's own pivot (tools/blender_parts.py LEVER_PIVOT), taken through the part's frame and the lever's placing
    bm = bmesh.new(); bm.from_mesh(clipon_mesh()); isl = _islands(bm); stub = max(isl, key=lambda t: t[1][3])
    rr_ = (stub[1][1] - stub[1][0]) / 2; cx_ = (stub[1][0] + stub[1][1]) / 2; inn = [a.co for a in stub[0] if a.co.y < 0.0]; low = min((a.co for a in stub[0]), key=lambda c: c.z)
    A_ = Vector((cx_, sum(c.y for c in inn) / len(inn), (min(c.z for c in inn) + max(c.z for c in inn)) / 2)); u_ = (Vector((cx_, low.y, low.z + rr_)) - A_).normalized()
    C_ = A_ + u_ * ((LEVER_CLAMP_Y - A_.y) / u_.y); px_ = (Vector((1, 0, 0)) - u_ * u_.x).normalized(); pz_ = px_.cross(u_)
    def P_(q): q = Vector(q) - C_; return (q.dot(px_), q.dot(u_), q.dot(pz_))
    bm.free()
    piv = Vector(LVP[1](*P_((LEVER_PIVOT[0], LEVER_PIVOT[1], 0.0)))); pax = (Vector(LVP[1](*P_((LEVER_PIVOT[0], LEVER_PIVOT[1], 1.0)))) - piv).normalized()
    g0, g1 = Vector(bar(0.318)), Vector(bar(0.43)); gm = (g0 + g1) / 2 + Dv; ga = (g1 - g0).normalized()
    # the front brake line: clamped at the guide on the lower clamp (lifted with the steered parts), its foot on the caliper (on the fork)
    HPs = [fwd(fp(0.62), 0.05, 0.056), fwd(fp(0.50), 0.02, 0.06), fwd(fp(0.38), -0.042, 0.084), fwd(fp(0.2), -0.054, 0.09), pol(F, 0.165, math.radians(158), 0.074)]
    HPs = [tuple(Vector(q) + Dv * (1 - i / 4)) for i, q in enumerate(HPs)]
    # the chain's length for the links: from the lifted gearbox sprocket round the wheel's
    SPRl = L(SPR); Lc = math.hypot(SPRl[0] - A[0], SPRl[1] - A[1]); r1c, r2c = 0.0335, 0.1264; clen = 2 * Lc + math.pi * (r1c + r2c) + (r2c - r1c) ** 2 / Lc
    # the number field on the skin: its middle, the skin's surface found by a ray from outside
    sk = [o for o in ASM['body'] if o.name == OBJPRE + 'skin_field1'][0]
    fx, fy = L((-0.40, 0.83)); ok, loc, nrm, idx = sk.ray_cast(V(fx, fy, 0.5), Vector((0, 1, 0)))
    side_z = round(-loc.y + 0.003, 4) if ok else 0.137
    PAPER = Vector(dsp(0, 0.0012)) + Dv; ICOG = Vector(icp(0.002, 0.0012)) + Dv
    EXo = Vector(cpt(1.0)) + Dv; EXg = Vector(cpt(0.96)) + Dv
    res['sprung'] = dict(
        wb=WB, Rr=RR, Rf=RF, rake=round(math.degrees(RAKE), 2), head=r4(L(sp(0.6))[:2]), PIV=r4(L(PIV)), S0=r4(L(S0)[:2]), S1=r4(L(S1)[:2]), SPR=r4(SPRl),
        chain=[r1c, r2c, CHZ, int(round(clen / 0.01634 / 2)) * 2], hose=[r4(q) for q in HPs], hoseSides=[-1],
        travel=2.2, forkMax=0.27, link=0.4, linkRange=[-0.52, 0.15], linkage=dict(F0=r4(L(LF)), R0=r4(L(RK0)), R2=r4(L(RK2))),
        tyre=dict(ar=round((RR - KR - RIMR) / 2 + KR / 2, 4), br=WR, af=round((RF - KF - RIMF) / 2 + KF / 2, 4), bf=WF), clear=True, gripFollow=True, steerMax=0.5,
        ex=[r4(EXo), r4(cdv), 0.021], heat=dict(f=[0.112, 0.15, 0.062], r=[0.088, 0.12, 0.068], glow=[[r4(EXg), r4(cdv), 0.02]]),
        bar=r4(gm), grip=r4(list(gm) + list(ga)), lever=[0.05, -0.013], leverPiv=r4(list(piv + Dv) + list(pax)), dash=[round(PAPER.x, 4), round(PAPER.y, 4), 65.0, 1.2], povMove=[0.18, 0.06, 0.08], ico=[round(ICOG.x, 4), round(ICOG.y, 4), 60.0, 0.084],
        side=[round(fx, 4), round(fy, 4), side_z, 0.085, 0],
        fit=dict(hip=r4(L((-0.19, 1.005))), sh=[-0.02, 1.54, 0.12, 1.46], foot=r4(L((PEG[0], PEG[1] + 0.07))) + [0.196], leanVis=1.05, pov=r4(L((-0.19, 1.695))) + [0.36], chest=[0.125, 0.55, 0.42, 1.0]))
    import json
    open(OUT + 'renders/rally_export.json', 'w').write(json.dumps(res['sprung'], indent=1))

# ------------------------------------------------------------------ bake AO into vertex colours and export the game assemblies (blender/bike_rally_<assembly>.glb)
if EXPORT:
    import json
    open(OUT + 'renders/rally_export_started.json', 'w').write(json.dumps({'stages': STAGES}))      # (the export outlasts the MCP call: the glbs are newer than this file when it is done)
    # the hand levers are assemblies of their own (leverR: front brake, leverL: clutch): the game swings them about their pivot bolts (js/models.js, SPRUNG.leverPiv)
    for o in [o for o in ASM['front'] if o.name.endswith('_lever')]:
        a2 = 'leverL' if o.name.endswith('-1_lever') else 'leverR'; ASM['front'].remove(o); ASM.setdefault(a2, []).append(o); o['asm'] = a2
    for k in ASM: ASM[k] = [o for o in ASM[k] if not o.get('noexport')]
    for o in [o for o in scene.objects if o.get('noexport')]: o.hide_render = True
    allobj = [o for k, L_ in ASM.items() for o in L_]
    for o in allobj:
        me = o.data
        for a in list(me.color_attributes): me.color_attributes.remove(a)
        ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER'); me.color_attributes.active_color = ca
        for p in ca.data: p.color = (1, 1, 1, 1)
    gme = bpy.data.meshes.new('dk_ground'); gme.from_pydata([(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], [], [(0, 1, 2, 3)])
    gnd = bpy.data.objects.new('dk_ground', gme); scene.collection.objects.link(gnd)
    scene.render.engine = 'CYCLES'
    try: scene.cycles.device = 'GPU'
    except Exception: pass
    scene.cycles.samples = 64
    if not scene.world: scene.world = bpy.data.worlds.new('dkW')
    scene.world.light_settings.distance = 0.22
    scene.render.bake.target = 'VERTEX_COLORS'
    try: bpy.context.window.scene = scene
    except Exception: pass
    vl = bpy.context.view_layer
    for o in scene.objects: o.select_set(False)
    for o in allobj: o.select_set(True)
    vl.objects.active = allobj[0]
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS', use_clear=True)
    for o in allobj:
        m = o.data.materials[0]; base = (1, 1, 1) if m.name.startswith('P_') or m.name.startswith('L_') else m['apex_col']
        flat = o.name.startswith(OBJPRE + 'ad_') or m.name.startswith('S_'); ca = o.data.color_attributes['Col']      # lettering lies flat on its panel, the screen is clear: no shade of their own
        for lp in o.data.loops:
            pc = ca.data[lp.index]; a = 1.0 if flat else 0.35 + 0.65 * pc.color[0]
            pc.color = (base[0] * a, base[1] * a, base[2] * a, 1)
    bpy.data.objects.remove(gnd)
    for asm, L_ in ASM.items():
        if not L_: continue
        shift = -V(F[0], F[1], 0) if asm == 'wheelF' else -V(A[0], A[1], 0) if asm == 'wheelR' else Vector((0, 0, 0))
        for o in L_: o.location = shift
        for sc2 in bpy.data.scenes:
            for vl2 in sc2.view_layers:
                for o in sc2.objects:
                    try: o.select_set(False, view_layer=vl2)
                    except Exception: pass
        for o in L_: o.select_set(True)
        vl.objects.active = L_[0]
        bpy.ops.export_scene.gltf(filepath=OUT + 'bike_rally_' + asm + '.glb', export_format='GLB', use_selection=True, use_active_scene=True, export_apply=True,
                                  export_vertex_color='ACTIVE', export_yup=True, export_normals=True, export_texcoords=False, export_materials='EXPORT')
        for o in L_: o.location = (0, 0, 0)
    res['exported'] = sorted(k for k, L_ in ASM.items() if L_)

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
    C = V(0, 0.82, 0)
    DIRS = {'side': ((0, 0.0, 1), 0), 'sideL': ((0, 0.0, -1), 0), 'front': ((1, 0.03, 0), 0), 'rear': ((-1, 0.05, 0), 0), 'top': ((0.001, 1, 0), 0),
            'q1': ((0.8, 0.32, 1), 1), 'q2': ((0.8, 0.32, -1), 1), 'low': ((0.5, -0.12, 1), 1), 'q3': ((-0.85, 0.36, 1), 1), 'q4': ((-0.85, 0.36, -1), 1)}
    CLOSE = {'head': ((1.4, 1.4, 0.9), (0.38, 0.98, 0.0), 75), 'link': ((-0.9, 0.15, -1.0), (-0.22, 0.4, 0.0), 80), 'linkR': ((-0.6, 0.5, 1.3), (-0.2, 0.5, 0.0), 70),
             'wheelF': ((1.8, 0.65, -1.05), (0.77, 0.36, 0.0), 85), 'wheelR': ((-1.85, 0.7, 1.05), (-0.77, 0.35, 0.0), 85), 'bay': ((0.75, 0.8, 1.6), (0.05, 0.6, 0.0), 60)}
    CLOSE.update(globals().get('VIEWS', {}))
    for v in SHOTS:
        d, persp = DIRS.get(v, ((1, 0.3, 1), 1)); dv = V(*d).normalized(); ortho = not persp
        cam.data.type = 'ORTHO' if ortho else 'PERSP'; cam.data.ortho_scale = 2.9; cam.data.lens = 200
        cam.location = C + dv * (20 if ortho else 16.5)
        cam.rotation_euler = (C - cam.location).to_track_quat('-Z', 'Y').to_euler()
        if v == 'top': cam.location = C + Vector((0, 0, 20)); cam.rotation_euler = (0, 0, 0)
        if v in ('front', 'rear'): cam.data.ortho_scale = 1.9
        if v in CLOSE: eye, tgt, lens = CLOSE[v]; cam.data.type = 'PERSP'; cam.data.lens = lens; cam.location = V(*eye); cam.rotation_euler = (V(*tgt) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = OUT + 'renders/' + PREFIX + '_' + v + '.png'; bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)
    res['shots'] = SHOTS
result = res
