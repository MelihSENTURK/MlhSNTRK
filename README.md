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

## Malzeme kataloğu ve kim neyi görür

- `material_categories`: kategoriler (Zımpara, Kişisel koruyucu, Maskeleme, Ekipman ...)
- `materials`: ürün, birim (`unit`), kategori, sıra, aktif/pasif
- `material_visibility`: her satır bir ürünü bir gruba açar. Dolu sütunların hepsi kişiye uymalı, boş sütun "fark etmez":
  `role` (1/2/3), `department`, `title` (personel kartındaki "Görev / ekip", ör. Boyacı, Rötuş). Tüm sütunlar boşsa ürün herkese açıktır.
  Hiç satırı olmayan ürünü yalnızca yönetici görür.

## Klasörler

- `supabase/migrations/` veritabanı şeması (sırayla Supabase SQL Editor'de çalıştırılır)
- `app/` mobil uygulama (Expo, React Native)

## Uygulamayı çalıştırma

```bash
cd app
cp .env.example .env   # EXPO_PUBLIC_SUPABASE_ANON_KEY değerini doldurun
npm install
npx expo start         # telefonda Expo Go ile QR kodu okutun
```

## Tarayıcı önizlemesi

Uygulamanın tüm ekranları, APK kurmadan tarayıcıda örnek veriyle denenebilir. Giriş ekranındaki
"Önizleme modu" kartından Yönetici, Postabaşı ya da Personel seçilir. Önizleme gerçek veritabanına bağlanmaz.

```bash
cd app
npm run web:demo      # saha-takip-onizleme.html (tek dosya, tarayıcıda açılır)
npm run screenshots   # screenshots/ klasörüne her ekranın telefon boyutunda görüntüsü
```

GitHub'da her push'ta "Web önizleme" iş akışı aynı dosyayı ve ekran görüntülerini Actions sekmesinde
çıktı olarak ekler. Android APK derlemesi bundan etkilenmez.

## Ekranlar

| Ekran | Rol | İş |
|---|---|---|
| Giriş | Herkes | Mail listede varsa ad soyad ve departman görünür, "Giriş yap" aktif olur. Yönetici ayrıca şifresini girer (Supabase > Authentication > Users). Bir kişi aynı anda tek cihazda açık kalır. |
| İşlerim | 3 | Devam eden iş, aktif adımlar, Başla / İşi bitir |
| Projeler | 2 | Açık projeler, şu an çalışanlar, onay bekleyen talepler |
| Yönetim | 1 | Projeler, yeni proje, personel, son onaylar |
| Proje adımları | 1, 2 | Ürün bazında adımlar, Başlat / Bitir |
| Yeni proje | 1 | Ürün ve adım grubu seçimi, adım önizlemesi |
| Personel | 1 | Ekle, düzenle, mail, yetki, postabaşı, vardiya |
| Malzeme / İzin talebi | Herkes | Talep oluşturma. Malzemede önce kategori, sonra ürün seçilir, birim üründen gelir. Sonuçlanmamış talepler ana ekranda ilgili butonun altında listelenir. |
| Onaylar | 1, 2 | Onayla / reddet |
