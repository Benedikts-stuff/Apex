"""Cut the TEMPESTA GP's bodywork shells out of the downloaded model, once: blender/gp_shells.glb.

The model is "Ducati Lenovo Team - MotoGP26" by Kenny Vertex (Sketchfab, CC BY 4.0,
https://sketchfab.com/3d-models/ducati-lenovo-team-motogp26-497ac78767344110a0046a3ab4a5d058). Only the shapes of its panels are used:
no texture, material, decal or lettering of it goes into the game. Run it in the background, never in a working Blender session:

  Blender -b --disable-autoexec --factory-startup --python tools/gp_shells.py -- "<unpacked>/Ducati Lenovo Team.blend" [out.glb]

The model is 11 mesh objects, one per material (Part1 ... Part10, Part8_1), each a heap of loose islands; it lies along its Y axis, the front
at -Y, about 2.28 m long. What the objects are:
  Part1    the painted bodywork (1244 islands), and with it the swingarm's covers, the brake ducts, the radiator's louvres and the tail's gadgets
  Part2    the screen                      Part3   the cockpit (bars, levers, dash) and the inside of the top cowl
  Part4    the mechanics (frame, engine, exhaust, fork, linkage, chain) and the seat pads      Part5/6/7  chain, discs, a dash plate
  Part8    the front tyre, Part8_1 the rear tyre        Part9   the rims (in halves) and hubs        Part10  the rear paddock stand
The islands of an object are numbered by the order of their first vertex (stable for this file); the groups below are read off labelled renders.

Cut list (game space after the fit below: x forward from mid-wheelbase, y up, z to the right):
  nose     Part1: the top cowl round the screen (217), the nose's floor and intake rim (135, 781, 1202, 1240), its side edges (1162, 1163), the
           small lens on top (1161)
  screen   Part2
  liner    Part3: the inside of the top cowl (909), closing the cockpit round the screen's base: a dark liner
  wingL/R  Part1: the box wings either side of the nose (222/1164 left, 224/1165 right: both skins) with the planes inside them, and the
           curved side fins on the flanks behind the front wheel (1185/193 right, 1187/1186 left) with their inner plates (901-904)
  fairing  Part1: the side panels from the nose back to the tank (871, 1118), the upper flanks under the tank with their vents (75, 181,
           230, 1042, 783, 1179, 186, 874), the lower scoops ahead of the belly (1181, 1183, 231, 1122) and the small trims on them
  belly    Part1: the belly pan's two halves, the lower flanks (189, 228), and the small pieces under it
  tank     Part1: the tank cover (785, 939, 1146, ...), its side strips and the flaps ahead of the knees
  tail     Part1: the seat unit with its top and sides (927, 751, 110, 919, 922, 197, 924, ...), the side panels under the seat (214, 215, 962,
           1079, 138) and the cover over the exhaust on the right (232, 960, 1193, 1194), the scoops on the tail's flanks (870, 1066, 176,
           786, 178, 784, 1116, 1140)
  seat     Part4: the seat pad (229) and the pad against the tail's hump (658, 659, 1435)
  fender   Part1: the front fender's two skins (1170, 1171) and its small pieces
Left out:  the paddock stand (Part10), tyres and rims (Part8, Part8_1, Part9: the game keeps the Strada's wheels), the cockpit and the
           mechanics (Part3 but the cowl's inside, Part4 but the seat, Part5-7), the swingarm's covers and the chain guard (Part1 islands low behind the pivot),
           the front brake ducts and the scoops under the front wheel, the radiator's louvres (they are the radiator, the Strada has its own),
           the inner liner of the belly pan (72: the Strada's engine fills it), the duct walls round the fork and the steering head (64,
           171, 170, 172, 862, 1034, 705, 890, 880, 892: where the Strada's fork and top yoke turn), small boxes on the flanks (81, 873, 895,
           1044), stays and strips (689, 690, 82, 872), the louvres in the flank vents and other single flat plates (693-718, ...), the camera plates, antenna and fins on top of the tail, and every island under
           4 cm^2 (fasteners, inserts). The model's exhaust is not cut: its pipes run into its engine; the game keeps the Strada's.

Fit: the model is turned to the game's axes (forward +X, up +Z), then moved, turned and scaled in the side view so that its axles (the
middles of its tyres) land on the Strada chassis's axles, F = (0.725, 0.300) and A = (-0.725, 0.325): the wheelbase becomes 1.45 m
(the model's is 1.464 m), and the tyres stand on the ground to within the difference of the tyre sizes (front 0.289 against 0.300 m).
Every material, texture, UV map and custom normal is dropped; the meshes are written as meshes named gp_<part> without materials."""
import bpy, bmesh, sys, json, math
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = args[0] if args else None
OUTP = args[1] if len(args) > 1 else __file__.rsplit('/tools/', 1)[0] + '/blender/gp_shells.glb'
FA = (0.725, 0.300); RA = (-0.725, 0.325)               # the Strada's axles (tools/blender_sport.py: F, A) in the side view (x, y)
MIN_AREA = 0.0004                                        # islands smaller than this (m^2) are fasteners and inserts

