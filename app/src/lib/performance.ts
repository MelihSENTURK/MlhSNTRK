import { dayKey } from './overtime';
import { loadTeams, personShift, SHIFT_INFO, type TeamInfo } from './shifts';
import { supabase } from './supabase';
import type { Personnel } from './types';
import { must } from './use-load';

/**
 * Çalışma oranı: vardiya içinde iş kaydı açık geçen süre / vardiyanın şu ana kadar geçen net süresi.
 * Net süre = geçen süre − vakti geçmiş molalar. Molalarda açık kalan iş kaydı da çalışma sayılmaz.
 * Pazar, resmi tatiller ve onaylı izinler hesaba girmez. Mesailer (vardiya dışı) bu orana girmez.
 */

/** Mola: ad (Çay / Yemek), saat ("10:00") ve süre (dk). Her vardiyanın kendi molaları var. */
export type BreakItem = { name: string; at: string; min: number };
export type Breaks = Record<number, BreakItem[]>;
const three = (a: string, b: string, c: string): BreakItem[] => [
  { name: 'Çay', at: a, min: 15 },
  { name: 'Yemek', at: b, min: 30 },
  { name: 'Çay', at: c, min: 15 },
];
export const DEFAULT_BREAKS: Breaks = {
  1: three('02:00', '04:00', '06:00'),
  2: three('10:00', '12:00', '14:00'),
  3: three('18:00', '20:00', '22:00'),
};
export const BREAKS_KEY = 'molalar';

/** "10:00" → günün dakikası; geçersizse null */
export const clockMin = (s: string) => {
  const m = String(s).trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[1]) < 24 && Number(m[2]) < 60 ? v : null;
};

export function parseBreaks(settings: { key: string; value: string }[]): Breaks {
  const raw = settings.find((s) => s.key === BREAKS_KEY)?.value;
  if (!raw) return DEFAULT_BREAKS;
  try {
    const v = JSON.parse(raw) as Record<string, BreakItem[]>;
    const out: Breaks = { ...DEFAULT_BREAKS };
    for (const n of [1, 2, 3])
      if (Array.isArray(v[n]))
        out[n] = v[n].filter((x) => x && clockMin(x.at) !== null && Number(x.min) >= 0).map((x) => ({ name: String(x.name || 'Mola'), at: x.at, min: Number(x.min) }));
    return out;
  } catch {
    return DEFAULT_BREAKS;
  }
}

/** Vardiyanın net süresi (8 saat − molalar), dk */
export const netShift = (b: Breaks, shift: number) => 480 - (b[shift] ?? []).reduce((t, x) => t + x.min, 0);

/** Performans hesabı için ortak veriler: ekipler, molalar, resmi tatiller */
export type PerfContext = { teams: TeamInfo; breaks: Breaks; holidays: Set<string> };

export async function loadPerfContext(teams?: TeamInfo): Promise<PerfContext> {
  const [settings, holidays, t] = await Promise.all([
    must<{ key: string; value: string }[]>(supabase.from('app_settings').select('key, value')),
    must<{ day: string }[]>(supabase.from('holidays').select('day')),
    teams ?? loadTeams(),
  ]);
  return { teams: t, breaks: parseBreaks(settings), holidays: new Set(holidays.map((h) => h.day)) };
}

type Range = [number, number];
const MIN = 60000;
const ov = (a: Range, b: Range) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));

export type ShiftDay = { shift: number; start: number; end: number; breaks: Range[] };

/** Kişinin o günkü vardiya penceresi (Pazar ve resmi tatilde, vardiyası yoksa null) */
export function shiftDay(p: Personnel, day: Date, ctx: PerfContext): ShiftDay | null {
  if (day.getDay() === 0 || ctx.holidays.has(dayKey(day))) return null;
  const shift = personShift(p, day, ctx.teams);
  const info = shift ? SHIFT_INFO[shift] : null;
  if (!shift || !info) return null;
  const d = new Date(day);
  d.setHours(info.start, 0, 0, 0);
  const start = d.getTime();
  const day0 = new Date(day);
  day0.setHours(0, 0, 0, 0);
  const breaks: Range[] = (ctx.breaks[shift] ?? [])
    .filter((x) => x.min > 0)
    .map((x) => {
      const at = day0.getTime() + clockMin(x.at)! * MIN;
      return [at, at + x.min * MIN] as Range;
    });
  return { shift, start, end: start + 8 * 60 * MIN, breaks };
}

type LogTimes = { started_at: string; finished_at: string | null };
const logRange = (l: LogTimes, now: number): Range => [
  new Date(l.started_at).getTime(),
  l.finished_at ? new Date(l.finished_at).getTime() : now,
];

/** Bir aralığın molalar ve izinler dışında kalan kısmı (dk) */
function netOverlap(r: Range, win: Range, gaps: Range[]) {
  let m = ov(r, win);
  for (const g of gaps) m -= ov(r, [Math.max(g[0], win[0]), Math.min(g[1], win[1])]);
  return Math.max(0, m) / MIN;
}

