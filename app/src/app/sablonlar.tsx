import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { EditableChips } from '@/components/editable-chips';
import { Body, Button, Card, Chip, Empty, ErrorText, Field, Loading, Muted, Screen, Section, colors } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { formatMinutes } from '@/lib/format';
import { errorText, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';

type Named = { id: number; name: string };
type CatalogStep = { id: number; coat_no: number; coat_name: string; name: string; group_id: number; sort_order: number };
type Template = {
  id: number;
  customer_id: number | null;
  product_id: number;
  catalog_id: number | null;
  seq: number;
  name: string;
  coat_no: number;
  coat_name: string;
  group_id: number;
  planned_minutes: number;
};

/** null = Varsayılan (kendi adımı olmayan müşteriler bunu kullanır) */
type CustomerKey = number | null;

/**
 * Rol 1: müşteri bazlı adım şablonları. Önce müşteri, sonra ürün seçilir; o müşteri + ürün için adımlar ve
 * müşteriye özel planlanan süreler listelenir. Adımlar genel listeden (step_catalog) kat seçilerek eklenir.
 * Müşterinin kendi adımı yoksa projelerde "Varsayılan" adımlar kullanılır.
 */
export default function Sablonlar() {
  const { urun, musteri } = useLocalSearchParams<{ urun?: string; musteri?: string }>();
  const [customerId, setCustomerId] = useState<CustomerKey>(musteri ? Number(musteri) : null);
  const [productId, setProductId] = useState<number | null>(urun ? Number(urun) : null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // Adım ekleme akışı: kat -> adım -> süre
  const [adding, setAdding] = useState(false);
  const [coat, setCoat] = useState<string | null>(null);
  const [picked, setPicked] = useState<CatalogStep | null>(null);
  const [minutes, setMinutes] = useState('');
  const [newStep, setNewStep] = useState<{ coat: string; name: string; group: number } | null>(null);
  const [editing, setEditing] = useState<{ id: number; minutes: string } | null>(null);

  const { data, loading, error, reload } = useLoad(async () => {
    const [c, p, g, cat, t] = await Promise.all([
      must<Named[]>(supabase.from('customers').select('id, name').eq('is_active', true).order('name')),
      must<Named[]>(supabase.from('products').select('id, name').eq('is_active', true).order('sort_order')),
      must<Named[]>(supabase.from('step_groups').select('id, name').order('sort_order')),
      must<CatalogStep[]>(
        supabase.from('step_catalog').select('id, coat_no, coat_name, name, group_id, sort_order').eq('is_active', true).order('sort_order'),
      ),
      must<Template[]>(
        supabase
          .from('step_templates')
          .select('id, customer_id, product_id, catalog_id, seq, name, coat_no, coat_name, group_id, planned_minutes')
          .eq('is_active', true)
          .order('seq'),
      ),
    ]);
    return { c, p, g, cat, t };
  });

  useEffect(() => {
    if (productId === null && data?.p.length) setProductId(data.p[0].id);
  }, [data, productId]);

  function resetAdd() {
    setAdding(false);
    setCoat(null);
    setPicked(null);
    setMinutes('');
    setNewStep(null);
  }

  async function run(fn: () => PromiseLike<{ error: unknown } | void>) {
    setErr('');
    setBusy(true);
    try {
      const r = await fn();
      if (r && r.error) throw r.error;
      await reload();
      return true;
    } catch (e) {
      setErr(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  const forPair = (cust: CustomerKey, pid: number | null) => data.t.filter((t) => t.customer_id === cust && t.product_id === pid);
  const steps = forPair(customerId, productId);
  const defaults = forPair(null, productId);
  const product = data.p.find((p) => p.id === productId);
  const customerName = customerId === null ? 'Varsayılan' : (data.c.find((c) => c.id === customerId)?.name ?? '');
  const groupName = (id: number) => data.g.find((g) => g.id === id)?.name ?? '';
  const total = (list: Template[]) => formatMinutes(list.reduce((a, s) => a + s.planned_minutes, 0));
  const custCount = (cust: CustomerKey) => data.t.filter((t) => t.customer_id === cust).length;

  // Genel listedeki katlar (kat sırasına göre)
  const coats: string[] = [];
  for (const s of [...data.cat].sort((a, b) => a.coat_no - b.coat_no || a.sort_order - b.sort_order))
    if (!coats.includes(s.coat_name)) coats.push(s.coat_name);
  const coatSteps = data.cat.filter((s) => s.coat_name === coat);
  const already = (s: CatalogStep) => steps.some((t) => t.catalog_id === s.id || (t.coat_name === s.coat_name && t.name === s.name));
  // Süre önerisi: varsayılandaki ya da başka müşterideki aynı adımın süresi
  const suggest = (s: CatalogStep) =>
    (defaults.find((t) => t.catalog_id === s.id) ?? data.t.find((t) => t.catalog_id === s.id && t.product_id === productId))
      ?.planned_minutes;

  // Kopyalama kaynakları: aynı ürünün adımları olan diğer müşteriler (varsayılan dahil)
  type Source = { key: CustomerKey; pid: number; label: string; n: number };
  const custLabel = (k: CustomerKey) => (k === null ? 'Varsayılan' : (data.c.find((c) => c.id === k)?.name ?? ''));
  const sameProduct: Source[] = [null as CustomerKey, ...data.c.map((c) => c.id as CustomerKey)]
    .filter((k) => k !== customerId)
    .map((k) => ({ key: k, pid: productId ?? 0, label: custLabel(k), n: forPair(k, productId).length }))
    .filter((x) => x.n > 0);
  // Ürünün hiç adımı yoksa (yeni ürün): bu müşterinin ve Varsayılan'ın diğer ürünlerinden kopyala
  const otherProducts: Source[] = [customerId, ...(customerId !== null ? [null] : [])].flatMap((k) =>
    data.p
      .filter((p) => p.id !== productId)
      .map((p) => ({ key: k, pid: p.id, label: `${custLabel(k)} · ${p.name}`, n: forPair(k, p.id).length }))
      .filter((x) => x.n > 0),
  );
  const sources = sameProduct.length ? sameProduct : otherProducts;

  async function addStep() {
    if (!picked || !productId) return;
    const m = Number(minutes.replace(',', '.'));
    if (!minutes.trim() || !(m >= 0)) return setErr('Planlanan süreyi dakika olarak yazın');
    const ok = await run(() =>
      supabase.from('step_templates').insert({
        customer_id: customerId,
        product_id: productId,
        catalog_id: picked.id,
        seq: (steps.at(-1)?.seq ?? 0) + 10,
        name: picked.name,
        coat_no: picked.coat_no,
        coat_name: picked.coat_name,
        group_id: picked.group_id,
        planned_minutes: Math.round(m),
      }),
    );
    if (ok) {
      setPicked(null);
      setMinutes('');
    }
  }

  async function addCatalog() {
    if (!newStep) return;
    const name = newStep.name.trim();
    const coatName = newStep.coat.trim();
    if (!coatName) return setErr('Kat adını yazın');
    if (!name) return setErr('Adım adını yazın');
    const sameCoat = data!.cat.find((s) => s.coat_name === coatName);
    const ok = await run(() =>
      supabase.from('step_catalog').insert({
        coat_name: coatName,
        name,
        group_id: newStep.group,
        coat_no: sameCoat?.coat_no ?? Math.max(0, ...data!.cat.map((s) => s.coat_no)) + 1,
        sort_order: Math.max(0, ...data!.cat.map((s) => s.sort_order)) + 10,
      }),
    );
    if (ok) {
      setCoat(coatName);
      setNewStep(null);
    }
  }

  function pickCustomer(id: CustomerKey) {
    setCustomerId(id);
    resetAdd();
    setEditing(null);
    setErr('');
  }
  async function addCustomer(name: string) {
    const { data: row, error: e } = await supabase
      .from('customers')
      .upsert({ name, is_active: true }, { onConflict: 'name' })
      .select('id')
      .single();
    if (e) return errorText(e);
    await reload();
    pickCustomer((row as { id: number }).id);
    return null;
  }
  async function removeCustomer(c: Named) {
    const { error: e } = await supabase.from('customers').update({ is_active: false }).eq('id', c.id);
    if (e) return errorText(e);
    if (customerId === c.id) pickCustomer(null);
    await reload();
    return null;
  }

  // Ürün listesi: ekle (aynı ad pasifse yeniden açılır) ve listeden çıkar (pasife al, silinmez)
  async function addProduct(name: string) {
    const { data: row, error: e } = await supabase
      .from('products')
      .upsert({ name, is_active: true, sort_order: data!.p.length + 1 }, { onConflict: 'name' })
      .select('id')
      .single();
    if (e) return errorText(e);
    await reload();
    setProductId((row as { id: number }).id);
    resetAdd();
    return null;
  }
  async function removeProduct(p: Named) {
    const { error: e } = await supabase.from('products').update({ is_active: false }).eq('id', p.id);
    if (e) return errorText(e);
    if (productId === p.id) setProductId(null);
    await reload();
    return null;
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

  async function saveMinutes() {
    if (!editing) return;
    const m = Number(editing.minutes.replace(',', '.'));
    if (!editing.minutes.trim() || !(m >= 0)) return setErr('Süreyi dakika olarak yazın');
    if (await run(() => supabase.from('step_templates').update({ planned_minutes: Math.round(m) }).eq('id', editing.id)))
      setEditing(null);
  }

  async function remove(t: Template) {
    if (!(await confirm(`${t.name} çıkarılsın mı?`, 'Yeni projelerde bu adım oluşmaz. Mevcut projeler etkilenmez.', 'Çıkar'))) return;
    await run(() => supabase.from('step_templates').update({ is_active: false }).eq('id', t.id));
  }

  async function copyFrom(src: Source) {
    const list = forPair(src.key, src.pid);
    if (
      !(await confirm(
        `${src.label} adımları kopyalansın mı?`,
        `${list.length} adım, süreleriyle birlikte ${customerName} · ${product?.name} için eklenecek. Sonra süreleri değiştirebilirsiniz.`,
        'Kopyala',
      ))
    )
      return;
    await run(() =>
      supabase.from('step_templates').insert(
        list.map((t) => ({
          customer_id: customerId,
          product_id: productId,
          catalog_id: t.catalog_id,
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
      <EditableChips
        title="Müşteri"
        items={data.c}
        selected={customerId !== null ? [customerId] : []}
        labelOf={(c) => `${c.name} (${custCount(c.id)})`}
        onToggle={pickCustomer}
        onAdd={addCustomer}
        onRemove={removeCustomer}
        addLabel="Yeni müşteri adı"
        searchable
        leading={<Chip label={`Varsayılan (${custCount(null)})`} selected={customerId === null} onPress={() => pickCustomer(null)} />}
      />
      <Muted>Kendi adımı olmayan müşterinin projelerinde Varsayılan adımlar ve süreler kullanılır.</Muted>

      <EditableChips
        title="Ürün"
        items={data.p}
        selected={productId !== null ? [productId] : []}
        labelOf={(p) => `${p.name} (${forPair(customerId, p.id).length})`}
        onToggle={(id) => {
          setProductId(id);
          resetAdd();
          setEditing(null);
          setErr('');
        }}
        onAdd={addProduct}
        onRemove={removeProduct}
        addLabel="Yeni ürün adı"
      />

      {product && (
        <>
          <Section>
            {customerName} · {product.name} adımları ({steps.length} · {total(steps)})
          </Section>

          {steps.length === 0 && (
            <Card style={{ gap: 10 }}>
              <Body>
                {customerId === null
                  ? 'Bu ürünün varsayılan adımı yok. Aşağıdan genel listeden adım ekleyin.'
                  : defaults.length
                    ? `${customerName} için ${product.name} adımı yok. Bu müşterinin projelerinde Varsayılan adımlar (${defaults.length} adım · ${total(defaults)}) kullanılır.`
                    : `${customerName} için ${product.name} adımı yok.`}
              </Body>
              {sources.length > 0 && (
                <>
                  <Muted>
                    {sameProduct.length
                      ? 'Adımları süreleriyle kopyala, sonra süreleri bu müşteriye göre değiştir:'
                      : 'Bu ürünün hiç adımı yok. Benzer bir ürünün adımlarını süreleriyle kopyala, sonra değiştir:'}
                  </Muted>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {sources.map((s) => (
                      <Chip key={`${s.key}-${s.pid}`} label={`${s.label} (${s.n})`} onPress={() => copyFrom(s)} />
                    ))}
                  </View>
                </>
              )}
            </Card>
          )}

          {steps.map((t, i) => (
            <Card key={t.id} style={{ gap: 8, paddingVertical: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Body bold>
                    {i + 1}. {t.name}
                  </Body>
                  <Muted>
                    {t.coat_name} · grup {t.group_id}
                  </Muted>
                </View>
                <Pressable onPress={() => setEditing({ id: t.id, minutes: String(t.planned_minutes) })}>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontWeight: '800', fontSize: 15, color: colors.blue }}>{formatMinutes(t.planned_minutes)}</Text>
                    <Muted>süre ✎</Muted>
                  </View>
                </Pressable>
                {editing?.id !== t.id && (
                  <>
                    <IconButton label="↑" disabled={busy || i === 0} onPress={() => move(i, -1)} />
                    <IconButton label="↓" disabled={busy || i === steps.length - 1} onPress={() => move(i, 1)} />
                    <IconButton label="✕" color={colors.red} disabled={busy} onPress={() => remove(t)} />
                  </>
                )}
              </View>
              {editing?.id === t.id && (
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Field
                      label="Planlanan süre (dakika)"
                      value={editing.minutes}
                      onChangeText={(v) => setEditing({ id: t.id, minutes: v })}
                      keyboardType="number-pad"
                      autoFocus
                    />
                  </View>
                  <Button title="Vazgeç" kind="ghost" onPress={() => setEditing(null)} />
                  <Button title="Kaydet" loading={busy} onPress={saveMinutes} />
                </View>
              )}
            </Card>
          ))}

          {!adding && <Button title="+ Adım ekle" kind="secondary" onPress={() => setAdding(true)} />}
          {adding && (
            <Card style={{ gap: 10 }}>
              <Body bold>
                Adım ekle ({customerName} · {product.name}, sona eklenir)
              </Body>
              <Muted>1. Kat seçin (genel liste)</Muted>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {coats.map((c) => (
                  <Chip
                    key={c}
                    label={c}
                    selected={coat === c}
                    onPress={() => {
                      setCoat(c);
                      setPicked(null);
                      setNewStep(null);
                    }}
                  />
                ))}
                <Chip label="+ Yeni kat" onPress={() => setNewStep({ coat: '', name: '', group: 1 })} />
              </View>

              {coat && !newStep && (
                <>
                  <Muted>2. {coat} katındaki adımlardan seçin</Muted>
                  {coatSteps.map((s) => {
                    const has = already(s);
                    const sel = picked?.id === s.id;
                    return (
                      <Pressable
                        key={s.id}
                        disabled={has}
                        onPress={() => {
                          setPicked(s);
                          const sug = suggest(s);
                          setMinutes(sug != null ? String(sug) : '');
                        }}>
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 8,
                            padding: 10,
                            borderRadius: 10,
                            borderWidth: sel ? 2 : 1,
                            borderColor: sel ? colors.blue : colors.border,
                            opacity: has ? 0.45 : 1,
                          }}>
                          <View style={{ flex: 1 }}>
                            <Body bold={sel}>{s.name}</Body>
                            <Muted>
                              Grup {s.group_id} {groupName(s.group_id)}
                            </Muted>
                          </View>
                          {has && <Muted>eklendi</Muted>}
                        </View>
                      </Pressable>
                    );
                  })}
                  <Button
                    title={`+ ${coat} katına yeni adım (genel listeye)`}
                    kind="ghost"
                    onPress={() => setNewStep({ coat, name: '', group: coatSteps[0]?.group_id ?? 1 })}
                  />
                </>
              )}

              {picked && !newStep && (
                <>
                  <Muted>3. {customerName} için planlanan süre</Muted>
                  <Field
                    label={`${picked.name} (dakika)`}
                    value={minutes}
                    onChangeText={setMinutes}
                    keyboardType="number-pad"
                    placeholder="120"
                  />
                </>
              )}

              {newStep && (
                <View style={{ gap: 10 }}>
                  <Muted>Genel listeye yeni adım (bütün müşteriler bu listeden seçer)</Muted>
                  <Field label="Kat" value={newStep.coat} onChangeText={(v) => setNewStep({ ...newStep, coat: v })} placeholder="Astar" />
                  <Field
                    label="Adım adı"
                    value={newStep.name}
                    onChangeText={(v) => setNewStep({ ...newStep, name: v })}
                    placeholder="Astar Boya"
                  />
                  <Muted>Adım grubu (projede bu grup seçilirse adım oluşur)</Muted>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {data.g.map((g) => (
                      <Chip
                        key={g.id}
                        label={`${g.id} · ${g.name}`}
                        selected={newStep.group === g.id}
                        onPress={() => setNewStep({ ...newStep, group: g.id })}
                      />
                    ))}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button title="Vazgeç" kind="ghost" style={{ flex: 1 }} onPress={() => setNewStep(null)} />
                    <Button title="Genel listeye ekle" style={{ flex: 1 }} loading={busy} onPress={addCatalog} />
                  </View>
                </View>
              )}

              {!newStep && (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button title="Kapat" kind="ghost" style={{ flex: 1 }} onPress={resetAdd} />
                  <Button title="Ekle" style={{ flex: 1 }} disabled={!picked} loading={busy} onPress={addStep} />
                </View>
              )}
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
        width: 32,
        height: 32,
        borderRadius: 16,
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
