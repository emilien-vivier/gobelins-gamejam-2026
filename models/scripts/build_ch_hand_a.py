"""Build CH_Hand_A: a rigged toy right hand (3 fingers + thumb).
One continuous quad cage (palm box, fingers and thumb extruded from it) smoothed by
subdivision; weights are set from the construction, not guessed. Headless:

    blender -b --factory-startup --python models/scripts/build_ch_hand_a.py [-- <preview dir>]

Writes models/source/characters/CH_Hand_A.blend. Metres, Z up, palm towards -Y, thumb +X.
"""
import bpy, bmesh, math, os, sys
from mathutils import Quaternion, Vector

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NAME = "CH_Hand_A"
PREVIEW = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else None

if os.path.exists(REPO + "/models/source/characters/%s.blend" % NAME) and not os.environ.get("FORCE_HAND"):
    sys.exit("CH_Hand_A.blend was edited after this script (by hand, plus the full arm): "
             "running it would overwrite that work. Set FORCE_HAND=1 to do it anyway.")
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
scn.unit_settings.system = 'METRIC'
export = bpy.data.collections.new("EXPORT"); scn.collection.children.link(export)


def material(name, color, rough, coat, sss=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    for k, v in {"Base Color": (*color, 1), "Roughness": rough, "Coat Weight": coat, "Coat Roughness": 0.15,
                 "Specular IOR Level": 0.4, "Subsurface Weight": sss,
                 "Subsurface Radius": (1.0, 0.5, 0.25), "Subsurface Scale": 0.012}.items():
        p.inputs[k].default_value = v
    return m


M_SKIN = material("M_Peau", (0.93, 0.45, 0.26), 0.46, 0.12, 0.3)
M_SLEEVE = material("M_Bleu", (0.04, 0.34, 0.78), 0.38, 0.25)
M_CUFF = material("M_Blanc", (0.76, 0.75, 0.86), 0.45, 0.1)

# Bone joints: knuckle, two joints, centre of the fingertip dome.
def joints(base, tip):
    a, b = Vector((base[0], 0, base[1])), Vector((tip[0], 0, tip[1]))
    return [tuple(a.lerp(b, t)) for t in (0, 0.40, 0.70, 1)]


FINGERS = {   # name: (joints, radii, first palm column), thumb side first
    "index":  (joints((0.067, 0.338), (0.103, 0.481)), (0.0355, 0.0350, 0.0365), 4),
    "middle": (joints((0.000, 0.350), (0.000, 0.511)), (0.0365, 0.0360, 0.0375), 2),
    "pinky":  (joints((-0.067, 0.329), (-0.107, 0.453)), (0.0340, 0.0335, 0.0350), 0),
}
THUMB = ([(0.062, -0.002, 0.240), (0.135, -0.008, 0.276), (0.180, -0.012, 0.298), (0.214, -0.014, 0.314)],
         (0.044, 0.038, 0.035))

verts, faces, weights = [], [], []


def vert(co, w):
    verts.append(Vector(co)); weights.append(w)
    return len(verts) - 1


# ---- palm: the surface of an 8 x 2 x 5 box, corners rounded ----
Z = (0.135, 0.188, 0.240, 0.300, 0.327, 0.356)
HW = (0.080, 0.087, 0.099, 0.105, 0.104, 0.102)
HD = (0.043, 0.041, 0.042, 0.039, 0.035, 0.031)
grid = {}


def P(i, j, k):
    if (i, j, k) not in grid:
        u, v = i / 3 - 1, j - 1
        x, y, z = u * HW[k], v * HD[k], Z[k]
        if abs(u) == 1 and v:
            x *= 0.91; y *= 0.80
        elif abs(u) == 1:
            x *= 1.02
        if k == 5:
            z -= 0.018 * u * u          # knuckles on an arc
        w = {"DEF-forearm.R": 1.0} if k == 0 else {"DEF-forearm.R": 0.4, "DEF-hand.R": 0.6} if k == 1 else {"DEF-hand.R": 1.0}
        grid[i, j, k] = vert((x, y, z), w)
    return grid[i, j, k]


for i in range(6):
    for k in range(5):
        for j in (0, 2):
            faces.append((P(i, j, k), P(i + 1, j, k), P(i + 1, j, k + 1), P(i, j, k + 1)))
for j in range(2):
    for k in range(5):
        faces.append((P(0, j, k), P(0, j + 1, k), P(0, j + 1, k + 1), P(0, j, k + 1)))
        if k not in (1, 2):             # the thumb grows out of this side
            faces.append((P(6, j, k), P(6, j + 1, k), P(6, j + 1, k + 1), P(6, j, k + 1)))
    for i in range(6):
        faces.append((P(i, j, 0), P(i + 1, j, 0), P(i + 1, j + 1, 0), P(i, j + 1, 0)))

LOOP = ((0, 0), (1, 0), (2, 0), (2, 1), (2, 2), (1, 2), (0, 2), (0, 1))


def finger(name, joints, radii, socket, side_hint, up_hint, first):
    """Extrude a tube of 8-sided rings from a 2 x 2 socket of the palm and close it with a dome."""
    pts = [Vector(p) for p in joints]
    seg = [(b - a).length for a, b in zip(pts, pts[1:])]
    at = [0, seg[0], seg[0] + seg[1], sum(seg)]

    def frame(s):
        n = 0 if s < at[1] else 1 if s < at[2] else 2
        d = (pts[n + 1] - pts[n]).normalized()
        if abs(s - at[n]) < 1e-6 and n:
            d = (d + (pts[n] - pts[n - 1]).normalized()).normalized()
        c = pts[n] + (pts[n + 1] - pts[n]).normalized() * (s - at[n])
        u = (Vector(side_hint) - d * d.dot(Vector(side_hint))).normalized()
        v = d.cross(u)
        if v.dot(Vector(up_hint)) < 0:
            v = -v
        return c, d, u, v

    def radius(s):
        keys = ((0, radii[0]), (at[1], (radii[0] + radii[1]) / 2), (at[2], radii[1]), (at[3], radii[2]))
        for (a, ra), (b, rb) in zip(keys, keys[1:]):
            if s <= b:
                return ra + (rb - ra) * max(0, s - a) / (b - a)
        return radii[2]

    def smooth(x):
        x = min(1, max(0, x)); return x * x * (3 - 2 * x)

    def weight(s):
        bones = ["DEF-hand.R"] + ["DEF-%s.0%d.R" % (name, i) for i in (1, 2, 3)]
        t = [smooth((s - (0.012 if name != "thumb" else 0.020) + 0.028) / 0.056),
             smooth((s - at[1] + 0.022) / 0.044), smooth((s - at[2] + 0.022) / 0.044)]
        w = [1 - t[0], t[0] * (1 - t[1]), t[0] * t[1] * (1 - t[2]), t[0] * t[1] * t[2]]
        return {b: x for b, x in zip(bones, w) if x > 0.001}

    def ring(c, u, v, r, w):
        out = []
        for k in range(8):
            a = math.radians(225 + 45 * k)
            o = (u * math.cos(a) + v * math.sin(a)) * r
            if name == "thumb":
                o.y *= 0.78          # flatter, so it does not swell past the palm
            else:
                o.y *= 0.90
            out.append(vert(c + o, w))
        return out

    for i in socket:
        weights[i] = weight(0)
    prev = socket
    stations = [first, at[1] - 0.016, at[1], at[1] + 0.016, at[2] - 0.015, at[2], at[2] + 0.015, at[3]]
    last = 0
    for s in stations:
        if s < last + 0.006:
            continue
        last = s
        c, d, u, v = frame(min(s, at[3] - 1e-5))
        r = radius(s)
        cur = ring(c, u, v, r * 1.04, weight(s))
        faces.extend((prev[k], prev[(k + 1) % 8], cur[(k + 1) % 8], cur[k]) for k in range(8))
        prev = cur
    c, d, u, v = frame(at[3] - 1e-5)
    r = radii[2] * 1.04
    cur = ring(c + d * r * 0.72, u, v, r * 0.74, weight(at[3]))
    faces.extend((prev[k], prev[(k + 1) % 8], cur[(k + 1) % 8], cur[k]) for k in range(8))
    tip = vert(c + d * r * 1.08, weight(at[3]))
    faces.extend((tip, cur[k], cur[(k + 1) % 8], cur[(k + 2) % 8]) for k in (0, 2, 4, 6))


for name, (pts_, radii, col) in FINGERS.items():
    socket = [P(col + a, b, 5) for a, b in LOOP]
    finger(name, pts_, radii, socket, (1, 0, 0), (0, 1, 0), 0.030)
socket = [P(6, a, 1 + b) for a, b in LOOP]
finger("thumb", THUMB[0], THUMB[1], socket, (0, 1, 0), (-0.5, 0, 1), 0.062)

me = bpy.data.meshes.new(NAME); me.from_pydata(verts, [], faces); me.update()
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bad = sum(1 for e in bm.edges if not e.is_manifold)
bm.to_mesh(me); bm.free()
me.materials.append(M_SKIN)
me.shade_smooth()
mesh = bpy.data.objects.new(NAME, me); export.objects.link(mesh)
for i, w in enumerate(weights):
    for bone_name, x in w.items():
        (mesh.vertex_groups.get(bone_name) or mesh.vertex_groups.new(name=bone_name)).add([i], x, 'REPLACE')


def band(name, z0, z1, rx, ry, bevel, mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=1, depth=z1 - z0, location=(0, 0, (z0 + z1) / 2))
    o = bpy.context.active_object; o.scale = (rx, ry, 1); o.name = o.data.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    m = o.modifiers.new("Bevel", 'BEVEL'); m.width = bevel; m.segments = 5; m.limit_method = 'ANGLE'
    bpy.ops.object.modifier_apply(modifier=m.name)
    o.data.materials.append(mat); o.data.shade_smooth()
    for c in list(o.users_collection):
        c.objects.unlink(o)
    export.objects.link(o)
    return o


bands = [band("sleeve", 0.000, 0.138, 0.114, 0.066, 0.022, M_SLEEVE),
         band("cuff", 0.128, 0.174, 0.101, 0.055, 0.011, M_CUFF)]
bpy.ops.object.select_all(action='DESELECT')
for o in bands:
    o.select_set(True)
bpy.context.view_layer.objects.active = bands[0]
bpy.ops.object.join()
sleeve = bpy.context.active_object; sleeve.name = sleeve.data.name = NAME + "_Sleeve"
sleeve.vertex_groups.new(name="DEF-forearm.R").add(range(len(sleeve.data.vertices)), 1.0, 'REPLACE')

# ---- armature ----
arm = bpy.data.armatures.new("RIG_Hand_A")
rig = bpy.data.objects.new("RIG_Hand_A", arm); export.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')


def bone(name, head, tail, parent=None, connect=False, deform=True):
    b = arm.edit_bones.new(name); b.head = head; b.tail = tail
    b.parent = parent; b.use_connect = connect; b.use_deform = deform
    b.align_roll(Vector((0, -1, 0)))       # local X is the curl axis, +X closes towards the palm
    return b


root_b = bone("root", (0, 0, 0), (0, 0, 0.05), deform=False)
fore = bone("DEF-forearm.R", (0, 0, 0.02), (0, 0, 0.175), root_b)
hand_b = bone("DEF-hand.R", (0, 0, 0.175), (0, 0, 0.325), fore, True)
chains = {n: v[0] for n, v in FINGERS.items()}; chains["thumb"] = THUMB[0]
for fname, pts in chains.items():
    parent = hand_b
    for i in range(3):
        parent = bone("DEF-%s.0%d.R" % (fname, i + 1), pts[i], pts[i + 1], parent, i > 0)
bpy.ops.object.mode_set(mode='OBJECT')
arm.display_type = 'STICK'; rig.show_in_front = True

for o in (mesh, sleeve):
    o.parent = rig
    o.modifiers.new("Armature", 'ARMATURE').object = rig
sub = mesh.modifiers.new("Subdivision", 'SUBSURF'); sub.levels = 2; sub.render_levels = 3

# ---- poses, one action each ----
CURL = (60, 86, 70)
T_OPEN = None
T_FOLD = ((0.28, -0.62, 0.73), (-0.62, -0.68, 0.38), (-0.93, -0.30, 0.16))
POSES = {   # name: (curled fingers, thumb directions)
    "Open": ((), T_OPEN),
    "Fist": (("index", "middle", "pinky"), T_FOLD),
    "Point": (("middle", "pinky"), T_FOLD),
    "Peace": (("pinky",), T_FOLD),
    "Rock": (("middle",), T_FOLD),
    "Shaka": (("index", "middle"), T_OPEN),
    "ThumbUp": (("index", "middle", "pinky"), ((0.22, -0.12, 0.97), (0.05, -0.05, 1.0), (-0.08, 0, 1.0))),
}


def reset():
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = (1, 0, 0, 0)
    bpy.context.view_layer.update()


def pose(name):
    reset()
    curled, thumb = POSES[name]
    if name == "ThumbUp":      # tip the wrist so the thumb ends up on top
        rig.pose.bones["DEF-hand.R"].rotation_quaternion = Quaternion((0, 0, 1), math.radians(55))
    for f in curled:
        for i, a in enumerate(CURL):
            rig.pose.bones["DEF-%s.0%d.R" % (f, i + 1)].rotation_quaternion = Quaternion((1, 0, 0), math.radians(a))
    bpy.context.view_layer.update()
    if thumb:
        for i, d in enumerate(thumb):
            pb = rig.pose.bones["DEF-thumb.0%d.R" % (i + 1)]
            cur = (pb.tail - pb.head).normalized()
            q = cur.rotation_difference(Vector(d).normalized())
            mat = q.to_matrix().to_4x4() @ pb.matrix.to_3x3().to_4x4()
            mat.translation = pb.head
            pb.matrix = mat
            bpy.context.view_layer.update()


rig.animation_data_create()
for name in POSES:
    act = bpy.data.actions.new("%s@%s" % (NAME, name)); act.use_fake_user = True
    rig.animation_data.action = act
    pose(name)
    for pb in rig.pose.bones:
        pb.keyframe_insert('rotation_quaternion', frame=1)
rig.animation_data.action = None
reset()

# ---- look, light and camera: soft studio, as on the reference picture ----
scn.render.engine = 'BLENDER_EEVEE'
try:
    scn.eevee.use_raytracing = True
except AttributeError:
    pass
scn.view_settings.view_transform = 'Standard'
scn.render.film_transparent = True
w = bpy.data.worlds.new("W_Hand"); scn.world = w; w.use_nodes = True
bg = w.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.80, 0.82, 0.90, 1); bg.inputs["Strength"].default_value = 0.55
studio = bpy.data.collections.new("LOOK"); scn.collection.children.link(studio)


