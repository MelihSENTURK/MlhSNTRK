import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';

import { Body, Button, Card, Chip, ErrorText, Field, Loading, Muted, Screen, Section } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatMinutes } from '@/lib/format';
import { errorText, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';

type Product = { id: number; name: string };
type Group = { id: number; name: string; is_default: boolean };
type Template = { id: number; product_id: number; group_id: number; seq: number; name: string; coat_name: string; planned_minutes: number };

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
  const [customer, setCustomer] = useState('');
  const [marking, setMarking] = useState('');
  const [finish, setFinish] = useState('');
  const [pType, setPType] = useState<'Kazan' | 'Çelik'>('Kazan');
  const [products, setProducts] = useState<number[]>([]);
  const [groups, setGroups] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const { data, loading, error } = useLoad(async () => {
    const [p, g, t] = await Promise.all([
      must<Product[]>(supabase.from('products').select('id, name').order('sort_order')),
      must<Group[]>(supabase.from('step_groups').select('id, name, is_default').order('sort_order')),
      must<Template[]>(
        supabase
          .from('step_templates')
          .select('id, product_id, group_id, seq, name, coat_name, planned_minutes')
          .eq('is_active', true)
          .order('seq'),
      ),
    ]);
    return { p, g, t };
  });

  const preview = useMemo(() => {
    if (!data) return [];
    const defaults = data.g.filter((g) => g.is_default).map((g) => g.id);
    return products.map((pid) => {
      const steps = data.t.filter(
        (t) => t.product_id === pid && (defaults.includes(t.group_id) || groups.includes(t.group_id)),
      );
      return {
        product: data.p.find((p) => p.id === pid)?.name ?? '',
        steps,
        minutes: steps.reduce((a, s) => a + s.planned_minutes, 0),
      };
    });
  }, [data, products, groups]);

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
      let customerId: number | null = null;
      if (customer.trim()) {
        const c = await must<{ id: number }>(
          supabase.from('customers').upsert({ name: customer.trim() }, { onConflict: 'name' }).select('id').single(),
        );
        customerId = c.id;
      }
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

  if (loading && !data) return <Loading />;
  if (!data) return <ErrorText>{error}</ErrorText>;

  const total = preview.reduce((a, p) => a + p.steps.length, 0);

  return (
    <Screen>
      <Field label="Proje kodu" value={code} onChangeText={setCode} placeholder="DS26-1200" autoCapitalize="characters" />
      <Field label="Müşteri" value={customer} onChangeText={setCustomer} placeholder="GE" />
      <Field label="Markalama" value={marking} onChangeText={setMarking} placeholder="P0368/02" />
      <Field label="Planlanan bitiş (GG.AA.YYYY)" value={finish} onChangeText={setFinish} placeholder="15.12.2026" />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Kazan" selected={pType === 'Kazan'} onPress={() => setPType('Kazan')} />
        <Chip label="Çelik" selected={pType === 'Çelik'} onPress={() => setPType('Çelik')} />
      </View>

      <Section>Ürünler</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {data.p.map((p) => (
          <Chip key={p.id} label={p.name} selected={products.includes(p.id)} onPress={() => toggle(products, setProducts, p.id)} />
        ))}
      </View>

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
          <Muted>{p.steps.map((s) => s.name).join(' → ')}</Muted>
        </Card>
      ))}

      <ErrorText>{err}</ErrorText>
      <Button title="Projeyi oluştur" big loading={busy} disabled={!total} onPress={() => {
        Alert.alert('Proje oluşturulsun mu?', `${code.trim().toUpperCase()} için ${total} adım oluşturulacak.`, [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Oluştur', onPress: save },
        ]);
      }} />
    </Screen>
  );
}
