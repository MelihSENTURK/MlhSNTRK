import { isOvenStep } from './queries';
import { num, type Coat } from './stock';
import { supabase } from './supabase';
import { must } from './use-load';

/** Projede bir kat için istenen boya ve teknik bilgileri */
export type PaintInfo = {
  id: number;
  coat: Coat;
  material_id: number;
  material: string;
  unit: string | null;
  brand: string | null;
  color: string | null;
  volume_solids: number | null;
  mix_ratio_vol: string | null;
  mix_ratio_weight: string | null;
  tech_note: string | null;
  dft: number | null;
  quantity: number;
  cans: number | null;
};

export const loadPaintInfo = (projectId: number) =>
  must<PaintInfo[]>(supabase.rpc('project_paint_info', { p_project: projectId }));

/** Adımın hangi boya katına ait olduğu (kat adından, yoksa adım grubundan). Fırınlama ve kontrol adımları boya adımı değildir. */
export function coatForStep(s: { name: string; coat_name?: string | null; group_id?: number | null }): Coat | null {
  if (isOvenStep(s.name) || /kontrol|ölçüm/.test(s.name.toLocaleLowerCase('tr'))) return null;
  const c = (s.coat_name ?? '').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
  if (c.startsWith('iç astar')) return 'İç astar';
  if (c.includes('astar')) return 'Dış astar';
  if (c.startsWith('arakat 2') || c.startsWith('arakat2')) return 'Arakat 2';
  if (c.startsWith('arakat')) return 'Arakat';
  if (c.startsWith('sonkat') || c.startsWith('son kat')) return 'Son kat';
  const byGroup: Record<number, Coat> = { 4: 'İç astar', 5: 'Arakat', 6: 'Arakat 2', 9: 'Son kat' };
  return (s.group_id && byGroup[s.group_id]) || null;
}

/** Yaş film kalınlığı (mikron) = kuru film × 100 / hacimce katı madde % */
export const wft = (p: { dft: number | null; volume_solids: number | null }) =>
  p.dft && p.volume_solids ? Math.round((Number(p.dft) * 100) / Number(p.volume_solids)) : null;

/** Kısa özet: "Hempel Multi 500 · Gri · 120 µm DFT" */
export const paintSummary = (p: PaintInfo) =>
  [p.brand, p.material, p.color, p.dft ? `${num(Number(p.dft))} µm DFT` : null].filter(Boolean).join(' · ');
