"""Build the milking mini-game assets in the plastic style and export their game copies.

Runs headless and builds everything from scratch, so it never touches a Blender session
someone has open:

    "/Applications/Blender 2.app/Contents/MacOS/Blender" -b --python models/scripts/build_pr_milking_game.py

Source: `models/source/props/PR_Milking_A.blend` (collection SOURCE), saved by this script.
Game copies (one mesh, one palette material each, through gob_game_copy.py and gob_check.py):

    PR_Udder_A, PR_Teat_A, PR_MilkRing_A, PR_MilkBucket_A  -> models/production/props/
    CH_FarmerHand_A, CH_FarmerFingers_A                     -> models/production/characters/

The roles are the project's (rules/blender-visual-plastic.md): M_Rouge, M_Creme, M_Ardoise,
M_Acier plus the cow's M_VacheRose and a skin role, M_Peau. Each part is one palette cell.
The script also writes each asset's look file (packages/plastic/src/looks/<Asset>.look.json),
with the tractor's global gloss and lighting, so the Plastic look tuner can refine it.

The game places the pieces by their bounding boxes (the game copy puts the lowest point on
the ground and centres the footprint). Design frame, metres, Blender Z up, front -Y: the ring
is centred on the origin with its axis along Z; the teat runs along Z through it; the hand
comes in from +X and its fingers wrap round the front (-Y). The "DESIGN_CENTER" lines printed
at the end are the centres of the hand pieces in that frame (used by apps/game/src/common/gameConfig.ts).
"""
import bpy
import bmesh
import json
import math
import os
from mathutils import Vector

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC_DIR = REPO + "/models/source/props"
SRC_FILE = SRC_DIR + "/PR_Milking_A.blend"


def lin(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c)


# ---- scene and role materials (values from rules/blender-visual-plastic.md) ----
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
scn.unit_settings.system = 'METRIC'
scn.unit_settings.scale_length = 1.0
src_col = bpy.data.collections.new("SOURCE")
scn.collection.children.link(src_col)

ROLES = {
    # name: (linear colour, roughness, metallic, coat, coat roughness)
    "M_Rouge": ((0.229, 0.003, 0.007), 0.28, 0.29, 0.75, 0.08),
    "M_Creme": ((0.72, 0.54, 0.30), 0.30, 0.0, 0.65, 0.08),
    "M_Ardoise": ((0.055, 0.065, 0.085), 0.28, 0.15, 0.60, 0.08),
    "M_Acier": ((0.36, 0.33, 0.28), 0.34, 0.5, 0.35, 0.08),
    "M_VacheRose": ((0.8, 0.33, 0.36), 0.30, 0.0, 0.65, 0.08),   # the cow's pink
    "M_Peau": ((0.80, 0.42, 0.27), 0.40, 0.0, 0.55, 0.08),       # farmer's skin, warm and glossy
}
MATS = {}
for name, (col, rough, metal, coat, coat_r) in ROLES.items():
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*col, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    p.inputs["Coat Weight"].default_value = coat
    p.inputs["Coat Roughness"].default_value = coat_r
    p.inputs["Specular IOR Level"].default_value = 0.6
    MATS[name] = m


def _finish(o, name, mat):
    o.name = name
    o.data.name = name
    for x in bpy.context.selected_objects:
        x.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.shade_smooth()
    o.data.materials.clear()
    o.data.materials.append(MATS[mat])
    for c in list(o.users_collection):
        c.objects.unlink(o)
    src_col.objects.link(o)
    return o


def ellipsoid(name, mat, loc, radii, seg=24, rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, location=loc)
    o = bpy.context.active_object
    o.scale = radii
    return _finish(o, name, mat)


def cylinder(name, mat, loc, r, depth, axis='Z', verts=16, r2=None):
    rot = {'Z': (0, 0, 0), 'X': (0, math.pi / 2, 0), 'Y': (math.pi / 2, 0, 0)}[axis]
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r2, depth=depth, location=loc, rotation=rot)
    return _finish(bpy.context.active_object, name, mat)


def torus(name, mat, loc, major, minor, ms=32, mn=10):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=ms, minor_segments=mn, location=loc)
    return _finish(bpy.context.active_object, name, mat)


ASSETS = {}   # asset name -> (label, parts)

