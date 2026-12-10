-- Anlık performans: çalışma oranı ve verim
--
-- Çalışma oranı = vardiya içinde iş kaydı açık geçen süre / vardiyanın şu ana kadar geçen net süresi
--   (molalar, vakti geçtikçe iki taraftan da düşülür). Hesap uygulamada yapılır.
-- Verim (adım bazında) = adımın planlanan süresi / o adıma tüm personelin harcadığı toplam süre.
--   4 saatlik adımı 1 kişi 2 saatte bitirdiyse %200; 1 saatlik adımı 2 kişi 1'er saatte bitirdiyse %50.
--
-- Molalar app_settings'te 'molalar' anahtarında, vardiya bazlı JSON olarak tutulur
-- (yönetici "Ekipler ve tatiller > Molalar" ekranından değiştirir). Her vardiyada çay, yemek, çay:
--   {"1":[{"name":"Çay","at":"02:00","min":15}, ...], "2":[...], "3":[...]}
insert into app_settings (key, value) values ('molalar', '{
  "1":[{"name":"Çay","at":"02:00","min":15},{"name":"Yemek","at":"04:00","min":30},{"name":"Çay","at":"06:00","min":15}],
  "2":[{"name":"Çay","at":"10:00","min":15},{"name":"Yemek","at":"12:00","min":30},{"name":"Çay","at":"14:00","min":15}],
  "3":[{"name":"Çay","at":"18:00","min":15},{"name":"Yemek","at":"20:00","min":30},{"name":"Çay","at":"22:00","min":15}]
}')
on conflict (key) do nothing;

-- Personelin kendi iş kayıtları ve adımın toplam süresi.
-- Personel (rol 3) bitmiş adımları ve başkalarının kayıtlarını göremediği için verim bu fonksiyonla hesaplanır.
create or replace function my_performance(p_from timestamptz, p_to timestamptz default now())
returns table(id bigint, started_at timestamptz, finished_at timestamptz, project_step_id int,
              project_code text, product text, step text, step_status text,
              planned_minutes int, step_minutes numeric, step_people int)
language sql stable security definer set search_path = public as $$
  select w.id, w.started_at, w.finished_at, w.project_step_id, pr.code, pd.name, s.name, s.status,
         s.planned_minutes,
         (select coalesce(sum(extract(epoch from (coalesce(x.finished_at, now()) - x.started_at)) / 60), 0)
            from work_logs x where x.project_step_id = w.project_step_id),
         (select count(distinct x.personnel_id)::int from work_logs x where x.project_step_id = w.project_step_id)
    from work_logs w
    join project_steps s on s.id = w.project_step_id
    join projects pr on pr.id = s.project_id
    join products pd on pd.id = s.product_id
   where w.personnel_id = (me()).id
     and w.started_at < p_to
     and (w.finished_at is null or w.finished_at >= p_from)
   order by w.started_at
$$;

grant execute on function my_performance(timestamptz, timestamptz) to authenticated;
