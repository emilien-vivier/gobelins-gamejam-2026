"""Rebuild the game copy of EN_House_A (the plastic farmhouse) and export it.

Runs headless, so it never touches the Blender session someone has open:

    Blender -b models/source/environment/EN_House_A.blend --python models/scripts/build_en_house_a_game.py

Compression levels (the compression rule, PR 21): GOB_LEVEL=light (the
default: Emilien's pick on 2026-12-11), medium or heavy. With GOB_OUT=<file.glb> the level is exported
there for review and nothing is saved; without it, the level is exported to
models/production/ and the .blend is saved.

The source (collection SOURCE, first copied from
exploration/house/maison_plastique.blend, reworked on 2026-12-10 with
Emilien: fewer but oversized details, walls warped by the lattice
Lat_Maison, one window on the front) is about 40,000 triangles in about 800
parts. Reduction plan (rules/blender-models.md section 12):
- Only the building goes to the game. The garden (grass, flowers, ground,
  collection Jardin), the flowers at the foot of the walls, the bushes and the
  path slabs are scenery the game places itself.
- Parts share palette cells (share_cells): one cell per material shade.
"""
import bpy
import os
import re
import json

REPO = os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), "..", "..", ".."))
exec(open(REPO + "/models/scripts/gob_game_copy.py").read())
exec(open(REPO + "/models/scripts/gob_check.py").read())

NAME, LABEL = "EN_House_A", "House_A"
# Building budget, rules/blender-models.md section 2 (no prefix of its own).
BUDGET = (int(os.environ.get("GOB_TARGET", 10000)), int(os.environ.get("GOB_MAX", 15000)))

SKIP = ("Fleur_Pied", "Buisson", "Dalle")

PRE = ("pre_planar", 3)
DECIMATE = {
    # The big roof tiles keep enough of their rounded tips to read; the ridge
    # finials get a hard collapse.
    "Tuile": 0.3, "Epi": 0.3,
    "Oculus_Cadre": ("unsub", 1), "Oculus_Verre": ("unsub", 1),
}
for p in ("Volet_Barre", "Dormant", "Linteau", "Appui", "Arbaletrier", "Poteau", "Contrefiche",
          "Rive", "Sabliere", "Poutre_Egout", "Voligeage", "Oculus_H", "Oculus_V", "Croisillon",
          "Porte_Planche", "Chem_Chapeau"):
    DECIMATE[p] = PRE
# Collapsed parts lose their bevel first: it would only add triangles.
BEVEL_KEEP = {p: 0 for p, mode in DECIMATE.items() if not isinstance(mode, tuple)}
# The two big soft masses (warped wall, chimney) keep two segments of their
# bevel: their roundness is the toy look. Everything else keeps one.
BEVEL_KEEP.update({p: 2 for p in ("Mur", "Cheminee")})
# Small trims too (2 to 15 mm bevels the game camera can't see): shutter
# battens, window frames, sills, window crosses, door planks.
BEVEL_KEEP.update({p: 0 for p in ("Volet_Barre", "Dormant", "Appui", "Croisillon", "Porte_Planche")})
# The steps keep their round corners (modelled) but not the soft top edge.
BEVEL_KEEP["Marche"] = 0
# Faces the camera (above the ground) never sees: the undersides of the tiles
# and the backs of the wall stones.
CULL = {"Tuile": ("down", 0.3), "Pierre": ("inward", 0.7), "Angle": ("inward", 0.7)}
LEVEL = os.environ.get("GOB_LEVEL", "light")
if LEVEL == "light":
    # Closer to the source: rounder tiles, every bevel keeps two segments.
    DECIMATE["Tuile"] = 0.5
    BEVEL_KEEP.update({p: 2 for p in ("Angle", "Pierre", "Faitiere", "Marche", "Jambage", "Linteau_Porte",
                                      "Volet_Panneau", "Cheminee_Bande")})
elif LEVEL == "heavy":
    # Lighter: flatter ridge, rounder parts with fewer rings, one bevel segment
    # on the big masses too. The tiles stay as in medium: a harder collapse
    # shrinks their tips and opens gaps in the roof.
    DECIMATE.update({"Faitiere": 0.4, "Mitre": ("unsub", 1), "Oculus_Cadre": ("unsub", 2)})
    BEVEL_KEEP.update({"Mur": 1, "Cheminee": 1})
elif LEVEL != "medium":
    raise ValueError("GOB_LEVEL must be light, medium or heavy")
SETTINGS = dict(bevel_min=0.0, bevel_segments=1, bevel_keep=BEVEL_KEEP, decimate=DECIMATE,
                sharp_angle=50, share_cells=True, cull_hidden=0.02, cull_faces=CULL)
# The ivy was removed in the rework; the only leaves left belong to the bushes.
THIN = {}


BUSHES = [o.matrix_world.translation.copy() for o in bpy.data.collections["SOURCE"].all_objects
          if o.name.startswith("Buisson")]


def keep(o, index):
    if o.name.startswith("Feuille") and \
            any((o.matrix_world.translation - b).length < 0.6 for b in BUSHES):
        return False   # a leaf of a bush, which stays out with the bush
    step = next((v for k, v in THIN.items() if o.name.startswith(k)), 1)
    return index % step == 0


parts = sorted([o for o in bpy.data.collections["SOURCE"].all_objects
                if o.type == 'MESH' and not o.name.startswith(SKIP)], key=lambda o: o.name)
parts = [o for i, o in enumerate(parts) if keep(o, i)]
tex_dir = os.path.dirname(bpy.data.filepath)
info = game_copy(parts, NAME, LABEL, tex_dir, SETTINGS)
groups = {}
for k, v in info.pop("per_part").items():
    g = re.sub(r"[._]?\d+$", "", k)
    groups[g] = groups.get(g, 0) + v
cells = info.pop("cells")
print("GAME_COPY", info)
print("CELLS", len(cells), json.dumps(cells))
print("PER_GROUP", json.dumps(sorted(groups.items(), key=lambda x: -x[1])))
report = gob_check(NAME, budget=BUDGET)
print("SIZE_M", report.get("size_m"))
print("LEVEL", LEVEL)
if os.environ.get("GOB_OUT"):
    gob_export(NAME, os.environ["GOB_OUT"])
elif not os.environ.get("GOB_DRY"):
    gob_export(NAME, REPO + "/models/production/environment/%s.glb" % NAME)
    bpy.ops.wm.save_mainfile()
