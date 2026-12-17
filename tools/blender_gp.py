"""APEX TEMPESTA GP - a modern MotoGP prototype with wings: the bodywork shells of a CC BY 4.0 model on the game's own STRADA V4 chassis
(design in the private planning notes; livery reference blender/ref/gp/livery.png, kept local). No make's badges or lettering are copied.

It stands on the Strada's chassis: tools/blender_sport.py builds frame, swingarm, linkage, shock, fork, wheels, brakes ('chassis'), the V4 with its
exhaust, cooling and final drive ('engine') and the clip-ons, dash and rearsets ('controls') into a scene of this bike's own; then this script builds:

  'body'      the model's shells (blender/gp_shells.glb, cut once by tools/gp_shells.py): fairing, the box wings and side fins, nose with its
              screen, tank cover, tail with the seat, belly pan and front fender, set on the Strada's axles; a carbon hugger as on the Strada.
              The shells are cut where the Strada's moving parts reach them (bars and fork from lock to lock, STEER = 0.22 rad = the game's
              steerMax for this bike; fork travel; the swingarm rising) and where the exhaust passes. A GP exhaust after Benedikt's photos
              (blender/ref/gp/exhaust-*.png) replaces the Strada's megaphones: one silencer out of the tail's rear opening, one beside the
              swingarm; res['exits'] = [upper, lower], each [end, direction, radius] in game space, for the game's glow and flames.
              Livery 'gp': white and green after blender/ref/gp/livery.png, lettering TEMPESTA and APEX; frame, swingarm and rims dark.

Set before exec'ing:  ROOT (the checkout, ending in '/'), STAGES (['body']), SHOTS (preview views, see tools/blender_sport.py),
EXPORT (bake and export the game's assemblies to blender/bike_gp_<asm>.glb), LIVERY ('gp', the default: the white and green livery the game
ships; 'mono': every shell in one colour, to judge the silhouette). Runs the same through the Blender MCP and headless (Blender -b)."""
import bpy, bmesh, math
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

ROOT = globals().get('ROOT', '/Users/benedikt/Desktop/Apex/')
STAGES2 = globals().get('STAGES', ['body']); SHOTS2 = globals().get('SHOTS', []); EXPORT2 = globals().get('EXPORT', False)
G = dict(OUT=ROOT + 'blender/', SRC='/Users/benedikt/Desktop/Apex/assets/', KIT=ROOT + 'tools/blender_kit.py', VARIANT='strada', SCENE='Sport_gp', OBJPRE='gp_',
         STAGES=['chassis', 'engine', 'controls'], SHOTS=[], EXPORT=False, PREFIX='gp', __name__='__main__',
         CLIP_CS=globals().get('CLIP_CS', 0.683), CLIP_CA=globals().get('CLIP_CA', 38))      # clip-ons right under the top clamp (as the Strada's), swept back a little more
SPORT = open(ROOT + 'tools/blender_sport.py').read()
exec(compile(SPORT, 'blender_sport.py', 'exec'), G)
globals().update({k: v for k, v in G.items() if k not in ('STAGES', 'SHOTS', 'EXPORT', 'result')})
STAGES, SHOTS, EXPORT = STAGES2, SHOTS2, EXPORT2
res = G['res']; res['variant'] = 'gp'; res['stages'] = STAGES
LIVERY = globals().get('LIVERY', 'gp')

# ------------------------------------------------------------------ out with what a GP bike does not have (number plate holder, mirrors, side stand,
# headlights): the Strada's chassis, engine and controls stages build none of them - its lights and plate come with its own 'body' stage, which
# does not run here. The list stays, so the rule is written down where a later Strada part would have to be added.
GONE = ('plateholder', 'mirror', 'sidestand', 'headlight')
def drop(o):
    for L in ASM.values():
        if o in L: L.remove(o)
    bpy.data.objects.remove(o)
for o in [o for o in scene.objects if o.name.startswith(OBJPRE) and o.name[len(OBJPRE):].startswith(GONE)]: drop(o)
# ... and what the model's shells would let through: the radiator's pump hose and overflow line, routed for the Strada's wider fairing, come out
# through the flanks behind the box wings, the battery's leads come up through the seat's front, and the reservoirs on the clip-ons stand in the
# cowl's rear corners; the shells hide everything they would connect
GONE2 = ('hose_pump', 'hose_overflow', 'overflow', 'cable_pos', 'cable_neg', 'clipon1_resv', 'clipon-1_resv', 'clipon1_cap', 'clipon-1_cap', 'radcap', 'throttle0', 'throttle1')     # (the radiator cap sits under the cockpit's dark side floor; the throttle is by wire: no cables loop into the cowl)
for o in [o for o in scene.objects if o.name.startswith(OBJPRE) and o.name[len(OBJPRE):].startswith(GONE2)]: drop(o)
# where the reservoirs came off, the clip-on bodies (and the levers' master cylinders) keep the reservoirs' mounts: a bracket ahead of the fork tube that
# climbs up into the cowl's rear corner, and a fan of long thin triangles that spanned the cut. In the clip-on's own frame (as blender_sport.py places
# the part: x ahead, z up the fork tube) everything ahead of x 0.055 that reaches above z 0.012 goes, and every loose piece above z 0.03; the
# reservoirs themselves are set again behind the top clamp, beside the dash (below)
CLIPF = {}
for s_ in (-1, 1):
    o = scene.objects.get(OBJPRE + 'clipon%d' % s_)
    if not o: continue
    Mf = frame3(Vector(V(*fp(CLIP_CS, s_ * FZ))), Vector((N[0], 0, N[1])), Vector((0, 1, 0)), Vector((U[0], 0, U[1]))) @ Matrix.Rotation(-s_ * math.radians(CLIP_CA), 4, 'Z')
    CLIPF[s_] = Mf; Mi = Mf.inverted()
    def cut_mount(ob):
        b_ = bmesh.new(); b_.from_mesh(ob.data); b_.faces.ensure_lookup_table(); seen = set(); dead = []
        for f0 in b_.faces:
            if f0.index in seen: continue
            st = [f0]; seen.add(f0.index); comp = [f0]
            while st:
                f = st.pop()
                for e in f.edges:
                    for h in e.link_faces:
                        if h.index not in seen: seen.add(h.index); st.append(h); comp.append(h)
            P = [Mi @ v.co for f in comp for v in f.verts]
            if min(q.z for q in P) > 0.03 or (min(q.x for q in P) > 0.055 and max(q.z for q in P) > 0.012): dead += comp
            else: dead += [f for f in comp if max((Mi @ v.co).z for v in f.verts) > 0.046]
        bmesh.ops.delete(b_, geom=dead, context='FACES'); b_.to_mesh(ob.data); b_.free()
    cut_mount(o)
    lv = scene.objects.get(OBJPRE + 'clipon%d_lever' % s_)
    if lv: cut_mount(lv)
    # ... and on the master cylinder, the reservoir's mounting tab: a 2 mm plate ahead of x 0.057 that rises 28 mm, below the cut above, and
    # stood as a dark spike at the lever's pivot in the rider's view. Its 19 faces go; it was the cut's open remnant, so no hole is left (the
    # lever's open edges drop from 117 to 110)
    if lv:
        b_ = bmesh.new(); b_.from_mesh(lv.data)
        tab = [f for f in b_.faces if min((Mi @ v.co).x for v in f.verts) > 0.057 and max((Mi @ v.co).z for v in f.verts) > 0.005]
        bmesh.ops.delete(b_, geom=tab, context='FACES'); b_.to_mesh(lv.data); b_.free()
