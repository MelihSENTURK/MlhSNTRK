import { router, type Href } from 'expo-router';
import { View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { formatDate, formatDateTime } from '@/lib/format';
import { loadRequests } from '@/lib/requests';
import { REQUEST_STATUS_TEXT, ROLE_NAMES } from '@/lib/types';
import { useLoad } from '@/lib/use-load';
import type { AnyRequest } from './request-card';
import { Badge, Body, Button, Card, Muted, Section, colors } from './ui';

const ACTIVE = ['postabasi_bekliyor', 'yonetici_bekliyor'];

/** Her rolün ana ekranının altındaki talep ve çıkış menüsü. Her talep butonunun altında kişinin sonuçlanmamış talepleri listelenir. */
export function RequestMenu({ extra }: { extra?: { title: string; href: Href }[] }) {
  const { me, signOut } = useAuth();
  const isForeman = me?.role === 2;
  const { data } = useLoad(async () => {
    if (!me) return { mine: [], team: [] };
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const [mine, team] = await Promise.all([
      loadRequests({ requesterId: me.id }),
      isForeman ? loadRequests({ foremanId: me.id }) : Promise.resolve([]),
    ]);
    return {
      mine: mine.filter((r) => ACTIVE.includes(r.status)),
      // Postabaşının onaylayıp yöneticiye gönderdiği talepler: yönetici kararı bekleyenler + son 7 günde sonuçlananlar
      team: team.filter((r) => r.status === 'yonetici_bekliyor' || (r.admin_at ?? r.created_at) >= weekAgo),
    };
  }, [me?.id, isForeman]);
  const pick = (list: AnyRequest[] | undefined, kind: AnyRequest['kind']) => (list ?? []).filter((r) => r.kind === kind);

  return (
    <View style={{ gap: 10 }}>
      <Section>Malzeme</Section>
      <Button title="Malzeme talebi oluştur" kind="secondary" onPress={() => router.push('/malzeme-talebi')} />
      <ActiveList title="Onay bekleyen taleplerim" items={pick(data?.mine, 'malzeme')} />
      {isForeman && <ActiveList title="Onayladığım personel talepleri" items={pick(data?.team, 'malzeme')} showName />}

      <Section>İzin</Section>
      <Button title="İzin talebi oluştur" kind="secondary" onPress={() => router.push('/izin-talebi')} />
      <ActiveList title="Onay bekleyen taleplerim" items={pick(data?.mine, 'izin')} />
      {isForeman && <ActiveList title="Onayladığım personel talepleri" items={pick(data?.team, 'izin')} showName />}

      {extra?.map((x) => (
        <Button key={x.title} title={x.title} kind="ghost" onPress={() => router.push(x.href)} />
      ))}
      <View style={{ marginTop: 16, gap: 8, alignItems: 'center' }}>
        {me && (
          <Muted>
            {me.full_name} · {ROLE_NAMES[me.role]}
            {me.department ? ` · ${me.department}` : ''}
          </Muted>
        )}
        <Button
          title="Çıkış yap"
          kind="ghost"
          style={{ alignSelf: 'stretch' }}
          onPress={async () => {
            await signOut();
            router.replace('/giris');
          }}
        />
      </View>
    </View>
  );
}

const STATUS_COLOR: Record<string, string> = {
  postabasi_bekliyor: colors.amber,
  yonetici_bekliyor: colors.amber,
  onaylandi: colors.green,
  reddedildi: colors.red,
};

function ActiveList({ title, items, showName }: { title: string; items: AnyRequest[]; showName?: boolean }) {
  if (!items.length) return null;
  return (
    <Card style={{ gap: 10 }}>
      <Muted>
        {title} ({items.length})
      </Muted>
      {items.map((r) => (
        <View key={`${r.kind}-${r.id}`} style={{ gap: 2, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <Body bold>
              {r.kind === 'malzeme' ? `${r.material_text} · ${r.quantity ?? ''} ${r.unit ?? ''}` : r.leave_type}
            </Body>
            <Badge label={REQUEST_STATUS_TEXT[r.status]} color={STATUS_COLOR[r.status]} />
          </View>
          {showName && <Muted>{r.personnel?.full_name}</Muted>}
          <Muted>
            {r.kind === 'izin'
              ? r.leave_type === 'Saatlik izin'
                ? `${formatDateTime(r.start_at)} - ${formatDateTime(r.end_at).slice(11)}`
                : `${formatDate(r.start_at)} - ${formatDate(r.end_at)}`
              : `Talep: ${formatDateTime(r.created_at)}`}
          </Muted>
          {!!r.reject_reason && <Muted>Red sebebi: {r.reject_reason}</Muted>}
        </View>
      ))}
    </Card>
  );
}
