-- Malzeme kataloğu: kategoriler, ürün birimi ve kimin hangi ürünü göreceği
--
-- Personel malzeme talebinde önce kategori, sonra o kategorideki ürünü seçer; birim üründen otomatik gelir.
-- Hangi ürünü kimin göreceği material_visibility tablosundaki satırlarla belirlenir:
--   Her satır bir ürünü bir gruba açar. Satırda dolu olan sütunların HEPSİ personele uymalıdır, boş sütun "fark etmez" demektir.
--     role        1 Yönetici, 2 Postabaşı, 3 Personel
--     department  personelin departmanı (Boya, Kalite, Mekanik ...)
--     title       personelin görevi / ekibi (Boyacı, Rötuş ...), personel kartındaki "Görev" alanı
--   Tüm sütunları boş bir satır = ürün herkese açık.
--   Hiç satırı olmayan ürünü yalnızca yönetici görür.
-- Örnek: eldiven herkese, pistole tabanca sadece title = 'Rötuş' olanlara, tetik filtre title = 'Boyacı' olanlara.

create table if not exists material_categories (
  id         serial primary key,
  name       text not null unique,
  sort_order int not null default 0
);

alter table materials add column if not exists category_id int references material_categories(id);
alter table materials add column if not exists is_active   boolean not null default true;
alter table materials add column if not exists sort_order  int not null default 0;

create table if not exists material_visibility (
  id          serial primary key,
  material_id int not null references materials(id) on delete cascade,
  role        smallint check (role in (1,2,3)),
  department  text,
  title       text,
  unique nulls not distinct (material_id, role, department, title)
);

alter table material_categories enable row level security;
alter table material_visibility enable row level security;
do $$ declare t text; begin
  foreach t in array array['material_categories','material_visibility'] loop
    execute format('drop policy if exists %1$s_read on %1$I', t);
    execute format('drop policy if exists %1$s_admin on %1$I', t);
    execute format('create policy %1$s_read on %1$I for select to authenticated using (my_role() is not null)', t);
    execute format('create policy %1$s_admin on %1$I for all to authenticated using (my_role() = 1) with check (my_role() = 1)', t);
  end loop;
end $$;

-- Giriş yapan kişinin görebileceği ürünler (kategori sırasıyla)
create or replace function my_materials()
returns table (id int, name text, unit text, category_id int, category text)
language sql stable security definer set search_path = public as $$
  select m.id, m.name, m.unit, c.id, coalesce(c.name, 'Diğer')
    from materials m
    left join material_categories c on c.id = m.category_id
    cross join lateral (select * from personnel p where p.auth_user_id = auth.uid() and p.is_active) who
   where m.is_active
     and (who.role = 1 or exists (
           select 1 from material_visibility v
            where v.material_id = m.id
              and (v.role is null or v.role = who.role)
              and (v.department is null or lower(v.department) = lower(coalesce(who.department, '')))
              and (v.title is null or lower(v.title) = lower(coalesce(who.title, '')))))
   order by c.sort_order nulls last, c.name, m.sort_order, m.name
$$;
grant execute on function my_materials() to authenticated;

-- ============ BAŞLANGIÇ VERİSİ (Supabase tablo ekranından değiştirilebilir) ============

insert into material_categories (name, sort_order) values
  ('Zımpara', 1), ('Kişisel koruyucu', 2), ('Maskeleme', 3), ('Ekipman', 4), ('Boya ve sarf', 5)
on conflict (name) do update set sort_order = excluded.sort_order;

with src (category, name, unit, sort_order) as (values
  ('Zımpara',          'Zımpara P80',        'adet',  1),
  ('Zımpara',          'Zımpara P120',       'adet',  2),
  ('Zımpara',          'Zımpara P240',       'adet',  3),
  ('Kişisel koruyucu', 'Eldiven',            'çift',  1),
  ('Kişisel koruyucu', 'Koruyucu gözlük',    'adet',  2),
  ('Kişisel koruyucu', 'Tulum',              'adet',  3),
  ('Kişisel koruyucu', 'Maske filtresi',     'adet',  4),
  ('Maskeleme',        'Maskeleme bandı',    'rulo',  1),
  ('Maskeleme',        'Maskeleme kağıdı',   'rulo',  2),
  ('Ekipman',          'El feneri',          'adet',  1),
  ('Ekipman',          'Zımpara makinesi',   'adet',  2),
  ('Ekipman',          'Pistole tabanca',    'adet',  3),
  ('Ekipman',          'Tetik filtre',       'adet',  4),
  ('Boya ve sarf',     'Tiner',              'lt',    1)
)
insert into materials (name, unit, category_id, sort_order)
select s.name, s.unit, c.id, s.sort_order from src s join material_categories c on c.name = s.category
on conflict (name) do update set unit = excluded.unit, category_id = excluded.category_id, sort_order = excluded.sort_order;

-- Kim neyi görür (örnek kurallar)
with rules (name, role, department, title) as (values
  ('Zımpara P80',       null::smallint, null, null),
  ('Zımpara P120',      null, null, null),
  ('Zımpara P240',      null, null, null),
  ('Eldiven',           null, null, null),
  ('Koruyucu gözlük',   null, null, null),
  ('Tulum',             null, null, 'Boyacı'),
  ('Maske filtresi',    null, null, 'Boyacı'),
  ('Maskeleme bandı',   null, null, null),
  ('Maskeleme kağıdı',  null, null, 'Boyacı'),
  ('Maskeleme kağıdı',  null, null, 'Rötuş'),
  ('El feneri',         null, null, null),
  ('Zımpara makinesi',  null, null, 'Rötuş'),
  ('Pistole tabanca',   null, null, 'Rötuş'),
  ('Tetik filtre',      null, null, 'Boyacı'),
  ('Tiner',             null, null, 'Boyacı'),
  ('Tiner',             null, null, 'Rötuş')
)
insert into material_visibility (material_id, role, department, title)
select m.id, r.role, r.department, r.title from rules r join materials m on m.name = r.name
on conflict do nothing;

-- Postabaşı tüm ürünleri görür
insert into material_visibility (material_id, role)
select id, 2 from materials
on conflict do nothing;
