import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Badge, Body, Button, Card, Chip, Empty, ErrorText, Loading, Muted, Screen, Section, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { confirm, notify } from '@/lib/confirm';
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

/** Plan farkı: plan - gerçekleşen. + = plandan erken (kazanç), − = plandan geç. */
const stepDelta = (s: ProjectStep) =>
  s.status === 'bitti' && s.started_at && s.finished_at ? s.planned_minutes - minutesSince(s.started_at, s.finished_at) : 0;
const fmtDelta = (m: number) => (m === 0 ? '0 dk' : `${m > 0 ? '+' : '−'}${formatMinutes(Math.abs(Math.round(m)))}`);
const deltaColor = (m: number) => (m > 0 ? colors.green : m < 0 ? colors.red : colors.muted);

function Delta({ m, size = 14 }: { m: number; size?: number }) {
  return <Text style={{ color: deltaColor(m), fontWeight: '800', fontSize: size }}>{fmtDelta(m)}</Text>;
}

/** Plan bitişe kalan süre: "12 gün 5 sa kaldı" / "2 gün 3 sa geçti" */
function untilText(iso: string) {
  const diff = new Date(iso).getTime() - Date.now();
  const h = Math.floor(Math.abs(diff) / 3600000);
  const d = Math.floor(h / 24);
  const txt = d ? `${d} gün${h % 24 ? ` ${h % 24} sa` : ''}` : `${h} sa`;
  return diff >= 0 ? `Plan bitişe ${txt} kaldı` : `Plan bitiş ${txt} geçti`;
}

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
      if (e) notify('Hata', errorText(e));
      else reload();
    };
    if (status === 'bitti') {
      const workers = data?.logs.filter((l) => l.project_step_id === step.id).length ?? 0;
      const ok = await confirm(
        'Adımı bitir',
        workers
          ? `${step.name} bitirilecek. Bu adımda çalışan ${workers} kişinin işi de kapatılacak.`
          : `${step.name} bitirilsin mi?`,
        'Bitir',
      );
      if (ok) go();
    } else {
      go();
    }
  }

  async function completeProject() {
    if (!(await confirm('Projeyi tamamla', `${data?.project.code} tamamlandı olarak işaretlensin mi?`, 'Tamamla'))) return;
    const { error: e } = await supabase.from('projects').update({ status: 'tamamlandi' }).eq('id', projectId);
    if (e) notify('Hata', errorText(e));
    else reload();
  }

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  const products = [...new Set(data.steps.map((s) => s.products?.name ?? ''))];
  const shown = data.steps.filter((s) => !product || s.products?.name === product);
  const canEdit = me?.role === 1 || me?.role === 2;
  const doneCount = data.steps.filter((s) => s.status === 'bitti').length;
  const totalDelta = data.steps.reduce((a, s) => a + stepDelta(s), 0);
  const remainingPlan = data.steps.filter((s) => s.status !== 'bitti').reduce((a, s) => a + s.planned_minutes, 0);

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Stack.Screen options={{ title: data.project.code }} />
      <ErrorText>{error}</ErrorText>
      <Card style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Body bold>{data.project.code}</Body>
            <Muted>
              {data.project.customers?.name ?? 'Müşteri yok'}
              {data.project.marking ? ` · ${data.project.marking}` : ''}
            </Muted>
          </View>
          {doneCount > 0 && (
            <View style={{ alignItems: 'flex-end' }}>
              <Delta m={totalDelta} size={18} />
              <Muted>plana göre</Muted>
            </View>
          )}
        </View>
        {data.project.plan_finish && (
          <>
            <Muted>Plan bitiş: {formatDateTime(data.project.plan_finish).slice(0, 10)}</Muted>
            <Text style={{ fontWeight: '700', color: new Date(data.project.plan_finish).getTime() < Date.now() ? colors.red : colors.text }}>
              {untilText(data.project.plan_finish)}
            </Text>
          </>
        )}
        <Muted>
          {doneCount}/{data.steps.length} adım bitti · kalan işin planı {formatMinutes(remainingPlan)}
        </Muted>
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
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <Section>{p}</Section>
              {(() => {
                const ps = data.steps.filter((x) => x.products?.name === p);
                const done = ps.filter((x) => x.status === 'bitti');
                return done.length ? (
                  <Text>
                    <Muted>{done.length}/{ps.length} bitti · </Muted>
                    <Delta m={done.reduce((a, x) => a + stepDelta(x), 0)} />
                  </Text>
                ) : (
                  <Muted>0/{ps.length} bitti</Muted>
                );
              })()}
            </View>
            {shown
              .filter((s) => s.products?.name === p)
              .map((s) => {
                const workers = data.logs.filter((l) => l.project_step_id === s.id);
                // Aynı üründe önceki adımların hepsi bitmeden bu adım başlatılamaz
                const waitingFor = data.steps.find(
                  (x) => x.product_id === s.product_id && x.seq < s.seq && x.status !== 'bitti',
                );
                // Biten adım tek satır: ad · plan farkı · Bitti
                if (s.status === 'bitti')
                  return (
                    <Card
                      key={s.id}
                      style={{ borderLeftWidth: 4, borderLeftColor: STATUS.bitti.color, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Body bold>{s.name}</Body>
                      </View>
                      <Delta m={stepDelta(s)} />
                      <Badge label="Bitti" color={STATUS.bitti.color} />
                    </Card>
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
