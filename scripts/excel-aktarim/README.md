# Excel'den veri aktarımı

Personel, proje, boya kataloğu (açılış stoğuyla) ve proje boya ihtiyaçlarını Excel'den Supabase'e aktarır.

1. Şablon: `python sablon_olustur.py baysan-veri-aktarim-sablonu.xlsx`
2. Sarı hücreleri 4. satırdan itibaren doldurun (3. satır örnektir, aktarılmaz).
3. SQL üret: `python excel_to_sql.py dolu.xlsx > aktar.sql`
   Excel'de hata varsa satır numarasıyla listelenir, SQL üretilmez.
4. `aktar.sql` içeriğini Supabase > SQL Editor'e yapıştırıp çalıştırın. Tek işlemdir:
   bilinmeyen ürün/ekip/boya gibi bir hata olursa hiçbir şey yazılmaz.

Tekrar çalıştırmak güvenlidir: personel ID > e-posta > ad soyad ile, proje koduyla, boya adıyla eşleşip
güncellenir. Proje adımları yalnız henüz adımı olmayan projelerde `create_project_steps` ile üretilir.
Açılış stoğu bir boyaya bir kez yazılır (not: "Excel açılış stoğu").
