begin;

create function private.shuttlekaos_continent(p_country text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_country = any(string_to_array(
      'AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK '
      || 'MT NL NO PL PT RO RS RU SE SI SJ SK SM UA VA XK', ' ')) then 'EU'
    when p_country = any(string_to_array(
      'AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA '
      || 'NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW', ' ')) then 'AF'
    when p_country = any(string_to_array(
      'AE AF AM AZ BD BH BN BT CN GE HK ID IL IN IQ IR JO JP KG KH KP KR KW KZ LA LB LK MM MN MO MV MY NP OM PH PK '
      || 'PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE', ' ')) then 'AS'
    when p_country = any(string_to_array(
      'AG AI AW BB BL BM BQ BS BZ CA CR CU CW DM DO GD GL GP GT HN HT JM KN KY LC MF MQ MS MX NI PA PM PR SV SX TC '
      || 'TT US VC VG VI', ' ')) then 'NA'
    when p_country = any(string_to_array('AR BO BR CL CO EC FK GF GY PE PY SR UY VE', ' ')) then 'SA'
    when p_country = any(string_to_array(
      'AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV VU WF WS', ' ')) then 'OC'
    when p_country = 'AQ' then 'AN'
  end;
$$;

alter table public.shuttlekaos_sessions
  drop constraint shuttlekaos_sessions_status_check,
  add constraint shuttlekaos_sessions_status_check check (status in ('open', 'running', 'finished', 'canceled')),
  add column location_id uuid generated always as ((data -> 'location' ->> 'locationId')::uuid) stored;

create index shuttlekaos_sessions_location_idx on public.shuttlekaos_sessions (location_id)
  where location_id is not null;

drop policy "Everyone reads active locations" on public.shuttlekaos_locations;

alter table public.shuttlekaos_locations
  add column region text check (char_length(region) between 1 and 80),
  add column country_code text check (country_code ~ '^[A-Z]{2}$'),
  add column continent text generated always as (private.shuttlekaos_continent(country_code)) stored,
  add column osm_id text unique check (osm_id ~ '^[NWR][0-9]+$'),
  add column created_by uuid references public.profiles (id) on delete set null,
  add column status text not null default 'approved'
    check (status in ('pending', 'approved', 'hidden', 'disabled')),
  add column status_reason text check (status_reason in ('unsafe', 'closed', 'other')),
  add column reviewed_by uuid references public.profiles (id) on delete set null,
  add column reviewed_at timestamptz;

update public.shuttlekaos_locations
set status = case when is_active then 'approved' else 'hidden' end,
  country_code = 'NO',
  region = case when address ~ 'Oslo$' then 'Oslo' else 'Akershus' end;

alter table public.shuttlekaos_locations drop column is_active;

create index shuttlekaos_locations_created_by_idx on public.shuttlekaos_locations (created_by);
create index shuttlekaos_locations_reviewed_by_idx on public.shuttlekaos_locations (reviewed_by);

create policy "Everyone reads approved locations and their own pending ones"
  on public.shuttlekaos_locations for select
  to anon, authenticated
  using (status = 'approved' or (status = 'pending' and created_by = (select auth.uid())));

revoke all on table public.shuttlekaos_locations from anon, authenticated;
grant select (id, name, address, lat, lng, sort_order, region, country_code, continent, status)
  on table public.shuttlekaos_locations to anon, authenticated;

create table public.shuttlekaos_location_reports (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.shuttlekaos_locations (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (reason in ('unsafe', 'closed', 'wrong_place', 'duplicate')),
  note text check (char_length(note) between 1 and 500),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  admin_note text check (char_length(admin_note) between 1 and 500),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index shuttlekaos_location_reports_open_idx
  on public.shuttlekaos_location_reports (location_id, reporter_id) where status = 'open';
create index shuttlekaos_location_reports_reporter_idx on public.shuttlekaos_location_reports (reporter_id, created_at);
create index shuttlekaos_location_reports_reviewed_by_idx on public.shuttlekaos_location_reports (reviewed_by);

alter table public.shuttlekaos_location_reports enable row level security;
revoke all on table public.shuttlekaos_location_reports from public, anon, authenticated;

create function private.notify_admins(p_kind text, p_group text, p_actor uuid, p_data jsonb)
returns void
language sql
set search_path = ''
as $$
  select private.notify(p.id, p_kind, p_group, p_actor, p_data)
  from public.profiles p
  where p.is_admin;
$$;

create function private.shuttlekaos_location_json(p_location public.shuttlekaos_locations)
returns json
language sql
immutable
set search_path = ''
as $$
  select json_build_object(
    'locationId', p_location.id,
    'name', p_location.name,
    'address', p_location.address,
    'lat', p_location.lat,
    'lng', p_location.lng,
    'status', p_location.status
  );
$$;

create function public.shuttlekaos_add_location(
  p_owner uuid,
  p_name text,
  p_address text,
  p_lat double precision,
  p_lng double precision,
  p_region text,
  p_country text,
  p_osm_id text
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_per_day constant int := 5;
  v_row public.shuttlekaos_locations;
  v_admin boolean := coalesce((select p.is_admin from public.profiles p where p.id = p_owner), false);
begin
  select * into v_row from public.shuttlekaos_locations where osm_id = p_osm_id;
  if found then
    if v_row.status not in ('approved', 'pending') then
      raise exception 'This place can''t be used' using errcode = '42501';
    end if;
    return private.shuttlekaos_location_json(v_row);
  end if;

  if not v_admin and (
    select count(*) from public.shuttlekaos_locations l
    where l.created_by = p_owner and l.created_at > now() - interval '1 day'
  ) >= max_per_day then
    raise exception 'Too many new places today' using errcode = 'PT429';
  end if;

  insert into public.shuttlekaos_locations (
    name, address, lat, lng, region, country_code, osm_id, created_by, status, reviewed_by, reviewed_at
  )
  values (
    trim(p_name), nullif(trim(p_address), ''), p_lat, p_lng, nullif(trim(p_region), ''), upper(p_country), p_osm_id,
    p_owner,
    case when v_admin then 'approved' else 'pending' end,
    case when v_admin then p_owner end,
    case when v_admin then now() end
  )
  returning * into v_row;

  if not v_admin then
    perform private.notify_admins(
      'hall_to_review', 'halls', p_owner, jsonb_build_object('hallName', v_row.name, 'locationId', v_row.id)
    );
  end if;
  return private.shuttlekaos_location_json(v_row);
end;
$$;

create function public.report_shuttlekaos_location(p_location uuid, p_reason text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_per_day constant int := 10;
  v_uid uuid := auth.uid();
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_name text;
begin
  if v_uid is null then
    raise exception 'Log in to report a place' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('unsafe', 'closed', 'wrong_place', 'duplicate')
    or char_length(v_note) > 500 then
    raise exception 'Invalid report' using errcode = '22023';
  end if;
  select l.name into v_name
  from public.shuttlekaos_locations l
  where l.id = p_location and l.status in ('approved', 'pending');
  if not found then
    raise exception 'No such place' using errcode = 'P0002';
  end if;
  if (select count(*) from public.shuttlekaos_location_reports r
      where r.reporter_id = v_uid and r.created_at > now() - interval '1 day') >= max_per_day then
    raise exception 'Too many reports today' using errcode = 'PT429';
  end if;

  insert into public.shuttlekaos_location_reports (location_id, reporter_id, reason, note)
  values (p_location, v_uid, p_reason, v_note)
  on conflict (location_id, reporter_id) where status = 'open'
  do update set reason = excluded.reason, note = excluded.note;

  perform private.notify_admins(
    'hall_reported', 'halls', v_uid, jsonb_build_object('hallName', v_name, 'locationId', p_location, 'reason', p_reason)
  );
end;
$$;

create function private.shuttlekaos_cancel_at(p_location uuid, p_reason text, p_actor uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_session public.shuttlekaos_sessions;
  v_now text := private.shuttlekaos_iso(now());
begin
  for v_session in
    select * from public.shuttlekaos_sessions s
    where s.location_id = p_location and s.status = 'open' and private.shuttlekaos_is_active(s)
    for update
  loop
    update public.shuttlekaos_sessions
    set status = 'canceled',
      finished_at = now(),
      updated_at = now(),
      revision = revision + 1,
      data = data || jsonb_build_object(
        'status', 'canceled',
        'finishedAt', v_now,
        'updatedAt', v_now,
        'canceledReason', p_reason,
        'revision', revision + 1
      )
    where id = v_session.id;

    perform private.notify(
      t.profile_id, 'session_canceled', 'changes', p_actor,
      private.shuttlekaos_notice_data(v_session) || jsonb_build_object('reason', p_reason), v_session.id
    )
    from (
      select v_session.owner_id as profile_id
      union
      select sp.profile_id from public.shuttlekaos_players sp where sp.session_id = v_session.id
    ) t;

    perform realtime.send(
      jsonb_build_object('revision', v_session.revision + 1), 'changed', 'shuttlekaos:' || v_session.share_code, false
    );
  end loop;

  update public.shuttlekaos_series
  set ended_at = now()
  where ended_at is null and template -> 'location' ->> 'locationId' = p_location::text;
end;
$$;

create function public.review_shuttlekaos_location(p_location uuid, p_action text, p_reason text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_row public.shuttlekaos_locations;
  v_outcome text;
  v_reporter uuid;
begin
  if not coalesce(private.is_admin(), false) then
    raise exception 'Only admins can review places' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('approve', 'hide', 'disable', 'dismiss')
    or (p_action = 'disable' and (p_reason is null or p_reason not in ('unsafe', 'closed', 'other')))
    or char_length(v_note) > 500 then
    raise exception 'Invalid review' using errcode = '22023';
  end if;
  select * into v_row from public.shuttlekaos_locations where id = p_location for update;
  if not found then
    raise exception 'No such place' using errcode = 'P0002';
  end if;

  if p_action = 'approve' then
    update public.shuttlekaos_locations
    set status = 'approved', status_reason = null, reviewed_by = v_uid, reviewed_at = now()
    where id = p_location;
    if v_row.status = 'pending' then
      perform private.notify(
        v_row.created_by, 'hall_approved', 'halls', v_uid,
        jsonb_build_object('hallName', v_row.name, 'locationId', v_row.id)
      );
    end if;
    return;
  end if;

  if p_action = 'hide' then
    update public.shuttlekaos_locations
    set status = 'hidden', status_reason = null, reviewed_by = v_uid, reviewed_at = now()
    where id = p_location;
    v_outcome := 'hidden';
  elsif p_action = 'disable' then
    update public.shuttlekaos_locations
    set status = 'disabled', status_reason = p_reason, reviewed_by = v_uid, reviewed_at = now()
    where id = p_location;
    perform private.shuttlekaos_cancel_at(p_location, p_reason, v_uid);
    v_outcome := 'disabled';
  else
    v_outcome := 'dismissed';
  end if;

  for v_reporter in
    update public.shuttlekaos_location_reports
    set status = case when v_outcome = 'dismissed' then 'dismissed' else 'actioned' end,
      admin_note = v_note,
      reviewed_by = v_uid,
      reviewed_at = now()
    where location_id = p_location and status = 'open'
    returning reporter_id
  loop
    perform private.notify(
      v_reporter, 'report_reviewed', 'halls', v_uid,
      jsonb_build_object('hallName', v_row.name, 'locationId', v_row.id, 'outcome', v_outcome)
    );
  end loop;
end;
$$;

create function public.board_shuttlekaos_locations()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(private.is_admin(), false) then
    raise exception 'Only admins can review places' using errcode = '42501';
  end if;
  return coalesce((
    select json_agg(json_build_object(
      'id', l.id,
      'name', l.name,
      'address', l.address,
      'lat', l.lat,
      'lng', l.lng,
      'region', l.region,
      'countryCode', l.country_code,
      'status', l.status,
      'statusReason', l.status_reason,
      'createdAt', private.shuttlekaos_iso(l.created_at),
      'createdByName', (select c.name from public.profiles c where c.id = l.created_by),
      'reviewedAt', private.shuttlekaos_iso(l.reviewed_at),
      'upcomingSessions', (
        select count(*) from public.shuttlekaos_sessions s
        where s.location_id = l.id and s.status = 'open' and private.shuttlekaos_is_active(s)
      ),
      'reports', coalesce((
        select json_agg(json_build_object(
          'id', r.id,
          'reason', r.reason,
          'note', r.note,
          'reporterName', (select rp.name from public.profiles rp where rp.id = r.reporter_id),
          'createdAt', private.shuttlekaos_iso(r.created_at)
        ) order by r.created_at desc, r.id)
        from public.shuttlekaos_location_reports r
        where r.location_id = l.id and r.status = 'open'
      ), '[]'::json)
    ) order by lower(l.name), l.id)
    from public.shuttlekaos_locations l
  ), '[]'::json);
end;
$$;

create or replace function public.my_shuttlekaos_history(p_offset int, p_limit int)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_limit int := least(greatest(coalesce(p_limit, 10), 1), 50);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
begin
  if v_uid is null then
    raise exception 'Log in to see your sessions' using errcode = '42501';
  end if;

  perform private.shuttlekaos_settle_mine(v_uid);

  return (
    with finished as (
      select s.*
      from public.shuttlekaos_sessions s
      where s.status in ('finished', 'canceled')
        and s.id in (select private.shuttlekaos_my_ids(v_uid))
    ),
    page as (
      select f.*
      from finished f
      order by coalesce(f.started_at, f.created_at) desc, f.id
      offset v_offset
      limit v_limit
    )
    select json_build_object(
      'total', (select count(*) from finished),
      'items', coalesce(
        (select json_agg(
          private.shuttlekaos_summary(p::public.shuttlekaos_sessions, v_uid)
          order by coalesce(p.started_at, p.created_at) desc, p.id
        ) from page p),
        '[]'::json
      )
    )
  );
end;
$$;

revoke all on function private.shuttlekaos_continent(text) from public, anon, authenticated;
revoke all on function private.notify_admins(text, text, uuid, jsonb) from public, anon, authenticated;
revoke all on function private.shuttlekaos_location_json(public.shuttlekaos_locations) from public, anon, authenticated;
revoke all on function private.shuttlekaos_cancel_at(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.shuttlekaos_add_location(uuid, text, text, double precision, double precision, text, text, text)
  from public, anon, authenticated;
revoke all on function public.report_shuttlekaos_location(uuid, text, text) from public, anon;
revoke all on function public.review_shuttlekaos_location(uuid, text, text, text) from public, anon;
revoke all on function public.board_shuttlekaos_locations() from public, anon;
grant execute on function public.shuttlekaos_add_location(uuid, text, text, double precision, double precision, text, text, text)
  to service_role;
grant execute on function public.report_shuttlekaos_location(uuid, text, text) to authenticated;
grant execute on function public.review_shuttlekaos_location(uuid, text, text, text) to authenticated;
grant execute on function public.board_shuttlekaos_locations() to authenticated;

commit;
