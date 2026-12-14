"""APEX garage: the room behind the menu (menu redesign, Task 8), built in Blender. Run it through the Blender MCP
(execute_blender_code) with ROOT = '<checkout>/' in the globals; a preview build with three renders takes well under a minute.

Game coordinates: x forward (the bike faces +x), y up, z right; Blender X = x, Y = -z, Z = y (as tools/blender_rider.py), so the
glTF export (+Y up) lands in the game's axes unchanged.
The bike stands at the `stand` anchor (the floor point under its middle, the origin); the menu camera orbits the `cam` anchor
(0.3, 0.8, 0) at R = 8.2 m, pitch 0.10 - 0.45 rad, all the way round (js/garage.js). So nothing but flat floor paint stands inside
CLEAR (9.1 m) round the stand: the props line the walls of a 20 x 20 m workshop hall, the camera never meets one, and every orbit
angle looks across the floor at a wall that has something on it.
The look: a dark hall (walls #23252a-ish, floor #2c2d30), two warm lamps over the stand so the bike is the brightest thing in the
picture, a dim cool light from the ceiling, faint wall lamps; amber (the UI accent, muted) only on the floor bay and a wall stripe.
Props are low-poly flat-shaded boxes and lathes in flat materials.

  ROOT     the checkout to write into (default: the main checkout); pass the worktree
  SHOTS    views to render (names from VIEWS, or (name, yaw, pitch) tuples): SHOT_DIR + SHOT_PREFIX + name + '.png'
  RES      render size (default 1280 x 720, the menu's design size); SAMPLES (Cycles samples, default 64)
  UIMOCK   True: also write <shot>-ui.png with the menu's side panels and START drawn over the picture (darkened bands)
  DUMMY    a stand-in bike with rider (boxes, ~2.1 m long, ~1.3 m tall) at the stand for the renders; never exported
  EXPORT   True: export the 'garage_export' collection (room, props, wall lamps, the two anchors) to blender/garage.glb and the
           anchors to blender/renders/garage_export.json (for tools/pack_garage.py, Task 8 step 2). Lights are not exported: the
           game lights the room itself (js/garage.js); the 'garage_lights' collection is the reference for that.

Collections: garage_export (exported) · garage_lights (render reference) · garage_preview (dummy bike, render camera)."""
import bpy, bmesh, math, json, os, time
from mathutils import Vector, Matrix

ROOT = globals().get('ROOT', '/Users/benedikt/Desktop/Apex/'); OUT = ROOT + 'blender/'
SHOTS = globals().get('SHOTS', ['front', 'side', 'rear'])
SHOT_DIR = globals().get('SHOT_DIR', ROOT + '.superpowers/sdd/2026-12-01-menue-garage-fahren/shots/'); SHOT_PREFIX = globals().get('SHOT_PREFIX', 'task-8-garage-')
RES = globals().get('RES', (1280, 720)); SAMPLES = globals().get('SAMPLES', 64); UIMOCK = globals().get('UIMOCK', False)
DUMMY = globals().get('DUMMY', True); EXPORT = globals().get('EXPORT', False)
SCENE = 'Garage'
T0 = time.time()

S, HC = 10.0, 5.6                    # half the hall's width (it is square), ceiling height
CAM, R0, FOV = (0.3, 0.8, 0.0), 8.2, 27.0       # the orbit centre, radius and the game camera's vertical field of view (js/garage.js, js/game.js)
CLEAR = 9.1                          # nothing but floor paint inside this radius round the stand (the camera's circle + its near plane)
VIEWS = {'front': (0.62, 0.22), 'side': (math.pi / 2, 0.22), 'rear': (math.pi + 0.62, 0.22)}      # yaw, pitch as in AX.Garage.camPose

# ------------------------------------------------------------------ a fresh scene, the old garage gone
for sc in [s for s in bpy.data.scenes if s.name == SCENE]:
    for o in list(sc.objects): bpy.data.objects.remove(o)
    bpy.data.scenes.remove(sc)
for c in [c for c in bpy.data.collections if c.name.startswith('garage_')]: bpy.data.collections.remove(c)
for me in [m for m in bpy.data.meshes if m.users == 0 and m.name.startswith(('gar_', 'dum_'))]: bpy.data.meshes.remove(me)
for o in [o for o in bpy.data.objects if o.name in ('stand', 'cam') and not o.users_scene]: bpy.data.objects.remove(o)
scene = bpy.data.scenes.new(SCENE)
try: bpy.context.window.scene = scene
except Exception: pass
COL = {}
for k in ('export', 'lights', 'preview'):
    COL[k] = bpy.data.collections.new('garage_' + k); scene.collection.children.link(COL[k])

