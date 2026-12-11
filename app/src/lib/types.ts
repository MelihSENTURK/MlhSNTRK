export type Role = 1 | 2 | 3 | 4;

export const ROLE_NAMES: Record<Role, string> = {
  1: 'Yönetici',
  2: 'Postabaşı',
  3: 'Personel',
  4: 'Ustabaşı',
};

/** Yönetici ve ustabaşı: ustabaşı yöneticinin ekranlarını görür (proje, personel ve şablon yönetimi hariç). */
export const isManager = (role?: Role | null) => role === 1 || role === 4;

export type Personnel = {
  id: number;
  email: string | null;
  full_name: string;
  department: string | null;
  title: string | null;
  role: Role;
  supervisor_id: number | null;
  shift: number | null;
  is_active: boolean;
  annual_leave_days?: number;
  team_id?: number | null;
  phone?: string | null;
  birth_year?: number | null;
};

/** İlk girişte doldurulan kayıt formu; yönetici onaylayınca personel kaydı oluşur (ekran 27 / 28). */
export type Registration = {
  id: number;
  email: string;
  full_name: string;
  phone: string | null;
  birth_year: number | null;
  department: string | null;
  note: string | null;
  status: 'bekliyor' | 'onaylandi' | 'reddedildi';
  reject_reason: string | null;
  personnel_id: number | null;
  created_at: string;
};

export type Project = {
  id: number;
  code: string;
  customer_id: number | null;
  marking: string | null;
  p_type: string | null;
  plan_start: string | null;
  plan_finish: string | null;
  status: 'acik' | 'tamamlandi' | 'iptal';
  customers?: { name: string } | null;
};

export type StepStatus = 'bekliyor' | 'aktif' | 'bitti';

export type ProjectStep = {
  id: number;
  project_id: number;
  product_id: number;
  seq: number;
  name: string;
  coat_name: string | null;
  group_id: number | null;
  planned_minutes: number;
  extra_minutes?: number; // postabaşının verdiği ek süre (+1/+2/+3 sa)
  status: StepStatus;
  started_at: string | null;
  finished_at: string | null;
  products?: { name: string } | null;
  projects?: { code: string; customers?: { name: string } | null } | null;
};

export type WorkLog = {
  id: number;
  personnel_id: number;
  project_step_id: number;
  started_at: string;
  finished_at: string | null;
  project_steps?: ProjectStep | null;
};

export type RequestStatus = 'postabasi_bekliyor' | 'ustabasi_bekliyor' | 'yonetici_bekliyor' | 'onaylandi' | 'reddedildi' | 'iptal';

export const REQUEST_STATUS_TEXT: Record<RequestStatus, string> = {
  postabasi_bekliyor: 'Postabaşı onayı bekliyor',
  ustabasi_bekliyor: 'Ustabaşı onayı bekliyor',
  yonetici_bekliyor: 'Yönetici onayı bekliyor',
  onaylandi: 'Onaylandı',
  reddedildi: 'Reddedildi',
  iptal: 'İptal edildi',
};

export type MaterialRequest = {
  id: number;
  requester_id: number;
  project_id: number | null;
  material_id?: number | null;
  material_text: string | null;
  quantity: number | null;
  cans?: number | null;
  project_paint_id?: number | null;
  unit: string | null;
  note: string | null;
  status: RequestStatus;
  reject_reason: string | null;
  foreman_id?: number | null;
  ustabasi_id?: number | null;
  seen_at?: string | null;
  foreman_seen_at?: string | null;
  admin_at?: string | null;
  created_at: string;
  personnel?: { full_name: string } | null;
  projects?: { code: string } | null;
};

export type LeaveRequest = {
  id: number;
  requester_id: number;
  leave_type: string;
  start_at: string;
  end_at: string;
  note: string | null;
  status: RequestStatus;
  reject_reason: string | null;
  foreman_id?: number | null;
  ustabasi_id?: number | null;
  seen_at?: string | null;
  foreman_seen_at?: string | null;
  admin_at?: string | null;
  created_at: string;
  personnel?: { full_name: string } | null;
};
