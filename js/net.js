/* APEX — online: lobbies (private, or public on the ONLINE page: AX.Online.Lobbies below) and races together (Supabase Realtime, see ONLINE_PLAN.md).
   One realtime channel per lobby, 'apex-lobby-CODE':
   - presence: who is there, with name, bike, ready, where they are (lobby / race) and their result, and their best (ms, their own server
     best on the lobby track with that bike, any weather; wet: it was in the wet; null: none), and their proof for this lobby (pf:
     js/online.js lobbyProof, made from their secret, which never leaves their browser; the server checks it for the emblems,
     api/ranks.js; null where the browser could not make one). The host is whoever came first;
     if he leaves, the next one is host. The host's presence also carries the lobby's track, laps and sky, and pub: listed on the ONLINE page.
   - broadcast 'm': { k: 'start', race, at, track, laps, sky } from the host · { k: 's', r, d } a rider's state, several times a second ·
     { k: 'fin', race, time } a rider in the finish · { k: 'kick', id } from the host: that one leaves the lobby (again whenever he comes
     back) · { k: 'end', race, at } from the host, once: the race is over (45 s after the first finisher, or its cap - js/lobbyrules.js),
     whoever is still riding is out. The start also carries cap (s), the race's hard limit.
   Everyone rides his own bike in his own browser; the others are drawn from their states. Nothing collides.
   The realtime library (supabase-js) comes from our own server (js/vendor/supabase.js, the npm package's UMD file) the first time a
   lobby is opened - no CDN, so no player's address goes to a third party for it (datenschutz.html). */
