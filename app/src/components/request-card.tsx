import { View } from 'react-native';

import { formatDate, formatDateTime } from '@/lib/format';
import { cansText, num } from '@/lib/stock';
import { REQUEST_STATUS_TEXT, type LeaveRequest, type MaterialRequest, type RequestStatus } from '@/lib/types';
import { Badge, Body, Card, Muted, colors } from './ui';

const STATUS_COLOR: Record<RequestStatus, string> = {
  postabasi_bekliyor: colors.amber,
  ustabasi_bekliyor: colors.amber,
  yonetici_bekliyor: colors.amber,
  onaylandi: colors.green,
  reddedildi: colors.red,
  iptal: colors.muted,
};

export type AnyRequest = ({ kind: 'malzeme' } & MaterialRequest) | ({ kind: 'izin' } & LeaveRequest);

export function RequestCard({
  r,
  children,
  showName,
}: {
  r: AnyRequest;
  children?: React.ReactNode;
  showName?: boolean;
}) {
  return (
    <Card style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <Body bold>
          {r.kind === 'malzeme'
            ? `${r.material_text} · ${r.cans ? `${cansText(r.cans)} = ` : ''}${num(r.quantity ?? 0)} ${r.unit ?? ''}`
            : r.leave_type}
        </Body>
        <Badge label={REQUEST_STATUS_TEXT[r.status]} color={STATUS_COLOR[r.status]} />
      </View>
      {showName && <Muted>{r.personnel?.full_name}</Muted>}
      {r.kind === 'malzeme' ? (
        r.projects?.code ? (
          <Muted>Proje: {r.projects.code}</Muted>
        ) : null
      ) : (
        <Muted>
          {r.leave_type === 'Saatlik izin'
            ? `${formatDateTime(r.start_at)} - ${formatDateTime(r.end_at).slice(11)}`
            : `${formatDate(r.start_at)} - ${formatDate(r.end_at)}`}
        </Muted>
      )}
      {!!r.note && <Body>{r.note}</Body>}
      {!!r.reject_reason && <Muted>Red sebebi: {r.reject_reason}</Muted>}
      <Muted>Talep tarihi: {formatDateTime(r.created_at)}</Muted>
      {children}
    </Card>
  );
}
