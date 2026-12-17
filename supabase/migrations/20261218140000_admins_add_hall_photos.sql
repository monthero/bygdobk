create or replace function public.add_shuttlekaos_location_photo(p_location uuid, p_path text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_per_hall constant int := 4;
  max_per_day constant int := 12;
  v_uid uuid := auth.uid();
  v_admin boolean := coalesce(private.is_admin(), false);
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
  where l.id = p_location
    and (v_admin or l.status = 'approved' or (l.status = 'pending' and l.created_by = v_uid))
  for update;
  if not found then
    raise exception 'No such place' using errcode = 'P0002';
  end if;
  if (select count(*) from public.shuttlekaos_location_photos p where p.location_id = p_location) >= max_per_hall then
    raise exception 'This hall has enough photos' using errcode = 'SKFUL';
  end if;
  if not v_admin and (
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
