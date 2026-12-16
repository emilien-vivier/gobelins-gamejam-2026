"""Export the rigged udder PR_Udder_B for the milking mini-game. Runs headless:

    "/Applications/Blender 2.app/Contents/MacOS/Blender" -b models/source/props/PR_Udder_B.blend --python models/scripts/build_pr_udder_b_game.py

What it does to the copy in memory (the source .blend is never saved; the result is also written
to PR_Udder_B_Game.blend, to look at in Blender. Never edit that one, it is rebuilt each time):
- removes the rig's leftover `.001` bones (zero length, no weight) and puts the rig at rest;
- moves the origin to the bottom centre, mesh and bones together;
- remakes the lower part of the teat the mini-game milks (teat_F_R) as clean round rings, same
  shape and size, so it stays smooth when it pinches under the ring;
- gives the mesh a UVMap on one palette cell and the palette material M_Udder_B, made by
  gob_game_copy.py from the source material (same pink, same gloss);
- bakes the skin ORM (gob_skin_bake.py): ambient occlusion and roughness in T_Udder_B_ORM, on a
  second UV map UVMap_Lightmap, exported as the glTF occlusion texture.
Then it runs gob_check and exports mesh and skin, without animation, camera or light.

Kept on purpose (Emilien, 2026-12-14): its 2,400 triangles so it bends smoothly, the source size
(the mini-game scales it), and the bone names root, belly, teat_F_L, teat_B_L, teat_F_R, teat_B_R.
"""
import bpy
import json
import os
from math import cos, pi, sin
from mathutils import Matrix

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NAME, RIG = "PR_Udder_B", "RIG_Udder_B"
SRC_DIR = REPO + "/models/source/props"
GAME_BLEND = SRC_DIR + "/PR_Udder_B_Game.blend"
LOOK = "%s/packages/plastic/src/looks/%s.look.json" % (REPO, NAME)
TRIS = 3000
MILKED = "teat_F_R"   # the teat the mini-game milks: it needs a clean round mesh to pinch under the ring
ROUND_FROM = 0.24       # metres from the bone's head: below this the teat is remade round
SIDES, SHAFT_ROWS, CAP_ROWS = 20, 10, 5
OUT = "%s/models/production/props/%s.glb" % (REPO, NAME)
exec(open(REPO + "/models/scripts/gob_game_copy.py").read())
exec(open(REPO + "/models/scripts/gob_check.py").read())
exec(open(REPO + "/models/scripts/gob_skin_bake.py").read())
SKIN_SIZE, SKIN_AO = 512, 0.12   # skin ORM (px) and AO ray length (m, the udder is about 0.6 m tall)

if bpy.context.mode != 'OBJECT':  # the .blend may have been saved while editing
    bpy.ops.object.mode_set(mode='OBJECT')
mesh, rig = bpy.data.objects[NAME], bpy.data.objects[RIG]
for o in (mesh, rig):
    o.hide_viewport = False
    o.hide_set(False)

# Weight each bone really carries, so only unused leftovers are removed.
weight = {b.name: 0.0 for b in rig.data.bones}
for v in mesh.data.vertices:
    for g in v.groups:
        name = mesh.vertex_groups[g.group].name
        weight[name] = weight.get(name, 0.0) + g.weight
leftovers = [b.name for b in rig.data.bones if b.name.endswith(".001")]
for n in leftovers:
    if weight[n] > 0:
        raise SystemExit("%s deforms the mesh (total weight %.3f), not removed" % (n, weight[n]))

bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for n in leftovers:
    rig.data.edit_bones.remove(rig.data.edit_bones[n])
bpy.ops.object.mode_set(mode='OBJECT')
print("BONES removed", leftovers, "kept", [b.name for b in rig.data.bones])

# Rest pose, then origin at the bottom centre: the same shift goes into mesh and bones.
rig.animation_data_clear()
for b in rig.pose.bones:
    b.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()
