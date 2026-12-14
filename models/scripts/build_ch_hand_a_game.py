"""Export Émilien's rigged hand, CH_Hand_A, to the game. Headless, from the repo root:

    "/Applications/Blender 2.app/Contents/MacOS/Blender" -b models/source/characters/CH_Hand_A.blend \
        --python models/scripts/build_ch_hand_a_game.py

The source .blend is retouched by hand: this script only reads it, and never saves it. The milking
pose CH_Hand_A@Milk is read from exploration/hand/main_autour_du_pis_fps.blend. It
- applies the shirt mask ("Masque chemise") and one level of the subdivision to the skin,
- turns the shirt's inside-out tube the right way, and lightens the shirt to stay under 5,000 triangles, keeping its shape and its shading,
- joins skin and shirt in one skinned mesh with one palette material,
- checks the shape against the source, and that no skin shows through the shirt, in every pose,
- writes models/production/characters/CH_Hand_A.glb (skin and poses), its look file if there is
  none, and CH_Hand_A_Game.blend, the exported version, for looking only.
"""
import bmesh
import bpy
import json
import os
from mathutils import Matrix
from mathutils.bvhtree import BVHTree

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NAME, SRC_DIR = "CH_Hand_A", REPO + "/models/source/characters"
POSES = REPO + "/exploration/hand/main_autour_du_pis_fps.blend"
LOOK = REPO + "/packages/plastic/src/looks/%s.look.json" % NAME
SKIN_LEVELS = 1
SLEEVE_TRIS = 1900
SLEEVE_TO, CUFF_FROM = 0.67, 0.70   # the sleeve stops at this height and the cuff starts, at rest
WRIST = 0.82           # width of the hidden wrist, as a share of the modelled one
CUFF_EDGE = 0.80     # height of the cuff's rounded end at rest: the skin below it must be covered

exec(open(REPO + "/models/scripts/gob_game_copy.py").read())
exec(open(REPO + "/models/scripts/gob_check.py").read())

if bpy.context.mode != 'OBJECT':
    bpy.ops.object.mode_set(mode='OBJECT')
skin, sleeve, rig = (bpy.data.objects[n] for n in (NAME, NAME + "_Sleeve", "RIG_Hand_A"))
with bpy.data.libraries.load(POSES) as (there, here):
    here.actions = [a for a in there.actions if a == NAME + "@Milk"]
assert here.actions, "no milking pose in " + POSES


def tris(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)


def use(o):
    for x in bpy.context.selected_objects:
        x.select_set(False)
    o.hide_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def pose(action):
    """Puts the rig in one of its poses (None = rest)."""
    rig.animation_data_create().action = action
    if action:
        rig.animation_data.action_slot = action.slots[0]
    for b in rig.pose.bones:
        b.matrix_basis = Matrix.Identity(4)
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()


def shape(o):
    """Vertices and triangles as drawn now, in world space."""
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = e.to_mesh()
    me.calc_loop_triangles()
    out = [e.matrix_world @ v.co for v in me.vertices], [tuple(t.vertices) for t in me.loop_triangles]
    e.to_mesh_clear()
    return out


def gap(points, tree):
    d = [tree.find_nearest(p)[3] for p in points]
    return max(d), sum(d) / len(d)


def uncovered(points, rest_z, shirt):
    """Skin points under the shirt with no shirt outside them, seen from the arm's bones: (how many, out of)."""
    ends = [rig.matrix_world @ rig.pose.bones[n].head for n in ("DEF-upperarm.R", "DEF-forearm.R", "DEF-hand.R")]
    ends.append(rig.matrix_world @ rig.pose.bones["DEF-hand.R"].tail)
    bad = total = 0
    for p, z in zip(points, rest_z):
        if z > CUFF_EDGE:
            continue
        total += 1
        near = []
        for a, b in zip(ends, ends[1:]):
            t = max(0.0, min(1.0, (p - a).dot(b - a) / (b - a).length_squared))
            near.append(a.lerp(b, t))
        out = p - min(near, key=lambda q: (p - q).length)
        if shirt.ray_cast(p, out.normalized(), 0.3)[0] is None:
            bad += 1
    return bad, total


poses = sorted((a for a in bpy.data.actions if a.name.startswith(NAME + "@")), key=lambda a: a.name)
before = {}
for a in poses:     # the source as Émilien sees it, subdivision included
    pose(a)
    before[a.name] = shape(skin), shape(sleeve)
pose(None)

