/**
 * @fileoverview Online play: the leaderboard, ranks, the weekly challenge
 * (WOCHE) and the lobby proof, through the game's own server functions in
 * api/.
 *
 * Who you are: an id and a secret your browser keeps (localStorage), with the
 * name you chose. No account, no password. Where there is no server (the game
 * opened as a file, or the local test server) everything here quietly says
 * "offline".
 */
(function(root) {
'use strict';
const AX = root.AX;
const KEY = 'apex_online_v1';
// The newest ask for your own standing: an older answer that comes in later
// is dropped.
let ask = 0;
// A run's week (WOCHE): in the body only when it is an integer.
const weekField = (week) => (Number.isInteger(week) ? {week} : {});

const O = AX.Online = {
  /**
   * This browser's player: {id, secret, name}, or null for a guest.
   * @type {?{id: string, secret: string, name: string}}
   */
  me: (() => {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || null;
    } catch (e) {
      return null;
    }
  })(),
  /**
   * null: not asked yet; true / false: the server answers / does not.
   * @type {?boolean}
   */
  up: null,
  /**
   * Your own standing as the server last sent it (Design G, api/ranks.js):
   * {badge, tiers, bests, t} and, with weekly wins (WOCHE), wins and
   * lastWin. null: not known.
   * @type {?Object}
   */
  mine: null,
  /**
   * Calls a server function in api/: POST with a JSON body, else a GET
   * without cache.
   * @param {string} path The function and its query, e.g. 'board?track=x'.
   * @param {?Object=} body The JSON body to POST, if any.
   * @return {!Promise<!Object>} The parsed answer; rejects with an Error
   *     (with .status) on an HTTP error or an answer that is not JSON.
   */
  async api(path, body) {
    const r = await fetch(
        '/api/' + path,
        body ? {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(body),
        } :
               {cache: 'no-store'});
    let j = null;
    try {
      j = await r.json();
    } catch (e) { /* not ours */
    }
    if (!r.ok || !j) {
      const e = new Error((j && j.error) || 'http ' + r.status);
      e.status = r.status;
      throw e;
    }
    return j;
  },
  /**
   * Whether there is a server at all. Asked once; a file:// page or the
   * local test server has none.
   * @return {!Promise<boolean>}
   */
  async check() {
    if (O.up != null) return O.up;
    if (location.protocol === 'file:') return (O.up = false);
    try {
      await O.api('config');
      O.up = true;
    } catch (e) {
      O.up = false;
    }
    return O.up;
  },
  /**
   * Whether this page is stale: the server rides other physics than this
   * page has (js/physv.js), so the page is from before an update and should
   * be reloaded.
   * @return {!Promise<boolean>} True when stale; false where there is no
   *     server, or a server from before the physics fingerprint.
   */
  async fresh() {
    if (!(await O.check())) return false;
    try {
      const j = await O.api('config');
      return !!(j.physics && AX.PHYSICS && j.physics !== AX.PHYSICS);
    } catch (e) {
      return false;
    }
  },
  /**
   * @return {boolean} Whether this browser has a player with a name.
   */
  hasName() {
    return !!(O.me && O.me.id && O.me.secret && O.me.name);
  },
  /**
   * Chooses (or changes) your name; the first time this makes you a player.
   * @param {string} name The new name.
   * @return {!Promise<!Object>} The player {id, secret, name}.
   */
  async setName(name) {
    const first = !O.hasName();
    const j = await O.api(
        'player',
        first ? {name} : {name, player: {id: O.me.id, secret: O.me.secret}});
    O.me = {id: j.id, secret: j.secret || O.me.secret, name: j.name};
    try {
      localStorage.setItem(KEY, JSON.stringify(O.me));
    } catch (e) { /* private mode */
    }
    // A new player: no run yet, a beginner by the server's own rule.
    if (first) {
      O.mine = {badge: 'beginner', tiers: {}, bests: {}, t: Date.now()};
    }
    return O.me;
  },
  /**
   * A link to continue on another device: your id, secret and name in the
   * link's fragment (a fragment never goes to a server). Whoever has the
   * link rides as you.
   * @return {string} The link.
   */
  transferLink() {
    const b = btoa(unescape(encodeURIComponent(JSON.stringify(
                       {id: O.me.id, secret: O.me.secret, name: O.me.name}))))
                  .replace(/\+/g, '-')
                  .replace(/\//g, '_')
                  .replace(/=+$/, '');
    return location.origin + location.pathname + '#me=' + b;
  },
  /**
   * Reads a transfer link's fragment (see transferLink). Strict: a UUID id,
   * a 48-hex secret and a name of 1-16 characters, or null.
   * @param {*} hash The location hash, '#me=...'.
   * @return {?{id: string, secret: string, name: string}}
   */
  parseTransfer(hash) {
    if (typeof hash !== 'string' || hash.slice(0, 4) !== '#me=') return null;
    let j;
    try {
      j = JSON.parse(decodeURIComponent(
          escape(atob(hash.slice(4).replace(/-/g, '+').replace(/_/g, '/')))));
    } catch (e) {
      return null;
    }
    if (!j || typeof j.id !== 'string' || typeof j.secret !== 'string' ||
        typeof j.name !== 'string') {
      return null;
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            j.id) ||
        !/^[0-9a-f]{48}$/i.test(j.secret)) {
      return null;
    }
    const name = j.name.normalize('NFC')
                     .replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '')
                     .replace(/\s+/g, ' ')
                     .trim();
    return name.length >= 1 && name.length <= 16 ?
        {id: j.id, secret: j.secret, name} :
        null;
  },
  /**
   * Deletes your player on the server (SPIELER LÖSCHEN on the settings
   * page; api/player.js deletes it with its runs, ghosts and weekly rides),
   * then this browser forgets it (apex_online_v1) and you ride as a guest.
   * A player the server no longer has (deleted on another device) is
   * forgotten the same way; any failure throws and keeps it. This browser's
   * local times stay.
   * @return {!Promise<?Object>} The server's answer, or null without a
   *     player.
   */
  async remove() {
    if (!(O.me && O.me.id && O.me.secret)) return null;
    const id = O.me.id;
    const j = await O.api(
        'player', {player: {id, secret: O.me.secret}, delete: true});
    if (O.me && O.me.id === id) {
      O.me = null;
      O.mine = null;
      try {
        localStorage.removeItem(KEY);
      } catch (e) { /* private mode */
      }
    }
    return j;
  },
  /**
   * Takes on a player (e.g. from a transfer link) and saves it here; the
   * old player's standing (O.mine) is forgotten.
   * @param {{id: string, secret: string, name: string}} me The player.
   * @return {!Object} The adopted player.
   */
  adopt(me) {
    O.me = {id: me.id, secret: me.secret, name: me.name};
    O.mine = null;
    try {
      localStorage.setItem(KEY, JSON.stringify(O.me));
    } catch (e) { /* private mode */
    }
    return O.me;
  },
  /**
   * Puts a tape into a run's body, compressed where the browser can (gzip,
   * base64, as tz): about a tenth of the size. Else as plain tape.
   * @param {!Object} body The body to fill.
   * @param {*} tape The packed tape.
   * @return {!Promise<!Object>} The same body.
   */
  async withTape(body, tape) {
    if (typeof CompressionStream === 'undefined') {
      return Object.assign(body, {tape});
    }
    try {
      const st = new Blob([JSON.stringify(tape)])
                     .stream()
                     .pipeThrough(new CompressionStream('gzip'));
      const u8 = new Uint8Array(await new Response(st).arrayBuffer());
      let bin = '';
      for (let i = 0; i < u8.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      }
      return Object.assign(body, {tz: btoa(bin)});
    } catch (e) {
      return Object.assign(body, {tape});
    }
  },
  /**
   * Sends a finished time trial (a pass: a whole run). The server rides its
   * tape again and keeps your best per track and bike. It is told the
   * physics ridden (AX.PHYSICS); from other physics than its own it answers
   * 'version' instead of riding it.
   * @param {string} track
   * @param {string} bike
   * @param {number} time
   * @param {*} tape The run's tape (packed here by AX.packTape).
   * @param {*=} week A WOCHE ride's week index; anything but an integer
   *     sends none (api/run.js).
   * @return {!Promise<!Object>} The server's answer.
   */
  submit(track, bike, time, tape, week) {
    const pk = AX.packTape(tape);
    // Its grid place, in a race with friends.
    if (tape.slot) pk.slot = tape.slot;
    return O
        .withTape(
            Object.assign(
                {
                  player: {id: O.me.id, secret: O.me.secret},
                  track,
                  bike,
                  time,
                  physics: AX.PHYSICS,
                },
                weekField(week)),
            pk)
        .then((b) => O.api('run', b));
  },
  /**
   * Sends one lap of a circuit session (see submit).
   * @param {string} track
   * @param {string} bike
   * @param {number} time
   * @param {number} lap
   * @param {?string} chain The chain's last link, null for the first lap.
   * @param {*} piece The lap's piece of tape.
   * @param {boolean} best Whether the lap is a best.
   * @param {*=} week As for submit.
   * @return {!Promise<!Object>} The server's answer.
   */
  lap(track, bike, time, lap, chain, piece, best, week) {
    return O
        .withTape(
            Object.assign(
                {
                  player: {id: O.me.id, secret: O.me.secret},
                  track,
                  bike,
                  time,
                  lap,
                  chain,
                  best: !!best,
                  physics: AX.PHYSICS,
                },
                weekField(week)),
            piece)
        .then((b) => O.api('run', b));
  },
  /**
   * The leaderboard of a track, with your own place when you are a player.
   * @param {string} track
   * @param {?string=} bike A bike, or all bikes when empty.
   * @return {!Promise<!Object>}
   */
  board(track, bike) {
    return O.api(
        'board?track=' + encodeURIComponent(track) +
        '&bike=' + encodeURIComponent(bike || 'all') +
        (O.me && O.me.id ? '&player=' + O.me.id : ''));
  },
  /**
   * The weekly challenge (WOCHE, api/challenge.js): the week by the
   * server's clock, its list, the week before; your own place by your
   * public id.
   * @return {!Promise<!Object>}
   */
  challenge() {
    return O.api(
        'challenge' +
        (O.me && O.me.id ? '?player=' + encodeURIComponent(O.me.id) : ''));
  },
  /**
   * The ranks (Design G) of a few players by their public ids:
   * {players: {id: {name, badge, tiers, bests}}} (never a secret). A lobby
   * asks with its code and each rider's proof: then each player answered
   * is marked proven as well.
   * @param {!Array<string>} ids Public player ids.
   * @param {?string=} code The lobby code, if asked from a lobby.
   * @param {?Array<?string>=} pfs The riders' proofs, by position with ids.
   * @param {?string=} track The lobby's track, for the record crown.
   * @return {!Promise<!Object>}
   */
  ranks(ids, code, pfs, track) {
    return O.api(
        'ranks?ids=' + ids.map(encodeURIComponent).join(',') +
        (code != null ? '&code=' + encodeURIComponent(code) + '&pf=' +
                 ids.map((id, i) => encodeURIComponent((pfs && pfs[i]) || ''))
                     .join(',') :
                        '') +
        (track ? '&track=' + encodeURIComponent(track) : ''));
  },
  /**
   * The lobby proof (api/ranks.js): that this browser holds the secret of
   * its id, for one lobby and one day, without the secret leaving it. The
   * first 32 hex of HMAC-SHA256, keyed with the secret's SHA-256 (hex, as
   * the server keeps it), of 'apex-lobby|' + code + '|' + id + '|' + day
   * (whole days on the lobby's clock, AX.Online.now). It goes into the
   * lobby presence (js/net.js); an id and a name copied from another rider
   * make no proof of theirs. Never logged or shown.
   * @param {string} code The lobby code.
   * @return {!Promise<?string>} The proof, or null where it cannot be made:
   *     no Web Crypto (a page on neither https nor localhost), no player of
   *     your own, anything failing.
   */
  async lobbyProof(code) {
    try {
      const me = O.me;
      const sub = root.crypto && root.crypto.subtle;
      if (!sub || !me || typeof me.id !== 'string' ||
          typeof me.secret !== 'string' || !me.secret) {
        return null;
      }
      const enc = new TextEncoder();
      const hex = (b) =>
          Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0'))
              .join('');
      const key = await sub.importKey(
          'raw',
          enc.encode(hex(await sub.digest('SHA-256', enc.encode(me.secret)))),
          {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
      const day = Math.floor((O.now ? O.now() : Date.now()) / 86400000);
      return hex(await sub.sign(
                     'HMAC', key,
                     enc.encode(
                         'apex-lobby|' + code + '|' + me.id + '|' + day)))
          .slice(0, 32);
    } catch (e) {
      return null;
    }
  },
  /**
   * Loads your own standing from the server into O.mine, for your emblem;
   * only with a server and a player of your own (else null, nothing asked).
   * Nothing may wait on it (O.api has no timeout): fire and forget.
   *
   * An error keeps what was known. An answer for a player you no longer are
   * (a transfer meanwhile) or for an older ask is dropped; an answer
   * without you means nothing is known.
   *
   * The name the server has for you is taken (a rename on another device:
   * a lobby then takes you for who the server says) and saved as adopt and
   * setName save it, never touching your id or secret. Not if your name
   * changed here while it was asked (setName meanwhile: the server may have
   * read the one before). In a lobby your entry follows it at once
   * (js/net.js; when joining, game.js joinLobby puts it in once you are in).
   * @return {!Promise<?Object>} O.mine.
   */
  async loadMine() {
    if (!O.up || !(O.me && O.me.id)) return null;
    const id = O.me.id;
    const was = O.me.name;
    const n = ++ask;
    try {
      const j = await O.ranks([id]);
      const p = j && j.players && j.players[id];
      if (n === ask && O.me && O.me.id === id) {
        O.mine = p ? {
          badge: p.badge || null,
          tiers: p.tiers || {},
          bests: p.bests || {},
          t: Date.now(),
        } :
                     null;
        // Your weekly wins (WOCHE): only as the server sends them.
        if (p && Number.isInteger(p.wins) && p.wins >= 1) {
          Object.assign(
              O.mine, {wins: p.wins},
              Number.isInteger(p.lastWin) ? {lastWin: p.lastWin} : {});
        }
        if (p && typeof p.name === 'string' && p.name && p.name !== O.me.name &&
            O.me.name === was) {
          O.me.name = p.name;
          try {
            localStorage.setItem(KEY, JSON.stringify(O.me));
          } catch (e) { /* private mode */
          }
          const L = O.Lobby;
          if (L && L.status === 'in') L.update({name: p.name});
        }
      }
    } catch (e) { /* the server did not answer: what was known stays */
    }
    return O.mine;
  },
  /**
   * A ghost run's tape from the server.
   * @param {string|number} runId
   * @return {!Promise<!Object>}
   */
  ghost(runId) {
    return O.api('ghost?run=' + runId);
  },
};
})(typeof window !== 'undefined' ? window : globalThis);
