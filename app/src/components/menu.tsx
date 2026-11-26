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
  const { data } = useLoad(
    async () => (me ? (await loadRequests({ requesterId: me.id })).filter((r) => ACTIVE.includes(r.status)) : []),
    [me?.id],
  );
  const material = (data ?? []).filter((r) => r.kind === 'malzeme');
  const leave = (data ?? []).filter((r) => r.kind === 'izin');

  return (
    <View style={{ gap: 10 }}>
      <Section>Malzeme</Section>
      <Button title="Malzeme talebi oluştur" kind="secondary" onPress={() => router.push('/malzeme-talebi')} />
      <ActiveList items={material} />

      <Section>İzin</Section>
      <Button title="İzin talebi oluştur" kind="secondary" onPress={() => router.push('/izin-talebi')} />
      <ActiveList items={leave} />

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

function ActiveList({ items }: { items: AnyRequest[] }) {
  if (!items.length) return null;
  return (
    <Card style={{ gap: 10 }}>
      <Muted>Sonuçlanmamış talepleriniz ({items.length})</Muted>
      {items.map((r) => (
        <View key={`${r.kind}-${r.id}`} style={{ gap: 2, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <Body bold>
              {r.kind === 'malzeme' ? `${r.material_text} · ${r.quantity ?? ''} ${r.unit ?? ''}` : r.leave_type}
            </Body>
            <Badge label={REQUEST_STATUS_TEXT[r.status]} color={colors.amber} />
          </View>
          <Muted>
            {r.kind === 'izin'
              ? r.leave_type === 'Saatlik izin'
                ? `${formatDateTime(r.start_at)} - ${formatDateTime(r.end_at).slice(11)}`
                : `${formatDate(r.start_at)} - ${formatDate(r.end_at)}`
              : `Talep: ${formatDateTime(r.created_at)}`}
          </Muted>
        </View>
      ))}
    </Card>
  );
}
