import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Body, Button, Card, Chip, Empty, ErrorText, Loading, Muted, Screen, Section, colors } from '@/components/ui';
import { loadStock, num, type StockItem } from '@/lib/stock';
import { useLoad } from '@/lib/use-load';

/** Ustabaşı ve yönetici: güncel stok, kritik stok uyarısı, depo girişi. */
export default function Stok() {
  const [cat, setCat] = useState<number | null | 'kritik'>(null);
  const { data, loading, error, reload } = useLoad(loadStock, []);
  if (loading && !data) return <Loading />;
  const items = data ?? [];
  const critical = items.filter((i) => i.critical);
  const cats: { id: number | null; name: string }[] = [];
  for (const i of items)
    if (!cats.some((c) => c.id === i.category_id)) cats.push({ id: i.category_id, name: i.category });
  const list = cat === 'kritik' ? critical : cat === null ? items : items.filter((i) => i.category_id === cat);

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <Button title="+ Depo girişi" kind="success" big onPress={() => router.push('/stok/giris')} />
      {critical.length > 0 && (
        <Pressable onPress={() => setCat('kritik')}>
          <Card style={{ borderLeftWidth: 4, borderLeftColor: colors.red, gap: 4 }}>
            <Body bold>Kritik stok: {critical.length} kalem</Body>
            <Muted>{critical.map((i) => i.name).join(', ')}</Muted>
          </Card>
        </Pressable>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Tümü" selected={cat === null} onPress={() => setCat(null)} />
        {critical.length > 0 && (
          <Chip label={`Kritik (${critical.length})`} selected={cat === 'kritik'} onPress={() => setCat('kritik')} />
        )}
        {cats.map((c) => (
          <Chip key={String(c.id)} label={c.name} selected={cat === c.id} onPress={() => setCat(c.id)} />
        ))}
      </View>
      {list.length === 0 && <Empty>Kayıt yok.</Empty>}
      {groupBy(list).map(([name, rows]) => (
        <View key={name} style={{ gap: 6 }}>
          <Section>{name}</Section>
          {rows.map((i) => (
            <StockRow key={i.material_id} i={i} />
          ))}
        </View>
      ))}
    </Screen>
  );
}

function groupBy(list: StockItem[]) {
  const out: [string, StockItem[]][] = [];
  for (const i of list) {
    const g = out.find((x) => x[0] === i.category);
    if (g) g[1].push(i);
    else out.push([i.category, [i]]);
  }
  return out;
}

function StockRow({ i }: { i: StockItem }) {
  const color = i.stock < 0 || i.critical ? colors.red : i.stock === 0 ? colors.muted : colors.text;
  return (
    <Pressable onPress={() => router.push({ pathname: '/stok/[id]', params: { id: String(i.material_id) } })}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Body bold>{i.name}</Body>
          <Muted>{i.min_stock != null ? `Kritik sınır ${num(i.min_stock)} ${i.unit ?? ''}` : 'Kritik sınır yok'}</Muted>
        </View>
        <Text style={{ fontSize: 18, fontWeight: '800', color }}>
          {num(i.stock)} <Text style={{ fontSize: 14, fontWeight: '600' }}>{i.unit ?? ''}</Text>
        </Text>
      </Card>
    </Pressable>
  );
}
