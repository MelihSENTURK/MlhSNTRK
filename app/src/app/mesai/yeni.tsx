import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Body, Button, Card, Chip, ErrorText, Field, Loading, Muted, Screen, Section, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { loadHolidays, overtimeKind, planWhen } from '@/lib/overtime';
import { loadTeams, personShift, shiftName } from '@/lib/shifts';
import { errorText, supabase } from '@/lib/supabase';
import type { Personnel, Project } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const WORK_TYPES = ['Hazırlık', 'Boya', 'Rötuş'];
const DAY_NAMES = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

/**
 * Postabaşı mesai planlar: gün, saat, gerekçe, isteğe bağlı proje ve personel.
 * Plan önce personelin kabul / retine, sonra ustabaşı ve yönetici onayına gider.
 */
export default function YeniMesai() {
  const { me } = useAuth();
  const days = useMemo(
    () =>
      Array.from({ length: 21 }, (_, i) => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() + i);
        return d;
      }),
    [],
  );
  const [day, setDay] = useState(0);
  const [hour, setHour] = useState(16);
  const [hours, setHours] = useState(4);
  const [reason, setReason] = useState('');
  const [project, setProject] = useState<number | null>(null);
  const [product, setProduct] = useState<number | null>(null);
  const [workType, setWorkType] = useState<string | null>(null);
  const [people, setPeople] = useState<number[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const { data, loading } = useLoad(async () => {
    const [all, projects, steps, info, hol] = await Promise.all([
      must<Personnel[]>(supabase.from('personnel').select('*').eq('is_active', true).order('full_name')),
      must<Project[]>(supabase.from('projects').select('*').eq('status', 'acik').order('code')),
      must<{ project_id: number; product_id: number; status: string; products: { name: string } | null }[]>(
        supabase.from('project_steps').select('project_id, product_id, status, products(name)'),
      ),
      loadTeams(),
      loadHolidays(),
    ]);
    // Devam eden (aktif adımı olan) projeler önce
    const active = new Set(steps.filter((x) => x.status === 'aktif').map((x) => x.project_id));
    projects.sort((a, b) => Number(active.has(b.id)) - Number(active.has(a.id)));
    return { all, projects, steps, active, info, hol: new Set(hol.map((h) => h.day)) };
  }, []);

  const start = new Date(days[day]);
  start.setHours(hour);
  const end = new Date(start);
  end.setHours(hour + hours);

  if (loading || !data || !me) return <Loading />;
  // Planlayan kendisini de mesaiye yazabilir (postabaşı / ustabaşı da mesai yapar)
  const workers = data.all.filter((p) => p.role === 3 || p.id === me.id);
  // Postabaşı önce kendi ekibini görür; yönetici / ustabaşı herkesi
  const mine = me.role === 2 ? workers.filter((p) => p.supervisor_id === me.id || p.id === me.id) : workers;
  const list = showAll ? workers : mine;
  const shiftOf = (p: Personnel) => personShift(p, start, data.info);

  /**
   * Hazır şablon: seçili günde (Pazar şablonu en yakın Pazar) saatleri ayarlar ve mesaiye kalacak vardiyayı seçer.
   * 16-20: o günün 2. vardiyası (ve gündüz ekibi); 00-04: önceki akşamın 3. vardiyası; Pazar 08-16: o haftanın 1. vardiyası.
   */
  function preset(h: number, len: number, shift: number, sunday?: boolean) {
    const i = sunday ? days.findIndex((d) => d.getDay() === 0) : day;
    setDay(i);
    setHour(h);
    setHours(len);
    const d = new Date(days[i]);
    d.setHours(h);
    if (h === 0) d.setHours(-1); // 00-04: önceki günün 16-24 vardiyası devam eder
    setPeople(mine.filter((p) => personShift(p, d, data!.info) === shift).map((p) => p.id));
  }
  const products = [
    ...new Map(
      data.steps.filter((x) => x.project_id === project).map((x) => [x.product_id, x.products?.name ?? '']),
    ).entries(),
  ];

  async function send() {
    setErr('');
    setBusy(true);
    const { data: id, error } = await supabase.rpc('create_overtime', {
      p_start: start.toISOString(),
      p_end: end.toISOString(),
      p_reason: reason,
      p_project: project,
      p_people: people,
      p_product: product,
      p_work_type: workType,
    });
    setBusy(false);
    if (error) return setErr(errorText(error));
    router.replace({ pathname: '/mesai/[id]', params: { id: String(id) } });
  }

  const toggle = (id: number) => setPeople((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));

  return (
    <Screen>
      <Section>Hazır şablon</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="16:00-20:00 (2. vardiya)" onPress={() => preset(16, 4, 2)} />
        <Chip label="00:00-04:00 (3. vardiya)" onPress={() => preset(0, 4, 3)} />
        <Chip label="Pazar 08:00-16:00 (1. vardiya)" onPress={() => preset(8, 8, 1, true)} />
      </View>

      <Section>Gün</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {days.map((d, i) => (
          <Chip
            key={i}
            label={
              i === 0 ? 'Bugün' : i === 1 ? 'Yarın' : `${DAY_NAMES[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}`
            }
            selected={day === i}
            onPress={() => setDay(i)}
          />
        ))}
      </View>

      <Section>Başlangıç saati</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {Array.from({ length: 24 }, (_, h) => (
          <Chip key={h} label={`${String(h).padStart(2, '0')}:00`} selected={hour === h} onPress={() => setHour(h)} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Body bold>Süre (saat)</Body>
        <View style={{ flex: 1 }} />
        <Button title="−" kind="ghost" disabled={hours <= 1} onPress={() => setHours(hours - 1)} />
        <Body bold>{hours}</Body>
        <Button title="+" kind="ghost" disabled={hours >= 12} onPress={() => setHours(hours + 1)} />
      </View>

      <Field
        label="Gerekçe (isteğe bağlı)"
        value={reason}
        onChangeText={setReason}
        placeholder="Örn. DS26-1110 teslim öncesi sonkat"
        multiline
        numberOfLines={4}
        style={{ minHeight: 100, textAlignVertical: 'top' }}
      />

      <Section>Proje (isteğe bağlı · ● devam eden)</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Proje yok" selected={project === null} onPress={() => (setProject(null), setProduct(null))} />
        {data.projects.map((p) => (
          <Chip
            key={p.id}
            label={`${data.active.has(p.id) ? '● ' : ''}${p.code}`}
            selected={project === p.id}
            onPress={() => (setProject(p.id), setProduct(null))}
          />
        ))}
      </View>

      {project !== null && products.length > 0 && (
        <>
          <Section>Ürün</Section>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Tümü" selected={product === null} onPress={() => setProduct(null)} />
            {products.map(([id, name]) => (
              <Chip key={id} label={name} selected={product === id} onPress={() => setProduct(id)} />
            ))}
          </View>
        </>
      )}

      <Section>İş türü (isteğe bağlı)</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {WORK_TYPES.map((t) => (
          <Chip key={t} label={t} selected={workType === t} onPress={() => setWorkType(workType === t ? null : t)} />
        ))}
      </View>

      <Section>Personel ({people.length} seçili)</Section>
      <Card style={{ gap: 0, paddingVertical: 4 }}>
        {list.map((p) => {
          const on = people.includes(p.id);
          return (
            <Pressable
              key={p.id}
              onPress={() => toggle(p.id)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 6,
                  borderWidth: 2,
                  borderColor: on ? colors.blue : colors.border,
                  backgroundColor: on ? colors.blue : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                {on && <Text style={{ color: '#fff', fontWeight: '800' }}>✓</Text>}
              </View>
              <View style={{ flex: 1 }}>
                <Body>{p.full_name}</Body>
                <Muted>
                  {[p.department, p.title].filter(Boolean).join(' · ') || '-'} · o gün {shiftName(shiftOf(p))}
                </Muted>
              </View>
            </Pressable>
          );
        })}
      </Card>
      {me.role === 2 && (
        <Button
          title={showAll ? 'Sadece kendi ekibim' : 'Diğer personeli de göster'}
          kind="ghost"
          onPress={() => setShowAll(!showAll)}
        />
      )}

      <Card style={{ gap: 4 }}>
        <Muted>Özet</Muted>
        <Body bold>{planWhen({ start_at: start.toISOString(), end_at: end.toISOString() })}</Body>
        <Muted>
          {overtimeKind(start.toISOString(), data.hol)} mesaisi · {hours} saat · {people.length} kişi
        </Muted>
        {(project !== null || workType) && (
          <Muted>
            {[data.projects.find((p) => p.id === project)?.code, products.find(([id]) => id === product)?.[1], workType]
              .filter(Boolean)
              .join(' · ')}
          </Muted>
        )}
        <Muted>Önce seçilen personelin kabulüne, sonra ustabaşı ve yönetici onayına gider.</Muted>
      </Card>
      <ErrorText>{err}</ErrorText>
      <Button title="Mesai planını gönder" big loading={busy} onPress={send} />
    </Screen>
  );
}
