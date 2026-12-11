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
                   (0 removes the bevel, for small parts that get a collapse)
    share_cells    False (default): one palette cell per part. True: parts whose
                   baked values are the same share a cell, for assets with more
                   parts than the 256 cells (a house with hundreds of stones).
                   Each cell is then one material shade, which also makes the
                   look file's cell-to-role map easy to fill.
    shades         with share_cells, the per-part colour variation is rounded
                   to this many shades per material, default 4
    cull_hidden    0 (default): off. A distance in metres: delete the faces that
                   have another surface closer than that straight in front of
                   them (backs of stones on a wall, undersides of stacked tiles)
    cull_faces     {name prefix: ("down", t) or ("inward", t)}: delete the faces
                   of those parts that point down (normal z < -t) or towards
                   the asset's vertical axis (dot < -t). For faces a camera
                   above the ground never sees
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


def _role(mat, part_name, shades=0):
    """Base colour (linear, variation applied), roughness, metallic, emission."""
    p = _principled(mat)
    nt = mat.node_tree
    col = None
    lo, hi = 1.0, 1.0
    for n in nt.nodes:
        if n.type == 'HUE_SAT' and n.outputs[0].is_linked:
            v = n.inputs["Value"]
            if v.is_linked and v.links[0].from_node.type == 'MAP_RANGE':
                mr = v.links[0].from_node
                lo, hi = mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value
            src = n.inputs["Color"]
            if src.is_linked and src.links[0].from_node.type == 'VALTORGB':
                # A noise-driven colour ramp: bake its middle colour, the
                # average the noise gives over a part.
                col = tuple(src.links[0].from_node.color_ramp.evaluate(0.5)[:3])
            else:
                col = tuple(src.default_value[:3])
        if n.type == 'RGB':
            col = col or tuple(n.outputs[0].default_value[:3])
        if n.type == 'MAP_RANGE' and lo == hi == 1.0 and n.outputs[0].is_linked and \
                n.outputs[0].links[0].to_node.type == 'HUE_SAT':
            lo, hi = n.inputs["To Min"].default_value, n.inputs["To Max"].default_value
    if col is None:
        col = tuple(p.inputs["Base Color"].default_value[:3])
    r = (zlib.crc32(part_name.encode()) % 1000) / 999.0
    if shades > 1:   # a few shades only, so parts can share palette cells
        r = min(shades - 1, int(r * shades)) / (shades - 1)
    var = lo + (hi - lo) * r
    base = tuple(min(1.0, c * var) for c in col)
    emis = (0.0, 0.0, 0.0)
    if p.inputs["Emission Strength"].default_value > 0:
        # An emission wired to the base colour glows in the part's own colour.
        e = base if p.inputs["Emission Color"].is_linked else p.inputs["Emission Color"].default_value
        emis = tuple(min(1.0, e[i] * p.inputs["Emission Strength"].default_value) for i in range(3))
    coat = (p.inputs["Coat Weight"].default_value, p.inputs["Coat Roughness"].default_value)
    return base, p.inputs["Roughness"].default_value, p.inputs["Metallic"].default_value, emis, coat


