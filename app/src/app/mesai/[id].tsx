import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { CheckButton } from '@/components/overtime-card';
import {
  Badge,
  Body,
  Button,
  Card,
  Chip,
  ErrorText,
  Field,
  Loading,
  Muted,
  Screen,
  Section,
  colors,
} from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { confirm, notify } from '@/lib/confirm';
import { formatDateTime, formatMinutes } from '@/lib/format';
import {
  OT_STATUS,
  RESPONSE_TEXT,
  hm,
  loadHolidays,
  loadPlans,
  memberMinutes,
  needsClosing,
  overtimeKind,
  planWhen,
  waitingFor,
  type PlanWithMembers,
} from '@/lib/overtime';
import { errorText, supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/use-load';

/** Mesai planının ayrıntısı: katılımcılar, onay adımları, giriş / çıkış ve postabaşının kapanışı. */
export default function MesaiDetay() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const [busy, setBusy] = useState('');
  const [reason, setReason] = useState('');
  const { data, loading, error, reload } = useLoad(async () => {
    const [plans, hol] = await Promise.all([loadPlans({ ids: [Number(id)] }), loadHolidays()]);
    return { p: plans[0] ?? null, hol: new Set(hol.map((h) => h.day)) };
  }, [id]);

  if (!me || (loading && !data)) return <Loading />;
  const p = data?.p;
  if (!p)
    return (
      <Screen>
        <ErrorText>{error || 'Mesai bulunamadı'}</ErrorText>
      </Screen>
    );

  const st = OT_STATUS[p.status];
  const planner = p.foreman_id === me.id || me.role === 1 || me.role === 4;
  const mine = p.members.find((m) => m.personnel_id === me.id);
  const started = Date.now() >= new Date(p.start_at).getTime();
  const anyIn = p.members.some((m) => m.check_in);
  const cancellable =
    (p.foreman_id === me.id || me.role === 1) &&
    ['personel_bekliyor', 'ustabasi_bekliyor', 'yonetici_bekliyor', 'onaylandi'].includes(p.status) &&
    !anyIn;

  async function rpc(key: string, fn: string, args: Record<string, unknown>, ok?: string) {
    setBusy(key);
    const { error: e } = await supabase.rpc(fn, args);
    setBusy('');
    if (e) notify('Olmadı', errorText(e));
    else {
      if (ok) notify('Tamam', ok);
      reload();
    }
  }

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <Card style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Body bold>{planWhen(p)}</Body>
          <Badge label={st.text} color={st.color} />
        </View>
        <Muted>
          {overtimeKind(p.start_at, data!.hol)} mesaisi ·{' '}
          {formatMinutes((new Date(p.end_at).getTime() - new Date(p.start_at).getTime()) / 60000)}
          {p.projects?.code ? ` · ${p.projects.code}` : ''}
        </Muted>
        <Body>{p.reason}</Body>
        <Muted>
          Planlayan: {p.personnel?.full_name ?? '-'} · {formatDateTime(p.created_at)}
        </Muted>
        {p.ustabasi_at && <Muted>Ustabaşı onayı: {formatDateTime(p.ustabasi_at)}</Muted>}
        {p.admin_at && <Muted>Yönetici kararı: {formatDateTime(p.admin_at)}</Muted>}
        {p.closed_at && <Muted>Kapanış: {formatDateTime(p.closed_at)}</Muted>}
        {!!p.reject_reason && <Text style={{ color: colors.red }}>Red sebebi: {p.reject_reason}</Text>}
      </Card>

      {/* Personel: davete yanıt ve mesai giriş / çıkış */}
      {mine && p.status === 'personel_bekliyor' && mine.response === 'bekliyor' && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            title="Kabul ediyorum"
            kind="success"
            style={{ flex: 1 }}
            loading={busy === 'kabul'}
            onPress={() => rpc('kabul', 'respond_overtime', { p_plan: p.id, p_accept: true })}
          />
          <Button
            title="Katılamam"
            kind="danger"
            style={{ flex: 1 }}
            loading={busy === 'ret'}
            onPress={() => rpc('ret', 'respond_overtime', { p_plan: p.id, p_accept: false })}
          />
        </View>
      )}
      {mine && (
        <CheckButton
          p={p}
          m={mine}
          busy={busy === 'check'}
          onPress={() => rpc('check', 'overtime_check', { p_plan: p.id })}
        />
      )}

      <Section>Personel ({p.members.length})</Section>
      <Card style={{ gap: 10 }}>
        {p.members.map((m, i) => (
          <View
            key={m.personnel_id}
            style={{ gap: 2, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, paddingTop: i ? 8 : 0 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Body bold>{m.personnel?.full_name}</Body>
              <Text
                style={{
                  color: m.response === 'kabul' ? colors.green : m.response === 'ret' ? colors.red : colors.amber,
                  fontWeight: '700',
                }}>
                {RESPONSE_TEXT[m.response]}
              </Text>
            </View>
            {m.response === 'kabul' && (m.check_in || m.check_out) && (
              <Muted>
                Giriş {hm(m.check_in)} · Çıkış {hm(m.check_out)}
              </Muted>
            )}
            {p.status === 'kapandi' && m.response === 'kabul' && (
              <Muted>
                {m.final_start
                  ? `Onaylanan: ${hm(m.final_start)}-${hm(m.final_end)} · ${formatMinutes(Math.round(memberMinutes(m)))}`
                  : 'Mesaiye gelmedi'}
              </Muted>
            )}
          </View>
        ))}
      </Card>

      {/* Postabaşı: yanıt vermeyenleri beklemeden onaya gönder */}
      {planner && p.status === 'personel_bekliyor' && (
        <Button
          title="Yanıt bekleyenleri çıkarıp onaya gönder"
          kind="secondary"
          loading={busy === 'fwd'}
          onPress={async () => {
            if (await confirm('Onaya gönderilsin mi?', 'Yanıt vermeyen personel mesaiye dahil edilmeyecek.', 'Gönder'))
              rpc('fwd', 'forward_overtime', { p_plan: p.id });
          }}
        />
      )}

      {/* Ustabaşı / yönetici onayı */}
      {waitingFor(p, me) && (
        <Card style={{ gap: 10 }}>
          <Body bold>{me.role === 4 ? 'Ustabaşı onayı' : 'Yönetici onayı'}</Body>
          <Muted>
            {p.members.filter((m) => m.response === 'kabul').length} kişi kabul etti.{' '}
            {me.role === 4 ? 'Onaylarsanız yönetici onayına gider.' : 'Onaylarsanız mesai kesinleşir.'}
          </Muted>
          <Field label="Red sebebi (reddederken)" value={reason} onChangeText={setReason} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              title="Onayla"
              kind="success"
              style={{ flex: 1 }}
              loading={busy === 'ok'}
              onPress={() => rpc('ok', 'decide_overtime', { p_plan: p.id, p_approve: true, p_reason: null })}
            />
            <Button
              title="Reddet"
              kind="danger"
              style={{ flex: 1 }}
              loading={busy === 'no'}
              onPress={() =>
                rpc('no', 'decide_overtime', { p_plan: p.id, p_approve: false, p_reason: reason.trim() || null })
              }
            />
          </View>
        </Card>
      )}

      {/* Mesai başladıktan sonra postabaşı süreleri onaylayıp kapatır */}
      {planner && p.status === 'onaylandi' && started && <CloseForm p={p} onDone={reload} />}

      {cancellable && (
        <Button
          title="Mesaiyi iptal et"
          kind="ghost"
          loading={busy === 'iptal'}
          onPress={async () => {
            if (await confirm('Mesai iptal edilsin mi?', planWhen(p), 'İptal et'))
              rpc('iptal', 'cancel_overtime', { p_plan: p.id });
          }}
        />
      )}
    </Screen>
  );
}

