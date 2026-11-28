-- Ustabaşı rolü (4), ekipler ve haftalık vardiya döngüsü, resmi tatiller, mesai planı / onayı / giriş-çıkış.
-- Onay zinciri (malzeme, izin, mesai): postabaşı -> ustabaşı -> yönetici.
-- Not: yeni enum değerleri aynı betikte yalnızca plpgsql gövdelerinde ve metin karşılaştırmasında kullanılır.

-- ============ 1) USTABAŞI ROLÜ ============
alter table personnel drop constraint if exists personnel_role_check;
alter table personnel add constraint personnel_role_check check (role in (1,2,3,4));
alter table material_visibility drop constraint if exists material_visibility_role_check;
alter table material_visibility add constraint material_visibility_role_check check (role in (1,2,3,4));

alter type request_status add value if not exists 'ustabasi_bekliyor' after 'postabasi_bekliyor';

alter table material_requests add column if not exists ustabasi_id int references personnel(id);
alter table material_requests add column if not exists ustabasi_at timestamptz;
alter table leave_requests add column if not exists ustabasi_id int references personnel(id);
alter table leave_requests add column if not exists ustabasi_at timestamptz;

-- İlk durum: personel -> postabaşı; postabaşı -> ustabaşı; ustabaşı ve yönetici -> yönetici
create or replace function request_initial_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare r smallint;
begin
  select role into r from personnel where id = new.requester_id;
  if r = 2 then
    new.status := 'ustabasi_bekliyor';
    new.foreman_id := new.requester_id;
    new.foreman_at := now();
  elsif r in (1,4) then
    new.status := 'yonetici_bekliyor';
    new.foreman_id := new.requester_id;
    new.foreman_at := now();
    if r = 4 then new.ustabasi_id := new.requester_id; new.ustabasi_at := now(); end if;
  else
    new.status := 'postabasi_bekliyor';
  end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['material_requests','leave_requests'] loop
    execute format('drop policy if exists %1$s_insert on %1$I', t);
    execute format($f$create policy %1$s_insert on %1$I for insert to authenticated
      with check (requester_id = (me()).id
                  and status::text in ('postabasi_bekliyor','ustabasi_bekliyor','yonetici_bekliyor'))$f$, t);
    -- Okuma: yönetici ve ustabaşı hepsini, postabaşı ekibininkileri, herkes kendininkini görür
    execute format('drop policy if exists %1$s_read on %1$I', t);
    execute format($f$create policy %1$s_read on %1$I for select to authenticated using (
      my_role() in (1,4) or requester_id = (me()).id or
      (my_role() = 2 and exists (select 1 from personnel p where p.id = requester_id
                                  and (p.supervisor_id = (me()).id or p.supervisor_id is null))))$f$, t);
  end loop;
end $$;

