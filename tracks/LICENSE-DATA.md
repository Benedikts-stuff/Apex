# Data licences for tracks/*

The files `tracks/*.world.js` (and the other baked data in this folder derived from map data) are produced by
`tools/realroad/bake.py`. Their sources and terms:

- **OpenStreetMap** (road line, land cover, buildings, parking, water): (c) OpenStreetMap contributors. The OSM-derived
  content of `tracks/*` is a Derived Database offered under the Open Database Licence (ODbL) 1.0,
  https://opendatacommons.org/licenses/odbl/1-0/ , attribution "(c) OpenStreetMap contributors",
  https://www.openstreetmap.org/copyright . If you adapt or redistribute these files, keep this attribution and offer your
  version under the ODbL too.
- **DGM1 Bayern** (terrain heights near the road): (c) Bayerische Vermessungsverwaltung, www.geodaten.bayern.de,
  licence CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Modified: resampled to 2 m and made relative to the start.
- **Copernicus DEM GLO-30** (far terrain): contains modified Copernicus DEM GLO-30 data (c) DLR e.V. 2010-2014 and
  (c) Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.
  Modified: resampled and lowered to meet DGM1.

- **Mapillary** (what stands beside the road: guard rail, wall, retaining wall, rock, bank or open verge, per stretch and side):
  Street-level imagery (c) Mapillary contributors, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/),
  https://www.mapillary.com . The facts were read by eye from the images into `tools/realroad/tracks/<id>.survey.json`, which
  lists every image id used; the bake turns them into the edge runs of `tracks/<id>.road.js`. No image is shipped. The facts
  read from the imagery (the survey files, and the edge runs derived from them) are attributed under CC BY-SA 4.0: keep this
  attribution.

Which file contains what:

- `tracks/<id>.world.js`: OSM-derived data (ODbL, attribution above) together with DGM1 and Copernicus heights.
- `tracks/<id>.road.js`: the OSM road line with DGM1 heights (ODbL for the OSM part), plus edge runs that come from the
  Mapillary facts (CC BY-SA 4.0 attribution for those).
- `tools/realroad/tracks/<id>.survey.json`: Mapillary facts only (CC BY-SA 4.0).

Google Street View is used as eye reference only; nothing in these files is derived from it.
