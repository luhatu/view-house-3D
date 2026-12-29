import type { Plan } from '../types/app';
import { bounds, clonePlan, levelsOf, validPlan } from './plan';

export const SAVED_PLANS_KEY = 'canho3d.plans.v1';

export interface SavedPlanEntry {
  id: string;
  name: string;
  updatedAt: number;
  levelCount: number;
  widthM: number;
  depthM: number;
  plan: Plan;
}

export function loadSavedPlans(): SavedPlanEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_PLANS_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (e): e is SavedPlanEntry =>
        !!e &&
        typeof e.id === 'string' &&
        typeof e.name === 'string' &&
        typeof e.updatedAt === 'number' &&
        validPlan(e.plan),
    );
  } catch {
    return [];
  }
}

function persistSavedPlans(list: SavedPlanEntry[]): boolean {
  try {
    localStorage.setItem(SAVED_PLANS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function savePlanToLibrary(
  plan: Plan,
  customName?: string,
  existingId?: string,
): { ok: boolean; list: SavedPlanEntry[]; entry?: SavedPlanEntry } {
  const list = loadSavedPlans();
  const cleanName = (customName || plan.name || 'Mặt bằng mới').trim();
  const copy = clonePlan(plan);
  copy.name = cleanName;
  const b = bounds(copy);
  const entry: SavedPlanEntry = {
    id: existingId || `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    updatedAt: Date.now(),
    levelCount: levelsOf(copy).length,
    widthM: +(b.x1 - b.x0).toFixed(1),
    depthM: +(b.z1 - b.z0).toFixed(1),
    plan: copy,
  };
  const next = existingId
    ? list.map((it) => (it.id === existingId ? entry : it))
    : [entry, ...list.filter((it) => it.name !== cleanName)].slice(0, 24);
  const ok = persistSavedPlans(next);
  return { ok, list: ok ? next : list, entry: ok ? entry : undefined };
}

export function deleteSavedPlan(id: string): SavedPlanEntry[] {
  const next = loadSavedPlans().filter((it) => it.id !== id);
  persistSavedPlans(next);
  return next;
}

export function renameSavedPlan(id: string, newName: string): SavedPlanEntry[] {
  const cleanName = newName.trim();
  if (!cleanName) return loadSavedPlans();
  const next = loadSavedPlans().map((it) => {
    if (it.id !== id) return it;
    const copy = clonePlan(it.plan);
    copy.name = cleanName;
    return {
      ...it,
      name: cleanName,
      updatedAt: Date.now(),
      plan: copy,
    };
  });
  persistSavedPlans(next);
  return next;
}

