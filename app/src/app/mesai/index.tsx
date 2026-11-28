import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Badge, Body, Button, Card, Empty, ErrorText, Loading, Muted, Screen, Section } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  OT_STATUS,
  loadPlans,
  needsClosing,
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
          ['Kapanış bekleyen', plans.filter(needsClosing)],
          ['Devam eden', plans.filter((p) => !done(p) && !needsClosing(p))],
          ['Geçmiş', plans.filter(done)],
        ]
      : [
          ['Onayınızı bekleyen', plans.filter((p) => waitingFor(p, me))],
          ['Kapanış bekleyen', plans.filter(needsClosing)],
          ['Diğer açık planlar', plans.filter((p) => !done(p) && !waitingFor(p, me) && !needsClosing(p))],
          ['Geçmiş', plans.filter(done)],
        ];

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      {canPlan && <Button title="+ Yeni mesai planı" big onPress={() => router.push('/mesai/yeni')} />}
      {sections.map(([title, list]) =>
        list.length || title !== 'Kapanış bekleyen' ? (
          <View key={title} style={{ gap: 10 }}>
            <Section>
              {title} ({list.length})
            </Section>
            {list.length === 0 && <Empty>Kayıt yok.</Empty>}
            {list.map((p) => (
              <PlanRow key={p.id} p={p} />
            ))}
          </View>
        ) : null,
      )}
    </Screen>
  );
}

export function PlanRow({ p }: { p: PlanWithMembers }) {
  const st = OT_STATUS[p.status];
  const accepted = p.members.filter((m) => m.response === 'kabul').length;
  const closing = needsClosing(p);
  return (
    <Pressable onPress={() => router.push({ pathname: '/mesai/[id]', params: { id: String(p.id) } })}>
      <Card style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Body bold>{planWhen(p)}</Body>
          <Badge label={closing ? 'Kapanış bekliyor' : st.text} color={closing ? '#C0392B' : st.color} />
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
