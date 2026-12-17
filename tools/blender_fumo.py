"""APEX FUMO 500 - a 500 two-stroke GP racer of the early nineties, modelled after Benedikt's photos of an NSR 500 replica
(blender/ref/fumo/1-12.webp, kept local; the design is in the private planning notes). No make's badges or lettering are copied.

It stands on the Corsa 600's chassis: tools/blender_sport.py builds frame, swingarm, linkage, shock, fork, wheels, brakes ('chassis'), the crankcase,
gearbox, final drive, radiator, rearsets and wiring ('engine') and the clip-ons and controls ('controls') into a scene of this bike's own; then the
four-stroke top end, its exhaust, the oil cooler and the Corsa's fixed steering damper are taken out again and this script builds:

  'engine2t'  a 112-degree V4 two-stroke's cylinders, carburettors, and four expansion chambers: the front bank's two run under the engine to two
              carbon silencers stacked on the right, the rear bank's two climb under the seat and end in two short pipes under the tail
  'body'      fairing with a number board for a nose and a tall round screen, a slot behind the front wheel, a white belly pan open at the back, a tall
              humped tank, a long bulbous tail that climbs to a rounded end, a seat pad, carbon front fender and hugger

Set before exec'ing:  ROOT (the checkout, ending in '/'), STAGES (any of 'engine2t', 'body'), SHOTS (preview views, see tools/blender_sport.py),
EXPORT (bake and export the game's assemblies to blender/bike_fumo_<asm>.glb), BOARDS (True: side-by-side boards of renders and photos).
Measurements were read off photo 1 (side, right) with the wheelbase as the scale: the replica's 1.40 m are this chassis's 1.38 m (K)."""
import bpy, math, json
from mathutils import Vector, Matrix

ROOT = globals().get('ROOT', '/Users/benedikt/Desktop/Apex/')
STAGES2 = globals().get('STAGES', ['engine2t', 'body']); SHOTS2 = globals().get('SHOTS', []); EXPORT2 = globals().get('EXPORT', False)
STEERMAX = 0.25                                      # the bars' drawn lock (SPRUNG.fumo.steerMax, below)
LOWER = globals().get('LOWER', 0.07)                 # how far the top yoke sits below the Corsa's (below)
YT = 0.012; YB = 0.735 - LOWER - 0.022               # the top yoke's thickness and its underside up the fork (where the old 22 mm yoke's was)
G = dict(OUT=ROOT + 'blender/', SRC='/Users/benedikt/Desktop/Apex/assets/', KIT=ROOT + 'tools/blender_kit.py', VARIANT='corsa', SCENE='Sport_fumo', OBJPRE='fm_',
         STAGES=['chassis', 'engine', 'controls'], SHOTS=[], EXPORT=False, PREFIX='fm', __name__='__main__',
         CLIP_CS=globals().get('CLIP_CS', YB - 0.019), CLIP_CA=globals().get('CLIP_CA', 44))      # the clip-ons' clamps right under the top yoke (their clamp ring is 35 mm tall: its top 1.5 mm below the yoke), swept back inside this narrow fairing
SPORT = open(ROOT + 'tools/blender_sport.py').read()
exec(compile(SPORT, 'blender_sport.py', 'exec'), G)
globals().update({k: v for k, v in G.items() if k not in ('STAGES', 'SHOTS', 'EXPORT', 'result')})
STAGES, SHOTS, EXPORT = STAGES2, SHOTS2, EXPORT2
res = G['res']; res['variant'] = 'fumo'; res['stages'] = STAGES

# ------------------------------------------------------------------ out with what a two-stroke does not have
GONE = ('cyl', 'headI', 'cam', 'coil', 'fuelrail', 'inj', 'tbody', 'tbshaft', 'airbox', 'airduct', 'header', 'hflange', 'lambda', 'wire_lambda', 'collector', 'linkpipe',
        'mega', 'headplug', 'port', 'fin', 'oilcooler', 'oilfilter', 'oilline', 'throttle_b', 'damper', 'battery', 'batposts', 'cable_', 'ecu', 'regulator', 'regfins', 'sump')
for o in [o for o in scene.objects if o.name.startswith(OBJPRE) and o.name[len(OBJPRE):].startswith(GONE)]:
    for L in ASM.values():
        if o in L: L.remove(o)
    bpy.data.objects.remove(o)

# ------------------------------------------------------------------ a lower front: the NSR's top yoke sits well below the Corsa's (Benedikt, 29.11.)
# Everything on and above the top yoke goes LOWER metres down the steering axis (the axis stays the same line: the game's rig does not change);
# the fork's outer tubes, the stem, the head and the frame spars where they meet the head are drawn down with it over a ramp.
def lower_front(d):
    Ub = V(U[0], U[1], 0.0); Fb = V(F[0], F[1], 0.0)
    full = ('clampU', 'pinchU', 'forkcap', 'forkadj', 'stemnut', 'stemwasher', 'headcup0.70', 'stay', 'staydash', 'staybolt', 'staycross', 'dash', 'dashglass', 'dashbtn', 'dashplug', 'shiftled')
    ramp = {'forkO': (0.55, 0.70), 'stem': (0.55, 0.70), 'headtube': (0.55, 0.70), 'headstock': (0.55, 0.70), 'spar': (0.55, 0.69), 'dashloom': (0.60, 0.68)}
    for o in [o for o in scene.objects if o.type == 'MESH' and o.name.startswith(OBJPRE)]:
        n = o.name[len(OBJPRE):]; r = next((v for k, v in ramp.items() if n.startswith(k)), None)
        if n.startswith(full):
            for v in o.data.vertices: v.co -= Ub * d
        elif r:
            for v in o.data.vertices:
                sv = (v.co - Fb).dot(Ub); t = min(1.0, max(0.0, (sv - r[0]) / (r[1] - r[0])))
                if t: v.co -= Ub * (d * t * t * (3 - 2 * t))
        else: continue
        o.data.update()
    res['dash'] = [round(res['dash'][0] - U[0] * d, 4), round(res['dash'][1] - U[1] * d, 4), res['dash'][2]]
lower_front(LOWER)
def longer_lowers(bottom=0.225):
    """the outer fork tubes reach down to `bottom` (m up the fork from the axle), not 0.30: 12.5 cm of stanchion shows - the fork's travel,
    0.12, and a little air - not the 20 cm of an enduro (Benedikt). Their lower 10 cm are stretched down, the seals go with them"""
    Ub = V(U[0], U[1], 0.0); Fb = V(F[0], F[1], 0.0); d = 0.30 - bottom
    for o in [o for o in scene.objects if o.name.startswith((OBJPRE + 'forkO', OBJPRE + 'forkseal'))]:
        for v in o.data.vertices:
            sv = (v.co - Fb).dot(Ub)
            if o.name.startswith(OBJPRE + 'forkseal'): v.co -= Ub * d
            elif sv < 0.40: v.co -= Ub * (d * (0.40 - sv) / 0.10)
        o.data.update()
