import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Badge, Body, Button, Card, Chip, ErrorText, Field, Loading, Muted, Screen, Section, colors } from '@/components/ui';
import { formatDate, formatDateTime } from '@/lib/format';
import { ANNUAL, fmtDays, leaveDays, loadBalances, remaining, type LeaveBalance } from '@/lib/leave';
import { errorText, supabase } from '@/lib/supabase';
import { loadTeams, shiftName, teamShift } from '@/lib/shifts';
import { REQUEST_STATUS_TEXT, ROLE_NAMES, type LeaveRequest, type Personnel, type Role } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

/** Rol 1: personel ekleme / düzenleme. */
export default function PersonelDuzenle() {
  const { id, sekme } = useLocalSearchParams<{ id?: string; sekme?: string }>();
  const editing = !!id;
  const [tab, setTab] = useState<'bilgi' | 'izin'>(sekme === 'izin' ? 'izin' : 'bilgi');
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    department: '',
    title: '',
    role: 3 as Role,
    supervisor_id: null as number | null,
    shift: null as number | null,
    team_id: null as number | null,
    is_active: true,
    annual_leave_days: '14',
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const { data, loading } = useLoad(async () => {
    const [all, teams] = await Promise.all([
      must<Personnel[]>(supabase.from('personnel').select('*').order('full_name')),
      loadTeams(),
    ]);
    if (!id) return { all, teams, current: null, leaves: [] as LeaveRequest[], balance: undefined };
    const [leaves, balances] = await Promise.all([
      must<LeaveRequest[]>(supabase.from('leave_requests').select('*').eq('requester_id', Number(id)).order('start_at', { ascending: false })),
      loadBalances([Number(id)]),
    ]);
    return { all, teams, current: all.find((p) => p.id === Number(id)) ?? null, leaves, balance: balances.get(Number(id)) };
  }, [id]);

  useEffect(() => {
    const c = data?.current;
    if (c) {
      setForm({
        full_name: c.full_name,
        email: c.email ?? '',
        phone: c.phone ?? '',
        department: c.department ?? '',
        title: c.title ?? '',
        role: c.role,
        supervisor_id: c.supervisor_id,
        shift: c.shift,
        team_id: c.team_id ?? null,
        is_active: c.is_active,
        annual_leave_days: String(c.annual_leave_days ?? 14),
      });
    }
  }, [data?.current]);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setErr('');
    if (!form.full_name.trim()) return setErr('Adı yazın');
    const email = form.email.trim().toLowerCase();
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return setErr('Mail adresi geçersiz');
    const leaveDaysNum = Number(form.annual_leave_days.replace(',', '.'));
    if (!form.annual_leave_days.trim() || !(leaveDaysNum >= 0)) return setErr('Yıllık izin hakkını gün olarak yazın');
    const row = {
      full_name: form.full_name.trim(),
      email: email || null,
      phone: form.phone.trim() || null,
      department: form.department.trim() || null,
      title: form.title.trim() || null,
      role: form.role,
      supervisor_id: form.role === 3 ? form.supervisor_id : null,
      shift: form.shift,
      team_id: form.team_id,
      is_active: form.is_active,
      annual_leave_days: leaveDaysNum,
    };
    setBusy(true);
    const { error } = editing
      ? await supabase.from('personnel').update(row).eq('id', Number(id))
      : await supabase.from('personnel').insert(row);
    setBusy(false);
    if (error) setErr(errorText(error).includes('duplicate') ? 'Bu mail adresi başka bir personelde kayıtlı' : errorText(error));
    else router.back();
  }

  if (loading && !data) return <Loading />;
  const foremen = (data?.all ?? []).filter((p) => p.role === 2 && p.is_active);

  return (
    <Screen>
      <Stack.Screen options={{ title: editing ? `#${id} ${form.full_name}` : 'Yeni Personel' }} />
      {editing && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Chip label="Bilgiler" selected={tab === 'bilgi'} onPress={() => setTab('bilgi')} />
          <Chip label="İzin" selected={tab === 'izin'} onPress={() => setTab('izin')} />
        </View>
      )}
      {tab === 'izin' ? (
        <LeaveTab
          value={form.annual_leave_days}
          onChange={(v) => set('annual_leave_days', v)}
          balance={data?.balance}
          leaves={data?.leaves ?? []}
        />
      ) : (
        <>
      <Field label="Ad Soyad" value={form.full_name} onChangeText={(v) => set('full_name', v)} />
      <Field
        label="Mail adresi (giriş için)"
        value={form.email}
        onChangeText={(v) => set('email', v)}
        autoCapitalize="none"
        keyboardType="email-address"
        placeholder="Boş bırakılırsa giriş yapamaz"
      />
      <Field
        label={`Telefon${data?.current?.birth_year ? ` · doğum yılı ${data.current.birth_year} (${new Date().getFullYear() - data.current.birth_year} yaş)` : ''}`}
        value={form.phone}
        onChangeText={(v) => set('phone', v)}
        keyboardType="phone-pad"
      />
      <Field label="Departman" value={form.department} onChangeText={(v) => set('department', v)} placeholder="Boya, Kalite, Mekanik..." />
      <Field
        label="Görev / ekip (hangi malzemeleri göreceğini belirler)"
        value={form.title}
        onChangeText={(v) => set('title', v)}
        placeholder="Boyacı, Rötuş..."
      />

      <Section>Yetki</Section>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([1, 4, 2, 3] as Role[]).map((r) => (
          <Chip key={r} label={`${r} · ${ROLE_NAMES[r]}`} selected={form.role === r} onPress={() => set('role', r)} />
        ))}
      </View>

      {form.role === 3 && (
        <>
          <Section>Postabaşı (talepleri onaylayan)</Section>
          {foremen.length === 0 && <Muted>Henüz postabaşı yetkisinde kimse yok.</Muted>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Herhangi biri" selected={form.supervisor_id === null} onPress={() => set('supervisor_id', null)} />
            {foremen.map((f) => (
              <Chip key={f.id} label={f.full_name} selected={form.supervisor_id === f.id} onPress={() => set('supervisor_id', f.id)} />
            ))}
          </View>
        </>
      )}

      <Section>Ekip (vardiyası ekibe göre her hafta belirlenir)</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Ekipsiz" selected={form.team_id === null} onPress={() => set('team_id', null)} />
        {data?.teams.teams.map((t) => (
          <Chip
            key={t.id}
            label={`${t.name} · bu hafta ${shiftName(teamShift(t, new Date(), data.teams.anchor))}`}
            selected={form.team_id === t.id}
            onPress={() => set('team_id', t.id)}
          />
        ))}
      </View>

      <Section>Durum</Section>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Aktif" selected={form.is_active} onPress={() => set('is_active', true)} />
        <Chip label="Pasif" selected={!form.is_active} onPress={() => set('is_active', false)} />
      </View>

        </>
      )}
      <ErrorText>{err}</ErrorText>
      <Button title="Kaydet" big loading={busy} onPress={save} />
    </Screen>
  );
}

