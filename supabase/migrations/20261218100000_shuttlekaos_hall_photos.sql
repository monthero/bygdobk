alter table public.shuttlekaos_locations add column is_indoor boolean not null default true;
grant select (is_indoor) on table public.shuttlekaos_locations to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hall-photos', 'hall-photos', true, 1048576, array['image/webp', 'image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Players list their own hall photos and admins list all"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'hall-photos'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin()))
  );

create policy "Players upload hall photos to their own folder"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'hall-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "Players delete their own hall photos and admins delete any"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'hall-photos'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select private.is_admin()))
  );

create table public.shuttlekaos_location_photos (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.shuttlekaos_locations (id) on delete cascade,
  path text unique check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.](webp|jpg)$'),
  url text check (url ~ '^https://' and char_length(url) <= 500),
  credit text check (char_length(credit) between 1 and 200),
  source_url text check (source_url ~ '^https://' and char_length(source_url) <= 500),
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((path is null) <> (url is null))
);

create index shuttlekaos_location_photos_location_idx
  on public.shuttlekaos_location_photos (location_id, created_at);
create index shuttlekaos_location_photos_added_by_idx
  on public.shuttlekaos_location_photos (added_by, created_at);

alter table public.shuttlekaos_location_photos enable row level security;

create policy "Everyone sees the photos of halls they can see"
  on public.shuttlekaos_location_photos for select
  to anon, authenticated
  using (exists (select 1 from public.shuttlekaos_locations l where l.id = location_id));

revoke all on table public.shuttlekaos_location_photos from public, anon, authenticated;
grant select on table public.shuttlekaos_location_photos to anon, authenticated;

alter table public.shuttlekaos_location_reports
  drop constraint shuttlekaos_location_reports_reason_check,
  add constraint shuttlekaos_location_reports_reason_check
    check (reason in ('unsafe', 'closed', 'wrong_place', 'duplicate', 'photo'));

create function private.shuttlekaos_location_photos(p_location uuid)
returns json
language sql
stable
set search_path = ''
as $$
  select coalesce(json_agg(json_build_object(
    'id', p.id,
    'path', p.path,
    'url', p.url,
    'credit', p.credit,
    'sourceUrl', p.source_url,
    'addedByName', (select a.name from public.profiles a where a.id = p.added_by)
  ) order by p.created_at, p.id), '[]'::json)
  from public.shuttlekaos_location_photos p
  where p.location_id = p_location;
$$;

create function public.add_shuttlekaos_location_photo(p_location uuid, p_path text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_per_hall constant int := 4;
  max_per_day constant int := 12;
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Log in to add a photo' using errcode = '42501';
  end if;
  if p_path is null or p_path !~ ('^' || v_uid::text || '/[0-9a-f-]{36}[.](webp|jpg)$')
    or not exists (select 1 from storage.objects o where o.bucket_id = 'hall-photos' and o.name = p_path) then
    raise exception 'Invalid photo' using errcode = '22023';
  end if;
  perform 1
  from public.shuttlekaos_locations l
  where l.id = p_location and (l.status = 'approved' or (l.status = 'pending' and l.created_by = v_uid))
  for update;
  if not found then
    raise exception 'No such place' using errcode = 'P0002';
  end if;
  if (select count(*) from public.shuttlekaos_location_photos p where p.location_id = p_location) >= max_per_hall then
    raise exception 'This hall has enough photos' using errcode = 'SKFUL';
  end if;
  if not coalesce(private.is_admin(), false) and (
    select count(*) from public.shuttlekaos_location_photos p
    where p.added_by = v_uid and p.created_at > now() - interval '1 day'
  ) >= max_per_day then
    raise exception 'Too many photos today' using errcode = 'PT429';
  end if;

  insert into public.shuttlekaos_location_photos (location_id, path, added_by)
  values (p_location, p_path, v_uid)
  returning id into v_id;
  return v_id;
end;
$$;

create function public.remove_shuttlekaos_location_photo(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_path text;
begin
  if v_uid is null then
    raise exception 'Log in to remove a photo' using errcode = '42501';
  end if;
  delete from public.shuttlekaos_location_photos p
  where p.id = p_id and (p.added_by = v_uid or coalesce(private.is_admin(), false))
  returning p.path into v_path;
  if not found then
    raise exception 'No such photo' using errcode = 'P0002';
  end if;
  return v_path;
end;
$$;

create function public.set_shuttlekaos_location_indoor(p_location uuid, p_indoor boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce(private.is_admin(), false) then
    raise exception 'Only admins can change places' using errcode = '42501';
  end if;
  if p_indoor is null then
    raise exception 'Invalid value' using errcode = '22023';
  end if;
  update public.shuttlekaos_locations set is_indoor = p_indoor where id = p_location;
  if not found then
    raise exception 'No such place' using errcode = 'P0002';
  end if;
end;
$$;

drop function public.shuttlekaos_add_location(uuid, text, text, double precision, double precision, text, text, text);

create function public.shuttlekaos_add_location(
  p_owner uuid,
  p_name text,
  p_address text,
  p_lat double precision,
  p_lng double precision,
  p_region text,
  p_country text,
  p_osm_id text,
  p_indoor boolean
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
    name, address, lat, lng, region, country_code, osm_id, is_indoor, created_by, status, reviewed_by, reviewed_at
  )
  values (
    trim(p_name), nullif(trim(p_address), ''), p_lat, p_lng, nullif(trim(p_region), ''), upper(p_country), p_osm_id,
    coalesce(p_indoor, true), p_owner,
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

create or replace function public.report_shuttlekaos_location(p_location uuid, p_reason text, p_note text)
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
  if p_reason is null or p_reason not in ('unsafe', 'closed', 'wrong_place', 'duplicate', 'photo')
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

create or replace function public.board_shuttlekaos_locations()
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
      'isIndoor', l.is_indoor,
      'photos', private.shuttlekaos_location_photos(l.id),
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

revoke all on function private.shuttlekaos_location_photos(uuid) from public, anon, authenticated;
revoke all on function public.add_shuttlekaos_location_photo(uuid, text) from public, anon;
revoke all on function public.remove_shuttlekaos_location_photo(uuid) from public, anon;
revoke all on function public.set_shuttlekaos_location_indoor(uuid, boolean) from public, anon;
revoke all on function
  public.shuttlekaos_add_location(uuid, text, text, double precision, double precision, text, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.add_shuttlekaos_location_photo(uuid, text) to authenticated;
grant execute on function public.remove_shuttlekaos_location_photo(uuid) to authenticated;
grant execute on function public.set_shuttlekaos_location_indoor(uuid, boolean) to authenticated;
grant execute on function
  public.shuttlekaos_add_location(uuid, text, text, double precision, double precision, text, text, text, boolean)
  to service_role;