longer_lowers()
TOP = 0.735 - LOWER                                  # the fork tubes' tops now

K = WB / 1.40                                       # the photos' wheelbase -> this chassis
def Q(x, y, z=0.0): return (x * K, y, z)            # a point read off the photos (metres, origin mid wheelbase on the ground)
def pinch(ring, dx, f=0.04):
    c = [sum(q[k] for q in ring) / len(ring) for k in range(3)]; return [(c[0] + dx, c[1] + (q[1] - c[1]) * f, c[2] + (q[2] - c[2]) * f) for q in ring]
def ring_of(x, ky, mid, ty):
    """a closed ring round the bike at x: keel, (z, y) points up one side, top, and back down the other side"""
    return [Q(x, ky, 0.0)] + [Q(x, y, z) for (z, y) in mid] + [Q(x, ty, 0.0)] + [Q(x, y, -z) for (z, y) in reversed(mid)]

# ------------------------------------------------------------------ colours (gloss, the same on every rider's bike)
# the livery: 'neon90' (Benedikt, 29.11.: a funky nineties scheme with lots of made-up sponsors) or 'rwb' (the photos' red, white and blue)
LIVERY = globals().get('LIVERY', 'neon90')
G_yel = mat('G_fmyel', 'f3e21a'); G_vio = mat('G_fmvio', '5a2ab4'); G_teal = mat('G_fmteal', '17b3a5'); G_blk = mat('G_fmblk', '141518'); G_pink = mat('G_fmpink', 'ff3d8b')
G_red = mat('G_fmred', 'd2141e'); G_blue = mat('G_fmblue', '2f5fd0'); G_white = mat('G_fmwhite', 'f2f3f5'); G_pin = mat('G_fmpin', 'f6f7f8')
PAL = dict(rwb=dict(nose='G_red', flank='G_blue', belly='G_white', board='G_white', bolt='G_blue', flash='G_red', pin='G_pin', tank='G_red', tband='G_blue', tpin='G_pin', tail='G_white', cover='G_blue', wedge='G_red', tailtop='G_white'),
           neon90=dict(nose='G_yel', flank='G_white', belly='G_vio', board='G_white', bolt='G_vio', flash='G_vio', pin='G_teal', tank='G_vio', tband='G_yel', tpin='G_white', tail='G_yel', cover='G_white', wedge='G_vio', tailtop='G_blk'))[LIVERY]
C = lambda role: globals()[PAL[role]]
M_carbon = mat('M_fmcarbon', '1b1c1f'); M_seat = mat('M_fmseat', '141517'); S_screen = mat('S_fmscreen', 'dfe7ee'); S_screen.diffuse_color = (*lin('dfe7ee'), 0.16)
M_inner = mat('M_fminner', '0d0e10'); X_ti = mat('X_fmti', 'a8a296'); X_tiheat = mat('X_fmtiheat', '8f7d72'); X_cyl = mat('X_fmcyl', '3a3d43'); M_soot = mat('M_fmsoot', '0a0a0b')
X_steel2 = mat('X_fmsteel', 'd6d8db')

# ------------------------------------------------------------------ parts cut out of the reference model
import bmesh
def through(o, kind, **kw):
    md = o.modifiers.new('m', kind)
    for k, v in kw.items(): setattr(md, k, v)
    me2 = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); old = o.data; o.data = me2; bpy.data.meshes.remove(old)
def importglb(fn):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=fn)
    out = {o.name.split('.')[0].replace('fumo_', ''): o for o in bpy.data.objects if o not in before and o.type == 'MESH'}
    for o in [o for o in bpy.data.objects if o not in before and o.type != 'MESH']: bpy.data.objects.remove(o)
    for o in out.values(): o.data.transform(o.matrix_world); o.matrix_world.identity()
    return out
def takepart(IMP, part, m, asm, solid=0.0, decimate=None, smooth=40, shift=None, recalc=True):
    o = IMP[part]
    if decimate: through(o, 'DECIMATE', ratio=decimate)
    if solid: through(o, 'SOLIDIFY', thickness=solid, offset=-1.0)
    bm = bmesh.new(); bm.from_mesh(o.data); bpy.data.objects.remove(o)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    if recalc: bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if shift: bmesh.ops.translate(bm, verts=bm.verts, vec=shift)
    return obj_from_bm(bm, part, m, asm, smooth)

# ================================================================== engine2t: cylinders and four expansion chambers
if 'engine2t' in STAGES:
    C0 = (EC[0], EC[1])
    def bank(deg):                                   # axis of a cylinder bank, deg forward of upright
        a = math.radians(deg); return (math.sin(a), math.cos(a))
    FB, RB = bank(58), bank(-54)                     # 112 degrees between the banks
    for nm, ax, z0, u0, u1 in (('cylF', FB, 0.0, 0.10, 0.24), ('cylR', RB, 0.0, 0.08, 0.20)):
        for s in (-1, 1):
            a = (C0[0] + ax[0] * u0, C0[1] + ax[1] * u0, s * 0.058); b = (C0[0] + ax[0] * u1, C0[1] + ax[1] * u1, s * 0.058)
            rod('%s%d' % (nm, s), a, b, [0.05, 0.05, 0.048], X_cyl, 'body', seg=14)
            rod('%s%d_head' % (nm, s), b, (b[0] + ax[0] * 0.03, b[1] + ax[1] * 0.03, b[2]), [0.046, 0.04], X_cyl, 'body', seg=14)
            rod('%s%d_plug' % (nm, s), (b[0] + ax[0] * 0.03, b[1] + ax[1] * 0.03, b[2]), (b[0] + ax[0] * 0.055, b[1] + ax[1] * 0.055, b[2]), 0.008, X_steel2, 'body', seg=8)
    for s in (-1, 1):                                # carburettors in the vee, bell mouths up into the airbox space under the tank
        a = (C0[0] + 0.0, C0[1] + 0.17, s * 0.058); rod('carb%d' % s, a, (a[0] + 0.01, a[1] + 0.07, a[2]), [0.026, 0.03, 0.03, 0.036], X_ti, 'body', seg=12)

    # the exhaust is the reference model's (blender/fumo_parts.glb, CC BY 4.0, CREDITS.md): two chambers from the front bank that run under the
    # engine and outside the swingarm up to two silencers stacked on the right, two from the rear bank under the seat and out of the tail's end
    PARTS = importglb(ROOT + 'blender/fumo_parts.glb')
    def outlet(o, nm):
        """the open end of a pipe: where its rearmost ring is, which way it points, how wide it is; a sooty disc just inside makes it a hole"""
        vs = [o.matrix_world @ v.co for v in o.data.vertices]; x0 = min(v.x for v in vs)
        end = [v for v in vs if v.x < x0 + 0.004]; back = [v for v in vs if x0 + 0.03 < v.x < x0 + 0.045]
        c = sum(end, Vector()) / len(end); cb = sum(back, Vector()) / len(back) if back else c + Vector((0.04, 0, 0)); d = (c - cb).normalized()
        r = max((v - c).length for v in end) * 0.8
        g = lambda q: (q.x, q.z, -q.y)      # Blender -> game space
        rod(nm + '_soot', g(c + d * 0.0008), g(c + d * 0.0016), r * 0.9, M_soot, 'body', seg=16)      # just proud of the closed end: reads as the bore
        return [[round(k, 4) for k in g(c)], [round(k, 4) for k in g(d)], round(r, 4)]
    pipes = [takepart(PARTS, k, X_ti, 'body', decimate=0.35, smooth=50) for k in ('pipeA', 'pipeB')]      # (thinned out; their middle is laid again further down)
    takepart(PARTS, 'clamp', X_steel2, 'body')
    tails = [takepart(PARTS, k, X_ti, 'body', smooth=50) for k in ('tailpipeA', 'tailpipeB')]
    tips = [takepart(PARTS, k, X_ti, 'body', smooth=50) for k in ('tipA', 'tipB')]
    TIPS = tips

