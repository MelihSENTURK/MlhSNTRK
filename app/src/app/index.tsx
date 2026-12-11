import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Body, Button, Card, Loading, Muted, Title, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

/**
 * Giriş durumuna ve role göre doğru ana ekrana yönlendirir. Oturum telefonda saklı olduğundan uygulama açılınca
 * giriş ekranı gelmez. Kayıt formu doldurulmuş ama henüz personel bağlanmamışsa kayıt/bekleme ekranına (27) gider.
 */
export default function Index() {
  const { loading, session, me, signOut, refreshMe } = useAuth();
  const [hasReg, setHasReg] = useState<boolean | null>(null);
  const uid = session?.user.id;

  useEffect(() => {
    setHasReg(null);
    if (!uid || me) return;
    supabase.rpc('my_registration').then(({ data }) => setHasReg(((data as unknown[]) ?? []).length > 0));
  }, [uid, me]);

  if (loading) return <Loading />;
  if (!session) return <Redirect href="/giris" />;

  if (!me) {
    if (hasReg === null) return <Loading />;
    if (hasReg) return <Redirect href="/kayit" />;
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
