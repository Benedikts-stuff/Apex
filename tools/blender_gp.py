"""APEX TEMPESTA GP - a modern MotoGP prototype with wings: the bodywork shells of a CC BY 4.0 model on the game's own STRADA V4 chassis
(docs/superpowers/specs/2026-12-01-gp-bike-design.md; livery reference blender/ref/gp/livery.png). No make's badges or lettering are copied.

It stands on the Strada's chassis: tools/blender_sport.py builds frame, swingarm, linkage, shock, fork, wheels, brakes ('chassis'), the V4 with its
exhaust, cooling and final drive ('engine') and the clip-ons, dash and rearsets ('controls') into a scene of this bike's own; then this script builds:

  'body'      the model's shells (blender/gp_shells.glb, cut once by tools/gp_shells.py): fairing, the box wings and side fins, nose with its
              screen, tank cover, tail with the seat, belly pan and front fender, set on the Strada's axles; a carbon hugger as on the Strada.
              The shells are cut where the Strada's moving parts reach them (bars and fork from lock to lock, STEER = 0.3 rad = the game's
              steerMax for this bike; fork travel; the swingarm rising) and where the exhaust passes. A GP exhaust after Benedikt's photos
              (blender/ref/gp/exhaust-*.png) replaces the Strada's megaphones: one silencer out of the tail's rear opening, one beside the
              swingarm; res['exits'] = [upper, lower], each [end, direction, radius] in game space, for the game's glow and flames.
              Livery 'gp': white and green after blender/ref/gp/livery.png, lettering TEMPESTA and APEX; frame, swingarm and rims dark.

Set before exec'ing:  ROOT (the checkout, ending in '/'), STAGES (['body']), SHOTS (preview views, see tools/blender_sport.py),
EXPORT (bake and export the game's assemblies to blender/bike_gp_<asm>.glb), LIVERY ('mono': every shell in one colour, to judge the
silhouette; 'gp': the white and green livery, Task 3). Runs the same through the Blender MCP and headless (Blender -b)."""
import bpy, bmesh, math
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

ROOT = globals().get('ROOT', '/Users/benedikt/Desktop/Apex/')
STAGES2 = globals().get('STAGES', ['body']); SHOTS2 = globals().get('SHOTS', []); EXPORT2 = globals().get('EXPORT', False)
G = dict(OUT=ROOT + 'blender/', SRC='/Users/benedikt/Desktop/Apex/assets/', KIT=ROOT + 'tools/blender_kit.py', VARIANT='strada', SCENE='Sport_gp', OBJPRE='gp_',
         STAGES=['chassis', 'engine', 'controls'], SHOTS=[], EXPORT=False, PREFIX='gp', __name__='__main__')
SPORT = open(ROOT + 'tools/blender_sport.py').read()
exec(compile(SPORT, 'blender_sport.py', 'exec'), G)
globals().update({k: v for k, v in G.items() if k not in ('STAGES', 'SHOTS', 'EXPORT', 'result')})
STAGES, SHOTS, EXPORT = STAGES2, SHOTS2, EXPORT2
res = G['res']; res['variant'] = 'gp'; res['stages'] = STAGES
LIVERY = globals().get('LIVERY', 'mono')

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
GONE2 = ('hose_pump', 'hose_overflow', 'overflow', 'cable_pos', 'cable_neg', 'clipon1_resv', 'clipon-1_resv', 'clipon1_cap', 'clipon-1_cap')
for o in [o for o in scene.objects if o.name.startswith(OBJPRE) and o.name[len(OBJPRE):].startswith(GONE2)]: drop(o)
# the radiator is the Strada's, as wide as its fairing; between these shells' flanks its side tanks would stand out at the front edges: drawn in to 80 %
for o in [o for o in scene.objects if o.name.startswith(OBJPRE) and o.name[len(OBJPRE):].startswith(('radiator', 'radstay'))]:
    o.data.transform(Matrix.Diagonal((1.0, 0.8, 1.0, 1.0)))                  # (Blender Y is the game's -z: about the bike's middle)
