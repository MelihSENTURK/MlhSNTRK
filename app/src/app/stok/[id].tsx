import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Body, Button, Card, Empty, ErrorText, Field, Loading, Muted, Screen, Section, colors } from '@/components/ui';
import { confirm, notify } from '@/lib/confirm';
import { formatDate, formatDateTime } from '@/lib/format';
import { num, type StockItem, type StockMove } from '@/lib/stock';
import { errorText, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';

const KIND: Record<StockMove['kind'], string> = { giris: 'Depo girişi', talep: 'Talep', duzeltme: 'Sayım düzeltmesi' };

/** Bir malzemenin stoğu: hareketler, kritik sınır, sayım düzeltmesi. */
export default function StokDetay() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const mid = Number(id);
  const { data, loading, error, reload } = useLoad(async () => {
    const [item, moves] = await Promise.all([
      must<StockItem>(supabase.from('v_stock').select('*').eq('material_id', mid).single()),
      must<StockMove[]>(
        supabase
          .from('stock_movements')
          .select('*, personnel(full_name), projects(code)')
          .eq('material_id', mid)
          .order('created_at', { ascending: false })
          .limit(60),
      ),
    ]);
    return { item, moves };
  }, [mid]);
  const [min, setMin] = useState<string | null>(null);
  const [count, setCount] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;
  const { item, moves } = data;
  const unit = item.unit ?? '';

  async function run(key: string, fn: string, args: object) {
    setErr('');
    setBusy(key);
    const { error: e } = await supabase.rpc(fn, args);
    setBusy('');
    if (e) setErr(errorText(e));
    else {
      setMin(null);
      setCount('');
      reload();
    }
  }

  const minText = min ?? (item.min_stock != null ? String(item.min_stock) : '');
  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Stack.Screen options={{ title: item.name }} />
      <ErrorText>{error}</ErrorText>
      <Card
        style={{
          gap: 4,
          borderLeftWidth: 4,
          borderLeftColor: item.critical || item.stock < 0 ? colors.red : colors.green,
        }}>
        <Muted>DEPODA</Muted>
        <Text
          style={{
            fontSize: 28,
            fontWeight: '800',
            color: item.stock < 0 || item.critical ? colors.red : colors.text,
          }}>
          {num(item.stock)} {unit}
        </Text>
        {item.critical && (
          <Body bold>
            Kritik sınırın altında ({num(item.min_stock ?? 0)} {unit})
          </Body>
        )}
        {item.stock < 0 && <Muted>Stok eksiye düşmüş: depo girişi veya sayım yapılmalı.</Muted>}
      </Card>
      <Button
        title="+ Depo girişi"
        kind="success"
        onPress={() => router.push({ pathname: '/stok/giris', params: { malzeme: String(mid) } })}
      />

      <Card style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field
              label={`Kritik stok sınırı (${unit})`}
              value={minText}
              onChangeText={setMin}
              keyboardType="decimal-pad"
              placeholder="Takip yok"
            />
          </View>
          <Button
            title="Kaydet"
            kind="secondary"
            style={{ marginBottom: 2 }}
            loading={busy === 'min'}
            onPress={() =>
              run('min', 'set_min_stock', { p_material: mid, p_min: Number(minText.replace(',', '.')) || null })
            }
          />
        </View>
        <Muted>Stok bu sınırın altına inince ana ekranda uyarı çıkar. Boş bırakılırsa takip edilmez.</Muted>
      </Card>

      <Card style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field
              label={`Sayım sonucu (${unit})`}
              value={count}
              onChangeText={setCount}
              keyboardType="decimal-pad"
              placeholder="Depoda sayılan"
            />
          </View>
          <Button
            title="Düzelt"
            kind="secondary"
            style={{ marginBottom: 2 }}
            loading={busy === 'count'}
            onPress={async () => {
              const c = Number(count.replace(',', '.'));
              if (!count.trim() || !(c >= 0)) return setErr('Sayılan miktarı yazın');
              if (
                await confirm(
                  'Sayım düzeltmesi',
                  `Stok ${num(item.stock)} → ${num(c)} ${unit} olarak düzeltilecek.`,
                  'Düzelt',
                )
              )
                run('count', 'count_stock', { p_material: mid, p_counted: c });
            }}
          />
        </View>
        <Muted>Fark, sayım düzeltmesi olarak hareketlere yazılır.</Muted>
      </Card>
      {item.category === 'Boya' && <PaintSpecs materialId={mid} />}
      <ErrorText>{err}</ErrorText>

      <Section>Hareketler</Section>
      {moves.length === 0 && <Empty>Hareket yok.</Empty>}
      {moves.map((m) => (
        <Card key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Body bold>{KIND[m.kind]}</Body>
            <Muted>
              {[
                formatDateTime(m.created_at),
                m.projects?.code,
                m.personnel?.full_name,
                m.doc_no && `İrs. ${m.doc_no}`,
                m.lot && `Lot ${m.lot}`,
                m.expiry && `SKT ${formatDate(m.expiry)}`,
                m.kind !== 'talep' && m.note,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Muted>
          </View>
          <Text style={{ fontSize: 17, fontWeight: '800', color: m.quantity > 0 ? colors.green : colors.red }}>
            {m.quantity > 0 ? '+' : '−'}
            {num(Math.abs(m.quantity))}
          </Text>
        </Card>
      ))}
    </Screen>
  );
}

type Specs = {
  brand: string | null;
  color: string | null;
  volume_solids: number | null;
  mix_ratio_vol: string | null;
  mix_ratio_weight: string | null;
  tech_note: string | null;
};

/** Boya teknik bilgileri: personel boya adımında ⓘ ile görür */
function PaintSpecs({ materialId }: { materialId: number }) {
  const { data, reload } = useLoad(
    () =>
      must<Specs>(
        supabase
          .from('materials')
          .select('brand, color, volume_solids, mix_ratio_vol, mix_ratio_weight, tech_note')
          .eq('id', materialId)
          .single(),
      ),
    [materialId],
  );
  const [f, setF] = useState<Record<keyof Specs, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const v =
    f ??
    (data
      ? {
          brand: data.brand ?? '',
          color: data.color ?? '',
          volume_solids: data.volume_solids != null ? String(data.volume_solids) : '',
          mix_ratio_vol: data.mix_ratio_vol ?? '',
          mix_ratio_weight: data.mix_ratio_weight ?? '',
          tech_note: data.tech_note ?? '',
        }
      : null);
  if (!v) return null;
  const set = (k: keyof Specs) => (t: string) => setF({ ...v, [k]: t });

  async function save() {
    setErr('');
    const solids = v!.volume_solids.trim() ? Number(v!.volume_solids.replace(',', '.')) : null;
    if (solids !== null && !(solids > 0 && solids <= 100)) return setErr('Katı madde oranı 1-100 arası olmalı');
    setBusy(true);
    const { error: e } = await supabase.rpc('set_paint_info', {
      p_material: materialId,
      p_brand: v!.brand,
      p_color: v!.color,
      p_solids: solids,
      p_mix_vol: v!.mix_ratio_vol,
      p_mix_weight: v!.mix_ratio_weight,
      p_note: v!.tech_note,
    });
    setBusy(false);
    if (e) return setErr(errorText(e));
    setF(null);
    reload();
    notify('Kaydedildi', 'Boya bilgileri güncellendi.');
  }

  return (
    <Card style={{ gap: 8 }}>
      <Body bold>Boya bilgileri</Body>
      <Muted>Personel boya adımında ⓘ butonuyla görür. Kalınlık (DFT) projedeki boya ihtiyacında girilir.</Muted>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="Marka" value={v.brand} onChangeText={set('brand')} placeholder="Hempel" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Renk" value={v.color} onChangeText={set('color')} placeholder="RAL 7035 Gri" />
        </View>
      </View>
      <Field
        label="Hacimce katı madde (%)"
        value={v.volume_solids}
        onChangeText={set('volume_solids')}
        keyboardType="decimal-pad"
        placeholder="75"
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="Karışım A:B hacimce" value={v.mix_ratio_vol} onChangeText={set('mix_ratio_vol')} placeholder="4:1" />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label="Karışım A:B kütlece"
            value={v.mix_ratio_weight}
            onChangeText={set('mix_ratio_weight')}
            placeholder="100:12"
          />
        </View>
      </View>
      <Field label="Not (tiner, kap ömrü...)" value={v.tech_note} onChangeText={set('tech_note')} multiline />
      <ErrorText>{err}</ErrorText>
      <Button title="Boya bilgilerini kaydet" kind="secondary" loading={busy} onPress={save} />
    </Card>
  );
}