# ---- PR_Udder_A: pink udder, origin of the design = its top (where it meets the belly) ----
ASSETS["PR_Udder_A"] = ("Udder_A", [
    ellipsoid("Udder_Body", "M_VacheRose", (0, 0, -0.17), (0.27, 0.21, 0.19), 28, 14),
    cylinder("Udder_StubL", "M_VacheRose", (-0.14, -0.02, -0.34), 0.04, 0.12, verts=12),
    cylinder("Udder_StubR", "M_VacheRose", (0.14, -0.02, -0.34), 0.04, 0.12, verts=12),
    ellipsoid("Udder_TipL", "M_VacheRose", (-0.14, -0.02, -0.40), (0.04, 0.04, 0.03), 12, 6),
    ellipsoid("Udder_TipR", "M_VacheRose", (0.14, -0.02, -0.40), (0.04, 0.04, 0.03), 12, 6),
])

# ---- PR_Teat_A: a lathe with many rings so the game can pinch it under the ring ----
L, R0, R1, N, SEG = 0.5, 0.055, 0.046, 30, 14
rings = []
for i in range(N + 1):
    t = i / N
    rings.append((-(L - R1) * t, R0 + (R1 - R0) * t))
for k in range(1, 4):                       # rounded tip
    a = k / 4 * math.pi / 2
    rings.append((-(L - R1) - R1 * math.sin(a), R1 * math.cos(a)))
verts = [(0, 0, 0.0)]
for (z, r) in rings:
    for s in range(SEG):
        a = s / SEG * 2 * math.pi
        verts.append((r * math.cos(a), r * math.sin(a), z))
verts.append((0, 0, -L))
faces = []
nr = len(rings)
for s in range(SEG):
    faces.append((0, 1 + (s + 1) % SEG, 1 + s))
for j in range(nr - 1):
    for s in range(SEG):
        faces.append((1 + j * SEG + s, 1 + j * SEG + (s + 1) % SEG, 1 + (j + 1) * SEG + (s + 1) % SEG, 1 + (j + 1) * SEG + s))
last = len(verts) - 1
for s in range(SEG):
    faces.append((last, 1 + (nr - 1) * SEG + s, 1 + (nr - 1) * SEG + (s + 1) % SEG))
me = bpy.data.meshes.new("Teat_Shaft")
me.from_pydata(verts, [], faces)
me.update()
t_obj = bpy.data.objects.new("Teat_Shaft", me)
src_col.objects.link(t_obj)
bpy.context.view_layer.objects.active = t_obj
ASSETS["PR_Teat_A"] = ("Teat_A", [_finish(t_obj, "Teat_Shaft", "M_VacheRose")])

# ---- PR_MilkRing_A: the ring that slides along the teat ----
ASSETS["PR_MilkRing_A"] = ("MilkRing_A", [torus("Ring_Band", "M_Creme", (0, 0, 0), 0.068, 0.016, 32, 12)])

# ---- PR_MilkBucket_A: steel pail, red rim and slate base ring (no handle: it would cross the milk jet) ----
bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.2, radius2=0.24, depth=0.30, end_fill_type='NGON', location=(0, 0, 0.15))
bk = bpy.context.active_object
bm = bmesh.new(); bm.from_mesh(bk.data); bm.faces.ensure_lookup_table()
top = max(bm.faces, key=lambda f: f.calc_center_median().z)
bmesh.ops.delete(bm, geom=[top], context='FACES_ONLY')
bm.to_mesh(bk.data); bm.free()
sol = bk.modifiers.new("Solidify", 'SOLIDIFY'); sol.thickness = 0.015; sol.offset = -1
bpy.ops.object.modifier_apply(modifier="Solidify")
pail = _finish(bk, "Bucket_Pail", "M_Acier")
rim = torus("Bucket_Rim", "M_Rouge", (0, 0, 0.30), 0.24, 0.013, 32, 8)
base = torus("Bucket_Base", "M_Ardoise", (0, 0, 0.012), 0.2, 0.014, 32, 8)
ASSETS["PR_MilkBucket_A"] = ("MilkBucket_A", [pail, rim, base])

