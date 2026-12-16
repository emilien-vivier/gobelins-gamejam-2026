"""Build the game copy of the cow (CH_Cow_A) and export it with its rig and animations.

Runs headless on the source, which it never saves, so hand edits there are safe:

    Blender -b models/source/characters/CH_Cow_A.blend --python models/scripts/build_ch_cow_a_game.py
        exports Émilien's pick (5k, 2026-12-11) to models/production/characters/CH_Cow_A.glb
    ... --python models/scripts/build_ch_cow_a_game.py -- <out_dir> 10k 5k
        exports both levels to <out_dir> for review, with renders, and leaves production alone

Levels: "10k" keeps the source mesh as it is (about 10,600 triangles), "5k" collapses each
small part on its own with its own ratio (eyes and horns keep the most, teats the least),
plus the collar.
The big smooth shapes (body, head, muzzle, legs) are never decimated: it crumples their
shading (rules/blender-models.md section 12).

The cow's material roles become one material M_Cow_A (section 12):
- T_Cow_A_BaseColor (1024): the white coat with its painted spots, scaled into the
  bottom-left 7/8 of the texture, and one 128 px colour cell per other role along the top.
- T_Cow_A_Coat (256): same layout; R coat weight, G coat roughness.
- T_Cow_A_ORM (512): the skin ORM baked by gob_skin_bake.py on a second UV map UVMap_Lightmap:
  R ambient occlusion, G roughness, B metallic (from the same role values), exported as the
  glTF occlusion and metallic-roughness texture.
For review, each level exports <out_dir>/CH_Cow_A_<level>.glb and renders <out_dir>/<level>_*.png.
"""
import bpy, bmesh, os, sys, math
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PROD = not argv
REPO = os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), "..", "..", ".."))
OUT = argv[0] if argv else os.path.join(REPO, "models", "production", "characters")
LEVELS = argv[1:] or ["5k"]
NAME, LABEL = "CH_Cow_A", "Cow_A"
SRC_DIR = os.path.dirname(bpy.data.filepath)
os.makedirs(OUT, exist_ok=True)
scene = bpy.context.scene
src = bpy.data.objects[NAME]
rig = bpy.data.objects[NAME + "_Rig"]
src.name = NAME + "_Source"; src.data.name = NAME + "_Source"
ROBE = "M_VacheRobe"

def principled(m):
    return next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")

# ---------------------------------------------------------------- shared textures
mats = list(src.data.materials)
robe_i = [m.name for m in mats].index(ROBE)
others = [i for i in range(len(mats)) if i != robe_i]
cell_of = {i: k for k, i in enumerate(others)}          # material index -> cell 0..7
ROBE_S = 0.875

def to_srgb(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)

def save(name, arr, srgb, size):
    im = bpy.data.images.new(name, size, size, alpha=False)
    im.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
    rgba = np.ones((size, size, 4), np.float32); rgba[..., :3] = arr
    im.pixels.foreach_set(rgba.ravel())
    im.filepath_raw = os.path.join(SRC_DIR, name + ".png"); im.file_format = "PNG"; im.save()
    return im

# base colour: resample the painted coat into the robe region, then the role cells
robe_img = next(n.image for n in mats[robe_i].node_tree.nodes if n.type == "TEX_IMAGE")
rs = robe_img.size[0]
rp = np.empty(rs * rs * 4, np.float32); robe_img.pixels.foreach_get(rp); rp = rp.reshape(rs, rs, 4)[..., :3]
B = 1024; n = int(B * ROBE_S)
xs = (np.arange(n) + 0.5) / n * rs - 0.5
x0 = np.clip(np.floor(xs).astype(int), 0, rs - 1); x1 = np.clip(x0 + 1, 0, rs - 1); fx = np.clip(xs - x0, 0, 1)
rows = rp[x0] * (1 - fx)[:, None, None] + rp[x1] * fx[:, None, None]
res = rows[:, x0] * (1 - fx)[None, :, None] + rows[:, x1] * fx[None, :, None]
base = np.ones((B, B, 3)) * to_srgb(principled(mats[robe_i]).inputs["Base Color"].default_value[:3])
base[:n, :n] = res
orm = np.zeros((256, 256, 3)); coat = np.zeros((256, 256, 3))
def role(i):
    p = principled(mats[i])
    return (p.inputs["Base Color"].default_value[:3], p.inputs["Roughness"].default_value,
            p.inputs["Metallic"].default_value, p.inputs["Coat Weight"].default_value,
            p.inputs["Coat Roughness"].default_value)
