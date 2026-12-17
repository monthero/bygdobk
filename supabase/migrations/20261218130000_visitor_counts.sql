create table public.visit_keys (
  day date primary key,
  key uuid not null default gen_random_uuid()
);

create table public.visit_codes (
  day date not null,
  code bytea not null,
  primary key (day, code)
);

create table public.daily_visitors (
  day date primary key,
  visitors integer not null default 1 check (visitors > 0)
);

alter table public.visit_keys enable row level security;
alter table public.visit_codes enable row level security;
alter table public.daily_visitors enable row level security;

revoke all on table public.visit_keys from public, anon, authenticated;
revoke all on table public.visit_codes from public, anon, authenticated;
revoke all on table public.daily_visitors from public, anon, authenticated;

drop function public.record_page_view(text, text, public.visit_device, text);
drop function public.board_visits(date, date);

alter table public.page_views drop constraint page_views_pkey;

with merged as (
  delete from public.page_views returning day, path, language, device, views
)
insert into public.page_views (day, path, language, device, views)
select day, path, language, device, sum(views)::int
from merged
group by day, path, language, device;

alter table public.page_views drop column referrer_host;
alter table public.page_views add primary key (day, path, language, device);

create function public.record_page_view(p_path text, p_language text, p_device public.visit_device)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Europe/Oslo')::date;
  v_headers json := nullif(current_setting('request.headers', true), '')::json;
  v_ip text := coalesce(
    nullif(trim(v_headers ->> 'cf-connecting-ip'), ''),
    nullif(trim(split_part(v_headers ->> 'x-forwarded-for', ',', 1)), '')
  );
  v_key uuid;
begin
  if p_path is null or char_length(p_path) > 200 or p_path !~ '^/[A-Za-z0-9._~%/-]*$'
    or p_language is null or p_language not in ('nb', 'en', 'sv', 'da', 'fi', 'is', 'zh')
    or p_device is null then
    raise exception 'Invalid page view' using errcode = '22023';
  end if;

  if v_ip is not null then
    insert into public.visit_keys (day) values (v_day) on conflict (day) do nothing;
    select k.key into v_key from public.visit_keys k where k.day = v_day;
    insert into public.visit_codes (day, code)
    values (v_day, sha256(convert_to(v_key::text || v_ip || coalesce(v_headers ->> 'user-agent', ''), 'UTF8')))
    on conflict (day, code) do nothing;
    if found then
      insert into public.daily_visitors (day) values (v_day)
      on conflict (day) do update set visitors = public.daily_visitors.visitors + 1;
    end if;
  end if;

  update public.page_views
  set views = views + 1
  where day = v_day and path = p_path and language = p_language and device = p_device;
  if found then
    return;
  end if;
  -- Made-up paths can only add this many new rows a day.
  if (select count(*) from public.page_views where day = v_day) >= 5000 then
    return;
  end if;
  insert into public.page_views (day, path, language, device)
  values (v_day, p_path, p_language, p_device)
  on conflict (day, path, language, device) do update set views = public.page_views.views + 1;
end;
$$;

create function private.clear_visit_codes()
returns void
language sql
set search_path = ''
as $$
  delete from public.visit_codes where day < (now() at time zone 'Europe/Oslo')::date;
  delete from public.visit_keys where day < (now() at time zone 'Europe/Oslo')::date;
$$;

select cron.schedule('clear-visit-codes', '5 * * * *', $$select private.clear_visit_codes()$$);

create function public.board_visits(p_from date, p_to date)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_before_from date := p_from - (p_to - p_from + 1);
  v_before_to date := p_from - 1;
begin
  if not private.is_admin() then
    raise exception 'Only admins can see visitor numbers' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then
    raise exception 'Invalid period' using errcode = '22023';
  end if;
  return (
    with v as (
      select * from public.page_views where day between p_from and p_to
    ),
    by_day as (
      select day, sum(views)::int as views from v group by day
    ),
    by_path as (
      select path, sum(views)::int as views from v group by path order by views desc, path limit 15
    ),
    counted_days as (
      select d::date as day
      from generate_series(
        greatest(p_from, (select min(day) from public.page_views)),
        least(p_to, (now() at time zone 'Europe/Oslo')::date),
        interval '1 day'
      ) d
    ),
    by_weekday as (
      select
        extract(isodow from c.day)::int as weekday,
        count(*)::int as days,
        coalesce(sum(b.views), 0)::int as views
      from counted_days c
      left join by_day b on b.day = c.day
      group by 1
    ),
    by_device as (
      select device, sum(views)::int as views from v group by device
    ),
    by_language as (
      select language, sum(views)::int as views from v group by language
    )
    select json_build_object(
      'views', (select coalesce(sum(views), 0)::int from v),
      'viewsBefore', (
        select coalesce(sum(views), 0)::int from public.page_views where day between v_before_from and v_before_to
      ),
      'visitors', (
        select coalesce(sum(visitors), 0)::int from public.daily_visitors where day between p_from and p_to
      ),
      'visitorsBefore', (
        select coalesce(sum(visitors), 0)::int from public.daily_visitors where day between v_before_from and v_before_to
      ),
      'days', (select coalesce(json_agg(json_build_object('day', day, 'views', views) order by day), '[]') from by_day),
      'pages', (select coalesce(json_agg(json_build_object('path', path, 'views', views) order by views desc, path), '[]') from by_path),
      'weekdays', (select coalesce(json_agg(json_build_object('weekday', weekday, 'days', days, 'views', views) order by weekday), '[]') from by_weekday),
      'devices', (select coalesce(json_agg(json_build_object('device', device, 'views', views) order by views desc), '[]') from by_device),
      'languages', (select coalesce(json_agg(json_build_object('language', language, 'views', views) order by views desc), '[]') from by_language)
    )
  );
end;
$$;

revoke all on function public.record_page_view(text, text, public.visit_device) from public;
revoke all on function public.board_visits(date, date) from public, anon;
revoke all on function private.clear_visit_codes() from public, anon, authenticated;
grant execute on function public.record_page_view(text, text, public.visit_device) to anon, authenticated;
grant execute on function public.board_visits(date, date) to authenticated;
