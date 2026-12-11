import { router } from 'expo-router';
import { View } from 'react-native';

import { RequestMenu } from '@/components/menu';
import { loadOverview, PendingButtons, ProjectsOverview } from '@/components/projects-overview';
import { Button, ErrorText, Loading, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { loadStock } from '@/lib/stock';
import { supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/use-load';

/**
 * Rol 1 (yönetici): her şeyi yönetir; ustabaşının onayladığı talepler buraya düşer.
 * Rol 4 (ustabaşı): aynı ekran; postabaşının onayladıkları ona düşer. Yeni proje, personel ve adım şablonları yok.
 */
export default function YoneticiHome() {
  const { me } = useAuth();
  const admin = me?.role === 1;
  const { data, loading, error, reload } = useLoad(async () => {
    if (!me) return null;
    const [o, stock, regs] = await Promise.all([
      loadOverview(me.role, me.id),
      loadStock().catch(() => []),
      me.role === 1
        ? supabase.from('registration_requests').select('id').eq('status', 'bekliyor').then((r) => r.data ?? [])
        : Promise.resolve([]),
    ]);
    return { ...o, criticalStock: stock.filter((s) => s.critical).length, pendingRegistrations: regs.length };
  }, [me?.id, me?.role]);
  if (loading && !data) return <Loading />;
  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      {!!data?.pendingRegistrations && (
        <Button
          title={`Yeni kayıt onayı bekleyen (${data.pendingRegistrations})`}
          big
          onPress={() => router.push('/kayitlar')}
        />
      )}
      <PendingButtons data={data} role={me?.role} />
      {admin && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            title="+ Yeni proje"
            kind="secondary"
            style={{ flex: 1 }}
            onPress={() => router.push('/yeni-proje')}
          />
          <Button title="Personel" kind="secondary" style={{ flex: 1 }} onPress={() => router.push('/personeller')} />
        </View>
      )}
      {admin && !data?.pendingRegistrations && (
        <Button title="Kayıt başvuruları" kind="ghost" onPress={() => router.push('/kayitlar')} />
      )}
      <StockButton critical={data?.criticalStock} />
      <Button
        title="Vardiyalar ve günlük çalışma saatleri"
        kind="secondary"
        onPress={() => router.push('/vardiyalar')}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          title="Vardiya raporları"
          kind="secondary"
          style={{ flex: 1 }}
          onPress={() => router.push('/raporlar')}
        />
        <Button title="Ekip raporu" kind="secondary" style={{ flex: 1 }} onPress={() => router.push('/ekibim')} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Mesai raporu" kind="secondary" style={{ flex: 1 }} onPress={() => router.push('/mesai-rapor')} />
        {admin && (
          <Button
            title="Ekipler ve tatiller"
            kind="secondary"
            style={{ flex: 1 }}
            onPress={() => router.push('/ekipler')}
          />
        )}
      </View>
      {admin && <Button title="Adım şablonları" kind="ghost" onPress={() => router.push('/sablonlar')} />}
      {data && <ProjectsOverview data={data} />}
      <RequestMenu accountOnly={admin} />
    </Screen>
  );
}

/** Stok ekranı: kritik stok varsa turuncu ve sayılı */
function StockButton({ critical }: { critical?: number }) {
  return critical ? (
    <Button title={`Stok · kritik stok (${critical})`} big onPress={() => router.push('/stok')} />
  ) : (
    <Button title="Stok ve depo girişi" kind="secondary" onPress={() => router.push('/stok')} />
  );
}
