import { must } from './use-load';
import { supabase } from './supabase';
import type { ProjectStep, WorkLog } from './types';

export const STEP_SELECT = '*, products(name), projects(code, customers(name))';

export async function loadOpenWork(personnelId: number): Promise<WorkLog | null> {
  const rows = await must<WorkLog[]>(
    supabase
      .from('work_logs')
      .select(`*, project_steps(${STEP_SELECT})`)
      .eq('personnel_id', personnelId)
      .is('finished_at', null)
      .limit(1),
  );
  return rows[0] ?? null;
}

export async function loadActiveSteps(): Promise<ProjectStep[]> {
  return must<ProjectStep[]>(
    supabase
      .from('project_steps')
      .select(STEP_SELECT)
      .eq('status', 'aktif')
      .order('project_id')
      .order('product_id')
      .order('seq'),
  );
}

/** Adımları "proje · ürün" başlığına göre gruplar (sıra korunur). */
export function groupSteps(steps: ProjectStep[]): { key: string; title: string; subtitle: string; steps: ProjectStep[] }[] {
  const out: { key: string; title: string; subtitle: string; steps: ProjectStep[] }[] = [];
  for (const s of steps) {
    const key = `${s.project_id}-${s.product_id}`;
    let g = out.find((x) => x.key === key);
    if (!g) {
      g = {
        key,
        title: `${s.projects?.code ?? ''} · ${s.products?.name ?? ''}`,
        subtitle: s.projects?.customers?.name ?? '',
        steps: [],
      };
      out.push(g);
    }
    g.steps.push(s);
  }
  return out;
}

/** Fırınlama adımı mı (personel bu adımlara iş girişi yapmaz) */
export const isOvenStep = (name: string | null | undefined) => /fırınla/.test((name ?? '').toLocaleLowerCase('tr'));
