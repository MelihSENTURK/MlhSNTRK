import { supabase } from './supabase';
import { must } from './use-load';

export type StockItem = {
  material_id: number;
  name: string;
  unit: string | null;
  min_stock: number | null;
  category_id: number | null;
  category: string;
  category_order: number;
  sort_order: number;
  stock: number;
  critical: boolean;
  last_at: string | null;
};

export type PaintLine = {
  id: number;
  project_id: number;
  coat: Coat;
  material_id: number;
  material: string;
  unit: string | null;
  quantity: number;
  cans: number | null;
  can_size: number | null;
  sort_order: number;
  used: number;
  pending: number;
  dft?: number | null; // istenen kuru film kalınlığı (mikron)
  reported?: number; // personelin iş bitirirken bildirdiği kullanım
};

export type StockMove = {
  id: number;
  material_id: number;
  quantity: number;
  kind: 'giris' | 'talep' | 'duzeltme';
  doc_no: string | null;
  lot: string | null;
  expiry: string | null;
  note: string | null;
  created_at: string;
  personnel?: { full_name: string } | null;
  projects?: { code: string } | null;
};

export const COATS = ['İç astar', 'Dış astar', 'Arakat', 'Arakat 2', 'Son kat'] as const;
export type Coat = (typeof COATS)[number];

/** Personelin seçebileceği teneke miktarları */
export const CAN_STEPS = [0.25, 0.5, 0.75, 1, 2, 3];

/** 12.5 → "12,5"; tam sayılarda ondalık yazmaz */
export const num = (n: number) => (Math.round(n * 100) / 100).toLocaleString('tr-TR');

/** 0.5 → "½ teneke", 1.25 → "1¼ teneke" */
export function cansText(n: number) {
  const whole = Math.floor(n + 1e-9);
  const frac = Math.round((n - whole) * 100) / 100;
  const f = frac === 0.25 ? '¼' : frac === 0.5 ? '½' : frac === 0.75 ? '¾' : frac ? `,${String(frac).slice(2)}` : '';
  return `${whole || !f ? whole : ''}${f} teneke`;
}

export const loadStock = () =>
  must<StockItem[]>(supabase.from('v_stock').select('*').order('category_order').order('sort_order').order('name'));

export const loadPaintLines = (projectId: number) =>
  must<PaintLine[]>(
    supabase.from('v_project_paints').select('*').eq('project_id', projectId).order('sort_order').order('id'),
  );
