import { dayKey } from './overtime';
import { utilization, type PerfContext } from './performance';
import { supabase } from './supabase';
import type { Personnel } from './types';
import { must } from './use-load';

/** Rapor dönemi: gün / hafta (Pazartesi başlar) / ay; offset 0 = içinde bulunulan dönem. */
export type PeriodKind = 'gun' | 'hafta' | 'ay';

export function periodRange(kind: PeriodKind, offset: number) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (kind === 'gun') start.setDate(start.getDate() + offset);
  if (kind === 'hafta') start.setDate(start.getDate() - ((start.getDay() + 6) % 7) + 7 * offset);
  if (kind === 'ay') {
    start.setDate(1);
    start.setMonth(start.getMonth() + offset);
  }
  const end = new Date(start);
  if (kind === 'gun') end.setDate(end.getDate() + 1);
  if (kind === 'hafta') end.setDate(end.getDate() + 7);
  if (kind === 'ay') end.setMonth(end.getMonth() + 1);
  return { start, end };
}

const MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];
const pad = (n: number) => String(n).padStart(2, '0');
const dm = (d: Date) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;

export function periodLabel(kind: PeriodKind, offset: number) {
  const { start, end } = periodRange(kind, offset);
  if (kind === 'gun') {
    const name = offset === 0 ? 'Bugün' : offset === -1 ? 'Dün' : '';
    return `${name ? `${name} · ` : ''}${dm(start)}.${start.getFullYear()}`;
  }
  if (kind === 'hafta') {
    const last = new Date(end.getTime() - 86400000);
    return `${offset === 0 ? 'Bu hafta · ' : ''}${dm(start)} – ${dm(last)}`;
  }
  return `${MONTHS[start.getMonth()]} ${start.getFullYear()}`;
}

type StepInfo = {
  id: number;
  name: string;
  status: string;
  planned_minutes: number;
  finished_at: string | null;
  products: { name: string } | null;
  projects: { code: string } | null;
};
export type ReportLog = {
  id: number;
  personnel_id: number;
  project_step_id: number;
  started_at: string;
  finished_at: string | null;
  project_steps: StepInfo | null;
};
type Req = { id: number; requester_id: number; status: string; created_at: string };
export type MaterialReq = Req & {
  quantity: number | null;
  unit: string | null;
  material_text: string | null;
  materials: { name: string } | null;
};
export type LeaveReq = Req & { leave_type: string; start_at: string; end_at: string };
export type Balance = { personnel_id: number; entitled: number; used: number; pending: number };

/** Kişi bazlı dönem özeti */
export type PersonStats = {
  minutes: number; // dönemde çalışılan süre (devam eden iş şu ana kadar)
  earned: number; // biten adımlarda kişinin payına düşen plan süresi
  measured: number; // biten adımlarda çalıştığı süre (verimlilik paydası)
  logs: ReportLog[]; // döneme düşen iş kayıtları
  finished: ReportLog[]; // dönemde bitirdiği iş kayıtları
  current: ReportLog | null;
  avail: number; // vardiyanın geçen net süresi (molalar ve izinler hariç)
  worked: number; // bu süre içinde açık iş kaydı (çalışma oranı = worked / avail)
  material: MaterialReq[];
  leave: LeaveReq[];
};

/** Verimlilik = plan süresi / gerçek süre (biten adımlarda). %100 = plana göre; üstü daha hızlı. */
export const efficiency = (s: { earned: number; measured: number }) =>
  s.measured >= 1 ? Math.round((100 * s.earned) / s.measured) : null;

const overlap = (l: { started_at: string; finished_at: string | null }, a: number, b: number) => {
  const s = Math.max(new Date(l.started_at).getTime(), a);
  const e = Math.min(l.finished_at ? new Date(l.finished_at).getTime() : Date.now(), b);
  return e > s ? (e - s) / 60000 : 0;
};

/** Günlük özet satırı */
export type DayStats = {
  minutes: number;
  earned: number;
  measured: number;
  avail: number;
  worked: number;
  finished: number;
  people: Set<number>;
};