# ---- the chassis in the livery's dark: frame and swingarm black metal, the rims dark, the cooling hoses that show between the panels black
# (the fork stays gold, brakes and engine stay the Strada's); this bike's own materials, so the Strada keeps its colours
DARK = {'X_sbframe': mat('X_gpframe', '232428'), 'X_sbswing': mat('X_gpswing', '26282c'), 'G_sbrim_strada': mat('G_gprim', '141517'), 'G_sbhose': mat('G_gphose', '17181b'), 'X_sbrad': mat('X_gprad', '2c2e33')}
for o in [o for o in scene.objects if o.name.startswith(OBJPRE) and o.type == 'MESH']:
    for i, m in enumerate(o.data.materials):
        if m and m.name in DARK: o.data.materials[i] = DARK[m.name]

# ------------------------------------------------------------------ colours
M_seat = mat('M_gpseat', '17181b'); M_carbon = mat('M_gpcarbon', '1b1c1f'); S_screen = mat('S_gpscreen', 'dfe7ee'); S_screen.diffuse_color = (*lin('dfe7ee'), 0.16)
if LIVERY == 'mono':          # the silhouette: every painted shell in one colour
    G_mono = mat('G_gpmono', '9ea4ad'); C = lambda role: G_mono
else:                         # 'gp': white and green after blender/ref/gp/livery.png, the same on every rider's bike (fixed G_ paints)
    G_white = mat('G_gpwhite', 'f2f3f5'); G_green = mat('G_gpgreen', '06a46f'); G_grey = mat('G_gpgrey', '76797f'); G_black = mat('G_gpblack', '141518'); G_carbon = mat('G_gpcarbon', '1b1c1f')
    C = lambda role: dict(fairing=G_white, belly=G_grey, nose=G_green, wing=G_white, tank=G_green, tail=G_green, fender=G_carbon)[role]
    M_carbon = G_carbon

