import { router, type Href } from 'expo-router';
import { View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { ROLE_NAMES } from '@/lib/types';
import { Button, Muted, Section } from './ui';

/** Her rolün ana ekranının altındaki talep ve çıkış menüsü. */
export function RequestMenu({ extra }: { extra?: { title: string; href: Href }[] }) {
  const { me, signOut } = useAuth();
  return (
    <View style={{ gap: 10 }}>
      <Section>Talepler</Section>
      <Button title="Malzeme talebi oluştur" kind="secondary" onPress={() => router.push('/malzeme-talebi')} />
      <Button title="İzin talebi oluştur" kind="secondary" onPress={() => router.push('/izin-talebi')} />
      <Button title="Taleplerim" kind="ghost" onPress={() => router.push('/taleplerim')} />
      {extra?.map((x) => (
        <Button key={x.title} title={x.title} kind="ghost" onPress={() => router.push(x.href)} />
      ))}
      <View style={{ marginTop: 16, gap: 8, alignItems: 'center' }}>
        {me && (
          <Muted>
            {me.full_name} · {ROLE_NAMES[me.role]}
            {me.department ? ` · ${me.department}` : ''}
          </Muted>
        )}
        <Button
          title="Çıkış yap"
          kind="ghost"
          style={{ alignSelf: 'stretch' }}
          onPress={async () => {
            await signOut();
            router.replace('/giris');
          }}
        />
      </View>
    </View>
  );
}
