"""Street-level images along a real road from Mapillary, for the edge survey (tracks/<id>.survey.json, Task 11e).

  python mapillary.py kesselberg            fetch the image list in the road's bbox, pick about one image per 50 m per
                                            direction of travel, download them and lay them out as contact sheets
  python mapillary.py kesselberg --sheets   only redraw the contact sheets from what is cached

Mapillary images are CC BY-SA 4.0 ("Street-level imagery (c) Mapillary contributors"). The images themselves stay in the
cache (tools/realroad/cache/<id>/mapillary/, gitignored); only facts read from them (wall / rail / none per stretch and side)
go into the survey file, with the ids of the images they were read from.

The access token is read from tools/realroad/.mapillary_token (gitignored) and sent in the Authorization header, never in a
URL, and never printed. Errors print the status code only (a request's URL would carry the signed image links).
"""
import argparse
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

API = "https://graph.mapillary.com/images"
FIELDS = "id,captured_at,compass_angle,geometry,thumb_1024_url,is_pano,sequence"
UA = "apex-realroad-bake/1.0"
BIN_M = 50.0          # one image per this many metres of road and direction of travel
MAX_LATERAL = 12.0    # m from the centre line: an image further off was taken somewhere else (a lot, a side road)
MAX_HEADING = 45.0    # degrees between the camera and the road's tangent (either way along it)
TILES = 4             # the bbox is queried in TILES x TILES parts (the API returns at most 2000 images a call)


def token():
    with open(os.path.join(HERE, ".mapillary_token")) as f:
        return f.read().strip()


def fetch_list(bbox, path):
    """All images in bbox = (w, s, e, n) degrees -> list of dicts, cached at path."""
    import requests
    if os.path.exists(path):
        with open(path) as f:
            return json.load(f)
    head = {"Authorization": "OAuth " + token(), "User-Agent": UA}
    w, s, e, n = bbox
    seen = {}
    for i in range(TILES):
        for j in range(TILES):
            b = (w + (e - w) * i / TILES, s + (n - s) * j / TILES, w + (e - w) * (i + 1) / TILES, s + (n - s) * (j + 1) / TILES)
            r = requests.get(API, params={"bbox": ",".join("%.6f" % v for v in b), "fields": FIELDS, "limit": 2000},
                             headers=head, timeout=120)
            if r.status_code != 200:
                raise SystemExit("Mapillary image list: HTTP %d" % r.status_code)
            data = r.json().get("data", [])
            if len(data) >= 2000:
                raise SystemExit("Mapillary image list: a tile hit the 2000 limit, raise TILES")
            for im in data:
                seen[im["id"]] = im
    out = list(seen.values())
    with open(path, "w") as f:
        json.dump(out, f)
    return out


def tangent_heading(t):
    """Compass heading (degrees clockwise from north) of a game-frame direction (x east, z south)."""
    return math.degrees(math.atan2(t[0], -t[1])) % 360.0


def project(images, xz, origin):
    """Station s, signed lateral (right of travel +), and direction of each image on the baked line.
    dir +1: the camera looks up the road (the way the race runs), -1 down it, 0 across it (left out)."""
    import geo
    from scipy.spatial import cKDTree
    s_line = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(xz, axis=0).T))])
    sd = np.arange(0, s_line[-1], 0.5)
    dense = np.stack([np.interp(sd, s_line, xz[:, 0]), np.interp(sd, s_line, xz[:, 1])], 1)
    tree = cKDTree(dense)
    out = []
    for im in images:
        lon, lat = im["geometry"]["coordinates"]
        p = np.array(geo.to_local(lon, lat, origin))
        d, k = tree.query(p)
        a, b = dense[max(k - 1, 0)], dense[min(k + 1, len(dense) - 1)]
        t = (b - a) / max(np.hypot(*(b - a)), 1e-9)
        lateral = float((p - dense[k]) @ np.array([-t[1], t[0]]))
        dh = (float(im.get("compass_angle", 0.0)) - tangent_heading(t) + 180.0) % 360.0 - 180.0
        direction = 1 if abs(dh) <= MAX_HEADING else -1 if abs(dh) >= 180.0 - MAX_HEADING else 0
        out.append({"id": im["id"], "s": float(sd[k]), "lateral": lateral, "dist": float(d), "dir": direction,
                    "dh": dh, "captured_at": int(im.get("captured_at", 0)), "pano": bool(im.get("is_pano")),
                    "seq": im.get("sequence"), "url": im.get("thumb_1024_url")})
    return out