-- Onay: postabaşı -> ustabaşı -> yönetici. Yönetici hangi aşamada onaylarsa onaylasın talep sonuçlanır.
create or replace function decide_request(p_kind text, p_id bigint, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare who personnel := me(); cur text; req int; sup int; tbl text; nxt text;
begin
  tbl := case p_kind when 'malzeme' then 'material_requests' when 'izin' then 'leave_requests' end;
  if tbl is null then raise exception 'Geçersiz talep türü'; end if;
  execute format('select status::text, requester_id from %I where id = $1', tbl) into cur, req using p_id;
  select supervisor_id into sup from personnel where id = req;

  if who.role = 1 and cur in ('postabasi_bekliyor','ustabasi_bekliyor','yonetici_bekliyor') then
    execute format('update %I set status = $1::request_status, admin_id = $2, admin_at = now(), reject_reason = $3 where id = $4', tbl)
      using case when p_approve then 'onaylandi' else 'reddedildi' end, who.id, p_reason, p_id;
  elsif cur = 'postabasi_bekliyor' and (who.role = 4 or (who.role = 2 and (sup is null or sup = who.id))) then
    nxt := case when not p_approve then 'reddedildi' when who.role = 4 then 'yonetici_bekliyor' else 'ustabasi_bekliyor' end;
    execute format('update %I set status = $1::request_status, foreman_id = $2, foreman_at = now(), reject_reason = $3,
                    ustabasi_id = case when $5 = 4 then $2 else ustabasi_id end,
                    ustabasi_at = case when $5 = 4 then now() else ustabasi_at end where id = $4', tbl)
      using nxt, who.id, p_reason, p_id, who.role;
  elsif cur = 'ustabasi_bekliyor' and who.role = 4 then
    execute format('update %I set status = $1::request_status, ustabasi_id = $2, ustabasi_at = now(), reject_reason = $3 where id = $4', tbl)
      using case when p_approve then 'yonetici_bekliyor' else 'reddedildi' end, who.id, p_reason, p_id;
  else
    raise exception 'Bu talebi onaylama yetkiniz yok';
  end if;
end $$;

-- İptal: talep sahibi, kendisinden sonraki ilk onaylayıcı karar vermeden önce
create or replace function cancel_request(p_kind text, p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare t text := case p_kind when 'malzeme' then 'material_requests' else 'leave_requests' end; n int;
begin
  execute format($f$update %I set status = 'iptal'
    where id = $1 and requester_id = $2
      and (status::text = 'postabasi_bekliyor'
           or (status::text = 'ustabasi_bekliyor' and foreman_id = requester_id)
           or (status::text = 'yonetici_bekliyor' and foreman_id = requester_id
               and (ustabasi_id is null or ustabasi_id = requester_id)))$f$, t)
    using p_id, (me()).id;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Bu talep artık iptal edilemez'; end if;
end $$;

-- Proje, adım ve iş kayıtlarını ustabaşı da görür; adım başlatıp bitirebilir (proje açıp kapatamaz)
drop policy if exists projects_read on projects;
create policy projects_read on projects for select to authenticated
  using (my_role() in (1,2,4) or (my_role() = 3 and exists
        (select 1 from project_steps s where s.project_id = projects.id and s.status = 'aktif')));
drop policy if exists steps_read on project_steps;
create policy steps_read on project_steps for select to authenticated
  using (my_role() in (1,2,4) or (my_role() = 3 and status = 'aktif'));
drop policy if exists logs_read on work_logs;
create policy logs_read on work_logs for select to authenticated
  using (my_role() in (1,2,4) or personnel_id = (me()).id);

create or replace function set_step_status(p_step int, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare who personnel := me(); s project_steps; prev text;
begin
  if who.role not in (1,2,4) then raise exception 'Yetkiniz yok'; end if;
  select * into s from project_steps where id = p_step;
  if s.id is null then raise exception 'Adım bulunamadı'; end if;
  if p_status = 'aktif' then
    select name into prev from project_steps
     where project_id = s.project_id and product_id = s.product_id and seq < s.seq and status <> 'bitti'
     order by seq limit 1;
    if prev is not null then raise exception 'Önce "%" adımı bitmeli', prev; end if;
    update project_steps set status='aktif', started_at=coalesce(started_at, now()), started_by=who.id where id=p_step;
  elsif p_status = 'bitti' then
    update project_steps set status='bitti', finished_at=now(), finished_by=who.id where id=p_step;
    update work_logs set finished_at=now() where project_step_id=p_step and finished_at is null;
  else
    raise exception 'Geçersiz durum';
  end if;
end $$;

create or replace function leave_balances(p_ids int[])
returns table(personnel_id int, entitled numeric, used int, pending int)
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(my_role(), 0) not in (1,2,4) then raise exception 'Yetkiniz yok'; end if;
  return query
  select p.id, p.annual_leave_days,
         coalesce(sum(leave_days(l.start_at, l.end_at)) filter (where l.status::text = 'onaylandi'), 0)::int,
         coalesce(sum(leave_days(l.start_at, l.end_at)) filter (where l.status::text in ('postabasi_bekliyor','ustabasi_bekliyor','yonetici_bekliyor')), 0)::int
  from personnel p
  left join leave_requests l on l.requester_id = p.id and l.leave_type = 'Yıllık izin'
       and extract(year from l.start_at at time zone 'Europe/Istanbul') = extract(year from now() at time zone 'Europe/Istanbul')
  where p.id = any(p_ids)
  group by p.id;
end $$;

-- Ustabaşı da yönetici gibi tüm malzemeleri görür
create or replace function my_materials()
returns table (id int, name text, unit text, category_id int, category text)
language sql stable security definer set search_path = public as $$
  select m.id, m.name, m.unit, c.id, coalesce(c.name, 'Diğer')
    from materials m
    left join material_categories c on c.id = m.category_id
    cross join lateral (select * from personnel p where p.auth_user_id = auth.uid() and p.is_active) who
   where m.is_active
     and (who.role in (1,4) or exists (
           select 1 from material_visibility v
            where v.material_id = m.id
              and (v.role is null or v.role = who.role)
              and (v.department is null or lower(v.department) = lower(coalesce(who.department, '')))
              and (v.title is null or lower(v.title) = lower(coalesce(who.title, '')))))
   order by c.sort_order nulls last, c.name, m.sort_order, m.name
$$;

-- ============ 2) EKİPLER VE VARDİYA DÖNGÜSÜ ============
-- Vardiyalar: 1 = gece 00-08, 2 = gündüz 08-16, 3 = akşam 16-24.
-- Gündüz ekibi hep 2. vardiyada (fixed_shift). Diğer ekipler her hafta 2 -> 1 -> 3 -> 2 döner;
-- base_shift, ekibin döngü başlangıç haftasındaki (app_settings.rotation_anchor, Pazartesi) vardiyasıdır.
create table if not exists teams (
  id          serial primary key,
  name        text not null unique,
  fixed_shift smallint check (fixed_shift in (1,2,3)),
  base_shift  smallint check (base_shift in (1,2,3)),
  sort_order  int not null default 0,
  is_active   boolean not null default true
);
create table if not exists app_settings (key text primary key, value text not null);
alter table personnel add column if not exists team_id int references teams(id);

insert into app_settings (key, value)
values ('rotation_anchor', to_char(date_trunc('week', now() at time zone 'Europe/Istanbul'), 'YYYY-MM-DD'))
on conflict (key) do nothing;

insert into teams (name, fixed_shift, base_shift, sort_order) values
  ('Gündüz ekibi', 2, null, 0), ('A ekibi', null, 2, 1), ('B ekibi', null, 1, 2), ('C ekibi', null, 3, 3)
on conflict (name) do nothing;

-- Ekibin verilen tarihteki vardiyası
create or replace function team_shift(p_team int, p_day date) returns smallint
language sql stable security definer set search_path = public as $$
  select case
    when t.fixed_shift is not null then t.fixed_shift
    when t.base_shift is null then null
    else (array[2,1,3])[1 + (((array_position(array[2,1,3], t.base_shift::int) - 1)
          + floor((date_trunc('week', p_day::timestamp)::date - (select value::date from app_settings where key = 'rotation_anchor')) / 7.0)::int) % 3 + 3) % 3]::smallint
  end
  from teams t where t.id = p_team
$$;
grant execute on function team_shift(int, date) to authenticated;

alter table teams enable row level security;
alter table app_settings enable row level security;
drop policy if exists teams_read on teams;
create policy teams_read on teams for select to authenticated using (my_role() is not null);
drop policy if exists teams_admin on teams;
create policy teams_admin on teams for all to authenticated using (my_role() = 1) with check (my_role() = 1);
drop policy if exists settings_read on app_settings;
create policy settings_read on app_settings for select to authenticated using (my_role() is not null);
drop policy if exists settings_admin on app_settings;
create policy settings_admin on app_settings for all to authenticated using (my_role() = 1) with check (my_role() = 1);

-- ============ 3) RESMİ TATİLLER ============
create table if not exists holidays (
  day  date primary key,
  name text not null
);
alter table holidays enable row level security;
drop policy if exists holidays_read on holidays;
create policy holidays_read on holidays for select to authenticated using (my_role() is not null);
drop policy if exists holidays_admin on holidays;
create policy holidays_admin on holidays for all to authenticated using (my_role() = 1) with check (my_role() = 1);

-- ============ 4) MESAİ ============
-- Akış: postabaşı planlar -> davet edilen personel kabul/ret -> ustabaşı -> yönetici onayı
--       -> personel mesaiye giriş/çıkış yapar -> postabaşı gerçekleşen süreleri onaylayıp kapatır.
do $$ begin
  create type overtime_status as enum
    ('personel_bekliyor','ustabasi_bekliyor','yonetici_bekliyor','onaylandi','reddedildi','iptal','kapandi');
exception when duplicate_object then null; end $$;

create table if not exists overtime_plans (
  id            bigserial primary key,
  foreman_id    int not null references personnel(id),
  start_at      timestamptz not null,
  end_at        timestamptz not null,
  reason        text not null,
  project_id    int references projects(id),
  product_id    int references products(id),
  work_type     text check (work_type in ('Hazırlık','Boya','Rötuş')),
  status        overtime_status not null default 'personel_bekliyor',
  ustabasi_id   int references personnel(id),
  ustabasi_at   timestamptz,
  admin_id      int references personnel(id),
  admin_at      timestamptz,
  reject_reason text,
  closed_at     timestamptz,
  created_at    timestamptz not null default now(),
  check (end_at > start_at)
);

alter table overtime_plans add column if not exists product_id int references products(id);
alter table overtime_plans add column if not exists work_type text check (work_type in ('Hazırlık','Boya','Rötuş'));

create table if not exists overtime_members (
  plan_id      bigint not null references overtime_plans(id) on delete cascade,
  personnel_id int not null references personnel(id),
  response     text not null default 'bekliyor' check (response in ('bekliyor','kabul','ret')),
  responded_at timestamptz,
  check_in     timestamptz,           -- personelin mesai girişi
  check_out    timestamptz,           -- personelin mesai çıkışı
  final_start  timestamptz,           -- postabaşının onayladığı başlangıç (kapanışta)
  final_end    timestamptz,           -- postabaşının onayladığı bitiş; ikisi de boşsa mesaiye gelmedi
  primary key (plan_id, personnel_id)
);

-- Mesai türü: resmi tatil > Pazar > Cumartesi > hafta içi (başlangıç gününe göre, Türkiye saati)
create or replace function overtime_kind(p_at timestamptz) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from holidays h where h.day = (p_at at time zone 'Europe/Istanbul')::date) then 'Resmi tatil'
    when extract(isodow from p_at at time zone 'Europe/Istanbul') = 7 then 'Pazar'
    when extract(isodow from p_at at time zone 'Europe/Istanbul') = 6 then 'Cumartesi'
    else 'Hafta içi'
  end
