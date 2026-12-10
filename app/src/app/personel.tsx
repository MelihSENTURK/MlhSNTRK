import { useState } from 'react';
import { View } from 'react-native';

import { CurrentWork } from '@/components/current-work';
import { RequestMenu } from '@/components/menu';
import { OvertimeCard } from '@/components/overtime-card';
import { PaintInfoButton } from '@/components/paint-info';
import { PerformanceCard } from '@/components/performance-card';
import { Body, Button, Card, Empty, ErrorText, Loading, Screen, Section, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { loadMyOvertime } from '@/lib/overtime';
import { groupSteps, isOvenStep, loadActiveSteps, loadOpenWork } from '@/lib/queries';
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
  // Tek satır: proje, ürün, adım ve Başla; aynı proje / ürünün adımları alt alta
  // Fırınlama adımlarında personel girişi gerekmez, listede gösterilmez
  const steps = groupSteps((data?.steps ?? []).filter((s) => !isOvenStep(s.name))).flatMap((g) => g.steps);

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <OvertimeCard plans={data?.overtime} onChange={reload} />
      <CurrentWork log={data?.open ?? null} onChanged={reload} />

      {/* Devam eden iş bitene kadar diğer işler gösterilmez */}
      {!hasOpen && (
        <>
          <Section>Aktif işler</Section>
          {steps.length === 0 && <Empty>Şu an aktif bir iş adımı yok.</Empty>}
          {steps.length > 0 && (
            <Card style={{ gap: 0, paddingVertical: 4 }}>
              {steps.map((s, i) => (
                <View
                  key={s.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    paddingVertical: 8,
                    borderTopWidth: i ? 1 : 0,
                    borderTopColor: colors.border,
                  }}>
                  <View style={{ flex: 1 }}>
                    <Body bold>
                      {s.projects?.code} {s.products?.name} {s.name}
                    </Body>
                  </View>
                  <PaintInfoButton step={s} title={`${s.projects?.code} ${s.products?.name} · ${s.name}`} />
                  <Button title="Başla" loading={starting === s.id} onPress={() => start(s.id)} />
                </View>
              ))}
            </Card>
          )}
        </>
      )}

      {me && <PerformanceCard me={me} refreshKey={data?.open?.id ?? 0} />}

      <RequestMenu />
    </Screen>
  );
}
