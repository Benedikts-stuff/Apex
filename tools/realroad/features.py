"""OSM features around the road: ground polygons for the cover raster, water, parking lots and buildings.

OSM ways and multipolygon relations come from Overpass with `out geom` (coordinates inline), are projected into the game's
local metres (geo.to_local) and kept as shapely geometries.
"""
import re

import numpy as np
from shapely.geometry import LineString, MultiPolygon, Polygon
from shapely.ops import polygonize, unary_union

import geo
import osm

# surfaces that make a parking lot or road count as unpaved
UNPAVED = {"unpaved", "gravel", "fine_gravel", "compacted", "dirt", "ground", "grass", "earth", "sand", "mud", "pebblestone",
           "woodchips"}
ROOFS = {"flat", "gabled", "hipped", "pyramidal", "skillion", "half-hipped", "gambrel", "round", "mansard", "dome"}
# half widths (m) of the paved strip drawn for roads that are not the track itself
ROAD_HALF = {"motorway": 5, "trunk": 4, "primary": 4, "secondary": 3.5, "tertiary": 3, "unclassified": 3, "residential": 3,
             "living_street": 2.5, "service": 2, "pedestrian": 2}


def corridor_query(bbox):
    """One Overpass query for everything the cover raster and the features need inside bbox = (s, w, n, e)."""
    b = "(%f,%f,%f,%f)" % bbox
    sel = ['way[~"^(landuse|natural|leisure|building)$"~"."]', 'rel[~"^(landuse|natural|leisure|building)$"~"."]',
           'way["amenity"="parking"]', 'rel["amenity"="parking"]', 'way["waterway"="riverbank"]',
           'way["highway"]']
    return "[out:json][timeout:240];(%s);out geom;" % "".join(s + b + ";" for s in sel)


def cover_query(bbox):
    """Ground polygons only (no buildings, no roads), for the coarse far cover raster round the road (the 20 m ring)."""
    b = "(%f,%f,%f,%f)" % bbox
    sel = ['way[~"^(landuse|natural|leisure)$"~"."]', 'rel[~"^(landuse|natural|leisure)$"~"."]', 'way["waterway"="riverbank"]']
    return "[out:json][timeout:240];(%s);out geom;" % "".join(s + b + ";" for s in sel)


def water_query(bbox):
    """Water polygons only, for the wider ring around the road (lakes can lie a few km off)."""
    b = "(%f,%f,%f,%f)" % bbox
    sel = ['way["natural"="water"]', 'rel["natural"="water"]', 'way["waterway"="riverbank"]', 'rel["waterway"="riverbank"]',
           'way["landuse"~"^(reservoir|basin)$"]']
    return "[out:json][timeout:240];(%s);out geom;" % "".join(s + b + ";" for s in sel)


def _ring(geom, origin):
    return [geo.to_local(p["lon"], p["lat"], origin) for p in geom]


def _assemble(rel, origin):
    outer, inner = [], []
    for m in rel.get("members", []):
        if m.get("type") != "way" or not m.get("geometry"):
            continue
        (inner if m.get("role") == "inner" else outer).append(LineString(_ring(m["geometry"], origin)))
    if not outer:
        return None
    # member ways are pieces of rings: noding them together and polygonising stitches the rings back
    shell = unary_union(list(polygonize(unary_union(outer))))
    if inner:
        shell = shell.difference(unary_union(list(polygonize(unary_union(inner)))))
    return None if shell.is_empty else shell


def parse(osm_json, origin):
    """-> [(tags, geometry)] with Polygon/MultiPolygon for areas (closed ways and multipolygons) and LineString for open ways."""
    out = []
    for el in osm_json["elements"]:
        tags = el.get("tags", {})
        if el["type"] == "way" and el.get("geometry") and len(el["geometry"]) >= 2:
            pts = _ring(el["geometry"], origin)
            closed = el["geometry"][0] == el["geometry"][-1] and len(pts) >= 4
            # a closed highway (roundabout) is still a line; everything else closed is an area
            if closed and "highway" not in tags:
                g = Polygon(pts)
                g = g if g.is_valid else g.buffer(0)
            else:
                g = LineString(pts)
        elif el["type"] == "relation" and tags.get("type") in ("multipolygon", "boundary"):
            g = _assemble(el, origin)
        else:
            continue
        if g is not None and not g.is_empty:
            out.append((tags, g))
    return out


