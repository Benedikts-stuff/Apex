"""Road line from OpenStreetMap: fetch the ways of one road ref and chain them into a single line start -> end."""
import hashlib
import heapq
import json
import math
import os
import time

import requests

OVERPASS = "https://overpass-api.de/api/interpreter"
UA = {"User-Agent": "apex-realroad-bake/1.0"}


class OverpassError(RuntimeError):
    pass


def overpass(query, path, retries=3, pause=5.0):
    """Run an Overpass query and cache the JSON at `path`. Never caches a partial answer: Overpass replies HTTP 200 with
    a `remark` such as "runtime error: Query timed out" and whatever it had collected so far. Transient failures
    (network errors, 429/5xx, runtime-error remarks) are retried with a growing pause; anything else raises."""
    if os.path.exists(path):
        with open(path) as f:
            return json.load(f)
    last = None
    for attempt in range(retries + 1):
        if attempt:
            time.sleep(pause * attempt)
        try:
            r = requests.post(OVERPASS, data={"data": query}, headers=UA, timeout=300)
        except requests.RequestException as e:
            last = "request error: %s" % e
            continue
        if r.status_code == 200:
            try:
                data = r.json()
            except ValueError:
                last = "answer is not JSON"  # an HTML error page that came with status 200
                continue
            remark = data.get("remark", "")
            if "runtime error" in remark:
                last = remark
                continue
            tmp = path + ".part"
            with open(tmp, "w") as f:
                json.dump(data, f)
            os.replace(tmp, path)
            return data
        last = "HTTP %s" % r.status_code
        if r.status_code not in (429, 500, 502, 503, 504):
            break
    raise OverpassError("Overpass failed: %s" % last)


def fetch(bbox, cache_dir, ref="B 11"):
    """Overpass JSON for all highways whose ref matches, inside bbox = (south, west, north, east). Cached by bbox hash."""
    os.makedirs(cache_dir, exist_ok=True)
    key = hashlib.sha1(json.dumps([list(bbox), ref]).encode()).hexdigest()[:16]
    s, w, n, e = bbox
    q = '[out:json][timeout:60];way["highway"]["ref"~"%s"](%f,%f,%f,%f);(._;>;);out body;' % (ref, s, w, n, e)
    return overpass(q, os.path.join(cache_dir, "osm_%s.json" % key))


def _planar(lon, lat, lat0):
    # equirectangular metres: plenty exact for projecting onto a segment a few hundred metres long
    return (lon * 111320.0 * math.cos(math.radians(lat0)), lat * 110540.0)


def _project(p, a, b):
    """Closest point of segment a-b to p, as (t, distance). All in planar metres."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    L2 = dx * dx + dy * dy
    t = 0.0 if L2 == 0 else max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2))
    qx, qy = a[0] + t * dx, a[1] + t * dy
    return t, math.hypot(p[0] - qx, p[1] - qy)


def _split_at(edges, pos, lonlat, lat0, name):
    """Insert a virtual node `name` at the point of the nearest edge closest to lonlat. Edges: [a, b, bridge]."""
    p = _planar(lonlat[0], lonlat[1], lat0)
    best = None
    for i, (a, b, br) in enumerate(edges):
        t, d = _project(p, _planar(*pos[a], lat0), _planar(*pos[b], lat0))
        if best is None or d < best[0]:
            best = (d, i, t)
    d, i, t = best
    a, b, br = edges[i]
    pos[name] = (pos[a][0] + t * (pos[b][0] - pos[a][0]), pos[a][1] + t * (pos[b][1] - pos[a][1]))
    edges[i:i + 1] = [[a, name, br], [name, b, br]]


def chain_road_ex(osm_json, ref, start_lonlat, end_lonlat):
    """-> (points, bridges). points = [(lon, lat)], bridges = [[i0, i1]] index spans of bridge=yes ways on the line."""
    pos, ways = {}, []
    for el in osm_json["elements"]:
        if el["type"] == "node":
            pos[el["id"]] = (el["lon"], el["lat"])
        elif el["type"] == "way":
            refs = [r.strip() for r in el.get("tags", {}).get("ref", "").split(";")]
            if ref in refs:
                ways.append(el)
    edges = []
    for w in ways:
        br = w.get("tags", {}).get("bridge", "no") not in ("no", "")
        ids = [n for n in w["nodes"] if n in pos]
        for a, b in zip(ids, ids[1:]):
            edges.append([a, b, br])
    if not edges:
        raise ValueError("no ways with ref %r in the data" % ref)
    lat0 = start_lonlat[1]
    _split_at(edges, pos, start_lonlat, lat0, "S")
    _split_at(edges, pos, end_lonlat, lat0, "E")

    # shortest path S -> E over the ref'd ways: a side street is not in the graph at all, and a dual carriageway or a
    # roundabout cannot make the walk dead-end
    adj = {}
    for a, b, br in edges:
        d = math.hypot(*[u - v for u, v in zip(_planar(*pos[a], lat0), _planar(*pos[b], lat0))])
        adj.setdefault(a, []).append((b, d, br))
        adj.setdefault(b, []).append((a, d, br))
    dist, prev, heap = {"S": 0.0}, {}, [(0.0, 0, "S")]
    tick = 0
    while heap:
        d, _, u = heapq.heappop(heap)
        if u == "E":
            break
        if d > dist.get(u, 1e18):
            continue
        for v, w, br in adj.get(u, []):
            nd = d + w
            if nd < dist.get(v, 1e18):
                dist[v] = nd
                prev[v] = (u, br)
                tick += 1
                heapq.heappush(heap, (nd, tick, v))
    if "E" not in prev and start_lonlat != end_lonlat:
        raise ValueError("start and end are not connected by ref %r" % ref)
    path, u = [], "E"
    while u != "S":
        pu, br = prev[u]
        path.append((u, br))
        u = pu
    path.reverse()

    points, bridges = [pos["S"]], []
    for node, br in path:
        p = pos[node]
        if p == points[-1]:  # zero-length step: a cut that landed exactly on a node
            continue
        points.append(p)
        if br:
            i = len(points) - 1
            if bridges and bridges[-1][1] == i - 1:
                bridges[-1][1] = i
            else:
                bridges.append([i - 1, i])
    return points, bridges


def chain_road(osm_json, ref, start_lonlat, end_lonlat):
    return chain_road_ex(osm_json, ref, start_lonlat, end_lonlat)[0]