# ================================================================== body
if 'body' in STAGES:
    # The bodywork is haryaabima_visualgarage's "MICK DOOHAN NSR 500 #4 -@HARYAABIMA_VISUALGARAGE" (CC BY 4.0, CREDITS.md): its fairing, nose, screen, tank, tail and
    # seat shells only, scaled to this chassis's wheelbase and set on its axles (blender/fumo_shells.glb, cut out of the model once). Its textures,
    # decals and mechanical parts are not used: the shells get this bike's own gloss colours, painted on in regions, and lettering of our own.
    import bmesh
    def through(o, kind, **kw):
        md = o.modifiers.new('m', kind)
        for k, v in kw.items(): setattr(md, k, v)
        me2 = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); old = o.data; o.data = me2; bpy.data.meshes.remove(old)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=ROOT + 'blender/fumo_shells.glb')
    IMP = {o.name.split('.')[0].replace('fumo_', ''): o for o in bpy.data.objects if o not in before and o.type == 'MESH'}
    for o in [o for o in bpy.data.objects if o not in before and o.type != 'MESH']: bpy.data.objects.remove(o)
    def shellpart(part, m, solid=0.0, decimate=None, smooth=40):
        o = IMP[part]; o.data.transform(o.matrix_world); o.matrix_world.identity()
        if decimate: through(o, 'DECIMATE', ratio=decimate)
        if solid: through(o, 'SOLIDIFY', thickness=solid, offset=-1.0)
        bm = bmesh.new(); bm.from_mesh(o.data); bpy.data.objects.remove(o)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return obj_from_bm(bm, part, m, 'body', smooth)
    fair = shellpart('fairing', C('flank'), solid=0.004, smooth=60)
    shellpart('nose', M_inner)
    shellpart('screen', S_screen, solid=0.003)
    tank = shellpart('tank', C('tank'), smooth=60)
    shellpart('filler', X_ti)
    tail = shellpart('tail', C('tail'), solid=0.004, smooth=60)
    shellpart('tailtop', C('tailtop'), decimate=0.06)
    shellpart('seat', M_seat)
    # ---- the colours: red over the nose and the top of the cowl, blue flanks, a white belly pan and number board; red tank; white tail over blue side covers
    up = region(fair, 'f_upper', 'side', [(0.90, 0.68), (0.66, 0.68), (0.48, 0.73), (0.30, 0.76), (0.30, 1.6), (0.90, 1.6)], C('nose'), 'body')
    belly = region(fair, 'f_belly', 'side', [(-0.8, 0.0), (-0.8, 0.33), (-0.10, 0.33), (0.10, 0.28), (0.43, 0.22), (0.6, 0.0)], C('belly'), 'body')
    # (the nose is in the red part now: the notch and the number board are cut from it)
    region(up, 'f_notch', 'front', [(-0.05, 0.66), (0.05, 0.66), (0.045, 0.705), (0.0, 0.725), (-0.045, 0.705)], None, 'body', pred=lambda c, n: c[0] > 0.55)
    region(up, 'f_board', 'front', [(-0.10, 0.68), (0.10, 0.68), (0.13, 0.76), (0.125, 0.86), (-0.125, 0.86), (-0.13, 0.76)], C('board'), 'body', pred=lambda c, n: c[0] > 0.66)
    cov = region(tail, 't_cover', 'side', [(0.3, 0.3), (0.3, 0.84), (-0.50, 0.84), (-0.60, 0.70), (-0.60, 0.3)], C('cover'), 'body')
    # ---- livery after the photos (own lettering): a blue bolt over the red nose, a red flash with a white pinstripe across the blue flank,
    # a blue band and pinstripe on the tank, a red wedge where the tail's white meets its blue covers, the name on the flank, APEX on the belly
    def band(a, b, w, d=0.0):          # a parallelogram along a -> b in the side view, w high, moved d up
        return [(a[0], a[1] + d), (b[0], b[1] + d), (b[0], b[1] + d + w), (a[0], a[1] + d + w)]
    region(up, 'f_bolt', 'side', [(0.74, 0.735), (0.60, 0.775), (0.62, 0.755), (0.40, 0.80), (0.40, 0.825), (0.57, 0.79), (0.55, 0.81), (0.74, 0.765)], C('bolt'), 'body', pred=lambda c, n: abs(c[2]) > 0.09)
    flank = region(fair, 'f_flash', 'side', [(0.58, 0.60), (0.40, 0.58), (0.44, 0.555), (0.00, 0.44), (0.00, 0.40), (0.36, 0.50), (0.32, 0.525), (0.58, 0.565)], C('flash'), 'body')
    region(fair, 'f_pin', 'side', band((0.58, 0.605), (0.00, 0.445), 0.012), C('pin'), 'body')
    tb = region(tank, 't_band', 'side', band((0.34, 0.845), (-0.16, 0.78), 0.03), C('tband'), 'body', pred=lambda c, n: abs(c[2]) > 0.06)
    region(tank, 't_pin', 'side', band((0.34, 0.877), (-0.16, 0.812), 0.008), C('tpin'), 'body', pred=lambda c, n: abs(c[2]) > 0.06)
    region(cov, 't_wedge', 'side', [(-0.42, 0.62), (-0.62, 0.84), (-0.66, 0.80), (-0.46, 0.60)], C('wedge'), 'body')
    if LIVERY == 'rwb':
        for sd in (-1, 1):
            label('ad_name%d' % sd, 'FUMO 500', fair, (0.13, 0.555), 0.045, sd, G_white, 'body', tilt=0.27 * sd)
            label('ad_apex%d' % sd, 'APEX', belly, (0.06, 0.215), 0.055, sd, G_red, 'body', tilt=0.05 * sd)
    else:
        # nineties extras: a yellow zigzag along the violet belly pan, a black-and-white chequer strip under the flash
        region(belly, 'f_zig', 'side', [(0.40, 0.17), (0.32, 0.205), (0.26, 0.17), (0.18, 0.205), (0.12, 0.17), (0.04, 0.205), (-0.02, 0.17), (-0.10, 0.205), (-0.16, 0.17), (-0.16, 0.15), (0.40, 0.15)], G_yel, 'body')
        a0, a1 = (0.50, 0.505), (0.06, 0.385); nq = 11; dx, dy = (a1[0] - a0[0]) / nq, (a1[1] - a0[1]) / nq
        for k in range(nq):
            for row in (0, 1):
                if (k + row) % 2: continue
                p0 = (a0[0] + dx * k, a0[1] + dy * k - 0.026 * (row + 1)); region(fair, 'f_chq%d_%d' % (k, row), 'side', [p0, (p0[0] + dx, p0[1] + dy), (p0[0] + dx, p0[1] + dy + 0.026), (p0[0], p0[1] + 0.026)], G_blk, 'body')
        # made-up sponsors (none is a real make): [word, surface, centre in the side view, letter height, colour, tilt]
        ADS = [('NEONOX', fair, (0.30, 0.655), 0.05, G_vio, 0.27), ('FUMO 500', fair, (0.06, 0.535), 0.032, G_blk, 0.27), ('SPARKLUX', fair, (0.35, 0.385), 0.024, G_blk, 0.20),
               ('GRIPSTER', belly, (0.0, 0.245), 0.04, G_white, 0.05), ('ORBYX', up, (0.60, 0.85), 0.03, G_vio, 0.22), ('VOLTARO', tank, (0.10, 0.875), 0.03, G_yel, 0.05),
               ('KRAKO', tail, (-0.64, 0.945), 0.024, G_vio, 0.0), ('ZEBRAX', tail, (-0.885, 0.905), 0.022, G_blk, 0.0), ('RADIO 99', cov, (-0.37, 0.69), 0.03, G_blk, 0.38), ('APEX', tb, (0.14, 0.834), 0.022, G_vio, 0.13)]
        for k, (word, tgt, c, h, m, tl) in enumerate(ADS):
            for sd in (-1, 1): label('ad_%d_%d' % (k, sd), word, tgt, c, h, sd, m, 'body', tilt=tl * sd)
    res['screen'] = [0.45, 1.04]
    res['plate'] = [0.70, 0.78, 0.14]
    res['tail'] = [-0.96, 0.93]
    res['side'] = [-0.76, 0.90, 0.165, 0.13, 0.0]

    # ---- wheels: the reference model's six-spoke rims (blender/fumo_parts.glb) on the Corsa's tyres, discs and sprocket, set on this chassis's axles
    for o in [o for o in scene.objects if o.name.startswith(OBJPRE + 'wheel') and any(t in o.name for t in ('_rim', '_hub', '_sp0', '_sp1', '_sp2', '_sp3', '_sp4', '_dcone'))]:
        for L in ASM.values():
            if o in L: L.remove(o)
        bpy.data.objects.remove(o)
    G_rimf = mat('G_fmrim', '141517')
    PW = importglb(ROOT + 'blender/fumo_parts.glb')
    for k in [k for k in PW if not k.startswith('rim')]: bpy.data.objects.remove(PW.pop(k))
    for k, ax, asm, hw in (('rimF', F, 'wheelF', HWF), ('rimR', A, 'wheelR', HWR)):
        o = PW[k]; bb = [v.co for v in o.data.vertices]; lo = [min(v[i] for v in bb) for i in range(3)]; hi = [max(v[i] for v in bb) for i in range(3)]
        c = Vector([(lo[i] + hi[i]) / 2 for i in range(3)]); kr = RIM / ((hi[0] - lo[0]) / 2); ky = hw / ((hi[1] - lo[1]) / 2)
        for v in o.data.vertices: q = v.co - c; v.co = Vector((q.x * kr, q.y * ky, q.z * kr)) + c      # onto the Corsa tyres' bead: no gap between rim and tyre
        takepart(PW, k, G_rimf, asm, smooth=50, shift=V(ax[0], ax[1], 0.0) - c, recalc=False)      # (its own normals: recomputed, the open rim's flanges turned inside out)
    # ---- fork: gold outer tubes, darker gold stanchions
    X_gold2 = mat('X_fmgolddark', '8f6a1f')
    # ---- the top yoke (Benedikt, 1.12.: more filigree, clean fork tops and stem nut, to match the rest of the cockpit): one closed, slim plate round
    # both fork tubes and the stem - slim rings round the tubes, a narrow waist each side, a gently bowed front edge - in glossy dark gunmetal with
    # bright machined chamfers, a raised rim round a shallow milled centre, turned rings round the bores and the stem nut, two countersunk screws;
    # small pinch bolts behind the rings; a low, round, polished stem nut; turned fork caps with four windows round a red adjuster with a gold screw
    # (the nineties' red and gold, now small). The outline is the TEMPESTA's (tools/blender_gp.py: same chassis, same fork spacing and offset). Its
    # underside stays where the old yoke's was (YB), and the clip-ons clamp right under it (CLIP_CS, above); the steering damper's yoke eye hangs
    # under its front (damperlugC, below). The Corsa's slotted billet yoke and its caps go.
    for o in [o for o in scene.objects if o.name[len(OBJPRE):].startswith(('clampU', 'pinchU', 'forkadj', 'stemnut', 'stemwasher', 'forkcap'))]:
        for L in ASM.values():
            if o in L: L.remove(o)
        bpy.data.objects.remove(o)
    G_yoke = mat('G_fmyoke', '2c2e33'); X_mach = mat('X_fmmachined', 'b9bdc3'); G_knob = mat('G_fmknob', 'c8161c'); X_hexg = mat('X_fmhexgold', 'd4a52a')
    G_yoke.roughness = 0.08; _b = G_yoke.node_tree.nodes.get('Principled BSDF'); _b.inputs['Roughness'].default_value = 0.14; _b.inputs['Metallic'].default_value = 0.5
    RRG, RSB, TU2 = FRU + 0.0065, 0.024, YT                                     # ring and stem-boss radius, the plate's thickness
    SY = YB + TU2 / 2; YTOP = YB + TU2                                           # its middle and its top, up the steering axis
    def _arc(c, r, a0, a1, n): return [(c[0] + r * math.cos(math.radians(a0 + (a1 - a0) * k / n)), c[1] + r * math.sin(math.radians(a0 + (a1 - a0) * k / n))) for k in range(n + 1)]
    def _bez(p0, c, p1, n=8): return [tuple(((1 - t) ** 2) * p0[i] + 2 * (1 - t) * t * c[i] + t * t * p1[i] for i in range(2)) for t in [k / n for k in range(n + 1)]]
    CR, CL = (OFFSET, FZ), (OFFSET, -FZ)
    ring_r = _arc(CR, RRG, -40, 220, 22); ring_l = _arc(CL, RRG, 140, 400, 22)
    waist_r = _bez(ring_r[-1], (0.016, 0.052), _arc((0, 0), RSB, 100, 100, 1)[0])[1:-1]
    boss = _arc((0, 0), RSB, 100, 260, 12)
    waist_l = _bez(boss[-1], (0.016, -0.052), ring_l[0])[1:-1]
    front_ = _bez(ring_l[-1], (OFFSET + RRG + 0.016, 0.0), ring_r[0], 10)[1:-1]
    YO = ring_r + waist_r + boss + waist_l + ring_l + front_
    yex, yey = (N[0], N[1], 0), (0, 0, 1)
    cp = plate('yokeU', YO, TU2, G_yoke, 'front', origin=sp(SY), ex=yex, ey=yey, bevel=0.0018, seg=2)
    _bm = bmesh.new(); _bm.from_mesh(cp.data); _bm.normal_update(); UPN = Vector(V(*U, 0)).normalized()
    _edge = [f for f in _bm.faces if 0.15 < abs(f.normal.dot(UPN)) < 0.97]    # the chamfers between the top and bottom faces and the sides: bright
    _b2 = bmesh.new(); _vm = {}
    for f in _edge: _b2.faces.new([_vm.get(v) or _vm.setdefault(v, _b2.verts.new(v.co)) for v in f.verts])
    bmesh.ops.delete(_bm, geom=_edge, context='FACES'); _bm.to_mesh(cp.data); _bm.free()
    obj_from_bm(_b2, 'yokeU_edge', X_mach, 'front', 35)
    def _inset(poly, d):
        n = len(poly); A2 = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n)); sgn = 1 if A2 > 0 else -1; out = []
        for i in range(n):
            p0, p1, p2 = poly[i - 1], poly[i], poly[(i + 1) % n]
            def nrm(a, b):
                dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1.0; return (-dy / L * sgn, dx / L * sgn)
            n1, n2 = nrm(p0, p1), nrm(p1, p2); m = (n1[0] + n2[0], n1[1] + n2[1]); L = math.hypot(*m) or 1.0; c = max(0.5, (m[0] * n1[0] + m[1] * n1[1]) / L)
            out.append((p1[0] + m[0] / L * d / c, p1[1] + m[1] / L * d / c))
        return out
    cutplate('yokeU_rim', _inset(YO, 0.0018), [_inset(YO, 0.0045)], 0.0011, G_yoke, 'front', origin=sp(SY), ex=yex, ey=yey, off=-(TU2 / 2 + 0.00055))      # (-: up)
    cutplate('yokeU_rimedge', _inset(YO, 0.0045), [_inset(YO, 0.0052)], 0.0012, X_mach, 'front', origin=sp(SY), ex=yex, ey=yey, off=-(TU2 / 2 + 0.0004))
    for s in (-1, 1):                                                           # turned rings round each fork-tube bore
        for r in (FRU + 0.0032, FRU + 0.0052):
            spin('yokeU_turn%d_%d' % (s, int(r * 1e4)), fp(YTOP + 0.0006, s * FZ), fp(YTOP + 0.0016, s * FZ), [(0.0, r - 0.0005), (0.5, r - 0.0002), (0.5, r + 0.0002), (1.0, r + 0.0005), (1.0, r - 0.0005)], X_mach, 'front', seg=24)
    for r in (0.0222, 0.0244):                                                  # and round the stem nut
        spin('yokeU_turnS%d' % int(r * 1e4), sp(YTOP - 0.0003), sp(YTOP + 0.0007), [(0.0, r - 0.0005), (0.5, r - 0.0002), (0.5, r + 0.0002), (1.0, r + 0.0005), (1.0, r - 0.0005)], X_mach, 'front', seg=24)
    for s in (-1, 1):                                                           # two countersunk screws in the front of the plate
        spin('yokeU_screw%d' % s, sp(YTOP, s * 0.048, OFFSET + 0.012), sp(YTOP + 0.0009, s * 0.048, OFFSET + 0.012), [(0.0, 0.0042), (1.0, 0.0036), (1.0, 0.0)], X_mach, 'front', seg=12)
        rod('yokeU_screwhex%d' % s, sp(YTOP + 0.0009, s * 0.048, OFFSET + 0.012), sp(YTOP + 0.0012, s * 0.048, OFFSET + 0.012), 0.0017, M_soot, 'front', seg=6)
        bolts('pinchU%d' % s, [sp(SY, s * FZ, OFFSET - RRG + 0.004)], 0.0032, 0.022, X_steel2, 'front', axis=(0, 0, 1), seg=6)       # small pinch bolts behind the rings
    spin('stemnut', sp(YTOP - 0.0005), sp(YTOP + 0.008), [(0.0, 0.0205), (0.55, 0.0205), (0.85, 0.019), (1.0, 0.0165), (1.0, 0.0)], C_chrome, 'front', seg=24)
    rod('stemnut_cap', sp(YTOP + 0.0081), sp(YTOP + 0.0087), 0.0105, M_soot, 'front', seg=16)
    CT = TOP + 0.009                                                            # the caps' top: they sit on the plate, over the fork tubes' ends
    for s in (-1, 1):
        z = s * FZ; h0 = YTOP - 0.001; c0, c1 = fp(h0, z), fp(CT, z); L = CT - h0; rc = FRU + 0.0015; fl = CT - 0.0055
        spin('forkcap%d' % s, c0, c1, [(0.0, rc), (0.85, rc), (1.0, rc - 0.0013), (1.0, 0.0175), ((fl - h0) / L, 0.0175), ((fl - h0) / L, 0.0)], X_mach, 'front', seg=24)
        for k in range(4):                                                      # the spokes between the windows, from the hub to the ring
            a = math.radians(45 + 90 * k); e1 = Vector(V(N[0], N[1], 0)).normalized(); e2 = Vector((0, -1, 0)); dv = e1 * math.cos(a) + e2 * math.sin(a)
            A_ = Vector(V(*fp(CT - 0.0025, z))) + dv * 0.0085; B_ = Vector(V(*fp(CT - 0.0025, z))) + dv * 0.0185
            g_ = lambda w: (w.x, w.z, -w.y)
            rod('forkcapspoke%d_%d' % (s, k), g_(A_), g_(B_), 0.0026, X_mach, 'front', seg=6)
        rod('forkcapwin%d' % s, fp(fl, z), fp(fl + 0.0005, z), 0.0176, M_soot, 'front', seg=24)         # the dark floor seen through the windows
        rod('forkadj%d' % s, fp(fl + 0.0005, z), fp(CT + 0.004, z), [0.0095, 0.0095, 0.0085], G_knob, 'front', seg=12)     # the adjuster in the middle: red
        rod('forkadjscrew%d' % s, fp(CT + 0.004, z), fp(CT + 0.0065, z), 0.0042, X_hexg, 'front', seg=8)                    # its screw: gold
    for o in scene.objects:
        if o.name.startswith(OBJPRE + 'forkS'): o.data.materials[0] = X_gold2
    # ---- the brake (right) and clutch (left) fluid reservoirs. Under the yoke the clip-ons' own pots would stand up into the cowl and the screen: they
    # go, with the brackets that carried them (as on the TEMPESTA, tools/blender_gp.py) - in the clip-on's own frame (x ahead, z up the fork tube) every
    # piece ahead of x 0.055 that reaches above z 0.012 and every loose piece above z 0.03, and of the rest every face above z 0.046 - and small upright
    # pots stand on short brackets off the yoke's front edge between the fork caps and the dash, a braided line down to each master cylinder
    for o in [o for o in scene.objects if o.name[len(OBJPRE):].startswith(('clipon1_resv', 'clipon-1_resv', 'clipon1_cap', 'clipon-1_cap'))]:
        for L in ASM.values():
            if o in L: L.remove(o)
        bpy.data.objects.remove(o)
    M_resv2 = mat('M_fmresv', 'c9c4b0'); X_resvcap = mat('X_fmresvcap', '2b2d32')
    RESV = globals().get('RESV', (0.034, 0.068, 0.014))                         # up the steering axis from the yoke's top, out from the middle, ahead of the axis
    upv = Vector(V(U[0], U[1], 0)).normalized(); g3_ = lambda w: (w.x, w.z, -w.y)
    for s_ in (-1, 1):
        Mf = frame3(Vector(V(*fp(CLIP_CS, s_ * FZ))), Vector((N[0], 0, N[1])), Vector((0, 1, 0)), Vector((U[0], 0, U[1]))) @ Matrix.Rotation(-s_ * math.radians(CLIP_CA), 4, 'Z'); Mi = Mf.inverted()
        for ob in [scene.objects.get(OBJPRE + 'clipon%d' % s_), scene.objects.get(OBJPRE + 'clipon%d_lever' % s_)]:
            if not ob: continue
            b_ = bmesh.new(); b_.from_mesh(ob.data); b_.faces.ensure_lookup_table(); seen = set(); dead = []
            for f0 in b_.faces:
                if f0.index in seen: continue
                st = [f0]; seen.add(f0.index); comp = [f0]
                while st:
                    f = st.pop()
                    for e in f.edges:
                        for h in e.link_faces:
                            if h.index not in seen: seen.add(h.index); st.append(h); comp.append(h)
                P_ = [Mi @ v.co for f in comp for v in f.verts]
                if min(q.z for q in P_) > 0.03 or (min(q.x for q in P_) > 0.055 and max(q.z for q in P_) > 0.012): dead += comp
                else: dead += [f for f in comp if max((Mi @ v.co).z for v in f.verts) > 0.046]
            bmesh.ops.delete(b_, geom=dead, context='FACES'); b_.to_mesh(ob.data); b_.free()
        b0 = Vector(V(*sp(YTOP + RESV[0], s_ * RESV[1], OFFSET + RESV[2])))       # the pot's foot
        rod('resv%d' % s_, g3_(b0), g3_(b0 + upv * 0.030), [0.0115, 0.012, 0.012, 0.012], M_resv2, 'front', seg=12)
        rod('resvcap%d' % s_, g3_(b0 + upv * 0.030), g3_(b0 + upv * 0.036), [0.0128, 0.0128, 0.011], X_resvcap, 'front', seg=12)
        # its mount, as on the TEMPESTA since 17.12.: a flat machined strap up the pot's back, held by a band round the pot, its foot on a pad screwed
        # onto the yoke's top, one mesh per side (each extra mesh costs the pack its own streams). It was a round 7 mm post from the pot's foot straight
        # down into the plate, which from the saddle reads as the hose going through the yoke
        px_, py_ = OFFSET + RESV[2], s_ * RESV[1]
        h0_, h1_ = YTOP + 0.0012, YTOP + RESV[0] + 0.012                           # the strap, 2 mm thick, its face on the pot's back (r 12 mm)
        parts_ = [plate('resvbr%d' % s_, [(h0_, py_ - 0.0055), (h1_, py_ - 0.0045), (h1_, py_ + 0.0045), (h0_, py_ + 0.0055)], 0.002, X_mach, 'front',
                        origin=sp(0.0, 0.0, px_ - 0.013), ex=(U[0], U[1], 0), ey=(0, 0, 1), bevel=0),
                  plate('resvpad%d' % s_, [(px_ - 0.025, py_ - 0.007), (px_ - 0.008, py_ - 0.007), (px_ - 0.008, py_ + 0.007), (px_ - 0.025, py_ + 0.007)], 0.002, X_mach, 'front',
                        origin=sp(SY), ex=yex, ey=yey, off=-(TU2 / 2 + 0.0007), bevel=0),                  # (-: up) on the top, 1.7 mm high
                  spin('resvpadscrew%d' % s_, sp(YTOP + 0.0017, py_, px_ - 0.019), sp(YTOP + 0.0027, py_, px_ - 0.019), [(0.0, 0.0034), (1.0, 0.0029), (1.0, 0.0)], X_mach, 'front', seg=6),
                  spin('resvband%d' % s_, g3_(b0 + upv * 0.004), g3_(b0 + upv * 0.012), [(0.0, 0.0119), (0.0, 0.0142), (1.0, 0.0142), (1.0, 0.0119)], X_mach, 'front', seg=8)]
        _bj = bmesh.new()
        for o_ in parts_: _bj.from_mesh(o_.data)
        _bj.to_mesh(parts_[0].data); _bj.free()
        for o_ in parts_[1:]:
            for L in ASM.values():
                if o_ in L: L.remove(o_)
            bpy.data.objects.remove(o_)
        mc = Mf @ Vector((0.072, -s_ * 0.032, 0.006))                             # the master cylinder's top, in the clip-on's frame
        # the line leaves the pot's foot and goes round the yoke, not through it (it ran straight to the master cylinder, through the yoke, the fork
        # cap and the fork tube). Under this yoke the clip-on's clamp and master cylinder fill the space round the fork tube up to the plate's
        # underside, and the steering damper's lug hangs under its front edge: so the line stays up at the plate's height, forward-out round the
        # front of the fork cap, 15 mm outside the plate's ring, and comes down onto the master cylinder from above
        rp_ = lambda a, r: (s_ * (FZ + r * math.sin(math.radians(a))), OFFSET + r * math.cos(math.radians(a)))      # (out, ahead) round the fork tube
        tube('resvline%d' % s_, [g3_(b0 - upv * 0.002), sp(YTOP + 0.012, *rp_(-35, RRG + 0.015)), sp(YB + 0.009, *rp_(20, RRG + 0.018)), sp(YB + 0.012, *rp_(55, RRG + 0.03)),
                                 g3_(mc + upv * 0.012), g3_(mc)], 0.0028, X_braid, 'front', seg=6, smooth=4)
        # the wires from the switch housings and (right) the throttle cables, laid again for the clip-ons' new height: the switch wires down inside the
        # fork tube to the head stock, the throttle cables' loop ahead of the fork tube 4 cm lower (where it ran when the clip-ons sat low), both clear
        # of the cowl and of the steering damper across the front of the head (below) at full lock
        Lg_ = lambda x, yo, z: g3_(Mf @ Vector((x, -s_ * yo, z))); BX_, BZ_ = 0.036, (lambda yo: 0.0047 - 0.1055 * (yo + 0.0275))
        for o in [o for o in scene.objects if o.name[len(OBJPRE):].startswith(('switchwire%d' % s_, ) + (('throttle0', 'throttle1') if s_ > 0 else ()))]:
            for L in ASM.values():
                if o in L: L.remove(o)
            bpy.data.objects.remove(o)
        tube('switchwire%d' % s_, [Lg_(BX_ - 0.01, 0.09, BZ_(0.09) - 0.02), Lg_(BX_ - 0.03, 0.04, BZ_(0.04) - 0.05), fp(CLIP_CS - 0.07, s_ * (FZ - 0.04), -0.012), sp(0.565, s_ * 0.045, 0.05)], 0.003, M_wire, 'front', seg=6, smooth=5)
        if s_ > 0:
            for k in (0, 1):
                tube('throttle%d' % k, [Lg_(BX_ + 0.012, 0.09, BZ_(0.09) + (k * 2 - 1) * 0.008), Lg_(BX_ + 0.06, 0.05, BZ_(0.05) - 0.04 + k * 0.012), Lg_(BX_ + 0.08, -0.04, BZ_(-0.04) - 0.08 + k * 0.012),
                                        sp(0.58, 0.07, 0.07), sp(0.56, 0.05, 0.045)], 0.003, M_wire, 'front', seg=6, smooth=6)

    # ---- front fender (carbon, on the fork) and hugger (on the swingarm), as on the Corsa
    FRf = lambda a, t: RF + 0.02 - 0.05 * t * t - 0.012 * max(0.0, (a - 2.3) / 0.4) ** 2
    fen = [[pol(F, FRf(a, t), a, t * 0.071) for t in (-1.0, -0.72, -0.36, 0.0, 0.36, 0.72, 1.0)] for a in [math.radians(66 + k * 11.5) for k in range(9)]]
    shell('fender', fen, 0.003, M_carbon, 'fork', subsurf=2, closed=False)
    for s in (-1, 1):
        plate('fenderstay%d' % s, hull(circ(*pol(F, 0.268, math.radians(97))[:2], 0.02, 10) + circ(*pol(F, 0.268, math.radians(131))[:2], 0.02, 10) + circ(*fp(0.055)[:2], 0.02, 10) + circ(*fp(0.092)[:2], 0.016, 10)), 0.004, M_carbon, 'fork', off=s * 0.0745, bevel=0.001)
    HR = lambda t: RR + 0.014 - 0.05 * t * t
    hug = [[pol(A, HR(t), a, t * (WR + 0.012)) for t in (-1.0, -0.7, -0.35, 0.0, 0.35, 0.7, 1.0)] for a in [math.radians(30 + k * 5.5) for k in range(7)]]
    shell('hugger', hug, 0.003, M_carbon, 'swing', subsurf=2, closed=False)

