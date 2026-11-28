import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { stageOf } from '@/components/projects-overview';
import { RequestCard, type AnyRequest } from '@/components/request-card';
import { Body, Button, Chip, Empty, ErrorText, Field, Loading, Muted, Screen, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { ANNUAL, fmtDays, leaveDays, loadBalances, remaining, type LeaveBalance } from '@/lib/leave';
import { loadRequests } from '@/lib/requests';
import { errorText, supabase } from '@/lib/supabase';
import type { RequestStatus } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

/** Postabaşı: ekibinden gelen talepler. Yönetici: postabaşının onayladıkları (+ isterse ilk aşamadakiler). */
export default function Onaylar() {
  const { me } = useAuth();
  const { tur } = useLocalSearchParams<{ tur?: 'malzeme' | 'izin' }>();
  const own = stageOf(me?.role);
  const [picked, setStage] = useState<RequestStatus | null>(null);
  const stage = picked ?? own;
  // Yönetici ve ustabaşı önceki aşamalarda bekleyenleri de görebilir (yönetici onaylarsa talep sonuçlanır)
  const stages: [RequestStatus, string][] =
    me?.role === 1
      ? [['yonetici_bekliyor', 'Bana gelenler'], ['ustabasi_bekliyor', 'Ustabaşında'], ['postabasi_bekliyor', 'Postabaşında']]
      : me?.role === 4
        ? [['ustabasi_bekliyor', 'Bana gelenler'], ['postabasi_bekliyor', 'Postabaşında']]
        : [];
  const { data, loading, error, reload } = useLoad(async () => {
    const list = (await loadRequests({ status: stage })).filter((r) => !tur || r.kind === tur);
    const ids = [...new Set(list.filter((r) => r.kind === 'izin' && r.leave_type === ANNUAL).map((r) => r.requester_id))];
    return { list, balances: await loadBalances(ids) };
  }, [stage, tur]);

  if (loading && !data) return <Loading />;
  return (
    <Screen refreshing={loading} onRefresh={reload}>
      {!!tur && <Stack.Screen options={{ title: tur === 'malzeme' ? 'Malzeme Onayları' : 'İzin Onayları' }} />}
      {stages.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {stages.map(([k, l]) => (
            <Chip key={k} label={l} selected={stage === k} onPress={() => setStage(k)} />
          ))}
        </View>
      )}
      <ErrorText>{error}</ErrorText>
      {data?.list.length === 0 && <Empty>Onay bekleyen talep yok.</Empty>}
      {data?.list.map((r) => (
        <Decision key={`${r.kind}-${r.id}`} r={r} balance={data.balances.get(r.requester_id)} onDone={reload} />
      ))}
    </Screen>
  );
}

function Decision({ r, balance, onDone }: { r: AnyRequest; balance?: LeaveBalance; onDone: () => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function decide(approve: boolean) {
    setErr('');
    if (!approve && !reason.trim()) return setErr('Red sebebini yazın');
    setBusy(true);
    const { error } = await supabase.rpc('decide_request', {
      p_kind: r.kind,
      p_id: r.id,
      p_approve: approve,
      p_reason: approve ? null : reason.trim(),
    });
    setBusy(false);
    if (error) setErr(errorText(error));
    else onDone();
  }

  return (
    <RequestCard r={r} showName>
      {r.kind === 'izin' && r.leave_type === ANNUAL && balance && <BalanceBox b={balance} days={leaveDays(r.start_at, r.end_at)} />}
      {rejecting ? (
        <View style={{ gap: 8 }}>
          <Field label="Red sebebi" value={reason} onChangeText={setReason} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Vazgeç" kind="ghost" style={{ flex: 1 }} onPress={() => setRejecting(false)} />
            <Button title="Reddet" kind="danger" style={{ flex: 1 }} loading={busy} onPress={() => decide(false)} />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Reddet" kind="danger" style={{ flex: 1 }} onPress={() => setRejecting(true)} />
          <Button title="Onayla" kind="success" style={{ flex: 1 }} loading={busy} onPress={() => decide(true)} />
        </View>
      )}
      {!!err && <Muted>{err}</Muted>}
    </RequestCard>
  );
}

/** Yıllık izin onayında kritik bilgi: kalan bakiye ve onaylanırsa ne kalacağı. */
function BalanceBox({ b, days }: { b: LeaveBalance; days: number }) {
  const left = remaining(b);
  const after = left - days;
  const color = after < 0 ? colors.red : after <= 2 ? colors.amber : colors.green;
  return (
    <View style={{ borderWidth: 2, borderColor: color, backgroundColor: color + '14', borderRadius: 10, padding: 12, gap: 4 }}>
      <Muted>KALAN YILLIK İZİN</Muted>
      <Body bold>
        <Text style={{ fontSize: 26, color }}>{fmtDays(left)}</Text>
      </Body>
      <Body>
        Bu talep {fmtDays(days)} · Onaylanırsa kalan: <Text style={{ fontWeight: '800', color }}>{fmtDays(after)}</Text>
      </Body>
      <Muted>
        Yıllık hak {fmtDays(b.entitled)} · kullanılan {fmtDays(b.used)}
        {b.pending - days > 0 ? ` · başka bekleyen talep ${fmtDays(b.pending - days)}` : ''}
      </Muted>
      {after < 0 && <Body bold>Bakiye yetersiz: {fmtDays(-after)} fazla izin isteniyor.</Body>}
    </View>
  );
}
