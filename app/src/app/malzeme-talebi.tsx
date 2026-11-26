import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Chip, ErrorText, Field, Loading, Muted, Screen, Section } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errorText, supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';

const UNITS = ['adet', 'kg', 'lt', 'metre', 'kutu', 'paket'];

/** Personel malzeme talebi oluşturur; önce postabaşına, sonra yöneticiye gider. */
export default function MalzemeTalebi() {
  const { me } = useAuth();
  const [projectId, setProjectId] = useState<number | null>(null);
  const [materialId, setMaterialId] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('adet');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const { data, loading } = useLoad(async () => {
    const [projects, materials] = await Promise.all([
      must<{ id: number; code: string }[]>(supabase.from('projects').select('id, code').eq('status', 'acik').order('code')),
      must<{ id: number; name: string; unit: string | null }[]>(supabase.from('materials').select('*').order('name')),
    ]);
    return { projects, materials };
  });

  async function send() {
    setErr('');
    if (!me) return setErr('Oturum bilgisi yükleniyor, tekrar deneyin');
    const material = data?.materials.find((m) => m.id === materialId);
    if (!material && !text.trim()) return setErr('Malzemeyi seçin ya da yazın');
    const quantity = Number(qty.replace(',', '.'));
    if (!qty.trim() || !(quantity > 0)) return setErr('Miktarı yazın');
    setBusy(true);
    const { error } = await supabase.from('material_requests').insert({
      requester_id: me?.id,
      project_id: projectId,
      material_id: material?.id ?? null,
      material_text: material ? material.name : text.trim(),
      quantity,
      unit,
      note: note.trim() || null,
    });
    setBusy(false);
    if (error) setErr(errorText(error));
    else router.replace('/taleplerim');
  }

  if (loading && !data) return <Loading />;

  return (
    <Screen>
      {!!data?.materials.length && (
        <>
          <Section>Malzeme</Section>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {data.materials.map((m) => (
              <Chip
                key={m.id}
                label={m.name}
                selected={materialId === m.id}
                onPress={() => {
                  setMaterialId(materialId === m.id ? null : m.id);
                  if (m.unit) setUnit(m.unit);
                }}
              />
            ))}
          </View>
          <Muted>Listede yoksa aşağıya yazın.</Muted>
        </>
      )}
      {!materialId && <Field label="Malzeme adı" value={text} onChangeText={setText} placeholder="Örn. Tiner, zımpara 80" />}

      <Field label="Miktar" value={qty} onChangeText={setQty} keyboardType="decimal-pad" placeholder="0" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {UNITS.map((u) => (
          <Chip key={u} label={u} selected={unit === u} onPress={() => setUnit(u)} />
        ))}
      </View>

      {!!data?.projects.length && (
        <>
          <Section>Proje (isteğe bağlı)</Section>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {data.projects.map((p) => (
              <Chip key={p.id} label={p.code} selected={projectId === p.id} onPress={() => setProjectId(projectId === p.id ? null : p.id)} />
            ))}
          </View>
        </>
      )}

      <Field label="Açıklama" value={note} onChangeText={setNote} multiline placeholder="Ne için lazım, ne zaman lazım?" />
      <ErrorText>{err}</ErrorText>
      <Button title="Talebi gönder" big loading={busy} onPress={send} />
    </Screen>
  );
}
