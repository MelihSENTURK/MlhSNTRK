import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';

import { DemoPicker } from '@/components/demo-picker';
import { Body, Button, Card, ErrorText, Field, Muted, Title, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errorText, IS_DEMO, supabase } from '@/lib/supabase';

type Match = { full_name: string; department: string | null; needs_code: boolean };

/**
 * Mail eşleştirmeli giriş: mail listede varsa ad soyad ve departman görünür, "Giriş yap" aktif olur.
 * Yönetici hesabı için ek olarak şifre istenir (Supabase > Authentication > Users'ta tanımlanır).
 * Bir kez girilince oturum telefonda saklanır; bu ekran bir daha gelmez (çıkış yapılmadıkça).
 * Mail listede yoksa "Kayıt ol" ile kayıt formuna (27) gidilir.
 */
export default function Giris() {
  const { refreshMe } = useAuth();
  const [email, setEmail] = useState('');
  const [match, setMatch] = useState<Match | null>(null);
  const [checking, setChecking] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const cleanEmail = email.trim().toLowerCase();
  const looksValid = /^\S+@\S+\.\S+$/.test(cleanEmail);

  // Mail yazıldıkça listede var mı diye bak (yazmayı bitirmesi için kısa bekleme)
  useEffect(() => {
    setMatch(null);
    setPassword('');
    setError('');
    if (!looksValid) return;
    let cancelled = false;
    setChecking(true);
    const t = setTimeout(async () => {
      const { data, error: e } = await supabase.rpc('check_email', { p_email: cleanEmail });
      if (cancelled) return;
      setChecking(false);
      if (e) setError(errorText(e));
      else setMatch(((data as Match[]) ?? [])[0] ?? null);
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [cleanEmail, looksValid]);

  async function login() {
    setError('');
    setBusy(true);
    try {
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) {
        const { error: e } = await supabase.auth.signInAnonymously();
        if (e) throw e;
      }
      const { error: e } = await supabase.rpc('claim_personnel', { p_email: cleanEmail });
      if (e) throw e;
      await refreshMe();
      router.replace('/');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function adminLogin() {
    setError('');
    setBusy(true);
    const { error: e } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
    if (!e) await refreshMe();
    setBusy(false);
    if (e) setError(e.message.includes('Invalid login') ? 'Şifre hatalı' : errorText(e));
    else router.replace('/');
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.wrap}>
      <View style={styles.inner}>
        <Image source={require('@/assets/images/icon.png')} style={styles.logo} />
        <Title>{IS_DEMO ? '1 ' : ''}Saha Takip</Title>
        <Muted>Boyahane iş, malzeme ve izin takibi</Muted>
        {IS_DEMO && <DemoPicker />}
        <Card style={{ gap: 14, alignSelf: 'stretch', marginTop: 16 }}>
          <Field
            label="Mail adresiniz"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            keyboardType="email-address"
            placeholder="ornek@firma.com"
          />

          {checking && <ActivityIndicator color={colors.primary} />}

          {!checking && looksValid && !match && !error && (
            <>
              <Muted>Bu mail adresi personel listesinde yok. İlk girişse kayıt formunu doldurun, yönetici onaylayınca uygulama açılır.</Muted>
              <Button
                title="Kayıt ol"
                kind="secondary"
                big
                onPress={() => router.push({ pathname: '/kayit', params: { email: cleanEmail } })}
              />
            </>
          )}

          {match && (
            <View style={styles.match}>
              <Body bold>{match.full_name}</Body>
              <Muted>{match.department ?? 'Departman girilmemiş'}</Muted>
            </View>
          )}

          <ErrorText>{error}</ErrorText>

          {match && !match.needs_code && <Button title="Giriş yap" big loading={busy} onPress={login} />}

          {match?.needs_code && (
            <>
              <Field
                label="Yönetici şifresi"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
              />
              <Button title="Giriş yap" big loading={busy} disabled={!password} onPress={adminLogin} />
            </>
          )}

          {!match && <Button title="Giriş yap" big disabled onPress={() => {}} />}
        </Card>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg },
  inner: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 6 },
  logo: { width: 72, height: 72, borderRadius: 16, marginBottom: 8 },
  match: {
    backgroundColor: '#EAF6EF',
    borderColor: colors.green,
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 2,
  },
});
