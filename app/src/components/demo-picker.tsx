import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useAuth } from '@/lib/auth';
import { Body, Button, Card, Muted, colors } from './ui';

/** Yalnızca tarayıcı önizlemesinde: tek tıkla istenen rolle giriş. */
export function DemoPicker() {
  const { me } = useAuth();
  const [picked, setPicked] = useState(false);
  useEffect(() => {
    if (picked && me) router.replace('/');
  }, [picked, me]);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { demoSignIn, DEMO_USERS } = require('@/lib/demo/client') as typeof import('@/lib/demo/client');
  return (
    <Card style={{ gap: 10, alignSelf: 'stretch', borderColor: colors.blue, borderWidth: 1 }}>
      <Body bold>Önizleme modu</Body>
      <Muted>Örnek verilerle çalışır, gerçek veritabanına dokunmaz. Sayfayı yenileyince veriler sıfırlanır.</Muted>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {DEMO_USERS.map((u) => (
          <Button
            key={u.id}
            title={u.label}
            kind="secondary"
            style={{ flex: 1 }}
            onPress={() => {
              setPicked(true);
              demoSignIn(u.id);
            }}
          />
        ))}
      </View>
    </Card>
  );
}
