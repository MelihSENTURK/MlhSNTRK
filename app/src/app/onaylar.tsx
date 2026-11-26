import { useState } from 'react';
import { View } from 'react-native';

import { RequestCard, type AnyRequest } from '@/components/request-card';
import { Button, Chip, Empty, ErrorText, Field, Loading, Muted, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { loadRequests } from '@/lib/requests';
import { errorText, supabase } from '@/lib/supabase';
import type { RequestStatus } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

/** Postabaşı: ekibinden gelen talepler. Yönetici: postabaşının onayladıkları (+ isterse ilk aşamadakiler). */
export default function Onaylar() {
  const { me } = useAuth();
  const isAdmin = me?.role === 1;
  const [picked, setStage] = useState<RequestStatus | null>(null);
  const stage = picked ?? (isAdmin ? 'yonetici_bekliyor' : 'postabasi_bekliyor');
  const { data, loading, error, reload } = useLoad(() => loadRequests({ status: stage }), [stage]);

  if (loading && !data) return <Loading />;
  return (
    <Screen refreshing={loading} onRefresh={reload}>
      {isAdmin && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label="Bana gelenler" selected={stage === 'yonetici_bekliyor'} onPress={() => setStage('yonetici_bekliyor')} />
          <Chip label="Postabaşında bekleyenler" selected={stage === 'postabasi_bekliyor'} onPress={() => setStage('postabasi_bekliyor')} />
        </View>
      )}
      <ErrorText>{error}</ErrorText>
      {data?.length === 0 && <Empty>Onay bekleyen talep yok.</Empty>}
      {data?.map((r) => <Decision key={`${r.kind}-${r.id}`} r={r} onDone={reload} />)}
    </Screen>
  );
}

function Decision({ r, onDone }: { r: AnyRequest; onDone: () => void }) {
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
