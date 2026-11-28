import { Redirect } from 'expo-router';
import { View } from 'react-native';

import { Body, Button, Card, Loading, Muted, Title, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth';

/** Giriş durumuna ve role göre doğru ana ekrana yönlendirir. */
export default function Index() {
  const { loading, session, me, signOut, refreshMe } = useAuth();

  if (loading) return <Loading />;
  if (!session) return <Redirect href="/giris" />;

  if (!me) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: colors.bg }}>
        <Card style={{ gap: 12 }}>
          <Title>Oturum kapandı</Title>
          <Body>
            {session.user.email
              ? `${session.user.email} adresi personel listesinde yok ya da pasif.`
              : 'Hesabınıza başka bir cihazdan giriş yapılmış ya da kaydınız pasife alınmış.'}
          </Body>
          <Muted>Tekrar giriş yapın. Sorun sürerse yöneticinize başvurun.</Muted>
          <Button title="Tekrar dene" onPress={refreshMe} />
          <Button title="Tekrar giriş yap" kind="ghost" onPress={signOut} />
        </Card>
      </View>
    );
  }

  if (me.role === 1 || me.role === 4) return <Redirect href="/yonetici" />;
  if (me.role === 2) return <Redirect href="/formen" />;
  return <Redirect href="/personel" />;
}
