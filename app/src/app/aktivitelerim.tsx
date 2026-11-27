import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { RequestCard, type AnyRequest } from '@/components/request-card';
import {
  Body,
  Card,
  Chip,
  Empty,
  ErrorText,
  Loading,
  Muted,
  Screen,
  Section,
  GroupBody,
  groupHeader,
  colors,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { formatDate, formatDateTime, formatMinutes, minutesSince } from '@/lib/format';
import { loadRequests } from '@/lib/requests';
import { supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/use-load';

type Log = {
  id: number;
  started_at: string;
  finished_at: string | null;
  project_code: string | null;
  customer: string | null;
  product: string | null;
  step: string | null;
  coat_name: string | null;
  planned_minutes: number;
};

const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const TABS = [
  { key: 'is', label: 'Çalıştığım işler' },
  { key: 'malzeme', label: 'Malzeme' },
  { key: 'izin', label: 'İzin' },
] as const;

/** Herkes: kendi geçmişi. Son 60 günde çalıştığı işler (günlük toplamlarla), bütün malzeme ve izin talepleri. */
export default function Aktivitelerim() {
  const { me } = useAuth();
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('is');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (k: string) =>
    setOpen((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const { data, loading, error, reload } = useLoad(async () => {
    if (!me) return null;
    const [logs, requests] = await Promise.all([
      must<Log[]>(supabase.rpc('my_work_logs', {})),
      loadRequests({ requesterId: me.id }),
    ]);
    return { logs, requests };
  }, [me?.id]);

  if (loading && !data) return <Loading />;

  const logs = data?.logs ?? [];
  const dur = (l: Log) => minutesSince(l.started_at, l.finished_at);
  const dayKey = (iso: string) => formatDate(iso);
  const days: { key: string; date: Date; logs: Log[] }[] = [];
  for (const l of logs) {
    const k = dayKey(l.started_at);
    const d = days.find((x) => x.key === k);
    if (d) d.logs.push(l);
    else days.push({ key: k, date: new Date(l.started_at), logs: [l] });
  }
  const now = new Date();
  const startOf = (back: number) => {
    const x = new Date(now);
    x.setHours(0, 0, 0, 0);
    x.setDate(x.getDate() - back);
    return x.toISOString();
  };
  const weekStart = startOf((now.getDay() + 6) % 7); // Pazartesi
  const sum = (from: string) => logs.filter((l) => l.started_at >= from).reduce((t, l) => t + dur(l), 0);
  const requests = (data?.requests ?? []).filter((r) => r.kind === tab);
  // Malzemede ürüne, izinde izin tipine göre grupla; başlıkta onaylı toplam (malzeme miktarı / izin günü)
  const groups: { key: string; items: AnyRequest[]; approved: number; pending: number; total: string }[] = [];
  for (const r of requests) {
    const key = r.kind === 'malzeme' ? (r.material_text ?? 'Diğer') : r.leave_type;
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { key, items: [], approved: 0, pending: 0, total: '' }));
    g.items.push(r);
    if (r.status === 'onaylandi') g.approved++;
    if (r.status === 'postabasi_bekliyor' || r.status === 'yonetici_bekliyor') g.pending++;
  }
  for (const g of groups) {
    const ok = g.items.filter((r) => r.status === 'onaylandi');
    if (tab === 'malzeme') {
      const qty = ok.reduce((t, r) => t + (r.kind === 'malzeme' ? Number(r.quantity ?? 0) : 0), 0);
      const first = g.items[0];
      const unit = first.kind === 'malzeme' ? (first.unit ?? '') : '';
      g.total = qty ? `${qty} ${unit}`.trim() : '';
    } else {
      const days = ok.reduce((t, r) => t + (r.kind === 'izin' ? leaveDays(r.start_at, r.end_at) : 0), 0);
      g.total = days ? `${days} gün` : '';
    }
  }

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {TABS.map((t) => (
          <Chip key={t.key} label={t.label} selected={tab === t.key} onPress={() => setTab(t.key)} />
        ))}
      </View>

      {tab === 'is' && (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Stat label="Bugün" value={formatMinutes(sum(startOf(0)))} />
            <Stat label="Bu hafta" value={formatMinutes(sum(weekStart))} />
            <Stat label="Son 30 gün" value={formatMinutes(sum(startOf(30)))} />
          </View>
          {days.length === 0 && <Empty>Son 60 günde iş kaydı yok.</Empty>}
          {days.map((d) => (
            <View key={d.key} style={{ gap: 8 }}>
              <Section>
                {d.key} {DAYS[d.date.getDay()]} · {formatMinutes(d.logs.reduce((t, l) => t + dur(l), 0))}
              </Section>
              {d.logs.map((l) => (
                <Card key={l.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Body bold>{l.step ?? '-'}</Body>
                    <Muted>{[l.project_code, l.customer, l.product].filter(Boolean).join(' · ')}</Muted>
                    <Muted>
                      {formatDateTime(l.started_at).slice(11)} -{' '}
                      {l.finished_at ? formatDateTime(l.finished_at).slice(11) : 'devam ediyor'}
                    </Muted>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Body bold>{formatMinutes(dur(l))}</Body>
                    {!l.finished_at && <Muted>şu an</Muted>}
                    {!!l.finished_at && l.planned_minutes > 0 && <Muted>plan {formatMinutes(l.planned_minutes)}</Muted>}
                  </View>
                </Card>
              ))}
            </View>
          ))}
        </>
      )}

      {tab !== 'is' && (
        <>
          {requests.length === 0 && (
            <Empty>{tab === 'malzeme' ? 'Malzeme talebiniz yok.' : 'İzin talebiniz yok.'}</Empty>
          )}
          {groups.map((g) => {
            const expanded = open.has(g.key);
            return (
              <View key={g.key} style={{ gap: 8 }}>
                <Pressable onPress={() => toggle(g.key)} accessibilityRole="button">
                  <Card
                    style={{
                      ...groupHeader,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      paddingVertical: 12,
                    }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ fontWeight: '800', fontSize: 16, color: colors.text }}>{g.key}</Text>
                      <Muted>
                        {g.items.length} talep · {g.approved} onaylı
                        {g.pending ? ` · ${g.pending} bekliyor` : ''}
                      </Muted>
                    </View>
                    {!!g.total && (
                      <View style={{ alignItems: 'flex-end' }}>
                        <Body bold>{g.total}</Body>
                        <Muted>onaylı toplam</Muted>
                      </View>
                    )}
                    <Text style={{ color: colors.muted, fontSize: 16 }}>{expanded ? '▾' : '▸'}</Text>
                  </Card>
                </Pressable>
                {expanded && (
                  <GroupBody>
                    {g.items.map((r) => (
                      <RequestCard key={`${r.kind}-${r.id}`} r={r} />
                    ))}
                  </GroupBody>
                )}
              </View>
            );
          })}
        </>
      )}
    </Screen>
  );
}

/** Başlangıç ve bitiş dahil gün sayısı, Pazar sayılmaz (veritabanındaki leave_days ile aynı) */
function leaveDays(a: string, b: string) {
  const d = new Date(a);
  d.setHours(0, 0, 0, 0);
  const end = new Date(b);
  let n = 0;
  while (d <= end) {
    if (d.getDay() !== 0) n++;
    d.setDate(d.getDate() + 1);
  }
  return n;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card style={{ flex: 1, alignItems: 'center', gap: 2, paddingVertical: 10 }}>
      <Muted>{label}</Muted>
      <Body bold>{value}</Body>
    </Card>
  );
}
