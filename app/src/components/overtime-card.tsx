import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { notify } from '@/lib/confirm';
import {
  OT_STATUS,
  hm,
  loadMyOvertime,
  planWhen,
  planWork,
  type OvertimeMember,
  type PlanWithMembers,
} from '@/lib/overtime';
import { errorText, supabase } from '@/lib/supabase';
import { Badge, Body, Button, Card, Muted, Section, colors } from './ui';

const OPEN = ['personel_bekliyor', 'ustabasi_bekliyor', 'yonetici_bekliyor', 'onaylandi'];
type Mine = Awaited<ReturnType<typeof loadMyOvertime>>;

/** Personel ana ekranı: mesai davetleri (kabul / ret) ve onaylı mesaide giriş / çıkış */
export function OvertimeCard({ plans, onChange }: { plans: Mine | undefined; onChange: () => void }) {
  const [busy, setBusy] = useState('');
  const now = Date.now();
  const list = (plans ?? []).filter(
    (p) =>
      (OPEN.includes(p.status) && p.mine.response === 'bekliyor' && new Date(p.end_at).getTime() > now) ||
      (p.status === 'onaylandi' &&
        p.mine.response === 'kabul' &&
        !p.mine.check_out &&
        (p.mine.check_in || new Date(p.end_at).getTime() > now)),
  );
  if (!list.length) return null;

  async function rpc(key: string, fn: string, args: Record<string, unknown>) {
    setBusy(key);
    const { error } = await supabase.rpc(fn, args);
    setBusy('');
    if (error) notify('Olmadı', errorText(error));
    onChange();
  }

  return (
    <>
      <Section>Mesai</Section>
      {list.map((p) => {
        const invite = p.mine.response === 'bekliyor';
        return (
          <Card
            key={p.id}
            style={{ gap: 8, borderLeftWidth: 4, borderLeftColor: invite ? colors.amber : colors.green }}>
            <Pressable onPress={() => router.push({ pathname: '/mesai/[id]', params: { id: String(p.id) } })}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <Body bold>{planWhen(p)}</Body>
                <Badge
                  label={invite ? 'Davet' : OT_STATUS[p.status].text}
                  color={invite ? colors.amber : colors.green}
                />
              </View>
              <Muted>
                {p.reason}
                {planWork(p) ? ` · ${planWork(p)}` : ''} · {p.personnel?.full_name}
              </Muted>
            </Pressable>
            {invite ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button
                  title="Kabul"
                  kind="success"
                  style={{ flex: 1 }}
                  loading={busy === `k${p.id}`}
                  onPress={() => rpc(`k${p.id}`, 'respond_overtime', { p_plan: p.id, p_accept: true })}
                />
                <Button
                  title="Katılamam"
                  kind="danger"
                  style={{ flex: 1 }}
                  loading={busy === `r${p.id}`}
                  onPress={() => rpc(`r${p.id}`, 'respond_overtime', { p_plan: p.id, p_accept: false })}
                />
              </View>
            ) : (
              <CheckButton
                p={p}
                m={p.mine}
                busy={busy === `c${p.id}`}
                onPress={() => rpc(`c${p.id}`, 'overtime_check', { p_plan: p.id })}
              />
            )}
          </Card>
        );
      })}
    </>
  );
}

/** Personelin mesai giriş / çıkış butonu (normal iş kaydından ayrı) */
export function CheckButton({
  p,
  m,
  busy,
  onPress,
}: {
  p: PlanWithMembers;
  m: OvertimeMember;
  busy: boolean;
  onPress: () => void;
}) {
  if (p.status !== 'onaylandi' || m.response !== 'kabul') return null;
  if (m.check_out)
    return (
      <Muted>
        Mesai giriş {hm(m.check_in)} · çıkış {hm(m.check_out)}. Postabaşı kapanışı bekleniyor.
      </Muted>
    );
  const t = Date.now();
  const opens = new Date(p.start_at).getTime() - 3600000;
  if (!m.check_in && t > new Date(p.end_at).getTime()) return <Muted>Mesaiye giriş yapılmadı.</Muted>;
  if (t < opens) return <Muted>Mesai girişi {hm(new Date(opens).toISOString())} itibarıyla açılır.</Muted>;
  return (
    <Button
      title={m.check_in ? `Mesai çıkışı yap (giriş ${hm(m.check_in)})` : 'Mesaiye giriş yap'}
      kind={m.check_in ? 'danger' : 'success'}
      big
      loading={busy}
      onPress={onPress}
    />
  );
}
