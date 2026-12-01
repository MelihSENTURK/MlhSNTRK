import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Body, Button, Card, Empty, ErrorText, Loading, Muted, Screen, colors } from '@/components/ui';
import { formatDate, formatMinutes } from '@/lib/format';
import { loadTeams, personShift } from '@/lib/shifts';
import { supabase } from '@/lib/supabase';
import type { Personnel } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

type Log = {
  id: number;
  personnel_id: number;
  started_at: string;
  finished_at: string | null;
  project_steps: { name: string; projects: { code: string } | null } | null;
};

const SHIFTS: { key: number | null; label: string }[] = [
  { key: 1, label: '1. vardiya · gece 00-08' },
  { key: 2, label: '2. vardiya · gündüz 08-16' },
  { key: 3, label: '3. vardiya · akşam 16-24' },
  { key: null, label: 'Vardiyası belirsiz' },
];

const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

/** Rol 1: aktif personel vardiyalara ayrılmış, seçilen gündeki toplam çalışma süreleriyle. */
export default function Vardiyalar() {
  const [offset, setOffset] = useState(0); // 0 = bugün, -1 = dün ...
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (k: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() + offset);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const from = start.toISOString();
  const to = end.toISOString();

  const { data, loading, error, reload } = useLoad(async () => {
    const dayBefore = new Date(start.getTime() - 86400000).toISOString();
    const sel = 'id, personnel_id, started_at, finished_at, project_steps(name, projects(code))';
    const [teams, people, logs, open] = await Promise.all([
      loadTeams(),
      must<Personnel[]>(supabase.from('personnel').select('*').eq('is_active', true).order('full_name')),
      // O gün başlayanlar + bir önceki gün başlayıp güne sarkanlar
      must<Log[]>(supabase.from('work_logs').select(sel).gte('started_at', dayBefore).lt('started_at', to)),
      must<Log[]>(supabase.from('work_logs').select(sel).is('finished_at', null)),
    ]);
    const all = new Map<number, Log>();
    for (const l of [...logs, ...open]) all.set(l.id, l);
    return { people, teams, logs: [...all.values()] };
  }, [offset]);

  if (loading && !data) return <Loading />;

  const nowMs = Date.now();
  const s0 = start.getTime();
  const s1 = Math.min(end.getTime(), nowMs);
  const stats = new Map<number, { minutes: number; jobs: number; current: Log | null }>();
  for (const l of data?.logs ?? []) {
    const a = Math.max(new Date(l.started_at).getTime(), s0);
    const b = Math.min(l.finished_at ? new Date(l.finished_at).getTime() : nowMs, s1);
    const st = stats.get(l.personnel_id) ?? { minutes: 0, jobs: 0, current: null };
    if (b > a) {
      st.minutes += (b - a) / 60000;
      st.jobs++;
    }
    if (!l.finished_at && offset === 0) st.current = l;
    stats.set(l.personnel_id, st);
  }
  const people = data?.people ?? [];
  const shiftOf = (p: Personnel) => personShift(p, start, data?.teams);
  const teamName = (p: Personnel) => data?.teams.teams.find((t) => t.id === p.team_id)?.name;
  const dayLabel = offset === 0 ? 'Bugün' : offset === -1 ? 'Dün' : DAYS[start.getDay()];

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Button title="‹" kind="ghost" style={{ width: 56 }} onPress={() => setOffset(offset - 1)} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Body bold>{dayLabel}</Body>
          <Muted>{formatDate(from)}</Muted>
        </View>
        <Button
          title="›"
          kind="ghost"
          style={{ width: 56, opacity: offset === 0 ? 0.3 : 1 }}
          disabled={offset === 0}
          onPress={() => setOffset(offset + 1)}
        />
      </View>
      <Muted>Süreler, iş kayıtlarının bu güne düşen kısmıdır. Devam eden işler şu ana kadar sayılır.</Muted>
      {people.length > 0 && (
        <Card style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
          <Stat label="Personel" value={String(people.length)} />
          <Stat label="Şu an çalışan" value={String(people.filter((p) => stats.get(p.id)?.current).length)} />
          <Stat
            label="Toplam süre"
            value={formatMinutes(Math.round(people.reduce((t, p) => t + (stats.get(p.id)?.minutes ?? 0), 0)))}
          />
        </Card>
      )}
      <Muted>Vardiyaya basınca kişiler açılır.</Muted>

      {SHIFTS.map((sh) => {
        const list = people.filter((p) => shiftOf(p) === sh.key);
        if (!list.length) return null;
        const total = list.reduce((t, p) => t + (stats.get(p.id)?.minutes ?? 0), 0);
        const working = list.filter((p) => stats.get(p.id)?.current).length;
        const idle = list.filter((p) => !stats.get(p.id)?.minutes).length;
        const isOpen = open.has(String(sh.key));
        return (
          <View key={String(sh.key)} style={{ gap: 8 }}>
            <Pressable onPress={() => toggle(String(sh.key))}>
              <Card
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  borderLeftWidth: 4,
                  borderLeftColor: working ? colors.green : colors.border,
                }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Body bold>{sh.label}</Body>
                  <Muted>
                    {list.length} kişi{working ? ` · ${working} çalışıyor` : ''}
                    {idle ? ` · ${idle} kayıtsız` : ''}
                  </Muted>
                </View>
                <Text style={{ fontSize: 17, fontWeight: '800', color: total ? colors.text : colors.muted }}>
                  {formatMinutes(Math.round(total))}
                </Text>
                <Text style={{ fontSize: 16, color: colors.muted, width: 16 }}>{isOpen ? '▾' : '▸'}</Text>
              </Card>
            </Pressable>
            {isOpen &&
              list.map((p) => {
                const st = stats.get(p.id);
                const min = Math.round(st?.minutes ?? 0);
                const cur = st?.current;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => router.push({ pathname: '/personel-duzenle', params: { id: String(p.id) } })}>
                    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
                      <View
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 5,
                          backgroundColor: cur ? colors.green : min ? colors.muted : colors.border,
                        }}
                      />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Body bold>{p.full_name}</Body>
                        <Muted>
                          {[teamName(p), p.department, p.title].filter(Boolean).join(' · ') || '-'}
                          {cur
                            ? ` · Çalışıyor: ${cur.project_steps?.projects?.code ?? ''} ${cur.project_steps?.name ?? ''}`
                            : ''}
                        </Muted>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ fontSize: 17, fontWeight: '800', color: min ? colors.text : colors.muted }}>
                          {min ? formatMinutes(min) : '0 dk'}
                        </Text>
                        <Muted>{st?.jobs ? `${st.jobs} iş` : 'kayıt yok'}</Muted>
                      </View>
                    </Card>
                  </Pressable>
                );
              })}
          </View>
        );
      })}
      {people.length === 0 && <Empty>Aktif personel yok.</Empty>}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: 'center', gap: 2 }}>
      <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>{value}</Text>
      <Muted>{label}</Muted>
    </View>
  );
}
