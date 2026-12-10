import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { confirm, notify } from '@/lib/confirm';
import { formatDate, formatDateTime } from '@/lib/format';
import { loadRequests } from '@/lib/requests';
import { cansText, num } from '@/lib/stock';
import { errorText, supabase } from '@/lib/supabase';
import { REQUEST_STATUS_TEXT, ROLE_NAMES } from '@/lib/types';
import { useLoad } from '@/lib/use-load';
import type { AnyRequest } from './request-card';
import { Badge, Body, Button, Card, Muted, colors } from './ui';

const WAITING = ['postabasi_bekliyor', 'ustabasi_bekliyor', 'yonetici_bekliyor'];
const DECIDED = ['onaylandi', 'reddedildi', 'iptal'];

/** Kişinin aktif talepleri: bekleyenler ve okundu denmemiş sonuçlananlar; postabaşı için onayladığı personel talepleri */
export function useMyRequests(enabled = true) {
  const { me } = useAuth();
  const isForeman = me?.role === 2;
  const { data, reload } = useLoad(async () => {
    if (!me || !enabled) return { mine: [] as AnyRequest[], team: [] as AnyRequest[] };
    const [mine, team] = await Promise.all([
      loadRequests({ requesterId: me.id }),
      isForeman ? loadRequests({ foremanId: me.id }) : Promise.resolve([]),
    ]);
    return {
      mine: mine.filter((r) => WAITING.includes(r.status) || (DECIDED.includes(r.status) && !r.seen_at)),
      // Postabaşının onaylayıp yöneticiye gönderdiği talepler: yönetici kararı bekleyenler + okundu denmemiş yönetici kararları
      team: team.filter(
        (r) =>
          r.status === 'ustabasi_bekliyor' ||
          r.status === 'yonetici_bekliyor' ||
          (['onaylandi', 'reddedildi'].includes(r.status) && !!r.admin_at && !r.foreman_seen_at),
      ),
    };
  }, [me?.id, isForeman, enabled]);
  return { data, reload, isForeman, me };
}

/**
 * Her rolün ana ekranının altı: "Talepler (N)" butonu (N = aktif talepler) ve çıkış.
 * Malzeme, izin, mesai ve geçmiş ayrı Talepler ekranında (26).
 * accountOnly: talep butonu olmadan sadece kişi bilgisi ve çıkış (yönetici ana ekranı).
 */
export function RequestMenu({
  extra,
  accountOnly,
}: {
  extra?: { title: string; href: Href }[];
  accountOnly?: boolean;
}) {
  const { me, signOut } = useAuth();
  const { data } = useMyRequests(!accountOnly);
  const count = (data?.mine.length ?? 0) + (data?.team.length ?? 0);

  return (
    <View style={{ gap: 10 }}>
      {!accountOnly && (
        <Button
          title={`Talepler (${count})`}
          kind={count ? 'primary' : 'ghost'}
          big
          onPress={() => router.push('/talepler')}
        />
      )}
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

/** Talepler ekranı (26): malzeme, izin, mesai ve geçmiş; her bölümün altında kişinin aktif talepleri */
export function RequestSections() {
  const { data, reload, isForeman, me } = useMyRequests();
  const pick = (list: AnyRequest[] | undefined, kind: AnyRequest['kind']) =>
    (list ?? []).filter((r) => r.kind === kind);
  return (
    <View style={{ gap: 10 }}>
      <MenuRow label="Malzeme" title="Malzeme talebi oluştur" href="/malzeme-talebi" />
      <RequestList title="Taleplerim" items={pick(data?.mine, 'malzeme')} myId={me?.id} onChange={reload} />
      {isForeman && (
        <RequestList
          title="Onayladığım personel talepleri"
          items={pick(data?.team, 'malzeme')}
          myId={me?.id}
          onChange={reload}
          showName
        />
      )}

      <MenuRow label="İzin" title="İzin talebi oluştur" href="/izin-talebi" />
      <RequestList title="Taleplerim" items={pick(data?.mine, 'izin')} myId={me?.id} onChange={reload} />
      {isForeman && (
        <RequestList
          title="Onayladığım personel talepleri"
          items={pick(data?.team, 'izin')}
          myId={me?.id}
          onChange={reload}
          showName
        />
      )}

      <MenuRow label="Mesai" title="Mesailerim (aylık)" href="/mesailerim" />

      <MenuRow label="Geçmiş" title="Aktivitelerim" href="/aktivitelerim" />
    </View>
  );
}

/** Bölüm adı solda, butonu sağda: ana ekranlar kısalır */
function MenuRow({ label, title, href }: { label: string; title: string; href: Href }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 }}>
      <Text style={{ width: 72, fontSize: 14, fontWeight: '700', color: colors.muted }}>
        {label.toLocaleUpperCase('tr')}
      </Text>
      <Button title={title} kind="secondary" style={{ flex: 1 }} onPress={() => router.push(href)} />
    </View>
  );
}

