/**
 * @fileoverview POST /api/run: a time for the leaderboard.
 *
 * The server rides the tape again (api/_verify.js); the time it gets is the
 * one that counts.
 * - The pass: {player: {id, secret}, track, bike, time, tape}, one run, bottom
 *   to top.
 * - A circuit: {player, track, bike, time, lap, chain, tape, best}, one lap of
 *   a session of free laps, each lap in turn (the chain: api/_chain.js). Every
 *   lap is checked, so the next can start where the server's bike was; only
 *   the ones the browser marks as its best are written down. The answer
 *   carries the chain's next link.
 * - physics: the browser's AX.PHYSICS (js/physv.js); physics other than the
 *   server's is turned away as 'version'.
 * - The tape may come compressed (tz: gzip, base64).
 * - Only a player's best per track, bike and weather (the tape's own: dry
 *   unless it says wet) is kept, with its tape (the ghost).
 * - week: a ride in the weekly challenge (WOCHE) is sent with the week's index
 *   (an integer; anything else is no WOCHE ride). Once ridden again (every lap
 *   of a circuit, a best or not) it goes into the week as well
 *   (api/_challenge.js C.submit), and both answers carry week: {index,
 *   counted: true, improved, best (ms), place, of} or {index, counted: false,
 *   reason}. That never fails the run.
 * - copy: a ride whose inputs are those of another rider's stored run near its
 *   time (api/_copy.js) is not written. A pass run is answered {ok: false,
 *   reason: 'copy'} (checked before the week: it goes into neither). A circuit
 *   lap marked as a best is answered {ok: true, time, kept: false, copy: true}
 *   with the chain's next link (the session goes on; the week has had the lap
 *   already and checks it on its own). The player's own stored run is not
 *   looked at: apex_submit keeps the faster. If the check fails (the
 *   database), that is said in the log and the ride written.
 */
'use strict';
const zlib = require('zlib');
const {route, send, db, player, track, httpErr, limit, ipKey, PHYSICS, forget} =
    require('./_lib.js');
const {verify, verifyLap, versionOk, deviceOf, steerAssistOf} =
    require('./_verify.js');
const chain = require('./_chain.js');
const C = require('./_challenge.js');
const Copy = require('./_copy.js');

const unzip = (tz) => {
  try {
    return JSON.parse(
        zlib.gunzipSync(
                Buffer.from(String(tz), 'base64'), {maxOutputLength: 32 << 20})
            .toString('utf8'));
  } catch (e) {
    return null;
  }
};
const zip = (o) => 'gz:' + zlib.gzipSync(JSON.stringify(o)).toString('base64');

/**
 * Handles POST /api/run: verifies a run or lap and keeps it if it is the
 * player's best (see the file overview for the request and answer).
 * @param {!Object} req The request.
 * @param {!Object} res The response.
 * @return {!Promise<void>}
 */
