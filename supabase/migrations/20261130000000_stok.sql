-- Stok: depo girişi (ustabaşı/yönetici), talep yönetici son onayında stoktan düşer, kritik stok,
-- proje bazlı boya ihtiyacı (kat bazında, teneke bilgisiyle) ve personelin teneke bazlı boya talebi.

-- Malzeme kartı: kritik stok sınırı. Boyalar 'Boya' kategorisindedir.
alter table materials add column if not exists min_stock numeric;
insert into material_categories (name, sort_order) values ('Boya', 0) on conflict (name) do nothing;

-- Stok hareketleri: giriş artı, çıkış eksi. Stok = toplam.
create table if not exists stock_movements (
  id          bigserial primary key,
  material_id int not null references materials(id),
  quantity    numeric not null check (quantity <> 0),
  kind        text not null check (kind in ('giris','talep','duzeltme')),
  request_id  bigint references material_requests(id),
  project_id  int references projects(id),
  doc_no      text,                       -- irsaliye / fatura no
  lot         text,                       -- boya parti no
  expiry      date,                       -- boya son kullanma
  note        text,
  created_by  int references personnel(id),
  created_at  timestamptz not null default now()
);
create index if not exists stock_movements_material on stock_movements(material_id);
create unique index if not exists stock_movements_request on stock_movements(request_id) where request_id is not null;

