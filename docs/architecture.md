# Architecture de Projet Gob

Ce document explique comment le jeu et le dépôt sont construits, pour quelqu'un qui connaît le jeu mais pas le code. Il couvre :

1. [L'architecture globale du projet](#1-larchitecture-globale-du-projet) : le monorepo, les modèles, les outils, la manette, la borne.
2. [L'architecture du code du jeu](#2-larchitecture-du-code-du-jeu) : qui fait quoi, et ce qui se passe à chaque image.
3. [Le matériau plastique](#3-le-matériau-plastique) : comment les modèles obtiennent leur look de jouet brillant.
4. [Le pis, son rig et le côté bouncy](#4-le-pis-son-rig-et-le-côté-bouncy), et [la position du pouce](#45-la-position-du-pouce-pas-de-raycasting).
5. [Les optimisations](#5-les-optimisations) : ce qui a été fait (PR 46 et autour) et comment.

État décrit : la branche `main` du 18 décembre 2026 (après les PR 47, 48 et 49). Les diagrammes sont en Mermaid : GitHub les dessine directement.

---

## 1. L'architecture globale du projet

### 1.1 Vue d'ensemble

Le dépôt est un **monorepo pnpm** : plusieurs petits projets JavaScript dans un même dépôt, qui partagent les mêmes versions de dépendances (le `catalog` de `pnpm-workspace.yaml`). Un seul `pnpm install` à la racine installe tout.

```mermaid
flowchart LR
    subgraph Art["Art 3D"]
        BLEND["models/source<br/>fichiers .blend"]
        SCRIPTS["models/scripts<br/>build_*_game.py<br/>gob_game_copy.py, gob_check.py"]
        GLB["models/production<br/>fichiers .glb"]
        BLEND --> SCRIPTS --> GLB
    end

    subgraph Packages["packages/ : code partagé"]
        PLASTIC["@gob/plastic<br/>PlasticLook, PlasticGrain,<br/>StudioLighting, looks/*.look.json"]
        POST["@gob/post<br/>PostFx, game.post.json"]
    end

    subgraph Apps["apps/"]
        GAME["@gob/game<br/>le jeu de traite<br/>+ storybook des zones"]
    end

    subgraph Tools["tools/ : outils de dev"]
        TUNER["plastic-tuner<br/>régler les looks"]
        COMPRESS["glb-compress<br/>compresser un .glb"]
    end

    subgraph Hardware["Matériel"]
        ARDUINO["controller/<br/>firmware Arduino<br/>laser + pression"]
        AXIS["Borne Axis<br/>axis-api"]
    end

    subgraph Quality["Tests et équilibrage"]
        VITEST["Vitest<br/>logique pure"]
        BOTS["tests/mini-game<br/>bots Python, analyse des logs"]
    end

    GLB --> GAME
    GLB --> TUNER
    GLB <--> COMPRESS
    PLASTIC --> GAME
    PLASTIC --> TUNER
    PLASTIC --> COMPRESS
    TUNER -- "écrit looks/*.look.json" --> PLASTIC
    POST --> GAME
    ARDUINO -- "Web Serial, USB" --> GAME
    AXIS -- "boutons, joysticks" --> GAME
    GAME -- "logs de parties" --> BOTS
    VITEST -.-> GAME
    VITEST -.-> PLASTIC
```

### 1.2 Les dossiers

| Dossier | Ce qu'il contient | Commande |
|---|---|---|
| `apps/game/` | Le jeu (three.js, TypeScript, Vite) et son storybook des zones | `pnpm start:game`, `pnpm start:storybook` |
| `packages/plastic/` | Le look plastique, la lumière studio, le grain, les fichiers de look | (importé par le jeu et les outils) |
| `packages/post/` | Post-processing (bloom, étalonnage, vignette), **éteint** dans le jeu | (importé par le jeu) |
| `tools/plastic-tuner/` | Régler le look plastique d'un modèle et l'enregistrer dans le dépôt | `pnpm start:tools-plastic-tuner` (port 5174) |
| `tools/glb-compress/` | Comparer plusieurs versions compressées d'un `.glb` et en choisir une | `pnpm start:tools-glb-compress` (port 5176) |
| `models/source/` | Les fichiers Blender (source belle + copie de jeu) | |
| `models/scripts/` | Scripts Python Blender qui fabriquent, vérifient et exportent la copie de jeu | |
| `models/production/` | Les `.glb` que le jeu charge (générés, jamais édités à la main) | |
| `controller/` | Le firmware Arduino de la manette anneau | |
| `tests/mini-game/` | Bots Python, logs de parties, rapport d'équilibrage | `pnpm sim:game`, `pnpm analyze:game` |
| `exploration/` | Prototypes (herbe, main FPS…) | |
| `rules/` | Les règles : dev, modèles Blender, style visuel | |
| `decision-log.md` | Chaque décision du projet, datée | |
| `journey/` | Un journal par jour : ce qui a été fait et comment | |
| `docs/` | Pages pour la présentation (workflow, décisions, ce document) | |

Règle d'or du monorepo : du code dont le jeu **et** un outil ont besoin va dans `packages/`, jamais copié.

### 1.3 Du Blender au jeu

Chaque modèle existe en deux versions dans son `.blend` : la **source** (belle, beaucoup de pièces, cinq matériaux « rôles ») et la **copie de jeu** (une seule mesh, un seul matériau, budget de triangles). Un script fabrique la copie à partir de la source, la vérifie et l'exporte. On ne modifie jamais la copie à la main.

```mermaid
flowchart TD
    A["Source Blender<br/>collection SOURCE<br/>5 rôles de matériau, bevels, détails"] --> B["build_ASSET_game.py<br/>réglages propres à l'asset"]
    B --> C["gob_game_copy.py<br/>copie, réduit les triangles,<br/>joint en une mesh"]
    C --> D["Bake des matériaux en palette 16x16<br/>T_Name_BaseColor : couleur<br/>T_Name_ORM : rugosité, métal<br/>T_Name_Coat : vernis"]
    D --> E["gob_check.py<br/>unités, nom, budget, UV, textures<br/>PASS ou FAIL"]
    E --> F["Export .glb<br/>models/production/categorie/"]
    F --> G{"Asset fini ?"}
    G -- "non" --> H["On garde l'export brut,<br/>facile à inspecter"]
    G -- "oui, sur demande" --> I["glb-compress<br/>meshopt, quantize, simplify<br/>on choisit une version"]
    I --> F
    F --> J["Le jeu l'importe avec Vite ?url<br/>apps/game/src/common/sources.ts"]
```

Points importants :

- **Échelle** : 1 unité Blender = 1 mètre = 1 unité three.js. Export en +Y vers le haut.
- **Palette** : chaque pièce de la copie de jeu a ses UV écrasés dans **une case** d'une texture 16x16. Toute la couleur d'une pièce, sa rugosité et son vernis dépendent donc de sa case. C'est ce qui rend possible le look plastique réglable en code (section 3).
- **Jamais de copie dans `public/`** : le jeu importe les `.glb` directement depuis `models/production/` (`import url from '…/CH_Cow_A.glb?url'`), Vite les sert en dev et les copie dans le build.
- **Compression** : jamais automatique. Le loader du jeu a le décodeur Meshopt, donc un `.glb` compressé par l'outil se charge sans rien changer.

### 1.4 Manette, borne et hébergement

```mermaid
flowchart LR
    subgraph Manette["Manette anneau d'Émilien"]
        LASER["Laser VL53L0X<br/>distance de l'anneau, mm"]
        FSR["Capteur de pression<br/>A0"]
        UNO["Arduino UNO R4<br/>paf_controller.ino"]
        LASER --> UNO
        FSR --> UNO
    end

    UNO -- "USB, 115200 bauds<br/>type:alternative__pressure:…__position:…" --> SERIAL

    subgraph Jeu["Jeu dans le navigateur"]
        SERIAL["SerialLink.ts<br/>Web Serial, ping/ready,<br/>reconnexion auto"]
        PROTO["serialProtocol.ts<br/>parse + calibration<br/>mm vers 0..1"]
        INPUT["Input.ts<br/>souris, Espace ou manette<br/>vers pos et press"]
        CAB["CabinetInput.ts<br/>axis-api : joystick 1, A1<br/>+ touches clavier de secours"]
        SERIAL --> PROTO --> INPUT
    end

    AXIS["Borne Axis<br/>joysticks, boutons"] --> CAB
```

- **Manette** : le laser mesure où est l'anneau le long du tube (environ 30 mm en haut, 110 mm en bas), le capteur mesure la pression. L'Arduino n'envoie une ligne que si une valeur a assez changé. Le jeu la lit par Web Serial (Chrome, Edge). La souris et Espace marchent tant que la manette n'a rien envoyé.
- **Borne Axis** : sur `main`, `CabinetInput.ts` lit le joystick 1 et le bouton A1 via `axis-api` (menu, pause, passer l'onboarding). Chaque contrôle de la borne a une touche clavier pour tester sur ordinateur.
- **Pas encore sur `main`** : la [PR 44](https://github.com/emilien-vivier/gobelins-gamejam-2026/pull/44) (encore ouverte) ajoute `Cabinet.ts` (la manette passe par le lanceur de la borne au lieu de Web Serial, bouton Home, veille) et l'hébergement sur **Netlify** (`netlify.toml` : `pnpm build:game`, publie `apps/game/dist`). La borne charge le jeu depuis son URL https publique.

### 1.5 Tests, équilibrage et mémoire du projet

- **Vitest** sur la logique pure seulement, à côté du code (`apps/game/src/tests/`, `packages/*/src/tests/`, `tools/*/tests/`). `pnpm test` à la racine lance tout.
- **Bots** : `src/sim/` joue des parties sans rendu (`pnpm sim:game`), à trois niveaux de joueur. Chaque vraie partie est loguée (`GameLog.ts`, en dev dans `tests/mini-game/logs/`). `pnpm analyze:game` (Python) fait le rapport d'équilibrage à partir des deux.
- **Mémoire** : `decision-log.md` (le *quoi*, une ligne datée par décision), `journey/` (le *comment*, un récit par jour), `rules/` (comment on travaille). Chaque PR qui change un comportement met à jour les trois si besoin (règle W4).

---

## 2. L'architecture du code du jeu

### 2.1 Les grandes pièces

Le jeu suit un schéma classique « Experience » : un objet central crée les utilitaires partagés (taille de fenêtre, horloge, caméra, rendu, chargement), attend que tout soit prêt, puis construit un **monde** et le fait tourner à chaque image. Chaque objet garde ses valeurs réglables (`params`) et son dossier dans le panneau de debug (lil-gui, touche H).

```mermaid
flowchart TD
    MAIN["main.ts"] --> EXP["Experience<br/>scène, boucle, redimensionnement"]
    SB["storybook/main.ts"] --> EXP

    EXP --> SIZES["Sizes<br/>taille fenêtre"]
    EXP --> TIME["Time<br/>la boucle 'tick'"]
    EXP --> HELP["Helpers<br/>panneau lil-gui"]
    EXP --> CAM["Camera<br/>cadrage, shake, punch de FOV"]
    EXP --> REND["Renderer<br/>WebGPURenderer + PostFx"]
    EXP --> RES["Ressources<br/>charge les .glb"]

    EXP -- "crée une fois prêt" --> WORLD["World<br/>classe de base"]
    WORLD --> MW["MilkingWorld<br/>la scène de traite partagée"]
    MW --> GW["GameWorld<br/>le jeu"]
    MW --> SW["StorybookWorld<br/>une zone à la fois"]

    MW --> STATION["MilkingStation<br/>pis, tétine, main, gouttes, seau, icônes"]
    MW --> COW["Cow<br/>cachée par défaut"]
    MW --> SCEN["Scenery<br/>sol, clôture, ferme<br/>cachés par défaut"]
    MW --> BACK["DifficultyBackdrops<br/>+ StudioBackdrop"]
    MW --> MOOD["MoodLighting<br/>lumière par fond"]
    MW --> QUAL["Quality<br/>qualité adaptative"]
    MW --> INPUT["Input<br/>souris, Espace, manette"]
    MW --> PIECE["Piece x 8<br/>un .glb + son PlasticLook<br/>tous chargés, pas tous visibles"]

    STATION --> BOUNCE["UdderBounce<br/>ressorts"]
    STATION --> TEAT["MilkedTeat<br/>tétine remodelée"]
    STATION --> HAND["RiggedHand<br/>bras, IK 2 os"]
    STATION --> DROPS["MilkDropsGpu / Cpu"]
    STATION --> GRAIN["PlasticGrain"]
    STATION --> ICONS["ZoneIcons"]

    GW --> LOGIC["game/logic.ts<br/>les règles, pures"]
    GW --> AUDIO["GameAudio"]
    GW --> REW["Rewards"]
    GW --> HUD["Hud, PointsFlyers,<br/>TierBadge, StreakBadge, StressFrame"]
    GW --> TITLES["TitleCards"]
    GW --> MENU["Menu, Onboarding"]
    GW --> CABIN["CabinetInput"]
    GW --> LOG["GameLog"]
```

**Ce qu'on voit vraiment en jeu.** Par défaut, le fond est le fond studio rose avec les fonds de difficulté d'Émilien (`studioBackground: true` dans `MilkingWorld`). Dans ce mode, la scène 3D visible ne contient que :

- le pis riggé `PR_Udder_B` (sa tétine avant droite est la tétine traitée) ;
- le bras `CH_Hand_A` ;
- le jet et les gouttes de lait ;
- les lumières (studio + ambiance du fond).

Le fond (images, carte de titre, couche arrière du GO!) n'est pas un objet 3D : c'est le `backgroundNode` de la scène, un shader dessiné derrière tout. Les icônes des zones, le score, les badges, le menu sont en DOM par-dessus le canvas.

Sont **chargés mais cachés** : la vache `CH_Cow_A`, le décor `Scenery` (sol vert, rangée de `PR_Fence_A`, ferme `EN_House_A`), le seau `PR_MilkBucket_A` (caché sur le fond rose), l'anneau `PR_MilkRing_A` (caché, il ne sert que de tolérance), l'ancien pis `PR_Udder_A` et sa tétine `PR_Teat_A` (remplacés par le pis riggé). La vache et le décor ne réapparaissent qu'en décochant « pink studio background » dans le panneau de debug (dossier « background ») : c'est le décor de ferme d'avant le fond rose.

La séparation la plus importante :

- **`game/logic.ts`** contient **toutes les règles** (zones, combo, stress, paliers de vitesse, modes, score) sans DOM ni three.js. C'est un objet `State` et une fonction `update(state, controls, dt)` qui renvoie une liste d'**événements** (`zoneHit`, `zoneMiss`, `stressUp`, …). C'est ce qui est testé, et ce que les bots jouent sans rendu.
- Tout le reste **montre** l'état : la scène 3D, les sons, le HUD en DOM, les récompenses. Ils lisent `State` et réagissent aux événements, ils ne changent pas les règles.
- **`common/gameConfig.ts`** regroupe toutes les valeurs de gameplay (`GAME_CONFIG`, `QUALITY_CONFIG`, `REWARDS_CONFIG`…), chacune avec un réglage dans le panneau de debug.

### 2.2 Le démarrage

```mermaid
sequenceDiagram
    participant Page as index.html
    participant Exp as Experience
    participant Res as Ressources
    participant Rend as Renderer
    participant GW as GameWorld
    Page->>Exp: new Experience(canvas, GameWorld)
    Exp->>Rend: new WebGPURenderer, init()
    Exp->>Res: startLoading() des 9 .glb
    Res-->>Exp: 'ready' (tous chargés)
    Rend-->>Exp: ready (backend GPU prêt)
    Note over Exp: la lumière construit sa carte d'environnement sur le GPU, donc on attend les deux
    Exp->>GW: createWorld(experience)
    GW->>GW: Pieces + PlasticLook, MilkingStation, Cow, fonds, lumières, Quality
    GW->>GW: newGame() puis menu.open('title')
    Exp->>Rend: setAnimationLoop(time.tick)
```

### 2.3 Une image du jeu

À chaque image (`Time` émet `tick`), `Experience.update()` appelle `world.update()` puis `renderer.update()`. Dans `GameWorld.update()` :

```mermaid
sequenceDiagram
    participant T as Time
    participant GW as GameWorld
    participant In as Input
    participant L as logic.update
    participant A as GameAudio
    participant R as Rewards
    participant MW as MilkingWorld.stage
    participant H as Hud
    participant Re as Renderer
    T->>GW: tick
    alt un écran est ouvert : titre, menu, pause
        GW->>MW: stage(S, 0, []) le jeu reste figé derrière
    else en jeu
        GW->>In: sample() donne pos 0..1 et press 0..1
        GW->>L: update(S, controls, dt)
        L-->>GW: événements zoneHit, zoneMiss, stressUp…
        GW->>A: play(événements), slide, squirt, hold
        GW->>R: update : intensité, hit-stop, bursts de gouttes
        GW->>MW: stage(S, dt vu, événements, fx)
        MW->>MW: Quality, fonds, lumières, caméra, vache, MilkingStation
        GW->>H: update(S, événements) score, badges, cadre de stress
    end
    T->>Re: render (PostFx éteint, dessin direct)
```

Note : `stage()` reçoit un `dt` « vu » par les récompenses. Pendant un hit-stop (gel de 30 à 180 ms), les règles continuent mais l'image reste figée.

### 2.4 Les fichiers principaux

| Dossier | Rôle |
|---|---|
| `Experience.ts` | Relie tout, possède la scène et la boucle |
| `worlds/` | `MilkingWorld` (scène partagée), `GameWorld` (le jeu), `StorybookWorld` (storybook) |
| `game/` | Les règles pures (`logic.ts`, `rewards.ts`, `menu.ts`, `serialProtocol.ts`) et le log des parties |
| `objects/` | Tout ce qui est en 3D : station de traite, pis, main, vache, décor, fonds, récompenses |
| `ui/` | Les surcouches DOM : HUD, badges, titres, menu, onboarding, icônes des zones |
| `audio/` | Tous les sons |
| `utils/` | Caméra, rendu, chargement, entrées, Web Serial, borne, qualité, horloge, panneau de debug |
| `sim/` | Les bots qui jouent sans rendu |
| `tests/` | Vitest |

---

## 3. Le matériau plastique

### 3.1 L'idée

Les modèles exportés sont volontairement « bêtes » : **une mesh, un `MeshPhysicalMaterial`, une texture de couleur 16x16**, où chaque pièce occupe une case. Tout le côté « jouet en plastique brillant » est ajouté **en code**, par `PlasticLook` (`packages/plastic/src/PlasticLook.ts`), à partir d'un **fichier de look** JSON par asset (`packages/plastic/src/looks/<Asset>.look.json`).

Pourquoi : on peut régler la brillance de chaque pièce en direct (dans le tuner ou le panneau de debug) sans repasser par Blender, et on peut couper les effets coûteux (vernis) sur une machine lente.

### 3.2 Le fichier de look

Il contient quatre blocs :

- **`palette`** : la grille 16x16 qui dit à quel **rôle** appartient chaque case (`roleGrid`, une lettre par case, et `roleKeys` qui traduit la lettre en nom de rôle, par exemple `A` = `m_rose`).
- **`roles`** : pour chaque rôle, `roughness`, `metalness`, `clearcoat` (le vernis), `clearcoatRoughness`, `specular`, `sheen` (un léger voile chaud qui imite la translucidité).
- **`global`** : des multiplicateurs pour tout l'asset (plus ou moins de vernis, de rugosité…), la couleur du sheen, et `cheap` (le mode économique).
- **`scene`** : la lumière sous laquelle le look a été réglé : tone mapping, exposition, carte d'environnement (couleurs horizon, ciel, sol, softboxes), soleil.

### 3.3 Ce qui se passe au chargement

```mermaid
flowchart TD
    GLB[".glb<br/>MeshPhysicalMaterial<br/>+ BaseColor 16x16"] --> PIECE["Piece('PR_Udder_B')"]
    LOOK["PR_Udder_B.look.json"] --> PL["new PlasticLook(config)"]
    PIECE --> PL

    PL --> BAKE["bake.ts : bakePlastic()<br/>pour chaque case 16x16,<br/>lit le rôle et ses valeurs"]
    BAKE --> T1["ormTex : G rugosité, B métal"]
    BAKE --> T2["coatTex : R vernis, G rugosité du vernis"]
    BAKE --> T3["specTex : A spéculaire"]
    BAKE --> T4["sheenTex : RGB teinte du sheen"]

    PL --> APPLY["apply(objet)<br/>remplace chaque matériau par un<br/>MeshPhysicalNodeMaterial"]
    T1 --> APPLY
    T2 --> APPLY
    T3 --> APPLY
    T4 --> APPLY
    APPLY --> OUT["outputNode : tone mapping du look<br/>sur ce matériau seulement"]
```

En détail :

1. **Bake** (`bake.ts`, testé) : pour chacune des 256 cases, on trouve son rôle et on écrit ses valeurs dans **quatre minuscules textures 16x16** (`DataTexture`, filtrage `Nearest` pour que chaque case reste nette). C'est le même calcul que l'artefact « Plastic look tuner » d'origine, porté tel quel.
   - ORM : R = occlusion (toujours 1), G = rugosité, B = métal. C'est le format que glTF et three.js attendent.
   - Coat : R = poids du vernis, G = rugosité du vernis.
   - Spec : A = spéculaire / 2 (le matériau a `specularIntensity = 2`, donc on peut aller de 0 à 2).
   - Sheen : la teinte chaude × la quantité de sheen du rôle.
2. **Apply** : le loader glTF donne un `MeshPhysicalMaterial` classique. `PlasticLook` le remplace par sa version « node » (`MeshPhysicalNodeMaterial`, nécessaire pour le moteur WebGPU et pour le tone mapping par matériau), copie ses propriétés, puis branche les quatre textures : `roughness = 1` et `metalness = 1` multipliés par la texture donnent la valeur de la case.
3. **Tone mapping par matériau** : le moteur, lui, n'a **pas** de tone mapping (décision du projet, pour garder les fonds, l'UI et le lait tels quels). Mais un look a été réglé sous un tone mapping (AgX pour le tracteur). Donc on l'applique **dans la sortie du matériau** (`outputNode = toneMapping(AgX, exposure, output)`), sur les pièces plastiques seulement. Le pis rigide `PR_Udder_B` est en `None` (le look brillant non tone-mappé qu'Émilien a validé).
4. **Mise à jour live** : tout changement dans le panneau appelle `look.update()`, qui re-bake les quatre textures (256 pixels, quasi gratuit). Seul le fait d'allumer ou éteindre le vernis ou le sheen recompile le shader.

### 3.4 Le mode économique (`cheap`)

`plasticFeatures()` regarde si un rôle a vraiment du vernis ou du sheen. Si non, ou si `cheap` est vrai, il met `clearcoat = 0` et `sheen = 0` sur le matériau : three.js retire alors **toute la branche du shader** correspondante (une deuxième couche de reflet en moins). Pour ne pas perdre tout le flou du vernis, `cheapCoatToRoughness` en reporte une partie dans la rugosité de base. C'est ce que la qualité « low » utilise (section 5).

### 3.5 La lumière : StudioLighting et les ambiances par fond

`StudioLighting` reconstruit la lumière du bloc `scene` d'un look :

- une **carte d'environnement** douce (`studioEnv.ts`) : un dôme en dégradé horizon → ciel → sol plus trois softboxes (clé chaude, fill froid, contre-jour chaud). Ce sont elles qui dessinent les longs reflets typiques du plastique. Elle est rendue une fois en **PMREM** (la version pré-floutée que three.js utilise pour les reflets selon la rugosité) ;
- un **soleil** chaud, un **fill ciel** froid de derrière, un **rebond** chaud d'en dessous.

Dans le jeu, `MoodLighting` pilote cette lumière selon le **fond de difficulté** affiché (`moods.ts`) : couleur et force de la clé, un contre-jour à la couleur d'accent du fond, un rebond à sa couleur dominante, et les couleurs que le plastique reflète. Pendant le fondu entre deux fonds, les lumières suivent à chaque image, mais la carte d'environnement n'est refaite qu'en **6 étapes** (`envSteps`) parce qu'elle coûte cher à reconstruire.

### 3.6 Le grain plastique

`PlasticGrain` (`packages/plastic/src/PlasticGrain.ts`) ajoute un grain fin sur le pis, la tétine et le bras, vus de près.

Problème : les UV des assets sont écrasés dans des cases de palette, donc une normal map classique en UV ne peut pas se répéter dessus. Solution :

```mermaid
flowchart LR
    N["grainNoise.ts<br/>bruit de valeur 512x512<br/>généré au démarrage, pas de fichier"] --> TRI["Échantillonnage triplanaire<br/>sur positionGeometry :<br/>la position de repos,<br/>avant le skinning"]
    TRI --> H["hauteur du grain"]
    H --> BUMP["dérivées écran dFdx, dFdy<br/>vers une perturbation de normale<br/>la même maths que le bump map de three.js"]
    H --> RUF["petite variation de rugosité"]
    BUMP --> M["normalNode et clearcoatNormalNode<br/>du matériau"]
    RUF --> M2["roughnessNode et clearcoatRoughnessNode"]
```

- **Triplanaire** : la texture est projetée selon les trois axes et mélangée selon la normale, donc pas besoin d'UV.
- **Sur la position de repos** : le grain reste collé à la peau quand le pis ou le bras se déforment (skinning), au lieu de « glisser ».
- `tick()` met à jour l'échelle du mesh chaque image pour que le grain garde sa taille en mètres même quand le pis est agrandi.
- Force, échelle et rugosité sont des uniforms (réglables sans recompiler). Seul on/off recompile.

### 3.7 Le post-processing

`@gob/post` (bloom, étalonnage, vignette) existe mais son preset `game.post.json` est **éteint** : `PostFx.render()` dessine alors la scène directement sur le canvas, sans passe supplémentaire.

---

## 4. Le pis, son rig et le côté bouncy

### 4.1 Le modèle

`PR_Udder_B` est le pis rose d'Émilien, riggé, quatre tétines (environ 2 900 triangles). Ses os : `root` → `belly` → `teat_F_L`, `teat_B_L`, `teat_F_R`, `teat_B_R`. Il n'a pas d'animation : c'est le code qui le fait bouger. Le joueur trait sa tétine **avant droite** (`teat_F_R`). La vache a son propre pis modélisé, caché en retirant ses triangles de l'index de la mesh, et l'ancien pis `PR_Udder_A` reste disponible dans le panneau (« udder »).

### 4.2 La hiérarchie dans la scène

```mermaid
flowchart TD
    RIG["rig<br/>accroché sous le ventre, rigScale 0.85"] --> PIVOT["udderPivot<br/>pivot en haut du pis<br/>ÉCHELLE et INCLINAISON animées par les ressorts"]
    PIVOT --> UB["PR_Udder_B, SkinnedMesh<br/>scale 0.55, turn 45°, lift"]
    UB --> BONES["os root > belly > teat_F_R…"]
    RIG --> RING["ringGroup<br/>l'anneau, caché : sert de tolérance"]
    RIG --> HANDG["hand.group<br/>le bras CH_Hand_A"]
    RIG --> DROPS["gouttes de lait, jet"]
```

Le pis est mis à l'échelle autour de son **sommet** (le pivot est au ventre), donc quand il s'écrase il s'écrase vers le haut, comme un vrai pis accroché.

### 4.3 Le côté bouncy : deux ressorts amortis

Le rebond n'est **pas** une simulation physique des os : c'est `UdderBounce` (`apps/game/src/objects/udder/UdderBounce.ts`), deux **ressorts amortis** très simples, des nombres, qu'on applique à tout le pis :

- un ressort **d'écrasement** `s` : le pis se tasse en hauteur et s'élargit (`scaleY = 1 − squash·s`, `scaleXZ = 1 + 0.6·squash·s`, le volume reste à peu près constant) ;
- un ressort **de balancement** `w` : le pis s'incline sur le côté (`tilt = sway·w`, en radians).

```mermaid
flowchart LR
    subgraph Causes["Ce qui donne un coup"]
        HIT["zone validée<br/>hitKick 2.2<br/>perfectKick 3.2<br/>× bounce des récompenses"]
        STRESS["zone ratée, stress<br/>stressKick 5"]
        FLOW["lait qui coule<br/>sinus continu<br/>flowDrive 14, flowFreq 24"]
    end
    HIT --> K["kick(amount)<br/>vitesse += amount<br/>balancement ± 0.6·amount"]
    STRESS --> K
    K --> SPR["Ressorts amortis<br/>a = −stiffness·x − damping·v + drive<br/>stiffness 150, damping 6<br/>pas de 8 ms max"]
    FLOW --> SPR
    SPR --> OUT["udderPivot.scale = scaleXZ, scaleY, scaleXZ<br/>udderPivot.rotation.z = tilt"]
    OUT --> FOLLOW["L'anneau, la main et le point de sortie du lait<br/>suivent l'inclinaison"]
```

- Chaque `zoneHit` donne un coup (plus fort si parfait, et multiplié par l'intensité des récompenses : jusqu'à ×1.7). Chaque `stressUp` donne un gros coup. Tant que le lait coule, un sinus rapide fait trembler le pis.
- L'intégration se fait en petits pas (8 ms max) pour rester stable même si une image est longue.
- Les **zones cibles ne bougent pas** quand le pis se balance : seul l'affichage suit, pour que le jeu reste juste.
- Tous les réglages sont dans le panneau : **udder › bounce** (stiffness, damping, squash, sway, kicks, flow).

### 4.4 La tétine traitée et la main

La tétine `teat_F_R` est remodelée par `MilkedTeat` (`objects/udder/MilkedTeat.ts`) :

1. Au chargement, son os est remis **droit vers le bas** (il était modélisé penché) pour que l'anneau glisse le long.
2. On repère tous les sommets influencés par cet os, et pour chacun : sa hauteur le long de l'os, son décalage par rapport à l'axe, et son **poids de skinning**.
3. À chaque image, `shape()` réécrit ces sommets **dans la pose de repos** (avant le skinning) : la tétine est **allongée** (seul le fût s'étire, le bout arrondi garde sa forme), **affinée** et rendue plus régulière (`teatWidth`, `teatEven`), et **pincée** sous la main quand on presse (une bosse gaussienne `pinch × press`, sur `pinchLength`).
4. Chaque changement est pondéré par le poids de skinning, donc il se fond dans le pis. Les normales sont transformées avec la même déformation (pas recalculées à partir des triangles, ce qui faisait des vaguelettes).

Comme on travaille dans la pose de repos, l'os reste libre et le skinning plus le ressort s'appliquent par-dessus.

Le **bras** (`RiggedHand`) est le `CH_Hand_A` riggé d'Émilien, dans sa pose de traite. La main garde son angle et glisse le long de la tétine ; le coude plie par une **IK à deux os** (bras, avant-bras) et l'épaule ne suit qu'à moitié. Les doigts passent de la pose « ouverte » à la pose « traite », un peu plus serrée quand on presse, et la paume suit la tétine quand elle s'amincit.

### 4.5 La position du pouce : pas de raycasting

Il n'y a **aucun raycast** dans le jeu. On fait l'inverse : on **projette à l'écran** deux points 3D connus et on interpole entre eux.

```mermaid
sequenceDiagram
    participant M as Souris
    participant In as Input
    participant St as MilkingStation
    participant Cam as Camera
    participant L as logic
    In->>St: tubeScreenRange()
    St->>Cam: toScreen(point du haut de la course, pos 0)
    St->>Cam: toScreen(point du bas de la course, pos 1)
    Cam-->>In: y0 et y1 en pixels écran
    M->>In: mousemove clientY
    In->>In: pos = (clientY − y0) / (y1 − y0), borné à 0..1
    In->>L: sample() pos et press
    L->>St: S.pos lissé
    St->>St: ringY = pointRigY(pos) = ringRigY(pos) + pointLift
    St->>St: main posée à ringRigY(pos), soit pointLift sous le point
```

- La position du joueur est **un seul nombre de 0 à 1** le long de la tétine (0 = haut de la course, 1 = juste au-dessus du bout). Les règles ne connaissent que ce nombre.
- **Souris** : `Input.ts` met la hauteur de la souris à l'échelle entre les deux ordonnées projetées (`MilkingStation.onTeat()` via `camera.toScreen`), donc la souris tombe pile sur la tétine quelle que soit la taille de la fenêtre.
- **Manette** : la distance du laser (30 à 110 mm par défaut, calibrable) est directement mise à l'échelle en 0..1 (`serialProtocol.ts`, `mapPosition`).
- **Le pouce** : le point de clic (l'anneau, les icônes des zones) est placé `pointLift` (0.1 unité de design, valeur d'Émilien) **au-dessus** du milieu de la main. La main est posée par l'IK à la position, et son pouce, en haut du poing, tombe sur le point.
- **Tolérance cachée** : la hauteur de l'anneau (caché, `ringHeight` 2.69) élargit chaque zone. Un point compte s'il est dans la zone plus la demi-hauteur de l'anneau (`State.grace`). Le panneau « first-person hand › aim preview » dessine cette tolérance (vert dedans, rouge dehors).

---

## 5. Les optimisations

### 5.1 Comment on a mesuré

Un audit du 17 décembre a mesuré le coût de chaque élément dans Chromium sans écran, avec le rendu logiciel (swiftshader), en 960x540, jeu en pause. Les millisecondes absolues ne valent pas pour une vraie carte graphique, mais **les rapports** disent ce qui coûte :

| Configuration | ms par image (swiftshader) |
|---|---|
| Base | 205 |
| Sans ombres | 182 |
| Sans grain | 165 |
| Looks « cheap » (sans vernis) | 169 |
| Cheap + fond sans images | 83 |
| Pixel ratio 2 au lieu de 1 | 533 (×2.6) |
| Tout en bas + demi-résolution | 60 |

Les gros coûts : le nombre de pixels, le fond qui lisait toutes ses images à chaque pixel, le vernis et le grain, les ombres, les 1 024 gouttes dessinées en permanence.

### 5.2 Ce qui a été fait

```mermaid
flowchart TD
    subgraph Gratuits["Même rendu, moins cher"]
        BG["Fond : n'échantillonne que<br/>les images visibles"]
        DR["Gouttes GPU : ne dessine que<br/>les cases utilisées"]
        WOFF["Police en woff2<br/>744 Ko vers 76 Ko"]
    end
    subgraph Choix["Décision d'Émilien"]
        SH["Plus d'ombres du tout"]
    end
    subgraph Niveaux["Qualité adaptative"]
        PR["Pixel ratio plafonné"]
        GR["Grain on/off"]
        CC["Vernis on/off"]
    end
```

#### Le pixel ratio plafonné

Sur un écran Retina, le navigateur annonce 2 pixels réels par pixel CSS, donc 4 fois plus de pixels à calculer. Le coût d'une image suit le **carré** du ratio (×2.6 mesuré de 1 à 2). `Renderer.params.maxPixelRatio` le plafonne à **1.5** en qualité haute : encore net sur un Retina, et **sans effet** sur un écran à 1 (la borne, la plupart des écrans PC).

#### Le fond de difficulté

Le fond (`DifficultyBackdrops.ts`) est un shader TSL qui dessine l'image du mode derrière la scène. Avant, il lisait les quatre images (deux fois) et la carte de titre **pour chaque pixel, à chaque image**, puis les multipliait par 0 si elles n'étaient pas visibles. Maintenant chaque lecture est dans un `If(...)` sur un uniform : on ne lit que l'image affichée, deux pendant la glissade, et la carte de titre seulement quand elle est là. Le résultat est identique au pixel près.

#### Les gouttes de lait sur le GPU

```mermaid
flowchart LR
    CPU["CPU, une fois par image<br/>quelques nombres : où, combien,<br/>vitesse, taille"] --> SPAWN["Compute shader spawn<br/>réinitialise seulement les cases<br/>start..start+count de l'anneau"]
    SPAWN --> MOVE["Compute shader move<br/>gravité, sol, taille 0 une fois tombée"]
    MOVE --> BUF["Buffers GPU<br/>positions, vitesses<br/>1 024 cases"]
    BUF --> DRAW["1 InstancedMesh<br/>1 seul draw call<br/>object.count = cases utilisées"]
```

- Avant (PR 45) : un mesh par goutte, mis à jour en JavaScript (environ 12 µs par goutte visible et par image).
- Maintenant (`MilkDropsGpu.ts`) : positions et vitesses vivent dans des buffers GPU, deux compute shaders les créent et les déplacent, un seul `InstancedMesh` les dessine en **un seul appel**. Coût mesuré : quasiment constant, 0.1 à 0.3 ms, quel que soit le nombre.
- Les cases sont utilisées **en anneau** : une nouvelle goutte prend la case suivante, la plus vieille est recyclée.
- PR 46 : avant, les 1 024 gouttes × 80 triangles (82 000 triangles) étaient dessinées à chaque image même sans lait. Maintenant `object.count` suit la plus haute case utilisée, et 4 s après la dernière goutte l'anneau repart à 0 et **rien** n'est dessiné.
- Si le GPU ne sait pas faire de compute shader, le jeu repasse tout seul aux gouttes CPU (même rendu). Marche aussi en WebGL 2 (three.js fait le compute par transform feedback).

#### Plus d'ombres

Émilien a décidé que le jeu n'en avait pas besoin. Le shadow map du moteur est éteint, rien ne projette ni ne reçoit d'ombre, le soleil et son plan « catcher » sont coupés. Ça retire une passe de rendu complète (2048x2048, filtrage PCF) à chaque image.

#### La qualité adaptative

`Quality.ts` et `FrameWatch.ts` (testé), valeurs dans `QUALITY_CONFIG` :

| Niveau | Pixel ratio max | Grain | Vernis (main, pis riggé) |
|---|---|---|---|
| high | 1.5 | oui | oui |
| medium | 1.25 | non | oui |
| low | 1 | non | non (mode `cheap`) |

```mermaid
stateDiagram-v2
    [*] --> high
    high --> medium: moyenne > 18 ms sur 2 s
    medium --> low: moyenne > 18 ms sur 2 s
    low --> low
    note right of high
        3 s de chauffe ignorées au départ (compilation des shaders)
        images de plus de 250 ms ignorées (onglet caché, breakpoint)
        ne remonte jamais pendant une session
        ?quality=high|medium|low force un niveau
    end note
```

On ne remonte jamais pour éviter que la qualité oscille. Chaque réglage se change aussi à la main dans le panneau « quality », pour comparer.

#### La police

`Modulator.otf` (744 Ko) a été convertie en `ModulatorVar.woff2` (76 Ko) avec fontTools, en gardant l'axe de graisse variable (25 à 500).

### 5.3 Les optimisations plus anciennes

- **Compression des `.glb`** sur demande (`glb-compress`) : quantization, Meshopt, simplification. Le jeu a le décodeur Meshopt.
- **Budgets de triangles** et **un matériau par modèle** dans les règles Blender (moins de draw calls), avec la palette partagée qui permettrait de regrouper les modèles.
- **Palette 16x16** pour le look : re-bake quasi gratuit, et le mode `cheap` retire des branches entières du shader.
- **Carte d'environnement en 6 étapes** pendant les fondus de fond, au lieu d'à chaque image.
- **Post-processing éteint** : pas de passe supplémentaire.

### 5.4 Pistes laissées de côté

Repérées par l'audit, non faites, à décider :

- Garder en cache une carte d'environnement par fond (plus de mémoire vidéo, plus de reconstruction).
- Convertir les sons WAV (2.3 Mo) en mp3 ou ogg.
- Ne pas charger la vache et la ferme quand le fond studio les cache. Ce que ces objets cachés coûtent aujourd'hui : **au chargement**, le téléchargement (vache 356 Ko, ferme 496 Ko, clôture, seau, anneau, ancien pis et tétine environ 150 Ko), le décodage et la création de leurs matériaux ; **à chaque image**, aucun dessin (three.js saute tout objet `visible = false`, donc ni draw call ni shader, et sa géométrie n'est pas envoyée au GPU tant qu'il n'a jamais été dessiné), mais l'animation idle de la vache tourne quand même (`Cow.update` appelle `mixer.update`), et three.js recalcule les matrices de tous les objets, cachés compris. C'est petit à côté du rendu.

---

## Voir aussi

- [`README.md`](../README.md) : la structure du dépôt et les commandes.
- [`apps/game/README.md`](../apps/game/README.md) : le gameplay en détail et la structure du code.
- [`packages/plastic/README.md`](../packages/plastic/README.md) : le look plastique et le tuner.
- [`models/README.md`](../models/README.md) : de Blender au `.glb`.
- [`controller/README.md`](../controller/README.md) : la manette, câblage et protocole.
- [`decision-log.md`](../decision-log.md), [`journey/`](../journey/README.md), [`docs/workflow.md`](workflow.md).
