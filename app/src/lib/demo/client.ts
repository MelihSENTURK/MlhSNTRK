// Demo modu: Supabase istemcisinin uygulamada kullanılan kısmını bellekteki örnek veriyle taklit eder.
// Yalnızca EXPO_PUBLIC_DEMO=1 ile derlenen tarayıcı önizlemesinde kullanılır.
import { seed } from './data';
import { leaveDays } from '../leave';

type Row = Record<string, any>;
type Result = { data: any; error: { message: string } | null; count?: number | null };

const db = seed();
const nextId = (t: string) => Math.max(0, ...db[t].map((r) => r.id)) + 1;
const nowIso = () => new Date().toISOString();

// ---------- oturum ----------
const KEY = 'saha-demo-user';
function readUser(): number | null {
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    return v ? Number(v) : null;
  } catch {
    return null;
  }
}
function writeUser(id: number | null) {
  try {
    if (id) globalThis.localStorage?.setItem(KEY, String(id));
    else globalThis.localStorage?.removeItem(KEY);
  } catch {}
}
let userId: number | null = readUser();
let pendingAnon = false;
let pendingEmail: string | null = null; // önizlemede kodla doğrulanmış ama personele bağlanmamış mail
const listeners = new Set<(e: string, s: any) => void>();

function session() {
  if (!userId && !pendingAnon) return null;
  const p = db.personnel.find((x) => x.id === userId);
  return { access_token: 'demo', user: { id: `demo-${userId ?? pendingEmail ?? 'anon'}`, email: p?.email ?? pendingEmail } };
}
function emit(event: string) {
  const s = session();
  listeners.forEach((fn) => fn(event, s));
}
const me = () => db.personnel.find((x) => x.id === userId) ?? null;

/** Demo çubuğundan rol/kişi değiştirmek için. */
export function demoSignIn(personnelId: number) {
  userId = personnelId;
  pendingAnon = false;
  pendingEmail = null;
  writeUser(personnelId);
  emit('SIGNED_IN');
}

// ---------- select ayrıştırma ----------
type Sel = { cols: string[]; star: boolean; embeds: { name: string; sel: Sel }[] };
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function parseSel(s: string): Sel {
  const sel: Sel = { cols: [], star: false, embeds: [] };
  for (const part of splitTop(s || '*')) {
    const i = part.indexOf('(');
    if (part === '*') sel.star = true;
    else if (i > 0) sel.embeds.push({ name: part.slice(0, i).split('!')[0].trim(), sel: parseSel(part.slice(i + 1, -1)) });
    else sel.cols.push(part);
  }
  return sel;
}
function fkFor(row: Row, embed: string): string {
  if (embed === 'personnel')
    return 'requester_id' in row ? 'requester_id' : 'personnel_id' in row ? 'personnel_id' : 'created_by' in row ? 'created_by' : 'foreman_id';
  return { customers: 'customer_id', products: 'product_id', projects: 'project_id', project_steps: 'project_step_id', materials: 'material_id', overtime_plans: 'plan_id', teams: 'team_id' }[embed] ?? `${embed}_id`;
}
function shape(row: Row, sel: Sel): Row {
  const out: Row = sel.star ? { ...row } : {};
  for (const c of sel.cols) out[c] = row[c];
  for (const e of sel.embeds) {
    const target = db[e.name]?.find((r) => r.id === row[fkFor(row, e.name)]);
    out[e.name] = target ? shape(target, e.sel) : null;
  }
  return out;
}

// ---------- sorgu ----------
class Query implements PromiseLike<Result> {
  private filters: ((r: Row) => boolean)[] = [];
  private orders: { col: string; asc: boolean }[] = [];
  private max: number | null = null;
  private sel: Sel | null = null;
  private head = false;
  private countOpt = false;
  private one: 'single' | 'maybe' | null = null;
  private op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private payload: any = null;
  private conflict = 'id';

  constructor(private table: string) {}

