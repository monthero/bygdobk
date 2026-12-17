begin;

alter table public.shuttlekaos_series add column weekdays int[];

update public.shuttlekaos_series set weekdays = array[extract(isodow from first_on)::int];

alter table public.shuttlekaos_series
  alter column weekdays set not null,
  drop constraint shuttlekaos_series_every_weeks_check,
  add constraint shuttlekaos_series_every_weeks_check check (every_weeks between 1 and 8),
  add constraint shuttlekaos_series_weekdays_check check (
    cardinality(weekdays) between 1 and 7
    and weekdays <@ array[1, 2, 3, 4, 5, 6, 7]
    and extract(isodow from first_on)::int = any(weekdays)
  );

create or replace function private.shuttlekaos_series_info(p_series uuid)
returns json
language sql
stable
set search_path = ''
as $$
  select json_build_object(
    'id', r.id,
    'weekdays', r.weekdays,
    'every', r.every_weeks,
    'endsOn', r.ends_on
  )
  from public.shuttlekaos_series r
  where r.id = p_series and r.ended_at is null;
$$;

create or replace function private.shuttlekaos_fill_series(p_series uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  dates_ahead constant int := 2;
  max_days_checked constant int := 400;
  v_series public.shuttlekaos_series;
  v_open int;
  v_first_week date;
  v_day date;
  v_checked int := 0;
  v_at timestamptz;
  v_now text := private.shuttlekaos_iso(now());
begin
  select * into v_series from public.shuttlekaos_series where id = p_series and ended_at is null for update;
  if not found then
    return;
  end if;

  select count(*) into v_open
  from public.shuttlekaos_sessions s
  where s.series_id = p_series and s.status = 'open' and s.scheduled_at > now();

  v_first_week := date_trunc('week', v_series.first_on)::date;
  v_day := greatest(
    (v_series.planned_until at time zone 'Europe/Oslo')::date,
    (now() at time zone 'Europe/Oslo')::date - 1
  );
  while v_open < dates_ahead loop
    v_day := v_day + 1;
    v_checked := v_checked + 1;
    exit when v_day > v_series.ends_on or v_checked > max_days_checked;
    continue when not extract(isodow from v_day)::int = any(v_series.weekdays)
      or ((date_trunc('week', v_day)::date - v_first_week) / 7) % v_series.every_weeks <> 0;
    v_at := (v_day + v_series.local_time) at time zone 'Europe/Oslo';
    continue when v_at <= now();
    perform public.shuttlekaos_write(
      v_series.owner_id,
      v_series.template || jsonb_build_object(
        'id', gen_random_uuid(),
        'createdAt', v_now,
        'updatedAt', v_now,
        'scheduledAt', private.shuttlekaos_iso(v_at),
        'seriesId', p_series
      ),
      null,
      '{}',
      '[]'
    );
    v_series.planned_until := v_at;
    v_open := v_open + 1;
  end loop;

  update public.shuttlekaos_series set planned_until = v_series.planned_until where id = p_series;
end;
$$;

drop function public.shuttlekaos_create_series(uuid, jsonb, int, date);

create function public.shuttlekaos_create_series(
  p_owner uuid,
  p_data jsonb,
  p_every int,
  p_weekdays int[],
  p_ends_on date
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_at timestamptz := (p_data ->> 'scheduledAt')::timestamptz;
  v_local timestamp := v_at at time zone 'Europe/Oslo';
  v_series uuid;
  v_written json;
begin
  if v_at is null or jsonb_typeof(p_data -> 'players') is distinct from 'array' then
    raise exception 'Invalid series' using errcode = '22023';
  end if;

  insert into public.shuttlekaos_series (
    owner_id, template, first_on, local_time, every_weeks, weekdays, ends_on, planned_until
  )
  values (
    p_owner,
    p_data || jsonb_build_object(
      'players', (
        select coalesce(jsonb_agg(pl), '[]'::jsonb)
        from jsonb_array_elements(p_data -> 'players') as pl
        where lower(pl ->> 'profileId') = p_owner::text
      ),
      'pairs', '[]'::jsonb
    ),
    v_local::date,
    v_local::time,
    p_every,
    array(select distinct d from unnest(p_weekdays) as d order by d),
    p_ends_on,
    v_at
  )
  returning id into v_series;

  -- Lets later triggers tell who added the first date's players.
  perform set_config('shuttlekaos.actor', p_owner::text, true);
  v_written := public.shuttlekaos_write(p_owner, p_data || jsonb_build_object('seriesId', v_series), null, '{}', '[]');
  perform private.shuttlekaos_fill_series(v_series);
  return v_written;
end;
$$;

revoke all on function public.shuttlekaos_create_series(uuid, jsonb, int, int[], date) from public, anon, authenticated;
grant execute on function public.shuttlekaos_create_series(uuid, jsonb, int, int[], date) to service_role;

commit;
