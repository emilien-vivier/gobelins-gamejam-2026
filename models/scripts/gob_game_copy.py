"""Build the game export copy of a model (rules/blender-models.md section 12).

Run inside Blender:

    exec(open("<repo>/models/scripts/gob_game_copy.py").read())
    info = game_copy(parts, "VH_Tractor_A", "Tractor_A", tex_dir, settings)

`parts` are the source mesh objects (their modifiers are applied on copies;
the source is never changed). Each part becomes one 16 px cell of a palette:
its role colour (with the per-object variation of its material baked in),
its roughness and metallic in the ORM texture and its emission in the
emissive texture. The parts are joined into one object with one material
`M_<label>`, placed in the `EXPORT` collection, footprint centred on the
origin and lowest point on the ground.

settings (all optional):
    bevel_min      bevels narrower than this are removed (m), default 0.02
    bevel_segments segments kept on the other bevels, default 2
    decimate       {name prefix: mode} Decimate per part, first matching prefix wins.
                   mode is a ratio (collapse), ("unsub", iterations) for grid-like
                   round parts, ("planar", degrees) for flat-sided parts, or
                   ("pre_planar", degrees): a planar dissolve placed before the
                   bevel, so the part keeps its clean bevel and hardened normals.
                   Never decimate big smooth panels: it crumples their shading.
                   A decimated part loses its custom normals and gets sharp
                   edges from sharp_angle instead.
    sharp_angle    edges sharper than this get split normals (deg), default 50
    bevel_keep     {name prefix: segments} parts whose bevels keep more segments
    coat           True (default): also bake each part's clear coat into
                   T_<label>_Coat (R = coat weight, G = coat roughness) and wire
                   it to the material's Coat, so the .glb carries the glTF
                   clearcoat extension. three.js then knows which parts are
                   glossy plastic; the game tunes the gloss in code.
"""
import bpy
import bmesh
import zlib
from math import radians
from mathutils import Vector, Matrix

TEX = 256
CELL = 16
PER_ROW = TEX // CELL


def _principled(mat):
    for n in mat.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            return n
    return None


def _role(mat, part_name):
    """Base colour (linear, variation applied), roughness, metallic, emission."""
    p = _principled(mat)
    nt = mat.node_tree
    col = None
    lo, hi = 1.0, 1.0
    for n in nt.nodes:
        if n.type == 'HUE_SAT' and n.outputs[0].is_linked:
            col = tuple(n.inputs["Color"].default_value[:3])
        if n.type == 'RGB':
            col = col or tuple(n.outputs[0].default_value[:3])
        if n.type == 'MAP_RANGE':
            lo, hi = n.inputs["To Min"].default_value, n.inputs["To Max"].default_value
    if col is None:
        col = tuple(p.inputs["Base Color"].default_value[:3])
    r = (zlib.crc32(part_name.encode()) % 1000) / 999.0
    var = lo + (hi - lo) * r
    base = tuple(min(1.0, c * var) for c in col)
    emis = (0.0, 0.0, 0.0)
    if p.inputs["Emission Strength"].default_value > 0:
        e = p.inputs["Emission Color"].default_value
        emis = tuple(min(1.0, e[i] * p.inputs["Emission Strength"].default_value) for i in range(3))
    coat = (p.inputs["Coat Weight"].default_value, p.inputs["Coat Roughness"].default_value)
    return base, p.inputs["Roughness"].default_value, p.inputs["Metallic"].default_value, emis, coat


def _image(name, cols, srgb, path):
    im = bpy.data.images.get(name)
    if im:
        bpy.data.images.remove(im)
    im = bpy.data.images.new(name, TEX, TEX, alpha=False)
    im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'   # before pixels: changing it reloads
    px = [0.0] * (TEX * TEX * 4)
    for k, col in enumerate(cols):
        gx, gy = k % PER_ROW, k // PER_ROW
        for yy in range(gy * CELL, (gy + 1) * CELL):
            for xx in range(gx * CELL, (gx + 1) * CELL):
                i = (yy * TEX + xx) * 4
                px[i:i + 4] = [col[0], col[1], col[2], 1.0]
    if srgb:
        def to_s(v):
            return 12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055
        px = [to_s(v) if (i % 4) != 3 else v for i, v in enumerate(px)]
    im.pixels = px
    im.filepath_raw = path
    im.file_format = 'PNG'
    im.save()
    return im


