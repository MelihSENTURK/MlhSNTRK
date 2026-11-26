-- Adım sırası: aynı projede aynı ürünün önceki adımlarının hepsi bitmeden bir adım başlatılamaz
-- (ör. Astar Fırınlama bitmeden Arakat Boya aktif olamaz).
create or replace function set_step_status(p_step int, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare who personnel := me(); s project_steps; prev text;
begin
  if who.role not in (1,2) then raise exception 'Yetkiniz yok'; end if;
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
