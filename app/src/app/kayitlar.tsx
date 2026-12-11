import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Body, Button, Card, Chip, Empty, ErrorText, Field, Loading, Muted, Screen, Section, colors } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { formatDateTime } from '@/lib/format';
import { loadTeams, shiftName, teamShift, type TeamInfo } from '@/lib/shifts';
import { errorText, supabase } from '@/lib/supabase';
import { ROLE_NAMES, type Personnel, type Registration, type Role } from '@/lib/types';
import { must, useLoad } from '@/lib/use-load';

const YEAR = new Date().getFullYear();

/**
 * Ekran 28 (yönetici): ilk girişte kayıt formu dolduranlar. Yönetici yetki, bölüm, postabaşı ve ekip seçip onaylar;
 * personel kaydı oluşur ve kişinin telefonu otomatik içeri girer. Reddedilirse kişi gerekçeyi görür.
 */
export default function Kayitlar() {
  const [past, setPast] = useState(false);
  const { data, loading, error, reload } = useLoad(async () => {
    const [list, foremen, teams] = await Promise.all([
      must<Registration[]>(
        supabase
          .from('registration_requests')
          .select('*')
          .in('status', past ? ['onaylandi', 'reddedildi'] : ['bekliyor'])
          .order('created_at', { ascending: false })
          .limit(50),
      ),
      must<Personnel[]>(supabase.from('personnel').select('*').eq('role', 2).eq('is_active', true).order('full_name')),
      loadTeams(),
    ]);
    return { list, foremen, teams };
  }, [past]);

  if (loading && !data) return <Loading />;
  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Onay bekleyen" selected={!past} onPress={() => setPast(false)} />
        <Chip label="Sonuçlananlar" selected={past} onPress={() => setPast(true)} />
      </View>
      <ErrorText>{error}</ErrorText>
      {data?.list.length === 0 && <Empty>{past ? 'Sonuçlanan kayıt yok' : 'Onay bekleyen kayıt yok'}</Empty>}
      {data?.list.map((r) =>
        r.status === 'bekliyor' ? (
          <PendingCard key={r.id} r={r} foremen={data.foremen} teams={data.teams} onDone={reload} />
        ) : (
          <Card key={r.id} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Body bold>{r.full_name}</Body>
              <Badge
                label={r.status === 'onaylandi' ? 'Onaylandı' : 'Reddedildi'}
                color={r.status === 'onaylandi' ? colors.green : colors.red}
              />
            </View>
            <Info r={r} />
            {!!r.reject_reason && <Muted>Gerekçe: {r.reject_reason}</Muted>}
            {r.personnel_id && (
              <Button
                title="Personel bilgilerini aç"
                kind="ghost"
                onPress={() => router.push({ pathname: '/personel-duzenle', params: { id: String(r.personnel_id) } })}
              />
            )}
          </Card>
        ),
      )}
    </Screen>
  );
}

function Info({ r }: { r: Registration }) {
  return (
    <>
      <Muted>{r.email}</Muted>
      <Muted>
        {[r.phone, r.department, r.birth_year ? `${r.birth_year} (${YEAR - r.birth_year} yaş)` : null]
          .filter(Boolean)
          .join(' · ')}
      </Muted>
      {!!r.note && <Body>“{r.note}”</Body>}
      <Muted>Başvuru: {formatDateTime(r.created_at)}</Muted>
    </>
  );
}

function PendingCard({
  r,
  foremen,
  teams,
  onDone,
}: {
  r: Registration;
  foremen: Personnel[];
  teams: TeamInfo;
  onDone: () => void;
}) {
  const [role, setRole] = useState<Role>(3);
  const [department, setDepartment] = useState(r.department ?? '');
  const [supervisor, setSupervisor] = useState<number | null>(null);
  const [team, setTeam] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function approve() {
    if (!(await confirm('Kaydı onayla', `${r.full_name} ${ROLE_NAMES[role]} olarak eklensin mi?`, 'Onayla'))) return;
    setBusy(true);
    setErr('');
    const { error } = await supabase.rpc('approve_registration', {
      p_id: r.id,
      p_role: role,
      p_department: department.trim() || null,
      p_supervisor_id: role === 3 ? supervisor : null,
      p_team_id: team,
    });
    setBusy(false);
    if (error) setErr(errorText(error));
    else onDone();
  }

  async function reject() {
    setBusy(true);
    setErr('');
    const { error } = await supabase.rpc('reject_registration', { p_id: r.id, p_reason: reason.trim() || null });
    setBusy(false);
    if (error) setErr(errorText(error));
    else onDone();
  }

  return (
    <Card style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Body bold>{r.full_name}</Body>
        <Badge label="Onay bekliyor" color={colors.amber} />
      </View>
      <Info r={r} />

      <Section>Yetki</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {([3, 2, 4, 1] as Role[]).map((x) => (
          <Chip key={x} label={ROLE_NAMES[x]} selected={role === x} onPress={() => setRole(x)} />
        ))}
      </View>
      <Field label="Bölüm" value={department} onChangeText={setDepartment} />
      {role === 3 && (
        <>
          <Section>Postabaşı</Section>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Herhangi biri" selected={supervisor === null} onPress={() => setSupervisor(null)} />
            {foremen.map((f) => (
              <Chip key={f.id} label={f.full_name} selected={supervisor === f.id} onPress={() => setSupervisor(f.id)} />
            ))}
          </View>
        </>
      )}
      <Section>Ekip</Section>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Ekipsiz" selected={team === null} onPress={() => setTeam(null)} />
        {teams.teams.map((t) => (
          <Chip
            key={t.id}
            label={`${t.name} · ${shiftName(teamShift(t, new Date(), teams.anchor))}`}
            selected={team === t.id}
            onPress={() => setTeam(t.id)}
          />
        ))}
      </View>

      <ErrorText>{err}</ErrorText>
      {rejecting ? (
        <>
          <Field label="Red gerekçesi (kişi görür, isteğe bağlı)" value={reason} onChangeText={setReason} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Vazgeç" kind="ghost" style={{ flex: 1 }} onPress={() => setRejecting(false)} />
            <Button title="Reddet" kind="danger" style={{ flex: 1 }} loading={busy} onPress={reject} />
          </View>
        </>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Reddet" kind="ghost" style={{ flex: 1 }} onPress={() => setRejecting(true)} />
          <Button title="Onayla" kind="success" style={{ flex: 2 }} loading={busy} onPress={approve} />
        </View>
      )}
    </Card>
  );
}