  select(cols = '*', opts?: { count?: string; head?: boolean }) {
    this.sel = parseSel(cols);
    this.head = !!opts?.head;
    this.countOpt = !!opts?.count;
    return this;
  }
  insert(v: any) {
    this.op = 'insert';
    this.payload = v;
    return this;
  }
  update(v: any) {
    this.op = 'update';
    this.payload = v;
    return this;
  }
  upsert(v: any, o?: { onConflict?: string }) {
    this.op = 'upsert';
    this.payload = v;
    this.conflict = o?.onConflict ?? 'id';
    return this;
  }
  delete() {
    this.op = 'delete';
    return this;
  }
  eq(c: string, v: any) {
    this.filters.push((r) => r[c] === v);
    return this;
  }
  neq(c: string, v: any) {
    this.filters.push((r) => r[c] !== v);
    return this;
  }
  is(c: string, v: any) {
    this.filters.push((r) => (r[c] ?? null) === v);
    return this;
  }
  gte(c: string, v: any) {
    this.filters.push((r) => r[c] != null && r[c] >= v);
    return this;
  }
  lt(c: string, v: any) {
    this.filters.push((r) => r[c] != null && r[c] < v);
    return this;
  }
  in(c: string, vs: any[]) {
    this.filters.push((r) => vs.includes(r[c]));
    return this;
  }
  order(col: string, o?: { ascending?: boolean }) {
    this.orders.push({ col, asc: o?.ascending !== false });
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  single() {
    this.one = 'single';
    return this;
  }
  maybeSingle() {
    this.one = 'maybe';
    return this;
  }

  private run(): Result {
    const rows = VIEWS[this.table]?.() ?? db[this.table];
    if (!rows) return { data: null, error: { message: `Demo: ${this.table} tablosu yok` } };
    let out: Row[];
    if (this.op === 'insert' || this.op === 'upsert') {
      const list = Array.isArray(this.payload) ? this.payload : [this.payload];
      out = list.map((v: Row) => {
        if (this.op === 'upsert') {
          const ex = rows.find((r) => r[this.conflict] === v[this.conflict]);
          if (ex) return Object.assign(ex, v);
        }
        if (this.table === 'projects' && rows.some((r) => r.code === v.code))
          throw new Error('duplicate key value violates unique constraint');
        const r: Row = { id: nextId(this.table), created_at: nowIso(), ...defaults(this.table), ...v };
        // Veritabanındaki tetikleyicinin karşılığı: postabaşı / yönetici talebi doğrudan yönetici onayına düşer
        if (this.table === 'material_requests' || this.table === 'leave_requests') {
          const role = db.personnel.find((p) => p.id === r.requester_id)?.role;
          if (role === 2) Object.assign(r, { status: 'ustabasi_bekliyor', foreman_id: r.requester_id, foreman_at: nowIso() });
          else if (role === 1 || role === 4)
            Object.assign(r, {
              status: 'yonetici_bekliyor',
              foreman_id: r.requester_id,
              foreman_at: nowIso(),
              ustabasi_id: role === 4 ? r.requester_id : null,
            });
          else r.status = 'postabasi_bekliyor';
        }
        rows.push(r);
        return r;
      });
    } else {
      out = rows.filter((r) => this.filters.every((f) => f(r)));
      if (this.op === 'update') out.forEach((r) => Object.assign(r, this.payload));
      if (this.op === 'delete') db[this.table] = rows.filter((r) => !out.includes(r));
    }
    if (this.op !== 'select' && !this.sel) return { data: null, error: null };
    for (const o of [...this.orders].reverse()) {
      out = [...out].sort((a, b) => {
        const x = a[o.col];
        const y = b[o.col];
        const c = x === y ? 0 : x == null ? 1 : y == null ? -1 : x < y ? -1 : 1;
        return o.asc ? c : -c;
      });
    }
    const count = out.length;
    if (this.max != null) out = out.slice(0, this.max);
    const data = this.head ? null : out.map((r) => shape(r, this.sel ?? parseSel('*')));
    if (this.one) {
      if (!data?.length) return this.one === 'maybe' ? { data: null, error: null } : { data: null, error: { message: 'Kayıt bulunamadı' } };
      return { data: data[0], error: null };
    }
    return { data, error: null, count: this.countOpt ? count : null };
  }

  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, fail?: ((e: any) => B | PromiseLike<B>) | null) {
    let res: Result;
    try {
      res = this.run();
    } catch (e) {
      res = { data: null, error: { message: (e as Error).message } };
    }
    return new Promise<Result>((r) => setTimeout(() => r(res), 120)).then(ok, fail);
  }
}

function defaults(table: string): Row {
  if (table === 'material_requests' || table === 'leave_requests') return { status: 'postabasi_bekliyor', reject_reason: null };
  if (table === 'personnel') return { is_active: true, title: null };
  if (table === 'projects') return { status: 'acik' };
  if (table === 'customers' || table === 'products') return { is_active: true };
  if (table === 'step_catalog') return { is_active: true, coat_no: 0, sort_order: 0 };
  if (table === 'step_templates') return { is_active: true, customer_id: null, catalog_id: null };
  return {};
}