_, rr, rm, rc, rcr = role(robe_i)
orm[:] = (1, rr, rm); coat[:] = (rc, rcr, 0)
for i, k in cell_of.items():
    col, r, m, c, cr = role(i)
    base[n:, k * 128:(k + 1) * 128] = to_srgb(col)
    orm[224:, k * 32:(k + 1) * 32] = (1, r, m)
    coat[224:, k * 32:(k + 1) * 32] = (c, cr, 0)
ib = save("T_%s_BaseColor" % LABEL, base, True, B)
io = save("T_%s_ORM" % LABEL, orm, False, 256)
ic = save("T_%s_Coat" % LABEL, coat, False, 256)

mat = bpy.data.materials.new("M_" + LABEL)
mat.use_backface_culling = True
nt = mat.node_tree; nt.nodes.clear()
out = nt.nodes.new("ShaderNodeOutputMaterial")
p = nt.nodes.new("ShaderNodeBsdfPrincipled")
nt.links.new(p.outputs[0], out.inputs[0])
p.inputs["Specular IOR Level"].default_value = 0.5
def tex(im, interp):
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = im; t.interpolation = interp; return t
tb, to, tc = tex(ib, "Linear"), tex(io, "Closest"), tex(ic, "Closest")
nt.links.new(tb.outputs[0], p.inputs["Base Color"])
s1 = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(to.outputs[0], s1.inputs[0])
nt.links.new(s1.outputs[1], p.inputs["Roughness"]); nt.links.new(s1.outputs[2], p.inputs["Metallic"])
s2 = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(tc.outputs[0], s2.inputs[0])
nt.links.new(s2.outputs[0], p.inputs["Coat Weight"]); nt.links.new(s2.outputs[1], p.inputs["Coat Roughness"])


def part_ratio(mat_name, size, tris):
    """Collapse ratio for one part of the 5k level (1 = untouched)."""
    if size >= 0.45 and mat_name in (ROBE, "M_VacheRose"):
        return 1.0                      # body, head, muzzle, legs, tail: big smooth shapes
    if tris < 120:
        return 1.0
    if mat_name == "M_Creme" or (mat_name == "M_Ardoise" and size < 0.15) or size > 0.2 and mat_name == "M_Ardoise" and size < 0.3:
        return 0.5                      # horns, eyes, tail tuft: read as round from far
    if mat_name == "M_VacheRose" and size < 0.1:
        return 0.25                     # teats
    if mat_name in ("M_Laiton", "M_Suie") or (mat_name == "M_Ardoise" and size < 0.1):
        return 0.4                      # bell, nostrils
    return 0.33                         # ears, hooves, collar, udder

def decimate_parts(ob):
    """Split the mesh into its parts, collapse each with its own ratio, merge back."""
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    seen, islands = set(), []
    for f in bm.faces:
        if f.index in seen: continue
        isl, stack = [], [f]; seen.add(f.index)
        while stack:
            g = stack.pop(); isl.append(g.index)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen: seen.add(h.index); stack.append(h)
        islands.append(isl)
    bm.free()
    merged = bmesh.new(); log = []; weights = []
    dg = bpy.context.evaluated_depsgraph_get()
    for isl in islands:
        keep = set(isl)
        part = me.copy(); pb = bmesh.new(); pb.from_mesh(part); pb.faces.ensure_lookup_table()
        bmesh.ops.delete(pb, geom=[f for f in pb.faces if f.index not in keep], context="FACES")
        pb.verts.ensure_lookup_table(); pb.faces.ensure_lookup_table()
        co = np.array([v.co[:] for v in pb.verts]); size = float((co.max(0) - co.min(0)).max())
        mat_name = mats[pb.faces[0].material_index].name
        tris = sum(len(f.verts) - 2 for f in pb.faces)
        pb.to_mesh(part); pb.free()
        ratio = part_ratio(mat_name, size, tris)
        # bmesh merging drops the skin weights: keep each part's own, put them back by nearest vertex
        kd = KDTree(len(part.vertices))
        for v in part.vertices: kd.insert(v.co, v.index)
        kd.balance()
        pre_w = [[(g.group, g.weight) for g in v.groups] for v in part.vertices]
        if ratio < 1.0:
            tmp = bpy.data.objects.new("_part", part); scene.collection.objects.link(tmp)
            d = tmp.modifiers.new("Dec", "DECIMATE"); d.ratio = ratio
            dg.update()
            dec = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
            bpy.data.objects.remove(tmp); bpy.data.meshes.remove(part); part = dec
        log.append((mat_name, round(size, 2), tris, sum(len(q.vertices) - 2 for q in part.polygons)))
        weights.extend(pre_w[kd.find(v.co)[1]] for v in part.vertices)
        merged.from_mesh(part); bpy.data.meshes.remove(part)
    new = bpy.data.meshes.new(me.name + "_dec"); merged.to_mesh(new); merged.free()
    for m in me.materials: new.materials.append(m)
    new.validate()
    old = ob.data; ob.data = new; bpy.data.meshes.remove(old); new.name = NAME + "_5k"
    for vg in src.vertex_groups:   # group names live on the mesh: same order as the weights
        ob.vertex_groups.new(name=vg.name)
    for i, ws in enumerate(weights):
        for gi, w in ws:
            ob.vertex_groups[gi].add([i], w, "REPLACE")
    print("PARTS", log)