$$;
grant execute on function overtime_kind(timestamptz) to authenticated;

alter table overtime_plans enable row level security;
alter table overtime_members enable row level security;
-- Okuma: yönetici ve ustabaşı hepsini; postabaşı kendi planlarını; personel davet edildiği planları görür.
-- Yazma yalnızca aşağıdaki fonksiyonlarla.
create or replace function can_see_overtime(p_plan bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select my_role() in (1,4)
      or exists (select 1 from overtime_plans p where p.id = p_plan and p.foreman_id = (me()).id)
      or exists (select 1 from overtime_members m where m.plan_id = p_plan and m.personnel_id = (me()).id)
$$;
drop policy if exists overtime_plans_read on overtime_plans;
create policy overtime_plans_read on overtime_plans for select to authenticated using (can_see_overtime(id));
drop policy if exists overtime_members_read on overtime_members;
create policy overtime_members_read on overtime_members for select to authenticated using (can_see_overtime(plan_id));

-- Postabaşı (ustabaşı, yönetici) mesai planı oluşturur
drop function if exists create_overtime(timestamptz, timestamptz, text, int, int[]);
-- Proje, ürün ve iş türü (Hazırlık / Boya / Rötuş) isteğe bağlı; raporlarda veri olarak kullanılır
create or replace function create_overtime(p_start timestamptz, p_end timestamptz, p_reason text,
                                           p_project int, p_people int[],
                                           p_product int default null, p_work_type text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare who personnel := me(); new_id bigint;
begin
  if who.role not in (1,2,4) then raise exception 'Yetkiniz yok'; end if;
  if p_end <= p_start then raise exception 'Bitiş saati başlangıçtan sonra olmalı'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Gerekçe yazın'; end if;
  if coalesce(array_length(p_people, 1), 0) = 0 then raise exception 'En az bir personel seçin'; end if;
  insert into overtime_plans (foreman_id, start_at, end_at, reason, project_id, product_id, work_type)
  values (who.id, p_start, p_end, trim(p_reason), p_project, p_product, nullif(p_work_type, ''))
  returning id into new_id;
  insert into overtime_members (plan_id, personnel_id)
  select new_id, x from unnest(p_people) x join personnel p on p.id = x and p.is_active
  on conflict do nothing;
  return new_id;
end $$;

-- Herkes yanıt verince plan ustabaşına geçer (kabul eden yoksa reddedilir)
create or replace function overtime_advance(p_plan bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from overtime_members where plan_id = p_plan and response = 'bekliyor') then return; end if;
  if exists (select 1 from overtime_members where plan_id = p_plan and response = 'kabul') then
    update overtime_plans set status = 'ustabasi_bekliyor' where id = p_plan and status = 'personel_bekliyor';
  else
    update overtime_plans set status = 'reddedildi', reject_reason = 'Davet edilen personel kabul etmedi'
     where id = p_plan and status = 'personel_bekliyor';
  end if;
end $$;

-- Personel daveti kabul / ret eder
create or replace function respond_overtime(p_plan bigint, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update overtime_members m set response = case when p_accept then 'kabul' else 'ret' end, responded_at = now()
   where m.plan_id = p_plan and m.personnel_id = (me()).id
     and m.response = 'bekliyor'
     and exists (select 1 from overtime_plans p where p.id = p_plan
                   and p.status in ('personel_bekliyor','ustabasi_bekliyor','yonetici_bekliyor','onaylandi')
                   and p.end_at > now());
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Bu davete artık yanıt verilemez'; end if;
  perform overtime_advance(p_plan);
end $$;

-- Postabaşı yanıt vermeyenleri beklemeden planı ustabaşına gönderir (yanıt vermeyenler mesaiye dahil edilmez)
create or replace function forward_overtime(p_plan bigint) returns void
language plpgsql security definer set search_path = public as $$
declare who personnel := me();
begin
  if not exists (select 1 from overtime_plans where id = p_plan and status = 'personel_bekliyor'
                   and (foreman_id = who.id or who.role in (1,4))) then
    raise exception 'Bu plan gönderilemez';
  end if;
  update overtime_members set response = 'ret', responded_at = now() where plan_id = p_plan and response = 'bekliyor';
  perform overtime_advance(p_plan);
end $$;

-- Planlayan (veya ustabaşı / yönetici) mesai kapanmadan personel ekler; eklenen kişinin kabulü beklenir
create or replace function add_overtime_member(p_plan bigint, p_personnel int) returns void
language plpgsql security definer set search_path = public as $$
declare who personnel := me();
begin
  if not exists (select 1 from overtime_plans where id = p_plan
                   and status in ('personel_bekliyor','ustabasi_bekliyor','yonetici_bekliyor','onaylandi')
                   and end_at > now() and (foreman_id = who.id or who.role in (1,4))) then
    raise exception 'Bu mesaiye personel eklenemez';
  end if;
  if not exists (select 1 from personnel where id = p_personnel and is_active) then raise exception 'Personel bulunamadı'; end if;
  insert into overtime_members (plan_id, personnel_id) values (p_plan, p_personnel)
  on conflict (plan_id, personnel_id) do update set response = 'bekliyor', responded_at = null
   where overtime_members.response = 'ret';
end $$;

-- Planlayan, mesaiye giriş yapmamış bir kişiyi plandan çıkarır
create or replace function remove_overtime_member(p_plan bigint, p_personnel int) returns void
language plpgsql security definer set search_path = public as $$
declare who personnel := me(); n int;
begin
  if not exists (select 1 from overtime_plans where id = p_plan
                   and status in ('personel_bekliyor','ustabasi_bekliyor','yonetici_bekliyor','onaylandi')
                   and (foreman_id = who.id or who.role in (1,4))) then
    raise exception 'Bu mesaiden personel çıkarılamaz';
  end if;
  delete from overtime_members where plan_id = p_plan and personnel_id = p_personnel and check_in is null;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Mesaiye giriş yapmış personel çıkarılamaz'; end if;
  perform overtime_advance(p_plan);
end $$;

-- Ustabaşı ve yönetici onayı. Yönetici hangi aşamada onaylarsa onaylasın plan onaylanır.
create or replace function decide_overtime(p_plan bigint, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare who personnel := me(); cur text;
begin
  select status::text into cur from overtime_plans where id = p_plan;
  if not p_approve and coalesce(trim(p_reason), '') = '' then raise exception 'Red sebebini yazın'; end if;
  if who.role = 1 and cur in ('ustabasi_bekliyor','yonetici_bekliyor') then
    update overtime_plans set status = case when p_approve then 'onaylandi' else 'reddedildi' end::overtime_status,
           admin_id = who.id, admin_at = now(), reject_reason = p_reason where id = p_plan;
  elsif who.role = 4 and cur = 'ustabasi_bekliyor' then
    update overtime_plans set status = case when p_approve then 'yonetici_bekliyor' else 'reddedildi' end::overtime_status,
           ustabasi_id = who.id, ustabasi_at = now(), reject_reason = p_reason where id = p_plan;
  else
    raise exception 'Bu mesaiyi onaylama yetkiniz yok';
  end if;
end $$;

-- Planlayan, mesai onaylanmadan iptal edebilir
create or replace function cancel_overtime(p_plan bigint) returns void
language plpgsql security definer set search_path = public as $$
declare who personnel := me(); n int;
begin
  update overtime_plans set status = 'iptal'
   where id = p_plan and status in ('personel_bekliyor','ustabasi_bekliyor','yonetici_bekliyor','onaylandi')
     and (foreman_id = who.id or who.role = 1)
     and not exists (select 1 from overtime_members m where m.plan_id = p_plan and m.check_in is not null);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Bu mesai iptal edilemez'; end if;
end $$;

-- Personel mesaiye giriş / çıkış (onaylı mesai, başlangıçtan 1 saat önce ile bitişten 4 saat sonrası arası)
create or replace function overtime_check(p_plan bigint) returns text
language plpgsql security definer set search_path = public as $$
declare who personnel := me(); p overtime_plans; m overtime_members;
begin
  select * into p from overtime_plans where id = p_plan;
  select * into m from overtime_members where plan_id = p_plan and personnel_id = who.id;
  if p.id is null or m.plan_id is null or m.response <> 'kabul' then raise exception 'Bu mesaide değilsiniz'; end if;
  if p.status <> 'onaylandi' then raise exception 'Mesai onaylanmadı'; end if;
  if now() < p.start_at - interval '1 hour' then raise exception 'Mesai henüz başlamadı'; end if;
  if m.check_in is null then
    if now() > p.end_at then raise exception 'Mesai süresi geçti'; end if;
    update overtime_members set check_in = now() where plan_id = p_plan and personnel_id = who.id;
    return 'giris';
  elsif m.check_out is null then
    update overtime_members set check_out = now() where plan_id = p_plan and personnel_id = who.id;
    return 'cikis';
  end if;
  raise exception 'Mesai çıkışı zaten yapıldı';
end $$;

-- Postabaşı mesai bitince gerçekleşen süreleri onaylar ve planı kapatır.
-- p_rows: [{"personnel_id": 3, "start": "...", "end": "..."}]; start/end boş ise kişi mesaiye gelmedi.
create or replace function close_overtime(p_plan bigint, p_rows jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare who personnel := me(); r jsonb;
begin
  if not exists (select 1 from overtime_plans where id = p_plan and status = 'onaylandi'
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

grant execute on function create_overtime(timestamptz, timestamptz, text, int, int[], int, text) to authenticated;
grant execute on function respond_overtime(bigint, boolean) to authenticated;
grant execute on function forward_overtime(bigint) to authenticated;
grant execute on function decide_overtime(bigint, boolean, text) to authenticated;
grant execute on function cancel_overtime(bigint) to authenticated;
grant execute on function add_overtime_member(bigint, int) to authenticated;
grant execute on function remove_overtime_member(bigint, int) to authenticated;
grant execute on function overtime_check(bigint) to authenticated;
grant execute on function close_overtime(bigint, jsonb) to authenticated;
revoke execute on function overtime_advance(bigint) from public, anon, authenticated;

-- Rapor görünümü (Power BI / Excel): kapanan mesailerde kişi bazında onaylı süre ve tür
drop view if exists v_overtime;
create view v_overtime with (security_invoker = true) as
select p.id as plan_id, p.start_at, p.end_at, p.reason, pr.code as project_code, pd.name as product, p.work_type,
       f.full_name as foreman, m.personnel_id, ps.full_name, ps.department,
       overtime_kind(coalesce(m.final_start, p.start_at)) as kind,
       m.final_start, m.final_end,
       round(extract(epoch from (m.final_end - m.final_start)) / 60) as minutes
  from overtime_plans p
  join overtime_members m on m.plan_id = p.id and m.response = 'kabul'
  join personnel ps on ps.id = m.personnel_id
  join personnel f on f.id = p.foreman_id
  left join projects pr on pr.id = p.project_id
  left join products pd on pd.id = p.product_id
 where p.status = 'kapandi' and m.final_start is not null and m.final_end is not null;
