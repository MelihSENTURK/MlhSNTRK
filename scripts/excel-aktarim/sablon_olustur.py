"""BAYSAN Saha Takip - Excel aktarım şablonunu üretir.
Kullanım: python sablon_olustur.py cikti.xlsx
"""
import sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter

F = 'Arial'
HEAD = PatternFill('solid', fgColor='1F4E78')
NOTE = PatternFill('solid', fgColor='DDEBF7')
EX = PatternFill('solid', fgColor='EDEDED')
INPUT = PatternFill('solid', fgColor='FFF2CC')
thin = Side(style='thin', color='BFBFBF')
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
LAST = 500  # doldurulabilir son satır

ROLES = ['Yönetici', 'Postabaşı', 'Personel', 'Ustabaşı']
TEAMS = ['Gündüz ekibi', 'A ekibi', 'B ekibi', 'C ekibi']
DEPTS = ['Boya', 'Kalite', 'Mekanik', 'Planlama']
GROUPS = ['Müşteri Kontrol', 'Çinko', 'İç astar', 'Arakat', 'Arakat 2', 'Stripe Coat', 'Sonkat']
COATS = ['İç astar', 'Dış astar', 'Arakat', 'Arakat 2', 'Son kat']
PRODUCTS = 'Kazan, Kapak, Depo, Boru, Aksesuar, Dom, Soğutma, Seyyar, Çelik'

# (başlık, not, örnek, genişlik, zorunlu)
SHEETS = {
    'Personel': [
        ('ID', 'Mevcut takip ID (varsa). Boşsa yeni ID verilir', 105, 8, False),
        ('Ad Soyad', 'full_name', 'Ahmet Yılmaz', 24, True),
        ('E-posta', 'Girişte kullanılan mail (benzersiz)', 'ahmet.yilmaz@baysan.com.tr', 30, False),
        ('Departman', 'department: Boya, Kalite, Mekanik, Planlama...', 'Boya', 14, False),
        ('Görev / ekip', 'title: Boyacı, Rötuş... (malzeme görünürlüğü buna bakar)', 'Boyacı', 16, False),
        ('Rol', 'Yönetici / Postabaşı / Ustabaşı / Personel', 'Personel', 13, True),
        ('Postabaşı', 'Talepleri onaylayan kişi: ad soyad veya ID', 'Mehmet Kaya', 20, False),
        ('Ekip', 'Gündüz ekibi / A ekibi / B ekibi / C ekibi', 'A ekibi', 14, False),
        ('Yıllık izin (gün)', 'Boşsa 14', 14, 15, False),
        ('Aktif', 'Evet / Hayır (boşsa Evet)', 'Evet', 9, False),
    ],
    'Projeler': [
        ('Proje kodu', 'code (benzersiz)', 'DS26-1110', 14, True),
        ('Müşteri', 'Yoksa otomatik eklenir', 'GE', 16, True),
        ('Markalama', 'marking', 'P0368/02', 14, False),
        ('Tip', 'Kazan / Çelik', 'Kazan', 9, False),
        ('Boya sistemi', 'paint_system (serbest yazı)', 'C5-M', 16, False),
        ('Plan başlangıç', 'Tarih (GG.AA.YYYY)', '01.12.2026', 14, False),
        ('Plan bitiş', 'Tarih (GG.AA.YYYY)', '20.12.2026', 14, False),
        ('Ürünler', 'Virgülle: ' + PRODUCTS, 'Kazan, Kapak', 18, True),
    ] + [(g, 'Bu adım grubu varsa X', 'X' if g in ('Çinko', 'Arakat', 'Sonkat') else None, 10, False) for g in GROUPS] + [
        ('Durum', 'Açık / Tamamlandı / İptal (boşsa Açık)', 'Açık', 12, False),
    ],
    'Boyalar': [
        ('Boya adı', 'Katalogdaki boya adı (benzersiz)', 'Jotun Penguard Primer RAL7035', 32, True),
        ('Birim', 'lt / kg', 'lt', 8, True),
        ('Kritik stok', 'Altına düşünce uyarı (boş olabilir)', 100, 12, False),
        ('Mevcut stok', 'Açılış stoğu; depo girişi olarak yazılır', 340, 12, False),
        ('Parti no', 'lot (isteğe bağlı)', 'L24-0915', 12, False),
        ('Son kullanma', 'Tarih (isteğe bağlı)', '30.06.2027', 13, False),
    ],
    'Proje boyaları': [
        ('Proje kodu', 'Projeler sayfasındaki veya uygulamadaki kod', 'DS26-1110', 14, True),
        ('Kat', ' / '.join(COATS), 'Dış astar', 12, True),
        ('Boya adı', 'Boyalar sayfasındaki ad', 'Jotun Penguard Primer RAL7035', 32, True),
        ('Toplam miktar', 'lt veya kg (boyanın birimiyle)', 80, 14, True),
        ('Teneke sayısı', 'Kaç teneke (boş olabilir)', 4, 13, False),
    ],
}

