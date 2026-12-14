/* APEX — game: session flow, input, camera, HUD, menus. */
(function () {
  'use strict';
  const AX = window.AX, THREE = window.THREE;
  const { clamp, lerp, damp, smoothstep, mod, SURF } = AX;
  const $ = (id) => document.getElementById(id);
  const H = 1 / 120;                              // physics step

  /* ------------------------------------------------------------------ text */
  const STR = {
    de: { lap: 'RUNDE', best: 'BEST', modeRace: 'RENNEN', modeTT: 'ZEITFAHREN', laps: 'RUNDEN', opponents: 'GEGNER', difficulty: 'KI-STÄRKE', d0: 'LEICHT', d1: 'MITTEL', d2: 'SCHWER', d3: 'PROFI',
      assists: 'FAHRHILFEN', a0: 'VOLL', a1: 'SPORT', a2: 'AUS', camera: 'KAMERA', c0: 'VERFOLGER', c1: 'FAHRERSICHT', c2: 'VON OBEN', c3: 'BRUSTKAMERA', c4: 'HECKKAMERA', quality: 'GRAFIK', qT: 'TRASH', qU: 'ULTRA NIEDRIG', q0: 'NIEDRIG', q1: 'MITTEL', q2: 'HOCH', volume: 'LAUTSTÄRKE', kbAssist: 'LENKHILFE', on: 'AN', off: 'AUS', noteKbA: 'Tastatur: A/D halten legt das Motorrad so weit in die Kurve, wie die Straße vor dir verlangt. Länger halten = mehr Schräglage. Controller: Stick in die Kurve legt es mindestens so weit um, mehr Stick = mehr Schräglage; der Fahrer hängt sich selbst rein, Stick vor/zurück verlagert das Gewicht.', noteKbOff: 'Tastatur: A/D halten legt das Motorrad voll um, Antippen hält eine mittlere Schräglage. Controller: der Stick allein bestimmt die Schräglage, der rechte Stick den Körper.',
      start: 'START', paused: 'PAUSE', resume: 'WEITER', restart: 'NEUSTART', toMenu: 'MENÜ', again: 'NOCHMAL',
      speed: 'GESCHWINDIGKEIT', accel: 'BESCHLEUNIGUNG', torque: 'DREHMOMENT', agility: 'HANDLING', lean: 'SCHRÄGLAGE', brake: 'BREMSE', go: 'LOS!', finish: 'ZIEL', place: 'PLATZ', fastest: 'SCHNELLSTE RUNDE', newBest: 'NEUE BESTZEIT', lastLap: 'LETZTE RUNDE',
      wheelie: 'WHEELIE', crash_lowside: 'LOWSIDER', crash_highside: 'HIGHSIDER', crash_wall: 'EINSCHLAG', crash_loop: 'ÜBERSCHLAG', crash_stoppie: 'STOPPIE-ABFLUG', crash_offroad: 'ABFLUG', crash_contact: 'KOLLISION', you: 'DU', bestLap: 'Beste Runde', loading: 'STRECKE WIRD GEBAUT', trackMissing: 'Streckendaten fehlen',
      keys: '<kbd>A</kbd><kbd>D</kbd> Lenken · <kbd>W</kbd> Gas · <kbd>S</kbd> Vorderradbremse · <kbd>Leertaste</kbd> Hinterradbremse<br><kbd>←</kbd><kbd>→</kbd> Körper zur Kurveninnenseite (mehr Grip, mehr Schräglage) · <kbd>↑</kbd> Gewicht nach vorn (besser beschleunigen, weniger Wheelie, Windschatten) · <kbd>↓</kbd> Gewicht nach hinten / aufrichten (besser bremsen, kein Stoppie, Wheelie mit Gas)<br>Leicht bremsen in Schräglage (Trail-Braking) lenkt schärfer ein · Hinterradbremse oder Gewicht nach vorn beim Bremsen stellt das Heck quer<br><kbd>Shift</kbd> halten: sanft Gas geben und bremsen · ohne Körper-Taste hängt sich der Fahrer selbst in die Kurve<br><kbd>C</kbd> Kamera · <kbd>R</kbd> Zurücksetzen · <kbd>Esc</kbd> Pause · <kbd>M</kbd> Ton',
      cam_chase: 'VERFOLGER', cam_pole: 'HECKKAMERA', cam_pov: 'FAHRERSICHT', cam_chest: 'BRUSTKAMERA', cam_tv: 'TOP-DOWN', cam_follow: 'MITDREHEND', toSummit: 'BIS ZUM GIPFEL', alt: 'HÖHE',
      hint: [['W', 'GAS'], ['S', 'BREMSE'], ['Leertaste', 'HINTERRAD'], ['A D', 'LENKEN'], ['← → ↑ ↓', 'KÖRPER'], ['C', 'KAMERA']],
      settings: 'EINSTELLUNGEN', setNext: 'Gilt ab dem nächsten Start (Neustart oder nächstes Rennen). Die Auflösung ändert sich sofort.', wx0: 'ABENDSONNE', wx1: 'KLAR', wx2: 'NASS', wetMark: 'NASS', controls: 'STEUERUNG', back: 'ZURÜCK',
      nav: [['↑ ↓', 'WÄHLEN'], ['← →', 'ÄNDERN'], ['Enter', 'OK'], ['Esc', 'ZURÜCK']],
      qNote: { trash: 'Für ganz schwache Rechner: kaum Gras, wenige Bäume, feste Schatten (das Motorrad wirft keinen), niedrige Auflösung.', ultra: 'Für schwache Rechner: viel weniger Gras und Bäume abseits der Straße, einfachere Schatten, geringere Auflösung.', low: 'Für ältere Rechner: weniger Gras, kleinere Schatten.', medium: 'Ausgewogen: scharfes Bild, etwas weniger Gras.', high: 'Volle Schärfe, volles Gras, feinste Schatten. Wird es zu langsam, senkt das Spiel die Auflösung selbst.' },
      volNote: 'Gesamtlautstärke. M schaltet im Spiel stumm.', langNote: 'Sprache der Menüs.',
      length: 'LÄNGE', climb: 'HÖHE', yourBest: 'DEINE BESTZEIT', sector: 'SEKTOR', gold: 'GOLD', silver: 'SILBER', bronze: 'BRONZE', toBest: 'ZUR BESTZEIT', firstRun: 'ERSTE ZEIT',
      ctlRide: 'FAHREN', ctlBody: 'KÖRPER', ctlMore: 'SONSTIGES',
      ctl: [['W', 'Gas'], ['S', 'Vorderradbremse'], ['Leertaste', 'Hinterradbremse'], ['A D', 'Lenken'], ['Shift', 'gehalten: sanft Gas und Bremse']],
      ctlB: [['← →', 'Hanging-off zur Seite: mehr Grip, mehr Schräglage'], ['↑', 'Gewicht vorne: Wheelie unterdrücken, Windschatten'], ['↓', 'Gewicht hinten: stabiler bremsen, Wheelie mit Gas']],
      ctlM: [['C', 'Kamera'], ['Q', 'nach hinten schauen (halten)'], ['R', 'zurück auf die Straße'], ['Esc', 'Pause'], ['M', 'Ton aus'], ['F', 'FPS'], ['Mausrad', 'Kamera-Abstand']],
      ctlTip: 'Leicht weiterbremsen beim Einlenken zieht das Motorrad enger in die Kurve. Hart bremsen und kurz lenken, dazu die Hinterradbremse, stellt das Heck quer. Ohne Körper-Taste hängt sich der Fahrer selbst in die Kurve (Controller: mit LENKHILFE, dann lenkt der linke Stick vor/zurück auch das Gewicht).' },
    en: { lap: 'LAP', best: 'BEST', modeRace: 'RACE', modeTT: 'TIME TRIAL', laps: 'LAPS', opponents: 'OPPONENTS', difficulty: 'AI LEVEL', d0: 'EASY', d1: 'MEDIUM', d2: 'HARD', d3: 'EXPERT',
      assists: 'ASSISTS', a0: 'FULL', a1: 'SPORT', a2: 'OFF', camera: 'CAMERA', c0: 'CHASE', c1: 'HELMET', c2: 'TOP-DOWN', c3: 'CHEST CAM', c4: 'TAIL CAM', quality: 'GRAPHICS', qT: 'TRASH', qU: 'ULTRA LOW', q0: 'LOW', q1: 'MEDIUM', q2: 'HIGH', volume: 'VOLUME', kbAssist: 'STEER ASSIST', on: 'ON', off: 'OFF', noteKbA: 'Keyboard: holding A/D leans the bike as far as the road ahead needs. Hold longer for more lean. Pad: the stick into a bend leans it at least that far, more stick for more lean; the rider hangs off by himself, stick forward/back shifts the weight.', noteKbOff: 'Keyboard: holding A/D leans the bike all the way, tapping holds a medium lean. Pad: the stick alone sets the lean, the right stick the body.',
      start: 'START', paused: 'PAUSED', resume: 'RESUME', restart: 'RESTART', toMenu: 'MENU', again: 'AGAIN',
      speed: 'SPEED', accel: 'ACCELERATION', torque: 'TORQUE', agility: 'HANDLING', lean: 'LEAN', brake: 'BRAKES', go: 'GO!', finish: 'FINISH', place: 'PLACE', fastest: 'FASTEST LAP', newBest: 'NEW BEST LAP', lastLap: 'FINAL LAP',
      wheelie: 'WHEELIE', crash_lowside: 'LOWSIDE', crash_highside: 'HIGHSIDE', crash_wall: 'IMPACT', crash_loop: 'LOOPED IT', crash_stoppie: 'OVER THE BARS', crash_offroad: 'OFF THE ROAD', crash_contact: 'CONTACT', you: 'YOU', bestLap: 'Best lap', loading: 'BUILDING CIRCUIT', trackMissing: 'Track data missing',
      keys: '<kbd>A</kbd><kbd>D</kbd> steer · <kbd>W</kbd> throttle · <kbd>S</kbd> front brake · <kbd>Space</kbd> rear brake<br><kbd>←</kbd><kbd>→</kbd> hang off to the inside (more grip, more lean) · <kbd>↑</kbd> weight forward (better drive, fewer wheelies, tucks in) · <kbd>↓</kbd> weight back / sit up (better braking, no stoppie, wheelie with throttle)<br>Light braking while leaned (trail braking) turns in sharper · rear brake or weight forward under braking backs the rear in<br>Hold <kbd>Shift</kbd> for gentle throttle and brakes · with no body key held the rider hangs off into the corner by himself<br><kbd>C</kbd> camera · <kbd>R</kbd> reset · <kbd>Esc</kbd> pause · <kbd>M</kbd> mute',
      cam_chase: 'CHASE', cam_pole: 'TAIL CAM', cam_pov: 'HELMET CAM', cam_chest: 'CHEST CAM', cam_tv: 'TOP-DOWN', cam_follow: 'ROTATING', toSummit: 'TO SUMMIT', alt: 'ALTITUDE',
      hint: [['W', 'THROTTLE'], ['S', 'BRAKE'], ['Space', 'REAR'], ['A D', 'STEER'], ['← → ↑ ↓', 'BODY'], ['C', 'CAMERA']],
      settings: 'SETTINGS', setNext: 'Takes effect from the next start (restart or next race). The resolution changes at once.', wx0: 'GOLDEN HOUR', wx1: 'CLEAR', wx2: 'WET', wetMark: 'WET', controls: 'CONTROLS', back: 'BACK',
      nav: [['↑ ↓', 'SELECT'], ['← →', 'CHANGE'], ['Enter', 'OK'], ['Esc', 'BACK']],
      qNote: { trash: 'For the weakest computers: hardly any grass, few trees, fixed shadows (the bike throws none), a low resolution.', ultra: 'For weak computers: far less grass and fewer trees away from the road, simpler shadows, a lower resolution.', low: 'For older computers: less grass, smaller shadows.', medium: 'Balanced: a sharp picture, slightly less grass.', high: 'Full sharpness, full grass, finest shadows. If it runs slow, the game lowers the resolution by itself.' },
      volNote: 'Master volume. M mutes in game.', langNote: 'Menu language.',
      length: 'LENGTH', climb: 'CLIMB', yourBest: 'YOUR BEST', sector: 'SECTOR', gold: 'GOLD', silver: 'SILVER', bronze: 'BRONZE', toBest: 'TO YOUR BEST', firstRun: 'FIRST TIME',
      ctlRide: 'RIDING', ctlBody: 'BODY', ctlMore: 'MORE',
      ctl: [['W', 'Throttle'], ['S', 'Front brake'], ['Space', 'Rear brake'], ['A D', 'Steer'], ['Shift', 'held: gentle throttle and brakes']],
      ctlB: [['← →', 'Hang off to the side: more grip, more lean'], ['↑', 'Weight forward: keep the front down, tuck in'], ['↓', 'Weight back: steadier braking, wheelie on the gas']],
      ctlM: [['C', 'Camera'], ['Q', 'Look back (hold)'], ['R', 'Back onto the road'], ['Esc', 'Pause'], ['M', 'Mute'], ['F', 'FPS'], ['Wheel', 'Camera distance']],
      ctlTip: 'A little brake while turning in pulls the bike tighter. Brake hard, flick the bars and add rear brake to back it in. With no body key held the rider hangs off by himself (pad: with STEER ASSIST on, and the left stick forward/back shifts the weight too).' }
  };
  let T = STR.de;

  /* ------------------------------------------------------------------ settings */
  const KEY = 'apex3_settings';
  // electronics (physics.js AX.ELEC): names, levels and what each does, for the menu, the dash and the keys 1-4
  Object.assign(STR.de, { eTC: 'TRAKTIONSKONTROLLE', eABS: 'ABS', eWC: 'WHEELIE-KONTROLLE', eEB: 'MOTORBREMSE', eOff: 'AUS', eFront: 'NUR VORNE', eCorner: 'KURVEN-ABS', eStrong: 'STARK', eMid: 'MITTEL', eWeak: 'SCHWACH'});
  Object.assign(STR.en, { eTC: 'TRACTION CONTROL', eABS: 'ABS', eWC: 'WHEELIE CONTROL', eEB: 'ENGINE BRAKE', eOff: 'OFF', eFront: 'FRONT ONLY', eCorner: 'CORNERING', eStrong: 'STRONG', eMid: 'MEDIUM', eWeak: 'WEAK'});
  Object.assign(STR.de, { assistNext: 'gilt ab Neustart' }); Object.assign(STR.en, { assistNext: 'from the next start' });      // the level chosen in the pause (pauseAids)
  Object.assign(STR.de, { fetching: 'Lädt', building: 'Welt wird gebaut …', warming: 'WIRD VORBEREITET …' }); Object.assign(STR.en, { fetching: 'Loading', building: 'Building the world …', warming: 'GETTING READY …' });      // the loading screen: the files START needs, then the build, then the warm-up (warmUp)
  Object.assign(STR.de, { lbPrep: 'Die Strecke lädt …', lbPrepWait: 'Warte auf die anderen …' }); Object.assign(STR.en, { lbPrep: 'Loading the track …', lbPrepWait: 'Waiting for the others …' });
  Object.assign(STR.de, { impressum: 'IMPRESSUM', datenschutz: 'DATENSCHUTZ', creditsPage: 'CREDITS', discord: 'DISCORD', kontakt: 'KONTAKT', donate: 'SPENDEN', resDonate: '♥ APEX UNTERSTÜTZEN', phone: 'APEX braucht Tastatur oder Gamepad – am besten am Computer.', phoneGo: 'trotzdem ansehen' });      // the legal pages (new tab), the contact links and the notice on phones
  Object.assign(STR.en, { impressum: 'LEGAL NOTICE', datenschutz: 'PRIVACY', creditsPage: 'CREDITS', discord: 'DISCORD', kontakt: 'CONTACT', donate: 'DONATE', resDonate: '♥ SUPPORT APEX', phone: 'APEX needs a keyboard or a gamepad – best on a computer.', phoneGo: 'look anyway' });
  Object.assign(STR.de, { tyrePos: 'REIFENANZEIGE', tyreDown: 'UNTEN', tyreUp: 'OBEN MITTIG', tyreNote: 'Die Leiste, die rot wird, kurz bevor der Reifen wegrutscht: unten in der Mitte oder oben in der Mitte, näher an der Straße vor dir.' });
  Object.assign(STR.en, { tyrePos: 'TYRE GAUGE', tyreDown: 'BOTTOM', tyreUp: 'TOP CENTRE', tyreNote: 'The bar that turns red just before the tyre lets go: bottom centre or top centre, closer to the road ahead.' });
  Object.assign(STR.de, { ghostNote: 'Im Zeitfahren fährt deine Bestzeit als blaues Motorrad mit. Einen Geist aus der Bestenliste (GEGEN … FAHREN) siehst du immer.', ghostNext: 'AN gilt ab dem nächsten Start.' });      // the GEIST row (settingsRows)
  Object.assign(STR.en, { ghostNote: 'In time trial your best run rides along as a blue bike. A ghost you pick from the leaderboard (RACE …) always shows.', ghostNext: 'ON takes effect from the next start.' });
  // the same hints for a pad: {action} becomes the symbol of the pad in the hand (AX.Pad.glyph), see hintHtml
  Object.assign(STR.de, { hintPad: [['{throttle}', 'GAS'], ['{frontBrake}', 'BREMSE'], ['{rearBrake}', 'HINTERRAD'], ['{steer}', 'LENKEN'], ['{body}', 'KÖRPER'], ['{camera}', 'KAMERA']], replayHintPad: [['{camera}', 'Kamera'], ['{back}', 'beenden']], replayHintNetPad: [['{prev} {next}', 'Fahrer'], ['{camera}', 'Kamera'], ['{back}', 'beenden']], navPad: [['D-Pad', 'WÄHLEN'], ['{confirm}', 'OK'], ['{back}', 'ZURÜCK']], padOdd: 'Controller nicht erkannt – die Tasten können abweichen' });
  Object.assign(STR.en, { hintPad: [['{throttle}', 'THROTTLE'], ['{frontBrake}', 'BRAKE'], ['{rearBrake}', 'REAR'], ['{steer}', 'STEER'], ['{body}', 'BODY'], ['{camera}', 'CAMERA']], replayHintPad: [['{camera}', 'Camera'], ['{back}', 'Stop']], replayHintNetPad: [['{prev} {next}', 'Rider'], ['{camera}', 'Camera'], ['{back}', 'Stop']], navPad: [['D-Pad', 'SELECT'], ['{confirm}', 'OK'], ['{back}', 'BACK']], padOdd: 'Controller not recognised – the buttons may differ' });
  // the footers of the main screen (no Esc: there is nothing behind it) and of the time trial page (the board's bike tab), and the controls page's pad column
  Object.assign(STR.de, { navMain: [['↑ ↓', 'WÄHLEN'], ['← →', 'ÄNDERN'], ['Q E', 'TAB'], ['Enter', 'OK']], navMainPad: [['D-Pad', 'WÄHLEN'], ['{prev} {next}', 'TAB'], ['{confirm}', 'OK']], navBoard: [['↑ ↓', 'WÄHLEN'], ['← →', 'ÄNDERN'], ['PgUp PgDn', 'BIKE-FILTER'], ['Enter', 'OK'], ['Esc', 'ZURÜCK']], navBoardPad: [['D-Pad', 'WÄHLEN'], ['{prev} {next}', 'BIKE-FILTER'], ['{confirm}', 'OK'], ['{back}', 'ZURÜCK']],
    ctlPadH: 'TASTATUR + CONTROLLER', padFam: { ps: 'PLAYSTATION', xbox: 'XBOX', switch: 'SWITCH', generic: '' } });
  Object.assign(STR.en, { navMain: [['↑ ↓', 'SELECT'], ['← →', 'CHANGE'], ['Q E', 'TAB'], ['Enter', 'OK']], navMainPad: [['D-Pad', 'SELECT'], ['{prev} {next}', 'TAB'], ['{confirm}', 'OK']], navBoard: [['↑ ↓', 'SELECT'], ['← →', 'CHANGE'], ['PgUp PgDn', 'BIKE FILTER'], ['Enter', 'OK'], ['Esc', 'BACK']], navBoardPad: [['D-Pad', 'SELECT'], ['{prev} {next}', 'BIKE FILTER'], ['{confirm}', 'OK'], ['{back}', 'BACK']],
    ctlPadH: 'KEYS + CONTROLLER', padFam: { ps: 'PLAYSTATION', xbox: 'XBOX', switch: 'SWITCH', generic: '' } });
  // the lobby as the main screen: what the host picks (track, weather, laps) a guest sees locked; its footer (as wide as the main screen's beside START: Esc goes to VERLASSEN, Enter is OK as there)
  Object.assign(STR.de, { navLobbyCorner: [['↑ ↓', 'WÄHLEN'], ['←', 'LINK KOPIEREN'], ['Enter', 'OK']], navLobbyCornerPad: [['D-Pad', 'WÄHLEN'], ['D-Pad ←', 'LINK KOPIEREN'], ['{confirm}', 'OK']] });      // (the lobby's corner focused on its first item, EINSTELLUNGEN: the way to the head's LINK KOPIEREN)
  Object.assign(STR.en, { navLobbyCorner: [['↑ ↓', 'SELECT'], ['←', 'COPY LINK'], ['Enter', 'OK']], navLobbyCornerPad: [['D-Pad', 'SELECT'], ['D-Pad ←', 'COPY LINK'], ['{confirm}', 'OK']] });
  Object.assign(STR.de, { hostPicks: 'WÄHLT DER GASTGEBER', navLobby: [['↑ ↓', 'WÄHLEN'], ['← →', 'ÄNDERN'], ['Q E', 'TAB'], ['Esc', 'VERLASSEN']], navLobbyPad: [['D-Pad', 'WÄHLEN'], ['{prev} {next}', 'TAB'], ['{confirm}', 'OK'], ['{back}', 'VERLASSEN']] });
  Object.assign(STR.en, { hostPicks: 'THE HOST PICKS', navLobby: [['↑ ↓', 'SELECT'], ['← →', 'CHANGE'], ['Q E', 'TAB'], ['Esc', 'LEAVE']], navLobbyPad: [['D-Pad', 'SELECT'], ['{prev} {next}', 'TAB'], ['{confirm}', 'OK'], ['{back}', 'LEAVE']] });
  // the main menu's two tabs: your bike and aids (GARAGE), the track, weather, mode and lobby (FAHREN)
  Object.assign(STR.de, { tabGarage: 'GARAGE', tabFahren: 'FAHREN' }); Object.assign(STR.en, { tabGarage: 'GARAGE', tabFahren: 'RIDE' });
  // GARAGE: the bike card's mark while the picked bike's file is still coming; the aids panel's first row (its heading is FAHRHILFEN)
  Object.assign(STR.de, { bkLoading: 'LÄDT …', asPreset: 'VOREINSTELLUNG', oneCyl: '1 Zyl.' }); Object.assign(STR.en, { bkLoading: 'LOADING …', asPreset: 'PRESET', oneCyl: '1 cyl.' });
  // the lobby's rules: the host kicks one out (asked once more), the race ends 45 s after the first finisher, the one still out is not counted
  Object.assign(STR.de, { lbKick: 'RAUSWERFEN', lbKickAsk: 'RAUSWERFEN?', lbKicked: 'Vom Gastgeber aus der Lobby entfernt.', endIn: 'ENDE IN', netDnf: 'nicht im Ziel', backLobby: 'ZURÜCK ZUR LOBBY', lbAtResults: 'beim Ergebnis' });
  Object.assign(STR.en, { lbKick: 'REMOVE', lbKickAsk: 'REMOVE?', lbKicked: 'The host removed you from the lobby.', endIn: 'ENDS IN', netDnf: 'DNF', backLobby: 'BACK TO THE LOBBY', lbAtResults: 'at the results' });
  // the lobby in the one menu (menu redesign, Task 7): a player's state and device in the list, a spectator's big button before the start
  Object.assign(STR.de, { lbReadyMark: 'bereit ✓', lbWatchWait: 'ZUSEHEN', devName: { keys: 'Tastatur', xbox: 'Xbox-Controller', ps: 'PlayStation-Controller', switch: 'Switch-Controller', generic: 'Controller' } });
  Object.assign(STR.en, { lbReadyMark: 'ready ✓', lbWatchWait: 'WATCHING', devName: { keys: 'Keyboard', xbox: 'Xbox controller', ps: 'PlayStation controller', switch: 'Switch controller', generic: 'Controller' } });
  // continue on another device (a link with your player in its fragment). Copy by hand: Cmd C on a Mac, Ctrl C elsewhere
  const COPY_KEY = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || '') ? '⌘C' : null;
  Object.assign(STR.de, { trItem: 'AUF ANDEREM GERÄT WEITERFAHREN', trTake: 'Als %n weiterfahren? Die Zeiten dieses Browsers gehen verloren.', trWarn: 'Wer diesen Link hat, fährt unter deinem Namen.', trYes: 'JA', trNo: 'NEIN', trKick: 'WEITERFAHREN', trHint: 'Deine Zeiten hängen an diesem Browser.', saveT: 'SICHERE DEINEN FORTSCHRITT', saveHint: 'Deine Zeiten liegen nur in diesem Browser. Der Link unter %i (Menü unten) hebt sie auf.', saveToast: 'Sichere deinen Fortschritt: Menü unten, %i', trShowNav: [[COPY_KEY || 'Strg C', 'KOPIEREN'], ['Enter', 'OK'], ['Esc', 'ZU']], trShowNavPad: [['{confirm}', 'OK'], ['{back}', 'ZU']], trNav: [['← →', 'WÄHLEN'], ['Enter', 'OK'], ['Esc', 'NEIN']], trNavPad: [['D-Pad', 'WÄHLEN'], ['{confirm}', 'OK'], ['{back}', 'NEIN']] });
  Object.assign(STR.en, { trItem: 'CONTINUE ON ANOTHER DEVICE', trTake: 'Continue as %n? The times of this browser will be lost.', trWarn: 'Whoever has this link rides under your name.', trYes: 'YES', trNo: 'NO', trKick: 'CONTINUE', trHint: 'Your times are tied to this browser.', saveT: 'SAVE YOUR PROGRESS', saveHint: 'Your times live only in this browser. The link under %i (bottom of the menu) keeps them.', saveToast: 'Save your progress: bottom of the menu, %i', trShowNav: [[COPY_KEY || 'Ctrl C', 'COPY'], ['Enter', 'OK'], ['Esc', 'CLOSE']], trShowNavPad: [['{confirm}', 'OK'], ['{back}', 'CLOSE']], trNav: [['← →', 'SELECT'], ['Enter', 'OK'], ['Esc', 'NO']], trNavPad: [['D-Pad', 'SELECT'], ['{confirm}', 'OK'], ['{back}', 'NO']] });
  // SPIELER LÖSCHEN (the settings page, with a name of your own and no lobby): the question in the transfer box, then api/player.js deletes him
  Object.assign(STR.de, { delItem: 'SPIELER LÖSCHEN', delKick: 'SPIELER LÖSCHEN', delAsk: '%n löschen?', delWhy: 'Name, Online-Zeiten, Geister und Wochen-Ergebnisse werden vom Server gelöscht. Das lässt sich nicht rückgängig machen. Die Zeiten in diesem Browser bleiben.', delDone: 'Spieler gelöscht. Du fährst jetzt als Gast.', delErr: 'Löschen hat nicht geklappt. Versuch es später noch einmal oder schreib an KONTAKT.' });
  Object.assign(STR.en, { delItem: 'DELETE PLAYER', delKick: 'DELETE PLAYER', delAsk: 'Delete %n?', delWhy: 'Your name, online times, ghosts and weekly results are deleted from the server. This cannot be undone. The times in this browser stay.', delDone: 'Player deleted. You now ride as a guest.', delErr: 'Deleting did not work. Try again later or write to CONTACT.' });
  Object.assign(STR.de, { replay: 'WIEDERHOLUNG', replayHint: [['C', 'Kamera'], ['Esc', 'beenden']], replayHintNet: [['← →', 'Fahrer'], ['C', 'Kamera'], ['Esc', 'beenden']] }); Object.assign(STR.en, { replay: 'REPLAY', replayHint: [['C', 'Camera'], ['Esc', 'Stop']], replayHintNet: [['← →', 'Rider'], ['C', 'Camera'], ['Esc', 'Stop']] });
  Object.assign(STR.de, { board: 'BESTENLISTE', allBikes: 'ALLE BIKES',
    nameSet: 'NAME FESTLEGEN', nameAsk: 'Dein Name für die Bestenliste', nameHint: '2 bis 16 Zeichen · Enter: OK · Esc: abbrechen', nameErr: 'Das ging nicht. Anderer Name, oder keine Verbindung?',
    raceRec: 'GEGEN #1 FAHREN', offline: 'Die Bestenliste gibt es nur online, auf der Seite des Spiels im Netz.', loadingB: 'Lade …', emptyB: 'Noch keine Zeiten. Fahr die erste!', credits: 'Karte © OpenStreetMap-Mitwirkende (ODbL) · DGM © Bayerische Vermessungsverwaltung (CC BY 4.0) · Copernicus DEM · Straßenbilder © Mapillary (CC BY-SA 4.0)',
    subCheck: 'BESTENLISTE · wird nachgefahren …', subErr: 'Bestenliste gerade nicht erreichbar.', subNoName: 'Mit einem Namen kommt diese Zeit in die Bestenliste.', subBtn: 'IN DIE BESTENLISTE',
    subFail: 'Nicht gewertet', subNew: 'NEUE BESTZEIT IN DER BESTENLISTE', subOld: 'Keine neue Bestzeit (deine: %t)', place: 'Platz', of: 'von', allB: 'alle Bikes', ghostOf: 'GEIST', youMark: 'DU',
    cols: ['PLATZ', 'FAHRER', 'BIKE', 'HILFEN', 'ZEIT', 'ABSTAND'], riders: 'Fahrer', rider1: 'Fahrer',
    confirm: 'BESTÄTIGEN', confirmNote: 'Übernimmt die Änderungen und geht zurück, die Grafik wird auf einmal geladen. ZURÜCK verwirft sie.', confirmSet: 'Übernimmt die Änderungen und geht zurück. ZURÜCK verwirft sie.', dropNote: 'Verwirft die Änderungen: alles wieder wie vorher.', confirmNone: 'Zurück zum Menü.', pendNote: 'Wird geladen, sobald du BESTÄTIGEN wählst.', pendNoteG: 'Wird übernommen, sobald du BESTÄTIGEN wählst.', confirmNoteG: 'Übernimmt die Änderungen und geht zurück; bei der Grafik die Auflösung sofort, alles andere ab dem nächsten Start. ZURÜCK verwirft sie.', confirmNoneG: 'Zurück zum Pausenmenü.',
    noTime: 'Noch keine Zeit', localHead: 'OFFLINE · DEINE BESTZEITEN', localNote: 'Die Bestenliste aller Spieler gibt es nur online.',
    bestLap: 'BESTE RUNDE', range: 'HÖHE',
    friendsShort: 'ONLINE', nameShort: 'NAME',
    chainBroken: 'Die Runden zählen erst nach einem Neustart wieder für die Bestenliste', chainLost: 'Keine Verbindung: Die Runden zählen erst nach einem Neustart wieder für die Bestenliste.', lapOk: 'BESTENLISTE',
    friends: 'ONLINE',
    joinL: 'LOBBY BEITRETEN', codeAsk: 'Code der Lobby', codeWhy: 'Fünf Zeichen, zum Beispiel KXQ7R. Mit dem Link deines Freundes geht es auch direkt.',
    olCode: 'MIT CODE BEITRETEN', olOpen: 'LOBBY ERÖFFNEN', olOpenPub: 'EIGENE ÖFFENTLICHE LOBBY ERÖFFNEN', olHead: 'ÖFFENTLICHE LOBBYS', olEmpty: 'Gerade keine offene Lobby.', olNone: 'Keine Lobby passt zu den Filtern.',
    olLoading: 'Lobbys werden geholt …', olFail: 'Die Liste ist gerade nicht erreichbar.', olTrack: 'STRECKE', olSky: 'WETTER', olAll: 'ALLE', olFree: 'FREIE PLÄTZE', olWaiting: 'WARTET', olFull: 'voll', olRider: 'Fahrer',
    lbPub: 'ÖFFENTLICH', lbPriv: 'PRIVAT', lbMakePub: 'ÖFFENTLICH MACHEN', lbMakePriv: 'PRIVAT MACHEN',
    codeHint: 'Enter: OK · Esc: abbrechen', codeErr: 'Das ist kein gültiger Code.', lobby: 'LOBBY', lbReady: 'BEREIT', lbUnready: 'DOCH NICHT BEREIT', lbStart: 'START', lbCopy: 'LINK KOPIEREN', lbCopied: 'Link kopiert.',
    lbLeave: 'VERLASSEN', lbHost: 'GASTGEBER', lbWait: 'wartet', lbInRace: 'im Rennen', watching: 'ZUSCHAUEN', viewers1: '1 SCHAUT ZU', viewersN: '%n SCHAUEN ZU', lbWatchRace: 'RENNEN ANSEHEN', watchRest: 'DEN ANDEREN ZUSEHEN', lbWatch: 'ZUSCHAUEN', lbUnwatch: 'DOCH MITFAHREN', lbWatches: 'schaut zu', lbNoRiders: 'Niemand fährt mit: mindestens einer muss bereit sein.', lbJoining: 'Verbinde …', lbFail: 'Keine Verbindung zur Lobby. Später noch mal versuchen.',
    lbFull: 'Die Lobby ist voll (4 Fahrer).', lbAlone: 'Schick den Link an deine Freunde. Du kannst auch allein starten.', lbAlonePub: 'Öffentlich: Wer ONLINE öffnet, sieht deine Lobby. Du kannst auch allein starten.', lbNotReady: 'Noch nicht alle bereit.', lbAllReady: 'Alle bereit. Der Gastgeber startet.',
    lbHostStart: 'Alle bereit. Du startest mit START.', lbHostWait: 'Du bist Gastgeber. Sobald alle bereit sind, startest du.', lbRacing: 'Gerade läuft ein Rennen. Danach geht es zusammen weiter.',
    netRiding: 'fährt noch', netGone: 'raus', toLobby: 'ZUR LOBBY', netMenuNote: 'Das Rennen läuft weiter, auch mit offenem Menü.', netHead: 'MULTIPLAYER-RENNEN', netNotCounted: 'nicht gewertet',
    welcome: 'WILLKOMMEN BEI APEX', nameWhy: 'Unter diesem Namen stehen deine Zeiten in der Bestenliste. Deine Freunde sehen ihn dort.', nameLater: 'Enter: OK · Esc: später',
    raceNext: 'GEGEN PLATZ %n FAHREN',
    setNameHint: 'Noch ohne Namen: deine Zeiten zählen erst mit Namen.',
    why: { time: 'Zeit passt nicht', drift: 'Lauf weicht ab', 'no finish': 'nicht im Ziel', tape: 'Aufzeichnung fehlerhaft', level: 'Fahrhilfen', weather: 'Wetter', elec: 'Elektronik', events: 'Aufzeichnung fehlerhaft', track: 'Strecke', bike: 'Bike', version: 'neue Version – Seite neu laden (F5)', copy: 'gleiche Eingaben wie die Fahrt eines anderen Fahrers' }, newVer: 'NEUE VERSION – SEITE NEU LADEN (F5), SONST ZÄHLT DIE ZEIT NICHT', devCol: 'GERÄT', dev: { keys: 'TASTATUR', pad: 'CONTROLLER' }, devS: { keys: 'TAST.', pad: 'PAD' }, lhMark: 'LH', lhNote: 'LH = mit LENKHILFE gefahren (zumindest zeitweise)' });
  Object.assign(STR.en, { board: 'LEADERBOARD', allBikes: 'ALL BIKES',
    nameSet: 'SET NAME', nameAsk: 'Your name for the leaderboard', nameHint: '2 to 16 characters · Enter: OK · Esc: cancel', nameErr: 'That did not work. Another name, or no connection?',
    raceRec: 'RACE #1', offline: 'The leaderboard is online only, on the game’s website.', loadingB: 'Loading …', emptyB: 'No times yet. Set the first!', credits: 'Map © OpenStreetMap contributors (ODbL) · DEM © Bayerische Vermessungsverwaltung (CC BY 4.0) · Copernicus DEM · Street imagery © Mapillary (CC BY-SA 4.0)',
    subCheck: 'LEADERBOARD · riding it again …', subErr: 'Leaderboard not reachable right now.', subNoName: 'With a name this time goes on the leaderboard.', subBtn: 'TO THE LEADERBOARD',
    subFail: 'Not counted', subNew: 'NEW BEST ON THE LEADERBOARD', subOld: 'No new best (yours: %t)', place: 'Place', of: 'of', allB: 'all bikes', ghostOf: 'GHOST', youMark: 'YOU',
    cols: ['POS', 'RIDER', 'BIKE', 'ASSISTS', 'TIME', 'GAP'], riders: 'riders', rider1: 'rider',
    confirm: 'CONFIRM', confirmNote: 'Takes the changes and goes back, loading the graphics all at once. BACK drops them.', confirmSet: 'Takes the changes and goes back. BACK drops them.', dropNote: 'Drops the changes: everything as it was.', confirmNone: 'Back to the menu.', pendNote: 'Loads once you choose CONFIRM.', pendNoteG: 'Taken over once you choose CONFIRM.', confirmNoteG: 'Takes the changes and goes back; of the graphics the resolution at once, the rest from the next start. BACK drops them.', confirmNoneG: 'Back to the pause menu.',
    noTime: 'No time yet', localHead: 'OFFLINE · YOUR BEST TIMES', localNote: 'The leaderboard of all players is online only.',
    bestLap: 'BEST LAP', range: 'ELEVATION',
    friendsShort: 'ONLINE', nameShort: 'NAME',
    chainBroken: 'Your laps count for the leaderboard again after a restart', chainLost: 'No connection: your laps count for the leaderboard again after a restart.', lapOk: 'LEADERBOARD',
    friends: 'ONLINE',
    joinL: 'JOIN A LOBBY', codeAsk: 'Lobby code', codeWhy: 'Five characters, like KXQ7R. Your friend’s link takes you straight in as well.',
    olCode: 'JOIN WITH CODE', olOpen: 'OPEN A LOBBY', olOpenPub: 'OPEN YOUR OWN PUBLIC LOBBY', olHead: 'PUBLIC LOBBIES', olEmpty: 'No open lobby right now.', olNone: 'No lobby matches the filters.',
    olLoading: 'Fetching lobbies …', olFail: 'The list is not reachable right now.', olTrack: 'TRACK', olSky: 'WEATHER', olAll: 'ALL', olFree: 'FREE PLACES', olWaiting: 'WAITING', olFull: 'full', olRider: 'Rider',
    lbPub: 'PUBLIC', lbPriv: 'PRIVATE', lbMakePub: 'MAKE PUBLIC', lbMakePriv: 'MAKE PRIVATE',
    codeHint: 'Enter: OK · Esc: cancel', codeErr: 'That is not a valid code.', lobby: 'LOBBY', lbReady: 'READY', lbUnready: 'NOT READY', lbStart: 'START', lbCopy: 'COPY LINK', lbCopied: 'Link copied.',
    lbLeave: 'LEAVE', lbHost: 'HOST', lbWait: 'waiting', lbInRace: 'racing', watching: 'WATCHING', viewers1: '1 WATCHING', viewersN: '%n WATCHING', lbWatchRace: 'WATCH RACE', watchRest: 'WATCH THE OTHERS', lbWatch: 'WATCH', lbUnwatch: 'RACE INSTEAD', lbWatches: 'watching', lbNoRiders: 'Nobody is racing: at least one rider must be ready.', lbJoining: 'Connecting …', lbFail: 'No connection to the lobby. Try again later.',
    lbFull: 'The lobby is full (4 riders).', lbAlone: 'Send the link to your friends. You can also start alone.', lbAlonePub: 'Public: anyone on the ONLINE page sees your lobby. You can also start alone.', lbNotReady: 'Not everyone is ready yet.', lbAllReady: 'Everyone is ready. The host starts.',
    lbHostStart: 'Everyone is ready. Press START.', lbHostWait: 'You are the host. Once everyone is ready, you start.', lbRacing: 'A race is on. You go on together after it.',
    netRiding: 'riding', netGone: 'left', toLobby: 'TO THE LOBBY', netMenuNote: 'The race goes on, menu or not.', netHead: 'MULTIPLAYER RACE', netNotCounted: 'not counted',
    welcome: 'WELCOME TO APEX', nameWhy: 'Your times go on the leaderboard under this name. Your friends see it there.', nameLater: 'Enter: OK · Esc: later',
    raceNext: 'RACE PLACE %n',
    setNameHint: 'No name yet: your times count once you have one.',
    why: { time: 'time does not match', drift: 'run drifts off', 'no finish': 'did not finish', tape: 'recording broken', level: 'assists', weather: 'weather', elec: 'electronics', events: 'recording broken', track: 'track', bike: 'bike', version: 'new version – reload the page (F5)', copy: 'same inputs as another rider\'s run' }, newVer: 'NEW VERSION – RELOAD THE PAGE (F5), OR THE TIME WILL NOT COUNT', devCol: 'INPUT', dev: { keys: 'KEYS', pad: 'PAD' }, devS: { keys: 'KEYS', pad: 'PAD' }, lhMark: 'SA', lhNote: 'SA = ridden with STEER ASSIST (for at least part of the run)' });
  // the ranks (Design G): the Alien medal; the moment after a verified run (a better medal on a track: %m the medal, %t the track; a new rank);
  // the track card's next goal with the chosen bike (%g the seconds still to find, %m the medal; no time yet: %m the medal at %t, its time)
  Object.assign(STR.de, { alien: 'ALIEN', newBadge: 'NEUER RANG', tierOn: '%m AUF %t', toNext: '%g s bis %m', firstAt: '%m bei %t' });
  Object.assign(STR.en, { alien: 'ALIEN', newBadge: 'NEW RANK', tierOn: '%m ON %t', toNext: '%g s to %m', firstAt: '%m at %t' });
  // the weekly winner's emblem (WOCHE): its slot's tooltip, the wins (%n)
  Object.assign(STR.de, { chWins: '%n WOCHENSIEGE', chWin1: '1 WOCHENSIEG' }); Object.assign(STR.en, { chWins: '%n WEEKLY WINS', chWin1: '1 WEEKLY WIN' });
  Object.assign(STR.de, { recTop: 'Streckenrekord', recWet: 'Rekord bei Nässe', recWetLine: 'Rekord nass' }); Object.assign(STR.en, { recTop: 'Track record', recWet: 'Wet record', recWetLine: 'Wet record' });
  // WOCHE, the weekly challenge: its mode, the week's card (%n the week; %s the time to the change, wkDay the days' unit: '3 T 4 h'), its list
  Object.assign(STR.de, { modeWeek: 'WOCHE', wkKw: 'KW %n', wkTest: 'TESTWOCHE', wkBike: 'BIKE', wkSky: 'WETTER', wkChange: 'WECHSEL', wkLeft: 'noch %s', wkDay: 'T', wkPrev: 'SIEGER KW %n', wkFirstWeek: 'ERSTE WOCHE DER SAISON',
    wkNoWinner: 'KEIN SIEGER · WENIGER ALS 3 FAHRER', wkTestNote: 'TESTWOCHEN ZÄHLEN NICHT', wkOnline: 'DIE WOCHENLISTE GILT NUR ONLINE', wkOff: 'GERADE NICHT VERFÜGBAR', wkEmpty: 'NOCH KEINE ZEIT IN DIESER WOCHE', wkList: 'WOCHENLISTE' });
  Object.assign(STR.en, { modeWeek: 'WEEKLY', wkKw: 'WEEK %n', wkTest: 'TEST WEEK', wkBike: 'BIKE', wkSky: 'WEATHER', wkChange: 'CHANGES', wkLeft: '%s left', wkDay: 'd', wkPrev: 'WINNER WEEK %n', wkFirstWeek: 'FIRST WEEK OF THE SEASON',
    wkNoWinner: 'NO WINNER · FEWER THAN 3 RIDERS', wkTestNote: 'TEST WEEKS DO NOT COUNT', wkOnline: 'THE WEEKLY LIST IS ONLINE ONLY', wkOff: 'NOT AVAILABLE RIGHT NOW', wkEmpty: 'NO TIME THIS WEEK YET', wkList: 'WEEKLY LIST' });
  // WOCHE's ride: the results' kicker (%n the week), the week's line on the results and the laps' toasts (%p your place of %n), START waiting for the week
  Object.assign(STR.de, { wkKicker: 'WOCHE · KW %n', wkFirst: 'PLATZ 1 DER WOCHE', wkPlace: 'WOCHE · Platz %p von %n', wkLate: 'NEUE WOCHE · DIESE ZEIT ZÄHLT NUR IN DER BESTENLISTE', wkOffRes: 'WOCHENLISTE GERADE NICHT VERFÜGBAR', wkWait: 'LADE …' });
  Object.assign(STR.en, { wkKicker: 'WEEKLY · WEEK %n', wkFirst: 'NO. 1 OF THE WEEK', wkPlace: 'WEEK · Place %p of %n', wkLate: 'NEW WEEK · THIS TIME COUNTS ON THE BOARD ONLY', wkOffRes: 'WEEKLY LIST NOT AVAILABLE RIGHT NOW', wkWait: 'LOADING …' });
  // the week's emblem on the results of a counted WOCHE ride (weekLine): the line under it, place 1 / any other place / a test week
  Object.assign(STR.de, { wkHold: 'Bleibst du bis Montag vorn, gehört es dir.', wkChase: 'Wer am Montag vorn liegt, bekommt es.', wkTestRes: 'TESTWOCHE · ZÄHLT NICHT' });
  Object.assign(STR.en, { wkHold: 'Stay ahead until Monday and it is yours.', wkChase: 'Whoever leads on Monday gets it.', wkTestRes: 'TEST WEEK · DOES NOT COUNT' });
  Object.assign(STR.de, { wkWin: 'SIEG IN KW %n', wkStage: 'NEUE STUFE: %s', wkOk: 'OK' });
  Object.assign(STR.en, { wkWin: 'WIN IN WEEK %n', wkStage: 'NEW STAGE: %s', wkOk: 'OK' });
  STR.de.ctlM.splice(2, 0, ['1 2 3 4', 'Traktion · ABS · Wheelie · Motorbremse umschalten']); STR.en.ctlM.splice(2, 0, ['1 2 3 4', 'Traction · ABS · wheelie · engine brake']);
  const S = Object.assign({ lang: (navigator.language || 'de').toLowerCase().startsWith('de') ? 'de' : 'en', bike: 'strada', track: 'pass', mode: 'tt', laps: 3, opp: 5, diff: 1, assist: 'pro', cam: 'chase', quality: 'high', vol: 0.8, kbAssist: 'on', sky: 'violet', rec: 'off', ghost: 'on', pick: 'tt', tyrePos: 'bottom' },
    (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })());
  const MENU_TRACKS = ['pass', 'waldring', 'waldmoto', 'capovento', 'mesaroja', 'kesselberg', 'oberjoch'].filter((id) => AX.TRACKS[id]);      // (a road file that failed to load is not offered)      // the tracks you can choose (the old circuits are out); a new track goes in here
  if (!MENU_TRACKS.includes(S.track)) S.track = MENU_TRACKS[0];
  if (!AX.BIKES[S.bike]) S.bike = 'strada';      // a bike that is no longer in the game (a saved choice from an old build)
  delete S.look;      // (the classic art style is gone: one look for everyone)
  if (S.rumble !== 'off') S.rumble = 'on';      // the pad's rumble (js/rumble.js): on unless switched off
  const RUMBLE_K = Array.from({ length: 16 }, (_, i) => (25 + 5 * i) / 100);      // its strength (VIBRATIONSSTÄRKE): 25 .. 100 % in 5 % steps, 75 % unless set
  if (!RUMBLE_K.includes(S.rumbleK)) S.rumbleK = AX.Rumble.GAIN;
  for (const k of ['tc', 'abs', 'wc', 'eb']) if (S[k] == null) S[k] = (AX.ELEC_PRESET[S.assist] || AX.ELEC_PRESET.pro)[k];      // electronics: the level's values until set
  const elecOf = () => ({ tc: S.tc, abs: S.abs, wc: S.wc, eb: S.eb });
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(G.wkBack ? Object.assign({}, S, G.wkBack) : S)); } catch (e) { /* private mode */ } };      // (a WOCHE ride: your own track, bike and sky stored, not the week's - weekApply)
  const printMemo = {};      // a real road's and a kerbed circuit's (Capo Vento, Mesa Roja) records are keyed by its track print (AX.recKey): the print of the built track, which the menu builds anyway (thumbTrack), so this is the earliest point it exists
  const recKey = (track, bike, weather) => AX.recKey(track, bike, weather, (id) => printMemo[id] || (printMemo[id] = AX.trackPrint(thumbTrack(id))));   // v2: the pass was re-routed, old records and ghosts no longer fit
  const loadRec = (track, bike, weather = AX.weatherOf(S.sky)) => { try { return JSON.parse(localStorage.getItem(recKey(track, bike, weather))); } catch (e) { return null; } };      // (the chosen weather's unless told)
  const DIFF = [{ base: 0.855, spread: 0.035 }, { base: 0.9, spread: 0.035 }, { base: 0.94, spread: 0.032 }, { base: 0.975, spread: 0.028 }];

  /* ------------------------------------------------------------------ renderer */
  const canvas = $('scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });   // anti-aliasing happens in the post target
  renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  AX.Models.hookShadows(renderer);      // the bikes' shadow shapes (models.js shadowProxies)
  const camera = new THREE.PerspectiveCamera(27, 1, 0.3, 9000);
  const post = new AX.PostFX(renderer);
  const sound = new AX.Sound(); sound.volume = S.vol;
  const garage = new THREE.Scene();      // the menu's room (js/garage.js): drawn instead of the world while the menu is up

  const G = {
    state: 'menu', track: null, world: null, bikes: [], vis: [], ai: [], player: null, skid: null, smoke: null, sparks: null,
    acc: 0, time: 0, raceTime: 0, lightsT: 0, lightsN: 0, goT: 0, order: [], finishCount: 0, winnerDone: false,
    zoom: 1, camYaw: 0, camLook: new THREE.Vector3(), camPos: new THREE.Vector3(), camInit: false, shake: 0,
    ghost: null, ghostVis: null, rs: [], lastDown: -1e9, downs: 0, dyn: 1, pr: 1, fpsT: 0, fpsN: 0, fps: 60, slowT: 0, fastT: 0, rec: null, recT: 0, best: null, fastest: 0, wheelieDist: 0, towerT: 0, hintT: 0, hintName: '', device: 'keys', pad: null, bannerT: 0, revRpm: 1500, quality: null
  };
  window.APEX = G; G._builds = 0;   // handy for debugging in the console
  G._ready = false; G._drawn = null;      // (for tools/ui: the boot is done and the menu up; what the last frame drew, 'garage' or 'world')
  G._warm = null; G._jank = 0;      // (for tools/ui: the last warm-up behind the loading screen, warmUp; a test's hitch of so many ms every other frame)
  G._orbit = Object.assign({}, AX.Garage.START);      // the menu camera round the bike (js/garage.js), moved only by input:
  const ORBIT = { dYaw: 0, dPitch: 0, stickX: 0, stickY: 0, drag: null };      // the wheel and drags since the last frame, the right stick now

  function resize() {
    if (G.state === 'menu' && MS.scr === 'tt') renderMain();      // the board shows as many places as fit
    else if (G.state === 'menu' && MS.scr === 'main') fitPreview();      // (FAHREN's small board too)
    // render scale: sharpness comes first. Each level renders the screen's own pixels up to a cap and a pixel budget (so a 4K or
    // 5K screen does not ask for four times the work); the dynamic factor drops further if frames run long
    const w = window.innerWidth, h = window.innerHeight; const cap = S.quality === 'high' ? 2.0 : S.quality === 'medium' ? 1.5 : 1.0;
    const budget = S.quality === 'high' ? 5.2e6 : S.quality === 'medium' ? 3.2e6 : S.quality === 'low' ? 1.7e6 : S.quality === 'ultra' ? 1.15e6 : 0.75e6;      // ultra: about 1430 x 800, trash: 1150 x 650
    const pr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, cap, Math.sqrt(budget / Math.max(1, w * h))) * G.dyn); renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix(); G.pr = pr;
    post.aoOn = false; post.aoFar = 140;      // (the golden-hour look never used the screen-space AO)
    post.enabled = true; post.setSize(Math.round(w * pr), Math.round(h * pr), S.quality === 'low' || S.quality === 'ultra' || S.quality === 'trash' || pr >= 1.75 ? 2 : 4);      // 2x MSAA even on Ultra low and Trash: without it grass and far trees crawl
  }
  // the menus' panels grow with a tall screen (an ultrawide or a 1440p screen), so their text never looks lost in the middle
  // (--vw / --vh: the window in px, for the measures of a zoomed panel - calc(var(--vh) / var(--ui)) is the window's height inside it)
  const uiScale = () => { const st = document.documentElement.style; st.setProperty('--ui', Math.min(1.5, Math.max(1, innerHeight / 800)).toFixed(3)); st.setProperty('--vw', innerWidth + 'px'); st.setProperty('--vh', innerHeight + 'px'); };
  uiScale(); window.addEventListener('resize', uiScale);
  window.addEventListener('resize', resize);

  /* ------------------------------------------------------------------ input */
  const keys = {}; let padPrev = {};
  /* the riding keys go down and up at their own moment, not at the next frame: each one is queued with its event's time stamp (the
     frames' clock), and every physics step takes them as they were at its own moment. Read once per frame, a tap was rounded to whole
     frames - at 30 fps a 45 ms tap on A was 33 or 67 ms, a frame's worth of steering more or less (4 - 6 deg of lean); now it is
     45 ms at any frame rate. Frames driven by a tool (G._manual) keep the old way, unless the tool brings its own clock (G._clock) */
  const RIDE = ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space', 'ShiftLeft', 'ShiftRight', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  const kq = [], kStep = {};      // the queue (oldest first) and the keys as the physics has them so far
  function kqPush(code, down, ts) {
    if (!RIDE.includes(code)) return;
    const now = G._clock ? G._clock() : performance.now(), last = kq.length ? kq[kq.length - 1].t : -Infinity;
    const t = ts > now - 1000 && ts <= now + 5 ? ts : now;      // (a browser whose stamps are on another clock: the moment it arrived)
    kq.push({ c: code, d: down, t: Math.max(t, last) });
  }
  function kbAt(t) { while (kq.length && kq[0].t <= t) { const e = kq.shift(); kStep[e.c] = e.d; } return kStep; }
  function kbSync() { kq.length = 0; for (const c of RIDE) kStep[c] = !!keys[c]; return kStep; }
  const PADNAV = { dir: '', next: 0 };
  /* the pad in the menus: the D-pad or the left stick are the arrow keys (held: repeated), A is Enter, B is Esc, so every menu works
     as it does with the keys (pause, results, settings, lobby, name box). B also leaves a replay or watching the others. True when
     the pad is the menu's now and not the bike's */
  // the menu stands but is not to be used yet: the boot not done (its warm-up, Task 11), or a loading screen over it (START's files,
  // a lobby race's prep) - keys, pad and mouse leave it alone until the screen is gone
  const menuLocked = () => !G._ready || !$('loading').classList.contains('hidden');
  function padKeys(p, pr, edge) {
    const menu = G.state === 'menu' || G.state === 'paused' || G.state === 'results' || !!G.netMenu || !!G.nameOpen;
    const back = menu || G.state === 'replay' || (G.watchRest && G.state === 'finished');
    const press = (code) => { const ev = (type) => { const e = new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true }); e.apexPad = true; return e; }; (G.nameOpen ? $('nameIn') : window).dispatchEvent(ev('keydown')); window.dispatchEvent(ev('keyup')); };      // (apexPad: not a key the rider pressed, the hints stay on the pad)
    if (!back) { PADNAV.dir = ''; return false; }
    if (edge(1)) { press('Escape'); return true; }
    if (!menu) { if (edge(3)) press('KeyC'); return true; }      // (a replay, watching after the finish: Y changes the camera, as C does - the pad never reached cycleCam here)
    if (edge(0)) press('Enter');
    if (edge(4)) press('PageUp'); if (edge(5)) press('PageDown');      // (LB / RB: the main menu's tabs, the board's bike tab)
    const x = p.axes[0] || 0, y = p.axes[1] || 0, pb = (i) => pr(i);
    const dir = pb(12) || y < -0.55 ? 'ArrowUp' : pb(13) || y > 0.55 ? 'ArrowDown' : pb(14) || x < -0.55 ? 'ArrowLeft' : pb(15) || x > 0.55 ? 'ArrowRight' : '', t = performance.now();
    if (dir !== PADNAV.dir) { PADNAV.dir = dir; PADNAV.next = t + 380; if (dir) press(dir); }
    else if (dir && t >= PADNAV.next) { PADNAV.next = t + 130; press(dir); }
    return true;
  }
  const inp = { steer: 0, throttle: 0, brake: 0, rearBrake: 0, wheelie: false, analog: false, steerAnalog: false, autoHang: true, bodyX: 0, bodyY: 0 };
  window.addEventListener('keydown', (e) => {
    if (!e.apexPad) setDevice('keys');
    if (G.nameOpen) return;      // typing a name (askName): the keys belong to the input
    if (G.state === 'menu' && menuLocked()) {      // (the menu under a loading screen takes no keys - the pad's come here as keys too)
      sound.init();      // (a first key still unlocks the sound)
      if ((e.code === 'Escape' || e.code === 'Backspace') && !e.repeat && G._ready && MS.prepRace) prepLeave();      // (but a lobby race's prep screen can be left)
      return;
    }
    if (e.repeat) { if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault(); return; }
    keys[e.code] = true; kqPush(e.code, true, e.timeStamp); sound.init();
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (G.state === 'menu' || G.state === 'paused' || G.state === 'results' || G.netMenu) { if (navKey(e.code)) { e.preventDefault(); return; } }
    if (G.state === 'replay' && (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'Enter')) { endReplay(); return; }
    if (G.watchRest && G.state === 'finished' && (e.code === 'Escape' || e.code === 'KeyP')) { G.watch = null; showResults(); return; }      // (watching the others after your finish: back to the results)
    if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
    if (e.code === 'KeyC' && G.state !== 'menu' && G.state !== 'warm') cycleCam();
    if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && canSwitch()) watchStep(e.code === 'ArrowLeft' ? -1 : 1);
    if (e.code === 'KeyF') { $('fps').classList.toggle('hidden'); }
    if (e.code === 'KeyM') { sound.setMuted(!sound.muted); toast(sound.muted ? '🔇' : '🔊'); }
    if (e.code === 'KeyR') playerRespawn();
    const ek = { Digit1: 'tc', Digit2: 'abs', Digit3: 'wc', Digit4: 'eb', Numpad1: 'tc', Numpad2: 'abs', Numpad3: 'wc', Numpad4: 'eb' }[e.code];
    if (ek && G.player && (G.state === 'race' || G.state === 'countdown' || G.state === 'paused')) setElec(ek);
  });
  // back onto the road (R, pad B): taped as an event, so the replay, the ghost and the server ride it the same way
  function playerRespawn() {
    if (!G.player || G.player.crashed || !(G.state === 'race' || G.state === 'finished')) return;
    G.player.respawn(); if (G.tape) G.tape.ev.push({ n: G.tape.n, t: r3(G.tape.n * H), type: 'respawn' });
  }
  window.addEventListener('keyup', (e) => { keys[e.code] = false; kqPush(e.code, false, e.timeStamp); });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; kbSync(); if (!G.net && (G.state === 'race' || G.state === 'countdown')) togglePause(); });      // (a lobby race goes on without you)
  window.addEventListener('pointerdown', () => sound.init());
  window.addEventListener('mousedown', () => setDevice('keys'));
  /* in the menu the wheel and a drag on the free middle of the screen turn the camera round the bike (js/garage.js); the wheel not
     over a panel that scrolls itself (one marked data-scroll, or any that overflows and may scroll), nor where a card strip took it */
  function scrollsItself(t) {
    for (let e = t; e && e.nodeType === 1 && e !== document.body; e = e.parentElement) {
      if (e.dataset && e.dataset.scroll != null) return true;
      if (e.scrollHeight > e.clientHeight + 1) { const oy = getComputedStyle(e).overflowY; if (oy === 'auto' || oy === 'scroll') return true; }
    }
    return false;
  }
  window.addEventListener('wheel', (e) => {
    if (G.state !== 'menu') { if (!scrollsItself(e.target)) G.zoom = clamp(G.zoom * (e.deltaY > 0 ? 1.08 : 0.925), 0.6, 1.7); return; }      // (the pause's aids scrolling in a small window: not the camera)
    if (e.defaultPrevented || scrollsItself(e.target) || menuLocked()) return;
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;      // (lines, pages: as pixels)
    ORBIT.dYaw += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * k * AX.Garage.WHEEL_RAD;
  }, { passive: true });
  const orbitGround = (t) => t === canvas || t.id === 'menu' || t.id === 'mMain' || (t.classList && t.classList.contains('mm-col'));      // (the screen between the cards)
  window.addEventListener('mousedown', (e) => { if (G.state === 'menu' && e.button === 0 && orbitGround(e.target) && !menuLocked()) ORBIT.drag = { x: e.clientX, y: e.clientY }; });
  window.addEventListener('mousemove', (e) => {
    const d = ORBIT.drag; if (!d) return; if (!(e.buttons & 1) || G.state !== 'menu') { ORBIT.drag = null; return; }
    ORBIT.dYaw += (e.clientX - d.x) * AX.Garage.DRAG_RAD; ORBIT.dPitch += (e.clientY - d.y) * AX.Garage.DRAG_RAD; d.x = e.clientX; d.y = e.clientY;
  });
  window.addEventListener('mouseup', () => { ORBIT.drag = null; });
  /* the pad, once a frame (its menu keys and buttons act here, once); what it asks of the bike is kept in padIn for readInput */
  const padIn = { on: false, act: false, st: 0, gt: 0, gb: 0, rb: 0, rx: 0, ry: 0, ly: 0 };
  /* which pad is in the hand: the one that last had input (a button newly pressed, a stick newly past half), else the one that was, else
     the first connected. Its family decides the symbols of the hints; G.device is what the rider touched last (keys or pad) */
  const padSigB = {}, padSigA = {};      // per pad index: what was active at the last look - button bits, stick directions (2 bits an axis); numbers, nothing made per frame
  let padOddShown = false;
  const padInfo = (p) => { const std = p.mapping === 'standard'; return { index: p.index, family: std ? AX.Pad.family(p.id) : 'generic', std }; };
  function padOdd(p) { if (p.mapping !== 'standard' && !padOddShown) { padOddShown = true; toast(T.padOdd, 'warn', 4500); } }
  let padSeen = { index: -1, id: null, mapping: null };      // (the pad setPad looked at last: its family is worked out again only when it changes)
  function setPad(p) {
    padOdd(p); const o = G.pad;
    if (o && padSeen.index === p.index && padSeen.id === p.id && padSeen.mapping === p.mapping) return;
    padSeen = { index: p.index, id: p.id, mapping: p.mapping };
    const n = padInfo(p);
    if (o && o.index === n.index && o.family === n.family && o.std === n.std) return;
    G.pad = n; refreshHints(); pubDev();
  }
  function setDevice(d) { if (G.device === d) return; G.device = d; refreshHints(); pubDev(); }
  // the device in the hands as the lobby shows it (the presence's dev): the keys, or the pad's family; published only when it changes
  const curDev = () => (G.device === 'pad' ? (G.pad && G.pad.family) || 'generic' : 'keys');
  function pubDev() { const L = AX.Online && AX.Online.Lobby; if (L && L.status === 'in' && L.meta && L.meta.dev !== curDev()) L.update({ dev: curDev() }); }
  function pickPad(pads) {
    let cur = null, fresh = null, first = null;
    for (const p of pads) {
      if (!p || !p.connected) continue;
      let b = 0, a = 0;      // (a button past the 31st, an axis past the 15th: on the last bit)
      for (let i = 0; i < p.buttons.length; i++) if (p.buttons[i] && p.buttons[i].pressed) b |= 1 << Math.min(i, 30);
      for (let i = 0; i < p.axes.length; i++) if (Math.abs(p.axes[i]) > 0.5) a |= 1 << Math.min(2 * i + (p.axes[i] < 0 ? 1 : 0), 30);
      const wb = padSigB[p.index] | 0, wa = padSigA[p.index] | 0; padSigB[p.index] = b; padSigA[p.index] = a;
      if (!fresh && ((b & ~wb) || (a & ~wa))) fresh = p;
      if (!first) first = p; if (G.pad && p.index === G.pad.index) cur = p;
    }
    const p = fresh || cur || first;
    if (p) { setPad(p); if (fresh) setDevice('pad'); }
    return p ? [p] : [];
  }
  window.addEventListener('gamepadconnected', (e) => { if (e.gamepad) { padOdd(e.gamepad); if (!G.pad) setPad(e.gamepad); } });
  window.addEventListener('gamepaddisconnected', (e) => { if (e.gamepad) { delete padSigB[e.gamepad.index]; delete padSigA[e.gamepad.index]; } if (e.gamepad && G.pad && G.pad.index === e.gamepad.index) { G.pad = null; setDevice('keys'); refreshHints(); } });
  /* the pad's rumble (js/rumble.js): only while you ride with the pad in your hands - not paused, in a menu, a replay, watching or
     with the window behind another; out of that (or with VIBRATION off, or the pad pulled) the motors stop at once */
  const rumble = new AX.Rumble.Rumble(); let rumbleAway = false;
  window.addEventListener('blur', () => { rumbleAway = true; rumble.stop(); }); window.addEventListener('focus', () => { rumbleAway = false; });
  function rumbleFrame(now) {
    const riding = S.rumble === 'on' && G.state === 'race' && G.device === 'pad' && !!G.pad && !!G.player && !G.player.finished && !G.replay && !G.spectate && !G.watch && !G.netMenu && !rumbleAway;
    let pad = null; if (riding) try { pad = navigator.getGamepads()[G.pad.index] || null; } catch (e) { /* no Gamepad API */ }
    rumble.gain = S.rumbleK; rumble.tick(now, riding, pad);
    if (RDBG) rumbleDebug(now, riding, pad);
  }
  /* ?rumble in the address: a small line in the corner with what the rumble sees and sends - the pad, its motors, why it is quiet */
  const RDBG = /[?&]rumble\b/.test(location.search); let rdbEl = null, rdbT = 0;
  function rumbleDebug(now, riding, pad) {
    if (now - rdbT < 100) return; rdbT = now;
    if (!rdbEl) { rdbEl = document.createElement('pre'); rdbEl.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99999;margin:0;padding:6px 8px;background:rgba(0,0,0,.72);color:#9f9;font:11px/1.35 monospace;pointer-events:none;white-space:pre'; document.body.appendChild(rdbEl); }
    let act = 'none'; try { const a = pad && pad.vibrationActuator; act = a ? (a.effects ? a.effects.join('/') : a.type || '?') : pad ? 'no vibrationActuator' : '-'; } catch (e) { act = 'error'; }
    const r = rumble, f2 = (x) => (x || 0).toFixed(2), s = r.s;
    rdbEl.textContent = 'RUMBLE ' + (S.rumble) + '  riding ' + riding + '  state ' + G.state + '  device ' + G.device + '  focus ' + !rumbleAway + '\n' +
      'pad ' + (pad ? pad.id.slice(0, 48) : '-') + '\nmotors ' + act + '  sent ' + (r.sent || 0) + '  answer ' + (r.err ? 'ERROR ' + r.err : r.res || '-') + '\n' +
      'last strong ' + (r.last ? f2(r.last.strong) : '0') + '  weak ' + (r.last ? f2(r.last.weak) : '0') + '\n' +
      Object.keys(s).map((k) => k + ' ' + f2(s[k])).join('  ') + (G.player ? '\ntyreG ' + f2(G.player.tyreG) + '  surf ' + G.player.surf + '  kerbWheels ' + AX.Rumble.kerbWheels(G.player) : '');
  }
  function readPad() {
    if (G.netMenu) { for (const k in keys) keys[k] = false; kbSync(); }      // the menu over a lobby race takes the keys; the bike rolls on by itself
    padIn.on = false; ORBIT.stickX = ORBIT.stickY = 0;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pickPad(pads)) {
      const b = (i) => (p.buttons[i] ? p.buttons[i].value : 0), pr = (i) => !!(p.buttons[i] && p.buttons[i].pressed);
      const dz = (v) => (Math.abs(v) < 0.1 ? 0 : (v - Math.sign(v) * 0.1) / 0.9);
      const dzMenu = (v) => (Math.abs(v) < 0.2 ? 0 : (v - Math.sign(v) * 0.2) / 0.8);      // (the garage camera: a worn stick resting off centre must not turn it)
      { const edge = (i) => pr(i) && !padPrev[i];      // in a menu the pad drives the menu, not the bike (Start: padStart, as in a run)
        if (padKeys(p, pr, edge)) {
          if (G.state === 'menu') { const on = !menuLocked(); ORBIT.stickX = on ? dzMenu(p.axes[2] || 0) : 0; ORBIT.stickY = on ? dzMenu(p.axes[3] || 0) : 0; }      // (the right stick turns the camera round the bike)
          if (edge(9)) padStart(); padPrev = {}; for (let i = 0; i < p.buttons.length; i++) padPrev[i] = pr(i); break;
        } }
      const ax = dz(p.axes[0] || 0);
      const gs = ax + (pr(15) ? 1 : 0) - (pr(14) ? 1 : 0), gt = Math.max(b(7), pr(0) && !p.buttons[7] ? 1 : 0), gb = b(6);
      padIn.on = true; padIn.act = Math.abs(gs) > 0.02 || gt > 0.02 || gb > 0.02; if (padIn.act) sound.init();
      padIn.st = clamp(Math.sign(gs) * Math.pow(Math.abs(gs), AX.Input.PAD_EXPO), -1, 1); padIn.gt = gt; padIn.gb = gb; padIn.rb = b(4); padIn.rx = dz(p.axes[2] || 0); padIn.ry = dz(p.axes[3] || 0);      // (the steering stick's curve: js/input.js PAD_EXPO - the steer assist reads the travel back from it)
      padIn.ly = Math.abs(p.axes[1] || 0) < 0.35 ? 0 : (p.axes[1] - Math.sign(p.axes[1]) * 0.35) / 0.65;      // the steering stick's forward/back: weight (steer assist on; a wide dead zone, so steering hard does not shift it)
      G.padBack = pr(2);      // X held: look over the shoulder
      const edge = (i) => pr(i) && !padPrev[i]; if (edge(9)) padStart(); if (edge(3)) cycleCam(); if (edge(1)) playerRespawn(); if (canSwitch() && (edge(4) || edge(5))) watchStep(edge(4) ? -1 : 1);
      padPrev = {}; for (let i = 0; i < p.buttons.length; i++) padPrev[i] = pr(i); break;
    }
  }
  /* the rider's wish from the keys K (as they were at a physics step's moment) and the pad as read this frame */
  function readInput(K) {
    let st = 0, th = 0, br = 0, rb = 0, wh = false, analog = false, bx = 0, by = 0;
    if (K.KeyA) st -= 1; if (K.KeyD) st += 1;                       // steer
    if (K.KeyW) th = 1; if (K.KeyS) br = 1;                         // throttle / front brake
    if (K.ShiftLeft || K.ShiftRight) { th *= 0.45; br *= 0.5; }    // Shift: gentle - part throttle, trail braking
    if (K.Space) rb = 1;                                                // rear brake
    if (K.ArrowLeft) bx -= 1; if (K.ArrowRight) bx += 1;            // rider hangs off left / right
    if (K.ArrowUp) by += 1; if (K.ArrowDown) by -= 1;   // weight forward / back
    const padBody = padIn.on;
    if (padIn.on) {
      if (padIn.act) { analog = true; st = padIn.st; th = Math.max(th, padIn.gt); br = Math.max(br, padIn.gb); }
      rb = Math.max(rb, padIn.rb); if (Math.abs(padIn.rx) > 0.02) bx = padIn.rx;
      const ly = S.kbAssist === 'on' ? padIn.ly : 0; if (Math.abs(padIn.ry) > 0.02 || ly) by = clamp(-padIn.ry - ly, -1, 1);      // forward/back: both sticks add up (Benedikt: the right stick forward does not switch the left one off)
    }
    inp.steer = st; inp.throttle = th; inp.brake = br; inp.rearBrake = rb; inp.wheelie = wh; inp.analog = analog; inp.steerAnalog = analog; inp.leanAssist = S.kbAssist === 'on';      /* (keys: js/input.js leanAssist, the pad's stick: padAssist) */ inp.autoHang = !padBody || S.kbAssist === 'on';      /* (a pad with the steer assist: the rider hangs off by himself too, the right stick takes over when moved) */ inp.bodyX = bx; inp.bodyY = by; return inp;
  }

  /* ------------------------------------------------------------------ building a session */
  function buildWorld(trackId) {
    if (G.world && G.track.id === trackId && G.quality === S.quality && G.sky === S.sky) return;
    G._builds++; const t0 = performance.now();      // (a count of the worlds built, and how long the last one took, for tools/ui)
    clearBikes(); if (G.mirror) AX.WetMirror.dispose(G.mirror); if (G.world) G.world.dispose();
    G.track = new AX.Track(trackId); G.world = new AX.World(renderer, G.track, { quality: S.quality, sky: S.sky }); AX.Models.contactGround(G.world.scene); G.quality = S.quality; G.sky = S.sky;
    G.mirror = AX.WetMirror.setup(G.world, renderer, S.quality);      // after the rain: the bikes mirrored in the road (null when dry, and on Ultra and Trash)
    if (AX.PassStyle) AX.PassStyle.applyRenderer(renderer, post, !!G.world.styled, G.world.skyK);
    if (G.world.styled) console.log('style', JSON.stringify(G.world.styleInfo));
    G.skid = new AX.SkidMarks(G.world.scene, 48000, { hair: 12000 }); G.smoke = new AX.Particles(G.world.scene, 1600, false); G.sparks = new AX.Particles(G.world.scene, 500, true);      // (G.skid.hair: the knee, elbow and boot lines, js/fx.js. Both sized to keep a race's lines - 9000 and 4000 before: on the wet road the lines went in the next lap)
    G.spray = G.world.wet ? new AX.Particles(G.world.scene, 1200, false, { crisp: true }) : null;      // after the rain: the spray off the tyres (a dry world has none, and pays nothing for it)
    if (G.speedLines) G.speedLines.dispose(); G.speedLines = new AX.SpeedLines(G.world.scene, 40);
    camera.far = G.world.farClip || 9000;      // a real road's world reaches its far mountains (js/realworld.js); the rest keep 9 km
    buildMinimap(); G.camInit = false; resize(); G._buildMs = Math.round(performance.now() - t0);
  }
  function clearBikes() {
    for (const v of G.vis) AX.Models.disposeBike(v); if (G.ghostVis) { AX.Models.disposeBike(G.ghostVis); G.ghostVis = null; }
    clearRemotes();
    G.bikes = []; G.vis = []; G.ai = []; G.rs = []; G.player = null;
  }
  function addBike(spec, rider, opts) {
    const B = AX.Bike;
    const b = new B(spec, G.track, opts); const v = AX.Models.buildBike(spec, rider, { env: G.world.env, rain: G.world.wet }); G.world.scene.add(v.root); if (G.world.styled) AX.PassStyle.tameBike(v.root);
    b.rider = rider; G.bikes.push(b); G.vis.push(v); return b;
  }
  function setupSession() {
    buildWorld(S.track); clearBikes(); G.skid.clear(); G.smoke.clear(); G.sparks.clear(); if (G.spray) G.spray.clear();
    if (G.world.dirtWear) G.world.dirtWear.reset();      // fresh dirt and a fresh photo for every race (the world itself stays when the track does)
    if (AX.Photo) AX.Photo.reset();
    const spec = AX.BIKES[S.bike], t = G.track; const race = S.mode === 'race';
    const n = race ? S.opp + 1 : 1; const d = DIFF[S.diff]; const rng = AX.RNG((Date.now() & 0xffff) + 7);
    const slotP = G.net ? G.net.slot || 0 : race ? Math.min(n - 1, Math.floor(n * 0.6)) : 0;
    const riders = AX.RIDERS.slice(1); for (let i = riders.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const q = riders[i]; riders[i] = riders[j]; riders[j] = q; }
    const me = Object.assign({}, AX.RIDERS[0], { name: T.you });
    const p = addBike(spec, me, { assist: AX.makeAssist(S.assist, elecOf()), isPlayer: true, weather: AX.weatherOf(S.sky) }); G.player = p; p.placeOnGrid(slotP); if (G.spectate) p.ghostT = 1e9; G.watch = null;
    p.flying = !race && !G.track.open && !G.net; G.ai.push(null);
    G.netRec = G.net ? AX.NetRec.create(G.net.race) : null; G.netRecT = 0;      // (an online race: everyone in it is recorded, for the replay - js/netrec.js)
    let slot = 0;
    // your own runs (js/profiles.js, tools/phys/profiles.js): each opponent rides the line and the pace of one of them
    const styles = (AX.PROFILES && AX.PROFILES[S.track] && AX.PROFILES[S.track][S.bike]) || [];
    for (let k = 0; k < n - 1; k++) {
      if (slot === slotP) slot++;
      const pace = d.base + d.spread * (1 - 2 * (slot / Math.max(1, n - 1))) + rng.range(-0.006, 0.006), style = styles.length ? styles[k % styles.length] : null;
      const b = addBike(spec, riders[k % riders.length], { assist: style ? AX.AI_STYLE_ASSIST : AX.ASSISTS.ai, weather: AX.weatherOf(S.sky) }); b.placeOnGrid(slot); G.ai.push(new AX.AIRider(b, t, pace, 100 + k * 31 + (Date.now() & 255), style)); slot++;
    }
    for (let i = 1; i < G.bikes.length; i++) G.bikes[i].mapCol = MAP_COL[(i - 1) % MAP_COL.length];      // one colour each (minimap, standings); you are amber
    G.player.mapCol = '#e9a23b';
    for (const b of G.bikes) {
      b.onLap = onLap; b.onCrash = (bk, type) => { if (bk === G.player) { banner(T['crash_' + type] || type, '', 1.5); sound.crash(clamp(bk.speed / 40, 0.4, 1)); G.shake = 0.35; } else if (distToPlayer(bk) < 60) sound.crash(0.35); burst(bk); };
    }
    G.time = 0; G.raceTime = 0; G.acc = 0; G.finishCount = 0; G.winnerDone = false; G.fastest = 0; G.wheelieDist = 0; G.recT = 0; G.rec = []; G.order = G.bikes.map((_, i) => i);
    // time trial ghost
    G.best = loadRec(S.track, S.bike); G.ghost = null; const mine = S.ghost !== 'off';      // GEIST AUS: your own best is not built (the best time still counts)
    if (!race && !G.net && mine && G.best && G.best.g) { G.ghost = G.best; G.ghostVis = AX.Models.ghostify(AX.Models.buildBike(spec, me, { env: null, batch: false }), 0x7fd0ff); G.world.scene.add(G.ghostVis.root); G.ghostVis.root.visible = false; }
    G.ghostRep = null; G.ghostLap = null; G.replay = null; G.replayEnd = 0; G.sub = null;
    const BG = !race && !G.net && G.boardGhost && G.boardGhost.run.track === S.track ? G.boardGhost : null; G.ghostBoard = !!BG;      // (picked on purpose: shows with GEIST AUS too)
    if (BG) {      // racing a leaderboard time: its tape on its own bike, in place of your own best
      try {
        const gs = AX.BIKES[BG.run.bike] || spec; if (G.ghostVis) { AX.Models.disposeBike(G.ghostVis); G.ghostVis = null; }
        G.ghostVis = AX.Models.ghostify(AX.Models.buildBike(gs, me, { env: null, batch: false }), 0x7fd0ff); G.world.scene.add(G.ghostVis.root); G.ghostVis.root.visible = false; G.ghost = null;
        const gb = new AX.Bike(gs, G.track, { assist: AX.makeAssist(BG.tape.level || 'pro', BG.tape.elec0), isPlayer: false }); gb.rider = me;
        if (G.track.open) G.ghostRep = new AX.Replayer(AX.unpackTape(BG.tape), gb);
        else G.ghostLap = { tape: AX.unpackTape(BG.tape), lead: BG.tape.lead | 0, gb };      // its lap starts when you cross the line
      } catch (e) { G.ghostRep = null; }
    } else if (!race && !G.net && mine && G.best && G.best.tape) {      // a best run with its tape rides as a whole bike: suspension, slides, the rider at work
      try { const gb = new AX.Bike(spec, G.track, { assist: AX.makeAssist(G.best.tape.level || S.assist, G.best.tape.elec0), isPlayer: false }); gb.rider = me; G.ghostRep = new AX.Replayer(AX.unpackTape(G.best.tape), gb); } catch (e) { G.ghostRep = null; }
    }
    for (let i = 0; i < G.bikes.length; i++) AX.Models.syncBike(G.vis[i], G.bikes[i], 0.016, 0);
    sound.configVoice(0, spec);
  }
  function distToPlayer(b) { return Math.hypot(b.x - G.player.x, b.z - G.player.z); }
  // is the ground under this point (a knee, an elbow, a boot) hard enough to take a line: asphalt, kerb or tarmac runoff
  function hardAt(b, v) {
    const t = b.track || G.track, i = t.nearest(v.x, v.z, b.idx != null ? b.idx : -1), sf = t.surfaceAt(i, t.lateral(i, v.x, v.z));
    return sf === SURF.ROAD || sf === SURF.KERB || sf === SURF.RUNOFF;
  }

  /* ------------------------------------------------------------------ run recorder (setting AUFZEICHNUNG)
     Every run of the player: the raw inputs at 120 Hz, the bike's state at 30 Hz, crashes and the result. Saved as one JSON file
     per run (the browser downloads it); they go into aufnahmen/ and feed ghosts, AI rider profiles and the tuning of the new physics. */
  const r3 = (v) => Math.round(v * 1000) / 1000;
  function tapeStart() {
    // always taped (replay, ghost); written out as a file only with RECORD on
    G.runLevel = S.assist;      // the level this run rides (setElec, levelNext)
    G.tape = { n: 0, inp: [], fl: [], st: [], ev: [], wasCrashed: false, pad: false, elec0: elecOf(), level: S.assist, weather: G.player ? G.player.weather : 'dry', keep: S.rec === 'on', snap: null,
      flying: !!(G.player && G.player.flying), push: G.state === 'race' && G.track && !G.track.open ? 8 : 0 };      // how a circuit lap began (the server starts its bike the same way)
  }
  function tapeStep(b, i) {
    const t = G.tape; if (!t || b.finished) return;
    t.inp.push(i.steer, i.throttle, i.brake, i.rearBrake || 0, i.bodyX || 0, i.bodyY || 0); t.fl.push(AX.packFlags(i)); if (i.analog) t.pad = true;      // (already to a thousandth: AX.quantInput)
    if (t.n % 4 === 0) t.st.push(b.x, b.z, b.y || 0, b.yaw, b.speed, b.lean, b.pitch, b.slipAngle, b.gear, b.steer, b.throttle, b.brake, b.hang || 0, b.fb || 0, b.surf);
    if (b.crashed && !t.wasCrashed) t.ev.push({ t: r3(t.n * H), type: b.crashType }); t.wasCrashed = b.crashed;
    t.n++;
  }
  function tapeSave(done, result) {
    const t = G.tape; G.tape = null; if (t && t.n > 0 && t.snap) G.lastTape = t; if (!t || !t.keep || t.n * H < 15) return;
    const d = new Date(), z = (n) => String(n).padStart(2, '0'), stamp = d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds());
    // which version of the game files was running (the ?v= of the script tags): a page that was not reloaded still runs the old files
    const sc = document.querySelector('script[src*="js/physics.js"]'), build = sc && /[?&]v=([\w.-]+)/.exec(sc.src);
    const data = { v: 1, build: build ? build[1] : null, when: d.toISOString(), track: S.track, bike: S.bike, mode: S.mode, assist: t.level, elec: t.elec0, device: t.pad ? 'pad' : 'keys', steerAssist: S.kbAssist, dt: H,
      done: !!done, time: result || null, seconds: r3(t.n * H), events: t.ev,
      inpFields: ['steer', 'throttle', 'brake', 'rearBrake', 'bodyX', 'bodyY'], inp: t.inp, inpFlags: t.fl, level: t.level, snap: t.snap,
      ...(t.weather === 'wet' ? { weather: 'wet' } : {}),      // only in the wet (like the packed tape): a dry file stays as it was, and old files without it are dry
      stEvery: 4, stFields: ['x', 'z', 'y', 'yaw', 'speed', 'lean', 'pitch', 'slipAngle', 'gear', 'steerOut', 'throttleOut', 'brakeOut', 'hang', 'fb', 'surf'], st: t.st.map(r3) };
    try {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
      a.download = 'apex_lauf_' + S.track + '_' + S.bike + '_' + stamp + (done ? '' : '_abbruch') + '.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast(S.lang === 'de' ? 'Aufzeichnung gespeichert' : 'Run recorded');
    } catch (e) { /* no downloads here */ }
  }

  /* ------------------------------------------------------------------ race events */
  function onLap(b, lap, lapTime, tCross) {
    if (b.finished || G.replay) return;      // past the flag (the player's bike then ridden by the AI, behind the results), or in a replay: no best, no fastest lap
    const race = S.mode === 'race';
    if (lapTime > 0) {
      if (!G.fastest || lapTime < G.fastest) { G.fastest = lapTime; G.fastestBike = b; if (race && b === G.player && lap > 1) toast(T.fastest + ' ' + AX.formatTime(lapTime), 'purple'); }
      if (b === G.player && !race && !G.net) {
        const old = G.best && G.best.t;
        if (!old || lapTime < old) {
          G.best = { t: lapTime, v: 6, g: G.rec.map((v) => Math.round(v * 100) / 100), sp: G.splits.slice() };
          try { localStorage.setItem(recKey(S.track, S.bike, G.player.weather), JSON.stringify(G.best)); } catch (e) { /* quota */ }
          toast(T.newBest + ' ' + AX.formatTime(lapTime), 'purple'); sound.chime(); G.ghost = G.best; if (!G.ghostVis && S.ghost !== 'off') { G.ghostVis = AX.Models.ghostify(AX.Models.buildBike(b.spec, b.rider, { env: null, batch: false }), 0x7fd0ff); G.world.scene.add(G.ghostVis.root); }
        }
      }
    }
    if (b === G.player && G.chain && lapTime > 0) chainLap(lap, lapTime);      // the leaderboard is the time trial's; races with friends count among you
    if (b === G.player && G.ghostLap && !race) ghostLapStart();      // a leaderboard ghost on a circuit: it rides its lap from your line
    if (b === G.player && !G.track.open) { G.rec = []; G.splits = []; G.recT = 0; }
    if (G.net && !G.track.open && b === G.player && !b.finished) {
      if (lap >= G.net.laps) { b.finished = true; b.finishTime = tCross; b.finishLap = lap; onSummit(tCross); }
      else if (lap === G.net.laps - 1) { toast(T.lastLap); sound.chime(); }
    }
    if (race) {
      if (lap >= S.laps || (G.winnerDone && lap > 0)) {
        if (!b.finished) { b.finished = true; b.finishTime = tCross; b.finishLap = lap; b.finishPos = ++G.finishCount; G.winnerDone = true; if (b === G.player) { tapeSave(true, tCross); finishRace(); } }
      } else if (b === G.player && lap === S.laps - 1) { toast(T.lastLap); sound.chime(); }
    }
  }
  function onSummit(tf) {
    G.lastFinish = tf; tapeSave(true, tf);
    if (G.net) { const at = AX.Online.now(); G.net.fins[AX.Online.Lobby.meta ? AX.Online.Lobby.meta.id : 'me'] = tf; netFin(G.net.race, at); AX.Online.Lobby.send({ k: 'fin', race: G.net.race, time: tf, at }); AX.Online.Lobby.update({ res: { race: G.net.race, time: tf, at } }); }
    if (S.mode !== 'race' && !G.net && G.track.open && G.lastTape && G.lastTape.snap) { G.subArgs = { track: S.track, bike: S.bike, time: tf, tape: G.lastTape, week: weekTag(), wkTest: !!(G.week && G.week.test) }; submitRun(); }      // (week: a WOCHE ride's, for the week's list too; wkTest: it was a test week, for the results' emblem)
    if (!G.fastest || tf < G.fastest) { G.fastest = tf; G.fastestBike = G.player; }
    const old = G.best && G.best.t;
    if (S.mode !== 'race' && !G.net && G.track.open && (!old || tf < old)) {      // (on a circuit the best is a lap; a race or lobby race's total is not a time trial record)
      G.best = { t: tf, v: 6, g: G.rec.map((v) => Math.round(v * 100) / 100), sp: (G.splits || []).slice() };
      if (G.lastTape && G.lastTape.snap) { try { G.best.tape = AX.packTape(G.lastTape); } catch (e) { /* too odd to keep */ } }
      try { localStorage.setItem(recKey(S.track, S.bike, G.player.weather), JSON.stringify(G.best)); } catch (e) { try { const b2 = Object.assign({}, G.best); delete b2.tape; localStorage.setItem(recKey(S.track, S.bike, G.player.weather), JSON.stringify(b2)); } catch (e2) { /* quota */ } }
      setTimeout(() => toast(T.newBest + ' ' + AX.formatTime(tf), 'purple'), 900);
    }
    finishRace();
  }
  function finishRace() {
    G.state = 'finished'; banner(T.finish, 'green', 2.2); sound.chime();
    G.ai[0] = new AX.AIRider(G.player, G.track, 0.82, 5); G.ai[0].react = 0; G.player.assist = AX.ASSISTS.easy;
    if (G.track.open) G.ghost = G.best;
    setTimeout(() => { if (G.state === 'finished') showResults(); }, 2600);
  }
  // at the flag: who finished with more laps first, then in the order they crossed. A bike flagged a lap down is behind every bike
  // still out on the lead lap (it has done as many laps as the flagged one, and will finish with one more)
  const rank = (A, B) => {
    if (A.finished && B.finished) return (B.finishLap | 0) - (A.finishLap | 0) || A.finishPos - B.finishPos;
    if (A.finished) return B.lap >= (A.finishLap | 0) && A.finishLap != null ? 1 : -1;
    return null;
  };
  function standings() {
    G.order.sort((a, b) => { const A = G.bikes[a], B = G.bikes[b]; if (A.finished || B.finished) { const r = rank(A, B); return r != null ? r : -rank(B, A); } return B.prog - A.prog; });
    return G.order;
  }

  /* ------------------------------------------------------------------ simulation */
  function stepSim() {
    const p = G.player, t = G.track; G.time += H;
    if (G.state === 'countdown') {
      if (G.net) G.lightsT = G.goT - (G.net.startAt - AX.Online.now()) / 1000; else G.lightsT += H;
      const n = clamp(Math.floor(G.lightsT - 0.6), 0, 5);
      if (n !== G.lightsN) { G.lightsN = n; G.world.setStartLights(n); setLights(n); if (n > 0) sound.lightBeep(false); }
      if (G.lightsT > G.goT) { G.state = 'race'; G.world.setStartLights(0); setLights(-1); sound.lightBeep(true); banner(T.go, 'green', 0.9); setTimeout(() => $('lights').classList.add('hidden'), 900); }
      G.revRpm = damp(G.revRpm, p.spec.idle + inp.throttle * p.spec.redline * 0.72, inp.throttle > 0.1 ? 9 : 5, H); p.rpm = G.revRpm; p.throttle = inp.throttle;
      for (let i = 1; i < G.bikes.length; i++) { const b = G.bikes[i]; const blip = Math.sin(G.time * (2.1 + i * 0.37) + i * 2.4) > 0.55 ? 1 : 0; b.throttle = blip; b.rpm = damp(b.rpm, b.spec.idle + blip * b.spec.redline * 0.6, blip ? 8 : 4, H); }
      for (let i = 0; i < G.bikes.length; i++) if (!(G.spectate && G.bikes[i] === p)) exhaustSmoke(G.bikes[i], G.vis[i]);      // (a two-stroke smokes most on the grid; a spectator's parked bike stays quiet)
      return;
    }
    G.raceTime += H;
    if (G.watchRest && G.state === 'finished' && (G.wrCheck = (G.wrCheck || 0) + H) > 0.5) { G.wrCheck = 0; if (raceOver()) { G.watch = null; showResults(); return; } }      // (watching the others after your finish: back to the results when the last one is in)
    if (G.spectate && G.net) { if (G.net.goAt) G.raceTime = (AX.Online.now() - G.net.goAt) / 1000; if (G.state === 'race' && (G.specCheck = (G.specCheck || 0) + H) > 0.5) { G.specCheck = 0; if (raceOver()) { showResults(); return; } } }      // (a spectator: the race's own clock; it ends for him when every racer is in)
    for (const b of G.bikes) { b._px = b.x; b._pz = b.z; b._py = b.y; b._pyaw = b.yaw; b._plean = b.lean; b._ppitch = b.pitch; }
    for (let i = 0; i < G.bikes.length; i++) {
      const b = G.bikes[i]; const ai = G.ai[i];
      if (b === p && G.spectate) continue;      // a spectator's bike stays parked: no step, no tape, no marks
      if (b === p && G.replay) {
        if (!G.replay.done) { G.replay.step(); G.replayT = G.replay.time; }      // your run, exact, up to your line
        else if (G.replayNet) {      // ... then on with the race: your bike as you sent it, the others as they sent theirs
          G.replayT += H; const me = Object.values(G.netRec.riders).find((x) => x.me);
          if (me && AX.NetRec.at(me.hist, G.replayT, b) !== 'before') { b.vx = Math.cos(b.yaw) * (b.speed || 0); b.vz = Math.sin(b.yaw) * (b.speed || 0); b.idx = Math.round(b.idx) || 0; if (b.rd) { b.rd.x = b.x; b.rd.z = b.z; b.rd.y = b.y; b.rd.h = 0; b.rd.rot = 0; } }
        }
        if (G.replay.done && !G.replayEnd && (!G.replayNet || G.replayT >= AX.NetRec.end(G.netRec))) G.replayEnd = G.time + 1.6;      // (online: once the last rider is in)
        // your bike is no longer simulated: what the last physics step left (a shift, a squeal, a sliding rear) must not stand on for the
        // rest of the replay - it is cleared, and the line comes from your recording, as the others' do
        if (G.replay.done && G.replayNet) { b._clearFx(); b.mark = 0; b.spin = 0; b.tyreG = 0; const meR = Object.values(G.netRec.riders).find((x) => x.me), mk = G.meMk || (G.meMk = {}); if (meR && !b.crashed) smoothMarks(mk, G.vis[i], meR.hist, 'rt', 1, G.replayT, i * 2); else { mk.mkT = null; marksFrom(b, G.vis[i], i * 2, true); } continue; }
      }
      else {
        const input = ai ? ai.update(H, G.bikes, G.raceTime) : AX.quantInput(inp, QI);
        if (b === p && G.tape && G.tape.n === 0 && !G.tape.snap) G.tape.snap = AX.snapBike(b);      // the bike as the run starts: where a replay starts from
        b.step(H, input);
        if (b === p) tapeStep(b, input);
      }
      const f = b.fx, me = b === p, near = me || distToPlayer(b) < 70;
      // tyre marks: rear always, front under hard trail braking
      const sc = G.vis[i].scale, hx = G.vis[i].hx * sc, cx = Math.cos(b.yaw), sz = Math.sin(b.yaw), offroad = b.surf === SURF.GRASS || b.surf === SURF.GRAVEL || b.surf === SURF.DIRT;
      const lo = 0;      // the drawn tyre rolls round its profile and touches the road right under the bike (measured: within 1 cm at 45 degrees; the old 11 cm shift put the line beside it)   // contact patch moves onto the tyre's shoulder with lean
      // the harder the tyre is pressed down (drive, braking, the corner, a dip), the wider and blacker the line it leaves
      const ldR = AX.clamp((b.loadR || 1) - 1, -0.5, 1), ldF = AX.clamp((b.loadF || 1) - 1, -0.5, 1);
      // ABS at work: the wheel bites and lets go in turn - a dashed line, lighter than a locked one (f.absF / f.absR: 1 bite, 0 let go, -1 not working)
      // the rear's line ends the moment nothing makes it any more: off the gas, off the brakes, not sliding (no 0.1-0.3 s tail as b.mark fades)
      const sa = Math.abs(b.slipAngle || 0), cause = b.throttle > 0.1 || b.brake > 0.1 || b.rearBrake > 0.1 || sa > 0.17 || (b.rearLock || 0) > 0.05;
      // at speed there is little drive to spare: a leaned tyre that spins a little leaves a faint trace, not a black line (from 130 km/h)
      const spinOnly = !(b.brake > 0.1 || b.rearBrake > 0.1 || sa > 0.12 || (b.rearLock || 0) > 0.05), hiS = spinOnly ? AX.smoothstep(36, 55, b.speed) : 0;
      const aR = b.riderOn && !offroad ? 0.9 : b.crashed || offroad ? 0 : f.absR >= 0 ? f.absR * 0.45 * (0.85 + 0.3 * ldR) : !cause || b.mark < 0.08 + 0.35 * hiS ? 0 : Math.min(1, (0.35 + 0.6 * b.mark) * (0.85 + 0.3 * ldR)) * (1 - 0.6 * hiS);
      const aF = b.crashed || offroad ? 0 : f.absF >= 0 ? f.absF * 0.4 * (0.85 + 0.3 * ldF) : Math.min(1, f.frontSkid * 0.55 * (0.85 + 0.3 * ldF));
      const mY = (x, z) => (b.track.roadY ? b.track.roadY(x, z, b.idx) : b.y || 0) + 0.031;      // on the road surface right there, not at the centre line's height
      const mRx = b.x - cx * hx - sz * lo, mRz = b.z - sz * hx + cx * lo, mFx = b.x + cx * hx - sz * lo, mFz = b.z + sz * hx + cx * lo;
      b.markR = aR; b.markF = aF;      // (sent online: the others draw your lines from them, drawRemotes)
      // (the width of the black line: a narrow streak, not the tyre's whole contact patch - 0.032 / 0.026 at the bike's draw scale)
      G.skid.mark(i * 2, mRx, mRz, 0.032 * sc * (0.9 + b.mark * 0.3) * (1 + 0.2 * ldR), aR, mY(mRx, mRz));
      G.skid.mark(i * 2 + 1, mFx, mFz, 0.026 * sc * (1 + 0.2 * ldF), aF, mY(mFx, mFz));
      // on dirt every wheel on the ground leaves its line - deeper and wider when it spins, slides or lands - and lines on lines become ruts (js/passstyle.js, dirtWear)
      if (b.surf === SURF.DIRT && G.world.dirtFx && !b.crashed) {
        const dg = AX.clamp(Math.max(b.mark || 0, f.rearSkid || 0), 0, 1), ln = AX.clamp(f.landing || 0, 0, 1), airR = b.airR || b.pitch < -0.02, airF = b.airF || b.pitch > 0.045;
        G.world.dirtFx.roll(i * 2, b.x - cx * hx - sz * lo, b.z - sz * hx + cx * lo, b.idx, airR ? 0 : (0.26 + 0.5 * dg + 0.5 * ln) * (0.8 + 0.2 * AX.clamp(b.loadR || 1, 0, 2)), 0.07 + 0.035 * dg);
        G.world.dirtFx.roll(i * 2 + 1, b.x + cx * hx - sz * lo, b.z + sz * hx + cx * lo, b.idx, airF ? 0 : (0.2 + 0.4 * AX.clamp(f.frontSkid || 0, 0, 1) + 0.5 * ln) * (0.8 + 0.2 * AX.clamp(b.loadF || 1, 0, 2)), 0.06);
      }
      if (me) {
        if (f.shift) sound.shift(f.shift > 0);
        // (a landing makes no sound of its own: the owner did not want one, Task 11a)
        if (f.slip > 0) sound.slip(f.slip);      // a tyre let go: you hear it (the picture stays still - a random jolt of the camera read as a stutter, not as the tyre)
        if (f.wallHit && !f.crashStart) sound.wall(f.wallHit);
        if (!G.replay) rumble.feed(b, H);      // the pad feels the step (js/rumble.js: read only)
        if (b.crashed) G.wheelieDist = 0; else if (b.pitch > 0.06) G.wheelieDist += b.speed * H; else { if (G.wheelieDist > 25) toast(T.wheelie + ' ' + Math.round(G.wheelieDist) + ' m'); G.wheelieDist = 0; }
        // record the lap for the ghost and the live delta
        if ((b.lap >= 0 || G.track.open) && !b.finished) {
          G.recT += H; if (G.recT >= 1 / 30) { G.recT -= 1 / 30; G.rec.push(b.x, b.z, b.yaw, b.lean, b.pitch, Math.round((b.y || 0) * 100) / 100); }
          const k = Math.floor(b.trackPos / 10); if (!G.splits) G.splits = []; if (G.splits[k] == null) G.splits[k] = Math.round(b.lapTime * 1000) / 1000;
        }
      } else if (near && f.wallHit && !f.crashStart) { /* quiet */ }
      if (near) emit(b, G.vis[i], f);
    }
    // the ghost: the best run's tape on a bike of its own (not in the race: nothing touches it)
    if (G.ghostRep && !G.replay) { const gb = G.ghostRep.b; gb._px = gb.x; gb._pz = gb.z; gb._py = gb.y; gb._pyaw = gb.yaw; gb._plean = gb.lean; gb._ppitch = gb.pitch; if (!G.ghostRep.done) G.ghostRep.step(); }
    if (G.replay) { if (G.replayEnd && G.time > G.replayEnd) endReplay(); return; }
    if (G.track.open) for (const b of G.bikes) {
      if (!b.finished && b.sPrev >= G.track.finishS) {
        const over = b.sPrev - G.track.finishS, tf = b.time - (b.speed > 1 ? over / b.speed : 0);
        b.finished = true; b.finishTime = tf; b.finishPos = ++G.finishCount; b.lastLap = tf; b.bestLap = tf; G.winnerDone = true;
        if (b === G.player) onSummit(tf);
      }
    }
    for (let i = 0; i < G.bikes.length; i++) for (let j = i + 1; j < G.bikes.length; j++) {
      const hit = AX.collideBikes(G.bikes[i], G.bikes[j]); if (hit > 1 && (i === 0 || j === 0)) sound.wall(clamp(hit / 8, 0.2, 0.8));
    }
  }

  /* ------------------------------------------------------------------ particles */
  const _v = new THREE.Vector3(), _kv = new THREE.Vector3();
  function emit(b, vis, f) {
    const circ = !!G.world.styled && !!b.track && !b.track.open;      // a circuit (Waldring): turf and gravel, not the pass's stone shoulder
    const ys = b.track && b.track.roadY ? AX.Models.standY(b.track, b.idx, b.x, b.z) : b.y || 0;      // the ground you see under the bike
    G.smoke.floor = G.sparks.floor = ys;
    const sm = G.smoke, sc = vis.scale, cx = Math.cos(b.yaw), sz = Math.sin(b.yaw), rx = b.x - cx * vis.hx * sc, rz = b.z - sz * vis.hx * sc, r = Math.random;
    if (b.crashed) {
      if (b.speed > 3) {
        if ((b.surf <= SURF.KERB || b.surf === SURF.RUNOFF) && r() < 0.6) G.sparks.spawn(b.x + (r() - 0.5), 0.1 + ys, b.z + (r() - 0.5), -b.vx * 0.3 + (r() - 0.5) * 6, 1 + r() * 3, -b.vz * 0.3 + (r() - 0.5) * 6, 0.25 + r() * 0.3, 0.12, 1, 0.75, 0.3, 1, 0, 1, 12);
        if (b.surf >= SURF.GRASS && b.surf !== SURF.RUNOFF && r() < 0.5) { const g = b.surf === SURF.GRAVEL; sm.spawn(b.x, 0.3 + ys, b.z, (r() - 0.5) * 3, (circ ? 0.2 : 1.5) + r() * (circ ? 0.4 : 2), (r() - 0.5) * 3, circ ? 0.5 : 0.9, circ ? 0.35 : 0.9, g ? 0.72 : 0.36, g ? 0.64 : 0.42, g ? 0.46 : 0.22, 0.55, 2.4, 1.5, 0); }
      }
      return;
    }
    exhaustSmoke(b, vis);
    if (G.world.leafFx) G.world.leafFx.ride(b, rx, rz, ys);       // leaves lying on the road whirl up behind the rear wheel
    if (G.spray && b.weather === 'wet') spray(b, vis, cx, sz, rx, rz, ys);
    if ((b.surf === SURF.GRASS || b.surf === SURF.GRAVEL) && b.speed > 5 && r() < 0.7) {
      // on the styled pass the strip beside the lane is a grey gravel shoulder, not turf: pale stone dust and grit, not green
      // on a circuit grass is turf: a low spray, no cloud; gravel kicks up dust that stays low (it rose over the rider's head)
      const g = b.surf === SURF.GRAVEL || (!!G.world.styled && !circ), st = G.world.styled ? 0.92 : 1, turf = circ && !g;
      // (turf: no puff at all, only the bits below; gravel: a dust that hugs the ground and is gone by knee height)
      if (!turf) sm.spawn(rx, (circ ? 0.08 : 0.2) + ys, rz, b.vx * 0.3 + (r() - 0.5) * 3, (circ ? 0.1 : 0.8) + r() * (circ ? 0.3 : 1.8), b.vz * 0.3 + (r() - 0.5) * 3, circ ? 0.5 + r() * 0.3 : 0.8 + r() * 0.6, circ ? 0.3 : 0.6, g ? 0.74 * st : 0.42, g ? 0.66 * st : 0.5, g ? 0.48 * (2 - st) : 0.26, g ? (circ ? 0.3 : 0.5) : 0.32, circ ? 0.7 : 2.6, 1.4, 0);
      if (r() < 0.5) sm.spawn(rx, (circ ? 0.08 : 0.15) + ys, rz, b.vx * 0.5 + (r() - 0.5) * (circ ? 2.5 : 5), (circ ? 0.8 : 2) + r() * (circ ? 1.2 : 3), b.vz * 0.5 + (r() - 0.5) * 5, 0.5, 0.11, g ? 0.6 * st : 0.3, g ? 0.54 * st : 0.44, g ? 0.4 * (2 - st) : 0.18, 0.95, 0, 0.6, 14);
    }
    if (b.surf === SURF.DIRT && b.speed > 4 && !b.airR && !(b.pitch < -0.02)) {
      // dry earth: a low plume of dust behind the rear wheel, and clods thrown back when the tyre digs in (on the power, in a slide)
      const dig = Math.max(AX.clamp(b.mark || 0, 0, 1), b.throttle > 0.6 ? 0.3 + 0.4 * b.throttle : 0);
      if (r() < 0.3 + 0.25 * dig) sm.spawn(rx, 0.1 + ys, rz, b.vx * 0.2 + (r() - 0.5) * 1.8, 0.1 + r() * 0.35, b.vz * 0.2 + (r() - 0.5) * 1.8, 0.7 + r() * 0.5, 0.36 + dig * 0.25, 0.68, 0.54, 0.39, 0.13 + dig * 0.1, 2.0, 1.4, 0);
      if (r() < dig) for (let k = 0; k < 2; k++) { const sp = 3 + r() * 6; sm.spawn(rx, 0.12 + ys, rz, b.vx * 0.35 - cx * sp + (r() - 0.5) * 2.5, 1.8 + r() * 3.2, b.vz * 0.35 - sz * sp + (r() - 0.5) * 2.5, 0.5 + r() * 0.3, 0.04 + r() * 0.035, 0.44, 0.32, 0.21, 1, 0, 0.5, 15); }
    }
    if (f.scrape && r() < 0.7) G.sparks.spawn(b.x, 0.5 + ys, b.z, -b.vx * 0.2 + (r() - 0.5) * 5, 1 + r() * 2, -b.vz * 0.2 + (r() - 0.5) * 5, 0.22, 0.1, 1, 0.8, 0.35, 1, 0, 1, 10);
    // the engine pops on the overrun, now and then on a downshift or held on the limiter: a lick of flame at the pipe and three or four small sparks thrown out behind
    if ((f.shift === -1 && r() < 0.5) || (b.limiter && r() < 0.03) || (f.backfire > 0 && r() < 0.05)) {
      vis.pop(0.6 + r() * 0.3); vis.exhaustPos(_v);
      for (let k = 0, n = 3 + (r() < 0.5 ? 1 : 0); k < n; k++) { const sp = 2.5 + r() * 4.5; G.sparks.spawn(_v.x, _v.y, _v.z, b.vx * 0.8 - cx * sp + (r() - 0.5) * 1.8, 0.5 + r() * 1.6, b.vz * 0.8 - sz * sp + (r() - 0.5) * 1.8, 0.22 + r() * 0.26, 0.036 + r() * 0.022, 1, 0.68 + r() * 0.18, 0.26, 1, 0, 2.2, 5.5); }
      if (f.backfire > 0 && b === G.player) G.pop = 0.55;
    }
  }
  /* a two-stroke's blue smoke (spec.smoke, the FUMO): from every pipe end (vis.exhaustAt), as much as AX.twoStrokeSmoke gives for revs,
     throttle and the time since it shut - most on the grid and off the throttle, hardly any in the power band. How many puffs this step is
     carried over from step to step (vis.smokeN), never rolled, so it does not flicker; none from a crashed bike (emit returns before) */
  const _sv = new THREE.Vector3();
  function exhaustSmoke(b, vis) {
    if (!b.spec.smoke || b.crashed || !vis || !vis.exhaustAt) return;
    const thr = clamp(b.throttle || 0, 0, 1), n = (b.rpm || 0) / b.spec.redline, cx = Math.cos(b.yaw), sz = Math.sin(b.yaw), r = Math.random;
    vis.smokeOff = thr < 0.1 ? (vis.smokeOff || 0) + H : 0;
    const rate = AX.twoStrokeSmoke(n, thr, vis.smokeOff);
    G.smoke.floor = b.track && b.track.roadY ? AX.Models.standY(b.track, b.idx, b.x, b.z) : b.y || 0;      // the ground under this bike (on the grid nothing else has set it: it may be an earlier run's)
    if (!vis.smokeN) vis.smokeN = new Float32Array(vis.exhaustCount);
    for (let i = 0; i < vis.exhaustCount; i++) {
      vis.smokeN[i] += rate * H; let k = Math.floor(vis.smokeN[i]); vis.smokeN[i] -= k;
      if (!k) continue; vis.exhaustAt(i, _sv);
      while (k-- > 0) G.smoke.spawn(_sv.x, _sv.y, _sv.z, (b.vx || 0) * 0.85 - cx * 0.5 + (r() - 0.5) * 0.3, 0.15 + r() * 0.2, (b.vz || 0) * 0.85 - sz * 0.5 + (r() - 0.5) * 0.3, 1.4 + r() * 0.4, 0.1, 0.78, 0.82, 0.9, 0.22, 0.35, 1.2, -0.25);
    }
  }
  /* after the rain: a fine spray off the wet tyres, on asphalt (road, kerbs, run-off; grass, gravel and dirt keep their own). From
     30 km/h, growing with speed, more on the power and in a slide; a little off the front from 120 km/h. Small bright droplets in a
     thin fan back and up, thrown outward when leaned - never a cloud. How many per step is carried over from step to step, not
     rolled: the spray's density does not flicker (vis.sprayN: not on the bike, whose numbers a tape's snapshot keeps). Each droplet starts where it would be had it left the tyre somewhere within the step
     (the bike covers up to half a metre a step: thrown all from one point they would stand in rows). A droplet lives no longer than
     its flight (2 vy / g, a little less for the drag): it has faded as it comes down, it never hops along the road */
  function spray(b, vis, cx, sz, rx, rz, ys) {
    const v = b.speed, airR = b.airR || b.pitch < -0.02, airF = b.airF || b.pitch > 0.045;
    const on = (b.surf <= SURF.KERB || b.surf === SURF.RUNOFF) && !airR ? smoothstep(8.3, 12, v) : 0;
    if (on <= 0) { vis.sprayN = 0; return; }
    const k = clamp((v - 8.3) / 47, 0, 1), slide = clamp(Math.max(b.mark || 0, Math.abs(b.slipAngle || 0) / 0.2), 0, 1);      // k: 30 -> 200 km/h
    const out = -Math.sign(b.omega || 0) * clamp(Math.abs(b.lean) / 0.8, 0, 1);      // outward: away from the turn's centre, as far as the bike leans
    const fr = airF ? 0 : smoothstep(33, 45, v) * 0.22, rate = on * (40 + 170 * k) * (1 + 0.5 * clamp(b.throttle, 0, 1) + 0.8 * slide);      // droplets a second (rear; the front adds its share)
    vis.sprayN = (vis.sprayN || 0) + rate * (1 + fr) * H; const n = Math.floor(vis.sprayN); vis.sprayN -= n;
    const sp = G.spray, r = Math.random; sp.floor = ys - 0.01;
    for (let j = 0; j < n; j++) {
      const front = r() * (1 + fr) > 1, a = front ? 0.72 + r() * 0.1 : 0.56 + r() * 0.14, back = (1 - a) * v;      // a: how much of the bike's speed it keeps
      const lat = ((r() - 0.5) * 0.12 + out * (0.1 + r() * 0.12)) * back, vy = front ? 0.5 + 0.8 * k * r() : (1.3 + 2.2 * k) * (0.6 + 0.4 * r()) * (1 + 0.25 * slide);
      const vx = b.vx * a - sz * lat, vz = b.vz * a + cx * lat, u = r() * H, x0 = front ? 2 * b.x - rx : rx, z0 = front ? 2 * b.z - rz : rz;
      sp.spawn(x0 + (vx - b.vx) * u, ys + 0.04 + vy * u, z0 + (vz - b.vz) * u, vx, vy, vz, Math.min(front ? 0.25 + r() * 0.1 : 0.25 + r() * 0.35, vy * 0.19), 0.018 + r() * 0.016, 0.86, 0.89, 0.92, 0.85, 0, 0.9, 9.81);
    }
  }
  function burst(b) {
    const ys = b.track && b.track.roadY ? AX.Models.standY(b.track, b.idx, b.x, b.z) : b.y || 0;
    G.smoke.floor = G.sparks.floor = ys;
    const r = Math.random, g = b.surf === SURF.GRAVEL;
    for (let k = 0; k < 14; k++) G.smoke.spawn(b.x, 0.3 + ys, b.z, b.vx * 0.3 + (r() - 0.5) * 7, 1 + r() * 3, b.vz * 0.3 + (r() - 0.5) * 7, 0.9 + r() * 0.5, 0.7, g ? 0.74 : 0.8, g ? 0.66 : 0.8, g ? 0.5 : 0.8, 0.35, 3, 1.6, 0);
    if (b.surf <= SURF.KERB || b.surf === SURF.RUNOFF) for (let k = 0; k < 22; k++) G.sparks.spawn(b.x, 0.3 + ys, b.z, b.vx * 0.5 + (r() - 0.5) * 12, 1 + r() * 5, b.vz * 0.5 + (r() - 0.5) * 12, 0.3 + r() * 0.4, 0.13, 1, 0.78, 0.3, 1, 0, 0.8, 12);
  }

  /* ------------------------------------------------------------------ camera */
  const _look = new THREE.Vector3(), _pos = new THREE.Vector3();
  function cycleCam() { const o = ['chase', 'pole', 'pov', 'chest', 'tv']; S.cam = o[(o.indexOf(S.cam) + 1) % o.length]; save(); toast(T['cam_' + S.cam]); if (G.pauseScr === 'aids') pauseAids(); }
  /* helmet camera: sits in the rider's head, rolls with the bike but less (riders keep their eyes level) */
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _hp = new THREE.Vector3();
  /* the viewer: who the camera, the HUD, the sound and the map follow. G.watch null: yourself (as always); else the id of a rider
     online, drawn from the states he sends (G.remote). Spectators look at the others only; after your finish, and in the replay,
     you can look at anyone (← →, the pad's shoulder buttons) */
  G.watch = null;
  function viewed() { const r = G.watch && G.remote && G.remote[G.watch]; return r ? r.b : (G.rs[0] || G.player); }
  function viewedVis() { const r = G.watch && G.remote && G.remote[G.watch]; return r ? r.vis : G.vis[0]; }
  function watchable() {
    if (G.state === 'replay') return [null].concat(Object.keys(G.remote || {}).filter((id) => G.remote[id].replay && G.remote[id].vis.root.visible));      // (the replay: you and those in it)
    const out = G.spectate ? [] : [null];
    if (G.net) for (const row of netOrder()) { const r = G.remote && G.remote[row.id]; if (!row.me && !row.gone && r && r.buf.length && r.vis.root.visible) out.push(row.id); }
    return out;
  }
  function watchStep(d) {
    const l = watchable(); if (!l.length) { G.watch = null; return; }
    const i = l.indexOf(G.watch), n = l[((i < 0 ? 0 : i + d) % l.length + l.length) % l.length];
    if (n === G.watch) return;
    G.watch = n; G.camInit = false; G.povReset = true;      // (to the next rider at once - not swung across the track)
  }
  // may the keys switch riders now: never while you ride yourself
  const canSwitch = () => !!G.net && (G.spectate || G.state === 'finished' || G.state === 'replay');
  // every frame: a spectator always looks at someone; a rider who is no longer there (left, data gone) is let go
  function watchKeep() {
    if (G.watch && (!G.remote || !G.remote[G.watch] || !watchable().includes(G.watch))) { G.watch = null; G.camInit = false; G.povReset = true; }
    if (G.spectate && !G.watch) { const l = watchable(); if (l.length) { G.watch = l[0]; G.camInit = false; G.povReset = true; } }
    const tag = $('watchTag'), r = G.watch && G.remote && G.remote[G.watch], txt = r ? T.watching + ' · ' + (r.name || '') : '';
    if (tag && tag.textContent !== txt) { tag.textContent = txt; tag.classList.toggle('hidden', !txt); }
    // who is watching you: everyone in the lobby whose status names you (syncWatching, on their side). Shown while you ride and look at
    // yourself; it fades in and out (style.css .viewers), the number stays readable while it fades
    const L = LB(), me = L && L.status === 'in' && L.meta ? L.meta.id : null;
    const n = me && G.net && !G.spectate && !G.watch && (G.state === 'race' || G.state === 'countdown' || G.state === 'finished' || G.state === 'paused') ? L.list().filter((q) => q.id !== me && q.watching === me).length : 0;
    const vk = n + '|' + S.lang;
    if (vk !== G.viewersK) { G.viewersK = vk; const el = $('viewers'); if (n) el.querySelector('span').textContent = n === 1 ? T.viewers1 : T.viewersN.replace('%n', n); el.classList.toggle('show', n > 0); }
  }
  /* whom you are watching, for the lobby (so that rider sees it): in your status, only when it changes and at most every 0.4 s
     (switching through the riders fast is one update at the end, not one per rider). Not in the menu, the results or a replay */
  function syncWatching(dt) {
    const L = LB(); if (!L || L.status !== 'in' || !L.meta) return;
    const live = G.state === 'race' || G.state === 'countdown' || G.state === 'finished' || G.state === 'paused';
    const w = G.net && G.watch && live ? G.watch : null;
    G.watchSyncT = Math.max(0, (G.watchSyncT || 0) - dt);
    if (w !== (L.meta.watching || null) && G.watchSyncT <= 0) { L.update({ watching: w }); G.watchSyncT = 0.4; }
  }
  /* wind on the camera: at speed the view sways the least bit - a slow roll and nod (about 1 - 2.6 Hz, sums of sines, never random),
     a tenth of a degree or so at the most. Only the camera turns: the bike and the rider do not move. More sitting up, less tucked in */
  const _wq = new THREE.Quaternion(), _we = new THREE.Euler();
  function windCam(p, dt) {
    const fb = p.crashed ? 0 : p.fb || 0, lean = Math.abs(p.lean || 0);
    const tuck = smoothstep(0.15, 0.8, fb) * (1 - smoothstep(0.12, 0.45, lean)), up = smoothstep(0.15, 0.8, -fb);
    G.windK = damp(G.windK || 0, p.crashed || G.state === 'menu' ? 0 : smoothstep(30, 70, p.speed) * (1 + 0.8 * up - 0.6 * tuck), 1.5, dt);
    if (G.windK < 0.002) return;
    const t = G.time, k = G.windK;
    const roll = k * 0.0022 * (0.6 * Math.sin(t * 6.9 + 0.3) + 0.3 * Math.sin(t * 10.7 + 1.7) + 0.1 * Math.sin(t * 16.3 + 2.9));
    const nod = k * 0.0012 * (0.6 * Math.sin(t * 8.2 + 2.1) + 0.4 * Math.sin(t * 13.1 + 0.6));
    _we.set(nod, 0, roll, 'XYZ'); _wq.setFromEuler(_we); camera.quaternion.multiply(_wq);
  }
  let povOn = false;
  let povVis = null;      // the model whose head and torso are hidden for the cockpit cams
  function setPov(on) {
    const v = viewedVis(); if (!v) return; const rig = v.rider;
    if (povVis && povVis !== v) { const r0 = povVis.rider; r0.pov = false; r0.torso.visible = true; r0.helmet.visible = true; AX.Models.shadowOnly(r0.torso, false); AX.Models.shadowOnly(r0.helmet, false); if (povVis.dash) povVis.dash.visible = false; povOn = null; }      // switched riders: the last one whole again
    povVis = v;
    if (on === povOn && rig.pov === on) return; povOn = on;      // also checked against the rider itself: after a restart the bike is a new one and still shows everything
    if (on) G.povReset = true; rig.pov = on; rig.torso.visible = !on; rig.helmet.visible = !on; AX.Models.shadowOnly(rig.torso, !!on); AX.Models.shadowOnly(rig.helmet, !!on);   // (hidden from the camera, not from the sun) AX.RiderBatch.setTwoSided(on === 'pov' && !!((rig.fit && rig.fit.pov) || v.povMove));   // on: false, 'pov' (cockpit) or 'chest'
    if (on && !v.dash && v.spec.style.dash !== false) makeDash(v); if (v.dash) v.dash.visible = !!on; if (v.ico) v.ico.visible = !!on;
    camera.near = on ? 0.05 : 0.3; camera.updateProjectionMatrix();
  }
  /* digital dash on the top yoke: gear, speed, rev bar with shift lights (only in the helmet cam) */
  function makeDash(v) {
    // drawn at four times the layout size (1024 x 512): in the helmet and chest cameras the display fills a good part of a sharp screen
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const tx = new THREE.CanvasTexture(c); tx.encoding = THREE.sRGBEncoding; tx.anisotropy = 8;
    const naked = v.spec.style.fairing === 'naked';
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.085), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }));
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.105, 0.03), new THREE.MeshBasicMaterial({ color: 0x0b0c0e }));
    const g = new THREE.Group(); g.add(frame); m.position.z = 0.016; g.add(m);
    g.position.set(naked ? 0.462 : 0.45, naked ? 1.005 : 1.035, 0); /* Duetto: tucked behind the top of the number plate */ g.scale.setScalar(0.8); g.rotation.set(0, -Math.PI / 2, 0); g.rotateX(-0.55);
    const da = v.dashAt;      // the model has a dash of its own: the live display lies on its glass, no housing of ours round it
    if (da) { frame.visible = false; m.position.z = 0; g.scale.setScalar(da[3] || 0.7); g.rotation.set(0, -Math.PI / 2, 0); g.rotateX(-da[2]);      // da[3]: a smaller picture for a narrow display
      g.position.set(da[0] - 0.0025 * Math.sin(da[2]) - 0.003 * Math.cos(da[2]), da[1] - 0.0025 * Math.cos(da[2]) + 0.003 * Math.sin(da[2]), 0); }
    const fit = da && v.dashFit;      // (the TERRA: the picture laid into the glass, a rounded screen of the glass's proportions - models.js dashFit)
    if (fit) {
      const [x0, y0, x1, y1] = fit.box, r = fit.r, t = fit.tilt * Math.PI / 180, s = new THREE.Shape();
      s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r); s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
      s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
      const geo = new THREE.ShapeGeometry(s, 6), uv = geo.attributes.uv, ps = geo.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (ps.getX(i) - x0) / (x1 - x0), (ps.getY(i) - y0) / (y1 - y0));
      m.geometry.dispose(); m.geometry = geo; m.rotation.x = t; m.position.set(0, -Math.sin(t) * fit.z, Math.cos(t) * fit.z);
      c.height = Math.round(1024 * (y1 - y0) / (x1 - x0) / 4) * 4; v.dashLook = fit.look;
    }
    v.dashW = 256; v.dashH = c.height / 4;
    v.susG.add(g); v.dash = g; v.dashCtx = c.getContext('2d'); v.dashCtx.setTransform(4, 0, 0, 4, 0, 0); v.dashTex = tx; v.dashT = 0;
    // a second, small display of the model's own (icoAt: centre of its glass, lean, width): a trip computer whose LCD shows the speed (the rally bike)
    const ia = v.icoAt;
    if (ia) { const c2 = document.createElement('canvas'); c2.width = 512; c2.height = 192; const t2 = new THREE.CanvasTexture(c2); t2.encoding = THREE.sRGBEncoding; t2.anisotropy = 8;
      const g2 = new THREE.Group(); g2.add(new THREE.Mesh(new THREE.PlaneGeometry(ia[3], ia[3] * 0.375), new THREE.MeshBasicMaterial({ map: t2, toneMapped: false })));
      g2.rotation.set(0, -Math.PI / 2, 0); g2.rotateX(-ia[2]); g2.position.set(ia[0], ia[1], 0); v.susG.add(g2); v.ico = g2; v.icoCtx = c2.getContext('2d'); v.icoCtx.setTransform(4, 0, 0, 4, 0, 0); v.icoTex = t2; }
  }
  function drawDash(v, p, dt) {
    if (!v.dash) return; v.dashT -= dt; if (v.dashT > 0) return; v.dashT = 1 / 30;      // (often enough for the ABS light to flicker with its pulses)
    const g = v.dashCtx, W = v.dashW || 256, H = v.dashH || 128, n = clamp((p.rpm - p.spec.idle) / (p.spec.redline - p.spec.idle), 0, 1);
    g.fillStyle = '#05070a'; g.fillRect(0, 0, W, H);
    if (v.dashLook === 'tft') drawTftDash(g, p, W, H);      // the TERRA: a wide touring TFT of its own
    else if (v.spec.style.dash === 'map') drawNavDash(g, v, p, n);      // the rally bike: a navigation display (the speed is on its trip computer)
    else {
    for (let k = 0; k < 20; k++) { const on = k / 20 < n; g.fillStyle = on ? (k > 16 ? '#ff3b30' : k > 12 ? '#ffb000' : '#4cd964') : '#1a1d22'; g.fillRect(10 + k * 11.8, 10, 9, 18); }
    if (n > 0.93 && (G.time * 12 | 0) % 2) { g.fillStyle = '#3aa0ff'; g.fillRect(10, 10, 236, 18); }
    g.fillStyle = '#f2f4f6'; g.font = '700 64px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(String(Math.round(p.speed * 3.6)), 12, 104);
    g.font = '600 14px "Helvetica Neue", Arial, sans-serif'; g.fillStyle = '#8a929c'; g.fillText('KM/H', 14, 122); g.fillText('GEAR', 196, 122);
    g.font = '700 70px "Helvetica Neue", Arial, sans-serif'; g.fillStyle = '#ffffff'; g.textAlign = 'right'; g.fillText(p.speed < 0.5 && p.throttle < 0.05 ? 'N' : String(p.gear + 1), 244, 106);
    // electronics row: the level of each, lit amber while it is working
    const e = p.assist && p.assist.elec;
    if (e) {
      g.font = '700 13px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'left';
      const row = [['TC', e.tc ? String(e.tc) : '-', p.tcAct], ['ABS', e.abs === 0 ? '-' : absAbbr(e.abs), p.absAct > 0.3 && p.absPulse ? 1 : 0], ['WC', e.wc ? String(e.wc) : '-', p.wcAct], ['EB', String(e.eb), 0]];
      for (let k = 0; k < 4; k++) { const [n, v, a] = row[k], x = 12 + k * 60, on = a > 0.3 && !p.crashed, fl = G.elecFlash && ['tc', 'abs', 'wc', 'eb'][k] === G.elecFlash.k && (G.time * 6 | 0) % 2;
        g.fillStyle = on ? '#ffb000' : fl ? '#3aa0ff' : '#14181d'; g.fillRect(x, 34, 54, 18);
        g.fillStyle = on ? '#05070a' : v === '-' ? '#59616b' : '#d6dbe0'; g.fillText(n + ' ' + v, x + 5, 48); }
    }
    // the tyre gauge, between the speed and the gear: the line across it is where the tyre lets go, the top is the ground
    { const gv = clamp(G.tyreShow || 0, 0, 2), x = 145, w = 10, y0 = 60, hh = 62, fh = hh * gv / 2;
      g.fillStyle = '#14181d'; g.fillRect(x, y0, w, hh);
      if (fh > 0.5) { g.fillStyle = gv >= 1 ? '#ff3b30' : gv > 0.75 ? '#ffb000' : '#d6dbe0'; g.fillRect(x, y0 + hh - fh, w, fh); }
      g.fillStyle = '#f2f4f6'; g.fillRect(x - 5, y0 + hh / 2 - 1, w + 10, 2); }
    }
    v.dashTex.needsUpdate = true;
    if (v.icoCtx) {      // the trip computer: black segments on a grey-green LCD, the speed and its unit
      const g2 = v.icoCtx; g2.fillStyle = '#a3ac9c'; g2.fillRect(0, 0, 128, 48);
      g2.fillStyle = '#16190f'; g2.font = '700 40px "Helvetica Neue", Arial, sans-serif'; g2.textAlign = 'right'; g2.textBaseline = 'alphabetic'; g2.fillText(String(Math.round(p.speed * 3.6)), 96, 42);
      g2.font = '700 11px "Helvetica Neue", Arial, sans-serif'; g2.textAlign = 'left'; g2.fillText('km/h', 99, 42); v.icoTex.needsUpdate = true; }
  }
  /* the TERRA's TFT (a wide touring display, W x H about 256 x 95, its corners rounded by the screen's shape): the revs as a shallow arc
     across the top with their thousands under it, the speed big in the middle, the gear in a frame on the right, the electronics down the
     left (lit amber while working, as on the other dashes), the tyre gauge as a slim bar under the speed (its line where the tyre lets go) */
  function drawTftDash(g, p, W, H) {
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0e1820'); bg.addColorStop(1, '#06090c'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const red = p.spec.redline, f = clamp(p.rpm / red, 0, 1), blink = f > 0.95 && (G.time * 12 | 0) % 2;
    const cx = W / 2, R = 590, cy = 9 + R, a0 = Math.asin((cx - 16) / R), N = 44;      // the arc: part of a big circle, its top 9 px down
    const pt = (t, rr) => { const a = -a0 + 2 * a0 * t; return [cx + Math.sin(a) * rr, cy - Math.cos(a) * rr]; };
    for (let k = 0; k < N; k++) {
      const t0 = k / N + 0.15 / N, t1 = (k + 1) / N - 0.15 / N, zone = (k + 0.5) / N > 0.885, on = (k + 0.5) / N <= f;
      g.fillStyle = blink ? '#3aa0ff' : on ? (zone ? '#ff3b30' : (k + 0.5) / N > 0.78 ? '#ffb000' : '#e9eef2') : zone ? '#3a1517' : '#1a252e';
      const A = pt(t0, R), B = pt(t1, R), C = pt(t1, R - 6), D = pt(t0, R - 6);
      g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.lineTo(C[0], C[1]); g.lineTo(D[0], D[1]); g.closePath(); g.fill();
    }
    g.font = '600 6.5px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    for (let k = 0; k * 1000 <= red; k++) { const [x, y] = pt(k * 1000 / red, R - 13); g.fillStyle = k * 1000 >= red * 0.885 ? '#c2453f' : '#7d8a95'; g.fillText(String(k), x, y); }
    g.fillStyle = '#f4f7f9'; g.font = '700 44px "Helvetica Neue", Arial, sans-serif'; g.fillText(String(Math.round(p.speed * 3.6)), cx, 72);
    g.font = '600 7px "Helvetica Neue", Arial, sans-serif'; g.fillStyle = '#7d8a95'; g.fillText('km/h', cx, 81);
    // the gear, in a frame of its own
    const gx = W - 52, gy = 34, gw = 36, gh = 46;
    g.fillStyle = '#0b131a'; g.strokeStyle = '#2c3b47'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(gx + 5, gy); g.arcTo(gx + gw, gy, gx + gw, gy + gh, 5); g.arcTo(gx + gw, gy + gh, gx, gy + gh, 5); g.arcTo(gx, gy + gh, gx, gy, 5); g.arcTo(gx, gy, gx + gw, gy, 5); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#7d8a95'; g.font = '600 6.5px "Helvetica Neue", Arial, sans-serif'; g.fillText('GEAR', gx + gw / 2, gy + 10);
    g.fillStyle = '#ffffff'; g.font = '700 32px "Helvetica Neue", Arial, sans-serif'; g.fillText(p.speed < 0.5 && p.throttle < 0.05 ? 'N' : String(p.gear + 1), gx + gw / 2, gy + gh - 7);
    // the electronics, one under the other
    const e = p.assist && p.assist.elec;
    if (e) {
      const row = [['TC', e.tc ? String(e.tc) : '-', p.tcAct], ['ABS', e.abs === 0 ? '-' : absAbbr(e.abs), p.absAct > 0.3 && p.absPulse ? 1 : 0], ['WC', e.wc ? String(e.wc) : '-', p.wcAct], ['EB', String(e.eb), 0]];
      g.font = '700 7.5px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'left';
      for (let k = 0; k < 4; k++) { const [nm, v, a] = row[k], y = 34 + k * 12, on = a > 0.3 && !p.crashed, fl = G.elecFlash && ['tc', 'abs', 'wc', 'eb'][k] === G.elecFlash.k && (G.time * 6 | 0) % 2;
        g.fillStyle = on ? '#ffb000' : fl ? '#3aa0ff' : '#121b22'; g.fillRect(16, y, 40, 10);
        g.fillStyle = on ? '#05070a' : v === '-' ? '#56616b' : '#d6dde3'; g.fillText(nm, 20, y + 7.6); g.textAlign = 'right'; g.fillText(v, 52, y + 7.6); g.textAlign = 'left'; }
    }
    // the tyre gauge: a slim bar under the speed, the white line where the tyre lets go, full at the ground
    const gv = clamp(G.tyreShow || 0, 0, 2), bx = cx - 32, bw = 64, by = 86;
    g.fillStyle = '#16212a'; g.fillRect(bx, by, bw, 3.5);
    if (gv > 0.02) { g.fillStyle = gv >= 1 ? '#ff3b30' : gv > 0.75 ? '#ffb000' : '#d6dde3'; g.fillRect(bx, by, bw * gv / 2, 3.5); }
    g.fillStyle = '#f2f4f6'; g.fillRect(cx - 0.75, by - 2, 1.5, 7.5);
  }
  /* the rally bike's navigation display: the track round you as a moving map, turned so that where you are heading is up (as on a rally
     tablet), you as the arrow low in the middle, the others as dots in their map colours; a thin rev bar along the top, the gear and the
     electronics down the right-hand side */
  const NAV = { x: 6, y: 18, w: 178, h: 104, m: 140 };      // the map's place on the display and how many metres it shows from top to bottom
  function drawNavDash(g, v, p, n) {
    for (let k = 0; k < 40; k++) { const on = k / 40 < n; g.fillStyle = on ? (k > 33 ? '#ff3b30' : k > 25 ? '#ffb000' : '#4cd964') : '#1a1d22'; g.fillRect(6 + k * 6.1, 5, 5, 8); }
    if (n > 0.93 && (G.time * 12 | 0) % 2) { g.fillStyle = '#3aa0ff'; g.fillRect(6, 5, 244, 8); }
    const t = G.track, M = NAV, s = M.h / M.m, cx = M.x + M.w / 2, cy = M.y + M.h * 0.7, th = -Math.PI / 2 - p.yaw, ct = Math.cos(th), st = Math.sin(th);
    const sx = (x, z) => cx + ((x - p.x) * ct - (z - p.z) * st) * s, sy = (x, z) => cy + ((x - p.x) * st + (z - p.z) * ct) * s;
    g.save(); g.beginPath(); g.rect(M.x, M.y, M.w, M.h); g.clip();
    g.fillStyle = '#0e1418'; g.fillRect(M.x, M.y, M.w, M.h);
    g.strokeStyle = 'rgba(120,140,150,0.18)'; g.lineWidth = 0.5;      // a 50 m grid that turns with the map
    const R = M.m * 0.9, gx0 = Math.floor((p.x - R) / 50) * 50, gz0 = Math.floor((p.z - R) / 50) * 50;
    for (let gx = gx0; gx <= p.x + R; gx += 50) { g.beginPath(); g.moveTo(sx(gx, p.z - R), sy(gx, p.z - R)); g.lineTo(sx(gx, p.z + R), sy(gx, p.z + R)); g.stroke(); }
    for (let gz = gz0; gz <= p.z + R; gz += 50) { g.beginPath(); g.moveTo(sx(p.x - R, gz), sy(p.x - R, gz)); g.lineTo(sx(p.x + R, gz), sy(p.x + R, gz)); g.stroke(); }
    // the road: only the stretch near you, a dark edge and the light surface
    const R2 = (M.m * 1.2) * (M.m * 1.2), path = () => { g.beginPath(); let on = false;
      for (let i = 0; i <= t.n; i++) { const k = i % t.n; if (i === t.n && t.open) break; const dx = t.px[k] - p.x, dz = t.pz[k] - p.z;
        if (dx * dx + dz * dz > R2) { on = false; continue; } const X = sx(t.px[k], t.pz[k]), Y = sy(t.px[k], t.pz[k]); if (on) g.lineTo(X, Y); else { g.moveTo(X, Y); on = true; } } };
    g.lineJoin = 'round'; g.lineCap = 'round';
    path(); g.strokeStyle = '#2a3238'; g.lineWidth = Math.max(3, 11 * s); g.stroke();
    path(); g.strokeStyle = '#d9d3c4'; g.lineWidth = Math.max(2, 7 * s); g.stroke();
    if (t.open) for (const [i, col] of [[t.startIdx, '#8fd6a2'], [t.finishIdx, '#e9a23b']]) { g.fillStyle = col; g.beginPath(); g.arc(sx(t.px[i], t.pz[i]), sy(t.px[i], t.pz[i]), 3, 0, 7); g.fill(); }
    const dot = (b) => { g.beginPath(); g.arc(sx(b.x, b.z), sy(b.x, b.z), 2.6, 0, 7); g.fillStyle = colOf(b); g.fill(); g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.stroke(); };
    for (const id in (G.remote || {})) { const r = G.remote[id]; if (r.buf.length && r.vis.root.visible) dot(r.b); }
    for (let i = G.bikes.length - 1; i >= 1; i--) dot(G.bikes[i]);
    // you: an arrow pointing up the display
    g.beginPath(); g.moveTo(cx, cy - 7); g.lineTo(cx + 5, cy + 5); g.lineTo(cx, cy + 2); g.lineTo(cx - 5, cy + 5); g.closePath();
    g.fillStyle = colOf(p); g.fill(); g.lineWidth = 1.2; g.strokeStyle = '#05070a'; g.stroke();
    g.restore();
    g.strokeStyle = '#2a3036'; g.lineWidth = 1; g.strokeRect(M.x + 0.5, M.y + 0.5, M.w - 1, M.h - 1);
    // gear, and the electronics under it
    g.fillStyle = '#ffffff'; g.font = '700 54px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText(p.speed < 0.5 && p.throttle < 0.05 ? 'N' : String(p.gear + 1), 220, 66); g.font = '600 11px "Helvetica Neue", Arial, sans-serif'; g.fillStyle = '#8a929c'; g.fillText('GEAR', 220, 80);
    const e = p.assist && p.assist.elec;
    if (e) {
      g.font = '700 10px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'left';
      const row = [['TC', e.tc ? String(e.tc) : '-', p.tcAct], ['ABS', e.abs === 0 ? '-' : absAbbr(e.abs), p.absAct > 0.3 && p.absPulse ? 1 : 0], ['WC', e.wc ? String(e.wc) : '-', p.wcAct], ['EB', String(e.eb), 0]];
      for (let k = 0; k < 4; k++) { const [nm, val, a] = row[k], x = 190 + (k % 2) * 31, y = 88 + (k >> 1) * 17, on = a > 0.3 && !p.crashed;
        g.fillStyle = on ? '#ffb000' : '#14181d'; g.fillRect(x, y, 29, 14); g.fillStyle = on ? '#05070a' : val === '-' ? '#59616b' : '#d6dbe0'; g.fillText(nm + ' ' + val, x + 3, y + 11); }
    }
  }
  /* chest cam: an action camera strapped to the rider's chest. It goes wherever the upper body goes - hanging off, tucking in, sitting up -
     so the bike moves about underneath it, and the arms, the knees and the road sliding past them are all in shot. */
  function chestCamera(p, dt) {
    const v = viewedVis(), rig = v.rider; v.root.updateMatrixWorld(true);
    if (G.povReset) { G.povYaw = p.yaw; G.povRoll = p.lean * 0.18; G.povPitch = 0; G.povSlope = Math.atan(p.slope || 0); G.povLook = 0; G.povReset = false; }
    const yT = p.yaw - (p.slipAngle || 0) * 0.35;
    if (Math.abs(AX.wrapAngle(yT - G.povYaw)) > 1.2) G.povYaw = yT;
    G.povYaw += AX.wrapAngle(yT - G.povYaw) * (1 - Math.exp(-9 * dt));
    G.povRoll = damp(G.povRoll, p.lean * 0.18, 5, dt);                               // held level like a rider's head (and an action cam's horizon lock): bike and body lean, the horizon barely does
    G.povPitch = damp(G.povPitch, Math.max(-0.2, p.pitch) * 0.45, 4, dt);
    G.povSlope = damp(G.povSlope, Math.atan(p.slope || 0), 2.5, dt);
    G.povLook = damp(G.povLook, clamp(p.lean * 0.34, -0.42, 0.42), 2.2, dt);         // and it looks into the corner, the way the rider does
    const cf = rig.fit && rig.fit.chest; _hp.set(cf ? cf[0] : 0.125, cf ? cf[1] : 0.55, 0); rig.torso.localToWorld(_hp);                           // high on the chest, just clear of the leathers: over the tank, not behind it
    v.susG.worldToLocal(_hp); _hp.z *= cf && cf[3] != null ? cf[3] : 0.6; v.susG.localToWorld(_hp);      // most of the way out with the body - far enough to feel it, not so far that the bike leaves the frame (fit.chest[3]: a model's own share)
    _e.set(0, -G.povYaw, G.povSlope + G.povPitch - (cf ? cf[2] : 0.3), 'YZX'); _q.setFromEuler(_e);
    _q2.setFromAxisAngle(V3Y, -Math.PI / 2 - G.povLook); _q.multiply(_q2);
    _q2.setFromAxisAngle(V3Z, -G.povRoll); _q.multiply(_q2);
    drawDash(v, p, dt);
    camera.position.copy(_hp); camera.quaternion.copy(_q); windCam(p, dt);
    const fov = 80 + clamp(p.speed / 68, 0, 1) * 6; if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = damp(camera.fov, fov, 2, dt); camera.updateProjectionMatrix(); }
    G.camLook.set(p.x, p.y || 0, p.z); G.camPos.copy(camera.position); post.tilt = 0;
  }
  /* tail cam: a camera held up behind the bike, as if on a telescopic pole clamped to the tail (no pole is drawn) - the chase camera's
     view from much closer, the whole rear tyre in shot. Its horizon is held nearly level: it tilts an eighth as far as the bike (the helmet
     cam: under a third), so you never feel you have to tip your head. It is not fixed to the bike: it takes only a share of each of its movements, eased - the heading, most of
     the lean (so it still goes over with the bike, and the bike stays near the middle of the picture) and a little of a wheelie or a
     stoppie (so it does not swing down to the road behind a wheelie) - and none of the kerb rattle; nothing is shaken. Steering flicks
     on the keyboard or the mouse stay calm. The mouse wheel moves it closer or further away. */
  const POLE = { foot: [-0.79, 0.93], at: [-3.1, 1.72], aim: [6, 0.2],      // bike frame, model units: the tail; where the camera sits (scaled from the tail by the wheel); the point on the centre line it looks at (sets how far it looks down)
    yawK: 5, lean: 0.6, leanK: 3, pitch: 0.15, pitchK: 4, roll: 0.12 };      // [1/s] how fast it comes round to the heading; the share of the lean it goes over with and how fast; the share of a wheelie / stoppie and how fast; how far the picture tilts with the bike (a share of its lean)
  const _pf = new THREE.Vector3();
  function poleCamera(p, dt) {
    const v = viewedVis(); v.root.updateMatrixWorld(true);
    if (!G.poleOn || !G.camInit) { G.poleYaw = p.yaw; G.poleRoll = p.lean * POLE.roll; G.polePitch = 0; G.poleSlope = Math.atan(p.slope || 0); G.poleLean = p.lean * POLE.lean; G.poleTip = (p.pitch || 0) * POLE.pitch; G.poleOn = true; G.poleCut = true; }      // just switched to it, a fresh start, another rider: in place at once
    const yT = p.yaw - (p.slipAngle || 0) * 0.4;                       // between where the bike points and where it is going - a slide swings the bike, not the view
    if (Math.abs(AX.wrapAngle(yT - G.poleYaw)) > 1.2) G.poleYaw = yT;      // respawned or spun: no long swing round
    G.poleYaw += AX.wrapAngle(yT - G.poleYaw) * (1 - Math.exp(-POLE.yawK * dt));
    G.poleRoll = damp(G.poleRoll, p.lean * POLE.roll, 4, dt);
    G.polePitch = damp(G.polePitch, Math.max(-0.2, p.pitch) * 0.3, 3, dt);
    G.poleSlope = damp(G.poleSlope, Math.atan(p.slope || 0), 2, dt);
    G.poleLean = damp(G.poleLean, p.lean * POLE.lean, POLE.leanK, dt);
    G.poleTip = damp(G.poleTip, (p.pitch || 0) * POLE.pitch, POLE.pitchK, dt);
    G.camInit = true;
    const z = clamp(G.zoom || 1, 0.6, 1.7), cx = POLE.foot[0] + (POLE.at[0] - POLE.foot[0]) * z, cy = POLE.foot[1] + (POLE.at[1] - POLE.foot[1]) * z;
    const down = Math.atan2(cy - POLE.aim[1], POLE.aim[0] - cx);
    // the camera's place in the bike's frame, turned by its shares of the pitch (about the axle that stays down, as the model is) and of the
    // lean (about the line along the road), then set behind the bike along its eased heading and slope
    const tp = G.poleTip, ax = tp >= 0 ? -v.hx : v.hx, ay = tp >= 0 ? v.Rr : v.Rf, ct = Math.cos(tp), st = Math.sin(tp);
    const px = ax + (cx - ax) * ct - (cy - ay) * st, py = ay + (cx - ax) * st + (cy - ay) * ct;
    _pf.set(px, py * Math.cos(G.poleLean), py * Math.sin(G.poleLean)).multiplyScalar(v.scale || 1);
    _e.set(0, -G.poleYaw, G.poleSlope, 'YZX'); _q.setFromEuler(_e); _pf.applyQuaternion(_q).add(v.root.position);
    const ground = G.world.heightAt ? G.world.heightAt(_pf.x, _pf.z) : -1e9; if (_pf.y < ground + 0.5) _pf.y = ground + 0.5;      // (over at full lean it comes down towards the road on the inside)
    _e.set(0, -G.poleYaw, G.poleSlope + G.polePitch - down, 'YZX'); _q.setFromEuler(_e);
    _q2.setFromAxisAngle(V3Y, -Math.PI / 2); _q.multiply(_q2);
    _q2.setFromAxisAngle(V3Z, -G.poleRoll); _q.multiply(_q2);
    camera.position.copy(_pf); camera.quaternion.copy(_q); camera.up.set(0, 1, 0); windCam(p, dt);
    const fov = 66 + clamp(p.speed / 68, 0, 1) * 8; if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = G.poleCut ? fov : damp(camera.fov, fov, 2, dt); camera.updateProjectionMatrix(); }      // (a cut to this camera: its own lens at once, not eased over from the last one)
    G.poleCut = false; G.camLook.set(p.x, p.y || 0, p.z); G.camPos.copy(camera.position); post.tilt = 0; post.focusY = 0.5;
  }
  /* the helmet cam in a wheelie (povCamera): the eye may climb no more than up [model units] over where it is with the bike level, from a few
     degrees of wheelie on (hold: pitch [rad], 3 .. 17 deg); going down it is not held - past the tipping point, as the bike goes over, the eye
     goes back and down with it (Benedikt 2026-12-05: "wandert diese immer noch hoch anstatt zurück"). Past look [rad] of pitch the view looks
     up no further. Looking past the tank is the player's own: the body keys / right stick lean him out (povMove) */
  const POV_WHEELIE = { hold: [0.05, 0.3], up: 0.08, look: 0.35 };
  const _hpU = new THREE.Vector3(), _mU = new THREE.Matrix4();
  function povCamera(p, dt) {
    const v = viewedVis(), rig = v.rider; v.root.updateMatrixWorld(true);
    // arcade cockpit cam: the eye is a fixed point over the bike's centre line, not the rider's head - hanging off,
    // tucking, head shake and slides don't move it, so the bike stays near the bottom centre of the screen. The horizon
    // tilts a bit over half as far as the bike; heading, pitch and roll are all eased so nothing snaps.
    const nk = rig.naked, pf = rig.fit && rig.fit.pov;      // pf: the model asks for its own eye point (further back, so the bars are in shot)
    if (!G.povB || G.povReset) {
      const hp = rig.helmet.position; G.povB = pf ? { x: pf[0], y: pf[1] } : { x: Math.min(hp.x - 0.1, nk ? 0.0 : 0.1), y: hp.y + (nk ? -0.05 : 0.03) };
      G.povYaw = p.yaw; G.povRoll = 0; G.povPitch = 0; G.povTip = 0; G.povSlope = Math.atan(p.slope || 0); G.povLook = 0; G.povReset = false;
    }
    const py = p.y || 0;
    // heading: between where the bike points and where it is going, eased - a slide swings the bike, not the view
    const yT = p.yaw - (p.slipAngle || 0) * 0.4;
    if (Math.abs(AX.wrapAngle(yT - G.povYaw)) > 1.2) G.povYaw = yT;     // respawned or spun: no long swing round
    G.povYaw += AX.wrapAngle(yT - G.povYaw) * (1 - Math.exp(-8 * dt));
    G.povRoll = damp(G.povRoll, p.lean * 0.3, 4, dt);            // the rider holds his head nearly level: the horizon tilts less than a third as far as the bike
    // a wheelie: the rider's head stays about where it was. The eye still rides with the bike (so it never ends up inside it), but it does not
    // climb with it (POV_WHEELIE: a few cm at most); past the tipping point it goes back and down as the bike goes over. The view looks up only a
    // few degrees, whatever the pitch. To see past the tank he leans out himself (body keys, povMove)
    G.povTip = damp(G.povTip || 0, Math.max(0, p.pitch), 3, dt);
    G.povPitch = damp(G.povPitch, Math.max(-0.2, Math.min(p.pitch, POV_WHEELIE.look)) * 0.3, 3, dt);
    const PW = POV_WHEELIE, wHold = smoothstep(PW.hold[0], PW.hold[1], G.povTip);
    G.povSlope = damp(G.povSlope, Math.atan(p.slope || 0), 2, dt);
    G.povLook = damp(G.povLook, clamp(p.lean * 0.15, -0.2, 0.2), 1.5, dt);
    _hp.set(G.povB.x, G.povB.y, 0);                                    // the eye rides on the bike's centre line ...
    const pm = v.povMove;                            // ... unless the model lets it go with the rider: sideways as he hangs off, down and forward as he tucks in, up as he sits up
    if (pm) {
      const h = rig.hang || 0, tk = rig.tuck || 0, si = rig.sit || 0, o = G.povOff || (G.povOff = new THREE.Vector3());
      o.x = damp(o.x, tk * pm[2] - si * 0.03, 6, dt); o.y = damp(o.y, -tk * pm[1] + si * 0.03 - Math.abs(h) * 0.025, 6, dt); o.z = damp(o.z, h * pm[0], 6, dt); _hp.add(o);
    }
    if (wHold > 0) {
      // where the eye would be with the bike level (its frames without the pitch: about the rear axle, the body's offset cancels it)
      const sc = v.scale || 1; _mU.copy(v.root.matrixWorld).multiply(v.leanG.matrix).multiply(v.susG.matrix); _hpU.copy(_hp).applyMatrix4(_mU);
      v.susG.localToWorld(_hp); const dy = _hp.y - _hpU.y; _hp.y = _hpU.y + lerp(dy, Math.min(dy, PW.up * sc), wHold);
    } else v.susG.localToWorld(_hp);
    _e.set(0, -G.povYaw, G.povSlope + G.povPitch - (pf ? pf[2] : nk ? 0.31 : 0.18), 'YZX'); _q.setFromEuler(_e);
    _q2.setFromAxisAngle(V3Y, -Math.PI / 2 - G.povLook); _q.multiply(_q2);
    _q2.setFromAxisAngle(V3Z, -G.povRoll); _q.multiply(_q2);
    if (p.surf === AX.SURF.KERB) _hp.y += Math.sin(G.time * 53) * 0.001;      // just a whisper of the kerbs
    drawDash(v, p, dt);
    camera.position.copy(_hp); camera.quaternion.copy(_q); windCam(p, dt);
    const fov = 74 + clamp(p.speed / 68, 0, 1) * 6; if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = damp(camera.fov, fov, 2, dt); camera.updateProjectionMatrix(); }
    G.camLook.set(p.x, py, p.z); G.camPos.copy(camera.position); post.tilt = 0;
  }
  const V3Y = new THREE.Vector3(0, 1, 0), V3Z = new THREE.Vector3(0, 0, 1), _hd = new THREE.Vector3();
  /* the proximity radar: when another rider is close beside or behind you, a small plan view pops up under the bike with
     where he is (as in sim racers' 'car left / car right'); it fades once nobody is within reach */
  const RADAR_R = 10;      // [m] who counts as close
  function nearRiders(p) {
    const out = [];
    for (let i = 1; i < G.bikes.length; i++) { const b = G.bikes[i]; if (!b.finished || G.state !== 'finished') out.push(b); }
    for (const id in (G.remote || {})) { const r = G.remote[id]; if (r.vis.root.visible) out.push(r.b); }
    return out.filter((b) => b !== p && Math.hypot(b.x - p.x, b.z - p.z) < RADAR_R + 4);
  }
  function updateRadar(dt) {
    const cv = $('radar'); if (!cv) return; const p = G.player;
    const on = p && !p.crashed && !G.watch && !G.spectate && (G.state === 'race' || G.state === 'finished') && S.cam !== 'tv';
    const list = on ? nearRiders(p) : [];
    const fx = p ? Math.cos(p.yaw) : 1, fz = p ? Math.sin(p.yaw) : 0;
    // only worth showing for someone you cannot see well: beside or behind (not far ahead in plain view)
    const rel = list.map((b) => { const dx = b.x - p.x, dz = b.z - p.z; return { f: dx * fx + dz * fz, l: dx * -fz + dz * fx, yaw: b.yaw - p.yaw }; })
      .filter((q) => q.f < 6 && Math.hypot(q.f, q.l) < RADAR_R);
    G.radarA = damp(G.radarA || 0, rel.length ? 1 : 0, rel.length ? 10 : 3, dt);
    cv.style.opacity = G.radarA.toFixed(2); if (G.radarA < 0.02) return;
    const c = cv.getContext('2d'), W = cv.width, Hh = cv.height, k = (W / 2 - 6) / RADAR_R, cx = W / 2, cy = Hh / 2;
    c.clearRect(0, 0, W, Hh);
    c.strokeStyle = 'rgba(243,239,230,0.25)'; c.lineWidth = 1; c.beginPath(); c.arc(cx, cy, W / 2 - 2, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(cx, 6); c.lineTo(cx, Hh - 6); c.moveTo(6, cy); c.lineTo(W - 6, cy); c.strokeStyle = 'rgba(243,239,230,0.1)'; c.stroke();
    const bike = (x, y, yaw, col) => { c.save(); c.translate(x, y); c.rotate(yaw); c.fillStyle = col; c.beginPath(); const hw = 0.42 * k, hl = 1.05 * k; c.roundRect ? c.roundRect(-hw, -hl, 2 * hw, 2 * hl, hw) : c.rect(-hw, -hl, 2 * hw, 2 * hl); c.fill(); c.restore(); };
    for (const q of rel) {
      const d = Math.hypot(q.f, q.l), warn = Math.abs(q.l) < 1.6 && q.f > -4 ? 1 : smoothstep(9, 3, d);      // red when beside you or right behind
      const col = 'rgba(' + Math.round(lerp(243, 232, warn)) + ',' + Math.round(lerp(196, 72, warn)) + ',' + Math.round(lerp(120, 60, warn)) + ',0.95)';
      bike(cx + q.l * k, cy - q.f * k, q.yaw, col);
    }
    bike(cx, cy, 0, 'rgba(243,239,230,0.95)');
  }
  function updateCamera(dt) {
    if (!G.player) return; watchKeep(); const p = viewed();
    const sf = clamp(p.speed / 68, 0, 1), fx = Math.cos(p.yaw), fz = Math.sin(p.yaw);
    const mode = S.cam; let fov = 27; const py = p.y || 0, t = G.track;      // (the menu has a camera of its own: garageFrame)
    // Q (pad X) held: a look back over the shoulder - from just ahead of the bike, back down the road, in any of the riding cameras
    const back = (keys.KeyQ || G.padBack) && mode !== 'tv' && !p.crashed && (G.state === 'race' || G.state === 'countdown' || G.state === 'finished');
    if (back) {
      setPov(false); G.poleOn = false;
      _pos.set(p.x + fx * 3.4, py + 2.5, p.z + fz * 3.4); _look.set(p.x - fx * 16, py + 0.6, p.z - fz * 16);      // high enough to see past your own helmet
      G.camPos.copy(_pos); G.camLook.copy(_look); G.camBack = true;
      camera.position.copy(_pos); camera.up.set(0, 1, 0); camera.lookAt(_look);
      if (Math.abs(camera.fov - 62) > 0.05) { camera.fov = 62; camera.updateProjectionMatrix(); }
      post.tilt = 0; post.focusY = 0.5; return;
    }
    if (G.camBack) { G.camBack = false; G.camInit = false; }      // back to the road ahead at once, not swung round
    if (mode !== 'pole' || p.crashed) G.poleOn = false;
    setPov((mode === 'pov' || mode === 'chest') && !p.crashed ? mode : false);
    if (mode === 'pov' && !p.crashed) {
      return povCamera(p, dt);
    } else if (mode === 'chest' && !p.crashed) {
      return chestCamera(p, dt);
    } else if (mode === 'pole' && !p.crashed) {
      return poleCamera(p, dt);
    } else if (mode === 'chase' || mode === 'pole' || mode === 'pov' || mode === 'chest') {
      G.camYaw += AX.wrapAngle(Math.atan2(p.vz, p.vx) * (p.speed > 4 ? 1 : 0) + (p.speed > 4 ? 0 : p.yaw) - G.camYaw) * (1 - Math.exp(-4.2 * dt));
      const cx = Math.cos(G.camYaw), cz = Math.sin(G.camYaw), d = (6.2 + sf * 1.4) * G.zoom;
      const ia = t.wr(p.idx + Math.round((9 + p.speed * 0.5) / t.ds)), ya = t.heightAt(ia, 0);
      _pos.set(p.x - cx * d, py + (2.15 + sf * 0.35) * G.zoom, p.z - cz * d);
      const ground = G.world.heightAt ? G.world.heightAt(_pos.x, _pos.z) : 0; if (_pos.y < ground + 1.4) _pos.y = ground + 1.4;
      _look.set(p.x + cx * 9, lerp(py, ya, 0.5) + 1.05, p.z + cz * 9); fov = 60 + sf * 12;
    } else {
      const lead = Math.min(0.42 + sf * 0.2, 14 / Math.max(1, p.speed)); const tx = p.x + p.vx * lead, tz = p.z + p.vz * lead;
      const h = lerp(54, 74, smoothstep(0, 1, sf)) * G.zoom;
      if (mode === 'follow') {
        G.camYaw += AX.wrapAngle((p.speed > 3 ? Math.atan2(p.vz, p.vx) : p.yaw) - G.camYaw) * (1 - Math.exp(-2.6 * dt));
        const cx = Math.cos(G.camYaw), cz = Math.sin(G.camYaw); _look.set(tx + cx * h * 0.16, py, tz + cz * h * 0.16); _pos.set(_look.x - cx * h * 0.6, py + h, _look.z - cz * h * 0.6);
      } else { _look.set(tx, py, tz - h * 0.03); _pos.set(_look.x, py + h, _look.z + h * 0.62); G.camYaw = p.yaw; }
    }
    const k = G.camInit ? 1 - Math.exp(-(mode === 'chase' || mode === 'pole' || mode === 'pov' || mode === 'chest' ? 14 : 6.5) * dt) : 1; G.camInit = true;
    G.camLook.lerp(_look, k); G.camPos.lerp(_pos, k);
    camera.position.copy(G.camPos);
    if (G.shake > 0.01) { camera.position.x += (Math.random() - 0.5) * G.shake * 0.9; camera.position.y += (Math.random() - 0.5) * G.shake * 0.5; camera.position.z += (Math.random() - 0.5) * G.shake * 0.9; G.shake *= Math.exp(-7 * dt); }
    camera.up.set(0, 1, 0); camera.lookAt(G.camLook); if (mode === 'chase' || mode === 'pole') windCam(p, dt);
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = damp(camera.fov, fov, 6, dt); camera.updateProjectionMatrix(); }
    post.tilt = mode === 'chase' || mode === 'pole' ? 0 : mode === 'pov' || mode === 'chest' ? 0 : 1; post.focusY = 0.5;
  }

  /* ------------------------------------------------------------------ HUD */
  /* electronics on the bike: one press steps a setting on (and round), the dash and the HUD show it, the recording notes it. With a value
     (the pause's aids panel, which shows it itself): that value, quietly. Either way the tape gets it at the step the run stands on - in
     the pause the one it goes on with - and the bike keeps the run's level (a level chosen in the pause waits for the next start) */
  function setElec(k, v) {
    S[k] = v != null ? v : S[k] >= AX.ELEC_MAX[k] ? (k === 'eb' ? 1 : 0) : S[k] + 1; save();
    const p = G.player; if (!p) return; p.assist = AX.makeAssist(G.runLevel || S.assist, elecOf());
    if (G.tape) G.tape.ev.push({ n: G.tape.n, t: Math.round(G.tape.n * H * 1000) / 1000, type: 'elec', elec: elecOf() });
    if (v != null) return;
    if (G.pauseScr === 'aids') pauseAids();      // (a key 1-4 with the pause's aids open: the panel shows the new value)
    const nm = { tc: 'TC', abs: 'ABS', wc: 'WHEELIE', eb: S.lang === 'de' ? 'MOTORBREMSE' : 'ENGINE BRAKE' }[k];
    toast(nm + ' ' + elecTxt(k, S[k])); G.elecFlash = { k, t: 1.2 }; sound.click();
  }
  const absAbbr = (v) => (S.lang === 'de' ? (v === 1 ? 'V' : 'K') : (v === 1 ? 'F' : 'C'));      // front only / cornering
  const elecTxt = (k, v) => k === 'abs' ? (v === 0 ? T.eOff : v === 1 ? (S.lang === 'de' ? 'VORNE' : 'FRONT') : (S.lang === 'de' ? 'KURVE' : 'CORNER')) : k === 'eb' ? String(v) : v === 0 ? T.eOff : String(v);
  function updateElecHud(p, dt) {
    const box = $('hElec'); if (!box || !p.assist || !p.assist.elec) return; const e = p.assist.elec, fl = G.elecFlash;
    if (fl) { fl.t -= dt; if (fl.t <= 0) G.elecFlash = null; }
    const act = { tc: p.tcAct || 0, abs: p.absAct > 0.3 && p.absPulse ? 1 : 0, wc: p.wcAct || 0, eb: 0 };      // (ABS: flickers with its pulses)
    for (const el of box.children) {
      const k = el.dataset.k, v = e[k], txt = (k === 'abs' ? 'ABS ' : k === 'eb' ? 'EB ' : k.toUpperCase() + ' ') + (k === 'abs' ? (v === 0 ? '–' : absAbbr(v)) : v === 0 ? '–' : v);
      if (el.textContent !== txt) el.textContent = txt;
      el.classList.toggle('off', v === 0); el.classList.toggle('act', act[k] > 0.3 && !p.crashed); el.classList.toggle('flash', !!(fl && fl.k === k));
    }
  }
  const hud = { pos: $('hPos'), posOf: $('hPosOf'), posBox: $('hPosBox'), rem: $('hRem'), time: $('hTime'), delta: $('hDelta'), best: $('hBest'), gear: $('hGear'), speed: $('hSpeed'), rev: $('hRev'), thr: $('hThr'), brk: $('hBrk'), tower: $('tower'), body: $('hBodyDot'), bodyBox: $('hBody'), tyreC: $('hTyreC'), tyreCF: $('hTyreCF') };
  let toastTimer = 0;
  function toast(text, cls, ms) { const e = $('toast'); e.textContent = text; e.className = 'show ' + (cls || ''); clearTimeout(toastTimer); toastTimer = setTimeout(() => { e.className = ''; }, ms || 2300); }
  function banner(text, cls, sec) { const e = $('banner'); e.textContent = text; e.className = cls || ''; G.bannerT = sec || 1.4; }
  function setLights(n) { const l = $('lights'); l.classList.remove('hidden'); l.classList.toggle('go', n < 0); const el = l.children; for (let k = 0; k < 5; k++) el[k].classList.toggle('on', k < n); }
  // split times: the climb is cut into four sectors; at each line the time so far and the gap to the best run show up
  function updateSplits(p, started) {
    const t = G.track; if (!t.open || S.mode === 'race' || G.net || !started || p.finished || G.s0 == null) return;
    const f = (p.sPrev - G.s0) / Math.max(1, t.finishS - G.s0), sec = Math.floor(f * 4);
    if (sec > (G.secDone || 0) && sec < 4) {
      G.secDone = sec; let d = '';
      if (G.best && G.best.sp) { const ref = G.best.sp[Math.floor(p.trackPos / 10)]; if (ref != null) { const x = p.lapTime - ref; d = '<div class="d ' + (x >= 0 ? 'up' : 'down') + '">' + (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(2) + '</div>'; } }
      const el = $('split'); el.innerHTML = '<div class="k">' + T.sector + ' ' + sec + '</div><div class="t">' + AX.formatTime(p.lapTime) + '</div>' + d; el.classList.add('show');
      clearTimeout(G.splitTimer); G.splitTimer = setTimeout(() => el.classList.remove('show'), 3200);
    }
  }
  /* the tyre gauge (physics.js tyreG): up to the line the tyre works up to letting go, past it the way to the ground. It follows a rise
     at once (a warning must not lag) and falls back over a moment, so it does not flicker */
  function tyreShown(p, dt) { G.tyreShow = clamp(AX.approach(G.tyreShow || 0, p.crashed ? 0 : clamp(p.tyreG || 0, 0, 2), 12, 2.5, Math.max(0, dt)), 0, 2); return G.tyreShow; }
  function updateTyreGauge(p, dt) {
    const g = tyreShown(p, dt), h = (g * 50).toFixed(1) + '%', cls = g >= 1 ? 'over' : g > 0.75 ? 'warn' : '';
    if (h !== G.tyreH) { G.tyreH = h; hud.tyreCF.style.setProperty('--h', h); }
    const k = cls + (G.watch ? '|w' : '') + S.tyrePos; if (k !== G.tyreCls) { G.tyreCls = k; hud.tyreC.className = 'tyre-c' + (S.tyrePos === 'top' ? ' top' : '') + (G.watch ? '' : ' on') + (cls ? ' ' + cls : ''); }      // (top: the settings' TYRE GAUGE)      // (looking at someone else: his tyres are not on the wire)      // bottom centre in every camera (the cockpit ones have it on the dash as well)
  }
  function updateHUD(dt) {
    const p = G.player; if (!p) return; const race = S.mode === 'race';
    { const sb = $('steerBar').firstChild; const s = clamp(p.steer || 0, -1, 1); if (Math.abs(s - (G.sbS || 0)) > 0.004) { G.sbS = s; sb.style.transform = 'translateX(' + (s * 104).toFixed(1) + 'px)'; } }
    const vw = viewed();      // speed, gear and revs: of the rider looked at
    hud.speed.textContent = Math.round((vw.speed || 0) * 3.6); hud.gear.textContent = vw.crashed ? '–' : (vw.gear | 0) + 1;
    const rn = clamp((vw.rpm || 0) / vw.spec.redline, 0, 1); hud.rev.style.width = (rn * 100).toFixed(1) + '%'; hud.rev.classList.toggle('lim', rn > 0.955);
    hud.body.style.transform = 'translate(' + (p.hang * 14).toFixed(1) + 'px,' + (-p.fb * 14).toFixed(1) + 'px)'; hud.bodyBox.classList.toggle('good', p.hangIn > 0.4); hud.thr.style.setProperty('--v', (p.throttle * 100).toFixed(0) + '%'); hud.brk.style.setProperty('--v', (p.brake * 100).toFixed(0) + '%');
    const started = (p.lap >= 0 || G.track.open) && G.state !== 'countdown';
    // looking at a rider online: his race time (rt, in every state he sends), not your own (a spectator's would stand at 0)
    hud.time.textContent = AX.formatTime(G.watch ? Math.max(0, vw.rt || 0) : started ? p.lapTime : 0);
    hud.best.textContent = (race ? p.bestLap : (G.best && G.best.t)) ? AX.formatTime(race ? p.bestLap : G.best.t) : '–';
    updateSplits(p, started);
    updateElecHud(p, dt);
    updateTyreGauge(p, dt);
    // live delta against the stored best lap
    let dl = '';
    if (!race && !G.net && started && G.best && G.best.sp && !p.finished) { const k = Math.floor(p.trackPos / 10), ref = G.best.sp[k]; if (ref != null && p.lapTime > 1) { const d = p.lapTime - ref; dl = (d >= 0 ? '+' : '−') + Math.abs(d).toFixed(2); hud.delta.className = 'delta ' + (d >= 0 ? 'up' : 'down'); } }
    hud.delta.textContent = dl;
    if (G.net && netEndIn() !== G.endInShown) G.towerT = 0;      // (ENDE IN: each new second at once)
    G.towerT -= dt;
    if (G.towerT <= 0) {
      G.towerT = 0.25; const ord = standings();
      const t = G.track;
      const wq = G.watch ? vw : p;      // (the distance or the lap: of the rider looked at)
      if (t.open) { const rem = Math.max(0, t.finishS - (wq.sPrev || 0)); hud.rem.innerHTML = T.toSummit + '<b>' + (rem >= 1000 ? (rem / 1000).toFixed(2) + ' km' : Math.round(rem) + ' m') + '</b>'; }
      else { const lp = G.watch ? Math.floor((vw.prog || 0) / t.length) : p.lap, nl = G.net ? G.net.laps : S.laps; hud.rem.innerHTML = T.lap + '<b>' + clamp(lp + 1, 1, nl) + ' / ' + nl + '</b>'; }
      const ei = G.endInShown = netEndIn(); if (ei != null) hud.rem.innerHTML += T.endIn + '<b>' + ei + ' s</b>';      // (a lobby race: from the first finisher on, the seconds until it ends)
      hud.posBox.classList.toggle('hidden', !race);
      if (race) {
        const me = ord.indexOf(0); hud.pos.textContent = me + 1; hud.posOf.textContent = '/' + G.bikes.length;
        const lead = G.bikes[ord[0]]; let html = '';
        for (let r = 0; r < ord.length; r++) {
          const b = G.bikes[ord[r]]; let gap = '';
          if (r > 0) { const dp = lead.prog - b.prog; gap = b.finished && lead.finished && (b.finishLap | 0) < (lead.finishLap | 0) ? '+' + ((lead.finishLap | 0) - (b.finishLap | 0)) + ' L' : b.finished && lead.finished ? '+' + (b.finishTime - lead.finishTime).toFixed(1) : dp > G.track.length ? '+' + Math.floor(dp / G.track.length) + ' L' : '+' + (dp / Math.max(18, b.speed, lead.speed * 0.7)).toFixed(1); }
          html += '<div class="r' + (ord[r] === 0 ? ' me' : '') + (b.crashed ? ' out' : '') + '"><span class="p">' + (r + 1) + '</span><span class="c" style="background:' + colOf(b) + '"></span><span class="n">' + b.rider.name + '</span><span class="g">' + gap + '</span></div>';
        }
        hud.tower.innerHTML = html;
      } else hud.tower.innerHTML = '';
    }
    if (G.bannerT > 0) { G.bannerT -= dt; if (G.bannerT <= 0) $('banner').classList.add('hidden'); }
    if (G.hintT > 0) { G.hintT -= dt; if (G.hintT <= 0) $('hint').style.opacity = 0; }
    drawMinimap();
  }

  /* ------------------------------------------------------------------ minimap */
  let mapBase = null, mapT = null;
  function trackPath(ctx, t, size, pad, lw, color) {
    const b = t.bounds, sc = Math.min((size - pad * 2) / (b.maxX - b.minX), (size - pad * 2) / (b.maxZ - b.minZ));
    const ox = (size - (b.maxX - b.minX) * sc) / 2 - b.minX * sc, oz = (size - (b.maxZ - b.minZ) * sc) / 2 - b.minZ * sc;
    ctx.beginPath(); for (let i = 0; i < t.n; i += 3) { const x = t.px[i] * sc + ox, y = t.pz[i] * sc + oz; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } if (!t.open) ctx.closePath();
    ctx.lineJoin = 'round'; ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.stroke(); return { sc, ox, oz };
  }
  function buildMinimap() {
    mapBase = document.createElement('canvas'); mapBase.width = mapBase.height = 220; const c = mapBase.getContext('2d');
    trackPath(c, G.track, 220, 22, 8, 'rgba(0,0,0,0.28)'); mapT = trackPath(c, G.track, 220, 22, 2.5, 'rgba(243,239,230,0.9)'); routeMarks(c, G.track, mapT, 1);
  }
  // the start line (an open road: its start green, its finish amber) across the route drawn by trackPath (m: its scale and offset), k times the minimap's size
  function routeMarks(c, t, m, k) {
    for (const [i, col] of t.open ? [[t.startIdx, '#8fd6a2'], [t.finishIdx, '#e9a23b']] : [[0, '#e9a23b']]) { c.fillStyle = col; c.save(); c.translate(t.px[i] * m.sc + m.ox, t.pz[i] * m.sc + m.oz); c.rotate(t.yaw[i]); c.fillRect(-1.5 * k, -7 * k, 3 * k, 14 * k); c.restore(); }
  }
  // the others on the minimap: one colour each, clearly apart from each other and from you (amber), and readable on the dark map and
  // the white road - not the riders' own colours, two of which look like yours and two of which vanish (white, near black)
  const MAP_COL = ['#3b8bff', '#2fd06f', '#ff4d4d', '#b86bff', '#18d0e0', '#ff6fb5', '#a6e22e', '#ff2bd6', '#8f9bff', '#0fb39a'];      // (no orange or yellow: those read as you)
  const colOf = (b) => b.mapCol || b.rider.c1;      // the same colour on the map, in the standings and on the results
  function drawMinimap() {
    const cv = $('minimap'), c = cv.getContext('2d'); c.clearRect(0, 0, 220, 220); c.drawImage(mapBase, 0, 0);
    const dot = (b, r, col) => { const x = b.x * mapT.sc + mapT.ox, y = b.z * mapT.sc + mapT.oz; c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = col; c.fill(); c.lineWidth = 1.5; c.strokeStyle = 'rgba(0,0,0,0.55)'; c.stroke(); };
    // riders online (G.remote, not in G.bikes) where drawRemotes has put them, then the AI riders; each in the colour it was given
    for (const id in (G.remote || {})) { const r = G.remote[id]; if ((r.buf.length || r.replay) && r.vis.root.visible) dot(r.b, 3.8, colOf(r.b)); }      // (live, or in the replay)
    for (let i = G.bikes.length - 1; i >= 1; i--) dot(G.bikes[i], 3.8, colOf(G.bikes[i]));
    if (G.bikes[0] && !G.spectate) dot(G.bikes[0], G.watch ? 3.8 : 5.5, colOf(G.bikes[0]));      // you, on top (a spectator has no ride of his own)
    const wr = G.watch && G.remote && G.remote[G.watch];
    if (wr) { dot(wr.b, 5.5, colOf(wr.b)); const x = wr.b.x * mapT.sc + mapT.ox, y = wr.b.z * mapT.sc + mapT.oz; c.beginPath(); c.arc(x, y, 7.5, 0, 7); c.lineWidth = 1.5; c.strokeStyle = 'rgba(243,239,230,0.95)'; c.stroke(); }      // the one you look at
  }


  /* ------------------------------------------------------------------ state changes */
  function show(id, on) { $(id).classList.toggle('hidden', !on); }
  /* the loading screen. need: the files still to come (paths as in AX.FILE_SIZES, js/sizes.js): their bytes in, as a percent of
     their sizes (or in MB when a size is not known), on the text and the bar; once all are in (or none was needed) the build */
  const LOAD = { need: null, got: {} };
  // a track's short text (js/stories.js) in the chosen language: 'line' for the card, 'story' for the loading screen; '' for a track without
  const trackStory = (id, k) => { const e = AX.TRACK_STORY && AX.TRACK_STORY[id], t = e && e[k]; return (t && (t[S.lang] || t.de)) || ''; };
  function loading(on, then, need) {
    LOAD.need = on && need ? need.slice() : null; LOAD.got = {};
    if (on) {
      $('loadText').textContent = !LOAD.need ? T.loading : LOAD.need.length ? T.fetching : T.building; $('loadFill').style.width = LOAD.need && !LOAD.need.length ? '100%' : '0';
      $('loadBar').classList.toggle('building', !!LOAD.need && !LOAD.need.length);      // (the build: a stripe that keeps moving, style.css)
      show('loadBar', !!LOAD.need); $('loadCredits').textContent = AX.TRACKS[S.track] && AX.TRACKS[S.track].real ? T.credits : '';
      $('loadStory').textContent = trackStory(S.track, 'story');      // (a track's world is being built: its few sentences; the boot's screen has none)
    }
    show('loading', on); if (then) requestAnimationFrame(() => setTimeout(then, 30));
  }
  // what a download reports to the loading screen: the bytes of that file in so far
  const loadBytes = (path) => (n) => {
    if (!LOAD.need || !LOAD.need.includes(path)) return;
    LOAD.got[path] = n; let got = 0, all = 0, known = true;
    for (const p of LOAD.need) { got += LOAD.got[p] || 0; const z = AX.FILE_SIZES && AX.FILE_SIZES[p]; if (z) all += z; else known = false; }
    const f = known ? Math.min(0.99, got / all) : 0;      // (99 at most: the sizes may be older than the files)
    const txt = T.fetching + ' ' + (known ? Math.floor(f * 100) + ' %' : (got / 1e6).toFixed(1).replace('.', S.lang === 'de' ? ',' : '.') + ' MB');
    if ($('loadText').textContent !== txt) { $('loadText').textContent = txt; $('loadFill').style.width = (f * 100).toFixed(1) + '%'; }
  };
  // the files are in: the build, once the loading screen says so
  function loadBuild(then) {
    if (!LOAD.need || !LOAD.need.length) { then(); return; }
    LOAD.need = []; $('loadText').textContent = T.building; $('loadFill').style.width = '100%'; $('loadBar').classList.add('building'); requestAnimationFrame(() => setTimeout(then, 30));
  }
  /* ---- the warm-up behind the loading screen (Task 11, js/warm.js). A world just built (or the garage at boot) is compiled and drawn
     at once from a few places - the start in each riding camera, then six points along the course - so its programs, textures and
     buffers are in before anyone sees it; then normal frames run behind the screen until their times are steady (AX.Warm.steady), at
     least minMs, at most 15 s from the build, and done() takes it down. The real camera is never moved: the extra pictures have a
     camera of their own. what: 'world' (G.world) or 'garage'; o.prep: a lobby race's number - its world warms while the menu stands
     behind the screen (lobbyPrep), its normal frames drawn from the start; o.until: performance.now() by which it goes anyway.
     A tool's own frames (G._manual, G._noRender) skip it. APEX._warm: { ms, frames, reason: 'stable' | 'cap', median, step } of the
     last (step: its longest frame, ms - the cap is looked at between frames, and one frame that compiles cannot be cut short) */
  let WARM = null;
  const warmCam = new THREE.PerspectiveCamera(60, 1, 0.1, 9000), _wl = new THREE.Vector3(); let warmRT = null;
  function warmUp(what, o, done) {
    if (WARM) warmStop();      // (one that is replaced goes without its done: never the boot's - no START before G._ready)
    if (G._manual || G._noRender) { G._warm = { ms: 0, frames: 0, reason: 'manual', median: 0, step: 0 }; done(); return; }
    const t0 = performance.now(), poses = warmPoses(what);
    warmText(); renderer.compile(what === 'garage' ? garage : G.world.scene, camera);
    WARM = { what, prep: o.prep || 0, pose: poses[0], shots: poses, n: 0, frames: 0, step: 0, top: t0, done, t0, until: o.until == null ? Infinity : o.until, meter: AX.Warm.meter(t0, o.minMs, AX.Warm.CAP_MS) };
    AX.Assets.hold(new Promise((r) => { WARM.free = r; }));      // (the bikes behind the menu start no new file meanwhile: one decoded mid-way is a hitch the meter waits out)
    warmTimer();
  }
  // a lobby race's start while its prep's warm-up still settles: it goes on, now for the race (lobbyPrep -> startNet -> beginSession)
  function warmTake(done, until) { WARM.prep = 0; WARM.handover = false; WARM.done = done; WARM.until = until; warmText(); warmTimer(); }
  function warmText() { $('loadText').textContent = T.warming; $('loadFill').style.width = '100%'; $('loadBar').classList.add('building'); show('loadBar', true); }
  // the cap as a timer too: a hidden tab draws no frames
  function warmTimer() { clearTimeout(WARM.timer); WARM.timer = setTimeout(() => warmEnd('cap'), Math.max(0, Math.min(WARM.t0 + AX.Warm.CAP_MS, WARM.until) - performance.now())); }
  // at the top of every frame while it runs: the next extra picture (one a frame: a slow machine compiles for seconds on one, and the
  // page - the lobby's messages, the cap - must not wait for them all), then the frame times
  function warmTick(now) {
    if (WARM.prep && !WARM.handover && (MS.prepRace !== WARM.prep || G.state !== 'menu')) { warmStop(); return; }      // (the prep is off: the host left, or you did)
    WARM.frames++; WARM.step = Math.max(WARM.step, now - WARM.top); WARM.top = now;
    if (now >= WARM.until || now - WARM.t0 >= AX.Warm.CAP_MS) { warmEnd('cap'); return; }
    if (WARM.shots.length) { if (!G._noRender) warmShot(WARM.what, WARM.shots.shift(), WARM.n++ > 0); else WARM.shots.length = 0; return; }
    const r = WARM.meter.frame(now); if (r) warmEnd(r);
  }
  function warmStop() { clearTimeout(WARM.timer); WARM.free(); WARM = null; }
  function warmEnd(r) {
    const w = WARM; if (!w) return;
    clearTimeout(w.timer); w.free(); WARM = null; G.fpsT = 0; G.fpsN = 0;      // (the frame-rate meter starts afresh)
    G._warm = Object.assign(typeof r === 'string' ? w.meter.end(performance.now(), r) : r, { frames: w.frames, step: Math.round(w.step) });
    w.done();
  }
  // where the extra pictures are taken from: { pos, look, fov }
  function warmPoses(what) {
    if (what === 'garage') {      // the orbit round the bike, a quarter turn apart
      const c = AX.Garage.center(), S0 = AX.Garage.START;
      return [0, 1, 2, 3].map((k) => { const q = AX.Garage.camPose({ yaw: S0.yaw + k * Math.PI / 2, pitch: S0.pitch }, c); return { pos: [q.pos.x, q.pos.y, q.pos.z], look: [c.x, c.y, c.z], fov: 30 }; });
    }
    const t = G.track, i0 = G.player ? G.player.idx : t.startIdx;
    const at = (i, back, up, ahead, lift, fov) => {
      const j = t.wr(Math.round(i)), x = t.px[j], y = t.py[j] || 0, z = t.pz[j], fx = Math.cos(t.yaw[j]), fz = Math.sin(t.yaw[j]);
      return { pos: [x - fx * back, y + up, z - fz * back], look: [x + fx * ahead, y + lift, z + fz * ahead], fov };
    };
    const j0 = t.wr(Math.round(i0)), x0 = t.px[j0], y0 = t.py[j0] || 0, z0 = t.pz[j0];
    // the start: chase, helmet, the look back, the TV camera high above; then six points along the course in a wide chase view
    const out = [at(i0, 6.2, 2.15, 9, 1.05, 60), at(i0, -0.2, 1.35, 40, 1.2, 75), at(i0, -3.4, 2.5, -16, 0.6, 62), { pos: [x0, y0 + 54, z0 + 33], look: [x0, y0, z0 - 1.6], fov: 27 }];
    const s0 = t.open ? t.startIdx : 0, span = t.open ? t.finishIdx - t.startIdx : t.n;
    for (let k = 0; k < 6; k++) out.push(at(s0 + span * (k + 0.5) / 6, 7, 3, 12, 1, 70));
    return out;
  }
  /* one extra picture from q; small: into a small target of its own, not through the passes - what is drawn, its programs (the same
     ones: an sRGB target as the passes' own, js/fx.js) and uploads are the point, not its pixels (a full-size one per pose took
     SwiftShader seconds each), and leaving the shadow map as it is. The first one is drawn in full, mirror, shadows, passes and all,
     so their programs are in too */
  function warmShot(what, q, small) {
    const c = warmCam; c.fov = q.fov; c.aspect = camera.aspect; c.near = camera.near; c.far = camera.far; c.updateProjectionMatrix();
    c.position.set(q.pos[0], q.pos[1], q.pos[2]); c.up.set(0, 1, 0); c.lookAt(q.look[0], q.look[1], q.look[2]); c.updateMatrixWorld();
    const scene = what === 'garage' ? garage : G.world.scene;
    if (what === 'world') { const W = G.world; W.update(_wl.set(q.look[0], q.look[1], q.look[2]), G.time); if (W.styled) AX.PassStyle.update(W, c.position); W.scene.updateMatrixWorld(); AX.RiderBatch.flush(W.scene); }
    if (small) {
      warmRT = warmRT || new THREE.WebGLRenderTarget(320, 180, { format: THREE.RGBAFormat, encoding: THREE.sRGBEncoding, depthBuffer: true, stencilBuffer: true });
      const sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(warmRT); renderer.render(scene, c); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = sh;
    }
    else if (what === 'garage') garageDraw(c); else worldDraw(c);
  }
  /* START: the files it needs (your bike, a ghost's, a real track's ground) behind the loading screen, the bikes behind the menu
     waiting meanwhile; then the world, built once (setupSession). more: other bikes the race needs (a lobby race: the others') */
  // the START under way (its number; 0: none): leaving meanwhile drops it (dropStart) - a start left before it began does not begin on top
  // of the menu (a spectator's ZURÜCK ZUR LOBBY while the host's start pulls him into watching, VERLASSEN or a kick during a lobby START)
  let starting = 0, startN = 0;
  // a START (startFromMenu) or a lobby's prep (lobbyPrep) still on its way goes, and its loading screen: toMenu, and into or out of a lobby
  function dropStart() {
    const warm = !!WARM && G._ready;      // (a START's or a prep's warm-up still behind the loading screen; never the boot's)
    const on = !!starting || !!MS.prepRace || warm; if (starting) weekRestore(); starting = 0; MS.prepRace = 0; clearTimeout(MS.prepHold);      // (their callbacks see they are no longer live; a WOCHE START's: your own track, bike and sky back)
    if (warm) warmStop();      // (it goes without its done: the session it was for is left)
    if (on) loading(false);
  }
  function startFromMenu(more) {
    if (!G._ready) return;      // (the boot still warming up the garage behind its loading screen: its own end shows the menu, then START)
    sound.init(); sound.click();
    const ids = [S.bike].concat(G.boardGhost && G.boardGhost.run ? [G.boardGhost.run.bike] : [], more || []).filter((id, i, a) => AX.BIKES[id] && a.indexOf(id) === i);
    const bf = ids.map((id) => AX.Assets.bikeFile(id)), wf = AX.Assets.worldFile(S.track), need = bf.concat(wf).filter((p, i, a) => p && a.indexOf(p) === i);
    const go = starting = ++startN, live = () => starting === go;      // (a later START replaces this one too)
    loading(true, () => {
      if (!live()) return;
      const waits = ids.map((id, i) => AX.Assets.ensureBike(id, loadBytes(bf[i]))), world = AX.Assets.ensureTrackWorld(S.track, loadBytes(wf));      // (a real track's ground data comes as its own file)
      AX.Assets.hold(Promise.all(waits.concat(world))).then((r) => {
        if (!live()) return;
        if (r[r.length - 1] === false) { starting = 0; loading(false); weekRestore(); toast(T.trackMissing); if (G.net) backToLobby(); return; }      // (an online race already set: back to the lobby, which shows 'lobby' again; a WOCHE START: your own track, bike and sky back)      // no data: the menu stays
        loadBuild(() => { if (!live()) return; starting = 0; beginSession(true); });      // (it takes the loading screen down: at once, or after the warm-up - which dropStart ends too)
      });
    }, need);
  }
  /* the level (Easy/Sport/Pro) is the run's: the server checks it per run. One chosen in the pause takes effect at the next start
     (restart, the next lobby race) or on the way back to the menu, and brings its electronics, as choosing it in the menu does */
  function levelNext() { if (G.runLevel && S.assist !== G.runLevel) { Object.assign(S, AX.ELEC_PRESET[S.assist]); save(); } G.runLevel = null; }
  /* start: from START, behind its loading screen, which this takes down - a world just built warms up first (warmUp), in the state
     'warm' where nothing ticks (no step, no clock, no countdown); a lobby race's countdown runs on the lobby's clock and is never held
     up: the warm-up settles during it (its controls not yet live) and goes 3 s before the green at the latest. Without start (a
     restart): the same world, at once */
  function beginSession(start) {
    levelNext();
    if (G.nameOpen) closeName();      // (the welcome box may have opened just as you pressed START)
    const b0 = G._builds;
    setupSession(); AX.Garage.show(false); G.netMenu = false; show('menu', false); show('results', false); show('pause', false); show('hud', true); document.body.classList.add('playing'); $('banner').classList.add('hidden');
    G.camInit = false; G.zoom = 1; G.towerT = 0; sound.setDuck(1);
    if (!start) { goSession(); return; }
    const tick = !!G.net && !(G.spectate && !G.net.startAt);
    if (tick) goSession(); else { G.state = 'warm'; show('lights', false); }
    const done = () => { if (G.state === 'warm') goSession(); loading(false); };
    const until = tick ? performance.now() + (G.net.startAt - AX.Online.now()) - 3000 : Infinity;
    if (WARM && WARM.prep) warmTake(done, until);      // the lobby's prep warmed this world and is still settling: it goes on
    else if (G._builds !== b0) warmUp('world', { minMs: 1500, until }, done);
    else { if (!G._noRender) renderer.compile(G.world.scene, camera); done(); }      // the world drawn before (or warmed in the prep): only the bikes are new
  }
  // the run begins: the countdown, or straight on the road
  function goSession() {
    setHint('hint'); $('hint').style.opacity = 1; G.hintT = 9;
    if (G.net && G.spectate && !G.net.startAt) { G.state = 'race'; show('lights', false); G.world.setStartLights(0); }      // (watching a race already on: straight in)
    else if (S.mode === 'race' || G.track.open || G.net) { G.state = 'countdown'; G.lightsT = 0; G.lightsN = 0; G.goT = G.net ? 7 : 5.6 + 0.5 + Math.random() * 1.3; G.revRpm = G.player.spec.idle; G.world.setStartLights(0); setLights(0); }
    else { G.state = 'race'; show('lights', false); G.world.setStartLights(0); G.player.vx = Math.cos(G.player.yaw) * 8; G.player.vz = Math.sin(G.player.yaw) * 8; }
    // a time trial: does the server still ride the physics this page has? (after an update an open page has the old one: the time would not count)
    if (S.mode !== 'race' && AX.Online.fresh) AX.Online.fresh().then((stale) => { if (stale) toast(T.newVer, 'warn', 8000); });
    tapeStart(); chainStart(); G.splits = []; G.rec = []; G.s0 = G.player.sPrev; G.secDone = 0; G.prevBestT = G.best && G.best.t; G.lastFinish = 0; $('split').classList.remove('show');
  }
  function restart() { tapeSave(false); sound.click(); beginSession(); }
  /* ---- online: leaderboard (js/online.js, api/) */
  const escH = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // leaderboards as the server last sent them, per track and bike ('all': every bike); fetched again after 30 s or when asked. pid: the player
  // the board was asked for (its own row, 'me', is his; null: none) - after a transfer the old player's until it is fetched again
  const BOARD = {};
  function boardOf(track, bike, fresh) {
    const k = track + '|' + bike, e = BOARD[k] || (BOARD[k] = {});
    if (e.loading || (!fresh && e.t && performance.now() - e.t < 30000)) return e;
    e.loading = true; const O = AX.Online; let pid = null;
    O.check().then((up) => { if (!up) return Promise.reject(new Error('offline')); pid = (O.me && O.me.id) || null; return O.board(track, bike); })
      .then((j) => { e.j = j; e.pid = pid; e.err = null; }, (er) => { e.err = er.message === 'offline' ? 'offline' : 'error'; })
      .then(() => { e.loading = false; e.t = (e.err || e.pid === ((O.me && O.me.id) || null)) ? performance.now() : 0; if (G.state === 'menu') { if (lobbyBest()) return; renderMenu(); } else if (G.state === 'results') renderSub(); });      // (an answer asked for a player you no longer are - a transfer taken while it was out - is not fresh: the next look asks again)
    return e;
  }
  function loadBoard() { boardOf(S.track, S.bbike || 'all', true); renderMenu(); }
  // every track's leaderboard (its top 3, your best) fetched in the background once the menu is up and the server answers, one
  // after another so the bikes loading behind the menu keep the line: a track's card then shows them the moment you pick it
  // (Benedikt, 02.12.); boardOf's 30 s refresh keeps them current and shows the last ones while it fetches
  function prefetchBoards() { MENU_TRACKS.forEach((id, i) => setTimeout(() => { if (G.state === 'menu') boardOf(id, 'all'); }, 300 + i * 350)); }
  // your own standing (your emblem, Design G) asked of the server, fire and forget (nothing waits on it); once in, and other than it was, the
  // screens that show it are drawn again (nothing known, an error, no player: nothing to draw)
  function askMine() { const was = AX.Online.mine; AX.Online.loadMine().then((m) => { if (m !== was && G.state === 'menu' && (MS.scr === 'main' || MS.scr === 'lobby' || PAGES[MS.scr])) renderMenu(); mineWins(); }); }
  /* the weekly challenge (WOCHE) as the server last sent it (GET /api/challenge: the week by its clock, the week's list, the week before), by
     boardOf's rules: asked again after 30 s or when told (fresh), err 'offline' | 'error' (the server without its list, available:false, is an
     error too: the card still shows its week), pid the player it was asked for (an answer for another is not fresh); askedEnd the week's end
     weekNow last asked again for; p the last ask (its promise: a WOCHE START waits on it, weekWait). G.wkOff: the server's clock less this
     browser's, taken at each answer */
  const WEEK = { j: null, err: null, loading: false, t: 0, pid: null, askedEnd: 0, p: null };
  function weekOf(fresh) {
    const e = WEEK;
    if (e.loading || (!fresh && e.t && performance.now() - e.t < 30000)) return e;
    e.loading = true; const O = AX.Online; let pid = null;
    e.p = O.check().then((up) => { if (!up) return Promise.reject(new Error('offline')); pid = (O.me && O.me.id) || null; return O.challenge(); })
      .then((j) => { const c = j && j.week && j.week.combo; if (!c || !Number.isInteger(j.week.index) || typeof c.track !== 'string' || typeof c.bike !== 'string') throw new Error('error'); e.j = j; e.pid = pid; e.err = j.available ? null : 'error'; G.wkOff = Number.isFinite(j.now) ? j.now - Date.now() : 0; })      // (a malformed answer, its combo without track or bike too, is an error: drawn, it would throw in the card)
      .catch((er) => { e.err = er.message === 'offline' ? 'offline' : 'error'; })
      .then(() => { e.loading = false; e.t = (e.err || e.pid === ((O.me && O.me.id) || null)) ? performance.now() : 0; if (G.state === 'menu') renderMenu(); });      // (renderMenu: the credits line follows the week's track too)
    return e;
  }
  // the server's clock as this browser has it (G.wkOff from its last answer); offline, or before its first answer, the browser's own
  const weekClock = () => Date.now() + (WEEK.j && WEEK.err !== 'offline' ? G.wkOff || 0 : 0);
  /* the week to show: online the server's (its last answer's), offline the browser's own by its clock (js/challenge.js, Berlin time). Once the
     server's clock is past that week's end (the menu open over Monday 0:00) the week after it, and the server asked again - once per crossed end,
     the only fresh ask a drawing makes */
  function weekNow() {
    const j = WEEK.j; if (!j || WEEK.err === 'offline') return AX.Challenge.week(Date.now());
    const w = j.week, now = weekClock(); if (now < w.end) return w;
    if (WEEK.askedEnd !== w.end) { WEEK.askedEnd = w.end; weekOf(true); }
    return AX.Challenge.week(now);
  }
  // the week's list, only for the week w on show (the server's answer for that week, with its list); in its place what keeps it away: nothing
  // while it is first asked for, GERADE NICHT VERFÜGBAR (an error, available:false), offline that the list is online only
  const weekList = (w) => { const j = WEEK.j; return j && j.available && j.week.index === w.index && Array.isArray(j.rows) ? j : null; };
  const weekMsg = () => (WEEK.err === 'offline' ? T.wkOnline : WEEK.err ? T.wkOff : '');
  // the time to the week's change: '3 T 4 h' from a day on, '5 h 12 min' under a day, '12 min' under an hour
  const weekLeft = (w) => { const l = AX.Challenge.left(w.end - weekClock()); return T.wkLeft.replace('%s', l.d ? l.d + ' ' + T.wkDay + ' ' + l.h + ' h' : l.h ? l.h + ' h ' + l.m + ' min' : l.m + ' min'); };
  // the week on show: WOCHE chosen, alone, on FAHREN's main screen or on the week's page (a lobby is never the week's). Then the week's bike is
  // on the stand and its track is the one shown (its picture, a real road's credits); else yours
  const weekUp = () => S.pick === 'week' && (MS.scr === 'week' || (MS.scr === 'main' && MS.tab === 'fahren'));
  const standBike = () => (weekUp() ? weekNow().combo.bike : S.bike);
  const shownTrack = () => (weekUp() ? weekNow().combo.track : S.track);
  /* the week on show every 30 s (weekTick, below): the time to the change written anew; past the week's end weekNow asks again; while the list is
     not there (an error, offline) or is another week's, asked again by weekOf's 30 s rule */
  function weekTick() {
    if (G.state !== 'menu' || !weekUp()) return;
    const w = weekNow(), txt = weekLeft(w); document.querySelectorAll('#mMain [data-wk-left]').forEach((el) => { el.textContent = txt; });
    if (WEEK.err || !WEEK.j || WEEK.j.week.index !== w.index) weekOf();
  }
  /* WOCHE's ride: START rides the week's track, bike and sky as a time trial (weekApply). Your own wait in G.wkBack meanwhile - save() stores
     them, never the week's - and come back when the ride ends (toMenu), or its START fails or is dropped (weekRestore). G.week: the week ridden,
     for its session; weekTag() its index, which a run and a lap are sent with (null: none, not WOCHE) */
  const weekTag = () => (G.week ? G.week.index : null);
  function weekRestore() {
    const b = G.wkBack; if (!b) return;
    S.track = b.track; S.bike = b.bike; S.sky = b.sky; G.wkBack = G.week = null; save();
  }
  function weekApply(w) {
    if (G.wkBack) weekRestore();      // (one not put back yet: yours first, so the week's never pass for yours)
    G.wkBack = { track: S.track, bike: S.bike, sky: S.sky }; S.track = w.combo.track; S.bike = w.combo.bike; S.sky = w.combo.sky;
    G.week = { index: w.index, kw: w.kw, test: w.test, combo: w.combo };
    S.mode = 'tt'; G.boardGhost = null; save(); startFromMenu();
  }
  /* WOCHE's START, alone (mainStart: START, the pad's Start, Enter). Online before the week's first answer it is asked for and waited on, 3 s at
     the most (weekWait); online (or not known yet) without a name the name box first - the ride starts on a name, its Esc leaves the menu as
     it was (WOCHE needs a name: Benedikt 14.12.). Then the week by the server's clock (weekNow: past the week's end the next one) */
  function weekStart() {
    if (MS.wkWait) return;      // (a START already waiting for the week)
    const O = AX.Online, here = () => G.state === 'menu' && !menuLocked() && !G.nameOpen && S.pick === 'week' && (MS.scr === 'main' || MS.scr === 'week');      // (still the menu's WOCHE, never a lobby's: not left meanwhile)
    const go = () => { if (here()) weekApply(weekNow()); };
    const named = () => { if (!here()) return; if (O.up !== false && !O.hasName()) askName(go); else go(); };      // (online not known yet counts as online: only offline rides nameless)
    if (O.up !== false && !WEEK.j) weekWait(named); else named();
  }
  // the week's first answer waited on: its ask (or the one under way) or 3 s, whichever comes first, START reading LADE … meanwhile; then then()
  let wkN = 0;
  function weekWait(then) {
    const n = MS.wkWait = ++wkN; weekOf(true); renderMenu();
    const end = () => { if (MS.wkWait !== n) return; MS.wkWait = 0; if (G.state === 'menu') renderMenu(); then(); };
    Promise.race([WEEK.p, new Promise((r) => setTimeout(r, 3000))]).then(end, end);
  }
  const startWord = () => (MS.wkWait && S.pick === 'week' ? T.wkWait : MS.scr === 'friends' ? T.olOpen : T.start);      // (ONLINE's big button opens a lobby)      // (START's word: LADE … while WOCHE's START waits for the week)
  const bikeShort = (id) => escH((AX.BIKES[id] || { name: id }).name.split(' ')[0]);
  // rows as table lines; 'pick' (a list of places) leaves gaps as a line of dots
  const wetMark = (r) => (r.weather === 'wet' ? ' <span class="wet">' + T.wetMark + '</span>' : '');      // (dry is the default and stays unmarked)
  // ridden with the LENKHILFE (api/_verify.js steerAssistOf: in any step of the run; null, not known, and without stay unmarked).
  // narrow: beside the bike, as the device column is hidden there (style.css .lh-n); in the device column the device's short name (T.devS) so both fit
  const lhMark = (r, narrow) => (r.steerAssist === true ? '<span class="lh' + (narrow ? ' lh-n' : '') + '" title="' + escH(T.lhNote) + '">' + (narrow ? ' ' : ' · ') + T.lhMark + '</span>' : '');
  // a rider's rank emblem before his name (Design G, js/emblems.js), from the server only (a board row's badge, your own AX.Online.mine); without
  // one (no rank, an older server, one this game does not know) an empty slot of the same width, so the names stay in line. The svg has no
  // <title> (a row's text stays as it was): the rank's name is the slot's tooltip. The four ranks only: any other word in a reply draws nothing
  const embMark = (badge) => { const e = AX.Emblem && AX.Emblem.RANKS.includes(badge) ? AX.Emblem.svg(badge, false) : ''; return '<span class="emb-slot"' + (e ? ' title="' + escH(AX.Emblem.label(badge, S.lang)) + '"' : '') + '>' + e + '</span>'; };
  const mineBadge = () => (AX.Online.mine && AX.Online.mine.badge) || null;      // (your own, as the server last said it: your name in the corner)
  // your own on a board: your standing's emblem while it is known (AX.Online.mine, asked afresh - the board's standings can be a minute old, so
  // right after NEUER RANG its row of yours still has the old one), else as the board sent your own row. Only on a board asked for you (e: its
  // BOARD entry, e.pid): after a transfer the old player's board keeps his own row's emblem until it is fetched again. rowBadge: a row's (yours
  // by that rule); ownBadge: your line below the rows (the board's own row's emblem)
  const mineOn = (e) => !!(AX.Online.mine && e && AX.Online.me && e.pid === AX.Online.me.id);
  const rowBadge = (r, e) => (r.me && mineOn(e) ? mineBadge() : r.badge);
  const ownBadge = (e) => (mineOn(e) ? mineBadge() : (((e && e.j && e.j.rows) || []).find((r) => r.me) || {}).badge || null);
  /* the weekly winner's emblem (WOCHE, js/champ.js) in a slot of its own right after the rank's, its wins from the server only and by the
     rank's rules: a board row's, yours from AX.Online.mine where rowBadge / ownBadge take your standing, a lobby rider's where lobbyBadge
     shows his rank. A list with no winner gets no such column; in a list with one (any: a row of it, or the own line shown with it, has a
     win) every row gets the slot, empty below one win, so the names stay in line (ruling R6, for Benedikt to confirm). An <img> with alt=""
     and no emb class: a row's text stays as it was and the code never takes it for a rank; the wins are the slot's tooltip. Whole wins only */
  const winsOf = (n) => (Number.isInteger(n) && n >= 1 ? n : 0);
  const chMark = (wins, any) => { if (!any) return ''; const n = AX.Champ ? winsOf(wins) : 0; return '<span class="ch-slot"' + (n ? ' title="' + escH(n === 1 ? T.chWin1 : T.chWins.replace('%n', n)) + '"' : '') + '>' + (n ? AX.Champ.img(n) : '') + '</span>'; };
  const ownWins = () => (AX.Online.mine && AX.Online.mine.wins) || 0;      // (yours, as the server last said them: your name in the corner)
  const rowWins = (r, e) => (r.me && mineOn(e) ? ownWins() : winsOf(r.wins));
  const ownLineWins = (e) => (mineOn(e) ? ownWins() : winsOf((((e && e.j && e.j.rows) || []).find((r) => r.me) || {}).wins));
  /* the record crown (Benedikt 14.12.): after the name, never before it (the rank's and the winner's emblems stand there) - gold on the
     track's record over every bike and weather, NASS blue on the wet record; a row is the run the server names (a board's rec, api/board.js:
     on a bike's board too), a lobby rider by his proven crown for the lobby's track (lobbyCrown). Still, no animation. 'both': the two */
  const CROWN = '<svg viewBox="0 0 16 12" aria-hidden="true" focusable="false"><path d="M1.2 9.4 0.6 2.6l4.2 3.2L8 .6l3.2 5.2 4.2-3.2-.6 6.8z"/><rect x="1.2" y="10" width="13.6" height="1.8" rx=".5"/></svg>';
  const crownMark = (k) => (k === 'both' ? crownMark('top') + crownMark('wet') : k === 'top' || k === 'wet' ? '<span class="crown crown-' + k + '" title="' + escH(k === 'top' ? T.recTop : T.recWet) + '">' + CROWN + '</span>' : '');
  // the emblems, the name and its crown: with a crown all three in a line of their own (.nmr) where the name alone gives way to a narrow
  // column (its ellipsis), so the crown is never cut; without one as ever
  const named = (slots, name, k) => (k ? '<span class="nmr">' + slots + '<span class="nm">' + escH(name) + '</span>' + crownMark(k) + '</span>' : slots + escH(name));
  const rowCrown = (r, e) => { const R = e && e.j && e.j.rec; return !R || r.runId == null ? '' : r.runId === R.top ? 'top' : R.wet && r.runId === R.wet.runId ? 'wet' : ''; };
  /* what a verified run made better (Design G): this track's tier and your rank, from your standing before and after it (AX.Online.mine, the
     server's); null for what did not get better, both when either standing is not known. Beginner is where everyone starts: never a new rank.
     Only the known words count (a reply's 'constructor' is nothing) */
  const TIERS = ['b', 's', 'g', 'a'], medalName = (k) => ({ a: T.alien, g: T.gold, s: T.silver, b: T.bronze })[k] || '';
  // the rank emblem a medal tier stands for (Benedikt 13.12.: the logos in place of the medal discs, so you see which one you are riding for)
  const tierBadge = (k) => ({ a: 'alien', g: 'expert', s: 'intermediate', b: 'beginner' })[k] || '';
  function standingUp(old, now, track) {
    if (!old || !now) return { tier: null, badge: null };
    const R = AX.Medals.RANKS, was = TIERS.indexOf((old.tiers || {})[track]), is = TIERS.indexOf((now.tiers || {})[track]);
    return { tier: is > was ? TIERS[is] : null, badge: R.indexOf(now.badge) > Math.max(0, R.indexOf(old.badge)) ? now.badge : null };
  }
  // the moment's words: the medal on the track, the new rank ('GOLD AUF WALDRING', 'NEUER RANG: EXPERT')
  const upTier = (k, track) => T.tierOn.replace('%m', medalName(k)).replace('%t', (AX.TRACKS[track] || { name: track }).name);
  const upBadge = (b) => T.newBadge + ': ' + AX.Emblem.label(b, S.lang);
  function boardRows(rows, pick, e) {      // (e: the board's BOARD entry - rowBadge)
    let h = '', prev = 0;
    const any = rows.some((r) => (!pick || pick.includes(r.place)) && rowWins(r, e));      // (a winner among the rows shown: chMark)
    for (const r of rows) {
      if (pick && !pick.includes(r.place)) continue;
      if (pick && r.place > prev + 1) h += '<tr class="gap"><td></td><td>⋯</td><td></td><td></td></tr>';
      h += '<tr class="' + (r.me ? 'me' : '') + '"><td>' + r.place + '</td><td>' + named(embMark(rowBadge(r, e)) + chMark(rowWins(r, e), any), r.name, rowCrown(r, e)) + '</td><td class="bk">' + bikeShort(r.bike) + wetMark(r) + '</td><td class="t">' + AX.formatTime(r.time) + '</td></tr>'; prev = r.place;
    }
    return '<table class="board">' + h + '</table>';
  }
  // the table of a board: its header on top, the places below it in a box of their own that scrolls (style.css: .bb-scroll); ch: the rows have
  // the winner's slot (chMark), FAHRER goes over the names after it
  const boardTable = (head, body, k, ch) => '<div class="bb-thead' + (ch ? ' ch' : '') + '"><table class="bigboard"><thead><tr>' + head + '</tr></thead></table></div>' +
    '<div class="bb-scroll" data-scroll data-k="' + escH(k) + '"><table class="bigboard"><tbody>' + body + '</tbody></table></div>';
  // the leaderboard on the time trial's page: every place the server sent, in a box that scrolls once they do not fit
  function bigBoardHtml(track, bike, max) {
    const e = boardOf(track, bike), B = e.j, lv = { easy: T.a0, sport: T.a1, pro: T.a2 };
    const n = B ? (B.riders != null ? B.riders : B.rows.length) : 0, cnt = B ? (B.rows.length >= 50 ? n + '+' : n) + ' ' + (n === 1 ? T.rider1 : T.riders) : '';      // (all bikes: a rider can stand there once per bike)
    // (each bike's name in full and short - 'TERRA': the short ones when the full ones do not fit the row, boardTabs)
    const tabs = ['all'].concat(AX.BIKE_ORDER).map((id) => '<span data-bike="' + id + '" class="' + (id === bike ? 'on' : '') + '">' + (id === 'all' ? T.allBikes : '<i class="bb-l">' + escH(AX.BIKES[id].name) + '</i><i class="bb-s">' + bikeShort(id) + '</i>') + '</span>').join('');
    let h = '<div class="card"><div class="bb-head"><div><div class="k">' + T.board + '</div><h2>' + escH(AX.TRACKS[track].name) + '</h2></div><div class="bb-cnt">' + cnt + '</div></div><div class="bb-tabs">' + tabs + '</div>';
    if (!B && e.err === 'offline') return localBoardHtml(track);
    if (!B) return h + '<p class="bb-msg">' + (e.err ? T.subErr : T.loadingB) + '</p></div>';
    if (!n) return h + '<p class="bb-msg">' + T.emptyB + '</p></div>';
    const mp = B.me && B.me.place, meIn = B.rows.slice(0, max).some((r) => r.me), t1 = B.rows[0].time;
    const pick = meIn || !mp ? B.rows.slice(0, max).map((r) => r.place) : B.rows.slice(0, max - 3).map((r) => r.place).concat([mp - 1, mp, mp + 1]);
    const lapB = !thumbTrack(track).open, meLine = mp && !B.rows.some((r) => r.me);      // (meLine: your place below the rows, .bb-me)
    const any = B.rows.some((r) => pick.includes(r.place) && rowWins(r, e)) || !!(meLine && ownLineWins(e));      // (a winner shown: chMark)
    let prev = 0, rows = '', lh = false;
    for (const r of B.rows) {
      if (!pick.includes(r.place)) continue;
      if (r.place > prev + 1) rows += '<tr class="gap"><td colspan="7">⋯</td></tr>';
      const dv = r.steerAssist === true ? T.devS : T.dev;      // (with the LENKHILFE mark: the device's short name)
      rows += '<tr class="' + (r.me ? 'me' : '') + (r.place <= 3 ? ' p' + r.place : '') + '"><td class="c0">' + r.place + '</td><td class="c1">' + named(embMark(rowBadge(r, e)) + chMark(rowWins(r, e), any), r.name, rowCrown(r, e)) + '</td><td class="c2">' + escH((AX.BIKES[r.bike] || { name: r.bike }).name) + wetMark(r) + lhMark(r, true) + '</td><td class="c3">' + (lv[r.level] || '') +
        '</td><td class="c6">' + (dv[r.device] || dv.keys) + lhMark(r) + '</td><td class="c4">' + AX.formatTime(r.time) + '</td><td class="c5">' + (r.place === 1 ? '' : '+' + (r.time - t1).toFixed(3)) + '</td></tr>';
      prev = r.place; lh = lh || r.steerAssist === true;
    }
    const th = T.cols.map((c, i) => '<th class="c' + i + '">' + (i === 4 && lapB ? T.bestLap : c) + '</th>'); th.splice(4, 0, '<th class="c6">' + T.devCol + '</th>');      // (the device after the assists)
    h += boardTable(th.join(''), rows, track + '|' + bike, any);
    if (lh) h += '<p class="bb-msg lhnote">' + escH(T.lhNote) + '</p>';      // (what LH means, once a row on the board carries it)
    if (meLine) h += '<div class="bb-me"><div>' + embMark(ownBadge(e)) + chMark(ownLineWins(e), any) + T.youMark + ' · ' + T.place + ' ' + mp + ' ' + T.of + ' ' + B.me.of + '</div><span>' + AX.formatTime(B.me.time) + '</span></div>';
    if (!AX.Online.hasName()) h += '<p class="bb-msg hint">' + T.setNameHint + '</p>';
    return h + '</div>';
  }
  // no server (the game opened from disk): your own best time on each bike, from this browser
  function localBoardHtml(track) {
    const rows = AX.BIKE_ORDER.map((id) => ({ id, r: loadRec(track, id) })).filter((x) => x.r && x.r.t).sort((x, y) => x.r.t - y.r.t);
    let h = '<div class="card"><div class="bb-head"><div><div class="k">' + T.localHead + '</div><h2>' + escH(AX.TRACKS[track].name) + '</h2></div></div>';
    if (rows.length) h += boardTable('<th class="c0"></th><th class="c1">' + T.cols[2] + '</th><th class="c4">' + T.cols[4] + '</th><th class="c5">' + T.cols[5] + '</th>',
      rows.map((x, i) => '<tr><td class="c0">' + (i + 1) + '</td><td class="c1">' + escH(AX.BIKES[x.id].name) + wetMark({ weather: AX.weatherOf(S.sky) }) + '</td><td class="c4">' + AX.formatTime(x.r.t) + '</td><td class="c5">' + (i ? '+' + (x.r.t - rows[0].r.t).toFixed(3) : '') + '</td></tr>').join(''), track + '|local');
    else h += '<p class="bb-msg">' + T.noTime + '</p>';
    return h + '<p class="bb-msg hint">' + T.localNote + '</p></div>';
  }
  const BB_BIKES = () => ['all'].concat(AX.BIKE_ORDER);
  function stepBoardBike(d) { const L = BB_BIKES(), i = Math.max(0, L.indexOf(S.bbike || 'all')); S.bbike = L[(i + d + L.length) % L.length]; save(); sound.click(); loadBoard(); }
  function raceGhost(row) {
    AX.Online.ghost(row.runId).then((j) => { G.boardGhost = j; S.mode = 'tt'; save(); startFromMenu(); setTimeout(() => toast(T.ghostOf + ': ' + j.run.name + ' ' + AX.formatTime(j.run.time) + (j.run.weather === 'wet' ? ' · ' + T.wetMark : '')), 1500); }, () => toast(T.subErr));
  }
  // the name box: a plain text field over everything; while it is open the game's keys stay out of it
  function welcomeName() {
    if (G.state !== 'menu' || G.nameOpen || G.linkLobby) return;
    try { if (sessionStorage.getItem('apex_name_asked')) return; } catch (e) { /* private mode */ }
    AX.Online.check().then((up) => {
      if (!up || AX.Online.hasName() || G.state !== 'menu' || G.nameOpen) return;
      try { sessionStorage.setItem('apex_name_asked', '1'); } catch (e) { /* private mode */ }
      askName(() => { for (const k in BOARD) BOARD[k].t = 0; renderMenu(); }, true);
    });
  }
  // (then: what a name set goes on with; Esc only closes it. box.tk: this opening's token, 0 once closed)
  let nameTk = 0;
  function askName(then, welcome) {
    let box = $('nameBox');
    if (!box) {
      box = document.createElement('div'); box.id = 'nameBox'; box.className = 'screen overlay';
      box.innerHTML = '<div class="ov"><div class="name-art" id="nameArt"></div><div class="ov-kicker" id="nameKick"></div><h2 id="nameAsk"></h2><p class="name-why" id="nameWhy"></p><input id="nameIn" maxlength="16" autocomplete="off" spellcheck="false"><div class="take-btns" id="takeBtns"></div><div class="name-hint" id="nameHint"></div></div>'; document.body.appendChild(box);
      $('nameIn').addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (box.mode === 'show') { if (e.key === 'Escape' || e.key === 'Enter') closeName(); return; }      // (the link to copy by hand: Ctrl C / Cmd C works in the field)
        if (box.mode === 'win') { if (e.key === 'Escape' || e.key === 'Enter') closeName(); return; }      // (the win moment: OK either way)
        if (box.mode === 'take') {      // (the transfer question: Left/Right choose, Enter answers, Esc is no)
          if (e.key === 'Escape') takeAnswer(false); else if (e.key === 'Enter') takeAnswer(box.sel === 0);
          else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); box.sel = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? 0 : 1; takeDraw(); }
          return;
        }
        if (e.key === 'Escape') { closeName(); return; }
        if (e.key !== 'Enter') return;
        if (box.mode === 'code') { const c = AX.Online.Lobby.cleanCode($('nameIn').value); if (!c) { $('nameHint').textContent = T.codeErr; return; } const f = box.then; closeName(); if (f) f(c); return; }
        const v = $('nameIn').value.trim(); if (v.length < 2) return;
        $('nameHint').textContent = '…'; const first = !AX.Online.hasName(), tk = box.tk;      // (a new player: his wins start at none seen)
        // a late answer (the box closed by Esc meanwhile, or another one open) only keeps the name: it closes nothing and goes on with nothing
        const still = () => box.tk === tk && G.nameOpen;
        AX.Online.setName(v).then(() => { if (first) winSeen(0); for (const k in BOARD) BOARD[k].t = 0; WEEK.t = 0; if (!still()) { if (G.state === 'menu' && !G.nameOpen) renderMenu(); return; } const f = box.then; closeName(); if (f) f(); },
          () => { if (still()) $('nameHint').textContent = T.nameErr; });
      });
    }
    box.mode = 'name'; box.del = false; $('nameIn').maxLength = 16; $('nameIn').readOnly = false; box.classList.remove('take', 'win'); $('nameArt').innerHTML = ''; $('nameHint').removeAttribute('data-hint');
    box.then = then; box.tk = ++nameTk; $('nameKick').textContent = welcome ? T.welcome : T.board; $('nameAsk').textContent = T.nameAsk; $('nameWhy').textContent = T.nameWhy;
    $('nameHint').textContent = welcome ? T.nameHint.split(' · ')[0] + ' · ' + T.nameLater : T.nameHint; $('nameIn').value = (AX.Online.me && AX.Online.me.name) || '';
    box.classList.remove('hidden'); G.nameOpen = true; $('nameIn').focus(); setTimeout(() => $('nameIn').focus(), 30);
  }
  function askCode(then) {
    askName(null); const box = $('nameBox'); box.mode = 'code'; box.then = then; $('nameIn').maxLength = 6; $('nameIn').value = '';
    $('nameKick').textContent = T.lobby; $('nameAsk').textContent = T.codeAsk; $('nameWhy').textContent = T.codeWhy; $('nameHint').textContent = T.codeHint;
  }
  /* a transfer link opened here (#me=, see boot): asked before it replaces this browser's player. The box is the name box with two
     buttons; the (hidden) input keeps the keys and the pad's presses, Esc / B is NEIN, the answer is NEIN until chosen otherwise */
  function askTake(me, then) {
    askName(null); const box = $('nameBox'); box.mode = 'take'; box.then = then; box.me = me; box.sel = 1; box.classList.add('take'); $('nameIn').value = '';
    $('nameKick').textContent = T.trKick; $('nameAsk').textContent = T.trTake.replace('%n', me.name); $('nameWhy').textContent = '';
    $('nameHint').dataset.hint = 'trNav'; $('nameHint').innerHTML = hintHtml('trNav'); takeDraw();
  }
  // SPIELER LÖSCHEN: the transfer box's question (box.del), NEIN until chosen otherwise; JA deletes him on the server, then he is a guest here
  function askDelete() {
    const O = AX.Online; if (!O.hasName()) return;
    askName(null); const box = $('nameBox'); box.mode = 'take'; box.del = true; box.then = null; box.sel = 1; box.classList.add('take'); $('nameIn').value = '';
    $('nameKick').textContent = T.delKick; $('nameAsk').textContent = T.delAsk.replace('%n', O.me.name); $('nameWhy').textContent = T.delWhy;
    $('nameHint').dataset.hint = 'trNav'; $('nameHint').innerHTML = hintHtml('trNav'); takeDraw();
  }
  let delBusy = false;
  function delPlayer() {
    const box = $('nameBox'), tk = box.tk; if (delBusy) return; delBusy = true; $('nameHint').removeAttribute('data-hint'); $('nameHint').textContent = '…';
    AX.Online.remove().then(() => {
      delBusy = false; try { localStorage.removeItem(WINS_SEEN); } catch (e) { /* private mode */ }
      for (const k in BOARD) BOARD[k].t = 0; WEEK.t = 0; MS.lobbyNote = '';
      if (box.tk === tk && G.nameOpen) closeName(); else if (G.state === 'menu' && !G.nameOpen) renderMenu();
      toast(T.delDone);
    }, () => { delBusy = false; if (box.tk === tk && G.nameOpen) $('nameHint').textContent = T.delErr; });
  }
  // the link where it can be read and copied by hand (the clipboard refused it: a pad press in Firefox / Safari, plain http, no permission)
  function showLink(l) {
    askName(null); const box = $('nameBox'); box.mode = 'show'; box.then = null; $('nameIn').readOnly = true; $('nameIn').maxLength = 4096; $('nameIn').value = l;
    $('nameKick').textContent = T.trKick; $('nameAsk').textContent = T.trItem; $('nameWhy').textContent = T.trWarn;
    $('nameHint').dataset.hint = 'trShowNav'; $('nameHint').innerHTML = hintHtml('trShowNav'); $('nameIn').focus(); $('nameIn').select();
  }
  // a #me= fragment: out of the address at once (a secret does not stay in the bar or the history), then asked - at once in the menu, else
  // as soon as the menu is back; in a lobby (or joining one) only once it is left or the join failed (the presence carries this browser's player: no swap under it). Not
  // asked when it is the player this browser has already
  function takeHash(then) {
    if (location.hash.slice(0, 4) !== '#me=') return null;
    const tr = AX.Online.parseTransfer(location.hash); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* file:// */ }
    return tr && !(AX.Online.me && AX.Online.me.id === tr.id) ? tr : null;
  }
  window.addEventListener('hashchange', () => { const tr = takeHash(); if (tr) G.pendingTake = tr; });
  setInterval(() => { if (G.pendingTake && G.state === 'menu' && !G.nameOpen && (LB().status === 'off' || LB().status === 'error')) { const t = G.pendingTake; G.pendingTake = null; askTake(t, null); } }, 400);
  setInterval(weekTick, 30000);      // (WOCHE's card and page: the time to the change, the week's end)
  function takeDraw() {
    const box = $('nameBox'), el = $('takeBtns'); el.innerHTML = '';
    [T.trYes, T.trNo].forEach((t, i) => { const b = document.createElement('div'); b.className = 'pbtn' + (box.sel === i ? ' on' : ''); b.textContent = t; b.onclick = () => takeAnswer(i === 0); el.appendChild(b); });
  }
  function takeAnswer(yes) {
    const box = $('nameBox'), f = box.then; if (box.del) { if (yes) delPlayer(); else closeName(); return; }
    if (yes) { AX.Online.adopt(box.me); for (const k in BOARD) BOARD[k].t = 0; WEEK.t = 0; MS.lobbyNote = ''; askMine(); }      // (adopt forgets the old player's standing)
    closeName(); if (f) f(yes);
  }
  // (the field and the box keep no secret once closed: the link shown, or the other player's that was asked about)
  function closeName() { const box = $('nameBox'); if (box) { box.classList.add('hidden'); box.me = null; box.tk = 0; $('nameIn').value = ''; } G.nameOpen = false; if (G.state === 'menu') renderMenu(); }
  /* the win moment (WOCHE): 'SIEG IN KW n' once per new weekly win, in the name box. The wins are the server's (O.mine); this browser keeps only
     what it has shown (apex3_wins_seen: the player and his wins then). After every loadMine with an answer: nothing seen yet, or another
     player's (a transfer) - written silently; more - the moment. Fewer than seen are never written: an answer leaves the wins out also when
     the server could not count them (said as for a player without any), and lowered the mark would show an old win again, with a false
     NEUE STUFE, once they are back. (A win the server really took back - only in a week's first 2 minutes - costs one later moment.) */
  const WINS_SEEN = 'apex3_wins_seen';
  function winsSeen() { try { const s = JSON.parse(localStorage.getItem(WINS_SEEN)); return s && typeof s.id === 'string' && Number.isInteger(s.wins) ? s : null; } catch (e) { return null; } }
  function winSeen(w) { try { localStorage.setItem(WINS_SEEN, JSON.stringify({ id: AX.Online.me.id, wins: w })); } catch (e) { /* private mode */ } }
  function mineWins() {
    const O = AX.Online, m = O.mine; if (!m || !(O.me && O.me.id)) return;
    const w = m.wins || 0, s = winsSeen();
    if (!s || s.id !== O.me.id) winSeen(w); else if (w > s.wins) winMoment();
  }
  // (seen only in the menu itself: not under a loading screen, a box, a ride or a lobby - held till then, G.winPending, nothing written)
  const winSeeable = () => G.state === 'menu' && !G.nameOpen && !menuLocked() && !G.linkLobby && MS.scr !== 'lobby';
  function winMoment() {
    const O = AX.Online, m = O.mine, s = winsSeen(); G.winPending = false;
    if (!m || !(O.me && O.me.id) || !s || s.id !== O.me.id || !((m.wins || 0) > s.wins) || !Number.isInteger(m.lastWin)) return;
    if (!winSeeable()) { G.winPending = true; return; }
    winSeen(m.wins); askWin(m.wins, s.wins);
  }
  setInterval(() => { if (G.winPending && winSeeable()) winMoment(); }, 400);      // (the win moment held back: shown once it can be seen)
  function askWin(w, seenWins) {
    askName(null); const box = $('nameBox'), C = AX.Champ, el = $('takeBtns'); box.mode = 'win'; box.classList.add('win'); $('nameIn').value = '';
    $('nameArt').innerHTML = C.svg(w); $('nameKick').textContent = T.modeWeek; $('nameAsk').textContent = T.wkWin.replace('%n', AX.Challenge.at(AX.Online.mine.lastWin).kw);
    $('nameWhy').textContent = C.stage(w) > C.stage(seenWins) ? T.wkStage.replace('%s', C.name(C.stage(w), S.lang)) : ''; $('nameHint').textContent = '';
    el.innerHTML = ''; const b = document.createElement('div'); b.className = 'pbtn on'; b.textContent = T.wkOk; b.onclick = () => closeName(); el.appendChild(b);
  }
  /* a circuit's time trial: every lap goes to the server in turn, as a piece of the tape. The server rides it from where its own bike
     stood (the chain, api/_chain.js) and answers with the next link; the laps you beat your best with are written down. */
  function chainStart() {
    const O = AX.Online, ok = !G.net && S.mode !== 'race' && G.track && !G.track.open && G.tape && O.up && O.hasName();
    const w = G.player ? G.player.weather : AX.weatherOf(S.sky);
    const mine = ok && boardOf(S.track, S.bike).j, myRow = mine && mine.rows && mine.rows.find((r) => r.me && (r.weather || 'dry') === w), my = myRow ? myRow.time : Infinity;
    G.chain = ok ? { token: null, at: 0, q: [], busy: false, broken: false, tries: 0, tape: G.tape, track: S.track, bike: S.bike, best: my, week: weekTag() } : null;      // (week: a WOCHE ride's, every lap goes to it)
  }
  function chainLap(lap, lapTime) {
    const c = G.chain; if (!c || c.broken || G.replay) return;
    const best = lapTime < c.best; if (best) c.best = lapTime;
    c.q.push({ lap, time: lapTime, k: c.tape.n, best }); chainPump();
  }
  function chainPump() {
    const c = G.chain; if (!c || c.busy || c.broken || !c.q.length) return;
    const it = c.q[0]; if (c.tape.n <= it.k) { setTimeout(chainPump, 50); return; }      // the step with the line is not on the tape yet
    c.busy = true; const O = AX.Online;
    O.lap(c.track, c.bike, it.time, it.lap, c.token, AX.packTapeRange(c.tape, c.at, it.k + 1), it.best, c.week).then((r) => {
      if (G.chain !== c) return; c.busy = false;
      if (!r.ok) { c.broken = true; toast(T.chainBroken + ' (' + ((T.why || {})[r.reason] || r.reason) + ')'); return; }
      c.token = r.chain; c.at = r.at; c.q.shift(); c.tries = 0;
      // the week (a WOCHE ride, every lap, a best or not): a better place in it as the lap's toast, in place of the board's (the lead purple), and
      // its list asked again; a lap after the week's end said once a session (c.late), the board's toast giving way to it as well
      const wk = r.week, wkUp = !!(wk && wk.counted && wk.improved), late = !!(wk && wk.reason === 'late' && !c.late);
      if (wkUp) { toast(wkPlace(wk), wk.place === 1 ? 'purple' : ''); weekOf(true); }
      else if (late) { c.late = true; toast(T.wkLate, 'warn'); }
      // a best lap with another rider's inputs (api/_copy.js): not written, said calmly; the session goes on
      if (r.copy) toast(T.subFail + ' (' + T.why.copy + ')', 'warn');
      if (r.kept) {
        boardOf(c.track, 'all', true); boardOf(c.track, c.bike, true); c.best = Math.min(c.best, r.best / 1000); const k = r.rankAll || r.rank;
        if (r.improved && k && !wkUp && !late) toast(T.lapOk + ' · ' + T.place + ' ' + k.place + ' ' + T.of + ' ' + k.of, 'purple');
        if (saveOnce()) setTimeout(() => toast(T.saveToast.replace('%i', T.trItem), '', 6000), 5000);      // (after the lap's toast and a better standing's)
        // a better medal here or a new rank (Design G; a lap has no results screen): your standing asked again, what got better as a toast of its
        // own once the lap's has been seen (2.3 s: one toast at a time, a second one would replace the first at once)
        if (r.improved) { const old = O.mine, at = k || wkUp || late ? performance.now() + 2300 : 0; O.loadMine().then((m) => { mineWins(); const up = standingUp(old, m, c.track), txt = [up.tier && upTier(up.tier, c.track), up.badge && upBadge(up.badge)].filter(Boolean).join(' · '); if (txt) setTimeout(() => toast(txt, 'purple', 3500), Math.max(0, at - performance.now())); }); }
      }
      chainPump();
    }, () => {
      if (G.chain !== c) return; c.busy = false;
      if (++c.tries > 3) { c.broken = true; toast(T.chainLost); } else setTimeout(chainPump, 2000 * c.tries);
    });
  }
  function ghostLapStart() {
    const g = G.ghostLap; G.ghostRep = new AX.Replayer(g.tape, g.gb);
    for (let i = 0; i < g.lead && !G.ghostRep.done; i++) G.ghostRep.step();      // up to its line; the step running now takes it across
    const gb = G.ghostRep.b; gb._px = gb.x; gb._pz = gb.z; gb._py = gb.y; gb._pyaw = gb.yaw; gb._plean = gb.lean; gb._ppitch = gb.pitch;
  }
  // „Sichere deinen Fortschritt“: true once per browser, the first time the board keeps a time of yours (the transfer link keeps it all)
  function saveOnce() { try { if (localStorage.getItem('apex_save_hint')) return false; localStorage.setItem('apex_save_hint', '1'); return true; } catch (e) { return false; } }
  // a finished time trial to the leaderboard: the server rides the tape again; the result screen shows what came of it
  function submitRun() {
    const a = G.subArgs, O = AX.Online; if (!a) return;
    G.sub = { state: 'checking' }; renderSub();
    O.check().then((up) => {
      if (!up) { G.sub = { state: 'off' }; return; }
      if (!O.hasName()) { G.sub = { state: 'noname' }; return; }
      return O.submit(a.track, a.bike, a.time, a.tape, a.week).then((r) => {
        G.sub = { state: r.ok ? 'ok' : 'fail', r, save: !!(r.ok && r.kept && saveOnce()) }; if (r.ok) boardOf(a.track, 'all', true);
        if (r.ok && r.week && r.week.counted && r.week.improved) weekOf(true);      // (a WOCHE ride with a better place: the week's list asked again)
        // a new best: your standing asked again; what got better (a medal on this track, your rank) is the results' moment (Design G; nothing waits on it)
        if (r.ok && r.kept && r.improved) { const u = G.sub, old = O.mine; O.loadMine().then((m) => { mineWins(); if (G.sub !== u) return; u.up = Object.assign(standingUp(old, m, a.track), { track: a.track }); if (u.up.tier || u.up.badge) renderSub(); }); }
        const L = O.Lobby; if (G.net && L.meta && L.meta.res && L.meta.res.race === G.net.race) L.update({ res: Object.assign({}, L.meta.res, { ok: r.ok }) });      // the lobby sees whether the server counted it
      }, () => { G.sub = { state: 'error' }; });
    }).then(() => { if (G.state === 'results') showResults(); else renderSub(); });
  }
  function renderSub() {
    let el = $('resOnline'); if (!el) { el = document.createElement('div'); el.id = 'resOnline'; el.className = 'res-online'; const m = $('resMedals'); m.parentNode.insertBefore(el, m.nextSibling); }
    const u = G.sub; let h = '';
    if (u && S.mode !== 'race') {
      if (u.state === 'checking') h = T.subCheck;
      else if (u.state === 'noname') h = T.subNoName;
      else if (u.state === 'error') h = T.subErr;
      else if (u.state === 'fail') h = T.subFail + ' (' + ((T.why || {})[u.r.reason] || u.r.reason) + ')';
      else if (u.state === 'ok') {
        const r = u.r, pl = (k) => (k ? T.place + ' ' + k.place + ' ' + T.of + ' ' + k.of : '');
        h = upHtml(u.up) + weekLine(r.week, G.subArgs.wkTest === true) + '<div>' + (r.improved ? '<b>' + T.subNew + '</b>' : T.subOld.replace('%t', AX.formatTime(r.best / 1000))) + '</div><div>' + escH(AX.BIKES[S.bike].name) + ': ' + pl(r.rank) + (r.rankAll ? ' · ' + T.allB + ': ' + pl(r.rankAll) : '') + '</div>';
        if (u.save) h += '<div><b>' + T.saveT + '</b> ' + escH(T.saveHint.replace('%i', T.trItem)) + '</div>';
        const e = boardOf(G.subArgs.track, 'all'), B = e.j, mp = B && B.me && B.me.place;
        if (B && B.rows.length && !G.net) h += boardRows(B.rows, [1, 2, 3, mp - 2, mp - 1, mp, mp + 1].filter((x) => x > 0), e);      // (after a race with friends their table comes first)
      }
    }
    el.innerHTML = h; el.classList.toggle('hidden', !h);
  }
  /* the week's answer to a WOCHE run or lap (api/run.js week): your place in the week, PLATZ 1 DER WOCHE when you lead it. On the results its line
     comes right after the moment: the place (the lead in bold), a time from after the week's end, the list not there; nothing for a run that is
     not the week's combination or a copy of another's tape. A counted one has the week's emblem beside it (Benedikt 14.12.): the one you would
     hold with this week won (your wins + 1), whole on place 1, faded as a target below it and in a test week (test: the week ridden was one),
     with its line under the place. A still drawing: no turning rays here (style.css .res-wk) */
  const wkPlace = (w) => (w.place === 1 ? T.wkFirst : T.wkPlace.replace('%p', w.place).replace('%n', w.of));
  function weekLine(w, test) {
    if (!w) return '';
    if (w.counted) {
      const C = AX.Champ, n = winsOf(AX.Online.mine && AX.Online.mine.wins) + 1, lead = w.place === 1 && !test;
      const pl = w.place === 1 ? '<b>' + T.wkFirst + '</b>' : wkPlace(w);
      if (!C) return '<div>' + pl + '</div>';
      return '<div class="res-wk' + (lead ? '' : ' dim') + '"><span class="wk-emb" title="' + escH(C.name(C.stage(n), S.lang)) + '">' + C.svg(n) + '</span><span class="wk-rt"><span>' + pl + '</span><i>' +
        (test ? T.wkTestRes : w.place === 1 ? T.wkHold : T.wkChase) + '</i></span></div>';
    }
    return w.reason === 'late' ? '<div>' + T.wkLate + '</div>' : w.reason === 'off' || w.reason === 'error' ? '<div>' + T.wkOffRes + '</div>' : '';
  }
  /* the results' moment (Design G, submitRun): a better medal on the track, a new rank, with its emblem. It plays once: drawn again (a board coming
     in, the results again) it goes on where it was or stands still. Its clock starts when the results are the screen, so an answer that came
     before them still plays when they show */
  const UP_MS = 1200;      // (style.css .res-up.fresh)
  function upHtml(up) {
    if (!up || !(up.tier || up.badge)) return '';
    if (!up.t0 && G.state === 'results') up.t0 = performance.now();
    const age = up.t0 ? performance.now() - up.t0 : 0, fresh = age < UP_MS;
    return '<div class="res-up' + (fresh ? ' fresh' : '') + '"' + (fresh && age > 0 ? ' style="animation-delay: -' + Math.round(age) + 'ms"' : '') + '>' +
      (up.tier ? '<div class="ru-tier ru-' + up.tier + '">' + embMark(tierBadge(up.tier)) + escH(upTier(up.tier, up.track)) + '</div>' : '') +
      (up.badge ? '<div class="ru-badge">' + embMark(up.badge) + escH(upBadge(up.badge)) + '</div>' : '') + '</div>';
  }
  /* ---- online: lobbies and races with friends (js/net.js) */
  const LB = () => AX.Online.Lobby;
  function needName(then) { if (AX.Online.hasName()) then(); else askName(then); }
  // a lobby of your own: private, unless opened public (the ONLINE page's empty list); the host switches it in the lobby's head (setPub)
  function createLobby(pub) { needName(() => joinLobby(LB().newCode(), { pub: pub === true })); }
  // (no name in the meta: L.join takes AX.Online.me.name after its awaits - the server's name when askMine's answer came meanwhile, a rename
  // on another device)
  function joinLobby(code, opt) {
    MS.lobbyMsg = T.lbJoining; MS.lobbyNote = ''; MS.kicked = new Set(); MS.kickAsk = null; MS.endedRace = 0; if (G.state !== 'menu') toMenu('lobby'); else { dropStart(); goScr('lobby'); }      // (a START of your own still loading does not begin over the lobby)
    LB().join(code, { bike: S.bike, track: S.track, laps: S.laps || 3, sky: S.sky, dev: curDev(), pub: !!(opt && opt.pub) }).then(() => {
      MS.lobbyMsg = ''; pubDev(); pubName(); try { history.replaceState(null, '', location.pathname + '?lobby=' + code); } catch (e) { /* file:// */ }      // (pubDev / pubName: a device changed, or the server's name came, while joining)
      if (G.state === 'menu' && MS.scr === 'lobby') renderMenu();      // (the row you are on stays)
    }, () => { MS.lobbyMsg = LB().full ? T.lbFull : T.lbFail; if (G.state === 'menu') renderMenu(); });
  }
  // your entry under your name as it is now: one the server gave after your entry was made and before you were in (js/online.js loadMine puts
  // it in itself once you are in)
  function pubName() { const L = LB(), n = AX.Online.me && AX.Online.me.name; if (L.status === 'in' && L.meta && n && L.meta.name !== n) L.update({ name: n }); }
  // Esc (pad B) on a lobby race's prep screen: out of the lobby as VERLASSEN does, and the prep's screen (its warm-up too) goes with it
  function prepLeave() { sound.click(); MS.prepRace = 0; clearTimeout(MS.prepHold); leaveLobby(); loading(false); }
  function leaveLobby() {
    LB().leave(); G.net = null; G.linkLobby = null; MS.prep = null; clearTimeout(MS.prepT); NE.race = 0; dropStart();      // (a START or the prep still loading goes with the lobby, and its loading screen)
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* file:// */ }      // (the code goes from the address: a reload does not join again)
    if (G.state === 'menu') goScr('main'); else toMenu('main');
  }
  function copyLink() {
    const done = () => { MS.lobbyNote = T.lbCopied; renderMenu(); setTimeout(() => { MS.lobbyNote = ''; if (G.state === 'menu' && MS.scr === 'lobby') renderMenu(); }, 2500); };
    try { navigator.clipboard.writeText(LB().link()).then(done, () => { MS.lobbyNote = LB().link(); renderMenu(); }); } catch (e) { MS.lobbyNote = LB().link(); renderMenu(); }
  }
  const LAP_STEPS = [1, 2, 3, 5, 10];
  function lobbyLaps() { const h = LB().peers[LB().host()]; return (h && h.laps) || S.laps || 3; }
  const inLobby = () => LB().status === 'in';
  // the lobby's track, weather and laps are the host's: a guest (or one not in yet) sees them locked on the main screen
  const hostPicks = () => MS.scr === 'lobby' && !(inLobby() && LB().isHost());
  function setLaps(n) { if (hostPicks()) return; S.laps = n; save(); LB().update({ laps: n }); }
  function hostLaps(d = 1) { const i = LAP_STEPS.indexOf(lobbyLaps()); setLaps(LAP_STEPS[(i + d + LAP_STEPS.length) % LAP_STEPS.length]); }
  // a note under the lobby's list for a moment (START could not start: why)
  function lobbyNote(msg) {
    MS.lobbyNote = msg; renderMenu(); clearTimeout(MS.noteT);
    MS.noteT = setTimeout(() => { if (MS.lobbyNote !== msg) return; MS.lobbyNote = ''; if (G.state === 'menu' && MS.scr === 'lobby') renderMenu(); }, 4000);
  }
  /* your best time in your lobby entry (design E): your own server best on the lobby track with the bike you have chosen, in any
     weather; wet when that run was (the board's 'me' has no weather: the row of its run says it, when that row is among the 50 sent) */
  function lobbyBest() {
    const L = LB(); if (L.status !== 'in' || !L.meta || G.state !== 'menu') return false;
    const B = boardOf(L.track() || S.track, S.bike).j, m = B && B.me, r = m && B.rows && B.rows.find((x) => x.runId === m.runId);
    const best = m && isFinite(m.time) ? Math.round(m.time * 1000) : null, wet = !!(r && r.weather === 'wet');
    if (L.meta.best === best && !!L.meta.wet === wet) return false;
    L.update({ best, wet }); return true;
  }
  /* the riders' emblems in a lobby (Design G): each one's rank as the server has it, asked by his public id (GET /api/ranks), never taken
     from the presence. With the ask go the lobby's code and each rider's proof from his presence (pf: js/online.js lobbyProof, made in his
     own browser from his secret, which never leaves it), and the server answers proven for each: true only where the proof is that
     rider's own for this lobby - an id and a name copied from another rider into localStorage make none, so they show no emblem. Shown
     only where proven, for this lobby and the very proof the rider carries now, and while the server's name for that id is the name he
     goes by here (an id put in under another name shows none). Asked when the riders or their proofs change or 2 min on, one ask at a
     time (one hanging for 2 min holds the next no longer), the first 8 ids that are ids; no answer: what was known stays (none before a
     first answer), nothing said */
  const LOBBY_BADGE = {}, LB_ASK = { key: '', t: 0, n: 0, busy: 0 }, PLAYER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, PROOF = /^[0-9a-f]{32}$/;      // (id -> { name, badge, wins, proven, code, pf, t } as answered; an id as api/_lib.js UUID, a proof as api/ranks.js takes it)
  function lobbyBadges() {
    const L = LB(); if (L.status !== 'in') return;
    const qs = L.list().filter((q, i, a) => typeof q.id === 'string' && PLAYER_ID.test(q.id) && a.findIndex((x) => x.id === q.id) === i).slice(0, 8);
    const ids = qs.map((q) => q.id), pfs = qs.map((q) => (typeof q.pf === 'string' && PROOF.test(q.pf) ? q.pf : '')), code = L.code;      // (anything else as no proof: a peer's comma shifts no one's)
    const tr = L.track() || S.track, key = ids.map((id, i) => id + ':' + pfs[i]).sort().join() + '|' + tr, now = performance.now();      // (a changed proof or track asks again)
    if (!ids.length || (now - LB_ASK.t < 120000 && (LB_ASK.busy || key === LB_ASK.key))) return;
    const n = ++LB_ASK.n; Object.assign(LB_ASK, { key, t: now, busy: n });
    AX.Online.ranks(ids, code, pfs, tr).then((j) => {
      if (n !== LB_ASK.n) return false;      // (a newer ask went out meanwhile: its answer counts)
      const P = (j && j.players) || {}; let moved = false;
      ids.forEach((id, i) => {
        const p = P[id], was = LOBBY_BADGE[id];
        if (p && typeof p.name === 'string') {
          const c = { name: p.name, badge: p.badge || null, wins: winsOf(p.wins), crown: ['top', 'wet', 'both'].includes(p.crown) ? p.crown : null, track: tr, proven: p.proven === true, code, pf: pfs[i] || null, t: Date.now() };
          if (!was || was.name !== c.name || was.badge !== c.badge || was.wins !== c.wins || was.crown !== c.crown || was.track !== c.track || was.proven !== c.proven || was.code !== c.code || was.pf !== c.pf) moved = true;
          LOBBY_BADGE[id] = c;
        } else if (was) { delete LOBBY_BADGE[id]; moved = true; }      // (no such player on the server)
      });
      return moved;
    }, () => false).then((moved) => {      // (no answer: what was known stays)
      if (LB_ASK.busy === n) LB_ASK.busy = 0;
      if (LB().status !== 'in') return;
      lobbyBadges();      // (the riders changed while it was asked)
      if (moved) { if (G.state === 'menu' && MS.scr === 'lobby') renderMenu(); else if (G.state === 'results' && G.net) showResults(); }
    });
  }
  // a rider's emblems in a lobby (his row, the race's results): his server rank and weekly wins, where the server took his proof - for this
  // lobby, the one he carries now - and while the server's name for his id is the one he goes by here (lobbyProven: the server's answer for
  // him then); a badge or wins in a presence are never looked at
  const lobbyProven = (q) => { const c = q && LOBBY_BADGE[q.id]; return c && c.proven && c.code === LB().code && c.pf === q.pf && c.name === q.name ? c : null; };
  const lobbyBadge = (q) => { const c = lobbyProven(q); return c && AX.Emblem && AX.Emblem.RANKS.includes(c.badge) ? c.badge : null; };
  const lobbyWins = (q) => { const c = lobbyProven(q); return c ? c.wins : 0; };      // (his weekly wins, under the same conditions: chMark)
  const lobbyCrown = (q) => { const c = lobbyProven(q); return c && c.track === (LB().track() || S.track) ? c.crown : null; };      // (his record crown on the lobby's track, the same conditions: crownMark)
  // the host starts: 8 s on the server's clock, time enough for everyone to load the track
  function hostStart() {
    const L = LB(), others = L.list().filter((q) => q.id !== L.meta.id && !atResults(q));      // (one still on the results of an ended race is not in the next one)
    if (others.some(racing)) { lobbyNote(T.lbRacing); return; }      // (a spectator still on the last race never holds the start up)
    const watches = (q) => q.watch || q.st === 'watch';      // (one still watching the last race watches the next one too)
    if (others.some((q) => !watches(q) && !q.ready)) { lobbyNote(T.lbNotReady); return; }
    const riders = L.list().filter((q) => !watches(q) && !atResults(q)).map((q) => q.id);      // who races: everyone who does not watch (the host too, unless he watches)
    if (!riders.length) { lobbyNote(T.lbNoRiders); return; }
    if (MS.prep) return;      // (START again while the track loads)
    const race = Math.max(0, ...L.list().map((q) => q.race || 0)) + 1, track = L.track() || S.track, laps = lobbyLaps(), sky = S.sky;
    const m = { k: 'prep', race, track, laps, sky, riders }; MS.prep = m; MS.lobbyNote = T.lbPrep; renderMenu(); L.send(m); lobbyMsg(m);
  }
  // every rider has the world built (or the wait is over): the start, 8 s on the server's clock as it always was
  function prepGo(force) {
    const m = MS.prep, L = LB(); if (!m) return;
    if (!L.isHost() || L.status !== 'in') { MS.prep = null; clearTimeout(MS.prepT); return; }
    const has = (id) => { const q = L.peers[id]; return !q || (q.prep | 0) >= m.race; };      // (one who left holds nothing up)
    if (!force && !m.riders.every(has)) return;
    clearTimeout(MS.prepT); MS.prep = null; MS.lobbyNote = '';
    const st = Object.assign({}, m, { k: 'start', at: AX.Online.now() + 8000, cap: raceCap(m) }); L.send(st); lobbyMsg(st);
  }
  /* START in the lobby: everyone builds the race's world now (picking a track builds nothing), says so in the lobby, and waits on the
     loading screen for the host's start */
  // the bikes a lobby race shows: yours and the riders' (m.riders; a start from an older browser names nobody: everyone in the lobby)
  function raceBikes(m) { const L = LB(), ids = Array.isArray(m.riders) ? m.riders : L.list().map((q) => q.id); return [S.bike].concat(ids.map((id) => (L.peers[id] || {}).bike)).filter((id, i, a) => AX.BIKES[id] && a.indexOf(id) === i); }
  function lobbyPrep(m) {
    const L = LB(); if (!L.meta || L.meta.st !== 'lobby' || G.state !== 'menu') return;
    if (MS.scr === 'settings') { dropGfx(); renderMenu(); }      // (the lobby corner's settings open with a quality not confirmed: dropped before the build, as BACK would - else START builds again in the old one)
    if (AX.TRACKS[m.track]) S.track = m.track; if (SKIES.includes(m.sky)) S.sky = m.sky; save();
    MS.prepRace = m.race; clearTimeout(MS.prepHold);
    // your bike may still be on its way, the others' you may not have yet: their files on the bar with the world's, the bikes behind the menu waiting
    const ids = raceBikes(m), bf = ids.map((id) => AX.Assets.bikeFile(id)), wf = AX.Assets.worldFile(S.track), live = () => MS.prepRace === m.race && G.state === 'menu';
    const need = bf.concat(wf).filter((p, i, a) => p && a.indexOf(p) === i);
    loading(true, () => AX.Assets.hold(Promise.all(ids.map((id, i) => AX.Assets.ensureBike(id, loadBytes(bf[i]))).concat(AX.Assets.ensureTrackWorld(S.track, loadBytes(wf))))).then((r) => live() && loadBuild(() => {
      const ok = r[r.length - 1];
      if (!live()) return;      // (the start came meanwhile: its own loading screen has it)
      const b0 = G._builds; if (ok !== false) buildWorld(S.track);      // the race's world, the one build of the host's START, behind the garage (no data: the start says so, as before)
      const said = () => { $('loadText').textContent = T.lbPrepWait; show('loadBar', false); L.update({ prep: m.race }); };
      if (G._builds !== b0) warmUp('world', { minMs: 1500, prep: m.race }, () => { if (live()) said(); }); else said();      // (warmed before he says so: it costs the countdown nothing)
      if (MS.prep && MS.prep.race === m.race) { clearTimeout(MS.prepT); MS.prepT = setTimeout(() => prepGo(true), 25000); }      // (the host has it: one who never says so - gone, or a browser on an older version - holds the start up 25 s at most)
      MS.prepHold = setTimeout(() => { if (G.state === 'menu' && MS.prepRace === m.race) { MS.prepRace = 0; loading(false); renderMenu(); } }, 30000);      // (no start came: the host left)
    })), need);
  }
  // a start: those named in it race, the others watch (a start from an older browser names nobody: everyone races who does not watch)
  function racesIn(m) { const L = LB(); return Array.isArray(m.riders) ? m.riders.includes(L.meta && L.meta.id) : !(L.meta && L.meta.watch); }
  function startNetRace(m) { startNet(m, false); }
  // into a race that is already on, as a spectator: no countdown, the race's clock from the states that come in (js/netrec.js goAt)
  function joinWatch() {
    const L = LB(), q = L.list().find(racing); if (!q) return;
    const h = L.peers[L.host()] || {}; L.update({ watch: true, ready: false });      // (he chose to watch: the next race he watches too, until his watching row takes it back - DOCH MITFAHREN)
    startNetWatch({ race: q.race, at: null, track: L.track() || S.track, laps: lobbyLaps(), sky: h.sky || S.sky });
  }
  // every racer of this lobby race finished or gone
  function raceOver() { if (!G.net || G.net.ended) return true; const rows = netOrder(); return rows.length > 0 && rows.every((r) => r.fin != null || r.gone); }
  /* the end of a lobby race (js/lobbyrules.js): at once when every rider is in, else 45 s after the first finisher, or at the race's cap.
     The host says so ({ k: 'end' }); whoever is still on the road is out, nicht im Ziel. NE outlives G.net: the host may be back in the
     lobby while the others still ride */
  const NE = { race: 0, startAt: 0, capS: 0, firstAt: null, sent: false, riders: null };      // (firstAt: the first finish on the lobby clock, ms; riders: the start's ids)
  // the cap: the slowest bike's bronze among the riders × laps × 2 (an open road is one run); the host's at START, in the start message
  function raceCap(m) {
    const L = LB(), ids = Array.isArray(m.riders) ? m.riders : L.list().map((q) => q.id), tr = AX.TRACKS[m.track] ? m.track : S.track;
    const bikes = ids.map((id) => (L.peers[id] || {}).bike).filter((b) => AX.BIKES[b]); if (!bikes.length) bikes.push(S.bike);
    return AX.LobbyRules.cap(Math.max(...bikes.map((b) => AX.Medals.times(b, tr).b)), thumbTrack(tr).open ? 1 : Math.max(1, Math.min(20, m.laps | 0 || 3)));
  }
  // a finish at that moment of the lobby clock (the finisher's own, sent with it: a slow or hidden tab's race time is not the clock's)
  function netFin(race, at) { if (race === NE.race && at > 0 && (NE.firstAt == null || at < NE.firstAt)) NE.firstAt = at; }
  // a result in the lobby that no 'fin' brought (a lost message): from its own moment, or from now. On every presence change
  // (lobbyChanged) and the host's tick - not per frame: the HUD's ENDE IN only reads NE
  function netFins() { for (const q of LB().list()) if (q.res && q.res.race === NE.race && q.res.time != null) netFin(NE.race, q.res.at || AX.Online.now()); }
  function netEndAt() { return NE.race && NE.startAt ? AX.LobbyRules.endAt({ startAt: NE.startAt, firstFinAt: NE.firstAt, capS: NE.capS }) : null; }
  // the HUD's ENDE IN: whole seconds, once the first finisher is in
  function netEndIn() {
    if (!G.net || G.net.ended || NE.race !== G.net.race || NE.firstAt == null) return null;
    const at = netEndAt(); return at == null ? null : Math.max(0, Math.ceil((at - AX.Online.now()) / 1000));
  }
  // the host's watch on the end, twice a second (a timer: he may be back in the lobby, or his tab hidden): the last rider in, or the clock
  function netEndTick() {
    const L = LB(); if (!NE.race || NE.sent || L.status !== 'in' || !L.isHost()) return;
    netFins(); let at = netEndAt(); const now = AX.Online.now();
    if (at == null || (now < at && !AX.LobbyRules.allIn(NE.riders, L.peers, NE.race))) return;
    at = Math.min(at, now); NE.sent = true; MS.endedRace = Math.max(MS.endedRace || 0, NE.race); L.update({ ended: NE.race });      // (in his presence too: for one who missed the message, or comes later)
    if (!L.list().some((q) => q.race === NE.race && (q.st === 'race' || q.st === 'watch'))) return;      // (everyone back in the lobby already)
    const m = { k: 'end', race: NE.race, at }; L.send(m); lobbyMsg(m);
  }
  // the end: still on the road - out (the bike rides on behind the results, as after a finish); the results say so for everyone
  function netEnd() {
    const n = G.net, p = G.player; if (n.ended) return; n.ended = true; if (NE.race === n.race) NE.sent = true; MS.endedRace = Math.max(MS.endedRace || 0, n.race);
    if (!G.spectate && p && !p.finished && (G.state === 'race' || G.state === 'countdown')) {
      n.fins[LB().meta ? LB().meta.id : 'me'] = null; p.finished = true;
      G.ai[0] = new AX.AIRider(p, G.track, 0.82, 5); G.ai[0].react = 0; p.assist = AX.ASSISTS.easy;
      showResults();
    } else if (G.state === 'results') { LISTS.r.sel = 0; showResults(); }      // (nothing left to watch: back to the lobby is next)
  }
  /* an ended race no longer counts as on: the highest race known to be over - from 'end', the host's presence (ended), or this browser's
     own clock - and a rider whose presence is still on it (on its results, or one who missed the end) races no more */
  const lobbyEnded = () => { const L = LB(), h = L.peers[L.host()]; return Math.max(MS.endedRace || 0, (h && h.ended) | 0); };
  const racing = (q) => q.st === 'race' && (q.race | 0) > lobbyEnded();
  const atResults = (q) => q.st === 'race' && (q.race | 0) <= lobbyEnded();
  // a lost 'end': the race ends anyway - on the host's word in his presence, or 5 s past the end by this browser's own clock (lobbyTick)
  function netEndMissed() {
    if (!G.net || G.net.ended) return;
    const at = NE.race === G.net.race ? netEndAt() : null;      // (null for a late spectator who has no start time yet: the host's word only)
    if (lobbyEnded() >= G.net.race || (at != null && AX.Online.now() > at + 5000)) netEnd();
  }
  /* watching a race (js/netrec.js, the viewer): the same world and race as the riders, but no run of your own - your bike is parked
     and hidden, you send nothing, and you are in no standings. A spectator still on the last race is taken into the next one */
  function startNetWatch(m) { startNet(m, true); }
  function startNet(m, watch) {
    const L = LB(); if (!L.meta) return;
    if (!(L.meta.st === 'lobby' && G.state === 'menu') && !(watch && (G.spectate || G.state === 'results' || L.meta.st === 'watch'))) return;
    if (G.nameOpen) closeName();
    if (MS.scr === 'settings') dropGfx();      // (the lobby corner's settings were open: unconfirmed graphics are dropped, as with BACK; lobbyPrep has done it already unless the start came without a prep)
    MS.prepRace = 0; clearTimeout(MS.prepHold);      // (the loading screen of lobbyPrep goes with the start's own)
    if (WARM && WARM.prep) WARM.handover = true;      // (its warm-up too, if it still settles: beginSession takes it on)
    if (G.state !== 'menu') { tapeSave(false); G.state = 'menu'; G.watchRest = false; show('results', false); show('pause', false); }
    G.spectate = watch;
    G.net = { code: L.code, race: m.race, startAt: m.at, goAt: m.at || null, laps: Math.max(1, Math.min(20, m.laps | 0 || 3)), fins: {}, names: {}, pfs: {}, lastSend: 0 };
    for (const q of L.list()) { G.net.names[q.id] = q.name; G.net.pfs[q.id] = q.pf; }      // (one who leaves stays in the results under these, his emblem with his proof)
    Object.assign(NE, { race: m.race, startAt: m.at || 0, capS: m.cap || raceCap(m), firstAt: null, sent: false, riders: Array.isArray(m.riders) ? m.riders.slice() : null });
    // everyone on his own grid slot: the riders' order (the same in every browser), turned by one place each race so pole goes round;
    // a spectator's parked bike behind them all
    { const ids = Array.isArray(m.riders) ? m.riders : L.list().map((q) => q.id), me = ids.indexOf(L.meta.id); G.net.slot = watch ? ids.length : me < 0 ? 0 : (me + m.race) % Math.max(1, ids.length); }
    L.update(watch ? { st: 'watch', race: m.race, ready: false, res: null } : { st: 'race', race: m.race, ready: false, res: null, bike: S.bike });
    S.track = AX.TRACKS[m.track] ? m.track : L.track() || S.track;      // the host's track and sky (lobbyPrep has them built already)
    if (SKIES.includes(m.sky)) S.sky = m.sky;
    S.mode = 'tt'; G.boardGhost = null; save(); startFromMenu(raceBikes(m));      // (the others' bikes too, on the bar, in case one is still loading)
  }
  function backToLobby() {
    tapeSave(false); LB().update(Object.assign({ st: 'lobby', ready: false }, LB().isHost() ? { sky: S.sky } : {}));      // (the host may have changed the sky in the race's menu)
    takeLobby();      // the host may have changed the track meanwhile: it becomes your choice, its world is built at his START (lobbyPrep)
    toMenu('lobby');      // (the menu keeps the world of the race)
  }
  function lobbyChanged() {
    const L = LB(), h = L.peers[L.host()];
    lobbyAnnounce(); kickAgain(); if (NE.race) netFins(); netEndMissed(); lobbyBadges();      // (the riders' emblems: asked only when the riders changed or 2 min on)
    // the lobby's track, laps, sky and whether it is public are the host's; a new host (the old one left) carries them on
    if (h && L.meta && h.id !== L.meta.id && h.track && (h.track !== L.meta.track || (h.laps || 3) !== (L.meta.laps || 3) || (h.sky || 'violet') !== (L.meta.sky || 'violet') || !!h.pub !== !!L.meta.pub)) { L.update({ track: h.track, laps: h.laps || 3, sky: h.sky || 'violet', pub: !!h.pub }); return; }
    followLobby(); if (MS.prep) prepGo(false);
    if (L.full) { L.full = false; MS.lobbyMsg = T.lbFull; }
    if (lobbyBest()) return;      // (your best on the lobby's track with your bike: its update has drawn the lobby again)
    if (G.state === 'menu' && MS.scr === 'lobby') renderMenu();
    else if (G.state === 'results' && G.net) showResults();
  }
  /* the public lobbies (design F): the host of a public lobby keeps its entry on the ONLINE page's list (js/net.js AX.Online.Lobbies,
     checked on the other side by js/lobbylist.js); anyone else, a private lobby or none: no entry. On every change of the lobby (its
     riders, a race, the host's track, sky, laps or pub) - js/net.js sends it only when it changed */
  function lobbyAnnounce() {
    const L = LB(), D = AX.Online.Lobbies; if (!D) return;
    if (!inLobby() || !L.meta || !L.isHost() || !L.meta.pub) { D.announce(null); return; }
    const list = L.list();
    D.announce({ code: L.code, host: L.meta.name || '', track: L.track() || S.track, sky: L.meta.sky || S.sky, laps: lobbyLaps(), players: list.length, max: AX.LobbyList.MAX,
      state: list.some(racing) ? 'race' : 'lobby', ver: AX.PHYSICS, t: Math.min(...list.map((q) => +q.joined || 0)) });
  }
  // the host makes his lobby public or private (the head's switch, the corner's item)
  function setPub(on) { const L = LB(); if (!inLobby() || !L.meta || !L.isHost()) return; L.update({ pub: !!on }); }
  // a name from another browser (a presence, the public list) as it may be shown here: through the word filter (js/names.js)
  const shownName = (n) => AX.Names.shown(n, T.olRider);
  // a guest rides the host's track under the host's sky: both become his own settings as soon as the lobby says so. The world is
  // built when the host presses START (lobbyPrep), not on every pick, and the start waits until everyone has it (a track takes 10 s
  // and more). The quality stays his own: it is his machine's. The host's own choices are his track row (pickTrack) and the settings.
  const SKIES = ['violet', 'blue', 'rain'];
  // the weather row's icons, line drawings like the lobby's device marks: the evening sun on the horizon, the clear sun, rain from a cloud
  const WX_SVG = (d) => '<svg class="wx-i" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + d + '</g></svg>';
  const WX_ICON = {
    violet: WX_SVG('<path d="M7 16.5a5 5 0 0 1 10 0"/><path d="M3 16.5h18M8 20h8M12 6.5v2M5.3 9.3l1.4 1.4M18.7 9.3l-1.4 1.4M2.8 13h1.8M19.4 13h1.8"/>'),
    blue: WX_SVG('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>'),
    rain: WX_SVG('<path d="M7.5 14.5h9.2a3.3 3.3 0 0 0 .3-6.6 5 5 0 0 0-9.5-.9 3.8 3.8 0 0 0 0 7.5z"/><path d="M9 17.5l-1 2.5M12.5 17.5l-1 2.5M16 17.5l-1 2.5"/>')
  };
  function lobbyWants() {
    const L = LB(); if (L.status !== 'in' || !L.meta || L.isHost()) return null;
    const h = L.peers[L.host()] || {}, id = L.track();
    return { track: id && AX.TRACKS[id] ? id : null, sky: SKIES.includes(h.sky) ? h.sky : null };
  }
  function takeLobby() {
    const w = lobbyWants(); if (!w) return false; let changed = false;
    if (w.track && w.track !== S.track) { S.track = w.track; changed = true; }
    if (w.sky && w.sky !== S.sky) { S.sky = w.sky; changed = true; }
    if (changed) save(); return changed;
  }
  function followLobby() {
    if (G.state === 'menu') takeLobby();      // (in a race or its results your records go under S.track: backToLobby takes it over then); the world is built at START (lobbyPrep)
  }
  function lobbyMsg(m) {
    if (m.k === 'prep') lobbyPrep(m);
    else if (m.k === 'start') { if (racesIn(m)) startNetRace(m); else startNetWatch(m); }
    else if (m.k === 's' && G.net && m.r === G.net.race && m.f && Array.isArray(m.d)) { const r = remoteFor(m.f), st = AX.unpackState(m.d); if (!G.net.goAt && st.rt > 0) { G.net.goAt = AX.NetRec.goAt(st); if (NE.race === m.r && !NE.startAt) NE.startAt = G.net.goAt; }
      if (G.netRec && !G.netRec.closed && raceOver()) AX.NetRec.close(G.netRec);      // (everyone is in: the recording is done)
      if (G.netRec && G.netRec.race === m.r) AX.NetRec.add(G.netRec, m.f, { name: r.name, bike: AX.BIKES[m.b] ? m.b : r.b.spec.id, mapCol: r.b.mapCol }, st); if (!r.buf.length || st.ts > r.buf[r.buf.length - 1].ts) { r.buf.push(st); if (r.buf.length > 40) r.buf.shift(); } remoteBike(r, AX.BIKES[m.b] ? m.b : (LB().peers[m.f] || {}).bike); }
    else if (m.k === 'fin' && m.f) { if (m.time != null) netFin(m.race, m.at || AX.Online.now()); if (G.net && m.race === G.net.race) { G.net.fins[m.f] = m.time; if (G.state === 'results') showResults(); } }
    else if (m.k === 'end' && G.net && m.race === G.net.race && m.f === LB().host()) netEnd();
    else if (m.k === 'kick') { const L = LB(); if (L.meta && m.id === L.meta.id && m.f && m.f === L.host() && m.f !== L.meta.id) kickedOut(); }      // (only the host kicks)
  }
  // kicked by the host: out of the lobby, with the message (mid-join: once in)
  function kickedOut() {
    const L = LB(); if (L.status === 'joining') { setTimeout(kickedOut, 250); return; }
    if (L.status !== 'in') return;
    leaveLobby(); toast(T.lbKicked, 'warn', 5000);
  }
  // the others on the road: each one a whole bike, fed with the states he sends, drawn 140 ms behind so there is always a pair to blend
  const NET_DELAY = 140, NET_LERP = AX.NET_LERP;      // (the fields blended between two states: js/netrec.js)
  const _tagV = new THREE.Vector3(), _tagC = new THREE.Vector3();
  const hashId = (id) => { let h = 7; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
  /* riding through each other online (there is no contact between players): while you overlap he fades to a ghost, and once you are
     apart he comes back. Each remote bike gets its own see-through copies of its materials (the originals are shared with every other
     bike); they stand in only while he is faded. Glows and flames, which set their own opacity every frame, are left as they are. */
  const FADE_IN = 2.4, FADE_OUT = 3.4, FADE_MIN = 0.28;
  function fadeRemote(vis, a) {
    const on = a < 0.995; let F = vis._fade;
    if (!F) {
      if (!on) return;
      F = vis._fade = { on: false, list: [], mats: [] }; const made = new Map();
      const copy = (m) => {
        if (!m || m.blending === THREE.AdditiveBlending || !(m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return m;
        if (made.has(m)) return made.get(m);
        const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.transparent = true;
        made.set(m, c); F.mats.push([c, m.opacity == null ? 1 : m.opacity]); return c;
      };
      const take = (o) => { if (!o.isMesh || o.isInstancedMesh) return; const fm = Array.isArray(o.material) ? o.material.map(copy) : copy(o.material); if (fm !== o.material) F.list.push([o, o.material, fm]); };
      vis.root.traverse(take); vis.rider.group.traverse(take);
    }
    if (on !== F.on) { F.on = on; for (const [o, orig, fm] of F.list) o.material = on ? fm : orig; }
    if (on) for (const [c, op] of F.mats) c.opacity = op * a;
  }
  /* a rider online leaves his lines on our road too: rear and front, as black as his own game draws them (markR / markF on the wire),
     at the place drawRemotes has put him; on dirt every wheel on the ground presses its rut. Channels of their own (3000 + 2 a rider) */
  function remoteMarks(r, hide) { r.mkT = null; marksFrom(r.b, r.vis, 3000 + r.slot * 2, hide); }      // (hide: the pen up, laid afresh when he is back)
  /* the lines of a rider known only from his states (online, and the replay of an online race): laid along where he was between two
     states that are both in - never where he is only guessed. drawRemotes carries him on along his heading until his next state comes,
     then puts him back on his road; a line laid from there ran in straight pieces with a step at each state, shark's teeth (Benedikt,
     2026-11-30: a colleague's line, 4 states a second with five riders), and from two states that are in, straight with a kink at each.
     Between two states his road is a cubic Hermite curve through both places with both velocities (speed along yaw - slipAngle).
     h.mkT: how far it is laid, in the list's own time (key: 'ts' in ms, sc 0.001 - or 'rt' in s, sc 1); a step every 1/120 s.
     tools/net/remote_marks.check.js */
  const SM = {}, SM_LERP = ['y', 'idx', 'markR', 'markF', 'spin', 'suspR', 'suspF', 'pitch'];
  function smoothMarks(h, vis, list, key, sc, tTo, k) {
    const n = list.length; if (!n || !vis.hx) return;
    const tEnd = Math.min(tTo, list[n - 1][key]); if (!(tEnd >= list[0][key])) return;
    if (h.mkT == null || h.mkKey !== key || tEnd < h.mkT || (tEnd - h.mkT) * sc > 2) { h.mkT = tEnd; h.mkKey = key; G.skid.mark(k, 0, 0, 0, 0); G.skid.mark(k + 1, 0, 0, 0, 0); smoothAt(list, key, sc, tEnd, vis, k); return; }
    const step = 1 / 120 / sc; let t = h.mkT;
    while (t < tEnd) { t = Math.min(tEnd, t + step); smoothAt(list, key, sc, t, vis, k); }
    h.mkT = tEnd;
  }
  function smoothAt(list, key, sc, t, vis, k) {
    let lo = 0, hi = list.length - 1; if (list[hi][key] <= t) lo = hi; else while (hi - lo > 1) { const m = (lo + hi) >> 1; if (list[m][key] <= t) lo = m; else hi = m; }
    const a = list[lo], c = lo + 1 < list.length ? list[lo + 1] : null, s = SM;
    s.crashed = !!a.crashed || !!(c && c.crashed); s.surf = a.surf; s.yaw = a.yaw; s.x = a.x; s.z = a.z; for (const f of SM_LERP) s[f] = +a[f] || 0;
    if (c && !s.crashed && c[key] > a[key] && (c[key] - a[key]) * sc <= 1 && Math.hypot(c.x - a.x, c.z - a.z) < 30) {      // (a gap of over a second, or a jump: as the state says)
      const T = (c[key] - a[key]) * sc, u = (t - a[key]) / (c[key] - a[key]), u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = 3 * u2 - 2 * u3, h11 = u3 - u2;
      const va = (+a.speed || 0) * T, vc = (+c.speed || 0) * T, da = a.yaw - (+a.slipAngle || 0), dc = c.yaw - (+c.slipAngle || 0);
      s.x = h00 * a.x + h10 * va * Math.cos(da) + h01 * c.x + h11 * vc * Math.cos(dc);
      s.z = h00 * a.z + h10 * va * Math.sin(da) + h01 * c.z + h11 * vc * Math.sin(dc);
      // which way he points: along the curve's own direction there, turned by his slip (yaw = heading of travel + slipAngle, as the
      // physics has it) - not his yaw drawn straight from state to state, which puts the rear wheel off his road where he changes curve
      const g00 = 6 * u2 - 6 * u, g10 = 3 * u2 - 4 * u + 1, g01 = 6 * u - 6 * u2, g11 = 3 * u2 - 2 * u;
      const dx = g00 * a.x + g10 * va * Math.cos(da) + g01 * c.x + g11 * vc * Math.cos(dc), dz = g00 * a.z + g10 * va * Math.sin(da) + g01 * c.z + g11 * vc * Math.sin(dc);
      const sa = (+a.slipAngle || 0) + AX.wrapAngle((+c.slipAngle || 0) - (+a.slipAngle || 0)) * u;
      s.yaw = Math.hypot(dx, dz) > 0.5 * T ? Math.atan2(dz, dx) + sa : a.yaw + AX.wrapAngle(c.yaw - a.yaw) * u;      // (standing: as before)
      for (const f of SM_LERP) s[f] += ((+c[f] || 0) - s[f]) * u; if (u >= 0.5) s.surf = c.surf;
    }
    marksFrom(s, vis, k, s.crashed);
  }
  // the lines of a bike drawn from a state (markR / markF as its own game drew them), in channels k and k + 1
  function marksFrom(b, vis, k, hide) {
    const t = G.track;
    if (hide || b.crashed || !vis.hx) { G.skid.mark(k, 0, 0, 0, 0); G.skid.mark(k + 1, 0, 0, 0, 0); return; }
    const sc = vis.scale || 1, hx = vis.hx * sc, cx = Math.cos(b.yaw), sz = Math.sin(b.yaw), idx = Math.round(b.idx) || 0;
    const aR = +b.markR > 0 ? Math.min(1, b.markR) : 0, aF = +b.markF > 0 ? Math.min(1, b.markF) : 0;      // (an older browser sends neither: no lines)
    const mY = (x, z) => (t.roadY ? t.roadY(x, z, idx) : b.y || 0) + 0.031, rx = b.x - cx * hx, rz = b.z - sz * hx, fx = b.x + cx * hx, fz = b.z + sz * hx;
    G.skid.mark(k, rx, rz, 0.032 * sc * (0.9 + 0.3 * aR), aR, mY(rx, rz)); G.skid.mark(k + 1, fx, fz, 0.026 * sc, aF, mY(fx, fz));
    if (b.surf === SURF.DIRT && G.world.dirtFx) {
      const dg = AX.clamp(+b.spin || 0, 0, 1);
      G.world.dirtFx.roll(k, rx, rz, idx, (+b.suspR || 0) < -0.01 || (+b.pitch || 0) < -0.02 ? 0 : 0.26 + 0.5 * dg, 0.07 + 0.035 * dg);
      G.world.dirtFx.roll(k + 1, fx, fz, idx, (+b.suspF || 0) < -0.01 || (+b.pitch || 0) > 0.045 ? 0 : 0.2, 0.06);
    }
  }
  G._fadeRemote = fadeRemote; G._remoteMarks = remoteMarks;      // (for tests in the console)
  /* the bike a rider online is drawn on: the one he says he rides (with every state he sends; an older browser that does not say,
     the lobby's list). It is chosen when he turns up - but that list can still have his last bike then - so it is checked with every
     state, and on a change his model is built anew (once that bike is loaded) */
  function remoteBike(r, id) {
    const spec = AX.BIKES[id]; if (!spec || r.b.spec === spec || r.wantBike === id) return; r.wantBike = id;
    AX.Assets.ensureBike(id).then(() => {
      if (!G.remote || G.remote[r.id] !== r || !G.world || r.wantBike !== id) return;
      const old = r.b, b = new AX.Bike(spec, G.track, { assist: AX.ASSISTS.ai, isPlayer: false, weather: G.player ? G.player.weather : AX.weatherOf(S.sky) }); b.rider = old.rider; b.mapCol = old.mapCol;
      const nv = AX.Models.buildBike(spec, old.rider, { env: G.world.env, rain: G.world.wet, batch: false }); G.world.scene.add(nv.root); if (G.world.styled) AX.PassStyle.tameBike(nv.root);
      nv.root.visible = r.vis.root.visible; nv.rider.group.visible = r.vis.rider.group.visible; AX.Models.disposeBike(r.vis);
      r.vis = nv; r.b = b; r.fadeShown = null; r.wantBike = null;
    });
  }
  G._remoteBike = remoteBike;      // (for tests in the console)
  function remoteFor(id) {
    G.remote = G.remote || {}; let r = G.remote[id]; if (r) return r;
    const peer = LB().peers[id] || {}, spec = AX.BIKES[peer.bike] || AX.BIKES[S.bike], k = 1 + (hashId(id) % (AX.RIDERS.length - 1));
    const rider = Object.assign({}, AX.RIDERS[k], { name: shownName(peer.name || (G.net && G.net.names[id])) });
    const b = new AX.Bike(spec, G.track, { assist: AX.ASSISTS.ai, isPlayer: false, weather: G.player ? G.player.weather : AX.weatherOf(S.sky) }); b.rider = rider;
    const vis = AX.Models.buildBike(spec, rider, { env: G.world.env, rain: G.world.wet, batch: false }); G.world.scene.add(vis.root); if (G.world.styled) AX.PassStyle.tameBike(vis.root); vis.root.visible = false; vis.rider.group.visible = false;
    const tag = document.createElement('div'); tag.className = 'net-tag'; tag.textContent = rider.name; $('hud').appendChild(tag);
    b.mapCol = MAP_COL[Object.keys(G.remote).length % MAP_COL.length];      // one colour each, in the order they turn up (it stays all race)
    r = G.remote[id] = { id, b, vis, buf: [], tag, name: rider.name, slot: Object.keys(G.remote).length };
    if (!AX.Assets.bikeReady(spec.id)) AX.Assets.ensureBike(spec.id).then(() => {      // his bike still loading: drawn again with its model once it is in
      if (!G.remote || G.remote[id] !== r || !G.world || r.b.spec !== spec) return;      // (gone, or on another bike by now: remoteBike)
      const nv = AX.Models.buildBike(spec, rider, { env: G.world.env, rain: G.world.wet, batch: false }); G.world.scene.add(nv.root); if (G.world.styled) AX.PassStyle.tameBike(nv.root);
      nv.root.visible = r.vis.root.visible; nv.rider.group.visible = r.vis.rider.group.visible; AX.Models.disposeBike(r.vis); r.vis = nv; r.fadeShown = null;
    });
    return r;
  }
  function clearRemotes() {
    if (!G.remote) return;
    for (const id in G.remote) { const r = G.remote[id]; AX.Models.disposeBike(r.vis); r.tag.remove(); }
    G.remote = {};
  }
  function netSend() {
    const n = G.net, L = LB(); if (!n || !G.player || G.spectate || L.status !== 'in' || !(G.state === 'countdown' || G.state === 'race' || G.state === 'finished')) return;      // (a spectator sends nothing)
    const now = AX.Online.now(); if (now - n.lastSend < 1000 / L.hz()) return; n.lastSend = now;
    L.send({ k: 's', r: n.race, d: AX.packState(G.player, now, G.raceTime), b: G.player.spec.id });      // (b: the bike you ride, with every state - the lobby's own list of who rides what can lag behind)
  }
  function netRecSelf() {
    const R = G.netRec, p = G.player; if (!R || R.closed || G.spectate || !p || !(G.state === 'race' || G.state === 'finished' || G.state === 'results')) return;
    const now = AX.Online.now(); if (now - G.netRecT < 1000 / LB().hz()) return; G.netRecT = now;
    if (G.state !== 'race' && raceOver()) { AX.NetRec.close(R); return; }      // (everyone is in: the recording is done, whatever screen you are on)
    AX.NetRec.add(R, LB().meta ? LB().meta.id : 'me', { name: AX.Online.me ? AX.Online.me.name : '', bike: S.bike, mapCol: p.mapCol, me: true }, AX.unpackState(AX.packState(p, now, G.raceTime)));
  }
  /* the replay of an online race: every other rider from his recording, at the replay's race time (G.replayT), with his lines */
  function replayRiders(dt) {
    for (const id in (G.remote || {})) {
      const r = G.remote[id], R = r.replay; if (!R) continue;
      const at = AX.NetRec.at(R.hist, G.replayT, r.b), b = r.b;
      if (at === 'before') { r.vis.root.visible = false; r.vis.rider.group.visible = false; remoteMarks(r, true); continue; }
      b.vx = Math.cos(b.yaw) * (b.speed || 0); b.vz = Math.sin(b.yaw) * (b.speed || 0); if (b.rd) { b.rd.x = b.x; b.rd.z = b.z; b.rd.y = b.y; b.rd.h = 0; b.rd.rot = 0; }
      r.vis.root.visible = true; r.vis.rider.group.visible = true; r.tag.style.display = 'none';
      AX.Models.syncBike(r.vis, b, dt, G.time); smoothMarks(r, r.vis, R.hist, 'rt', 1, G.replayT, 3000 + r.slot * 2);      // (his line from his recording, smooth)
    }
  }
  function drawRemotes(dt) {
    const show = G.state === 'countdown' || G.state === 'race' || G.state === 'finished' || G.state === 'results' || G.state === 'paused', p = G.player;
    const tNow = AX.Online.now() - NET_DELAY, W = renderer.domElement.clientWidth, Hh = renderer.domElement.clientHeight;
    for (const id in (G.remote || {})) {
      const r = G.remote[id], q = r.buf, b = r.b;
      if (!show || !q.length || tNow - q[q.length - 1].ts > 5000) { r.vis.root.visible = false; r.vis.rider.group.visible = false; r.tag.style.display = 'none'; remoteMarks(r, true); continue; }
      let i = q.length - 1; while (i > 0 && q[i].ts > tNow) i--;
      const a = q[i], c = q[i + 1]; Object.assign(b, a);
      if (c && c.ts > a.ts && tNow >= a.ts) {
        const k = Math.min(1, (tNow - a.ts) / (c.ts - a.ts));
        if (Math.hypot(c.x - a.x, c.z - a.z) < 30) { for (const f of NET_LERP) b[f] = a[f] + (c[f] - a[f]) * k; b.yaw = a.yaw + AX.wrapAngle(c.yaw - a.yaw) * k; }
      } else if (!c && !a.crashed) {      // nothing newer yet: carry on along the heading for a moment
        const e = Math.min(0.35, Math.max(0, (tNow - a.ts) / 1000)); b.x = a.x + Math.cos(a.yaw) * a.speed * e; b.z = a.z + Math.sin(a.yaw) * a.speed * e;
      }
      b.vx = Math.cos(b.yaw) * (b.speed || 0); b.vz = Math.sin(b.yaw) * (b.speed || 0); if (b.rd) { b.rd.x = b.x; b.rd.z = b.z; b.rd.y = b.y; b.rd.h = 0; b.rd.rot = 0; }      // (no velocity or detached rider on the wire: the viewer's camera and crash pose want them)
      const near = G.state === 'countdown' && p && !G.spectate && Math.hypot(b.x - p.x, b.z - p.z) < 1.6;      // (a browser from before the grid slots puts everyone on pole)
      r.vis.root.visible = !near; r.vis.rider.group.visible = !near;
      if (!near) AX.Models.syncBike(r.vis, b, dt, G.time);
      if (near) remoteMarks(r, true); else smoothMarks(r, r.vis, q, 'ts', 0.001, tNow, 3000 + r.slot * 2);      // (his line: from his states that are in, smooth - not from where he is drawn)
      { const dOv = p && !near && !b.crashed && !p.crashed && !G.spectate ? Math.hypot(b.x - p.x, b.z - p.z) : 99;      // (a spectator has no bike on the road: nobody rides through him)
        r.fadeT = dOv < FADE_IN ? FADE_MIN : dOv > FADE_OUT ? 1 : r.fadeT == null ? 1 : r.fadeT;      // (between the two: as it was, so it does not flicker at the edge)
        r.fade = AX.approach(r.fade == null ? 1 : r.fade, r.fadeT, 2.2, 6, dt);      // out in about a tenth of a second, back over half a second
        if (r.fade !== r.fadeShown) { r.fadeShown = r.fade; fadeRemote(r.vis, r.fade); r.tag.style.opacity = r.fade < 0.995 ? (0.35 + 0.65 * r.fade).toFixed(2) : ''; } }
      _tagV.set(b.x, (b.y || 0) + 2.1, b.z); _tagC.copy(_tagV).applyMatrix4(camera.matrixWorldInverse); _tagV.project(camera);      // (camera space: is he in front of us at all)
      const vis = !near && _tagC.z < -1 && _tagC.z > -160 && Math.abs(_tagV.x) < 1.1 && Math.abs(_tagV.y) < 1.1;
      r.tag.style.display = vis ? '' : 'none';
      if (vis) r.tag.style.transform = 'translate(' + Math.round((_tagV.x + 1) / 2 * W) + 'px,' + Math.round((1 - _tagV.y) / 2 * Hh) + 'px) translate(-50%, -100%)';
    }
    if (G.state === 'race' || G.state === 'finished' || G.state === 'countdown') netTower();
  }
  // where everyone is: finished by time, the rest by how far up the pass they are
  function netOrder() {
    const L = LB(), n = G.net, meId = L.meta ? L.meta.id : 'me', rows = [];
    const ids = new Set(Object.keys(n.names).concat(Object.keys(G.remote || {}), Object.keys(n.fins)));
    if (!G.spectate) ids.add(meId); else ids.delete(meId);      // (watching, you are in no standings)
    for (const id of ids) {
      const peer = L.peers[id], r = G.remote && G.remote[id], last = r && r.buf.length ? r.buf[r.buf.length - 1] : null;
      const fin = n.fins[id] != null ? n.fins[id] : peer && peer.res && peer.res.race === n.race ? peer.res.time : null;
      const me = id === meId && !G.spectate, s = me ? (G.player ? G.player.prog : 0) : last ? last.prog : 0;
      const gone = !me && !peer, inRace = me || (peer && peer.race === n.race && peer.st === 'race') || fin != null;
      if (!inRace && !gone) continue;
      rows.push({ id, me, name: me ? AX.Online.me.name : (peer && peer.name) || n.names[id] || (r && r.name) || '?', pf: me ? L.meta && L.meta.pf : peer ? peer.pf : n.pfs && n.pfs[id], bike: me ? S.bike : (peer && peer.bike), fin, s, gone: gone && fin == null, ok: peer && peer.res && peer.res.race === n.race ? peer.res.ok : undefined });      // (pf: lobbyBadge)
    }
    rows.sort((a, b) => (a.fin != null) !== (b.fin != null) ? (a.fin != null ? -1 : 1) : a.fin != null ? a.fin - b.fin : a.gone !== b.gone ? (a.gone ? 1 : -1) : b.s - a.s);
    return rows;
  }
  function netTower() {
    const now = performance.now(); if (G.netTowerT && now - G.netTowerT < 250) return; G.netTowerT = now;
    let el = $('netTower'); if (!el) { el = document.createElement('div'); el.id = 'netTower'; $('hud').appendChild(el); }
    const rows = netOrder(), lead = rows[0];
    el.innerHTML = rows.map((r, i) => '<div class="' + (r.me ? 'me' : '') + (G.watch && r.id === G.watch ? ' watch' : '') + '"><b>' + (i + 1) + '</b><span>' + escH(r.me ? r.name : shownName(r.name)) + '</span><i>' + (r.fin != null ? AX.formatTime(r.fin) : r.gone ? T.netGone : i === 0 ? '' : Math.round(lead.s - r.s) > 0 ? '−' + Math.round(lead.s - r.s) + ' m' : '') + '</i></div>').join('');
  }
  function netResults() {
    const rows = netOrder(), mine = rows.findIndex((r) => r.me), fin = rows.filter((r) => r.fin != null), lead = fin[0];
    $('resSub').textContent = T.netHead + ' · ' + AX.TRACKS[S.track].name;
    $('resTitle').textContent = rows[mine] && rows[mine].fin != null ? (mine + 1) + '. ' + T.place : '–';
    const any = rows.some((r) => lobbyWins(r));      // (a winner among them: chMark)
    $('resTable').innerHTML = rows.map((r, i) => '<tr class="' + (r.me ? 'me' : '') + '"><td>' + (r.fin != null ? i + 1 : '') + '</td><td>' + named(embMark(lobbyBadge(r)) + chMark(lobbyWins(r), any), r.me ? r.name : shownName(r.name), lobbyCrown(r)) + (r.ok === false ? ' <small>(' + T.netNotCounted + ')</small>' : '') +
      '</td><td class="bk">' + escH((AX.BIKES[r.bike] || { name: '' }).name) + '</td><td class="t">' + (r.fin != null ? (r === lead ? AX.formatTime(r.fin) : '+' + (r.fin - lead.fin).toFixed(3)) : r.gone ? T.netGone : G.net.ended ? T.netDnf : T.netRiding) + '</td></tr>').join('');
    const tf = G.lastFinish, dl = $('resDelta'); if (tf) { dl.textContent = AX.formatTime(tf); dl.classList.add('up'); }
  }
  /* replay: the run just ridden, from its tape, on the player's own bike - the HUD, the cameras and the sound all work as in the run */
  // after your finish: back into the race to watch those still on the road; Esc brings the results back
  function watchRest() {
    const row = netOrder().find((r) => !r.me && r.fin == null && !r.gone); if (!row) return;
    show('results', false); show('hud', true); sound.setDuck(1); G.state = 'finished'; G.watchRest = true;
    G.watch = row.id; G.camInit = false; G.povReset = true;
  }
  function startReplay() {
    const t = G.lastTape; if (!t || !t.snap) return;
    G.skid.clear(); G.smoke.clear(); G.sparks.clear(); if (G.spray) G.spray.clear(); if (G.world && G.world.dirtWear) G.world.dirtWear.reset(); G.ai[0] = null; G.replayEnd = 0;
    G.replay = new AX.Replayer(t, G.player); G.replayT = 0; G.watch = null; G.meMk = null;
    G.replayNet = !!(G.net && G.netRec);      // an online race: the others too, from the recording
    if (G.replayNet) for (const id in G.netRec.riders) {
      const R = G.netRec.riders[id]; if (R.me || !R.hist.length) continue;
      const r = remoteFor(id); r.buf.length = 0; r.replay = R; if (R.bike) remoteBike(r, R.bike); if (R.mapCol) r.b.mapCol = R.mapCol; r.vis.root.visible = false;
      r.fade = r.fadeT = 1; r.fadeShown = 1; fadeRemote(r.vis, 1); r.tag.style.opacity = '';      // (one faded as the race ended is whole again)
    }
    G.state = 'replay'; show('results', false); show('hud', true); show('lights', false); sound.setDuck(1); G.camInit = false;
    banner(T.replay, '', 1.6); setHint(G.replayNet ? 'replayHintNet' : 'replayHint'); $('hint').style.opacity = 1; G.hintT = 4;
    if (G.ghostVis) G.ghostVis.root.visible = false;
  }
  function endReplay() { if (G.state !== 'replay') return; for (const id in (G.remote || {})) { const r = G.remote[id]; if (r.replay) { r.replay = null; r.vis.root.visible = false; r.vis.rider.group.visible = false; remoteMarks(r, true); } } G.replayNet = false; G.watch = null; G.replay = null; G.replayEnd = 0; G.player.finished = true; G.ai[0] = new AX.AIRider(G.player, G.track, 0.82, 5); G.ai[0].react = 0; G.player.assist = AX.ASSISTS.easy; showResults(); }      // (the bike rolls on behind the results as after the run)
  function kicker() { return (G.week ? T.wkKicker.replace('%n', G.week.kw) : S.mode === 'race' ? T.modeRace : T.modeTT) + ' · ' + (G.track ? G.track.name : '') + ' · ' + AX.BIKES[S.bike].name; }
  function togglePause() {
    leavePauseSettings();
    if (G.net && (G.netMenu || G.state === 'race' || G.state === 'countdown' || G.state === 'finished')) {      // a lobby race never stops: the menu lies over it, the race goes on
      G.netMenu = !G.netMenu; show('pause', G.netMenu); sound.setDuck(G.netMenu ? 0.4 : 1);
      if (G.netMenu) pauseMain(0); else G.pauseScr = null;
      return;
    }
    if (G.state === 'race' || G.state === 'countdown') {
      G.prevState = G.state; G.state = 'paused'; show('pause', true); sound.setDuck(0.15); $('pauseSub').textContent = kicker();
      pauseMain(0);
    } else if (G.state === 'paused') { G.pauseScr = null; G.state = G.prevState; show('pause', false); sound.setDuck(1); last = performance.now(); }
  }
  // the pause: resume, the rider aids, the settings (as in the menu), restart / back to the menu
  function pauseMain(sel) {
    G.pauseScr = null; asMode(false); $('pauseH').textContent = G.netMenu ? T.toMenu : T.paused; $('pNote').textContent = ''; $('pauseSub').textContent = kicker() + (G.netMenu ? ' · ' + T.netMenuNote : '');
    LISTS.p.items = [{ label: T.resume, run: togglePause }, { id: 'aids', label: T.assists, run: () => pauseAids(0) }, { label: T.settings, run: () => pauseSettings(0) }].concat(G.net ? [{ label: T.toLobby, run: backToLobby }] : [{ label: T.restart, run: restart }, { label: T.toMenu, run: toMenu }]);
    LISTS.p.sel = sel || 0; renderList(LISTS.p);
  }
  function pauseSettings(sel) {
    G.pauseScr = 'settings'; asMode(false); $('pauseH').textContent = T.settings; $('pauseSub').textContent = kicker();
    LISTS.p.items = settingsRows(true).concat([{ id: 'confirm', label: T.confirm, cls: 'act-go' + (pendingSet() ? ' pend' : ''), pin: true, note: confirmNote(true), run: confirmPauseSettings },
      { id: 'back', label: T.back, cls: 'small', pin: true, note: dropNote, run: backPauseSettings }]);
    LISTS.p.sel = clamp(sel || 0, 0, LISTS.p.items.length - 1); renderList(LISTS.p); noteHold(LISTS.p); listInView(LISTS.p, false);
  }
  /* the rider aids: GARAGE's panel as it is there (aidsPanel), ZURÜCK under it. TC, ABS, WC and the engine brake at once, taped as the
     keys 1-4 tape them (setElec); the camera at once; the level from the next start (levelNext), as the note under it says.
     PA.row: the focused row, SETUP's index (its length: ZURÜCK) */
  const PA = { row: 0 };
  function pauseAids(row) {
    G.pauseScr = 'aids'; if (row != null) PA.row = row; asMode(true); $('pauseH').textContent = T.assists; $('pauseSub').textContent = kicker(); $('pNote').textContent = '';
    const rows = SETUP(), k = (rows[PA.row] || {}).k, el = $('pList');
    LISTS.p.items = []; el.innerHTML = aidsPanel((q) => q === k, { assist: T.assistNext }) + '<div class="m-item small' + (PA.row === rows.length ? ' sel' : '') + '" data-back="1"><span class="lab">' + T.back + '</span></div>';
    setFoot('pKeys', 'nav');
    const f = el.querySelector('.as-row.focus, [data-back].sel'); if (f) f.scrollIntoView({ block: 'nearest' });      // (a small window: the panel scrolls to the focus)
  }
  function asMode(on) { $('pause').classList.toggle('as-mode', on); $('pause').classList.toggle('set-mode', G.pauseScr === 'settings'); $('pPin').innerHTML = ''; if (G.pauseScr !== 'settings') $('pNote').style.minHeight = ''; show('pKeys', on); }      // (set-mode: the settings, whose list scrolls in a low window)
  // a value of the row: the electronics through setElec (live, taped), the level and the camera into the settings
  function pauseAidSet(it, v) { if (S[it.k] !== v) { if (AX.ELEC_MAX[it.k] != null) setElec(it.k, v); else { S[it.k] = v; save(); } } sound.click(); pauseAids(); }
  function pauseAidStep(i, d) { const it = SETUP()[i], j = it.opts.indexOf(curOpt(it)); PA.row = i; pauseAidSet(it, it.opts[(j + d + it.opts.length) % it.opts.length][0]); }
  // its keys, as GARAGE's: Up / Down the rows and ZURÜCK, Left / Right the focused row's value, Enter steps it on (on ZURÜCK: back), Esc back
  function pauseAidsKey(code) {
    const n = SETUP().length, up = code === 'ArrowUp' || code === 'KeyW', down = code === 'ArrowDown' || code === 'KeyS', left = code === 'ArrowLeft' || code === 'KeyA', right = code === 'ArrowRight' || code === 'KeyD';
    if (up || down) { const to = clamp(PA.row + (up ? -1 : 1), 0, n); if (to !== PA.row) { PA.row = to; sound.click(); pauseAids(); } return true; }
    if (code === 'Escape' || code === 'Backspace') { sound.click(); pauseMain(1); return true; }
    if (left || right) { if (PA.row < n) pauseAidStep(PA.row, left ? -1 : 1); return true; }
    if (code === 'Enter' || code === 'Space') { if (PA.row < n) pauseAidStep(PA.row, 1); else { sound.click(); pauseMain(1); } return true; }
    return false;
  }
  // its mouse, as GARAGE's: a field sets its value, the chooser's arrows step it, a click on a bar steps it on; ZURÜCK back
  function pauseAidsClick(e) {
    if (G.pauseScr !== 'aids' || !e.target.closest) return;
    sound.init();
    if (e.target.closest('[data-back]')) { sound.click(); pauseMain(1); return; }
    const oc = e.target.closest('[data-oc]'); if (!oc) return;
    const i = +oc.dataset.oc.split(':')[1], sg = e.target.closest('[data-ov]'), od = e.target.closest('[data-od]'), it = SETUP()[i];
    if (sg) { PA.row = i; pauseAidSet(it, it.opts[+sg.dataset.ov][0]); } else pauseAidStep(i, od ? +od.dataset.od : 1);
  }
  function confirmPauseSettings() { const go = pendingGfx(); MS.gfx0 = null; if (go) resize(); pauseMain(2); }
  function backPauseSettings() { dropGfx(true); pauseMain(2); }
  function leavePauseSettings() { if (G.pauseScr === 'settings') dropGfx(true); }      // the pause closes over the settings (resumed, the results): what was not confirmed is put back, as with BACK
  /* the menu: the garage behind it (js/garage.js), your bike on the stand, the camera at its start. The world of the race (if any) stays
     in memory, not drawn: START on the same track builds nothing (buildWorld), any other track is built at START (the Leitregel) */
  function toMenu(scr) {
    dropStart();      // a START still on its way goes, and its loading screen
    tapeSave(false); levelNext(); G.boardGhost = null; G.net = null; G.spectate = false; clearRemotes(); clearBikes();      // (no physics bike behind the menu)
    G.state = 'menu'; G.netMenu = false; show('pause', false); show('results', false); show('hud', false); show('menu', true); document.body.classList.remove('playing');
    sound.setDuck(0.5); MS.scr = typeof scr === 'string' ? scr : 'main'; MS.tab = AX.MenuNav.START_TAB; MS.row = 'start'; LISTS.m.sel = 0;      // (back on FAHREN, START)
    for (const k in BOARD) if (k.startsWith(S.track + '|')) BOARD[k].t = 0;      // a new time may stand there now
    weekRestore(); WEEK.t = 0;      // (a WOCHE ride: your own track, bike and sky back; the week's list asked again, a time of yours may stand there now too)
    AX.Garage.show(true); orbitHome(); showBike(standBike()); renderMenu();
  }
  // the bike on the stand (standBike: yours, or the week's): at once when its file is in, else the one on show stays until it is (the Leitregel's one exception)
  function showBike(id) {
    if (AX.Garage.setBike(id)) return;
    AX.Assets.ensureBike(id).then(() => {      // (only if it is still the pick: the last pick wins)
      if (G.state !== 'menu' || standBike() !== id) return;
      AX.Garage.setBike(id);
      if ((MS.scr === 'main' || MS.scr === 'lobby') && MS.tab === 'garage') renderMain();      // (its card's loading mark goes)
    });
  }

  // medal times: a fixed percent of the par per bike and track (js/medals.js; pars from the clean AI runs of tools/circuit/ai.check.js); Alien first (Design G)
  function medalTimes(bike, track) { const m = AX.Medals.times(bike, track); return [['a', T.alien, m.a], ['g', T.gold, m.g], ['s', T.silver, m.s], ['b', T.bronze, m.b]]; }

  function showResults() {
    if (G.netMenu) { leavePauseSettings(); G.netMenu = false; G.pauseScr = null; show('pause', false); sound.setDuck(1); }      // (the race's menu was open as you came in)
    const race = S.mode === 'race'; const ord = standings(); const me = ord.indexOf(0);
    $('resSub').textContent = kicker();
    const dl = $('resDelta'); dl.className = 'res-delta'; dl.textContent = ''; $('resMedals').innerHTML = ''; $('resTable').innerHTML = '';
    if (G.net) netResults();
    else if (!race) {
      const tf = G.lastFinish, prev = G.prevBestT;
      $('resTitle').textContent = tf ? AX.formatTime(tf) : '–';
      if (tf) {
        if (!prev) { dl.textContent = T.firstRun; dl.classList.add('new'); }
        else if (tf < prev) { dl.textContent = T.newBest + '  −' + (prev - tf).toFixed(3); dl.classList.add('new'); }
        else { dl.textContent = '+' + (tf - prev).toFixed(3) + '  ' + T.toBest; dl.classList.add('up'); }
        $('resMedals').innerHTML = medalTimes(S.bike, S.track).map(([c, n, mt]) => '<div class="medal ' + c + (tf <= mt ? ' got' : '') + '"><div class="logo">' + AX.Emblem.svg(tierBadge(c), false) + '</div><div class="n">' + n + '</div><div class="t">' + AX.formatTime(mt) + '</div></div>').join('');
      }
    } else {
      $('resTitle').textContent = (me + 1) + '. ' + T.place;
      const lead = G.bikes[ord[0]]; let html = '';
      ord.forEach((bi, r) => {
        const b = G.bikes[bi]; let tm;
        if (r === 0) tm = b.finished ? AX.formatTime(b.finishTime) : '–'; else if (b.finished && lead.finished && (b.finishLap | 0) < (lead.finishLap | 0)) tm = '+' + ((lead.finishLap | 0) - (b.finishLap | 0)) + ' L'; else if (b.finished && lead.finished) tm = '+' + (b.finishTime - lead.finishTime).toFixed(3); else { const dp = lead.prog - b.prog; tm = '+' + (dp / Math.max(20, b.speed)).toFixed(1); }
        html += '<tr class="' + (bi === 0 ? 'me' : '') + '"><td>' + (r + 1) + '</td><td><span class="chip" style="background:' + colOf(b) + '"></span>' + b.rider.name + '</td><td class="t">' + tm + '</td></tr>';
      });
      $('resTable').innerHTML = html;
    }
    if (AX.Photo) AX.Photo.show($('results'), S.lang);
    G.watchRest = false;
    LISTS.r.items = (G.net ? [{ label: T.backLobby, run: backToLobby }].concat(!G.spectate && !raceOver() ? [{ label: T.watchRest, run: watchRest }] : []) : [{ label: T.again, cls: 'big', run: restart }]).concat(!race && G.lastTape && G.lastTape.snap && (!G.net || (!G.spectate && raceOver())) ? [{ label: T.replay, run: startReplay }] : [],
      !race && G.sub && G.sub.state === 'noname' ? [{ label: T.subBtn, run: () => askName(() => submitRun()) }] : [], G.net ? [] : [{ label: T.toMenu, run: () => toMenu() }]);
    LISTS.r.sel = G.state === 'results' ? Math.min(LISTS.r.sel || 0, LISTS.r.items.length - 1) : 0; renderList(LISTS.r);
    G.state = 'results'; renderSub(); show('results', true); show('lights', false); show('hud', false); sound.setDuck(0.45);      // (renderSub once the results are the screen: a moment on them starts as they show)
  }

  /* ------------------------------------------------------------------ menu UI: screens are short lists, driven by keys or mouse */
  // the main screen: its tab (GARAGE / FAHREN) and the focused row's key (AX.MenuNav.rows: track, weather, mode, bike, assist ... cam, laps,
  // players, watch, start, corner); in a lobby kicked holds the ids the host put out of it, kickAsk the one he is asked about (RAUSWERFEN?)
  const MS = { scr: 'main', tab: AX.MenuNav.START_TAB, row: 'start', corner: 0, kicked: new Set(), kickAsk: null };
  const LISTS = { m: { el: 'mList', pin: 'mPin', note: 'mNote', items: [], sel: 0 }, p: { el: 'pList', pin: 'pPin', note: 'pNote', items: [], sel: 0 }, r: { el: 'rList', items: [], sel: 0 } };
  const keyList = (arr) => arr.map(([k, l]) => '<span>' + k.split(' ').map((x) => '<kbd>' + x + '</kbd>').join('') + ' ' + l + '</span>').join('');
  /* a hint row (T.hint, T.nav, T.replayHint ...) for what is in the hands: the keys, or T.<name>Pad with each {action} as the symbol of the
     pad's family */
  function hintHtml(name = 'hint') {
    const pad = G.device === 'pad' && T[name + 'Pad'];
    return keyList(pad ? T[name + 'Pad'].map(([k, l]) => [k.replace(/\{(\w+)\}/g, (m, a) => AX.Pad.glyph(G.pad ? G.pad.family : 'generic', a) || m), l]) : T[name]);
  }
  function setHint(name) { G.hintName = name; $('hint').innerHTML = hintHtml(name); }
  // a menu footer: its hint's name stays on the element (data-hint) so that a changed device or pad family draws it again
  function setFoot(id, name) { const el = $(id); el.dataset.hint = name; el.innerHTML = hintHtml(name); }
  function refreshHints() {
    if (G.hintName) $('hint').innerHTML = hintHtml(G.hintName);
    document.querySelectorAll('#menu [data-hint], #nameBox [data-hint], #pause [data-hint]').forEach((el) => { if (el.innerHTML) el.innerHTML = hintHtml(el.dataset.hint); });
    if (G.state === 'menu' && MS.scr === 'controls') { renderControls(); fitSub(); }      // (the controls page's pad column: the symbols of the pad in the hand)
    if (G.state === 'menu' && $('mMain').classList.contains('shell')) nextFit();      // (the footer's keys for the pad: another height, the next goal's room)
  }
  function activeList() { return G.state === 'menu' ? LISTS.m : G.state === 'paused' || G.netMenu ? LISTS.p : LISTS.r; }
  function curOpt(it) { return it.opts.find((o) => String(o[0]) === String(S[it.k])) || it.opts[0]; }
  // where the pointer is (real moves only): a list drawn again under a pointer that stands still must not take its row as a choice
  const PTR = { x: -1, y: -1 }; for (const t of ['mousemove', 'wheel']) window.addEventListener(t, (e) => { PTR.x = e.clientX; PTR.y = e.clientY; }, { capture: true, passive: true });      // (the wheel too: it says where a pointer stands that has not moved)
  function renderList(L) {
    const el = $(L.el), pin = L.pin && $(L.pin), y = el.scrollTop; el.innerHTML = ''; if (pin) pin.innerHTML = ''; L.nodes = []; L.ptrX = PTR.x; L.ptrY = PTR.y;      // (the pointer as the list is drawn; y: where a list that scrolls stood; pin: the rows under it that do not scroll)
    L.items.forEach((it, i) => {
      const b = document.createElement('div'); b.className = 'm-item' + (it.cls ? ' ' + it.cls : '') + (it.opts ? ' opt' : '') + (i === L.sel ? ' sel' : '');
      if (it.opts) b.innerHTML = '<span class="lab">' + it.label + '</span><span class="val"><i data-d="-1">‹</i><span>' + curOpt(it)[1] + '</span><i data-d="1">›</i></span>';
      else if (it.html) b.innerHTML = it.html;
      else b.innerHTML = '<span class="lab">' + it.label + '</span>' + (it.sub ? '<span class="sub">' + it.sub + '</span>' : '');
      b.onmouseenter = (e) => { if ((e.clientX === L.ptrX && e.clientY === L.ptrY) || (e.clientX === PTR.x && e.clientY === PTR.y)) return; if (L.sel !== i) { L.sel = i; markSel(L); } };      // (the browser says 'entered' when a row is drawn, or scrolled, under a still pointer: that is not the rider pointing at it)
      b.onclick = (e) => { sound.init(); L.sel = i; const d = e.target.dataset && e.target.dataset.d; if (it.opts) changeOpt(it, d ? +d : 1); else activate(it); };
      (it.pin && pin ? pin : el).appendChild(b); L.nodes.push(b);
    });
    el.scrollTop = y; listInView(L, false);      // (drawn anew on every change: it stays where it was, the chosen row whole on screen)
    if (L.note) updateNote(L);
  }
  /* a list taller than its box (the settings in a low window, menu and pause: style.css, after the controls' sheet) scrolls: the keys and the pad
     bring the chosen row into view, calmly (a smooth scroll, only as far as needed, clear of the faded edges); a list drawn again only
     scrolls if the row is not whole on screen. The mouse wheel and touch scroll it as any box; the edges fade where more is hidden */
  function listInView(L, nav) {
    const el = $(L.el), it = (L.nodes || el.children)[L.sel]; listEdges(el);
    if (!it || it.parentNode !== el || el.scrollHeight <= el.clientHeight + 1) return;      // (a pinned row is always on screen)
    const b = el.getBoundingClientRect(), r = it.getBoundingClientRect(), k = b.height / el.clientHeight || 1;      // (k: screen px per px of the list - it may be zoomed)
    const pad = nav ? Math.min(r.height * 0.9, b.height * 0.22) : 0;
    let d = 0; if (r.top < b.top + pad) d = r.top - b.top - pad; else if (r.bottom > b.bottom - pad) d = r.bottom - b.bottom + pad;
    if (Math.abs(d) >= 1) el.scrollTo({ top: el.scrollTop + d / k, behavior: nav ? 'smooth' : 'auto' });
  }
  /* the note under the settings as tall as the longest of them (at most a fifth of the window, in a low one less): the panel and its list keep their height
     row by row, they do not jump as the notes change. A longer one in a low window still grows */
  function noteHold(L) {
    const n = $(L.note); if (!n) return; n.style.minHeight = '';
    let h = 0; for (const it of L.items) { const t = it.note; n.textContent = typeof t === 'function' ? t() : (t || ''); h = Math.max(h, n.offsetHeight); }
    const k = n.getBoundingClientRect().height / (n.offsetHeight || 1) || 1;      // (screen px per px of the note: the panel is zoomed)
    n.style.minHeight = Math.min(h, innerHeight * (innerHeight < 560 ? 0.15 : 0.2) / k) + 'px'; updateNote(L);
  }
  function listEdges(el) { const on = el.scrollHeight > el.clientHeight + 1; el.classList.toggle('up', on && el.scrollTop > 1); el.classList.toggle('down', on && el.scrollTop + el.clientHeight < el.scrollHeight - 1); }
  function markSel(L) { (L.nodes || Array.from($(L.el).children)).forEach((c, i) => c.classList.toggle('sel', i === L.sel)); if (L.note) updateNote(L); }
  function updateNote(L) { L = L || LISTS.m; const it = L.items[L.sel]; const n = it && it.note; $(L.note).textContent = typeof n === 'function' ? n() : (n || ''); }
  function changeOpt(it, d) {
    const i = it.opts.indexOf(curOpt(it)), o = it.opts[(i + d + it.opts.length) % it.opts.length];
    if (it.before) it.before(); if (it.set) it.set(o[0]); else { S[it.k] = o[0]; save(); } sound.click(); if (it.after) it.after();
    if (G.state === 'paused' || G.netMenu) { if (G.pauseScr === 'settings') pauseSettings(LISTS.p.sel); } else renderMenu();
  }
  function activate(it) { sound.click(); it.run(); }
  function navKey(code) {
    if (G.state === 'menu' && (MS.scr === 'main' || MS.scr === 'lobby')) return mainKey(code);
    if (G.state === 'menu' && PAGES[MS.scr]) return pageKey(code);
    if ((G.state === 'paused' || G.netMenu) && G.pauseScr === 'aids') return pauseAidsKey(code);
    const L = activeList(), n = L.items.length; if (!n) return false;
    const horiz = L === LISTS.r, it = L.items[L.sel];
    const up = code === 'ArrowUp' || code === 'KeyW' || (horiz && (code === 'ArrowLeft' || code === 'KeyA'));
    const down = code === 'ArrowDown' || code === 'KeyS' || (horiz && (code === 'ArrowRight' || code === 'KeyD'));
    if (G.state === 'menu' && MS.scr === 'controls' && (up || down)) { const c = $('mControls'); c.scrollBy({ top: (up ? -1 : 1) * c.clientHeight * 0.3, behavior: 'smooth' }); return true; }      // (the controls' sheet, scrolling in a small window: its only row is ZURÜCK)
    if (up || down) { L.sel = (L.sel + (up ? -1 : 1) + n) % n; markSel(L); if (!horiz) listInView(L, true); sound.click(); return true; }
    if (!horiz && it.pin && (code === 'ArrowLeft' || code === 'KeyA' || code === 'ArrowRight' || code === 'KeyD')) { const j = L.sel + (code === 'ArrowLeft' || code === 'KeyA' ? -1 : 1); if (L.items[j] && L.items[j].pin) { L.sel = j; markSel(L); sound.click(); } return true; }      // (CONFIRM and BACK side by side)
    if (!horiz && it.opts && (code === 'ArrowLeft' || code === 'KeyA' || code === 'ArrowRight' || code === 'KeyD')) { changeOpt(it, code === 'ArrowLeft' || code === 'KeyA' ? -1 : 1); return true; }
    if (code === 'Enter' || code === 'Space') { if (it.opts) changeOpt(it, 1); else activate(it); return true; }
    if (code === 'Escape' || code === 'Backspace') {
      if (G.state === 'menu') {
        if (MS.scr === 'main') return false;
        sound.click(); goBack(); return true;
      }
      if (G.state === 'paused' || G.netMenu) { if (G.pauseScr === 'settings') { sound.click(); backPauseSettings(); } else togglePause(); return true; }
      if (G.state === 'results') { if (G.net) backToLobby(); else toMenu(); return true; }
    }
    return false;
  }
  /* the menu: one main screen (track, bike, mode, START); a mode's page holds its settings; settings and controls hang off the corner.
     Esc goes back to the main screen. */
  const UP = { tt: 'main', week: 'main', friends: 'main', settings: 'main', controls: 'main' };
  const menuHome = () => (inLobby() ? 'lobby' : 'main');      // (the settings and controls are opened from the lobby's corner too: back there)
  function goScr(s) {
    const from = MS.scr; MS.scr = s;
    if (from === 'settings' && s !== 'settings') dropGfx();
    if (AX.Online.Lobbies) AX.Online.Lobbies.browse(s === 'friends');      // (the public lobbies' channel only while ONLINE is open)
    if (s === 'main') { if (from === 'settings' || from === 'controls') MS.row = 'corner'; else if (UP[from] === 'main') { MS.tab = 'fahren'; MS.row = 'mode'; } else MS.row = 'start'; }      // (back where you were: the corner, or the mode row on FAHREN)
    if (s === 'tt' || s === 'week' || s === 'friends') { S.pick = s; save(); MS.prow = 0; MS.pcol = {}; }
    if (s === 'lobby' && (from === 'settings' || from === 'controls')) MS.row = 'corner';      // (back from the corner's settings or controls: the corner, its item, the tab as it was)
    else if (s === 'lobby') { MS.tab = AX.MenuNav.START_TAB; MS.row = 'start'; }      // (the lobby: on FAHREN, START for the host, READY for a guest - from whichever tab it was opened)
    LISTS.m.sel = 0;
    renderMenu();
  }
  /* ---- the main screen */
  const modesOn = () => ['tt', 'week', 'race'].concat(AX.Online.up !== false ? ['friends'] : []);      // (not known yet counts as online: a stored choice stays)
  const modeLabel = (m) => ({ tt: T.modeTT, week: T.modeWeek, race: T.modeRace, friends: T.friendsShort })[m];
  const openLegal = (page) => window.open(page, '_blank', 'noopener');      // (a new tab: the game keeps running as it is)
  /* where players reach Benedikt, and his Impressum: fill in the real Discord invite (https://discord.gg/...), the contact address
     (name@domain), the donation page (https://ko-fi.com/...) and the game's own address (the domain, no https://, e.g. apexmoto.de: it is
     printed on the photo point's pictures, js/photo.js) here - nowhere else - when the game is ready (LAUNCH_CHECKLIST.md). Empty: not
     filled in yet, and that link is not shown at all (the footer's lgDis / lgMail / lgDon stay hidden, the settings page leaves the item
     out, the results screen has no SPENDEN, a photo carries no address) - no dead link goes out.
     tools/ui/legal.check.mjs checks both ways (APEX._contact) and warns while one is empty */
  const CONTACT = { site: 'apex-moto.online', donate: '', discord: '', mail: 'apex.moto.game@gmail.com', impressum: 'impressum.html' };
  AX.CONTACT = CONTACT;
  const openMail = () => { location.href = 'mailto:' + CONTACT.mail; };
  // the corner alone: [label, run, id, html before the label (the name: your emblems, once the server has said them)]. Settings and controls are
  // the lobby's corner too (lobbyCorner); the name and the transfer link are not (a new name or player under a live presence would put the lobby out of step)
  function cornerItems() {
    const O = AX.Online, it = [[T.settings, () => goScr('settings'), 'settings'], [T.controls, () => goScr('controls'), 'controls']];
    if (O.up) it.push([O.hasName() ? T.nameShort + ' · ' + O.me.name : T.nameSet, () => askName(() => { for (const k in BOARD) BOARD[k].t = 0; renderMenu(); }), 'name', O.hasName() ? (mineBadge() ? embMark(mineBadge()) : '') + chMark(ownWins(), ownWins() >= 1) : '']);
    if (O.up && O.hasName()) it.push([T.trItem, copyTransfer, 'transfer']);
    return it;
  }
  // the profile's link to carry the player to another device: copied, with the warning that it is a key
  function copyTransfer() {
    const l = AX.Online.transferLink(), warn = () => toast(T.trWarn, 'warn', 5000), by_hand = () => showLink(l);      // (never in a toast: it is a key)
    try { navigator.clipboard.writeText(l).then(warn, by_hand); } catch (e) { by_hand(); }
  }
  /* FAHREN's track card: one big card, the chosen track alone - its name and count between the chevrons, the route and its picture
     side by side, length, height (a circuit: from its lowest to its highest point; an open road: the climb, +N m), your best, the top 3.
     A guest sees the host's track, locked, with the note */
  function trackCardMain(id) {
    const d = AX.TRACKS[id], tr = thumbTrack(id), len = tr.open ? (tr.finishS - (tr.startS || 0)) : tr.length, lk = hostPicks(), pic = trackPic(id), best = ownBest(id), line = trackStory(id, 'line');
    const span = tr.open ? '+' + Math.round(tr.py[tr.finishIdx] - tr.py[tr.startIdx]) + ' m' : tr.py ? Math.round(Math.max(...tr.py) - Math.min(...tr.py)) + ' m' : '–';
    const fact = (k, v) => '<div><span>' + k + '</span><b>' + v + '</b></div>';
    return '<div class="tk-card' + (lk ? ' locked' : '') + '" data-track="' + id + '">' +
      '<div class="tk-head">' + CHEV[0] + '<div class="tk-name">' + cardTitle(d.name) + '<span class="tk-count">' + (MENU_TRACKS.indexOf(id) + 1) + ' / ' + MENU_TRACKS.length + '</span></div>' + CHEV[1] + '</div>' +
      (line ? '<div class="tk-line">' + escH(line) + '</div>' : '') +
      '<div class="tk-vis"><div class="tk-map"><canvas data-map="' + id + '" width="320" height="320"></canvas></div>' + (pic ? '<img class="tk-img" src="' + pic + '" alt="">' : '<div class="tk-img ph"></div>') + '</div>' +
      '<div class="tk-facts">' + fact(T.length, (len / 1000).toFixed(1) + ' km') + fact(T.climb, span) + fact(T.yourBest, best ? AX.formatTime(best) : '–') + '</div>' +
      '<div class="tk-next">' + nextGoal(id) + '</div>' + cardBoard(id) + (lk ? '<i class="lock-note">' + T.hostPicks + '</i>' : '') + '</div>';
  }
  /* the next medal with the chosen bike on this track (Design G): from your best with it - this browser's records (dry and wet: a tier does not
     depend on the weather) or the server's (AX.Online.mine.bests, either weather), the fastest - the seconds still to find, rounded up to a tenth;
     no time yet: Bronze and its time; at Alien: nothing (the line keeps its height). The bike's short name first: the card shows no bike, and its
     best is any bike's */
  function nextGoal(id) {
    const m = AX.Online.mine, sv = m && m.bests && m.bests[id] && m.bests[id][S.bike], time = (x) => (Number.isFinite(x) && x > 0 ? x : Infinity);
    const t = Math.min(...['dry', 'wet'].map((w) => time((loadRec(id, S.bike, w) || {}).t)), time(sv)), n = AX.Medals.next(S.bike, id, t);
    if (!n) return '';
    const md = '<b class="tn-' + n.tier + '">' + medalName(n.tier) + '</b>';
    return '<i>' + bikeShort(S.bike) + ' · </i>' + (t < Infinity ? T.toNext.replace('%g', Math.max(0.1, Math.ceil((t - n.time) * 10 - 1e-6) / 10).toFixed(1)) : T.firstAt.replace('%t', AX.formatTime(n.time).slice(0, -2))).replace('%m', md);
  }
  // your best on a track: on this device with any bike (in the chosen weather, as the records are kept), or your place on the board if faster
  function ownBest(id) {
    const t = AX.BIKE_ORDER.map((b) => loadRec(id, b)).filter((r) => r && r.t).map((r) => r.t), B = boardOf(id, 'all').j;
    if (B && B.me && B.me.time) t.push(B.me.time);
    return t.length ? Math.min(...t) : null;
  }
  // the route on the card's canvas: the line with its shadow, the start (and an open road's finish) marked as on the minimap
  function drawRoute(cv) {
    const t = thumbTrack(cv.dataset.map), n = cv.width, c = cv.getContext('2d');
    trackPath(c, t, n, n * 0.08, n * 0.034, 'rgba(0,0,0,0.3)'); routeMarks(c, t, trackPath(c, t, n, n * 0.08, n * 0.012, 'rgba(243,239,230,0.95)'), n / 220);
  }
  /* the track pictures (assets/tracks/<id>.webp, rendered from the game): only the tracks listed here have one, so a file that is not
     there is never asked for (no 404 in the console); they load with the menu, and until a picture is in its card shows a quiet placeholder */
  const TRACK_PICS = ['pass', 'waldring', 'waldmoto', 'capovento', 'mesaroja', 'kesselberg', 'oberjoch'];      // (all 7, tools/ui/trackshots.mjs)
  const PIC_V = (() => { const sc = document.currentScript, m = sc && /[?&]v=([^&]+)/.exec(sc.src); return m ? '?v=' + m[1] : ''; })();
  const PICS = {};      // id -> 'load' | 'ok' | 'none' (its file failed: the placeholder stays)
  function trackPic(id) {
    if (!TRACK_PICS.includes(id)) return null;
    const url = 'assets/tracks/' + id + '.webp' + PIC_V;
    if (!PICS[id]) {
      PICS[id] = 'load'; const im = new Image();
      im.onload = () => { PICS[id] = 'ok'; if (G.state === 'menu' && (MS.scr === 'main' || MS.scr === 'lobby') && MS.tab === 'fahren' && shownTrack() === id) renderMain(); };
      im.onerror = () => { PICS[id] = 'none'; };
      im.src = url;
    }
    return PICS[id] === 'ok' ? url : null;
  }
  // the chosen track's top 3 (who you have to beat) and your place below them if you are further down; offline a note; loading: empty lines (no jump)
  function cardBoard(id) {
    const e = boardOf(id, 'all'), B = e.j, line = (cls, a, b, c) => '<div class="' + cls + '"><b>' + a + '</b><span>' + b + '</span><i>' + c + '</i></div>';
    let h = '';
    if (B) {
      const meLine = B.me && B.me.place > 3, any = B.rows.slice(0, 3).some((r) => rowWins(r, e)) || !!(meLine && ownLineWins(e));      // (a winner shown: chMark)
      h = B.rows.slice(0, 3).map((r) => line('tb-row' + (r.me ? ' me' : ''), r.place, named(embMark(rowBadge(r, e)) + chMark(rowWins(r, e), any), r.name, rowCrown(r, e)), AX.formatTime(r.time))).join('') || '<div class="tb-empty">' + T.emptyB + '</div>';
      if (meLine) h += line('tb-me', T.youMark + ' · ' + B.me.place, embMark(ownBadge(e)) + chMark(ownLineWins(e), any), AX.formatTime(B.me.time));
      const w = B.rec && B.rec.wet;      // (the wet record, when it is not among the 3: its holder is named nowhere else on the card)
      if (w && typeof w.name === 'string' && Number.isFinite(w.time) && !B.rows.slice(0, 3).some((r) => r.runId === w.runId)) h += line('tb-rec', crownMark('wet'), T.recWetLine + ': ' + escH(w.name), AX.formatTime(w.time));
    } else if (e.err) h = '<div class="tb-empty">' + T.offline + '</div>';
    else h = '<div class="tb-row ph"></div>'.repeat(3);
    return '<div class="tb">' + h + '</div>';
  }
  /* WOCHE's card (FAHREN's left column with WOCHE chosen, alone): the week w on show (weekNow) - its KW (a test week says so) over its track's
     name, the route and the picture, the facts bike, weather and the time to the change ([data-wk-left]: weekTick), the week before at its foot.
     The track card's insides in a card of its own (.wk-card, no row): nothing on it to pick, and the swipe, the slide and nextFit never see it */
  const trackName = (id) => escH((AX.TRACKS[id] || { name: id || '' }).name), bikeName = (id) => escH((AX.BIKES[id] || { name: id || '' }).name), skyWord = (k) => T['wx' + SKIES.indexOf(k)] || '';      // (a week's track and bike by name, its sky's word)
  function weekCardMain(w) {
    weekOf();      // (the server's answer, by its 30 s rule)
    const c = w.combo, pic = trackPic(c.track), fact = (k, v, at) => '<div><span>' + k + '</span><b' + (at || '') + '>' + v + '</b></div>';
    return '<div class="wk-card"><div class="tk-head"><div class="tk-name"><div class="wk-kw">' + T.wkKw.replace('%n', w.kw) + (w.test ? '<i class="wk-test">' + T.wkTest + '</i>' : '') + '</div>' + cardTitle((AX.TRACKS[c.track] || { name: c.track }).name) + '</div></div>' +
      '<div class="tk-vis"><div class="tk-map">' + (AX.TRACKS[c.track] ? '<canvas data-map="' + c.track + '" width="320" height="320"></canvas>' : '') + '</div>' + (pic ? '<img class="tk-img" src="' + pic + '" alt="">' : '<div class="tk-img ph"></div>') + '</div>' +
      '<div class="tk-facts">' + fact(T.wkBike, bikeName(c.bike)) + fact(T.wkSky, skyWord(c.sky)) + fact(T.wkChange, weekLeft(w), ' data-wk-left') + '</div>' + weekPrevCard(w) + '</div>';
  }
  // its foot: the week before - its winner (SIEGER KW n: his emblem big, name, time, that week's track · bike · weather), no winner, the
  // season's first week, a test week's note; without the week's list what keeps it away (weekMsg)
  function weekPrevCard(w) {
    const j = weekList(w), note = (t) => '<div class="wk-prev"><div class="wk-note">' + t + '</div></div>';
    if (!j) return note(weekMsg());
    if (w.test) return note(T.wkTestNote);
    if (w.index === 0) return note(T.wkFirstWeek);
    const p = j.prev, x = p && p.winner, c = (p && p.combo) || {}; if (!x) return note(T.wkNoWinner);
    return '<div class="wk-prev"><div class="wk-pk">' + T.wkPrev.replace('%n', p.kw) + '</div><div class="wk-win">' + (AX.Champ ? AX.Champ.svg(winsOf(x.wins) || 1) : '') +
      '<div class="wk-wt"><div class="wk-wn"><b>' + escH(x.name) + '</b><span>' + AX.formatTime(x.time) + '</span></div><i>' + [trackName(c.track), bikeName(c.bike), skyWord(c.sky)].join(' · ') + '</i></div></div></div>';
  }
  /* the bike from the side, for its card: drawn once per bike with a renderer of its own (transparent, 720 x 360: twice what the card shows at 1280, so sharp up to 2560), then kept as a picture */
  const PROFILES = {};
  function bikeProfile(id) {
    const p = PROFILES[id]; if (p) return p === 'none' ? null : p;
    if (!MS.profT) MS.profT = setTimeout(makeProfiles, 60);
    return null;
  }
  function makeProfiles() {
    MS.profT = null; let r = null;
    try {
      const W = 720, Hh = 360; r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
      r.setPixelRatio(1); r.setSize(W, Hh, false); r.outputEncoding = THREE.sRGBEncoding; r.toneMapping = THREE.ACESFilmicToneMapping; r.setClearColor(0x000000, 0);
      const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(16, W / Hh, 0.1, 100);
      scene.add(new THREE.HemisphereLight(0xfff1e0, 0x30343c, 1.15));
      const key = new THREE.DirectionalLight(0xffffff, 1.7); key.position.set(3, 5, 7); scene.add(key);
      const rim = new THREE.DirectionalLight(0xffd29a, 0.9); rim.position.set(-5, 3, -4); scene.add(rim);
      for (const id of AX.BIKE_ORDER) {
        if (PROFILES[id] || !AX.Assets.bikeReady(id)) continue;      // (a bike still loading gets its picture when it is in)
        const vis = AX.Models.buildBike(AX.BIKES[id], AX.RIDERS[0], { env: null, batch: false });
        const rg = vis.rider.group; if (rg.parent) rg.parent.remove(rg);      // the bike alone
        scene.add(vis.root); vis.root.updateMatrixWorld(true);
        const box = new THREE.Box3();      // the solid, visible parts only (not the ground shadow, not hidden effects)
        (function add(o) { if (!o.visible) return; if (o.isMesh && o.material && !o.material.transparent) box.union(new THREE.Box3().setFromObject(o)); for (const ch of o.children) add(ch); })(vis.root);
        const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
        const dist = (Math.max(sz.x / cam.aspect, sz.y) / 2) / Math.tan(cam.fov * Math.PI / 360) * 1.12;
        cam.position.set(c.x, c.y + sz.y * 0.12, c.z + dist); cam.lookAt(c);      // from the side: the bike faces right
        r.render(scene, cam); PROFILES[id] = r.domElement.toDataURL('image/png');
        AX.Models.disposeBike(vis);
      }
    } catch (e) { console.warn('bike profiles', e); for (const id of AX.BIKE_ORDER) if (!PROFILES[id]) PROFILES[id] = 'none'; }
    if (r) { r.dispose(); if (r.forceContextLoss) r.forceContextLoss(); }
    if (G.state === 'menu' && MS.scr === 'main') renderMain();
  }
  /* GARAGE's bike card: one big card, the chosen bike alone - its name and count between the chevrons, its class and engine, its
     side view small (the big picture is the bike on the stand), SPEED / ACCELERATION / TORQUE / HANDLING as bars of one length (de: GESCHWINDIGKEIT / BESCHLEUNIGUNG / DREHMOMENT / HANDLING). While its file is still
     coming (the stand keeps the old bike: showBike) the card says so (.loading) */
  // a bike's class, engine and power in the chosen language (the bike data writes a single as '1 Zyl.')
  // the card's bars as icons (Benedikt: icons instead of words; the word is the icon's title): a speedometer, a forward rush, a
  // twisting arrow round an axle (torque), a bend
  const BAR_SVG = (d) => '<svg class="bar-i" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + d + '</g></svg>';
  const BAR_ICON = {
    speed: BAR_SVG('<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4.5-4.5"/><circle cx="12" cy="16" r="1.2" fill="currentColor"/><path d="M6.3 10.3l1 1M12 7.5v1.4M17.7 10.3l-1 1"/>'),
    accel: BAR_SVG('<path d="M5 7l5 5-5 5M12 7l5 5-5 5"/><path d="M19.5 7v10"/>'),
    torque: BAR_SVG('<circle cx="12" cy="12" r="2"/><path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M17.3 3.6l-.35 3.45 3.45.35"/>'),
    agility: BAR_SVG('<path d="M6 20c0-5 12-4 12-9S9 6 9 4"/><path d="M6.5 6.5L9 4l2.5 2.5"/>')
  };
  const RIDER_KG = 75;      // (the bike data's mass is bike and rider: the card shows the bike alone)
  const bikeKind = (s) => s.cls + ' · ' + s.engineLabel.replace('1 Zyl.', T.oneCyl) + ' · ' + s.power + ' kW · ' + Math.round(s.mass - RIDER_KG) + ' kg';
  function bikeCardMain(id) {
    const s = AX.BIKES[id], st = s.stats || {}, im = bikeProfile(id), L = AX.BIKE_ORDER, wait = !AX.Assets.bikeReady(id);
    return '<div class="bk-card' + (wait ? ' loading' : '') + '" data-bike="' + id + '">' +
      '<div class="tk-head">' + CHEV[0] + '<div class="bk-name">' + cardTitle(s.name) + '<span class="bk-count">' + (L.indexOf(id) + 1) + ' / ' + L.length + '</span></div>' + CHEV[1] + '</div>' +
      '<div class="bk-kind">' + escH(bikeKind(s)) + '</div>' +
      '<div class="bk-vis">' + (im ? '<img class="bk-side" src="' + im + '" alt="">' : '<div class="bk-side ph"></div>') + (wait ? '<i class="bk-load">' + T.bkLoading + '</i>' : '') + '</div>' +
      '<div class="bk-bars">' + [['speed', st.speed], ['accel', st.accel], ['torque', st.torque], ['agility', st.agility]].filter((q) => q[1] != null)
        .map((q) => '<span title="' + T[q[0]] + '" aria-label="' + T[q[0]] + '">' + BAR_ICON[q[0]] + '</span><b style="--v:' + Math.round(q[1] * 100) + '%"></b>').join('') + '</div>' +
      (s.credit ? '<div class="bk-credit">' + escH(s.credit[S.lang] || s.credit.en) + '</div>' : '') + '</div>';      // (a bike from someone else's model: its credit line, CREDITS.md)
  }
  // big chevrons either side of a card's name: there is more to the left and to the right
  const cardTitle = (name) => '<h3 style="--ch:' + Array.from(name).length + '">' + escH(name) + '</h3>';      // (its letters: a long name a little smaller, style.css)
  const CHEV = [-1, 1].map((d) => '<div class="mm-chev" data-step="' + d + '"><svg viewBox="0 0 24 48" width="26" height="52"><polyline points="' + (d < 0 ? '18,4 6,24 18,44' : '6,4 18,24 6,44') + '" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></div>');
  // the bike's settings (GARAGE's right column): one row each, ← → or Enter or a click changes the value; the keys are the rows' keys
  /* the rider aids and the camera as rows, one definition for both places: GARAGE's panel and the pause's (aidsPanel) */
  const SETUP = () => [
    { k: 'assist', label: T.asPreset, opts: [['easy', T.a0], ['sport', T.a1], ['pro', T.a2]], after: () => { Object.assign(S, AX.ELEC_PRESET[S.assist]); save(); } },
    { k: 'tc', label: T.eTC, opts: [[0, T.eOff], [1, '1'], [2, '2'], [3, '3']] },
    { k: 'abs', label: T.eABS, opts: [[0, T.eOff], [1, T.eFront], [2, T.eCorner]] },
    { k: 'wc', label: T.eWC, opts: [[0, T.eOff], [1, '1'], [2, '2'], [3, '3']] },
    { k: 'eb', label: T.eEB, opts: [[1, T.eStrong], [2, T.eMid], [3, T.eWeak]] },
    { k: 'cam', label: T.camera, opts: [['chase', T.c0], ['pole', T.c4], ['pov', T.c1], ['chest', T.c3], ['tv', T.c2]] }];
  function cycleSetup(i, d, list) { const it = (list || SETUP())[i]; if (!it) return; const j = it.opts.indexOf(curOpt(it)); setOpt(it, it.opts[(j + d + it.opts.length) % it.opts.length][0]); }
  function setOpt(it, v) { S[it.k] = v; save(); sound.click(); if (it.after) it.after(); renderMain(); }
  /* a panel of settings, GARAGE's look: a title, a row each - its label above one bar, every bar as wide as the panel and split into fields of
     one width (a click on a field sets it); the camera as a chooser ‹ VERFOLGER › set apart (five values do not fit one bar).
     kind: 'aids' (SETUP: GARAGE's and the pause's) or 'race' (RACESET: FAHREN with RENNEN chosen); data-oc: kind and the row's index in
     its list; data-od: a chooser arrow's step. focus(k): the focused row (the menu's row); note: a line under a row's bar, by its key
     (the pause: the level waits for the next start) */
  function setPanel(kind, title, list, focus = onRow, note = {}) {
    const rows = list.map((it, i) => { const cur = curOpt(it), f = focus(it.k) ? ' focus' : '';
      if (it.k === 'cam') return '<div class="mm-row as-row as-cam' + f + '" data-row="cam"><div class="lab">' + it.label + '</div><div class="as-pick" data-oc="' + kind + ':' + i + '">' +
        ASCHEV[0] + '<b>' + cur[1] + '</b>' + ASCHEV[1] + '</div></div>';
      return '<div class="mm-row as-row' + f + '" data-row="' + it.k + '"><div class="lab">' + it.label + '</div><div class="seg" data-oc="' + kind + ':' + i + '" style="--n:' + it.opts.length + '">' +
        it.opts.map((o, j) => '<span class="' + (o === cur ? 'on' : '') + '" data-ov="' + j + '">' + o[1] + '</span>').join('') + '</div>' + (note[it.k] ? '<div class="as-note">' + note[it.k] + '</div>' : '') + '</div>'; });
    return '<div class="as-panel" data-k="' + kind + '"><div class="as-title">' + title + '</div>' + rows.join('') + '</div>';
  }
  const aidsPanel = (focus, note) => setPanel('aids', T.assists, SETUP(), focus, note);
  const ASCHEV = [-1, 1].map((d) => '<span class="as-chev" data-od="' + d + '"><svg viewBox="0 0 12 24" width="10" height="20"><polyline points="' + (d < 0 ? '9,3 3,12 9,21' : '3,3 9,12 3,21') + '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>');
  // the race's own settings: FAHREN's panel with RENNEN chosen (no laps on an open road)
  const RACESET = () => (!thumbTrack(S.track).open ? [{ k: 'laps', label: T.laps, opts: [[1, '1'], [2, '2'], [3, '3'], [5, '5'], [10, '10']] }] : []).concat([
    { k: 'opp', label: T.opponents, opts: [[3, '3'], [5, '5'], [7, '7'], [9, '9']] }, { k: 'diff', label: T.difficulty, opts: [[0, T.d0], [1, T.d1], [2, T.d2], [3, T.d3]] }]);
  /* a mode's page, drawn like the main screen: its rows (buttons), the same START, a back arrow top left */
  const PAGES = { tt: 1, week: 1, friends: 1 };
  function pageRows(scr) {
    if (scr === 'friends') return onlineRows();
    if (scr === 'week') return [];      // (WOCHE's page: its list and START)
    const B = boardOf(S.track, 'all').j || {}, top = B.rows && B.rows[0], ahead = B.me && B.me.place > 1 && B.rows ? B.rows.find((r) => r.place === B.me.place - 1) : null, it = [];
    if (top && !(B.me && B.me.place === 1)) it.push({ label: T.raceRec + ' · ' + escH(top.name) + wetMark(top), run: () => raceGhost(top) });
    if (ahead && ahead !== top) it.push({ label: T.raceNext.replace('%n', ahead.place) + ' · ' + escH(ahead.name) + wetMark(ahead), run: () => raceGhost(ahead) });
    return it.length ? [{ items: it }] : [];
  }
  /* ONLINE (design F): MIT CODE BEITRETEN, the filters (track, weather: Enter / a click steps through ALLE and each; free places,
     waiting: on / off), then a row per public lobby you can join - full ones are drawn below them, not rows; none at all: a row that
     opens a public lobby of your own. The big button opens a private one (mainStart) */
  const OLF = { track: null, sky: null, free: false, waiting: false };
  const olStep = (list, v) => { const l = [null].concat(list), i = l.indexOf(v); return l[(i + 1) % l.length]; };
  function onlineLists() {
    const D = AX.Online.Lobbies, all = AX.LobbyList.sort(D ? D.list(T.olRider) : []), shown = AX.LobbyList.filter(all, OLF);
    return { all, shown, open: shown.filter((e) => !AX.LobbyList.full(e)), full: shown.filter((e) => AX.LobbyList.full(e)) };
  }
  function onlineRows() {
    const re = () => renderMain(), { all, open } = onlineLists();
    const rows = [{ items: [{ label: T.olCode, run: () => askCode((c) => needName(() => joinLobby(c))) }] },
      { cls: 'ol-filters', items: [
        { label: T.olTrack + ' <b>' + (OLF.track ? escH(trackName(OLF.track)) : T.olAll) + '</b>', run: () => { OLF.track = olStep(MENU_TRACKS, OLF.track); re(); } },
        { label: T.olSky + ' <b>' + (OLF.sky ? T['wx' + SKIES.indexOf(OLF.sky)] : T.olAll) + '</b>', run: () => { OLF.sky = olStep(SKIES, OLF.sky); re(); } },
        { label: T.olFree, on: OLF.free, run: () => { OLF.free = !OLF.free; re(); } },
        { label: T.olWaiting, on: OLF.waiting, run: () => { OLF.waiting = !OLF.waiting; re(); } }] }];
    for (const e of open) rows.push({ lobby: e, items: [{ label: '', run: () => needName(() => joinLobby(e.code)) }] });
    if (!all.length) rows.push({ items: [{ label: T.olOpenPub, run: () => createLobby(true) }] });
    return rows;
  }
  // a public lobby's line: host, track, weather, riders n / 4, its state (a full one: voll, not chosen)
  function olLine(e, i, focus) {
    const st = AX.LobbyList.full(e) ? T.olFull : e.state === 'race' ? T.lbInRace : T.lbWait;
    return '<div class="ol-row' + (i < 0 ? ' full' : '') + (focus ? ' focus' : '') + '"' + (i < 0 ? '' : ' data-pb="' + i + ':0"') + ' data-code="' + e.code + '">' +
      '<span class="ol-host">' + escH(e.host) + '</span><span class="ol-track">' + escH(trackName(e.track)) + '</span><span class="ol-sky">' + WX_ICON[e.sky] + '<em>' + T['wx' + SKIES.indexOf(e.sky)] + '</em></span>' +
      '<span class="ol-n">' + e.players + ' / ' + e.max + '</span><span class="ol-st ' + (AX.LobbyList.full(e) ? 'full' : e.state) + '">' + st + '</span></div>';
  }
  function renderOnline(el) {
    const rows = pageRows('friends'), n = rows.length, D = AX.Online.Lobbies, L = onlineLists();
    if (MS.olCode) { const i = rows.findIndex((r) => r.lobby && r.lobby.code === MS.olCode); if (i >= 0) MS.prow = i; }      // (the list moved under you: the focus stays on its lobby)
    MS.prow = clamp(MS.prow == null ? 0 : MS.prow, 0, n); MS.pcol = MS.pcol || {}; MS.olCode = rows[MS.prow] && rows[MS.prow].lobby ? rows[MS.prow].lobby.code : null;
    const btns = (r, i) => { const f = MS.prow === i, c = clamp(MS.pcol[i] || 0, 0, r.items.length - 1); MS.pcol[i] = c;
      return '<div class="mm-row pg-row' + (r.cls ? ' ' + r.cls : '') + (f ? ' focus' : '') + '">' + r.items.map((b, j) => '<div class="pbtn' + (f && j === c ? ' on' : '') + (b.on ? ' sel' : '') + '" data-pb="' + i + ':' + j + '">' + b.label + '</div>').join('') + '</div>'; };
    let list = '';
    rows.forEach((r, i) => { if (r.lobby) list += olLine(r.lobby, i, MS.prow === i); });
    for (const e of L.full) list += olLine(e, -1, false);
    const last = rows[n - 1], mine = last && !last.lobby && n > 2 ? n - 1 : -1;      // (the empty list's own button)
    const msg = !D || D.status === 'error' ? T.olFail : D.status !== 'in' && !L.all.length ? T.olLoading : !L.all.length ? T.olEmpty : !L.shown.length ? T.olNone : '';
    const card = '<div class="pg-board ol-board"><div class="card ol-list"><div class="bb-head"><div><div class="k">' + T.olHead + '</div></div><div class="bb-cnt">' + (L.all.length ? L.shown.length + ' / ' + L.all.length : '') + '</div></div>' +
      (list ? '<div class="ol-rows">' + list + '</div>' : '') + (msg ? '<p class="bb-msg">' + msg + '</p>' : '') + (mine >= 0 ? btns(last, mine).replace('pg-row', 'pg-row ol-mine') : '') + '</div></div>';
    el.innerHTML = '<div class="pg-wrap ol-wrap">' + btns(rows[0], 0) + btns(rows[1], 1) + card + '</div><div class="act-start' + (MS.prow === n ? ' focus' : '') + (Array.from(startWord()).length > 10 ? ' long' : '') + '" data-start="1">' + startWord() + '</div>';
    const fo = el.querySelector('.ol-row.focus'); if (fo) { const b = fo.closest('.ol-rows'), r = fo.getBoundingClientRect(), p = b.getBoundingClientRect(); if (r.top < p.top) b.scrollTop -= p.top - r.top; else if (r.bottom > p.bottom) b.scrollTop += r.bottom - p.bottom; }      // (the chosen lobby in view in its box)
  }
  function renderPage() {
    if (MS.scr === 'friends') { renderOnline($('mMain')); return; }
    const el = $('mMain'), rows = pageRows(MS.scr), n = rows.length; MS.prow = clamp(MS.prow == null ? 0 : MS.prow, 0, n); MS.pcol = MS.pcol || {};
    let h = MS.scr === 'tt' || MS.scr === 'week' ? '<div class="pg-board"></div>' : '';
    rows.forEach((r, i) => { const f = MS.prow === i, c = clamp(MS.pcol[i] || 0, 0, r.items.length - 1); MS.pcol[i] = c;
      h += '<div class="mm-row pg-row' + (f ? ' focus' : '') + '">' + r.items.map((b, j) => '<div class="pbtn' + (f && j === c ? ' on' : '') + '" data-pb="' + i + ':' + j + '">' + b.label + '</div>').join('') + '</div>'; });
    const old = el.querySelector('.bb-scroll'), keep = old && { k: old.dataset.k, y: old.scrollTop };      // (the page is drawn anew on every key: the board keeps its place)
    el.innerHTML = '<div class="pg-wrap' + (MS.scr === 'tt' || MS.scr === 'week' ? '' : ' mid') + '">' + h + '</div><div class="act-start' + (MS.prow === n ? ' focus' : '') + '" data-start="1">' + startWord() + '</div>';
    if (MS.scr === 'tt') { const pb = el.querySelector('.pg-board'); pb.innerHTML = bigBoardHtml(S.track, S.bbike || 'all', Infinity); boardScroll(pb, keep); boardTabs(pb); }
    else if (MS.scr === 'week') { const pb = el.querySelector('.pg-board'); pb.innerHTML = weekBoardHtml(); boardScroll(pb, keep); }      // (one bike: no bike tabs)
  }
  /* the week's page: the week's list (the server's first 50; only the week on show's: weekList) in the board's box that scrolls - place,
     emblems and name, the aids, the device (LH), the time - and your place below it when it is not among them; its head WOCHENLISTE · KW n */
  function weekBoardHtml() {
    weekOf();
    const w = weekNow(), j = weekList(w), e = WEEK, lv = { easy: T.a0, sport: T.a1, pro: T.a2 };
    let h = '<div class="card wk-list"><div class="bb-head"><div><div class="k">' + T.wkList + ' · ' + T.wkKw.replace('%n', w.kw) + '</div><h2>' + trackName(w.combo.track) + '</h2></div><div class="bb-cnt">' + (j ? j.of + ' ' + (j.of === 1 ? T.rider1 : T.riders) : '') + '</div></div>';
    if (!j) { const m = weekMsg(); return h + (m ? '<p class="bb-msg">' + m + '</p>' : '') + '</div>'; }
    if (!j.rows.length) return h + '<p class="bb-msg">' + T.wkEmpty + '</p></div>';
    const mp = j.me && j.me.place, meLine = mp && !j.rows.some((r) => r.me), any = j.rows.some((r) => rowWins(r, e)) || !!(meLine && ownLineWins(e));      // (meLine: your place below the rows, .bb-me; any: a winner shown, chMark)
    let rows = '', lh = false;
    for (const r of j.rows) {
      const dv = r.steerAssist === true ? T.devS : T.dev;      // (with the LENKHILFE mark: the device's short name; narrow, without the device column: after the name)
      rows += '<tr class="' + (r.me ? 'me' : '') + (r.place <= 3 ? ' p' + r.place : '') + '"><td class="c0">' + r.place + '</td><td class="c1">' + embMark(rowBadge(r, e)) + chMark(rowWins(r, e), any) + escH(r.name) + lhMark(r, true) + '</td><td class="c3">' + (lv[r.level] || '') +
        '</td><td class="c6">' + (dv[r.device] || dv.keys) + lhMark(r) + '</td><td class="c4">' + AX.formatTime(r.time) + '</td></tr>';
      lh = lh || r.steerAssist === true;
    }
    h += boardTable([[0, T.cols[0]], [1, T.cols[1]], [3, T.cols[3]], [6, T.devCol], [4, T.cols[4]]].map(([i, t]) => '<th class="c' + i + '">' + t + '</th>').join(''), rows, 'week|' + w.index, any);
    if (lh) h += '<p class="bb-msg lhnote">' + escH(T.lhNote) + '</p>';
    if (meLine) h += '<div class="bb-me"><div>' + embMark(ownBadge(e)) + chMark(ownLineWins(e), any) + T.youMark + ' · ' + T.place + ' ' + mp + ' ' + T.of + ' ' + j.me.of + '</div><span>' + AX.formatTime(j.me.time) + '</span></div>';
    if (!AX.Online.hasName()) h += '<p class="bb-msg hint">' + T.setNameHint + '</p>';
    return h + '</div>';
  }
  // the board's places scroll inside it: back where they were, or your own place in view the first time; faded edges where more is hidden
  function boardScroll(root, keep) {
    const sc = root.querySelector('.bb-scroll'); if (!sc) return;
    const me = sc.querySelector('tr.me');
    if (keep && keep.k === sc.dataset.k) sc.scrollTop = keep.y;
    else if (me) { const y = me.getBoundingClientRect().top - sc.getBoundingClientRect().top; if (y + me.offsetHeight > sc.clientHeight) sc.scrollTop = y - (sc.clientHeight - me.offsetHeight) / 2; }
    const edges = () => { sc.classList.toggle('up', sc.scrollTop > 1); sc.classList.toggle('down', sc.scrollTop + sc.clientHeight < sc.scrollHeight - 1); };
    sc.addEventListener('scroll', edges, { passive: true }); edges();
  }
  window.addEventListener('resize', () => document.querySelectorAll('.bb-scroll').forEach((sc) => sc.dispatchEvent(new Event('scroll'))));
  /* the pad's right stick up / down scrolls the board on the time trial's page (it only went with the mouse - Benedikt 2026-12-04: "im
     Leaderboard mit dem Controller nicht scrollen"); there it does not tilt the garage camera. Full stick about 30 places a second, on a
     curve so a light push reads slowly; the fraction a frame leaves is kept for the next. Returns whether it took the stick */
  const BOARD_STICK = 1000;      // [px/s] at full stick
  let boardRest = 0;
  function boardStick(y, dt) {
    if (G.state !== 'menu' || (MS.scr !== 'tt' && MS.scr !== 'week' && MS.scr !== 'controls')) return false;      // (the week's page too)
    const sc = MS.scr === 'controls' ? $('mControls') : document.querySelector('#mMain .pg-board .bb-scroll'); if (!sc) return false;      // (the controls' sheet too, when it scrolls in a small window)
    if (!y) { boardRest = 0; return true; }
    const v = boardRest + Math.sign(y) * Math.pow(Math.abs(y), 1.6) * BOARD_STICK * dt, px = Math.trunc(v);
    boardRest = v - px; if (px) { const was = sc.scrollTop; sc.scrollTop = was + px; if (sc.scrollTop === was) boardRest = 0; }
    return true;
  }
  // the board's bike tabs (all bikes and one per bike): the full names, closer together (tight) when they do not fit the row, then the bikes'
  // short names, then those closer together; when even those do not fit (a narrow window) the row scrolls, the chosen tab is brought into
  // view, and a fade at an edge says there is more that way
  function boardTabs(root) {
    const t = root.querySelector('.bb-tabs'); if (!t) return;
    const over = () => t.scrollWidth > t.clientWidth + 0.5;
    t.classList.remove('short', 'tight');
    for (const c of [['tight'], ['short'], ['short', 'tight']]) { if (!over()) break; t.classList.remove('short', 'tight'); t.classList.add(...c); }
    const on = t.querySelector('span.on');
    if (on && t.scrollWidth > t.clientWidth + 0.5) t.scrollLeft = Math.max(0, on.offsetLeft - t.offsetLeft - (t.clientWidth - on.offsetWidth) / 2);
    const edges = () => { t.classList.toggle('fl', t.scrollLeft > 1); t.classList.toggle('fr', t.scrollLeft + t.clientWidth < t.scrollWidth - 1); };
    t.addEventListener('scroll', edges, { passive: true }); edges();
  }
  function pageKey(code) {
    const rows = pageRows(MS.scr), n = rows.length, r = rows[MS.prow];
    const up = code === 'ArrowUp' || code === 'KeyW', down = code === 'ArrowDown' || code === 'KeyS', left = code === 'ArrowLeft' || code === 'KeyA', right = code === 'ArrowRight' || code === 'KeyD';
    if (up || down) { MS.prow = clamp(MS.prow + (up ? -1 : 1), 0, n); MS.olCode = null; sound.click(); renderMain(); return true; }      // (ONLINE: the focus follows the keys, not the lobby it was on)
    if ((left || right) && r && r.items.length > 1) { MS.pcol[MS.prow] = ((MS.pcol[MS.prow] || 0) + (left ? -1 : 1) + r.items.length) % r.items.length; sound.click(); renderMain(); return true; }
    if (MS.scr === 'tt' && (code === 'PageUp' || code === 'PageDown')) { stepBoardBike(code === 'PageUp' ? -1 : 1); return true; }      // (the pad's LB / RB)
    if ((left || right) && MS.scr === 'tt') { stepBoardBike(left ? -1 : 1); return true; }
    if (code === 'Enter' || code === 'Space') { if (!r) mainStart(); else { sound.click(); r.items[MS.pcol[MS.prow] || 0].run(); } return true; }
    if (code === 'Escape' || code === 'Backspace') { sound.click(); goBack(); return true; }
    return !!(left || right);
  }
  // the back arrow (top left on every screen but the main one) and Esc: one step back
  function goBack() {
    if (G.state !== 'menu') return;
    if (MS.scr === 'lobby') leaveLobby(); else goScr(UP[MS.scr] === 'main' ? menuHome() : UP[MS.scr] || 'main');
  }
  /* the main screen: two tabs around the free middle (the bike), each a column left and right, START bottom centre and the corner on both.
     GARAGE: the bike (left), its settings and the camera (right). FAHREN: the track and weather (left), the modes (right); in a lobby
     (MS.scr 'lobby') the lobby panel (its code, laps, the players, watching) in place of the modes: what the host picks a guest sees
     locked; START is the host's START, a guest's READY */
  const MNAV = AX.MenuNav;
  // the rows of a tab, top to bottom as Up/Down walks them, for who you are: alone, the lobby's host or a guest (one not in yet: no watching)
  function menuRows(tab = MS.tab) {
    if (MS.scr !== 'lobby') return MNAV.rows(tab, { race: S.pick === 'race', week: S.pick === 'week', laps: !thumbTrack(S.track).open });      // (RENNEN: its settings are rows; WOCHE: no track or weather to pick)
    const host = !hostPicks(), rows = MNAV.rows(tab, { lobby: true, host, laps: host && !thumbTrack(LB().track() || S.track).open, players: host && lobbyOthers().length > 0 });
    return inLobby() ? rows : rows.filter((k) => k !== 'watch');
  }
  const onRow = (k) => MS.row === k;
  // the other tab (Q / E, PageUp / PageDown, the pad's LB / RB, a click): the row stays if that tab has it (START, the corner), else START
  function setTab(tab) {
    if (!MNAV.TABS.includes(tab) || tab === MS.tab) return;
    const was = MS.scr === 'lobby' && MS.row === 'corner' ? (lobbyCorner()[MS.corner] || [])[2] : null;      // (the lobby's corner differs per tab: VERLASSEN stays chosen)
    MS.tab = tab; MS.row = MNAV.fix(menuRows(), MS.row);
    if (was) { const ids = lobbyCorner().map((c) => c[2]); MS.corner = ids.includes(was) ? ids.indexOf(was) : ids.length - 1; }
    sound.click(); renderMain();
  }
  function renderMain() {
    if (G.state === 'menu') showBike(standBike());      // (WOCHE on show: the week's bike, else yours)
    const el = $('mMain');
    if (PAGES[MS.scr]) { el.classList.remove('shell'); renderPage(); return; }
    const lob = MS.scr === 'lobby'; MS.row = MNAV.fix(menuRows(), MS.row);      // (a row gone - the players row after the last guest, the laps on an open road: START)
    const cn = lob ? lobbyCorner() : cornerItems(), fo = (k) => (onRow(k) ? ' focus' : ''), lk = hostPicks() ? ' locked' : '';
    if (!modesOn().includes(S.pick)) S.pick = 'tt';
    MS.corner = clamp(MS.corner, 0, cn.length - 1);
    const tabs = '<div id="mTabs" class="mm-row mm-modes mm-tabs">' + MNAV.TABS.map((t) => '<span data-tab="' + t + '" class="' + (t === MS.tab ? 'on' : '') + '">' + (t === 'garage' ? T.tabGarage : T.tabFahren) + '</span>').join('') + '</div>';
    let left, right;
    if (MS.tab === 'garage') {
      left = '<div class="mm-row mm-bikes' + fo('bike') + '" data-row="bike">' + bikeCardMain(S.bike) + '</div>';
      right = aidsPanel();
    } else {
      left = !lob && S.pick === 'week' ? weekCardMain(weekNow()) : '<div class="mm-row mm-tracks' + fo('track') + lk + '" data-row="track">' + trackCardMain(S.track) + '</div>' +      // (WOCHE alone: the week's card, no weather row)
        '<div class="mm-row mm-modes mm-weather' + fo('weather') + lk + '" data-row="weather">' + SKIES.map((k, i) => '<span data-sky="' + k + '" class="' + (k === S.sky ? 'on' : '') + '">' + WX_ICON[k] + '<em>' + T['wx' + i] + '</em></span>').join('') + '</div>';      // (a guest's: locked, the card above says who picks)
      right = lob ? lobbyPanel() : '<div class="mm-row mm-modes mm-mode' + fo('mode') + '" data-row="mode">' + modesOn().map((m) => '<span data-pick="' + m + '" class="' + (m === S.pick ? 'on' : '') + '">' + modeLabel(m) + '</span>').join('') + '</div>' +
        (S.pick === 'tt' || S.pick === 'week' ? '<div class="fb-prev" data-prev="1"></div>' : S.pick === 'race' ? setPanel('race', T.modeRace, RACESET()) : '');      // (what the chosen mode brings, at once: a small board or the week's list, the race's settings; friends: nothing)
    }
    const sl = lob ? lobbyStartLabel() : startWord();      // (one box whatever it says: a long label has its letters closer, style.css .long)
    const start = '<div class="act-start' + fo('start') + (Array.from(sl).length > 10 ? ' long' : '') + (lob && (!inLobby() || watchWaits()) ? ' locked' : '') + '" data-row="start" data-start="1">' + sl + '</div>';
    // (the lobby's LINK KOPIEREN - and the host's switch PRIVAT / ÖFFENTLICH before it - are the corner's first stops but stand in the panel's head: not drawn here)
    const corner = '<div class="mm-corner' + fo('corner') + '" data-row="corner">' + cn.map((c, i) => (c[2] === 'copy' || c[2] === 'pub' ? '' : '<span data-corner="' + i + '" class="' + (i === MS.corner ? 'on' : '') + '">' + (c[3] || '') + escH(c[0]) + '</span>')).join('') + (cn.some((c) => c[1] === copyTransfer) ? '<div class="corner-note">' + escH(T.trHint) + '</div>' : '') + '</div>';
    const keep = [...el.querySelectorAll('.mm-col > [data-k]')].map((p) => [p.dataset.k, p.scrollTop]);      // (the page is drawn anew on every key: a panel that scrolls keeps its place)
    el.classList.add('shell');
    el.innerHTML = tabs + (lob && MS.tab === 'garage' ? lobbyStrip() : '') + '<div id="mLeft" class="mm-col">' + left + '</div><div id="mRight" class="mm-col">' + right + '</div>' + start + corner;
    if (lob && MS.row === 'corner') { const id = (cn[MS.corner] || [])[2], c = id === 'copy' ? el.querySelector('.lb-copy') : id === 'pub' ? el.querySelector('.lb-pub') : null; if (c) c.classList.add('on'); }      // (the head's LINK KOPIEREN and the host's switch: the corner's first stops)
    if (lob) { const fh = MS.row === 'corner' && (cn[MS.corner - 1] || [])[2] === 'copy' ? 'navLobbyCorner' : 'navLobby'; if ($('mFoot').dataset.hint !== fh) setFoot('mFoot', fh); }      // (the corner's first item on FAHREN: Left reaches LINK KOPIEREN)
    cornerFit(); fitPreview(); nextFit();
    for (const [k, y] of keep) { const p = el.querySelector('.mm-col > [data-k="' + k + '"]'); if (p) p.scrollTop = y; }
    keepInView();
    el.querySelectorAll('canvas[data-map]').forEach(drawRoute);
    const dir = MS.tkDir, tk = dir && el.querySelector('.tk-card, .bk-card'); MS.tkDir = 0;      // another track or bike: its card's insides slide in a little from the side it came from
    if (tk) for (const q of tk.querySelectorAll('.tk-name, .tk-line, .tk-vis, .tk-facts, .tk-next, .tb, .bk-name, .bk-kind, .bk-vis, .bk-bars')) q.animate([{ transform: 'translateX(' + 14 * dir + 'px)', opacity: 0.25 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(0.22, 0.9, 0.3, 1)' });
  }
  /* FAHREN's small leaderboard (ZEITFAHREN chosen): the chosen track's board of all bikes, read-only, under the mode bar - as many places as
     the column holds, your own place at the end when it is not among them. Not a row: a click opens the big page (the board's tabs, the ghosts) */
  function previewHtml(track, n) {
    const e = boardOf(track, 'all'), B = e.j, head = (t, c) => '<div class="fb-head"><span class="as-title">' + t + '</span><span class="fb-cnt">' + (c || '') + '</span></div>', msg = (m) => head(T.board) + '<p class="fb-msg">' + m + '</p>';
    const tr = (cls, p, name, bike, t) => '<tr class="' + cls + '"><td class="c0">' + p + '</td><td class="c1">' + name + '</td><td class="c2">' + bike + '</td><td class="c4">' + AX.formatTime(t) + '</td></tr>';
    if (!B && e.err === 'offline') {      // (no server: your own best on each bike, from this browser)
      const rows = AX.BIKE_ORDER.map((id) => ({ id, r: loadRec(track, id) })).filter((x) => x.r && x.r.t).sort((x, y) => x.r.t - y.r.t);
      return rows.length ? head(T.localHead) + '<table class="fb-tab"><tbody>' + rows.slice(0, n).map((x, i) => tr(i ? '' : 'p1', i + 1, escH(AX.BIKES[x.id].name), '', x.r.t)).join('') + '</tbody></table>' : msg(T.noTime);
    }
    if (!B) return msg(e.err ? T.subErr : T.loadingB);
    const cnt = B.riders != null ? B.riders : B.rows.length;
    if (!cnt) return msg(T.emptyB);
    const me = B.rows.find((r) => r.me) || (B.me && B.me.place ? { place: B.me.place, name: T.youMark, bike: B.me.bike, time: B.me.time, me: true, badge: ownBadge(e), wins: ownLineWins(e) } : null);      // (below the rows sent: no bike from the server, your own emblems)
    const pin = me && me.place > n && n >= 3, shown = pin ? B.rows.slice(0, n - 2).concat([me]) : B.rows.slice(0, n), any = shown.some((r) => rowWins(r, e));      // (pin: your place after a gap; any: a winner shown, chMark)
    const line = (r) => tr((r.me ? 'me' : '') + (r.place <= 3 ? ' p' + r.place : ''), r.place, named(embMark(rowBadge(r, e)) + chMark(rowWins(r, e), any), r.name, rowCrown(r, e)), (r.bike ? bikeShort(r.bike) : '') + wetMark(r), r.time);
    const gap = '<tr class="gap"><td colspan="4">⋯</td></tr>';
    const body = pin ? shown.slice(0, -1).map(line).join('') + gap + line(me) : shown.map(line).join('');
    return head(T.board, (B.rows.length >= 50 ? cnt + '+' : cnt) + ' ' + (cnt === 1 ? T.rider1 : T.riders)) + '<table class="fb-tab"><tbody>' + body + '</tbody></table>';
  }
  /* the same with WOCHE chosen: the week's list (place, emblems and name, time; the week has one bike) as many places as fit, your own place
     pinned as DU when it is not among them; only the week on show's (weekList), else what keeps it away (weekMsg); an empty week says so */
  function weekPrevHtml(n) {
    weekOf();
    const w = weekNow(), j = weekList(w), e = WEEK, head = (c) => '<div class="fb-head"><span class="as-title">' + T.wkList + '</span><span class="fb-cnt">' + (c || '') + '</span></div>', msg = (m) => head() + (m ? '<p class="fb-msg">' + m + '</p>' : '');
    if (!j) return msg(weekMsg());
    if (!j.rows.length) return msg(T.wkEmpty);
    const me = j.rows.find((r) => r.me) || (j.me && j.me.place ? { place: j.me.place, name: T.youMark, time: j.me.time, me: true, badge: ownBadge(e), wins: ownLineWins(e) } : null);      // (below the rows sent: your own emblems)
    const pin = me && me.place > n && n >= 3, shown = pin ? j.rows.slice(0, n - 2).concat([me]) : j.rows.slice(0, n), any = shown.some((r) => rowWins(r, e));      // (pin: your place after a gap; any: a winner shown, chMark)
    const line = (r) => '<tr class="' + (r.me ? 'me' : '') + (r.place <= 3 ? ' p' + r.place : '') + '"><td class="c0">' + r.place + '</td><td class="c1">' + embMark(rowBadge(r, e)) + chMark(rowWins(r, e), any) + escH(r.name) + '</td><td class="c4">' + AX.formatTime(r.time) + '</td></tr>';
    const body = pin ? shown.slice(0, -1).map(line).join('') + '<tr class="gap"><td colspan="3">⋯</td></tr>' + line(me) : shown.map(line).join('');
    return head(j.of + ' ' + (j.of === 1 ? T.rider1 : T.riders)) + '<table class="fb-tab"><tbody>' + body + '</tbody></table>';
  }
  // the places that fit: all of them drawn once, then again with as many rows as the box has room for (also on a resize)
  function fitPreview() {
    const box = document.querySelector('#mRight .fb-prev'); if (!box) return;
    const draw = (n) => (S.pick === 'week' ? weekPrevHtml(n) : previewHtml(S.track, n));      // (WOCHE: the week's list)
    box.innerHTML = draw(50);
    const tb = box.querySelector('tbody'), r1 = tb && tb.firstElementChild; if (!r1 || box.scrollHeight <= box.clientHeight + 1) return;
    const rowH = tb.offsetHeight / tb.children.length, chrome = box.scrollHeight - tb.offsetHeight;
    box.innerHTML = draw(Math.max(1, Math.floor((box.clientHeight - chrome) / rowH)));
  }
  // the corner's height for the right column, which ends above it (style.css --corner-h: in a narrow window the corner wraps upward)
  function cornerFit() { const el = $('mMain'), c = el.querySelector('.mm-corner'); if (c) { el.style.setProperty('--corner-h', c.offsetHeight + 'px'); $('menu').style.setProperty('--corner-h', c.offsetHeight + 'px'); } }      // (on #menu too: a real road's credits stand over the corner, style.css)
  /* the track card's next goal (.tk-next) only where it leaves the weather row its room: in a wide, low window the line would push the row out of
     the left column or onto the footer's keys (#mFoot, while it is shown) - there it goes (.no-room), and comes back once there is room (drawn
     again, a resize, the footer's keys changed). Shown first, then measured; in a window so low that style.css leaves it out (max-height: 520px)
     there is nothing to measure */
  function nextFit() {
    const el = $('mMain'), e = el.querySelector('.tk-card .tk-next'), wx = el.querySelector('.mm-weather'), col = $('mLeft'); if (!e || !wx || !col) return;
    e.classList.remove('no-room'); if (!e.offsetHeight) return;
    const b = wx.getBoundingClientRect().bottom, f = $('mFoot');
    if (b > col.getBoundingClientRect().bottom + 0.5 || (f.offsetHeight > 0 && b > f.getBoundingClientRect().top + 0.5)) e.classList.add('no-room');
  }
  window.addEventListener('resize', () => { if (G.state === 'menu' && $('mMain').classList.contains('shell')) { cornerFit(); nextFit(); keepInView(); } });
  // a panel taller than its column (a small window) scrolls: the focused row (the host's chosen player) in view in it, nothing else moved
  function keepInView() {
    let f = $('mMain').querySelector('.mm-col [data-row].focus, .mm-col .lb-copy.on, .mm-col .lb-pub.on'); if (!f) return;
    f = f.querySelector('.lb-pl.on') || f; const p = f.closest('.mm-col > [data-k]'); if (!p || p.scrollHeight <= p.clientHeight + 1) return;
    const r = f.getBoundingClientRect(), b = p.getBoundingClientRect();
    if (r.top < b.top) p.scrollTop -= b.top - r.top + 6; else if (r.bottom > b.bottom) p.scrollTop += r.bottom - b.bottom + 6;
  }
  /* ---- the lobby on the main screen (design E): a guest walks only his own rows (watching, START, the corner) - the track, weather
     and laps are the host's, shown locked, and the players row (choosing one to act on, Task 10) is the host's (menuRows) */
  const lobbyOthers = () => { const L = LB(); return inLobby() && L.meta ? L.list().filter((q) => q.id !== L.meta.id) : []; };
  const raceOn = () => { const L = LB(); return !!(inLobby() && L.meta && L.meta.st === 'lobby' && L.list().some(racing)); };      // (not one that has ended: lobbyEnded)
  // what the host can do with the player he has chosen in the list: [{ label, run }]. RAUSWERFEN asks once more (RAUSWERFEN?), then kicks
  function playerActs(q) {
    if (!LB().isHost()) return [];
    const ask = MS.kickAsk === q.id;
    return [{ label: ask ? T.lbKickAsk : T.lbKick, run: () => { if (ask) kick(q.id); else { MS.kickAsk = q.id; renderMain(); } } }];
  }
  // the host puts one out: he leaves on the message, and goes again whenever he comes back (kickAgain)
  function kick(id) { MS.kickAsk = null; MS.kicked.add(id); LB().send({ k: 'kick', id }); renderMain(); }
  // one kicked who is still (or again) in the lobby gets the kick again: on every presence sync, and every 2 s (lobbyTick: a message can get lost)
  function kickAgain() { const L = LB(); if (!MS.kicked.size || L.status !== 'in' || !L.isHost()) return; for (const q of L.list()) if (MS.kicked.has(q.id)) L.send({ k: 'kick', id: q.id }); }
  // the lobby's timer, twice a second: the race's end (the host's) and the kicks again
  function lobbyTick() { netEndTick(); netEndMissed(); if ((MS.tick = (MS.tick || 0) + 1) % 4 === 0) kickAgain(); }
  // watching instead of riding (or riding again): the lobby's own item (menuItems), its row in the lobby panel
  function lobbyWatch() { const it = menuItems().find((q) => q.id === 'watch'); if (it) it.run(); }
  /* the corner: the link (on FAHREN, drawn in the lobby panel's head: Left from EINSTELLUNGEN), the settings and the controls (as alone),
     leave last (the lobby's own items, menuItems; watching has its row in the panel). [label, run, id] */
  function lobbyCorner() {
    const own = menuItems().map((it) => [it.label, it.run, it.id]), by = (id) => own.filter((c) => c[2] === id);
    return (MS.tab === 'fahren' ? by('pub').concat(by('copy')) : []).concat(cornerItems().filter((c) => c[2] === 'settings' || c[2] === 'controls'), by('leave'));
  }
  // START in the lobby: a race already on - watch it; the host's START; a guest's READY (again: not ready)
  function lobbyGo() {
    const L = LB(), me = L.meta; if (!inLobby() || !me) return;
    if (raceOn()) joinWatch(); else if (L.isHost()) hostStart(); else if (!me.watch) L.update({ ready: !me.ready, watch: false });      // (a guest who watches: ZUSEHEN waits for the start - his watching row takes it back)
  }
  // a guest who chose to watch, no race on: his big button ZUSEHEN, locked until the host starts (the host's stays START)
  const watchWaits = () => { const L = LB(); return inLobby() && !!L.meta && !L.isHost() && !!L.meta.watch && !raceOn(); };
  function lobbyStartLabel() { const L = LB(), me = L.meta; return !inLobby() || !me ? T.lbStart : raceOn() ? T.lbWatchRace : L.isHost() ? T.lbStart : me.watch ? T.lbWatchWait : me.ready ? T.lbUnready : T.lbReady; }
  /* a player as the lobby shows him: his state's words, its class in the list, his dot in GARAGE's strip (ready | wait | watch). The host
     is ready by being host (his START starts); one on the results of an ended race, or still in a race, waits */
  function plState(q) {
    const host = q.id === LB().host(), watch = q.st === 'watch' || q.watch;
    if (atResults(q)) return { txt: T.lbAtResults, cls: 'res', dot: 'wait' };
    if (q.st === 'race') return { txt: T.lbInRace, cls: 'busy', dot: 'wait' };
    if (watch) return { txt: T.lbWatches, cls: 'watch', dot: 'watch' };
    return q.ready || host ? { txt: T.lbReadyMark, cls: 'ok', dot: 'ready' } : { txt: T.lbWait, cls: 'wait', dot: 'wait' };
  }
  /* the input device's symbol (the presence's dev; one from an older browser has none: an empty slot): keyboard, or a pad marked by its
     family - Xbox and PlayStation by a disc in their colour with their letter (data-fam), told apart without hovering */
  const DEVS = ['keys', 'xbox', 'ps', 'switch', 'generic'];
  const famMark = (fill, ch) => '<circle cx="18" cy="6.7" r="3.6" fill="' + fill + '"/><text data-fam x="18" y="8.75" font-size="5.6" font-weight="700" font-family="Arial, sans-serif" text-anchor="middle" fill="#141518">' + ch + '</text>';
  const PAD_FACE = { xbox: famMark('#5dc26a', 'X'), ps: famMark('#6f9be8', 'P'),
    switch: '<path d="M12 2.2H8.2a5.6 5.6 0 0 0 0 11.2H12z" fill="#2fb4e6"/><path d="M12 2.2h3.8a5.6 5.6 0 0 1 0 11.2H12z" fill="#ee4b3f"/>', generic: '' };
  function devIcon(d) {
    if (d === 'keys') return '<svg viewBox="0 0 24 16" aria-hidden="true"><rect x="1.5" y="3" width="21" height="10.5" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5 6.4h1.4M8.6 6.4H10M12.2 6.4h1.4M15.8 6.4h1.4M5 9.4h1.4M15.8 9.4h3.2M8.6 9.4h5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
    const face = PAD_FACE[d] || '', sw = d === 'switch';
    return '<svg viewBox="0 0 24 16" aria-hidden="true">' + (sw ? face : '<path d="M7.2 2.6h9.6c2.7 0 4.3 1.9 5 5.2l.8 3.9c.4 2-1.9 3.2-3.3 1.6l-2.3-2.7H7l-2.3 2.7c-1.4 1.6-3.7.4-3.3-1.6l.8-3.9c.7-3.3 2.3-5.2 5-5.2z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>' +
      '<path d="M5.4 5.4v2.8M4 6.8h2.8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>' + (face || '<circle cx="18.2" cy="5.6" r=".9" fill="currentColor"/><circle cx="18.2" cy="8.2" r=".9" fill="currentColor"/>')) + '</svg>';
  }
  const initials = (name) => { const w = String(name || '?').trim().split(/[\s._-]+/).filter(Boolean), a = (x) => Array.from(x || '')[0] || ''; return ((w.length > 1 ? a(w[0]) + a(w[1]) : Array.from(w[0] || '?').slice(0, 2).join(''))).toUpperCase(); };
  // GARAGE in a lobby: a narrow strip under the tabs - the code and a dot per player (his initials, his state); a click goes to FAHREN
  function lobbyStrip() {
    const L = LB(), me = L.meta, list = inLobby() && me ? L.list() : [];
    return '<div class="lb-strip" data-strip="1" title="' + escH(T.tabFahren) + '"><span class="k">' + T.lobby + '</span><b>' + escH(L.code || '–') + '</b>' + list.map((q) => { const s = plState(q);
      return '<i class="lb-dot ' + s.dot + (q.id === me.id ? ' me' : '') + '" title="' + escH(shownName(q.name) + ' · ' + s.txt) + '">' + escH(initials(shownName(q.name))) + '</i>'; }).join('') + '</div>';
  }
  /* FAHREN's right column in a lobby: its head (riders, the code, LINK KOPIEREN), the laps, a row per player - his
     device, his rank's emblem (the server's: lobbyBadge; the slot stays empty without one, so the names stay in line), his weekly winner's
     emblem before the name (chMark: where a rider of the lobby has one), name, state;
     under the name his bike and best (NASS) - and the watching row */
  function lobbyPanel() {
    const L = LB(), me = L.meta, inn = inLobby() && me, list = inn ? L.list() : [], host = L.host();
    const pub = !!(me && me.pub), hostMe = inn && L.isHost();      // (public or private: the host's switch in the head, the word for a guest)
    let h = '<div class="mm-row lobby-panel" data-k="lobby"><div class="k">' + T.lobby + (inn && !hostMe ? ' · ' + (pub ? T.lbPub : T.lbPriv) : '') + (inn ? ' · ' + list.length + ' / 4 ' + T.riders : '') + '</div><div class="lb-head"><h2>' + escH(L.code || '–') + '</h2>' +
      (hostMe ? '<span class="lb-pub' + (pub ? ' is' : '') + '" data-pub="1" role="switch" aria-checked="' + pub + '"><i class="sw"></i>' + T.lbPub + '</span>' : '') +
      (inn ? '<span class="lb-copy" data-copy="1">' + T.lbCopy + '</span>' : '') + '</div>';
    if (!inn) return h + '<p class="lb-msg">' + escH(MS.lobbyMsg || T.lbJoining) + '</p></div>';
    if (!thumbTrack(L.track() || S.track).open) h += '<div class="mm-row mm-modes lb-laps' + (onRow('laps') ? ' focus' : '') + (hostPicks() ? ' locked' : '') + '" data-row="laps"><i>' + T.laps + '</i>' +
      LAP_STEPS.map((n) => '<span data-laps="' + n + '" class="' + (n === lobbyLaps() ? 'on' : '') + '">' + n + '</span>').join('') + '</div>';
    const others = lobbyOthers(), any = list.some((q) => lobbyWins(q)); MS.pl = clamp(MS.pl || 0, 0, Math.max(0, others.length - 1));      // (any: a winner among the riders, chMark)
    const sel = onRow('players') ? others[MS.pl] : null; if (!sel || sel.id !== MS.kickAsk) MS.kickAsk = null;      // (RAUSWERFEN? goes when another player or row is chosen)
    h += '<div class="lb-list' + (sel ? ' focus' : '') + '" data-row="players">' + list.map((q) => {
      const s = plState(q), d = DEVS.includes(q.dev) ? q.dev : '', acts = q === sel ? playerActs(q) : [], b = lobbyBadge(q);
      return '<div class="lb-pl' + (q.id === me.id ? ' me' : '') + (q === sel ? ' on' : '') + '" data-pl="' + escH(q.id) + '">' +
        '<span class="lb-dev" data-dev="' + d + '"' + (d ? ' title="' + escH(T.devName[d]) + '"' : '') + '>' + (d ? devIcon(d) : '') + '</span>' +
        '<span class="lb-rank"' + (b ? ' title="' + escH(AX.Emblem.label(b, S.lang)) + '"' : '') + '>' + (b ? AX.Emblem.svg(b, false) : '') + '</span>' +
        '<div class="lb-body"><div class="lb-l1">' + chMark(lobbyWins(q), any) + '<span class="lb-name">' + escH(shownName(q.name)) + '</span>' + crownMark(lobbyCrown(q)) + (q.id === host ? '<em class="lb-host">' + T.lbHost + '</em>' : '') + '<i class="lb-state ' + s.cls + '">' + s.txt + '</i></div>' +
        '<div class="lb-l2"><span class="lb-bike">' + escH((AX.BIKES[q.bike] || { name: '' }).name) + '</span><span class="lb-best">' + (q.best ? AX.formatTime(q.best / 1000) + (q.wet ? '<span class="wet">' + T.wetMark + '</span>' : '') : '–') + '</span></div></div>' +
        acts.map((a, j) => '<span class="pbtn" data-pa="' + j + '">' + escH(a.label) + '</span>').join('') + '</div>';
    }).join('') + '</div>';
    h += '<div class="mm-row lb-watch' + (onRow('watch') ? ' focus' : '') + '" data-row="watch"><span class="pbtn' + (onRow('watch') ? ' on' : '') + '" data-watch="1">' + (me.watch ? T.lbUnwatch : T.lbWatch) + '</span></div>';
    const rest = list.filter((q) => q.id !== me.id && !atResults(q)), allReady = rest.every((q) => q.ready || q.id === host || q.watch || q.st === 'watch');      // (the host and one who watches count as ready, as in the list and hostStart)
    const msg = MS.lobbyNote || (list.some(racing) ? T.lbRacing : !rest.length ? (me.pub ? T.lbAlonePub : T.lbAlone) : L.isHost() ? (allReady ? T.lbHostStart : T.lbHostWait) : allReady ? T.lbAllReady : T.lbNotReady);
    return h + '<p class="lb-msg">' + escH(msg) + '</p></div>';
  }
  // a sideways two-finger swipe on a trackpad over the track or bike card: the next or previous one
  function initSwipe() {
    let acc = 0, lastW = 0;
    $('mMain').addEventListener('wheel', (e) => { const v = e.target.closest('.tk-card, .bk-card'); if (!v || v.closest('.locked') || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; e.preventDefault();
      const t = performance.now(); if (t - lastW > 400) acc = 0; acc += e.deltaX;
      if (Math.abs(acc) > 60 && t - (MS.wheelT || 0) > 280) { MS.wheelT = t; const bikes = !!v.closest('.bk-card'); MS.row = bikes ? 'bike' : 'track'; if (bikes) pickBike(Math.sign(acc)); else pickTrack(Math.sign(acc)); acc = 0; } lastW = t; }, { passive: false });
  }
  // a new track: the card at once, the 3D world once you stop browsing
  function pickTrack(d) {
    if (hostPicks()) return;      // (a guest rides the host's track)
    const L = MENU_TRACKS, i = L.indexOf(S.track); S.track = L[(i + d + L.length) % L.length]; MS.tkDir = Math.sign(d); save();      // the 3D world follows at START (building it takes a while)
    if (MS.scr === 'lobby') LB().update({ track: S.track }); else renderMain();      // (the host's: the lobby draws itself again, and everyone builds it at START - lobbyPrep)
  }
  // the weather: the card only; the world follows the sky at START (buildWorld notices the changed sky)
  const setWeather = (k) => { if (hostPicks()) return; S.sky = k; save(); if (MS.scr === 'lobby') LB().update({ sky: k }); else renderMain(); };      // (in a lobby the host's, as the track)
  function pickWeather(d) { const i = SKIES.indexOf(S.sky); setWeather(SKIES[(i + d + SKIES.length) % SKIES.length]); }
  function pickBike(d) { const L = AX.BIKE_ORDER, i = L.indexOf(S.bike); S.bike = L[(i + d + L.length) % L.length]; MS.tkDir = Math.sign(d); save();
    if (MS.scr === 'lobby' && inLobby()) LB().update({ bike: S.bike }); else renderMain();      // (in a lobby everyone sees your new bike, and your best with it: lobbyBest)
    if (G.state === 'menu') showBike(S.bike); }      // the bike on the stand swaps with the card
  function pickMode(d) { const L = modesOn(), i = L.indexOf(S.pick); S.pick = L[(i + d + L.length) % L.length]; save(); renderMain(); }
  // the pad's Start button: START on the main screen and the mode pages, nothing in other menus or while the name box is open
  function padStart() {
    if (G.nameOpen || (G.state === 'menu' && menuLocked())) return;      // (not under a loading screen: the boot's warm-up, START's files, a lobby prep)
    if (G.state === 'menu') { if (MS.scr === 'lobby') lobbyGo(); else if (MS.scr === 'main' || MS.scr === 'tt' || MS.scr === 'week' || MS.scr === 'friends') mainStart(); }
    else if (G.state === 'results') { if (G.net) backToLobby(); else restart(); }
    else togglePause();
  }
  function mainStart() {
    if (S.pick === 'friends') { createLobby(); return; }
    if (S.pick === 'week' && MS.scr !== 'lobby') { weekStart(); return; }      // (WOCHE: the week's track, bike and sky)
    S.mode = S.pick === 'race' ? 'race' : 'tt'; if (S.mode === 'tt') G.boardGhost = null; save(); startFromMenu();
  }
  /* the keys of the main screen, alone and in a lobby: Q / E (PageUp / PageDown, the pad's LB / RB) the tab, Up / Down the rows of the
     tab (menuRows), Left / Right only the focused row's value, Enter its action (START on a carousel row). Escape: nothing when alone (there
     is nothing behind it); in a lobby it never leaves by itself, it goes to VERLASSEN in the corner and Enter there leaves */
  function mainKey(code) {
    const up = code === 'ArrowUp' || code === 'KeyW', down = code === 'ArrowDown' || code === 'KeyS', left = code === 'ArrowLeft' || code === 'KeyA', right = code === 'ArrowRight' || code === 'KeyD';
    const lob = MS.scr === 'lobby', corner = () => (lob ? lobbyCorner() : cornerItems());
    if (code === 'KeyQ' || code === 'PageUp' || code === 'KeyE' || code === 'PageDown') { setTab(MNAV.tabStep(MS.tab, code === 'KeyQ' || code === 'PageUp' ? -1 : 1)); return true; }
    const rows = menuRows(), k = MS.row;
    if (up || down) { const to = MNAV.step(rows, k, up ? -1 : 1); if (to !== k) { MS.row = to; if (to === 'corner' && lob) MS.corner = lobbyCorner().length - 1; sound.click(); renderMain(); } return true; }      // (into the lobby's corner: VERLASSEN, never the head's LINK KOPIEREN)
    if (code === 'Escape' || code === 'Backspace') {
      if (!lob) return false;
      sound.click(); MS.row = 'corner'; MS.corner = lobbyCorner().length - 1; renderMain(); return true;
    }
    if (!rows.includes(k)) return left || right || code === 'Enter' || code === 'Space';      // (a locked row - the host's - takes no key)
    const aid = SETUP().findIndex((it) => it.k === k), rset = lob ? [] : RACESET(), rs = rset.findIndex((it) => it.k === k);      // (the lobby's laps row is the host's, hostLaps)
    if (left || right) {
      const d = left ? -1 : 1;
      if (aid >= 0) { cycleSetup(aid, d); return true; }
      if (rs >= 0) { cycleSetup(rs, d, rset); return true; }
      sound.click();
      if (k === 'track') pickTrack(d); else if (k === 'weather') pickWeather(d); else if (k === 'bike') pickBike(d); else if (k === 'mode') pickMode(d); else if (k === 'laps') hostLaps(d);
      else if (k === 'players') { const n = lobbyOthers().length; MS.pl = n ? ((MS.pl || 0) + d + n) % n : 0; renderMain(); }
      else if (k === 'corner') { const n = corner().length; MS.corner = (MS.corner + d + n) % n; renderMain(); }
      return true;
    }
    if (code === 'Enter' || code === 'Space') {
      if (aid >= 0) { cycleSetup(aid, 1); return true; }
      if (rs >= 0) { cycleSetup(rs, 1, rset); return true; }
      sound.click();
      if (k === 'weather') pickWeather(1); else if (k === 'mode') { if (S.pick === 'race') { MS.row = RACESET()[0].k; renderMain(); } else goScr(S.pick); }      /* (RENNEN: into its panel, no page) */ else if (k === 'laps') hostLaps(1); else if (k === 'watch') lobbyWatch();
      else if (k === 'players') { const q = lobbyOthers()[MS.pl || 0], a = q && playerActs(q)[0]; if (a) a.run(); }
      else if (k === 'corner') corner()[MS.corner][1]();
      else if (lob) lobbyGo(); else mainStart();
      return true;
    }
    return false;
  }
  function mainClick(e) {
    if (G.state !== 'menu' || !e.target.closest) return;
    const pg = PAGES[MS.scr];
    if (pg) {      // a mode's page: its tabs (time trial board), buttons, START
      const tab = e.target.closest('.pg-board [data-bike]'); if (tab) { sound.init(); sound.click(); S.bbike = tab.dataset.bike; save(); loadBoard(); return; }
      const pb = e.target.closest('[data-pb]'), st = e.target.closest('[data-start]'); sound.init();
      const rows = pageRows(MS.scr);
      if (pb) { const [i, j] = pb.dataset.pb.split(':').map(Number); MS.prow = i; MS.olCode = null; MS.pcol[i] = j; sound.click(); rows[i].items[j].run(); }
      else if (st) { MS.prow = rows.length; sound.click(); mainStart(); }
      return;
    }
    const lob = MS.scr === 'lobby'; if (MS.scr !== 'main' && !lob) return;
    const tb = e.target.closest('[data-tab]'); if (tb) { sound.init(); setTab(tb.dataset.tab); return; }
    if (lob && e.target.closest('[data-strip]')) { sound.init(); setTab('fahren'); return; }      // (GARAGE's lobby strip: the lobby is on FAHREN)
    if (lob && e.target.closest('[data-copy]')) { sound.init(); sound.click(); copyLink(); return; }
    if (lob && e.target.closest('[data-pub]')) { sound.init(); sound.click(); setPub(!(LB().meta && LB().meta.pub)); return; }
    if (e.target.closest('.locked')) return;      // (in a lobby a guest's track, weather and laps are the host's)
    if (e.target.closest('[data-prev]')) { sound.init(); sound.click(); MS.row = 'mode'; goScr(S.pick === 'week' ? 'week' : 'tt'); return; }      // (the small board: its big page, as Enter on ZEITFAHREN; the week's list: the week's page)
    const oc = e.target.closest('[data-oc]');
    if (oc) { sound.init(); const [kind, n] = oc.dataset.oc.split(':'), list = kind === 'race' ? RACESET() : SETUP(), i = +n, sg = e.target.closest('[data-ov]'), od = e.target.closest('[data-od]'), it = list[i]; MS.row = it.k; if (sg) setOpt(it, it.opts[+sg.dataset.ov][0]); else cycleSetup(i, od ? +od.dataset.od : 1, list); return; }
    const t = e.target.closest('[data-step],[data-track],[data-sky],[data-bike],[data-pick],[data-start],[data-corner],[data-laps],[data-pa],[data-pl],[data-watch]'); if (!t) return;
    sound.init(); sound.click(); const ds = t.dataset;
    if (ds.step) { const bikes = !!t.closest('.bk-card'); MS.row = bikes ? 'bike' : 'track'; if (bikes) pickBike(+ds.step); else pickTrack(+ds.step); return; }
    if (ds.sky) { MS.row = 'weather'; setWeather(ds.sky); }
    else if (ds.track) { MS.row = 'track'; renderMain(); }      // (a click on a card: its row)
    else if (ds.bike) { MS.row = 'bike'; renderMain(); }
    else if (ds.pick) { MS.row = 'mode'; S.pick = ds.pick; save(); if (ds.pick === 'friends') goScr('friends'); else renderMain(); }      // (a click chooses ZEITFAHREN / RENNEN and shows what it brings; MULTIPLAYER opens its page)
    else if (ds.laps) { MS.row = 'laps'; setLaps(+ds.laps); }
    else if (ds.watch) { MS.row = 'watch'; lobbyWatch(); }
    else if (ds.pl || ds.pa) {      // the host chooses a player in the list (and what to do with him, playerActs)
      const o = lobbyOthers(), i = o.findIndex((q) => q.id === (ds.pl || t.closest('[data-pl]').dataset.pl)); if (hostPicks() || i < 0) return;
      MS.row = 'players'; MS.pl = i; if (ds.pa) { const a = playerActs(o[i])[+ds.pa]; if (a) a.run(); } else renderMain();
    }
    else if (ds.start) { MS.row = 'start'; if (lob) lobbyGo(); else mainStart(); }
    else if (ds.corner) { MS.row = 'corner'; MS.corner = +ds.corner; (lob ? lobbyCorner() : cornerItems())[MS.corner][1](); }
  }
  function menuItems() {
    const O = AX.Online, scr = MS.scr;
    if (scr === 'lobby') {      // the lobby's actions by id: the corner (lobbyCorner) and APEX._ui.menuItem (tools/net/lobby-checks.md); the screen is renderMain's
      const L = O.Lobby, me = L.meta, host = L.isHost();
      if (L.status !== 'in' || !me) return [{ id: 'leave', label: T.lbLeave, run: leaveLobby }];
      const it = [host ? { id: 'start', label: T.lbStart, run: hostStart } : { id: 'ready', label: me.ready ? T.lbUnready : T.lbReady, run: () => { if (!me.watch) L.update({ ready: !me.ready }); } },      // (one who watches: nothing, as his big button - his watching row takes it back)
        { id: 'watch', label: me.watch ? T.lbUnwatch : T.lbWatch, run: () => L.update({ watch: !me.watch, ready: false }) }];
      if (raceOn()) it.unshift({ id: 'watchrace', label: T.lbWatchRace, run: joinWatch });      // a race is on: watch it now instead of waiting
      if (host) it.push({ id: 'pub', label: me.pub ? T.lbMakePriv : T.lbMakePub, run: () => setPub(!me.pub) });      // (the host's switch, drawn in the head)
      it.push({ id: 'copy', label: T.lbCopy, run: copyLink }, { id: 'leave', label: T.lbLeave, run: leaveLobby });
      return it;
    }
    // (the time trial and friends pages draw through pageRows / renderPage, never this list)
    if (scr === 'settings') return settingsRows(false).concat([{ id: 'impressum', label: T.impressum, cls: 'small', run: () => openLegal(CONTACT.impressum) }, { id: 'datenschutz', label: T.datenschutz, cls: 'small', run: () => openLegal('datenschutz.html') }, { id: 'credits', label: T.creditsPage, cls: 'small', run: () => openLegal('credits.html') }],
      CONTACT.discord ? [{ id: 'discord', label: T.discord, cls: 'small', run: () => openLegal(CONTACT.discord) }] : [], CONTACT.mail ? [{ id: 'kontakt', label: T.kontakt, cls: 'small', run: openMail }] : [], CONTACT.donate ? [{ id: 'donate', label: T.donate, cls: 'small', run: () => openLegal(CONTACT.donate) }] : [],      // (not filled in yet: not there)
      O.up && O.hasName() && (LB().status === 'off' || LB().status === 'error') ? [{ id: 'delete', label: T.delItem, cls: 'small', run: askDelete }] : [],      // (SPIELER LÖSCHEN: not under a live lobby presence)
      [{ id: 'confirm', label: T.confirm, cls: 'act-go' + (pendingSet() ? ' pend' : ''), pin: true, note: confirmNote(false), run: confirmSettings },      // (CONFIRM and BACK stay under the list that scrolls)
        { id: 'back', label: T.back, cls: 'small', pin: true, note: dropNote, run: () => goScr(menuHome()) }]);
    return [{ label: T.back, cls: 'small', run: () => goScr(menuHome()) }];
  }
  /* the settings, in the menu and in the pause (inGame), both ending in CONFIRM and BACK: graphics wait for CONFIRM and BACK
     (or Esc, or leaving the pause) drops them; the rest (volume, language, steering assist, recording) takes effect at once. In the pause
     CONFIRM sets the resolution at once and the rest waits for the next start - a race is not torn down under you */
  /* in the menu, graphics only change the setting: the world on show is built again on CONFIRM. (The sky is chosen on the main screen's track card and built by START.)
     MS.gfx0 holds what they were before the first change; BACK (and Esc) puts them back */
  /* every other setting takes effect at once, to be tried (the volume, the rumble's strength, the language), but is kept only by CONFIRM
     too: BACK, Esc, B or leaving the pause put all of them back as they were when the page was opened (Benedikt 2026-12-05: "changes sich
     die settings ja auch schon wenn man sie ändert und escape clicked, ohne das man confirmed"). MS.gfx0 holds every setting's value
     before the first change; pendingSet: anything changed, pendingGfx: the graphics */
  const GFX = ['quality'];
  const pendingGfx = () => !!MS.gfx0 && GFX.some((k) => MS.gfx0[k] !== S[k]);
  const pendingSet = () => !!MS.gfx0 && Object.keys(MS.gfx0).some((k) => MS.gfx0[k] !== S[k]);
  const markGfx = () => { if (!MS.gfx0) { MS.gfx0 = {}; for (const r of settingsRows(false)) MS.gfx0[r.k] = S[r.k]; } };
  const gfxNote = (n, inGame) => () => (pendingGfx() ? n() + ' ' + (inGame ? T.pendNoteG : T.pendNote) : n());
  function dropGfx(inGame) {
    const o = MS.gfx0; if (!o) return; MS.gfx0 = null;
    for (const r of settingsRows(!!inGame)) if (r.k in o && S[r.k] !== o[r.k]) { S[r.k] = o[r.k]; if (r.after) r.after(); }      // (each put back as a change would: the volume, the language, the tape)
    save();
  }
  function confirmSettings() {
    const go = pendingGfx(); MS.gfx0 = null;
    if (!go) { goScr(menuHome()); return; }
    resize(); goScr(menuHome());      // (no world on show: the next START builds it in the new quality)
  }
  const confirmNote = (g) => () => (pendingGfx() ? (g ? T.confirmNoteG : T.confirmNote) : pendingSet() ? T.confirmSet : (g ? T.confirmNoneG : T.confirmNone));
  const dropNote = () => (pendingSet() ? T.dropNote : '');
  function settingsRows(inGame) {
    const rows = [
      { k: 'quality', label: T.quality, opts: [['trash', T.qT], ['ultra', T.qU], ['low', T.q0], ['medium', T.q1], ['high', T.q2]], note: gfxNote(() => T.qNote[S.quality]) },
      { k: 'kbAssist', label: T.kbAssist, opts: [['on', T.on], ['off', T.off]], note: () => (S.kbAssist === 'on' ? T.noteKbA : T.noteKbOff) },
      { k: 'rumble', label: S.lang === 'de' ? 'VIBRATION' : 'RUMBLE', opts: [['on', T.on], ['off', T.off]], note: () => (S.lang === 'de' ? 'Der Controller zeigt dir die Strecke: schwarze Striche, Rutschen und Blockieren (stärker, je näher am Sturz), Kerbs, Gras, ein Rad, das wieder aufsetzt, und der Sturz. Nur mit einem Pad, das vibrieren kann (Chrome, Edge).' : 'The controller lets you feel the road: black lines, slides and lock-ups (stronger the closer to a crash), kerbs, grass, a wheel setting down, a crash. Only with a pad that can (Chrome, Edge).') },
      { k: 'rumbleK', label: S.lang === 'de' ? 'VIBRATIONSSTÄRKE' : 'RUMBLE STRENGTH', opts: RUMBLE_K.map((x) => [x, Math.round(x * 100) + ' %']), note: () => (S.lang === 'de' ? 'Wie stark der Controller vibriert, alles zusammen. Unter etwa 60 % spürst du die leichten Sachen (schwarze Striche, Grip) nicht mehr, nur noch Kerbs, Rutschen und Stürze. Sofort zu spüren, BESTÄTIGEN behält es.' : 'How hard the controller rumbles, all of it. Below about 60 % the light things (black lines, grip) are no longer felt, only kerbs, slides and crashes. Felt at once, CONFIRM keeps it.') },
      { k: 'tyrePos', label: T.tyrePos, opts: [['bottom', T.tyreDown], ['top', T.tyreUp]], note: () => T.tyreNote },
      { k: 'rec', label: S.lang === 'de' ? 'AUFZEICHNUNG' : 'RECORD RUNS', opts: [['off', T.off], ['on', T.on]], note: () => (S.lang === 'de' ? 'Speichert jeden Lauf als Datei (Eingaben und Fahrwerte). Die Dateien gehören in den Ordner aufnahmen/.' : 'Saves every run as a file (inputs and ride data). Put the files into the aufnahmen/ folder.') },
      { k: 'ghost', label: T.ghostOf, opts: [['on', T.on], ['off', T.off]], note: () => T.ghostNote },
      { k: 'vol', label: T.volume, opts: Array.from({ length: 11 }, (_, i) => [i / 10, i * 10 + ' %']), note: T.volNote, after: () => { sound.init(); sound.setVolume(S.vol); } },
      { k: 'lang', label: S.lang === 'de' ? 'SPRACHE' : 'LANGUAGE', opts: [['de', 'DEUTSCH'], ['en', 'ENGLISH']], note: T.langNote }
    ];
    for (const r of rows) r.before = markGfx;      // (every change: what all were before, for BACK)
    if (!inGame) return rows;
    return rows.map((it) => {
      if (it.k === 'quality') return Object.assign({}, it, { note: gfxNote(() => T.setNext, true) });      // (as in the menu: waits for CONFIRM, BACK puts it back)
      if (it.k === 'rec') return Object.assign({}, it, { after: () => { if (G.tape) G.tape.keep = S.rec === 'on'; } });
      if (it.k === 'lang') return Object.assign({}, it, { after: () => applyLang() });
      if (it.k === 'ghost') return Object.assign({}, it, { note: () => (S.ghost === 'on' && !G.ghostVis && G.best && G.best.g ? T.ghostNote + ' ' + T.ghostNext : T.ghostNote) });      // AUS hides it at once; AN builds nothing mid-run
      return it;
    });
  }
  function applyLang() {
    T = STR[S.lang] || STR.de; document.documentElement.lang = S.lang;
    document.querySelectorAll('[data-i18n]').forEach((e) => { const k = e.dataset.i18n; if (typeof T[k] === 'string') e.textContent = T[k]; });
    $('lgImp').textContent = T.impressum; $('lgDat').textContent = T.datenschutz; $('lgCred').textContent = T.creditsPage; $('lgDis').textContent = T.discord; $('lgMail').textContent = T.kontakt; $('lgDon').textContent = T.donate; $('resDonate').textContent = T.resDonate;
    $('lgImp').href = CONTACT.impressum; $('lgDis').href = CONTACT.discord || '#'; $('lgMail').href = CONTACT.mail ? 'mailto:' + CONTACT.mail : '#';
    $('lgDon').href = CONTACT.donate || '#'; $('resDonate').href = CONTACT.donate || '#';
    show('lgDis', !!CONTACT.discord); show('lgMail', !!CONTACT.mail); show('lgDon', !!CONTACT.donate); show('resDonate', !!CONTACT.donate);      // (not filled in yet: no link)
  }
  function renderMenu() {
    applyLang(); const L = LISTS.m, main = MS.scr === 'main' || MS.scr === 'lobby' || !!PAGES[MS.scr];      // (the lobby is the main screen in lobby mode)
    $('menu').dataset.scr = MS.scr; $('menu').classList.toggle('sub-mode', MS.scr === 'settings' || MS.scr === 'controls');
    $('menu').classList.toggle('main-mode', main); $('menu').classList.toggle('page-mode', !!PAGES[MS.scr]); show('mMain', main);
    show('mBack', MS.scr !== 'main' && MS.scr !== 'lobby'); $('mBack').querySelector('span').textContent = { tt: T.modeTT, week: T.modeWeek, friends: T.friends, settings: T.settings, controls: T.controls }[MS.scr] || '';
    const dr = AX.TRACKS[shownTrack()]; $('mCredits').textContent = dr && dr.real ? T.credits : ''; show('mCredits', !!(dr && dr.real) && MS.scr !== 'settings' && MS.scr !== 'controls');
    show('mLegal', main); show('mFoot', main); if (main) setFoot('mFoot', MS.scr === 'tt' ? 'navBoard' : MS.scr === 'main' ? 'navMain' : MS.scr === 'lobby' ? 'navLobby' : 'nav');
    if (main) { show('mControls', false); renderMain(); return; }
    L.items = menuItems(); L.sel = clamp(L.sel, 0, L.items.length - 1);
    $('mHead').textContent = { tt: T.modeTT, friends: T.friends, settings: T.settings, controls: T.controls }[MS.scr] || '';
    $('brandSub').textContent = AX.TRACKS[S.track].name;
    renderList(L); setFoot('mKeys', 'nav'); renderControls(); if (MS.scr === 'settings') noteHold(L); else $('mNote').style.minHeight = ''; fitSub();
  }
  /* the settings and controls panels in a window too small for them (Benedikt 2026-12-05: "zu hoch und wird oben und unten vom
     Bildschirm abgeschnitten"; the controls under the back arrow on narrow screens, and to fit an iPad): each stays clear of the back arrow
     top left when it would reach under it, and within the window. The settings list then scrolls (listInView); the controls sheet goes
     to one column where two would be cramped, and smaller - down to SHEET_MIN of its size - before, as a last resort, it scrolls too */
  const SHEET_MIN = 0.72, SHEET_TWO = 880;      // [of --ui], [px of the sheet's own width for two columns]
  function fitSub() {
    if (G.state !== 'menu' || (MS.scr !== 'settings' && MS.scr !== 'controls')) return;
    uiScale();      // (the window's measures as they are now: a resize can reach the page after the screen was drawn in its new size)
    const m = $('menu').style, ui = +getComputedStyle(document.documentElement).getPropertyValue('--ui') || 1, ctl = MS.scr === 'controls';
    const el = ctl ? $('mControls') : document.querySelector('#menu .m-col'), back = $('mBack').getBoundingClientRect(), gap = Math.max(10, innerHeight * 0.025);
    const clear = () => { const r = el.getBoundingClientRect(); return r.left >= back.right + 8 || r.right <= back.left - 8; };
    const place = (top) => { m.setProperty('--sub-top', top + 'px'); m.setProperty('--sub-bot', gap + 'px'); };
    if (!ctl) { place(gap); if (!clear()) place(back.bottom + gap * 0.6); listInView(LISTS.m, false); return; }
    el.classList.remove('one', 'scrolls'); place(gap);
    const tryZ = (z) => { el.style.setProperty('--cz', z); el.classList.toggle('one', el.clientWidth < SHEET_TWO); if (!clear()) place(back.bottom + gap * 0.6);
      return el.getBoundingClientRect().height <= innerHeight - parseFloat(m.getPropertyValue('--sub-top')) - gap + 0.5; };
    let z = ui; while (!tryZ(z) && z > ui * SHEET_MIN + 1e-6) { place(gap); z = Math.max(ui * SHEET_MIN, z * 0.95); }
    el.classList.toggle('scrolls', !tryZ(z)); listEdges(el);
  }
  // the controls page's sheet: the keys, the pad's symbol of the pad in the hand, what they do (hidden on the other list screens)
  function renderControls() {
    const ctl = $('mControls'); show('mControls', MS.scr === 'controls');
    if (MS.scr !== 'controls') return;
    // each row: the keys, the pad's symbol for the same action (the family of the pad in the hand, generic without one), what it does
    const fam = G.pad ? G.pad.family : 'generic', PADOF = { W: 'throttle', S: 'frontBrake', Leertaste: 'rearBrake', Space: 'rearBrake', 'A D': 'steer', '← →': 'body', '↑': 'body', '↓': 'body', C: 'camera', Q: 'look', R: 'respawn', Esc: 'pause' };
    const kbds = (txt) => txt.split(' ').map((x) => '<kbd>' + x + '</kbd>').join('');
    const grp = (h, rows) => '<div class="grp"><h4>' + h + '</h4><div class="rows">' + rows.map(([k, d]) => '<div class="r"><span class="ks">' + kbds(k) + '</span><span class="ks pd">' + (PADOF[k] ? kbds(AX.Pad.glyph(fam, PADOF[k])) : '') + '</span><span class="d">' + d + '</span></div>').join('') + '</div></div>';
    ctl.innerHTML = '<div class="tip">' + [T.ctlPadH, T.padFam[fam]].filter(Boolean).join(' · ') + '</div>' + grp(T.ctlRide, T.ctl) + grp(T.ctlBody, T.ctlB).replace('class="grp"', 'class="grp one"') + grp(T.ctlMore, T.ctlM) + '<div class="grp"><div class="rows"><div class="tip">' + T.ctlTip + '</div></div></div>';
  }
  const thumbs = {}; function thumbTrack(id) { return thumbs[id] || (thumbs[id] = (G.track && G.track.id === id) ? G.track : new AX.Track(id)); }
  function initUI() {
    S.vol = Math.round(S.vol * 10) / 10;
    AX.Online.Lobby.onchange = lobbyChanged; AX.Online.Lobby.onmsg = lobbyMsg; setInterval(lobbyTick, 500);
    AX.Online.Lobbies.onchange = () => { if (G.state === 'menu' && MS.scr === 'friends' && !G.nameOpen) renderMenu(); };      // (the public lobbies came or went: ONLINE draws its list again)
    $('mMain').addEventListener('click', mainClick); $('pList').addEventListener('click', pauseAidsClick); initSwipe(); $('mBack').addEventListener('click', () => { sound.init(); sound.click(); goBack(); });
    TRACK_PICS.forEach(trackPic);      // (every track's picture loads once, beside the boot's files: browsing the cards finds each one there)
    window.addEventListener('resize', () => { if (G.state === 'menu' && MS.scr === 'settings') noteHold(LISTS.m); if (G.pauseScr === 'settings') noteHold(LISTS.p); fitSub(); for (const L of [LISTS.m, LISTS.p]) listInView(L, false); });
    for (const id of ['mList', 'pList', 'mControls']) $(id).addEventListener('scroll', (e) => listEdges(e.currentTarget), { passive: true });
  }

  /* ------------------------------------------------------------------ main loop */
  let last = performance.now();
  /* heat haze behind the player's exhaust: strongest standing on the grid with the engine hot, thinned out by the airflow at speed */
  const _hz0 = new THREE.Vector3(), _hz1 = new THREE.Vector3(), _hz2 = new THREE.Vector3(), _hzU = new THREE.Vector3();
  function updateHaze(dt) {
    const u = post.mFinal.uniforms, p = G.player, vis = G.vis[0]; u.uHzA.value = 0;
    if (!p || !vis || !vis.exhaustPos || p.crashed || vis.rider.pov) return;
    const load = clamp((p.rpm - p.spec.idle) / (p.spec.redline - p.spec.idle), 0, 1) * (0.35 + 0.65 * (p.throttle || 0));
    G.hazeT = (G.hazeT || 0) + (load - (G.hazeT || 0)) * (load > (G.hazeT || 0) ? 0.5 : 0.12) * dt;
    const sp = Math.abs(p.speed), cx = Math.cos(p.yaw), sz = Math.sin(p.yaw), len = 0.55 + Math.min(sp, 40) * 0.02, rise = 0.38 / (1 + sp * 0.25);
    vis.exhaustPos(_hz0); _hz1.set(_hz0.x - cx * len, _hz0.y + rise, _hz0.z - sz * len);
    const r0 = 0.11, r1 = 0.26, str = (0.5 + 0.5 * G.hazeT) / (1 + sp / 28);
    _hzU.set(0, 1, 0).applyQuaternion(camera.quaternion);
    _hz2.copy(_hz0).addScaledVector(_hzU, r0).project(camera); const d0 = _hz0.distanceTo(camera.position), d1 = _hz1.distanceTo(camera.position);
    _hz0.project(camera); _hz1.project(camera);
    if (_hz0.z > 1 || _hz1.z > 1 || Math.abs(_hz0.x) > 1.4 || Math.abs(_hz0.y) > 1.4 || d0 > 30) return;
    const rs = Math.abs(_hz2.y - _hz0.y) * 0.5;      // radius on screen, in units of the picture's height
    u.uHz.value.set(_hz0.x * 0.5 + 0.5, _hz0.y * 0.5 + 0.5, _hz1.x * 0.5 + 0.5, _hz1.y * 0.5 + 0.5);
    u.uHzR.value.set(rs, rs * (r1 / r0) * (d0 / Math.max(d1, 0.5)), G.time, camera.aspect); u.uHzA.value = rs * 0.055 * str;
  }

  /* the menu's frame: the garage, the camera round the bike as the input since the last frame turned it (and never otherwise) */
  const GARAGE_LOOK = { exp: 1.0, bloom: 0.45, vig: 0.36, sat: 1.05 };
  function garageFrame(dt) {
    const R = AX.Garage.STICK_RAD * dt;
    const sy = boardStick(ORBIT.stickY, dt) ? 0 : ORBIT.stickY;      // (on the time trial's page the stick's up / down scrolls the board)
    G._orbit = AX.Garage.orbitStep(G._orbit, { dYaw: ORBIT.dYaw + ORBIT.stickX * R, dPitch: ORBIT.dPitch + sy * R }, dt); ORBIT.dYaw = ORBIT.dPitch = 0;      // (the stick turns it the way a drag in the same direction does)
    const q = AX.Garage.camPose(G._orbit, AX.Garage.center());
    camera.position.set(q.pos.x, q.pos.y, q.pos.z); camera.up.set(0, 1, 0); camera.lookAt(q.look.x, q.look.y, q.look.z);
    if (camera.fov !== 30) { camera.fov = 30; camera.updateProjectionMatrix(); }
    post.tilt = 0.7; post.focusY = 0.45; post.mFinal.uniforms.uHzA.value = 0;
    updateAudio(dt); G._drawn = 'garage';
    if (!G._noRender) garageDraw(camera);
  }
  // the garage's own exposure and grade for this picture; the world's (js/passstyle.js applyRenderer) stay as they are around it
  function garageDraw(cam) {
    const u = post.mFinal.uniforms, keep = [renderer.toneMappingExposure, u.uBloom.value, u.uVig.value, u.uSat.value];
    renderer.toneMappingExposure = GARAGE_LOOK.exp; u.uBloom.value = GARAGE_LOOK.bloom; u.uVig.value = GARAGE_LOOK.vig; u.uSat.value = GARAGE_LOOK.sat;
    post.render(garage, cam);
    [renderer.toneMappingExposure, u.uBloom.value, u.uVig.value, u.uSat.value] = keep;
  }
  // a lobby race's world warming up behind the loading screen while the menu stands (lobbyPrep): drawn from the start
  function warmPrepFrame(dt) { updateAudio(dt); G._drawn = 'world'; if (!G._noRender) warmShot('world', WARM.pose); }
  // the menu camera back to its start: the three-quarter view from the front
  function orbitHome() { G._orbit = Object.assign({}, AX.Garage.START); ORBIT.dYaw = ORBIT.dPitch = 0; ORBIT.drag = null; }

  function frame(now) {
    if (!G._manual) requestAnimationFrame(frame);
    if (G._jank && (G._jankN = (G._jankN || 0) + 1) % 2) { const t = performance.now() + G._jank; while (performance.now() < t) { /* a test's hitch (warm.check) */ } }
    const rawDt = (now - last) / 1000, dt = Math.min(0.05, rawDt); last = now;
    if (WARM) warmTick(performance.now()); else measure(rawDt);      // (frames behind the loading screen: the warm-up's, not the frame-rate meter's)
    readPad(); rumbleFrame(now);
    if (G.state === 'menu') { G.time += dt; if (WARM && WARM.prep) warmPrepFrame(dt); else garageFrame(dt); return; }      // (no world behind the menu: it is built at START)
    if (!G.world) return;
    G._drawn = 'world';
    const running = G.state === 'race' || G.state === 'countdown' || G.state === 'finished' || G.state === 'results' || G.state === 'replay';
    const sub = running && (!G._manual || G._clock);      // the keys by their own moments (above); a tool's frames: as the frame begins
    if (!sub) readInput(kbSync());
    if (running) {
      G.acc += dt; let n = 0;
      // a step covers the moments from now - G.acc on (G.acc in s, the clock in ms), one step long: it takes the keys as they were halfway through it
      while (G.acc >= H && n++ < 8) { if (sub) readInput(kbAt(now - (G.acc - H * 0.5) * 1000)); stepSim(); G.acc -= H; }
      if (n >= 8) { G.acc = 0; kbAt(now); }
    }
    const p = G.player;
    // draw every bike between its last two physics states, so motion is smooth at any refresh rate
    const a = running ? clamp(G.acc / H, 0, 1) : 1;
    for (let i = 0; i < G.bikes.length; i++) {
      const b = G.bikes[i], r = G.rs[i] || (G.rs[i] = {}); Object.assign(r, b);
      if (b._px !== undefined && !b.crashed && Math.hypot(b.x - b._px, b.z - b._pz) < 3) {
        r.x = lerp(b._px, b.x, a); r.z = lerp(b._pz, b.z, a); r.yaw = b._pyaw + AX.wrapAngle(b.yaw - b._pyaw) * a;
        r.lean = lerp(b._plean, b.lean, a); r.pitch = lerp(b._ppitch, b.pitch, a); r.y = lerp(b._py || 0, b.y || 0, a);
      }
      AX.Models.syncBike(G.vis[i], r, running ? dt : 0, G.time);      // paused: the wheels stand still too
      if (i === 0 && G.spectate) { G.vis[0].root.visible = false; G.vis[0].rider.group.visible = false; }      // (a spectator's parked bike is not seen)
      // knee sliders, elbows and boots that touch the asphalt draw a hair-thin, pale line (Task 11a: thinner and about a third as dark -
      // knee 0.022 m at 0.5, elbow 0.02 at 0.45, boot 0.03 at 0.5 before; in a buffer of their own that never draws them under 1.5 px, js/fx.js)
      const rig = G.vis[i].rider, near = b === p || distToPlayer(b) < 70, HL = G.skid.hair;
      for (let s = 0; s < 2; s++) {
        const kd0 = near && !b.crashed && rig.kneeDown[s], ed0 = near && !b.crashed && rig.elbowDown[s];
        // only asphalt and kerbs take a line (grass, gravel and dirt do not), and only there do they scrape
        const kd = kd0 && hardAt(b, rig.parts.legs[s].kn.getWorldPosition(_kv));
        if (kd) HL.mark(5000 + i * 4 + s, _kv.x, _kv.z, 0.010, 0.16, (b.track.roadY ? b.track.roadY(_kv.x, _kv.z, b.idx) : b.y || 0) + 0.033); else HL.mark(5000 + i * 4 + s, 0, 0, 0, 0);
        const ed = ed0 && hardAt(b, rig.parts.arms[s].el.getWorldPosition(_kv));
        if (ed) HL.mark(5002 + i * 4 + s, _kv.x, _kv.z, 0.009, 0.14, (b.track.roadY ? b.track.roadY(_kv.x, _kv.z, b.idx) : b.y || 0) + 0.033); else HL.mark(5002 + i * 4 + s, 0, 0, 0, 0);
        const fd = near && !b.crashed && rig.footDown[s] && hardAt(b, rig.parts.legs[s].foot.getWorldPosition(_kv));
        if (fd) HL.mark(6000 + i * 2 + s, _kv.x, _kv.z, 0.014, 0.16, (b.track.roadY ? b.track.roadY(_kv.x, _kv.z, b.idx) : b.y || 0) + 0.033); else HL.mark(6000 + i * 2 + s, 0, 0, 0, 0);
        if (b === p) { G.kneeOn = (G.kneeOn || 0) * 0.9 + (kd ? 0.1 : 0) + (ed ? 0.1 : 0) + (fd ? 0.08 : 0); }
      }
    }
    // ghost playback
    if (G.ghostVis) {
      const g = G.ghost && G.ghost.g; const vis = G.ghostVis; let on = false;
      if (G.ghostRep && G.state !== 'menu' && G.state !== 'replay') {
        const gb = G.ghostRep.b, a = G.state === 'race' || G.state === 'finished' ? clamp(G.acc / H, 0, 1) : 1, r = G.ghostRS || (G.ghostRS = {}); Object.assign(r, gb);
        if (gb._px !== undefined && !gb.crashed && Math.hypot(gb.x - gb._px, gb.z - gb._pz) < 3) { r.x = lerp(gb._px, gb.x, a); r.z = lerp(gb._pz, gb.z, a); r.yaw = gb._pyaw + AX.wrapAngle(gb.yaw - gb._pyaw) * a; r.lean = lerp(gb._plean, gb.lean, a); r.pitch = lerp(gb._ppitch, gb.pitch, a); r.y = lerp(gb._py || 0, gb.y || 0, a); }
        on = !G.ghostRep.done && G.ghostRep.i > 0; GH.x = r.x; GH.z = r.z; if (on) AX.Models.syncBike(vis, r, dt, G.time);
      } else if (g && p.lap >= 0 && G.state !== 'menu' && G.state !== 'replay') { const f = p.lapTime * 30, i0 = Math.floor(f); const S6 = G.ghost.v === 6 ? 6 : 5; if (i0 * S6 + 2 * S6 - 1 < g.length) { const a = i0 * S6, k = f - i0; on = true; GH.x = lerp(g[a], g[a + S6], k); GH.z = lerp(g[a + 1], g[a + S6 + 1], k); GH.yaw = g[a + 2] + AX.wrapAngle(g[a + S6 + 2] - g[a + 2]) * k; GH.lean = lerp(g[a + 3], g[a + S6 + 3], k); GH.pitch = lerp(g[a + 4], g[a + S6 + 4], k); GH.y = S6 === 6 ? lerp(g[a + 5], g[a + 11], k) : 0; GH.slope = 0; AX.Models.syncBike(vis, GH, dt, G.time); } }
      vis.root.visible = on && (G.ghostBoard || S.ghost !== 'off') && Math.hypot(GH.x - p.x, GH.z - p.z) > 2.5; vis.rider.group.visible = vis.root.visible;      // (GEIST AUS from the pause hides your own at once)
    }
    syncWatching(dt);
    if (G.net) { netSend(); netRecSelf(); if (G.state === 'replay' && G.replayNet) replayRiders(dt); else drawRemotes(dt); }
    if (G.state !== 'paused') {
      const sc = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
      G.smoke.update(dt, sc); G.sparks.update(dt, sc); if (G.spray) G.spray.update(dt, sc);
    }
    G.skid.flush(); updateCamera(dt); G.skid.view(camera);      // (a full tyre-mark buffer gives way behind the camera, js/fx.js)
    // speed lines: from about 70 km/h, fully there from about 160; not in the TV camera, looking back, or lying on the road
    if (G.speedLines) { const p = viewed(), on = p && !p.crashed && !G.camBack && S.cam !== 'tv' && (G.state === 'race' || G.state === 'finished' || G.state === 'countdown' || G.state === 'replay' || G.state === 'paused');
      G.speedLines.update(G.state === 'paused' ? 0 : dt, on ? smoothstep(20, 45, p.speed) : 0, p ? p.speed : 0, camera, renderer.domElement.height); } G.world.update(G.camLook, G.time); if (G.world.styled) AX.PassStyle.update(G.world, camera.position);
    updateHUD(dt); updateRadar(dt);
    updateAudio(dt);
    G.world.scene.updateMatrixWorld(); AX.RiderBatch.flush(G.world.scene);
    AX.Models.contactUpdate(G.vis.concat(G.remote ? Object.values(G.remote).map((r) => r.vis) : []));      // where the tyres touch: the ground shader darkens it
    updateHaze(dt);
    const shot = AX.Photo && !G._noRender && AX.Photo.frame(G, camera, post, renderer);      // the photo point takes its picture from the tripod first
    if (G.world.dirtFx) G.world.dirtFx.flush(renderer);      // the ruts pressed since the last frame
    // a photo was taken this frame: it has just drawn the shadow map, with everything where it is now and the map where it is now -
    // the game's own picture uses that one instead of drawing it a second time (the frame that takes the photo hitches less)
    const shAuto = renderer.shadowMap.autoUpdate; if (shot) renderer.shadowMap.autoUpdate = false;
    if (!G._noRender) worldDraw(camera);
    renderer.shadowMap.autoUpdate = shAuto;
  }
  // the world's picture from cam: the wet road's mirror, then the picture with its passes (js/fx.js)
  function worldDraw(cam) {
    const mir = G.mirror; if (mir) AX.WetMirror.render(mir, G.world.scene, cam, mirrorBikes());
    post.render(G.world.scene, cam);
    if (mir) AX.WetMirror.done(mir);
  }
  // every bike there is, for the wet road's mirror (js/wet.js leaves out the hidden ones)
  const _mb = [];
  function mirrorBikes() { _mb.length = 0; for (const v of G.vis) _mb.push(v); if (G.ghostVis) _mb.push(G.ghostVis); if (G.remote) for (const k in G.remote) if (G.remote[k].vis) _mb.push(G.remote[k].vis); return _mb; }
  /* frame-rate meter + dynamic resolution */
  function measure(rawDt) {
    if (rawDt > 0.25) return;           // tab switch / loading hitch
    G.fpsT += rawDt; G.fpsN++;
    if (G.fpsT < 1) return;
    G.fps = G.fpsN / G.fpsT; G.fpsT = 0; G.fpsN = 0;
    const racing = G.state === 'race' || G.state === 'countdown';
    if (racing && G.fps < 52) { G.slowT++; G.fastT = 0; } else if (G.fps > 58) { G.fastT++; G.slowT = 0; } else { G.slowT = 0; G.fastT = 0; }
    const now = performance.now();
    // a step down that bought nothing: the frames are held back by the screen or the browser (a 50 Hz monitor, a 30 fps power-saving
    // cap), not by the GPU - take the step back and leave the resolution alone from here on
    if (G.dynCheck && now - G.dynCheck.t > 2500) {
      if (G.fps < G.dynCheck.fps * 1.08) { G.dyn = G.dynCheck.dyn; G.dynLocked = true; G.downs--; resize(); }
      G.dynCheck = null;
    }
    if (G.slowT >= 3 && G.dyn > 0.55 && !G.dynLocked && !G.dynCheck) { G.dynCheck = { t: now, fps: G.fps, dyn: G.dyn }; G.dyn = Math.max(0.55, G.dyn - 0.12); G.slowT = 0; G.lastDown = now; G.downs++; resize(); }
    else if (G.fastT >= 10 && G.dyn < 1 && G.downs < 3 && now - G.lastDown > 45000) { G.dyn = Math.min(1, G.dyn + 0.06); G.fastT = 0; resize(); }
    const el = $('fps'); if (el && !el.classList.contains('hidden')) {
      el.textContent = Math.round(G.fps) + ' FPS · ' + Math.round(renderer.domElement.width) + '×' + Math.round(renderer.domElement.height) + (G.dyn < 1 ? ' (auto ' + Math.round(G.dyn * 100) + '%)' : '');
      el.className = G.fps < 45 ? 'bad' : G.fps < 57 ? 'mid' : '';
    }
  }
  const QI = {};      // the player's inputs, to a thousandth (AX.quantInput): exactly what the tape keeps
  const GH = { x: 0, z: 0, yaw: 0, lean: 0, pitch: 0, speed: 40, aLong: 0, spin: 0, slipAngle: 0, steer: 0, brake: 0, surf: 0, crashed: false, rd: {} };
  const others = [];
  const NOFX = { squeal: 0, rearSkid: 0, frontSkid: 0, kerb: 0, scrape: 0 }, LST = {};
  // a rider online, as the sound wants a bike: his velocity from heading and speed, no tyre sounds (they are not on the wire)
  function listenerOf(b) { return Object.assign(LST, b, { vx: Math.cos(b.yaw) * (b.speed || 0), vz: Math.sin(b.yaw) * (b.speed || 0), fx: NOFX, limiter: false, shiftT: 0, tcCut: 0, idx: Math.round(b.idx) || 0, fb: 0 }); }
  function updateAudio(dt) {
    if (G.state === 'menu') { const sp = AX.BIKES[S.bike]; if (sound.ready && sp) sound.update(dt, { player: { rpm: sp.idle, thr: 0, spec: sp, vol: 0.35 }, others: [], speed: 0 }); return; }      // (the bike on the stand, idling)
    if (!G.player || !sound.ready) return; const W = G.watch && G.remote && G.remote[G.watch], p = W ? listenerOf(W.b) : G.player;      // (looking at a rider online: his engine and his wind are yours)
    if (G.state === 'paused') { sound.update(dt, { player: { rpm: p.spec.idle, thr: 0, spec: p.spec, vol: 0 }, others: [], speed: 0 }); return; }
    if (G.state === 'warm') { sound.update(dt, { player: { rpm: p.spec.idle, thr: 0, spec: p.spec, vol: 0.35 }, others: [], speed: 0 }); return; }      // (behind the loading screen: idling, as on the stand)
    others.length = 0; const rx = camera.matrixWorld.elements[0], rz = camera.matrixWorld.elements[2];
    for (let i = W ? 0 : 1; i < G.bikes.length; i++) { const b = G.bikes[i]; if (W && (G.spectate || b === G.player)) continue; const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz); if (d < 90) others.push({ rpm: b.rpm, thr: b.crashed ? 0 : b.throttle, cut: b.limiter || b.shiftT > 0, spec: b.spec, dist: d, pan: clamp((dx * rx + dz * rz) / 30, -0.85, 0.85), doppler: 1 + clamp(((p.vx - b.vx) * dx + (p.vz - b.vz) * dz) / (d + 0.5) / 343, -0.12, 0.12) }); }
    // riders online: the same voices, fed with the state they send (drawRemotes blends it); no velocity on the wire, so it is the heading times the speed
    for (const id in (G.remote || {})) {
      const r = G.remote[id], b = r.b; if (!r.vis.root.visible || r === W) continue;
      const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz); if (d >= 90) continue;
      const bvx = Math.cos(b.yaw) * b.speed, bvz = Math.sin(b.yaw) * b.speed;
      others.push({ rpm: b.rpm || b.spec.idle, thr: b.crashed ? 0 : b.throttle || 0, cut: false, spec: b.spec, dist: d, pan: clamp((dx * rx + dz * rz) / 30, -0.85, 0.85), doppler: 1 + clamp(((p.vx - bvx) * dx + (p.vz - bvz) * dz) / (d + 0.5) / 343, -0.12, 0.12) });
    }
    others.sort((a, b) => a.dist - b.dist); others.length = Math.min(others.length, 3);
    const f = p.fx, t = G.track; const nearPit = p.idx > t.pitFrom || p.idx < t.pitTo ? 1 : 0.25;
    // the kerb under either wheel (js/rumble.js asks each contact patch; the physics' fx.kerb only the bike's middle): one wheel 0.75, both 1, by speed as fx.kerb
    const kw = p.crashed || !(p.speed > 2) ? 0 : AX.Rumble.kerbWheels(p), kerbS = Math.max(f.kerb || 0, kw > 0 ? (kw >= 1 ? 1 : 0.75) * clamp(p.speed / 25, 0, 1) : 0);
    // traction control in the sound: a light cut only takes the load off the engine (ignition retard), a hard one leaves single sparks out (tc)
    sound.update(dt, { player: { rpm: p.rpm, thr: p.crashed ? 0 : p.throttle * (1 - 0.4 * (p.tcCut || 0)), cut: p.limiter || (p.shiftT > 0 && p.shiftDir > 0), tc: p.crashed ? 0 : clamp((p.tcCut || 0) - 0.25, 0, 0.55), pop: G.pop || 0, spec: p.spec, vol: 0.8 }, others, speed: p.speed, vmax: p.spec.dragTop, wind: { fb: p.crashed ? 0 : p.fb, hang: p.crashed ? 0 : p.hang, lean: p.crashed ? 0 : p.lean, brake: p.crashed ? 0 : p.brake, inside: S.cam === 'pov' || S.cam === 'chest' },
      squeal: p.crashed ? 0 : f.squeal, skid: p.crashed ? 0 : Math.max(f.rearSkid, f.frontSkid), kerb: p.crashed ? 0 : kerbS, surf: p.surf, scrape: f.scrape ? clamp(p.speed / 15, 0.2, 1) : clamp((G.kneeOn || 0) * 0.35, 0, 0.35), crowd: t.open ? passCrowd(p) : nearPit, sea: t.def.look === 'coast' ? 1 : 0, ...(t.open ? passEnv(p) : {}) });
    G.pop = 0;
  }

  /* pass ambience: crowd near the spectators, echo next to walls, birds in the forest, cowbells on the meadows */
  function passCrowd(p) {
    const W = G.world, pts = W && W.crowdPts; if (!pts || !pts.length) return 0; let best = 1e9;
    for (let k = 0; k < pts.length; k += 2) { const dx = pts[k] - p.x, dz = pts[k + 1] - p.z, d = dx * dx + dz * dz; if (d < best) best = d; }
    return AX.clamp(1 - Math.sqrt(best) / 45, 0, 1);
  }
  function passEnv(p) {
    const t = G.track, i = p.idx, lat = t.lateral(i, p.x, p.z); let wall = 0;
    for (const s of [0, 1]) if (t.barType[s][i] === 2) { const d = t.bar[s][i] - (s ? lat : -lat); wall = Math.max(wall, AX.clamp(1 - d / 6, 0, 1) * AX.clamp(t.wallH[s][i] / 2, 0.4, 1)); }
    const yMax = t.py[t.finishIdx] || 0, alt = AX.clamp((p.y - t.py[0]) / Math.max(1, yMax - t.py[0]), 0, 1);
    const water = t.stream ? AX.clamp(1 - (t.streamDist(p.x, p.z) - 4) / 55, 0, 1) : 0;
    return { wall, water, ambient: 1, forest: 0.7 * (1 - alt), meadow: 0.25 + 0.6 * alt };
  }

  /* a phone (a coarse pointer) with no gamepad: the game wants keys or a pad, so say so once; "trotzdem ansehen" closes it for the session */
  function phoneNotice() {
    let gone = false; try { gone = sessionStorage.getItem('apex_phone_ok') === '1'; } catch (e) { /* no storage */ }
    const coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches), pad = !!(navigator.getGamepads && Array.from(navigator.getGamepads()).some(Boolean));
    if (gone || !coarse || pad) return;
    $('phoneText').textContent = T.phone; $('phoneGo').textContent = T.phoneGo; show('phone', true);
    $('phoneGo').onclick = () => { show('phone', false); try { sessionStorage.setItem('apex_phone_ok', '1'); } catch (e) { /* kept for this page only */ } };
  }
  /* ------------------------------------------------------------------ boot */
  function boot() {
    const tr = takeHash();      // (a transfer link: the secret leaves the address bar at once)
    initUI(); applyLang(); resize(); phoneNotice(); $('loadText').textContent = T.fetching; $('loadCredits').textContent = ''; $('loadStory').textContent = ''; show('loading', true);      // (no world at boot: no 'building', no real road's credits)
    setTimeout(async () => {
      // the menu needs your bike (with WOCHE saved the week's too: the stand's), the rider and the garage - no world: that is built at START, whatever track is saved
      try { await Promise.all([S.bike, standBike()].filter((id, i, a) => a.indexOf(id) === i).map((id) => AX.Assets.ensureBike(id))); await AX.Assets.loadAll((f) => { $('loadText').textContent = T.fetching + ' ' + Math.round(f * 100) + ' %'; }); } catch (e) { console.warn('assets', e); }
      try { await AX.Garage.build(garage, { renderer }); } catch (e) { console.warn('garage', e); }      // (the menu comes anyway: the garage falls back to a bare stage, js/garage.js)
      toMenu(); requestAnimationFrame(frame);
      // the garage warms up behind the loading screen (warmUp), then the menu
      warmUp('garage', { minMs: 500 }, () => {
        G._ready = true; show('loading', false);
        // the other bikes behind the menu, one by one: each one in, its card gets its picture
        AX.Assets.loadOtherBikes(() => { if (!MS.profT) MS.profT = setTimeout(makeProfiles, 60); }); setTimeout(welcomeName, 700); AX.Online.check().then((up) => { if (G.state === 'menu') renderMenu(); if (up) { prefetchBoards(); askMine(); } });
        const lc = AX.Online.Lobby.cleanCode(new URLSearchParams(location.search).get('lobby'));
        const join = () => { if (lc) AX.Online.check().then((up) => { if (up) needName(() => joinLobby(lc)); }); };
        if (lc) G.linkLobby = lc;
        if (tr) askTake(tr, join); else join();      // (the question first, the lobby behind it)
      });
    }, 40);
  }
  G._step = (n) => { for (let i = 0; i < n; i++) stepSim(); }; G._settings = S; G._ms = MS; G._camera = camera; G._contact = CONTACT; G._ui = { showResults, togglePause, startFromMenu, restart, startReplay, toMenu, backToLobby, padStart, goScr, setTab, mainKey, navKey, renderMain, menuItems, orbitHome, submitRun, renderSub, chainPump, standingUp, weekTick, weekTag, pauseItems: () => LISTS.p.items, menuItem: (id) => { const it = menuItems().find((q) => q.id === id); if (it && it.run) it.run(); return !!it; } }; G._board = BOARD; /* (tools/ui: the boards as fetched; t = 0 asks again) */ G._week = WEEK; /* (tools/ui: the week as fetched, WOCHE; t = 0 asks again) */ G._lobbyAsk = LB_ASK; /* (tools/ui: the lobby's last ask for its emblems; t put back 2 min asks again) */ G._netOrder = () => netOrder(); G._lobbyMsg = (m) => lobbyMsg(m); G._netEnd = () => ({ ne: Object.assign({}, NE), at: netEndAt(), endIn: netEndIn(), now: AX.Online.now() }); /* (hooks for tools/net/lobby-checks.md) */ G._r = { renderer, post, camera, frame: (t) => frame(t), resetClock: () => { last = performance.now(); } };
  boot();
})();
