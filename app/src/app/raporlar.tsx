import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { DailyTable, Eff, EffNote, PeriodBar, PersonCard, Rate, Tiles, mins } from '@/components/report-ui';
import {
  Card,
  Empty,
  ErrorText,
  Loading,
  Muted,
  Screen,
  Section,
  GroupBody,
  groupHeader,
  colors,
} from '@/components/ui';
import { loadPerfContext } from '@/lib/performance';
import { SHIFTS, loadReport, periodRange, sumStats, type PeriodKind, type PersonStats } from '@/lib/report';
import { loadTeams, personShift } from '@/lib/shifts';
import { supabase } from '@/lib/supabase';
import type { Personnel } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

/** Projeye göre kırılım: süre ve biten iş kaydı */
function byProject(stats: (PersonStats | undefined)[]) {
  const m = new Map<string, { minutes: number; finished: number; people: Set<number> }>();
  for (const s of stats)
    for (const l of s?.logs ?? []) {
      const key = l.project_steps?.projects?.code ?? '-';
      const r = m.get(key) ?? { minutes: 0, finished: 0, people: new Set<number>() };
      const a = new Date(l.started_at).getTime();
      const b = l.finished_at ? new Date(l.finished_at).getTime() : Date.now();
      r.minutes += Math.max(0, (b - a) / 60000);
      if (l.finished_at) r.finished++;
      r.people.add(l.personnel_id);
      m.set(key, r);
    }
  return [...m.entries()].sort((x, y) => y[1].minutes - x[1].minutes);
}

/** Rol 1: vardiya bazlı rapor; vardiya → proje ve personel kırılımı. */
export default function Raporlar() {
  const [kind, setKind] = useState<PeriodKind>('gun');
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<Set<string>>(new Set());

  const { data, loading, error, reload } = useLoad(async () => {
    // Yönetici hariç tüm aktif personel (postabaşları dahil)
    const people = (
      await must<Personnel[]>(supabase.from('personnel').select('*').eq('is_active', true).order('full_name'))
    ).filter((p) => p.role !== 1);
    const { start, end } = periodRange(kind, offset);
    const teams = await loadTeams();
    const report = await loadReport(people, start, end, await loadPerfContext(teams));
    // Dönemin ilk haftasındaki vardiya (ekip döngüsü haftalık)
    const shiftOf = new Map(people.map((p) => [p.id, personShift(p, start, teams)]));
    return { people, shiftOf, teams, ...report };
  }, [kind, offset]);

  if (loading && !data) return <Loading />;
  const people = data?.people ?? [];
  const all = sumStats(people.map((p) => data?.stats.get(p.id)));
  const toggle = (k: string) =>
    setOpen((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <PeriodBar
        kind={kind}
        offset={offset}
        onChange={(k, o) => {
          setKind(k);
          setOffset(o);
        }}
      />
      <Tiles
        items={[
          ['Toplam çalışma', mins(all.minutes)],
          ['Çalışma oranı', <Rate key="r" s={all} />],
          ['Genel verim', <Eff key="e" s={all} />],
          ['Biten iş', String(all.finished)],
          ['Malzeme talebi', String(all.material)],
          ['Şu an çalışan', String(all.working)],
        ]}
      />

      {SHIFTS.map((sh) => {
        const list = people.filter((p) => (data?.shiftOf.get(p.id) ?? null) === sh.key);
        if (!list.length) return null;
        const stats = list.map((p) => data?.stats.get(p.id));
        const t = sumStats(stats);
        const k = String(sh.key);
        const expanded = open.has(k);
        const active = list.filter((p) => (data?.stats.get(p.id)?.minutes ?? 0) >= 1).length;
        return (
          <View key={k} style={{ gap: 8 }}>
            <Pressable onPress={() => toggle(k)} accessibilityRole="button">
              <Card
                style={{
                  ...groupHeader,
                  gap: 6,
                  borderLeftWidth: 4,
                  borderLeftColor: t.working ? colors.green : colors.blue,
                }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ flex: 1, fontWeight: '800', fontSize: 17, color: colors.text }}>{sh.label}</Text>
                  <View style={{ alignItems: 'center' }}>
                    <Rate s={t} />
                    <Muted>oran</Muted>
                  </View>
                  <View style={{ alignItems: 'center' }}>
                    <Eff s={t} />
                    <Muted>verim</Muted>
                  </View>
                  <Text style={{ color: colors.muted, fontSize: 16 }}>{expanded ? '▾' : '▸'}</Text>
                </View>
                <Muted>
                  {list.length} kişi · {active} kişi çalıştı{t.working ? ` · ${t.working} kişi şu an çalışıyor` : ''}
                </Muted>
                <Muted>
                  Çalışma {mins(t.minutes)} · {t.finished} iş bitti · {t.material} malzeme · {t.leave} izin
                </Muted>
              </Card>
            </Pressable>
            {expanded && (
              <GroupBody>
                <Section>Projeye göre</Section>
                {byProject(stats).map(([code, r]) => (
                  <Card key={code} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
                    <Text style={{ flex: 1, fontWeight: '700', color: colors.text }}>{code}</Text>
                    <Muted>
                      {r.people.size} kişi · {r.finished} iş
                    </Muted>
                    <Text style={{ fontWeight: '800', color: colors.text }}>{mins(r.minutes)}</Text>
                  </Card>
                ))}
                {byProject(stats).length === 0 && <Muted>Bu dönemde iş kaydı yok.</Muted>}
                <Section>Personel</Section>
                {list.map((p) => (
                  <PersonCard key={p.id} p={p} st={data?.stats.get(p.id)} bal={data?.balances.get(p.id)} />
                ))}
              </GroupBody>
            )}
          </View>
        );
      })}
      {people.length === 0 && <Empty>Aktif personel yok.</Empty>}
      {kind !== 'gun' && (
        <>
          <Section>Günlük özet</Section>
          <DailyTable daily={data?.daily} />
        </>
      )}
      <EffNote />
    </Screen>
  );
}
