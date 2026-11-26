# Oberjoch (B 308, Bad Hindelang to Oberjoch): start, finish and photo corner

Picked from OSM data and the Jochpass Memorial route; the design is in `docs/superpowers/specs/2026-11-25-oberjoch-design.md`
(section "Decisions"). s = metres along the baked line from its first point, side = outside of the corner as seen riding
uphill (-1 left, +1 right). The game starts the race at sample 70 and finishes at n - 150, so the raced stretch is s 70 to
5266 (5.20 km). s is accurate to about 20 m. (25.11.2026: the line start moved 90 m up the road, so every s here is 90 m less
than in the first bake.)

- **Baked line start** 47.50668 N, 10.38333 E: about 80 m past the Bad Hindelang town sign (OSM node 374486105,
  47.50722 N, 10.38285 E). The race start line lies 70 m further up, about 150 m past the sign. It first stood 60 m past the
  sign (line start 10 m below it), but the grid (slots up to about 56 m behind the line) then stood in the bend: the first
  120 m after the sign sweep through about 60 degrees, and `grid_on_straight` failed from slot 2 on (up to 64 degrees off).
  Moved 90 m up the line, the ten slots are within 11.4 degrees of the start's heading.
- **Race finish**: the Oberjoch town sign (OSM node 430237453, 47.51426 N, 10.40042 E, s about 5266). The Jochpass
  Memorial 2023 finishes there ("Ortseingang Oberjoch, about 60 m before the petrol station"; Sunoil node 302742733 at
  47.51492 N, 10.40278 E). The baked line ends 150 m past it, at 47.51483 N, 10.40223 E, s = 5416.
  Line length: 5416 m (5400.9 m of OSM line, 5416 m resampled).
- The Austrian border lies 2.86 km east of the line's easternmost point.

Photo corner candidates (all right-handers, outside on the left):

| id | s (m) | side | lat, lon | what |
| -- | ----- | ---- | -------- | ---- |
| A | 4383 | -1 (left) | 47.51067, 10.39085 | the Kanzel hairpin, a 190 degree right-hander at the "Aussichtspunkt Kanzel am Oberjoch - Paß 1100m" (OSM node 266571558, 47.51069 N 10.39036 E); the tripod stands on the outside on rock and a grass bank (no rail there: survey 4360-4410), not behind a rail. **Config pick**, name KANZEL. |
| B | 3225 | -1 (left) | 47.51231, 10.38655 | the hairpin at the Hirschalpe, 208 degrees |
| C | 1689 | -1 (left) | 47.51057, 10.38341 | the long hairpin low on the climb, 201 degrees |

Hairpins found on the line (turn over 150 degrees within 120 m; s is the middle of the 120 m window, turn in degrees):
s = 612 L 238, 920 R 205, 1650 R 201, 2124 L 221, 2638 R 226, 3026 L 217, 3198 R 208, 4014 L 229, 4354 R 190.
That is nine hairpins, as the ADAC says ("In neun engen Serpentinen windet sich die B 308 ... von Bad Hindelang nach
Oberjoch", https://maps.adac.de/poi/oberjochpass).

## Heights check (DGM1 Bayern against published figures)

`bake.py oberjoch --step heights`, terrain model DGM1 Bayern (1 m, (c) Bayerische Vermessungsverwaltung,
www.geodaten.bayern.de, CC BY 4.0). Real (x1.0) baked figures: 5416 m long, 863.7 m at the line start, 1132.3 m at the end of
the line, 1128.8 m at the Oberjoch town sign (s 5266); gain 268.6 m over the whole line, 261.6 m over the raced 5.20 km
(average 5.0 %); max grade 7.93 %; max grade change over 10 m 0.0214; min radius 13.7 m; one bridge span (OSM) and one
filled dip.

Published figures:

| source | length | gain | other |
| ------ | ------ | ---- | ----- |
| [Jochpass Memorial 2023, Ausschreibung](https://tw-sportsoft.de/Jochpass_Memorial_2023_196696/docs/1_Ausschreibung.pdf) | 5.49 km (Kurhaus Bad Hindelang to Oberjoch Ortseingang) | 300 m | 105 corners |
| [quaeldich.de](https://www.quaeldich.de/paesse/oberjochpass/) | not quoted here | not quoted here | cited as a source for the pass, not for a figure used |
| [ADAC](https://maps.adac.de/poi/oberjochpass) | not given | not given | nine tight serpentines |
| [climbfinder](https://climbfinder.com/en/climbs/oberjochpass-bad-hindelang) | see page | see page | steepest segment average 8.8 % |

Our race is 5.20 km against the published 5.49 km: the Memorial starts at the Kurhaus, a little further down the valley
than our line. Our gain of 262 m against 300 m is about 13 % less, which fits the shorter start (the Kurhaus lies lower).
Nine hairpins match the ADAC. Max grade: ours is 7.9 % on the smoothed centre line, climbfinder's 8.8 % is the average
of its steepest segment; the same remark as on the Kesselberg applies (quoted maxima are taken over short pitches, ours is
smoothed over about 12 m on the centre line).

## Height scale x1.3

The Oberjoch is baked with `"vscale": 1.3` (heights, terrain, far rings and water levels scaled about the start altitude,
863.7 m), so the climb feels as steep as the real road. The line is the same at both scales.

| figure | real (x1.0) | scaled (x1.3) |
| ------ | ----------- | ------------- |
| length | 5416 m | 5416 m |
| altitude at the line start | 863.7 m | 863.7 m |
| altitude at the Oberjoch town sign (s 5266) | 1128.8 m | 1208.3 m |
| altitude at the end of the line | 1132.3 m | 1212.9 m |
| gain over the whole line | 268.6 m | 349.2 m |
| gain over the raced stretch (s 70 to 5266) | 261.6 m | 340.0 m |
| average grade, raced | 5.0 % | 6.5 % |
| max grade | 7.93 % | 10.31 % |
| max grade change over 10 m | 0.0214 | 0.0278 |
| pitch loss over 50 m | 0.0021 | 0.0027 |
| min radius | 13.7 m | 13.7 m |
| world file | not baked | 3 297 146 bytes |

## World bake

DGM1 tile 608_5261 ends at the Austrian border (the survey covers only the first 437 columns); `dem.py` pads such border
tiles with NaN, and the world step fills the missing cells from Copernicus GLO-30 as for any no-data cell. The line itself
is 2.86 km from the border, so no corridor cell needs it: 0 cells filled from GLO-30 in the 152 corridor tiles. The far rings (3 km and beyond) take
GLO-30 over the border as designed.

## Parking lot left out

The OSM lot at about s 215 R (305 before the 90 m start shift; in Bad Hindelang, inside the 16 m bend) was left out of the bake: it lies inside a tight bend, against the spec's "every OSM bay" (ruled in Task 7). Two more car parks were left out as well: one of 285 m² about 90 m off the road below the finish (only a cliff could join it to its neighbours) and one of 68 m² on the hillside by hairpin 3198. 16 lots remain; those beside the road in the spec's list stand at about s 3219 L, 4441 R and 4519 L.

## Bays seen in the images, not in OSM

From the Mapillary survey (`oberjoch.survey.json`); baked s, about ±20 m; side riding uphill.

| s (m) | side | surface |
| ----- | ---- | ------- |
| 1360 | left | asphalt |
| 1505–1545 | right | concrete grass pavers |
| 2120 | right | asphalt |
| 3230 | right | gravel |