def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

# ------------------------------------------------------------------ materials: flat colours (G_ = exported, D_ = the dummy bike)
PAL = {
    'floor':   ('2c2d30', 0.55, 0.0),      # sealed concrete, a little sheen under the lamps
    'mat':     ('17181a', 0.92, 0.0),      # the rubber mat under the bike
    'line':    ('7a5c2b', 0.7, 0.0),       # floor paint, the UI amber (#e9a23b) muted
    'wall':    ('2f3239', 0.9, 0.0),
    'wallLow': ('1c1e22', 0.9, 0.0),       # the dado below 1.2 m, the skirting
    'steel':   ('3a3d43', 0.5, 0.6),       # columns, frames, racks, legs
    'door':    ('40444b', 0.55, 0.4),      # roller doors, lockers
    'rubber':  ('151517', 0.85, 0.0),      # tyres, hoses
    'red':     ('8a261d', 0.45, 0.1),      # tool chest, cans (the game's paddock-stand red, darker)
    'amber':   ('a8782c', 0.5, 0.1),       # the wall stripe, a can, the door's bottom rail
    'wood':    ('5e4128', 0.7, 0.0),       # bench tops
    'card':    ('6a563d', 0.9, 0.0),       # boxes on the shelves
    'grey':    ('42454b', 0.7, 0.2),       # pegboard, drums, misc
    'chrome':  ('9aa0a8', 0.3, 1.0),       # tools, handles, rims
    'glass':   ('18202a', 0.08, 0.0),      # the office window
    'ceil':    ('121315', 0.95, 0.0),
    'lamp':    ('ffe2bc', 0.5, 0.0),       # emissive: wall lamps, the lamps over the stand (unlit white in the game)
}
LAMP_EMIT = 8.0
DPAL = {'paint': ('d9d6cf', 0.35, 0.1), 'accent': ('b8231f', 0.4, 0.1), 'dark': ('202124', 0.6, 0.2), 'tyre': ('141416', 0.85, 0.0), 'suit': ('1b1c20', 0.7, 0.0), 'helmet': ('e8e6e0', 0.3, 0.0)}

