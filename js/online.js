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
    hasName() { return !!(O.me && O.me.id && O.me.secret && O.me.name); },
    // choose (or change) your name: the first time this makes you a player
    async setName(name) {
      const j = await O.api('player', O.hasName() ? { name, player: { id: O.me.id, secret: O.me.secret } } : { name });
      O.me = { id: j.id, secret: j.secret || O.me.secret, name: j.name };
      try { localStorage.setItem(KEY, JSON.stringify(O.me)); } catch (e) { /* private mode */ }
      return O.me;
    },
    // a finished time trial: the server rides its tape again and keeps your best per track and bike
    // on a circuit: lap = which lap of the tape the time is (the server rides the tape up to the end of that lap)
    submit(track, bike, time, tape, lap) { const pk = AX.packTape(tape); if (lap) pk.lap = lap; return O.api('run', { player: { id: O.me.id, secret: O.me.secret }, track, bike, time, tape: pk }); },
    board(track, bike) { return O.api('board?track=' + encodeURIComponent(track) + '&bike=' + encodeURIComponent(bike || 'all') + (O.me && O.me.id ? '&player=' + O.me.id : '')); },
    ghost(runId) { return O.api('ghost?run=' + runId); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
