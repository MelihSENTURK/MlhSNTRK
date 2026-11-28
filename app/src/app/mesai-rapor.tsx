import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { PeriodBar, Tiles } from '@/components/report-ui';
import {
  Body,
  Card,
  Empty,
  ErrorText,
  GroupBody,
  Loading,
  Muted,
  Screen,
  Section,
  colors,
  groupHeader,
} from '@/components/ui';
import { formatMinutes } from '@/lib/format';
import { KINDS, hm, loadHolidays, loadPlans, memberMinutes, overtimeKind, planWhen } from '@/lib/overtime';
import { periodRange, type PeriodKind } from '@/lib/report';
import { useLoad } from '@/lib/use-load';

const YEAR_LIMIT = 270 * 60; // İş Kanunu: yıllık fazla mesai üst sınırı 270 saat

type Line = { planId: number; when: string; reason: string; kind: string; minutes: number; range: string };
type Person = {
  id: number;
  name: string;
  dept: string | null;
  total: number;
  byKind: Record<string, number>;
  year: number;
  lines: Line[];
};

/** Kapanan mesailerden kişi bazında onaylı süre: türlere göre (hafta içi, Cumartesi, Pazar, resmi tatil) ve yıllık toplam */
export default function MesaiRapor() {
  const [kind, setKind] = useState<PeriodKind>('ay');
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const { start, end } = periodRange(kind, offset);

  const { data, loading, error, reload } = useLoad(async () => {
    const [plans, hol] = await Promise.all([loadPlans(), loadHolidays()]);
    return { plans: plans.filter((p) => p.status === 'kapandi'), hol: new Set(hol.map((h) => h.day)) };
  }, []);
  if (loading && !data) return <Loading />;

  const a = start.getTime();
  const b = end.getTime();
  const yearStart = new Date(start.getFullYear(), 0, 1).getTime();
  const yearEnd = new Date(start.getFullYear() + 1, 0, 1).getTime();
  const people = new Map<number, Person>();
  for (const p of data?.plans ?? []) {
    for (const m of p.members) {
      const min = memberMinutes(m);
      if (!min || !m.final_start) continue;
      const t = new Date(m.final_start).getTime();
      const x =
        people.get(m.personnel_id) ??
        ({
          id: m.personnel_id,
          name: m.personnel?.full_name ?? '',
          dept: m.personnel?.department ?? null,
          total: 0,
          byKind: {},
          year: 0,
          lines: [],
        } as Person);
      people.set(m.personnel_id, x);
      if (t >= yearStart && t < yearEnd) x.year += min;
      if (t < a || t >= b) continue;
      const k = overtimeKind(m.final_start, data!.hol);
      x.total += min;
      x.byKind[k] = (x.byKind[k] ?? 0) + min;
      x.lines.push({
        planId: p.id,
        when: planWhen(p),
        reason: p.reason,
        kind: k,
        minutes: min,
        range: `${hm(m.final_start)}-${hm(m.final_end)}`,
      });
    }
  }
  const rows = [...people.values()].filter((x) => x.total > 0).sort((x, y) => y.total - x.total);
  const sum = (k?: string) => rows.reduce((s, r) => s + (k ? (r.byKind[k] ?? 0) : r.total), 0);
  const m = (v: number) => formatMinutes(Math.round(v));
  const over = [...people.values()].filter((x) => x.year > YEAR_LIMIT * 0.8);

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <PeriodBar kind={kind} offset={offset} onChange={(k, o) => (setKind(k), setOffset(o))} />
      <Tiles
        items={[
          ['Toplam mesai', m(sum())],
          ['Kişi', String(rows.length)],
          ...KINDS.map((k) => [k, m(sum(k))] as [string, string]),
        ]}
      />

      {over.length > 0 && (
        <Card style={{ borderLeftWidth: 4, borderLeftColor: colors.red, gap: 4 }}>
          <Body bold>Yıllık 270 saat sınırına yaklaşanlar ({start.getFullYear()})</Body>
          {over.map((x) => (
            <Text key={x.id} style={{ color: x.year > YEAR_LIMIT ? colors.red : colors.amber, fontWeight: '600' }}>
              {x.name}: {m(x.year)} / 270 sa
            </Text>
          ))}
        </Card>
      )}

      <Section>Kişi bazında</Section>
      {rows.length === 0 && <Empty>Bu dönemde kapanmış mesai yok.</Empty>}
      {rows.map((r) => (
        <View key={r.id} style={{ gap: 8 }}>
          <Pressable onPress={() => setOpen(open === r.id ? null : r.id)}>
            <Card style={{ ...groupHeader, gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Body bold>{r.name}</Body>
                  <Muted>
                    {KINDS.filter((k) => r.byKind[k])
                      .map((k) => `${k} ${m(r.byKind[k])}`)
                      .join(' · ')}
                  </Muted>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontWeight: '800', fontSize: 16, color: colors.text }}>{m(r.total)}</Text>
                  <Muted>yıl {m(r.year)}</Muted>
                </View>
                <Text style={{ color: colors.muted, fontSize: 16 }}>{open === r.id ? '▾' : '▸'}</Text>
              </View>
            </Card>
          </Pressable>
          {open === r.id && (
            <GroupBody>
              {r.lines.map((l) => (
                <Card key={l.planId} style={{ gap: 2 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Body bold>{l.when.split(' · ')[0]}</Body>
                    <Body bold>{m(l.minutes)}</Body>
                  </View>
                  <Muted>
                    {l.kind} · {l.range} · {l.reason}
                  </Muted>
                </Card>
              ))}
            </GroupBody>
          )}
        </View>
      ))}
      <Muted>
        Sadece postabaşının kapattığı mesailer sayılır. Süreler postabaşının onayladığı başlangıç ve bitiş saatleridir.
      </Muted>
    </Screen>
  );
}