-- Proje boya ihtiyacı: kat (İç astar, Dış astar, Arakat, Arakat 2, Son kat) başına boya, miktar ve teneke sayısı
create table if not exists project_paints (
  id          serial primary key,
  project_id  int not null references projects(id) on delete cascade,
  coat        text not null check (coat in ('İç astar','Dış astar','Arakat','Arakat 2','Son kat')),
  material_id int not null references materials(id),
  quantity    numeric not null check (quantity > 0),   -- toplam ihtiyaç (materials.unit: lt / kg)
  cans        numeric check (cans > 0),                -- kaç teneke; teneke büyüklüğü = quantity / cans
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists project_paints_project on project_paints(project_id);

alter table material_requests add column if not exists project_paint_id int references project_paints(id);
alter table material_requests add column if not exists cans numeric;

alter table stock_movements enable row level security;
alter table project_paints enable row level security;
drop policy if exists stock_movements_read on stock_movements;
create policy stock_movements_read on stock_movements for select to authenticated using (my_role() in (1,2,4));
drop policy if exists project_paints_read on project_paints;
create policy project_paints_read on project_paints for select to authenticated using (my_role() is not null);
drop policy if exists project_paints_admin on project_paints;
create policy project_paints_admin on project_paints for all to authenticated using (my_role() = 1) with check (my_role() = 1);

-- Güncel stok (kritik olanlar işaretli)
create or replace view v_stock with (security_invoker = true) as
  select m.id as material_id, m.name, m.unit, m.min_stock, m.category_id, coalesce(c.name, 'Diğer') as category,
         coalesce(c.sort_order, 99) as category_order, m.sort_order,
         coalesce(s.qty, 0) as stock,
         (m.min_stock is not null and coalesce(s.qty, 0) < m.min_stock) as critical,
         s.last_at
    from materials m
    left join material_categories c on c.id = m.category_id
    left join (select material_id, sum(quantity) qty, max(created_at) last_at from stock_movements group by material_id) s
      on s.material_id = m.id
   where m.is_active;
grant select on v_stock to authenticated;

-- Proje boya ihtiyacı ve tüketimi (onaylı talepler tüketim sayılır).
-- Personel yalnız kendi taleplerini görebildiği için görünüm sahibinin yetkisiyle toplar (yalnız toplamlar açılır).
create or replace view v_project_paints as
  select pp.id, pp.project_id, pp.coat, pp.material_id, m.name as material, m.unit, pp.quantity, pp.cans,
         case when pp.cans is not null then pp.quantity / pp.cans end as can_size, pp.sort_order,
         coalesce((select sum(r.quantity) from material_requests r where r.project_paint_id = pp.id and r.status = 'onaylandi'), 0) as used,
         coalesce((select sum(r.quantity) from material_requests r where r.project_paint_id = pp.id
                     and r.status in ('postabasi_bekliyor','ustabasi_bekliyor','yonetici_bekliyor')), 0) as pending
    from project_paints pp join materials m on m.id = pp.material_id
   where my_role() is not null;
grant select on v_project_paints to authenticated;

-- Depo girişi: ustabaşı veya yönetici
create or replace function add_stock(p_material int, p_quantity numeric, p_doc_no text default null, p_lot text default null,
                                     p_expiry date default null, p_note text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare who personnel := me(); new_id bigint;
begin
  if who.role not in (1,4) then raise exception 'Depo girişini ustabaşı veya yönetici yapar'; end if;
  if not (p_quantity > 0) then raise exception 'Miktarı yazın'; end if;
  if not exists (select 1 from materials where id = p_material and is_active) then raise exception 'Malzeme bulunamadı'; end if;
  insert into stock_movements (material_id, quantity, kind, doc_no, lot, expiry, note, created_by)
  values (p_material, p_quantity, 'giris', nullif(trim(p_doc_no), ''), nullif(trim(p_lot), ''), p_expiry, nullif(trim(p_note), ''), who.id)
  returning id into new_id;
  return new_id;
end $$;

-- Sayım düzeltmesi: girilen sayım ile mevcut stok farkı kadar hareket yazılır
create or replace function count_stock(p_material int, p_counted numeric, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare who personnel := me(); cur numeric;
begin
  if who.role not in (1,4) then raise exception 'Yetkiniz yok'; end if;
  if p_counted is null or p_counted < 0 then raise exception 'Sayılan miktarı yazın'; end if;
  select coalesce(sum(quantity), 0) into cur from stock_movements where material_id = p_material;
  if p_counted <> cur then
    insert into stock_movements (material_id, quantity, kind, note, created_by)
    values (p_material, p_counted - cur, 'duzeltme', coalesce(nullif(trim(p_note), ''), 'Sayım'), who.id);
  end if;
end $$;

-- Kritik stok sınırı (boş = takip yok)
create or replace function set_min_stock(p_material int, p_min numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(my_role(), 0) not in (1,4) then raise exception 'Yetkiniz yok'; end if;
  update materials set min_stock = case when p_min > 0 then p_min end where id = p_material;
end $$;

-- Yeni boya kartı (yönetici proje boya ihtiyacı girerken ekler)
create or replace function add_paint(p_name text, p_unit text)
returns int language plpgsql security definer set search_path = public as $$
declare cat int; new_id int;
begin
  if coalesce(my_role(), 0) not in (1,4) then raise exception 'Yetkiniz yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Boya adını yazın'; end if;
  select id into cat from material_categories where name = 'Boya';
  insert into materials (name, unit, category_id) values (trim(p_name), coalesce(nullif(trim(p_unit), ''), 'lt'), cat)
  on conflict (name) do update set is_active = true, category_id = coalesce(materials.category_id, excluded.category_id)
  returning id into new_id;
  return new_id;
end $$;

-- Boya talebi: personel projeyi ve katı seçer, teneke olarak girer (1, 1/2, 1/4 ...). Miktar teneke büyüklüğünden hesaplanır.
create or replace function request_paint(p_project_paint int, p_cans numeric, p_quantity numeric default null, p_note text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare who personnel := me(); pp v_project_paints; q numeric; new_id bigint;
begin
  if who.id is null then raise exception 'Oturum bulunamadı'; end if;
  select * into pp from v_project_paints where id = p_project_paint;
  if pp.id is null then raise exception 'Boya satırı bulunamadı'; end if;
  if not exists (select 1 from projects where id = pp.project_id and status = 'acik') then raise exception 'Proje açık değil'; end if;
  q := case when p_cans > 0 and pp.can_size is not null then round(p_cans * pp.can_size, 2) else p_quantity end;
  if not (q > 0) then raise exception 'Miktarı seçin'; end if;
  insert into material_requests (requester_id, project_id, material_id, material_text, quantity, unit, note, project_paint_id, cans)
  values (who.id, pp.project_id, pp.material_id, pp.material || ' · ' || pp.coat, q, pp.unit, nullif(trim(p_note), ''),
          pp.id, case when p_cans > 0 and pp.can_size is not null then p_cans end)
  returning id into new_id;
  return new_id;
end $$;

-- Yönetici son onayı verince talep stoktan düşer (stok eksiye düşebilir; uygulama uyarır)
create or replace function material_request_stock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'onaylandi' and old.status is distinct from 'onaylandi' and new.material_id is not null and new.quantity > 0 then
    insert into stock_movements (material_id, quantity, kind, request_id, project_id, created_by, note)
    values (new.material_id, -new.quantity, 'talep', new.id, new.project_id, new.admin_id, new.material_text)
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists material_request_stock on material_requests;
create trigger material_request_stock after update of status on material_requests
  for each row execute function material_request_stock();

grant execute on function add_stock(int, numeric, text, text, date, text) to authenticated;
grant execute on function count_stock(int, numeric, text) to authenticated;
grant execute on function set_min_stock(int, numeric) to authenticated;
grant execute on function add_paint(text, text) to authenticated;
grant execute on function request_paint(int, numeric, numeric, text) to authenticated;
