# Kesselberg: start, finish and photo corner

Picked from OSM data; start, finish and photo corner were ridden and accepted by Benedikt. OSM snapshot: `timestamp_osm_base 2026-11-24T02:36:04Z`. s = metres along the baked line from the start,
side = outside of the corner as seen riding uphill (-1 left, +1 right). s is accurate to about 20 m.

- **Start** 47.63749 N, 11.35166 E: on the B11 just after the last houses of Altjoch / Kochel's southern edge (the last
  building within 40 m of the road is ~60 m before it), at the foot of the hairpin section. The lake itself is about
  1 km away from here, so this is not on the shore.
- **Finish** 47.62157 N, 11.34920 E: the OSM pass node "Kesselberg", ele 858 m, with the parking areas beside it.
  Line length start to finish: 4675 m.

Photo corner candidates (all right-handers have their outside on the left):

| id | s (m) | side | lat, lon | what |
| -- | ----- | ---- | -------- | ---- |
| A | 720 | -1 (left) | 47.63767, 11.35674 | 4th hairpin of the opening switchbacks, a right-hander; parking bay 38 m off the apex on the outside. **Config pick.** |
| B | 1665 | -1 (left) | 47.63407, 11.35392 | right-hander higher up, parking bay 37 m away, wide view back down towards the lake |
| C | 550 | +1 (right) | 47.63637, 11.35573 | 3rd hairpin, a left-hander in the same opening sequence |

Hairpins found on the line (turn over 100 degrees within 80 m): s = 310 L, 395 R, 550 L, 720 R, 1665 R, 2115 L, 2640 R,
2870 L, 3665 L, 3890 R.

## Heights check (DGM1 Bayern against published figures)

`bake.py kesselberg --step heights`, terrain model DGM1 Bayern (1 m, (c) Bayerische Vermessungsverwaltung,
www.geodaten.bayern.de, CC BY 4.0). Baked: 4692 m long, y 620.6 m at the start, 858.5 m at the finish (the OSM pass
node says ele 858, so the model agrees with it to half a metre), gain 238 m, max grade 7.7 %, max grade change over
10 m 0.015, min radius 20 m.

Published figures for the climb from Kochel am See (the north ramp):

| source | length | gain | average | max |
| ------ | ------ | ---- | ------- | --- |
| [alpenvettern.de/2015/07/16/kesselberg](https://alpenvettern.de/2015/07/16/kesselberg/) | 5.1 km | 250 hm | 5 % | 12 % |
| [radsport-news.com, "Der Kesselberg"](https://www.radsport-news.com/freizeit/freizeitnews_120333.htm) | 5 km | 250 hm | 5 % | not given, "no really steep ramps" |
| [alpenpaesse.de/alpenpaesse/kesselberg](https://www.alpenpaesse.de/alpenpaesse/kesselberg) | whole route 15 km | not given | not given | 9 % (whole route), pass 858 m |

Gain and length: the published climbs start in Kochel town, ours at the last houses of Altjoch, about 0.4 km later and
roughly 12 m higher (Kochel at about 610 m is my inference, not a quoted figure). That explains the shorter length
(4.69 vs 5.1 km) and the smaller gain (238 vs 250 hm, 4.8 % less; within the 5 % target).

Max grade: ours is 7.7 % on the smoothed centre line, the published figures say 12 % (alpenvettern) or 9 % (alpenpaesse,
whole route). The difference is not forced to match: quoted maxima are usually taken on the inside of a hairpin or on a
short pitch, and our profile is smoothed over about 12 m and measured on the centre line. The game makes the hairpin
inside steeper by itself (roadY), so the centre-line figure is the right input. The mean of 5 % is met (238 m over
4.69 km = 5.1 %).

Gullies: five bridges are tagged in OSM (s about 254-281, 1133-1168, 3461-3500, 3714-3742, 4095-4119) and one more
5 m deep gully (about s = 4355-4370) is not; in the DGM1 these show as deep gullies with steep flanks. The heights step
replaces each, plus 8 m on either side, with a straight line between the road on both sides (report key `filled_dips`).

## Height scale ×1.3 (26.11.2026; ×1.2 on 25.11.2026)

The Kesselberg is baked with `"vscale": 1.3` (×1.2 at first; the owner asked for ×1.3 after a test ride on 26.11.2026): heights, terrain and lake levels scaled about the start altitude, 620.7 m.
It was steepened at the owner's request so the climb feels as steep as the real road does; the real road is steeper
in places than our smoothed centre line (see the max grade note above). Re-baking at ×1.0 first reproduced the
committed files byte for byte (same OSM snapshot and DGM1 tiles); only then was the scale set.

| figure | real (×1.0) | ×1.2 | ×1.3 (baked) |
| ------ | ----------- | ---- | ------------ |
| length | 4692 m | 4692 m | 4692 m |
| altitude at the start | 620.6 m | 620.6 m | 620.6 m |
| altitude at the finish | 858.5 m | 906.0 m | 929.9 m |
| gain | 238.0 m | 285.6 m | 309.4 m |
| max grade | 7.67 % | 9.20 % | 9.97 % |
| max grade change over 10 m | 0.0161 | 0.0194 | 0.0209 |
| pitch loss over 50 m | 0.0018 | 0.0022 | 0.0023 |
| left edge: rail / wall / rock / bank / none | 20.9 / 4.6 / 21.6 / 18.8 / 34.0 % | 21.0 / 4.6 / 21.6 / 19.8 / 33.0 % | 21.3 / 4.6 / 21.6 / 20.2 / 32.2 % |
| right edge: rail / bales / wall / rock / bank / none | 38.3 / 0.4 / 2.6 / 3.0 / 11.8 / 43.8 % | 39.8 / 0.3 / 2.6 / 3.0 / 12.3 / 41.9 % | 41.1 / 0.3 / 2.6 / 3.0 / 12.7 / 40.3 % |
| edge runs | 672 | 657 | 636 |
| world file | 3 290 408 bytes | 3 290 412 bytes | 3 290 451 bytes |

Cells filled from GLO-30 where DGM1 had no data: 0 in the corridor at every scale. The ×1.3 figures for grade and altitude are the ×1.0 ones scaled (the scale is linear about the start altitude). The steeper terrain turns some
unprotected stretches into bank and rail (the none share drops by about one to two points per side). The test server's
Kesselberg leaderboard starts fresh because the track print changes.
