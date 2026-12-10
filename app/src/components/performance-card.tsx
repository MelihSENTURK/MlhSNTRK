import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { formatDate } from '@/lib/format';
import { efficiency } from '@/lib/report';
import { fmtClock, loadMyPerformance, stepEfficiency, workRate } from '@/lib/performance';
import type { Personnel } from '@/lib/types';
import { useLoad } from '@/lib/use-load';
import { mins } from './report-ui';
import { Card, Chip, Muted, colors } from './ui';

const hm = (iso: string) => fmtClock(new Date(iso).getTime());
const pctColor = (v: number, good: number, ok: number) => (v >= good ? colors.green : v >= ok ? colors.amber : colors.red);

/**
 * Personel ekranı (2): anlık çalışma oranı ve verim.
 * Oran = vardiyanın geçen net süresinde (molalar düşülür) açık iş kaydı süresi; verim = biten adımlarda plan / toplam süre.
 */
export function PerformanceCard({ me, refreshKey }: { me: Personnel; refreshKey?: unknown }) {
  const [kind, setKind] = useState<'gun' | 'hafta' | 'ay'>('gun');
  const [open, setOpen] = useState(false);
  // Veritabanı güncellenmemişse (fonksiyon yoksa) kart gizlenir, ekran bozulmaz
  const { data } = useLoad(() => loadMyPerformance(me, kind).catch(() => null), [me.id, kind, refreshKey], 60000);
  if (!data) return null;

  const rate = workRate(data);
  const eff = efficiency(data);
  const t = data.today;
  const b = data.breaks;

  return (
    <Card style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ flex: 1, fontWeight: '800', fontSize: 16, color: colors.text }}>Performansım</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Chip label="Bugün" selected={kind === 'gun'} onPress={() => setKind('gun')} />
        <Chip label="Bu hafta" selected={kind === 'hafta'} onPress={() => setKind('hafta')} />
        <Chip label="Bu ay" selected={kind === 'ay'} onPress={() => setKind('ay')} />
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Muted>Çalışma oranı</Muted>
          <Text style={{ fontSize: 26, fontWeight: '800', color: rate === null ? colors.muted : pctColor(rate, 85, 70) }}>
            {rate === null ? '–' : `%${rate}`}
          </Text>
          <Muted>
            {mins(data.worked)} / {mins(data.avail)}
          </Muted>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Muted>Verim</Muted>
          <Text style={{ fontSize: 26, fontWeight: '800', color: eff === null ? colors.muted : pctColor(eff, 100, 80) }}>
            {eff === null ? '–' : `%${eff}`}
          </Text>
          <Muted>{eff === null ? 'Biten adım yok' : 'biten adımlarda'}</Muted>
        </View>
      </View>

      {kind === 'gun' && (
        <Muted>
          {t
            ? `${t.shift}. vardiya ${fmtClock(t.start)}-${fmtClock(t.end)} · ${b.map((x) => `${x.name.toLowerCase()} ${x.at} (${x.min} dk)`).join(' · ')}`
            : 'Bugün vardiyan yok (Pazar, resmi tatil ya da vardiya tanımsız).'}
        </Muted>
      )}

      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button">
        <Text style={{ color: colors.blue, fontWeight: '600' }}>
          {open ? '▾' : '▸'} İşlerim ({data.logs.length})
        </Text>
      </Pressable>
      {open && (
        <View style={{ gap: 6 }}>
          {data.logs.length === 0 && <Muted>Bu dönemde iş kaydı yok.</Muted>}
          {data.logs.map((l) => {
            const e = stepEfficiency(l);
            return (
              <View key={l.id} style={{ gap: 1, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Text style={{ flex: 1, color: colors.text, fontWeight: '600' }}>
                    {l.project_code} {l.product} · {l.step}
                  </Text>
                  {e !== null ? (
                    <Text style={{ fontWeight: '800', color: pctColor(e, 100, 80) }}>%{e}</Text>
                  ) : (
                    <Muted>{l.step_status === 'bitti' ? 'plan yok' : 'devam'}</Muted>
                  )}
                </View>
                <Muted>
                  {kind !== 'gun' ? `${formatDate(l.started_at).slice(0, 5)} ` : ''}
                  {hm(l.started_at)}–{l.finished_at ? hm(l.finished_at) : '…'}
                  {l.planned_minutes ? ` · plan ${mins(l.planned_minutes)}` : ''}
                  {l.step_status === 'bitti'
                    ? ` · toplam ${mins(Number(l.step_minutes))} (${l.step_people} kişi)`
                    : ''}
                </Muted>
              </View>
            );
          })}
          <Muted>
            Oran: vardiyanın geçen net süresinde (molalar düşülür) iş kaydının açık olduğu sürenin payı. Verim: adım
            bitince plan süresinin, adıma herkesin harcadığı toplam süreye oranı.
          </Muted>
        </View>
      )}
    </Card>
  );
}
