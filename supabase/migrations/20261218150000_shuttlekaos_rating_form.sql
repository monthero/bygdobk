alter table public.shuttlekaos_ratings
  add column form text not null default '' check (form ~ '^[wld]{0,5}$');

create or replace function private.shuttlekaos_rebuild_ratings(p_year int)
returns void
language plpgsql
set search_path = ''
as $$
declare
  k_factor constant numeric := 24;
  start_rating constant numeric := 1000;
  v_match record;
  v_home numeric;
  v_away numeric;
  v_delta numeric;
begin
  perform pg_advisory_xact_lock(hashtext('shuttlekaos_ratings'), p_year);
  delete from public.shuttlekaos_ratings where year = p_year;
  delete from public.shuttlekaos_rating_places where year = p_year;

  for v_match in
    select s.location_id, w.winner,
      private.shuttlekaos_side_profiles(s.data, mt -> 'sides' -> 0) as home,
      private.shuttlekaos_side_profiles(s.data, mt -> 'sides' -> 1) as away
    from public.shuttlekaos_sessions s
    cross join lateral jsonb_array_elements(s.data -> 'rounds') with ordinality as rds(rd, rd_n)
    cross join lateral jsonb_array_elements(rd -> 'matches') with ordinality as mts(mt, mt_n)
    cross join lateral (
      select private.shuttlekaos_match_winner(s.data -> 'settings', mt -> 'games') as winner
    ) as w
    where s.is_public
      and (s.status = 'finished' or (s.status = 'running' and not private.shuttlekaos_is_active(s)))
      and private.shuttlekaos_year(s) = p_year
      and w.winner is not null
    order by coalesce(s.started_at, s.created_at), s.id, rd_n, mt_n
  loop
    insert into public.shuttlekaos_ratings (profile_id, year, rating)
    select m.id, p_year, start_rating
    from unnest(v_match.home || v_match.away) as m(id)
    where m.id is not null
    on conflict do nothing;

    select avg(coalesce(r.rating, start_rating)) into v_home
    from unnest(v_match.home) as m(id)
    left join public.shuttlekaos_ratings r on r.profile_id = m.id and r.year = p_year;

    select avg(coalesce(r.rating, start_rating)) into v_away
    from unnest(v_match.away) as m(id)
    left join public.shuttlekaos_ratings r on r.profile_id = m.id and r.year = p_year;

    v_delta := k_factor * (
      (case v_match.winner when 0 then 1 when 1 then 0 else 0.5 end)
      - 1 / (1 + power(10::numeric, (v_away - v_home) / 400))
    );

    update public.shuttlekaos_ratings
    set rating = rating + v_delta,
      matches = matches + 1,
      won = won + (v_match.winner = 0)::int,
      form = right(form || (case v_match.winner when 0 then 'w' when 1 then 'l' else 'd' end), 5)
    where year = p_year and profile_id = any(v_match.home);

    update public.shuttlekaos_ratings
    set rating = rating - v_delta,
      matches = matches + 1,
      won = won + (v_match.winner = 1)::int,
      form = right(form || (case v_match.winner when 1 then 'w' when 0 then 'l' else 'd' end), 5)
    where year = p_year and profile_id = any(v_match.away);

    if v_match.location_id is not null then
      insert into public.shuttlekaos_rating_places (profile_id, year, location_id, matches)
      select m.id, p_year, l.id, 1
      from unnest(v_match.home || v_match.away) as m(id)
      join public.shuttlekaos_locations l on l.id = v_match.location_id
      where m.id is not null
      on conflict (profile_id, year, location_id) do update
      set matches = public.shuttlekaos_rating_places.matches + 1;
    end if;
  end loop;
end;
$$;

drop function private.shuttlekaos_ranked(uuid, int);

create function private.shuttlekaos_ranked(p_viewer uuid, p_year int)
returns table (profile_id uuid, name text, avatar_url text, rating numeric, matches int, won int, form text)
language sql
stable
set search_path = ''
as $$
  select r.profile_id, p.name, p.avatar_url, r.rating, r.matches, r.won, r.form
  from public.shuttlekaos_ratings r
  join public.profiles p on p.id = r.profile_id
  where r.year = p_year
    and r.matches >= 5
    and (
      p.id = p_viewer
      or p.shuttlekaos_visibility = 'all'
      or (p.shuttlekaos_visibility = 'friends' and p.id in (select private.shuttlekaos_friend_ids(p_viewer)))
    );
$$;

create or replace function public.shuttlekaos_rankings(p_scope text, p_key text, p_year int)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_year int := coalesce(p_year, private.shuttlekaos_this_year());
begin
  if v_uid is null then
    raise exception 'Log in to see rankings' using errcode = '42501';
  end if;
  if p_scope is null or p_scope not in ('region', 'country', 'continent', 'world', 'friends')
    or (p_scope in ('region', 'country', 'continent') and p_key is null) then
    raise exception 'Invalid ranking' using errcode = '22023';
  end if;

  return (
    with friends as (
      select private.shuttlekaos_friend_ids(v_uid) as id
    ),
    pool as (
      select rk.*
      from private.shuttlekaos_ranked(v_uid, v_year) rk
      where case
        when p_scope = 'world' then true
        when p_scope = 'friends' then rk.profile_id = v_uid or rk.profile_id in (select f.id from friends f)
        else exists (
          select 1
          from public.shuttlekaos_rating_places rp
          join public.shuttlekaos_locations l on l.id = rp.location_id
          where rp.profile_id = rk.profile_id
            and rp.year = v_year
            and l.status in ('approved', 'disabled')
            and case p_scope
              when 'region' then l.country_code || ':' || l.region = p_key
              when 'country' then l.country_code = p_key
              else l.continent = p_key
            end
        )
      end
    ),
    placed as (
      select po.*, rank() over (order by round(po.rating) desc) as place
      from pool po
    ),
    shown as (
      select json_build_object(
        'rank', pl.place,
        'profileId', pl.profile_id,
        'name', pl.name,
        'avatarUrl', pl.avatar_url,
        'rating', round(pl.rating)::int,
        'matches', pl.matches,
        'won', pl.won,
        'form', (
          select coalesce(
            json_agg((case f.result when 'w' then 'won' when 'l' then 'lost' else 'drawn' end) order by f.n),
            '[]'::json
          )
          from string_to_table(pl.form, null) with ordinality as f(result, n)
        ),
        'isMe', pl.profile_id = v_uid,
        'isFriend', pl.profile_id in (select f.id from friends f)
      ) as row, pl.place, pl.profile_id, pl.name
      from placed pl
    )
    select json_build_object(
      'year', v_year,
      'total', (select count(*) from placed),
      'me', (select s.row from shown s where s.profile_id = v_uid),
      'rows', coalesce((
        select json_agg(t.row order by t.place, lower(t.name), t.profile_id)
        from (select * from shown s order by s.place, lower(s.name), s.profile_id limit 100) t
      ), '[]'::json)
    )
  );
end;
$$;

select private.shuttlekaos_rebuild_ratings(y.year)
from (select distinct private.shuttlekaos_year(s) as year from public.shuttlekaos_sessions s) y;

revoke all on function private.shuttlekaos_ranked(uuid, int) from public, anon, authenticated;
