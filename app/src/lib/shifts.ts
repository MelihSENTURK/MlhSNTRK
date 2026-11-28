import { supabase } from './supabase';
import type { Personnel } from './types';
import { must } from './use-load';

/** Vardiyalar: 1 = gece 00-08, 2 = gündüz 08-16, 3 = akşam 16-24 */
export const SHIFT_INFO: Record<number, { label: string; hours: string; start: number }> = {
  1: { label: '1. vardiya (gece)', hours: '00:00-08:00', start: 0 },
  2: { label: '2. vardiya (gündüz)', hours: '08:00-16:00', start: 8 },
  3: { label: '3. vardiya (akşam)', hours: '16:00-24:00', start: 16 },
};
export const shiftName = (s: number | null | undefined) => (s ? `${s}. vardiya` : 'vardiya yok');

/** Döngü: 2 -> 1 -> 3 -> 2 (her hafta Pazartesi değişir) */
export const CYCLE = [2, 1, 3];

export type Team = {
  id: number;
  name: string;
  fixed_shift: number | null;
  base_shift: number | null;
  sort_order: number;
  is_active: boolean;
};

export function mondayOf(d: Date) {
  const m = new Date(d);
  m.setHours(0, 0, 0, 0);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

/** Ekibin verilen tarihteki vardiyası (veritabanındaki team_shift ile aynı hesap) */
export function teamShift(t: Team, day: Date, anchor: string): number | null {
  if (t.fixed_shift) return t.fixed_shift;
  if (!t.base_shift) return null;
  const a = new Date(`${anchor}T00:00:00`);
  const weeks = Math.round((mondayOf(day).getTime() - mondayOf(a).getTime()) / (7 * 86400000));
  const i = CYCLE.indexOf(t.base_shift);
  return CYCLE[(((i + weeks) % 3) + 3) % 3];
}

/** Bu hafta verilen vardiyada olması için base_shift (yönetici "bu hafta X. vardiyada" seçince) */
export function baseFor(shiftThisWeek: number, day: Date, anchor: string) {
  const a = new Date(`${anchor}T00:00:00`);
  const weeks = Math.round((mondayOf(day).getTime() - mondayOf(a).getTime()) / (7 * 86400000));
  const i = CYCLE.indexOf(shiftThisWeek);
  return CYCLE[(((i - weeks) % 3) + 3) % 3];
}

export async function loadTeams() {
  const [teams, settings] = await Promise.all([
    must<Team[]>(supabase.from('teams').select('*').eq('is_active', true).order('sort_order')),
    must<{ key: string; value: string }[]>(supabase.from('app_settings').select('key, value')),
  ]);
  const anchor = settings.find((s) => s.key === 'rotation_anchor')?.value ?? mondayOf(new Date()).toISOString().slice(0, 10);
  return { teams, anchor };
}

export type TeamInfo = Awaited<ReturnType<typeof loadTeams>>;

/** Kişinin o günkü vardiyası: ekibi varsa ekip döngüsünden, yoksa kayıttaki vardiya */
export function personShift(p: Personnel, day: Date, info?: TeamInfo | null): number | null {
  const t = info?.teams.find((x) => x.id === p.team_id);
  if (t && info) return teamShift(t, day, info.anchor);
  return p.shift;
}
