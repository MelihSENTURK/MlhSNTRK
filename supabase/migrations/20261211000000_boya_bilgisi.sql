-- Boya teknik bilgisi ve personelin bildirdiği boya kullanımı
--
-- Personel boya adımında (adın sağındaki ⓘ) projenin o kat için istenen boyasını görür:
-- marka, boya, renk, istenen kuru film kalınlığı (DFT, mikron), yaş film kalınlığı (WFT = DFT × 100 / katı madde %),
-- katı madde oranı, karışım oranı (A:B hacimce ve kütlece) ve not.
-- Boya adımını bitirirken kullandığı miktarı (lt / kg / teneke) girer.

-- Boya kartı (materials) teknik bilgileri: yönetici / ustabaşı Stok detay ekranından girer
alter table materials add column if not exists brand text;               -- marka: Hempel, Jotun ...
alter table materials add column if not exists color text;               -- renk: RAL 7035 Gri ...
alter table materials add column if not exists volume_solids numeric;    -- hacimce katı madde oranı (%)
alter table materials add column if not exists mix_ratio_vol text;       -- karışım oranı hacimce, A:B (ör. 4:1)
alter table materials add column if not exists mix_ratio_weight text;    -- karışım oranı kütlece, A:B (ör. 100:12)
alter table materials add column if not exists tech_note text;           -- tiner, kap ömrü vb.

-- Projede o kat için istenen kuru film kalınlığı (mikron)
alter table project_paints add column if not exists dft numeric;

-- Personelin iş bitirirken bildirdiği kullanım
alter table work_logs add column if not exists project_paint_id int references project_paints(id);
alter table work_logs add column if not exists used_quantity numeric;
alter table work_logs add column if not exists used_unit text;

-- Boya bilgisini yönetici / ustabaşı günceller
create or replace function set_paint_info(p_material int, p_brand text, p_color text, p_solids numeric,
                                          p_mix_vol text, p_mix_weight text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(my_role(), 0) not in (1,4) then raise exception 'Yetkiniz yok'; end if;
  if p_solids is not null and (p_solids <= 0 or p_solids > 100) then raise exception 'Katı madde oranı 1-100 arası olmalı'; end if;
  update materials set brand = nullif(trim(p_brand), ''), color = nullif(trim(p_color), ''), volume_solids = p_solids,
         mix_ratio_vol = nullif(trim(p_mix_vol), ''), mix_ratio_weight = nullif(trim(p_mix_weight), ''),
         tech_note = nullif(trim(p_note), '')
   where id = p_material;
end $$;
grant execute on function set_paint_info(int, text, text, numeric, text, text, text) to authenticated;

-- Projenin boyaları ve teknik bilgileri (personel malzeme tablosunu doğrudan göremediği için)
create or replace function project_paint_info(p_project int)
returns table(id int, coat text, material_id int, material text, unit text, brand text, color text,
              volume_solids numeric, mix_ratio_vol text, mix_ratio_weight text, tech_note text,
              dft numeric, quantity numeric, cans numeric)
language sql stable security definer set search_path = public as $$
  select pp.id, pp.coat, m.id, m.name, m.unit, m.brand, m.color, m.volume_solids, m.mix_ratio_vol, m.mix_ratio_weight,
         m.tech_note, pp.dft, pp.quantity, pp.cans
    from project_paints pp join materials m on m.id = pp.material_id
   where pp.project_id = p_project and my_role() is not null
   order by pp.sort_order, pp.id
$$;
grant execute on function project_paint_info(int) to authenticated;

-- İşi bitir: boya adımında kullanılan miktar da kaydedilir
drop function if exists finish_work();
create or replace function finish_work(p_quantity numeric default null, p_unit text default null, p_paint int default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_quantity is not null and p_quantity < 0 then raise exception 'Miktar eksi olamaz'; end if;
  update work_logs
     set finished_at = now(),
         used_quantity = p_quantity,
         used_unit = case when p_quantity is not null then nullif(trim(p_unit), '') end,
         project_paint_id = case when p_quantity is not null then p_paint end
   where personnel_id = (me()).id and finished_at is null;
end $$;
grant execute on function finish_work(numeric, text, int) to authenticated;

-- Proje boya ihtiyacı görünümüne DFT ve personelin bildirdiği kullanım (boyanın biriminde) eklenir
create or replace view v_project_paints as
  select pp.id, pp.project_id, pp.coat, pp.material_id, m.name as material, m.unit, pp.quantity, pp.cans,
         case when pp.cans is not null then pp.quantity / pp.cans end as can_size, pp.sort_order,
         coalesce((select sum(r.quantity) from material_requests r where r.project_paint_id = pp.id and r.status = 'onaylandi'), 0) as used,
         coalesce((select sum(r.quantity) from material_requests r where r.project_paint_id = pp.id
                     and r.status in ('postabasi_bekliyor','ustabasi_bekliyor','yonetici_bekliyor')), 0) as pending,
         pp.dft,
         coalesce((select sum(case when w.used_unit = 'teneke' and pp.cans is not null then w.used_quantity * pp.quantity / pp.cans
                                   when w.used_unit = m.unit then w.used_quantity else 0 end)
                     from work_logs w where w.project_paint_id = pp.id), 0) as reported
    from project_paints pp join materials m on m.id = pp.material_id
   where my_role() is not null;
grant select on v_project_paints to authenticated;
