import { useState } from 'react';
import { View } from 'react-native';

import { formatDateTime, formatMinutes, minutesSince } from '@/lib/format';
import { notify } from '@/lib/confirm';
import { coatForStep, loadPaintInfo, type PaintInfo } from '@/lib/paint';
import { errorText, supabase } from '@/lib/supabase';
import type { WorkLog } from '@/lib/types';
import { PaintInfoButton } from './paint-info';
import { Body, Button, Card, Chip, ErrorText, Field, Muted, Title, colors } from './ui';

/** Personelin devam eden işi ve "İşi bitir" butonu. Boya adımında bitirirken kullanılan miktar sorulur. */
export function CurrentWork({ log, onChanged }: { log: WorkLog | null; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  // Boya adımı bitirilirken: projenin bu kat boyaları (boşsa genel birimler)
  const [usage, setUsage] = useState<{ lines: PaintInfo[] } | null>(null);
  const [paintId, setPaintId] = useState<number | null>(null);
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('');
  const [err, setErr] = useState('');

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
  const coat = step ? coatForStep(step) : null;
  const line = usage?.lines.find((l) => l.id === paintId) ?? null;
  const units = line ? [line.unit ?? 'lt', ...(line.cans ? ['teneke'] : [])] : ['lt', 'kg', 'adet'];

  async function finish(args?: object) {
    setBusy(true);
    const { error } = await supabase.rpc('finish_work', args ?? {});
    setBusy(false);
    if (error) notify('Hata', errorText(error));
    else {
      setUsage(null);
      setQty('');
      onChanged();
    }
  }

  async function startFinish() {
    if (!coat || !step) return finish();
    setBusy(true);
    const lines = (await loadPaintInfo(step.project_id).catch(() => [] as PaintInfo[])).filter((l) => l.coat === coat);
    setBusy(false);
    setUsage({ lines });
    setPaintId(lines[0]?.id ?? null);
    setUnit(lines[0]?.unit ?? 'lt');
    setErr('');
  }

  function confirmUsage() {
    const q = Number(qty.replace(',', '.'));
    if (!qty.trim() || !(q >= 0)) return setErr('Kullandığınız miktarı yazın');
    if (!unit) return setErr('Birimi seçin');
    finish({ p_quantity: q, p_unit: unit, p_paint: paintId });
  }

  return (
    <Card style={{ borderColor: colors.green, borderWidth: 2, gap: 8 }}>
      <Muted>DEVAM EDEN İŞİNİZ</Muted>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Title>{step?.name ?? 'Adım'}</Title>
        </View>
        {step && <PaintInfoButton step={step} title={`${step.projects?.code} ${step.products?.name} · ${step.name}`} />}
      </View>
      <Body bold>
        {step?.projects?.code} · {step?.products?.name}
      </Body>
      <Muted>
        Başlangıç: {formatDateTime(log.started_at)} · Geçen süre: {formatMinutes(elapsed)}
        {step?.planned_minutes ? ` / Plan: ${formatMinutes(step.planned_minutes)}` : ''}
      </Muted>
      {!usage && <Button title="İşi bitir" kind="success" big loading={busy} onPress={startFinish} />}
      {usage && (
        <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
          <Body bold>Ne kadar boya kullandınız?</Body>
          {usage.lines.length > 1 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {usage.lines.map((l) => (
                <Chip
                  key={l.id}
                  label={[l.brand, l.material].filter(Boolean).join(' ')}
                  selected={paintId === l.id}
                  onPress={() => {
                    setPaintId(l.id);
                    setUnit(l.unit ?? 'lt');
                  }}
                />
              ))}
            </View>
          )}
          {usage.lines.length === 1 && line && <Muted>{[line.brand, line.material, line.color].filter(Boolean).join(' · ')}</Muted>}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Field label="Miktar" value={qty} onChangeText={setQty} keyboardType="decimal-pad" placeholder="Ör. 12,5" />
            </View>
            {units.map((u) => (
              <Chip key={u} label={u} selected={unit === u} onPress={() => setUnit(u)} />
            ))}
          </View>
          <ErrorText>{err}</ErrorText>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Vazgeç" kind="ghost" style={{ flex: 1 }} onPress={() => setUsage(null)} />
            <Button title="Bitir" kind="success" style={{ flex: 1 }} loading={busy} onPress={confirmUsage} />
          </View>
        </View>
      )}
    </Card>
  );
}
