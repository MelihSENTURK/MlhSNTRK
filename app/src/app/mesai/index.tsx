import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  Badge,
  Body,
  Button,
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
import { useAuth } from '@/lib/auth';
import {
  OT_STATUS,
  loadPlans,
  needsClosing,
  needsForeman,
  needsStart,
  planWhen,
  planWork,
  waitingFor,
  type PlanWithMembers,
} from '@/lib/overtime';
import { useLoad } from '@/lib/use-load';

/**
 * Mesai listesi. Postabaşı kendi planlarını (kapanış bekleyen, devam eden, geçmiş) görür ve yeni plan açar;
 * ustabaşı ve yönetici onay bekleyenleri ve tüm planları görür.
 */
export default function MesaiList() {
  const { me } = useAuth();
  const { data, loading, error, reload } = useLoad(
    async () => (me ? loadPlans(me.role === 2 ? { foremanId: me.id } : {}) : []),
    [me?.id],
  );
  if (!me || (loading && !data)) return <Loading />;
  const plans = data ?? [];
  const done = (p: PlanWithMembers) => ['kapandi', 'reddedildi', 'iptal'].includes(p.status);
  const canPlan = me.role === 2 || me.role === 4 || me.role === 1;

  const sections: [string, PlanWithMembers[]][] =
    me.role === 2
      ? [
          ['Onayınızı bekleyen', plans.filter(needsForeman)],
          ['Devam eden', plans.filter((p) => !done(p) && !needsForeman(p))],
          ['Geçmiş', plans.filter(done)],
        ]
      : [
          ['Onayınızı bekleyen', plans.filter((p) => waitingFor(p, me))],
          ['Postabaşı onayında (başlangıç / çıkış)', plans.filter(needsForeman)],
          ['Diğer açık planlar', plans.filter((p) => !done(p) && !waitingFor(p, me) && !needsForeman(p))],
          ['Geçmiş', plans.filter(done)],
        ];

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      {canPlan && <Button title="+ Yeni mesai planı" big onPress={() => router.push('/mesai/yeni')} />}
      {sections.map(([title, list]) =>
        list.length || !title.startsWith('Postabaşı onayında') ? (
          <View key={title} style={{ gap: 10 }}>
            <Section>
              {title} ({list.length})
            </Section>
            {list.length === 0 && <Empty>Kayıt yok.</Empty>}
            {title === 'Geçmiş' ? <History list={list} /> : list.map((p) => <PlanRow key={p.id} p={p} />)}
          </View>
        ) : null,
      )}
    </Screen>
  );
}

export function PlanRow({ p }: { p: PlanWithMembers }) {
  const st = OT_STATUS[p.status];
  const accepted = p.members.filter((m) => m.response === 'kabul').length;
  const badge = needsClosing(p)
    ? { text: 'Çıkış onayı bekliyor', color: colors.red }
    : needsStart(p)
      ? { text: 'Başlangıç onayı bekliyor', color: colors.red }
      : p.status === 'onaylandi' && p.started_at
        ? { text: 'Devam ediyor', color: colors.green }
        : st;
  return (
    <Pressable onPress={() => router.push({ pathname: '/mesai/[id]', params: { id: String(p.id) } })}>
      <Card style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Body bold>{planWhen(p)}</Body>
          <Badge label={badge.text} color={badge.color} />
        </View>
        <Muted>
          {p.reason}
          {planWork(p) ? ` · ${planWork(p)}` : ''}
        </Muted>
        <Muted>
          {p.personnel?.full_name ?? '-'} · {accepted}/{p.members.length} kişi kabul
        </Muted>
      </Card>
    </Pressable>
  );
}

const MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

/** Geçmiş planlar aylara göre kapalı gruplar; başlığa basınca o ayın planları açılır */
function History({ list }: { list: PlanWithMembers[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const groups = new Map<string, PlanWithMembers[]>();
  for (const p of list) {
    const d = new Date(p.start_at);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  return (
    <>
      {[...groups.entries()].map(([k, ps]) => {
        const [y, mo] = k.split('-').map(Number);
        const closed = ps.filter((p) => p.status === 'kapandi').length;
        return (
          <View key={k} style={{ gap: 8 }}>
            <Pressable onPress={() => setOpen(open === k ? null : k)}>
              <Card style={{ ...groupHeader, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Body bold>
                    {MONTHS[mo - 1]} {y}
                  </Body>
                  <Muted>
                    {ps.length} plan · {closed} kapandı
                    {ps.length - closed ? ` · ${ps.length - closed} iptal / red` : ''}
                  </Muted>
                </View>
                <Text style={{ color: colors.muted, fontSize: 16 }}>{open === k ? '▾' : '▸'}</Text>
              </Card>
            </Pressable>
            {open === k && (
              <GroupBody>
                {ps.map((p) => (
                  <PlanRow key={p.id} p={p} />
                ))}
              </GroupBody>
            )}
          </View>
        );
      })}
    </>
  );
}
