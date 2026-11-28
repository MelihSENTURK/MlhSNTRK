import { useState } from 'react';
import { View } from 'react-native';

import { CurrentWork } from '@/components/current-work';
import { RequestMenu } from '@/components/menu';
import { OvertimeCard } from '@/components/overtime-card';
import { Body, Button, Card, Empty, ErrorText, Loading, Muted, Screen, Section } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatMinutes } from '@/lib/format';
import { loadMyOvertime } from '@/lib/overtime';
import { groupSteps, loadActiveSteps, loadOpenWork } from '@/lib/queries';
import { notify } from '@/lib/confirm';
import { errorText, supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/use-load';

/** Rol 3: sadece aktif (başlamış, bitmemiş) adımları görür ve işe başlar/bitirir. */
export default function PersonelHome() {
  const { me } = useAuth();
  const [starting, setStarting] = useState<number | null>(null);

  // Postabaşı adımı bitirince açık iş kapanır; ekran açıkken 20 sn'de bir yenilenir ki bitmiş iş ekranda kalmasın
  const { data, loading, error, reload } = useLoad(
    async () => {
      if (!me) return null;
      const [open, steps, overtime] = await Promise.all([
        loadOpenWork(me.id),
        loadActiveSteps(),
        loadMyOvertime(me.id),
      ]);
      return { open, steps, overtime };
    },
    [me?.id],
    20000,
  );

  async function start(stepId: number) {
    setStarting(stepId);
    const { error: e } = await supabase.rpc('start_work', { p_step: stepId });
    setStarting(null);
    if (e) notify('İşe başlanamadı', errorText(e));
    else reload();
  }

  if (loading && !data) return <Loading />;

  const hasOpen = !!data?.open;
  const groups = groupSteps(data?.steps ?? []);

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <OvertimeCard plans={data?.overtime} onChange={reload} />
      <CurrentWork log={data?.open ?? null} onChanged={reload} />

      {/* Devam eden iş bitene kadar diğer işler gösterilmez */}
      {!hasOpen && (
        <>
          <Section>Aktif işler</Section>
          {groups.length === 0 && <Empty>Şu an aktif bir iş adımı yok.</Empty>}
          {groups.map((g) => (
            <Card key={g.key} style={{ gap: 10 }}>
              <View>
                <Body bold>{g.title}</Body>
                {!!g.subtitle && <Muted>{g.subtitle}</Muted>}
              </View>
              {g.steps.map((s) => (
                <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Body>{s.name}</Body>
                    <Muted>
                      {s.coat_name} · Plan {formatMinutes(s.planned_minutes)}
                    </Muted>
                  </View>
                  <Button title="Başla" loading={starting === s.id} onPress={() => start(s.id)} />
                </View>
              ))}
            </Card>
          ))}
        </>
      )}

      <RequestMenu />
    </Screen>
  );
}
