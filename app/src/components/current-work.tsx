import { useState } from 'react';
import { Alert } from 'react-native';

import { formatDateTime, formatMinutes, minutesSince } from '@/lib/format';
import { errorText, supabase } from '@/lib/supabase';
import type { WorkLog } from '@/lib/types';
import { Body, Button, Card, Muted, Title, colors } from './ui';

/** Personelin devam eden işi ve "İşi bitir" butonu. */
export function CurrentWork({ log, onChanged }: { log: WorkLog | null; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);

  if (!log) {
    return (
      <Card>
        <Title>Şu an açık işiniz yok</Title>
        <Muted>Aşağıdan çalışacağınız adımı seçip "Başla" deyin.</Muted>
      </Card>
    );
  }

  const step = log.project_steps;
  const elapsed = minutesSince(log.started_at);

  async function finish() {
    setBusy(true);
    const { error } = await supabase.rpc('finish_work');
    setBusy(false);
    if (error) Alert.alert('Hata', errorText(error));
    else onChanged();
  }

  return (
    <Card style={{ borderColor: colors.green, borderWidth: 2, gap: 8 }}>
      <Muted>DEVAM EDEN İŞİNİZ</Muted>
      <Title>{step?.name ?? 'Adım'}</Title>
      <Body bold>
        {step?.projects?.code} · {step?.products?.name}
      </Body>
      <Muted>
        Başlangıç: {formatDateTime(log.started_at)} · Geçen süre: {formatMinutes(elapsed)}
        {step?.planned_minutes ? ` / Plan: ${formatMinutes(step.planned_minutes)}` : ''}
      </Muted>
      <Button title="İşi bitir" kind="success" big loading={busy} onPress={finish} />
    </Card>
  );
}
