import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { formatDate, formatMinutes } from '@/lib/format';
import { efficiency, periodLabel, type Balance, type PeriodKind, type PersonStats } from '@/lib/report';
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
      Verim: biten adımlarda plan süresinin, o adıma harcanan süreye oranı (birden çok kişi çalıştıysa süreyle
      paylaştırılır). %100 = plana göre, üstü daha hızlı. Devam eden adımlar bitince hesaba girer.
    </Muted>
  );
}
