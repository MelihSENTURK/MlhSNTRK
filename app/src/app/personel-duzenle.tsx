import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, Chip, ErrorText, Field, Loading, Muted, Screen, Section } from '@/components/ui';
import { errorText, supabase } from '@/lib/supabase';
import { ROLE_NAMES, type Personnel, type Role } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

/** Rol 1: personel ekleme / düzenleme. */
export default function PersonelDuzenle() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editing = !!id;
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    department: '',
    title: '',
    role: 3 as Role,
    supervisor_id: null as number | null,
    shift: null as number | null,
    is_active: true,
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const { data, loading } = useLoad(async () => {
    const all = await must<Personnel[]>(supabase.from('personnel').select('*').order('full_name'));
    return { all, current: all.find((p) => p.id === Number(id)) ?? null };
  }, [id]);

  useEffect(() => {
    const c = data?.current;
    if (c) {
      setForm({
        full_name: c.full_name,
        email: c.email ?? '',
        department: c.department ?? '',
        title: c.title ?? '',
        role: c.role,
        supervisor_id: c.supervisor_id,
        shift: c.shift,
        is_active: c.is_active,
      });
    }
  }, [data?.current]);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setErr('');
    if (!form.full_name.trim()) return setErr('Adı yazın');
    const email = form.email.trim().toLowerCase();
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return setErr('Mail adresi geçersiz');
    const row = {
      full_name: form.full_name.trim(),
      email: email || null,
      department: form.department.trim() || null,
      title: form.title.trim() || null,
      role: form.role,
      supervisor_id: form.role === 3 ? form.supervisor_id : null,
      shift: form.shift,
      is_active: form.is_active,
    };
    setBusy(true);
    const { error } = editing
      ? await supabase.from('personnel').update(row).eq('id', Number(id))
      : await supabase.from('personnel').insert(row);
    setBusy(false);
    if (error) setErr(errorText(error).includes('duplicate') ? 'Bu mail adresi başka bir personelde kayıtlı' : errorText(error));
    else router.back();
  }

  if (loading && !data) return <Loading />;
  const foremen = (data?.all ?? []).filter((p) => p.role === 2 && p.is_active);

  return (
    <Screen>
      <Stack.Screen options={{ title: editing ? `#${id} ${form.full_name}` : 'Yeni Personel' }} />
      <Field label="Ad Soyad" value={form.full_name} onChangeText={(v) => set('full_name', v)} />
      <Field
        label="Mail adresi (giriş için)"
        value={form.email}
        onChangeText={(v) => set('email', v)}
        autoCapitalize="none"
        keyboardType="email-address"
        placeholder="Boş bırakılırsa giriş yapamaz"
      />
      <Field label="Departman" value={form.department} onChangeText={(v) => set('department', v)} placeholder="Boya, Kalite, Mekanik..." />
      <Field
        label="Görev / ekip (hangi malzemeleri göreceğini belirler)"
        value={form.title}
        onChangeText={(v) => set('title', v)}
        placeholder="Boyacı, Rötuş..."
      />

      <Section>Yetki</Section>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([1, 2, 3] as Role[]).map((r) => (
          <Chip key={r} label={`${r} · ${ROLE_NAMES[r]}`} selected={form.role === r} onPress={() => set('role', r)} />
        ))}
      </View>

      {form.role === 3 && (
        <>
          <Section>Postabaşı (talepleri onaylayan)</Section>
          {foremen.length === 0 && <Muted>Henüz postabaşı yetkisinde kimse yok.</Muted>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Herhangi biri" selected={form.supervisor_id === null} onPress={() => set('supervisor_id', null)} />
            {foremen.map((f) => (
              <Chip key={f.id} label={f.full_name} selected={form.supervisor_id === f.id} onPress={() => set('supervisor_id', f.id)} />
            ))}
          </View>
        </>
      )}

      <Section>Vardiya</Section>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[null, 1, 2, 3].map((s) => (
          <Chip key={String(s)} label={s ? `${s}. vardiya` : 'Gündüz'} selected={form.shift === s} onPress={() => set('shift', s)} />
        ))}
      </View>

      <Section>Durum</Section>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Aktif" selected={form.is_active} onPress={() => set('is_active', true)} />
        <Chip label="Pasif" selected={!form.is_active} onPress={() => set('is_active', false)} />
      </View>

      <ErrorText>{err}</ErrorText>
      <Button title="Kaydet" big loading={busy} onPress={save} />
    </Screen>
  );
}