export type Utilization = { avail: number; worked: number };

/**
 * Kişinin [from, to) dönemindeki çalışma oranı bileşenleri (dk).
 * avail: vardiyanın şu ana kadar geçen net süresi; worked: bu sürede açık iş kaydı.
 * leaves: onaylı izinler (bu saatler iki taraftan da düşülür).
 */
export function utilization(
  p: Personnel,
  logs: LogTimes[],
  from: Date,
  to: Date,
  ctx: PerfContext,
  leaves: LogTimes[] = [],
  now = Date.now(),
  perDay?: (key: string, u: Utilization) => void,
): Utilization {
  const res = { avail: 0, worked: 0 };
  const upto = Math.min(to.getTime(), now);
  const day = new Date(from);
  day.setHours(0, 0, 0, 0);
  const leaveRanges = leaves.map((l) => logRange(l, now));
  const logRanges = logs.map((l) => logRange(l, now));
  for (; day.getTime() < upto; day.setDate(day.getDate() + 1)) {
    const s = shiftDay(p, day, ctx);
    if (!s) continue;
    const win: Range = [Math.max(s.start, from.getTime()), Math.min(s.end, upto)];
    if (win[1] <= win[0]) continue;
    const gaps = [...s.breaks, ...leaveRanges];
    const avail = netOverlap(win, win, gaps);
    let worked = 0;
    for (const r of logRanges) worked += netOverlap(r, win, gaps);
    res.avail += avail;
    res.worked += Math.min(worked, avail);
    perDay?.(dayKey(day), { avail, worked: Math.min(worked, avail) });
  }
  return res;
}

/** Çalışma oranı yüzdesi (net süre 1 dk'dan azsa null) */
export const workRate = (u: { avail: number; worked: number }) =>
  u.avail >= 1 ? Math.round((100 * u.worked) / u.avail) : null;

/** Personelin kendi iş kayıtları (verim için adımın toplam süresiyle) */
export type MyPerfLog = {
  id: number;
  started_at: string;
  finished_at: string | null;
  project_step_id: number;
  project_code: string | null;
  product: string | null;
  step: string | null;
  step_status: string;
  planned_minutes: number;
  step_minutes: number;
  step_people: number;
};

/** Adımın verimi: plan / tüm personelin toplam süresi (yalnızca biten adımlarda) */
export const stepEfficiency = (l: { step_status: string; planned_minutes: number; step_minutes: number }) =>
  l.step_status === 'bitti' && l.planned_minutes > 0 && l.step_minutes >= 1
    ? Math.round((100 * l.planned_minutes) / Number(l.step_minutes))
    : null;

const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
export const fmtClock = hhmm;

/** Personel ekranı: bugünün (ya da bu haftanın) performans özeti */
export async function loadMyPerformance(me: Personnel, kind: 'gun' | 'hafta' | 'ay') {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  if (kind === 'hafta') from.setDate(from.getDate() - ((from.getDay() + 6) % 7));
  if (kind === 'ay') from.setDate(1);
  const to = new Date(from);
  if (kind === 'ay') to.setMonth(to.getMonth() + 1);
  else to.setDate(to.getDate() + (kind === 'hafta' ? 7 : 1));
  const [ctx, logs, leaves] = await Promise.all([
    loadPerfContext(),
    must<MyPerfLog[]>(supabase.rpc('my_performance', { p_from: from.toISOString(), p_to: to.toISOString() })),
    must<{ start_at: string; end_at: string }[]>(
      supabase
        .from('leave_requests')
        .select('start_at, end_at')
        .eq('requester_id', me.id)
        .eq('status', 'onaylandi')
        .lt('start_at', to.toISOString())
        .gte('end_at', from.toISOString()),
    ).then((r) => r.map((x) => ({ started_at: x.start_at, finished_at: x.end_at }))),
  ]);
  const now = Date.now();
  const u = utilization(me, logs, from, to, ctx, leaves, now);
  // Verim: biten adımlarda kişinin payı = plan × (kişinin süresi / adımın toplam süresi)
  let earned = 0;
  let measured = 0;
  const own = new Map<number, number>();
  for (const l of logs) {
    const r = logRange(l, now);
    own.set(l.project_step_id, (own.get(l.project_step_id) ?? 0) + (r[1] - r[0]) / MIN);
  }
  for (const [stepId, m] of own) {
    const l = logs.find((x) => x.project_step_id === stepId)!;
    if (stepEfficiency(l) === null) continue;
    measured += m;
    earned += (l.planned_minutes * m) / Number(l.step_minutes);
  }
  const today = shiftDay(me, new Date(), ctx);
  return { ...u, earned, measured, logs, today, breaks: today ? (ctx.breaks[today.shift] ?? []) : [] };
}