(function (root) {
  'use strict';
  const AX = root.AX, O = AX.Online;
  // a fixed version, what the lobbies were tested with: a new one is a new file in js/vendor/ and a new SB_VER here
  const SB_VER = '2.119.2', LIBS = ['js/vendor/supabase.js?v=' + SB_VER];
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';      // no O/0, I/1
  const MAX = 4;
  let client = null, offset = 0, synced = false;

  function loadScript(u) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = u; s.async = true; s.onload = res; s.onerror = () => rej(new Error('load')); document.head.appendChild(s); });
  }
  async function realtime() {
    if (client) return client;
    const cfg = await O.api('config'); if (!cfg.url || !cfg.key) throw new Error('config');
    if (!root.supabase) for (const u of root.APEX_SB_LIB ? [root.APEX_SB_LIB] : LIBS) { try { await loadScript(u); if (root.supabase) break; } catch (e) { /* the next one */ } }
    if (!root.supabase || !root.supabase.createClient) throw new Error('lib');
    client = root.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, realtime: { params: { eventsPerSecond: 40 } } });
    return client;
  }
  // the server's clock: the start lights of everyone in a lobby go out at the same moment
  async function syncClock() {
    let best = null;
    for (let i = 0; i < 5; i++) {
      const t0 = Date.now();
      try { const j = await O.api('time'); const t1 = Date.now(); if (!best || t1 - t0 < best.rtt) best = { rtt: t1 - t0, off: j.t - (t0 + t1) / 2 }; } catch (e) { /* try again */ }
    }
    if (best) { offset = best.off; synced = true; }
  }
  O.now = () => Date.now() + offset;

  const L = O.Lobby = {
    code: null, ch: null, meta: null, peers: {}, status: 'off', full: false,
    onchange: null, onmsg: null,
    newCode() { const a = new Uint32Array(5); crypto.getRandomValues(a); return Array.from(a, (x) => CODE_CHARS[x % CODE_CHARS.length]).join(''); },
    cleanCode(c) { c = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length === 5 && [...c].every((x) => CODE_CHARS.includes(x)) ? c : null; },
    link() { return location.origin + location.pathname + '?lobby=' + L.code; },
    // everyone in the lobby, in the order they came (the first is host)
    list() { return Object.values(L.peers).sort((a, b) => a.joined - b.joined || (a.id < b.id ? -1 : 1)); },
    host() { const l = L.list(); return l.length ? l[0].id : null; },
    isHost() { return !!L.meta && L.host() === L.meta.id; },
    track() { const h = L.peers[L.host()]; return (h && h.track) || (L.meta && L.meta.track); },
    async join(code, meta) {
      await L.leave();
      const c = await realtime(); if (!synced) await syncClock();
      const pf = await O.lobbyProof(code);      // (on the lobby's clock, synced just now)
      L.code = code; L.status = 'joining'; L.full = false; L.peers = {};
      // (your name as it is now, after the awaits: the server's, when its answer to your own standing came meanwhile - js/online.js loadMine)
      L.meta = Object.assign({ id: O.me.id, name: O.me.name, joined: O.now(), st: 'lobby', ready: false, race: 0, res: null, best: null, wet: false }, meta, { pf });
      const ch = c.channel('apex-lobby-' + code, { config: { broadcast: { self: false, ack: false }, presence: { key: O.me.id } } });
      ch.on('presence', { event: 'sync' }, () => {
        if (ch !== L.ch) return;
        const st = ch.presenceState(), peers = {};
        for (const k in st) { const m = st[k][st[k].length - 1]; if (m && m.id) peers[m.id] = m; }
        if (L.meta && L.status === 'in') peers[L.meta.id] = Object.assign({}, peers[L.meta.id], L.meta);
        L.peers = peers;
        // a full lobby: the one who came last goes again
        const order = L.list(); if (order.length > MAX && order.findIndex((p) => p.id === L.meta.id) >= MAX) { L.full = true; L.leave(); }
        if (L.onchange) L.onchange();
      });
      ch.on('broadcast', { event: 'm' }, (e) => { if (ch === L.ch && e && e.payload && L.onmsg) L.onmsg(e.payload); });
      L.ch = ch;
      await new Promise((res, rej) => {
        let done = false; const end = (err) => { if (done) return; done = true; if (err) rej(err); else res(); };
        ch.subscribe(async (status) => {
          if (ch !== L.ch) return;
          if (status === 'SUBSCRIBED') { try { await ch.track(L.meta); } catch (e) { /* again on the next update */ } L.status = 'in'; L.peers[L.meta.id] = Object.assign({}, L.meta); end(); if (L.onchange) L.onchange(); }
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { L.status = 'error'; end(new Error(status)); if (L.onchange) L.onchange(); }
          else if (status === 'CLOSED' && L.status !== 'off') { L.status = 'off'; end(new Error(status)); if (L.onchange) L.onchange(); }
        });
        setTimeout(() => end(new Error('timeout')), 15000);
      });
    },
    // my own entry: name, bike, ready, where I am, my result
    update(patch) {
      if (!L.meta) return; Object.assign(L.meta, patch);
      if (L.peers[L.meta.id]) Object.assign(L.peers[L.meta.id], patch);
      if (L.ch && L.status === 'in') L.ch.track(L.meta).catch(() => { /* the next update carries it */ });
      if (L.onchange) L.onchange();
    },
    send(payload) { if (L.ch && L.status === 'in') { payload.f = L.meta.id; L.ch.send({ type: 'broadcast', event: 'm', payload }).catch(() => { /* lost: the next state replaces it */ }); } },
    async leave() {
      const ch = L.ch; L.ch = null; L.code = null; L.peers = {}; L.status = 'off'; L.meta = null;
      if (ch && client) { try { await ch.untrack(); } catch (e) { /* gone anyway */ } try { await client.removeChannel(ch); } catch (e) { /* gone anyway */ } }
      if (L.onchange) L.onchange();
    },
    // how many states a second each rider sends: the free plan carries about 100 messages a second, each one counted per receiver
    // the send rate: racers send, everyone else in the lobby (spectators too) only receives (js/netrec.js)
    hz() { const ps = Object.values(L.peers), n = Math.max(2, ps.length), racers = Math.max(1, ps.filter((p) => p.st === 'race').length); return AX.NetRec ? AX.NetRec.hz(racers, n) : Math.max(3, Math.min(10, Math.floor(90 / (n * (n - 1))))); }
  };

  /* the public lobbies (design F): one channel for everyone, 'apex-lobbies'. The host of a public lobby tracks its entry there
     (announce: { code, host, track, sky, laps, players, max, state, ver, t }, js/lobbylist.js); the ONLINE page reads them while it is
     open (browse). The channel is joined while either is wanted and left when neither is: an open browser costs one of the free plan's
     connections only while it looks or hosts. Presence key: your id. One step at a time (a queue), so a quick open and close never
     leaves a channel behind; a dropped channel is joined again 5 s on while it is still wanted. */
  const D = O.Lobbies = {
    ch: null, state: {}, status: 'off', browsing: false, entry: null, sent: '', onchange: null, q: Promise.resolve(),
    // the entries as shown (checked, filtered by nothing): fallback is the word for a host whose name does not pass
    list(fallback) { return AX.LobbyList.fromPresence(D.state, AX.PHYSICS, (t) => !!(AX.TRACKS && AX.TRACKS[t]), fallback); },
    browse(on) { if (D.browsing === !!on) return; D.browsing = !!on; D.run(); },
    // your public lobby's entry, or null: none (private, a guest, out of the lobby)
    announce(e) { const k = e ? JSON.stringify(e) : ''; if (k === (D.entry ? JSON.stringify(D.entry) : '')) return; D.entry = e ? Object.assign({}, e) : null; D.run(); },
    run() { D.q = D.q.then(D.step, D.step); return D.q; },
    async step() {
      const need = D.browsing || !!D.entry;
      if (!need) {
        const ch = D.ch; D.ch = null; D.state = {}; D.sent = ''; D.status = 'off';
        if (ch && client) { try { await ch.untrack(); } catch (e) { /* gone anyway */ } try { await client.removeChannel(ch); } catch (e) { /* gone anyway */ } if (D.onchange) D.onchange(); }
        return;
      }
      if (!D.ch) {
        let c; try { c = await realtime(); } catch (e) { D.status = 'error'; if (D.onchange) D.onchange(); return; }
        const key = (O.me && O.me.id) || ('v' + Math.random().toString(36).slice(2));
        const ch = c.channel('apex-lobbies', { config: { presence: { key } } }); D.ch = ch; D.status = 'joining'; D.sent = '';
        ch.on('presence', { event: 'sync' }, () => { if (ch !== D.ch) return; D.state = ch.presenceState(); if (D.onchange) D.onchange(); });
        const ok = await new Promise((res) => {
          let done = false; const end = (v) => { if (!done) { done = true; res(v); } };
          ch.subscribe((s) => {
            if (s === 'SUBSCRIBED') end(true);
            else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') {
              end(false);
              if (ch === D.ch && D.status === 'in') { D.ch = null; D.state = {}; D.status = 'error'; if (D.onchange) D.onchange(); setTimeout(() => D.run(), 5000); }
            }
          });
          setTimeout(() => end(false), 15000);
        });
        if (ch !== D.ch) return;
        if (!ok) { D.ch = null; D.status = 'error'; try { await c.removeChannel(ch); } catch (e) { /* gone anyway */ } if (D.onchange) D.onchange(); setTimeout(() => { if (D.browsing || D.entry) D.run(); }, 5000); return; }
        D.status = 'in'; if (D.onchange) D.onchange();
      }
      const k = D.entry ? JSON.stringify(D.entry) : '';
      if (k !== D.sent) { try { if (D.entry) await D.ch.track(D.entry); else await D.ch.untrack(); D.sent = k; } catch (e) { setTimeout(() => D.run(), 5000); } }      // (not sent: again 5 s on)
    }
  };

  /* a rider's state, as it goes over the wire: numbers rounded, one flat array */
  const F = ['x', 'y', 'z', 'yaw', 'lean', 'pitch', 'speed', 'steer', 'throttle', 'brake', 'rearBrake', 'gear', 'rpm', 'suspF', 'suspR', 'slipAngle',
    'crashSide', 'crashT', 'hang', 'hangIn', 'spin', 'headShake', 'aLong', 'surf', 'idx', 'slope', 'sPrev', 'saveK', 'prog',
    'markR', 'markF'];      // (how black a line each tyre leaves right now, as the rider's own game draws it - so the others draw it too; last, so older browsers still read the rest)
  AX.NET_FIELDS = F;
  AX.packState = (b, ts, raceTime) => {
    const d = [Math.round(ts), Math.round(raceTime * 1000) / 1000, (b.crashed ? 1 : 0) | (b.finished ? 2 : 0)];
    for (const k of F) { const v = +b[k] || 0; d.push(Math.round(v * 1000) / 1000); }
    return d;
  };
  AX.unpackState = (d) => {
    const s = { ts: d[0], rt: d[1], crashed: !!(d[2] & 1), finished: !!(d[2] & 2) };
    F.forEach((k, i) => { s[k] = d[3 + i]; });
    return s;
  };
})(typeof window !== 'undefined' ? window : globalThis);