# ---------------------------------------------------------------- one game copy per level
def game_mesh(level):
    me = src.data.copy(); me.name = NAME + "_" + level
    uv = me.uv_layers["UVMap"].data
    for poly in me.polygons:
        if poly.material_index == robe_i:
            for li in poly.loop_indices:
                uv[li].uv = uv[li].uv * ROBE_S
        else:
            k = cell_of[poly.material_index]
            for li in poly.loop_indices:
                uv[li].uv = ((k + 0.5) / 8, ROBE_S + (1 - ROBE_S) / 2)
    ob = bpy.data.objects.new(NAME + "_" + level, me)
    scene.collection.objects.link(ob)
    for vg in src.vertex_groups:
        ob.vertex_groups.new(name=vg.name)
    if level != "10k":
        decimate_parts(ob)
    me = ob.data
    me.materials.clear(); me.materials.append(mat)
    for poly in me.polygons: poly.material_index = 0
    ob.parent = rig
    arm = ob.modifiers.new("Armature", "ARMATURE"); arm.object = rig
    return ob

copies = {lv: game_mesh(lv) for lv in LEVELS}
src.hide_render = True; src.hide_set(True)
# Skin look: AO and roughness on a second UV map, in T_Cow_A_ORM (gob_skin_bake.py). The levels
# share the material (and the source is hidden first: it overlaps them), so with several levels the texture is the last one's.
exec(open(os.path.join(REPO, "models", "scripts", "gob_skin_bake.py")).read())
SKIN_SIZE, SKIN_AO = 1024, 0.25   # px (character max: the mini-game shows it up close), AO ray length in metres (the cow is 2.4 m long)
for ob in copies.values():
    skin_bake(ob, LABEL, SRC_DIR, size=SKIN_SIZE, distance=SKIN_AO, rig=rig)

def export(ob, path):
    for x in scene.objects: x.select_set(False)
    old = ob.name; ob.name = NAME; ob.data.name = NAME
    ob.hide_set(False); ob.select_set(True); rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True,
        export_apply=True, export_texcoords=True, export_normals=True,
        export_materials="EXPORT", export_cameras=False, export_lights=False,
        export_skins=True, export_animations=True, export_animation_mode="ACTIONS",
        # Sampled, not Bezier: the Bezier export gave some keys huge cubic tangents,
        # so the head flicked up for one frame in both clips in three.js.
        export_force_sampling=True, export_frame_step=1, export_image_format="AUTO")
    ob.name = old; ob.data.name = old

cam = scene.camera
def look_at(o, pos, target):
    o.location = pos
    o.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
scene.render.resolution_x, scene.render.resolution_y = 900, 640
for lv, ob in copies.items():
    tris = sum(len(q.vertices) - 2 for q in ob.data.polygons)
    print("LEVEL", lv, "tris", tris)
    export(ob, os.path.join(OUT, NAME + ".glb" if PROD else "%s_%s.glb" % (NAME, lv)))
    if PROD:
        continue
    for o in copies.values(): o.hide_render = o is not ob
    rig.animation_data.action = bpy.data.actions[NAME + "@Idle"]; scene.frame_set(0)
    for tag, pos, tgt, lens in (("34", (-6.5, -8.5, 4.5), (0, -0.2, 0.8), 75),
                                ("head", (-2.2, -4.2, 2.2), (0, -1.0, 1.25), 75),
                                ("top", (-3, -14, 18), (0, 0, 0.6), 50)):
        look_at(cam, pos, tgt); cam.data.lens = lens
        scene.render.filepath = os.path.join(OUT, "%s_%s.png" % (lv, tag))
        bpy.ops.render.render(write_still=True)
print("GAME_DONE")
