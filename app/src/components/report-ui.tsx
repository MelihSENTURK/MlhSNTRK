import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { formatDate, formatMinutes } from '@/lib/format';
import { workRate } from '@/lib/performance';
import { efficiency, periodLabel, type Balance, type DayStats, type PeriodKind, type PersonStats } from '@/lib/report';
import type { Personnel } from '@/lib/types';
import { Button, Card, Chip, Muted, colors } from './ui';

const hm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
export const mins = (m: number) => (m >= 1 ? formatMinutes(Math.round(m)) : '0 dk');

const STATUS: Record<string, string> = {
  postabasi_bekliyor: 'Postabaşı bekliyor',
  ustabasi_bekliyor: 'Ustabaşı bekliyor',
  yonetici_bekliyor: 'Yönetici bekliyor',
  onaylandi: 'Onaylandı',
  reddedildi: 'Reddedildi',
  iptal: 'İptal',
};

/** Gün / Hafta / Ay seçimi ve ‹ › ile önceki/sonraki dönem */
export function PeriodBar({
  kind,
  offset,
  onChange,
}: {
  kind: PeriodKind;
  offset: number;
  onChange: (kind: PeriodKind, offset: number) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(
          [
            ['gun', 'Gün'],
            ['hafta', 'Hafta'],
            ['ay', 'Ay'],
          ] as const
        ).map(([k, l]) => (
          <Chip key={k} label={l} selected={kind === k} onPress={() => onChange(k, 0)} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Button title="‹" kind="ghost" style={{ width: 56 }} onPress={() => onChange(kind, offset - 1)} />
        <Text style={{ flex: 1, textAlign: 'center', fontWeight: '700', fontSize: 16, color: colors.text }}>
          {periodLabel(kind, offset)}
        </Text>
        <Button
          title="›"
          kind="ghost"
          style={{ width: 56, opacity: offset === 0 ? 0.3 : 1 }}
          disabled={offset === 0}
          onPress={() => onChange(kind, offset + 1)}
        />
      </View>
    </View>
  );
}

/** Verimlilik yüzdesi: %100 ve üstü yeşil, %80-99 turuncu, altı kırmızı */
export function Eff({ s, size = 17 }: { s: { earned: number; measured: number }; size?: number }) {
  const e = efficiency(s);
  if (e === null) return <Text style={{ fontSize: size, fontWeight: '800', color: colors.muted }}>–</Text>;
  const c = e >= 100 ? colors.green : e >= 80 ? colors.amber : colors.red;
  return <Text style={{ fontSize: size, fontWeight: '800', color: c }}>%{e}</Text>;
}

/** Çalışma oranı yüzdesi: %85 ve üstü yeşil, %70-84 turuncu, altı kırmızı */
export function Rate({ s, size = 17 }: { s: { avail: number; worked: number }; size?: number }) {
  const r = workRate(s);
  if (r === null) return <Text style={{ fontSize: size, fontWeight: '800', color: colors.muted }}>–</Text>;
  const c = r >= 85 ? colors.green : r >= 70 ? colors.amber : colors.red;
  return <Text style={{ fontSize: size, fontWeight: '800', color: c }}>%{r}</Text>;
}

const DAY_NAMES = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

/** Günlük özet: her gün için çalışma, çalışma oranı, verim ve biten iş */
export function DailyTable({ daily }: { daily: Map<string, DayStats> | undefined }) {
  const rows = [...(daily?.entries() ?? [])]
    .filter(([, d]) => d.minutes >= 1 || d.avail >= 1)
    .sort((a, b) => b[0].localeCompare(a[0]));
  if (!rows.length) return <Muted>Bu dönemde kayıt yok.</Muted>;
  return (
    <Card style={{ gap: 0, paddingVertical: 4 }}>
      <View style={{ flexDirection: 'row', gap: 8, paddingVertical: 6 }}>
        <View style={{ flex: 1 }}>
          <Muted>Gün</Muted>
        </View>
        <View style={{ width: 70, alignItems: 'flex-end' }}>
          <Muted>Çalışma</Muted>
        </View>
        <View style={{ width: 48, alignItems: 'center' }}>
          <Muted>Oran</Muted>
        </View>
        <View style={{ width: 48, alignItems: 'center' }}>
          <Muted>Verim</Muted>
        </View>
        <View style={{ width: 34, alignItems: 'flex-end' }}>
          <Muted>İş</Muted>
        </View>
      </View>
      {rows.map(([k, d]) => {
        const date = new Date(`${k}T12:00:00`);
        return (
          <View
            key={k}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, borderTopWidth: 1, borderTopColor: colors.border }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: colors.text }}>
                {k.slice(8, 10)}.{k.slice(5, 7)} {DAY_NAMES[date.getDay()]}
              </Text>
              <Muted>{d.people.size} kişi</Muted>
            </View>
            <Text style={{ width: 70, textAlign: 'right', fontWeight: '700', color: colors.text }}>{mins(d.minutes)}</Text>
            <View style={{ width: 48, alignItems: 'center' }}>
              <Rate s={d} size={15} />
            </View>
            <View style={{ width: 48, alignItems: 'center' }}>
              <Eff s={d} size={15} />
            </View>
            <Text style={{ width: 34, textAlign: 'right', color: colors.text }}>{d.finished}</Text>
          </View>
        );
      })}
    </Card>
  );
}

