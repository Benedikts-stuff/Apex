-- APEX: the test of the weekly challenge's SQL (supabase/2026-12-13-challenge.sql) in a throwaway postgres:15. It runs as the
-- superuser after tools/sql/supabase-roles.sql, supabase/schema.sql and the challenge file, piped into one psql with ON_ERROR_STOP:
--   cat tools/sql/supabase-roles.sql supabase/schema.sql supabase/2026-12-13-challenge.sql tools/sql/challenge.test.sql \
--     | docker exec -i <container> psql -qtA -v ON_ERROR_STOP=1 -U postgres
-- A failed assert stops it; the last line is 'challenge sql ok' when all of it passed. Players p1-p5 (ids in that order); the
-- runs, boards and places in week 900, the wins in weeks 0-4 and the test weeks -1 and -2. Where order matters, created_at is set.

-- (helpers, gone with the session: a player's id, a submit on the week's combination, an error's code and message, the wins in short)
create function pg_temp.pl(p_n integer) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p_n::text, 12, '0'))::uuid;
$$;
create function pg_temp.sub(p_week integer, p_n integer, p_time_ms integer)
returns table (o_improved boolean, o_best_ms integer, o_rank bigint, o_total bigint) language sql as $$
  select * from public.apex_challenge_submit(p_week, pg_temp.pl(p_n), 'kesselberg', 'duetto', 'dry', 'sport', 'keys', false, p_time_ms);
$$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'no error';
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;
create function pg_temp.wins(p_before integer) returns text language sql as $$      -- 'name wins last_week, ...' by name
  select coalesce(string_agg(p.name || ' ' || w.wins || ' ' || w.last_week, ', ' order by p.name), '')
  from public.apex_challenge_wins(p_before) w join public.players p on p.id = w.player_id;
$$;

insert into public.players (id, name, secret_hash) select pg_temp.pl(n), 'p' || n, 'x' from generate_series(1, 5) n;

-- the first time of the week: kept, place 1 of 1
do $$
declare r record;
begin
  select * into r from pg_temp.sub(900, 1, 70000);
  assert r.o_improved and r.o_best_ms = 70000 and r.o_rank = 1 and r.o_total = 1, 'first time: ' || r::text;
end $$;

-- slower, equal, faster: only a strictly faster time replaces the row, with all it was ridden with, and moves created_at to now
do $$
declare r record; v_at timestamptz := now() - interval '1 hour';
begin
  update public.challenge_runs c set created_at = v_at where c.week = 900 and c.player_id = pg_temp.pl(1);
  select * into r from public.apex_challenge_submit(900, pg_temp.pl(1), 'pass', 'rally', 'wet', 'pro', 'pad', true, 70001);
  assert not r.o_improved and r.o_best_ms = 70000 and r.o_rank = 1 and r.o_total = 1, 'slower: ' || r::text;
  select * into r from public.challenge_runs c where c.week = 900 and c.player_id = pg_temp.pl(1);
  assert r.time_ms = 70000 and r.created_at = v_at and r.level = 'sport' and r.device = 'keys' and not r.steer_assist
    and r.track = 'kesselberg' and r.bike = 'duetto' and r.weather = 'dry', 'slower changed the row: ' || r::text;

  select * into r from public.apex_challenge_submit(900, pg_temp.pl(1), 'pass', 'rally', 'wet', 'pro', 'pad', true, 70000);
  assert not r.o_improved and r.o_best_ms = 70000 and r.o_rank = 1 and r.o_total = 1, 'equal: ' || r::text;
  select * into r from public.challenge_runs c where c.week = 900 and c.player_id = pg_temp.pl(1);
  assert r.time_ms = 70000 and r.created_at = v_at and r.level = 'sport' and r.device = 'keys' and not r.steer_assist
    and r.track = 'kesselberg' and r.bike = 'duetto' and r.weather = 'dry', 'equal changed the row (the first time stamp stays): ' || r::text;

  select * into r from public.apex_challenge_submit(900, pg_temp.pl(1), 'pass', 'rally', 'wet', 'pro', 'pad', true, 69000);
  assert r.o_improved and r.o_best_ms = 69000 and r.o_rank = 1 and r.o_total = 1, 'faster: ' || r::text;
  select * into r from public.challenge_runs c where c.week = 900 and c.player_id = pg_temp.pl(1);
  assert r.time_ms = 69000 and r.created_at = now() and r.level = 'pro' and r.device = 'pad' and r.steer_assist
    and r.track = 'pass' and r.bike = 'rally' and r.weather = 'wet', 'faster did not replace the row: ' || r::text;
  select * into r from public.apex_challenge_board(900) b where b.player_id = pg_temp.pl(1);
  assert r.rank = 1 and r.time_ms = 69000 and r.device = 'pad' and r.level = 'pro' and r.steer_assist and r.name = 'p1',
    'board after faster: ' || r::text;
