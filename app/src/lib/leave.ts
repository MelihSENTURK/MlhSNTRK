import { supabase } from './supabase';

export const ANNUAL = 'Yıllık izin';

export type LeaveBalance = { personnel_id: number; entitled: number; used: number; pending: number };

/** İzin gün sayısı: başlangıç ve bitiş günü dahil, Pazar sayılmaz (veritabanındaki leave_days ile aynı kural). */
export function leaveDays(start: string, end: string): number {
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
