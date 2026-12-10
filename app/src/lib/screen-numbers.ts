/**
 * Her ekranın sabit numarası. Önizlemede başlığın soluna yazılır ("14 Yönetim" gibi);
 * böylece geri bildirimde ekran numarayla söylenebilir. Ekran görüntüsü dosyaları da bu numarayla başlar.
 */
export const SCREEN_NO: Record<string, number> = {
  giris: 1,
  personel: 2,
  'malzeme-talebi': 3,
  'izin-talebi': 4,
  aktivitelerim: 5,
  formen: 6,
  onaylar: 7,
  'proje/[id]': 8,
  yonetici: 9,
  'yeni-proje': 10,
  sablonlar: 11,
  personeller: 12,
  'personel-duzenle': 13,
  vardiyalar: 14,
  ekibim: 15,
  raporlar: 16,
  'mesai/index': 17,
  'mesai/yeni': 18,
  'mesai/[id]': 19,
  'mesai-rapor': 20,
  ekipler: 21,
  mesailerim: 22,
  'stok/index': 23,
  'stok/giris': 24,
  'stok/[id]': 25,
  talepler: 26,
  kayit: 27,
  kayitlar: 28,
};