# ================================================================== exhaust fitted round the swingarm and inside the belly pan, then the silencers' carbon and the outlets
if 'engine2t' in STAGES:
    # The reference model's stingers run from inside the belly pan diagonally through where the Corsa's (wider) swingarm is. Their middle is
    # cut out and laid again: low under the swingarm to just over the pan's top edge, out to the right, up outside the swingarm to the can.
    # Each new run starts and ends on the model's own ring and in its direction, so it joins without a step and meets its can in the middle.
    ROUTE = {'pipeA': (-0.20, [(-0.26, 0.316, 0.13), (-0.31, 0.326, 0.19), (-0.40, 0.37, 0.196), (-0.47, 0.41, 0.195)], -0.53),
             'pipeB': (-0.15, [(-0.22, 0.326, 0.13), (-0.28, 0.336, 0.225), (-0.38, 0.385, 0.228), (-0.47, 0.452, 0.215)], -0.53)}
    def ring_at(o, x):
        bm = bmesh.new(); bm.from_mesh(o.data)
        cut = [e for e in bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6, plane_co=Vector((x, 0, 0)), plane_no=Vector((1, 0, 0)))['geom_cut'] if isinstance(e, bmesh.types.BMVert)]
        c = sum((v.co for v in cut), Vector()) / len(cut); r = max((v.co - c).length for v in cut); bm.free(); return c, r
    for p_ in pipes:
        x0, way, x1 = ROUTE[p_.name[3:]]
        (c0, r0), (c0b, _), (c1, r1), (c1b, _) = ring_at(p_, x0), ring_at(p_, x0 + 0.02), ring_at(p_, x1), ring_at(p_, x1 - 0.02)
        t0 = (c0 - c0b).normalized(); t1 = (c1b - c1).normalized()
        bm = bmesh.new(); bm.from_mesh(p_.data)
        for x, sgn in ((x0, 1), (x1, -1)): bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6, plane_co=Vector((x, 0, 0)), plane_no=Vector((1, 0, 0)))
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if x1 + 1e-4 < f.calc_center_median().x < x0 - 1e-4], context='FACES')
        bm.to_mesh(p_.data); bm.free(); p_.data.update()
        gq = lambda q: (q.x, q.z, -q.y)
        pts = [gq(c0), gq(c0 + t0 * 0.03)] + way + [gq(c1 - t1 * 0.03), gq(c1)]
        tube(p_.name[3:] + '_mid', pts, [r0 + (r1 - r0) * i / (len(pts) - 1) for i in range(len(pts))], X_ti, 'body', seg=16, closed_ends=False, smooth=6)
    for p_ in pipes:      # the cans' carbon, the outlets' titanium stay
        region(p_, p_.name[3:] + '_can', 'side', [(-0.555, 0.43), (-0.88, 0.60), (-0.905, 0.76), (-0.57, 0.62)], M_carbon, 'body')
    res['exits'] = [outlet(p_, p_.name[3:]) for p_ in pipes] + [outlet(t, t.name[3:]) for t in TIPS]

