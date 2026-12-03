-- APEX online: the tables for the leaderboard (and later the lobbies).
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste all of this -> Run. Running it again does no harm.
-- A database made before the weather (2026-11-25) is brought up by supabase/2026-11-25-weather.sql instead: apex_board's columns and
-- apex_rank's arguments changed, which 'create or replace' below cannot do over the old ones. One made before the input device
-- (2026-11-30) is brought up by supabase/2026-11-30-device.sql (apex_board's columns again, apex_submit's arguments), one made before
-- the steer assist on the board (2026-12-03) by supabase/2026-12-03-steer-assist.sql (the same two again).
--
-- Who may do what: row level security is on for every table and there are no policies, so the browser (publishable key,
-- anonymous users) can neither read nor write here. Only the game's own server functions (api/, with the secret key) can.
-- The browser gets the leaderboard through /api/board.

create table if not exists public.players (
  id          uuid primary key,
  name        text not null check (char_length(name) between 2 and 16),
  secret_hash text not null,                         -- sha-256 of the player's secret (kept in his browser only)
  created_at  timestamptz not null default now()
);

create table if not exists public.runs (
  id          bigint generated always as identity primary key,
  player_id   uuid not null references public.players(id) on delete cascade,
  track       text not null,                         -- track id (core.js / track.js)
  track_hash  text not null,                         -- AX.trackPrint: the exact track the time was ridden on
  bike        text not null,
  level       text not null,                         -- assist level: easy / sport / pro
  elec        jsonb,                                 -- electronics at the start: tc, abs, wc, eb
  time_ms     integer not null check (time_ms > 0),  -- as the server rode it again from the tape
  physics     text not null,                         -- fingerprint of the physics files the server checked it with
  snaps       integer not null default 0,            -- how often the replay had to be put back on its line (0 in Chrome)
  weather     text not null default 'dry' check (weather in ('dry', 'wet')),      -- the road the run was ridden on; a best counts per track, bike and weather
  device      text not null default 'keys' check (device in ('keys', 'pad')),    -- what it was ridden with, read off its tape (api/_verify.js deviceOf); shown on the board, not a board of its own
  steer_assist boolean,                              -- ridden with the LENKHILFE in any step, read off its tape (api/_verify.js steerAssistOf); null: not known (older runs)
  created_at  timestamptz not null default now()
);
alter table public.runs add column if not exists weather text not null default 'dry' check (weather in ('dry', 'wet'));      -- (a database made before the weather: supabase/2026-11-25-weather.sql)
alter table public.runs add column if not exists device text not null default 'keys' check (device in ('keys', 'pad'));      -- (made before the device: supabase/2026-11-30-device.sql)
alter table public.runs add column if not exists steer_assist boolean;      -- (made before the steer assist: supabase/2026-12-03-steer-assist.sql)
create index if not exists runs_board on public.runs (track, track_hash, bike, time_ms);
create index if not exists runs_player on public.runs (player_id, track, track_hash);

create table if not exists public.tapes (
  run_id  bigint primary key references public.runs(id) on delete cascade,
  data    text not null                              -- the packed tape (replay.js AX.packTape) as JSON: the ghost
);

alter table public.players enable row level security;
alter table public.runs    enable row level security;
alter table public.tapes   enable row level security;

-- the leaderboard: each player's best time on a track and bike (one bike, or p_bike null for all bikes), in each weather, fastest first.
create or replace function public.apex_board(p_track text, p_hash text, p_bike text, p_limit integer default 50)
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

-- one player's place on that one list (null if he has no time there): of his runs of p_weather ('dry' unless said otherwise; null: any
-- weather, his best place), the best-placed one. The list is the board above: dry and wet bests together.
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
revoke all on function public.apex_rank(text, text, text, uuid, text) from public, anon, authenticated;
revoke all on function public.apex_submit(uuid, text, text, text, text, jsonb, integer, text, integer, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.apex_board(text, text, text, integer) to service_role;
grant execute on function public.apex_rank(text, text, text, uuid, text) to service_role;
grant execute on function public.apex_submit(uuid, text, text, text, text, jsonb, integer, text, integer, text, text, text, boolean) to service_role;

-- rate limits (api/_lib.js limit): one row per request that counts, kept as long as its window lasts.
-- key: 'run:<player>', 'run-ip:<hash>', 'new:<hash>', 'name:<player>' - an address only ever as a salted hash, never itself.
create table if not exists public.hits (
  key  text not null,
  at   timestamptz not null default now()
);
create index if not exists hits_key_at on public.hits (key, at);
alter table public.hits enable row level security;

-- count this request against its key: true if it is within p_max per p_window seconds (and then it is counted), false if not
create or replace function public.apex_hit(p_key text, p_window integer, p_max integer)
returns boolean
language plpgsql as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(hashtext('hit:' || p_key));
  delete from public.hits where key = p_key and at < now() - make_interval(secs => p_window);
  if random() < 0.01 then delete from public.hits where at < now() - interval '1 day'; end if;      -- now and then: keys nobody uses any more
  select count(*) into n from public.hits where key = p_key;
  if n >= p_max then return false; end if;
  insert into public.hits (key) values (p_key);
  return true;
end $$;
revoke all on function public.apex_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.apex_hit(text, integer, integer) to service_role;
