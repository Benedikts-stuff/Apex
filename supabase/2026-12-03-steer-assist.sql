-- APEX online: the LENKHILFE on the board (2026-12-03). The board marks a run ridden with the steer assist (S.kbAssist) - 'PAD · LH' -
-- in the device column; the server reads it off the run's tape (api/_verify.js steerAssistOf): one step with the flag makes it a run
-- with it (it can be switched in the pause menu). It is not a board of its own: a player's best still counts per track, bike and weather.
-- Runs from before this are not known (null) and show no mark until tools/net/backfill-steer-assist.js has read their tapes.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste all of this -> Run. Running it again does no harm.
--
-- ORDER: run this BEFORE deploying the new server code (api/run.js sends p_steer_assist, api/board.js reads steer_assist).
-- The old server code keeps working against this: the old 12-argument apex_submit stays (it writes null, 'not known') and
-- apex_board only gains a column (the old code reads columns by name).
-- AFTERWARDS (once the new server code is live): run the commented 'drop function' at the very end.

begin;

alter table public.runs add column if not exists steer_assist boolean;      -- null: not known (a run from before 2026-12-03 whose tape was not read)

-- The return type gains 'steer_assist', which 'create or replace' cannot do: dropped and made again (in this one transaction).
drop function if exists public.apex_board(text, text, text, integer);
-- the leaderboard: each player's best time on a track and bike (one bike, or p_bike null for all bikes), in each weather, fastest first.
create function public.apex_board(p_track text, p_hash text, p_bike text, p_limit integer default 50)
returns table (rank bigint, run_id bigint, player_id uuid, name text, bike text, level text, elec jsonb, time_ms integer, created_at timestamptz, weather text, device text, steer_assist boolean)
language sql stable as $$
  with best as (
    select distinct on (r.player_id, r.bike, r.weather) r.*      -- each player's best on each bike in each weather: he stands there once per bike and weather
    from public.runs r
    where r.track = p_track and r.track_hash = p_hash and (p_bike is null or r.bike = p_bike)
    order by r.player_id, r.bike, r.weather, r.time_ms, r.created_at
  )
  select row_number() over (order by b.time_ms, b.created_at) as rank, b.id, b.player_id, p.name, b.bike, b.level, b.elec, b.time_ms, b.created_at, b.weather, b.device, b.steer_assist
  from best b join public.players p on p.id = b.player_id
  order by b.time_ms, b.created_at
  limit p_limit;
$$;


-- A new overload next to the old 12-argument one (which the server code from before the steer assist still calls).
-- hand in a checked run, all in one go: if it beats the player's best on this track, bike and weather it is kept with its tape,
-- and his older run there (with its tape) goes. Answers with the run that now stands, whether it is new, and its time.
create or replace function public.apex_submit(p_player uuid, p_track text, p_hash text, p_bike text, p_level text, p_elec jsonb,
                                              p_time_ms integer, p_physics text, p_snaps integer, p_tape text, p_weather text,
                                              p_device text, p_steer_assist boolean)
returns table (o_run_id bigint, o_improved boolean, o_best_ms integer)
language plpgsql as $$
declare v_id bigint; v_best integer; v_new bigint;
begin
  if p_weather is null or p_weather not in ('dry', 'wet') then raise exception 'weather'; end if;
  if p_device is null or p_device not in ('keys', 'pad') then raise exception 'device'; end if;
  if p_steer_assist is null then raise exception 'steer_assist'; end if;
  perform pg_advisory_xact_lock(hashtext(p_player::text));      -- two submits of one player one after the other
  select r.id, r.time_ms into v_id, v_best from public.runs r
    where r.player_id = p_player and r.track = p_track and r.track_hash = p_hash and r.bike = p_bike and r.weather = p_weather
    order by r.time_ms, r.created_at limit 1;
  if v_best is not null and v_best <= p_time_ms then
    return query select v_id, false, v_best; return;
  end if;
  insert into public.runs (player_id, track, track_hash, bike, level, elec, time_ms, physics, snaps, weather, device, steer_assist)
    values (p_player, p_track, p_hash, p_bike, p_level, p_elec, p_time_ms, p_physics, p_snaps, p_weather, p_device, p_steer_assist) returning id into v_new;
  insert into public.tapes (run_id, data) values (v_new, p_tape);
  delete from public.runs r where r.player_id = p_player and r.track = p_track and r.track_hash = p_hash and r.bike = p_bike and r.weather = p_weather and r.id <> v_new;
  return query select v_new, true, p_time_ms;
end $$;


revoke all on function public.apex_board(text, text, text, integer) from public, anon, authenticated;
revoke all on function public.apex_submit(uuid, text, text, text, text, jsonb, integer, text, integer, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.apex_board(text, text, text, integer) to service_role;
grant execute on function public.apex_submit(uuid, text, text, text, text, jsonb, integer, text, integer, text, text, text, boolean) to service_role;

commit;

-- PostgREST picks up the changed functions now, not only at its next schema reload
notify pgrst, 'reload schema';

-- AFTER the new server code is live (nothing calls the old overload any more), run this line:
-- drop function if exists public.apex_submit(uuid, text, text, text, text, jsonb, integer, text, integer, text, text, text);
