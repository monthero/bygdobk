begin;

alter table public.profiles
  add column shuttlekaos_visibility text not null default 'all'
    check (shuttlekaos_visibility in ('all', 'friends', 'nobody'));

create table public.shuttlekaos_friendships (
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);

create unique index shuttlekaos_friendships_pair_idx
  on public.shuttlekaos_friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index shuttlekaos_friendships_addressee_idx on public.shuttlekaos_friendships (addressee_id);

alter table public.shuttlekaos_friendships enable row level security;
revoke all on table public.shuttlekaos_friendships from public, anon, authenticated;

create function private.shuttlekaos_are_friends(p_a uuid, p_b uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.shuttlekaos_friendships f
    where f.status = 'accepted'
      and ((f.requester_id = p_a and f.addressee_id = p_b) or (f.requester_id = p_b and f.addressee_id = p_a))
  );
$$;

create function private.shuttlekaos_friend_ids(p_uid uuid)
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select case when f.requester_id = p_uid then f.addressee_id else f.requester_id end
  from public.shuttlekaos_friendships f
  where f.status = 'accepted' and p_uid in (f.requester_id, f.addressee_id);
$$;

create function private.shuttlekaos_can_see(p_viewer uuid, p_target uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_viewer = p_target or exists (
    select 1 from public.profiles p
    where p.id = p_target and (
      p.shuttlekaos_visibility = 'all'
      or (p.shuttlekaos_visibility = 'friends' and private.shuttlekaos_are_friends(p_viewer, p_target))
    )
  );
$$;

create function private.shuttlekaos_friendship(p_viewer uuid, p_target uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_viewer = p_target then 'self'
    else coalesce((
      select case
        when f.status = 'accepted' then 'friends'
        when f.requester_id = p_viewer then 'outgoing'
        else 'incoming'
      end
      from public.shuttlekaos_friendships f
      where (f.requester_id = p_viewer and f.addressee_id = p_target)
        or (f.requester_id = p_target and f.addressee_id = p_viewer)
    ), 'none')
  end;
$$;

create function public.request_shuttlekaos_friend(p_profile uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_per_day constant int := 20;
  v_uid uuid := auth.uid();
  v_row public.shuttlekaos_friendships;
begin
  if v_uid is null then
    raise exception 'Log in to add friends' using errcode = '42501';
  end if;
  if p_profile is null or p_profile = v_uid then
    raise exception 'Pick another player' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_profile) then
    raise exception 'No such player' using errcode = 'P0002';
  end if;

  select * into v_row
  from public.shuttlekaos_friendships f
  where (f.requester_id = v_uid and f.addressee_id = p_profile)
    or (f.requester_id = p_profile and f.addressee_id = v_uid)
  for update;

  if found then
    if v_row.status = 'accepted' then
      return 'friends';
    end if;
    if v_row.requester_id = v_uid then
      return 'outgoing';
    end if;
    update public.shuttlekaos_friendships
    set status = 'accepted', accepted_at = now()
    where requester_id = p_profile and addressee_id = v_uid;
    perform private.notify(p_profile, 'friend_accepted', 'friends', v_uid, '{}');
    return 'friends';
  end if;

  if (select count(*) from public.shuttlekaos_friendships f
      where f.requester_id = v_uid and f.created_at > now() - interval '1 day') >= max_per_day then
    raise exception 'Too many friend requests today' using errcode = 'PT429';
  end if;

  insert into public.shuttlekaos_friendships (requester_id, addressee_id) values (v_uid, p_profile);
  perform private.notify(p_profile, 'friend_request', 'friends', v_uid, '{}');
  return 'outgoing';
end;
$$;

create function public.answer_shuttlekaos_friend(p_profile uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Log in first' using errcode = '42501';
  end if;
  if coalesce(p_accept, false) then
    update public.shuttlekaos_friendships
    set status = 'accepted', accepted_at = now()
    where requester_id = p_profile and addressee_id = v_uid and status = 'pending';
  else
    delete from public.shuttlekaos_friendships
    where requester_id = p_profile and addressee_id = v_uid and status = 'pending';
  end if;
  if not found then
    raise exception 'No such friend request' using errcode = 'P0002';
  end if;
  if coalesce(p_accept, false) then
    perform private.notify(p_profile, 'friend_accepted', 'friends', v_uid, '{}');
  end if;
end;
$$;

create function public.remove_shuttlekaos_friend(p_profile uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Log in first' using errcode = '42501';
  end if;
  delete from public.shuttlekaos_friendships f
  where (f.requester_id = v_uid and f.addressee_id = p_profile)
    or (f.requester_id = p_profile and f.addressee_id = v_uid);
end;
$$;

create function public.my_shuttlekaos_friends()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Log in to see your friends' using errcode = '42501';
  end if;
  return (
    with mine as (
      select
        case when f.requester_id = v_uid then f.addressee_id else f.requester_id end as other_id,
        case
          when f.status = 'accepted' then 'friends'
          when f.requester_id = v_uid then 'outgoing'
          else 'incoming'
        end as state,
        coalesce(f.accepted_at, f.created_at) as at
      from public.shuttlekaos_friendships f
      where v_uid in (f.requester_id, f.addressee_id)
    ),
    people as (
      select m.state, m.at, p.id, p.name, p.avatar_url
      from mine m
      join public.profiles p on p.id = m.other_id
    ),
    listed as (
      select pe.state, json_agg(json_build_object(
        'profileId', pe.id,
        'name', pe.name,
        'avatarUrl', pe.avatar_url,
        'at', private.shuttlekaos_iso(pe.at)
      ) order by case when pe.state = 'friends' then lower(pe.name) end, pe.at desc, pe.id) as items
      from people pe
      group by pe.state
    )
    select json_build_object(
      'friends', coalesce((select l.items from listed l where l.state = 'friends'), '[]'::json),
      'incoming', coalesce((select l.items from listed l where l.state = 'incoming'), '[]'::json),
      'outgoing', coalesce((select l.items from listed l where l.state = 'outgoing'), '[]'::json)
    )
  );
end;
$$;

create function public.my_shuttlekaos_settings()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Log in first' using errcode = '42501';
  end if;
  return (
    select json_build_object(
      'findable', p.shuttlekaos_findable,
      'visibility', p.shuttlekaos_visibility,
      'muted', p.muted_notifications
    )
    from public.profiles p
    where p.id = auth.uid()
  );
end;
$$;

create function public.set_shuttlekaos_visibility(p_visibility text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Log in first' using errcode = '42501';
  end if;
  if p_visibility is null or p_visibility not in ('all', 'friends', 'nobody') then
    raise exception 'Pick who can see you' using errcode = '22023';
  end if;
  update public.profiles set shuttlekaos_visibility = p_visibility where id = auth.uid();
end;
$$;

create function private.shuttlekaos_stats(p_uid uuid, p_public_only boolean)
returns json
language sql
stable
set search_path = ''
as $$
  with mine as (
    select s.id, s.share_code, s.title, s.data, coalesce(s.started_at, s.created_at) as started, r.*,
      case
        when s.data -> 'settings' ->> 'style' = 'doubles' and s.data -> 'settings' ->> 'partners' = 'fixed'
          then jsonb_array_length(s.data -> 'pairs')
        else jsonb_array_length(s.data -> 'players')
      end as entrants,
      (
        select pl ->> 'id'
        from jsonb_array_elements(s.data -> 'players') as pl
        where lower(pl ->> 'profileId') = p_uid::text
        limit 1
      ) as my_id
    from public.shuttlekaos_results r
    join public.shuttlekaos_sessions s on s.id = r.session_id
    where r.profile_id = p_uid
      and not private.shuttlekaos_is_active(s.status, s.updated_at)
      and (s.is_public or not p_public_only)
  ),
  my_sides as (
    select m.id, m.share_code, m.title, m.data, m.started, m.my_id, side.ids, side.n - 1 = w.winner as won,
      side.n - 1 as my_side, w.winner, rd_n, mt_n, mt -> 'games' as games
    from mine m
    cross join jsonb_array_elements(m.data -> 'rounds') with ordinality as rds(rd, rd_n)
    cross join jsonb_array_elements(rd -> 'matches') with ordinality as mts(mt, mt_n)
    cross join jsonb_array_elements(mt -> 'sides') with ordinality as side(ids, n)
    cross join lateral (select private.shuttlekaos_match_winner(m.data -> 'settings', mt -> 'games') as winner) as w
    where m.my_id is not null and side.ids ? m.my_id and w.winner is not null
  ),
  teammates as (
    select ms.started, ms.won, pl,
      coalesce('id:' || lower(pl ->> 'profileId'), 'name:' || lower(trim(pl ->> 'name'))) as partner_key
    from my_sides ms
    cross join jsonb_array_elements_text(ms.ids) as partner_id
    join lateral jsonb_array_elements(ms.data -> 'players') as pl on pl ->> 'id' = partner_id
    where partner_id <> ms.my_id
  ),
  partners as (
    select t.partner_key,
      count(*) as played,
      count(*) filter (where t.won) as won,
      (array_agg(t.pl order by t.started desc))[1] as latest
    from teammates t
    group by t.partner_key
    order by count(*) desc, count(*) filter (where t.won) desc, t.partner_key
    limit 5
  ),
  partner_profiles as (
    select p.played, p.won, p.latest, pr.id as profile_id, pr.first_name, pr.last_name,
      coalesce(pr.avatar_url, p.latest ->> 'avatarUrl') as avatar_url,
      lower(coalesce(pr.first_name, p.latest ->> 'name')) as first_key
    from partners p
    left join public.profiles pr
      on p.latest ->> 'profileId' is not null and pr.id::text = lower(p.latest ->> 'profileId')
  ),
  shown_partners as (
    select pp.played, pp.won, pp.profile_id, pp.avatar_url,
      private.shown_name(
        pp.first_name, pp.last_name, pp.latest ->> 'name', count(*) over (partition by pp.first_key) > 1
      ) as name
    from partner_profiles pp
  ),
  recent as (
    select ms.share_code, ms.title, ms.started, ms.id, ms.rd_n, ms.mt_n,
      case when ms.winner = -1 then 'drawn' when ms.won then 'won' else 'lost' end as result,
      (select coalesce(sum((g ->> ms.my_side::int)::int), 0) from jsonb_array_elements(ms.games) as g) as points_for,
      (select coalesce(sum((g ->> (1 - ms.my_side)::int)::int), 0) from jsonb_array_elements(ms.games) as g) as points_against
    from my_sides ms
    order by ms.started desc, ms.id desc, ms.rd_n desc, ms.mt_n desc
    limit 10
  ),
  form as (
    select m.*
    from mine m
    order by m.started desc, m.id
    limit 30
  )
  select json_build_object(
    'totals', (
      select json_build_object(
        'sessions', count(*),
        'played', coalesce(sum(m.played), 0),
        'won', coalesce(sum(m.won), 0),
        'lost', coalesce(sum(m.lost), 0),
        'drawn', coalesce(sum(m.drawn), 0),
        'pointsFor', coalesce(sum(m.points_for), 0),
        'pointsAgainst', coalesce(sum(m.points_against), 0),
        'averagePlace', round(avg(m.rank), 1),
        'bestPlace', min(m.rank),
        'wins', count(*) filter (where m.rank = 1),
        'podiums', count(*) filter (where m.rank <= 3)
      )
      from mine m
    ),
    'form', coalesce((
      select json_agg(json_build_object(
        'shareCode', f.share_code,
        'title', f.title,
        'startedAt', private.shuttlekaos_iso(f.started),
        'rank', f.rank,
        'entrants', f.entrants,
        'played', f.played,
        'won', f.won,
        'pointsFor', f.points_for,
        'pointsAgainst', f.points_against
      ) order by f.started, f.id)
      from form f
    ), '[]'::json),
    'recentMatches', coalesce((
      select json_agg(json_build_object(
        'shareCode', rc.share_code,
        'title', rc.title,
        'round', rc.rd_n,
        'result', rc.result,
        'pointsFor', rc.points_for,
        'pointsAgainst', rc.points_against
      ) order by rc.started, rc.id, rc.rd_n, rc.mt_n)
      from recent rc
    ), '[]'::json),
    'partners', coalesce((
      select json_agg(json_build_object(
        'name', sp.name,
        'profileId', sp.profile_id,
        'avatarUrl', sp.avatar_url,
        'played', sp.played,
        'won', sp.won
      ) order by sp.played desc, sp.won desc, lower(sp.name))
      from shown_partners sp
    ), '[]'::json)
  );
$$;

create or replace function public.my_shuttlekaos_stats()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Log in to see your stats' using errcode = '42501';
  end if;
  return private.shuttlekaos_stats(auth.uid(), false);
end;
$$;

create function public.shuttlekaos_profile(p_profile uuid)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_visible boolean;
begin
  if v_uid is null then
    raise exception 'Log in to see players' using errcode = '42501';
  end if;
  select * into v_profile from public.profiles where id = p_profile;
  if not found then
    raise exception 'No such player' using errcode = 'P0002';
  end if;
  v_visible := private.shuttlekaos_can_see(v_uid, p_profile);
  return json_build_object(
    'profileId', v_profile.id,
    'name', v_profile.name,
    'firstName', v_profile.first_name,
    'lastName', v_profile.last_name,
    'avatarUrl', v_profile.avatar_url,
    'friendship', private.shuttlekaos_friendship(v_uid, p_profile),
    'statsVisible', v_visible,
    'stats', case when v_visible then private.shuttlekaos_stats(p_profile, true) end
  );
end;
$$;

create or replace function public.shuttlekaos_session(p_code text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'isOwner', coalesce(s.owner_id = (select auth.uid()), false),
    'myPlayerId', (
      select pl ->> 'id'
      from jsonb_array_elements(s.data -> 'players') as pl
      where (select auth.uid()) is not null and pl ->> 'profileId' = (select auth.uid())::text
      limit 1
    ),
    'shareCode', s.share_code,
    'series', private.shuttlekaos_series_info(s.series_id),
    'session', case
      when (s.is_public and (select auth.uid()) is not null)
        or s.owner_id = (select auth.uid())
        or exists (
          select 1 from public.shuttlekaos_players sp
          where sp.session_id = s.id and sp.profile_id = (select auth.uid())
        ) then private.shuttlekaos_settled(s)
      else private.shuttlekaos_hide_accounts(private.shuttlekaos_settled(s))
    end
  )
  from public.shuttlekaos_sessions s
  where s.share_code = lower(trim(p_code));
$$;

create or replace function public.search_shuttlekaos_accounts(p_query text)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_query text := trim(coalesce(p_query, ''));
  v_escaped text;
begin
  if v_uid is null then
    raise exception 'Log in to find players' using errcode = '42501';
  end if;
  if char_length(v_query) not between 2 and 100 then
    raise exception 'Search needs 2 to 100 characters' using errcode = '22023';
  end if;
  v_escaped := replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_');
  return (
    with found as (
      select p.id, p.name, p.first_name, p.last_name, p.avatar_url,
        p.name ilike (v_escaped || '%') as prefix,
        p.id in (select private.shuttlekaos_friend_ids(v_uid)) as is_friend
      from public.profiles p
      where p.shuttlekaos_findable and p.name ilike ('%' || v_escaped || '%')
      order by is_friend desc, prefix desc, lower(p.name), p.id
      limit 8
    )
    select coalesce(json_agg(json_build_object(
      'profileId', f.id,
      'name', f.name,
      'firstName', f.first_name,
      'lastName', f.last_name,
      'avatarUrl', f.avatar_url,
      'isFriend', f.is_friend,
      'busy', exists (
        select 1
        from public.shuttlekaos_players sp
        join public.shuttlekaos_sessions s on s.id = sp.session_id
        where sp.profile_id = f.id and private.shuttlekaos_is_busy(s)
      )
    ) order by f.is_friend desc, f.prefix desc, lower(f.name), f.id), '[]'::json)
    from found f
  );
end;
$$;

revoke all on function private.shuttlekaos_are_friends(uuid, uuid) from public, anon, authenticated;
revoke all on function private.shuttlekaos_friend_ids(uuid) from public, anon, authenticated;
revoke all on function private.shuttlekaos_can_see(uuid, uuid) from public, anon, authenticated;
revoke all on function private.shuttlekaos_friendship(uuid, uuid) from public, anon, authenticated;
revoke all on function private.shuttlekaos_stats(uuid, boolean) from public, anon, authenticated;
revoke all on function public.request_shuttlekaos_friend(uuid) from public, anon;
revoke all on function public.answer_shuttlekaos_friend(uuid, boolean) from public, anon;
revoke all on function public.remove_shuttlekaos_friend(uuid) from public, anon;
revoke all on function public.my_shuttlekaos_friends() from public, anon;
revoke all on function public.my_shuttlekaos_settings() from public, anon;
revoke all on function public.set_shuttlekaos_visibility(text) from public, anon;
revoke all on function public.shuttlekaos_profile(uuid) from public, anon;
grant execute on function public.request_shuttlekaos_friend(uuid) to authenticated;
grant execute on function public.answer_shuttlekaos_friend(uuid, boolean) to authenticated;
grant execute on function public.remove_shuttlekaos_friend(uuid) to authenticated;
grant execute on function public.my_shuttlekaos_friends() to authenticated;
grant execute on function public.my_shuttlekaos_settings() to authenticated;
grant execute on function public.set_shuttlekaos_visibility(text) to authenticated;
grant execute on function public.shuttlekaos_profile(uuid) to authenticated;

commit;
