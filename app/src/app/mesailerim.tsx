import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';

import { Tiles } from '@/components/report-ui';
import { Badge, Body, Button, Card, Empty, ErrorText, Loading, Muted, Screen, Section, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatMinutes } from '@/lib/format';
import {
  KINDS,
  OT_STATUS,
  hm,
  loadHolidays,
  loadMyOvertime,
  memberMinutes,
  overtimeKind,
  planWork,
} from '@/lib/overtime';
import { periodLabel, periodRange } from '@/lib/report';
import { useLoad } from '@/lib/use-load';

const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Kişinin kendi mesaileri, ay ay: hangi gün, kaç saat, hangi tür. Kapanan mesaide postabaşının onayladığı süre,
 * henüz kapanmayanlarda plan süresi gösterilir.
 */
export default function Mesailerim() {
  const { me } = useAuth();
  const [offset, setOffset] = useState(0);
  const { data, loading, error, reload } = useLoad(async () => {
    if (!me) return null;
    const [plans, hol] = await Promise.all([loadMyOvertime(me.id), loadHolidays()]);
    return { plans, hol: new Set(hol.map((h) => h.day)) };
  }, [me?.id]);
  if (loading && !data) return <Loading />;

  const { start, end } = periodRange('ay', offset);
  const rows = (data?.plans ?? [])
    .filter((p) => p.mine.response === 'kabul' && !['iptal', 'reddedildi'].includes(p.status))
    .map((p) => {
      const closed = p.status === 'kapandi';
      const s = closed ? p.mine.final_start : p.start_at;
      const e = closed ? p.mine.final_end : p.end_at;
      const min = closed
        ? memberMinutes(p.mine)
        : (new Date(p.end_at).getTime() - new Date(p.start_at).getTime()) / 60000;
      return {
        p,
        closed,
        absent: closed && !s,
        s: s ?? p.start_at,
        e,
        min,
        kind: overtimeKind(s ?? p.start_at, data!.hol),
      };
    })
    .filter((r) => {
      const t = new Date(r.s).getTime();
      return t >= start.getTime() && t < end.getTime();
    })
    .sort((a, b) => a.s.localeCompare(b.s));

  const done = rows.filter((r) => r.closed);
  const total = done.reduce((x, r) => x + r.min, 0);
  const planned = rows.filter((r) => !r.closed).reduce((x, r) => x + r.min, 0);
  const byKind = (k: string) => done.filter((r) => r.kind === k).reduce((x, r) => x + r.min, 0);
  const m = (v: number) => formatMinutes(Math.round(v));

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Button title="‹" kind="ghost" style={{ width: 56 }} onPress={() => setOffset(offset - 1)} />
        <Text style={{ flex: 1, textAlign: 'center', fontWeight: '700', fontSize: 16, color: colors.text }}>
          {periodLabel('ay', offset)}
        </Text>
        <Button title="›" kind="ghost" style={{ width: 56 }} onPress={() => setOffset(offset + 1)} />
      </View>
      <Tiles
        items={[
          ['Yapılan mesai', m(total)],
          ['Gün', String(new Set(done.filter((r) => r.min > 0).map((r) => r.s.slice(0, 10))).size)],
          ['Planlanan', m(planned)],
          ...KINDS.filter((k) => byKind(k) > 0).map((k) => [k, m(byKind(k))] as [string, string]),
        ]}
      />

      <Section>Gün gün</Section>
      {rows.length === 0 && <Empty>Bu ay mesai yok.</Empty>}
      {rows.map((r) => {
        const d = new Date(r.s);
        const st = r.closed ? null : OT_STATUS[r.p.status];
        return (
          <Pressable
            key={r.p.id}
            onPress={() => router.push({ pathname: '/mesai/[id]', params: { id: String(r.p.id) } })}>
            <Card
              style={{
                gap: 4,
                borderLeftWidth: 4,
                borderLeftColor: r.closed ? (r.absent ? colors.red : colors.green) : colors.amber,
              }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <Body bold>
                  {pad(d.getDate())}.{pad(d.getMonth() + 1)} {DAYS[d.getDay()]}
                </Body>
                <Text style={{ fontWeight: '800', fontSize: 16, color: r.absent ? colors.red : colors.text }}>
                  {r.absent ? 'Gelmedi' : m(r.min)}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Muted>
                  {r.absent ? `Plan ${hm(r.p.start_at)}-${hm(r.p.end_at)}` : `${hm(r.s)}-${hm(r.e)}`} · {r.kind}
                </Muted>
                {st && <Badge label={st.text} color={st.color} />}
              </View>
              <Muted>
                {r.p.reason}
                {planWork(r.p) ? ` · ${planWork(r.p)}` : ''}
              </Muted>
            </Card>
          </Pressable>
        );
      })}
      <Muted>Kapanan mesailerde postabaşının onayladığı süre, diğerlerinde plan süresi yazar.</Muted>
    </Screen>
  );
}