def pick(proj, length, bin_m=BIN_M):
    """Per bin of bin_m metres and direction: the newest flat (not panoramic) image on the road, else nothing."""
    best = {}
    for q in proj:
        if q["pano"] or q["dir"] == 0 or q["dist"] > MAX_LATERAL or not q["url"] or not 0 <= q["s"] <= length:
            continue
        key = (int(q["s"] // bin_m), q["dir"])
        if key not in best or (q["captured_at"], -abs(q["dh"])) > (best[key]["captured_at"], -abs(best[key]["dh"])):
            best[key] = q
    return [best[k] for k in sorted(best)]


def download(picks, img_dir):
    import requests
    os.makedirs(img_dir, exist_ok=True)
    for q in picks:
        path = os.path.join(img_dir, "%s.jpg" % q["id"])
        if os.path.exists(path):
            continue
        r = requests.get(q["url"], headers={"User-Agent": UA}, timeout=120)
        if r.status_code != 200 or not r.headers.get("Content-Type", "").startswith("image/"):
            print("image %s: HTTP %d, skipped" % (q["id"], r.status_code))
            continue
        with open(path, "wb") as f:
            f.write(r.content)


def sheets(picks, img_dir, out_dir, per=4, width=640):
    """Contact sheets of `per` images, two across, each labelled with its station, direction and which road side lies
    where in the picture (side 0 = left, 1 = right riding up)."""
    from datetime import datetime, timezone

    from PIL import Image, ImageDraw
    os.makedirs(out_dir, exist_ok=True)
    have = [q for q in picks if os.path.exists(os.path.join(img_dir, "%s.jpg" % q["id"]))]
    names = []
    for k in range(0, len(have), per):
        grp = have[k:k + per]
        tiles = []
        for q in grp:
            im = Image.open(os.path.join(img_dir, "%s.jpg" % q["id"])).convert("RGB")
            im = im.resize((width, int(im.height * width / im.width)))
            d = ImageDraw.Draw(im)
            day = datetime.fromtimestamp(q["captured_at"] / 1000, timezone.utc).strftime("%Y-%m-%d")
            sides = "L=side0 R=side1 (UP)" if q["dir"] > 0 else "L=side1 R=side0 (DOWN)"
            label = "s %4.0f  %s  %s  id %s" % (q["s"], sides, day, q["id"])
            d.rectangle([0, 0, width, 18], fill=(0, 0, 0))
            d.text((4, 3), label, fill=(255, 255, 0))
            tiles.append(im)
        h = max(t.height for t in tiles)
        rows = (len(tiles) + 1) // 2
        sheet = Image.new("RGB", (2 * width, rows * h), (40, 40, 40))
        for n, t in enumerate(tiles):
            sheet.paste(t, ((n % 2) * width, (n // 2) * h))
        name = os.path.join(out_dir, "sheet_%03d.jpg" % (k // per))
        sheet.save(name, quality=85)
        names.append(name)
    return names


def main():
    import bake
    import geo
    ap = argparse.ArgumentParser()
    ap.add_argument("id")
    ap.add_argument("--sheets", action="store_true")
    a = ap.parse_args()
    cfg = bake.load_config(a.id)
    cd = os.path.join(bake.cache_dir(a.id), "mapillary")
    os.makedirs(cd, exist_ok=True)
    with open(os.path.join(bake.cache_dir(a.id), "profile.json")) as f:
        prof = json.load(f)
    xz = np.array([prof["x"], prof["z"]]).T
    origin = geo.UTM.transform(*cfg["start"])
    pad = 40.0
    lo = geo.to_lonlat(xz[:, 0].min() - pad, xz[:, 1].max() + pad, origin)
    hi = geo.to_lonlat(xz[:, 0].max() + pad, xz[:, 1].min() - pad, origin)
    images = fetch_list((lo[0], lo[1], hi[0], hi[1]), os.path.join(cd, "list.json"))
    proj = project(images, xz, origin)
    picks = pick(proj, float(prof["s"][-1]))
    with open(os.path.join(cd, "picks.json"), "w") as f:
        json.dump([{k: v for k, v in q.items() if k != "url"} for q in picks], f, indent=0)
    on_road = [q for q in proj if q["dist"] <= MAX_LATERAL]
    print("%d images in the bbox, %d on the road (%d panoramas), %d picked (%d up, %d down)" % (
        len(images), len(on_road), sum(q["pano"] for q in on_road), len(picks), sum(q["dir"] > 0 for q in picks),
        sum(q["dir"] < 0 for q in picks)))
    if not a.sheets:
        download(picks, os.path.join(cd, "img"))
    names = sheets(picks, os.path.join(cd, "img"), os.path.join(cd, "sheets"))
    print("%d contact sheets in %s" % (len(names), os.path.join(cd, "sheets")))


if __name__ == "__main__":
    main()
