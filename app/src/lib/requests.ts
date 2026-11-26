import type { AnyRequest } from '@/components/request-card';
import { supabase } from './supabase';
import type { LeaveRequest, MaterialRequest, RequestStatus } from './types';
import { must } from './use-load';

/** Malzeme ve izin taleplerini tek listede, yeniden eskiye döndürür. */
export async function loadRequests(filter: { requesterId?: number; foremanId?: number; status?: RequestStatus }): Promise<AnyRequest[]> {
  let m = supabase
    .from('material_requests')
    .select('*, personnel!material_requests_requester_id_fkey(full_name), projects(code)')
    .order('created_at', { ascending: false })
    .limit(100);
  let l = supabase
    .from('leave_requests')
    .select('*, personnel!leave_requests_requester_id_fkey(full_name)')
    .order('created_at', { ascending: false })
    .limit(100);
  if (filter.requesterId) {
    m = m.eq('requester_id', filter.requesterId);
    l = l.eq('requester_id', filter.requesterId);
  }
  if (filter.foremanId) {
    m = m.eq('foreman_id', filter.foremanId).neq('requester_id', filter.foremanId);
    l = l.eq('foreman_id', filter.foremanId).neq('requester_id', filter.foremanId);
  }
  if (filter.status) {
    m = m.eq('status', filter.status);
    l = l.eq('status', filter.status);
  }
  const [mr, lr] = await Promise.all([must<MaterialRequest[]>(m), must<LeaveRequest[]>(l)]);
  return [
    ...mr.map((r) => ({ ...r, kind: 'malzeme' as const })),
    ...lr.map((r) => ({ ...r, kind: 'izin' as const })),
  ].sort((a, b) => b.created_at.localeCompare(a.created_at));
}
