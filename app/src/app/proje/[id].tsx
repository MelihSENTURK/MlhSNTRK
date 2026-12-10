import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ProjectPaints } from '@/components/project-paints';
import { Delta, isLate, sumDelta, stepDelta, untilText } from '@/components/plan-delta';
import {
  Badge,
  Body,
  Button,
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

/** Aktif adımın planlanan süresi (+ ek süre) doldu mu */
const isOverdue = (s: ProjectStep) =>
  s.status === 'aktif' &&
  !!s.started_at &&
  s.planned_minutes > 0 &&
  minutesSince(s.started_at) > s.planned_minutes + (s.extra_minutes ?? 0);

type OpenLog = { project_step_id: number; started_at: string; personnel: { full_name: string } | null };

/** Rol 1-2: projenin ürün bazında adımları; adımı başlat / bitir. */
export default function ProjeDetay() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const projectId = Number(id);
  const { me } = useAuth();
  const [open, setOpen] = useState<Set<string>>(new Set());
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
        .in(
          'project_step_id',
          steps.map((s) => s.id),
        )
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

  async function extend(step: ProjectStep, hours: number) {
    setBusy(step.id);
    const { error: e } = await supabase.rpc('extend_step', { p_step: step.id, p_hours: hours });
    setBusy(null);
    if (e) notify('Hata', errorText(e));
    else reload();
  }

  async function completeProject() {
    if (!(await confirm('Projeyi tamamla', `${data?.project.code} tamamlandı olarak işaretlensin mi?`, 'Tamamla')))
      return;
    const { error: e } = await supabase.from('projects').update({ status: 'tamamlandi' }).eq('id', projectId);
    if (e) notify('Hata', errorText(e));
    else reload();
  }

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  const products = [...new Set(data.steps.map((s) => s.products?.name ?? ''))];
  const toggle = (p: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  const canEdit = me?.role === 1 || me?.role === 2 || me?.role === 4;
  const doneCount = data.steps.filter((s) => s.status === 'bitti').length;
  const totalDelta = sumDelta(data.steps);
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
            <Text style={{ fontWeight: '700', color: isLate(data.project.plan_finish) ? colors.red : colors.text }}>
              Plan bitişe {untilText(data.project.plan_finish)}
            </Text>
          </>
        )}
        <Muted>
          {doneCount}/{data.steps.length} adım bitti · kalan işin planı {formatMinutes(remainingPlan)}
        </Muted>
      </Card>

      {data.steps.length === 0 && <Empty>Bu projede adım yok.</Empty>}
      {products.map((p) => {
        const ps = data.steps.filter((x) => x.products?.name === p);
        const done = ps.filter((x) => x.status === 'bitti');
        const active = ps.filter((x) => x.status === 'aktif');
        // Süresi aşılan adımı olan ürün açık gelir (bildirime basınca doğrudan görünsün)
        const defaultOpen = products.length === 1 || ps.some(isOverdue);
        const expanded = open.has(p) ? !defaultOpen : defaultOpen;
        return (
          <View key={p} style={{ gap: 8 }}>
            <Pressable onPress={() => toggle(p)} accessibilityRole="button">
              <Card
                style={{
                  ...groupHeader,
                  gap: 4,
                  borderLeftWidth: 4,
                  borderLeftColor: active.length
                    ? colors.green
                    : done.length === ps.length
                      ? colors.blue
                      : colors.muted,
                }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontWeight: '800', fontSize: 16, color: colors.text, flex: 1 }}>{p}</Text>
                  <Muted>
                    {done.length}/{ps.length} bitti
                  </Muted>
                  {done.length > 0 && <Delta m={sumDelta(done)} />}
                  <Text style={{ color: colors.muted, fontSize: 16, width: 16, textAlign: 'center' }}>
                    {expanded ? '▾' : '▸'}
                  </Text>
                </View>
                {active.map((s) => {
                  const names = data.logs.filter((l) => l.project_step_id === s.id).map((l) => l.personnel?.full_name);
                  return (
                    <Text key={s.id} style={{ color: colors.green, fontWeight: '600' }}>
                      ● Aktif: {s.name}
                      {names.length ? ` (${names.join(', ')})` : ''}
                    </Text>
                  );
                })}
                {!active.length && done.length < ps.length && (
                  <Muted>Sıradaki: {ps.find((x) => x.status === 'bekliyor')?.name}</Muted>
                )}
              </Card>
            </Pressable>
            {expanded && (
              <GroupBody>
                {ps.map((s) => {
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
                        style={{
                          borderLeftWidth: 4,
                          borderLeftColor: STATUS.bitti.color,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 8,
                          paddingVertical: 8,
                        }}>
                        <View style={{ flex: 1 }}>
                          <Body bold>{s.name}</Body>
                        </View>
                        <Delta m={stepDelta(s)} />
                        <Badge label="Bitti" color={STATUS.bitti.color} />
                      </Card>
                    );
                  const over = isOverdue(s);
                  const total = s.planned_minutes + (s.extra_minutes ?? 0);
                  return (
                    <Card
                      key={s.id}
                      style={{
                        borderLeftWidth: 4,
                        borderLeftColor: over ? colors.red : STATUS[s.status].color,
                        ...(over && { borderColor: colors.red, borderWidth: 2, borderLeftWidth: 4 }),
                      }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Body bold>{s.name}</Body>
                          <Muted>
                            {s.coat_name} · Plan {formatMinutes(s.planned_minutes)}
                            {s.extra_minutes ? ` + ${formatMinutes(s.extra_minutes)} ek süre` : ''}
                            {s.status === 'aktif' && s.started_at && !over && total > 0
                              ? ` · ${formatMinutes(Math.max(0, total - minutesSince(s.started_at)))} kaldı`
                              : ''}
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
                      {over && s.started_at && (
                        <Text style={{ color: colors.red, fontWeight: '800' }}>
                          ⚠ Planlanan süre aşıldı ({formatMinutes(minutesSince(s.started_at) - total)} geçti). Bitti
                          ise bitirin, bitmediyse ek süre verin.
                        </Text>
                      )}
                      {canEdit && s.status === 'aktif' && (
                        <Button
                          title="Bitir"
                          kind="success"
                          loading={busy === s.id}
                          onPress={() => setStatus(s, 'bitti')}
                        />
                      )}
                      {canEdit && over && (
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          {[1, 2, 3].map((h) => (
                            <Button
                              key={h}
                              title={`+${h} sa`}
                              kind="secondary"
                              style={{ flex: 1 }}
                              disabled={busy === s.id}
                              onPress={() => extend(s, h)}
                            />
                          ))}
                        </View>
                      )}
                    </Card>
                  );
                })}
              </GroupBody>
            )}
          </View>
        );
      })}

      <ProjectPaints projectId={data.project.id} admin={me?.role === 1} />

      {me?.role === 1 && data.project.status === 'acik' && (
        <Button title="Projeyi tamamlandı olarak işaretle" kind="ghost" onPress={completeProject} />
      )}
    </Screen>
  );
}
