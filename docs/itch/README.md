# APEX on itch.io: release kit

Everything for the itch.io page: cover candidates, screenshots, the page text, the form answers and the upload (a wrapper that frames the live game). Nothing here is uploaded yet; the itch account and every click there are Benedikt's.

## Decisions (15.12.2026)

- **Cover:** `cover/1-duetto-oberjoch.jpg`.
- **The game runs as the live wrapper** (`wrapper/index.html`): it frames https://apex-moto.online, so leaderboards, WEEKLY and lobbies work and itch always shows the current game. Tested in Chrome in itch's own iframe nesting (menu, API, Supabase realtime, storage, keyboard; gamepad and fullscreen allowed by the frame policies). itch players get their own player (browser storage is split by site). Safari keeps framed storage only until it quits, so Safari gets a card that opens the game in its own tab, with "play here anyway".
- **AI disclosure: yes** (Code, Text & Dialog, Graphics, Sound). The description's last paragraph says who did what.
- **Community:** Comments.
- **Datenschutz:** section 3 "Spielen auf itch.io" (and itch in section 11).

Not taken: an offline zip of the game (no leaderboards, WEEKLY or lobbies, a new upload with every update) and a link-only page (itch does not list those).

## Step by step (Benedikt, in the itch account)

1. **Zip the wrapper:** `cd docs/itch/wrapper && zip ../apex-itch.zip index.html` (the zip holds only index.html).
2. **Create new project** on itch.io:
   - Title, Project URL and Short description: see "Title, URL, tagline" below.
   - Classification **Games**, Kind of project **HTML**, Release status **Released**, Pricing **No payments**.
   - **Uploads:** `apex-itch.zip`, tick **"This file will be played in the browser"**.
   - **Embed options:** **Embed in page**, manually set size **1280 x 720**; **Mobile friendly** off; **Automatically start on page load** off (it loads about 33 MB); **Fullscreen button** on; **Enable scrollbars** off; SharedArrayBuffer off.
   - **Details:** Description (paste the section below), Genre **Racing**, Tags, AI disclosure, Custom noun empty, Community **Comments**.
   - **Cover image:** `cover/1-duetto-oberjoch.jpg`. **Screenshots:** in the order below.
   - **Visibility:** **Draft**. Save.
3. **Test the draft** (the edit page links to it while it is a draft):
   - **Chrome:** "Run game", wait for the menu, ride one lap with the keyboard. Click once into the game first if keys do nothing. Then the pad (menu and a lap), rumble, and itch's fullscreen button (bottom right of the frame).
   - **Safari:** the card "PLAY ON APEX-MOTO.ONLINE" must show; the button opens the game in a new tab.
   - Look at the page itself: cover, screenshots, description and the links to Datenschutz and Impressum.
4. **Go public** at the public start (around 28.12.): Visibility **Public**, save.

## Screenshots

