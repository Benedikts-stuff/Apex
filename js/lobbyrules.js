/**
 * @fileoverview APEX lobby rules: when a lobby race ends, so nobody waits
 * forever on a rider who never finishes.
 *
 * A race ends at once when every rider is in (allIn), else 45 s after the
 * first rider is in (GRACE_S), and never later than the race's cap: the bronze
 * time x laps x 2 (the slowest bike's bronze: js/game.js takes the max over
 * the riders). Times are in ms on the lobby's clock (AX.Online.now), the cap
 * in s. No DOM: the browser loads it after core.js, Node loads it for
 * tools/ui/lobbyrules.test.js.
 */
(function(root) {
'use strict';
const AX = root.AX;
const GRACE_S = 45;
const LobbyRules = {
  GRACE_S,
  /**
   * The hard cap of a race.
   * @param {number} bronzeS The bronze time of the slowest bike [s].
   * @param {number} laps Number of laps.
   * @return {number} The cap [s].
   */
  cap(bronzeS, laps) {
    return bronzeS * laps * 2;
  },
  /**
   * When the race is over: GRACE_S after the first finisher or at the cap,
   * whichever comes first; the cap if nobody finished.
   * @param {{startAt: number, firstFinAt: ?number, capS: number}} options
   *     startAt: race start [ms]; firstFinAt: first finish [ms] or null;
   *     capS: the cap from cap() [s].
   * @return {number} The end time [ms, lobby clock].
   */
  endAt({startAt, firstFinAt, capS}) {
    const cap = startAt + capS * 1000;
    return firstFinAt == null ? cap :
                                Math.min(firstFinAt + GRACE_S * 1000, cap);
  },
  /**
   * Whether every rider of the race is in: each has a result of this race
   * in his presence, or has left the lobby. Then the race ends at once,
   * not GRACE_S later.
   * @param {?Array<string>} riders The ids of the start (null from an older
   *     browser: then only the clock ends the race).
   * @param {!Object<string, ?Object>} peers The lobby's presence by id.
   * @param {*} race The race this result must belong to.
   * @return {boolean}
   */
  allIn(riders, peers, race) {
    return Array.isArray(riders) && riders.length > 0 && riders.every((id) => {
      const q = peers[id];
      return !q || (!!q.res && q.res.race === race);
    });
  },
};
AX.LobbyRules = LobbyRules;
if (typeof module !== 'undefined' && module.exports) module.exports = AX;
})(typeof window !== 'undefined' ? window : globalThis);