# the fairing's hangers on the frame stand 7 mm out of these flanks: drawn in by 9 mm at their outer ends
for o in [o for o in scene.objects if o.name.startswith(OBJPRE + 'hanger') and o.type == 'MESH']:
    for v in o.data.vertices:
        if abs(v.co.y) > 0.15: v.co.y -= math.copysign(min(0.009, (abs(v.co.y) - 0.15) * 0.6), v.co.y)
# the radiator is the Strada's, as wide as its fairing; between these shells' flanks its side tanks would stand out at the front edges: drawn in to 80 %
for o in [o for o in scene.objects if o.name.startswith(OBJPRE) and o.name[len(OBJPRE):].startswith(('radiator', 'radstay', 'radcap'))]:
    o.data.transform(Matrix.Diagonal((1.0, 0.8, 1.0, 1.0)))                  # (Blender Y is the game's -z: about the bike's middle)
HH = [o for o in scene.objects if o.name.startswith(OBJPRE + 'hose_head')]     # the head's hose (and its clamps) follows: drawn in by the same 80 % at its radiator end, not at all at the head
if HH:
    x0 = min(v.co.x for v in HH[0].data.vertices); x1 = max(v.co.x for v in HH[0].data.vertices)
    for o in HH:
        for v in o.data.vertices: v.co.y *= 1.0 - 0.2 * min(1.0, max(0.0, (v.co.x - x0) / (x1 - x0)))
# ---- the chassis in the livery's dark: frame and swingarm black metal, the rims dark, the cooling hoses that show between the panels black rubber
# (the fork stays gold, brakes and engine stay the Strada's); this bike's own materials, so the Strada keeps its colours
DARK = {'X_sbframe': mat('X_gpframe', '232428'), 'X_sbswing': mat('X_gpswing', '26282c'), 'G_sbrim_strada': mat('G_gprim', '141517'), 'G_sbhose': mat('M_gphose', '17181b'), 'X_sbrad': mat('X_gprad', '2c2e33')}
for o in [o for o in scene.objects if o.name.startswith(OBJPRE) and o.type == 'MESH']:
    for i, m in enumerate(o.data.materials):
        if m and m.name in DARK: o.data.materials[i] = DARK[m.name]

# ---- the top clamp after Benedikt's photo (blender/ref/gp/topclamp.png): one closed, thin, dark plate - no slots, no stem lug - with slim rings round
# the fork tubes, a narrow waist each side and a gently bowed front edge, softly rounded all round; small pinch bolts behind the rings; a low polished
# round stem nut; turned fork caps with radial windows round the adjuster. Replaces the Strada's slotted clamp on this bike only (same 'front' assembly)
for o in [o for o in scene.objects if o.name.startswith(OBJPRE) and o.name[len(OBJPRE):].startswith(('clampU', 'stemwasher', 'stemnut', 'pinchU', 'pinchS', 'forkcap', 'forkadj'))]: drop(o)
RRG, RSB, TU2, SY = FRU + 0.0065, 0.024, 0.012, 0.714 - 0.0015               # ring and stem-boss radius, the plate's thickness, its middle up the steering axis
def _arc(c, r, a0, a1, n): return [(c[0] + r * math.cos(math.radians(a0 + (a1 - a0) * k / n)), c[1] + r * math.sin(math.radians(a0 + (a1 - a0) * k / n))) for k in range(n + 1)]
def _bez(p0, c, p1, n=8): return [tuple(((1 - t) ** 2) * p0[i] + 2 * (1 - t) * t * c[i] + t * t * p1[i] for i in range(2)) for t in [k / n for k in range(n + 1)]]
CR, CL = (OFFSET, FZ), (OFFSET, -FZ)
ring_r = _arc(CR, RRG, -40, 220, 22)                                          # round the right ring's outside: front-inner, right, back, back-inner
ring_l = _arc(CL, RRG, 140, 400, 22)                                          # the left one, the same way round
waist_r = _bez(ring_r[-1], (0.016, 0.052), _arc((0, 0), RSB, 100, 100, 1)[0])[1:-1]      # the hollow back edge of the right arm into the stem boss
boss = _arc((0, 0), RSB, 100, 260, 12)                                        # round the stem boss's back
waist_l = _bez(boss[-1], (0.016, -0.052), ring_l[0])[1:-1]
front = _bez(ring_l[-1], (OFFSET + RRG + 0.016, 0.0), ring_r[0], 10)[1:-1]   # the front edge, bowed forward a little
OUT_ = ring_r + waist_r + boss + waist_l + ring_l + front
# its finish: glossy dark anodising (a G_ paint: in the game it takes the clear coat like the bodywork, SPRUNG.gp.coat), every edge a bright machined
# chamfer, a raised rim round a shallow milled centre panel on top, turned rings round the fork-tube bores and the stem nut, two countersunk screws
G_clamp = mat('G_gpclamp', '1c1e22'); X_mach = mat('X_gpmachined', 'b9bdc3')
G_clamp.roughness = 0.05; _b = G_clamp.node_tree.nodes.get('Principled BSDF'); _b.inputs['Roughness'].default_value = 0.1; _b.inputs['Metallic'].default_value = 0.6
if 'Coat Weight' in _b.inputs: _b.inputs['Coat Weight'].default_value = 1.0; _b.inputs['Coat Roughness'].default_value = 0.03
cp = plate('clampU', OUT_, TU2, G_clamp, 'front', origin=sp(SY), ex=(N[0], N[1], 0), ey=(0, 0, 1), bevel=0.0018, seg=2)
_bm = bmesh.new(); _bm.from_mesh(cp.data); _bm.normal_update(); UPN = Vector(V(*U, 0)).normalized()
_edge = [f for f in _bm.faces if 0.15 < abs(f.normal.dot(UPN)) < 0.97]    # the chamfers between the top and bottom faces and the sides
_b2 = bmesh.new(); _vm = {}
for f in _edge: _b2.faces.new([_vm.get(v) or _vm.setdefault(v, _b2.verts.new(v.co)) for v in f.verts])
bmesh.ops.delete(_bm, geom=_edge, context='FACES'); _bm.to_mesh(cp.data); _bm.free()
obj_from_bm(_b2, 'clampU_edge', X_mach, 'front', 35)
TOP = SY + TU2 / 2
def _inset(poly, d):
    """the outline moved d inwards (a polygon offset by the corners' bisectors)"""
    n = len(poly); A2 = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n)); sgn = 1 if A2 > 0 else -1; out = []
    for i in range(n):
        p0, p1, p2 = poly[i - 1], poly[i], poly[(i + 1) % n]
        def nrm(a, b):
            dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1.0; return (-dy / L * sgn, dx / L * sgn)        # pointing inwards
        n1, n2 = nrm(p0, p1), nrm(p1, p2); m = (n1[0] + n2[0], n1[1] + n2[1]); L = math.hypot(*m) or 1.0; c = max(0.5, (m[0] * n1[0] + m[1] * n1[1]) / L)
        out.append((p1[0] + m[0] / L * d / c, p1[1] + m[1] / L * d / c))
    return out
