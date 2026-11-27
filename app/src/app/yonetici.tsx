import { router } from 'expo-router';
import { View } from 'react-native';

import { RequestMenu } from '@/components/menu';
import { loadOverview, ProjectsOverview } from '@/components/projects-overview';
import { Button, ErrorText, Loading, Screen } from '@/components/ui';
import { useLoad } from '@/lib/use-load';

/** Rol 1: her şeyi yönetir; postabaşının onayladığı talepler buraya düşer. */
export default function YoneticiHome() {
  const { data, loading, error, reload } = useLoad(() => loadOverview('yonetici_bekliyor'));
  if (loading && !data) return <Loading />;
  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <View style={{ gap: 10 }}>
        <Button
          title={`Malzeme onayı bekleyen (${data?.pendingMaterial ?? 0})`}
          kind={data?.pendingMaterial ? 'primary' : 'ghost'}
          big
          onPress={() => router.push({ pathname: '/onaylar', params: { tur: 'malzeme' } })}
        />
        <Button
          title={`İzin onayı bekleyen (${data?.pendingLeave ?? 0})`}
          kind={data?.pendingLeave ? 'primary' : 'ghost'}
          big
          onPress={() => router.push({ pathname: '/onaylar', params: { tur: 'izin' } })}
        />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="+ Yeni proje" kind="secondary" style={{ flex: 1 }} onPress={() => router.push('/yeni-proje')} />
        <Button title="Personel" kind="secondary" style={{ flex: 1 }} onPress={() => router.push('/personeller')} />
      </View>
      <Button title="Vardiyalar ve günlük çalışma saatleri" kind="secondary" onPress={() => router.push('/vardiyalar')} />
      <Button title="Adım şablonları" kind="ghost" onPress={() => router.push('/sablonlar')} />
      {data && <ProjectsOverview data={data} />}
      <RequestMenu accountOnly />
    </Screen>
  );
}
