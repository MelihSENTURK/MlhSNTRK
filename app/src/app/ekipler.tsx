import { useState } from 'react';
import { Text, View } from 'react-native';

import { Body, Button, Card, Chip, ErrorText, Field, Loading, Muted, Screen, Section, colors } from '@/components/ui';
import { confirm, notify } from '@/lib/confirm';
import { formatDate } from '@/lib/format';
import { dayKey, loadHolidays } from '@/lib/overtime';
import { BREAK_KEYS, parseBreaks, type Breaks } from '@/lib/performance';
import { baseFor, loadTeams, mondayOf, teamShift, type Team } from '@/lib/shifts';
import { errorText, supabase } from '@/lib/supabase';
import type { Personnel } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const DAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

/** Yönetici: ekiplerin vardiya döngüsü ve resmi tatiller */
export default function Ekipler() {
  const [tab, setTab] = useState<'ekip' | 'tatil' | 'mola'>('ekip');
  const { data, loading, error, reload } = useLoad(async () => {
    const [info, people, holidays, settings] = await Promise.all([
      loadTeams(),
      must<Personnel[]>(supabase.from('personnel').select('*').eq('is_active', true).order('full_name')),
      loadHolidays(),
      must<{ key: string; value: string }[]>(supabase.from('app_settings').select('key, value')),
    ]);
    return { info, people, holidays, breaks: parseBreaks(settings) };
  }, []);
  if (loading && !data) return <Loading />;

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Ekipler ve vardiya" selected={tab === 'ekip'} onPress={() => setTab('ekip')} />
        <Chip
          label={`Resmi tatiller (${data?.holidays.length ?? 0})`}
          selected={tab === 'tatil'}
          onPress={() => setTab('tatil')}
        />
        <Chip label="Molalar" selected={tab === 'mola'} onPress={() => setTab('mola')} />
      </View>
      {data && tab === 'ekip' && <Teams data={data} onChange={reload} />}
      {data && tab === 'tatil' && <Holidays list={data.holidays} onChange={reload} />}
      {data && tab === 'mola' && <BreakSettings breaks={data.breaks} onChange={reload} />}
    </Screen>
  );
}

type Data = { info: Awaited<ReturnType<typeof loadTeams>>; people: Personnel[] };

function Teams({ data, onChange }: { data: Data; onChange: () => void }) {
  const { teams, anchor } = data.info;
  const [name, setName] = useState('');
  const weeks = [0, 1, 2, 3].map((w) => {
    const d = mondayOf(new Date());
    d.setDate(d.getDate() + 7 * w);
    return d;
  });

  async function save(t: Team, v: Partial<Team>) {
    const { error } = await supabase.from('teams').update(v).eq('id', t.id);
    if (error) notify('Kaydedilemedi', errorText(error));
    onChange();
  }
  async function add() {
    if (!name.trim()) return;
    const { error } = await supabase
      .from('teams')
      .insert({ name: name.trim(), base_shift: baseFor(2, new Date(), anchor), sort_order: teams.length });
    if (error) return notify('Eklenemedi', errorText(error));
    setName('');
    onChange();
  }

  return (
    <>
      <Muted>
        Dönen ekipler her Pazartesi vardiya değiştirir: 2. vardiya → 1. vardiya → 3. vardiya → 2. vardiya. Sabit ekip
        hep aynı vardiyada kalır. Personelin ekibi Personel ekranından seçilir.
      </Muted>
      {teams.map((t) => {
        const now = teamShift(t, new Date(), anchor);
        const members = data.people.filter((p) => p.team_id === t.id);
        return (
          <Card key={t.id} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Body bold>{t.name}</Body>
              <Text style={{ fontWeight: '800', color: colors.blue }}>Bu hafta {now ? `${now}. vardiya` : '-'}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {weeks.map((w, i) => (
                <View
                  key={i}
                  style={{
                    flex: 1,
                    alignItems: 'center',
                    padding: 6,
                    borderRadius: 8,
                    backgroundColor: i ? colors.bg : '#E3ECF8',
                  }}>
                  <Muted>{i === 0 ? 'Bu hafta' : `${w.getDate()}.${w.getMonth() + 1}`}</Muted>
                  <Body bold>{teamShift(t, w, anchor) ?? '-'}</Body>
                </View>
              ))}
            </View>
            {(
              [
                [
                  'Sabit vardiya',
                  (n: number) => t.fixed_shift === n,
                  (n: number) => ({ fixed_shift: n, base_shift: null }),
                ],
                [
                  'Dönen, bu hafta',
                  (n: number) => !t.fixed_shift && now === n,
                  (n: number) => ({ fixed_shift: null, base_shift: baseFor(n, new Date(), anchor) }),
                ],
              ] as const
            ).map(([label, isOn, value]) => (
              <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 110 }}>
                  <Muted>{label}</Muted>
                </View>
                {[1, 2, 3].map((n) => (
                  <Chip key={n} label={`${n}.`} selected={isOn(n)} onPress={() => save(t, value(n))} />
                ))}
              </View>
            ))}
            <Muted>
              {members.length
                ? `${members.length} kişi: ${members.map((p) => p.full_name).join(', ')}`
                : 'Ekipte personel yok'}
            </Muted>
          </Card>
        );
      })}
      <Section>Yeni ekip</Section>
      <Field label="" value={name} onChangeText={setName} placeholder="Ekip adı (ör. D ekibi)" />
      <Button title="Ekip ekle" kind="secondary" disabled={!name.trim()} onPress={add} />
    </>
  );
}

