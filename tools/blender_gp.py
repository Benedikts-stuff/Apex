"""APEX TEMPESTA GP - a modern MotoGP prototype with wings: the bodywork shells of a CC BY 4.0 model on the game's own STRADA V4 chassis
(docs/superpowers/specs/2026-12-01-gp-bike-design.md; livery reference blender/ref/gp/livery.png). No make's badges or lettering are copied.

It stands on the Strada's chassis: tools/blender_sport.py builds frame, swingarm, linkage, shock, fork, wheels, brakes ('chassis'), the V4 with its
exhaust, cooling and final drive ('engine') and the clip-ons, dash and rearsets ('controls') into a scene of this bike's own; then this script builds:

  'body'      the model's shells (blender/gp_shells.glb, cut once by tools/gp_shells.py): fairing, the box wings and side fins, nose with its
              screen, tank cover, tail with the seat, belly pan and front fender, set on the Strada's axles; a carbon hugger as on the Strada

Set before exec'ing:  ROOT (the checkout, ending in '/'), STAGES (['body']), SHOTS (preview views, see tools/blender_sport.py),
EXPORT (bake and export the game's assemblies to blender/bike_gp_<asm>.glb), LIVERY ('mono': every shell in one colour, to judge the
silhouette; 'gp': the white and green livery, Task 3). Runs the same through the Blender MCP and headless (Blender -b)."""
import bpy, bmesh, math, json
from mathutils import Vector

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

# ------------------------------------------------------------------ colours
M_seat = mat('M_gpseat', '17181b'); M_carbon = mat('M_gpcarbon', '1b1c1f'); S_screen = mat('S_gpscreen', 'dfe7ee'); S_screen.diffuse_color = (*lin('dfe7ee'), 0.16)
if LIVERY == 'mono':          # the silhouette: every painted shell in one colour
    G_mono = mat('G_gpmono', '9ea4ad'); C = lambda role: G_mono
else:
    raise ValueError("LIVERY 'gp' comes with Task 3")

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
    def shellpart(part, m, solid=0.0, smooth=50, asm='body', core=LINE):
        o = IMP[part]; o.data.transform(o.matrix_world); o.matrix_world.identity()
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.faces.ensure_lookup_table(); bm.faces.index_update()
        outward(bm, core); bm.to_mesh(o.data); bm.free()
        if solid: through(o, 'SOLIDIFY', thickness=solid, offset=-1.0)          # inwards: the outer surface stays where the model has it
        bm = bmesh.new(); bm.from_mesh(o.data); bpy.data.objects.remove(o)
        return obj_from_bm(bm, part, m, asm, smooth)
    # the panels are single skins: a thickness inwards makes their edges read as moulded parts and keeps them visible from inside (backfaces are
    # culled); the wings and the fender already have two skins
    fair = shellpart('fairing', C('fairing'), solid=0.003)
    belly = shellpart('belly', C('belly'), solid=0.003)
    nose = shellpart('nose', C('nose'), solid=0.003)
    wings = [shellpart(k, C('wing'), solid=0.002) for k in ('wingL', 'wingR')]
    shellpart('screen', S_screen, solid=0.003)
    tank = shellpart('tank', C('tank'), solid=0.003)
    tail = shellpart('tail', C('tail'), solid=0.003)
    shellpart('seat', M_seat, solid=0.003)
    fender = shellpart('fender', C('fender'), solid=0.002, asm='fork', core=lambda c: Vector((F[0], 0.0, F[1])))    # on the fork's sliders: it moves with the wheel
    # ---- rear hugger: carbon, short, on the swingarm, over the front of the tyre (the Strada's)
    HR = lambda t: RR + 0.014 - 0.05 * t * t
    hug = [[pol(A, HR(t), a, t * (WR + 0.012)) for t in (-1.0, -0.7, -0.35, 0.0, 0.35, 0.7, 1.0)] for a in [math.radians(30 + k * 5.5) for k in range(7)]]
    shell('hugger', hug, 0.003, M_carbon, 'swing', subsurf=2, closed=False)
    for s in (-1, 1): rod('huggerstay%d' % s, pol(A, RR + 0.0, math.radians(40), s * (WR + 0.012)), (A[0] + 0.3, 0.405, s * (WR + 0.04)), 0.005, M_carbon, 'swing', seg=6)

# ================================================================== previews: the sport script's camera, and a board against the livery photo
if SHOTS:
    i0 = SPORT.index('if SHOTS:'); i1 = SPORT.index('# ------------------------------------------------------------------ what the game')
    exec(compile(SPORT[i0:i1], 'blender_sport.py:shots', 'exec'), globals())

res['objects'] = len(scene.objects); res['tris'] = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects if o.type == 'MESH')
result = {k: res[k] for k in ('variant', 'stages', 'objects', 'tris') if k in res}
