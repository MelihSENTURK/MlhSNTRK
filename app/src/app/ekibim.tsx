import { useState } from 'react';
import { View } from 'react-native';

import { DailyTable, Eff, EffNote, PeriodBar, PersonCard, Rate, Tiles, mins } from '@/components/report-ui';
import { Chip, Empty, ErrorText, Loading, Screen, Section } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { loadPerfContext } from '@/lib/performance';
import { loadReport, periodRange, sumStats, type PeriodKind } from '@/lib/report';
import { supabase } from '@/lib/supabase';
import type { Personnel } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

/** Rol 2 (ve 1): postabaşının ekibi; kişi bazlı çalışma süresi, verim, biten işler, talepler ve yıllık izin. */
export default function Ekibim() {
  const { me } = useAuth();
  const [kind, setKind] = useState<PeriodKind>('gun');
  const [offset, setOffset] = useState(0);
  const [foreman, setForeman] = useState<number | null>(null); // yönetici için postabaşı seçimi
  const lead = me?.role === 2 ? me.id : foreman;

  const { data, loading, error, reload } = useLoad(async () => {
    const all = await must<Personnel[]>(
      supabase.from('personnel').select('*').eq('is_active', true).order('full_name'),
    );
    const foremen = all.filter((p) => p.role === 2);
    const team = all.filter((p) => p.role === 3 && (lead === null ? true : p.supervisor_id === lead));
    const { start, end } = periodRange(kind, offset);
    const ctx = await loadPerfContext();
    return { foremen, team, ...(await loadReport(team, start, end, ctx)) };
  }, [kind, offset, lead]);

  if (loading && !data) return <Loading />;
  const team = data?.team ?? [];
  const t = sumStats(team.map((p) => data?.stats.get(p.id)));

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      {(me?.role === 1 || me?.role === 4) && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip label="Tüm personel" selected={foreman === null} onPress={() => setForeman(null)} />
          {data?.foremen.map((f) => (
            <Chip key={f.id} label={f.full_name} selected={foreman === f.id} onPress={() => setForeman(f.id)} />
          ))}
        </View>
      )}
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
          ['Kişi', String(team.length)],
          ['Şu an çalışan', String(t.working)],
          ['Toplam çalışma', mins(t.minutes)],
          ['Çalışma oranı', <Rate key="r" s={t} />],
          ['Ekip verimi', <Eff key="e" s={t} />],
          ['Biten iş', String(t.finished)],
          ['Malzeme talebi', String(t.material)],
          ['İzin kaydı', String(t.leave)],
        ]}
      />
      {kind !== 'gun' && (
        <>
          <Section>Günlük özet</Section>
          <DailyTable daily={data?.daily} />
        </>
      )}
      <Section>Personel ({team.length})</Section>
      {team.map((p) => (
        <PersonCard key={p.id} p={p} st={data?.stats.get(p.id)} bal={data?.balances.get(p.id)} />
      ))}
      {team.length === 0 && <Empty>Bu postabaşına bağlı personel yok.</Empty>}
      <EffNote />
    </Screen>
  );
}
