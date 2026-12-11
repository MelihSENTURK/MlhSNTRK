// Önizleme derlemesinin (dist-demo) her ekranının telefon boyutunda ekran görüntüsünü alır.
// Kullanım: node scripts/screenshots.mjs <dist-klasörü> <çıktı-klasörü>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';

const [dist = 'dist-demo', out = 'screenshots'] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  try {
    const body = await readFile(join(dist, path));
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(200, { 'content-type': 'text/html' }).end(await readFile(join(dist, 'index.html')));
  }
}).listen(0);
const base = `http://localhost:${server.address().port}`;
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'tr-TR', timezoneId: 'Europe/Istanbul' });
const page = await ctx.newPage();
// Ekran görüntüleri hep aynı saatte: Çarşamba 13:00 (performans kartında çalışma oranı anlamlı görünsün)
await page.clock.setFixedTime(new Date('2026-12-09T13:00:00+03:00'));
page.on('dialog', (d) => d.accept());
page.on('pageerror', (e) => console.error('HATA', page.url(), e.stack?.split('\n').slice(0,4).join(' | ')));

const settle = () => page.waitForTimeout(900);
const seen = {};
async function shot(name) {
  await settle();
  // Dosya adı başlıktaki ekran numarasıyla başlar (giriş ekranı 1); aynı ekranın diğer halleri a, b, c...
  const no = (await page.locator('[data-testid="ekran-no"]').last().textContent({ timeout: 500 }).catch(() => '1')).trim();
  const k = (seen[no] = (seen[no] ?? -1) + 1);
  const file = `${no.padStart(2, '0')}${k ? String.fromCharCode(96 + k) : ''}-${name}.png`;
  await page.screenshot({ path: join(out, file), fullPage: false });
  // Uzun sayfalar için tam boy da al
  const h = await page.evaluate(() => Math.max(...[...document.querySelectorAll('div')].map((d) => d.scrollHeight)));
  if (h > 900) {
    await page.setViewportSize({ width: 390, height: Math.min(h + 120, 6000) });
    await settle();
    await page.screenshot({ path: join(out, file.replace('.png', '-tam.png')) });
    await page.setViewportSize({ width: 390, height: 844 });
  }
  console.log(file);
}
const go = async (path) => {
  await page.goto(base + path);
  await settle();
};
const click = (text) => page.getByText(text, { exact: true }).first().click();
async function loginAs(label) {
  await page.evaluate(() => localStorage.clear());
  await go('/giris');
  await click(label);
  await page.waitForTimeout(1200);
}

await go('/giris');
await shot('giris');
await page.getByPlaceholder('ornek@firma.com').fill('personel@demo.com');
await page.waitForTimeout(1200);
await shot('giris-mail-eslesti');
await click('Kod gönder');
await page.waitForTimeout(800);
await page.getByPlaceholder('123456').fill('482915');
await shot('giris-mail-kodu');
await click('Maili değiştir');
await page.getByPlaceholder('ornek@firma.com').fill('yonetici@demo.com');
await page.waitForTimeout(1200);
await click('Yönetici: şifreyle gir');
await shot('giris-yonetici-sifre');

// İlk giriş: mail listede yok -> kod -> kayıt formu (27) -> onay bekleniyor
await page.getByPlaceholder('ornek@firma.com').fill('yeni.personel@gmail.com');
await page.waitForTimeout(1200);
await shot('giris-mail-yok-kayit-ol');
await click('Kayıt için kod gönder');
await page.waitForTimeout(800);
await page.getByPlaceholder('123456').fill('730164');
await click('Doğrula ve kayıt formuna geç');
await page.waitForTimeout(1200);
const fields = page.locator('input:visible, textarea:visible');
await fields.nth(0).fill('Burak Yıldız');
await fields.nth(2).fill('0532 555 12 34');
await fields.nth(3).fill('1996');
await click('Kumlama');
await fields.nth(5).fill('Emre ustanın ekibinde kumlamacı');
await shot('kayit-formu');
await click('Kaydı gönder');
await page.waitForTimeout(1200);
await shot('kayit-onay-bekliyor');

