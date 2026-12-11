"""Rebuild the game copy of EN_House_A (the plastic farmhouse) and export it.

Runs headless, so it never touches the Blender session someone has open:

    Blender -b models/source/environment/EN_House_A.blend --python models/scripts/build_en_house_a_game.py

The source (collection SOURCE, first copied from
exploration/house/maison_plastique.blend; models/source/ is now the source
of truth) is about 165,000 triangles in 2,400 parts: every stone, tile and ivy leaf is
its own object. Reduction plan (rules/blender-models.md section 12):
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
    # Hundreds of small parts: a collapse, the camera never sees their shape.
    "Tuile": 0.12, "Pierre": 0.25, "Angle": 0.25, "Chem_Pierre": 0.25,
    "Fleur_Boite": 0.04, "Epi": 0.3, "Clou": 0.3,
    "Oculus_Cadre": ("unsub", 1), "Oculus_Verre": ("unsub", 1),
}
for p in ("Volet_Planche", "Volet_Barre", "Dormant", "Linteau", "Appui", "Jardiniere", "Jambage",
          "Marche", "Arbaletrier", "Poteau", "Contrefiche", "Rive", "Sabliere", "Poutre_Egout",
          "Voligeage", "Oculus_H", "Oculus_V", "Croisillon", "Porte_Planche", "Chem_Chapeau",
          "Lanterne", "Penture"):
    DECIMATE[p] = PRE
# Collapsed parts lose their bevel first: it would only add triangles. The
# shutter planks and bars lose theirs too: 50 boxes, 5 mm bevels.
BEVEL_KEEP = {p: 0 for p, mode in DECIMATE.items() if not isinstance(mode, tuple)}
# Small trims too (5 to 15 mm bevels the game camera can't see): shutters,
# window frames, arch stones, jambs, sills.
BEVEL_KEEP.update({p: 0 for p in ("Volet_Planche", "Volet_Barre", "Dormant", "Claveau", "Jambage",
                                  "Appui", "Croisillon", "Porte_Planche")})
# Faces the camera (above the ground) never sees: the undersides of the tiles
# and the backs of the wall stones.
CULL = {"Tuile": ("down", 0.3), "Pierre": ("inward", 0.7), "Angle": ("inward", 0.7)}
SETTINGS = dict(bevel_min=0.0, bevel_segments=1, bevel_keep=BEVEL_KEEP, decimate=DECIMATE,
                sharp_angle=50, share_cells=True, cull_hidden=0.02, cull_faces=CULL)
# The ivy is about 750 two-quad leaves (the rest belong to the bushes): keep one in three.
THIN = {"Feuille": 3}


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
if not os.environ.get("GOB_DRY"):
    gob_export(NAME, REPO + "/models/production/environment/%s.glb" % NAME)
    bpy.ops.wm.save_mainfile()
