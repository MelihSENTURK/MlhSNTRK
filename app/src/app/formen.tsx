import { router } from 'expo-router';

import { RequestMenu } from '@/components/menu';
import { loadOverview, PendingButtons, ProjectsOverview } from '@/components/projects-overview';
import { Button, ErrorText, Loading, Screen } from '@/components/ui';
import { useLoad } from '@/lib/use-load';

/** Rol 2: açık projelerin adımlarını başlatır/bitirir, ekibinin taleplerini onaylar. */
export default function FormenHome() {
  const { data, loading, error, reload } = useLoad(() => loadOverview('postabasi_bekliyor'));
  if (loading && !data) return <Loading />;
  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <PendingButtons data={data} />
      <Button
        title="Ekibim: verim, çalışma saatleri, izinler"
        kind="secondary"
        onPress={() => router.push('/ekibim')}
      />
      {data && <ProjectsOverview data={data} />}
      <RequestMenu />
    </Screen>
  );
}
