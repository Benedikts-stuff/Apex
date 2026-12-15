/* APEX — online: the leaderboard (and later the lobbies), through the game's own server functions in api/.
   Who you are: an id and a secret your browser keeps (localStorage), with the name you chose. No account, no password.
   Where there is no server (the game opened as a file, or the local test server) everything here quietly says "offline". */
(function (root) {
  'use strict';
  const AX = root.AX;
  const KEY = 'apex_online_v1';
  let ask = 0;      // (the newest ask for your own standing: an older answer that comes in later is dropped)
  const weekField = (week) => (Number.isInteger(week) ? { week } : {});      // (a run's week, WOCHE: in the body only as an integer)

  const O = AX.Online = {
    me: (() => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } })(),
    up: null,                     // null: not asked yet · true / false: the server answers / does not
    mine: null,                   // your own standing as the server last sent it (Design G, api/ranks.js): { badge, tiers, bests, t } and, with weekly wins (WOCHE), wins and lastWin · null: not known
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
      const first = !O.hasName(), j = await O.api('player', first ? { name } : { name, player: { id: O.me.id, secret: O.me.secret } });
      O.me = { id: j.id, secret: j.secret || O.me.secret, name: j.name };
      try { localStorage.setItem(KEY, JSON.stringify(O.me)); } catch (e) { /* private mode */ }
      if (first) O.mine = { badge: 'beginner', tiers: {}, bests: {}, t: Date.now() };      // (a new player: no run yet, a beginner by the server's own rule)
      return O.me;
    },
    /* continue on another device: your id, secret and name in the fragment of a link (a fragment never goes to a server). Whoever has the
       link rides as you. parseTransfer is strict: a UUID id, a 48-hex secret, a name of 1-16 characters, or null. */
    transferLink() { const b = btoa(unescape(encodeURIComponent(JSON.stringify({ id: O.me.id, secret: O.me.secret, name: O.me.name })))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); return location.origin + location.pathname + '#me=' + b; },
    parseTransfer(hash) {
      if (typeof hash !== 'string' || hash.slice(0, 4) !== '#me=') return null;
      let j; try { j = JSON.parse(decodeURIComponent(escape(atob(hash.slice(4).replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { return null; }
      if (!j || typeof j.id !== 'string' || typeof j.secret !== 'string' || typeof j.name !== 'string') return null;
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(j.id) || !/^[0-9a-f]{48}$/i.test(j.secret)) return null;
      const name = j.name.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '').replace(/\s+/g, ' ').trim();
      return name.length >= 1 && name.length <= 16 ? { id: j.id, secret: j.secret, name } : null;
    },
    /* delete your player on the server (SPIELER LÖSCHEN, the settings page: api/player.js deletes him with his runs, ghosts and weekly
       rides); then this browser forgets him (apex_online_v1) and you ride as a guest. A player the server no longer has (deleted on
       another device) is forgotten the same; any failure throws and keeps him. The local times of this browser stay */
    async remove() {
      if (!(O.me && O.me.id && O.me.secret)) return null;
      const id = O.me.id, j = await O.api('player', { player: { id, secret: O.me.secret }, delete: true });
      if (O.me && O.me.id === id) { O.me = null; O.mine = null; try { localStorage.removeItem(KEY); } catch (e) { /* private mode */ } }
      return j;
    },
    adopt(me) { O.me = { id: me.id, secret: me.secret, name: me.name }; O.mine = null; try { localStorage.setItem(KEY, JSON.stringify(O.me)); } catch (e) { /* private mode */ } return O.me; },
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
    // the pass: a whole run (week: a WOCHE ride's week index; anything but an integer sends none, api/run.js)
    submit(track, bike, time, tape, week) { const pk = AX.packTape(tape); return O.withTape(Object.assign({ player: { id: O.me.id, secret: O.me.secret }, track, bike, time, physics: AX.PHYSICS }, weekField(week)), pk).then((b) => O.api('run', b)); },
    // a circuit: one lap of a session, its piece of tape, the chain's last link (null for the first lap), whether it is a best, the week as submit's
    lap(track, bike, time, lap, chain, piece, best, week) { return O.withTape(Object.assign({ player: { id: O.me.id, secret: O.me.secret }, track, bike, time, lap, chain, best: !!best, physics: AX.PHYSICS }, weekField(week)), piece).then((b) => O.api('run', b)); },
    board(track, bike) { return O.api('board?track=' + encodeURIComponent(track) + '&bike=' + encodeURIComponent(bike || 'all') + (O.me && O.me.id ? '&player=' + O.me.id : '')); },
    // the weekly challenge (WOCHE, api/challenge.js): the week by the server's clock, its list, the week before; your own place by your public id
    challenge() { return O.api('challenge' + (O.me && O.me.id ? '?player=' + encodeURIComponent(O.me.id) : '')); },
    // the ranks (Design G) of a few players by their public ids: { players: { id: { name, badge, tiers, bests } } } (never a secret).
    // A lobby asks with its code and each rider's proof (pfs, by position with the ids): then each player answered says proven as well
    ranks(ids, code, pfs, track) { return O.api('ranks?ids=' + ids.map(encodeURIComponent).join(',') + (code != null ? '&code=' + encodeURIComponent(code) + '&pf=' + ids.map((id, i) => encodeURIComponent((pfs && pfs[i]) || '')).join(',') : '') + (track ? '&track=' + encodeURIComponent(track) : '')); },      // (track: the lobby's, for the record crown)
    /* the lobby proof (api/ranks.js): that this browser holds the secret of its id, for one lobby and one day, without the secret leaving
       it - the first 32 hex of HMAC-SHA256 under the secret's SHA-256 (hex, as the server keeps it) of 'apex-lobby|' + code + '|' + id +
       '|' + day (whole days on the lobby's clock, AX.Online.now). It goes into the lobby presence (js/net.js); an id and a name copied from
       another rider make no proof of his. null where it cannot be made: no Web Crypto (a page on neither https nor localhost), no player
       of your own, anything failing. Never logged or shown */
    async lobbyProof(code) {
      try {
        const me = O.me, sub = root.crypto && root.crypto.subtle;
        if (!sub || !me || typeof me.id !== 'string' || typeof me.secret !== 'string' || !me.secret) return null;
        const enc = new TextEncoder(), hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
        const key = await sub.importKey('raw', enc.encode(hex(await sub.digest('SHA-256', enc.encode(me.secret)))), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
        const day = Math.floor((O.now ? O.now() : Date.now()) / 86400000);
        return hex(await sub.sign('HMAC', key, enc.encode('apex-lobby|' + code + '|' + me.id + '|' + day))).slice(0, 32);
      } catch (e) { return null; }
    },
    /* your own standing from the server into O.mine, for your emblem: only with a server and a player of your own (else null, nothing
       asked). Nothing may wait on it (O.api has no timeout): fire and forget. An error keeps what was known; an answer for a player you
       no longer are (a transfer meanwhile) or for an older ask is dropped; an answer without you: nothing known. The name the server has
       for you is taken (a rename on another device: a lobby then takes you for who the server says), saved as adopt and setName save
       it - never your id or secret - unless your name changed here while it was asked (setName meanwhile: the server may have read the
       one before). In a lobby your entry goes by it at once (js/net.js; one joining: game.js joinLobby puts it in once you are in) */
    async loadMine() {
      if (!O.up || !(O.me && O.me.id)) return null;
      const id = O.me.id, was = O.me.name, n = ++ask;
      try {
        const j = await O.ranks([id]), p = j && j.players && j.players[id];
        if (n === ask && O.me && O.me.id === id) {
          O.mine = p ? { badge: p.badge || null, tiers: p.tiers || {}, bests: p.bests || {}, t: Date.now() } : null;
          if (p && Number.isInteger(p.wins) && p.wins >= 1) Object.assign(O.mine, { wins: p.wins }, Number.isInteger(p.lastWin) ? { lastWin: p.lastWin } : {});      // (your weekly wins, WOCHE: only as the server sends them)
          if (p && typeof p.name === 'string' && p.name && p.name !== O.me.name && O.me.name === was) {
            O.me.name = p.name; try { localStorage.setItem(KEY, JSON.stringify(O.me)); } catch (e) { /* private mode */ }
            const L = O.Lobby; if (L && L.status === 'in') L.update({ name: p.name });
          }
        }
      } catch (e) { /* the server did not answer: what was known stays */ }
      return O.mine;
    },
    ghost(runId) { return O.api('ghost?run=' + runId); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
