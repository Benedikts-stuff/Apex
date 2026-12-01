/* APEX lobby rules: when a lobby race ends, so nobody waits forever on one who never finishes. At once when every rider is in (allIn),
   else 45 s after the first rider is in (GRACE_S), and never later than the race's cap: the bronze time × laps × 2 (the slowest bike's bronze: js/game.js takes the max
   over the riders). Times in ms on the lobby's clock (AX.Online.now), the cap in s. No DOM: the browser loads it after core.js,
   Node loads it for tools/ui/lobbyrules.test.js. */
(function (root) {
  'use strict';
  const AX = root.AX;
  const GRACE_S = 45;
  const LobbyRules = {
    GRACE_S,
    // the hard cap of a race, s
    cap(bronzeS, laps) { return bronzeS * laps * 2; },
    // when the race is over, ms: 45 s after the first finisher or at the cap, whichever comes first; the cap if nobody finished
    endAt({ startAt, firstFinAt, capS }) {
      const cap = startAt + capS * 1000;
      return firstFinAt == null ? cap : Math.min(firstFinAt + GRACE_S * 1000, cap);
    },
    // every rider of the race is in: each has a result of this race in his presence, or has left the lobby - then it ends at once,
    // not 45 s on. riders: the ids of the start (null from an older browser: the clock only); peers: the lobby's presence by id
    allIn(riders, peers, race) {
      return Array.isArray(riders) && riders.length > 0 && riders.every((id) => { const q = peers[id]; return !q || (!!q.res && q.res.race === race); });
    }
  };
  AX.LobbyRules = LobbyRules;
  if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
