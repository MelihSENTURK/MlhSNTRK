import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  Body,
  Button,
  Card,
  Chip,
  Empty,
  ErrorText,
  Field,
  Loading,
  Muted,
  Screen,
  Section,
  colors,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { CAN_STEPS, cansText, num, type PaintLine } from '@/lib/stock';
import { errorText, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';

type Material = { id: number; name: string; unit: string | null; category_id: number | null; category: string };

/**
 * Malzeme talebi: önce kategori, sonra o kategorideki ürün seçilir; birim üründen gelir.
 * Kişi yalnızca kendisine tanımlı ürünleri görür (material_visibility). Talep önce postabaşına, sonra yöneticiye gider.
 */
export default function MalzemeTalebi() {
  const [mode, setMode] = useState<'malzeme' | 'boya'>('malzeme');
  return (
    <Screen>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Malzeme" selected={mode === 'malzeme'} onPress={() => setMode('malzeme')} />
        <Chip label="Proje boyası (teneke)" selected={mode === 'boya'} onPress={() => setMode('boya')} />
      </View>
      {mode === 'malzeme' ? <MaterialForm /> : <PaintForm />}
    </Screen>
  );
}

function MaterialForm() {
  const { me } = useAuth();
  const showProject = !!me && me.role !== 3;
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [materialId, setMaterialId] = useState<number | null>(null);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const { data, loading, error } = useLoad(async () => {
    const [materials, projects] = await Promise.all([
      must<Material[]>(supabase.rpc('my_materials')),
      showProject
        ? must<{ id: number; code: string }[]>(
            supabase.from('projects').select('id, code').eq('status', 'acik').order('code'),
          )
        : Promise.resolve([]),
    ]);
    return { materials, projects };
  }, [showProject]);

  const categories = useMemo(() => {
    const out: { id: number | null; name: string }[] = [];
    for (const m of data?.materials ?? []) {
      if (!out.some((c) => c.id === m.category_id)) out.push({ id: m.category_id, name: m.category });
    }
    return out;
  }, [data]);

  const items = (data?.materials ?? []).filter((m) => m.category_id === categoryId);
  const material = data?.materials.find((m) => m.id === materialId);

  async function send() {
    setErr('');
    if (!me) return setErr('Oturum bilgisi yükleniyor, tekrar deneyin');
    if (!material) return setErr('Ürünü seçin');
    const quantity = Number(qty.replace(',', '.'));
    if (!qty.trim() || !(quantity > 0)) return setErr('Miktarı yazın');
    setBusy(true);
    const { error: e } = await supabase
      .from('material_requests')
      .insert({
        requester_id: me.id,
        project_id: showProject ? projectId : null,
        material_id: material.id,
        material_text: material.name,
        quantity,
        unit: material.unit,
        note: note.trim() || null,
      });
    setBusy(false);
    if (e) setErr(errorText(e));
    else router.back();
  }

  if (loading && !data) return <Loading />;

  return (
    <>
      <ErrorText>{error}</ErrorText>
      {data && data.materials.length === 0 && (
        <Empty>Size tanımlı malzeme yok. Yöneticinizden eklemesini isteyin.</Empty>
      )}

      {categories.length > 0 && (
        <>
          <Section>Kategori</Section>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {categories.map((c) => (
              <Chip
                key={String(c.id)}
                label={c.name}
                selected={categoryId === c.id}
                onPress={() => {
                  setCategoryId(c.id);
                  setMaterialId(null);
                }}
              />
            ))}
          </View>
        </>
      )}

      {categoryId !== null && (
        <>
          <Section>Ürün</Section>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {items.map((m) => (
              <Chip key={m.id} label={m.name} selected={materialId === m.id} onPress={() => setMaterialId(m.id)} />
            ))}
          </View>
        </>
      )}

      {material && (
        <Card style={{ gap: 10 }}>
          <Body bold>{material.name}</Body>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Field label="Miktar" value={qty} onChangeText={setQty} keyboardType="decimal-pad" placeholder="0" />
            </View>
            <View style={{ paddingBottom: 12, minWidth: 48 }}>
              <Body bold>{material.unit ?? 'adet'}</Body>
            </View>
          </View>
        </Card>
      )}

      {showProject && !!data?.projects.length && (
        <>
          <Section>Proje (isteğe bağlı)</Section>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {data.projects.map((p) => (
              <Chip
                key={p.id}
                label={p.code}
                selected={projectId === p.id}
                onPress={() => setProjectId(projectId === p.id ? null : p.id)}
              />
            ))}
          </View>
        </>
      )}

      {material && (
        <>
          <Field label="Açıklama" value={note} onChangeText={setNote} multiline placeholder="İsteğe bağlı" />
          <ErrorText>{err}</ErrorText>
          <Button title="Talebi gönder" big loading={busy} onPress={send} />
        </>
      )}
      {!material && categoryId !== null && <Muted>Ürünü seçince miktar alanı açılır.</Muted>}
    </>
  );
}

/** Proje boyası: proje ve kat seçilir, miktar teneke olarak (1, ½, ¼ ...) girilir. Onaylanınca projenin tüketimine yazılır. */
function PaintForm() {
  const { data, loading, error } = useLoad(async () => {
    const projects = await must<{ id: number; code: string }[]>(
      supabase.from('projects').select('id, code').eq('status', 'acik').order('code'),
    );
    const lines = await must<PaintLine[]>(
      supabase
        .from('v_project_paints')
        .select('*')
        .in(
          'project_id',
          projects.map((p) => p.id),
        )
        .order('sort_order')
        .order('id'),
    );
    return { projects: projects.filter((p) => lines.some((l) => l.project_id === p.id)), lines };
  }, []);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [lineId, setLineId] = useState<number | null>(null);
  const [cans, setCans] = useState<number | null>(null);
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  if (loading && !data) return <Loading />;
  const lines = (data?.lines ?? []).filter((l) => l.project_id === projectId);
  const line = lines.find((l) => l.id === lineId);
  const amount = line?.can_size ? (cans ?? 0) * line.can_size : Number(qty.replace(',', '.'));

  async function send() {
    setErr('');
    if (!line) return setErr('Kat ve boyayı seçin');
    if (!(amount > 0)) return setErr('Miktarı seçin');
    setBusy(true);
    const { error: e } = await supabase.rpc('request_paint', {
      p_project_paint: line.id,
      p_cans: line.can_size ? cans : null,
      p_quantity: line.can_size ? null : amount,
      p_note: note,
    });
    setBusy(false);
    if (e) setErr(errorText(e));
    else router.back();
  }

  return (
    <>
      <ErrorText>{error}</ErrorText>
      {data && data.projects.length === 0 && <Empty>Boya ihtiyacı girilmiş açık proje yok.</Empty>}
      {!!data?.projects.length && (
        <>
          <Section>Proje</Section>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {data.projects.map((p) => (
              <Chip
                key={p.id}
                label={p.code}
                selected={projectId === p.id}
                onPress={() => {
                  setProjectId(p.id);
                  setLineId(null);
                  setCans(null);
                }}
              />
            ))}
          </View>
        </>
      )}
      {projectId !== null && (
        <>
          <Section>Kat ve boya</Section>
          {lines.map((l) => {
            const left = l.quantity - l.used;
            return (
              <Pressable
                key={l.id}
                onPress={() => {
                  setLineId(l.id);
                  setCans(null);
                }}>
                <Card style={{ gap: 2, borderWidth: 2, borderColor: lineId === l.id ? colors.blue : colors.border }}>
                  <Body bold>
                    {l.coat} · {l.material}
                  </Body>
                  <Muted>
                    Kalan {num(left)} {l.unit ?? ''}
                    {l.can_size ? ` (${cansText(Math.max(0, left) / l.can_size)})` : ''} / ihtiyaç {num(l.quantity)}{' '}
                    {l.unit ?? ''}
                  </Muted>
                </Card>
              </Pressable>
            );
          })}
        </>
      )}
      {line && (
        <Card style={{ gap: 10 }}>
          {line.can_size ? (
            <>
              <Muted>
                Kaç teneke? (1 teneke = {num(line.can_size)} {line.unit ?? ''})
              </Muted>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {CAN_STEPS.map((c) => (
                  <Chip
                    key={c}
                    label={cansText(c).replace(' teneke', '')}
                    selected={cans === c}
                    onPress={() => setCans(c)}
                  />
                ))}
              </View>
            </>
          ) : (
            <Field
              label={`Miktar (${line.unit ?? ''})`}
              value={qty}
              onChangeText={setQty}
              keyboardType="decimal-pad"
              placeholder="0"
            />
          )}
          {amount > 0 && (
            <Body bold>
              {line.can_size && cans ? `${cansText(cans)} = ` : ''}
              {num(amount)} {line.unit ?? ''}
            </Body>
          )}
        </Card>
      )}
      {line && (
        <>
          <Field label="Açıklama" value={note} onChangeText={setNote} multiline placeholder="İsteğe bağlı" />
          <ErrorText>{err}</ErrorText>
          <Button title="Talebi gönder" big loading={busy} onPress={send} />
        </>
      )}
    </>
  );
}