// ---------- görünümler (veritabanındaki view'ların karşılığı) ----------
const VIEWS: Record<string, () => Row[]> = {
  v_stock: () =>
    db.materials
      .filter((m) => m.is_active)
      .map((m) => {
        const c = db.material_categories.find((x) => x.id === m.category_id);
        const mv = db.stock_movements.filter((x) => x.material_id === m.id);
        const stock = Math.round(mv.reduce((t, x) => t + x.quantity, 0) * 100) / 100;
        return {
          material_id: m.id,
          name: m.name,
          unit: m.unit,
          min_stock: m.min_stock ?? null,
          category_id: m.category_id,
          category: c?.name ?? 'Diğer',
          category_order: c?.name === 'Boya' ? 0 : (c?.sort_order ?? 99),
          sort_order: m.sort_order,
          stock,
          critical: m.min_stock != null && stock < m.min_stock,
          last_at: mv.map((x) => x.created_at).sort().pop() ?? null,
        };
      }),
  v_project_paints: () =>
    db.project_paints.map((pp) => {
      const m = db.materials.find((x) => x.id === pp.material_id);
      const reqs = db.material_requests.filter((r) => r.project_paint_id === pp.id);
      const sum = (st: string[]) => reqs.filter((r) => st.includes(r.status)).reduce((t, r) => t + r.quantity, 0);
      return {
        ...pp,
        material: m?.name,
        unit: m?.unit,
        can_size: pp.cans ? pp.quantity / pp.cans : null,
        used: sum(['onaylandi']),
        pending: sum(['postabasi_bekliyor', 'ustabasi_bekliyor', 'yonetici_bekliyor']),
        reported: db.work_logs
          .filter((w) => w.project_paint_id === pp.id)
          .reduce(
            (t, w) =>
              t + (w.used_unit === 'teneke' && pp.cans ? (w.used_quantity * pp.quantity) / pp.cans : w.used_unit === m?.unit ? w.used_quantity : 0),
            0,
          ),
      };
    }),
};
function stockMove(v: Row) {
  db.stock_movements.push({ id: nextId('stock_movements'), created_at: nowIso(), request_id: null, project_id: null, doc_no: null, lot: null, expiry: null, note: null, created_by: me()?.id ?? null, ...v });
}

// ---------- RPC ----------
const OPEN_OT = ['personel_bekliyor', 'ustabasi_bekliyor', 'yonetici_bekliyor', 'onaylandi'];
function overtimeAdvance(p: Row) {
  const ms = db.overtime_members.filter((m) => m.plan_id === p.id);
  if (ms.some((m) => m.response === 'bekliyor')) return;
  if (ms.some((m) => m.response === 'kabul')) p.status = 'ustabasi_bekliyor';
  else Object.assign(p, { status: 'reddedildi', reject_reason: 'Davet edilen personel kabul etmedi' });
}

