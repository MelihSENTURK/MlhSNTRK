import { Text } from 'react-native';

import { formatMinutes, minutesSince } from '@/lib/format';
import { colors } from './ui';

type StepTimes = { status: string; planned_minutes: number; started_at: string | null; finished_at: string | null };

/** Plan farkı (dakika): plan − gerçekleşen. + = plandan erken bitti, − = plandan geç. Sadece biten adımlar. */
export const stepDelta = (s: StepTimes) =>
  s.status === 'bitti' && s.started_at && s.finished_at
    ? s.planned_minutes - minutesSince(s.started_at, s.finished_at)
    : 0;

export const sumDelta = (steps: StepTimes[]) => steps.reduce((a, s) => a + stepDelta(s), 0);

export const fmtDelta = (m: number) =>
  m === 0 ? '0 dk' : `${m > 0 ? '+' : '−'}${formatMinutes(Math.abs(Math.round(m)))}`;
export const deltaColor = (m: number) => (m > 0 ? colors.green : m < 0 ? colors.red : colors.muted);

export function Delta({ m, size = 14 }: { m: number; size?: number }) {
  return <Text style={{ color: deltaColor(m), fontWeight: '800', fontSize: size }}>{fmtDelta(m)}</Text>;
}

/** Plan bitişe kalan süre: "12 gün 5 sa kaldı" / "2 gün 3 sa geçti" */
export function untilText(iso: string) {
  const diff = new Date(iso).getTime() - Date.now();
  const h = Math.floor(Math.abs(diff) / 3600000);
  const d = Math.floor(h / 24);
  const txt = d ? `${d} gün${h % 24 ? ` ${h % 24} sa` : ''}` : `${h} sa`;
  return diff >= 0 ? `${txt} kaldı` : `${txt} geçti`;
}
export const isLate = (iso: string) => new Date(iso).getTime() < Date.now();