cutplate('clampU_rim', _inset(OUT_, 0.0018), [_inset(OUT_, 0.0045)], 0.0011, G_clamp, 'front', origin=sp(SY), ex=(N[0], N[1], 0), ey=(0, 0, 1), off=-(TU2 / 2 + 0.00055))   # (-: up)
cutplate('clampU_rimedge', _inset(OUT_, 0.0045), [_inset(OUT_, 0.0052)], 0.0012, X_mach, 'front', origin=sp(SY), ex=(N[0], N[1], 0), ey=(0, 0, 1), off=-(TU2 / 2 + 0.0004))   # the milled step's bright wall
for s in (-1, 1):                                                             # turned rings in the rim round each fork-tube bore
    for r in (FRU + 0.0032, FRU + 0.0052):
        spin('clampU_turn%d_%d' % (s, int(r * 1e4)), fp(TOP + 0.0006, s * FZ), fp(TOP + 0.0016, s * FZ), [(0.0, r - 0.0005), (0.5, r - 0.0002), (0.5, r + 0.0002), (1.0, r + 0.0005), (1.0, r - 0.0005)], X_mach, 'front', seg=24)
for r in (0.0222, 0.0244):                                                    # and round the stem nut
    spin('clampU_turnS%d' % int(r * 1e4), sp(TOP - 0.0003), sp(TOP + 0.0007), [(0.0, r - 0.0005), (0.5, r - 0.0002), (0.5, r + 0.0002), (1.0, r + 0.0005), (1.0, r - 0.0005)], X_mach, 'front', seg=24)
for s in (-1, 1):                                                             # two countersunk screws in the front of the plate, either side of the middle
    c = sp(TOP, s * 0.048, OFFSET + 0.012)
    spin('clampU_screw%d' % s, c, sp(TOP + 0.0009, s * 0.048, OFFSET + 0.012), [(0.0, 0.0042), (1.0, 0.0036), (1.0, 0.0)], X_mach, 'front', seg=12)
    rod('clampU_screwhex%d' % s, sp(TOP + 0.0009, s * 0.048, OFFSET + 0.012), sp(TOP + 0.0012, s * 0.048, OFFSET + 0.012), 0.0017, M_soot, 'front', seg=6)
for s in (-1, 1):                                                             # small pinch bolts across the back of each ring
    bolts('pinchU%d' % s, [sp(SY, s * FZ, OFFSET - RRG + 0.004)], 0.0032, 0.022, X_steel, 'front', axis=(0, 0, 1), seg=6)
spin('stemnut', sp(TOP - 0.0005), sp(TOP + 0.008), [(0.0, 0.0205), (0.55, 0.0205), (0.85, 0.019), (1.0, 0.0165), (1.0, 0.0)], C_chrome, 'front', seg=24)
rod('stemnut_cap', sp(TOP + 0.0081), sp(TOP + 0.0087), 0.0105, M_soot, 'front', seg=16)          # its dark centre
for s in (-1, 1):                                                             # turned fork caps: a dark ring with four windows round the adjuster
    z = s * FZ; h0 = TOP - 0.001; c0, c1 = fp(h0, z), fp(0.744, z); L = 0.744 - h0; rc = max(0.0258, FRU + 0.0015)     # sits on the clamp, over the tube's top
    spin('forkcap%d' % s, c0, c1, [(0.0, rc), (0.85, rc), (1.0, rc - 0.0013), (1.0, 0.0175), ((0.7385 - h0) / L, 0.0175), ((0.7385 - h0) / L, 0.0)], X_dark, 'front', seg=24)
    for k in range(4):                                                        # the spokes between the windows, from the hub to the ring
        a = math.radians(45 + 90 * k); e1 = Vector(V(N[0], N[1], 0)).normalized(); e2 = Vector((0, -1, 0)); dv = e1 * math.cos(a) + e2 * math.sin(a)
        A_ = Vector(V(*fp(0.7415, z))) + dv * 0.0085; B_ = Vector(V(*fp(0.7415, z))) + dv * 0.0185
        g_ = lambda w: (w.x, w.z, -w.y)
        rod('forkcapspoke%d_%d' % (s, k), g_(A_), g_(B_), 0.0026, X_dark, 'front', seg=6)
    rod('forkcapwin%d' % s, fp(0.7385, z), fp(0.739, z), 0.0176, M_soot, 'front', seg=24)       # the dark floor seen through the windows
    rod('forkadj%d' % s, fp(0.739, z), fp(0.748, z), [0.0095, 0.0095, 0.0085], X_steel, 'front', seg=12)    # the adjuster in the middle, turned steel
    rod('forkadjscrew%d' % s, fp(0.748, z), fp(0.7505, z), 0.0042, X_gold, 'front', seg=8)