def dv(ws, col, options_or_formula, strict=True):
    f = options_or_formula if options_or_formula.startswith('=') else '"' + options_or_formula + '"'
    v = DataValidation(type='list', formula1=f, allow_blank=True, showErrorMessage=strict)
    if strict:
        v.errorTitle, v.error = 'Geçersiz değer', 'Listeden seçin.'
    ws.add_data_validation(v)
    v.add(f'{col}4:{col}{LAST}')

def build(path):
    wb = Workbook()
    info = wb.active
    info.title = 'Nasıl doldurulur'
    lines = [
        ('BAYSAN Saha Takip — veri aktarım şablonu', True),
        ('', False),
        ('1. Her sayfada 1. satır başlık, 2. satır açıklama, 3. satır (gri) örnektir ve aktarılmaz.', False),
        ('2. Verilerinizi 4. satırdan başlayarak sarı hücrelere yazın. * işaretli sütunlar zorunludur.', False),
        ('3. Sütun ekleyip silmeyin, başlıkları değiştirmeyin. Kullanmadığınız sayfayı boş bırakın.', False),
        ('4. Bağlantılar ID yerine adla kurulur: Postabaşı = ad soyad (veya ID), Ekip/Müşteri/Ürün/Boya = adı.', False),
        ('5. Aynı kayıt tekrar aktarılırsa güncellenir (personel: ID > e-posta > ad soyad; proje: kod; boya: ad).', False),
        ('6. Projede adımlar, ürünler ve X ile işaretlenen adım gruplarından yalnız yeni projelerde otomatik oluşturulur.', False),
        ('7. Proje boyaları sayfası, o projenin aynı kat + boya satırını günceller; yoksa ekler.', False),
        ('8. Mevcut stok, açılış depo girişi olarak yazılır; ikinci aktarımda aynı boyaya tekrar eklenmez.', False),
        ('', False),
        ('Listeler', True),
        ('Rol: ' + ', '.join(ROLES), False),
        ('Ekip: ' + ', '.join(TEAMS), False),
        ('Ürünler: ' + PRODUCTS, False),
        ('Adım grupları (Genel her projede var): ' + ', '.join(GROUPS), False),
        ('Boya katları: ' + ', '.join(COATS), False),
    ]
    for i, (t, b) in enumerate(lines, 1):
        c = info.cell(i, 1, t)
        c.font = Font(name=F, bold=b, size=14 if i == 1 else 11)
    info.column_dimensions['A'].width = 110

    for name, cols in SHEETS.items():
        ws = wb.create_sheet(name)
        for j, (h, note, ex, w, req) in enumerate(cols, 1):
            L = get_column_letter(j)
            c = ws.cell(1, j, h + (' *' if req else '')); c.font = Font(name=F, bold=True, color='FFFFFF'); c.fill = HEAD
            c.alignment = Alignment(vertical='center', wrap_text=True)
            c = ws.cell(2, j, note); c.font = Font(name=F, size=8, italic=True, color='404040'); c.fill = NOTE
            c.alignment = Alignment(wrap_text=True, vertical='top')
            c = ws.cell(3, j, ex); c.font = Font(name=F, italic=True, color='808080'); c.fill = EX
            ws.column_dimensions[L].width = w
            for r in range(4, 54):
                cc = ws.cell(r, j); cc.fill = INPUT; cc.border = BOX; cc.font = Font(name=F)
            for r in range(1, 4):
                ws.cell(r, j).border = BOX
        ws.row_dimensions[1].height = 30
        ws.row_dimensions[2].height = 42
        ws.freeze_panes = 'B4' if name != 'Nasıl doldurulur' else None

    p = wb['Personel']
    dv(p, 'D', ','.join(DEPTS), strict=False)
    dv(p, 'F', ','.join(ROLES)); dv(p, 'H', ','.join(TEAMS)); dv(p, 'J', 'Evet,Hayır')
    pr = wb['Projeler']
    dv(pr, 'D', 'Kazan,Çelik')
    for k in range(len(GROUPS)):
        dv(pr, get_column_letter(9 + k), 'X')
    dv(pr, get_column_letter(9 + len(GROUPS)), 'Açık,Tamamlandı,İptal')
    for col in ('F', 'G'):
        for r in range(4, LAST + 1):
            pr[f'{col}{r}'].number_format = 'DD.MM.YYYY'
    b = wb['Boyalar']
    dv(b, 'B', 'lt,kg')
    for r in range(4, LAST + 1):
        b[f'F{r}'].number_format = 'DD.MM.YYYY'
    pp = wb['Proje boyaları']
    dv(pp, 'A', f"=Projeler!$A$4:$A${LAST}", strict=False)
    dv(pp, 'B', ','.join(COATS))
    dv(pp, 'C', f"=Boyalar!$A$4:$A${LAST}", strict=False)
    wb.save(path)

if __name__ == '__main__':
    build(sys.argv[1] if len(sys.argv) > 1 else 'baysan-veri-aktarim-sablonu.xlsx')
