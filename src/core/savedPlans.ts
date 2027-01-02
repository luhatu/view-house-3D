import type { Plan } from '../types/app';
import { bounds, clonePlan, levelsOf, validPlan } from './plan';

export const SAVED_PLANS_KEY = 'canho3d.plans.v1';
export const LAST_PLAN_ID_KEY = 'canho3d.lastPlanId.v1';
export const MAX_SAVED_PLANS = 24;

export interface SavedPlanEntry {
  id: string;
  name: string;
  updatedAt: number;
  levelCount: number;
  widthM: number;
  depthM: number;
  plan: Plan;
}

export type SavePlanFailure = 'full' | 'quota';

export interface SavePlanResult {
  ok: boolean;
  reason?: SavePlanFailure;
  list: SavedPlanEntry[];
  entry?: SavedPlanEntry;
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

export function loadLastPlanId(): string | null {
  try {
    const v = localStorage.getItem(LAST_PLAN_ID_KEY);
    return v && v.trim() ? v : null;
  } catch {
    return null;
  }
}

export function saveLastPlanId(id: string | null): void {
  try {
    if (id) localStorage.setItem(LAST_PLAN_ID_KEY, id);
    else localStorage.removeItem(LAST_PLAN_ID_KEY);
  } catch {
    // ignore storage errors
  }
}

export function findSavedPlanByName(list: SavedPlanEntry[], name: string): SavedPlanEntry | undefined {
  const target = name.trim().toLowerCase();
  if (!target) return undefined;
  return list.find((it) => it.name.trim().toLowerCase() === target);
}

export function makeUniquePlanName(list: SavedPlanEntry[], baseName: string): string {
  const base = (baseName || 'Dự án mới').trim();
  if (!findSavedPlanByName(list, base)) return base;
  let n = 2;
  while (n < 999) {
    const candidate = `${base} (${n})`;
    if (!findSavedPlanByName(list, candidate)) return candidate;
    n++;
  }
  return `${base} (${Date.now().toString(36)})`;
}

function persistSavedPlans(list: SavedPlanEntry[]): boolean {
  try {
    localStorage.setItem(SAVED_PLANS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

/**
 * Saves or updates a project in localStorage (`canho3d.plans.v1`).
 * - When `existingId` matches an entry, updates that entry in place.
 * - When creating a new entry, enforces `MAX_SAVED_PLANS` (24) without auto-deleting any existing project.
 */
export function savePlanToLibrary(
  plan: Plan,
  customName?: string,
  existingId?: string,
): SavePlanResult {
  const list = loadSavedPlans();
  const cleanName = (customName || plan.name || 'Dự án mới').trim();
  const copy = clonePlan(plan);
  copy.name = cleanName;
  const b = bounds(copy);

  const existingMatch = existingId ? list.find((it) => it.id === existingId) : undefined;
  if (!existingMatch && list.length >= MAX_SAVED_PLANS) {
    return { ok: false, reason: 'full', list };
  }

  const entry: SavedPlanEntry = {
    id: existingMatch?.id || `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    updatedAt: Date.now(),
    levelCount: levelsOf(copy).length,
    widthM: +(b.x1 - b.x0).toFixed(1),
    depthM: +(b.z1 - b.z0).toFixed(1),
    plan: copy,
  };

  const next = existingMatch
    ? [entry, ...list.filter((it) => it.id !== existingMatch.id)]
    : [entry, ...list];

  const ok = persistSavedPlans(next);
  if (!ok) {
    return { ok: false, reason: 'quota', list };
  }
  return { ok: true, list: next, entry };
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
