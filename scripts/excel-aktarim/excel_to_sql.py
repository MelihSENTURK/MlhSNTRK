"""BAYSAN Saha Takip - doldurulmuş Excel şablonunu Supabase SQL'ine çevirir.

Kullanım:  python excel_to_sql.py dolu-sablon.xlsx > aktar.sql
Çıkan SQL tek bir işlemdir (begin/commit): Supabase > SQL Editor'e yapıştırıp Run.
Bir hata olursa (ör. bilinmeyen ürün adı) hiçbir şey yazılmaz, mesajda satır yazar.
Aynı dosya tekrar çalıştırılırsa kayıtlar güncellenir, çift kayıt oluşmaz.
"""
import sys
import datetime as dt
from openpyxl import load_workbook

FIRST_ROW = 4  # 1 başlık, 2 açıklama, 3 örnek
ROLES = {'yönetici': 1, 'yonetici': 1, 'postabaşı': 2, 'postabasi': 2, 'formen': 2,
         'personel': 3, 'ustabaşı': 4, 'ustabasi': 4}
GROUPS = ['Müşteri Kontrol', 'Çinko', 'İç astar', 'Arakat', 'Arakat 2', 'Stripe Coat', 'Sonkat']
COATS = ['İç astar', 'Dış astar', 'Arakat', 'Arakat 2', 'Son kat']
STATUS = {'açık': 'acik', 'acik': 'acik', 'tamamlandı': 'tamamlandi', 'tamamlandi': 'tamamlandi', 'iptal': 'iptal'}
errors = []


def q(v):
    """SQL literal."""
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return repr(v)
    if isinstance(v, (dt.date, dt.datetime)):
        return "'" + v.strftime('%Y-%m-%d') + "'"
    return "'" + str(v).replace("'", "''") + "'"


def text(v):
    if v is None:
        return None
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    s = str(v).strip()
    return s or None


def num(v, where):
    if v is None or str(v).strip() == '':
        return None
    try:
        return float(str(v).replace(',', '.')) if not isinstance(v, (int, float)) else v
    except ValueError:
        errors.append(f'{where}: sayı değil: {v!r}')


def date(v, where):
    if v is None or str(v).strip() == '':
        return None
    if isinstance(v, (dt.date, dt.datetime)):
        return v
    for f in ('%d.%m.%Y', '%d/%m/%Y', '%Y-%m-%d', '%d.%m.%y'):
        try:
            return dt.datetime.strptime(str(v).strip(), f)
        except ValueError:
            pass
    errors.append(f'{where}: tarih anlaşılamadı: {v!r}')


def rows(wb, name):
    if name not in wb.sheetnames:
        return
    ws = wb[name]
    head = [text(c.value) for c in ws[1]]
    head = [h.rstrip(' *') if h else h for h in head]
    for r in ws.iter_rows(min_row=FIRST_ROW, values_only=True):
        if all(text(v) is None for v in r):
            continue
        yield ws.title, dict(zip(head, r)), None


def values(rows_):
    return ',\n  '.join('(' + ', '.join(q(v) for v in r) + ')' for r in rows_)