end $$;

-- the same millisecond: who rode it first is ahead, before the player id (p2's id is the lower one, p3 rode it first)
do $$
declare r record;
begin
  select * into r from pg_temp.sub(900, 3, 68000);
  assert r.o_improved and r.o_rank = 1 and r.o_total = 2, 'p3 first: ' || r::text;
  update public.challenge_runs c set created_at = now() - interval '1 hour' where c.week = 900 and c.player_id = pg_temp.pl(3);
  select * into r from pg_temp.sub(900, 2, 68000);
  assert r.o_improved and r.o_best_ms = 68000 and r.o_rank = 2 and r.o_total = 3, 'p2 the same ms, later: ' || r::text;
  select * into r from pg_temp.sub(900, 3, 68000);
  assert not r.o_improved and r.o_rank = 1 and r.o_total = 3, 'p3 again: ' || r::text;
  select * into r from public.apex_challenge_board(900) b where b.rank = 1;
  assert r.player_id = pg_temp.pl(3) and r.name = 'p3' and r.time_ms = 68000, 'board rank 1 on the same ms: ' || r::text;
end $$;

-- a place: none for a player with no time that week, his rank, the week's total and his time for one with a time
do $$
declare r record; v_n integer;
begin
  select count(*) into v_n from public.apex_challenge_place(900, pg_temp.pl(4));
  assert v_n = 0, 'p4 has no time in week 900 but a place';
  select count(*) into v_n from public.apex_challenge_place(901, pg_temp.pl(1));
  assert v_n = 0, 'p1 has no time in week 901 but a place';
  select * into r from public.apex_challenge_place(900, pg_temp.pl(1));
  assert r.rank = 3 and r.total = 3 and r.time_ms = 69000, 'place of p1: ' || r::text;
  select * into r from public.apex_challenge_place(900, pg_temp.pl(3));
  assert r.rank = 1 and r.total = 3 and r.time_ms = 68000, 'place of p3: ' || r::text;
end $$;

-- the board: p4 and p5 the same ms in the same transaction (one created_at), so the player id decides; then the limit, the
-- total over the whole week and ranks 1, 2, ... in the order the rows come
do $$
declare r record; v_ranks bigint[]; v_ids uuid[]; v_totals bigint[];
begin
  select * into r from pg_temp.sub(900, 5, 72000);
  assert r.o_improved and r.o_rank = 4 and r.o_total = 4, 'p5: ' || r::text;
  select * into r from pg_temp.sub(900, 4, 72000);
  assert r.o_improved and r.o_rank = 4 and r.o_total = 5, 'p4 ahead of p5 by id: ' || r::text;
  select * into r from pg_temp.sub(900, 5, 72000);
  assert not r.o_improved and r.o_rank = 5 and r.o_total = 5, 'p5 again: ' || r::text;

  select array_agg(b.rank order by b.ordinality), array_agg(b.player_id order by b.ordinality), array_agg(distinct b.total)
    into v_ranks, v_ids, v_totals from public.apex_challenge_board(900, 2) with ordinality b;
  assert v_ranks = '{1,2}' and v_ids = array[pg_temp.pl(3), pg_temp.pl(2)] and v_totals = '{5}',
    'board(900, 2): ' || v_ranks::text || ' ' || v_ids::text || ' ' || v_totals::text;
  select array_agg(b.rank order by b.ordinality), array_agg(b.player_id order by b.ordinality), array_agg(distinct b.total)
    into v_ranks, v_ids, v_totals from public.apex_challenge_board(900) with ordinality b;
  assert v_ranks = '{1,2,3,4,5}' and v_ids = array[pg_temp.pl(3), pg_temp.pl(2), pg_temp.pl(1), pg_temp.pl(4), pg_temp.pl(5)]
    and v_totals = '{5}', 'board(900): ' || v_ranks::text || ' ' || v_ids::text || ' ' || v_totals::text;
end $$;

-- the wins: week 0 two riders, week 1 exactly three, week 2 a tie on the ms that p2 rode first (p1 has the lower id), weeks 3 and 4
-- p1 again; the test weeks -1 and -2 four riders each with p2 the fastest. Week 900 (p3 first) lies past every p_before but the last.
do $$
begin
  perform pg_temp.sub(0, 1, 60000); perform pg_temp.sub(0, 2, 61000);
  perform pg_temp.sub(1, 1, 60000); perform pg_temp.sub(1, 2, 61000); perform pg_temp.sub(1, 3, 62000);
  perform pg_temp.sub(2, 1, 60000); perform pg_temp.sub(2, 2, 60000); perform pg_temp.sub(2, 3, 62000);
  update public.challenge_runs c set created_at = now() - interval '1 hour' where c.week = 2 and c.player_id = pg_temp.pl(2);
  perform pg_temp.sub(3, 1, 60000); perform pg_temp.sub(3, 3, 61000); perform pg_temp.sub(3, 4, 62000);
  perform pg_temp.sub(4, 1, 60000); perform pg_temp.sub(4, 2, 61000); perform pg_temp.sub(4, 3, 62000); perform pg_temp.sub(4, 4, 63000);
  perform pg_temp.sub(4, 5, 64000);
  perform pg_temp.sub(-1, 2, 50000); perform pg_temp.sub(-1, 3, 51000); perform pg_temp.sub(-1, 4, 52000); perform pg_temp.sub(-1, 5, 53000);
  perform pg_temp.sub(-2, 2, 50000); perform pg_temp.sub(-2, 3, 51000); perform pg_temp.sub(-2, 4, 52000); perform pg_temp.sub(-2, 5, 53000);

  assert pg_temp.wins(0) = '', 'wins(0), only test weeks: ' || pg_temp.wins(0);
  assert pg_temp.wins(1) = '', 'wins(1), week 0 has two riders: ' || pg_temp.wins(1);
  assert pg_temp.wins(2) = 'p1 1 1', 'wins(2), week 1 has exactly three: ' || pg_temp.wins(2);
  assert pg_temp.wins(3) = 'p1 1 1, p2 1 2', 'wins(3), the tie in week 2 goes to who rode it first: ' || pg_temp.wins(3);
  assert pg_temp.wins(4) = 'p1 2 3, p2 1 2', 'wins(4) leaves week 4 out: ' || pg_temp.wins(4);
  assert pg_temp.wins(5) = 'p1 3 4, p2 1 2', 'wins(5): ' || pg_temp.wins(5);
  assert pg_temp.wins(1000) = 'p1 3 4, p2 1 2, p3 1 900', 'wins(1000): ' || pg_temp.wins(1000);
end $$;

-- bad input is refused like apex_submit refuses it, and writes nothing
do $$
declare v_e text;
begin
  v_e := pg_temp.err($q$select public.apex_challenge_submit(901, pg_temp.pl(1), 'kesselberg', 'duetto', 'snow', 'sport', 'keys', false, 60000)$q$);
  assert v_e = 'P0001 weather', 'weather snow: ' || v_e;
  v_e := pg_temp.err($q$select public.apex_challenge_submit(901, pg_temp.pl(1), 'kesselberg', 'duetto', 'dry', 'sport', 'mouse', false, 60000)$q$);
  assert v_e = 'P0001 device', 'device mouse: ' || v_e;
  v_e := pg_temp.err($q$select public.apex_challenge_submit(901, pg_temp.pl(1), 'kesselberg', 'duetto', 'dry', 'sport', 'keys', null, 60000)$q$);
  assert v_e = 'P0001 steer_assist', 'steer assist null: ' || v_e;
  v_e := pg_temp.err($q$select public.apex_challenge_submit(901, pg_temp.pl(1), 'kesselberg', 'duetto', 'dry', 'sport', 'keys', false, 0)$q$);
  assert v_e like '23514 %challenge_runs_time_ms_check%', 'time_ms 0: ' || v_e;
  assert not exists (select 1 from public.challenge_runs c where c.week = 901), 'bad input wrote a row';
end $$;

-- the browser's role: none of the four functions, no rows to read (RLS, no policies), and no insert
set role anon;
do $$
declare v_e text; v_n bigint;
begin
  v_e := pg_temp.err($q$select public.apex_challenge_submit(900, pg_temp.pl(1), 'kesselberg', 'duetto', 'dry', 'sport', 'keys', false, 1000)$q$);
  assert v_e = '42501 permission denied for function apex_challenge_submit', 'anon submit: ' || v_e;
  v_e := pg_temp.err('select public.apex_challenge_board(900)');
  assert v_e = '42501 permission denied for function apex_challenge_board', 'anon board: ' || v_e;
  v_e := pg_temp.err('select public.apex_challenge_place(900, pg_temp.pl(1))');
  assert v_e = '42501 permission denied for function apex_challenge_place', 'anon place: ' || v_e;
  v_e := pg_temp.err('select public.apex_challenge_wins(1000)');
  assert v_e = '42501 permission denied for function apex_challenge_wins', 'anon wins: ' || v_e;
  select count(*) into v_n from public.challenge_runs;
  assert v_n = 0, 'anon reads ' || v_n || ' rows';
  v_e := pg_temp.err($q$insert into public.challenge_runs (week, player_id, track, bike, weather, level, device, steer_assist, time_ms)
                        values (900, pg_temp.pl(1), 'kesselberg', 'duetto', 'dry', 'sport', 'keys', false, 1000)$q$);
  assert v_e like '42501 new row violates row-level security policy%', 'anon insert: ' || v_e;
end $$;
reset role;

-- the server's role: all four work
set role service_role;
do $$
declare r record; v_n integer;
begin
  select * into r from pg_temp.sub(902, 1, 65000);
  assert r.o_improved and r.o_rank = 1 and r.o_total = 1, 'service_role submit: ' || r::text;
  select count(*) into v_n from public.apex_challenge_board(900);
  assert v_n = 5, 'service_role board: ' || v_n;
  select * into r from public.apex_challenge_place(900, pg_temp.pl(3));
  assert r.rank = 1 and r.total = 5, 'service_role place: ' || r::text;
  assert pg_temp.wins(5) = 'p1 3 4, p2 1 2', 'service_role wins: ' || pg_temp.wins(5);
end $$;
reset role;

-- a player deleted takes his weekly rows with him
do $$
declare v_n integer;
begin
  select count(*) into v_n from public.challenge_runs c where c.player_id = pg_temp.pl(5);
  assert v_n = 4, 'p5 rows before: ' || v_n;
  delete from public.players p where p.id = pg_temp.pl(5);
  select count(*) into v_n from public.challenge_runs c where c.player_id = pg_temp.pl(5);
  assert v_n = 0, 'p5 rows after the delete: ' || v_n;
end $$;

select 'challenge sql ok';