# ------------------------------------------------------------------ islands picked by eye (Part1 unless named), see the docstring
BELLY = {189, 228}
LINER = {909}                                                          # Part3: the inside of the top cowl (one island, 0.18 m^2)
FAIRING = {871, 1118, 1181, 1183, 231, 1122}                         # the side panels and the lower scoops: they reach outside the flanks' box
DROP = {72, 64, 171, 170, 172, 862, 1034, 705, 890, 880, 892, 81, 873, 895, 1044, 689, 690, 82, 872}

def classify(obj, k, lo, hi, area, nv):
    """which shell an island goes to (None: left out). lo, hi: its box in game space after the fit; nv: its number of vertices"""
    if obj == 'Part2': return 'screen'
    if obj == 'Part3': return 'liner' if k in LINER else None                    # the top cowl's inside: a dark liner round the cockpit
    if obj == 'Part4':
        c = (lo.x + hi.x) / 2
        return 'seat' if -0.6 < c < -0.1 and lo.y > 0.70 and area > MIN_AREA else None
    if obj != 'Part1' or area < MIN_AREA or k in DROP: return None
    if nv <= 4: return None                                                      # single flat plates: the louvres of the flank vents, inserts
    zmax = max(abs(lo.z), abs(hi.z)); zmin = 0.0 if lo.z < 0 < hi.z else min(abs(lo.z), abs(hi.z)); cz = (lo.z + hi.z) / 2; cx = (lo.x + hi.x) / 2
    if k in BELLY: return 'belly'
    if k in FAIRING: return 'fairing'
    if hi.x < -0.55 and lo.y > 0.95 and area < 0.02: return None                # camera plates, antenna, fins on top of the tail
    if hi.x < -0.05 and hi.y < 0.53: return None                                 # swingarm covers, chain guard
    if lo.x > 0.38 and hi.x < 0.42 and hi.y < 0.42: return None                  # radiator louvres
    if lo.x > 0.5 and hi.y < 0.46: return None                                   # brake ducts, scoops under the front wheel
    if lo.x > 0.5 and hi.y < 0.65 and zmax < 0.13: return 'fender'
    if (lo.x > 0.6 and lo.y > 0.68 and hi.y < 0.85 and zmax > 0.19) or (lo.x > 0.3 and hi.x < 0.6 and lo.y > 0.46 and hi.y < 0.69 and zmin > 0.14):
        return 'wingR' if cz > 0 else 'wingL'
    if lo.x > 0.44 and lo.y > 0.66: return 'nose'
    if lo.x > -0.25 and hi.x < 0.37 and lo.y > 0.68 and zmax < 0.18: return 'tank'
    if cx < -0.05 and hi.y > 0.53: return 'tail'
    if hi.y < 0.30 and lo.x > -0.1: return 'belly'
    if lo.x > -0.25 and hi.x < 0.62 and lo.y > 0.18 and hi.y < 0.98: return 'fairing'       # the flanks between the front wheel and the tank
    return 'fairing?'                                                            # caught by no rule: still the fairing, but reported (UNCAUGHT)

