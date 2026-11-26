import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Body, Button, Card, Chip, Empty, ErrorText, Field, Loading, Muted, Screen, Section, colors } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { formatMinutes } from '@/lib/format';
import { errorText, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';

type Product = { id: number; name: string };
type Group = { id: number; name: string };
type Template = {
  id: number;
  product_id: number;
  seq: number;
  name: string;
  coat_no: number;
  coat_name: string;
  group_id: number;
  planned_minutes: number;
};

/**
 * Rol 1: ürünlerin adım şablonları. Projede seçilen ürün ve gruplara göre adımlar buradan üretilir.
 * Adım ekle, sırasını değiştir, listeden çıkar (pasife al) ya da başka bir ürünün adımlarını kopyala.
 */
export default function Sablonlar() {
  const { urun } = useLocalSearchParams<{ urun?: string }>();
  const [productId, setProductId] = useState<number | null>(urun ? Number(urun) : null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [form, setForm] = useState({ name: '', coat: '', group: 1, minutes: '' });

  const { data, loading, error, reload } = useLoad(async () => {
    const [p, g, t] = await Promise.all([
      must<Product[]>(supabase.from('products').select('id, name').eq('is_active', true).order('sort_order')),
      must<Group[]>(supabase.from('step_groups').select('id, name').order('sort_order')),
      must<Template[]>(
        supabase
          .from('step_templates')
          .select('id, product_id, seq, name, coat_no, coat_name, group_id, planned_minutes')
          .eq('is_active', true)
          .order('seq'),
      ),
    ]);
    return { p, g, t };
  });

  useEffect(() => {
    if (productId === null && data?.p.length) setProductId(data.p[0].id);
  }, [data, productId]);

  async function run(fn: () => PromiseLike<{ error: unknown } | void>) {
    setErr('');
    setBusy(true);
    try {
      const r = await fn();
      if (r && r.error) throw r.error;
      await reload();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  const steps = data.t.filter((t) => t.product_id === productId);
  const product = data.p.find((p) => p.id === productId);
  const groupName = (id: number) => data.g.find((g) => g.id === id)?.name ?? '';
  const coats = [...new Set(data.t.map((t) => t.coat_name))];
  const sources = data.p.filter((p) => p.id !== productId && data.t.some((t) => t.product_id === p.id));

  async function add() {
    const minutes = Number(form.minutes.replace(',', '.'));
    if (!form.name.trim()) return setErr('Adım adını yazın');
    if (!form.coat.trim()) return setErr('Katı seçin ya da yazın');
    if (!(minutes >= 0) || !form.minutes.trim()) return setErr('Planlanan süreyi dakika olarak yazın');
    const coatName = form.coat.trim();
    await run(() =>
      supabase.from('step_templates').insert({
        product_id: productId,
        seq: (steps.at(-1)?.seq ?? 0) + 10,
        name: form.name.trim(),
        coat_name: coatName,
        coat_no: data!.t.find((t) => t.coat_name === coatName)?.coat_no ?? 0,
        group_id: form.group,
        planned_minutes: Math.round(minutes),
      }),
    );
    setForm({ name: '', coat: form.coat, group: form.group, minutes: '' });
  }

  async function move(i: number, dir: -1 | 1) {
    const a = steps[i];
    const b = steps[i + dir];
    if (!a || !b) return;
    await run(async () => {
      await must(supabase.from('step_templates').update({ seq: b.seq }).eq('id', a.id));
      await must(supabase.from('step_templates').update({ seq: a.seq }).eq('id', b.id));
    });
  }

  async function remove(t: Template) {
    if (!(await confirm(`${t.name} çıkarılsın mı?`, 'Yeni projelerde bu adım oluşmaz. Mevcut projeler etkilenmez.', 'Çıkar'))) return;
    await run(() => supabase.from('step_templates').update({ is_active: false }).eq('id', t.id));
  }

  async function copyFrom(src: Product) {
    const list = data!.t.filter((t) => t.product_id === src.id);
    if (!(await confirm(`${src.name} adımları kopyalansın mı?`, `${list.length} adım ${product?.name} ürününe eklenecek.`, 'Kopyala')))
      return;
    await run(() =>
      supabase.from('step_templates').insert(
        list.map((t) => ({
          product_id: productId,
          seq: t.seq,
          name: t.name,
          coat_no: t.coat_no,
          coat_name: t.coat_name,
          group_id: t.group_id,
          planned_minutes: t.planned_minutes,
        })),
      ),
    );
  }

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <Section>Ürün</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {data.p.map((p) => (
          <Chip
            key={p.id}
            label={`${p.name} (${data.t.filter((t) => t.product_id === p.id).length})`}
            selected={productId === p.id}
            onPress={() => {
              setProductId(p.id);
              setAdding(false);
              setErr('');
            }}
          />
        ))}
      </View>

      {product && (
        <>
          <Section>
            {product.name} adımları ({steps.length} · {formatMinutes(steps.reduce((a, s) => a + s.planned_minutes, 0))})
          </Section>

          {steps.length === 0 && (
            <Card style={{ gap: 10 }}>
              <Body>Bu üründe adım yok. Aşağıdan tek tek ekleyin ya da benzer bir ürünün adımlarını kopyalayın.</Body>
              {sources.length > 0 && (
                <>
                  <Muted>Adımlarını kopyala:</Muted>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {sources.map((s) => (
                      <Chip key={s.id} label={s.name} onPress={() => copyFrom(s)} />
                    ))}
                  </View>
                </>
              )}
            </Card>
          )}

          {steps.map((t, i) => (
            <Card key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Body bold>
                  {i + 1}. {t.name}
                </Body>
                <Muted>
                  {t.coat_name} · {t.group_id} {groupName(t.group_id)} · {formatMinutes(t.planned_minutes)}
                </Muted>
              </View>
              <IconButton label="↑" disabled={busy || i === 0} onPress={() => move(i, -1)} />
              <IconButton label="↓" disabled={busy || i === steps.length - 1} onPress={() => move(i, 1)} />
              <IconButton label="✕" color={colors.red} disabled={busy} onPress={() => remove(t)} />
            </Card>
          ))}

          {!adding && <Button title="+ Adım ekle" kind="secondary" onPress={() => setAdding(true)} />}
          {adding && (
            <Card style={{ gap: 10 }}>
              <Body bold>Yeni adım ({product.name}, sona eklenir)</Body>
              <Field label="Adım adı" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} placeholder="Astar Boya" />
              <Muted>Kat</Muted>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {coats.map((c) => (
                  <Chip key={c} label={c} selected={form.coat === c} onPress={() => setForm({ ...form, coat: c })} />
                ))}
              </View>
              <Field label="" value={form.coat} onChangeText={(v) => setForm({ ...form, coat: v })} placeholder="Listede yoksa kat adını yazın" />
              <Muted>Adım grubu (projede bu grup seçilirse adım oluşur)</Muted>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {data.g.map((g) => (
                  <Chip key={g.id} label={`${g.id} · ${g.name}`} selected={form.group === g.id} onPress={() => setForm({ ...form, group: g.id })} />
                ))}
              </View>
              <Field
                label="Planlanan süre (dakika)"
                value={form.minutes}
                onChangeText={(v) => setForm({ ...form, minutes: v })}
                keyboardType="number-pad"
                placeholder="120"
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button title="Vazgeç" kind="ghost" style={{ flex: 1 }} onPress={() => setAdding(false)} />
                <Button title="Ekle" style={{ flex: 1 }} loading={busy} onPress={add} />
              </View>
            </Card>
          )}
          <ErrorText>{err}</ErrorText>
        </>
      )}
      {data.p.length === 0 && <Empty>Önce ürün ekleyin.</Empty>}
    </Screen>
  );
}

function IconButton({ label, onPress, disabled, color = colors.blue }: { label: string; onPress: () => void; disabled?: boolean; color?: string }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={{
        width: 36,
        height: 36,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.3 : 1,
      }}>
      <Text style={{ color, fontWeight: '700', fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
}