module.exports = route(['POST'], async (req, res, body) => {
  const p = await player(body.player);
  const tr = track(String(body.track || ''));
  const bike = String(body.bike || '');
  const tape = body.tz ? unzip(body.tz) : body.tape;
  if (!tape || typeof tape !== 'object') throw httpErr(400, 'tape');
  const claimed = typeof body.time === 'number' ? body.time : null;
  // Ridden with other physics than this server's (a page loaded before an
  // update): it cannot come out the same. Answered 'version' (reload), not
  // 'drift'.
  if (!versionOk(body.physics)) {
    return send(res, 200, {ok: false, reason: 'version'});
  }
  // Riding a tape again costs the server up to ten minutes of physics. Before
  // any of it is ridden: a player hands in at most a run every few seconds (a
  // lap of a circuit takes half a minute at the least), an address at most
  // twice that.
  await limit('run:' + p.id, 60, 20);
  await limit('run-ip:' + ipKey(req), 60, 40);

  let v;
  let keep;
  const out = {};
  // A WOCHE ride, once verified, goes into the week (C.submit has its own
  // try/catch and never throws). Level, weather, device and the LENKHILFE come
  // off the tape as apex_submit gets them (a circuit's keep is that tape with
  // the ghost's start).
  const toWeek = async () => {
    if (Number.isInteger(body.week)) {
      out.week = await C.submit({
        week: body.week,
        pid: p.id,
        track: tr.t.id,
        hash: tr.hash,
        bike,
        weather: tape.weather || 'dry',
        level: String(tape.level || 'pro'),
        device: deviceOf(tape),
        steerAssist: steerAssistOf(tape),
        timeMs: Math.round(v.time * 1000),
        steps: v.steps,
        tape,
      });
    }
  };
  // Is it another rider's stored run ridden again (api/_copy.js)? Checked
  // before it is written; a failing check lets it through (and is logged).
  const copy = async () => {
    try {
      return await Copy.copied({
        pid: p.id,
        track: tr.t.id,
        hash: tr.hash,
        bike,
        weather: tape.weather || 'dry',
        timeMs: Math.round(v.time * 1000),
        steps: v.steps,
        tape,
      });
    } catch (e) {
      console.warn('run: not checked for a copy (' + e.message + ')');
      return false;
    }
  };
  if (tr.t.open) {
    v = verify(tr, bike, tape, claimed);
    if (!v.ok) return send(res, 200, {ok: false, reason: v.reason});
    if (await copy()) return send(res, 200, {ok: false, reason: 'copy'});
    keep = tape;
    await toWeek();
  } else {
    if (!chain.ok) throw httpErr(503, 'chain');
    const who = {pid: p.id, track: tr.t.id, hash: tr.hash, bike};
    const from = body.chain ? chain.read(body.chain, who) : null;
    if (body.chain && !from) {
      return send(res, 200, {ok: false, reason: 'chain'});
    }
    v = verifyLap(tr, bike, tape, claimed, body.lap, from);
    if (!v.ok) return send(res, 200, {ok: false, reason: v.reason});
    // The next lap's piece of tape starts at this step.
    out.chain = chain.make(who, v.next);
    out.at = v.next.at;
    // Every lap counts for the week, not only a best.
    await toWeek();
    // Checked, the chain goes on; not a best.
    if (!body.best) {
      return send(
          res, 200, Object.assign({ok: true, time: v.time, kept: false}, out));
    }
    // A best, but another rider's: not written, the chain goes on.
    if (await copy()) {
      return send(
          res, 200,
          Object.assign(
              {ok: true, time: v.time, kept: false, copy: true}, out));
    }
    // The lap as a ghost: its piece of tape, starting from the server's own
    // bike at the checkpoint, and where the line is in it.
    keep = Object.assign({}, tape, {
      snap: v.ghost.snap,
      elec0: v.ghost.elec0,
      lead: v.ghost.lead,
      lap: v.lap,
    });
  }
  // Keys or pad, and the LENKHILFE: off the tape, for the board.
  const timeMs = Math.round(v.time * 1000);
  const device = deviceOf(keep);
  const steerAssist = steerAssistOf(keep);

  // Kept only if it beats this player's best here (supabase/schema.sql
  // apex_submit: run, tape and the old one in one go).
  const [k] = await db('rpc/apex_submit', {
                method: 'POST',
                body: {
                  p_player: p.id,
                  p_track: tr.t.id,
                  p_hash: tr.hash,
                  p_bike: bike,
                  p_level: String(keep.level || 'pro'),
                  p_elec: keep.elec0 || null,
                  p_time_ms: timeMs,
                  p_physics: PHYSICS,
                  p_snaps: v.snaps,
                  p_tape: zip(keep),
                  p_weather: keep.weather || 'dry',
                  p_device: device,
                  p_steer_assist: steerAssist,
                },
              }) ||
      [];
  if (!k) throw httpErr(502, 'database');
  // A new best can change his rank: the next board here asks the database
  // again, not the standing kept 60 s.
  forget(p.id);
  const improved = k.o_improved;
  const best = k.o_best_ms;
  const runId = k.o_run_id;
  // A dry and a wet best of one bike are two entries on the board: the place
  // is that of the run just ridden.
  const weather = keep.weather || 'dry';
  const [rb] = await db('rpc/apex_rank', {
                 method: 'POST',
                 body: {
                   p_track: tr.t.id,
                   p_hash: tr.hash,
                   p_bike: bike,
                   p_player: p.id,
                   p_weather: weather,
                 },
               }) ||
      [];
  const [ra] = await db('rpc/apex_rank', {
                 method: 'POST',
                 body: {
                   p_track: tr.t.id,
                   p_hash: tr.hash,
                   p_bike: null,
                   p_player: p.id,
                   p_weather: weather,
                 },
               }) ||
      [];
  send(
      res, 200,
      Object.assign(
          {
            ok: true,
            time: v.time,
            kept: true,
            improved,
            best,
            runId,
            snaps: v.snaps,
            rank: rb ? {place: rb.rank, of: rb.total} : null,
            rankAll: ra ? {place: ra.rank, of: ra.total} : null,
          },
          out));
});
