import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { EditableChips } from '@/components/editable-chips';
import { Body, Button, Card, Chip, ErrorText, Field, Loading, Muted, Screen, Section } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { confirm } from '@/lib/confirm';
import { formatMinutes } from '@/lib/format';
import { errorText, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';

type Product = { id: number; name: string };
type Customer = { id: number; name: string };
type Group = { id: number; name: string; is_default: boolean };
type Template = { id: number; customer_id: number | null; product_id: number; group_id: number; seq: number; name: string; coat_name: string; planned_minutes: number };

/** "GG.AA.YYYY" -> "YYYY-AA-GG" (boşsa null). */
function parseDate(s: string): string | null | 'hata' {
  const t = s.trim();
  if (!t) return null;
  const m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!m) return 'hata';
  return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

/** Rol 1: proje oluşturur, ürünleri ve adım gruplarını seçer; adımlar şablondan üretilir. */
export default function YeniProje() {
  const { me } = useAuth();
  const [code, setCode] = useState('');
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [marking, setMarking] = useState('');
  const [finish, setFinish] = useState('');
  const [pType, setPType] = useState<'Kazan' | 'Çelik'>('Kazan');
  const [products, setProducts] = useState<number[]>([]);
  const [groups, setGroups] = useState<number[]>([]);
  const [showAllProducts, setShowAllProducts] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const { data, loading, error, reload } = useLoad(async () => {
    const [c, p, g, t] = await Promise.all([
      must<Customer[]>(supabase.from('customers').select('id, name').eq('is_active', true).order('name')),
      must<Product[]>(supabase.from('products').select('id, name').eq('is_active', true).order('sort_order')),
      must<Group[]>(supabase.from('step_groups').select('id, name, is_default').order('sort_order')),
      must<Template[]>(
        supabase
          .from('step_templates')
          .select('id, customer_id, product_id, group_id, seq, name, coat_name, planned_minutes')
          .eq('is_active', true)
          .order('seq'),
      ),
    ]);
    return { c, p, g, t };
  });

  const preview = useMemo(() => {
    if (!data) return [];
    const defaults = data.g.filter((g) => g.is_default).map((g) => g.id);
    return products.map((pid) => {
      // Müşterinin bu ürün için kendi adımları varsa onlar, yoksa varsayılan adımlar
      const own = customerId !== null && data.t.some((t) => t.customer_id === customerId && t.product_id === pid);
      const cust = own ? customerId : null;
      const steps = data.t.filter(
        (t) =>
          t.customer_id === cust && t.product_id === pid && (defaults.includes(t.group_id) || groups.includes(t.group_id)),
      );
      return {
        id: pid,
        product: data.p.find((p) => p.id === pid)?.name ?? '',
        steps,
        own,
        minutes: steps.reduce((a, s) => a + s.planned_minutes, 0),
      };
    });
  }, [data, products, groups, customerId]);

  const toggle = (list: number[], set: (v: number[]) => void, id: number) =>
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  async function save() {
    setErr('');
    const planFinish = parseDate(finish);
    if (!code.trim()) return setErr('Proje kodunu yazın');
    if (!products.length) return setErr('En az bir ürün seçin');
    if (planFinish === 'hata') return setErr('Tarihi GG.AA.YYYY şeklinde yazın');
    setBusy(true);
    try {
      const project = await must<{ id: number }>(
        supabase
          .from('projects')
          .insert({
            code: code.trim().toUpperCase(),
            customer_id: customerId,
            marking: marking.trim() || null,
            p_type: pType,
            plan_finish: planFinish,
            created_by: me?.id,
          })
          .select('id')
          .single(),
      );
      await must(
        supabase.rpc('create_project_steps', { p_project: project.id, p_products: products, p_groups: groups }),
      );
      router.replace({ pathname: '/proje/[id]', params: { id: String(project.id) } });
    } catch (e) {
      const msg = errorText(e);
      setErr(msg.includes('duplicate') ? 'Bu proje kodu zaten var' : msg);
    } finally {
      setBusy(false);
    }
  }

  // Müşteri / ürün listesi: ekle (aynı ad pasifse yeniden açılır) ve listeden çıkar (pasife al)
  async function addRow(table: 'customers' | 'products', name: string, select: (id: number) => void) {
    const extra = table === 'products' ? { sort_order: (data?.p.length ?? 0) + 1 } : {};
    const { data: row, error: e } = await supabase
      .from(table)
      .upsert({ name, is_active: true, ...extra }, { onConflict: 'name' })
      .select('id')
      .single();
    if (e) return errorText(e);
    await reload();
    select((row as { id: number }).id);
    return null;
  }
  async function removeRow(table: 'customers' | 'products', id: number) {
    const { error: e } = await supabase.from(table).update({ is_active: false }).eq('id', id);
    if (e) return errorText(e);
    if (table === 'customers' && customerId === id) setCustomerId(null);
    if (table === 'products') setProducts((l) => l.filter((x) => x !== id));
    await reload();
    return null;
  }

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  const total = preview.reduce((a, p) => a + p.steps.length, 0);

  // Ürünler müşteriye göre: müşterinin adım şablonu olan ürünler; müşterinin hiç şablonu yoksa Varsayılan'ı olanlar.
  const withSteps = (cust: number | null) => new Set(data.t.filter((t) => t.customer_id === cust).map((t) => t.product_id));
  const own = customerId !== null ? withSteps(customerId) : new Set<number>();
  const base = own.size ? own : withSteps(null);
  const visibleProducts = showAllProducts ? data.p : data.p.filter((p) => base.has(p.id) || products.includes(p.id));
  const hiddenCount = data.p.length - visibleProducts.length;
  const customerName = data.c.find((c) => c.id === customerId)?.name;

  return (
    <Screen>
      <Field label="Proje kodu" value={code} onChangeText={setCode} placeholder="DS26-1200" autoCapitalize="characters" />
      <EditableChips
        title="Müşteri"
        items={data.c}
        selected={customerId ? [customerId] : []}
        onToggle={(id) => setCustomerId(customerId === id ? null : id)}
        onAdd={(n) => addRow('customers', n, setCustomerId)}
        onRemove={(c) => removeRow('customers', c.id)}
        addLabel="Yeni müşteri adı"
        searchable
      />
      <Field label="Markalama" value={marking} onChangeText={setMarking} placeholder="P0368/02" />
      <Field label="Planlanan bitiş (GG.AA.YYYY)" value={finish} onChangeText={setFinish} placeholder="15.12.2026" />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Kazan" selected={pType === 'Kazan'} onPress={() => setPType('Kazan')} />
        <Chip label="Çelik" selected={pType === 'Çelik'} onPress={() => setPType('Çelik')} />
      </View>

      <EditableChips
        title="Ürünler"
        items={visibleProducts}
        selected={products}
        onToggle={(id) => toggle(products, setProducts, id)}
        onAdd={(n) => addRow('products', n, (id) => setProducts((l) => [...l, id]))}
        onRemove={(p) => removeRow('products', p.id)}
        addLabel="Yeni ürün adı"
      />
      <Muted>
        {own.size
          ? `${customerName} için adım şablonu olan ürünler gösteriliyor.`
          : customerName
            ? `${customerName} için müşteriye özel şablon yok, Varsayılan ürünler gösteriliyor.`
            : 'Önce müşteri seçin; ürünler müşterinin adım şablonlarına göre listelenir.'}
      </Muted>
      {(hiddenCount > 0 || showAllProducts) && (
        <Button
          title={showAllProducts ? 'Sadece müşterinin ürünlerini göster' : `Diğer ürünleri de göster (${hiddenCount})`}
          kind="ghost"
          onPress={() => setShowAllProducts(!showAllProducts)}
        />
      )}

      <Section>Adım grupları</Section>
      <Muted>Genel adımlar her projeye otomatik eklenir. Projede olan ek grupları seçin.</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {data.g.map((g) =>
          g.is_default ? (
            <Chip key={g.id} label={`${g.id} · ${g.name} ✓`} selected />
          ) : (
            <Chip
              key={g.id}
              label={`${g.id} · ${g.name}`}
              selected={groups.includes(g.id)}
              onPress={() => toggle(groups, setGroups, g.id)}
            />
          ),
        )}
      </View>

      <Section>Önizleme ({total} adım)</Section>
      {preview.length === 0 && <Muted>Ürün seçince oluşacak adımlar burada görünür.</Muted>}
      {preview.map((p) => (
        <Card key={p.product}>
          <Body bold>
            {p.product}: {p.steps.length} adım · {formatMinutes(p.minutes)}
          </Body>
          {customerId !== null && <Muted>{p.own ? 'Müşteriye özel adımlar ve süreler' : 'Varsayılan adımlar (müşteriye özel adım yok)'}</Muted>}
          <Muted>{p.steps.map((s) => s.name).join(' → ')}</Muted>
          {!p.steps.length && (
            <Button
              title={`${p.product} için adım şablonu ekle`}
              kind="ghost"
              onPress={() => router.push({ pathname: '/sablonlar', params: { urun: String(p.id), ...(customerId !== null ? { musteri: String(customerId) } : {}) } })}
            />
          )}
        </Card>
      ))}

      <ErrorText>{err}</ErrorText>
      <Button
        title="Projeyi oluştur"
        big
        loading={busy}
        disabled={!total}
        onPress={async () => {
          if (await confirm('Proje oluşturulsun mu?', `${code.trim().toUpperCase()} için ${total} adım oluşturulacak.`, 'Oluştur'))
            save();
        }}
      />
    </Screen>
  );
}
