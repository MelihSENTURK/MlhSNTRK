-- Personel mail adresi sonradan girilebilsin (unique kalır, birden fazla boş değere izin verir)
alter table personnel alter column email drop not null;

-- Yönetici hesabı
insert into personnel (email, full_name, department, role)
values ('melihsenturk88@gmail.com', 'Melih ŞENTÜRK', 'Yönetim', 1)
on conflict (email) do update set role = 1, is_active = true;

-- Mail adresleri büyük/küçük harf duyarsız eşleşsin
create unique index if not exists personnel_email_lower on personnel (lower(email));

-- Giriş yapan kullanıcıyı mail adresine göre personel kaydına bağlar.
-- (Personel, kullanıcı hesabı açıldıktan sonra eklenirse tetikleyici çalışmaz; uygulama her girişte bunu çağırır.)
create or replace function link_me() returns personnel
language plpgsql security definer set search_path = public as $$
declare r personnel;
begin
  update personnel set auth_user_id = auth.uid()
   where lower(email) = lower(auth.jwt() ->> 'email') and auth_user_id is null and auth.uid() is not null;
  select * into r from personnel where auth_user_id = auth.uid() and is_active;
  return r;
end $$;
