import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Badge, Body, Button, Card, ErrorText, Field, Loading, Muted, Screen, colors } from '@/components/ui';
import { fmtDays, loadBalances, remaining } from '@/lib/leave';
import { supabase } from '@/lib/supabase';
import { ROLE_NAMES, type Personnel } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

/** Rol 1: personel listesi. */
export default function Personeller() {
  const [q, setQ] = useState('');
  const { data: loaded, loading, error, reload } = useLoad(async () => {
    const people = await must<Personnel[]>(
      supabase.from('personnel').select('*').order('is_active', { ascending: false }).order('full_name'),
    );
    return { people, balances: await loadBalances(people.filter((p) => p.is_active).map((p) => p.id)) };
  });
  const data = loaded?.people;
  if (loading && !data) return <Loading />;

  const term = q.trim().toLocaleLowerCase('tr');
  const list = (data ?? []).filter(
    (p) =>
      !term ||
      p.full_name.toLocaleLowerCase('tr').includes(term) ||
      (p.department ?? '').toLocaleLowerCase('tr').includes(term) ||
      (p.email ?? '').toLowerCase().includes(term),
  );
  const noMail = (data ?? []).filter((p) => p.is_active && !p.email).length;

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <Button title="+ Personel ekle" kind="secondary" onPress={() => router.push('/personel-duzenle')} />
      {noMail > 0 && <Muted>{noMail} aktif personelin mail adresi yok, bu kişiler giriş yapamaz.</Muted>}
      <Field label="Ara" value={q} onChangeText={setQ} placeholder="Ad, departman ya da mail" />
      {list.map((p) => (
        <Pressable key={p.id} onPress={() => router.push({ pathname: '/personel-duzenle', params: { id: String(p.id) } })}>
          <Card style={{ opacity: p.is_active ? 1 : 0.5 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Body bold>
                #{p.id} {p.full_name}
              </Body>
              <Badge label={ROLE_NAMES[p.role]} color={p.role === 1 ? colors.red : p.role === 4 ? colors.amber : p.role === 2 ? colors.blue : colors.muted} />
            </View>
            <Muted>
              {p.department ?? 'Departman yok'} · {p.shift ? `${p.shift}. vardiya` : 'Gündüz'} · {p.email ?? 'mail yok'}
              {p.is_active ? '' : ' · pasif'}
            </Muted>
            {loaded?.balances.get(p.id) && <LeaveLine b={loaded.balances.get(p.id)!} />}
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

function LeaveLine({ b }: { b: Parameters<typeof remaining>[0] }) {
  const left = remaining(b);
  return (
    <Muted>
      Yıllık izin: kalan {fmtDays(left)} / {fmtDays(b.entitled)}
      {b.pending ? ` · ${fmtDays(b.pending)} onay bekliyor` : ''}
    </Muted>
  );
}
