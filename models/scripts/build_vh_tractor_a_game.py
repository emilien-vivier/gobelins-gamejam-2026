"""Rebuild the game copy of VH_Tractor_A and export it.

Runs headless, so it never touches the Blender session someone has open:

    Blender -b models/source/vehicles/VH_Tractor_A.blend --python models/scripts/build_vh_tractor_a_game.py

Reduction plan (rules/blender-models.md section 12):
- Big smooth panels (fenders) keep their full mesh: decimating them crumples
  their shading.
- Boxy parts get a planar dissolve *before* their bevel ("pre_planar"): the
  flat faces lose their extra cuts, the bevel and its hardened normals stay clean.
- Hub caps and headlamp glass keep their full mesh: un-subdividing them
  gives serrated edges. Fenders keep theirs too: it makes their hem wavy.
- Round, grid-like parts (tyres, lugs, rims, rings, pipes) are un-subdivided
  once: half the rings and sides, still clean quads.
- Lugs, hub caps, the perforated muffler and tiny rivets get a collapse decimate: the camera never sees their shape.
"""
import bpy
import os

REPO = os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), "..", "..", ".."))
exec(open(REPO + "/models/scripts/gob_game_copy.py").read())
exec(open(REPO + "/models/scripts/gob_check.py").read())

PRE = ("pre_planar", 3)
UNSUB = ("unsub", 1)
UNSUB2 = ("unsub", 2)
DECIMATE = {}
for p in ("Pneu", "Jante", "Feu_AR_Cerclage", "Ech_Cerclage", "GB_Ourlet",
          "Volant_Cercle", "Siege_Bord"):
    DECIMATE[p] = UNSUB2
# Lugs are separate rounded blocks, not a grid: un-subdividing turns them into
# spikes, so they get a collapse instead (dark rubber hides the facets).
DECIMATE["Crans"] = 0.2
# The perforated muffler and the hub caps are not grids either. The muffler
# holes are the next thing to bake into the texture.
DECIMATE["Ech_Silencieux"] = 0.4
DECIMATE["Moyeu"] = 0.5
for p in ("Ech_Levre", "Ech_Crosse"):
    DECIMATE[p] = UNSUB2
for p in ("Capot", "Tableau_Bord", "Chassis", "Essieu_Avant", "Pivot_Avant", "Transmission",
          "Bloc_Moteur", "Pare_Chocs", "Levier_Base", "Marchepied", "Ouie", "Strie",
          "Calandre_Fond", "GB_Flanc", "Siege."):
    DECIMATE[p] = PRE
for p in ("Feu_AR_Cerclage", "Durite", "Cadran", "Phare_AVG_Coque", "Phare_AVD_Coque",
          "Phare_AVG_Cerclage", "Phare_AVD_Cerclage", "Ech_Levre", "Boulon", "Ech_Crosse", "Trompette", "Feu_AR_Coque", "Cylindre", "Feu_AR_Verre",
          "Barreau", "Ech_Capuchon"):
    DECIMATE.setdefault(p, UNSUB)
for p in ("Rivet", "GB_Rivet", "Siege_Rivet"):
    DECIMATE[p] = 0.35

# Big visible panels keep 2 bevel segments, the rest get 1.
BEVEL_KEEP = {"Capot": 2, "Tableau_Bord": 2, "Garde_Boue": 2, "Transmission": 2}
SETTINGS = dict(bevel_min=0.02, bevel_segments=1, bevel_keep=BEVEL_KEEP, decimate=DECIMATE, sharp_angle=50)

parts = [o for o in bpy.data.collections["SOURCE"].all_objects if o.type == 'MESH']
tex_dir = os.path.dirname(bpy.data.filepath)
info = game_copy(parts, "VH_Tractor_A", "Tractor_A", tex_dir, SETTINGS)
import re, json
groups = {}
for k, v in info.pop("per_part").items():
    g = re.sub(r"_(AVG|AVD|ARG|ARD)$", "_*", re.sub(r"\.\d+$", "", k))
    groups[g] = groups.get(g, 0) + v
print("GAME_COPY", info)
print("PER_GROUP", json.dumps(sorted(groups.items(), key=lambda x: -x[1])))
report = gob_check("VH_Tractor_A")

gob_export("VH_Tractor_A", REPO + "/models/production/vehicles/VH_Tractor_A.glb")
bpy.ops.wm.save_mainfile()
