import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';

import { coatForStep, loadPaintInfo, wft, type PaintInfo } from '@/lib/paint';
import { num } from '@/lib/stock';
import { errorText } from '@/lib/supabase';
import { Button, Muted, colors } from './ui';

type StepLike = { name: string; coat_name?: string | null; group_id?: number | null; project_id: number };

/** Boya adımının sağındaki ⓘ: basınca projenin o kat için istenen boyası ve teknik bilgileri açılır. */
export function PaintInfoButton({ step, title }: { step: StepLike; title?: string }) {
  const coat = coatForStep(step);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<PaintInfo[] | null>(null);
  const [err, setErr] = useState('');
  if (!coat) return null;

  async function show() {
    setOpen(true);
    setErr('');
    try {
      const all = await loadPaintInfo(step.project_id);
      setList(all.filter((p) => p.coat === coat));
    } catch (e) {
      setErr(errorText(e));
    }
  }

  return (
    <>
      <Pressable
        onPress={show}
        accessibilityRole="button"
        accessibilityLabel="Boya bilgisi"
        hitSlop={8}
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          borderWidth: 2,
          borderColor: colors.blue,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Text style={{ color: colors.blue, fontWeight: '900', fontSize: 18, fontStyle: 'italic' }}>i</Text>
      </Pressable>
      <Modal transparent animationType="fade" visible={open} onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}>
          <View
            style={{
              backgroundColor: colors.card,
              borderRadius: 14,
              padding: 18,
              gap: 12,
              maxWidth: 440,
              width: '100%',
              maxHeight: '90%',
              alignSelf: 'center',
            }}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{title ?? step.name}</Text>
            <Muted>{coat} boyası</Muted>
            <ScrollView contentContainerStyle={{ gap: 14 }}>
              {!list && !err && <ActivityIndicator />}
              {!!err && <Text style={{ color: colors.red }}>{err}</Text>}
              {list?.length === 0 && (
                <Muted>Bu proje için {coat} boyası girilmemiş. Postabaşına sorun.</Muted>
              )}
              {list?.map((p) => <PaintDetail key={p.id} p={p} />)}
            </ScrollView>
            <Button title="Kapat" onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </>
  );
}

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 10, paddingVertical: 4, borderTopWidth: 1, borderTopColor: colors.border }}>
      <Text style={{ width: 130, color: colors.muted, fontSize: 15 }}>{label}</Text>
      <Text style={{ flex: 1, color: colors.text, fontSize: 15, fontWeight: '700' }}>{value}</Text>
    </View>
  );
}

export function PaintDetail({ p }: { p: PaintInfo }) {
  const w = wft(p);
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>
        {[p.brand, p.material].filter(Boolean).join(' ')}
      </Text>
      <Row label="Renk" value={p.color} />
      <Row label="Kuru film (DFT)" value={p.dft ? `${num(Number(p.dft))} mikron` : 'girilmemiş'} />
      <Row label="Yaş film (WFT)" value={w ? `${w} mikron` : null} />
      <Row label="Katı madde" value={p.volume_solids ? `%${num(Number(p.volume_solids))} (hacimce)` : null} />
      <Row label="Karışım A:B hacimce" value={p.mix_ratio_vol} />
      <Row label="Karışım A:B kütlece" value={p.mix_ratio_weight} />
      <Row label="Not" value={p.tech_note} />
      <Row
        label="Proje ihtiyacı"
        value={`${num(Number(p.quantity))} ${p.unit ?? ''}${p.cans ? ` · ${num(Number(p.cans))} teneke` : ''}`}
      />
    </View>
  );
}