def game_copy(parts, obj_name, label, tex_dir, settings=None):
    s = dict(bevel_min=0.02, bevel_segments=2, decimate={}, sharp_angle=50, bevel_keep={}, coat=True)
    s.update(settings or {})
    exp = bpy.data.collections.get("EXPORT") or bpy.data.collections.new("EXPORT")
    if exp.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(exp)
    parts = sorted([o for o in parts if o.type == 'MESH' and o.data.materials], key=lambda o: o.name)
    if len(parts) > PER_ROW * PER_ROW:
        raise ValueError("more parts than palette cells")
    base, orm, emis, tmp, per_part, coats = [], [], [], [], {}, []
    dg = bpy.context.evaluated_depsgraph_get()
    for i, src in enumerate(parts):
        o = src.copy()
        o.data = src.data.copy()
        exp.objects.link(o)
        for m in list(o.modifiers):
            if m.type == 'BEVEL':
                if m.width < s["bevel_min"]:
                    o.modifiers.remove(m)
                else:
                    segs = next((v for k, v in s["bevel_keep"].items() if src.name.startswith(k)), s["bevel_segments"])
                    m.segments = min(m.segments, segs)
        decimated = False
        for prefix, mode in s["decimate"].items():
            if src.name.startswith(prefix):
                d = o.modifiers.new("Decimate", 'DECIMATE')
                if isinstance(mode, tuple) and mode[0] == "pre_planar":
                    d.decimate_type = 'DISSOLVE'; d.angle_limit = radians(mode[1])
                    o.modifiers.move(len(o.modifiers) - 1, 0)
                    break
                if isinstance(mode, tuple) and mode[0] == "unsub":
                    d.decimate_type = 'UNSUBDIV'; d.iterations = mode[1]
                elif isinstance(mode, tuple) and mode[0] == "planar":
                    d.decimate_type = 'DISSOLVE'; d.angle_limit = radians(mode[1])
                else:
                    d.ratio = mode; d.use_collapse_triangulate = False
                for m in o.modifiers:   # hardened normals do not survive a decimate
                    if m.type == 'BEVEL':
                        m.harden_normals = False
                decimated = True
                break
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        me.transform(o.matrix_world)
        mat = src.data.materials[0]
        b, rough, metal, e, c = _role(mat, src.name)
        base.append(b); orm.append((1.0, rough, metal)); emis.append(e); coats.append((c[0], c[1], 0.0))
        for uvl in list(me.uv_layers):
            me.uv_layers.remove(uvl)
        uv = me.uv_layers.new(name="UVMap")
        cx = (i % PER_ROW + 0.5) * CELL / TEX
        cy = (i // PER_ROW + 0.5) * CELL / TEX
        for l in uv.data:
            l.uv = (cx, cy)
        me.materials.clear()
        if decimated and me.has_custom_normals:
            for a in list(me.attributes):
                if a.name in ("custom_normal", "sharp_face"):
                    me.attributes.remove(me.attributes[a.name])
        if decimated or not me.has_custom_normals:
            me.set_sharp_from_angle(angle=radians(s["sharp_angle"]))
        bpy.data.objects.remove(o)
        per_part[src.name] = sum(len(f.vertices) - 2 for f in me.polygons)
        t = bpy.data.objects.new(src.name + "_G", me)
        exp.objects.link(t)
        tmp.append(t)
    old = bpy.data.objects.get(obj_name)
    if old:
        bpy.data.objects.remove(old)
    with bpy.context.temp_override(active_object=tmp[0], selected_editable_objects=tmp, selected_objects=tmp):
        bpy.ops.object.join()
    o = tmp[0]
    o.name = obj_name
    if bpy.data.meshes.get(obj_name) and bpy.data.meshes[obj_name] != o.data:
        bpy.data.meshes.remove(bpy.data.meshes[obj_name])
    o.data.name = obj_name
    me = o.data
    # Clean: weld only the vertices that sit on top of each other (parts that
    # touch, like steering wheel spokes meeting at the hub). Touching just
    # those keeps every other custom normal as it is.
    bm = bmesh.new(); bm.from_mesh(me)
    from mathutils import kdtree
    kd = kdtree.KDTree(len(bm.verts))
    for v in bm.verts:
        kd.insert(v.co, v.index)
    kd.balance()
    bm.verts.ensure_lookup_table()
    dbl = {i for v in bm.verts for (_, i, _) in kd.find_range(v.co, 0.0001) if i != v.index}
    if dbl:
        bmesh.ops.remove_doubles(bm, verts=[bm.verts[i] for i in dbl], dist=0.0001)
        bm.to_mesh(me)
    loose = [v for v in bm.verts if not v.link_faces]
    bm.free()
    xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]; zs = [v.co.z for v in me.vertices]
    off = Vector((-(min(xs) + max(xs)) / 2, -(min(ys) + max(ys)) / 2, -min(zs)))
    me.transform(Matrix.Translation(off))
    ib = _image("T_%s_BaseColor" % label, base, True, "%s/T_%s_BaseColor.png" % (tex_dir, label))
    io = _image("T_%s_ORM" % label, orm, False, "%s/T_%s_ORM.png" % (tex_dir, label))
    has_emis = any(any(c > 0 for c in e) for e in emis)
    ie = _image("T_%s_Emissive" % label, emis, True, "%s/T_%s_Emissive.png" % (tex_dir, label)) if has_emis else None
    has_coat = s["coat"] and any(c[0] > 0 for c in coats)
    ic = _image("T_%s_Coat" % label, coats, False, "%s/T_%s_Coat.png" % (tex_dir, label)) if has_coat else None
    m = bpy.data.materials.get("M_" + label) or bpy.data.materials.new("M_" + label)
    m.use_nodes = True
    m.use_backface_culling = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); out.location = (400, 0)
    p = nt.nodes.new("ShaderNodeBsdfPrincipled"); p.location = (100, 0)
    nt.links.new(p.outputs[0], out.inputs[0])
    tb = nt.nodes.new("ShaderNodeTexImage"); tb.image = ib; tb.interpolation = 'Closest'; tb.location = (-400, 200)
    to = nt.nodes.new("ShaderNodeTexImage"); to.image = io; to.interpolation = 'Closest'; to.location = (-400, -100)
    sep = nt.nodes.new("ShaderNodeSeparateColor"); sep.location = (-150, -100)
    nt.links.new(tb.outputs[0], p.inputs["Base Color"])
    nt.links.new(to.outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs[1], p.inputs["Roughness"])
    nt.links.new(sep.outputs[2], p.inputs["Metallic"])
    if ie:
        te = nt.nodes.new("ShaderNodeTexImage"); te.image = ie; te.interpolation = 'Closest'; te.location = (-400, -400)
        nt.links.new(te.outputs[0], p.inputs["Emission Color"])
        p.inputs["Emission Strength"].default_value = 1.0
    if ic:
        tc = nt.nodes.new("ShaderNodeTexImage"); tc.image = ic; tc.interpolation = 'Closest'; tc.location = (-400, -700)
        sc = nt.nodes.new("ShaderNodeSeparateColor"); sc.location = (-150, -700)
        nt.links.new(tc.outputs[0], sc.inputs[0])
        nt.links.new(sc.outputs[0], p.inputs["Coat Weight"])
        nt.links.new(sc.outputs[1], p.inputs["Coat Roughness"])
    me.materials.append(m)
    return {"parts": len(parts), "tris": sum(len(f.vertices) - 2 for f in me.polygons),
            "offset": [round(v, 4) for v in off], "loose": len(loose), "per_part": per_part}