def main(path):
    wb = load_workbook(path, data_only=True)
    out = ['-- Excel aktarımı: ' + path.split('/')[-1], 'begin;', '']
    line = {}

    # ---------- Personel ----------
    pers = []
    for i, (sh, r, _) in enumerate(rows(wb, 'Personel')):
        w = f'Personel satır {FIRST_ROW + i}'
        name = text(r.get('Ad Soyad'))
        if not name:
            errors.append(f'{w}: Ad Soyad boş'); continue
        role = ROLES.get((text(r.get('Rol')) or 'personel').lower())
        if role is None:
            errors.append(f'{w}: bilinmeyen rol {r.get("Rol")!r}'); continue
        pid = num(r.get('ID'), w)
        email = text(r.get('E-posta'))
        aktif = (text(r.get('Aktif')) or 'Evet').lower() not in ('hayır', 'hayir', 'h', 'no', '0')
        pers.append((FIRST_ROW + i, int(pid) if pid else None, name, email.lower() if email else None,
                     text(r.get('Departman')), text(r.get('Görev / ekip')), role,
                     text(r.get('Postabaşı')), text(r.get('Ekip')),
                     num(r.get('Yıllık izin (gün)'), w), aktif))
    if pers:
        out += ['-- ===== Personel =====',
                'create temp table imp_p (satir int, id int, full_name text, email text, department text, title text,'
                ' role smallint, supervisor text, team text, leave numeric, is_active boolean, pid int) on commit drop;',
                'insert into imp_p (satir, id, full_name, email, department, title, role, supervisor, team, leave, is_active) values\n  '
                + values(pers) + ';',
                """do $$ declare x record; begin
  for x in select satir, team from imp_p where team is not null and not exists (select 1 from teams t where lower(t.name) = lower(team)) loop
    raise exception 'Personel satır %: bilinmeyen ekip "%"', x.satir, x.team; end loop;
end $$;""",
                '-- eşleştirme: ID > e-posta > ad soyad',
                'update imp_p i set pid = i.id where i.id is not null;',
                'update imp_p i set pid = p.id from personnel p where i.pid is null and i.email is not null and lower(p.email) = i.email;',
                'update imp_p i set pid = p.id from personnel p where i.pid is null and lower(p.full_name) = lower(i.full_name);',
                """insert into personnel (id, full_name, email, department, title, role, is_active)
  select pid, full_name, email, department, title, role, is_active from imp_p where pid is not null
  on conflict (id) do nothing;""",
                """with n as (
  insert into personnel (full_name, email, department, title, role, is_active)
  select full_name, email, department, title, role, is_active from imp_p where pid is null order by satir
  returning id, full_name)
update imp_p i set pid = n.id from n where i.pid is null and i.full_name = n.full_name;""",
                "select setval(pg_get_serial_sequence('personnel','id'), (select max(id) from personnel));",
                """update personnel p set full_name = i.full_name, email = coalesce(i.email, p.email),
       department = coalesce(i.department, p.department), title = coalesce(i.title, p.title),
       role = i.role, is_active = i.is_active, annual_leave_days = coalesce(i.leave, p.annual_leave_days),
       team_id = coalesce((select t.id from teams t where lower(t.name) = lower(i.team)), p.team_id)
  from imp_p i where p.id = i.pid;""",
                """do $$ declare x record; s int; begin
  for x in select * from imp_p where supervisor is not null loop
    if x.supervisor ~ '^[0-9]+$' then s := x.supervisor::int;
    else select id into s from personnel where lower(full_name) = lower(x.supervisor) limit 1; end if;
    if s is null or not exists (select 1 from personnel where id = s) then
      raise exception 'Personel satır %: postabaşı bulunamadı "%"', x.satir, x.supervisor; end if;
    update personnel set supervisor_id = s where id = x.pid;
  end loop;
end $$;""", '']

    # ---------- Müşteriler + Projeler ----------
    prj = []
    for i, (sh, r, _) in enumerate(rows(wb, 'Projeler')):
        w = f'Projeler satır {FIRST_ROW + i}'
        code = text(r.get('Proje kodu'))
        cust = text(r.get('Müşteri'))
        prods = [p.strip() for p in (text(r.get('Ürünler')) or '').replace(';', ',').split(',') if p.strip()]
        if not code or not cust or not prods:
            errors.append(f'{w}: Proje kodu, Müşteri ve Ürünler zorunlu'); continue
        tip = text(r.get('Tip'))
        if tip and tip not in ('Kazan', 'Çelik'):
            errors.append(f'{w}: Tip Kazan veya Çelik olmalı'); continue
        st = STATUS.get((text(r.get('Durum')) or 'Açık').lower())
        if not st:
            errors.append(f'{w}: bilinmeyen durum {r.get("Durum")!r}'); continue
        groups = [g for g in GROUPS if text(r.get(g))]
        prj.append((FIRST_ROW + i, code, cust, text(r.get('Markalama')), tip, text(r.get('Boya sistemi')),
                    date(r.get('Plan başlangıç'), w), date(r.get('Plan bitiş'), w), st,
                    '{' + ','.join('"' + p + '"' for p in prods) + '}', '{' + ','.join('"' + g + '"' for g in groups) + '}'))
    if prj:
        out += ['-- ===== Projeler =====',
                'create temp table imp_pr (satir int, code text, customer text, marking text, p_type text, paint_system text,'
                ' plan_start date, plan_finish date, status text, products text[], groups text[]) on commit drop;',
                'insert into imp_pr values\n  ' + values(prj) + ';',
                """do $$ declare x record; begin
  for x in select satir, u.p from imp_pr, unnest(products) u(p)
            where not exists (select 1 from products where lower(name) = lower(u.p)) loop
    raise exception 'Projeler satır %: bilinmeyen ürün "%"', x.satir, x.p; end loop;
  for x in select satir, u.g from imp_pr, unnest(groups) u(g)
            where not exists (select 1 from step_groups where lower(name) = lower(u.g)) loop
    raise exception 'Projeler satır %: veritabanında adım grubu yok "%"', x.satir, x.g; end loop;
end $$;""",
                'insert into customers (name) select distinct customer from imp_pr i'
                ' where not exists (select 1 from customers c where lower(c.name) = lower(i.customer));',
                """insert into projects (code, customer_id, marking, p_type, paint_system, plan_start, plan_finish, status)
  select i.code, (select id from customers c where lower(c.name) = lower(i.customer) limit 1),
         i.marking, i.p_type, i.paint_system, i.plan_start, i.plan_finish, i.status from imp_pr i
  on conflict (code) do update set customer_id = excluded.customer_id,
     marking = coalesce(excluded.marking, projects.marking), p_type = coalesce(excluded.p_type, projects.p_type),
     paint_system = coalesce(excluded.paint_system, projects.paint_system),
     plan_start = coalesce(excluded.plan_start, projects.plan_start),
     plan_finish = coalesce(excluded.plan_finish, projects.plan_finish), status = excluded.status;""",
                '-- adımlar yalnız henüz adımı olmayan projelerde üretilir',
                """select i.code, create_project_steps(p.id,
         array(select pr.id from products pr where lower(pr.name) in (select lower(u) from unnest(i.products) u)),
         array(select g.id from step_groups g where lower(g.name) in (select lower(u) from unnest(i.groups) u))) as adim_sayisi
  from imp_pr i join projects p on p.code = i.code
 where not exists (select 1 from project_steps s where s.project_id = p.id);""", '']

    # ---------- Boyalar ----------
    paints = []
    for i, (sh, r, _) in enumerate(rows(wb, 'Boyalar')):
        w = f'Boyalar satır {FIRST_ROW + i}'
        name, unit = text(r.get('Boya adı')), text(r.get('Birim'))
        if not name or not unit:
            errors.append(f'{w}: Boya adı ve Birim zorunlu'); continue
        paints.append((FIRST_ROW + i, name, unit, num(r.get('Kritik stok'), w), num(r.get('Mevcut stok'), w),
                       text(r.get('Parti no')), date(r.get('Son kullanma'), w)))
    if paints:
        out += ['-- ===== Boyalar (Boya kategorisi) =====',
                'create temp table imp_b (satir int, name text, unit text, min_stock numeric, stock numeric, lot text, expiry date) on commit drop;',
                'insert into imp_b values\n  ' + values(paints) + ';',
                "insert into material_categories (name, sort_order) values ('Boya', 0) on conflict (name) do nothing;",
                """insert into materials (name, unit, min_stock, category_id, is_active)
  select name, unit, min_stock, (select id from material_categories where name = 'Boya'), true from imp_b
  on conflict (name) do update set unit = excluded.unit, min_stock = coalesce(excluded.min_stock, materials.min_stock),
     category_id = excluded.category_id, is_active = true;""",
                '-- açılış stoğu (aynı boyaya ikinci kez yazılmaz)',
                """insert into stock_movements (material_id, quantity, kind, lot, expiry, note)
  select m.id, i.stock, 'giris', i.lot, i.expiry, 'Excel açılış stoğu' from imp_b i join materials m on m.name = i.name
   where coalesce(i.stock, 0) <> 0
     and not exists (select 1 from stock_movements s where s.material_id = m.id and s.note = 'Excel açılış stoğu');""", '']

    # ---------- Proje boyaları ----------
    pp = []
    for i, (sh, r, _) in enumerate(rows(wb, 'Proje boyaları')):
        w = f'Proje boyaları satır {FIRST_ROW + i}'
        code, coat, mat = text(r.get('Proje kodu')), text(r.get('Kat')), text(r.get('Boya adı'))
        qty = num(r.get('Toplam miktar'), w)
        if not code or not coat or not mat or not qty:
            errors.append(f'{w}: Proje kodu, Kat, Boya adı ve Toplam miktar zorunlu'); continue
        if coat not in COATS:
            errors.append(f'{w}: Kat şunlardan biri olmalı: {", ".join(COATS)}'); continue
        pp.append((FIRST_ROW + i, code, coat, mat, qty, num(r.get('Teneke sayısı'), w)))
    if pp:
        out += ['-- ===== Proje boyaları =====',
                'create temp table imp_pp (satir int, code text, coat text, material text, quantity numeric, cans numeric) on commit drop;',
                'insert into imp_pp values\n  ' + values(pp) + ';',
                """do $$ declare x record; begin
  for x in select * from imp_pp i where not exists (select 1 from projects p where p.code = i.code) loop
    raise exception 'Proje boyaları satır %: proje bulunamadı "%"', x.satir, x.code; end loop;
  for x in select * from imp_pp i where not exists (select 1 from materials m where lower(m.name) = lower(i.material)) loop
    raise exception 'Proje boyaları satır %: boya bulunamadı "%" (önce Boyalar sayfasına ekleyin)', x.satir, x.material; end loop;
end $$;""",
                """update project_paints pp set quantity = i.quantity, cans = i.cans
  from imp_pp i join projects p on p.code = i.code join materials m on lower(m.name) = lower(i.material)
 where pp.project_id = p.id and pp.coat = i.coat and pp.material_id = m.id;""",
                """insert into project_paints (project_id, coat, material_id, quantity, cans, sort_order)
  select p.id, i.coat, m.id, i.quantity, i.cans, i.satir
    from imp_pp i join projects p on p.code = i.code join materials m on lower(m.name) = lower(i.material)
   where not exists (select 1 from project_paints x where x.project_id = p.id and x.coat = i.coat and x.material_id = m.id);""", '']

    out += ['commit;', '',
            "-- Özet\nselect (select count(*) from personnel) personel, (select count(*) from projects) proje,"
            " (select count(*) from materials m join material_categories c on c.id = m.category_id where c.name = 'Boya') boya,"
            " (select count(*) from project_paints) proje_boyasi;"]
    if errors:
        sys.stderr.write('Excel\'de düzeltilmesi gerekenler:\n  ' + '\n  '.join(errors) + '\n')
        sys.exit(1)
    if not (pers or prj or paints or pp):
        sys.stderr.write('Aktarılacak satır bulunamadı (veriler 4. satırdan başlamalı).\n')
        sys.exit(1)
    print('\n'.join(out))
    sys.stderr.write(f'Personel {len(pers)}, proje {len(prj)}, boya {len(paints)}, proje boyası {len(pp)} satır hazır.\n')


if __name__ == '__main__':
    main(sys.argv[1])