def make_mat(name, hexc, rough, metal, emit=0.0):
    m = bpy.data.materials.get(name)
    if m: bpy.data.materials.remove(m)
    m = bpy.data.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    p = m.node_tree.nodes.get('Principled BSDF'); rgb = lin(hexc)
    p.inputs['Base Color'].default_value = (*rgb, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    if emit:
        p.inputs['Emission Color'].default_value = (*rgb, 1); p.inputs['Emission Strength'].default_value = emit
    m.diffuse_color = (*rgb, 1); m.roughness = rough; m.metallic = metal
    return m
M = {k: make_mat('G_' + k, *v, emit=LAMP_EMIT if k == 'lamp' else 0.0) for k, v in PAL.items()}
DM = {k: make_mat('D_' + k, *v) for k, v in DPAL.items()}

# ------------------------------------------------------------------ geometry helpers (bmesh, game coordinates)
def G(x, y, z): return Vector((x, -z, y))
def grot(rx=0.0, ry=0.0, rz=0.0):
    """a rotation given about the game's axes (applied x, then y, then z), as a Blender matrix"""
    return Matrix.Rotation(-rz, 4, 'Y') @ Matrix.Rotation(ry, 4, 'Z') @ Matrix.Rotation(rx, 4, 'X')
AX_TO = {'y': Matrix.Identity(4), 'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'z': Matrix.Rotation(math.pi / 2, 4, 'X')}      # local z (the lathe axis) onto a game axis

class Part:
    """one object under construction: faces carry the index of their material in self.mats"""
    def __init__(self, name, mats, col): self.name, self.mats, self.col, self.bm = name, mats, col, bmesh.new()
    def add(self, t, m):
        idx = list(self.mats).index(m)
        for f in t.faces: f.material_index = idx
        me = bpy.data.meshes.new('tmp'); t.to_mesh(me); t.free(); self.bm.from_mesh(me); bpy.data.meshes.remove(me)
    def finish(self, angle=35):
        me = bpy.data.meshes.new(self.name); self.bm.to_mesh(me); self.bm.free()
        for m in self.mats.values(): me.materials.append(m)
        bm = bmesh.new(); bm.from_mesh(me)
        for f in bm.faces: f.smooth = True
        for e in bm.edges:
            if len(e.link_faces) != 2 or e.calc_face_angle(0) > math.radians(angle): e.smooth = False
        bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new(self.name, me); self.col.objects.link(o)
        return o

P = None      # the part being built
def box(c, s, m, rot=(0, 0, 0), bevel=0.0):
    """a box of size s = (along x, y, z) centred on c, turned by rot about the game axes"""
    t = bmesh.new(); bmesh.ops.create_cube(t, size=1.0)
    bmesh.ops.scale(t, vec=(s[0], s[2], s[1]), verts=t.verts)
    if bevel: bmesh.ops.bevel(t, geom=list(t.edges), offset=min(bevel, min(s) / 2.2), segments=1, affect='EDGES', profile=0.5)
    bmesh.ops.transform(t, matrix=Matrix.Translation(G(*c)) @ grot(*rot), verts=t.verts)
    P.add(t, m)

def lathe(prof, c, axis, m, seg=14, closed=False, rot=None):
    """profile [(r, h)] revolved round a game axis through c; closed: a ring (a tyre), else capped at both ends"""
    t = bmesh.new(); rings = []
    for r, h in prof:
        rings.append([t.verts.new((r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), h)) for k in range(seg)])
    n = len(rings)
    for i in range(n if closed else n - 1):
        A, B = rings[i], rings[(i + 1) % n]
        for k in range(seg): t.faces.new([A[k], A[(k + 1) % seg], B[(k + 1) % seg], B[k]])
    if not closed: t.faces.new(list(reversed(rings[0]))); t.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(t, faces=t.faces)
    bmesh.ops.transform(t, matrix=Matrix.Translation(G(*c)) @ (rot or Matrix.Identity(4)) @ AX_TO[axis], verts=t.verts)
    P.add(t, m)

def cyl(c, r, h, axis, m, seg=12, rot=None): lathe([(r, -h / 2), (r, h / 2)], c, axis, m, seg, rot=rot)
def tyre(c, R, w, axis, m, seg=18, rot=None):
    ri = R * 0.66
    lathe([(ri, -w * 0.42), (R - 0.035, -w * 0.5), (R, -w * 0.3), (R, w * 0.3), (R - 0.035, w * 0.5), (ri, w * 0.42)], c, axis, m, seg, closed=True, rot=rot)

# walls: 'B' back (x = -S, behind the bike's tail), 'F' front (x = +S, ahead of its nose), 'L' (z = -S, the bike's left), 'R' (z = +S, its right).
# u runs along the wall (z on B/F, x on L/R), d is the distance of a part's centre from the wall face into the room
WALL = {'B': ('x', -1), 'F': ('x', 1), 'L': ('z', -1), 'R': ('z', 1)}
def wxz(w, u, d):
    a, s = WALL[w]
    return (s * (S - d), u) if a == 'x' else (u, s * (S - d))
def wsize(w, su, sy, sd): return (sd, sy, su) if WALL[w][0] == 'x' else (su, sy, sd)
def wbox(w, u, y, d, su, sy, sd, m, bevel=0.0):
    x, z = wxz(w, u, d); box((x, y, z), wsize(w, su, sy, sd), m, bevel=bevel)
def waxis(w, which): return WALL[w][0] if which == 'n' else ('z' if WALL[w][0] == 'x' else 'x')      # 'n' square to the wall, 'u' along it
def wcyl(w, u, y, d, r, h, which, m, seg=12):
    x, z = wxz(w, u, d); cyl((x, y, z), r, h, 'y' if which == 'y' else waxis(w, which), m, seg)
def wtyre(w, u, y, d, R, wd, which, m, seg=18):
    x, z = wxz(w, u, d); tyre((x, y, z), R, wd, 'y' if which == 'y' else waxis(w, which), m, seg)

# ------------------------------------------------------------------ the hall
P = Part('gar_room', M, COL['export'])
box((0, -0.05, 0), (2 * S + 0.4, 0.1, 2 * S + 0.4), 'floor')
box((0, HC + 0.05, 0), (2 * S + 0.4, 0.1, 2 * S + 0.4), 'ceil')
for w in WALL:
    wbox(w, 0, 0.6, -0.1, 2 * S + 0.4, 1.2, 0.2, 'wallLow')
    wbox(w, 0, (1.2 + HC) / 2, -0.1, 2 * S + 0.4, HC - 1.2, 0.2, 'wall')
    wbox(w, 0, 1.22, 0.015, 2 * S, 0.05, 0.03, 'steel')            # the dado rail
    wbox(w, 0, 2.42, 0.006, 2 * S, 0.14, 0.012, 'amber')           # a painted stripe round the hall
    wbox(w, 0, 0.06, 0.012, 2 * S, 0.12, 0.024, 'wallLow')         # skirting
    for u in (-5.0, 5.0): wbox(w, u, HC / 2, 0.14, 0.34, HC, 0.28, 'steel')      # columns
    for u in (-7.6, 7.6):                                           # wall lamps between the columns, over the props
        wbox(w, u, 3.35, 0.07, 2.2, 0.16, 0.14, 'steel'); wbox(w, u, 3.27, 0.1, 2.0, 0.03, 0.1, 'lamp')
for sx in (-1, 1):
    for sz in (-1, 1): box((sx * (S - 0.16), HC / 2, sz * (S - 0.16)), (0.32, HC, 0.32), 'steel')
for x in (-5.0, 0.0, 5.0): box((x, HC - 0.2, 0), (0.26, 0.4, 2 * S), 'steel')                      # roof beams
# the floor: expansion joints, the amber bay round the stand, the rubber mat under the bike
for k in (-5.0, 5.0):
    box((k, 0.002, 0), (0.025, 0.004, 2 * S), 'wallLow'); box((0, 0.002, k), (2 * S, 0.004, 0.025), 'wallLow')
BX, BZ, LW = 3.7, 2.0, 0.07
for s in (-1, 1):
    box((s * BX / 2, 0.004, 0), (LW, 0.008, BZ + LW), 'line'); box((0, 0.004, s * BZ / 2), (BX - LW, 0.008, LW), 'line')
box((0, 0.006, 0), (2.8, 0.012, 1.05), 'mat')
for (x, z, r) in ((2.9, -1.9, 0.32), (-3.3, 2.4, 0.45), (4.7, 3.3, 0.25), (-5.6, -3.1, 0.38), (1.1, 5.3, 0.3), (-2.4, 0.5, 0.18), (6.2, -4.8, 0.4)):      # oil stains, flat
    cyl((x, 0.0015, z), r, 0.003, 'y', 'mat', 10); cyl((x + r * 0.6, 0.0016, z - r * 0.3), r * 0.55, 0.003, 'y', 'mat', 8)
# two lamps over the stand (their light: L_keyA / L_keyB), hung from the beam above
for (lx, lz) in ((1.4, 1.1), (-1.2, -1.0)):
    cyl((lx, 5.0, lz), 0.32, 0.22, 'y', 'steel', 16); cyl((lx, 4.885, lz), 0.29, 0.01, 'y', 'lamp', 16); box((lx, 5.3, lz), (0.02, 0.5, 0.02), 'steel')
room = P.finish()

# ------------------------------------------------------------------ the props (all along the walls, outside CLEAR)
P = Part('gar_props', M, COL['export'])
def roller_door(w, u0, wd=4.4, h=3.6):
    wbox(w, u0, h / 2, 0.02, wd + 0.1, h, 0.04, 'wallLow')                         # the opening's shadow behind the slats
    n = 14
    for k in range(n): wbox(w, u0, 0.14 + (h - 0.3) * (k + 0.5) / n, 0.06, wd, (h - 0.3) / n - 0.035, 0.05, 'door')
    wbox(w, u0, 0.07, 0.07, wd, 0.12, 0.07, 'amber')                                # bottom rail
    for s in (-1, 1): wbox(w, u0 + s * (wd / 2 + 0.1), h / 2 + 0.15, 0.08, 0.16, h + 0.3, 0.14, 'steel')      # guides
    wbox(w, u0, h + 0.3, 0.2, wd + 0.4, 0.42, 0.42, 'steel')                       # the drum housing
    wbox(w, u0 + wd / 2 - 0.35, 1.0, 0.11, 0.08, 0.14, 0.04, 'chrome')             # handle
def tyre_stack(x, z, n, R=0.31, wd=0.19):
    for k in range(n): tyre((x, wd / 2 + k * wd, z), R, wd, 'y', 'rubber')
def jerrycan(x, z, m, ry=0.0):
    box((x, 0.235, z), (0.34, 0.47, 0.17), m, (0, ry, 0), 0.02); box((x, 0.5, z), (0.18, 0.05, 0.04), m, (0, ry, 0))
def drum(x, z, m='grey'):
    cyl((x, 0.44, z), 0.29, 0.88, 'y', m, 16)
    for y in (0.3, 0.6): cyl((x, y, z), 0.3, 0.035, 'y', m, 16)
def shelf_rack(w, u0, wd=3.0, h=2.4, dp=0.6, boxes=((0, 0.5, 0.35), (1, 0.4, 0.3), (2, 0.55, 0.4), (3, 0.35, 0.25))):
    for s in (-1, 1):
        for e in (0.03, dp - 0.03): wbox(w, u0 + s * (wd / 2 - 0.03), h / 2, e, 0.05, h, 0.05, 'steel')
    for k, y in enumerate((0.12, 0.85, 1.6, 2.35)): wbox(w, u0, y, dp / 2, wd, 0.04, dp, 'steel')
    import random; rnd = random.Random(int(u0 * 10) + len(w))
    for k, y in enumerate((0.14, 0.87, 1.62)):
        uu = u0 - wd / 2 + 0.15
        while uu < u0 + wd / 2 - 0.45:
            bw = rnd.uniform(0.35, 0.65); bh = rnd.uniform(0.22, 0.55); bd = rnd.uniform(0.35, 0.5)
            if uu + bw > u0 + wd / 2 - 0.1: break
            wbox(w, uu + bw / 2, y + 0.02 + bh / 2, dp / 2, bw, bh, bd, 'card' if rnd.random() < 0.7 else 'grey')
            uu += bw + rnd.uniform(0.04, 0.2)
def workbench(w, u0, ln=3.2, dp=0.75):
    wbox(w, u0, 0.9, dp / 2, ln, 0.06, dp, 'wood')
    for s in (-1, 1):
        for e in (0.06, dp - 0.06): wbox(w, u0 + s * (ln / 2 - 0.06), 0.44, e, 0.06, 0.87, 0.06, 'steel')
    wbox(w, u0, 0.18, dp / 2, ln - 0.1, 0.03, dp - 0.1, 'steel')                     # lower shelf
    wbox(w, u0 - ln / 2 + 0.45, 0.5, dp / 2, 0.72, 0.68, dp - 0.08, 'red', 0.01)      # drawer unit
    for k in range(3): wbox(w, u0 - ln / 2 + 0.45, 0.3 + k * 0.2, dp - 0.02, 0.5, 0.025, 0.02, 'chrome')
    wbox(w, u0, 1.95, 0.02, ln, 1.6, 0.03, 'grey')                                    # pegboard
    wbox(w, u0, 2.78, 0.09, ln, 0.06, 0.16, 'steel'); wbox(w, u0, 2.745, 0.12, ln - 0.2, 0.015, 0.06, 'lamp')      # its lamp
    for k in range(7): wbox(w, u0 - 1.3 + k * 0.11, 2.15, 0.045, 0.035, 0.14 + 0.035 * k, 0.015, 'chrome')        # spanners
    for k in range(5): wbox(w, u0 - 0.3 + k * 0.1, 2.25, 0.05, 0.03, 0.22, 0.03, 'red' if k % 2 else 'amber')    # screwdrivers
    wbox(w, u0 + 0.5, 1.7, 0.05, 0.7, 0.04, 0.04, 'chrome'); wbox(w, u0 + 0.45, 1.75, 0.05, 0.12, 0.12, 0.05, 'grey')    # a hammer and a level
    wtyre(w, u0 + 1.15, 2.05, 0.07, 0.24, 0.07, 'n', 'rubber', 14)                     # a coiled hose
    wbox(w, u0 + 0.9, 1.0, 0.25, 0.3, 0.14, 0.18, 'steel')                             # a vice
    wbox(w, u0 - 0.6, 1.05, 0.35, 0.42, 0.24, 0.3, 'red', 0.01)                        # a toolbox
    wcyl(w, u0 + 0.2, 1.03, 0.4, 0.06, 0.2, 'y', 'amber')                              # a can of oil
def roll_cab(w, u0):
    wbox(w, u0, 0.55, 0.33, 1.5, 0.9, 0.6, 'red', 0.015)
    for k in range(6): wbox(w, u0, 0.25 + k * 0.11 + (0.1 if k > 3 else 0), 0.64, 1.3, 0.02, 0.02, 'chrome')
    wbox(w, u0 - 0.2, 1.24, 0.3, 1.0, 0.48, 0.5, 'red', 0.015)
    for k in range(3): wbox(w, u0 - 0.2, 1.08 + k * 0.13, 0.56, 0.8, 0.02, 0.02, 'chrome')
    for s in (-1, 1):
        for e in (0.1, 0.56): wcyl(w, u0 + s * 0.65, 0.05, e, 0.05, 0.04, 'n', 'rubber', 10)
    wbox(w, u0 + 0.55, 1.05, 0.3, 0.3, 0.12, 0.4, 'grey')                              # a parts tray on top
def wall_wheel(w, u, y):
    wtyre(w, u, y, 0.16, 0.31, 0.17, 'n', 'rubber'); wcyl(w, u, y, 0.16, 0.215, 0.12, 'n', 'grey', 16); wcyl(w, u, y, 0.16, 0.06, 0.16, 'n', 'chrome', 8); wbox(w, u, y + 0.33, 0.06, 0.05, 0.08, 0.12, 'steel')
def lockers(w, u0, n=4):
    for k in range(n):
        uu = u0 + (k - (n - 1) / 2) * 0.62
        wbox(w, uu, 0.98, 0.25, 0.6, 1.9, 0.5, 'door'); wbox(w, uu + 0.2, 1.05, 0.505, 0.03, 0.18, 0.02, 'chrome')
        for v in range(3): wbox(w, uu, 1.62 + v * 0.06, 0.505, 0.36, 0.025, 0.01, 'wallLow')
def tyre_rack(w, u0, wd=3.0):
    for s in (-1, 1): wbox(w, u0 + s * wd / 2, 1.0, 0.35, 0.05, 2.0, 0.6, 'steel')
    for y in (0.35, 1.25): wbox(w, u0, y, 0.35, wd, 0.04, 0.6, 'steel')
    for k in range(6):
        for y in (0.35, 1.25): wtyre(w, u0 - wd / 2 + 0.3 + k * (wd - 0.6) / 5, y + 0.33, 0.35, 0.31, 0.19, 'u', 'rubber', 16)
def compressor(w, u0):
    wcyl(w, u0, 0.42, 0.35, 0.22, 0.9, 'u', 'red', 14); wbox(w, u0, 0.75, 0.35, 0.5, 0.25, 0.3, 'grey')
    for s in (-1, 1): wcyl(w, u0 + s * 0.3, 0.1, 0.35, 0.1, 0.06, 'n', 'rubber', 10)
    wtyre(w, u0 + 1.0, 1.6, 0.08, 0.28, 0.08, 'n', 'rubber', 14); wbox(w, u0 + 1.0, 1.6, 0.04, 0.12, 0.12, 0.08, 'steel')      # the hose reel
def office(w, u0, wd=4.0):
    wbox(w, u0 - 0.6, 1.75, 0.03, wd - 1.3, 1.5, 0.04, 'glass')                        # the window
    for v in (0.98, 2.52): wbox(w, u0 - 0.6, v, 0.06, wd - 1.1, 0.08, 0.1, 'steel')
    for uu in (u0 - 0.6 - (wd - 1.3) / 2, u0 - 0.6, u0 - 0.6 + (wd - 1.3) / 2): wbox(w, uu, 1.75, 0.06, 0.08, 1.62, 0.1, 'steel')
    wbox(w, u0 + wd / 2 - 0.45, 1.05, 0.03, 0.95, 2.1, 0.05, 'door'); wbox(w, u0 + wd / 2 - 0.45, 2.14, 0.06, 1.05, 0.08, 0.1, 'steel')
    wbox(w, u0 + wd / 2 - 0.82, 1.05, 0.08, 0.04, 0.16, 0.05, 'chrome')

# B (behind the tail; the start view's left half): tyres in the corner, workbench and tool wall, a roller door, a shelf rack
tyre_stack(-9.45, -9.45, 6); tyre_stack(-8.8, -9.5, 4); tyre_stack(-9.5, -8.8, 3)
workbench('B', -6.85)
roller_door('B', 0.0)
shelf_rack('B', 7.0)
# L (the bike's left; the start view's right half): cans and a drum, the roll cab, wheels on the wall, the compressor
for k, (m, ry) in enumerate((('red', 0.0), ('red', 0.1), ('amber', -0.08))): jerrycan(-7.9 + k * 0.42, -9.75, m, ry)
drum(-6.6, -9.6, 'grey'); drum(-6.0, -9.62, 'red')
roll_cab('L', -2.4)
wall_wheel('L', 1.4, 2.0); wall_wheel('L', 2.4, 2.0); wall_wheel('L', 1.9, 1.05)
compressor('L', 6.6)
tyre_stack(9.45, -9.45, 4)
# F (ahead of the nose): the tyre rack, the main roller door, lockers
tyre_rack('F', -7.0)
roller_door('F', 0.0, 4.8, 3.8)
lockers('F', 7.0)
# R (the bike's right; behind the start camera): the office, a parts bench with boxes, a second shelf rack, drums in the corner
office('R', -6.6)
wbox('R', -1.0, 0.45, 0.4, 2.6, 0.9, 0.7, 'grey'); wbox('R', -1.0, 0.92, 0.4, 2.7, 0.05, 0.75, 'wood')
for k, (bw, bh) in enumerate(((0.5, 0.3), (0.4, 0.45), (0.6, 0.25))): wbox('R', -1.9 + k * 0.75, 0.95 + bh / 2, 0.4, bw, bh, 0.45, 'card')
wbox('R', -1.0, 1.9, 0.18, 2.6, 0.04, 0.36, 'steel')                                      # a wall shelf
for k in range(5): wcyl('R', -2.0 + k * 0.45, 2.05, 0.18, 0.07, 0.26, 'y', 'amber' if k % 2 else 'red', 10)      # cans of oil
shelf_rack('R', 4.0)
drum(9.4, 9.4, 'red'); drum(8.75, 9.5, 'grey'); jerrycan(9.55, 8.6, 'amber', 1.57)
props = P.finish()

# ------------------------------------------------------------------ anchors (empties; the game reads them by name)
def empty(name, p):
    o = bpy.data.objects.new(name, None); o.empty_display_type = 'PLAIN_AXES'; o.empty_display_size = 0.4; o.location = G(*p); COL['export'].objects.link(o); return o
a_stand = empty('stand', (0.0, 0.0, 0.0)); a_cam = empty('cam', CAM)

# ------------------------------------------------------------------ the check: nothing stands inside CLEAR but floor paint and the lamps overhead
def intrusions(o, ymax=0.02, ymin_skip=4.5):
    bad = 0; mw = o.matrix_world
    for v in o.data.vertices:
        p = mw @ v.co; x, y, z = p.x, p.z, -p.y
        if ymax < y < ymin_skip and math.hypot(x, z) < CLEAR: bad += 1
    return bad
clear_check = {o.name: intrusions(o) for o in (room, props)}

# ------------------------------------------------------------------ lights (the reference for the game's lights; not exported)
def light(name, kind, p, energy, rgb, target=None, **kw):
    ld = bpy.data.lights.get(name)
    if ld: bpy.data.lights.remove(ld)
    ld = bpy.data.lights.new(name, kind); ld.energy = energy; ld.color = rgb
    for k, v in kw.items(): setattr(ld, k, v)
    o = bpy.data.objects.new(name, ld); o.location = G(*p); COL['lights'].objects.link(o)
    if target is not None: o.rotation_euler = (G(*target) - o.location).to_track_quat('-Z', 'Y').to_euler()
    return o
WARM, COOL = (1.0, 0.8, 0.6), (0.78, 0.85, 1.0)
light('L_keyA', 'SPOT', (1.4, 4.85, 1.1), 2600, WARM, (0.0, 0.5, 0.0), spot_size=math.radians(62), spot_blend=0.55, shadow_soft_size=0.25)
light('L_keyB', 'SPOT', (-1.2, 4.85, -1.0), 1500, WARM, (0.0, 0.5, 0.0), spot_size=math.radians(62), spot_blend=0.55, shadow_soft_size=0.25)
light('L_room', 'AREA', (0.0, 5.35, 0.0), 1700, COOL, (0.0, 0.0, 0.0), shape='SQUARE', size=15.0)
scene.world = bpy.data.worlds.get('garW') or bpy.data.worlds.new('garW')
try:
    scene.world.use_nodes = True
except Exception: pass
bg = scene.world.node_tree.nodes.get('Background')
if bg: bg.inputs['Color'].default_value = (0.012, 0.013, 0.016, 1); bg.inputs['Strength'].default_value = 1.0
scene.world.color = (0.012, 0.013, 0.016)

# ------------------------------------------------------------------ the stand-in bike (renders only)
if DUMMY:
    P = Part('dum_bike', DM, COL['preview'])
    for x, y in ((-0.7, 0.34), (0.72, 0.31)):
        tyre((x, y, 0), 0.31, 0.17, 'z', 'tyre'); cyl((x, y, 0), 0.21, 0.1, 'z', 'dark', 16)
    box((0.0, 0.47, 0), (0.55, 0.38, 0.3), 'dark')                              # engine
    box((0.28, 0.82, 0), (0.9, 0.34, 0.32), 'paint', (0, 0, -0.12), 0.03)      # tank and fairing
    box((0.62, 0.86, 0), (0.3, 0.5, 0.42), 'paint', (0, 0, -0.35), 0.03)       # the nose
    box((0.48, 0.6, 0), (0.45, 0.3, 0.36), 'accent', (0, 0, 0.1), 0.02)        # belly pan
    box((-0.45, 0.88, 0), (0.75, 0.16, 0.22), 'accent', (0, 0, 0.22), 0.02)    # tail
    box((-0.32, 0.48, 0), (0.75, 0.08, 0.2), 'dark', (0, 0, 0.18))             # swingarm
    box((0.6, 0.62, 0), (0.06, 0.72, 0.2), 'dark', (0, 0, 0.42))               # fork
    # the rider: seat, tucked torso, helmet, arms to the bars, legs to the pegs
    box((-0.12, 1.06, 0), (0.28, 0.5, 0.36), 'suit', (0, 0, -0.95), 0.04)
    lathe([(0.0, -0.15), (0.1, -0.13), (0.15, -0.04), (0.15, 0.05), (0.1, 0.13), (0.0, 0.15)], (0.18, 1.27, 0), 'y', 'helmet', 14)
    for s in (-1, 1):
        box((0.3, 1.05, s * 0.2), (0.4, 0.09, 0.09), 'suit', (0, 0, -0.5))
        box((-0.05, 0.78, s * 0.2), (0.45, 0.13, 0.13), 'suit', (0, 0, 0.15))
        box((-0.16, 0.55, s * 0.2), (0.12, 0.42, 0.12), 'suit', (0, 0, -0.5))
    dummy = P.finish()

# ------------------------------------------------------------------ renders
res = {'tris': {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in (room, props)},
       'materials': len([m for m in M.values()]), 'clear_check': clear_check,
       'anchors': {'stand': [0.0, 0.0, 0.0], 'cam': list(CAM)}, 'build_s': round(time.time() - T0, 2)}
if SHOTS:
    scene.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'; prefs.refresh_devices()
        for d in prefs.devices: d.use = True
        scene.cycles.device = 'GPU'
    except Exception: pass
    scene.cycles.samples = SAMPLES; scene.cycles.use_denoising = True; scene.cycles.max_bounces = 4
    for vt in ('ACES 1.3', 'ACES', 'AgX'):
        try: scene.view_settings.view_transform = vt; break
        except Exception: pass
    scene.view_settings.look = 'None'; scene.view_settings.exposure = globals().get('EXPOSURE', 0.0)
    scene.render.resolution_x, scene.render.resolution_y = RES; scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    cd = bpy.data.cameras.new('gar_cam'); cd.sensor_fit = 'VERTICAL'; cd.angle_y = math.radians(FOV); cd.clip_start = 0.3; cd.clip_end = 100
    cam = bpy.data.objects.new('gar_cam', cd); COL['preview'].objects.link(cam); scene.camera = cam
    os.makedirs(SHOT_DIR, exist_ok=True); res['shots'] = []
    for v in SHOTS:
        name, (yaw, pitch) = (v, VIEWS[v]) if isinstance(v, str) else (v[0], (v[1], v[2]))
        cp = math.cos(pitch)
        pos = (CAM[0] + R0 * cp * math.cos(yaw), CAM[1] + R0 * math.sin(pitch), CAM[2] + R0 * cp * math.sin(yaw))
        cam.location = G(*pos); cam.rotation_euler = (G(*CAM) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        path = SHOT_DIR + SHOT_PREFIX + name + '.png'; scene.render.filepath = path
        t = time.time(); bpy.ops.render.render(write_still=True); res['shots'].append([path, round(time.time() - t, 1)])
        if UIMOCK:
            # the menu over the picture: the side columns (the vignette's dark bands plus a half-dark panel) and START
            import numpy as np
            img = bpy.data.images.load(path, check_existing=False); W, H = img.size
            px = np.empty(W * H * 4, dtype=np.float32); img.pixels.foreach_get(px); px = px.reshape(H, W, 4)      # (row 0 = the bottom)
            side = np.r_[0:int(0.26 * W), int(0.74 * W):W]
            px[:, side, :3] = px[:, side, :3] * 0.45 + 0.0035
            px[int(0.06 * H):int(0.17 * H), int(0.36 * W):int(0.64 * W), :3] = (0.98, 0.55, 0.12)
            img.pixels.foreach_set(px.ravel()); img.filepath_raw = path[:-4] + '-ui.png'; img.file_format = 'PNG'; img.save(); bpy.data.images.remove(img)

# ------------------------------------------------------------------ export (Task 8 step 2): the room, props and anchors only
if EXPORT:
    vl = bpy.context.view_layer
    for o in scene.objects: o.select_set(False)
    for o in COL['export'].all_objects: o.select_set(True)
    vl.objects.active = room
    os.makedirs(OUT + 'renders/', exist_ok=True)
    with open(OUT + 'renders/garage_export.json', 'w') as fh: json.dump({'anchors': res['anchors'], 'tris': res['tris']}, fh)
    bpy.ops.export_scene.gltf(filepath=OUT + 'garage.glb', export_format='GLB', use_selection=True, use_active_scene=True, export_apply=True,
                              export_yup=True, export_normals=True, export_texcoords=False, export_materials='EXPORT', export_lights=False, export_cameras=False)
    res['exported'] = OUT + 'garage.glb'
res['total_s'] = round(time.time() - T0, 1)
result = res
