# Credits

The real hill-climb roads (so far the Kesselberg) are baked from open data by `tools/realroad/bake.py`. The terms of the
baked files are in [tracks/LICENSE-DATA.md](tracks/LICENSE-DATA.md). The game shows a short credits line for them while a real track is selected (at the foot of the main menu) and on the loading screen while its world builds.

## Sources, licences, and what was taken from each

| Source | Licence | What the game derives from it |
|---|---|---|
| OpenStreetMap, (c) OpenStreetMap contributors (https://www.openstreetmap.org/copyright) | ODbL 1.0 | The road line and its width and surface, land cover, buildings, parking areas, water, and the first pass at where trees and rock stand. In `tracks/<id>.road.js` and `tracks/<id>.world.js`. |
| DGM1, (c) Bayerische Vermessungsverwaltung, www.geodaten.bayern.de | CC BY 4.0 | Terrain heights near the road: the road's heights and the ground beside it. Resampled to 2 m, made relative to the start. In the same two files. |
| Copernicus DEM GLO-30, contains modified Copernicus DEM data (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA | Copernicus licence (free, attribution) | The far terrain (mountains), resampled and lowered to meet DGM1. In `tracks/<id>.world.js`. |
| Street-level imagery, (c) Mapillary contributors (https://www.mapillary.com) | CC BY-SA 4.0 | Facts read by eye from the images: what stands beside the road, per stretch and side (guard rail, wall, retaining wall, rock, bank or open verge). Listed with the image ids in `tools/realroad/tracks/<id>.survey.json`; the bake turns them into the edge runs of `tracks/<id>.road.js`. No image is shipped. |

Google Street View is used as an eye reference only; nothing is derived from it.

## Where the files stand

- `tracks/<id>.world.js`: derived from OSM, DGM1 and Copernicus DEM (ODbL for the OSM-derived content, with attribution).
- `tracks/<id>.road.js`: derived from OSM and DGM1, and its edge runs from Mapillary facts (attribution CC BY-SA 4.0 for those).
- `tools/realroad/tracks/<id>.survey.json`: facts read from Mapillary imagery (CC BY-SA 4.0).

## Credits line (main menu footer and loading screen)

German: "Karte © OpenStreetMap-Mitwirkende (ODbL) · DGM © Bayerische Vermessungsverwaltung (CC BY 4.0) · Copernicus DEM · Straßenbilder © Mapillary (CC BY-SA 4.0)".
English: "Map © OpenStreetMap contributors (ODbL) · DEM © Bayerische Vermessungsverwaltung (CC BY 4.0) · Copernicus DEM · Street imagery © Mapillary (CC BY-SA 4.0)".

## Bike models

| Source | Licence | What the game derives from it |
|---|---|---|
| "MICK DOOHAN NSR 500 #4 -@HARYAABIMA_VISUALGARAGE" by haryaabima_visualgarage (Sketchfab, https://sketchfab.com/3d-models/mick-doohan-nsr-500-4-haryaabima-visualgarage-ad35fccc59d64949b5b99aa72984b36f) | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) | The FUMO 500's bodywork - fairing, nose, screen, tank, tail and seat shells (`blender/fumo_shells.glb`) - and its six-spoke rims, the four exhaust pipes with their silencers, clamp and tail tips (`blender/fumo_parts.glb`), scaled to the game's chassis and set on its axles. Changed: none of the model's textures, decals or lettering are used - the parts get the game's own colours, painted on in regions, and its own lettering; the rims are fitted to the game's tyres, the side pipes' middle is laid again round the game's swingarm, and everything sits on the game's own frame, fork, swingarm, suspension, brakes and engine (`tools/blender_fumo.py`). In `assets/bike_fumo.js`. In the game, the FUMO's GARAGE card reads "3D-Modell: haryaabima_visualgarage (Sketchfab) · CC BY 4.0 · umgestaltet" (en: "3D model: haryaabima_visualgarage (Sketchfab) · CC BY 4.0 · restyled"). |
| "Ducati Lenovo Team - MotoGP26" by Kenny Vertex (Sketchfab, https://sketchfab.com/3d-models/ducati-lenovo-team-motogp26-497ac78767344110a0046a3ab4a5d058) | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) | The TEMPESTA GP's bodywork shells only - fairing with wings, nose, screen, tank cover, tail and seat, belly pan, front fender - scaled to the game's chassis (made by `tools/gp_shells.py` into `blender/gp_shells.glb`). Changed: none of the model's textures, decals or lettering are used - the shells get the game's own colours and lettering, and sit on the STRADA's frame, fork, brakes, swingarm, suspension and engine (`tools/blender_gp.py`). In `assets/bike_gp.js`. In the game, the TEMPESTA's GARAGE card reads "3D-Modell: Kenny Vertex (Sketchfab) · CC BY 4.0 · umgestaltet" (en: "3D model: Kenny Vertex (Sketchfab) · CC BY 4.0 · restyled"). |
| "BMW Motorcycle 3D" (an R 1250 GS) by arunachaljob.in (Sketchfab, https://sketchfab.com/3d-models/bmw-motorcycle-3d-13ad7929db284c5b9bc55c6ba95d0bd4) | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) | The TERRA 1250: R 1250 GS-based adventure bike model by arunachaljob.in (Sketchfab), CC BY 4.0, restyled: reshaped front, own headlight, own livery, badges removed. Also changed: an own slip-on silencer in place of the stock one, the luggage rack taken off, new low-poly tyres and brake discs, the inner parts thinned out, no textures (flat colours with baked shading), split into the game's moving parts (`tools/blender_terra.py`). In `assets/bike_terra.js`. In the game, the TERRA's GARAGE card reads "3D-Modell: arunachaljob.in (Sketchfab) · CC BY 4.0 · umgestaltet" (en: "3D model: arunachaljob.in (Sketchfab) · CC BY 4.0 · restyled"). |
| "Motorbike 1000RR SBK" by jpirog (CGTrader, https://www.cgtrader.com/free-3d-models/vehicle/motorcycle/motorbike-1000rr-sbk; file `assets/BMW S 1000RR SBK.atlo`, Artlantis; kept outside the public repo) | CGTrader Royalty Free License (no AI) - free for commercial use, no attribution required; in software the model data must be protected from the end user (section 21A.3: the bike packs are sealed by the pack tools, which are kept outside the public repo); no machine learning (21B) | The SAETTA's base mesh, restyled into a bike of its own: own side panels and nose, own livery, no makes' badges, set at its real size in game space and baked with AO into `blender/bike_rr_<assembly>.glb` (`tools/blender_rr.py`; these unsealed exports are kept outside the public repo too). In `assets/bike_rr.js`, sealed. Named on credits.html as a courtesy. |

The same credits are shown in the game on `credits.html`, linked as CREDITS next to IMPRESSUM and DATENSCHUTZ in the main menu's footer and in the settings.

CAD parts (free CGTrader models, used by `tools/blender_parts.py` and `tools/blender_sport.py`, brought to size and thinned out for the bikes' levers and brake discs):

| Source | Licence | What the game derives from it |
|---|---|---|
| "Left Clip On Assem1XT" (#96052, https://www.cgtrader.com/free-3d-models/industrial/other/left-clip-on-assem1xt) and "Clip-On hydraulic brake actuator" (#96057, https://www.cgtrader.com/free-3d-models/industrial/tool/clip-on) by brent-scott (CGTrader; files in `assets/amaturen`, kept outside the public repo) | CGTrader Royalty Free License (no AI) | The clip-on lever assembly: master cylinder, lever and reservoir on the bikes' bars and clip-ons. |
| "Brembo brake disc 320mm" by marcopetrosino (CGTrader, https://www.cgtrader.com/free-3d-models/vehicle/motorcycle/brembo-brake-disc-320mm; files in `assets/examples/BreakDisk`, kept outside the public repo) | CGTrader Royalty Free License (no AI) | The floating brake discs. |

Their source files are kept outside the public repo. In the game the meshes derived from them are only in the sealed bike packs (`assets/bike_*.js`); the bikes' unsealed Blender exports (`blender/bike_*.glb`), which hold them, are kept outside the public repo too.