to_world, rig_world = mesh.matrix_world.copy(), rig.matrix_world.copy()
co = [to_world @ v.co for v in mesh.data.vertices]
mid = [(min(c[i] for c in co) + max(c[i] for c in co)) / 2 for i in range(2)]
shift = Matrix.Translation((-mid[0], -mid[1], -min(c.z for c in co)))
mesh.data.transform(shift @ to_world)
rig.data.transform(shift @ rig_world)
mesh.matrix_parent_inverse = Matrix.Identity(4)
for o in (mesh, rig):
    o.matrix_basis = Matrix.Identity(4)

# The milked teat, remade round: the modelled one has about ten flat sides and few rows, so it
# showed flat bands once pinched. Everything below ROUND_FROM is replaced by clean rings with the
# same radius and length, welded to the modelled top of the teat.
bone = rig.data.bones[MILKED]
head, axis = bone.head_local.copy(), (bone.tail_local - bone.head_local).normalized()
group = mesh.vertex_groups[MILKED].index
parent_group = mesh.vertex_groups[bone.parent.name].index
bm = bmesh.new()
bm.from_mesh(mesh.data)
weights = bm.verts.layers.deform.verify()


def on_teat(v):
    return v[weights].get(group, 0) > 0.3


def split(v):
    """Distance along the bone, and the vector from the bone's line to the vertex."""
    d = v.co - head
    along = d.dot(axis)
    return along, d - axis * along


length = max(split(v)[0] for v in bm.verts if on_teat(v))
shaft = [(h, r.length) for h, r in (split(v) for v in bm.verts if on_teat(v)) if 0.28 < h < length - 0.13]
mh, mr = sum(h for h, _ in shaft) / len(shaft), sum(r for _, r in shaft) / len(shaft)
slope = sum((h - mh) * (r - mr) for h, r in shaft) / sum((h - mh) ** 2 for h, _ in shaft)

faces = [f for f in bm.faces if any(on_teat(v) for v in f.verts)]
geom = list({g for f in faces for g in (*f.verts, *f.edges)}) + faces
bmesh.ops.bisect_plane(bm, geom=geom, dist=0.004, plane_co=head + axis * ROUND_FROM, plane_no=axis)
gone = [f for f in bm.faces if any(on_teat(v) for v in f.verts) and (f.calc_center_median() - head).dot(axis) > ROUND_FROM]
bmesh.ops.delete(bm, geom=gone, context='FACES')
rim = [e for e in bm.edges if e.is_boundary and all(on_teat(v) for v in e.verts)]
rim_verts = list({v for e in rim for v in e.verts})
rim_radius = sum(split(v)[1].length for v in rim_verts) / len(rim_verts)
rim_weight = sum(v[weights].get(group, 0) for v in rim_verts) / len(rim_verts)
for v in rim_verts:
    side = split(v)[1]
    v.co = head + axis * ROUND_FROM + side.normalized() * rim_radius
    v[weights].clear()
    v[weights][group], v[weights][parent_group] = rim_weight, 1 - rim_weight


def radius(h):
    fit = mr + slope * (h - mh)
    return fit + (rim_radius - (mr + slope * (ROUND_FROM - mh))) * max(0.0, 1 - (h - ROUND_FROM) / 0.1) ** 2


cap = radius(length - 0.11)   # the rounded tip is a half ball
rows = [(h, radius(h)) for h in (ROUND_FROM + (length - cap - ROUND_FROM) * k / SHAFT_ROWS for k in range(1, SHAFT_ROWS + 1))]
rows += [(length - cap + cap * sin(k / CAP_ROWS * pi / 2), cap * cos(k / CAP_ROWS * pi / 2)) for k in range(1, CAP_ROWS)]
side_a = axis.orthogonal().normalized()
side_b = axis.cross(side_a)
rings = []
for h, r in rows:
    w = min(1.0, rim_weight + (1 - rim_weight) * (h - ROUND_FROM) / 0.08)
    ring = []
    for k in range(SIDES):
        t = 2 * pi * k / SIDES
        v = bm.verts.new(head + axis * h + (side_a * cos(t) + side_b * sin(t)) * r)
        v[weights][group] = w
        if w < 1:
            v[weights][parent_group] = 1 - w
        ring.append(v)
    rings.append(ring)