function rpcRun(name: string, a: Row): any {
  const who = me();
  switch (name) {
    case 'link_me':
      return who;
    case 'check_email': {
      const p = db.personnel.find((x) => x.email?.toLowerCase() === String(a.p_email).trim().toLowerCase() && x.is_active);
      return p ? [{ full_name: p.full_name, department: p.department, needs_code: p.role === 1 }] : [];
    }
    case 'claim_personnel': {
      if (pendingEmail !== String(a.p_email).trim().toLowerCase() && !userId)
        throw new Error('Mail adresi doğrulanmadı. Mailinize gelen kodu girin');
      const p = db.personnel.find((x) => x.email?.toLowerCase() === String(a.p_email).trim().toLowerCase() && x.is_active);
      if (!p) throw new Error('Bu mail adresi kayıtlı değil');
      demoSignIn(p.id);
      return p;
    }
    case 'submit_registration': {
      const uid = session()?.user.id;
      if (!uid) throw new Error('Oturum yok');
      const email = String(a.p_email).trim().toLowerCase();
      if (session()?.user.email !== email) throw new Error('Mail adresi doğrulanmadı');
      if (db.personnel.some((x) => x.email?.toLowerCase() === email && x.is_active))
        throw new Error('Bu mail adresi zaten kayıtlı, giriş ekranından girin');
      db.registration_requests = db.registration_requests.filter(
        (r) => !(r.status === 'bekliyor' && (r.auth_user_id === uid || r.email === email)),
      );
      const r = {
        id: nextId('registration_requests'), auth_user_id: uid, email, full_name: a.p_full_name, phone: a.p_phone,
        birth_year: a.p_birth_year, department: a.p_department, note: a.p_note, status: 'bekliyor',
        reject_reason: null, personnel_id: null, decided_by: null, decided_at: null, created_at: nowIso(),
      };
      db.registration_requests.push(r);
      return r;
    }
    case 'my_registration': {
      const uid = session()?.user.id;
      return db.registration_requests
        .filter((r) => r.auth_user_id === uid)
        .sort((x, y) => y.created_at.localeCompare(x.created_at))
        .slice(0, 1);
    }
    case 'approve_registration': {
      if (who?.role !== 1) throw new Error('Yetkiniz yok');
      const r = db.registration_requests.find((x) => x.id === a.p_id && x.status === 'bekliyor');
      if (!r) throw new Error('Başvuru bekleyen durumda değil');
      const id = nextId('personnel');
      db.personnel.push({
        id, email: r.email, full_name: r.full_name, phone: r.phone, birth_year: r.birth_year,
        department: a.p_department, title: null, role: a.p_role, supervisor_id: a.p_role === 3 ? a.p_supervisor_id : null,
        shift: null, team_id: a.p_team_id, is_active: true, annual_leave_days: 14,
      });
      Object.assign(r, { status: 'onaylandi', personnel_id: id, decided_by: who.id, decided_at: nowIso() });
      return id;
    }
    case 'reject_registration': {
      if (who?.role !== 1) throw new Error('Yetkiniz yok');
      const r = db.registration_requests.find((x) => x.id === a.p_id && x.status === 'bekliyor');
      if (!r) throw new Error('Başvuru bekleyen durumda değil');
      Object.assign(r, { status: 'reddedildi', reject_reason: a.p_reason, decided_by: who.id, decided_at: nowIso() });
      return null;
    }
    case 'start_work': {
      if (!who) throw new Error('Personel kaydı bulunamadı');
      if (!db.project_steps.some((s) => s.id === a.p_step && s.status === 'aktif')) throw new Error('Bu adım aktif değil');
      if (db.work_logs.some((w) => w.personnel_id === who.id && !w.finished_at)) throw new Error('Önce devam eden işinizi bitirin');
      const id = nextId('work_logs');
      db.work_logs.push({ id, personnel_id: who.id, project_step_id: a.p_step, started_at: nowIso(), finished_at: null });
      return id;
    }
    case 'finish_work':
      db.work_logs
        .filter((w) => w.personnel_id === who?.id && !w.finished_at)
        .forEach((w) =>
          Object.assign(w, {
            finished_at: nowIso(),
            used_quantity: a.p_quantity ?? null,
            used_unit: a.p_quantity != null ? (a.p_unit ?? null) : null,
            project_paint_id: a.p_quantity != null ? (a.p_paint ?? null) : null,
          }),
        );
      return null;
    case 'project_paint_info':
      return db.project_paints
        .filter((pp) => pp.project_id === a.p_project)
        .sort((x, y) => x.sort_order - y.sort_order)
        .map((pp) => {
          const m = db.materials.find((x) => x.id === pp.material_id) ?? {};
          return {
            id: pp.id,
            coat: pp.coat,
            material_id: pp.material_id,
            material: m.name,
            unit: m.unit,
            brand: m.brand ?? null,
            color: m.color ?? null,
            volume_solids: m.volume_solids ?? null,
            mix_ratio_vol: m.mix_ratio_vol ?? null,
            mix_ratio_weight: m.mix_ratio_weight ?? null,
            tech_note: m.tech_note ?? null,
            dft: pp.dft ?? null,
            quantity: pp.quantity,
            cans: pp.cans ?? null,
          };
        });
    case 'set_paint_info': {
      const m = db.materials.find((x) => x.id === a.p_material);
      if (m)
        Object.assign(m, {
          brand: a.p_brand || null,
          color: a.p_color || null,
          volume_solids: a.p_solids ?? null,
          mix_ratio_vol: a.p_mix_vol || null,
          mix_ratio_weight: a.p_mix_weight || null,
          tech_note: a.p_note || null,
        });
      return null;
    }
    case 'extend_step': {
      const s = db.project_steps.find((x) => x.id === a.p_step && x.status === 'aktif');
      if (!s) throw new Error('Adım aktif değil');
      s.extra_minutes = (s.extra_minutes ?? 0) + a.p_hours * 60;
      s.overdue_notified_at = null;
      return null;
    }
    case 'save_push_token':
    case 'delete_push_token':
      return null;
    case 'set_step_status': {
      const s = db.project_steps.find((x) => x.id === a.p_step);
      if (!s) throw new Error('Adım yok');
      if (a.p_status === 'aktif') {
        const prev = db.project_steps.find(
          (x) => x.project_id === s.project_id && x.product_id === s.product_id && x.seq < s.seq && x.status !== 'bitti',
        );
        if (prev) throw new Error(`Önce "${prev.name}" adımı bitmeli`);
      }
      if (a.p_status === 'aktif') Object.assign(s, { status: 'aktif', started_at: s.started_at ?? nowIso() });
      else {
        Object.assign(s, { status: 'bitti', finished_at: nowIso() });
        db.work_logs.filter((w) => w.project_step_id === s.id && !w.finished_at).forEach((w) => (w.finished_at = nowIso()));
      }
      return null;
    }
    case 'decide_request': {
      const t = a.p_kind === 'malzeme' ? 'material_requests' : 'leave_requests';
      const r = db[t].find((x) => x.id === a.p_id);
      if (!r || !who) throw new Error('Talep yok');
      const pending = ['postabasi_bekliyor', 'ustabasi_bekliyor', 'yonetici_bekliyor'].includes(r.status);
      if (who.role === 1 && pending) {
        Object.assign(r, { status: a.p_approve ? 'onaylandi' : 'reddedildi', admin_id: who.id, admin_at: nowIso() });
        // Tetikleyicinin karşılığı: yönetici son onayında malzeme stoktan düşer
        if (a.p_approve && t === 'material_requests' && r.material_id)
          stockMove({ material_id: r.material_id, quantity: -r.quantity, kind: 'talep', request_id: r.id, project_id: r.project_id, note: r.material_text });
      }
      else if (r.status === 'postabasi_bekliyor' && (who.role === 2 || who.role === 4))
        Object.assign(r, {
          status: !a.p_approve ? 'reddedildi' : who.role === 4 ? 'yonetici_bekliyor' : 'ustabasi_bekliyor',
          foreman_id: who.id,
          foreman_at: nowIso(),
          ...(who.role === 4 ? { ustabasi_id: who.id, ustabasi_at: nowIso() } : {}),
        });
      else if (r.status === 'ustabasi_bekliyor' && who.role === 4)
        Object.assign(r, { status: a.p_approve ? 'yonetici_bekliyor' : 'reddedildi', ustabasi_id: who.id, ustabasi_at: nowIso() });
      else throw new Error('Bu talebi onaylama yetkiniz yok');
      r.reject_reason = a.p_reason ?? null;
      return null;
    }
    case 'create_project_steps': {
      const defs = db.step_groups.filter((g) => g.is_default).map((g) => g.id);
      const cust = db.projects.find((x) => x.id === a.p_project)?.customer_id ?? null;
      const tpl = db.step_templates.filter((t) => {
        const own = db.step_templates.some((x) => x.is_active && x.customer_id === cust && x.product_id === t.product_id);
        return (
          t.is_active &&
          (t.customer_id ?? null) === (own ? cust : null) &&
          a.p_products.includes(t.product_id) &&
          (defs.includes(t.group_id) || a.p_groups.includes(t.group_id))
        );
      });
      for (const t of tpl) {
        db.project_steps.push({
          id: nextId('project_steps'),
          project_id: a.p_project,
          product_id: t.product_id,
          template_id: t.id,
          seq: t.seq,
          name: t.name,
          coat_name: t.coat_name,
          group_id: t.group_id,
          planned_minutes: t.planned_minutes,
          status: 'bekliyor',
          started_at: null,
          finished_at: null,
        });
      }
      return tpl.length;
    }
    case 'my_materials': {
      if (!who) return [];
      const ok = (m: Row) =>
        who.role === 1 ||
        db.material_visibility.some(
          (v) =>
            v.material_id === m.id &&
            (v.role == null || v.role === who.role) &&
            (v.department == null || v.department === who.department) &&
            (v.title == null || v.title === who.title),
        );
      return db.materials
        .filter((m) => m.is_active && ok(m))
        .map((m) => {
          const c = db.material_categories.find((x) => x.id === m.category_id);
          return { id: m.id, name: m.name, unit: m.unit, category_id: c?.id ?? null, category: c?.name ?? 'Diğer', _s: [c?.sort_order ?? 99, m.sort_order] };
        })
        .sort((a, b) => a._s[0] - b._s[0] || a._s[1] - b._s[1])
        .map(({ _s, ...r }) => r);
    }
    case 'cancel_request': {
      const r = db[a.p_kind === 'malzeme' ? 'material_requests' : 'leave_requests'].find((x) => x.id === a.p_id);
      const ok =
        r && who && r.requester_id === who.id &&
        (r.status === 'postabasi_bekliyor' ||
          (r.status === 'ustabasi_bekliyor' && r.foreman_id === r.requester_id) ||
          (r.status === 'yonetici_bekliyor' && r.foreman_id === r.requester_id && (!r.ustabasi_id || r.ustabasi_id === r.requester_id)));
      if (!ok) throw new Error('Bu talep artık iptal edilemez');
      Object.assign(r, { status: 'iptal' });
      return null;
    }
    case 'dismiss_request': {
      const r = db[a.p_kind === 'malzeme' ? 'material_requests' : 'leave_requests'].find((x) => x.id === a.p_id);
      if (!r || !who || !['onaylandi', 'reddedildi', 'iptal'].includes(r.status)) throw new Error('Talep bulunamadı');
      if (r.requester_id === who.id) r.seen_at = nowIso();
      else if (r.foreman_id === who.id) r.foreman_seen_at = nowIso();
      else throw new Error('Talep bulunamadı');
      return null;
    }
    // ---------- Mesai (veritabanındaki fonksiyonların karşılığı) ----------
    case 'create_overtime': {
      if (!who || who.role === 3) throw new Error('Yetkiniz yok');
      if (a.p_end <= a.p_start) throw new Error('Bitiş saati başlangıçtan sonra olmalı');
      if (!a.p_people?.length) throw new Error('En az bir personel seçin');
      const id = nextId('overtime_plans');
      db.overtime_plans.push({
        id, foreman_id: who.id, start_at: a.p_start, end_at: a.p_end, reason: String(a.p_reason ?? '').trim(),
        project_id: a.p_project ?? null, product_id: a.p_product ?? null, work_type: a.p_work_type ?? null, status: 'personel_bekliyor', created_at: nowIso(),
      });
      for (const pid of a.p_people) db.overtime_members.push({ plan_id: id, personnel_id: pid, response: 'bekliyor' });
      return id;
    }
    case 'respond_overtime': {
      const p = db.overtime_plans.find((x) => x.id === a.p_plan);
      const m = db.overtime_members.find((x) => x.plan_id === a.p_plan && x.personnel_id === who?.id);
      if (!p || !m || m.response !== 'bekliyor' || !OPEN_OT.includes(p.status) || p.end_at <= nowIso())
        throw new Error('Bu davete artık yanıt verilemez');
      Object.assign(m, { response: a.p_accept ? 'kabul' : 'ret', responded_at: nowIso() });
      overtimeAdvance(p);
      return null;
    }
    case 'add_overtime_member': {
      const p = db.overtime_plans.find((x) => x.id === a.p_plan);
      if (!p || !who || !OPEN_OT.includes(p.status) || p.started_at || p.end_at <= nowIso() || (p.foreman_id !== who.id && who.role !== 1 && who.role !== 4))
        throw new Error('Bu mesaiye personel eklenemez');
      const m = db.overtime_members.find((x) => x.plan_id === p.id && x.personnel_id === a.p_personnel);
      if (!m) db.overtime_members.push({ plan_id: p.id, personnel_id: a.p_personnel, response: 'bekliyor' });
      else if (m.response === 'ret') Object.assign(m, { response: 'bekliyor', responded_at: null });
      return null;
    }
    case 'remove_overtime_member': {
      const p = db.overtime_plans.find((x) => x.id === a.p_plan);
      if (!p || !who || !OPEN_OT.includes(p.status) || p.started_at || (p.foreman_id !== who.id && who.role !== 1 && who.role !== 4))
        throw new Error('Bu mesaiden personel çıkarılamaz');
      const i = db.overtime_members.findIndex((x) => x.plan_id === p.id && x.personnel_id === a.p_personnel);
      if (i < 0) throw new Error('Personel bu mesaide değil');
      db.overtime_members.splice(i, 1);
      if (p.status === 'personel_bekliyor') overtimeAdvance(p);
      return null;
    }
    case 'forward_overtime': {
      const p = db.overtime_plans.find((x) => x.id === a.p_plan);
      if (!p || !who || p.status !== 'personel_bekliyor' || (p.foreman_id !== who.id && who.role !== 1 && who.role !== 4))
        throw new Error('Bu plan gönderilemez');
      db.overtime_members
        .filter((m) => m.plan_id === p.id && m.response === 'bekliyor')
        .forEach((m) => Object.assign(m, { response: 'ret', responded_at: nowIso() }));
      overtimeAdvance(p);
      return null;
    }
    case 'decide_overtime': {
      const p = db.overtime_plans.find((x) => x.id === a.p_plan);
      if (!a.p_approve && !String(a.p_reason ?? '').trim()) throw new Error('Red sebebini yazın');
      if (p && who?.role === 1 && ['ustabasi_bekliyor', 'yonetici_bekliyor'].includes(p.status))
        Object.assign(p, { status: a.p_approve ? 'onaylandi' : 'reddedildi', admin_id: who.id, admin_at: nowIso(), reject_reason: a.p_reason ?? null });
      else if (p && who?.role === 4 && p.status === 'ustabasi_bekliyor')
        Object.assign(p, { status: a.p_approve ? 'yonetici_bekliyor' : 'reddedildi', ustabasi_id: who.id, ustabasi_at: nowIso(), reject_reason: a.p_reason ?? null });
      else throw new Error('Bu mesaiyi onaylama yetkiniz yok');
      return null;
    }
    case 'cancel_overtime': {
      const p = db.overtime_plans.find((x) => x.id === a.p_plan);
      const started = !!p?.started_at;
      if (!p || !who || started || !['personel_bekliyor', 'ustabasi_bekliyor', 'yonetici_bekliyor', 'onaylandi'].includes(p.status) || (p.foreman_id !== who.id && who.role !== 1))
        throw new Error('Bu mesai iptal edilemez');
      p.status = 'iptal';
      return null;
    }
    case 'start_overtime': {
      const p = db.overtime_plans.find((x) => x.id === a.p_plan);
      if (!p || !who || p.status !== 'onaylandi' || p.started_at || Date.now() < new Date(p.start_at).getTime() - 3600000 || (p.foreman_id !== who.id && who.role !== 1 && who.role !== 4))
        throw new Error('Bu mesai başlatılamaz');
      for (const row of a.p_rows as Row[]) {
        const m = db.overtime_members.find((x) => x.plan_id === p.id && x.personnel_id === row.personnel_id && x.response === 'kabul');
        if (m) Object.assign(m, { final_start: row.start ?? null, final_end: null });
      }
      p.started_at = nowIso();
      return null;
    }
    case 'close_overtime': {
      const p = db.overtime_plans.find((x) => x.id === a.p_plan);
      if (!p || !who || p.status !== 'onaylandi' || !p.started_at || (p.foreman_id !== who.id && who.role !== 1 && who.role !== 4))
        throw new Error('Bu mesai kapatılamaz');
      for (const row of a.p_rows as Row[]) {
        if (row.start && row.end && row.end <= row.start) throw new Error('Çıkış saati girişten sonra olmalı');
        const m = db.overtime_members.find((x) => x.plan_id === p.id && x.personnel_id === row.personnel_id && x.response === 'kabul');
        if (m) Object.assign(m, { final_start: row.start ?? null, final_end: row.end ?? null });
      }
      Object.assign(p, { status: 'kapandi', closed_at: nowIso() });
      return null;
    }
    case 'my_performance': {
      if (!who) return [];
      const from = a.p_from ?? new Date(Date.now() - 86400000).toISOString();
      const to = a.p_to ?? nowIso();
      const end = (w: Row) => (w.finished_at ? new Date(w.finished_at).getTime() : Date.now());
      return db.work_logs
        .filter((w) => w.personnel_id === who.id && w.started_at < to && (!w.finished_at || w.finished_at >= from))
        .map((w) => {
          const st = db.project_steps.find((x) => x.id === w.project_step_id);
          const all = db.work_logs.filter((x) => x.project_step_id === w.project_step_id);
          return {
            id: w.id,
            started_at: w.started_at,
            finished_at: w.finished_at,
            project_step_id: w.project_step_id,
            project_code: db.projects.find((x) => x.id === st?.project_id)?.code ?? null,
            product: db.products.find((x) => x.id === st?.product_id)?.name ?? null,
            step: st?.name ?? null,
            step_status: st?.status ?? 'bekliyor',
            planned_minutes: st?.planned_minutes ?? 0,
            step_minutes: all.reduce((t, x) => t + (end(x) - new Date(x.started_at).getTime()) / 60000, 0),
            step_people: new Set(all.map((x) => x.personnel_id)).size,
          };
        })
        .sort((x, y) => x.started_at.localeCompare(y.started_at));
    }
    case 'my_work_logs': {
      if (!who) return [];
      const from = a.p_from ?? new Date(Date.now() - 60 * 86400000).toISOString();
      return db.work_logs
        .filter((w) => w.personnel_id === who.id && w.started_at >= from)
        .map((w) => {
          const st = db.project_steps.find((x) => x.id === w.project_step_id);
          const pr = db.projects.find((x) => x.id === st?.project_id);
          return {
            id: w.id,
            started_at: w.started_at,
            finished_at: w.finished_at,
            project_code: pr?.code ?? null,
            customer: db.customers.find((x) => x.id === pr?.customer_id)?.name ?? null,
            product: db.products.find((x) => x.id === st?.product_id)?.name ?? null,
            step: st?.name ?? null,
            coat_name: st?.coat_name ?? null,
            planned_minutes: st?.planned_minutes ?? 0,
          };
        })
        .sort((x, y) => y.started_at.localeCompare(x.started_at));
    }
    case 'leave_balances': {
      if (!who || who.role === 3) throw new Error('Yetkiniz yok');
      const year = new Date().getFullYear();
      return db.personnel
        .filter((p) => a.p_ids.includes(p.id))
        .map((p) => {
          const mine = db.leave_requests.filter(
            (l) => l.requester_id === p.id && l.leave_type === 'Yıllık izin' && new Date(l.start_at).getFullYear() === year,
          );
          const sum = (st: string[]) => mine.filter((l) => st.includes(l.status)).reduce((t, l) => t + leaveDays(l.start_at, l.end_at), 0);
          return {
            personnel_id: p.id,
            entitled: p.annual_leave_days ?? 14,
            used: sum(['onaylandi']),
            pending: sum(['postabasi_bekliyor', 'ustabasi_bekliyor', 'yonetici_bekliyor']),
          };
        });
    }
    case 'add_stock': {
      if (!who || ![1, 4].includes(who.role)) throw new Error('Depo girişini ustabaşı veya yönetici yapar');
      if (!(a.p_quantity > 0)) throw new Error('Miktarı yazın');
      stockMove({ material_id: a.p_material, quantity: a.p_quantity, kind: 'giris', doc_no: a.p_doc_no || null, lot: a.p_lot || null, expiry: a.p_expiry ?? null, note: a.p_note || null });
      return db.stock_movements.length;
    }
    case 'count_stock': {
      if (!who || ![1, 4].includes(who.role)) throw new Error('Yetkiniz yok');
      const cur = db.stock_movements.filter((x) => x.material_id === a.p_material).reduce((t, x) => t + x.quantity, 0);
      if (a.p_counted !== cur) stockMove({ material_id: a.p_material, quantity: a.p_counted - cur, kind: 'duzeltme', note: a.p_note || 'Sayım' });
      return null;
    }
    case 'set_min_stock': {
      if (!who || ![1, 4].includes(who.role)) throw new Error('Yetkiniz yok');
      const m = db.materials.find((x) => x.id === a.p_material);
      if (m) m.min_stock = a.p_min > 0 ? a.p_min : null;
      return null;
    }
    case 'add_paint': {
      if (!who || ![1, 4].includes(who.role)) throw new Error('Yetkiniz yok');
      const name = String(a.p_name ?? '').trim();
      if (!name) throw new Error('Boya adını yazın');
      const ex = db.materials.find((x) => x.name === name);
      if (ex) return ex.id;
      const cat = db.material_categories.find((x) => x.name === 'Boya')?.id ?? null;
      const id = nextId('materials');
      db.materials.push({ id, name, unit: a.p_unit || 'lt', category_id: cat, sort_order: 99, is_active: true, min_stock: null });
      return id;
    }
    case 'request_paint': {
      if (!who) throw new Error('Oturum bulunamadı');
      const pp = VIEWS.v_project_paints().find((x) => x.id === a.p_project_paint);
      if (!pp) throw new Error('Boya satırı bulunamadı');
      const q = a.p_cans > 0 && pp.can_size ? Math.round(a.p_cans * pp.can_size * 100) / 100 : a.p_quantity;
      if (!(q > 0)) throw new Error('Miktarı seçin');
      const r = (demoClient.from('material_requests') as any).insert({
        requester_id: who.id, project_id: pp.project_id, material_id: pp.material_id, material_text: `${pp.material} · ${pp.coat}`,
        quantity: q, unit: pp.unit, note: a.p_note || null, project_paint_id: pp.id, cans: a.p_cans > 0 && pp.can_size ? a.p_cans : null,
      });
      (r as any).run();
      return null;
    }
    default:
      throw new Error(`Demo: ${name} fonksiyonu yok`);
  }
}