`screens/` holds the 26 showcase pictures in English (1280x720), `photos/` the photo point pictures the game itself takes (1600x900, from the photographer at Waldring Turn 10, Kesselberg Hairpin 4 and Oberjoch Kanzel; `oberjoch-duetto-duel.jpg` is Benedikt's own). Suggested order for the page (itch: 3-5 recommended, more are fine):

1. `screens/ride-capovento.jpg`
2. `photos/oberjoch-duetto-duel.jpg`
3. `screens/ride-kesselberg.jpg`
4. `screens/ride-wet.jpg`
5. `screens/ride-race.jpg`
6. `screens/screen-board.jpg`
7. `photos/waldring-fumo.jpg`
8. `screens/bike-tempesta.jpg`

## Title, URL, tagline

- **Title:** `APEX — Motorcycle Hotlaps`
- **Project URL:** `apex-moto` (matches the domain) or `apex-motorcycle-hotlaps`
- **Tagline:** `Free browser hotlaps on 9 bikes: real Alpine roads, ghosts and online leaderboards.`

## Description (paste into the itch editor)

> Formatting note: itch's editor takes headings, bold, bullet lists and links. Keep the first line as the hook, it shows in previews.

**Chase the perfect lap: a free 3D motorcycle hotlap game in your browser. Nothing to install.**

APEX is a relaxed hotlap game for the months you can't ride. Pick a bike, learn a road corner by corner, and shave tenths off your time against your own ghost and the fastest riders on the online leaderboards.

▶ **Play here, or full screen at [apex-moto.online](https://apex-moto.online)**

### What you do

- **Hotlaps against ghosts:** ride against the ghost of your best lap with a live delta, or against the ghost of the leader or the rider just above you on the board.
- **Online leaderboards** per track and per bike, with **medals** (Bronze, Silver, Gold, Alien) and a **rank** next to your name: Beginner, Intermediate, Expert or Alien. Every time on the board is checked on the server.
- **Record crowns:** gold for the fastest time on a track over all bikes, blue for the fastest wet run.
- **Weekly challenge:** each week one track, one bike and one weather, with its own leaderboard. Win a week (3 riders or more) and you get a winner's emblem.
- **Races against AI riders:** 3 to 9 opponents, 4 difficulty levels. They use the same physics as you, overtake and make the odd mistake.
- **Online lobbies** for up to 4 riders: share a code with friends, or open a public lobby and join others from the server browser.
- **No account:** pick a name and ride.

### The roads

- **Schwarzhornpass:** a fictional mountain pass. Ten hairpins to the summit, forest and evening sun in between.
- **Kesselberg:** the old mountain road from the Kochelsee up to the Walchensee in Bavaria, where hill climbs were raced in the 1920s and 30s.
- **Oberjoch:** the Jochstraße from Bad Hindelang up to Oberjoch, nine tight hairpins and hardly a straight.
- **Waldring:** a circuit in the same forest as the pass, mostly turning left. A photographer at Turn 10 takes your picture, and you can save it.
- **Waldring Motard:** tarmac, dirt and a little jump.
- **Capo Vento:** a seaside circuit with a lighthouse and a harbour.
- **Mesa Roja:** a circuit through a red sandstone canyon.
- **Kestrel Downs:** a circuit over green hills, with eight bends in one long run.

Kesselberg and Oberjoch are built from open map and terrain data (OpenStreetMap, official Bavarian elevation data). Every track can be ridden at golden hour, in clear weather or **after the rain**: a wet, mirror-like road with less grip and spray behind the wheels.

### The bikes

Nine bikes, each with its own handling, power curve and engine sound (synthesised live, not samples):

- **CORSA 600** – supersport, inline four
- **STRADA V4** – superbike, V4
- **SAETTA 1000** – superbike, inline four
- **FUMO 500** – 1990s-style 500 GP two-stroke
- **TEMPESTA GP** – GP prototype, the fastest bike in the game
- **DUETTO 1200** – naked V-twin
- **MOTARD 450** – supermoto
- **RALLY 450** – Dakar-style rally bike
- **TERRA 1250** – adventure bike with a boxer twin, the most torque in the game

### How it rides

You steer by asking for a lean angle, and the bike has to roll into it. Each tyre has its own grip limit: too much throttle while leaned slides the rear, braking while leaned pushes the front. Trail-brake to tighten your line, hang off for more grip, wheelie out of slow corners. Crash and you'll know why: lowside, highside, looping it, over the bars.

- **Assists:** FULL (learning), SPORT, OFF (fastest, hardest).
- **STEER ASSIST** (on by default) leans the bike as far as the road ahead needs; turn it off for full control.
- **Cameras:** chase, helmet, chest, tail cam and top-down.

### Controls

| | Keyboard | Gamepad |
|---|---|---|
| Steer | A / D | left stick |
| Throttle / front brake | W / S | RT / LT |
| Rear brake | Space | LB |
| Hang off left / right | ← / → | right stick ← → |
| Weight forward / back (wheelie) | ↑ / ↓ | right stick ↑ ↓ |
| Camera | C | Y |
| Look back (hold) | Q | X |
| Back onto the road | R | B |
| Pause / mute | Esc / M | Start |

Hold Shift for gentle throttle and brakes. Xbox, PlayStation and other standard gamepads work, with rumble.

### Runs on

- **In the browser**, nothing to install. Best in **Chrome, Edge or Firefox** on a computer. In Safari, play on [apex-moto.online](https://apex-moto.online): Safari forgets a player inside the itch frame when it quits.
- Keyboard or gamepad needed: there are no touch controls on phones and tablets.
- Graphics from **HIGH** down to **ULTRA LOW** and **TRASH** for weak laptops; if frames run long, the game lowers the resolution by itself.
- English and German (follows your browser, switch in the settings).
- First visit loads about 33 MB.

### Credits

Bike models (restyled; none of their textures, decals or lettering are used):
- **FUMO 500** bodywork, rims and exhausts from ["MICK DOOHAN NSR 500 #4 -@HARYAABIMA_VISUALGARAGE"](https://sketchfab.com/3d-models/mick-doohan-nsr-500-4-haryaabima-visualgarage-ad35fccc59d64949b5b99aa72984b36f) by haryaabima_visualgarage (Sketchfab), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: own colours and lettering, rims fitted to the game's tyres, set on the game's own frame and running gear.
- **TEMPESTA GP** bodywork shells from ["Ducati Lenovo Team - MotoGP26"](https://sketchfab.com/3d-models/ducati-lenovo-team-motogp26-497ac78767344110a0046a3ab4a5d058) by Kenny Vertex (Sketchfab), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: own paint and lettering, set on the STRADA's frame and running gear.
- **TERRA 1250** from ["BMW Motorcycle 3D"](https://sketchfab.com/3d-models/bmw-motorcycle-3d-13ad7929db284c5b9bc55c6ba95d0bd4) by arunachaljob.in (Sketchfab), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: reshaped front, own headlight, own livery, badges removed, own silencer, no luggage rack, new tyres and brake discs, no textures.
- **SAETTA 1000** from ["Motorbike 1000RR SBK"](https://www.cgtrader.com/free-3d-models/vehicle/motorcycle/motorbike-1000rr-sbk) by jpirog (CGTrader, Royalty Free License), restyled with own panels, nose and livery.

Map and terrain data for Kesselberg and Oberjoch:
- Map © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0
- DGM1 © Bayerische Vermessungsverwaltung, [www.geodaten.bayern.de](https://www.geodaten.bayern.de), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Copernicus DEM GLO-30: contains modified Copernicus DEM data © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA
- Street imagery © [Mapillary](https://www.mapillary.com) contributors, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) (facts read by eye only; no image is shipped)

Nature and track-side models: Quaternius Stylized Nature MegaKit and Kenney Racing Kit (CC0). Software: [three.js](https://github.com/mrdoob/three.js) and [supabase-js](https://github.com/supabase/supabase-js) (MIT). Full list: [apex-moto.online/credits.html](https://apex-moto.online/credits.html)

Made by Benedikt, with Claude (an AI model) writing the code and the texts and the tools that build the models, tracks and engine sounds; the game idea, the riding feel, the testing, the photos and every decision are his.

[Privacy policy (Datenschutz)](https://apex-moto.online/datenschutz.html) · [Legal notice (Impressum)](https://apex-moto.online/impressum.html) · Contact: apex.moto.game@gmail.com

---

### Auf Deutsch

**Motorrad-Saison vorbei? Dann eben Bestzeiten im Browser.**

APEX ist ein kostenloses 3D-Motorrad-Hotlap-Spiel für den Winter, ohne Installation. Neun Bikes, der Kesselberg und das Oberjoch aus echten Karten- und Geländedaten, ein fiktiver Pass und vier Rundkurse.

- Fahr gegen deinen eigenen Geist und die Geister der Schnellsten auf den Online-Bestenlisten.
- Medaillen, Ränge (Beginner bis Alien) und Rekord-Kronen.
- Jede Woche eine neue Wochen-Challenge mit eigener Bestenliste.
- Rennen gegen KI-Fahrer oder mit Freunden in einer Online-Lobby (bis 4 Fahrer).
- Tastatur oder Gamepad, LENKHILFE für den Einstieg, Grafik bis hinunter zu TRASH für schwache Laptops.
- Das Spiel ist komplett auf Deutsch (stellt sich nach der Browsersprache ein).

▶ **[apex-moto.online](https://apex-moto.online)**

---


## Form, field by field

| Field | Answer |
|---|---|
| Classification | Games |
| Kind of project | HTML (see decision 2) |
| Release status | Released |
| Pricing | No payments (donations, if ever, via Ko-fi, not itch) |
| Genre | Racing |
| Tags | motorcycle, motorbike, time-attack, leaderboard, driving, physics, low-poly, 3d, multiplayer, singleplayer |
| Website link | https://apex-moto.online |
| Inputs | Keyboard, Mouse, Gamepad (any), Xbox controller, PlayStation controller |
| Multiplayer | Server-based networked multiplayer |
| Languages | English, German |
| Average session | A few minutes |
| AI generation disclosure | Yes: Code, Text & Dialog, Graphics, Sound (see decision 3) |
| Community | Comments |
| Visibility | Draft until the public start (around 28.12.), then Public |
