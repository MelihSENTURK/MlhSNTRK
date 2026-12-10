import { RequestSections } from '@/components/menu';
import { Screen } from '@/components/ui';

/** Talepler (26): malzeme ve izin talepleri, mesailerim ve geçmiş. Ana ekranlardaki "Talepler (N)" butonuyla açılır. */
export default function Talepler() {
  return (
    <Screen>
      <RequestSections />
    </Screen>
  );
}