# ---- the farmer's hand: palm, forearm and red sleeve; fingers and thumb apart (they close) ----
palm = ellipsoid("Hand_Palm", "M_Peau", (0.14, 0, 0), (0.07, 0.065, 0.07), 20, 10)
arm = cylinder("Hand_Arm", "M_Peau", (0.34, 0, 0), 0.042, 0.32, axis='X', verts=16)
sleeve = cylinder("Hand_Sleeve", "M_Rouge", (0.62, 0, 0), 0.062, 0.30, axis='X', verts=20)
cuff = cylinder("Hand_Cuff", "M_Creme", (0.485, 0, 0), 0.066, 0.03, axis='X', verts=20)
ASSETS["CH_FarmerHand_A"] = ("FarmerHand_A", [palm, arm, sleeve, cuff])

fingers = []
for i, z in enumerate((-0.039, -0.013, 0.013, 0.039)):
    fingers.append(cylinder("Finger_%d" % i, "M_Peau", (0.025, -0.1, z), 0.0125, 0.13, axis='X', verts=10))
    fingers.append(ellipsoid("FingerTip_%d" % i, "M_Peau", (-0.04, -0.1, z), (0.0125, 0.0125, 0.0125), 10, 6))
fingers.append(cylinder("Thumb", "M_Peau", (0.04, -0.045, 0.062), 0.016, 0.11, axis='X', verts=10))
fingers.append(ellipsoid("ThumbTip", "M_Peau", (-0.015, -0.045, 0.062), (0.016, 0.016, 0.016), 10, 6))
ASSETS["CH_FarmerFingers_A"] = ("FarmerFingers_A", fingers)


def design_center(parts):
    pts = [o.matrix_world @ Vector(c) for o in parts for c in o.bound_box]
    return tuple(round((min(p[i] for p in pts) + max(p[i] for p in pts)) / 2, 4) for i in range(3))


centers = {name: design_center(parts) for name, (_, parts) in ASSETS.items()}

os.makedirs(SRC_DIR, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=SRC_FILE)

exec(open(REPO + "/models/scripts/gob_game_copy.py").read())
exec(open(REPO + "/models/scripts/gob_check.py").read())

tractor = json.load(open(REPO + "/packages/plastic/src/looks/VH_Tractor_A.look.json"))
KEYS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
SETTINGS = dict(bevel_min=0.0, bevel_segments=1, sharp_angle=50)
OUT = {"PR_": "props", "CH_": "characters"}
ok = True
for name, (label, parts) in ASSETS.items():
    info = game_copy(parts, name, label, SRC_DIR, SETTINGS)
    cells = info.pop("cells")
    print("GAME_COPY", name, info["tris"], "tris", info["parts"], "parts")
    report = gob_check(name)
    ok = ok and report["ok"]
    print("SIZE_M", name, report.get("size_m"))
    gob_export(name, "%s/models/production/%s/%s.glb" % (REPO, OUT[name[:3]], name))

    # look file: one role per material, cells in the order game_copy gave them (sorted by part name)
    ordered = sorted(parts, key=lambda o: o.name)
    mats = sorted({o.data.materials[0].name for o in ordered})
    role_keys = {KEYS[i]: mats[i].lower() for i in range(len(mats))}
    key_of = {mats[i]: KEYS[i] for i in range(len(mats))}
    grid = [[KEYS[0]] * 16 for _ in range(16)]
    for idx, o in enumerate(ordered):
        grid[idx // 16][idx % 16] = key_of[o.data.materials[0].name]
    roles = {}
    for mname in mats:
        _, rough, metal, coat, coat_r = ROLES[mname]
        roles[mname.lower()] = {"roughness": rough, "metalness": metal, "clearcoat": coat,
                                "clearcoatRoughness": coat_r, "specular": 1, "sheen": 0}
    look = {"version": 1, "palette": {"size": 16, "roleKeys": role_keys, "roleGrid": ["".join(r) for r in grid]},
            "roles": roles, "global": tractor["global"], "scene": tractor["scene"]}
    with open("%s/packages/plastic/src/looks/%s.look.json" % (REPO, name), "w") as f:
        json.dump(look, f, indent=2)
        f.write("\n")

for name, c in centers.items():
    print("DESIGN_CENTER", name, c)
bpy.ops.wm.save_mainfile()
print("MILKING_BUILD", "PASS" if ok else "FAIL")