/** "29.10.2027" veya "2027-10-29" kabul edilir */
function parseDay(s: string) {
  const t = s.trim();
  let m = t.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? t : null;
}

function Holidays({ list, onChange }: { list: { day: string; name: string }[]; onChange: () => void }) {
  const [day, setDay] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const today = dayKey(new Date());
  const upcoming = list.filter((h) => h.day >= today);
  const past = list.filter((h) => h.day < today).reverse();

  async function add() {
    setErr('');
    const d = parseDay(day);
    if (!d) return setErr('Tarihi GG.AA.YYYY şeklinde yazın');
    if (!name.trim()) return setErr('Tatilin adını yazın');
    const { error } = await supabase.from('holidays').upsert({ day: d, name: name.trim() }, { onConflict: 'day' });
    if (error) return setErr(errorText(error));
    setDay('');
    setName('');
    onChange();
  }
  async function remove(h: { day: string; name: string }) {
    if (!(await confirm('Tatil silinsin mi?', `${formatDate(`${h.day}T12:00:00`)} ${h.name}`, 'Sil'))) return;
    const { error } = await supabase.from('holidays').delete().eq('day', h.day);
    if (error) notify('Silinemedi', errorText(error));
    onChange();
  }
  const Row = (h: { day: string; name: string }) => {
    const d = new Date(`${h.day}T12:00:00`);
    return (
      <View
        key={h.day}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          paddingTop: 8,
        }}>
        <View style={{ flex: 1 }}>
          <Body bold>{h.name}</Body>
          <Muted>
            {formatDate(d.toISOString())} {DAYS[d.getDay()]}
          </Muted>
        </View>
        <Button title="Sil" kind="ghost" onPress={() => remove(h)} />
      </View>
    );
  };

  return (
    <>
      <Muted>
        Resmi tatile denk gelen mesailer raporda "Resmi tatil" olarak ayrı sayılır. Arife yarım günleri de eklenebilir.
      </Muted>
      <Card style={{ gap: 10 }}>
        <Body bold>Tatil ekle</Body>
        <Field label="Tarih" value={day} onChangeText={setDay} placeholder="GG.AA.YYYY" />
        <Field label="Adı" value={name} onChangeText={setName} placeholder="Ör. Ramazan Bayramı 1. gün" />
        <ErrorText>{err}</ErrorText>
        <Button title="Ekle" onPress={add} />
      </Card>
      <Section>Yaklaşan ({upcoming.length})</Section>
      <Card style={{ gap: 8 }}>{upcoming.length ? upcoming.map(Row) : <Muted>Kayıt yok.</Muted>}</Card>
      {past.length > 0 && (
        <>
          <Section>Geçmiş ({past.length})</Section>
          <Card style={{ gap: 8 }}>{past.map(Row)}</Card>
        </>
      )}
    </>
  );
}

