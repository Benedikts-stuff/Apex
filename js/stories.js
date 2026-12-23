/**
 * @fileoverview A short story for each track:
 * AX.TRACK_STORY[id] = {line: {de, en}, story: {de, en}}.
 *
 * The line (one, at most 70 characters) sits on FAHREN's track card; the story
 * (two or three sentences, at most 420 characters) on the loading screen while
 * the track's world is built. A track without an entry shows nothing. Kept out
 * of js/track.js, which the physics fingerprint hashes. Node loads it for
 * tools/ui/stories.test.js.
 */
(function(root) {
'use strict';
const AX = root.AX;
AX.TRACK_STORY =
    {
      pass: {
        line: {
          de: 'Zehn Kehren bis zur Passhöhe, dazwischen Wald und Abendsonne.',
          en: 'Ten hairpins to the summit, forest and evening sun in between.',
        },
        story: {
          de: 'Früher fuhren hier die Holzfuhrwerke ins Tal, heute gehört die Straße abends denen, die ihre Kehren kennen. Unten schlängelt sie sich in engen S-Kurven durch den Wald, nie mit langem Blick nach vorn; oben folgen die Kehren dicht aufeinander. Wer an der Passhöhe noch Reserven hat, hat unten zu früh gebremst.',
          en: 'Timber carts once came down this road; in the evening it now belongs to those who know its hairpins. Low down it snakes through the forest in tight S-bends, never with a long view ahead; higher up the hairpins come one after another. Whoever reaches the summit with something left braked too early below.',
        },
      },
      waldring: {
        line: {
          de: 'Ein Rundkurs im selben Wald wie der Pass, meist links herum.',
          en: 'A circuit in the same forest as the pass, mostly turning left.',
        },
        story: {
          de: 'Die Leute vom Pass wollten einen Ort, an dem man dieselbe Kurve hundertmal fahren kann – so entstand der Waldring. Hinter Kurve 4 hebt eine Kuppe die Maschine leicht an, die Schikane danach verzeiht keinen späten Bremspunkt. In Kurve 10 steht immer ein Fotograf: Wer dort sauber durchkommt, ist auf dem Bild.',
          en: 'The people from the pass wanted a place to ride the same corner a hundred times – and so the Waldring was built. After Turn 4 a crest lifts the bike a little, and the chicane after it forgives no late braking point. There is always a photographer at Turn 10: get through it cleanly and you\'re in the picture.',
        },
      },
      waldmoto: {
        line: {
          de: 'Asphalt, Erde und ein kleiner Sprung.',
          en: 'Tarmac, dirt and a little jump.',
        },
        story: {
          de: 'Im Innenfeld des Waldrings lag eine Wiese brach, bis jemand mit dem Bagger kam. Daraus wurde eine enge Runde mit zwei Kehren, einem Stück festgefahrener Erde und einem kleinen Tisch zum Springen. Wer hier schnell sein will, rutscht in die Kurve, statt nur hineinzubremsen.',
          en: 'A meadow lay unused in the Waldring\'s infield until someone turned up with a digger. It became a tight loop with two hairpins, a stretch of packed dirt and a small tabletop to jump. To be quick here you slide into the corners instead of just braking into them.',
        },
      },
      capovento: {
        line: {
          de: 'Ein Rundkurs direkt am Meer, mit Leuchtturm und Hafen.',
          en: 'A seaside circuit with a lighthouse and a harbour.',
        },
        story: {
          de: 'Direkt am Meer und immer im Wind, der ihr den Namen gibt. Auf der langen Geraden geht es über die Kuppe am Leuchtturm Il Faro, wo die Schnellen kurz das Vorderrad heben. Oben auf Il Tuffo bremst man vor einer blinden Kuppe, dann stürzt die Straße ab – und unten am Hafen kürzt Il Porto über die Randsteine ab, wer sich traut.',
          en: 'Right by the sea and always in the wind that gives it its name. The long straight runs over the crest at the Il Faro lighthouse, where the fast bikes lift their front wheel for a moment. On Il Tuffo you brake before a blind crest, then the road plunges – and down at the harbour, Il Porto can be cut over the kerbs, if you dare.',
        },
      },
      mesaroja: {
        line: {
          de: 'Ein Rundkurs durch eine Schlucht aus rotem Sandstein.',
          en: 'A circuit through a red sandstone canyon.',
        },
        story: {
          de: 'Die Straße folgt der Schlucht, wo sie sie lässt, und klettert über den Fels, wo nicht. La Pared steigt mit bis zu 16 % auf eine blinde Kuppe, bei El Salto fliegt die Maschine kurz über einen Felsrücken. Und Los Buitres fällt als schnelle Rechte über eine Kuppe weg – daneben geht es 30 Meter hinunter in die Schlucht.',
          en: 'The road follows the canyon where it can and climbs over the rock where it can\'t. La Pared rises at up to 16 % to a blind crest, and at El Salto the bike flies briefly over a rock ridge. Los Buitres drops away as a fast right over a crest – beside it, the gorge falls 30 metres.',
        },
      },
      downs: {
        line: {
          de: 'Ein Rundkurs über grüne Hügel, mit acht Wechselkurven am Stück.',
          en: 'A circuit over green hills, with eight bends in one long run.',
        },
        story: {
          de: 'Gleich nach dem Start geht es mit 14 % hinauf zu The Brow, einer Spitzkehre, die du erst siehst, wenn du oben bist. Dahinter fallen The Ribbons ins Tal: acht Kurven im Wechsel, jede etwas enger als die davor. Die lange Gerade läuft auf eine Windmühle zu, und dort wird hart gebremst. Den Schafen ist deine Rundenzeit egal.',
          en: 'Right after the start the road climbs at 14 % to The Brow, a hairpin you only see once you are up there. Beyond it The Ribbons drop into the valley: eight bends, left and right, each a little tighter than the last. The long straight runs at a windmill, and that is where you brake hard. The sheep do not care about your lap time.',
        },
      },
      kesselberg: {
        line: {
          de: 'Die alte Bergstraße vom Kochelsee hinauf zum Walchensee.',
          en: 'The old mountain road from the Kochelsee up to the Walchensee.',
        },
        story: {
          de: 'Kehre um Kehre klettert die Straße durch den Bergwald, unten glänzt der Kochelsee. In den 1920er- und 30er-Jahren wurden hier Bergrennen gefahren, mit Zehntausenden Zuschauern an der Strecke. Bei Motorradfahrern ist sie bis heute eine der bekanntesten Straßen Bayerns.',
          en: 'Hairpin after hairpin the road climbs through the mountain forest, the Kochelsee shining below. In the 1920s and 30s hill climbs were raced here, with tens of thousands watching from the roadside. Among riders it is still one of the best-known roads in Bavaria.',
        },
      },
      oberjoch: {
        line: {
          de: 'Die Jochstraße: von Bad Hindelang hinauf nach Oberjoch.',
          en: 'The Jochstraße: from Bad Hindelang up to Oberjoch.',
        },
        story: {
          de: 'Über hundert Kurven und neun enge Kehren, kaum eine Gerade: So windet sich die B308 aus dem Tal hinauf ins Allgäu. Auf halber Höhe liegt an der Kanzel das ganze Ostrachtal unter einem. Oben öffnen sich die Weiden, mit einzelnen Ahornbäumen am Hang.',
          en: 'Over a hundred bends and nine tight hairpins, hardly a straight: that is how the B308 winds up out of the valley into the Allgäu. Halfway up, at the Kanzel, the whole Ostrach valley lies below you. At the top the pastures open out, with lone sycamores on the slopes.',
        },
      },
    };
if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
