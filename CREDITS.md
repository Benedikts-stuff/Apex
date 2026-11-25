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
