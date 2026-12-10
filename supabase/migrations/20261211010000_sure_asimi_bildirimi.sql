-- Süresi aşılan adım bildirimi
--
-- Aktif bir adımın planlanan süresi (+ verilen ek süre) dolduğunda postabaşılarının telefonuna bildirim gider:
-- "Planlanan süre aşıldı". Bildirime basınca uygulama projenin adım ekranını (8) açar. Postabaşı adımı bitirir ya da
-- +1 / +2 / +3 saat ek süre verir; ek süre de dolarsa bildirim yeniden gider.
-- Bildirimler Expo push servisiyle gönderilir (pg_net), kontrol her 5 dakikada bir çalışır (pg_cron).

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- Ek süre ve son bildirim zamanı
alter table project_steps add column if not exists extra_minutes int not null default 0;
alter table project_steps add column if not exists overdue_notified_at timestamptz;

-- Telefonların bildirim adresleri (Expo push token)
create table if not exists push_tokens (
  token        text primary key,
  personnel_id int not null references personnel(id) on delete cascade,
  platform     text,
  updated_at   timestamptz not null default now()
);
alter table push_tokens enable row level security;
drop policy if exists push_tokens_own on push_tokens;
create policy push_tokens_own on push_tokens for select to authenticated using (personnel_id = (me()).id);

create or replace function save_push_token(p_token text, p_platform text default null)
returns void language plpgsql security definer set search_path = public as $$
declare who personnel := me();
begin
  if who.id is null or coalesce(trim(p_token), '') = '' then return; end if;
  insert into push_tokens (token, personnel_id, platform, updated_at) values (trim(p_token), who.id, p_platform, now())
  on conflict (token) do update set personnel_id = excluded.personnel_id, platform = excluded.platform, updated_at = now();
end $$;
grant execute on function save_push_token(text, text) to authenticated;

-- Çıkış yapınca o telefona bildirim gitmesin
create or replace function delete_push_token(p_token text)
returns void language sql security definer set search_path = public as $$
  delete from push_tokens where token = p_token and personnel_id = (me()).id;
$$;
grant execute on function delete_push_token(text) to authenticated;

-- Ek süre ver: +1 / +2 / +3 saat. Bildirim sayacı sıfırlanır; ek süre de dolarsa yeniden bildirilir.
create or replace function extend_step(p_step int, p_hours int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(my_role(), 0) not in (1,2,4) then raise exception 'Yetkiniz yok'; end if;
  if p_hours is null or p_hours < 1 or p_hours > 24 then raise exception 'Ek süre 1-24 saat olmalı'; end if;
  update project_steps set extra_minutes = extra_minutes + p_hours * 60, overdue_notified_at = null
   where id = p_step and status = 'aktif';
  if not found then raise exception 'Adım aktif değil'; end if;
end $$;
grant execute on function extend_step(int, int) to authenticated;

-- Süresi dolan aktif adımları postabaşılarına bildirir (her 5 dakikada bir)
create or replace function notify_overdue_steps()
returns int language plpgsql security definer set search_path = public, extensions as $$
declare s record; msgs jsonb; n int := 0;
begin
  for s in
    select ps.id, ps.project_id, ps.name, ps.planned_minutes, ps.extra_minutes, ps.started_at, pr.code, pd.name as product
      from project_steps ps
      join projects pr on pr.id = ps.project_id
      join products pd on pd.id = ps.product_id
     where ps.status = 'aktif' and ps.started_at is not null and ps.overdue_notified_at is null
       and ps.planned_minutes > 0
       and ps.started_at + make_interval(mins => ps.planned_minutes + ps.extra_minutes) < now()
  loop
    select jsonb_agg(jsonb_build_object(
             'to', t.token,
             'title', 'Planlanan süre aşıldı',
             'body', s.code || ' ' || s.product || ' · ' || s.name || ': plan ' ||
                     round((s.planned_minutes + s.extra_minutes) / 60.0, 1) || ' sa doldu. Bitti ise bitirin, değilse ek süre verin.',
             'sound', 'default',
             'priority', 'high',
             'channelId', 'default',
             'data', jsonb_build_object('url', '/proje/' || s.project_id, 'step', s.id)))
      into msgs
      from push_tokens t join personnel p on p.id = t.personnel_id
     where p.role = 2 and p.is_active;
    if msgs is not null then
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        body := msgs,
        headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
    end if;
    update project_steps set overdue_notified_at = now() where id = s.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function notify_overdue_steps() from public, anon, authenticated;

-- Zamanlanmış görev: her 5 dakikada bir
select cron.unschedule('adim-sure-asimi') where exists (select 1 from cron.job where jobname = 'adim-sure-asimi');
select cron.schedule('adim-sure-asimi', '*/5 * * * *', 'select public.notify_overdue_steps()');