// Personel
await loginAs('Personel');
await shot('personel-islerim-devam-eden-is');
await page.getByText(/İşlerim \(/).first().click();
await shot('personel-performansim-isler');
await page.getByLabel('Boya bilgisi').first().click();
await page.waitForTimeout(600);
await shot('personel-boya-bilgisi');
await click('Kapat');
await click('İşi bitir');
await page.waitForTimeout(600);
await page.getByPlaceholder('Ör. 12,5').fill('12,5');
await shot('personel-is-bitir-boya-miktari');
await click('Bitir');
await page.waitForTimeout(600);
await shot('personel-islerim-is-bitince');
await page.getByText(/^Talepler \(\d+\)$/).first().click();
await shot('personel-talepler');
await click('Malzeme talebi oluştur');
await shot('personel-malzeme-kategori');
await click('Ekipman');
await click('Tetik filtre');
await page.getByPlaceholder('0').fill('5');
await shot('personel-malzeme-urun-secili');
await go('/izin-talebi');
await shot('personel-izin-talebi');
await go('/aktivitelerim');
await shot('personel-aktivitelerim-isler');
await click('Malzeme');
await shot('personel-aktivitelerim-malzeme');
await click('Tiner');
await shot('personel-aktivitelerim-malzeme-tiner');
await click('İzin');
await click('Yıllık izin');
await shot('personel-aktivitelerim-izin-yillik');
await go('/malzeme-talebi');
await click('Proje boyası (teneke)');
await page.waitForTimeout(600);
await click('DS26-1110');
await click('Dış astar · Epoksi astar RAL 7035');
await click('½');
await shot('personel-boya-talebi');

// Postabaşı
await loginAs('Postabaşı');
await shot('postabasi-projeler');
await go('/talepler');
await shot('postabasi-talepler');
await go('/onaylar');
await shot('postabasi-onaylar');
await go('/proje/1');
await shot('postabasi-proje-adimlari');
await go('/ekibim');
await shot('postabasi-ekibim');
await click('Mehmet Kaya');
await shot('postabasi-ekibim-kisi-detay');
await click('Hafta');
await shot('postabasi-ekibim-hafta');

// Yönetici
await loginAs('Yönetici');
await shot('yonetici-yonetim');
await go('/kayitlar');
await shot('yonetici-kayit-onaylari');
await go('/onaylar?tur=malzeme');
await shot('yonetici-onaylar-malzeme');
await go('/onaylar?tur=izin');
await shot('yonetici-onaylar-izin');
await go('/proje/2');
await shot('yonetici-proje-adimlari');
await go('/yeni-proje');
await click('Kazan').catch(() => {});
await page.getByText('Kazan', { exact: true }).nth(1).click();
await page.getByText('5 · Arakat', { exact: true }).click();
await click('GE');
await shot('yonetici-yeni-proje');
await page.getByText('+', { exact: true }).first().click();
await shot('yonetici-yeni-proje-musteri-ekle');
await page.getByText('+', { exact: true }).first().click();
await page.getByText('Düzenle', { exact: true }).nth(1).click();
await shot('yonetici-yeni-proje-urun-duzenle');
// Yeni ürün ekle, şablonu boş ürün için şablon ekranına geç
await page.getByText('+', { exact: true }).nth(1).click();
await page.getByLabel?.('Yeni ürün adı');
await page.locator('input').last().fill('Depo');
await click('Ekle');
await page.waitForTimeout(800);
await shot('yonetici-yeni-proje-yeni-urun');
await click('Depo için adım şablonu ekle');
await shot('yonetici-sablon-bos-urun');
await go('/sablonlar?musteri=1');
await shot('yonetici-sablonlar-musteri');
await click('+ Adım ekle');
await click('Astar');
await click('Astar Rötuş');
await shot('yonetici-sablon-adim-ekle');
await go('/sablonlar?musteri=2');
await shot('yonetici-sablon-musteri-bos');
await click('Düzenle');
await shot('yonetici-sablon-urun-duzenle');
await go('/personeller');
await shot('yonetici-personel-listesi');
await go('/malzeme-talebi');
await click('Kişisel koruyucu');
await shot('yonetici-malzeme-talebi');
await go('/personel-duzenle?id=3');
await shot('yonetici-personel-duzenle');
await go('/personel-duzenle?id=3&sekme=izin');
await shot('yonetici-personel-izin');
await go('/vardiyalar');
await shot('yonetici-vardiyalar');
await click('2. vardiya · gündüz 08-16');
await shot('yonetici-vardiyalar-acik');
await go('/raporlar');
await shot('yonetici-vardiya-raporlari');
await click('1. vardiya · gece 00-08');
await shot('yonetici-vardiya-raporu-kirilim');
await go('/raporlar');
await click('Ay');
await shot('yonetici-vardiya-raporu-ay');
await go('/personel-duzenle');
await shot('yonetici-personel-ekle');
await go('/proje/1');
await click('Kazan');
await shot('proje-adimlari-kazan-acik');
await click('+ Boya ihtiyacı ekle');
await page.waitForTimeout(800);
await click('Arakat 2');
await page.getByText('Epoksi arakat MIO', { exact: true }).last().click();
await page.getByPlaceholder('200').fill('100');
await page.getByPlaceholder('10').fill('4');
await shot('proje-boya-ihtiyaci-ekle');

// Mesai akışı
await go('/mesai');
await shot('yonetici-mesai-listesi');
await go('/mesai/2');
await shot('yonetici-mesai-onay');
await go('/mesai-rapor');
await shot('yonetici-mesai-raporu');
await go('/mesai-rapor');
await click('Mehmet Kaya');
await shot('yonetici-mesai-raporu-kisi');
await go('/stok/15');
await shot('yonetici-stok-boya-bilgileri');
await go('/ekipler');
await shot('yonetici-ekipler');
await click('Resmi tatiller (8)');
await shot('yonetici-resmi-tatiller');
await click('Molalar');
await shot('yonetici-molalar');
await loginAs('Ustabaşı');
await shot('ustabasi-ana-ekran');
await go('/stok');
await shot('ustabasi-stok');
await go('/stok/giris?malzeme=15');
await shot('ustabasi-depo-girisi');
await go('/stok/14');
await shot('ustabasi-stok-detay');
await go('/mesai');
await shot('ustabasi-mesai-listesi');
await go('/mesai/2');
await shot('ustabasi-mesai-onay');
await go('/mesailerim');
await shot('ustabasi-mesailerim');
await loginAs('Postabaşı');
await go('/mesailerim');
await shot('postabasi-mesailerim');
await go('/mesai');
await shot('postabasi-mesai-listesi');
await page.getByText(/^(Ekim|Kasım|Aralık) 2026$/).first().click({ timeout: 3000 }).catch(() => {});
await shot('postabasi-mesai-gecmis-acik');
await go('/mesai/3');
await click('+ Personel ekle');
await page.waitForTimeout(600);
await shot('postabasi-mesai-personel-ekle');
await go('/mesai/yeni');
await click('16:00-20:00 (2. vardiya)');
await click('● DS26-1110').catch(() => {});
await click('Kazan').catch(() => {});
await click('Boya').catch(() => {});
await shot('postabasi-yeni-mesai');
await go('/mesai/1');
await shot('postabasi-mesai-baslangic');
await go('/mesai/4');
await shot('postabasi-mesai-cikis');
await go('/mesai/5');
await shot('postabasi-mesai-kapandi');
await loginAs('Personel');
await shot('personel-mesai-daveti');
await go('/mesai/1');
await shot('personel-mesai-detay');
await go('/mesailerim');
await shot('personel-mesailerim');

await browser.close();
server.close();
