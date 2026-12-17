-- APEX online: the weekly challenge, WOCHE (2026-12-13). Each week has one track, bike and sky (js/challenge.js), and its own list:
-- each player's best time of the week, ridden in WOCHE and ridden again by the server (POST /api/run with 'week'). It is a table
-- of its own, so 'runs' and its one best per track, bike and weather stay as they are. The week's winner is place 1 of a finished
-- week (0 <= week < the current one) that had at least 3 players; the server counts the wins from this table (no cron).
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste all of this -> Run. Running it again does no harm.
--
-- ORDER: run this before or after deploying the new server code, either works. It only adds things: the old server code ignores the
-- table, and the new one shows "Gerade nicht verfügbar" in WOCHE (runs, boards and ranks as before) until this file has run.

begin;

-- one row per week and player: his best time that week, and what he rode it with
create table if not exists public.challenge_runs (
  week         integer not null,                      -- js/challenge.js index: 0 is the week from 14.12.2026, below 0 a test week
  player_id    uuid not null references public.players(id) on delete cascade,
  track        text not null,                         -- the week's track, bike and weather, as the server checked them
  bike         text not null,
  weather      text not null check (weather in ('dry', 'wet')),
  level        text not null,                         -- assist level: easy / sport / pro
  device       text not null check (device in ('keys', 'pad')),      -- read off the tape (api/_verify.js deviceOf)
  steer_assist boolean not null,                      -- the LENKHILFE in any step, read off the tape (api/_verify.js steerAssistOf)
  time_ms      integer not null check (time_ms > 0),  -- as the server rode it again from the tape
  created_at   timestamptz not null default now(),    -- when the time was first ridden: on the same ms the earlier is ahead
  primary key (week, player_id)
);
create index if not exists challenge_runs_week on public.challenge_runs (week, time_ms, created_at);
alter table public.challenge_runs enable row level security;

-- hand in a checked weekly time: the player's first of the week is kept, a later one only if strictly faster (then it replaces his
-- row, with all it was ridden with, and created_at is now; an equal time keeps the first time stamp). Answers whether it was kept,
-- his best of the week, his place (1 + the rows ahead by time, created_at, player id) and the week's number of rows.
create or replace function public.apex_challenge_submit(p_week integer, p_player uuid, p_track text, p_bike text, p_weather text,
                                                        p_level text, p_device text, p_steer_assist boolean, p_time_ms integer)
returns table (o_improved boolean, o_best_ms integer, o_rank bigint, o_total bigint)
language plpgsql as $$
declare v_improved boolean; v_best integer; v_at timestamptz;
begin
  if p_weather is null or p_weather not in ('dry', 'wet') then raise exception 'weather'; end if;
  if p_device is null or p_device not in ('keys', 'pad') then raise exception 'device'; end if;
  if p_steer_assist is null then raise exception 'steer_assist'; end if;
  perform pg_advisory_xact_lock(hashtext('wk:' || p_player::text));      -- two submits of one player one after the other
  insert into public.challenge_runs as c (week, player_id, track, bike, weather, level, device, steer_assist, time_ms)
    values (p_week, p_player, p_track, p_bike, p_weather, p_level, p_device, p_steer_assist, p_time_ms)
    on conflict (week, player_id) do update
      set time_ms = excluded.time_ms, level = excluded.level, device = excluded.device, steer_assist = excluded.steer_assist,
          track = excluded.track, bike = excluded.bike, weather = excluded.weather, created_at = now()
      where excluded.time_ms < c.time_ms;
  v_improved := found;      -- (no row when the time was not strictly faster)
  select c.time_ms, c.created_at into v_best, v_at from public.challenge_runs c where c.week = p_week and c.player_id = p_player;
  return query
    select v_improved, v_best,
           1 + count(*) filter (where (c.time_ms, c.created_at, c.player_id) < (v_best, v_at, p_player)), count(*)
    from public.challenge_runs c where c.week = p_week;
end $$;

-- the week's list: each player's best of the week, fastest first (on the same ms who rode it first), with the week's number of rows
create or replace function public.apex_challenge_board(p_week integer, p_limit integer default 50)
returns table (rank bigint, total bigint, player_id uuid, name text, time_ms integer, level text, device text, steer_assist boolean, created_at timestamptz)
language sql stable as $$
  select row_number() over (order by c.time_ms, c.created_at, c.player_id) as rank, count(*) over () as total,
         c.player_id, p.name, c.time_ms, c.level, c.device, c.steer_assist, c.created_at
  from public.challenge_runs c join public.players p on p.id = c.player_id
  where c.week = p_week
  order by c.time_ms, c.created_at, c.player_id
  limit p_limit;
$$;

-- one player's place on that list (no row if he has no time that week)
create or replace function public.apex_challenge_place(p_week integer, p_player uuid)
returns table (rank bigint, total bigint, time_ms integer)
language sql stable as $$
  with ranked as (
    select c.player_id, c.time_ms, row_number() over (order by c.time_ms, c.created_at, c.player_id) as rank, count(*) over () as total
    from public.challenge_runs c where c.week = p_week
  )
  select k.rank, k.total, k.time_ms from ranked k where k.player_id = p_player;
$$;

-- the wins: of the finished weeks before p_before (from week 0: a test week never makes a win) that had at least 3 players, each
-- one's place 1 by time, created_at and player id; per winner how many and his latest
create or replace function public.apex_challenge_wins(p_before integer)
returns table (player_id uuid, wins bigint, last_week integer)
language sql stable as $$
  with weeks as (
    select c.week from public.challenge_runs c where c.week >= 0 and c.week < p_before group by c.week having count(*) >= 3
  ), winners as (
    select distinct on (c.week) c.week, c.player_id
    from public.challenge_runs c join weeks w on w.week = c.week
    order by c.week, c.time_ms, c.created_at, c.player_id
  )
  select n.player_id, count(*) as wins, max(n.week) as last_week from winners n group by n.player_id;
$$;

revoke all on function public.apex_challenge_submit(integer, uuid, text, text, text, text, text, boolean, integer) from public, anon, authenticated;
revoke all on function public.apex_challenge_board(integer, integer) from public, anon, authenticated;
revoke all on function public.apex_challenge_place(integer, uuid) from public, anon, authenticated;
revoke all on function public.apex_challenge_wins(integer) from public, anon, authenticated;
grant execute on function public.apex_challenge_submit(integer, uuid, text, text, text, text, text, boolean, integer) to service_role;
grant execute on function public.apex_challenge_board(integer, integer) to service_role;
grant execute on function public.apex_challenge_place(integer, uuid) to service_role;
grant execute on function public.apex_challenge_wins(integer) to service_role;

commit;

-- PostgREST picks up the new table and functions now, not only at its next schema reload
notify pgrst, 'reload schema';