def sun(name, color, strength, angle, direction):
    l = bpy.data.lights.new(name, 'SUN'); l.color = color; l.energy = strength; l.angle = math.radians(angle)
    o = bpy.data.objects.new(name, l); studio.objects.link(o)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector(direction).to_track_quat('Z', 'Y')


sun("L_Key", (1.0, 0.95, 0.88), 2.1, 45, (-0.55, -0.65, 0.75))
sun("L_Fill", (0.85, 0.90, 1.0), 0.45, 60, (0.9, -0.5, 0.05))
sun("L_Rim", (1.0, 0.9, 0.8), 1.6, 20, (0.6, 0.7, 0.5))
cam = bpy.data.cameras.new("CAM_Hand"); cam.lens = 85
co = bpy.data.objects.new("CAM_Hand", cam); studio.objects.link(co); scn.camera = co
target = Vector((0.025, 0, 0.272))


def aim(azimuth, elevation, dist=1.95):
    a, e = math.radians(azimuth), math.radians(elevation)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    co.location = target + d * dist
    co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()


aim(0, 4)
pose("Open")
blend = REPO + "/models/source/characters/%s.blend" % NAME
rig.animation_data.action = bpy.data.actions["%s@Open" % NAME]
bpy.ops.wm.save_as_mainfile(filepath=blend)
rig.animation_data.action = None

sub.levels = 1
ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
ev.calc_loop_triangles(); sleeve.data.calc_loop_triangles()
print("HAND level1 tris", len(ev.loop_triangles), "sleeve", len(sleeve.data.loop_triangles), "nonmanifold", bad)
sub.levels = 2

if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    scn.render.resolution_x = scn.render.resolution_y = 640

    def shot(file, az, el):
        aim(az, el); scn.render.filepath = os.path.join(PREVIEW, file)
        bpy.ops.render.render(write_still=True)

    for name in POSES:
        pose(name); shot(name + ".png", *((0, 4) if name == "Open" else (18, 8)))
        if name == "Open":
            shot("Open_profile.png", 90, 0)
        if name in ("Open", "Fist"):
            shot(name + "_side.png", 75, 8); shot(name + "_back.png", 180, 8)
