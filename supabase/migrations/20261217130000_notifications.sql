begin;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind ~ '^[a-z][a-z0-9_]{2,39}$'),
  actor_id uuid references public.profiles (id) on delete set null,
  session_id uuid references public.shuttlekaos_sessions (id) on delete set null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index notifications_profile_idx on public.notifications (profile_id, created_at desc);
create index notifications_actor_idx on public.notifications (actor_id);
create index notifications_session_idx on public.notifications (session_id);

alter table public.notifications enable row level security;
revoke all on table public.notifications from public, anon, authenticated;

alter table public.profiles add column muted_notifications text[] not null default '{}';

create function private.notification_groups()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['added', 'changes', 'friends', 'halls'];
$$;

create function private.notify(
  p_profile uuid,
  p_kind text,
  p_group text,
  p_actor uuid,
  p_data jsonb,
  p_session uuid default null
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_profile is null or p_profile is not distinct from p_actor then
    return;
  end if;
  if exists (select 1 from public.profiles p where p.id = p_profile and p_group = any(p.muted_notifications)) then
    return;
  end if;
  insert into public.notifications (profile_id, kind, actor_id, session_id, data)
  values (p_profile, p_kind, p_actor, p_session, coalesce(p_data, '{}'::jsonb));
  perform realtime.send('{"notifications": true}'::jsonb, 'changed', 'user:' || p_profile, false);
end;
$$;

create function private.shuttlekaos_notice_data(p_session public.shuttlekaos_sessions)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'title', p_session.title,
    'shareCode', p_session.share_code,
    'scheduledAt', private.shuttlekaos_iso(p_session.scheduled_at),
    'startedAt', private.shuttlekaos_iso(p_session.started_at),
    'hallName', p_session.data -> 'location' ->> 'name',
    'organizerName', (select coalesce(o.first_name, o.name) from public.profiles o where o.id = p_session.owner_id)
  );
$$;

create function private.shuttlekaos_actor()
returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif(current_setting('shuttlekaos.actor', true), '')::uuid;
$$;

create function public.shuttlekaos_write_as(
  p_actor uuid,
  p_owner uuid,
  p_data jsonb,
  p_expected int,
  p_removed uuid[],
  p_results jsonb
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('shuttlekaos.actor', coalesce(p_actor::text, ''), true);
  return public.shuttlekaos_write(p_owner, p_data, p_expected, p_removed, p_results);
end;
$$;

create function private.shuttlekaos_notify_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.shuttlekaos_actor();
  v_session public.shuttlekaos_sessions;
begin
  if v_actor is null or v_actor = new.profile_id then
    return null;
  end if;
  select * into v_session from public.shuttlekaos_sessions where id = new.session_id;
  perform private.notify(
    new.profile_id, 'added_to_session', 'added', v_actor, private.shuttlekaos_notice_data(v_session), new.session_id
  );
  return null;
end;
$$;

create trigger shuttlekaos_players_notify_added
after insert on public.shuttlekaos_players
for each row execute function private.shuttlekaos_notify_added();

create function private.shuttlekaos_notify_moved()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := coalesce(private.shuttlekaos_actor(), new.owner_id);
begin
  perform private.notify(
    sp.profile_id, 'session_moved', 'changes', v_actor, private.shuttlekaos_notice_data(new), new.id
  )
  from public.shuttlekaos_players sp
  where sp.session_id = new.id;
  return null;
end;
$$;

create trigger shuttlekaos_sessions_notify_moved
after update on public.shuttlekaos_sessions
for each row
when (
  old.status = 'open' and new.status = 'open' and (
    old.scheduled_at is distinct from new.scheduled_at
    or old.data -> 'location' ->> 'locationId' is distinct from new.data -> 'location' ->> 'locationId'
  )
)
execute function private.shuttlekaos_notify_moved();

-- When the organizer's account goes, the profile row is already deleted here, so the actor stays empty.
create function private.shuttlekaos_notify_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select p.id from public.profiles p where p.id = old.owner_id);
begin
  perform private.notify(
    sp.profile_id, 'session_deleted', 'changes', v_actor, private.shuttlekaos_notice_data(old)
  )
  from public.shuttlekaos_players sp
  join public.profiles p on p.id = sp.profile_id
  where sp.session_id = old.id and sp.profile_id <> old.owner_id;
  return old;