original_sleeve = sleeve.copy()
original_sleeve.data = sleeve.data.copy()
bpy.context.scene.collection.objects.link(original_sleeve)
# The shirt's tube is modelled inside out. Blender draws both sides, the game only the front ones.
bm = bmesh.new()
bm.from_mesh(sleeve.data)
left = set(bm.faces)
while left:
    part, todo = [], [left.pop()]
    while todo:
        f = todo.pop()
        part.append(f)
        near = {g for e in f.edges for g in e.link_faces} & left
        left -= near
        todo += near
    if sum(f.calc_center_median().dot(f.normal) * f.calc_area() for f in part) < 0:
        bmesh.ops.reverse_faces(bm, faces=part)
        print("SHIRT turned the right way out:", len(part), "faces")

# The shirt is two shells, the cuff slipped over the sleeve with both surfaces at the same place: they
# fight for the same pixels and leave a broken line. The overlap goes, and the two are welded.
shells = []
left = set(bm.verts)
while left:
    part, todo = set(), [left.pop()]
    while todo:
        v = todo.pop()
        part.add(v)
        near = {e.other_vert(v) for e in v.link_edges} & left
        left -= near
        todo += near
    shells.append(part)
assert len(shells) == 2, "the shirt is no longer a sleeve and a cuff: look at it again"
tube, cuff = sorted(shells, key=lambda s: min(v.co.z for v in s))
bmesh.ops.delete(bm, geom=[v for v in tube if v.co.z > SLEEVE_TO] + [v for v in cuff if v.co.z < CUFF_FROM], context='VERTS')
rims = [e for e in bm.edges if e.is_boundary]
bmesh.ops.bridge_loops(bm, edges=rims)
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) == 4 and SLEEVE_TO - 0.001 < f.calc_center_median().z < CUFF_FROM])
for f in bm.faces:
    f.smooth = True
print("SHIRT welded:", "open edges", sum(1 for e in bm.edges if not e.is_manifold), "triangles", sum(len(f.verts) - 2 for f in bm.faces))
bm.to_mesh(sleeve.data)
bm.free()
original_sleeve.data = sleeve.data.copy()
light = sleeve.vertex_groups.new(name="lighten")   # the cuff and the weld keep their clean rings
light.add([v.index for v in sleeve.data.vertices if v.co.z < SLEEVE_TO - 0.03], 1.0, 'REPLACE')

# Skin: mask, then subdivision, at rest.
for o in (skin, sleeve, original_sleeve):
    for m in [m for m in o.modifiers if m.type == 'ARMATURE']:
        o.modifiers.remove(m)
use(skin)
whole = len(skin.data.vertices)
bpy.ops.object.modifier_apply(modifier="Masque chemise")
print("MASK skin vertices", whole, "->", len(skin.data.vertices))
sub = next(m for m in skin.modifiers if m.type == 'SUBSURF')
sub.levels = SKIN_LEVELS
bpy.ops.object.modifier_apply(modifier=sub.name)

# The wrist is as wide as the cuff and came out through it in the game, where the hand is resized to
# the teat: under the cuff it gets thinner, and it is back to its own width just past the edge.
for v in skin.data.vertices:
    t = max(0.0, min(1.0, (v.co.z - 0.80) / 0.035))
    k = WRIST + (1 - WRIST) * t * t * (3 - 2 * t)
    v.co.x *= k
    v.co.y *= k

# Shirt: fewer triangles, then the welded shirt's shading copied back on top.
use(sleeve)
m = sleeve.modifiers.new("Lighten", 'DECIMATE')
m.ratio = SLEEVE_TRIS / tris(sleeve.data)
m.use_collapse_triangulate = True
m.vertex_group = "lighten"
bpy.ops.object.modifier_apply(modifier=m.name)
m = sleeve.modifiers.new("Shading", 'DATA_TRANSFER')
m.object = original_sleeve
m.use_loop_data = True
m.data_types_loops = {'CUSTOM_NORMAL'}
m.loop_mapping = 'POLYINTERP_NEAREST'
bpy.ops.object.modifier_apply(modifier=m.name)
bpy.data.objects.remove(original_sleeve)
print("TRIS skin", tris(skin.data), "shirt", tris(sleeve.data))

# Palette: one cell per part, through throwaway static copies (game_copy drops the skin).
roles = {}
copies = []
for o in (skin, sleeve):
    mat = o.data.materials[o.data.polygons[0].material_index]
    assert all(p.material_index == o.data.polygons[0].material_index for p in o.data.polygons), o.name + ": several materials"
    roles[o] = mat
    c = o.copy()
    c.data = o.data.copy()
    c.name = "TMP_%d" % len(copies)    # cells follow the names: 0 = skin, 1 = shirt
    c.modifiers.clear()
    c.parent = None
    bpy.context.scene.collection.objects.link(c)
    copies.append(c)
