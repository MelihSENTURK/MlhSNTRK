import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';

import { Badge, Body, Button, Card, Chip, ErrorText, Field, Loading, Muted, Screen, Section, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { errorText, supabase } from '@/lib/supabase';
import type { Registration } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

const DEPARTMENTS = ['Boya', 'Kumlama', 'Kalite', 'Mekanik', 'Planlama'];
const YEAR = new Date().getFullYear();

/**
 * Ekran 27: ilk giriş kayıt formu. Mail listede yoksa giriş ekranında mailine gelen kodu girip buraya gelir;
 * mail adresi doğrulanmış oturumdan alınır, değiştirilemez.
 * Gönderince yöneticiye bildirim gider; bu ekran onayı bekler ve onaylanınca kendiliğinden ana ekrana geçer.
 * Telefon oturumu saklandığı için kişi uygulamayı kapatıp açsa da bu ekrana döner, tekrar form doldurmaz.
 */
export default function Kayit() {
  const { session, me, refreshMe } = useAuth();
  const verifiedEmail = (session?.user.email ?? '').toLowerCase();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    full_name: '',
    email: verifiedEmail,
    phone: '',
    birth_year: '',
    department: '',
    note: '',
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const { data: reg, loading, reload } = useLoad(
    async () => {
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) return null;
      await refreshMe();
      const { data, error } = await supabase.rpc('my_registration');
      if (error) throw error;
      return ((data as Registration[]) ?? [])[0] ?? null;
    },
    [session?.user.id],
    15000,
  );

  // Yönetici onayladı: personel bağlandı, ana ekrana geç
  useEffect(() => {
    if (me) router.replace('/');
  }, [me]);

  const set = <K extends keyof typeof form>(k: K, v: string) => setForm((f) => ({ ...f, [k]: v }));

  function startEdit(r: Registration) {
    setForm({
      full_name: r.full_name,
      email: r.email,
      phone: r.phone ?? '',
      birth_year: r.birth_year ? String(r.birth_year) : '',
      department: r.department ?? '',
      note: r.note ?? '',
    });
    setEditing(true);
  }

  // Oturum sonradan gelirse doğrulanmış maili forma yaz
  useEffect(() => {
    if (verifiedEmail) setForm((f) => ({ ...f, email: verifiedEmail }));
  }, [verifiedEmail]);

  async function submit() {
    setErr('');
    const email = verifiedEmail;
    const year = form.birth_year.trim() ? Number(form.birth_year) : null;
    if (!form.full_name.trim()) return setErr('Ad soyad yazın');
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr('Mail adresi geçersiz');
    if (form.phone.replace(/\D/g, '').length < 10) return setErr('Telefon numarasını yazın (ör. 0555 123 45 67)');
    if (year !== null && !(year >= 1940 && year <= YEAR - 15)) return setErr('Doğum yılını 4 haneli yazın (ör. 1990)');
    if (!form.department.trim()) return setErr('Bölümünüzü seçin ya da yazın');
    setBusy(true);
    try {
      const { error } = await supabase.rpc('submit_registration', {
        p_email: email,
        p_full_name: form.full_name.trim(),
        p_phone: form.phone.trim(),
        p_birth_year: year,
        p_department: form.department.trim(),
        p_note: form.note.trim() || null,
      });
      if (error) throw error;
      setEditing(false);
      await reload();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (loading && reg === null && session && !editing) return <Loading />;

  if (!verifiedEmail) {
    return (
      <Screen>
        <Card style={{ gap: 10 }}>
          <Body bold>Önce mail adresinizi doğrulayın</Body>
          <Muted>Giriş ekranında mailinizi yazıp size gelen kodu girin, sonra kayıt formu açılır.</Muted>
        </Card>
        <Button title="Giriş ekranına git" onPress={() => router.replace('/giris')} />
      </Screen>
    );
  }

  // Bekliyor / reddedildi durumu
  if (reg && !editing && reg.status !== 'onaylandi') {
    const waiting = reg.status === 'bekliyor';
    return (
      <Screen refreshing={loading} onRefresh={reload}>
        <Card style={{ gap: 10 }}>
          <Badge label={waiting ? 'Onay bekliyor' : 'Reddedildi'} color={waiting ? colors.amber : colors.red} />
          <Body bold>{waiting ? 'Kaydınız yöneticiye gönderildi' : 'Kaydınız onaylanmadı'}</Body>
          {waiting ? (
            <Muted>
              Yönetici onayladığında bu ekran kendiliğinden açılır. Uygulamayı kapatabilirsiniz; tekrar açtığınızda
              giriş yapmanız gerekmez.
            </Muted>
          ) : (
            <Muted>{reg.reject_reason ? `Gerekçe: ${reg.reject_reason}` : 'Bilgileri kontrol edip yeniden gönderebilirsiniz.'}</Muted>
          )}
        </Card>
        <Card style={{ gap: 4 }}>
          <Body bold>{reg.full_name}</Body>
          <Muted>{reg.email}</Muted>
          <Muted>
            {[reg.phone, reg.department, reg.birth_year ? `${reg.birth_year} (${YEAR - reg.birth_year} yaş)` : null]
              .filter(Boolean)
              .join(' · ')}
          </Muted>
          <Muted>Gönderildi: {formatDateTime(reg.created_at)}</Muted>
        </Card>
        <Button title={waiting ? 'Bilgileri düzelt' : 'Yeniden gönder'} kind="secondary" onPress={() => startEdit(reg)} />
        {waiting && <Button title="Durumu yenile" kind="ghost" onPress={reload} />}
        <Button title="Giriş ekranına dön" kind="ghost" onPress={() => router.replace('/giris')} />
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Screen>
        <Muted>
          Bilgilerinizi bir kez doldurun. Yönetici onaylayınca uygulama her açılışta doğrudan açılır, giriş yapmanız
          gerekmez.
        </Muted>
        <Field label="Ad Soyad" value={form.full_name} onChangeText={(v) => set('full_name', v)} autoComplete="name" />
        <Field label="Mail adresi (doğrulandı)" value={verifiedEmail} editable={false} style={{ color: colors.muted }} />
        <Field
          label="Telefon"
          value={form.phone}
          onChangeText={(v) => set('phone', v)}
          keyboardType="phone-pad"
          autoComplete="tel"
          placeholder="0555 123 45 67"
        />
        <Field
          label="Doğum yılı (yaşınız buradan hesaplanır)"
          value={form.birth_year}
          onChangeText={(v) => set('birth_year', v.replace(/\D/g, '').slice(0, 4))}
          keyboardType="number-pad"
          placeholder="1990"
        />
        <Section>Bölüm</Section>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {DEPARTMENTS.map((d) => (
            <Chip key={d} label={d} selected={form.department === d} onPress={() => set('department', d)} />
          ))}
        </View>
        <Field
          label="Başka bir bölümse yazın"
          value={DEPARTMENTS.includes(form.department) ? '' : form.department}
          onChangeText={(v) => set('department', v)}
        />
        <Field
          label="Not (isteğe bağlı: görev, postabaşınız, vardiya ...)"
          value={form.note}
          onChangeText={(v) => set('note', v)}
          multiline
        />
        <ErrorText>{err}</ErrorText>
        <Button title={editing ? 'Güncelle ve gönder' : 'Kaydı gönder'} big loading={busy} onPress={submit} />
        {editing ? (
          <Button title="Vazgeç" kind="ghost" onPress={() => setEditing(false)} />
        ) : (
          <Button title="Giriş ekranına dön" kind="ghost" onPress={() => router.replace('/giris')} />
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}
