/**
 * @fileoverview APEX online: lobbies and races together over Supabase
 * Realtime. A lobby is private, or public on the ONLINE
 * page (AX.Online.Lobbies below).
 *
 * One realtime channel per lobby, 'apex-lobby-CODE':
 * - presence: who is there, with name, bike, ready, where they are (lobby /
 *   race) and their result; their best (ms: their own server best on the
 *   lobby track with that bike, any weather; wet: it was in the wet; null:
 *   none); and their proof for this lobby (pf: js/online.js lobbyProof, made
 *   from their secret, which never leaves their browser; the server checks it
 *   for the emblems, api/ranks.js; null where the browser could not make
 *   one). The host is whoever came first; when the host leaves, the next one
 *   is host. The host's presence also carries the lobby's track, laps and sky,
 *   and pub: listed on the ONLINE page.
 * - broadcast 'm':
 *     { k: 'start', race, at, track, laps, sky, cap } from the host; cap [s]
 *       is the race's hard limit.
 *     { k: 's', r, d } a rider's state, several times a second.
 *     { k: 'fin', race, time } a rider in the finish.
 *     { k: 'meta', m } a rider's whole presence entry, at every change: the
 *       presence itself may change only 5 times in 30 s (PRES_MAX). m.v
 *       counts the changes, the newer one counts.
 *     { k: 'bye' } a rider leaves on purpose: gone at once. One who is only
 *       cut off stays in the lobby for AWAY_MS.
 *     { k: 'prep', race, track, laps, sky, riders } from the host at START:
 *       build the world; { k: 'wait', m, ids } every 2 s until all have: m
 *       is that prep, ids are those still loading.
 *     { k: 'kick', id } from the host: that one leaves the lobby (again
 *       whenever they come back).
 *     { k: 'end', race, at } from the host, once: the race is over (45 s
 *       after the first finisher, or its cap: js/lobbyrules.js); whoever is
 *       still riding is out.
 *
 * Everyone rides their own bike in their own browser; the others are drawn
 * from their states. Nothing collides.
 *
 * The realtime library (supabase-js) comes from our own server
 * (js/vendor/supabase.js, the npm package's UMD file) the first time a lobby
 * is opened. No CDN, so no player's address goes to a third party for it
 * (datenschutz.html).
 */
(function(root) {
'use strict';
const AX = root.AX;
const O = AX.Online;
// A fixed version, the one the lobbies were tested with: a new one is a new
// file in js/vendor/ and a new SB_VER here.
const SB_VER = '2.119.2';
const LIBS = ['js/vendor/supabase.js?v=' + SB_VER];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  // No O/0, I/1.
const MAX = 4;
// Supabase shuts a client's channel at its sixth track() or untrack() within
// 30 s (ClientPresenceRateLimitReached; measured 2027-01-01, per channel, and
// a new channel counts from 0). Ours stay one below it: the fifth is the
// untrack() of leaving.
const PRES_MAX = 4;
const PRES_MS = 31000;
// A rider whose connection was cut stays in the list this long.
const AWAY_MS = 15000;
// The waits before each new try at a lost channel [ms], about 90 s in all.
const AGAIN_MS = [50, 1000, 2000, 4000, 8000, 15000, 15000, 15000, 15000, 15000];
/**
 * The presence updates of one channel, kept under the limit.
 * @return {{wait: function(): number, take: function(), reset: function()}}
 *     wait: how long until the next may go [ms], 0: now.
 */
function presBudget() {
  let at = [];
  return {
    wait() {
      const now = Date.now();
      at = at.filter((t) => t <= now && now - t < PRES_MS);
      return at.length < PRES_MAX ? 0 : PRES_MS - (now - at[0]);
    },
    take() {
      at.push(Date.now());
    },
    reset() {
      at = [];
    },
  };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let client = null;
let offset = 0;
let synced = false;

function loadScript(u) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = u;
    s.async = true;
    s.onload = res;
    s.onerror = () => rej(new Error('load'));
    document.head.appendChild(s);
  });
}
// The Supabase client, made once: loads the library (root.APEX_SB_LIB, if
// set, in place of our own copy) and the url and key from the server.
async function realtime() {
  if (client) return client;
  const cfg = await O.api('config');
  if (!cfg.url || !cfg.key) throw new Error('config');
  if (!root.supabase) {
    for (const u of root.APEX_SB_LIB ? [root.APEX_SB_LIB] : LIBS) {
      try {
        await loadScript(u);
        if (root.supabase) break;
      } catch (e) { /* the next one */
      }
    }
  }
  if (!root.supabase || !root.supabase.createClient) throw new Error('lib');
  client = root.supabase.createClient(cfg.url, cfg.key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    realtime: {params: {eventsPerSecond: 40}},
  });
  return client;
}
// The server's clock, so the start lights of everyone in a lobby go out at
// the same moment. Of five tries, the one with the shortest round trip wins.
async function syncClock() {
  let best = null;
  for (let i = 0; i < 5; i++) {
    const t0 = Date.now();
    try {
      const j = await O.api('time');
      const t1 = Date.now();
      if (!best || t1 - t0 < best.rtt) {
        best = {rtt: t1 - t0, off: j.t - (t0 + t1) / 2};
      }
    } catch (e) { /* try again */
    }
  }
  if (best) {
    offset = best.off;
    synced = true;
  }
}
/**
 * The time on the server's clock (synced when a lobby is joined).
 * @return {number} Milliseconds since the epoch.
 */
