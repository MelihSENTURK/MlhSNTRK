-- Saha Takip uygulaması - Supabase şeması (taslak v1)
-- Roller: 1 = Yönetici, 2 = Postabaşı/Formen, 3 = Personel

-- ============ TEMEL TABLOLAR ============

create table personnel (
  id            serial primary key,              -- takip ID'si (Ahmet = 3, Mehmet = 5 ...)
  email         text not null unique,            -- giriş yapılan mail adresi
  full_name     text not null,
  department    text,                            -- Boya, Kalite, Mekanik, Planlama ...
  title         text,
  role          smallint not null default 3 check (role in (1,2,3)),
  supervisor_id int references personnel(id),    -- talepleri onaylayacak postabaşı
  shift         smallint,                        -- 1/2/3. vardiya
  is_active     boolean not null default true,
  auth_user_id  uuid unique references auth.users(id) on delete set null,
  created_at    timestamptz not null default now()
);

create table customers (
  id   serial primary key,
  name text not null unique
);

create table products (                          -- Kazan, Kapak, Depo, Boru, Aksesuar, Dom, Soğutma, Seyyar, Çelik
  id         serial primary key,
  name       text not null unique,
  sort_order int not null default 0
);

create table step_groups (                       -- 1 = her projede olan adımlar, 3 = Çinko, 5 = Arakat, 9 = Sonkat ...
  id          smallint primary key,
  name        text not null,
  is_default  boolean not null default false,    -- true ise her projeye otomatik eklenir (grup 1)
  sort_order  int not null default 0
);

create table step_templates (                    -- mevcut LstSteps listesinin karşılığı
  id              serial primary key,
  code            int unique,                    -- eski kod: ürün + kat + sıra (ör. 1412)
  product_id      int not null references products(id),
  coat_no         smallint not null,             -- 1 Kumlama, 2 Çinko, 3 Giriş, 4 Astar, 5 Arakat ...
  coat_name       text not null,
  seq             int not null,                  -- adım sırası
  name            text not null,                 -- Astar Boya, Astar Fırınlama ...
  planned_minutes int not null default 0,
  group_id        smallint not null references step_groups(id),
  department      text,
  depends_on_seq  int,                           -- önce bitmesi gereken adım (eski "Next")
  needs_control   boolean not null default false,
  is_active       boolean not null default true
);

create table projects (
  id           serial primary key,
  code         text not null unique,             -- DS26-1110
  customer_id  int references customers(id),
  marking      text,
  p_type       text check (p_type in ('Kazan','Çelik')),
  paint_system text,
  plan_start   date,
  plan_finish  date,
  status       text not null default 'acik' check (status in ('acik','tamamlandi','iptal')),
  created_by   int references personnel(id),
  created_at   timestamptz not null default now()
);

create table project_steps (                     -- projeye seçilen gruplardan üretilen adımlar
  id              serial primary key,
  project_id      int not null references projects(id) on delete cascade,
  product_id      int not null references products(id),
  template_id     int references step_templates(id),
  seq             int not null,
  name            text not null,
  coat_name       text,
  group_id        smallint references step_groups(id),
  planned_minutes int not null default 0,
  status          text not null default 'bekliyor' check (status in ('bekliyor','aktif','bitti')),
  started_at      timestamptz,
  started_by      int references personnel(id),
  finished_at     timestamptz,
  finished_by     int references personnel(id),
  unique (project_id, product_id, seq)
);

create table work_logs (                         -- "A personeli B projesinin C adımına başladı"
  id              bigserial primary key,
  personnel_id    int not null references personnel(id),
  project_step_id int not null references project_steps(id),
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  check (finished_at is null or finished_at >= started_at)
);
-- Bir personelin aynı anda yalnızca bir açık işi olabilir
create unique index work_logs_one_open on work_logs(personnel_id) where finished_at is null;

create table materials (                         -- isteğe bağlı malzeme kataloğu
  id    serial primary key,
  name  text not null unique,
  unit  text
);

create type request_status as enum ('postabasi_bekliyor','yonetici_bekliyor','onaylandi','reddedildi');

create table material_requests (
  id            bigserial primary key,
  requester_id  int not null references personnel(id),
  project_id    int references projects(id),
  material_id   int references materials(id),
  material_text text,                            -- katalogda yoksa serbest yazı
  quantity      numeric,
  unit          text,
  note          text,
  status        request_status not null default 'postabasi_bekliyor',
  foreman_id    int references personnel(id),
  foreman_at    timestamptz,
  admin_id      int references personnel(id),
  admin_at      timestamptz,
  reject_reason text,
  created_at    timestamptz not null default now()
);

