insert into public.shuttlekaos_location_photos (location_id, path, credit, source_url, created_at)
select l.id, p.path, p.credit, s.source_url, now() + p.n * interval '1 second'
from (values
  (1, '00000000-0000-4000-8000-000000000000/81054799-0ebd-49de-bcb3-a0d968f92b2e.webp', 'Skanska Norge, press photo from Kultur- og idrettsbygg Oslo KF'),
  (2, '00000000-0000-4000-8000-000000000000/be228a3b-b1cb-4137-895e-88db40761502.webp', 'Snøhetta, press photo from Kultur- og idrettsbygg Oslo KF')
) as p (n, path, credit)
cross join (values
  ('https://kommunikasjon.ntb.no/pressemelding/apning-av-vahl-flerbrukshall-i-gamlebyen?publisherId=12550484&releaseId=13946362')
) as s (source_url)
join public.shuttlekaos_locations l on l.name = 'Vahl flerbrukshall' and l.created_by is null;