# ================================================================== steering damper: across the front of the steering head, under the top yoke - its frame eye
# on a bracket off the head stock (right of the middle), its rod's eye on a lug under the yoke's front (left). The game draws the damper between them
# (js/models.js, SPRUNG.fumo.damper), so it strokes as the bars turn. (It ran from the frame left of the head to the yoke before; the clip-ons now
# clamp right under the yoke, at that height, and it would pass through the left one.)
if 'body' in STAGES:
    DF, DC = sp(0.608, 0.035, 0.065), sp(0.632, -0.055, 0.062)
    up_ = lambda q, d: (q[0] + U[0] * d, q[1] + U[1] * d, q[2])
    rod('damperlugF', up_(DF, -0.008), up_(DF, 0.008), 0.009, X_steel2, 'body', seg=10)                       # the eye, its pin up the steering axis
    rod('damperbrkF', sp(0.590, 0.03, 0.034), up_(DF, -0.004), 0.0055, X_steel2, 'body', seg=8)             # its bracket, bolted to the head stock's front
    rod('damperlugC', up_(DC, -0.007), sp(YB + 0.001, -0.055, 0.062), 0.008, X_steel2, 'front', seg=10)     # the yoke's lug, down from its underside
    # [frame eye, yoke eye, the housing's length, its radius]: the game draws the housing min(length, 0.8 x the eyes' distance) long - the eyes are
    # 74-111 mm apart over the lock (+-0.3), so a 58 mm housing stays one length and only the rod slides in and out of it
    res['damper'] = [[round(c, 4) for c in DF], [round(c, 4) for c in DC], 0.058, 0.012]

