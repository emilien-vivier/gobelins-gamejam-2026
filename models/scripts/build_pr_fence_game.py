"""Rebuild the game copy of a wooden fence (PR_Fence_A, _B or _C) and export it.

One script for the three fences: the asset comes from the file name. Runs
headless, so it never touches the Blender session someone has open:

    Blender -b models/source/props/PR_Fence_A.blend --python models/scripts/build_pr_fence_game.py

The sources (collection SOURCE, first copied from exploration/fences/barriere_*.blend;
models/source/ is now the source of truth) are
already light, about 400 triangles: posts, caps, rails and nails. Nothing is
decimated. Their bevels are thin (6 mm) but stay, with one segment, so the
edges keep the soft plastic highlight. The ground plane (Sol) stays out.
"""
import bpy
import os

REPO = os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), "..", "..", ".."))
exec(open(REPO + "/models/scripts/gob_game_copy.py").read())
exec(open(REPO + "/models/scripts/gob_check.py").read())

NAME = os.path.splitext(os.path.basename(bpy.data.filepath))[0]   # PR_Fence_A
LABEL = NAME[3:]                                                  # Fence_A
SKIP = ("Sol",)
SETTINGS = dict(bevel_min=0.0, bevel_segments=1, sharp_angle=50)

parts = [o for o in bpy.data.collections["SOURCE"].all_objects
         if o.type == 'MESH' and not o.name.startswith(SKIP)]
tex_dir = os.path.dirname(bpy.data.filepath)
info = game_copy(parts, NAME, LABEL, tex_dir, SETTINGS)
info.pop("cells")
print("GAME_COPY", info)
report = gob_check(NAME)
print("SIZE_M", report.get("size_m"))
if not os.environ.get("GOB_DRY"):
    gob_export(NAME, REPO + "/models/production/props/%s.glb" % NAME)
    bpy.ops.wm.save_mainfile()
