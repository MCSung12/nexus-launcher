# Nexus Launcher

**Lanceur de jeux universel pour Windows** : Steam, Epic Games, jeux PC hors store et émulateurs, rangés dans une seule bibliothèque où chaque jeu est une **boîte 3D** avec sa jaquette, son trailer et son OST.

*Universal game launcher for Windows (Electron + React + Three.js): Steam, Epic, standalone PC games and emulators, shown as 3D game boxes with automatic covers, trailers and soundtrack previews.*

![Bibliothèque](docs/bibliotheque.png)

## Fonctions

- **Détection automatique**
  - **Steam** : registre → `libraryfolders.vdf` → `appmanifest_*.acf` (outils et redistribuables filtrés).
  - **Epic Games** : manifestes `.item` de `C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests` (DLC ignorés).
  - **Jeux PC** hors store : ajout d'un `.exe` ou d'un raccourci `.lnk` (osu! est détecté tout seul).
  - **ROMs / émulateurs** : un dossier = une plateforme + un émulateur `.exe` + modèle d'arguments (`{rom}`). Préréglages Dolphin, Cemu, PCSX2, RPCS3, shadPS4, Ryujinx, DuckStation, PPSSPP, RetroArch, xemu, Xenia… Dossiers PS3/PS4/PS5 avec `eboot.bin` (titre lu dans `PARAM.SFO`).
- **Boîtes 3D réalistes** (React Three Fiber) au format de chaque plateforme : DVD (Wii, GameCube, PS2), Blu-ray (PS4, PS5, Wii U), Switch, UMD, DS, boîtier PC, carton N64… Face (jaquette + bandeau plateforme), tranche et dos texturés. Flottement, inclinaison qui suit la souris, glisser = tourner.
- **Inspecteur de jaquette** (clic droit → *Voir la jaquette en 3D*) : rotation libre, zoom, vues face / dos / tranche, jaquette dépliée exportable en PNG.
- **Médias automatiques**, mis en cache dans `%APPDATA%\Nexus Launcher\cache` :
  - jaquettes : CDN Steam → SteamGridDB (clé facultative) → [libretro-thumbnails](https://github.com/libretro-thumbnails) → jaquette générée ;
  - trailers : store Steam → RAWG (clé facultative) → recherche YouTube ;
  - OST : thème du jeu trouvé sur YouTube, joué au survol (ou ton propre fichier audio).
- **Survol d'une boîte** (300 ms) : trailer en arrière-plan pleine largeur (opacité 0,25, fondu) + OST du jeu ; la musique d'ambiance s'efface.
- **Onglets** : *All* + un onglet par store / plateforme présente.
- **Clic = jouer** : lance le jeu ou l'émulateur et enregistre le temps de jeu.
- **Ambiance** : intro animée, musique générée en direct (ou ton dossier de musiques), sons d'interface. Tout se désactive dans les réglages.

| Survol : trailer + OST | Inspecteur 3D | Jaquette à plat |
|---|---|---|
| ![](docs/survol-trailer.png) | ![](docs/inspecteur.png) | ![](docs/jaquette-a-plat.png) |

## Installation

1. Télécharge le zip de la dernière version dans [Releases](../../releases).
2. Décompresse-le où tu veux, puis lance **`Nexus Launcher.exe`**.

Rien d'autre à installer : au premier besoin, l'appli télécharge **yt-dlp** (version officielle, ~24 Mo) dans `%APPDATA%\Nexus Launcher\bin` et le met à jour chaque semaine. Désactivable dans *Réglages → Jaquettes & trailers*. ffmpeg est facultatif.

Clés facultatives (*Réglages*) pour de meilleures jaquettes et plus de trailers : [SteamGridDB](https://www.steamgriddb.com/profile/preferences/api) et [RAWG](https://rawg.io/apidocs). Elles restent sur ton PC (`%APPDATA%\Nexus Launcher\secrets.json`) et ne sont jamais renvoyées à l'interface.

> **Aucune ROM, aucun BIOS, aucun jeu n'est fourni.** Utilise uniquement des copies de jeux que tu possèdes. Les jaquettes, trailers et musiques sont téléchargés depuis leurs sources publiques et restent la propriété de leurs auteurs.

## Développement

Prérequis : Windows, Node.js 20+.

```bash
npm install
node node_modules/electron/install.js   # si npm n'a pas exécuté le script d'installation d'Electron
npm test             # tests des scanners (node --test)
npm run build        # interface → dist/
npm start            # lance l'appli
npm run package      # build + release/Nexus Launcher-win32-x64 + zip
```

Dev à chaud : `npm run dev` puis `NEXUS_DEV=1 npm start`.

Auto-test visuel (fenêtre hors écran, captures, survol / glisser / clic simulés) :
`NEXUS_USERDATA=<dossier test> NEXUS_SELFTEST=<dossier captures> [NEXUS_SELFTEST_LAUNCH=1] npm start`.

### Structure

```
electron/          processus principal : scanners, médias, lancement, protocole nexus://
  scanners/        steam, epic, pc, roms (+ parseur VDF)
shared/            plateformes (couleurs, extensions, gabarits)
src/components/    GameBox3D, CoverInspector, VideoBackdrop, Intro, Settings…
src/lib/           gabarits de boîtes, textures, audio (musique générative)
tests/             tests des scanners
```

## Licence

[MIT](LICENSE) © 2026 MCSung12