export async function loadReport(people: Personnel[], start: Date, end: Date, ctx?: PerfContext) {
  const from = start.toISOString();
  const to = end.toISOString();
  const ids = people.map((p) => p.id);
  const stepSel = 'id, name, status, planned_minutes, finished_at, products(name), projects(code)';
  const sel = `id, personnel_id, project_step_id, started_at, finished_at, project_steps(${stepSel})`;
  // Dönemle kesişen kayıtlar: dönem bitmeden başlamış ve (dönem başından sonra bitmiş ya da hâlâ açık)
  const [ended, open, material, leave, balances] = await Promise.all([
    must<ReportLog[]>(supabase.from('work_logs').select(sel).lt('started_at', to).gte('finished_at', from)),
    must<ReportLog[]>(supabase.from('work_logs').select(sel).lt('started_at', to).is('finished_at', null)),
    must<MaterialReq[]>(
      supabase
        .from('material_requests')
        .select('id, requester_id, status, created_at, quantity, unit, material_text, materials(name)')
        .gte('created_at', from)
        .lt('created_at', to)
        .order('created_at', { ascending: false }),
    ),
    must<LeaveReq[]>(
      supabase
        .from('leave_requests')
        .select('id, requester_id, status, created_at, leave_type, start_at, end_at')
        .lt('start_at', to)
        .gte('end_at', from)
        .order('start_at'),
    ),
    ids.length ? must<Balance[]>(supabase.rpc('leave_balances', { p_ids: ids })) : Promise.resolve([] as Balance[]),
  ]);
  const logs = [...ended, ...open].filter((l) => ids.includes(l.personnel_id));

  // Biten adımlarda kişinin payı: adımın planı × (kişinin süresi / adımdaki toplam süre)
  const doneSteps = [...new Set(logs.filter((l) => l.project_steps?.status === 'bitti').map((l) => l.project_step_id))];
  const stepLogs = doneSteps.length
    ? await must<{ project_step_id: number; started_at: string; finished_at: string | null }[]>(
        supabase.from('work_logs').select('project_step_id, started_at, finished_at').in('project_step_id', doneSteps),
      )
    : [];
  const stepTotal = new Map<number, number>();
  for (const l of stepLogs)
    stepTotal.set(l.project_step_id, (stepTotal.get(l.project_step_id) ?? 0) + overlap(l, 0, Infinity));

  const a = start.getTime();
  const b = end.getTime();
  const stats = new Map<number, PersonStats>();
  for (const id of ids)
    stats.set(id, {
      minutes: 0,
      earned: 0,
      measured: 0,
      logs: [],
      finished: [],
      current: null,
      avail: 0,
      worked: 0,
      material: [],
      leave: [],
    });
  for (const l of logs) {
    const st = stats.get(l.personnel_id)!;
    const m = overlap(l, a, b);
    if (m <= 0 && l.finished_at) continue;
    st.minutes += m;
    st.logs.push(l);
    if (!l.finished_at) st.current = l;
    if (l.finished_at && new Date(l.finished_at).getTime() < b) st.finished.push(l);
    const step = l.project_steps;
    const total = stepTotal.get(l.project_step_id) ?? 0;
    if (step?.status === 'bitti' && total > 0) {
      st.measured += m;
      st.earned += (step.planned_minutes * m) / total;
    }
  }
  // Günlük kırılım (hafta/ay görünümü için)
  const daily = new Map<string, DayStats>();
  const dayOf = (k: string) => {
    let d = daily.get(k);
    if (!d) daily.set(k, (d = { minutes: 0, earned: 0, measured: 0, avail: 0, worked: 0, finished: 0, people: new Set() }));
    return d;
  };
  const days: [string, number, number][] = [];
  for (const d = new Date(start); d < end; d.setDate(d.getDate() + 1)) {
    const n = new Date(d);
    n.setDate(n.getDate() + 1);
    days.push([dayKey(d), d.getTime(), n.getTime()]);
  }
  for (const l of logs) {
    const step = l.project_steps;
    const total = stepTotal.get(l.project_step_id) ?? 0;
    const done = step?.status === 'bitti' && total > 0;
    for (const [k, x, y] of days) {
      const m = overlap(l, x, y);
      if (m <= 0) continue;
      const d = dayOf(k);
      d.minutes += m;
      d.people.add(l.personnel_id);
      if (done) {
        d.measured += m;
        d.earned += (step!.planned_minutes * m) / total;
      }
    }
    if (l.finished_at) {
      const f = new Date(l.finished_at);
      if (f >= start && f < end) dayOf(dayKey(f)).finished++;
    }
  }
  // Çalışma oranı: vardiya penceresi, molalar ve onaylı izinler
  if (ctx)
    for (const p of people) {
      const st = stats.get(p.id)!;
      const leaves = leave
        .filter((r) => r.requester_id === p.id && r.status === 'onaylandi')
        .map((r) => ({ started_at: r.start_at, finished_at: r.end_at }));
      const u = utilization(p, st.logs, start, end, ctx, leaves, Date.now(), (k, x) => {
        const d = dayOf(k);
        d.avail += x.avail;
        d.worked += x.worked;
      });
      st.avail = u.avail;
      st.worked = u.worked;
    }

  for (const r of material) stats.get(r.requester_id)?.material.push(r);
  for (const r of leave) stats.get(r.requester_id)?.leave.push(r);
  for (const st of stats.values()) st.logs.sort((x, y) => x.started_at.localeCompare(y.started_at));

  return { stats, daily, balances: new Map(balances.map((x) => [x.personnel_id, x])) };
}

export type Report = Awaited<ReturnType<typeof loadReport>>;

export function sumStats(list: (PersonStats | undefined)[]) {
  const t = { minutes: 0, earned: 0, measured: 0, avail: 0, worked: 0, finished: 0, material: 0, leave: 0, working: 0 };
  for (const s of list) {
    if (!s) continue;
    t.minutes += s.minutes;
    t.earned += s.earned;
    t.measured += s.measured;
    t.avail += s.avail;
    t.worked += s.worked;
    t.finished += s.finished.length;
    t.material += s.material.length;
    t.leave += s.leave.length;
    if (s.current) t.working++;
  }
  return t;
}

/** Rapor grupları: 1 gece, 2 gündüz, 3 akşam; ekibi/vardiyası olmayanlar en sonda */
export const SHIFTS: { key: number | null; label: string }[] = [
  { key: 1, label: '1. vardiya · gece 00-08' },
  { key: 2, label: '2. vardiya · gündüz 08-16' },
  { key: 3, label: '3. vardiya · akşam 16-24' },
  { key: null, label: 'Vardiyası belirsiz' },
];