type Row = {
  personnel_id: number;
  name: string;
  start: number;
  end: number;
  absent: boolean;
  ci: string | null;
  co: string | null;
};
const Q = 15 * 60000;

/** Kapanış: kabul eden her kişi için başlangıç / bitiş (±15 dk) veya "gelmedi" */
function CloseForm({ p, onDone }: { p: PlanWithMembers; onDone: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    setRows(
      p.members
        .filter((m) => m.response === 'kabul')
        .map((m) => ({
          personnel_id: m.personnel_id,
          name: m.personnel?.full_name ?? '',
          // Erken gelmek mesaiye sayılmaz: başlangıç en erken planın başlangıcı
          start: Math.max(new Date(m.check_in ?? p.start_at).getTime(), new Date(p.start_at).getTime()),
          end: new Date(m.check_out ?? p.end_at).getTime(),
          absent: !m.check_in && Date.now() > new Date(p.end_at).getTime(),
          ci: m.check_in,
          co: m.check_out,
        })),
    );
  }, [p]);
  const set = (i: number, v: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...v } : x)));

  async function close() {
    setErr('');
    if (!(await confirm('Mesai kapatılsın mı?', 'Onayladığınız süreler mesai kaydına işlenecek.', 'Kapat'))) return;
    setBusy(true);
    const { error } = await supabase.rpc('close_overtime', {
      p_plan: p.id,
      p_rows: rows.map((r) => ({
        personnel_id: r.personnel_id,
        start: r.absent ? null : new Date(r.start).toISOString(),
        end: r.absent ? null : new Date(r.end).toISOString(),
      })),
    });
    setBusy(false);
    if (error) setErr(errorText(error));
    else onDone();
  }

  const Adj = ({ label, v, on }: { label: string; v: number; on: (n: number) => void }) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 76 }}>
        <Muted>{label}</Muted>
      </View>
      <Pressable onPress={() => on(v - Q)} style={adj}>
        <Text style={adjText}>−15</Text>
      </Pressable>
      <Text style={{ fontWeight: '800', fontSize: 16, color: colors.text, minWidth: 48, textAlign: 'center' }}>
        {hm(new Date(v).toISOString())}
      </Text>
      <Pressable onPress={() => on(v + Q)} style={adj}>
        <Text style={adjText}>+15</Text>
      </Pressable>
    </View>
  );

  return (
    <Card style={{ gap: 10, borderLeftWidth: 4, borderLeftColor: needsClosing(p) ? colors.red : colors.amber }}>
      <Body bold>Mesai kapanışı</Body>
      <Muted>
        Her kişinin mesai süresini kontrol edin; erken veya geç çıktıysa saati düzeltin, gelmediyse işaretleyin.
      </Muted>
      {rows.map((r, i) => (
        <View key={r.personnel_id} style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Body bold>{r.name}</Body>
            <Chip label="Gelmedi" selected={r.absent} onPress={() => set(i, { absent: !r.absent })} />
          </View>
          <Muted>
            Kendi kaydı: giriş {hm(r.ci)} · çıkış {hm(r.co)}
          </Muted>
          {!r.absent && (
            <>
              <Adj label="Başlangıç" v={r.start} on={(n) => set(i, { start: n })} />
              <Adj label="Bitiş" v={r.end} on={(n) => set(i, { end: n })} />
              <Muted>Süre: {formatMinutes(Math.max(0, Math.round((r.end - r.start) / 60000)))}</Muted>
            </>
          )}
        </View>
      ))}
      <ErrorText>{err}</ErrorText>
      <Button title="Süreleri onayla ve mesaiyi kapat" kind="success" big loading={busy} onPress={close} />
    </Card>
  );
}

const adj = {
  borderWidth: 1,
  borderColor: colors.blue,
  borderRadius: 8,
  paddingHorizontal: 10,
  paddingVertical: 6,
} as const;
const adjText = { color: colors.blue, fontWeight: '700' } as const;