# ================================================================== body
if 'body' in STAGES:
    # The bodywork is Kenny Vertex's "Ducati Lenovo Team MotoGP26" (Sketchfab, CC BY 4.0): its shells only, cut out of the model once, turned to the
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
    STEER, FORK, REAR, CLEAR, EXCLEAR = 0.3, 0.12, 0.13, 0.004, 0.012                         # the bars' lock drawn in the game (SPRUNG steerMax), forkMax, the rear axle's rise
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
        MOVERS[:] = [(T, CLEAR) for T in MOVERS] + ([(moved(EXH, Matrix.Identity(4)), EXCLEAR)] if EXH else [])     # (and the exhaust where it passes through: more room, it is hot)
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
    # where the clip-ons, switches and levers sweep through the cowl's rear corners (from lock to lock) a clean cut-out takes the corner away, as on
    # the Strada's own fairing; room() then only trims what is left
    HANDS = [(0.43, 1.07), (0.545, 1.045), (0.635, 0.985), (0.64, 0.925), (0.43, 0.925)]
    def notch(bm, poly, zmin):
        carve(bm, 'side', poly); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if inpoly(proj('side', f.calc_center_median()), poly) and abs(f.calc_center_median().y) > zmin], context='FACES')
    def shellpart(part, m, solid=0.0, smooth=50, asm='body', core=LINE, roomy=True, hands=False):
        o = IMP[part]; o.data.transform(o.matrix_world); o.matrix_world.identity()
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.faces.ensure_lookup_table(); bm.faces.index_update()
        if hands and not globals().get('NOHANDS'): notch(bm, HANDS, 0.07)
        bm.faces.ensure_lookup_table(); bm.faces.index_update()
        outward(bm, core)
        if roomy: room(part, bm)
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
    X_tig = mat('X_gpti', '8f8a80'); X_cap = mat('X_gpticap', '3b3a38')
    def silencer(name, a, b, r0, r1, inlet):
        """a short can from a to b, its radius r0 -> r1; a cone from the pipe (radius inlet) into it; at b a dark end cap round a sooty bore. Returns
        the outlet for the game [place, direction, radius] (game space)"""
        A, B = Vector(a), Vector(b); d = (B - A).normalized(); g = lambda v: tuple(v)
        rod(name, a, b, [r0, (r0 * 2 + r1) / 3, (r0 + r1 * 2) / 3, r1], X_tig, 'body', seg=24)
        spin(name + '_cone', g(A - d * 0.05), a, [(0.0, inlet), (0.45, inlet + (r0 - inlet) * 0.55), (1.0, r0 - 0.0005)], X_tig, 'body', seg=24)
        E2 = B + d * 0.026
        spin(name + '_cap', b, g(E2), [(0.0, r1 + 0.0012), (0.55, r1 + 0.0004), (1.0, r1 - 0.006), (1.0, r1 * 0.62)], X_cap, 'body', seg=24)
        rod(name + '_soot', g(E2 - d * 0.004), g(E2 - d * 0.001), r1 * 0.62, M_soot, 'body', seg=16)
        return [[round(k, 4) for k in E2], [round(k, 4) for k in d], round(r1 * 0.62, 4)]
    EXH0 = set(scene.objects)
    # upper: on from the collector (U0, the end of the Strada's rear-bank pipes) under the seat, through the tail's rear opening, the silencer offset to the
    # right so the tyre has room under it at full travel
    S0, S1 = (-0.635, 0.802, 0.088), (-0.885, 0.826, 0.098)
    dS = (Vector(S1) - Vector(S0)).normalized()
    tube('upipe', [U0, (-0.5, 0.764, 0.016), (-0.565, 0.778, 0.052), tuple(Vector(S0) - dS * 0.075), tuple(Vector(S0) - dS * 0.05)], [0.03, 0.026, 0.024, 0.023, 0.023], X_tig, 'body', seg=16, smooth=6)
    up_ex = silencer('usil', S0, S1, 0.031, 0.036, 0.023)
    # the butterfly valve: a clamp band round the can's front, its spindle, and a little servo box on top with its two cables running forward
    rod('usil_valve', tuple(Vector(S0) + dS * 0.035), tuple(Vector(S0) + dS * 0.05), 0.0335, X_steel, 'body', seg=24)
    rod('usil_spindle', tuple(Vector(S0) + dS * 0.042 + Vector((0, 0.028, 0))), tuple(Vector(S0) + dS * 0.042 + Vector((0, 0.045, 0))), 0.004, X_steel, 'body', seg=8)
    SV = Vector(S0) + dS * 0.10 + Vector((0, 0.045, 0))
    box('usil_servo', (0.06, 0.022, 0.03), tuple(SV), M_plastic, 'body', rot=(0, 0, math.atan2(dS.y, -dS.x)), bevel=0.003)
    for k in (-1, 1): tube('usil_cable%d' % (k + 1), [tuple(SV + Vector((0.03, 0.0, k * 0.008))), tuple(SV + Vector((0.07, 0.004, k * 0.012))), tuple(SV + Vector((0.13, 0.0, k * 0.02)))], 0.0025, M_wire, 'body', seg=6, smooth=4)
    # lower: from the front bank's collector under the engine out to the right, into the silencer beside the swingarm
    L0, L1 = (-0.19, 0.245, 0.19), (-0.415, 0.357, 0.222)
    dL = (Vector(L1) - Vector(L0)).normalized()
    tube('lpipe', [E(-0.1, -0.2, 0.04), E(-0.15, -0.198, 0.078), E(-0.2, -0.192, 0.13), tuple(Vector(L0) - dL * 0.075), tuple(Vector(L0) - dL * 0.05)], [0.032, 0.03, 0.027, 0.025, 0.025], X_tig, 'body', seg=16, smooth=6)
    low_ex = silencer('lsil', L0, L1, 0.032, 0.037, 0.025)
    rod('lsil_stay', tuple(Vector(L0) + dL * 0.06 + Vector((0, 0.028, -0.012))), P(-0.2, 0.33, 0.178), 0.005, X_alu, 'body', seg=8)       # to the rearset plate
    EXH[:] = [o for o in scene.objects if o not in EXH0]
    res['exits'] = [up_ex, low_ex]
    movers()
    # the panels are single skins: a thickness inwards makes their edges read as moulded parts and keeps them visible from inside (backfaces are
    # culled); the wings and the fender already have two skins
    fair = shellpart('fairing', C('fairing'), solid=0.003)
    belly = shellpart('belly', C('belly'), solid=0.003)
    nose = shellpart('nose', C('nose'), solid=0.003, hands=True)
    wings = [shellpart(k, C('wing'), solid=0.002) for k in ('wingL', 'wingR')]
    screen = shellpart('screen', S_screen, solid=0.003, hands=True)
    tank = shellpart('tank', C('tank'), solid=0.003)
    tail = shellpart('tail', C('tail'), solid=0.003)
    seat = shellpart('seat', M_seat, solid=0.003)
    res['room'] = dict(ROOM)

    if LIVERY == 'gp':
        # ---- the livery, painted on in regions drawn in the side view (game metres; the same both sides): a green sweep over the nose round the screen
        # that runs back along the upper flank, a thin green stripe under it, white flanks with black and grey diagonal blocks across the lower flank
        # and the belly pan, a green tank with a white middle panel on each side, a green tail, white wings with green end plates, a black seat
        def band(a, b, w):            # a parallelogram along a -> b in the side view, w high
            return [a, b, (b[0], b[1] + w), (a[0], a[1] + w)]
        sweep = region(fair, 'f_sweep', 'side', [(0.80, 0.95), (0.80, 0.645), (0.60, 0.645), (0.40, 0.652), (0.20, 0.664), (0.03, 0.676), (0.03, 0.712), (0.20, 0.730),
                                                 (0.40, 0.758), (0.52, 0.785), (0.58, 0.95)], G_green, 'body')
        region(fair, 'f_stripe', 'side', band((0.05, 0.645), (0.62, 0.618), 0.014), G_green, 'body')
        region(nose, 'n_pin', 'side', band((0.84, 0.772), (0.46, 0.862), 0.011), G_white, 'body')                 # a white pinstripe along the nose under the screen
        region(fair, 'f_diag', 'side', [(0.01, 0.625), (0.115, 0.625), (0.30, 0.375), (0.195, 0.375)], G_black, 'body')
        region(fair, 'f_lowgrey', 'side', [(0.195, 0.375), (0.30, 0.375), (0.44, 0.165), (0.44, 0.0), (0.06, 0.0), (0.06, 0.20)], G_grey, 'body')
        region(fair, 'f_lowblack', 'side', [(0.30, 0.375), (0.62, 0.375), (0.62, 0.0), (0.44, 0.0), (0.44, 0.165)], G_black, 'body')
        region(belly, 'b_diag', 'side', [(-0.33, 0.52), (-0.225, 0.52), (-0.06, 0.20), (-0.165, 0.20)], G_black, 'body')
        region(belly, 'b_keel', 'side', [(-0.6, 0.0), (-0.6, 0.20), (0.6, 0.20), (0.6, 0.0)], G_black, 'body')
        region(tail, 't_under', 'side', [(-0.05, 0.0), (-0.05, 0.785), (-0.35, 0.80), (-0.64, 0.805), (-0.64, 0.0)], G_black, 'body')      # black under the seat, as on the photo
        region(tank, 't_mid', 'side', [(-0.15, 0.755), (0.13, 0.775), (0.17, 0.875), (-0.12, 0.895)], G_white, 'body', pred=lambda c, n: abs(n[2]) > 0.45)
        for w in wings:               # the box wings' end plates: everything further out than 3 cm inside the wing's outermost point, cut along a straight line
            z0 = max(abs(v.co.y) for v in w.data.vertices) - 0.03; sg = 1 if w.name.endswith('R') else -1
            region(w, w.name[len(OBJPRE):] + '_edge', 'front', [(sg * z0, -1), (sg * 2, -1), (sg * 2, 2), (sg * z0, 2)][::sg], G_green, 'body')
        # ---- lettering (our own): the name where the photo has the make's, APEX where it has the engine's
        for sd in (-1, 1):
            label('ad_name%d' % sd, 'TEMPESTA', sweep, (0.33, 0.694), 0.03, sd, G_white, 'body', tilt=0.08 * sd)
            label('ad_apex%d' % sd, 'APEX', belly, (0.02, 0.30), 0.05, sd, G_black, 'body', tilt=0.0)

# ================================================================== previews: the sport script's camera, and a board against the livery photo
if SHOTS:
    i0 = SPORT.index('if SHOTS:'); i1 = SPORT.index('# ------------------------------------------------------------------ what the game')
    exec(compile(SPORT[i0:i1], 'blender_sport.py:shots', 'exec'), globals())

res['objects'] = len(scene.objects); res['tris'] = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects if o.type == 'MESH')
result = {k: res[k] for k in ('variant', 'stages', 'objects', 'tris') if k in res}