# ================================================================== what the game's rig has to know (js/models.js SPRUNG.fumo), and the export
if EXPORT:
    import json
    i0 = SPORT.index("if all(k in STAGES for k in ('chassis', 'engine', 'controls', 'body')):"); i1 = SPORT.index("# ------------------------------------------------------------------ bake AO")
    TUP = lambda x: 0.0      # (the Corsa's tail tilt, used by its rig block for the side number; this bike sets 'side' itself)
    STAGES_ = STAGES; STAGES = ['chassis', 'engine', 'controls', 'body']; OUT_ = OUT; OUT = OUT + '_fumo_tmp_'      # (the Corsa's rig block, run on this bike; its json goes nowhere)
    import os; os.makedirs(OUT + 'renders', exist_ok=True)
    exec(compile(SPORT[i0:i1], 'blender_sport.py:sprung', 'exec'), globals())
    import shutil; shutil.rmtree(OUT + 'renders', ignore_errors=True); STAGES = STAGES_; OUT = OUT_
    sp_ = res['sprung']; ex = res['exits']
    # the clip-ons (CLIP_CS, CLIP_CA): the right grip on the bar's axis and the way the bar runs; the right lever's pivot bolt, taken from the Corsa's
    # (js/models.js SPRUNG.corsa600.leverPiv, clip-ons at 0.683 / 31 degrees) through the clip-on's frame
    def clipframe(cs, ca):
        return frame3(Vector(V(*fp(cs, FZ))), Vector((N[0], 0, N[1])), Vector((0, 1, 0)), Vector((U[0], 0, U[1]))) @ Matrix.Rotation(-math.radians(ca), 4, 'Z')
    g3 = lambda w: (w.x, w.z, -w.y); r4 = lambda v: [round(float(c), 4) for c in v]
    Mg = clipframe(CLIP_CS, CLIP_CA); Lg_ = lambda x, yo, z: Vector(g3(Mg @ Vector((x, -yo, z)))); BZ_ = lambda yo: 0.0047 - 0.1055 * (yo + 0.0275)
    ga = (Lg_(0.036, 0.243, BZ_(0.243)) - Lg_(0.036, 0.116, BZ_(0.116))).normalized(); gp_ = Lg_(0.036, 0.18, BZ_(0.18))
    pivg = g3(Mg @ (clipframe(0.683, 31).inverted() @ Vector(V(0.4531, 0.9422, 0.2173))))
    # the bars' drawn lock (SPRUNG steerMax) and steerStop: no further in a crash or a tank-slapper either - at 0.25 the levers stay
    # 4 mm or more off the cowl's inside (bars, clip-ons, levers), at 0.3 the levers would touch it (the clip-ons sit right under the top yoke now, higher in the narrow cowl)
    sp_.update(ex=ex[0], ex2=ex[2], exits=ex, tail=res['tail'], screen=res['screen'], side=res['side'], plate=res['plate'], damper=res['damper'],
               bar=r4(gp_), grip=r4(list(gp_) + list(ga)), lever=[0.066, 0.009], leverPiv=r4(list(pivg) + [U[0], U[1], 0.0]), steerMax=STEERMAX, steerStop=True)
    sp_['heat']['glow'] = [[e[0], e[1], e[2]] for e in ex]
    open(OUT + 'renders/fumo_export.json', 'w').write(json.dumps(sp_, indent=1))
    j0 = SPORT.index("if EXPORT:\n"); j1 = SPORT.index("res['objects'] = len(scene.objects)")
    if globals().get('RIG_ONLY'): raise SystemExit('rig only')
    exec(compile(SPORT[j0:j1].replace("EXP = {'strada': 'stradav4', 'corsa': 'corsa600'}[VARIANT]", "EXP = 'fumo'"), 'blender_sport.py:export', 'exec'), globals())