const STATUS_COLOR: Record<string, string> = {
  postabasi_bekliyor: colors.amber,
  ustabasi_bekliyor: colors.amber,
  yonetici_bekliyor: colors.amber,
  onaylandi: colors.green,
  reddedildi: colors.red,
  iptal: colors.muted,
};

function LeaveTab({
  value,
  onChange,
  balance,
  leaves,
}: {
  value: string;
  onChange: (v: string) => void;
  balance?: LeaveBalance;
  leaves: LeaveRequest[];
}) {
  const year = new Date().getFullYear();
  const thisYear = leaves.filter((l) => new Date(l.start_at).getFullYear() === year);
  const older = leaves.length - thisYear.length;
  const left = balance ? remaining(balance) : null;
  return (
    <>
      <Field
        label={`Yıllık izin hakkı (${year}, gün)`}
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        placeholder="14"
      />
      <Muted>Değiştirdikten sonra aşağıdan Kaydet'e basın. Pazar günleri izinden düşülmez.</Muted>
      {balance && left !== null && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Stat label="Kullanılan" value={fmtDays(balance.used)} color={colors.text} />
          <Stat label="Onay bekleyen" value={fmtDays(balance.pending)} color={colors.amber} />
          <Stat label="Kalan" value={fmtDays(left)} color={left < 0 ? colors.red : colors.green} />
        </View>
      )}
      <Section>{year} izinleri</Section>
      {thisYear.length === 0 && <Muted>Bu yıl izin talebi yok.</Muted>}
      {thisYear.map((l) => (
        <Card key={l.id} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <Body bold>
              {l.leave_type}
              {l.leave_type === ANNUAL ? ` · ${fmtDays(leaveDays(l.start_at, l.end_at))}` : ''}
            </Body>
            <Badge label={REQUEST_STATUS_TEXT[l.status]} color={STATUS_COLOR[l.status]} />
          </View>
          <Muted>
            {l.leave_type === 'Saatlik izin'
              ? `${formatDateTime(l.start_at)} - ${formatDateTime(l.end_at).slice(11)}`
              : `${formatDate(l.start_at)} - ${formatDate(l.end_at)}`}
          </Muted>
          {!!l.note && <Muted>{l.note}</Muted>}
          {!!l.reject_reason && <Muted>Red sebebi: {l.reject_reason}</Muted>}
        </Card>
      ))}
      {older > 0 && <Muted>Önceki yıllarda {older} izin kaydı var.</Muted>}
    </>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <Card style={{ flex: 1, alignItems: 'center', gap: 2, paddingVertical: 10 }}>
      <Muted>{label}</Muted>
      <Body bold>
        <Text style={{ color, fontSize: 18 }}>{value}</Text>
      </Body>
    </Card>
  );
}
