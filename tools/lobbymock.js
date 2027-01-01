/**
 * @fileoverview APEX lobby test: a stand-in for supabase-js over the relay in
 * tools/lobbyserve.py.
 *
 * It offers just what js/net.js uses (createClient, channel, presence,
 * broadcast). index.html gets it through window.APEX_SB_LIB when that server
 * serves the page.
 *
 * Like Supabase it shuts a client's channel (status CLOSED) at its sixth
 * track() or untrack() within 30 s. window.__rtDrop(name) shuts the channels
 * whose name starts with name, as a lost connection does.
 */
(function() {
'use strict';
const PRES_MAX = 5;
const PRES_MS = 30000;
const open = new Set();
window.__rtDrop = (name) => {
  for (const c of [...open]) {
    if (c.name.startsWith(name)) c.drop();
  }
};
const post = (u, body) => fetch(u, {
                            method: 'POST',
                            headers: {'Content-Type': 'application/json'},
                            body: JSON.stringify(body),
                          }).then((r) => r.json());

/**
 * A channel on the relay, shaped like a supabase-js RealtimeChannel.
 * @param {string} name The channel's name.
 * @param {?Object=} cfg Channel options; config.presence.key is this
 *     client's presence key (random when missing).
 * @return {!Object} The channel.
 */
function makeChannel(name, cfg) {
  const key =
      (cfg && cfg.config && cfg.config.presence && cfg.config.presence.key) ||
      Math.random().toString(36).slice(2);
  const url = '/rt/' + encodeURIComponent(name);
  const hs = {presence: [], broadcast: []};
  // seq -1: the first poll starts from now. Like Supabase, no broadcasts
  // from before you came.
  let state = {};
  let seq = -1;
  let pv = -1;
  let alive = false;
  let statusCb = null;
  // Shut from the other side: the entry goes, CLOSED, no more answers.
  const drop = () => {
    if (!alive) return;
    alive = false;
    open.delete(me);
    post(url, {op: 'untrack', client: key});
    if (statusCb) statusCb('CLOSED');
  };
  const me = {name, drop};
  const calls = [];
  const overLimit = () => {
    const now = Date.now();
    while (calls.length && now - calls[0] > PRES_MS) {
      calls.shift();
    }
    calls.push(now);
    if (calls.length <= PRES_MAX) return false;
    window.__rtLimit = (window.__rtLimit || 0) + 1;
    drop();
    return true;
  };
  const ch = {
    on(type, filter, cb) {
      if (hs[type]) hs[type].push(cb);
      return ch;
    },
    presenceState() {
      const o = {};
      for (const k in state) {
        o[k] = [Object.assign({presence_ref: k}, state[k])];
      }
      return o;
    },
    subscribe(cb) {
      statusCb = cb;
      alive = true;
      open.add(me);
      setTimeout(() => {
        if (alive && statusCb) statusCb('SUBSCRIBED');
        poll();
      }, 30);
      return ch;
    },
    async track(meta) {
      if (!alive || overLimit()) return new Promise(() => {});
      await post(url, {op: 'track', client: key, meta});
      return 'ok';
    },
    async untrack() {
      await post(url, {op: 'untrack', client: key});
      return 'ok';
    },
    async send(m) {
      if (!alive) return 'error';
      await post(url, {op: 'send', client: key, payload: m.payload});
      return 'ok';
    },
    async unsubscribe() {
      alive = false;
      open.delete(me);
      try {
        await ch.untrack();
      } catch (e) {
        // gone
      }
      return 'ok';
    },
  };
  // Polls the relay while subscribed: presence changes and new
  // broadcasts go to the handlers; on an error it waits 0.5 s and retries.
  async function poll() {
    while (alive) {
      try {
        const r = await fetch(
                      url + '?client=' + encodeURIComponent(key) +
                          '&since=' + seq + '&pv=' + pv,
                      {cache: 'no-store'})
                      .then((x) => x.json());
        if (!alive) break;
        seq = r.seq;
        pv = r.pv;
        const before = JSON.stringify(state);
        state = r.presence || {};
        if (JSON.stringify(state) !== before) {
          for (const cb of hs.presence) {
            cb();
          }
        }
        for (const p of r.msgs || []) {
          for (const cb of hs.broadcast) {
            cb({event: 'm', payload: p});
          }
        }
      } catch (e) {
        await new Promise((res) => setTimeout(res, 500));
      }
    }
  }
  return ch;
}
window.supabase = {
  /**
   * Makes a client with channel() and removeChannel(); the URL and key
   * arguments of supabase-js are ignored.
   * @return {!Object} The client.
   */
  createClient() {
    return {
      channel: makeChannel,
      async removeChannel(ch) {
        await ch.unsubscribe();
        return 'ok';
      },
    };
  },
};
})();
