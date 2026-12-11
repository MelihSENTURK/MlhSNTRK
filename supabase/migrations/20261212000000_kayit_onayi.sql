-- İlk giriş kayıt formu ve yönetici onayı
--
-- Mail adresi personel listesinde yoksa giriş ekranında "Kayıt ol" çıkar (ekran 27). Kişi ad soyad, mail, telefon,
-- doğum yılı, bölüm ve not girer; uygulama anonim bir Supabase oturumu açar ve başvuruyu bu oturuma bağlar.
-- Yöneticilerin (rol 1) telefonuna "Yeni kayıt başvurusu" bildirimi gider; Yönetim ekranında (9) sayılı buton çıkar.
-- Yönetici başvuruyu ekran 28'de rol, bölüm, ekip ve postabaşı seçerek onaylar: personel kaydı oluşur ve başvuru
-- oturumuna bağlanır. Kişi uygulamayı açtığında (ya da bekleme ekranı kendini yenilediğinde) doğrudan içeri girer.
-- Oturum telefonda saklandığı için sonraki açılışlarda giriş ekranı hiç gelmez.

alter table personnel add column if not exists phone text;
alter table personnel add column if not exists birth_year int;

create table if not exists registration_requests (
  id            serial primary key,
  auth_user_id  uuid not null references auth.users(id) on delete cascade,
  email         text not null,
  full_name     text not null,
  phone         text,
  birth_year    int,
  department    text,
  note          text,
  status        text not null default 'bekliyor' check (status in ('bekliyor', 'onaylandi', 'reddedildi')),
  reject_reason text,
  personnel_id  int references personnel(id) on delete set null,
  decided_by    int references personnel(id) on delete set null,
  decided_at    timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists registration_requests_status on registration_requests (status);
create index if not exists registration_requests_user on registration_requests (auth_user_id);

alter table registration_requests enable row level security;
drop policy if exists registration_requests_admin on registration_requests;
create policy registration_requests_admin on registration_requests for select to authenticated
  using (my_role() = 1 or auth_user_id = auth.uid());

-- Yöneticilere telefon bildirimi (Expo push)
create or replace function notify_admins(p_title text, p_body text, p_url text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare msgs jsonb;
begin
  select jsonb_agg(jsonb_build_object(
           'to', t.token, 'title', p_title, 'body', p_body, 'sound', 'default',
           'priority', 'high', 'channelId', 'default', 'data', jsonb_build_object('url', p_url)))
    into msgs
    from push_tokens t join personnel p on p.id = t.personnel_id
   where p.role = 1 and p.is_active;
  if msgs is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := msgs,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
  end if;
end $$;
revoke execute on function notify_admins(text, text, text) from public, anon, authenticated;

-- Kayıt başvurusu (anonim oturumla). Aynı oturumun bekleyen başvurusu varsa güncellenir.
create or replace function submit_registration(
  p_email text, p_full_name text, p_phone text, p_birth_year int, p_department text, p_note text default null)
returns registration_requests
language plpgsql security definer set search_path = public as $$
declare
  r registration_requests;
  v_email text := lower(trim(coalesce(p_email, '')));
begin
  if auth.uid() is null then raise exception 'Oturum yok'; end if;
  if v_email !~ '^\S+@\S+\.\S+$' then raise exception 'Mail adresi geçersiz'; end if;
  if coalesce(trim(p_full_name), '') = '' then raise exception 'Ad soyad yazın'; end if;
  if coalesce(trim(p_phone), '') = '' then raise exception 'Telefon yazın'; end if;
  if p_birth_year is not null and (p_birth_year < 1940 or p_birth_year > extract(year from now())::int - 15) then
    raise exception 'Doğum yılı geçersiz';
  end if;
  if exists (select 1 from personnel where lower(email) = v_email and is_active) then
    raise exception 'Bu mail adresi zaten kayıtlı, giriş ekranından girin';
  end if;
  if exists (select 1 from personnel where auth_user_id = auth.uid()) then
    raise exception 'Bu telefon zaten bir personele bağlı';
  end if;
  -- Aynı mail ile başka telefondan bekleyen eski başvuru varsa yerini yenisi alır
  delete from registration_requests where status = 'bekliyor' and (auth_user_id = auth.uid() or lower(email) = v_email);
  insert into registration_requests (auth_user_id, email, full_name, phone, birth_year, department, note)
  values (auth.uid(), v_email, trim(p_full_name), trim(p_phone), p_birth_year,
          nullif(trim(coalesce(p_department, '')), ''), nullif(trim(coalesce(p_note, '')), ''))
  returning * into r;
  perform notify_admins('Yeni kayıt başvurusu',
    r.full_name || coalesce(' · ' || r.department, '') || ' uygulamaya kayıt oldu. Onaylamak için dokunun.',
    '/kayitlar');
  return r;
end $$;
grant execute on function submit_registration(text, text, text, int, text, text) to authenticated;

-- Bu telefonun son başvurusu (bekleme ekranı için)
create or replace function my_registration()
returns setof registration_requests
language sql stable security definer set search_path = public as $$
  select * from registration_requests where auth_user_id = auth.uid() order by created_at desc limit 1
$$;
grant execute on function my_registration() to authenticated;

-- Yönetici onayı: personel kaydı oluşur (mail pasif bir personeldeyse o kayıt güncellenip açılır) ve telefona bağlanır
create or replace function approve_registration(
  p_id int, p_role int, p_department text, p_supervisor_id int default null, p_team_id int default null)
returns int
language plpgsql security definer set search_path = public as $$
declare
  r registration_requests;
  pid int;
begin
  if coalesce(my_role(), 0) <> 1 then raise exception 'Yetkiniz yok'; end if;
  if p_role not in (1, 2, 3, 4) then raise exception 'Rol geçersiz'; end if;
  select * into r from registration_requests where id = p_id for update;
  if r.id is null or r.status <> 'bekliyor' then raise exception 'Başvuru bekleyen durumda değil'; end if;

  update personnel set auth_user_id = null where auth_user_id = r.auth_user_id;
  select id into pid from personnel where lower(email) = lower(r.email);
  if pid is null then
    insert into personnel (email, full_name, phone, birth_year, department, role, supervisor_id, team_id, auth_user_id)
    values (r.email, r.full_name, r.phone, r.birth_year, nullif(trim(coalesce(p_department, '')), ''), p_role,
            case when p_role = 3 then p_supervisor_id end, p_team_id, r.auth_user_id)
    returning id into pid;
  else
    update personnel
       set full_name = r.full_name, phone = r.phone, birth_year = r.birth_year,
           department = nullif(trim(coalesce(p_department, '')), ''), role = p_role,
           supervisor_id = case when p_role = 3 then p_supervisor_id end, team_id = p_team_id,
           is_active = true, auth_user_id = r.auth_user_id
     where id = pid;
  end if;

  update registration_requests
     set status = 'onaylandi', personnel_id = pid, decided_by = (me()).id, decided_at = now()
   where id = r.id;
  return pid;
end $$;
grant execute on function approve_registration(int, int, text, int, int) to authenticated;

create or replace function reject_registration(p_id int, p_reason text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(my_role(), 0) <> 1 then raise exception 'Yetkiniz yok'; end if;
  update registration_requests
     set status = 'reddedildi', reject_reason = nullif(trim(coalesce(p_reason, '')), ''),
         decided_by = (me()).id, decided_at = now()
   where id = p_id and status = 'bekliyor';
  if not found then raise exception 'Başvuru bekleyen durumda değil'; end if;
end $$;
grant execute on function reject_registration(int, text) to authenticated;
