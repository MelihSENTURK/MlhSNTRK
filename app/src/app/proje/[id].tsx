import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { Badge, Body, Button, Card, Chip, Empty, ErrorText, Loading, Muted, Screen, Section, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatDateTime, formatMinutes, minutesSince } from '@/lib/format';
import { STEP_SELECT } from '@/lib/queries';
import { errorText, supabase } from '@/lib/supabase';
import type { Project, ProjectStep, StepStatus } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const STATUS: Record<StepStatus, { label: string; color: string }> = {
  bekliyor: { label: 'Bekliyor', color: colors.muted },
  aktif: { label: 'Aktif', color: colors.green },
  bitti: { label: 'Bitti', color: colors.blue },
};

type OpenLog = { project_step_id: number; started_at: string; personnel: { full_name: string } | null };

/** Rol 1-2: projenin ürün bazında adımları; adımı başlat / bitir. */
export default function ProjeDetay() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const projectId = Number(id);
  const { me } = useAuth();
  const [product, setProduct] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const { data, loading, error, reload } = useLoad(async () => {
    const [project, steps] = await Promise.all([
      must<Project>(supabase.from('projects').select('*, customers(name)').eq('id', projectId).single()),
      must<ProjectStep[]>(
        supabase.from('project_steps').select(STEP_SELECT).eq('project_id', projectId).order('product_id').order('seq'),
      ),
    ]);
    const logs = await must<OpenLog[]>(
      supabase
        .from('work_logs')
        .select('project_step_id, started_at, personnel(full_name)')
        .in('project_step_id', steps.map((s) => s.id))
        .is('finished_at', null),
    );
    return { project, steps, logs };
  }, [projectId]);

  async function setStatus(step: ProjectStep, status: 'aktif' | 'bitti') {
    const go = async () => {
      setBusy(step.id);
      const { error: e } = await supabase.rpc('set_step_status', { p_step: step.id, p_status: status });
      setBusy(null);
      if (e) Alert.alert('Hata', errorText(e));
      else reload();
    };
    if (status === 'bitti') {
      const workers = data?.logs.filter((l) => l.project_step_id === step.id).length ?? 0;
      Alert.alert(
        'Adımı bitir',
        workers
          ? `${step.name} bitirilecek. Bu adımda çalışan ${workers} kişinin işi de kapatılacak.`
          : `${step.name} bitirilsin mi?`,
        [{ text: 'Vazgeç', style: 'cancel' }, { text: 'Bitir', onPress: go }],
      );
    } else {
      go();
    }
  }

  async function completeProject() {
    Alert.alert('Projeyi tamamla', `${data?.project.code} tamamlandı olarak işaretlensin mi?`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Tamamla',
        onPress: async () => {
          const { error: e } = await supabase.from('projects').update({ status: 'tamamlandi' }).eq('id', projectId);
          if (e) Alert.alert('Hata', errorText(e));
          else reload();
        },
      },
    ]);
  }

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  const products = [...new Set(data.steps.map((s) => s.products?.name ?? ''))];
  const shown = data.steps.filter((s) => !product || s.products?.name === product);
  const canEdit = me?.role === 1 || me?.role === 2;

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Stack.Screen options={{ title: data.project.code }} />
      <ErrorText>{error}</ErrorText>
      <Card>
        <Body bold>{data.project.code}</Body>
        <Muted>
          {data.project.customers?.name ?? 'Müşteri yok'}
          {data.project.marking ? ` · ${data.project.marking}` : ''}
        </Muted>
        {data.project.plan_finish && <Muted>Plan bitiş: {formatDateTime(data.project.plan_finish).slice(0, 10)}</Muted>}
      </Card>

      {products.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip label="Tümü" selected={!product} onPress={() => setProduct(null)} />
          {products.map((p) => (
            <Chip key={p} label={p} selected={product === p} onPress={() => setProduct(p)} />
          ))}
        </View>
      )}

      {shown.length === 0 && <Empty>Bu projede adım yok.</Empty>}
      {products
        .filter((p) => !product || p === product)
        .map((p) => (
          <View key={p} style={{ gap: 8 }}>
            <Section>{p}</Section>
            {shown
              .filter((s) => s.products?.name === p)
              .map((s) => {
                const workers = data.logs.filter((l) => l.project_step_id === s.id);
                // Aynı üründe önceki adımların hepsi bitmeden bu adım başlatılamaz
                const waitingFor = data.steps.find(
                  (x) => x.product_id === s.product_id && x.seq < s.seq && x.status !== 'bitti',
                );
                return (
                  <Card key={s.id} style={{ borderLeftWidth: 4, borderLeftColor: STATUS[s.status].color }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Body bold>{s.name}</Body>
                        <Muted>
                          {s.coat_name} · Plan {formatMinutes(s.planned_minutes)}
                        </Muted>
                        {s.started_at && (
                          <Muted>
                            Başladı {formatDateTime(s.started_at)}
                            {s.finished_at
                              ? ` · Bitti ${formatDateTime(s.finished_at)} (${formatMinutes(minutesSince(s.started_at, s.finished_at))})`
                              : ''}
                          </Muted>
                        )}
                        {workers.map((w, i) => (
                          <Muted key={i}>● {w.personnel?.full_name} çalışıyor</Muted>
                        ))}
                      </View>
                      <Badge label={STATUS[s.status].label} color={STATUS[s.status].color} />
                    </View>
                    {canEdit && s.status === 'bekliyor' && (
                      <>
                        <Button
                          title="Başlat"
                          disabled={!!waitingFor}
                          loading={busy === s.id}
                          onPress={() => setStatus(s, 'aktif')}
                        />
                        {waitingFor && <Muted>Önce "{waitingFor.name}" bitmeli</Muted>}
                      </>
                    )}
                    {canEdit && s.status === 'aktif' && (
                      <Button title="Bitir" kind="success" loading={busy === s.id} onPress={() => setStatus(s, 'bitti')} />
                    )}
                  </Card>
                );
              })}
          </View>
        ))}

      {me?.role === 1 && data.project.status === 'acik' && (
        <Button title="Projeyi tamamlandı olarak işaretle" kind="ghost" onPress={completeProject} />
      )}
    </Screen>
  );
}
