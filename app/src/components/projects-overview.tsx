import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { formatDateTime, formatMinutes, minutesSince } from '@/lib/format';
import { must } from '@/lib/use-load';
import { supabase } from '@/lib/supabase';
import type { Project } from '@/lib/types';
import { Delta, isLate, sumDelta, untilText } from './plan-delta';
import { Badge, Body, Button, Card, Empty, Muted, Section, colors } from './ui';

type StepCount = {
  project_id: number;
  status: string;
  planned_minutes: number;
  extra_minutes?: number;
  started_at: string | null;
  finished_at: string | null;
};
type OpenLog = {
  id: number;
  started_at: string;
  personnel: { full_name: string } | null;
  project_steps: { name: string; projects: { code: string } | null; products: { name: string } | null } | null;
};

export type Overview = {
  projects: (Project & { total: number; active: number; done: number; delta: number; overdue: number })[];
  working: OpenLog[];
  pending: number;
  pendingMaterial: number;
  pendingLeave: number;
  pendingOvertime: number;
};

/** Rolün onay beklediği aşama: postabaşı -> ustabaşı -> yönetici */
export const stageOf = (role?: number) =>
  role === 1 ? 'yonetici_bekliyor' : role === 4 ? 'ustabasi_bekliyor' : 'postabasi_bekliyor';

/** Postabaşı ve yönetici ana ekranı için: açık projeler, şu an çalışanlar, onay bekleyen talep sayısı. */
export async function loadOverview(role: number, meId: number): Promise<Overview> {
  const pendingStatus = stageOf(role);
  // Mesai: yönetici/ustabaşı kendi onay aşamasındakileri; postabaşı kendi planlarından bekleyen ve kapanışı gelenleri sayar
  const overtime =
    role === 2
      ? supabase
          .from('overtime_plans')
          .select('id', { count: 'exact', head: true })
          .eq('foreman_id', meId)
          .eq('status', 'onaylandi')
          // Başlangıç onayı (başlamasına 1 saatten az kalan) veya çıkış onayı bekleyenler
          .lt('start_at', new Date(Date.now() + 3600000).toISOString())
      : supabase.from('overtime_plans').select('id', { count: 'exact', head: true }).eq('status', pendingStatus);
  const [projects, steps, working, m, l, o] = await Promise.all([
    must<Project[]>(supabase.from('projects').select('*, customers(name)').eq('status', 'acik').order('code')),
    must<StepCount[]>(
      supabase.from('project_steps').select('project_id, status, planned_minutes, extra_minutes, started_at, finished_at'),
    ),
    must<OpenLog[]>(
      supabase
        .from('work_logs')
        .select('id, started_at, personnel(full_name), project_steps(name, projects(code), products(name))')
        .is('finished_at', null)
        .order('started_at'),
    ),
    supabase.from('material_requests').select('id', { count: 'exact', head: true }).eq('status', pendingStatus),
    supabase.from('leave_requests').select('id', { count: 'exact', head: true }).eq('status', pendingStatus),
    overtime,
  ]);
  return {
    projects: projects.map((p) => {
      const mine = steps.filter((s) => s.project_id === p.id);
      return {
        ...p,
        total: mine.length,
        active: mine.filter((s) => s.status === 'aktif').length,
        done: mine.filter((s) => s.status === 'bitti').length,
        delta: sumDelta(mine),
        // Planlanan süresi (+ ek süre) dolmuş aktif adımlar
        overdue: mine.filter(
          (s) =>
            s.status === 'aktif' &&
            !!s.started_at &&
            s.planned_minutes > 0 &&
            minutesSince(s.started_at) > s.planned_minutes + (s.extra_minutes ?? 0),
        ).length,
      };
    }),
    working,
    pending: (m.count ?? 0) + (l.count ?? 0),
    pendingMaterial: m.count ?? 0,
    pendingLeave: l.count ?? 0,
    pendingOvertime: o.count ?? 0,
  };
}

export function ProjectsOverview({ data }: { data: Overview }) {
  return (
    <>
      <Section>Şu an çalışanlar ({data.working.length})</Section>
      {data.working.length === 0 && <Empty>Şu an açık iş kaydı yok.</Empty>}
      {data.working.length > 0 && (
        <Card style={{ gap: 10 }}>
          {data.working.map((w) => (
            <View key={w.id}>
              <Body bold>{w.personnel?.full_name}</Body>
              <Muted>
                {w.project_steps?.projects?.code} · {w.project_steps?.products?.name} · {w.project_steps?.name}
              </Muted>
              <Muted>
                {formatDateTime(w.started_at)} · {formatMinutes(minutesSince(w.started_at))}
              </Muted>
            </View>
          ))}
        </Card>
      )}

      <Section>Açık projeler ({data.projects.length})</Section>
      {data.projects.length === 0 && <Empty>Açık proje yok.</Empty>}
      {data.projects.map((p) => {
        const pct = p.total ? Math.round((100 * p.done) / p.total) : 0;
        return (
          <Pressable key={p.id} onPress={() => router.push({ pathname: '/proje/[id]', params: { id: String(p.id) } })}>
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Body bold>{p.code}</Body>
                  {p.active > 0 && <Badge label={`${p.active} aktif`} color={colors.green} />}
                  {p.overdue > 0 && <Badge label={`${p.overdue} süre aşıldı`} color={colors.red} />}
                </View>
                {p.done > 0 && <Delta m={p.delta} size={16} />}
              </View>
              <Muted>
                {p.customers?.name ?? 'Müşteri yok'}
                {p.marking ? ` · ${p.marking}` : ''}
              </Muted>
              <View style={{ height: 8, backgroundColor: colors.border, borderRadius: 4, overflow: 'hidden' }}>
                <View style={{ width: `${pct}%`, height: 8, backgroundColor: colors.green }} />
              </View>
              <Muted>
                {p.done}/{p.total} adım bitti (%{pct})
              </Muted>
              {p.plan_finish && (
                <Text style={{ fontSize: 14, color: isLate(p.plan_finish) ? colors.red : colors.text }}>
                  Bitiş {formatDateTime(p.plan_finish).slice(0, 10)} ·{' '}
                  <Text style={{ fontWeight: '700' }}>{untilText(p.plan_finish)}</Text>
                </Text>
              )}
            </Card>
          </Pressable>
        );
      })}
    </>
  );
}

/** Ana ekranın üstü: malzeme ve izin onayı bekleyen talepler ayrı butonlarla, basınca sadece o tür açılır. */
export function PendingButtons({ data, role }: { data?: Overview | null; role?: number }) {
  const foreman = role === 2;
  return (
    <View style={{ gap: 10 }}>
      <Button
        title={`Malzeme onayı bekleyen (${data?.pendingMaterial ?? 0})`}
        kind={data?.pendingMaterial ? 'primary' : 'ghost'}
        big
        onPress={() => router.push({ pathname: '/onaylar', params: { tur: 'malzeme' } })}
      />
      <Button
        title={`İzin onayı bekleyen (${data?.pendingLeave ?? 0})`}
        kind={data?.pendingLeave ? 'primary' : 'ghost'}
        big
        onPress={() => router.push({ pathname: '/onaylar', params: { tur: 'izin' } })}
      />
      <Button
        title={
          foreman
            ? `Mesai · onayınızı bekleyen (${data?.pendingOvertime ?? 0})`
            : `Mesai onayı bekleyen (${data?.pendingOvertime ?? 0})`
        }
        kind={data?.pendingOvertime ? 'primary' : 'ghost'}
        big
        onPress={() => router.push('/mesai')}
      />
    </View>
  );
}