def _polys(g):
    if isinstance(g, Polygon):
        return [g]
    if isinstance(g, MultiPolygon):
        return list(g.geoms)
    return [p for s in getattr(g, "geoms", []) for p in _polys(s)]


def _ring_coords(poly, tol, ndigits=1):
    p = poly.simplify(tol, preserve_topology=True) if tol else poly
    if p.is_empty:
        return None
    pts = list(p.exterior.coords)[:-1]
    return [[round(x, ndigits), round(z, ndigits)] for x, z in pts] if len(pts) >= 3 else None


def _height(tags):
    m = re.match(r"\s*([0-9]+(?:[.,][0-9]+)?)", tags.get("height", ""))
    if m:
        return float(m.group(1).replace(",", "."))
    m = re.match(r"\s*([0-9]+)", tags.get("building:levels", ""))
    if m:
        return 3.0 * int(m.group(1))
    return 6.0  # untagged: two storeys


def buildings(items, line, corridor_m):
    """Footprints within the corridor: [{poly, h, roof}]. Winding is made the same for all (counter-clockwise in x/z)."""
    out = []
    for tags, g in items:
        if "building" not in tags or tags.get("building") in ("no",) or tags.get("location") == "underground":
            continue
        for p in _polys(g):
            if p.area < 6 or p.distance(line) > corridor_m:
                continue
            ring = _ring_coords(Polygon(p.exterior), 0.2)
            if ring is None:
                continue
            if Polygon(ring).exterior.is_ccw is False:
                ring.reverse()
            roof = tags.get("roof:shape", "gabled")
            out.append({"poly": ring, "h": round(_height(tags) * 2) / 2, "roof": roof if roof in ROOFS else "gabled"})
    return out


def parking(items, line, corridor_m):
    """Parking lots within the corridor: [{poly, surf}]. Untagged surface counts as asphalt (most lots here are)."""
    out = []
    for tags, g in items:
        if tags.get("amenity") != "parking" or tags.get("parking") in ("underground", "multi-storey", "rooftop"):
            continue
        surf = "gravel" if tags.get("surface") in UNPAVED else "asphalt"
        for p in _polys(g):
            if p.area < 20 or p.distance(line) > corridor_m:
                continue
            ring = _ring_coords(Polygon(p.exterior), 0.3)
            if ring:
                out.append({"poly": ring, "surf": surf})
    return out


def water(items, line, reach_m, level_at, tol=5.0):
    """Water polygons within reach_m of the line, simplified to tol metres: [{y, poly}]. y is the surface height
    relative to the start, from level_at(polygon) (the caller knows the terrain). Islands (holes) are left out."""
    out = []
    for tags, g in items:
        if not (tags.get("natural") == "water" or tags.get("waterway") == "riverbank"
                or tags.get("landuse") in ("reservoir", "basin")):
            continue
        for p in _polys(g):
            if p.area < 100 or p.distance(line) > reach_m:
                continue
            ring = _ring_coords(Polygon(p.exterior), tol)
            if ring:
                out.append({"y": round(float(level_at(p)), 2), "poly": ring})
    return out


def cover_items(items):
    """[(geometry, class)] for the cover raster: ground polygons, buildings, parking and the paved strip of roads."""
    import cover
    out = []
    for tags, g in items:
        if "building" in tags:
            if tags["building"] == "no":
                continue
            c = cover.RESIDENTIAL
        elif tags.get("amenity") == "parking":
            c = cover.PAVED if tags.get("surface") not in UNPAVED else None
        elif "highway" in tags:
            half = ROAD_HALF.get(tags["highway"])
            if half and tags.get("surface") not in UNPAVED and isinstance(g, LineString):
                out.append((g.buffer(half, cap_style=2), cover.PAVED))
            continue
        else:
            c = cover.class_of(tags)
        if c is None or isinstance(g, LineString):
            continue
        out.extend((p, c) for p in _polys(g))
    return out