game_copy(copies, "TMP_Game", "Hand_A", SRC_DIR)
palette = bpy.data.materials["M_Hand_A"]
for n in [c.name for c in copies] + ["TMP_Game"]:
    bpy.data.objects.remove(bpy.data.objects[n])
for cell, o in enumerate((skin, sleeve)):
    while o.data.uv_layers:
        o.data.uv_layers.remove(o.data.uv_layers[0])
    for d in o.data.uv_layers.new(name="UVMap").data:
        d.uv = ((cell + 0.5) * CELL / TEX, 0.5 * CELL / TEX)
    o.data.materials.clear()
    o.data.materials.append(palette)
    for p in o.data.polygons:
        p.use_smooth = True
        p.material_index = 0

# Checks on the light version, part by part: the farthest point from the source, and skin outside the shirt.
for o in (skin, sleeve):
    o.modifiers.new("Armature", 'ARMATURE').object = rig
ok = True
for a in poses:
    pose(a)
    (sv, sf), (cv, cf) = shape(skin), shape(sleeve)
    shirt = BVHTree.FromPolygons(cv, cf)
    skin_gap = gap(before[a.name][0][0], BVHTree.FromPolygons(sv, sf))
    shirt_gap = gap(before[a.name][1][0], shirt)
    now = uncovered(sv, [v.co.z for v in skin.data.vertices], shirt)
    print("POSE %-18s farthest from the source: skin %.4f, shirt %.4f (mean %.4f, %.4f), skin points showing through the shirt: %d of %d"
          % (a.name, skin_gap[0], shirt_gap[0], skin_gap[1], shirt_gap[1], *now))
    ok = ok and now[0] == 0
pose(None)

# Lowest point on the ground (rules section 7): the same small shift for the meshes and the bones.
low = Matrix.Translation((0, 0, -min(v.co.z for o in (skin, sleeve) for v in o.data.vertices)))
for o in (skin, sleeve, rig):
    o.data.transform(low)

use(skin)
sleeve.select_set(True)
bpy.ops.object.join()
for n in ("sous_chemise", "lighten"):
    if n in skin.vertex_groups:
        skin.vertex_groups.remove(skin.vertex_groups[n])
skin.data.name = NAME
bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
for o in [o for o in bpy.data.objects if o not in (skin, rig)]:
    bpy.data.objects.remove(o)

if not os.path.exists(LOOK):   # the tuner may have refined it since
    udder = json.load(open(REPO + "/packages/plastic/src/looks/PR_Udder_B.look.json"))   # seen together, so lit the same way
    out = {}
    for mat in roles.values():
        p = _principled(mat).inputs
        out[mat.name.lower()] = {"roughness": round(p["Roughness"].default_value, 3), "metalness": round(p["Metallic"].default_value, 3),
                                 "clearcoat": round(p["Coat Weight"].default_value, 3), "clearcoatRoughness": round(p["Coat Roughness"].default_value, 3),
                                 "specular": 1, "sheen": 0}
    keys = {"AB"[i]: mat.name.lower() for i, mat in enumerate(roles.values())}
    with open(LOOK, "w") as f:
        json.dump({"version": 1, "palette": {"size": 16, "roleKeys": keys, "roleGrid": ["A" * 16] * 15 + ["AB" + "A" * 14]},
                   "roles": out, "global": udder["global"], "scene": udder["scene"]}, f, indent=2)
        f.write("\n")

report = gob_check(NAME)
if not report["ok"]:
    raise SystemExit("gob_check failed, nothing exported")
if not ok:
    raise SystemExit("skin shows through the shirt, nothing exported")
use(skin)
rig.hide_set(False)
rig.select_set(True)
rig.animation_data.action = None
bpy.ops.export_scene.gltf(
    filepath="%s/models/production/characters/%s.glb" % (REPO, NAME), export_format='GLB', use_selection=True, export_yup=True,
    export_apply=False, export_texcoords=True, export_normals=True, export_materials='EXPORT', export_cameras=False, export_lights=False,
    export_skins=True, export_animations=True, export_animation_mode='ACTIONS', export_image_format='AUTO')
bpy.ops.wm.save_as_mainfile(filepath="%s/%s_Game.blend" % (SRC_DIR, NAME), copy=True)
print("HAND_EXPORT", "PASS")
