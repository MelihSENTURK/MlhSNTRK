-- Personel mail adresi sonradan girilebilsin (unique kalır, birden fazla boş değere izin verir)
alter table personnel alter column email drop not null;

-- Yönetici hesabı
insert into personnel (email, full_name, department, role)
values ('melihsenturk88@gmail.com', 'Melih ŞENTÜRK', 'Yönetim', 1)
on conflict (email) do update set role = 1, is_active = true;

-- Mail adresleri büyük/küçük harf duyarsız eşleşsin
create unique index if not exists personnel_email_lower on personnel (lower(email));
