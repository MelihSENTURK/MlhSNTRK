import { RequestCard } from '@/components/request-card';
import { Empty, ErrorText, Loading, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { loadRequests } from '@/lib/requests';
import { useLoad } from '@/lib/use-load';

export default function Taleplerim() {
  const { me } = useAuth();
  const { data, loading, error, reload } = useLoad(
    async () => (me ? loadRequests({ requesterId: me.id }) : null),
    [me?.id],
  );
  if (loading && !data) return <Loading />;
  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <ErrorText>{error}</ErrorText>
      {data?.length === 0 && <Empty>Henüz talebiniz yok.</Empty>}
      {data?.map((r) => <RequestCard key={`${r.kind}-${r.id}`} r={r} />)}
    </Screen>
  );
}
