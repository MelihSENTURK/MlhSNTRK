// Tarayıcı önizlemesi (demo modu) için örnek veriler. Gerçek veritabanına dokunulmaz.
type Row = Record<string, any>;

const now = Date.now();
const ago = (min: number) => new Date(now - min * 60000).toISOString();
const day = (d: number, h = 8) => {
  const x = new Date(now);
  x.setDate(x.getDate() + d);
  x.setHours(h, 0, 0, 0);
  return x.toISOString();
};

export function seed(): Record<string, Row[]> {
  const personnel: Row[] = [
    { id: 1, annual_leave_days: 14, email: 'yonetici@demo.com', full_name: 'Melih Şentürk', department: 'Yönetim', title: null, role: 1, supervisor_id: null, shift: null, is_active: true },
    { id: 2, annual_leave_days: 20, email: 'postabasi@demo.com', full_name: 'Ahmet Yılmaz', department: 'Boya', title: 'Postabaşı', role: 2, supervisor_id: null, shift: 1, is_active: true },
    { id: 3, annual_leave_days: 14, email: 'personel@demo.com', full_name: 'Mehmet Kaya', department: 'Boya', title: 'Boyacı', role: 3, supervisor_id: 2, shift: 1, is_active: true },
    { id: 4, annual_leave_days: 14, email: 'ali@demo.com', full_name: 'Ali Demir', department: 'Boya', title: 'Rötuş', role: 3, supervisor_id: 2, shift: 1, is_active: true },
    { id: 5, annual_leave_days: 20, email: 'hasan@demo.com', full_name: 'Hasan Çelik', department: 'Kalite', title: null, role: 3, supervisor_id: 2, shift: 2, is_active: true },
    { id: 6, annual_leave_days: 14, email: 'veli@demo.com', full_name: 'Veli Aydın', department: 'Mekanik', title: null, role: 3, supervisor_id: 2, shift: 2, is_active: false },
    { id: 7, annual_leave_days: 14, email: 'murat@demo.com', full_name: 'Murat Öz', department: 'Boya', title: 'Boyacı', role: 3, supervisor_id: 2, shift: 1, is_active: true },
    { id: 8, annual_leave_days: 14, email: 'emre@demo.com', full_name: 'Emre Kara', department: 'Kumlama', title: null, role: 3, supervisor_id: 2, shift: 3, is_active: true },
  ];
  const customers: Row[] = [
    { id: 1, name: 'GE', is_active: true },
    { id: 2, name: 'Siemens', is_active: true },
    { id: 3, name: 'Hitachi', is_active: true },
  ];
  const products: Row[] = [
    { id: 1, name: 'Kazan', is_active: true, sort_order: 1 },
    { id: 2, name: 'Kapak', is_active: true, sort_order: 2 },
    { id: 3, name: 'Aksesuar', is_active: true, sort_order: 3 },
    { id: 4, name: 'Çelik', is_active: true, sort_order: 4 },
  ];
  const step_groups: Row[] = [
    { id: 1, name: 'Genel', is_default: true, sort_order: 1 },
    { id: 2, name: 'Müşteri Kontrol', is_default: false, sort_order: 2 },
    { id: 3, name: 'Çinko', is_default: false, sort_order: 3 },
    { id: 4, name: 'İç astar', is_default: false, sort_order: 4 },
    { id: 5, name: 'Arakat', is_default: false, sort_order: 5 },
    { id: 6, name: 'Arakat 2', is_default: false, sort_order: 6 },
    { id: 8, name: 'Stripe Coat', is_default: false, sort_order: 8 },
    { id: 9, name: 'Sonkat', is_default: false, sort_order: 9 },
  ];
  // [grup, kat adı, adım adı, plan dk]
  const recipe: [number, string, string, number][] = [
    [1, 'Kumlama', 'Kumlama', 180],
    [1, 'Kumlama', 'Kumlama Kontrol', 30],
    [3, 'Çinko', 'Çinko Metalizasyon', 240],
    [4, 'İç astar', 'İç Astar Boya', 120],
    [1, 'Astar', 'Astar Boya', 120],
    [1, 'Astar', 'Astar Fırınlama', 90],
    [8, 'Stripe Coat', 'Stripe Coat', 60],
    [5, 'Arakat', 'Arakat Boya', 120],
    [6, 'Arakat 2', 'Arakat 2 Boya', 120],
    [2, 'Kontrol', 'Müşteri Kontrolü', 60],
    [9, 'Sonkat', 'Sonkat Boya', 150],
    [1, 'Final', 'Kalınlık Ölçümü', 30],
  ];
  const step_catalog: Row[] = recipe.map(([group_id, coat_name, name], i) => ({
    id: i + 1,
    coat_no: i + 1,
    coat_name,
    name,
    group_id,
    sort_order: (i + 1) * 10,
    is_active: true,
  }));
  step_catalog.push({ id: 100, coat_no: 5, coat_name: 'Astar', name: 'Astar Rötuş', group_id: 1, sort_order: 65, is_active: true });
  const step_templates: Row[] = [];
  for (const p of products) {
    recipe.forEach(([group_id, coat_name, name, planned_minutes], i) => {
      step_templates.push({
        id: step_templates.length + 1,
        customer_id: null,
        catalog_id: i + 1,
        product_id: p.id,
        group_id,
        coat_name,
        coat_no: i + 1,
        seq: (i + 1) * 10,
        name,
        planned_minutes: p.id === 3 ? Math.round(planned_minutes / 2) : planned_minutes,
        is_active: true,
      });
    });
  }
  // GE (müşteri 1) Kazan için kendi adımları ve süreleri
  recipe.forEach(([group_id, coat_name, name, planned_minutes], i) => {
    if (group_id === 3) return;
    step_templates.push({
      id: step_templates.length + 1,
      customer_id: 1,
      catalog_id: i + 1,
      product_id: 1,
      group_id,
      coat_name,
      coat_no: i + 1,
      seq: (i + 1) * 10,
      name,
      planned_minutes: Math.round(planned_minutes * 1.25),
      is_active: true,
    });
  });
  const projects: Row[] = [
    { id: 1, code: 'DS26-1110', customer_id: 1, marking: 'P0368/02', p_type: 'Kazan', plan_start: day(-10), plan_finish: day(12), status: 'acik' },
    { id: 2, code: 'DS26-1124', customer_id: 2, marking: 'T-4471', p_type: 'Kazan', plan_start: day(-4), plan_finish: day(20), status: 'acik' },
    { id: 3, code: 'DS26-1131', customer_id: 3, marking: null, p_type: 'Çelik', plan_start: day(-1), plan_finish: day(30), status: 'acik' },
    { id: 4, code: 'DS26-1088', customer_id: 1, marking: 'P0301/01', p_type: 'Kazan', plan_start: day(-40), plan_finish: day(-5), status: 'tamamlandi' },
  ];
  const project_steps: Row[] = [];
  const addSteps = (project_id: number, productIds: number[], groups: number[], doneCount: number, activeCount: number) => {
    for (const pid of productIds) {
      const tpl = step_templates.filter((t) => t.product_id === pid && t.customer_id === null && (t.group_id === 1 || groups.includes(t.group_id)));
      tpl.forEach((t, i) => {
        const status = i < doneCount ? 'bitti' : i < doneCount + activeCount ? 'aktif' : 'bekliyor';
        project_steps.push({
          id: project_steps.length + 1,
          project_id,
          product_id: pid,
          template_id: t.id,
          seq: t.seq,
          name: t.name,
          coat_name: t.coat_name,
          group_id: t.group_id,
          planned_minutes: t.planned_minutes,
          status,
          started_at: status === 'bekliyor' ? null : ago(600 - i * 30),
          finished_at: status === 'bitti' ? ago(400 - i * 30) : null,
        });
      });
    }
  };
  addSteps(1, [1, 2], [3, 5, 9], 4, 1);
  addSteps(2, [1, 3], [5, 9], 2, 1);
  addSteps(3, [4], [9], 0, 0);
  const active = project_steps.filter((s) => s.status === 'aktif');
  // Biten adımlarda verim örnekleri %70-%125 arası olsun diye süreler plana yakın
  const k = project_steps.filter((s) => s.project_id === 1 && s.product_id === 2 && s.status === 'bitti');
  const p2 = project_steps.find((s) => s.project_id === 2 && s.status === 'bitti')!;
  // Fırınlama adımlarına personel girişi yapılmaz
  const work = active.filter((s) => !/Fırınla/.test(s.name));
  const work_logs: Row[] = [
    { id: 1, personnel_id: 3, project_step_id: work[0].id, started_at: ago(95), finished_at: null },
    { id: 2, personnel_id: 4, project_step_id: work[1 % work.length].id, started_at: ago(40), finished_at: null },
    { id: 3, personnel_id: 3, project_step_id: project_steps[0].id, started_at: ago(900), finished_at: ago(700) },
    { id: 4, personnel_id: 3, project_step_id: project_steps[1].id, started_at: ago(260), finished_at: ago(225) },
    { id: 5, personnel_id: 4, project_step_id: project_steps[2].id, started_at: ago(330), finished_at: ago(60) },
    { id: 6, personnel_id: 5, project_step_id: project_steps[3].id, started_at: ago(280), finished_at: ago(150) },
    { id: 7, personnel_id: 2, project_step_id: project_steps[3].id, started_at: ago(180), finished_at: ago(140) },
    { id: 8, personnel_id: 3, project_step_id: k[0].id, started_at: ago(1440 * 2 + 300), finished_at: ago(1440 * 2 + 120) },
    { id: 9, personnel_id: 3, project_step_id: k[1].id, started_at: ago(1440 * 2 + 100), finished_at: ago(1440 * 2 + 60) },
    { id: 10, personnel_id: 3, project_step_id: k[2].id, started_at: ago(1440 * 3 + 400), finished_at: ago(1440 * 3 + 260) },
    { id: 11, personnel_id: 7, project_step_id: p2.id, started_at: ago(520), finished_at: ago(340) },
    { id: 12, personnel_id: 7, project_step_id: k[3].id, started_at: ago(330), finished_at: ago(250) },
    { id: 13, personnel_id: 8, project_step_id: k[0].id, started_at: ago(760), finished_at: ago(700) },
    { id: 14, personnel_id: 5, project_step_id: k[2].id, started_at: ago(1440 + 300), finished_at: ago(1440 + 150) },
    { id: 15, personnel_id: 4, project_step_id: k[3].id, started_at: ago(1440 + 300), finished_at: ago(1440 + 200) },
    { id: 16, personnel_id: 3, project_step_id: project_steps[1].id, started_at: ago(300), finished_at: ago(262) },
    { id: 17, personnel_id: 3, project_step_id: k[1].id, started_at: ago(1440 + 290), finished_at: ago(1440 + 60) },
    { id: 18, personnel_id: 5, project_step_id: project_steps[3].id, started_at: ago(300), finished_at: ago(282) },
  ];
  const material_categories: Row[] = ['Zımpara', 'Kişisel koruyucu', 'Maskeleme', 'Ekipman', 'Boya ve sarf', 'Boya'].map(
    (name, i) => ({ id: i + 1, name, sort_order: i + 1 }),
  );
  // [kategori, ad, birim, kimler görür: '*' herkes, diğerleri görev (title)]
  const catalog: [number, string, string, string[]][] = [
    [1, 'Zımpara P80', 'adet', ['*']],
    [1, 'Zımpara P120', 'adet', ['*']],
    [1, 'Zımpara P240', 'adet', ['*']],
    [2, 'Eldiven', 'çift', ['*']],
    [2, 'Koruyucu gözlük', 'adet', ['*']],
    [2, 'Tulum', 'adet', ['Boyacı']],
    [2, 'Maske filtresi', 'adet', ['Boyacı']],
    [3, 'Maskeleme bandı', 'rulo', ['*']],
    [3, 'Maskeleme kağıdı', 'rulo', ['Boyacı', 'Rötuş']],
    [4, 'El feneri', 'adet', ['*']],
    [4, 'Zımpara makinesi', 'adet', ['Rötuş']],
    [4, 'Pistole tabanca', 'adet', ['Rötuş']],
    [4, 'Tetik filtre', 'adet', ['Boyacı']],
    [5, 'Tiner', 'lt', ['Boyacı', 'Rötuş']],
    [6, 'Epoksi astar RAL 7035', 'lt', []],
    [6, 'Epoksi arakat MIO', 'kg', []],
    [6, 'Poliüretan son kat RAL 7033', 'lt', []],
  ];
  const materials: Row[] = catalog.map(([category_id, name, unit], i) => ({
    id: i + 1,
    name,
    unit,
    category_id,
    sort_order: i,
    is_active: true,
  }));
  // Boya teknik bilgileri (personel boya adımında ⓘ ile görür)
  const specs: Record<string, Row> = {
    'Epoksi astar RAL 7035': { brand: 'Hempel', color: 'RAL 7035 Açık gri', volume_solids: 75, mix_ratio_vol: '4:1', mix_ratio_weight: '100:14', tech_note: 'Tiner: Hempel 08450 · Kap ömrü 20°C 4 saat' },
    'Epoksi arakat MIO': { brand: 'Hempel', color: 'Gri', volume_solids: 72, mix_ratio_vol: '3:1', mix_ratio_weight: '100:18', tech_note: 'Hempadur Mastic 45880 · Kap ömrü 20°C 1,5 saat' },
    'Poliüretan son kat RAL 7033': { brand: 'Jotun', color: 'RAL 7033 Çimento gri', volume_solids: 56, mix_ratio_vol: '8:1', mix_ratio_weight: '100:9', tech_note: 'Hardtop XP · Tiner No. 10' },
  };
  for (const m of materials) Object.assign(m, specs[m.name] ?? {});
  const minStock: Record<string, number> = { Eldiven: 20, 'Zımpara P120': 100, Tiner: 60, 'Maskeleme bandı': 30, 'Epoksi astar RAL 7035': 150 };
  for (const m of materials) m.min_stock = minStock[m.name] ?? null;
  const material_visibility: Row[] = [];
  catalog.forEach(([, , , who], i) => {
    for (const w of who)
      material_visibility.push({ id: material_visibility.length + 1, material_id: i + 1, role: null, department: null, title: w === '*' ? null : w });
    material_visibility.push({ id: material_visibility.length + 1, material_id: i + 1, role: 2, department: null, title: null });
  });
  const material_requests: Row[] = [
    { id: 1, requester_id: 3, project_id: 1, material_id: 14, material_text: 'Tiner', quantity: 20, unit: 'lt', note: 'Arakat için', status: 'postabasi_bekliyor', reject_reason: null, created_at: ago(50) },
    { id: 2, requester_id: 4, project_id: 2, material_id: 13, material_text: 'Tetik filtre', quantity: 5, unit: 'adet', note: null, status: 'yonetici_bekliyor', foreman_id: 2, reject_reason: null, created_at: ago(300) },
    { id: 3, requester_id: 3, project_id: 1, material_id: 8, material_text: 'Maskeleme bandı', quantity: 10, unit: 'rulo', note: null, status: 'onaylandi', admin_at: ago(600), reject_reason: null, created_at: ago(2000) },
  ];
  material_requests.push(
    { id: 6, requester_id: 3, project_id: null, material_id: 4, material_text: 'Eldiven', quantity: 3, unit: 'çift', note: null, status: 'iptal', reject_reason: null, created_at: ago(70) },
    { id: 7, requester_id: 3, project_id: 1, material_id: 14, material_text: 'Tiner', quantity: 10, unit: 'lt', note: null, status: 'onaylandi', admin_at: ago(4000), seen_at: ago(3900), reject_reason: null, created_at: ago(5000) },
  );
  material_requests.push(
    { id: 4, requester_id: 2, project_id: null, material_id: 10, material_text: 'El feneri', quantity: 2, unit: 'adet', note: null, status: 'yonetici_bekliyor', foreman_id: 2, reject_reason: null, created_at: ago(90) },
    { id: 5, requester_id: 4, project_id: null, material_id: 12, material_text: 'Pistole tabanca', quantity: 1, unit: 'adet', note: null, status: 'onaylandi', foreman_id: 2, admin_at: ago(200), reject_reason: null, created_at: ago(1500) },
  );
  const leave_requests: Row[] = [
    { id: 1, requester_id: 3, leave_type: 'Yıllık izin', start_at: day(7), end_at: day(9, 17), note: 'Aile ziyareti', status: 'postabasi_bekliyor', reject_reason: null, created_at: ago(120) },
    { id: 2, requester_id: 5, leave_type: 'Saatlik izin', start_at: day(1, 14), end_at: day(1, 16), note: 'Hastane randevusu', status: 'yonetici_bekliyor', foreman_id: 2, reject_reason: null, created_at: ago(600) },
    { id: 4, requester_id: 4, leave_type: 'Yıllık izin', start_at: day(3), end_at: day(6, 17), note: 'Memleket', status: 'yonetici_bekliyor', foreman_id: 2, reject_reason: null, created_at: ago(200) },
    { id: 5, requester_id: 3, leave_type: 'Yıllık izin', start_at: day(-80), end_at: day(-76, 17), note: null, status: 'onaylandi', seen_at: ago(120000), reject_reason: null, created_at: ago(130000) },
    { id: 6, requester_id: 4, leave_type: 'Yıllık izin', start_at: day(-120), end_at: day(-109, 17), note: 'Yaz tatili', status: 'onaylandi', seen_at: ago(170000), reject_reason: null, created_at: ago(180000) },
    { id: 3, requester_id: 3, leave_type: 'Mazeret izni', start_at: day(-15), end_at: day(-15, 17), note: null, status: 'reddedildi', seen_at: ago(29000), reject_reason: 'Proje teslim haftası', created_at: ago(30000) },
  ];
  // Ustabaşı, ekipler (A/B/C haftalık döner, gündüz ekibi sabit 2. vardiya), resmi tatiller, mesailer
  personnel.push({ id: 9, annual_leave_days: 20, email: 'ustabasi@demo.com', full_name: 'Kemal Usta', department: 'Boya', title: 'Ustabaşı', role: 4, supervisor_id: null, shift: null, is_active: true });
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const pad = (n: number) => String(n).padStart(2, '0');
  const app_settings: Row[] = [
    { key: 'rotation_anchor', value: `${monday.getFullYear()}-${pad(monday.getMonth() + 1)}-${pad(monday.getDate())}` },
    {
      key: 'molalar',
      value: JSON.stringify(
        Object.fromEntries(
          [[1, '02:00', '04:00', '06:00'], [2, '10:00', '12:00', '14:00'], [3, '18:00', '20:00', '22:00']].map(([n, a, b, c]) => [
            n,
            [{ name: 'Çay', at: a, min: 15 }, { name: 'Yemek', at: b, min: 30 }, { name: 'Çay', at: c, min: 15 }],
          ]),
        ),
      ),
    },
  ];
  const teams: Row[] = [
    { id: 1, name: 'Gündüz ekibi', fixed_shift: 2, base_shift: null, sort_order: 0, is_active: true },
    { id: 2, name: 'A ekibi', fixed_shift: null, base_shift: 2, sort_order: 1, is_active: true },
    { id: 3, name: 'B ekibi', fixed_shift: null, base_shift: 1, sort_order: 2, is_active: true },
    { id: 4, name: 'C ekibi', fixed_shift: null, base_shift: 3, sort_order: 3, is_active: true },
  ];
  const teamOf: Record<number, number> = { 2: 2, 3: 2, 4: 2, 5: 3, 7: 1, 8: 4 };
  for (const p of personnel) p.team_id = teamOf[p.id] ?? null;
  const y = new Date(now).getFullYear();
  const holidays: Row[] = [
    { day: `${y}-01-01`, name: 'Yılbaşı' },
    { day: `${y}-04-23`, name: 'Ulusal Egemenlik ve Çocuk Bayramı' },
    { day: `${y}-05-01`, name: 'Emek ve Dayanışma Günü' },
    { day: `${y}-05-19`, name: 'Gençlik ve Spor Bayramı' },
    { day: `${y}-07-15`, name: 'Demokrasi ve Milli Birlik Günü' },
    { day: `${y}-08-30`, name: 'Zafer Bayramı' },
    { day: `${y}-10-29`, name: 'Cumhuriyet Bayramı' },
    { day: `${y + 1}-01-01`, name: 'Yılbaşı' },
  ];
  const at = (d: number, h: number, m = 0) => {
    const x = new Date(now);
    x.setDate(x.getDate() + d);
    x.setHours(h, m, 0, 0);
    return x.toISOString();
  };
  // Önümüzdeki Cumartesi ve Pazar (bugün Cumartesiyse bugün/yarın)
  const toSat = (6 - new Date(now).getDay() + 7) % 7;
  const overtime_plans: Row[] = [
    // Şu an devam eden, onaylı mesai (personel giriş yapabilir)
    { id: 1, foreman_id: 2, start_at: ago(30), end_at: ago(-210), reason: 'DS26-1110 teslim öncesi astar', project_id: 1, product_id: 1, work_type: 'Boya', status: 'onaylandi', ustabasi_id: 9, ustabasi_at: ago(1500), admin_id: 1, admin_at: ago(1400), created_at: ago(2000) },
    // Pazar 08-16, ustabaşı onayında
    { id: 2, foreman_id: 2, start_at: at(toSat + 1, 8), end_at: at(toSat + 1, 16), reason: 'Haftalık Pazar mesaisi (1. vardiya ekibi)', project_id: null, status: 'ustabasi_bekliyor', created_at: ago(300) },
    // Gelecek Cumartesi 16-20, personel yanıtı bekleniyor
    { id: 3, foreman_id: 2, start_at: at(toSat + 7, 16), end_at: at(toSat + 7, 20), reason: 'Cumartesi akşam mesaisi', project_id: 2, work_type: 'Hazırlık', status: 'personel_bekliyor', created_at: ago(60) },
    // Dün bitti, postabaşı kapanışı bekleniyor
    { id: 4, foreman_id: 2, start_at: at(-1, 16), end_at: at(-1, 20), reason: 'Kapak sonkat yetiştirme', started_at: at(-1, 15, 50), project_id: 1, product_id: 2, work_type: 'Boya', status: 'onaylandi', ustabasi_id: 9, admin_id: 1, admin_at: ago(3000), created_at: ago(4000) },
    // İki hafta önce Pazar mesaisi, kapandı (ustabaşı da katıldı)
    { id: 6, foreman_id: 9, start_at: at(toSat - 13, 8), end_at: at(toSat - 13, 16), reason: 'Pazar mesaisi', started_at: at(toSat - 13, 7, 55), project_id: 2, product_id: 1, work_type: 'Hazırlık', status: 'kapandi', ustabasi_id: 9, admin_id: 1, closed_at: at(toSat - 13, 17), created_at: at(toSat - 16, 9) },
    // Geçen hafta kapandı
    { id: 5, foreman_id: 2, start_at: at(toSat - 7, 16), end_at: at(toSat - 7, 20), reason: 'Cumartesi mesaisi', started_at: at(toSat - 7, 15, 55), project_id: 1, status: 'kapandi', ustabasi_id: 9, admin_id: 1, closed_at: at(toSat - 7, 21), created_at: at(toSat - 10, 9) },
  ];
  const overtime_members: Row[] = [
    { plan_id: 1, personnel_id: 3, response: 'kabul', responded_at: ago(1800) },
    { plan_id: 1, personnel_id: 4, response: 'kabul', responded_at: ago(1800) },
    { plan_id: 1, personnel_id: 7, response: 'ret', responded_at: ago(1700) },
    { plan_id: 2, personnel_id: 5, response: 'kabul', responded_at: ago(200) },
    { plan_id: 2, personnel_id: 8, response: 'kabul', responded_at: ago(180) },
    { plan_id: 3, personnel_id: 3, response: 'bekliyor' },
    { plan_id: 3, personnel_id: 4, response: 'kabul', responded_at: ago(30) },
    { plan_id: 4, personnel_id: 4, response: 'kabul', final_start: at(-1, 16) },
    { plan_id: 4, personnel_id: 7, response: 'kabul', final_start: at(-1, 16, 10) },
    { plan_id: 5, personnel_id: 3, response: 'kabul', check_in: at(toSat - 7, 16), check_out: at(toSat - 7, 20, 15), final_start: at(toSat - 7, 16), final_end: at(toSat - 7, 20, 15) },
    { plan_id: 5, personnel_id: 2, response: 'kabul', check_in: at(toSat - 7, 16), check_out: at(toSat - 7, 20), final_start: at(toSat - 7, 16), final_end: at(toSat - 7, 20) },
    { plan_id: 6, personnel_id: 3, response: 'kabul', check_in: at(toSat - 13, 8), check_out: at(toSat - 13, 15, 30), final_start: at(toSat - 13, 8), final_end: at(toSat - 13, 15, 30) },
    { plan_id: 6, personnel_id: 9, response: 'kabul', check_in: at(toSat - 13, 8), check_out: at(toSat - 13, 16), final_start: at(toSat - 13, 8), final_end: at(toSat - 13, 16) },
    { plan_id: 5, personnel_id: 4, response: 'kabul', check_in: at(toSat - 7, 16), check_out: at(toSat - 7, 19, 45), final_start: at(toSat - 7, 16), final_end: at(toSat - 7, 19, 45) },
  ];
  // Depo: açılış girişleri ve onaylı taleplerin düşümü
  const opening: [number, number, string | null, string | null][] = [
    [1, 200, 'İRS-2611', null], [2, 80, 'İRS-2611', null], [3, 150, 'İRS-2611', null], [4, 30, 'İRS-2612', null],
    [5, 15, null, null], [6, 25, null, null], [7, 40, null, null], [8, 40, 'İRS-2612', null], [9, 20, null, null],
    [10, 4, null, null], [12, 3, null, null], [13, 30, null, null], [14, 80, 'İRS-2613', null],
    [15, 240, 'İRS-2620', 'L24-118'], [16, 125, 'İRS-2620', 'L24-201'], [17, 160, 'İRS-2621', 'L24-077'],
  ];
  const stock_movements: Row[] = opening.map(([material_id, quantity, doc_no, lot], i) => ({
    id: i + 1, material_id, quantity, kind: 'giris', doc_no, lot, expiry: lot ? day(240).slice(0, 10) : null, note: null,
    request_id: null, project_id: null, created_by: 9, created_at: ago(9000 + i),
  }));
  for (const r of material_requests.filter((x) => x.status === 'onaylandi'))
    stock_movements.push({ id: stock_movements.length + 1, material_id: r.material_id, quantity: -r.quantity, kind: 'talep', request_id: r.id, project_id: r.project_id, created_by: 1, note: r.material_text, created_at: r.admin_at ?? r.created_at });
  stock_movements.push({ id: stock_movements.length + 1, material_id: 4, quantity: -12, kind: 'duzeltme', note: 'Sayım', created_by: 9, created_at: ago(3000) });
  stock_movements.push({ id: stock_movements.length + 1, material_id: 14, quantity: -35, kind: 'talep', project_id: 2, created_by: 1, note: 'Tiner', created_at: ago(2500) });
  // Proje boya ihtiyacı: DS26-1110 (1) ve DS26-1124 (2)
  const project_paints: Row[] = [
    { id: 1, project_id: 1, coat: 'Dış astar', material_id: 15, quantity: 200, cans: 10, dft: 80, sort_order: 1 },
    { id: 2, project_id: 1, coat: 'Arakat', material_id: 16, quantity: 150, cans: 6, dft: 120, sort_order: 2 },
    { id: 3, project_id: 1, coat: 'Son kat', material_id: 17, quantity: 120, cans: 6, dft: 60, sort_order: 4 },
    { id: 4, project_id: 1, coat: 'İç astar', material_id: 15, quantity: 60, cans: 3, dft: 60, sort_order: 0 },
    { id: 5, project_id: 2, coat: 'Dış astar', material_id: 15, quantity: 100, cans: 5, dft: 80, sort_order: 1 },
    { id: 6, project_id: 2, coat: 'Arakat', material_id: 16, quantity: 90, cans: 4, dft: 120, sort_order: 2 },
  ];
  const paintReq = (id: number, requester_id: number, pp: Row, cans: number, status: string, mins: number) => {
    const m = materials.find((x) => x.id === pp.material_id)!;
    const q = (pp.quantity / pp.cans) * cans;
    material_requests.push({ id, requester_id, project_id: pp.project_id, material_id: m.id, material_text: `${m.name} · ${pp.coat}`, quantity: q, unit: m.unit, cans, project_paint_id: pp.id, note: null, status, foreman_id: 2, admin_id: status === 'onaylandi' ? 1 : null, admin_at: status === 'onaylandi' ? ago(mins - 10) : null, seen_at: status === 'onaylandi' ? ago(mins - 20) : null, reject_reason: null, created_at: ago(mins) });
    if (status === 'onaylandi') stock_movements.push({ id: stock_movements.length + 1, material_id: m.id, quantity: -q, kind: 'talep', request_id: id, project_id: pp.project_id, created_by: 1, note: `${m.name} · ${pp.coat}`, created_at: ago(mins - 10) });
  };
  paintReq(20, 3, project_paints[0], 4, 'onaylandi', 4000);
  paintReq(21, 4, project_paints[0], 3, 'onaylandi', 2200);
  paintReq(22, 3, project_paints[3], 2, 'onaylandi', 5000);
  paintReq(23, 4, project_paints[1], 1, 'onaylandi', 1500);
  paintReq(24, 3, project_paints[0], 0.5, 'yonetici_bekliyor', 40);
  const registration_requests: Row[] = [
    { id: 1, auth_user_id: 'demo-kayit-1', email: 'yusuf.arslan@gmail.com', full_name: 'Yusuf Arslan', phone: '0532 418 77 21', birth_year: 1994, department: 'Boya', note: 'Ahmet ustanın ekibinde boyacı olarak başladım', status: 'bekliyor', reject_reason: null, personnel_id: null, decided_by: null, decided_at: null, created_at: ago(35) },
    { id: 2, auth_user_id: 'demo-kayit-2', email: 'kemal.sahin@gmail.com', full_name: 'Kemal Şahin', phone: '0545 902 13 64', birth_year: 2001, department: 'Kumlama', note: null, status: 'bekliyor', reject_reason: null, personnel_id: null, decided_by: null, decided_at: null, created_at: ago(180) },
  ];
  return {
    registration_requests,
    stock_movements,
    project_paints,
    app_settings,
    teams,
    holidays,
    overtime_plans,
    overtime_members,
    personnel,
    customers,
    products,
    step_groups,
    step_catalog,
    step_templates,
    projects,
    project_steps,
    work_logs,
    material_categories,
    materials,
    material_visibility,
    material_requests,
    leave_requests,
  };
}
