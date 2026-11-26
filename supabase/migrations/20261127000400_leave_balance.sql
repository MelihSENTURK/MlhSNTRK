-- Yıllık izin hakkı ve kalan izin bakiyesi
-- personnel.annual_leave_days: yöneticinin girdiği yıllık izin hakkı (gün)
-- Gün sayımı: başlangıç ve bitiş günü dahil, Pazar günleri sayılmaz (Türkiye saati)

alter table personnel add column if not exists annual_leave_days numeric not null default 14;

create or replace function leave_days(p_start timestamptz, p_end timestamptz) returns int
language sql immutable as $$
  select count(*)::int
  from generate_series((p_start at time zone 'Europe/Istanbul')::date,
                       (p_end at time zone 'Europe/Istanbul')::date, interval '1 day') d
  where extract(isodow from d) <> 7
$$;

-- Yönetici ve postabaşı için: verilen personellerin bu yılki yıllık izin durumu
create or replace function leave_balances(p_ids int[])
returns table(personnel_id int, entitled numeric, used int, pending int)
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(my_role(), 0) not in (1,2) then raise exception 'Yetkiniz yok'; end if;
  return query
  select p.id, p.annual_leave_days,
         coalesce(sum(leave_days(l.start_at, l.end_at)) filter (where l.status = 'onaylandi'), 0)::int,
         coalesce(sum(leave_days(l.start_at, l.end_at)) filter (where l.status in ('postabasi_bekliyor','yonetici_bekliyor')), 0)::int
  from personnel p
  left join leave_requests l on l.requester_id = p.id and l.leave_type = 'Yıllık izin'
       and extract(year from l.start_at at time zone 'Europe/Istanbul') = extract(year from now() at time zone 'Europe/Istanbul')
  where p.id = any(p_ids)
  group by p.id;
end $$;

grant execute on function leave_balances(int[]) to authenticated;
grant execute on function leave_days(timestamptz, timestamptz) to authenticated;