/** Özet kutuları */
export function Tiles({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map(([label, value]) => (
        <View
          key={label}
          style={{
            flexGrow: 1,
            flexBasis: '30%',
            backgroundColor: colors.card,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: colors.border,
            padding: 10,
            gap: 2,
          }}>
          <Muted>{label}</Muted>
          {typeof value === 'string' ? (
            <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>{value}</Text>
          ) : (
            value
          )}
        </View>
      ))}
    </View>
  );
}

/** Kişi satırı: süre, verimlilik, biten iş; basınca günün işleri, talepler ve izin özeti açılır */
export function PersonCard({ p, st, bal }: { p: Personnel; st: PersonStats | undefined; bal?: Balance }) {
  const [open, setOpen] = useState(false);
  const minutes = st?.minutes ?? 0;
  const left = bal ? bal.entitled - bal.used : null;
  return (
    <Pressable onPress={() => setOpen(!open)} accessibilityRole="button">
      <Card
        style={{
          gap: 6,
          borderLeftWidth: 4,
          borderLeftColor: st?.current ? colors.green : minutes ? colors.muted : colors.border,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: '700', fontSize: 16, color: colors.text }}>{p.full_name}</Text>
            <Muted>
              {[p.department, p.title].filter(Boolean).join(' · ') || '-'}
              {left !== null ? ` · İzin ${left}/${bal!.entitled} gün kaldı` : ''}
            </Muted>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: minutes ? colors.text : colors.muted }}>
              {mins(minutes)}
            </Text>
            <Muted>{st?.finished.length ?? 0} iş bitti</Muted>
          </View>
          <View style={{ alignItems: 'center', width: 52 }}>
            <Rate s={st ?? { avail: 0, worked: 0 }} />
            <Muted>oran</Muted>
          </View>
          <View style={{ alignItems: 'center', width: 52 }}>
            <Eff s={st ?? { earned: 0, measured: 0 }} />
            <Muted>verim</Muted>
          </View>
          <Text style={{ color: colors.muted, fontSize: 16 }}>{open ? '▾' : '▸'}</Text>
        </View>
        {st?.current && (
          <Text style={{ color: colors.green, fontWeight: '600' }}>
            ● Çalışıyor: {st.current.project_steps?.projects?.code} {st.current.project_steps?.products?.name} ·{' '}
            {st.current.project_steps?.name}
          </Text>
        )}
        {open && st && (
          <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
            {st.avail >= 1 && (
              <Muted>
                Çalışma oranı: vardiyanın net {mins(st.avail)} süresinin {mins(st.worked)} kadarında iş kaydı açık
              </Muted>
            )}
            <Text style={{ fontWeight: '700', color: colors.text }}>İşler</Text>
            {st.logs.length === 0 && <Muted>Bu dönemde iş kaydı yok.</Muted>}
            {st.logs.map((l) => {
              const step = l.project_steps;
              return (
                <View key={l.id} style={{ flexDirection: 'row', gap: 8 }}>
                  <Muted>
                    {formatDate(l.started_at).slice(0, 5)} {hm(l.started_at)}–{l.finished_at ? hm(l.finished_at) : '…'}
                  </Muted>
                  <Text style={{ flex: 1, color: colors.text }}>
                    {step?.projects?.code} {step?.products?.name} · {step?.name}
                    {step?.status === 'bitti' ? ' ✓' : ''}
                  </Text>
                </View>
              );
            })}
            <Text style={{ fontWeight: '700', color: colors.text, marginTop: 4 }}>Malzeme talepleri</Text>
            {st.material.length === 0 && <Muted>Talep yok.</Muted>}
            {st.material.map((r) => (
              <View key={r.id} style={{ flexDirection: 'row', gap: 8 }}>
                <Text style={{ flex: 1, color: colors.text }}>
                  {r.materials?.name ?? r.material_text} · {r.quantity ?? ''} {r.unit ?? ''}
                </Text>
                <Muted>{STATUS[r.status] ?? r.status}</Muted>
              </View>
            ))}
            <Text style={{ fontWeight: '700', color: colors.text, marginTop: 4 }}>İzin</Text>
            {bal && (
              <Muted>
                Yıllık izin: hak {bal.entitled} gün · kullanılan {bal.used} · bekleyen {bal.pending} · kalan{' '}
                {bal.entitled - bal.used}
              </Muted>
            )}
            {st.leave.map((r) => (
              <View key={r.id} style={{ flexDirection: 'row', gap: 8 }}>
                <Text style={{ flex: 1, color: colors.text }}>
                  {r.leave_type} · {formatDate(r.start_at)}
                  {formatDate(r.end_at) !== formatDate(r.start_at) ? ` – ${formatDate(r.end_at)}` : ''}
                </Text>
                <Muted>{STATUS[r.status] ?? r.status}</Muted>
              </View>
            ))}
            {!st.leave.length && <Muted>Bu dönemde izin yok.</Muted>}
          </View>
        )}
      </Card>
    </Pressable>
  );
}

export function EffNote() {
  return (
    <Muted>
      Oran (çalışma oranı): vardiyanın şu ana kadar geçen net süresinde (çay ve yemek molası, Pazar, resmi tatil ve
      onaylı izin hariç) iş kaydı açık geçen sürenin payı. Mesailer bu orana girmez.{'\n'}Verim: biten adımlarda plan
      süresinin, o adıma tüm personelin harcadığı toplam süreye oranı (4 saatlik işi 1 kişi 2 saatte bitirdiyse %200; 1
      saatlik işi 2 kişi 1'er saatte bitirdiyse %50). Devam eden adımlar bitince hesaba girer.
    </Muted>
  );
}
