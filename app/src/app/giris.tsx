import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { DemoPicker } from '@/components/demo-picker';
import { Body, Button, Card, ErrorText, Field, Muted, Title, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errorText, IS_DEMO, supabase } from '@/lib/supabase';

type Match = { full_name: string; department: string | null; needs_code: boolean };

const RESEND_SEC = 60;

/**
 * Ekran 1: mail + tek kullanımlık kod ile giriş.
 * Mail yazılınca listede var mı bakılır (ad soyad ve departman görünür). "Kod gönder" ile Supabase o adrese kod yollar;
 * kod girilince oturum açılır ve personele bağlanır. Mail listede yoksa kod doğrulandıktan sonra kayıt formuna (27)
 * gidilir. Oturum telefonda saklanır; bu ekran bir daha gelmez (çıkış yapılmadıkça).
 * Yönetici isterse şifresiyle de girebilir (Supabase > Authentication > Users'ta tanımlı).
 */
export default function Giris() {
  const { refreshMe } = useAuth();
  const [email, setEmail] = useState('');
  const [match, setMatch] = useState<Match | null>(null);
  const [checking, setChecking] = useState(false);
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const cleanEmail = email.trim().toLowerCase();
  const looksValid = /^\S+@\S+\.\S+$/.test(cleanEmail);
  const codeStep = codeSentTo === cleanEmail;

  // Mail yazıldıkça listede var mı diye bak (yazmayı bitirmesi için kısa bekleme)
  useEffect(() => {
    setMatch(null);
    setPassword('');
    setUsePassword(false);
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

  // Tekrar kod gönderme için geri sayım
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function sendCode() {
    setError('');
    setBusy(true);
    const { error: e } = await supabase.auth.signInWithOtp({ email: cleanEmail, options: { shouldCreateUser: true } });
    setBusy(false);
    if (e) return setError(otpError(e));
    setCodeSentTo(cleanEmail);
    setCode('');
    setWait(RESEND_SEC);
  }

  async function verify() {
    setError('');
    setBusy(true);
    try {
      const { error: e } = await supabase.auth.verifyOtp({ email: cleanEmail, token: code.trim(), type: 'email' });
      if (e) throw e;
      if (match) {
        const { error: ce } = await supabase.rpc('claim_personnel', { p_email: cleanEmail });
        if (ce) throw ce;
        await refreshMe();
        router.replace('/');
      } else {
        router.replace('/kayit');
      }
    } catch (e) {
      setError(otpError(e));
    } finally {
      setBusy(false);
    }
  }

  async function passwordLogin() {
    setError('');
    setBusy(true);
    const { error: e } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
    if (!e) {
      await supabase.rpc('claim_personnel', { p_email: cleanEmail });
      await refreshMe();
    }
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
            editable={!codeStep}
          />

          {checking && <ActivityIndicator color={colors.primary} />}

          {!checking && looksValid && !match && !error && !codeStep && (
            <Muted>
              Bu mail adresi personel listesinde yok. İlk girişse mailinizi doğrulayıp kayıt formunu doldurun; yönetici
              onaylayınca uygulama açılır.
            </Muted>
          )}

          {match && (
            <View style={styles.match}>
              <Body bold>{match.full_name}</Body>
              <Muted>{match.department ?? 'Departman girilmemiş'}</Muted>
            </View>
          )}

          {codeStep && !usePassword && (
            <>
              {IS_DEMO && <Muted>Önizleme: mail gitmez, 6 haneli herhangi bir kod yazın.</Muted>}
              <Muted>{cleanEmail} adresine bir kod gönderdik. Mailinizdeki kodu yazın (gelmediyse gereksiz/spam klasörüne bakın).</Muted>
              <Field
                label="Mailinize gelen kod"
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 8))}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                placeholder="123456"
                style={{ fontSize: 22, letterSpacing: 6, textAlign: 'center' }}
              />
            </>
          )}

          {usePassword && (
            <Field label="Yönetici şifresi" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
          )}

          <ErrorText>{error}</ErrorText>

          {usePassword ? (
            <Button title="Şifreyle giriş yap" big loading={busy} disabled={!password} onPress={passwordLogin} />
          ) : codeStep ? (
            <>
              <Button
                title={match ? 'Giriş yap' : 'Doğrula ve kayıt formuna geç'}
                big
                loading={busy}
                disabled={code.length < 6}
                onPress={verify}
              />
              <View style={styles.links}>
                <Link text="Maili değiştir" onPress={() => setCodeSentTo(null)} />
                <Link
                  text={wait > 0 ? `Tekrar gönder (${wait} sn)` : 'Kodu tekrar gönder'}
                  disabled={wait > 0 || busy}
                  onPress={sendCode}
                />
              </View>
            </>
          ) : (
            <Button
              title={match || !looksValid || checking ? 'Kod gönder' : 'Kayıt için kod gönder'}
              big
              loading={busy}
              disabled={!looksValid || checking || !!error}
              onPress={sendCode}
            />
          )}

          {match?.needs_code && (
            <Link
              text={usePassword ? 'Kodla giriş yap' : 'Yönetici: şifreyle gir'}
              onPress={() => setUsePassword((v) => !v)}
            />
          )}
        </Card>
      </View>
    </KeyboardAvoidingView>
  );
}

function Link({ text, onPress, disabled }: { text: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8}>
      <Text style={[styles.link, disabled && { color: colors.muted }]}>{text}</Text>
    </Pressable>
  );
}

function otpError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (/expired|invalid/i.test(msg) && /token|otp|code/i.test(msg)) return 'Kod hatalı ya da süresi dolmuş';
  if (/rate limit|security purposes|seconds/i.test(msg)) return 'Çok sık kod istendi. Biraz bekleyip tekrar deneyin';
  if (/signups not allowed/i.test(msg)) return 'Bu mail ile giriş kapalı. Yöneticinize başvurun';
  return errorText(e);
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
  links: { flexDirection: 'row', justifyContent: 'space-between' },
  link: { color: colors.blue, fontWeight: '600', fontSize: 15, textAlign: 'center' },
});