def main():
    bpy.ops.wm.open_mainfile(filepath=SRC, load_ui=False, use_scripts=False)       # never its scripts, whatever the flags
    print('objects:', sorted((o.name, o.type) for o in bpy.data.objects))
    R = Matrix(((0, -1, 0, 0), (1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))        # model (front -Y, right -X) -> game axes in Blender (front +X, right -Y)
    def centre(name):
        o = bpy.data.objects[name]; vs = [R @ o.matrix_world @ v.co for v in o.data.vertices]
        return Vector([(min(v[i] for v in vs) + max(v[i] for v in vs)) / 2 for i in range(3)])
    f, a = centre('Part8'), centre('Part8_1')                                     # the tyres' middles: the axles
    k = complex(FA[0] - RA[0], FA[1] - RA[1]) / complex(f.x - a.x, f.z - a.z); s = abs(k); th = math.atan2(k.imag, k.real)
    # side-view similarity: p -> (p - a) * k + RA in (X, Z); Y scaled with it
    T = Matrix.Translation((RA[0], 0, RA[1])) @ Matrix.Rotation(-th, 4, 'Y') @ Matrix.Scale(s, 4) @ Matrix.Translation(-a)
    M = T @ R
    fit = dict(scale=round(s, 5), pitch_deg=round(math.degrees(th), 3), model_wb=round((f - a).length, 4))
    print('fit', fit)
    groups, cut, uncaught = {}, {}, []
    for o in [o for o in bpy.data.objects if o.type == 'MESH']:
        bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(M @ o.matrix_world); bm.verts.ensure_lookup_table(); lab = {}; n = 0
        for v in bm.verts:
            if v.index in lab: continue
            st = [v]; lab[v.index] = n; mem = [v]
            while st:
                x = st.pop()
                for e in x.link_edges:
                    y = e.other_vert(x)
                    if y.index not in lab: lab[y.index] = n; st.append(y); mem.append(y)
            fs = sorted({fc for m in mem for fc in m.link_faces}, key=lambda fc: fc.index)      # in the file's order: a set's order changes run to run
            # game space: x = X, y = Z, z = -Y
            G = [Vector((m.co.x, m.co.z, -m.co.y)) for m in mem]
            lo = Vector([min(g[i] for g in G) for i in range(3)]); hi = Vector([max(g[i] for g in G) for i in range(3)])
            grp = classify(o.name, n, lo, hi, sum(fc.calc_area() for fc in fs), len(mem))
            if grp == 'fairing?': uncaught.append('%s:%d' % (o.name, n)); grp = 'fairing'
            if grp:
                groups.setdefault(grp, []).append([[v.co.copy() for v in fc.verts] for fc in fs]); cut.setdefault(grp, []).append('%s:%d' % (o.name, n))
            n += 1
        bm.free()
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    for m in list(bpy.data.materials): bpy.data.materials.remove(m)
    for im in list(bpy.data.images): bpy.data.images.remove(im)
    sc = bpy.context.scene; made = []; dup = {}
    for grp, isl in sorted(groups.items()):
        bm = bmesh.new()
        for faces in isl:
            for fc in faces:
                try: bm.faces.new([bm.verts.new(c) for c in fc])
                except ValueError: dup[grp] = dup.get(grp, 0) + 1                    # a face that already exists over the same vertices: skipped, counted
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        me = bpy.data.meshes.new('gp_' + grp); bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new('gp_' + grp, me); sc.collection.objects.link(ob); made.append(ob)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in made: ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUTP, use_selection=True, export_format='GLB', export_materials='NONE', export_texcoords=False, export_normals=False, export_apply=False)
    tris = {ob.name: sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in made}
    print('CUT ' + json.dumps(dict(fit=fit, tris=tris, islands=cut)))
    print('UNCAUGHT %d %s' % (len(uncaught), ' '.join(uncaught)))               # Part1 islands that only the fall-through put in the fairing
    print('DUPLICATES %s' % json.dumps(dup))

if SRC: main()