O.now = () => Date.now() + offset;

const L = O.Lobby = {
  code: null,
  ch: null,
  meta: null,
  peers: {},
  status: 'off',
  full: false,
  // Cut off and trying again (since when, 0: no); status stays 'in'.
  lost: 0,
  // True once those tries were given up (status 'off'), until the next join.
  dropped: false,
  onchange: null,
  onmsg: null,
  // The others' newest entries (id -> entry, from 'meta'), those who said bye
  // (id -> joined), and those cut off (id -> since when).
  news: {},
  byes: {},
  away: {},
  pres: presBudget(),
  gen: 0,
  /**
   * A new random lobby code.
   * @return {string} Five characters from CODE_CHARS.
   */
  newCode() {
    const a = new Uint32Array(5);
    crypto.getRandomValues(a);
    return Array.from(a, (x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
  },
  /**
   * A lobby code as typed or linked, cleaned up.
   * @param {*} c The code as given.
   * @return {?string} The code in capitals, or null when it is not a valid
   *     one.
   */
  cleanCode(c) {
    c = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return c.length === 5 && [...c].every((x) => CODE_CHARS.includes(x)) ? c :
                                                                           null;
  },
  /**
   * The link that opens this lobby.
   * @return {string}
   */
  link() {
    return location.origin + location.pathname + '?lobby=' + L.code;
  },
  /**
   * Everyone in the lobby, in the order they came (the first is host).
   * @return {!Array<!Object>}
   */
  list() {
    return Object.values(L.peers).sort(
        (a, b) => a.joined - b.joined || (a.id < b.id ? -1 : 1));
  },
  /**
   * The host's player id.
   * @return {?string} The id, or null in an empty lobby.
   */
  host() {
    const l = L.list();
    return l.length ? l[0].id : null;
  },
  /**
   * Whether this browser is the host.
   * @return {boolean}
   */
  isHost() {
    return !!L.meta && L.host() === L.meta.id;
  },
  /**
   * The lobby's track: the host's, else our own entry's.
   * @return {?string|undefined}
   */
  track() {
    const h = L.peers[L.host()];
    return (h && h.track) || (L.meta && L.meta.track);
  },
  /**
   * Joins a lobby (leaving the one we are in) and tracks our own entry
   * there.
   * @param {string} code The lobby code.
   * @param {!Object} meta Our entry's fields (bike, track, ...) over the
   *     defaults.
   * @return {!Promise<void>} Rejects when the channel fails, closes or
   *     takes longer than 15 s.
   */
  async join(code, meta) {
    await L.leave();
    const c = await realtime();
    if (!synced) await syncClock();
    // On the lobby's clock, synced just now.
    const pf = await O.lobbyProof(code);
    L.code = code;
    L.status = 'joining';
    L.full = false;
    L.peers = {};
    // Your name as it is now, after the awaits: the server's, when its
    // answer to your own standing came meanwhile (js/online.js loadMine).
    L.meta = Object.assign(
        {
          id: O.me.id,
          name: O.me.name,
          joined: O.now(),
          st: 'lobby',
          ready: false,
          race: 0,
          res: null,
          best: null,
          wet: false,
          v: 1,
        },
        meta, {pf});
    L.news = {};
    L.byes = {};
    L.away = {};
    L.lost = 0;
    L.dropped = false;
    await L.open(c);
  },
  /**
   * Everyone as the presence and the newer 'meta' messages say. One missing
   * from the presence without a bye stays for AWAY_MS: his connection was
   * cut, and he is on his way back.
   */
  merge() {
    if (!L.ch || !L.meta) return;
    const st = L.ch.presenceState();
    const now = Date.now();
    const peers = {};
    for (const k in st) {
      const m = st[k][st[k].length - 1];
      if (!m || !m.id || L.byes[m.id] === m.joined) continue;
      const n = L.news[m.id];
      peers[m.id] =
          n && n.joined === m.joined && (n.v | 0) > (m.v | 0) ? n : m;
      delete L.away[m.id];
    }
    let next = 0;
    for (const id in L.peers) {
      const q = L.peers[id];
      if (peers[id] || id === L.meta.id || L.byes[id] === q.joined) continue;
      const since = L.away[id] || (L.away[id] = now);
      if (now - since >= AWAY_MS) {
        delete L.away[id];
        continue;
      }
      const n = L.news[id];
      peers[id] = n && n.joined === q.joined && (n.v | 0) > (q.v | 0) ? n : q;
      next = Math.max(next, AWAY_MS - (now - since));
    }
    if (L.status === 'in') {
      peers[L.meta.id] = Object.assign({}, peers[L.meta.id], L.meta);
    }
    // Someone new: what the presence does not have yet.
    const fresh = Object.keys(peers).some((id) => !L.peers[id]);
    L.peers = peers;
    clearTimeout(L.awayT);
    if (next) {
      L.awayT = setTimeout(() => {
        L.merge();
        if (L.onchange) L.onchange();
      }, next + 50);
    }
    if (fresh) L.tell();
  },
  /**
   * Opens the lobby's channel and tracks our entry on it.
   * @param {!Object} c The Supabase client.
   * @return {!Promise<void>} Rejects when the channel fails, closes or takes
   *     longer than 15 s.
   */
  async open(c) {
    const ch = c.channel('apex-lobby-' + L.code, {
      config: {broadcast: {self: false, ack: false}, presence: {key: O.me.id}},
    });
    ch.on('presence', {event: 'sync'}, () => {
      if (ch !== L.ch) return;
      L.merge();
      // A full lobby: the one who came last goes again.
      const order = L.list();
      if (order.length > MAX &&
          order.findIndex((p) => p.id === L.meta.id) >= MAX) {
        L.full = true;
        L.leave();
      }
      if (L.onchange) L.onchange();
    });
    ch.on('broadcast', {event: 'm'}, (e) => {
      const m = e && e.payload;
      if (ch !== L.ch || !m) return;
      if (m.k === 'meta') {
        const q = m.m;
        const had = q && L.news[q.id];
        if (!q || !q.id || q.id !== m.f || q.id === L.meta.id ||
            (had &&
             (had.joined > q.joined ||
              (had.joined === q.joined && (had.v | 0) >= (q.v | 0))))) {
          return;
        }
        L.news[q.id] = q;
        L.merge();
        if (L.onchange) L.onchange();
      } else if (m.k === 'bye') {
        const q = L.peers[m.f];
        if (!q || m.f === L.meta.id) return;
        L.byes[m.f] = m.joined;
        L.merge();
        if (L.onchange) L.onchange();
      } else if (L.onmsg) {
        L.onmsg(m);
      }
    });
    L.ch = ch;
    L.pres.reset();
    await new Promise((res, rej) => {
      let done = false;
      const end = (err) => {
        if (done) return;
        done = true;
        if (err) {
          rej(err);
        } else {
          res();
        }
      };
      ch.subscribe((status) => {
        if (ch !== L.ch) return;
        if (status === 'SUBSCRIBED') {
          L.status = 'in';
          L.lost = 0;
          L.peers[L.meta.id] = Object.assign({}, L.meta);
          clearTimeout(L.flushT);
          L.flushT = 0;
          L.flush();
          L.tell();
          end();
          if (L.onchange) L.onchange();
        } else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) {
          if (L.lost) {
            end(new Error(status));  // the next try: again()
          } else if (done && L.status === 'in') {
            L.again();
          } else {
            L.status = 'error';
            end(new Error(status));
            if (L.onchange) L.onchange();
          }
        }
      });
      setTimeout(() => end(new Error('timeout')), 15000);
    });
  },
  /**
   * The channel is gone without us leaving (the connection, the server): a
   * new one, with our entry as it was, so the order in the lobby and the host
   * stay. Given up after AGAIN_MS: status 'off', dropped.
   * @return {!Promise<void>}
   */
  async again() {
    const gen = L.gen;
    L.lost = Date.now();
    if (L.onchange) L.onchange();
    for (const ms of AGAIN_MS) {
      const old = L.ch;
      L.ch = null;
      if (old) {
        try {
          await Promise.race([client.removeChannel(old), sleep(2000)]);
        } catch (e) { /* gone anyway */
        }
      }
      await sleep(ms);
      if (gen !== L.gen) return;
      try {
        await L.open(client);
        return;
      } catch (e) { /* the next try */
      }
      if (gen !== L.gen) return;
    }
    await L.leave();
    L.dropped = true;
    if (L.onchange) L.onchange();
  },
  /**
   * Our entry to the others now ('meta', a few changes at once in one), and
   * to the presence as soon as its limit allows.
   */
  tell() {
    if (L.tellT) return;
    L.tellT = setTimeout(() => {
      L.tellT = 0;
      if (!L.meta || L.status !== 'in') return;
      L.send({k: 'meta', m: L.meta});
      L.flush();
    }, 30);
  },
  /**
   * The presence's copy of our entry, for those who come later: at once, or
   * when the limit allows the next one.
   */
  flush() {
    if (!L.ch || !L.meta || L.status !== 'in' || L.lost || L.flushT) return;
    if (L.sentTo === L.ch && L.sentV === L.meta.v) return;
    const wait = L.pres.wait();
    if (wait) {
      L.flushT = setTimeout(() => {
        L.flushT = 0;
        L.flush();
      }, wait + 20);
      return;
    }
    L.pres.take();
    L.sentTo = L.ch;
    L.sentV = L.meta.v;
    Promise.resolve(L.ch.track(Object.assign({}, L.meta)))
        .catch(() => {/* a lost channel is opened again: again() */});
  },
  /**
   * Changes our own entry (name, bike, ready, where we are, our result) and
   * tells the others.
   * @param {!Object} patch The fields to change.
   */
  update(patch) {
    if (!L.meta) return;
    Object.assign(L.meta, patch, {v: (L.meta.v | 0) + 1});
    if (L.peers[L.meta.id]) Object.assign(L.peers[L.meta.id], L.meta);
    if (L.status === 'in') L.tell();
    if (L.onchange) L.onchange();
  },
  /**
   * Broadcasts a message to the others in the lobby, stamped with our id
   * (payload.f). Fire and forget.
   * @param {!Object} payload The message.
   */
  send(payload) {
    if (L.ch && L.status === 'in' && !L.lost) {
      payload.f = L.meta.id;
      return L.ch.send({type: 'broadcast', event: 'm', payload})
          .catch(() => {/* lost: the next state replaces it */});
    }
  },
  /**
   * Leaves the lobby and drops its channel.
   * @return {!Promise<void>}
   */
  async leave() {
    const ch = L.ch;
    L.gen++;
    const bye = L.status === 'in' && L.meta ?
        L.send({k: 'bye', joined: L.meta.joined}) :
        null;
    L.ch = null;
    L.code = null;
    L.peers = {};
    L.status = 'off';
    L.lost = 0;
    L.meta = null;
    clearTimeout(L.awayT);
    clearTimeout(L.tellT);
    clearTimeout(L.flushT);
    L.tellT = L.flushT = 0;
    if (ch && client) {
      // Before the channel goes.
      await Promise.race([bye, sleep(500)]);
      try {
        await ch.untrack();
      } catch (e) { /* gone anyway */
      }
      try {
        await client.removeChannel(ch);
      } catch (e) { /* gone anyway */
      }
    }
    if (L.onchange) L.onchange();
  },
  /**
   * How many states a second each racer sends. The free plan carries about
   * 100 messages a second, each one counted per receiver. Racers send;
   * everyone else in the lobby (spectators too) only receives
   * (js/netrec.js).
   * @return {number} States per second.
   */
  hz() {
    const ps = Object.values(L.peers);
    const n = Math.max(2, ps.length);
    const racers = Math.max(1, ps.filter((p) => p.st === 'race').length);
    return AX.NetRec ?
        AX.NetRec.hz(racers, n) :
        Math.max(3, Math.min(10, Math.floor(90 / (n * (n - 1)))));
  },
};

// The tab closes or reloads: gone for the others at once, not after AWAY_MS.
if (typeof root.addEventListener === 'function') {
  root.addEventListener('pagehide', () => {
    if (L.status === 'in' && L.meta) {
      L.send({k: 'bye', joined: L.meta.joined});
    }
  });
}

// The public lobbies: one channel for everyone, 'apex-lobbies'. The host of
// a public lobby tracks its entry there (announce: { code, host, track, sky,
// laps, players, max, state, ver, t }, js/lobbylist.js); the ONLINE page
// reads them while it is open (browse). The channel is joined while either
// is wanted and left when neither is: an open browser costs one of the free
// plan's connections only while it looks or hosts. Presence key: your id.
// One step at a time (a queue), so a quick open and close never leaves a
// channel behind; a dropped channel is joined again 5 s later while it is
// still wanted.
const D = O.Lobbies = {
  ch: null,
  state: {},
  status: 'off',
  browsing: false,
  entry: null,
  sent: '',
  pres: presBudget(),
  waitT: 0,
  onchange: null,
  q: Promise.resolve(),
  /**
   * The public lobbies as shown (checked, filtered by nothing).
   * @param {string} fallback The word for a host whose name does not pass.
   * @return {!Array<!Object>}
   */
  list(fallback) {
    return AX.LobbyList.fromPresence(
        D.state, AX.PHYSICS, (t) => !!(AX.TRACKS && AX.TRACKS[t]), fallback);
  },
  /**
   * Starts or stops reading the public lobbies (the ONLINE page is open).
   * @param {boolean} on
   */
  browse(on) {
    if (D.browsing === !!on) return;
    D.browsing = !!on;
    D.run();
  },
  /**
   * Sets our public lobby's entry.
   * @param {?Object} e The entry, or null: none (private, a guest, out of
   *     the lobby).
   */
  announce(e) {
    const k = e ? JSON.stringify(e) : '';
    if (k === (D.entry ? JSON.stringify(D.entry) : '')) return;
    D.entry = e ? Object.assign({}, e) : null;
    D.run();
  },
  /**
   * Queues a step.
   * @return {!Promise<void>} The queue, done after this step.
   */
  run() {
    D.q = D.q.then(D.step, D.step);
    return D.q;
  },
  /**
   * Brings the channel in line with what is wanted: joins or leaves it, and
   * tracks or untracks our entry.
   * @return {!Promise<void>}
   */
  async step() {
    const need = D.browsing || !!D.entry;
    if (!need) {
      const ch = D.ch;
      D.ch = null;
      D.state = {};
      D.sent = '';
      D.status = 'off';
      if (ch && client) {
        try {
          await ch.untrack();
        } catch (e) { /* gone anyway */
        }
        try {
          await client.removeChannel(ch);
        } catch (e) { /* gone anyway */
        }
        if (D.onchange) D.onchange();
      }
      return;
    }
    if (!D.ch) {
      let c;
      try {
        c = await realtime();
      } catch (e) {
        D.status = 'error';
        if (D.onchange) D.onchange();
        return;
      }
      const key =
          (O.me && O.me.id) || ('v' + Math.random().toString(36).slice(2));
      const ch = c.channel('apex-lobbies', {config: {presence: {key}}});
      D.ch = ch;
      D.pres.reset();
      D.status = 'joining';
      D.sent = '';
      ch.on('presence', {event: 'sync'}, () => {
        if (ch !== D.ch) return;
        D.state = ch.presenceState();
        if (D.onchange) D.onchange();
      });
      const ok = await new Promise((res) => {
        let done = false;
        const end = (v) => {
          if (!done) {
            done = true;
            res(v);
          }
        };
        ch.subscribe((s) => {
          if (s === 'SUBSCRIBED') {
            end(true);
          } else if (
              s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') {
            end(false);
            if (ch === D.ch && D.status === 'in') {
              D.ch = null;
              // Or the client hands out this dead channel again.
              c.removeChannel(ch).catch(() => {/* gone anyway */});
              D.state = {};
              D.status = 'error';
              if (D.onchange) D.onchange();
              setTimeout(() => D.run(), 5000);
            }
          }
        });
        setTimeout(() => end(false), 15000);
      });
      if (ch !== D.ch) return;
      if (!ok) {
        D.ch = null;
        D.status = 'error';
        try {
          await c.removeChannel(ch);
        } catch (e) { /* gone anyway */
        }
        if (D.onchange) D.onchange();
        setTimeout(() => {
          if (D.browsing || D.entry) D.run();
        }, 5000);
        return;
      }
      D.status = 'in';
      if (D.onchange) D.onchange();
    }
    const k = D.entry ? JSON.stringify(D.entry) : '';
    // Not sent: again 5 s later.
    if (k !== D.sent) {
      // Under the presence limit: the newest entry goes once the next may
      // (an entry taken back at once: that is the fifth).
      const wait = D.entry ? D.pres.wait() : 0;
      if (wait) {
        clearTimeout(D.waitT);
        D.waitT = setTimeout(() => D.run(), wait + 20);
        return;
      }
      D.pres.take();
      try {
        if (D.entry) {
          await D.ch.track(D.entry);
        } else {
          await D.ch.untrack();
        }
        D.sent = k;
      } catch (e) {
        setTimeout(() => D.run(), 5000);
      }
    }
  },
};

// A rider's state as it goes over the wire: numbers rounded, one flat
// array. markR, markF: how black a line each tyre leaves right now, as the
// rider's own game draws it, so the others draw it too. They come last, so
// older browsers still read the rest.
const F = [
  'x',     'y',      'z',        'yaw',       'lean',      'pitch',
  'speed', 'steer',  'throttle', 'brake',     'rearBrake', 'gear',
  'rpm',   'suspF',  'suspR',    'slipAngle', 'crashSide', 'crashT',
  'hang',  'hangIn', 'spin',     'headShake', 'aLong',     'surf',
  'idx',   'slope',  'sPrev',    'saveK',     'prog',      'markR',
  'markF',
];
AX.NET_FIELDS = F;
/**
 * Packs a bike's state for the wire.
 * @param {!Object} b The bike.
 * @param {number} ts Time stamp on the server clock (O.now) [ms].
 * @param {number} raceTime Race time [s].
 * @return {!Array<number>} [ts, raceTime, flags (1 crashed, 2 finished),
 *     then the NET_FIELDS in order]; ts rounded to whole ms, the rest to
 *     thousandths.
 */
AX.packState = (b, ts, raceTime) => {
  const d = [
    Math.round(ts),
    Math.round(raceTime * 1000) / 1000,
    (b.crashed ? 1 : 0) | (b.finished ? 2 : 0),
  ];
  for (const k of F) {
    const v = +b[k] || 0;
    d.push(Math.round(v * 1000) / 1000);
  }
  return d;
};
/**
 * Unpacks a state packed by AX.packState.
 * @param {!Array<number>} d The packed state.
 * @return {!Object} ts, rt (race time), crashed, finished and the
 *     NET_FIELDS by name.
 */
AX.unpackState = (d) => {
  const s = {ts: d[0], rt: d[1], crashed: !!(d[2] & 1), finished: !!(d[2] & 2)};
  F.forEach((k, i) => {
    s[k] = d[3 + i];
  });
  return s;
};
})(typeof window !== 'undefined' ? window : globalThis);
