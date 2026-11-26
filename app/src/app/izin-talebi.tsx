import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Body, Button, Card, Chip, ErrorText, Field, Muted, Screen, Section } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatDate, formatDateTime } from '@/lib/format';
import { errorText, supabase } from '@/lib/supabase';

const TYPES = ['Yıllık izin', 'Mazeret izni', 'Rapor', 'Saatlik izin'];
const DAY_NAMES = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

/** Personel izin talebi oluşturur; önce postabaşına, sonra yöneticiye gider. */
export default function IzinTalebi() {
  const { me } = useAuth();
  const [type, setType] = useState(TYPES[0]);
  const [dayOffset, setDayOffset] = useState(0);
  const [days, setDays] = useState(1);
  const [hour, setHour] = useState(8);
  const [hours, setHours] = useState(2);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const hourly = type === 'Saatlik izin';

  const dayChoices = useMemo(
    () =>
      Array.from({ length: 21 }, (_, i) => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() + i);
        return d;
      }),
    [],
  );

  const { start, end } = useMemo(() => {
    const s = new Date(dayChoices[dayOffset]);
    const e = new Date(s);
    if (hourly) {
      s.setHours(hour);
      e.setHours(hour + hours);
    } else {
      e.setDate(e.getDate() + days);
      e.setMinutes(-1); // son günün 23:59'u
    }
    return { start: s, end: e };
  }, [dayChoices, dayOffset, days, hour, hours, hourly]);

  async function send() {
    setErr('');
    if (!me) return setErr('Oturum bilgisi yükleniyor, tekrar deneyin');
    setBusy(true);
    const { error } = await supabase.from('leave_requests').insert({
      requester_id: me?.id,
      leave_type: type,
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      note: note.trim() || null,
    });
    setBusy(false);
    if (error) setErr(errorText(error));
    else router.replace('/taleplerim');
  }

  return (
    <Screen>
      <Section>İzin türü</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {TYPES.map((t) => (
          <Chip key={t} label={t} selected={type === t} onPress={() => setType(t)} />
        ))}
      </View>

      <Section>{hourly ? 'Gün' : 'Başlangıç günü'}</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {dayChoices.map((d, i) => (
          <Chip
            key={i}
            label={i === 0 ? 'Bugün' : i === 1 ? 'Yarın' : `${DAY_NAMES[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}`}
            selected={dayOffset === i}
            onPress={() => setDayOffset(i)}
          />
        ))}
      </View>

      {hourly ? (
        <>
          <Section>Başlangıç saati</Section>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {Array.from({ length: 16 }, (_, i) => i + 7).map((h) => (
              <Chip key={h} label={`${h}:00`} selected={hour === h} onPress={() => setHour(h)} />
            ))}
          </View>
          <Stepper label="Süre (saat)" value={hours} min={1} max={8} onChange={setHours} />
        </>
      ) : (
        <Stepper label="Gün sayısı" value={days} min={1} max={30} onChange={setDays} />
      )}

      <Card>
        <Muted>Özet</Muted>
        <Body bold>{type}</Body>
        <Body>
          {hourly
            ? `${formatDateTime(start.toISOString())} - ${String(end.getHours()).padStart(2, '0')}:00`
            : `${formatDate(start.toISOString())} - ${formatDate(end.toISOString())} (${days} gün)`}
        </Body>
      </Card>

      <Field label="Açıklama" value={note} onChangeText={setNote} multiline placeholder="İsteğe bağlı" />
      <ErrorText>{err}</ErrorText>
      <Button title="Talebi gönder" big loading={busy} onPress={send} />
    </Screen>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Body bold>{label}</Body>
      <View style={{ flex: 1 }} />
      <Button title="−" kind="ghost" disabled={value <= min} onPress={() => onChange(value - 1)} />
      <Body bold>{value}</Body>
      <Button title="+" kind="ghost" disabled={value >= max} onPress={() => onChange(value + 1)} />
    </View>
  );
}
