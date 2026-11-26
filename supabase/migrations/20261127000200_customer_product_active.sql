-- Yeni proje ekranında müşteri ve ürün listeden seçilir; "+" ile eklenir, "Düzenle" ile listeden çıkarılır.
-- Çıkarılan kayıt silinmez, pasife alınır (eski projeler ve adım şablonları bozulmaz).
alter table customers add column if not exists is_active boolean not null default true;
alter table products  add column if not exists is_active boolean not null default true;
