"""Bake a skin ORM for a game copy: ambient occlusion and roughness on a second UV map.

Run inside Blender, after the game copy has its palette material M_<label>:

    exec(open("<repo>/models/scripts/gob_skin_bake.py").read())
    skin_bake(obj, "Udder_B", tex_dir, size=512, distance=0.15, rig=rig)

The palette UVs (`UVMap`) put whole parts on one 16 px cell, so a cell cannot hold shading that
changes across a part. The skin look (packages/plastic/src/SkinLook.ts, after the skin of
no.merci-michel.com) needs ambient occlusion that does. So:

- `UVMap_Lightmap`, a second UV map (rules/blender-models.md section 6), unwrapped with Smart UV
  Project so no faces overlap;
- `T_<label>_ORM` (glTF packing) baked on it: R = ambient occlusion (Cycles AO bake, rest pose),
  G = roughness and B = metallic, copied from the palette ORM it replaces, so the colour and coat
  palettes stay as they were;
- the material reads that texture through `UVMap_Lightmap`: roughness and metallic as before, and
  the R channel into the "glTF Material Output" group, so the .glb carries an occlusion texture
  on TEXCOORD_1 (three.js: `material.aoMap`, channel 1).

`distance` is the AO ray length in metres: about the size of the creases that should darken.
"""
import bpy
import os
import numpy as np
from math import radians

SKIN_SAMPLES = 1024  # fewer leaves visible grain on large smooth parts (the cow's legs)
SKIN_MARGIN = 8   # px, rules/blender-models.md section 6


def _gltf_output_group():
    """The node group the glTF exporter reads extra outputs from (here: occlusion)."""
    g = bpy.data.node_groups.get("glTF Material Output")
    if g is None:
        g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return g


def _bake(obj, img, uv_name, kind, samples):
    """Bake one pass of `obj` into `img`, through a temporary image node on `uv_name`."""
    mat = obj.data.materials[0]
    nt = mat.node_tree
    uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = uv_name
    tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = img
    nt.links.new(uvn.outputs[0], tn.inputs[0])
    for n in nt.nodes:
        n.select = False
    tn.select = True
    nt.nodes.active = tn
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.device = "CPU"
    scene.render.bake.margin = SKIN_MARGIN
    scene.render.bake.use_clear = True
    scene.render.bake.target = "IMAGE_TEXTURES"
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type=kind, pass_filter={"COLOR"} if kind == "EMIT" else set(), use_selected_to_active=False)
    nt.nodes.remove(tn); nt.nodes.remove(uvn)
    px = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(img.size[1], img.size[0], 4)


def skin_bake(obj, label, tex_dir, size=512, distance=0.15, rig=None, angle=66.0, island_margin=0.01):
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    if rig is not None:   # bake the shape the .glb exports: the rest pose
        rest_was = rig.data.pose_position
        rig.data.pose_position = "REST"
    me = obj.data
    mat = me.materials[0]
    nt = mat.node_tree
    p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    palette_orm = next(n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image and n.image.name.endswith("_ORM"))

    # 1. Second UV map, no overlaps. UVMap stays first (TEXCOORD_0) and the one rendered.
    uv = me.uv_layers.get("UVMap_Lightmap") or me.uv_layers.new(name="UVMap_Lightmap")
    me.uv_layers.active = uv
    me.uv_layers["UVMap"].active_render = True
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=radians(angle), island_margin=island_margin, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    # Cycles bakes onto the active UV map (not the image node's): UVMap_Lightmap until the end.

    # Only the asset itself occludes: no REF_ ground or scale guide, no source parts.
    hidden = [o for o in bpy.context.scene.objects if o is not obj and o.type == "MESH" and not o.hide_render]
    for o in hidden:
        o.hide_render = True

    # 2. Roughness and metallic: the palette ORM shown as emission, baked onto the new UVs.
    world = bpy.context.scene.world or bpy.data.worlds.new("World")
    bpy.context.scene.world = world
    world.light_settings.distance = distance
    tmp_img = bpy.data.images.new("TMP_SkinBake", size, size, alpha=False, float_buffer=True)
    tmp_img.colorspace_settings.name = "Non-Color"
    surface = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"]
    old_link = surface.links[0].from_socket if surface.links else None
    emit = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(palette_orm.outputs[0], emit.inputs[0])
    nt.links.new(emit.outputs[0], surface)
    rough_metal = _bake(obj, tmp_img, "UVMap_Lightmap", "EMIT", 1)
    nt.nodes.remove(emit)
    if old_link:
        nt.links.new(old_link, surface)
    # 3. Ambient occlusion, rest pose, rays of `distance` metres.
    ao = _bake(obj, tmp_img, "UVMap_Lightmap", "AO", SKIN_SAMPLES)
    bpy.data.images.remove(tmp_img)

    orm = np.ones((size, size, 4), np.float32)
    orm[..., 0] = ao[..., 0]
    orm[..., 1] = rough_metal[..., 1]
    orm[..., 2] = rough_metal[..., 2]
    name = "T_%s_ORM" % label
    img = bpy.data.images.get(name)
    if img is None or tuple(img.size) != (size, size):
        if img is not None:
            bpy.data.images.remove(img)
        img = bpy.data.images.new(name, size, size, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(orm.ravel())
    img.filepath_raw = os.path.join(tex_dir, name + ".png")
    img.file_format = "PNG"
    img.save()

    # 4. The material reads the new ORM through UVMap_Lightmap: roughness, metallic, occlusion.
    palette_orm.image = img
    palette_orm.interpolation = "Linear"
    uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = "UVMap_Lightmap"
    nt.links.new(uvn.outputs[0], palette_orm.inputs[0])
    sep = next((l.to_node for l in palette_orm.outputs[0].links if l.to_node.type == "SEPARATE_COLOR"), None)
    if sep is None:
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(palette_orm.outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs[1], p.inputs["Roughness"])
    nt.links.new(sep.outputs[2], p.inputs["Metallic"])
    out = next((n for n in nt.nodes if n.type == "GROUP" and n.node_tree and n.node_tree.name == "glTF Material Output"), None)
    if out is None:
        out = nt.nodes.new("ShaderNodeGroup"); out.node_tree = _gltf_output_group()
    nt.links.new(sep.outputs[0], out.inputs["Occlusion"])

    me.uv_layers.active = me.uv_layers["UVMap"]
    for o in hidden:
        o.hide_render = False
    if rig is not None:
        rig.data.pose_position = rest_was
    print("SKIN_BAKE", name, size, "px, AO mean %.2f, ray length %.2f m" % (float(orm[..., 0].mean()), distance))
    return img