end;
$$;

create trigger shuttlekaos_sessions_notify_deleted
before delete on public.shuttlekaos_sessions
for each row execute function private.shuttlekaos_notify_deleted();

create function public.my_notifications()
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
    raise exception 'Log in to see your notifications' using errcode = '42501';
  end if;
  return json_build_object(
    'unread', (
      select count(*) from public.notifications n where n.profile_id = v_uid and n.read_at is null
    ),
    'items', coalesce((
      select json_agg(json_build_object(
        'id', n.id,
        'kind', n.kind,
        'createdAt', private.shuttlekaos_iso(n.created_at),
        'readAt', private.shuttlekaos_iso(n.read_at),
        'actor', case when a.id is not null then json_build_object(
          'profileId', a.id,
          'name', a.name,
          'avatarUrl', a.avatar_url
        ) end,
        'sessionExists', n.session_id is not null,
        'canLeave', n.kind = 'added_to_session' and exists (
          select 1 from public.shuttlekaos_players p
          join public.shuttlekaos_sessions s on s.id = p.session_id
          where p.session_id = n.session_id and p.profile_id = v_uid and s.status = 'open'
        ),
        'data', n.data
      ) order by n.created_at desc, n.id)
      from (
        select * from public.notifications
        where profile_id = v_uid
        order by created_at desc, id
        limit 50
      ) n
      left join public.profiles a on a.id = n.actor_id
    ), '[]'::json)
  );
end;
$$;

create function public.read_notifications(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Log in first' using errcode = '42501';
  end if;
  update public.notifications
  set read_at = now()
  where profile_id = auth.uid() and read_at is null and (p_ids is null or id = any(p_ids));
end;
$$;

create function public.set_muted_notifications(p_muted text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Log in first' using errcode = '42501';
  end if;
  update public.profiles
  set muted_notifications = array(
    select distinct m from unnest(coalesce(p_muted, '{}')) as m
    where m = any(private.notification_groups())
    order by m
  )
  where id = auth.uid();
end;
$$;

create function private.clear_old_notifications()
returns void
language sql
set search_path = ''
as $$
  delete from public.notifications where created_at < now() - interval '30 days';
$$;

select cron.schedule(
  'clear-old-notifications',
  '40 3 * * *',
  $$select private.clear_old_notifications()$$
);

revoke all on function private.notification_groups() from public, anon, authenticated;
revoke all on function private.notify(uuid, text, text, uuid, jsonb, uuid) from public, anon, authenticated;
revoke all on function private.shuttlekaos_notice_data(public.shuttlekaos_sessions) from public, anon, authenticated;
revoke all on function private.shuttlekaos_actor() from public, anon, authenticated;
revoke all on function private.shuttlekaos_notify_added() from public, anon, authenticated;
revoke all on function private.shuttlekaos_notify_moved() from public, anon, authenticated;
revoke all on function private.shuttlekaos_notify_deleted() from public, anon, authenticated;
revoke all on function private.clear_old_notifications() from public, anon, authenticated;
revoke all on function public.shuttlekaos_write_as(uuid, uuid, jsonb, int, uuid[], jsonb) from public, anon, authenticated;
revoke all on function public.my_notifications() from public, anon;
revoke all on function public.read_notifications(uuid[]) from public, anon;
revoke all on function public.set_muted_notifications(text[]) from public, anon;
grant execute on function public.shuttlekaos_write_as(uuid, uuid, jsonb, int, uuid[], jsonb) to service_role;
grant execute on function public.my_notifications() to authenticated;
grant execute on function public.read_notifications(uuid[]) to authenticated;
grant execute on function public.set_muted_notifications(text[]) to authenticated;

commit;
