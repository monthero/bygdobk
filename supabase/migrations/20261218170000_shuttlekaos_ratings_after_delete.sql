begin;

create or replace function private.shuttlekaos_ratings_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year int;
begin
  for v_year in
    select distinct y from (
      select private.shuttlekaos_year(old) as y
      where old.is_public and (
        old.status = 'finished'
        or (tg_op = 'DELETE' and old.status = 'running' and not private.shuttlekaos_is_active(old))
      )
      union all
      select private.shuttlekaos_year(new) where tg_op = 'UPDATE' and new.status = 'finished' and new.is_public
    ) years
  loop
    begin
      perform private.shuttlekaos_rebuild_ratings(v_year);
    exception when others then
      raise warning 'ShuttleKaos ratings for % not rebuilt: %', v_year, sqlerrm;
    end;
  end loop;
  return null;
end;
$$;

drop trigger shuttlekaos_sessions_ratings_deleted on public.shuttlekaos_sessions;

create trigger shuttlekaos_sessions_ratings_deleted
after delete on public.shuttlekaos_sessions
for each row
when (old.is_public and old.status in ('finished', 'running'))
execute function private.shuttlekaos_ratings_changed();

-- The first week of January also rebuilds last year, for sessions abandoned over New Year.
select cron.schedule(
  'shuttlekaos-rebuild-ratings',
  '50 3 * * *',
  $$select private.shuttlekaos_rebuild_ratings(y.year)
    from (
      select extract(year from now() at time zone 'Europe/Oslo')::int as year
      union
      select extract(year from (now() - interval '7 days') at time zone 'Europe/Oslo')::int
    ) y$$
);

commit;
