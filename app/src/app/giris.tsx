import { router } from 'expo-router';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { Body, Button, Card, ErrorText, Field, Muted, Title, colors } from '@/components/ui';
import { errorText, supabase } from '@/lib/supabase';

/** Şifresiz giriş: mail adresine 6 haneli kod gönderilir. */
export default function Giris() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const cleanEmail = email.trim().toLowerCase();

  async function sendCode() {
    setError('');
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setError('Geçerli bir mail adresi yazın');
      return;
    }
    setBusy(true);
    const { error: e } = await supabase.auth.signInWithOtp({
      email: cleanEmail,
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (e) setError(errorText(e));
    else setSent(true);
  }

  async function verify() {
    setError('');
    setBusy(true);
    const { error: e } = await supabase.auth.verifyOtp({ email: cleanEmail, token: code.trim(), type: 'email' });
    setBusy(false);
    if (e) setError(errorText(e));
    else router.replace('/');
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.wrap}>
      <View style={styles.inner}>
        <Image source={require('@/assets/images/icon.png')} style={styles.logo} />
        <Title>Saha Takip</Title>
        <Muted>Boyahane iş, malzeme ve izin takibi</Muted>
        <Card style={{ gap: 14, alignSelf: 'stretch', marginTop: 16 }}>
          {!sent ? (
            <>
              <Field
                label="Mail adresiniz"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                placeholder="ornek@firma.com"
              />
              <ErrorText>{error}</ErrorText>
              <Button title="Giriş kodu gönder" onPress={sendCode} loading={busy} big />
            </>
          ) : (
            <>
              <Body>{cleanEmail} adresine gelen 6 haneli kodu yazın.</Body>
              <Field
                label="Giriş kodu"
                value={code}
                onChangeText={setCode}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="123456"
              />
              <ErrorText>{error}</ErrorText>
              <Button title="Giriş yap" onPress={verify} loading={busy} disabled={code.trim().length < 6} big />
              <Button title="Mail adresini değiştir" kind="ghost" onPress={() => { setSent(false); setCode(''); }} />
            </>
          )}
        </Card>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg },
  inner: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 6 },
  logo: { width: 72, height: 72, borderRadius: 16, marginBottom: 8 },
});