# ---- the brake (right) and clutch (left) fluid reservoirs, as on the GP bikes: small upright pots on short brackets off the top clamp's front edge,
# between the fork caps and the dash, a braided line down to each master cylinder. They turn with the bars ('front') and stay inside the cockpit
M_resv2 = mat('M_gpresv', 'c9c4b0'); X_resvcap = mat('X_gpresvcap', '2b2d32')
RESV = globals().get('RESV', (0.034, 0.068, 0.014))                          # up the steering axis from the clamp's top, out from the middle, ahead of the axis
for s in (-1, 1):
    b0 = Vector(V(*sp(TOP + RESV[0], s * RESV[1], OFFSET + RESV[2])))      # the pot's foot
    upv = Vector(V(U[0], U[1], 0)).normalized(); g3_ = lambda w: (w.x, w.z, -w.y)
    rod('resv%d' % s, g3_(b0), g3_(b0 + upv * 0.030), [0.0115, 0.012, 0.012, 0.012], M_resv2, 'front', seg=12)
    rod('resvcap%d' % s, g3_(b0 + upv * 0.030), g3_(b0 + upv * 0.036), [0.0128, 0.0128, 0.011], X_resvcap, 'front', seg=12)
    # its mount: a flat machined strap up the pot's back, held by a band round the pot, its foot on a pad screwed onto the clamp's top. (It was a
    # round 7 mm post from the pot's foot straight down into the plate: dark with the baked shade, from the saddle it read as the hose going
    # through the clamp - Benedikt, 17.12. The hose itself leaves the pot's foot forward, round the clamp's front edge, as since 02.12.)
    px_, py_ = OFFSET + RESV[2], s * RESV[1]
    h0_, h1_ = TOP + 0.0012, TOP + RESV[0] + 0.012                              # the strap, 2 mm thick, its face on the pot's back (r 12 mm)
    parts_ = [plate('resvbr%d' % s, [(h0_, py_ - 0.0055), (h1_, py_ - 0.0045), (h1_, py_ + 0.0045), (h0_, py_ + 0.0055)], 0.002, X_mach, 'front',
                    origin=sp(0.0, 0.0, px_ - 0.013), ex=(U[0], U[1], 0), ey=(0, 0, 1), bevel=0),
              plate('resvpad%d' % s, [(px_ - 0.025, py_ - 0.007), (px_ - 0.008, py_ - 0.007), (px_ - 0.008, py_ + 0.007), (px_ - 0.025, py_ + 0.007)], 0.002, X_mach, 'front',
                    origin=sp(SY), ex=(N[0], N[1], 0), ey=(0, 0, 1), off=-(TU2 / 2 + 0.0007), bevel=0),                 # (-: up) on the top, 1.7 mm high
              spin('resvpadscrew%d' % s, sp(TOP + 0.0017, py_, px_ - 0.019), sp(TOP + 0.0027, py_, px_ - 0.019), [(0.0, 0.0034), (1.0, 0.0029), (1.0, 0.0)], X_mach, 'front', seg=6),
              spin('resvband%d' % s, g3_(b0 + upv * 0.004), g3_(b0 + upv * 0.012), [(0.0, 0.0119), (0.0, 0.0142), (1.0, 0.0142), (1.0, 0.0119)], X_mach, 'front', seg=8)]      # (no bevels, few segments: bike_gp.js <= 3.3 MB)
    _bj = bmesh.new()                                                           # one mesh per side (each extra mesh costs the pack its own streams)
    for o_ in parts_: _bj.from_mesh(o_.data)
    _bj.to_mesh(parts_[0].data); _bj.free()
    for o_ in parts_[1:]: drop(o_)
    if s in CLIPF:
        mc = CLIPF[s] @ Vector((0.072, -s * 0.032, 0.006))                    # the master cylinder's top, in the clip-on's frame
        # the line leaves the pot's foot and goes down past the clamp's edge, not through the plate (it did, straight down to the master
        # cylinder: Benedikt, 02.12.): over the nearest point of the outline, 7 mm outside it, from just above the plate to just below it
        px, py = OFFSET + RESV[2], s * RESV[1]
        qx, qy = min(OUT_, key=lambda q: (q[0] - px) ** 2 + (q[1] - py) ** 2); dl = math.hypot(qx - px, qy - py) or 1.0
        ox, oy = qx + (qx - px) / dl * 0.007, qy + (qy - py) / dl * 0.007
        tube('resvline%d' % s, [g3_(b0 - upv * 0.002), sp(TOP + 0.014, oy, ox), sp(SY - TU2 / 2 - 0.012, oy, ox), g3_(mc + upv * 0.012), g3_(mc)], 0.0028, X_braid if 'X_braid' in globals() else X_steel, 'front', seg=6, smooth=4)

# ------------------------------------------------------------------ colours
M_seat = mat('M_gpseat', '17181b'); M_carbon = mat('M_gpcarbon', '1b1c1f'); S_screen = mat('S_gpscreen', 'dfe7ee'); S_screen.diffuse_color = (*lin('dfe7ee'), 0.16)
if LIVERY == 'mono':          # the silhouette: every painted shell in one colour
    G_mono = mat('G_gpmono', '9ea4ad'); C = lambda role: G_mono
else:                         # 'gp': white and green after blender/ref/gp/livery.png, the same on every rider's bike (fixed G_ paints)
    G_white = mat('G_gpwhite', 'f2f3f5'); G_green = mat('G_gpgreen', '06a46f'); G_grey = mat('G_gpgrey', '76797f'); G_black = mat('G_gpblack', '141518')
    # clear-coated: in Blender a glossier paint (the preview and the glb's own PBR values); in the game the gloss comes from SPRUNG.gp.coat (gp_export.json
    # 'coat'), which gives this bike's G_ parts js/models.js's clear-coat paint instead of the shared gloss. Carbon, frame and rubber stay matte (M_ / X_)
    for m in (G_white, G_green, G_grey, G_black):
        m.roughness = 0.05; b = m.node_tree.nodes.get('Principled BSDF'); b.inputs['Roughness'].default_value = 0.08
        if 'Coat Weight' in b.inputs: b.inputs['Coat Weight'].default_value = 1.0; b.inputs['Coat Roughness'].default_value = 0.03
    C = lambda role: dict(fairing=G_white, belly=G_grey, nose=G_white, wing=G_white, tank=G_green, tail=G_green, fender=M_carbon)[role]

