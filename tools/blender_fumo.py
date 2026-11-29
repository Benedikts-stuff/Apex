"""APEX FUMO 500 - a 500 two-stroke GP racer of the early nineties, modelled after Benedikt's photos of an NSR 500 replica
(blender/ref/fumo/1-12.webp; docs/superpowers/specs/2026-11-29-fumo-500-design.md). No make's badges or lettering are copied.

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
from mathutils import Vector

ROOT = globals().get('ROOT', '/Users/benedikt/Desktop/Apex/')
STAGES2 = globals().get('STAGES', ['engine2t', 'body']); SHOTS2 = globals().get('SHOTS', []); EXPORT2 = globals().get('EXPORT', False)
G = dict(OUT=ROOT + 'blender/', SRC='/Users/benedikt/Desktop/Apex/assets/', KIT=ROOT + 'tools/blender_kit.py', VARIANT='corsa', SCENE='Sport_fumo', OBJPRE='fm_',
         STAGES=['chassis', 'engine', 'controls'], SHOTS=[], EXPORT=False, PREFIX='fm', __name__='__main__')
SPORT = open(ROOT + 'tools/blender_sport.py').read()
exec(compile(SPORT, 'blender_sport.py', 'exec'), G)
globals().update({k: v for k, v in G.items() if k not in ('STAGES', 'SHOTS', 'EXPORT', 'result')})
STAGES, SHOTS, EXPORT = STAGES2, SHOTS2, EXPORT2
res = G['res']; res['variant'] = 'fumo'; res['stages'] = STAGES

# ------------------------------------------------------------------ out with what a two-stroke does not have
GONE = ('cyl', 'head', 'cam', 'coil', 'fuelrail', 'inj', 'tbody', 'tbshaft', 'airbox', 'airduct', 'header', 'hflange', 'lambda', 'wire_lambda', 'collector', 'linkpipe',
        'mega', 'headplug', 'port', 'fin', 'oilcooler', 'oilfilter', 'oilline', 'throttle_b', 'damper', 'battery', 'batposts', 'cable_', 'ecu', 'regulator', 'regfins')
for o in [o for o in scene.objects if o.name.startswith(OBJPRE) and o.name[len(OBJPRE):].startswith(GONE)]:
    for L in ASM.values():
        if o in L: L.remove(o)
    bpy.data.objects.remove(o)

K = WB / 1.40                                       # the photos' wheelbase -> this chassis
def Q(x, y, z=0.0): return (x * K, y, z)            # a point read off the photos (metres, origin mid wheelbase on the ground)
def pinch(ring, dx, f=0.04):
    c = [sum(q[k] for q in ring) / len(ring) for k in range(3)]; return [(c[0] + dx, c[1] + (q[1] - c[1]) * f, c[2] + (q[2] - c[2]) * f) for q in ring]
def ring_of(x, ky, mid, ty):
    """a closed ring round the bike at x: keel, (z, y) points up one side, top, and back down the other side"""
    return [Q(x, ky, 0.0)] + [Q(x, y, z) for (z, y) in mid] + [Q(x, ty, 0.0)] + [Q(x, y, -z) for (z, y) in reversed(mid)]

# ------------------------------------------------------------------ colours (gloss, the same on every rider's bike)
G_red = mat('G_fmred', 'd2141e'); G_blue = mat('G_fmblue', '2f5fd0'); G_white = mat('G_fmwhite', 'f2f3f5'); G_pin = mat('G_fmpin', 'f6f7f8')
M_carbon = mat('M_fmcarbon', '1b1c1f'); M_seat = mat('M_fmseat', '141517'); S_screen = mat('S_fmscreen', 'dfe7ee'); S_screen.diffuse_color = (*lin('dfe7ee'), 0.16)
M_inner = mat('M_fminner', '0d0e10'); X_ti = mat('X_fmti', 'a8a296'); X_tiheat = mat('X_fmtiheat', '8f7d72'); X_cyl = mat('X_fmcyl', '3a3d43'); M_soot = mat('M_fmsoot', '0a0a0b')
X_steel2 = mat('X_fmsteel', 'd6d8db')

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

    CHAM = []
    def chamber(name, pts, r_head, r_belly, r_sting, belly=(0.35, 0.7)):
        """an expansion chamber along a polyline: header, a long diverging cone, the belly, a short converging cone, the stinger"""
        n = len(pts); rr = []
        for i in range(n):
            t = i / (n - 1)
            if t < belly[0]: r = r_head + (r_belly - r_head) * (t / belly[0]) ** 1.3
            elif t < belly[1]: r = r_belly
            elif t < belly[1] + 0.12: r = r_belly + (r_sting - r_belly) * (t - belly[1]) / 0.12
            else: r = r_sting
            rr.append(r)
        o = tube(name, pts, rr, X_ti, 'body', seg=16, smooth=6); CHAM.append(o); return o
    def silencer(name, a, b, r):
        """a carbon can with a short titanium outlet one can look into"""
        rod(name, a, b, [r * 0.82, r, r, r, r * 0.96], M_carbon, 'body', seg=22)
        d = Vector(b) - Vector(a); d.normalize(); e = tuple(Vector(b) + d * 0.045)
        tube(name + '_out', [b, e], [r * 0.42, r * 0.42], X_ti, 'body', seg=16, closed_ends=False)
        rod(name + '_soot', tuple(Vector(e) - d * 0.03), tuple(Vector(e) - d * 0.029), r * 0.4, M_soot, 'body', seg=16)
        return e, tuple(d)
    exits = []
    # right side, stacked: the upper can ends just under the tail's end, the lower one a hand lower
    U0, U1 = (-0.574, 0.553, 0.168), (-0.905, 0.68, 0.164)
    L0, L1 = (-0.587, 0.475, 0.188), (-0.912, 0.61, 0.182)
    pF = lambda s: (C0[0] + FB[0] * 0.22 + 0.02, C0[1] + FB[1] * 0.22 - 0.05, s * 0.058)        # front bank exhaust ports, facing forward and down
    # front right: down, back along the right under the engine, up through the cone to the lower can
    chamber('chamberFR', [pF(1), (0.34, 0.30, 0.05), (0.26, 0.21, 0.04), (0.06, 0.20, 0.04), (-0.22, 0.21, 0.04), (-0.42, 0.26, 0.08), (-0.52, 0.37, 0.17), L0], 0.019, 0.052, 0.014)
    # front left: down, back along the left (seen under the belly pan by the left peg), across behind the engine, up to the upper can
    chamber('chamberFL', [pF(-1), (0.34, 0.34, -0.05), (0.24, 0.30, -0.04), (0.02, 0.30, -0.04), (-0.22, 0.31, -0.03), (-0.36, 0.34, 0.04), (-0.45, 0.43, 0.15), (-0.51, 0.50, 0.166), U0], 0.019, 0.052, 0.014, belly=(0.3, 0.62))
    exits.append(silencer('canU', U0, U1, 0.047)); exits.append(silencer('canL', L0, L1, 0.044))
    # rear bank: out of the back of the cylinders, up under the seat, out under the tail side by side
    pR = lambda s: (C0[0] + RB[0] * 0.18 - 0.03, C0[1] + RB[1] * 0.18 + 0.02, s * 0.058)
    for s, nm in ((1, 'chamberRR'), (-1, 'chamberRL')):
        T1 = (-0.925, 0.928, s * 0.045)
        chamber(nm, [pR(s), (-0.26, 0.62, s * 0.08), (-0.42, 0.72, s * 0.09), (-0.60, 0.80, s * 0.07), (-0.76, 0.875, s * 0.05), T1], 0.019, 0.048, 0.013, belly=(0.3, 0.66))
        d = Vector((-1.0, 0.02, 0.0)).normalized(); e = tuple(Vector(T1) + d * 0.045)
        tube(nm + '_out', [T1, e], [0.019, 0.021], X_ti, 'body', seg=16, closed_ends=False); rod(nm + '_soot', tuple(Vector(e) - d * 0.03), tuple(Vector(e) - d * 0.029), 0.018, M_soot, 'body', seg=16)
        exits.append((e, tuple(d)))
    res['exits'] = [[[round(c, 4) for c in e], [round(c, 4) for c in d], 0.02] for e, d in exits]

# ================================================================== body
if 'body' in STAGES:
    # The bodywork is HARYAABIMA_VISUALGARAGE's "Honda NSR 500 - Mick Doohan #4" (CC BY 4.0, CREDITS.md): its fairing, nose, screen, tank, tail and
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
    fair = shellpart('fairing', G_blue, solid=0.004, smooth=60)
    shellpart('nose', M_inner)
    shellpart('screen', S_screen, solid=0.003)
    tank = shellpart('tank', G_red, smooth=60)
    shellpart('filler', X_ti)
    tail = shellpart('tail', G_white, solid=0.004, smooth=60)
    shellpart('tailtop', G_white, decimate=0.06)
    shellpart('seat', M_seat)
    # ---- the colours: red over the nose and the top of the cowl, blue flanks, a white belly pan and number board; red tank; white tail over blue side covers
    region(fair, 'f_upper', 'side', [(0.90, 0.68), (0.66, 0.68), (0.48, 0.73), (0.30, 0.76), (0.30, 1.6), (0.90, 1.6)], G_red, 'body')
    region(fair, 'f_belly', 'side', [(-0.8, 0.0), (-0.8, 0.33), (-0.10, 0.33), (0.10, 0.28), (0.43, 0.22), (0.6, 0.0)], G_white, 'body')
    region(fair, 'f_board', 'front', [(-0.10, 0.70), (0.10, 0.70), (0.13, 0.76), (0.125, 0.86), (-0.125, 0.86), (-0.13, 0.76)], G_white, 'body', pred=lambda c, n: n[0] > 0.45 and c[0] > 0.6)
    region(tail, 't_cover', 'side', [(0.3, 0.3), (0.3, 0.84), (-0.50, 0.84), (-0.60, 0.70), (-0.60, 0.3)], G_blue, 'body')
    res['screen'] = [0.45, 1.04]
    res['plate'] = [0.70, 0.78, 0.14]
    res['tail'] = [-0.96, 0.93]
    res['side'] = [-0.76, 0.90, 0.165, 0.13, 0.0]
    rod('canstay', (-0.74, 0.74, 0.12), (-0.75, 0.62, 0.165), [0.012, 0.009], X_steel2, 'body', seg=8)

    # ---- front fender (carbon, on the fork) and hugger (on the swingarm), as on the Corsa
    FRf = lambda a, t: RF + 0.02 - 0.05 * t * t - 0.012 * max(0.0, (a - 2.3) / 0.4) ** 2
    fen = [[pol(F, FRf(a, t), a, t * 0.071) for t in (-1.0, -0.72, -0.36, 0.0, 0.36, 0.72, 1.0)] for a in [math.radians(66 + k * 11.5) for k in range(9)]]
    shell('fender', fen, 0.003, M_carbon, 'fork', subsurf=2, closed=False)
    for s in (-1, 1):
        plate('fenderstay%d' % s, hull(circ(*pol(F, 0.268, math.radians(97))[:2], 0.02, 10) + circ(*pol(F, 0.268, math.radians(131))[:2], 0.02, 10) + circ(*fp(0.055)[:2], 0.02, 10) + circ(*fp(0.092)[:2], 0.016, 10)), 0.004, M_carbon, 'fork', off=s * 0.0745, bevel=0.001)
    HR = lambda t: RR + 0.014 - 0.05 * t * t
    hug = [[pol(A, HR(t), a, t * (WR + 0.012)) for t in (-1.0, -0.7, -0.35, 0.0, 0.35, 0.7, 1.0)] for a in [math.radians(30 + k * 5.5) for k in range(7)]]
    shell('hugger', hug, 0.003, M_carbon, 'swing', subsurf=2, closed=False)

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