# ================================================================== previews: the sport script's camera, and boards against the photos
if SHOTS:
    i0 = SPORT.index('if SHOTS:'); i1 = SPORT.index('# ------------------------------------------------------------------ what the game')
    exec(compile(SPORT[i0:i1], 'blender_sport.py:shots', 'exec'), globals())
if SHOTS and globals().get('BOARDS'):
    import numpy as np
    PH = {'side': '1', 'sideL': '7', 'q1': '4', 'q3': '10', 'front': '5', 'rear': '11'}
    def load(fn):
        im = bpy.data.images.load(fn, check_existing=False); w, h = im.size; a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4); bpy.data.images.remove(im); return a
    def fit(a, H):
        h, w = a.shape[:2]; W = max(1, int(w * H / h)); ys = (np.arange(H) * h / H).astype(int); xs = (np.arange(W) * w / W).astype(int); return a[ys][:, xs]
    for v, ph in PH.items():
        if v not in SHOTS: continue
        a = fit(load(OUT + 'renders/fm_%s.png' % v), 700); b = fit(load(ROOT + 'blender/ref/fumo/%s.webp' % ph), 700)
        board = np.ones((700, a.shape[1] + b.shape[1] + 20, 4), dtype=np.float32); board[:, :a.shape[1]] = a; board[:, a.shape[1] + 20:] = b
        im = bpy.data.images.new('fm_board', board.shape[1], board.shape[0], alpha=True); im.pixels[:] = board.ravel(); im.filepath_raw = OUT + 'renders/fm_board_%s.png' % v; im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im)

    if 'side' in SHOTS:      # photo 1 laid over the side view at half strength, its axles on the model's (hub centres measured in the photo)
        ren = load(OUT + 'renders/fm_side.png')[::-1]; ph = load(ROOT + 'blender/ref/fumo/1.webp')[::-1]; Hh, Ww = ren.shape[:2]; k = Ww / 2.35
        rp = lambda x, y: complex(Ww / 2 + x * k, Hh / 2 - (y - 0.54) * k)
        z0, z1 = rp(A[0], A[1]), rp(F[0], F[1]); p0, p1 = complex(462.5, 820.0), complex(1569.0, 802.5); sc = (z1 - z0) / (p1 - p0)
        yy, xx = np.mgrid[0:Hh, 0:Ww]; zp = (xx + 1j * yy - z0) / sc + p0
        pw = ph[np.clip(np.imag(zp).astype(int), 0, ph.shape[0] - 1), np.clip(np.real(zp).astype(int), 0, ph.shape[1] - 1)]
        ov = ren * 0.5 + pw * 0.5; ov[..., 3] = 1
        im = bpy.data.images.new('fm_ov', Ww, Hh, alpha=True); im.pixels[:] = ov[::-1].ravel(); im.filepath_raw = OUT + 'renders/fm_overlay_side.png'; im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im)

res['objects'] = len(scene.objects); res['tris'] = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects if o.type == 'MESH')
result = {k: res[k] for k in ('variant', 'stages', 'objects', 'tris') if k in res}
result['exits'] = res.get('exits')
