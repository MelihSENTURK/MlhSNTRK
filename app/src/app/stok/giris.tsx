import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Body, Button, Card, Chip, ErrorText, Field, Loading, Muted, Screen, Section } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { loadStock, num } from '@/lib/stock';
import { errorText, supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/use-load';

/** Depo girişi (ustabaşı / yönetici): sarf malzeme ve boya. Boyada parti no ve son kullanma tarihi de alınır. */
export default function StokGiris() {
  const { malzeme } = useLocalSearchParams<{ malzeme?: string }>();
  const { data, loading, error } = useLoad(loadStock, []);
  const pre = data?.find((i) => i.material_id === Number(malzeme));
  const [cat, setCat] = useState<number | null | undefined>(undefined);
  const [mid, setMid] = useState<number | null>(null);
  const [qty, setQty] = useState('');
  const [doc, setDoc] = useState('');
  const [lot, setLot] = useState('');
  const [expiry, setExpiry] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const cats = useMemo(() => {
    const out: { id: number | null; name: string }[] = [];
    for (const i of data ?? [])
      if (!out.some((c) => c.id === i.category_id)) out.push({ id: i.category_id, name: i.category });
    return out;
  }, [data]);
  const catId = cat === undefined ? pre?.category_id : cat;
  const item = data?.find((i) => i.material_id === (mid ?? pre?.material_id));
  const paint = item?.category === 'Boya';

  async function save() {
    setErr('');
    if (!item) return setErr('Malzemeyi seçin');
    const q = Number(qty.replace(',', '.'));
    if (!(q > 0)) return setErr('Miktarı yazın');
    let exp: string | null = null;
    if (expiry.trim()) {
      const m = expiry.trim().match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
      if (!m) return setErr('Son kullanma tarihini GG.AA.YYYY yazın');
      exp = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    if (!(await confirm('Depo girişi', `${item.name}: ${num(q)} ${item.unit ?? ''} stoğa eklenecek.`, 'Kaydet')))
      return;
    setBusy(true);
    const { error: e } = await supabase.rpc('add_stock', {
      p_material: item.material_id,
      p_quantity: q,
      p_doc_no: doc,
      p_lot: paint ? lot : null,
      p_expiry: paint ? exp : null,
      p_note: note,
    });
    setBusy(false);
    if (e) setErr(errorText(e));
    else router.back();
  }

  if (loading && !data) return <Loading />;
  return (
    <Screen>
      <ErrorText>{error}</ErrorText>
      <Section>Kategori</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {cats.map((c) => (
          <Chip
            key={String(c.id)}
            label={c.name}
            selected={catId === c.id}
            onPress={() => {
              setCat(c.id);
              setMid(null);
            }}
          />
        ))}
      </View>
      {catId !== undefined && (
        <>
          <Section>Malzeme</Section>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(data ?? [])
              .filter((i) => i.category_id === catId)
              .map((i) => (
                <Chip
                  key={i.material_id}
                  label={i.name}
                  selected={item?.material_id === i.material_id}
                  onPress={() => setMid(i.material_id)}
                />
              ))}
          </View>
        </>
      )}
      {item && (
        <Card style={{ gap: 10 }}>
          <Body bold>{item.name}</Body>
          <Muted>
            Depoda: {num(item.stock)} {item.unit ?? ''}
          </Muted>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Field
                label="Gelen miktar"
                value={qty}
                onChangeText={setQty}
                keyboardType="decimal-pad"
                placeholder="0"
              />
            </View>
            <View style={{ paddingBottom: 12, minWidth: 48 }}>
              <Body bold>{item.unit ?? 'adet'}</Body>
            </View>
          </View>
          <Field label="İrsaliye / fatura no (isteğe bağlı)" value={doc} onChangeText={setDoc} />
          {paint && (
            <>
              <Field label="Parti (lot) no" value={lot} onChangeText={setLot} />
              <Field label="Son kullanma tarihi" value={expiry} onChangeText={setExpiry} placeholder="GG.AA.YYYY" />
            </>
          )}
          <Field label="Açıklama" value={note} onChangeText={setNote} placeholder="İsteğe bağlı" />
          <ErrorText>{err}</ErrorText>
          <Button title="Stoğa ekle" kind="success" big loading={busy} onPress={save} />
        </Card>
      )}
    </Screen>
  );
}
