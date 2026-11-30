/* APEX — online: the leaderboard (and later the lobbies), through the game's own server functions in api/.
   Who you are: an id and a secret your browser keeps (localStorage), with the name you chose. No account, no password.
   Where there is no server (the game opened as a file, or the local test server) everything here quietly says "offline". */
(function (root) {
  'use strict';
  const AX = root.AX;
  const KEY = 'apex_online_v1';

  const O = AX.Online = {
    me: (() => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } })(),
    up: null,                     // null: not asked yet · true / false: the server answers / does not
    async api(path, body) {
      const r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
      let j = null; try { j = await r.json(); } catch (e) { /* not ours */ }
      if (!r.ok || !j) { const e = new Error((j && j.error) || 'http ' + r.status); e.status = r.status; throw e; }
      return j;
    },
    // is there a server at all? (asked once; a file:// page or the local test server has none)
    async check() {
      if (O.up != null) return O.up;
      if (location.protocol === 'file:') return (O.up = false);
      try { await O.api('config'); O.up = true; } catch (e) { O.up = false; }
      return O.up;
    },
    // does the server ride the physics this page has (js/physv.js)? true: it does not - the page is from before an update, reload it.
    // (false where there is no server, or a server from before the fingerprint)
    async fresh() {
      if (!(await O.check())) return false;
      try { const j = await O.api('config'); return !!(j.physics && AX.PHYSICS && j.physics !== AX.PHYSICS); } catch (e) { return false; }
    },
    hasName() { return !!(O.me && O.me.id && O.me.secret && O.me.name); },
    // choose (or change) your name: the first time this makes you a player
    async setName(name) {
      const j = await O.api('player', O.hasName() ? { name, player: { id: O.me.id, secret: O.me.secret } } : { name });
      O.me = { id: j.id, secret: j.secret || O.me.secret, name: j.name };
      try { localStorage.setItem(KEY, JSON.stringify(O.me)); } catch (e) { /* private mode */ }
      return O.me;
    },
    // a finished time trial: the server rides its tape again and keeps your best per track and bike; it is told the physics ridden
    // (AX.PHYSICS): from other physics than its own it answers 'version' instead of riding it
    // a tape goes compressed where the browser can (gzip, base64): about a tenth of the size
    async withTape(body, tape) {
      if (typeof CompressionStream === 'undefined') return Object.assign(body, { tape });
      try {
        const st = new Blob([JSON.stringify(tape)]).stream().pipeThrough(new CompressionStream('gzip')), u8 = new Uint8Array(await new Response(st).arrayBuffer());
        let bin = ''; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        return Object.assign(body, { tz: btoa(bin) });
      } catch (e) { return Object.assign(body, { tape }); }
    },
    // the pass: a whole run
    submit(track, bike, time, tape) { const pk = AX.packTape(tape); return O.withTape({ player: { id: O.me.id, secret: O.me.secret }, track, bike, time, physics: AX.PHYSICS }, pk).then((b) => O.api('run', b)); },
    // a circuit: one lap of a session, its piece of tape, the chain's last link (null for the first lap), whether it is a best
    lap(track, bike, time, lap, chain, piece, best) { return O.withTape({ player: { id: O.me.id, secret: O.me.secret }, track, bike, time, lap, chain, best: !!best, physics: AX.PHYSICS }, piece).then((b) => O.api('run', b)); },
    board(track, bike) { return O.api('board?track=' + encodeURIComponent(track) + '&bike=' + encodeURIComponent(bike || 'all') + (O.me && O.me.id ? '&player=' + O.me.id : '')); },
    ghost(runId) { return O.api('ghost?run=' + runId); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