def _cull_faces(me, rule, axis):
    """Delete the faces of one part that the camera never sees (section 3).

    rule is ("down", t): faces whose normal points down (z < -t), such as the
    undersides of roof tiles; or ("inward", t): faces that point towards the
    asset's vertical axis, such as the backs of stones against a wall.
    """
    kind, t = rule
    bm = bmesh.new(); bm.from_mesh(me)
    dead = []
    for f in bm.faces:
        n = f.normal
        if kind == "down":
            hide = n.z < -t
        else:
            out = f.calc_center_median() - axis
            out.z = 0
            hide = out.length > 1e-6 and n.dot(out.normalized()) < -t
        if hide:
            dead.append(f)
    if dead:
        bmesh.ops.delete(bm, geom=dead, context='FACES')
        bm.to_mesh(me)
    bm.free()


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
    s = dict(bevel_min=0.02, bevel_segments=2, decimate={}, sharp_angle=50, bevel_keep={}, coat=True,
             share_cells=False, shades=4, cull_hidden=0.0, cull_faces={})
    s.update(settings or {})
    exp = bpy.data.collections.get("EXPORT") or bpy.data.collections.new("EXPORT")
    if exp.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(exp)
    parts = sorted([o for o in parts if o.type == 'MESH' and o.data.materials], key=lambda o: o.name)
    if len(parts) > PER_ROW * PER_ROW and not s.get("share_cells"):
        raise ValueError("more parts than palette cells: use share_cells")
    base, orm, emis, tmp, per_part, coats = [], [], [], [], {}, []
    cells, cell_names = {}, []
    # Pass 1: copy every part and set its reduction modifiers. The depsgraph
    # is evaluated once for all copies (once per part is quadratic on assets
    # with thousands of parts).
    copies = []
    for src in parts:
        o = src.copy()
        o.data = src.data.copy()
        exp.objects.link(o)
        for m in list(o.modifiers):
            if m.type == 'BEVEL':
                segs = next((v for k, v in s["bevel_keep"].items() if src.name.startswith(k)), s["bevel_segments"])
                if m.width < s["bevel_min"] or segs == 0:
                    o.modifiers.remove(m)
                else:
                    m.segments = min(m.segments, segs)
        decimated = False
        for prefix, mode in s["decimate"].items():
            if src.name.startswith(prefix):
                d = o.modifiers.new("Decimate", 'DECIMATE')
                if isinstance(mode, tuple) and mode[0] == "pre_planar":
                    d.decimate_type = 'DISSOLVE'; d.angle_limit = radians(mode[1])
                    # Before the bevel, but after a leading lattice: a part
                    # warped by a lattice (the house walls and roof) must
                    # bend with its cuts still there, then lose them.
                    first = 0
                    while first < len(o.modifiers) - 1 and o.modifiers[first].type == 'LATTICE':
                        first += 1
                    o.modifiers.move(len(o.modifiers) - 1, first)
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
        copies.append((src, o, decimated))
    # Pass 2: one mesh per part, UVs on its palette cell.
    dg = bpy.context.evaluated_depsgraph_get()
    axis = None
    if s["cull_faces"]:   # the asset's vertical axis, for "inward"
        pts = [o.matrix_world @ Vector(c) for _, o, _ in copies for c in o.bound_box]
        axis = Vector(((min(p.x for p in pts) + max(p.x for p in pts)) / 2,
                       (min(p.y for p in pts) + max(p.y for p in pts)) / 2, 0))
    for src, o, decimated in copies:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        me.transform(o.matrix_world)
        rule = next((v for k, v in s["cull_faces"].items() if src.name.startswith(k)), None)
        if rule:
            _cull_faces(me, rule, axis)
        # One cell per material slot (most parts have one; a flower has
        # petals, a heart and a stem).
        slot_cells = []
        for k, mat in enumerate(src.data.materials):
            if mat is None:
                slot_cells.append(slot_cells[0] if slot_cells else 0)
                continue
            b, rough, metal, e, c = _role(mat, src.name, s["shades"] if s.get("share_cells") else 0)
            key = tuple(round(v, 4) for v in (*b, rough, metal, *e, *c)) if s.get("share_cells") else (src.name, k)
            if key not in cells:
                cells[key] = len(base)
                cell_names.append("%s %s" % (mat.name, src.name))
                base.append(b); orm.append((1.0, rough, metal)); emis.append(e); coats.append((c[0], c[1], 0.0))
                if len(base) > PER_ROW * PER_ROW:
                    raise ValueError("more shades than palette cells")
            slot_cells.append(cells[key])
        for uvl in list(me.uv_layers):
            me.uv_layers.remove(uvl)
        uv = me.uv_layers.new(name="UVMap")
        uvs = [0.0] * (2 * len(me.loops))
        for poly in me.polygons:
            cell = slot_cells[min(poly.material_index, len(slot_cells) - 1)]
            cx = (cell % PER_ROW + 0.5) * CELL / TEX
            cy = (cell // PER_ROW + 0.5) * CELL / TEX
            for li in range(poly.loop_start, poly.loop_start + poly.loop_total):
                uvs[2 * li] = cx; uvs[2 * li + 1] = cy
        uv.data.foreach_set("uv", uvs)
        me.materials.clear()
        if decimated and me.has_custom_normals:
            for a in list(me.attributes):
                if a.name in ("custom_normal", "sharp_face"):
                    me.attributes.remove(me.attributes[a.name])
        if decimated or not me.has_custom_normals:
            me.set_sharp_from_angle(angle=radians(s["sharp_angle"]))
        per_part[src.name] = sum(len(f.vertices) - 2 for f in me.polygons)
        t = bpy.data.objects.new(src.name + "_G", me)
        exp.objects.link(t)
        tmp.append(t)
    bpy.data.batch_remove([o for _, o, _ in copies])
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
    culled = 0
    if s["cull_hidden"] > 0:
        # Hidden faces (rules section 3): a face with another surface right
        # in front of it (the back of a stone against the wall, the underside
        # of a tile on the tile below) is never seen. Cast a short ray along
        # each face normal and delete the faces that hit something.
        from mathutils.bvhtree import BVHTree
        bm.faces.ensure_lookup_table()
        bvh = BVHTree.FromBMesh(bm)
        dead = []
        for f in bm.faces:
            n = f.normal
            if n.length < 0.5:
                continue
            # The centre and every corner (pulled 15 % towards the centre)
            # must be covered: a big panel with one small part in front of it
            # (a round window on a gable) stays.
            c = f.calc_center_median()
            pts = [c] + [v.co.lerp(c, 0.15) for v in f.verts]
            covered = True
            for pt in pts:
                hit = bvh.ray_cast(pt + n * 1e-4, n, s["cull_hidden"])
                if hit[0] is None or hit[2] == f.index:
                    covered = False
                    break
            if covered:
                dead.append(f)
        culled = sum(len(f.verts) - 2 for f in dead)
        if dead:
            bmesh.ops.delete(bm, geom=dead, context='FACES')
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
    return {"parts": len(parts), "cells": cell_names, "tris": sum(len(f.vertices) - 2 for f in me.polygons),
            "offset": [round(v, 4) for v in off], "culled": culled, "loose": len(loose), "per_part": per_part}