create table leave_requests (
  id            bigserial primary key,
  requester_id  int not null references personnel(id),
  leave_type    text not null,                   -- Yıllık, Mazeret, Rapor, Saatlik ...
  start_at      timestamptz not null,
  end_at        timestamptz not null,
  note          text,
  status        request_status not null default 'postabasi_bekliyor',
  foreman_id    int references personnel(id),
  foreman_at    timestamptz,
  admin_id      int references personnel(id),
  admin_at      timestamptz,
  reject_reason text,
  created_at    timestamptz not null default now(),
  check (end_at >= start_at)
);

-- ============ YARDIMCI FONKSİYONLAR ============

create or replace function me() returns personnel
language sql stable security definer set search_path = public as $$
  select * from personnel where auth_user_id = auth.uid() and is_active
$$;

create or replace function my_role() returns smallint
language sql stable security definer set search_path = public as $$
  select role from personnel where auth_user_id = auth.uid() and is_active
$$;

-- İlk girişte auth kullanıcısını mail adresinden personele bağla
create or replace function link_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update personnel set auth_user_id = new.id
   where lower(email) = lower(new.email) and auth_user_id is null;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function link_auth_user();

-- Yönetici: projeye seçilen ürün ve gruplara göre adımları oluştur (grup 1 her zaman eklenir)
create or replace function create_project_steps(p_project int, p_products int[], p_groups smallint[])
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if my_role() <> 1 then raise exception 'Yetkiniz yok'; end if;
  insert into project_steps (project_id, product_id, template_id, seq, name, coat_name, group_id, planned_minutes)
  select p_project, t.product_id, t.id, t.seq, t.name, t.coat_name, t.group_id, t.planned_minutes
    from step_templates t join step_groups g on g.id = t.group_id
   where t.is_active and t.product_id = any(p_products)
     and (g.is_default or t.group_id = any(p_groups))
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Formen: adımı başlat / bitir
create or replace function set_step_status(p_step int, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare who personnel := me();
begin
  if who.role not in (1,2) then raise exception 'Yetkiniz yok'; end if;
  if p_status = 'aktif' then
    update project_steps set status='aktif', started_at=coalesce(started_at, now()), started_by=who.id where id=p_step;
  elsif p_status = 'bitti' then
    update project_steps set status='bitti', finished_at=now(), finished_by=who.id where id=p_step;
    update work_logs set finished_at=now() where project_step_id=p_step and finished_at is null;
  else
    raise exception 'Geçersiz durum';
  end if;
end $$;

-- Personel: aktif bir adımda işe başla (açık işi varsa önce onu bitirmesi gerekir)
create or replace function start_work(p_step int)
returns bigint language plpgsql security definer set search_path = public as $$
declare who personnel := me(); new_id bigint;
begin
  if who.id is null then raise exception 'Personel kaydı bulunamadı'; end if;
  if not exists (select 1 from project_steps where id=p_step and status='aktif') then
    raise exception 'Bu adım aktif değil';
  end if;
  if exists (select 1 from work_logs where personnel_id=who.id and finished_at is null) then
    raise exception 'Önce devam eden işinizi bitirin';
  end if;
  insert into work_logs(personnel_id, project_step_id) values (who.id, p_step) returning id into new_id;
  return new_id;
end $$;

create or replace function finish_work()
returns void language plpgsql security definer set search_path = public as $$
begin
  update work_logs set finished_at=now() where personnel_id=(me()).id and finished_at is null;
end $$;

-- Talep onayı: postabaşı -> yönetici
create or replace function decide_request(p_kind text, p_id bigint, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare who personnel := me(); cur request_status; req int; sup int;
begin
  if p_kind = 'malzeme' then
    select status, requester_id into cur, req from material_requests where id=p_id;
  elsif p_kind = 'izin' then
    select status, requester_id into cur, req from leave_requests where id=p_id;
  else raise exception 'Geçersiz talep türü'; end if;
  select supervisor_id into sup from personnel where id=req;

  if cur = 'postabasi_bekliyor' and (who.role = 1 or (who.role = 2 and (sup is null or sup = who.id))) then
    execute format('update %I set status=$1, foreman_id=$2, foreman_at=now(), reject_reason=$3 where id=$4',
      case p_kind when 'malzeme' then 'material_requests' else 'leave_requests' end)
      using (case when p_approve then 'yonetici_bekliyor' else 'reddedildi' end)::request_status, who.id, p_reason, p_id;
  elsif cur = 'yonetici_bekliyor' and who.role = 1 then
    execute format('update %I set status=$1, admin_id=$2, admin_at=now(), reject_reason=$3 where id=$4',
      case p_kind when 'malzeme' then 'material_requests' else 'leave_requests' end)
      using (case when p_approve then 'onaylandi' else 'reddedildi' end)::request_status, who.id, p_reason, p_id;
  else
    raise exception 'Bu talebi onaylama yetkiniz yok';
  end if;
end $$;

-- ============ SATIR BAZLI GÜVENLİK (RLS) ============

alter table personnel         enable row level security;
alter table customers         enable row level security;
alter table products          enable row level security;
alter table step_groups       enable row level security;
alter table step_templates    enable row level security;
alter table projects          enable row level security;
alter table project_steps     enable row level security;
alter table work_logs         enable row level security;
alter table materials         enable row level security;
alter table material_requests enable row level security;
alter table leave_requests    enable row level security;

-- Herkes (giriş yapmış personel) tanım tablolarını okur, sadece yönetici değiştirir
do $$ declare t text; begin
  foreach t in array array['customers','products','step_groups','step_templates','materials','personnel'] loop
    execute format('create policy %1$s_read on %1$I for select to authenticated using (my_role() is not null)', t);
    execute format('create policy %1$s_admin on %1$I for all to authenticated using (my_role() = 1) with check (my_role() = 1)', t);
  end loop;
end $$;

-- Projeler ve adımlar: 1 ve 2 açık olanların hepsini, 3 sadece aktif adımları görür
create policy projects_read on projects for select to authenticated
  using (my_role() in (1,2) or (my_role() = 3 and exists
        (select 1 from project_steps s where s.project_id = projects.id and s.status = 'aktif')));
create policy projects_admin on projects for all to authenticated
  using (my_role() = 1) with check (my_role() = 1);

create policy steps_read on project_steps for select to authenticated
  using (my_role() in (1,2) or (my_role() = 3 and status = 'aktif'));
create policy steps_admin on project_steps for all to authenticated
  using (my_role() = 1) with check (my_role() = 1);

-- İş kayıtları: personel kendininkini, 1 ve 2 hepsini görür; yazma sadece fonksiyonlarla
create policy logs_read on work_logs for select to authenticated
  using (my_role() in (1,2) or personnel_id = (me()).id);
create policy logs_admin on work_logs for all to authenticated
  using (my_role() = 1) with check (my_role() = 1);

-- Talepler: kendi talebini oluşturur/görür; postabaşı ekibininkileri, yönetici hepsini görür
do $$ declare t text; begin
  foreach t in array array['material_requests','leave_requests'] loop
    execute format($f$create policy %1$s_read on %1$I for select to authenticated using (
      my_role() = 1 or requester_id = (me()).id or
      (my_role() = 2 and exists (select 1 from personnel p where p.id = requester_id
                                  and (p.supervisor_id = (me()).id or p.supervisor_id is null))))$f$, t);
    execute format($f$create policy %1$s_insert on %1$I for insert to authenticated
      with check (requester_id = (me()).id and status = 'postabasi_bekliyor')$f$, t);
  end loop;
end $$;

-- ============ RAPOR GÖRÜNÜMLERİ (Power BI / Excel) ============

create view v_work_logs with (security_invoker = true) as
select w.id, w.started_at, w.finished_at,
       round(extract(epoch from (coalesce(w.finished_at, now()) - w.started_at)) / 60) as minutes,
       p.id as personnel_id, p.full_name, p.department,
       pr.code as project_code, c.name as customer, pd.name as product,
       s.name as step, s.coat_name, s.planned_minutes
  from work_logs w
  join personnel p on p.id = w.personnel_id
  join project_steps s on s.id = w.project_step_id
  join projects pr on pr.id = s.project_id
  left join customers c on c.id = pr.customer_id
  join products pd on pd.id = s.product_id;

create view v_project_progress with (security_invoker = true) as
select pr.code, c.name as customer, pr.status,
       count(*) as total_steps,
       count(*) filter (where s.status = 'bitti') as done_steps,
       count(*) filter (where s.status = 'aktif') as active_steps,
       round(100.0 * count(*) filter (where s.status = 'bitti') / nullif(count(*),0)) as percent_done
  from projects pr
  left join customers c on c.id = pr.customer_id
  join project_steps s on s.project_id = pr.id
 group by pr.id, c.name;
