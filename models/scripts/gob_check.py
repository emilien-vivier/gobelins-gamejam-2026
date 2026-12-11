"""Check a game export copy against rules/blender-models.md, then export it.

Run inside Blender (Text Editor, or the Blender MCP):

    exec(open("<repo>/models/scripts/gob_check.py").read())
    report = gob_check("VH_Tractor_A")                # prints and returns the report
    gob_export("VH_Tractor_A", "<repo>/models/production/vehicles/VH_Tractor_A.glb")

The check only reads the scene. It returns PASS when there is no FAIL line;
WARN lines are worth a look but don't block the export.
"""
import bpy
import bmesh

# Triangle budgets (target, hard max), rules/blender-models.md section 2.
BUDGETS = {
    "CH_": (3000, 5000),
    "VH_": (10000, 15000),
    "WP_": (300, 800),
    "PR_": (800, 1500),
    "EN_": (500, 1500),
    "FX_": (300, 800),
    "UI_": (2000, 4000),
}
PREFIXES = ("CH_", "PR_", "VH_", "EN_", "WP_", "FX_", "UI_", "COL_")
TEXTURE_MAX = {"CH_": 1024, "VH_": 512, "PR_": 512, "EN_": 512, "WP_": 256, "FX_": 256, "UI_": 512}


def _add(report, level, msg):
    report["lines"].append("%s  %s" % (level, msg))
    if level == "FAIL":
        report["ok"] = False


def gob_check(name, budget=None):
    report = {"object": name, "ok": True, "lines": []}
    o = bpy.data.objects.get(name)
    if o is None or o.type != 'MESH':
        _add(report, "FAIL", "no mesh object named %s" % name)
        return _print(report)
    scn = bpy.context.scene

    # 1. Units and transforms
    us = scn.unit_settings
    if us.system != 'METRIC' or abs(us.scale_length - 1.0) > 1e-6:
        _add(report, "FAIL", "scene units must be Metric, scale 1.0")
    if any(abs(s - 1) > 1e-5 for s in o.scale) or any(abs(r) > 1e-5 for r in o.rotation_euler):
        _add(report, "FAIL", "transforms not applied (scale %s, rotation %s)" % (tuple(o.scale), tuple(o.rotation_euler)))
    if o.location.length > 1e-4:
        _add(report, "FAIL", "object is not at the world origin")
    if o.modifiers:
        _add(report, "WARN", "unapplied modifiers: %s" % [m.name for m in o.modifiers])

    # 4. Naming
    if not name.startswith(PREFIXES) or not name.isascii() or " " in name:
        _add(report, "FAIL", "name must be PREFIX_Name_Variant in ASCII")
    if o.data.name != name:
        _add(report, "FAIL", "mesh data is named %s, expected %s" % (o.data.name, name))

    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)

    # 2. Triangle budget
    tris = sum(len(f.verts) - 2 for f in bm.faces)
    target, hard = budget or BUDGETS.get(name[:3], (2000, 4000))
    report["triangles"] = tris
    if tris > hard:
        _add(report, "FAIL", "%d triangles, hard max %d" % (tris, hard))
    elif tris > target:
        _add(report, "WARN", "%d triangles, budget %d (hard max %d)" % (tris, target, hard))
    else:
        _add(report, "OK  ", "%d triangles (budget %d)" % (tris, target))

    # 3. Topology
    loose = [v for v in bm.verts if not v.link_faces]
    non_manifold = [e for e in bm.edges if not e.is_manifold]
    zero = [f for f in bm.faces if f.calc_area() < 1e-9]
    if loose:
        _add(report, "FAIL", "%d loose vertices" % len(loose))
    if zero:
        _add(report, "FAIL", "%d zero-area faces" % len(zero))
    if non_manifold:
        _add(report, "WARN", "%d non-manifold edges" % len(non_manifold))
    # doubled vertices
    before = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0001)
    if len(bm.verts) != before:
        _add(report, "FAIL", "%d doubled vertices (merge by distance 0.0001)" % (before - len(bm.verts)))
    bm.free()

    # 7. Origin: on the ground, centred on the footprint
    xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]; zs = [v.co.z for v in me.vertices]
    if abs(min(zs)) > 0.01:
        _add(report, "FAIL", "lowest point is at z=%.3f, origin must be on the ground" % min(zs))
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    if abs(cx) > 0.05 or abs(cy) > 0.05:
        _add(report, "WARN", "origin is %.3f, %.3f m from the footprint centre" % (cx, cy))
    report["size_m"] = [round(max(xs) - min(xs), 3), round(max(ys) - min(ys), 3), round(max(zs) - min(zs), 3)]

    # 6. UVs
    uv_names = [uv.name for uv in me.uv_layers]
    if uv_names != ["UVMap"] and uv_names != ["UVMap", "UVMap_Lightmap"]:
        _add(report, "FAIL", "UV maps are %s, expected exactly ['UVMap']" % uv_names)

    # 5. Materials and textures
    mats = [m for m in me.materials if m]
    if not mats:
        _add(report, "FAIL", "no material")
    if len(mats) > 2:
        _add(report, "FAIL", "%d materials, max 2" % len(mats))
    elif len(mats) == 2:
        _add(report, "WARN", "2 materials: fine only for a second, emissive one")
    allowed = {'BSDF_PRINCIPLED', 'OUTPUT_MATERIAL', 'TEX_IMAGE', 'SEPARATE_COLOR', 'SEPARATE_RGB',
               'NORMAL_MAP', 'TEX_COORD', 'UVMAP', 'GROUP'}
    tex_max = TEXTURE_MAX.get(name[:3], 512)
    for m in mats:
        if not m.name.startswith("M_"):
            _add(report, "FAIL", "material %s must be named M_Name" % m.name)
        if not m.use_nodes:
            continue
        for n in m.node_tree.nodes:
            if n.type not in allowed:
                _add(report, "FAIL", "material %s has a %s node that won't export" % (m.name, n.type))
            if n.type == 'TEX_IMAGE' and n.image:
                w, h = n.image.size
                if w & (w - 1) or h & (h - 1):
                    _add(report, "FAIL", "texture %s is not a power of two" % n.image.name)
                if max(w, h) > tex_max:
                    _add(report, "FAIL", "texture %s is %d px, max %d" % (n.image.name, max(w, h), tex_max))
                if not n.image.name.startswith("T_"):
                    _add(report, "FAIL", "texture %s must be named T_Name_Type" % n.image.name)
    return _print(report)


def _print(report):
    report["result"] = "PASS" if report["ok"] else "FAIL"
    print("gob_check %s: %s" % (report["object"], report["result"]))
    for line in report["lines"]:
        print("  " + line)
    return report


def gob_export(name, path):
    """Export one object to .glb with the Gob_GLB settings (section 8)."""
    o = bpy.data.objects[name]
    for x in bpy.context.selected_objects:
        x.select_set(False)
    o.hide_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True,
        export_yup=True, export_apply=True, export_texcoords=True, export_normals=True,
        export_materials='EXPORT', export_cameras=False, export_lights=False,
        export_animations=False, export_image_format='AUTO')
    return path