const delay = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 150));

export const demoClient = {
  from: (t: string) => new Query(t),
  rpc: (name: string, args: Row = {}) => {
    try {
      return delay({ data: rpcRun(name, args), error: null });
    } catch (e) {
      return delay({ data: null, error: { message: (e as Error).message } });
    }
  },
  auth: {
    getSession: () => delay({ data: { session: session() }, error: null }),
    signInAnonymously: () => {
      pendingAnon = true;
      setTimeout(() => emit('SIGNED_IN'), 0);
      return delay({ data: { session: session() }, error: null });
    },
    // Önizleme: kod gönderilmez; 6 haneli herhangi bir kod kabul edilir
    signInWithOtp: () => delay({ data: {}, error: null }),
    verifyOtp: ({ email, token }: { email: string; token: string }) => {
      if (!/^\d{6,8}$/.test(token)) return delay({ data: null, error: { message: 'Token has expired or is invalid' } });
      userId = null;
      pendingAnon = true;
      pendingEmail = email.trim().toLowerCase();
      setTimeout(() => emit('SIGNED_IN'), 0);
      return delay({ data: { session: session() }, error: null });
    },
    signInWithPassword: ({ email }: { email: string; password: string }) => {
      const p = db.personnel.find((x) => x.email === email.toLowerCase() && x.role === 1);
      if (!p) return delay({ data: null, error: { message: 'Invalid login credentials' } });
      demoSignIn(p.id);
      return delay({ data: { session: session() }, error: null });
    },
    signOut: () => {
      userId = null;
      pendingAnon = false;
      pendingEmail = null;
      writeUser(null);
      emit('SIGNED_OUT');
      return delay({ error: null });
    },
    onAuthStateChange: (fn: (e: string, s: any) => void) => {
      listeners.add(fn);
      return { data: { subscription: { unsubscribe: () => listeners.delete(fn) } } };
    },
  },
};

export const DEMO_USERS = [
  { id: 1, label: 'Yönetici' },
  { id: 2, label: 'Postabaşı' },
  { id: 3, label: 'Personel' },
  { id: 9, label: 'Ustabaşı' },
];