# ================================================================== body
if 'body' in STAGES:
    # The bodywork is Kenny Vertex's "Ducati Lenovo Team - MotoGP26" (Sketchfab, CC BY 4.0): its shells only, cut out of the model once, turned to the
    # game's axes and set on this chassis's axles by tools/gp_shells.py (the cut list is in its docstring). None of the model's textures, decals,
    # materials or mechanical parts are used.
    def through(o, kind, **kw):
        md = o.modifiers.new('m', kind)
        for k, v in kw.items(): setattr(md, k, v)
        me2 = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); old = o.data; o.data = me2; bpy.data.meshes.remove(old)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=ROOT + 'blender/gp_shells.glb')
    new = [o for o in bpy.data.objects if o not in before]
    IMP = {o.name.split('.')[0].replace('gp_', ''): o for o in new if o.type == 'MESH'}
    for o in [o for o in new if o.type != 'MESH']: bpy.data.objects.remove(o)
    for o in IMP.values():
        for c in list(o.users_collection): c.objects.unlink(o)
        scene.collection.objects.link(o)
    def outward(bm, core):
        """the model's panels come with their triangles facing either way: every patch of faces that hangs together over shared edges is turned
        to face away from core(c) (a point inside the bike for a face centre c), by the vote of its faces weighted by area"""
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.normal_update(); seen = set()
        for f0 in bm.faces:
            if f0.index in seen: continue
            patch = [f0]; seen.add(f0.index); st = [f0]
            while st:
                f = st.pop()
                for e in f.edges:
                    if len(e.link_faces) != 2: continue
                    for g in e.link_faces:
                        if g.index not in seen: seen.add(g.index); patch.append(g); st.append(g)
            vote = sum(f.calc_area() * f.normal.dot(f.calc_center_median() - core(f.calc_center_median())) for f in patch)
            if vote < 0: bmesh.ops.reverse_faces(bm, faces=patch)
    LINE = lambda c: Vector((min(0.45, max(-0.6, c.x)), 0.0, 0.6))              # the bike's middle: a line from the tail's front to the steering head, 0.6 m up
    # ---- room for what moves. The shells were made round another bike's fork and swingarm: the Strada's bars, fork, fender and front wheel turn and
    # dive into them, and its swingarm rises into the tail. Every face of a shell that comes within CLEAR of a moving part, in any pose from lock to
    # lock and from full extension to full fork travel (and the swingarm from rest to REAR up at the axle), is cut away before the shell gets its
    # thickness, so each cut has a moulded edge (the Strada's own fairing has such cut-outs where the grips swing forward)
    STEER, FORK, REAR, CLEAR = 0.22, 0.12, 0.13, 0.004                         # the bars' lock drawn in the game (SPRUNG steerMax), forkMax, the rear axle's rise
    def moved(objs, M):
        vs, fs = [], []
        for o in objs:
            W = M @ o.matrix_world; k = len(vs); vs += [W @ v.co for v in o.data.vertices]; fs += [[k + i for i in p.vertices] for p in o.data.polygons]
        return BVHTree.FromPolygons(vs, fs)
    AXS = Vector(V(*sp(0.0)[:2])); AXU = Vector(V(U[0], U[1], 0)).normalized(); PV = Vector(V(PIV[0], PIV[1], 0))
    def front_pose(st, d): return Matrix.Translation(AXS) @ Matrix.Rotation(st, 4, AXU) @ Matrix.Translation(-AXS) @ Matrix.Translation(AXU * d)
    def rear_pose(dy):
        r = math.hypot(A[0] - PIV[0], A[1] - PIV[1]); a0 = math.atan2(A[1] - PIV[1], A[0] - PIV[0]); a1 = math.pi - math.asin((A[1] + dy - PIV[1]) / r)
        return Matrix.Translation(PV) @ Matrix.Rotation(-(a1 - a0), 4, 'Y') @ Matrix.Translation(-PV)
    MOVERS = []; EXH = []
    def movers():
        top, sl, rr = ASM['front'], ASM['fork'] + ASM['wheelF'], ASM['swing'] + ASM['wheelR']       # the bars and top yoke only turn; the sliders, fender and wheel turn and dive
        MOVERS[:] = [moved(top, front_pose(STEER * k / 4, 0.0)) for k in range(-4, 5)] + [moved(sl, front_pose(STEER * k / 4, FORK * j / 2)) for k in range(-4, 5) for j in range(3)] + \
                    [moved(rr, rear_pose(REAR * j / 2)) for j in range(3)]
        # (and what stands still but pokes through: the exhaust where it passes a panel, the front bank's headers and collector under the belly
        # pan)
        STILL = EXH + [o for o in scene.objects if o.name[len(OBJPRE):].startswith(('headerB', 'collector')) and o.type == 'MESH']
        MOVERS[:] = [(T, CLEAR) for T in MOVERS] + ([(moved(STILL, Matrix.Identity(4)), CLEAR + 0.003)] if not globals().get('NOEXCUT') else [])     # (+ the panels' thickness, which grows inwards)
    ROOM = {}
    def room(part, bm, fine=3):
        """cut the faces the moving parts reach (see above): the faces they reach are halved `fine` times first, so the cut follows the parts' sweep
        to a few millimetres instead of taking the model's big triangles whole; returns how many faces go"""
        def reached():
            bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table(); bm.faces.index_update(); me = BVHTree.FromBMesh(bm); cut = set()
            for T, cl in MOVERS:
                cut |= {i for i, _ in me.overlap(T)}
                for v in bm.verts:
                    if T.find_nearest(v.co, cl)[0] is not None: cut |= {f.index for f in v.link_faces}
            return cut
        for k in range(fine):
            cut = reached()
            if not cut: break
            bmesh.ops.subdivide_edges(bm, edges=list({e for i in cut for e in bm.faces[i].edges}), cuts=1, use_grid_fill=True)
            bmesh.ops.triangulate(bm, faces=bm.faces)
        cut = reached()
        dead = [bm.faces[i] for i in sorted(cut)]
        if globals().get('SHOWROOM') and dead:                                   # (a check: the faces that would go, in their own colour)
            b2 = bmesh.new(); vm = {}
            for f in dead: b2.faces.new([vm.get(v) or vm.setdefault(v, b2.verts.new(v.co)) for v in f.verts])
            obj_from_bm(b2, part + '_room', mat('M_gproom', 'ff00ff'), 'body', 50)
        bmesh.ops.delete(bm, geom=dead, context='FACES'); ROOM[part] = len(dead); return len(dead)
    def shellpart(part, m, solid=0.0, smooth=50, asm='body', core=LINE, roomy=True, floor=None):
        o = IMP[part]; o.data.transform(o.matrix_world); o.matrix_world.identity()
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.faces.ensure_lookup_table(); bm.faces.index_update()
        if floor:                                                             # a clean straight cut: nothing of it below y = floor
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6, plane_co=V(0, floor, 0), plane_no=Vector((0, 0, 1)))
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < floor], context='FACES'); bm.faces.ensure_lookup_table(); bm.faces.index_update()
        outward(bm, core)
        if roomy and not globals().get('NOROOM'): room(part, bm)
        if ROOM.get(part):                                                      # the room cuts left the faces near them finely subdivided: flat runs merged again (pack size)
            bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1.0), verts=bm.verts[:], edges=bm.edges[:]); bmesh.ops.triangulate(bm, faces=bm.faces[:])
            bm.faces.ensure_lookup_table(); bm.faces.index_update()
        bm.to_mesh(o.data); bm.free()
        if solid: through(o, 'SOLIDIFY', thickness=solid, offset=-1.0)          # inwards: the outer surface stays where the model has it
        bm = bmesh.new(); bm.from_mesh(o.data); bpy.data.objects.remove(o)
        return obj_from_bm(bm, part, m, asm, smooth)
    # ---- rear hugger (first: it moves with the swingarm, the shells make room for it): carbon, short, on the swingarm, over the front of the tyre (the Strada's)
    HR = lambda t: RR + 0.014 - 0.05 * t * t
    hug = [[pol(A, HR(t), a, t * (WR + 0.012)) for t in (-1.0, -0.7, -0.35, 0.0, 0.35, 0.7, 1.0)] for a in [math.radians(30 + k * 5.5) for k in range(7)]]
    shell('hugger', hug, 0.003, M_carbon, 'swing', subsurf=2, closed=False)
    for s in (-1, 1): rod('huggerstay%d' % s, pol(A, RR + 0.0, math.radians(40), s * (WR + 0.012)), (A[0] + 0.3, 0.405, s * (WR + 0.04)), 0.005, M_carbon, 'swing', seg=6)

    # the front fender rides on the fork's sliders and moves with the wheel: made first, the shells make room for it too
    fender = shellpart('fender', C('fender'), solid=0.002, asm='fork', core=lambda c: Vector((F[0], 0.0, F[1])), roomy=False)
    # ---- exhaust after Benedikt's photos of the GP bike (blender/ref/gp/exhaust-1.png, exhaust-2-routing.png, exhaust-3.png): two systems in brushed
    # titanium. The Strada's headers stay - the front bank's two under the engine into their collector, the rear bank's two up past the shock into
    # theirs under the seat - and its two megaphones go. Upper: from the rear bank's collector on under the seat, out through the opening at the rear
    # of the tail into a short, slightly conical silencer with a butterfly valve, its servo on top, that ends just under the tail's rear box. Lower: from
    # the front bank's collector under the engine out to the right, into a short silencer beside the swingarm that points back and up, ahead of the
    # rear axle. Both silencers have a dark end cap round a sooty bore.
    for o in [o for o in scene.objects if o.name.startswith(OBJPRE) and o.name[len(OBJPRE):].startswith(('linkpipe', 'megaphone', 'megaband', 'megastay', 'umegaphone', 'umegaband', 'umegastay'))]: drop(o)
    X_tig = mat('X_gpti', '8f8a80'); X_cap = mat('X_gpticap', '3b3a38'); X_bore = mat('X_gpbore', '3a3430'); GLOW = []
    def silencer(name, a, b, r0, r1, inlet):
        """a short can from a to b, its radius r0 -> r1, with a cone from the pipe (radius inlet) into it, and a real open end at b: a dark end ring
        rolled over the can's rim, inside it a dark recess 5 cm deep, and in that recess the titanium tailpipe, smaller and set 8 mm back, its bore open
        12 cm deep (room for the game's heat glow, 5 cm in: GLOW). The insides are a dark metal the scene lights (X_gpbore), facing inward.
        Returns the outlet for the game - the tailpipe's mouth, the way it points, its radius - [place, direction, radius] in game space"""
        pa, pb = Vector(a), Vector(b); d = (pb - pa).normalized(); g = lambda v: tuple(v)
        tube(name, [g(pa + (pb - pa) * (i / 3)) for i in range(4)], [r0, (r0 * 2 + r1) / 3, (r0 + r1 * 2) / 3, r1], X_tig, 'body', seg=24, closed_ends=False)
        spin(name + '_cone', g(pa - d * 0.05), a, [(0.0, inlet), (0.45, inlet + (r0 - inlet) * 0.55), (1.0, r0 - 0.0005)], X_tig, 'body', seg=24)
        E2 = pb + d * 0.016; ri = r1 - 0.0045; rt = r1 * 0.58             # the end ring's front, the recess's radius, the tailpipe's bore
        spin(name + '_ring', b, g(E2), [(0.0, r1 + 0.0012), (0.6, r1 + 0.0008), (1.0, r1 - 0.0015), (1.0, ri)], X_cap, 'body', seg=24)
        spin(name + '_recess', g(E2), g(E2 - d * 0.05), [(0.0, ri), (0.5, ri - 0.0008), (1.0, ri - 0.0015), (1.0, rt + 0.0016)], X_bore, 'body', seg=24, flip=True)   # round the tailpipe, 5 cm deep
        T0, T1 = E2 - d * 0.008, E2 - d * 0.128                             # the tailpipe: its mouth 8 mm back in the recess, its bore open 12 cm deep
        spin(name + '_tail', g(T1), g(T0), [(0.0, rt + 0.0016), (1.0, rt + 0.0016), (1.0, rt)], X_tig, 'body', seg=20)               # outside and lip
        spin(name + '_tailbore', g(T0), g(T1), [(0.0, rt), (1.0, rt)], X_bore, 'body', seg=20, flip=True)                       # its inside, facing in
        rod(name + '_tailend', g(T1 - d * 0.002), g(T1), rt, X_bore, 'body', seg=20)                                              # closed only 12 cm in
        GLOW.append([[round(k, 4) for k in T0 - d * 0.05], [round(k, 4) for k in d], round(rt, 4)])                              # the heat glow: 5 cm inside the mouth
        return [[round(k, 4) for k in T0], [round(k, 4) for k in d], round(rt, 4)]
    EXH0 = set(scene.objects)
    # upper: the rear bank's headers join on the right and run, as one thin pipe, through the duct moulded into the tail's right flank - the
    # model's own exhaust channel, from its mouth behind the shock (x -0.2 .. -0.3, y 0.54-0.63, z 0.07-0.11) climbing to (-0.70, 0.77, 0.148)
    # where it opens at the back, 20-42 mm clear round its middle (measured in the shell) - and out of it into a short cone of a silencer that
    # climbs 20 degrees under the tail's rear box
    for o in [o for o in scene.objects if o.name.startswith(OBJPRE) and o.name[len(OBJPRE):].startswith(('uheader', 'ucollector'))]: drop(o)
    # the rear bank's two headers start as the Strada's (from the ports back beside the shock); the left one crosses behind the shock, they join at J
    # in the duct's mouth and run as one pipe up the duct, high in it where the swingarm's right brace rises under it at full travel
    J = (-0.258, 0.592, 0.088)                                                # where they join, in the duct's mouth behind the shock
    for k, (nm, q, B) in enumerate([q for q in PORTS if q[0] == 'R']):
        sg = 1 if q[2] > 0 else -1; q1 = tuple(Vector(q) - Vector(B.p) * 0.03 + Vector((0, 0, sg * 0.012)))
        way = [q, q1, P(-0.165, 0.566, sg * 0.074), P(-0.205, 0.578, sg * 0.08)] + ([J] if sg > 0 else [(-0.245, 0.586, -0.05), (-0.246, 0.588, 0.03), J])
        tube('uheader%d' % k, way, 0.017, X_heat, 'body', seg=12, smooth=4)
    DUCT = [J, (-0.29, 0.600, 0.093), (-0.33, 0.609, 0.096), (-0.37, 0.609, 0.101), (-0.42, 0.618, 0.122), (-0.48, 0.636, 0.144), (-0.54, 0.656, 0.147),
            (-0.60, 0.692, 0.146), (-0.64, 0.725, 0.145), (-0.68, 0.757, 0.146), (-0.70, 0.77, 0.148)]
    tube('upipe', DUCT, [0.02, 0.016, 0.016, 0.016, 0.017, 0.019, 0.02, 0.02, 0.02, 0.02, 0.02], X_tig, 'body', seg=14, smooth=4)
    d20 = Vector((-math.cos(math.radians(20)), math.sin(math.radians(20)), 0.0))
    US0 = tuple(Vector(DUCT[-1]) + d20 * 0.05); US1 = tuple(Vector(US0) + d20 * 0.17 + Vector((0, 0, 0.002)))     # the cone fills the 5 cm from the duct's end to US0
    dS = (Vector(US1) - Vector(US0)).normalized()
    up_ex = silencer('usil', US0, US1, 0.023, 0.037, 0.02)
    # the butterfly valve: a clamp band round the can's front, its spindle, and a little servo box on top with its two cables running forward
    VB = Vector(US0) + dS * 0.035; rB = 0.023 + 0.014 * 0.035 / 0.17 + 0.0015
    rod('usil_valve', tuple(VB - dS * 0.008), tuple(VB + dS * 0.008), rB, X_steel, 'body', seg=24)
    rod('usil_spindle', tuple(VB + Vector((0, rB - 0.002, 0))), tuple(VB + Vector((0, rB + 0.012, 0))), 0.004, X_steel, 'body', seg=8)
    SV = VB + dS * 0.045 + Vector((0, rB + 0.018, 0))
    box('usil_servo', (0.045, 0.018, 0.024), tuple(SV), M_plastic, 'body', rot=(0, 0, math.atan2(dS.y, -dS.x)), bevel=0.003)
    for k in (-1, 1): tube('usil_cable%d' % (k + 1), [tuple(SV + Vector((0.022, 0.0, k * 0.006))), tuple(SV + Vector((0.05, 0.01, k * 0.009))), tuple(SV + Vector((0.09, 0.012, k * 0.012)))], 0.0025, M_wire, 'body', seg=6, smooth=4)
    # lower: from the front bank's collector under the engine out to the right, into the silencer beside the swingarm
    L0, L1 = (-0.19, 0.245, 0.19), (-0.415, 0.357, 0.222)
    dL = (Vector(L1) - Vector(L0)).normalized()
    tube('lpipe', [E(-0.1, -0.2, 0.04), E(-0.15, -0.198, 0.078), E(-0.2, -0.192, 0.13), tuple(Vector(L0) - dL * 0.075), tuple(Vector(L0) - dL * 0.05)], [0.032, 0.03, 0.027, 0.025, 0.025], X_tig, 'body', seg=16, smooth=6)
    low_ex = silencer('lsil', L0, L1, 0.027, 0.038, 0.025)
    rod('lsil_stay', tuple(Vector(L0) + dL * 0.06 + Vector((0, 0.028, -0.012))), P(-0.2, 0.33, 0.178), 0.005, X_alu, 'body', seg=8)       # to the rearset plate
    EXH[:] = [o for o in scene.objects if o not in EXH0]
    res['exits'] = [up_ex, low_ex]; res['glow'] = GLOW                          # for gp_export.json: exits, and heat.glow (upper, lower)
    movers()
    # the panels are single skins: a thickness inwards makes their edges read as moulded parts and keeps them visible from inside (backfaces are
    # culled); the wings and the fender already have two skins
    fair = shellpart('fairing', C('fairing'), solid=0.003)
    belly = shellpart('belly', C('belly'), solid=0.003)
    nose = shellpart('nose', C('nose'), solid=0.003)
    wings = [shellpart(k, C('wing'), solid=0.002) for k in ('wingL', 'wingR')]
    screen = shellpart('screen', S_screen, solid=0.003)
    M_inner = mat('M_gpinner', '0d0e10'); liner = shellpart('liner', M_inner, solid=0.002, floor=0.75)      # (its floor, over the fender, is the nose's: hidden)        # the top cowl's inside, dark: through the screen one sees a tidy cockpit
    tank = shellpart('tank', C('tank'), solid=0.003)
    tail = shellpart('tail', C('tail'), solid=0.003)
    seat = shellpart('seat', M_seat, solid=0.003)
    res['room'] = dict(ROOM)
    # ---- a dark floor each side between the fork and the flanks, under the shoulders beside the tank: from the seat one looked down past the
    # panels' inner edges into the belly's insides and out under the bike; now one sees a closed dark cockpit side, like the liner in front
    # (clear of the fork tubes, the lower clamp and the radiator cap at full lock, and inside the flanks' outer skin: the outside and the livery are unchanged)
    FLOOR = [(0.30, 0.742, 0.145, 0.232), (0.38, 0.735, 0.17, 0.236), (0.46, 0.73, 0.172, 0.238), (0.54, 0.724, 0.17, 0.236), (0.62, 0.705, 0.158, 0.205)]
    for sg in (-1, 1):
        rows = [[P(x, y, sg * (zi + (zo - zi) * t / 3)) for t in range(4)] for (x, y, zi, zo) in FLOOR]
        panel('cockpitside%d' % sg, rows, 0.002, M_inner, 'body', subsurf=1)

    if LIVERY == 'gp':
        # ---- the livery, painted on in regions drawn in the side view (game metres; the same both sides), on white: a green edge round the screen,
        # the green name band along the upper flank with a thin green stripe under it, black and grey diagonal blocks across the lower flank and the
        # belly pan, a green tank with a white middle panel on each side, a green tail, white wings with green end plates, a black seat
        # the nose white, a green edge round the screen along the cowl's top (about 4-6 cm wide), its face under the lens dark; on the fairing the name
        # band: green, from the nose back to the tank, dipping toward the front as on the photo, under it a white pinstripe and a thin green stripe
        region(nose, 'n_edge', 'side', [(0.56, 1.2), (0.56, 0.90), (0.64, 0.915), (0.70, 0.88), (0.74, 0.83), (0.78, 0.778), (0.90, 0.745), (0.90, 1.2)], G_green, 'body')
        region(nose, 'n_face', 'side', [(0.44, 0.55), (0.95, 0.55), (0.95, 0.735), (0.80, 0.752), (0.70, 0.772), (0.44, 0.79)], G_black, 'body')
        yb = lambda x: 0.716 - (x - 0.2) * 0.15                                   # the band's lower edge
        sweep = region(fair, 'f_sweep', 'side', [(0.10, 0.792), (0.80, 0.722), (0.80, yb(0.80)), (0.20, yb(0.20)), (0.10, 0.765)], G_green, 'body')
        region(fair, 'f_stripe', 'side', [(0.25, yb(0.25) - 0.012), (0.80, yb(0.80) - 0.012), (0.80, yb(0.80) - 0.026), (0.25, yb(0.25) - 0.026)], G_green, 'body')
        region(fair, 'f_diag', 'side', [(0.01, 0.625), (0.115, 0.625), (0.30, 0.375), (0.195, 0.375)], G_black, 'body')
        region(fair, 'f_lowgrey', 'side', [(0.195, 0.375), (0.30, 0.375), (0.44, 0.165), (0.44, 0.0), (0.06, 0.0), (0.06, 0.20)], G_grey, 'body')
        region(fair, 'f_lowblack', 'side', [(0.30, 0.375), (0.62, 0.375), (0.62, 0.0), (0.44, 0.0), (0.44, 0.165)], G_black, 'body')
        region(belly, 'b_diag', 'side', [(-0.33, 0.52), (-0.225, 0.52), (-0.06, 0.20), (-0.165, 0.20)], G_black, 'body')
        region(belly, 'b_keel', 'side', [(-0.6, 0.0), (-0.6, 0.20), (0.6, 0.20), (0.6, 0.0)], G_black, 'body')
        for sg in (-1, 1):            # the shoulders beside the tank's front, under the clip-ons: black like the frame there (on the photo the band meets black there)
            region(fair, 'f_inner%d' % sg, 'top', [(0.27, 0.0), (0.53, 0.0), (0.53, sg * 0.20), (0.45, sg * 0.207), (0.27, sg * 0.207)][::sg], G_black, 'body', pred=lambda c, n: c[1] > 0.735)
            region(belly, 'b_inner%d' % sg, 'top', [(0.38, 0.0), (0.66, 0.0), (0.66, sg * 0.26), (0.38, sg * 0.26)][::sg], G_black, 'body',      # the belly's insides that rise up there
                   pred=lambda c, n: c[1] > 0.66 and n[2] * (1 if c[2] > 0 else -1) < 0.1)
        region(tail, 't_under', 'side', [(-0.05, 0.0), (-0.05, 0.785), (-0.35, 0.80), (-0.64, 0.805), (-0.64, 0.0)], G_black, 'body')      # black under the seat, as on the photo
        region(tank, 't_mid', 'side', [(-0.15, 0.755), (0.13, 0.775), (0.17, 0.875), (-0.12, 0.895)], G_white, 'body', pred=lambda c, n: abs(n[2]) > 0.45)
        for w in wings:               # the box wings' end plates: everything further out than 3 cm inside the box wing's outermost point, cut along a straight line
            z0 = max(abs(v.co.y) for v in w.data.vertices if v.co.x > 0.55 and v.co.z > 0.665) - 0.03; sg = 1 if w.name.endswith('R') else -1
            region(w, w.name[len(OBJPRE):] + '_edge', 'front', [(sg * z0, -1), (sg * 2, -1), (sg * 2, 2), (sg * z0, 2)][::sg], G_green, 'body',
                   also=[('side', [(0.55, 0.665), (1.2, 0.665), (1.2, 1.2), (0.55, 1.2)])])          # (the box wings only: the side fins below stay white)
        # ---- for the pack size (assets/bike_gp.js <= 3.3 MB): the black underside of the tail and the nose's dark face under its lens are mostly hidden, and
        # the room cuts (round the swingarm, the exhaust and the fork) left them finely subdivided; the dark liner and the loom under the tank - thinned out
        for nm in ('f_lowgrey', 'f_lowblack', 'b_keel', 'f_diag', 'b_diag', 't_mid', 'f_inner1', 'f_inner-1', 'b_inner1', 'b_inner-1', 'wingL_edge', 'wingR_edge'):      # the flat painted blocks: near-flat runs merged (0.5 degrees)
            o = scene.objects.get(OBJPRE + nm)
            if o:
                b_ = bmesh.new(); b_.from_mesh(o.data); bmesh.ops.dissolve_limit(b_, angle_limit=math.radians(0.5), verts=b_.verts[:], edges=b_.edges[:])
                bmesh.ops.triangulate(b_, faces=b_.faces[:]); b_.to_mesh(o.data); b_.free()
        for nm, ratio in (('t_under', 0.24), ('n_face', 0.4), ('liner', 0.5), ('loom', 0.32)):      # (loom 0.4: room for the reservoir lines' longer way round the clamp, 02.12.; loom 0.32, t_under 0.24: for the reservoirs' strap mounts, 17.12.)
            o = scene.objects.get(OBJPRE + nm)
            if o:
                md = o.modifiers.new('d', 'DECIMATE'); md.ratio = ratio
                me2 = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); old = o.data; o.data = me2; bpy.data.meshes.remove(old)
        # ---- lettering (our own): the name where the photo has the make's, APEX where it has the engine's
        for sd in (-1, 1):
            label('ad_name%d' % sd, 'TEMPESTA', sweep, (0.37, 0.716) if sd > 0 else (0.378, 0.711), 0.022, sd, G_white, 'body', tilt=-0.08 * sd)      # (under the flank's shoulder, just behind its vent: the photo's name sits a little further forward, where our vent is)
            label('ad_apex%d' % sd, 'APEX', belly, (0.02, 0.30), 0.05, sd, G_black, 'body', tilt=0.0)

