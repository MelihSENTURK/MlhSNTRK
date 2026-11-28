import { supabase } from './supabase';
import { must } from './use-load';

export const ANNUAL = 'Yıllık izin';

export type LeaveBalance = { personnel_id: number; entitled: number; used: number; pending: number };

/** İzin gün sayısı: başlangıç ve bitiş günü dahil, Pazar sayılmaz (veritabanındaki leave_days ile aynı kural). */
export function leaveDays(start: string | Date, end: string | Date): number {
  const d = new Date(start);
  d.setHours(12, 0, 0, 0);
  const last = new Date(end);
  last.setHours(12, 0, 0, 0);
  let n = 0;
  while (d <= last) {
    if (d.getDay() !== 0) n++;
    d.setDate(d.getDate() + 1);
  }
  return n;
}

/** Bu yılki yıllık izin durumu: hak, kullanılan (onaylı), onay bekleyen. Kalan = hak - kullanılan. */
export async function loadBalances(ids: number[]): Promise<Map<number, LeaveBalance>> {
  const map = new Map<number, LeaveBalance>();
  if (!ids.length) return map;
  const { data, error } = await supabase.rpc('leave_balances', { p_ids: ids });
  if (error) throw error;
  for (const b of (data ?? []) as LeaveBalance[])
    map.set(b.personnel_id, { ...b, entitled: Number(b.entitled), used: Number(b.used), pending: Number(b.pending) });
  return map;
}

export const remaining = (b: LeaveBalance) => b.entitled - b.used;

export const fmtDays = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1).replace('.', ',')} gün`;

export type MyLeaveBalance = { entitled: number; used: number; pending: number };

/** Kişinin kendi bu yılki yıllık izin durumu (leave_balances yalnızca rol 1-2 için; personel kendi kayıtlarından hesaplar). */
export async function loadMyLeaveBalance(personnelId: number): Promise<MyLeaveBalance> {
  const year = new Date().getFullYear();
  const [person, reqs] = await Promise.all([
    must<{ annual_leave_days: number | null }>(
      supabase.from('personnel').select('annual_leave_days').eq('id', personnelId).single(),
    ),
    must<{ status: string; start_at: string; end_at: string }[]>(
      supabase
        .from('leave_requests')
        .select('status, start_at, end_at')
        .eq('requester_id', personnelId)
        .eq('leave_type', ANNUAL)
        .gte('start_at', new Date(year, 0, 1).toISOString())
        .lt('start_at', new Date(year + 1, 0, 1).toISOString()),
    ),
  ]);
  const sum = (st: string[]) =>
    reqs.filter((r) => st.includes(r.status)).reduce((t, r) => t + leaveDays(r.start_at, r.end_at), 0);
  return {
    entitled: Number(person.annual_leave_days ?? 14),
    used: sum(['onaylandi']),
    pending: sum(['postabasi_bekliyor', 'ustabasi_bekliyor', 'yonetici_bekliyor']),
  };
}
