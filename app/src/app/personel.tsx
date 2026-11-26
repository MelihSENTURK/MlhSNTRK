import { useState } from 'react';
import { Alert, View } from 'react-native';

import { CurrentWork } from '@/components/current-work';
import { RequestMenu } from '@/components/menu';
import { Body, Button, Card, Empty, ErrorText, Loading, Muted, Screen, Section } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatMinutes } from '@/lib/format';
import { groupSteps, loadActiveSteps, loadOpenWork } from '@/lib/queries';
import { errorText, supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/use-load';

/** Rol 3: sadece aktif (başlamış, bitmemiş) adımları görür ve işe başlar/bitirir. */
export default function PersonelHome() {
  const { me } = useAuth();
  const [starting, setStarting] = useState<number | null>(null);

  const { data, loading, error, reload } = useLoad(async () => {
    if (!me) return null;
    const [open, steps] = await Promise.all([loadOpenWork(me.id), loadActiveSteps()]);
    return { open, steps };
  }, [me?.id]);

  async function start(stepId: number) {
    setStarting(stepId);
    const { error: e } = await supabase.rpc('start_work', { p_step: stepId });
    setStarting(null);
    if (e) Alert.alert('İşe başlanamadı', errorText(e));
    else reload();
  }

  if (loading && !data) return <Loading />;

  const hasOpen = !!data?.open;
  const groups = groupSteps(data?.steps ?? []);

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <CurrentWork log={data?.open ?? null} onChanged={reload} />

      <Section>Aktif işler</Section>
      {hasOpen && <Muted>Yeni bir işe başlamak için önce devam eden işinizi bitirin.</Muted>}
      {groups.length === 0 && <Empty>Şu an aktif bir iş adımı yok.</Empty>}
      {groups.map((g) => (
        <Card key={g.key} style={{ gap: 10 }}>
          <View>
            <Body bold>{g.title}</Body>
            {!!g.subtitle && <Muted>{g.subtitle}</Muted>}
          </View>
          {g.steps.map((s) => {
            const mine = data?.open?.project_step_id === s.id;
            return (
              <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Body>{s.name}</Body>
                  <Muted>
                    {s.coat_name} · Plan {formatMinutes(s.planned_minutes)}
                  </Muted>
                </View>
                <Button
                  title={mine ? 'Çalışıyorsunuz' : 'Başla'}
                  kind={mine ? 'success' : 'primary'}
                  disabled={hasOpen}
                  loading={starting === s.id}
                  onPress={() => start(s.id)}
                />
              </View>
            );
          })}
        </Card>
      ))}

      <RequestMenu />
    </Screen>
  );
}