const STATUS_COLOR: Record<string, string> = {
  postabasi_bekliyor: colors.amber,
  ustabasi_bekliyor: colors.amber,
  yonetici_bekliyor: colors.amber,
  onaylandi: colors.green,
  reddedildi: colors.red,
  iptal: colors.muted,
};

function RequestList({
  title,
  items,
  myId,
  onChange,
  showName,
}: {
  title: string;
  items: AnyRequest[];
  myId?: number;
  onChange: () => void;
  showName?: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  if (!items.length) return null;

  async function act(r: AnyRequest, fn: 'cancel_request' | 'dismiss_request') {
    if (fn === 'cancel_request') {
      const what = r.kind === 'malzeme' ? r.material_text : r.leave_type;
      if (!(await confirm('Talep iptal edilsin mi?', `${what} talebiniz iptal edilecek.`, 'İptal et'))) return;
    }
    setBusy(`${r.kind}-${r.id}`);
    const { error } = await supabase.rpc(fn, { p_kind: r.kind, p_id: r.id });
    setBusy(null);
    if (error) notify('Olmadı', errorText(error));
    onChange();
  }

  return (
    <Card style={{ gap: 10 }}>
      <Muted>
        {title} ({items.length})
      </Muted>
      {items.map((r) => {
        const key = `${r.kind}-${r.id}`;
        const mine = r.requester_id === myId;
        const cancellable =
          mine &&
          (r.status === 'postabasi_bekliyor' ||
            (r.status === 'ustabasi_bekliyor' && r.foreman_id === r.requester_id) ||
            (r.status === 'yonetici_bekliyor' &&
              r.foreman_id === r.requester_id &&
              (!r.ustabasi_id || r.ustabasi_id === r.requester_id)));
        const decided = DECIDED.includes(r.status);
        return (
          <View
            key={key}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              borderTopWidth: 1,
              borderTopColor: colors.border,
              paddingTop: 8,
            }}>
            <View style={{ flex: 1, gap: 3 }}>
              <Body bold>
                {r.kind === 'malzeme'
                  ? `${r.material_text} · ${r.cans ? cansText(r.cans) : `${num(r.quantity ?? 0)} ${r.unit ?? ''}`}`
                  : r.leave_type}
              </Body>
              {showName && <Muted>{r.personnel?.full_name}</Muted>}
              <View style={{ flexDirection: 'row' }}>
                <Badge label={REQUEST_STATUS_TEXT[r.status]} color={STATUS_COLOR[r.status]} />
              </View>
              <Muted>
                {r.kind === 'izin'
                  ? r.leave_type === 'Saatlik izin'
                    ? `${formatDateTime(r.start_at)} - ${formatDateTime(r.end_at).slice(11)}`
                    : `${formatDate(r.start_at)} - ${formatDate(r.end_at)}`
                  : `Talep: ${formatDateTime(r.created_at)}`}
              </Muted>
              {!!r.reject_reason && <Muted>Red sebebi: {r.reject_reason}</Muted>}
            </View>
            {cancellable && (
              <ActionButton
                label="İptal"
                color={colors.red}
                busy={busy === key}
                onPress={() => act(r, 'cancel_request')}
              />
            )}
            {decided && (
              <ActionButton
                label="✓"
                round
                color={colors.green}
                busy={busy === key}
                onPress={() => act(r, 'dismiss_request')}
              />
            )}
          </View>
        );
      })}
      {items.some((r) => DECIDED.includes(r.status)) && (
        <Muted>Sonuçlanan talebi okuduktan sonra ✓ işaretine basın, listeden kalkar.</Muted>
      )}
    </Card>
  );
}

function ActionButton({
  label,
  color,
  onPress,
  busy,
  round,
}: {
  label: string;
  color: string;
  onPress: () => void;
  busy?: boolean;
  round?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityLabel={round ? 'Okudum' : label}
      style={{
        minWidth: 48,
        height: 48,
        paddingHorizontal: round ? 0 : 12,
        borderRadius: 24,
        borderWidth: 2,
        borderColor: color,
        backgroundColor: round ? color : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: busy ? 0.4 : 1,
      }}>
      <Text style={{ color: round ? '#fff' : color, fontWeight: '800', fontSize: round ? 22 : 15 }}>{label}</Text>
    </Pressable>
  );
}
