# Kesselberg: start, finish and photo corner (provisional, for Benedikt to confirm)

Picked from OSM data alone, not yet confirmed on the ground. s = metres along the baked line from the start,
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
node says ele 858, so the model agrees with it to half a metre), gain 238 m, max grade 12.0 %, min radius 20 m.

Published figures for the climb from Kochel am See (the north ramp):

| source | length | gain | average | max |
| ------ | ------ | ---- | ------- | --- |
| [alpenvettern.de/2015/07/16/kesselberg](https://alpenvettern.de/2015/07/16/kesselberg/) | 5.1 km | 250 hm | 5 % | 12 % |
| [radsport-news.com, "Der Kesselberg"](https://www.radsport-news.com/freizeit/freizeitnews_120333.htm) | 5 km | 250 hm | 5 % | not given, "no really steep ramps" |
| [alpenpaesse.de/alpenpaesse/kesselberg](https://www.alpenpaesse.de/alpenpaesse/kesselberg) | whole route 15 km | not given | not given | 9 % (whole route), pass 858 m |

Difference in start: the published climbs start in Kochel town (about 610 m, close to the lake), ours at the last houses
of Altjoch, about 0.4 km later and 12 m higher. That explains the shorter length (4.69 vs 5.1 km) and the smaller gain
(238 vs 250 hm, 4.8 % less). Max grade 12.0 % against 12 % (alpenvettern); the 9 % of alpenpaesse covers the whole
route and is not a hairpin-section figure. The 894 m some pages give is a different point (the Kesselberg summit
beside the road), not the pass node. Check passed (gain within 5 %, max grade within 1 point).

Two culvert/bridge gaps that OSM does not tag (about s = 255-275 and 4355-4370) show in the DGM1 as 5 m deep gullies;
the heights step fills them with a straight line (report key `filled_dips`).
