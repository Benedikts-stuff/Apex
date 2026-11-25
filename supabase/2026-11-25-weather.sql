-- APEX online: the weather ("After the rain"). A run is ridden dry or wet; a player's best counts per track, bike AND weather.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste all of this -> Run. Running it again does no harm.
--
-- ORDER: run this BEFORE deploying the new server code (api/run.js sends p_weather, api/board.js and api/ghost.js read runs.weather).
-- The old server code keeps working against this: the old 10-argument apex_submit stays (it writes 'dry' rows, the column's default),
-- apex_board only gains a column (the old code reads columns by name) and apex_rank's new argument has a default.
-- AFTERWARDS (once the new server code is live): run the commented 'drop function' at the very end.
-- NO ROLLBACK of the server code once this is live: the old apex_submit does not know the weather, so a dry run sent through it
-- would take a player's wet row as his best on that bike and delete it (from the deploy until the old overload is dropped).

begin;

-- every run so far was ridden dry
alter table public.runs add column if not exists weather text not null default 'dry' check (weather in ('dry', 'wet'));

-- the leaderboard: each player's best time on a track and bike (one bike, or p_bike null for all bikes), in each weather, fastest first.
-- The return type gains 'weather', which 'create or replace' cannot do: dropped and made again (in this one transaction).
drop function if exists public.apex_board(text, text, text, integer);
create function public.apex_board(p_track text, p_hash text, p_bike text, p_limit integer default 50)
returns table (rank bigint, run_id bigint, player_id uuid, name text, bike text, level text, elec jsonb, time_ms integer, created_at timestamptz, weather text)
language sql stable as $$
  with best as (
    select distinct on (r.player_id, r.bike, r.weather) r.*      -- each player's best on each bike in each weather: he stands there once per bike and weather
    from public.runs r
    where r.track = p_track and r.track_hash = p_hash and (p_bike is null or r.bike = p_bike)
    order by r.player_id, r.bike, r.weather, r.time_ms, r.created_at
  )
  select row_number() over (order by b.time_ms, b.created_at) as rank, b.id, b.player_id, p.name, b.bike, b.level, b.elec, b.time_ms, b.created_at, b.weather
  from best b join public.players p on p.id = b.player_id
  order by b.time_ms, b.created_at
  limit p_limit;
$$;

-- one player's place on that one list (null if he has no time there): of his runs of p_weather ('dry' unless said otherwise; null: any
-- weather, his best place), the best-placed one. The list is the board above: dry and wet bests together.
-- A new argument is a new function: the old 4-argument one goes (a call without p_weather finds this one and gets 'dry'; with both
-- there the call would be ambiguous).
drop function if exists public.apex_rank(text, text, text, uuid);
create or replace function public.apex_rank(p_track text, p_hash text, p_bike text, p_player uuid, p_weather text default 'dry')
returns table (rank bigint, total bigint, run_id bigint, time_ms integer)
language sql stable as $$
  with best as (
    select distinct on (r.player_id, r.bike, r.weather) r.player_id, r.id, r.time_ms, r.created_at, r.weather
    from public.runs r
    where r.track = p_track and r.track_hash = p_hash and (p_bike is null or r.bike = p_bike)
    order by r.player_id, r.bike, r.weather, r.time_ms, r.created_at
  ), ranked as (
    select b.*, row_number() over (order by b.time_ms, b.created_at) as rank, count(*) over () as total from best b
  )
  select rank, total, id, time_ms from ranked where player_id = p_player and (p_weather is null or weather = p_weather) order by rank limit 1;      -- (on 'all bikes': his best place)
$$;

-- hand in a checked run, all in one go: if it beats the player's best on this track, bike and weather it is kept with its tape,
-- and his older run there (with its tape) goes. Answers with the run that now stands, whether it is new, and its time.
-- A new overload next to the old 10-argument one (which the server code from before the weather still calls).
create or replace function public.apex_submit(p_player uuid, p_track text, p_hash text, p_bike text, p_level text, p_elec jsonb,
                                              p_time_ms integer, p_physics text, p_snaps integer, p_tape text, p_weather text)
returns table (o_run_id bigint, o_improved boolean, o_best_ms integer)
language plpgsql as $$
declare v_id bigint; v_best integer; v_new bigint;
begin
  if p_weather is null or p_weather not in ('dry', 'wet') then raise exception 'weather'; end if;
  perform pg_advisory_xact_lock(hashtext(p_player::text));      -- two submits of one player one after the other
  select r.id, r.time_ms into v_id, v_best from public.runs r
    where r.player_id = p_player and r.track = p_track and r.track_hash = p_hash and r.bike = p_bike and r.weather = p_weather
    order by r.time_ms, r.created_at limit 1;
  if v_best is not null and v_best <= p_time_ms then
    return query select v_id, false, v_best; return;
  end if;
  insert into public.runs (player_id, track, track_hash, bike, level, elec, time_ms, physics, snaps, weather)
    values (p_player, p_track, p_hash, p_bike, p_level, p_elec, p_time_ms, p_physics, p_snaps, p_weather) returning id into v_new;
  insert into public.tapes (run_id, data) values (v_new, p_tape);
  delete from public.runs r where r.player_id = p_player and r.track = p_track and r.track_hash = p_hash and r.bike = p_bike and r.weather = p_weather and r.id <> v_new;
  return query select v_new, true, p_time_ms;
end $$;

revoke all on function public.apex_board(text, text, text, integer) from public, anon, authenticated;
revoke all on function public.apex_rank(text, text, text, uuid, text) from public, anon, authenticated;
revoke all on function public.apex_submit(uuid, text, text, text, text, jsonb, integer, text, integer, text, text) from public, anon, authenticated;
grant execute on function public.apex_board(text, text, text, integer) to service_role;
grant execute on function public.apex_rank(text, text, text, uuid, text) to service_role;
grant execute on function public.apex_submit(uuid, text, text, text, text, jsonb, integer, text, integer, text, text) to service_role;

commit;

-- PostgREST picks up the changed functions now, not only at its next schema reload
notify pgrst, 'reload schema';

-- AFTER the new server code is live (nothing calls the old overload any more), run this line:
-- drop function if exists public.apex_submit(uuid, text, text, text, text, jsonb, integer, text, integer, text);
