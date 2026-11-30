import { colors } from '@/components/ui';
import { supabase } from './supabase';
import type { Personnel } from './types';
import { must } from './use-load';

export type OvertimeStatus =
  | 'personel_bekliyor'
  | 'ustabasi_bekliyor'
  | 'yonetici_bekliyor'
  | 'onaylandi'
  | 'reddedildi'
  | 'iptal'
  | 'kapandi';

export type OvertimePlan = {
  id: number;
  foreman_id: number;
  start_at: string;
  end_at: string;
  reason: string;
  project_id: number | null;
  product_id: number | null;
  work_type: string | null;
  status: OvertimeStatus;
  ustabasi_id: number | null;
  ustabasi_at: string | null;
  admin_id: number | null;
  admin_at: string | null;
  reject_reason: string | null;
  closed_at: string | null;
  started_at: string | null; // postabaşı başlangıç saatlerini onayladığında
  created_at: string;
  projects?: { code: string } | null;
  products?: { name: string } | null;
  personnel?: { full_name: string } | null; // planlayan postabaşı
};

export type OvertimeMember = {
  plan_id: number;
  personnel_id: number;
  response: 'bekliyor' | 'kabul' | 'ret';
  responded_at: string | null;
  check_in: string | null;
  check_out: string | null;
  final_start: string | null;
  final_end: string | null;
  personnel?: { full_name: string; department: string | null } | null;
};

export type PlanWithMembers = OvertimePlan & { members: OvertimeMember[] };

export const OT_STATUS: Record<OvertimeStatus, { text: string; color: string }> = {
  personel_bekliyor: { text: 'Personel yanıtı bekleniyor', color: colors.amber },
  ustabasi_bekliyor: { text: 'Ustabaşı onayı bekliyor', color: colors.amber },
  yonetici_bekliyor: { text: 'Yönetici onayı bekliyor', color: colors.amber },
  onaylandi: { text: 'Onaylandı', color: colors.green },
  reddedildi: { text: 'Reddedildi', color: colors.red },
  iptal: { text: 'İptal', color: colors.muted },
  kapandi: { text: 'Kapandı', color: colors.blue },
};

export const RESPONSE_TEXT = { bekliyor: 'Yanıt bekleniyor', kabul: 'Kabul etti', ret: 'Katılmıyor' };

const PLAN_SEL = '*, projects(code), products(name), personnel!overtime_plans_foreman_id_fkey(full_name)';
const MEMBER_SEL = '*, personnel(full_name, department)';

/** Planlar ve katılımcıları (iki ayrı sorgu; plan_id ile birleştirilir) */
export async function loadPlans(opts: { foremanId?: number; ids?: number[] } = {}): Promise<PlanWithMembers[]> {
  let q = supabase.from('overtime_plans').select(PLAN_SEL).order('start_at', { ascending: false });
  if (opts.foremanId) q = q.eq('foreman_id', opts.foremanId);
  if (opts.ids) q = q.in('id', opts.ids.length ? opts.ids : [-1]);
  const plans = await must<OvertimePlan[]>(q);
  const members = plans.length
    ? await must<OvertimeMember[]>(
        supabase
          .from('overtime_members')
          .select(MEMBER_SEL)
          .in(
            'plan_id',
            plans.map((p) => p.id),
          ),
      )
    : [];
  return plans.map((p) => ({ ...p, members: members.filter((m) => m.plan_id === p.id) }));
}

/** Personelin davet edildiği mesailer (kendi satırı `mine` olarak) */
export async function loadMyOvertime(meId: number) {
  const mine = await must<OvertimeMember[]>(supabase.from('overtime_members').select('*').eq('personnel_id', meId));
  const plans = await loadPlans({ ids: mine.map((m) => m.plan_id) });
  return plans.map((p) => ({ ...p, mine: mine.find((m) => m.plan_id === p.id)! }));
}

const pad = (n: number) => String(n).padStart(2, '0');
const hm = (iso: string | null | undefined) => {
  if (!iso) return '–';
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export { hm };
const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

/** "Cumartesi 29.11 · 16:00-20:00" */
export function planWhen(p: { start_at: string; end_at: string }) {
  const s = new Date(p.start_at);
  return `${DAYS[s.getDay()]} ${pad(s.getDate())}.${pad(s.getMonth() + 1)} · ${hm(p.start_at)}-${hm(p.end_at)}`;
}

export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Mesai türü (veritabanındaki overtime_kind ile aynı): resmi tatil > Pazar > Cumartesi > hafta içi */
export function overtimeKind(iso: string, holidays: Set<string>) {
  const d = new Date(iso);
  if (holidays.has(dayKey(d))) return 'Resmi tatil';
  if (d.getDay() === 0) return 'Pazar';
  if (d.getDay() === 6) return 'Cumartesi';
  return 'Hafta içi';
}
export const KINDS = ['Hafta içi', 'Cumartesi', 'Pazar', 'Resmi tatil'] as const;

export async function loadHolidays() {
  return must<{ day: string; name: string }[]>(supabase.from('holidays').select('*').order('day'));
}

/** Kişinin kapanmış mesaideki onaylı dakikası */
export const memberMinutes = (m: OvertimeMember) =>
  m.final_start && m.final_end
    ? Math.max(0, (new Date(m.final_end).getTime() - new Date(m.final_start).getTime()) / 60000)
    : 0;

/** Planın onay sırası rolün önünde mi */
export function waitingFor(p: OvertimePlan, me: Personnel) {
  if (me.role === 1) return p.status === 'ustabasi_bekliyor' || p.status === 'yonetici_bekliyor';
  if (me.role === 4) return p.status === 'ustabasi_bekliyor';
  return false;
}

/** Postabaşının başlangıç saatlerini onaylaması gereken mesai: onaylı, başlamasına 1 saatten az kalmış */
export const needsStart = (p: OvertimePlan) =>
  p.status === 'onaylandi' && !p.started_at && new Date(p.start_at).getTime() - 3600000 <= Date.now();
/** Postabaşının çıkışları onaylayıp kapatması gereken mesai: başlamış ve bitiş saati geçmiş */
export const needsClosing = (p: OvertimePlan) =>
  p.status === 'onaylandi' && !!p.started_at && new Date(p.end_at).getTime() < Date.now();
/** Postabaşından onay bekleyen (başlangıç veya çıkış) */
export const needsForeman = (p: OvertimePlan) => needsStart(p) || needsClosing(p);

/** "DS26-1110 · Kazan · Boya" (boş alanlar atlanır) */
export const planWork = (p: OvertimePlan) =>
  [p.projects?.code, p.products?.name, p.work_type].filter(Boolean).join(' · ');

/** "Gerekçe · DS26-1110 · Kazan · Boya" (gerekçe isteğe bağlı) */
export const planDesc = (p: OvertimePlan) => [p.reason, planWork(p)].filter(Boolean).join(' · ');
