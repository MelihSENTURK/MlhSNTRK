import { RequestMenu } from '@/components/menu';
import { loadOverview, ProjectsOverview } from '@/components/projects-overview';
import { Button, ErrorText, Loading, Screen } from '@/components/ui';
import { router } from 'expo-router';
import { useLoad } from '@/lib/use-load';

/** Rol 2: açık projelerin adımlarını başlatır/bitirir, ekibinin taleplerini onaylar. */
export default function FormenHome() {
  const { data, loading, error, reload } = useLoad(() => loadOverview('postabasi_bekliyor'));
  if (loading && !data) return <Loading />;
  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <Button
        title={`Onay bekleyen talepler (${data?.pending ?? 0})`}
        kind={data?.pending ? 'primary' : 'ghost'}
        big
        onPress={() => router.push('/onaylar')}
      />
      {data && <ProjectsOverview data={data} />}
      <RequestMenu />
    </Screen>
  );
}
