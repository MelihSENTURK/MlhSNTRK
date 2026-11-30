import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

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
  needsStart,
  overtimeKind,
  planWhen,
  planWork,
  waitingFor,
  type PlanWithMembers,
} from '@/lib/overtime';
import { errorText, supabase } from '@/lib/supabase';
import type { Personnel } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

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
  // Mesai başlamadan (postabaşı başlangıcı onaylamadan) personel eklenip çıkarılabilir, plan iptal edilebilir
  const editable =
    ['personel_bekliyor', 'ustabasi_bekliyor', 'yonetici_bekliyor', 'onaylandi'].includes(p.status) &&
    !p.started_at &&
    new Date(p.end_at).getTime() > Date.now();
  const cancellable =
    (p.foreman_id === me.id || me.role === 1) &&
    ['personel_bekliyor', 'ustabasi_bekliyor', 'yonetici_bekliyor', 'onaylandi'].includes(p.status) &&
    !p.started_at;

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
          {planWork(p) ? ` · ${planWork(p)}` : ''}
        </Muted>
        {!!p.reason && <Body>{p.reason}</Body>}
        <Muted>
          Planlayan: {p.personnel?.full_name ?? '-'} · {formatDateTime(p.created_at)}
        </Muted>
        {p.ustabasi_at && <Muted>Ustabaşı onayı: {formatDateTime(p.ustabasi_at)}</Muted>}
        {p.admin_at && <Muted>Yönetici kararı: {formatDateTime(p.admin_at)}</Muted>}
        {p.closed_at && <Muted>Kapanış: {formatDateTime(p.closed_at)}</Muted>}
        {!!p.reject_reason && <Text style={{ color: colors.red }}>Red sebebi: {p.reject_reason}</Text>}
      </Card>

      {/* Personel: davete yanıt ve mesai giriş / çıkış */}
      {mine && editable && mine.response === 'bekliyor' && (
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
      {mine && mine.response === 'kabul' && p.status === 'onaylandi' && (
        <Muted>
          {p.started_at
            ? `Mesai başladı${mine.final_start ? `, başlangıcınız ${hm(mine.final_start)}` : ''}. Çıkış saatini postabaşı onaylayacak.`
            : 'Mesai onaylandı. Başlangıç ve çıkış saatlerinizi postabaşı onaylayacak.'}
        </Muted>
      )}

      <Section>Personel ({p.members.length})</Section>
      <Card style={{ gap: 10 }}>
        {p.members.map((m, i) => (
          <View
            key={m.personnel_id}
            style={{ gap: 2, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, paddingTop: i ? 8 : 0 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Body bold>{m.personnel?.full_name}</Body>
              </View>
              <Text
                style={{
                  color: m.response === 'kabul' ? colors.green : m.response === 'ret' ? colors.red : colors.amber,
                  fontWeight: '700',
                }}>
                {RESPONSE_TEXT[m.response]}
              </Text>
              {planner && editable && (
                <Pressable
                  accessibilityLabel={`${m.personnel?.full_name} mesaiden çıkar`}
                  disabled={busy === `rm${m.personnel_id}`}
                  onPress={async () => {
                    if (
                      await confirm(
                        'Mesaiden çıkarılsın mı?',
                        `${m.personnel?.full_name} bu mesaiden çıkarılacak.`,
                        'Çıkar',
                      )
                    )
                      rpc(`rm${m.personnel_id}`, 'remove_overtime_member', {
                        p_plan: p.id,
                        p_personnel: m.personnel_id,
                      });
                  }}
                  style={{
                    borderWidth: 1,
                    borderColor: colors.red,
                    borderRadius: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                  }}>
                  <Text style={{ color: colors.red, fontWeight: '700' }}>Çıkar</Text>
                </Pressable>
              )}
            </View>
            {p.status === 'onaylandi' && p.started_at && m.response === 'kabul' && (
              <Muted>{m.final_start ? `Başlangıç ${hm(m.final_start)}` : 'Mesaiye gelmedi'}</Muted>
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

      {planner && editable && (
        <AddMember planId={p.id} members={p.members.map((m) => m.personnel_id)} onDone={reload} />
      )}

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
      {planner && needsStart(p) && <TimesForm p={p} stage="start" onDone={reload} />}
      {planner && p.status === 'onaylandi' && p.started_at && <TimesForm p={p} stage="close" onDone={reload} />}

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

type Row = { personnel_id: number; name: string; start: number; end: number; absent: boolean };
/** Saat düzeltme adımları (dakika) */
const STEPS = [-30, -15, -5, 5, 15, 30];

/**
 * Postabaşının iki aşamalı onayı (±5/15/30 dk):
 * start: mesai başlarken gelenlerin başlangıç saati, gelmeyenler işaretlenir;
 * close: mesai bitince gelenlerin çıkış saati onaylanır ve mesai kapanır.
 */
function TimesForm({ p, stage, onDone }: { p: PlanWithMembers; stage: 'start' | 'close'; onDone: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const closing = stage === 'close';
  useEffect(() => {
    setRows(
      p.members
        .filter((m) => m.response === 'kabul')
        .map((m) => ({
          personnel_id: m.personnel_id,
          name: m.personnel?.full_name ?? '',
          start: new Date(m.final_start ?? p.start_at).getTime(),
          end: new Date(m.final_end ?? p.end_at).getTime(),
          absent: closing && !m.final_start,
        })),
    );
  }, [p, closing]);
  const set = (i: number, v: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...v } : x)));

  async function save() {
    setErr('');
    const ok = closing
      ? await confirm('Mesai kapatılsın mı?', 'Onayladığınız çıkış saatleri mesai kaydına işlenecek.', 'Kapat')
      : await confirm('Mesai başlatılsın mı?', 'Onayladığınız başlangıç saatleri kaydedilecek.', 'Başlat');
    if (!ok) return;
    setBusy(true);
    const { error } = await supabase.rpc(closing ? 'close_overtime' : 'start_overtime', {
      p_plan: p.id,
      p_rows: rows.map((r) => ({
        personnel_id: r.personnel_id,
        start: r.absent ? null : new Date(r.start).toISOString(),
        ...(closing && { end: r.absent ? null : new Date(r.end).toISOString() }),
      })),
    });
    setBusy(false);
    if (error) setErr(errorText(error));
    else onDone();
  }

  const Adj = ({ label, v, on }: { label: string; v: number; on: (n: number) => void }) => (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Muted>{label}</Muted>
        <Text style={{ fontWeight: '800', fontSize: 16, color: colors.text }}>{hm(new Date(v).toISOString())}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {STEPS.map((d) => (
          <Pressable key={d} onPress={() => on(v + d * 60000)} style={adj}>
            <Text style={adjText}>{d > 0 ? `+${d}` : `−${-d}`}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  return (
    <Card
      style={{ gap: 10, borderLeftWidth: 4, borderLeftColor: closing && needsClosing(p) ? colors.red : colors.amber }}>
      <Body bold>{closing ? '2. Mesai çıkışı' : '1. Mesai başlangıcı'}</Body>
      <Muted>
        {closing
          ? 'Gelenlerin çıkış saatini onaylayın; erken veya geç çıktıysa düzeltin. Kapatınca süreler mesai kaydına işlenir.'
          : 'Mesaiye gelenlerin başlangıç saatini onaylayın, gelmeyenleri işaretleyin. Çıkış saatleri mesai bitince onaylanır.'}
      </Muted>
      {rows.map((r, i) => (
        <View key={r.personnel_id} style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Body bold>{r.name}</Body>
            {closing && r.absent ? (
              <Muted>Gelmedi</Muted>
            ) : (
              <Chip label="Gelmedi" selected={r.absent} onPress={() => set(i, { absent: !r.absent })} />
            )}
          </View>
          {!r.absent && (
            <>
              {closing ? (
                <Muted>Başlangıç {hm(new Date(r.start).toISOString())}</Muted>
              ) : (
                <Adj label="Başlangıç" v={r.start} on={(n) => set(i, { start: n })} />
              )}
              {closing && (
                <>
                  <Adj label="Çıkış" v={r.end} on={(n) => set(i, { end: n })} />
                  <Muted>Süre: {formatMinutes(Math.max(0, Math.round((r.end - r.start) / 60000)))}</Muted>
                </>
              )}
            </>
          )}
        </View>
      ))}
      <ErrorText>{err}</ErrorText>
      <Button
        title={closing ? 'Çıkışları onayla ve mesaiyi kapat' : 'Başlangıçları onayla'}
        kind="success"
        big
        loading={busy}
        onPress={save}
      />
    </Card>
  );
}

const adj = {
  borderWidth: 1,
  borderColor: colors.blue,
  borderRadius: 8,
  paddingVertical: 8,
  flex: 1,
  alignItems: 'center',
} as const;
const adjText = { color: colors.blue, fontWeight: '700' } as const;

/** Plana personel ekleme: aktif personelden seçilir, eklenen kişinin kabulü beklenir */
function AddMember({ planId, members, onDone }: { planId: number; members: number[]; onDone: () => void }) {
  const { me } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const { data } = useLoad(
    async () =>
      open ? must<Personnel[]>(supabase.from('personnel').select('*').eq('is_active', true).order('full_name')) : null,
    [open],
  );
  if (!open) return <Button title="+ Personel ekle" kind="secondary" onPress={() => setOpen(true)} />;
  const list = (data ?? []).filter((x) => !members.includes(x.id) && (x.role === 3 || x.id === me?.id));
  async function add(id: number) {
    setBusy(id);
    const { error } = await supabase.rpc('add_overtime_member', { p_plan: planId, p_personnel: id });
    setBusy(null);
    if (error) return notify('Eklenemedi', errorText(error));
    onDone();
  }
  return (
    <Card style={{ gap: 0, paddingVertical: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
        <View style={{ flex: 1 }}>
          <Body bold>Personel ekle</Body>
          <Muted>Eklenen kişiye davet gider, kabul edince mesaiye dahil olur.</Muted>
        </View>
        <Button title="Kapat" kind="ghost" onPress={() => setOpen(false)} />
      </View>
      {!data && <Muted>Yükleniyor…</Muted>}
      {data && list.length === 0 && <Muted>Eklenecek personel yok.</Muted>}
      {list.map((x) => (
        <View
          key={x.id}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingVertical: 8,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          }}>
          <View style={{ flex: 1 }}>
            <Body>{x.full_name}</Body>
            <Muted>{[x.department, x.title].filter(Boolean).join(' · ') || '-'}</Muted>
          </View>
          <Button title="Ekle" kind="success" loading={busy === x.id} onPress={() => add(x.id)} />
        </View>
      ))}
    </Card>
  );
}