# ================================================================== what the game's rig has to know (js/models.js SPRUNG.gp, from blender/renders/gp_export.json), and the export
if EXPORT:
    import json, os, shutil
    # the Strada's rig block (blender_sport.py), run on this bike for the chassis keys; its json goes to a scratch folder
    i0 = SPORT.index("if all(k in STAGES for k in ('chassis', 'engine', 'controls', 'body')):"); i1 = SPORT.index("# ------------------------------------------------------------------ bake AO")
    TUP = lambda x: 0.0
    g3 = lambda w: (w.x, w.z, -w.y)
    TV = [g3(scene.objects[OBJPRE + 'tail'].matrix_world @ v.co) for v in scene.objects[OBJPRE + 'tail'].data.vertices]
    x0 = min(q[0] for q in TV); res['tail'] = [round(x0, 4), round(max(q[1] for q in TV if q[0] < x0 + 0.03), 4)]       # the tail's rear end and its top there
    SV = [g3(scene.objects[OBJPRE + 'screen'].matrix_world @ v.co) for v in scene.objects[OBJPRE + 'screen'].data.vertices]
    top = max(SV, key=lambda q: q[1]); res['screen'] = [round(top[0], 4), round(top[1], 4)]                              # the screen's top
    STAGES_ = STAGES; STAGES = ['chassis', 'engine', 'controls', 'body']; OUT_ = OUT; OUT = OUT + '_gp_tmp_'
    os.makedirs(OUT + 'renders', exist_ok=True)
    exec(compile(SPORT[i0:i1], 'blender_sport.py:sprung', 'exec'), globals())
    shutil.rmtree(OUT + 'renders', ignore_errors=True); STAGES = STAGES_; OUT = OUT_
    sp_ = res['sprung']; ex = res['exits']
    # the clip-ons (CLIP_CS, CLIP_CA): the right grip on the bar's axis and the way the bar runs; the right lever's pivot bolt, taken from the Strada's
    # (js/models.js SPRUNG.stradav4.leverPiv) through the clip-on's frame, which only sweeps the part further back here
    def clipframe(ca):
        o_ = Vector(V(*fp(CLIP_CS, FZ))); return frame3(o_, Vector((N[0], 0, N[1])), Vector((0, 1, 0)), Vector((U[0], 0, U[1]))) @ Matrix.Rotation(-math.radians(ca), 4, 'Z')
    Mg = clipframe(CLIP_CA); Lg_ = lambda x, yo, z: g3(Mg @ Vector((x, -yo, z)))
    ga = Vector(Lg_(BX, 0.243, BZ(0.243))) - Vector(Lg_(BX, 0.116, BZ(0.116))); ga.normalize()
    gp_ = Lg_(BX, 0.18, BZ(0.18))
    piv = clipframe(31).inverted() @ Vector(V(0.4881, 0.9422, 0.2173)); pivg = g3(Mg @ piv)
    r4 = lambda v: [round(float(c), 4) for c in v]
    side_y, side_x = 0.86, -0.66
    hit = scene.objects[OBJPRE + 'tail'].ray_cast(V(side_x, side_y, 0.6), Vector((0, 1, 0)))
    side_z = round(-hit[1].y, 4) if hit[0] else 0.15
    sp_.update(ex=ex[0], ex2=ex[1], exits=ex, tail=res['tail'], screen=res['screen'], side=[side_x, side_y, side_z, 0.09, 0.0],
               bar=r4(gp_), grip=r4(list(gp_) + list(ga)), lever=[0.066, 0.009], leverPiv=r4(list(pivg) + [U[0], U[1], 0.0]),
               dash=r4(res['dash']), povMove=[0.2, 0.13, 0.2], gripFollow=True, clear=True, steerMax=STEER, coat=True)
    sp_['heat']['glow'] = res['glow']
    open(OUT + 'renders/gp_export.json', 'w').write(json.dumps(sp_, indent=1))
    if globals().get('RIG_ONLY'): raise SystemExit('rig only')
    j0 = SPORT.index("if EXPORT:\n"); j1 = SPORT.index("res['objects'] = len(scene.objects)")
    exec(compile(SPORT[j0:j1].replace("EXP = {'strada': 'stradav4', 'corsa': 'corsa600'}[VARIANT]", "EXP = 'gp'"), 'blender_sport.py:export', 'exec'), globals())

# ================================================================== previews: the sport script's camera, and a board against the livery photo
if SHOTS:
    i0 = SPORT.index('if SHOTS:'); i1 = SPORT.index('# ------------------------------------------------------------------ what the game')
    exec(compile(SPORT[i0:i1], 'blender_sport.py:shots', 'exec'), globals())

res['objects'] = len(scene.objects); res['tris'] = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects if o.type == 'MESH')
result = {k: res[k] for k in ('variant', 'stages', 'objects', 'tris') if k in res}