const toHm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const fromHm = (s: string) => {
  const m = s.trim().match(/^(\d{1,2})(?::(\d{2}))?$/);
  return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : null;
};
const clock = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Yönetici: çay ve yemek molası (çalışma oranında vakti geçince düşülür) */
function BreakSettings({ breaks, onChange }: { breaks: Breaks; onChange: () => void }) {
  const [teaAt, setTeaAt] = useState(toHm(breaks.teaAt));
  const [teaMin, setTeaMin] = useState(String(breaks.teaMin));
  const [lunchAt, setLunchAt] = useState(toHm(breaks.lunchAt));
  const [lunchMin, setLunchMin] = useState(String(breaks.lunchMin));
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const v: Partial<Record<keyof Breaks, number | null>> = {
    teaAt: fromHm(teaAt),
    teaMin: /^\d+$/.test(teaMin.trim()) ? Number(teaMin) : null,
    lunchAt: fromHm(lunchAt),
    lunchMin: /^\d+$/.test(lunchMin.trim()) ? Number(lunchMin) : null,
  };
  const ok = Object.values(v).every((x) => x !== null && x !== undefined && x <= 480);

  async function save() {
    setErr('');
    if (!ok) return setErr('Başlangıcı S:DD (ör. 2:00), süreyi dakika olarak yazın');
    setSaving(true);
    const rows = (Object.keys(BREAK_KEYS) as (keyof Breaks)[]).map((k) => ({ key: BREAK_KEYS[k], value: String(v[k]) }));
    const { error } = await supabase.from('app_settings').upsert(rows, { onConflict: 'key' });
    setSaving(false);
    if (error) return notify('Kaydedilemedi', errorText(error));
    notify('Kaydedildi', 'Mola saatleri güncellendi.');
    onChange();
  }

  return (
    <>
      <Muted>
        8 saatlik vardiyadan çay ve yemek molası düşülünce net çalışma süresi çıkar. Personelin çalışma oranı bu net
        süreye göre hesaplanır; mola vakti geçince düşülür. Başlangıç, vardiya başından itibaren süredir.
      </Muted>
      <Card style={{ gap: 8 }}>
        <Body bold>Çay molası</Body>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Field label="Vardiya başından sonra" value={teaAt} onChangeText={setTeaAt} /></View>
          <View style={{ flex: 1 }}><Field label="Süre (dk)" value={teaMin} onChangeText={setTeaMin} keyboardType="number-pad" /></View>
        </View>
        <Body bold>Yemek molası</Body>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Field label="Vardiya başından sonra" value={lunchAt} onChangeText={setLunchAt} /></View>
          <View style={{ flex: 1 }}><Field
            label="Süre (dk)"
            value={lunchMin}
            onChangeText={setLunchMin}
            keyboardType="number-pad" /></View>
        </View>
        {ok && (
          <Muted>
            Net vardiya: {toHm(480 - (v.teaMin ?? 0) - (v.lunchMin ?? 0))} saat{'\n'}
            {[1, 2, 3]
              .map((n) => {
                const st = (n === 1 ? 0 : n === 2 ? 8 : 16) * 60;
                return `${n}. vardiya: çay ${clock(st + v.teaAt!)}, yemek ${clock(st + v.lunchAt!)}`;
              })
              .join('\n')}
          </Muted>
        )}
        {!!err && <ErrorText>{err}</ErrorText>}
        <Button title="Kaydet" loading={saving} onPress={save} />
      </Card>
    </>
  );
}
