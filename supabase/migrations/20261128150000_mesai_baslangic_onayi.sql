-- Mesai iki aşamalı onay: personel giriş/çıkış yapmaz.
-- 1) Mesai başlarken postabaşı gelenlerin başlangıç saatini onaylar (start_overtime).
-- 2) Mesai bitince çıkış saatlerini onaylayıp kapatır (close_overtime).
alter table overtime_plans add column if not exists started_at timestamptz;

-- Başlangıç onayı: mesai başlamadan 1 saat önceden itibaren. p_rows: [{"personnel_id": 3, "start": "..."}]; start boşsa gelmedi.
create or replace function start_overtime(p_plan bigint, p_rows jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare who personnel := me(); r jsonb;
begin
  if not exists (select 1 from overtime_plans where id = p_plan and status = 'onaylandi' and started_at is null
                   and now() >= start_at - interval '1 hour'
                   and (foreman_id = who.id or who.role in (1,4))) then
    raise exception 'Bu mesai başlatılamaz';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    update overtime_members set final_start = (r->>'start')::timestamptz, final_end = null
     where plan_id = p_plan and personnel_id = (r->>'personnel_id')::int and response = 'kabul';
  end loop;
  update overtime_plans set started_at = now() where id = p_plan;
end $$;

-- Kapanış: başlangıcı onaylanmış mesaide çıkış saatleri. p_rows: [{"personnel_id": 3, "start": "...", "end": "..."}]
create or replace function close_overtime(p_plan bigint, p_rows jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare who personnel := me(); r jsonb;
begin
  if not exists (select 1 from overtime_plans where id = p_plan and status = 'onaylandi' and started_at is not null
                   and (foreman_id = who.id or who.role in (1,4))) then
    raise exception 'Bu mesai kapatılamaz';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if (r->>'start') is not null and (r->>'end') is not null and (r->>'end')::timestamptz <= (r->>'start')::timestamptz then
      raise exception 'Çıkış saati girişten sonra olmalı';
    end if;
    update overtime_members set final_start = (r->>'start')::timestamptz, final_end = (r->>'end')::timestamptz
     where plan_id = p_plan and personnel_id = (r->>'personnel_id')::int and response = 'kabul';
  end loop;
  update overtime_plans set status = 'kapandi', closed_at = now() where id = p_plan;
end $$;

-- Başlamış mesai iptal edilemez; başladıktan sonra personel eklenip çıkarılamaz
create or replace function cancel_overtime(p_plan bigint) returns void
language plpgsql security definer set search_path = public as $$
declare who personnel := me(); n int;
begin
  update overtime_plans set status = 'iptal'
   where id = p_plan and status in ('personel_bekliyor','ustabasi_bekliyor','yonetici_bekliyor','onaylandi')
     and started_at is null and (foreman_id = who.id or who.role = 1);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Bu mesai iptal edilemez'; end if;
end $$;

create or replace function add_overtime_member(p_plan bigint, p_personnel int) returns void
language plpgsql security definer set search_path = public as $$
declare who personnel := me();
begin
  if not exists (select 1 from overtime_plans where id = p_plan
                   and status in ('personel_bekliyor','ustabasi_bekliyor','yonetici_bekliyor','onaylandi')
                   and started_at is null and end_at > now() and (foreman_id = who.id or who.role in (1,4))) then
    raise exception 'Bu mesaiye personel eklenemez';
  end if;
  if not exists (select 1 from personnel where id = p_personnel and is_active) then raise exception 'Personel bulunamadı'; end if;
  insert into overtime_members (plan_id, personnel_id) values (p_plan, p_personnel)
  on conflict (plan_id, personnel_id) do update set response = 'bekliyor', responded_at = null
   where overtime_members.response = 'ret';
end $$;

create or replace function remove_overtime_member(p_plan bigint, p_personnel int) returns void
language plpgsql security definer set search_path = public as $$
declare who personnel := me(); n int;
begin
  if not exists (select 1 from overtime_plans where id = p_plan
                   and status in ('personel_bekliyor','ustabasi_bekliyor','yonetici_bekliyor','onaylandi')
                   and started_at is null and (foreman_id = who.id or who.role in (1,4))) then
    raise exception 'Bu mesaiden personel çıkarılamaz';
  end if;
  delete from overtime_members where plan_id = p_plan and personnel_id = p_personnel;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Personel bu mesaide değil'; end if;
  perform overtime_advance(p_plan);
end $$;

-- Personel mesai giriş / çıkışı kaldırıldı
drop function if exists overtime_check(bigint);

grant execute on function start_overtime(bigint, jsonb) to authenticated;
grant execute on function close_overtime(bigint, jsonb) to authenticated;

-- Gerekçe isteğe bağlı (boşsa '' kaydedilir)
create or replace function create_overtime(p_start timestamptz, p_end timestamptz, p_reason text,
                                           p_project int, p_people int[],
                                           p_product int default null, p_work_type text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare who personnel := me(); new_id bigint;
begin
  if who.role not in (1,2,4) then raise exception 'Yetkiniz yok'; end if;
  if p_end <= p_start then raise exception 'Bitiş saati başlangıçtan sonra olmalı'; end if;
  if coalesce(array_length(p_people, 1), 0) = 0 then raise exception 'En az bir personel seçin'; end if;
  insert into overtime_plans (foreman_id, start_at, end_at, reason, project_id, product_id, work_type)
  values (who.id, p_start, p_end, coalesce(trim(p_reason), ''), p_project, p_product, nullif(p_work_type, ''))
  returning id into new_id;
  insert into overtime_members (plan_id, personnel_id)
  select new_id, x from unnest(p_people) x join personnel p on p.id = x and p.is_active
  on conflict do nothing;
  return new_id;
end $$;