tip = bm.verts.new(head + axis * length)
tip[weights][group] = 1.0
for up, down in zip(rings, rings[1:]):
    for k in range(SIDES):
        bm.faces.new((up[k], up[(k + 1) % SIDES], down[(k + 1) % SIDES], down[k]))
for k in range(SIDES):
    bm.faces.new((rings[-1][k], rings[-1][(k + 1) % SIDES], tip))
first = [bm.edges.get((rings[0][k], rings[0][(k + 1) % SIDES])) for k in range(SIDES)]
bmesh.ops.bridge_loops(bm, edges=rim + first)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
for f in bm.faces:
    f.smooth = True
open_edges = sum(1 for e in bm.edges if not e.is_manifold)
bm.to_mesh(mesh.data)
bm.free()
print("MILKED_TEAT", MILKED, "triangles now", len(mesh.data.polygons), "open edges", open_edges,
      "rim radius %.3f weight %.2f, tip radius %.3f" % (rim_radius, rim_weight, cap))

# Palette textures and material, through a throwaway static copy (game_copy drops the skin).
source_mat = mesh.data.materials[0]
tmp = mesh.copy()
tmp.data = mesh.data.copy()
tmp.name = "TMP_Udder_B"
tmp.modifiers.clear()
bpy.context.scene.collection.objects.link(tmp)
game_copy([tmp], "TMP_Udder_B_Game", "Udder_B", SRC_DIR)
palette_mat = bpy.data.materials["M_Udder_B"]
for n in ("TMP_Udder_B", "TMP_Udder_B_Game"):
    bpy.data.objects.remove(bpy.data.objects[n])
mesh.data.materials.clear()
mesh.data.materials.append(palette_mat)
uv = mesh.data.uv_layers.new(name="UVMap")
for d in uv.data:   # every face on the centre of palette cell 0
    d.uv = (0.5 * CELL / TEX, 0.5 * CELL / TEX)

# Look file: the first udder's, with this material's gloss. Never overwritten, it may be tuned.
if not os.path.exists(LOOK):
    look = json.load(open(LOOK.replace(NAME, "PR_Udder_A")))
    p = _principled(source_mat).inputs
    role = source_mat.name.lower()
    look["palette"]["roleKeys"] = {"A": role}
    look["roles"] = {role: {"roughness": round(p["Roughness"].default_value, 3),
                            "metalness": round(p["Metallic"].default_value, 3),
                            "clearcoat": round(p["Coat Weight"].default_value, 3),
                            "clearcoatRoughness": round(p["Coat Roughness"].default_value, 3),
                            "specular": 1, "sheen": 0}}
    with open(LOOK, "w") as f:
        json.dump(look, f, indent=2)
        f.write("\n")

# Skin look: AO and roughness on a second UV map, in T_Udder_B_ORM (gob_skin_bake.py).
skin_bake(mesh, "Udder_B", SRC_DIR, size=SKIN_SIZE, distance=SKIN_AO, rig=rig)

report = gob_check(NAME, budget=(TRIS, TRIS))
if not report["ok"]:
    raise SystemExit("gob_check failed, nothing exported")

bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
mesh.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format='GLB', use_selection=True,
    export_yup=True, export_apply=False, export_texcoords=True, export_normals=True,
    export_materials='EXPORT', export_cameras=False, export_lights=False,
    export_skins=True, export_animations=False, export_rest_position_armature=True,
    export_image_format='AUTO')
print("EXPORTED", OUT)

# The same result as a .blend, with the source's camera and lights moved along with the model.
for o in bpy.data.objects:
    if o.type in ('CAMERA', 'LIGHT'):
        o.matrix_world = shift @ o.matrix_world
bpy.ops.outliner.orphans_purge(do_recursive=True)
bpy.ops.file.pack_all()
bpy.context.preferences.filepaths.save_version = 0   # no .blend1 next to it
bpy.ops.wm.save_as_mainfile(filepath=GAME_BLEND, copy=True)
print("SAVED", GAME_BLEND)
