import { router } from 'expo-router';

import { RequestMenu } from '@/components/menu';
import { loadOverview, PendingButtons, ProjectsOverview } from '@/components/projects-overview';
import { Button, ErrorText, Loading, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/use-load';

/** Rol 2: açık projelerin adımlarını başlatır/bitirir, ekibinin taleplerini onaylar. */
export default function FormenHome() {
  const { me } = useAuth();
  const { data, loading, error, reload } = useLoad(async () => (me ? loadOverview(2, me.id) : null), [me?.id]);
  if (loading && !data) return <Loading />;
  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      <PendingButtons data={data} role={2} />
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
