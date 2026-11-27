-- Adım şablonları müşteri bazlı:
--   step_catalog  = genel liste: bütün katlar ve adımlar (süre yok)
--   step_templates = müşteri + ürün için seçilen adımlar ve müşteriye özel planlanan süre
--     customer_id boş olan satırlar "Varsayılan": kendi adımı olmayan müşteriler için kullanılır.

create table if not exists step_catalog (
  id          serial primary key,
  coat_no     smallint not null default 0,
  coat_name   text not null,                  -- kat: Kumlama, Astar, Arakat ...
  name        text not null,                  -- adım: Astar Boya, Astar Fırınlama ...
  group_id    smallint not null references step_groups(id),
  sort_order  int not null default 0,
  is_active   boolean not null default true,
  unique (coat_name, name)
);

alter table step_catalog enable row level security;
drop policy if exists step_catalog_read on step_catalog;
create policy step_catalog_read on step_catalog for select to authenticated using (my_role() is not null);
drop policy if exists step_catalog_admin on step_catalog;
create policy step_catalog_admin on step_catalog for all to authenticated using (my_role() = 1) with check (my_role() = 1);

-- Genel listeyi mevcut şablonlardan doldur
insert into step_catalog (coat_no, coat_name, name, group_id, sort_order)
select min(coat_no), coat_name, name, min(group_id), min(seq)
  from step_templates
 group by coat_name, name
on conflict (coat_name, name) do nothing;

alter table step_templates add column if not exists customer_id int references customers(id);
alter table step_templates add column if not exists catalog_id int references step_catalog(id);
update step_templates t set catalog_id = c.id
  from step_catalog c where c.coat_name = t.coat_name and c.name = t.name and t.catalog_id is null;
create index if not exists step_templates_customer_product on step_templates (customer_id, product_id) where is_active;

-- Proje adımları: projenin müşterisine ait adımlar varsa onlar, yoksa varsayılan adımlar
create or replace function create_project_steps(p_project int, p_products int[], p_groups smallint[])
returns int language plpgsql security definer set search_path = public as $$
declare n int; cust int;
begin
  if my_role() <> 1 then raise exception 'Yetkiniz yok'; end if;
  select customer_id into cust from projects where id = p_project;
  insert into project_steps (project_id, product_id, template_id, seq, name, coat_name, group_id, planned_minutes)
  select p_project, t.product_id, t.id, t.seq, t.name, t.coat_name, t.group_id, t.planned_minutes
    from step_templates t join step_groups g on g.id = t.group_id
   where t.is_active and t.product_id = any(p_products)
     and (g.is_default or t.group_id = any(p_groups))
     and t.customer_id is not distinct from (
       case when exists (select 1 from step_templates x
                          where x.is_active and x.customer_id = cust and x.product_id = t.product_id)
            then cust end)
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
