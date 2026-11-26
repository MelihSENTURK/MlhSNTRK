# Saha Takip

Boyahane saha ekipleri için mobil uygulama (Android / iOS).

- **Uygulama:** Expo (React Native)
- **Veritabanı:** Supabase (PostgreSQL)
- **Raporlama:** Power BI / Excel, Supabase'e PostgreSQL bağlantısıyla

## Roller

| Rol | Kim | Yetki |
|---|---|---|
| 1 | Yönetici | Her şeyi ekler, siler, düzeltir; talepleri son onaylar |
| 2 | Postabaşı / Formen | Açık projelerin adımlarını başlatır, bitirir; ekibinin taleplerini onaylar |
| 3 | Personel | Sadece aktif adımları görür, işe başlar/bitirir, malzeme ve izin talebi açar |

## Kurallar

- Personelin aynı anda yalnızca bir açık işi olabilir. Yeni işe başlamak için önce mevcut işini bitirmesi gerekir.
- Proje adımları, yöneticinin seçtiği ürün ve adım gruplarından üretilir. Grup 1 her projeye otomatik eklenir.
- Talepler: Personel → Postabaşı onayı → Yönetici onayı.

## Klasörler

- `supabase/migrations/` veritabanı şeması
