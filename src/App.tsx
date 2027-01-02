import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderOpen,
  Info,
  LayoutGrid,
  MoreHorizontal,
  Palette,
  Pencil,
  Route,
  Save,
  Settings,
  Undo2,
  Upload,
} from 'lucide-react';
import { BottomSheet } from './components/BottomSheet';
import { EditPanel } from './components/EditPanel';
import { ExportPanel } from './components/ExportPanel';
import { FloorPlanEditor } from './components/FloorPlanEditor';
import { ImportModal } from './components/ImportModal';
import { NotesModal, type UnifiedPlanNote } from './components/NotesModal';
import { ProjectPanel } from './components/ProjectPanel';
import { RoutePanel } from './components/RoutePanel';
import { RoutePlannerCanvas } from './components/RoutePlanner';
import { StylePanel } from './components/StylePanel';
import { Viewport3D, type Viewport3DHandle } from './components/Viewport3D';
import { makeOptions } from './core/layoutGen';
import {
  activeIdx,
  clonePlan,
  curLevel,
  formatSchemaIssues,
  isMulti,
  levelFloorY,
  levelsOf,
  normalizeToV2,
  toMultiPlan,
  validatePlanSchema,
} from './core/plan';
import { runPlanChecks, type PlanCheckIssue } from './core/planChecks';
import {
  analyzeRoute,
  applyDetoursToRoute,
  buildAutoTourRoute,
  isPointExteriorToPlan,
  PLAYBACK_EYE_Y,
} from './core/routes';
import {
  deleteSavedPlan,
  findSavedPlanByName,
  loadLastPlanId,
  loadSavedPlans,
  makeUniquePlanName,
  MAX_SAVED_PLANS,
  renameSavedPlan,
  saveLastPlanId,
  savePlanToLibrary,
  type SavedPlanEntry,
} from './core/savedPlans';
import { resolveDoorMeta } from './core/shell3d';
import { resolvePlanStairs } from './core/stairs';
import {
  BUILTIN_STYLES,
  computeEffectivePalette,
  DEF_STYLE,
  fetchBuiltInStyles,
  LEGACY_REMOVED_STYLE_ID,
  loadSavedUserStyles,
  mergeStyles,
  parseStyleFiles,
  saveUserStyles,
  STATE_KEY,
  STYLE_KEY,
  STYLES_SCHEMA_VERSION,
} from './core/styles';
import type {
  AppMode,
  BgImage,
  ColorOverride,
  EditTool,
  FurnitureItem,
  FurnitureType,
  GraphicsQuality,
  InteriorStyle,
  LayoutOption,
  LevelPlan,
  OrbitView,
  Plan,
  Rect,
  RoutePoint,
  SavedRoute,
  SelectedEntity,
  StairSpec,
  StyleStatus,
  UiPrefs,
} from './types/app';

type WorkMode = 'view' | 'design';
type InspectorStep = 'project' | 'floorplan' | 'layout' | 'style' | 'route' | 'export';

const DESIGN_TABS: {
  id: Exclude<InspectorStep, 'export'>;
  label: string;
  shortLabel?: string;
  is2D: boolean;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'project', label: 'Dự án', is2D: false, icon: FolderOpen },
  { id: 'floorplan', label: 'Mặt bằng', is2D: true, icon: Pencil },
  { id: 'layout', label: 'Bố trí tự động', shortLabel: 'Tự động', is2D: false, icon: LayoutGrid },
  { id: 'style', label: 'Phong cách', is2D: false, icon: Palette },
  { id: 'route', label: 'Lộ trình', is2D: true, icon: Route },
];

const DEFAULT_GRAPHICS: GraphicsQuality =
  typeof window !== 'undefined' && window.innerWidth < 768 ? 'lite' : 'high';

const INITIAL_UI: UiPrefs = {
  tone: 'mid',
  accentIdx: 0,
  density: 'vua',
  search: '',
  graphics: DEFAULT_GRAPHICS,
  autoDecor: false,
  spaceSaving: false,
  carColor: '#d5dbe2',
};

function guessNoteLevel(text: string, plan: Plan): { idx: number; label: string } {
  const ls = levelsOf(plan);
  const low = text.toLowerCase();
  for (let i = 0; i < ls.length; i++) {
    const nm = (ls[i].name || `Tầng ${i + 1}`).toLowerCase();
    const id = (ls[i].id || '').toLowerCase();
    if (nm && low.includes(nm)) return { idx: i, label: ls[i].name || `Tầng ${i + 1}` };
    if (id && new RegExp(`\\b${id}\\b`, 'i').test(text)) {
      return { idx: i, label: ls[i].name || `Tầng ${i + 1}` };
    }
  }
  if (/trệt|garage|xe|cửa cuốn|bếp/i.test(low) && ls.length > 0) {
    return { idx: 0, label: ls[0].name || 'Tầng 1' };
  }
  if (/lầu 1|lau 1|ngủ/i.test(low) && ls.length > 1) {
    return { idx: 1, label: ls[1].name || 'Tầng 2' };
  }
  if (/tum|sân thượng|phòng giặt|phơi/i.test(low) && ls.length > 2) {
    return { idx: 2, label: ls[2].name || 'Tầng 3' };
  }
  return { idx: -1, label: 'Toàn nhà' };
}

function buildUnifiedNotes(plan: Plan, checkIssues: PlanCheckIssue[]): UnifiedPlanNote[] {
  const ls = levelsOf(plan);
  const ackSet = new Set(plan.acknowledgedNotes || []);
  const out: UnifiedPlanNote[] = [];

  (plan.notes || []).forEach((n, idx) => {
    const id = n.id || `note_${idx}`;
    let lvIdx = -1;
    let lvLabel = 'Toàn nhà';
    if (typeof n.level === 'number' && n.level >= 0 && n.level < ls.length) {
      lvIdx = n.level;
      lvLabel = ls[lvIdx].name || `Tầng ${lvIdx + 1}`;
    } else if (typeof n.level === 'string' && n.level.trim()) {
      const target = n.level.trim().toLowerCase();
      const found = ls.findIndex(
        (l, i) => (l.id || `t${i + 1}`).toLowerCase() === target || (l.name || '').toLowerCase() === target,
      );
      if (found >= 0) {
        lvIdx = found;
        lvLabel = ls[found].name || `Tầng ${found + 1}`;
      }
    }
    const sev: 'error' | 'warning' | 'info' =
      n.severity === 'error' ? 'error' : n.severity === 'warning' || n.severity === 'warn' ? 'warning' : 'info';
    const rect: Rect | undefined =
      n.rect ??
      (n.x !== undefined && n.z !== undefined
        ? { x0: n.x - 0.35, z0: n.z - 0.35, x1: n.x + 0.35, z1: n.z + 0.35 }
        : undefined);
    out.push({
      id,
      severity: sev,
      levelIdx: lvIdx,
      levelLabel: lvLabel,
      source: 'note',
      title: n.message,
      rect,
      acked: Boolean(n.ack) || ackSet.has(id),
    });
  });

  checkIssues.forEach((iss) => {
    const id = `chk_${iss.id}`;
    out.push({
      id,
      severity: iss.severity === 'error' ? 'error' : 'warning',
      levelIdx: iss.levelIdx,
      levelLabel: iss.levelName,
      source: 'check',
      title: iss.message,
      rect: iss.rect,
      acked: ackSet.has(id),
    });
  });

  (plan.conflicts || []).forEach((txt, idx) => {
    const id = `conflict_${idx}`;
    const g = guessNoteLevel(txt, plan);
    out.push({
      id,
      severity: 'warning',
      levelIdx: g.idx,
      levelLabel: g.label,
      source: 'conflict',
      title: txt,
      acked: ackSet.has(id),
    });
  });

  (plan.assumptions || []).forEach((txt, idx) => {
    const id = `assumption_${idx}`;
    const g = guessNoteLevel(txt, plan);
    out.push({
      id,
      severity: 'info',
      levelIdx: g.idx,
      levelLabel: g.label,
      source: 'assumption',
      title: txt,
      acked: ackSet.has(id),
    });
  });

  return out;
}

const EMPTY_PLAN: Plan = {
  schema: 'canho3d/2',
  name: '',
  unit: 'm',
  ceil: 3,
  walls: [],
  openings: [],
  rooms: [],
  items: [],
  activeLevel: 0,
  levels: [
    {
      id: 't1',
      name: 'Tầng 1',
      elevation: 0,
      floorHeight: 3.15,
      ceil: 3,
      walls: [],
      openings: [],
      rooms: [],
      items: [],
    },
  ],
};

function deriveProjectName(normalized: Plan, sourceLabel: string): string {
  const fromPlan = (normalized.name || '').trim();
  if (fromPlan) return fromPlan;
  const fromSource = sourceLabel
    .replace(/^mặt bằng từ\s+/i, '')
    .replace(/\.json$/i, '')
    .trim();
  if (fromSource && fromSource.toLowerCase() !== 'mặt bằng') return fromSource;
  return 'Dự án mới';
}

function loadInitialState() {
  const savedPlans = loadSavedPlans();
  const lastId = loadLastPlanId();
  const recentEntry =
    (lastId ? savedPlans.find((e) => e.id === lastId) : undefined) ||
    [...savedPlans].sort((a, b) => b.updatedAt - a.updatedAt)[0] ||
    null;

  const plan = recentEntry ? clonePlan(recentEntry.plan) : EMPTY_PLAN;
  const activeProjectId = recentEntry?.id ?? null;
  const hasProject = Boolean(recentEntry);

  let styleId = 'scandi';
  let custom: Record<string, ColorOverride> = {};
  let ui: UiPrefs = { ...INITIAL_UI };
  try {
    const saved = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
    if (saved) {
      if (saved.ui && typeof saved.ui === 'object') {
        ui = { ...ui, ...saved.ui };
        if (ui.graphics !== 'lite' && ui.graphics !== 'high') ui.graphics = DEFAULT_GRAPHICS;
      }
      if (typeof saved.style === 'string') {
        if (saved.style === LEGACY_REMOVED_STYLE_ID) {
          styleId = 'scandi';
          ui.spaceSaving = true;
        } else {
          styleId = saved.style;
        }
      }
      if (
        saved.stylesVersion === STYLES_SCHEMA_VERSION &&
        saved.custom &&
        typeof saved.custom === 'object'
      ) {
        custom = saved.custom;
      }
    }
  } catch {
    // ignore corrupted localStorage
  }
  return { plan, activeProjectId, hasProject, savedPlans, styleId, custom, ui };
}

export default function App() {
  const initial = useMemo(() => loadInitialState(), []);
  const viewportRef = useRef<Viewport3DHandle | null>(null);
  const dragDepthRef = useRef(0);
  const histRef = useRef<string[]>([]);
  const gearMenuRef = useRef<HTMLDivElement | null>(null);
  const notesMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileMoreRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number>(0);

  const [plan, setPlan] = useState<Plan>(initial.plan);
  const [hasProject, setHasProject] = useState<boolean>(initial.hasProject);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(initial.activeProjectId);
  const [dupPrompt, setDupPrompt] = useState<{
    plan: Plan;
    existing: SavedPlanEntry;
    note: string;
  } | null>(null);
  const [canUndo, setCanUndo] = useState(false);

  const [fetchedStyles, setFetchedStyles] = useState<Map<string, InteriorStyle>>(new Map());
  const [userStyles, setUserStyles] = useState<Map<string, InteriorStyle>>(() =>
    loadSavedUserStyles(),
  );
  const [styleId, setStyleId] = useState<string>(initial.styleId);
  const [customColors, setCustomColors] = useState<Record<string, ColorOverride>>(initial.custom);
  const [ui, setUi] = useState<UiPrefs>(initial.ui);
  const [styleStatus, setStyleStatus] = useState<StyleStatus>({ message: '', isError: false });

  const [workMode, setWorkMode] = useState<WorkMode>('view');
  const [activeStep, setActiveStep] = useState<InspectorStep | null>(null);
  const [editSubMode, setEditSubMode] = useState<'plan' | 'layout'>('plan');
  const [mode, setMode] = useState<AppMode>('orbit');
  const [night, setNight] = useState(false);
  const [foldOpen, setFoldOpen] = useState(true);
  const [slideOpen, setSlideOpen] = useState(true);
  const [walkLevel, setWalkLevel] = useState(0);
  const [orbitView, setOrbitView] = useState<OrbitView>('all');
  const [resetOverviewSignal, setResetOverviewSignal] = useState(0);

  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [gearOpen, setGearOpen] = useState(false);
  const [notesPopoverOpen, setNotesPopoverOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [toast, setToast] = useState<string>('');

  // Layout generator state (now inside Edit step)
  const [goal, setGoal] = useState('std');
  const [options, setOptions] = useState<LayoutOption[]>([]);
  const [chosenOption, setChosenOption] = useState(-1);
  const [nextSeed, setNextSeed] = useState(1);
  const [optionNote, setOptionNote] = useState('');

  // Floor plan editor state
  const [tool, setTool] = useState<EditTool>('select');
  const [furnType, setFurnType] = useState<FurnitureType>('sofa');
  const [selected, setSelected] = useState<SelectedEntity | null>(null);
  const [bgsByLevel, setBgsByLevel] = useState<Record<number, BgImage>>({});
  const [bgAlpha, setBgAlpha] = useState(0.6);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [notesModalOpen, setNotesModalOpen] = useState(false);
  const [focusRect, setFocusRect] = useState<Rect | null>(null);
  const [savedPlans, setSavedPlans] = useState<SavedPlanEntry[]>(initial.savedPlans);
  const [editMessage, setEditMessage] = useState('Bấm để chọn, kéo để dời. Phím R xoay, Delete xóa.');
  const [resetViewSignal, setResetViewSignal] = useState(0);

  // Hoisted RoutePlanner state so controls live inside the single shared right panel (step Xem)
  const [routeLvIdx, setRouteLvIdx] = useState(0);
  const [routeDrawMode, setRouteDrawMode] = useState<'tap' | 'freehand'>('tap');
  const [routePoints, setRoutePoints] = useState<RoutePoint[]>([]);
  const [routeName, setRouteName] = useState('');
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [routeNote, setRouteNote] = useState(
    'Chạm từng điểm trên bản vẽ 2D để vẽ lộ trình. Chạm vào đầu cầu thang để chuyển tầng.',
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleCaptureStyleSnapshot = useCallback(
    (pal: ReturnType<typeof computeEffectivePalette>, area: 'living' | 'kitchen' = 'living', w = 360, h = 180) =>
      viewportRef.current?.captureStyleSnapshot(pal, area, w, h) ?? null,
    [],
  );

  const actLv = activeIdx(plan);
  const ls = levelsOf(plan);
  const bg = bgsByLevel[actLv] || null;
  const checkIssues = useMemo(() => runPlanChecks(plan), [plan]);
  const unifiedNotes = useMemo(() => buildUnifiedNotes(plan, checkIssues), [plan, checkIssues]);
  const unackedNotes = useMemo(() => unifiedNotes.filter((n) => !n.acked), [unifiedNotes]);
  const highestNoteSeverity = useMemo<'error' | 'warning' | 'info' | 'none'>(() => {
    if (unackedNotes.some((n) => n.severity === 'error')) return 'error';
    if (unackedNotes.some((n) => n.severity === 'warning')) return 'warning';
    if (unackedNotes.length > 0) return 'info';
    return 'none';
  }, [unackedNotes]);
  const hasCar = useMemo(
    () => ls.some((lv) => (lv.extras || []).some((e) => e.type === 'car')),
    [ls],
  );

  const routeStairs = useMemo(() => resolvePlanStairs(plan), [plan]);
  const routeSegs = useMemo(() => analyzeRoute(routePoints, plan), [routePoints, plan]);
  const routeBlockedCount = routeSegs.filter((s) => s.blocked).length;

  useEffect(() => {
    if (routeLvIdx >= ls.length) setRouteLvIdx(0);
  }, [ls.length, routeLvIdx]);

  useEffect(() => {
    if (!focusRect) return;
    const t = window.setTimeout(() => setFocusRect(null), 4500);
    return () => window.clearTimeout(t);
  }, [focusRect]);

  // Close top-bar popovers on outside click or Escape
  useEffect(() => {
    if (!gearOpen && !notesPopoverOpen && !mobileMoreOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (gearOpen && gearMenuRef.current && !gearMenuRef.current.contains(target)) {
        setGearOpen(false);
      }
      if (notesPopoverOpen && notesMenuRef.current && !notesMenuRef.current.contains(target)) {
        setNotesPopoverOpen(false);
      }
      if (mobileMoreOpen && mobileMoreRef.current && !mobileMoreRef.current.contains(target)) {
        setMobileMoreOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGearOpen(false);
        setNotesPopoverOpen(false);
        setMobileMoreOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [gearOpen, notesPopoverOpen, mobileMoreOpen]);

  const setLevelBg = useCallback((lvIdx: number, nextBg: BgImage | null) => {
    setBgsByLevel((prev) => {
      const next = { ...prev };
      if (nextBg) next[lvIdx] = nextBg;
      else delete next[lvIdx];
      return next;
    });
  }, []);

  const recomputeElevations = useCallback((draft: Plan) => {
    if (!draft.levels?.length) return;
    let y = draft.levels[0].elevation ?? 0;
    for (const lv of draft.levels) {
      lv.elevation = +y.toFixed(3);
      y += lv.floorHeight ?? +((lv.ceil || 3) + 0.15).toFixed(3);
    }
  }, []);

  const stylesList = useMemo(
    () => mergeStyles(fetchedStyles, userStyles),
    [fetchedStyles, userStyles],
  );

  const activeStyle = useMemo(
    () => stylesList.find((s) => s.id === styleId) || stylesList[0] || DEF_STYLE,
    [stylesList, styleId],
  );

  const palette = useMemo(
    () => computeEffectivePalette(activeStyle, ui, customColors[activeStyle.id]),
    [activeStyle, ui, customColors],
  );
  const graphics: GraphicsQuality =
    ui.graphics === 'lite' || ui.graphics === 'high' ? ui.graphics : DEFAULT_GRAPHICS;

  useEffect(() => {
    saveLastPlanId(activeProjectId);
  }, [activeProjectId]);

  useEffect(() => {
    try {
      const payload: Record<string, unknown> = {
        style: activeStyle.id,
        custom: customColors,
        ui,
        stylesVersion: STYLES_SCHEMA_VERSION,
      };
      if (hasProject) {
        payload.plan = plan;
      }
      localStorage.setItem(STATE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [plan, hasProject, activeStyle.id, customColors, ui]);

  const reloadBuiltIn = useCallback(async (silentOk = false) => {
    const res = await fetchBuiltInStyles();
    if (res.map) {
      setFetchedStyles(res.map);
      if (!silentOk || res.warns.length) {
        setStyleStatus({
          message:
            `Đã đọc ${res.count} phong cách từ styles.json.` +
            (res.warns.length ? `\nLưu ý: ${res.warns.slice(0, 3).join('; ')}` : ''),
          isError: false,
        });
      } else {
        setStyleStatus({
          message: `Đã nạp styles.json (${res.count} phong cách).`,
          isError: false,
        });
      }
    } else {
      setStyleStatus({
        message: `Không đọc được styles.json (${res.error}). Đang dùng ${BUILTIN_STYLES.length} phong cách dự phòng.`,
        isError: true,
      });
    }
  }, []);

  useEffect(() => {
    reloadBuiltIn(true);
  }, [reloadBuiltIn]);

  // Global drag-and-drop JSON / image importer
  useEffect(() => {
    const onEnter = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        dragDepthRef.current++;
        setDropActive(true);
      }
    };
    const onLeave = () => {
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (!dragDepthRef.current) setDropActive(false);
    };
    const onOver = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
    };
    const onDrop = async (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setDropActive(false);
      const files = e.dataTransfer?.files;
      if (!files?.length) return;
      if (files.length === 1) {
        const f = files[0];
        const lower = f.name.toLowerCase();
        if (f.type.startsWith('image/') || f.type === 'application/pdf' || lower.endsWith('.pdf')) {
          setHasProject(true);
          setWorkMode('design');
          setActiveStep('floorplan');
          setEditSubMode('plan');
          setMode('edit');
          setDrawerOpen(true);
          handleUploadBg(f);
          return;
        }
        if (lower.endsWith('.json')) {
          try {
            const parsed = JSON.parse(await f.text());
            const isPlanLike =
              parsed &&
              typeof parsed === 'object' &&
              !Array.isArray(parsed) &&
              ((typeof parsed.schema === 'string' && parsed.schema.startsWith('canho3d/')) ||
                Array.isArray(parsed.levels) ||
                Array.isArray(parsed.walls));
            if (isPlanLike) {
              handleValidatedPlan(parsed, `mặt bằng từ ${f.name}`);
              return;
            }
          } catch {
            // fall through to style importer
          }
        }
      }
      handleImportStyleFiles(files);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('dragover', onOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('drop', onDrop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userStyles]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName || '')) return;
      if (e.key === 'h' || e.key === 'H') {
        if (workMode === 'design') {
          setDrawerOpen((v) => !v);
        }
        return;
      }
      if (mode === 'edit') {
        if (e.key === 'Delete' || e.key === 'Backspace') handleDeleteSelected();
        if (e.key === 'r' || e.key === 'R') handleRotateSelected();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selected, plan, workMode]);

  const mutatePlan = useCallback((mutator: (draft: Plan) => void, skipHistory = false) => {
    setPlan((prev) => {
      if (!skipHistory) {
        histRef.current.push(JSON.stringify(prev));
        if (histRef.current.length > 60) histRef.current.shift();
        setCanUndo(true);
      }
      const draft = clonePlan(prev);
      mutator(draft);
      return draft;
    });
  }, []);

  const handleImportStyleFiles = async (fileList: FileList | File[]) => {
    const res = await parseStyleFiles(fileList);
    if (res.added.length) {
      setUserStyles((prev) => {
        const next = new Map(prev);
        for (const s of res.added) next.set(s.id, s);
        saveUserStyles(next);
        return next;
      });
      const first = res.added[0];
      setStyleId(first.id);
      setUi((prev) => ({ ...prev, density: first.layout?.density || 'vua', accentIdx: 0 }));
      setStyleStatus({
        message:
          `Đã gộp ${res.added.length} phong cách và lưu vào trình duyệt.` +
          (res.warns.length ? `\nLưu ý: ${res.warns.slice(0, 3).join('; ')}` : ''),
        isError: false,
      });
    } else {
      setStyleStatus({
        message: `Không nạp được phong cách nào.\n${res.error || ''}`,
        isError: true,
      });
    }
  };

  const handleSelectStyle = (id: string) => {
    setStyleId(id);
    const st = stylesList.find((s) => s.id === id);
    if (st) {
      setUi((prev) => ({ ...prev, density: st.layout?.density || 'vua', accentIdx: 0 }));
    }
  };

  const handleResetLibrary = () => {
    setUserStyles(new Map());
    localStorage.removeItem(STYLE_KEY);
    setCustomColors({});
    const fallback = mergeStyles(fetchedStyles, new Map())[0]?.id || 'scandi';
    setStyleId(fallback);
    setUi(INITIAL_UI);
    setStyleStatus({ message: 'Đã khôi phục danh sách phong cách gốc.', isError: false });
  };

  const handleColorChange = (key: keyof ColorOverride, hex: string) => {
    setCustomColors((prev) => ({
      ...prev,
      [activeStyle.id]: { ...(prev[activeStyle.id] || {}), [key]: hex },
    }));
  };

  const handleResetColors = () => {
    setCustomColors((prev) => {
      const next = { ...prev };
      delete next[activeStyle.id];
      return next;
    });
    setUi((prev) => ({ ...prev, tone: 'mid', accentIdx: 0 }));
  };

  const clearOptions = () => {
    setOptions([]);
    setChosenOption(-1);
    setOptionNote('');
  };

  const handleGenerateOptions = () => {
    const lv = curLevel(plan);
    if (!lv.rooms.length) {
      setOptionNote('Chưa có phòng trên tầng này. Mở mục Sửa mặt bằng và vẽ phòng trước.');
      return;
    }
    const hasOtherLevelWasher = ls.some((l, idx) => idx !== actLv && l.items.some((i) => i.type === 'washer'));
    const opts = makeOptions(lv, goal, nextSeed, ui.density, { hasOtherLevelWasher });
    setNextSeed((s) => s + 60);
    setOptions(opts);
    if (!opts.length) {
      setOptionNote('Chưa xếp được phương án phù hợp. Kiểm tra lại tường và phòng.');
      return;
    }
    applyOption(opts, 0);
    setMode('orbit');
  };

  const applyOption = (list: LayoutOption[], idx: number) => {
    const o = list[idx];
    if (!o) return;
    setChosenOption(idx);
    mutatePlan((draft) => {
      const lv = curLevel(draft);
      lv.base ??= lv.items.map((x) => ({ ...x }));
      lv.items = o.items.map((x) => ({ ...x }));
    });
    const cnt = (t: FurnitureType) => o.items.filter((x) => x.type === t).length;
    const parts = [
      cnt('dining') ? 'bàn ăn 4 ghế' : cnt('bar') ? 'bàn ăn sát tường' : '',
      cnt('desk') ? 'bàn làm việc' : '',
      cnt('shelf') ? 'kệ trang trí' : '',
    ].filter(Boolean);
    setOptionNote(
      (parts.length ? `Có ${parts.join(', ')}. ` : '') +
        (o.miss.length ? `Không đủ chỗ cho: ${o.miss.join(', ')}. ` : '') +
        (o.blocked.length ? `Lối đi bị chắn tới: ${o.blocked.join(', ')}.` : 'Đi được tới mọi phòng.'),
    );
  };

  const handleRestoreOriginal = () => {
    const lv = curLevel(plan);
    if (!lv.base) {
      setOptionNote('Đang là bố trí ban đầu.');
      return;
    }
    mutatePlan((draft) => {
      const d = curLevel(draft);
      if (d.base) {
        d.items = d.base.map((x) => ({ ...x }));
        delete d.base;
      }
    });
    setChosenOption(-1);
    setOptionNote('Đã quay về bố trí ban đầu.');
  };

  const handleWorkModeChange = (next: WorkMode) => {
    setGearOpen(false);
    setNotesPopoverOpen(false);
    if (next === workMode) return;
    setWorkMode(next);
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    if (next === 'view') {
      // Preserve activeStep, style, plan, and selected level; just collapse design panels & return to 3D
      setDrawerOpen(false);
      setMobileSheetOpen(false);
      if (mode === 'edit' || mode === 'route') setMode('orbit');
    } else {
      const targetStep: InspectorStep = activeStep || 'style';
      setActiveStep(targetStep);
      if (isDesktop) setDrawerOpen(true);
      else setMobileSheetOpen(true);
      if (targetStep === 'floorplan') {
        viewportRef.current?.stopPlayback();
        setEditSubMode('plan');
        setMode('edit');
        setResetViewSignal((n) => n + 1);
      } else if (targetStep === 'layout') {
        setEditSubMode('layout');
        setMode('orbit');
      } else if (targetStep === 'route') {
        viewportRef.current?.stopPlayback();
        setRouteDrawMode('tap');
        setRouteLvIdx(walkLevel);
        setMode('route');
      } else if (mode === 'edit' || mode === 'route') {
        setMode('orbit');
      }
    }
  };

  const handleOpenLibrary = () => {
    setGearOpen(false);
    setNotesPopoverOpen(false);
    setWorkMode('design');
    setActiveStep('project');
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    if (isDesktop) setDrawerOpen(true);
    else setMobileSheetOpen(true);
    if (mode === 'edit' || mode === 'route') setMode('orbit');
  };

  const handleModeChange = (m: AppMode) => {
    setGearOpen(false);
    setNotesPopoverOpen(false);
    if (m !== 'walk') viewportRef.current?.stopPlayback();
    setMode(m);
    if (m === 'route') {
      setWorkMode('design');
      setActiveStep('route');
      setRouteLvIdx(walkLevel);
      setDrawerOpen(true);
    } else if (m === 'edit') {
      setWorkMode('design');
      setActiveStep('floorplan');
      setEditSubMode('plan');
      setDrawerOpen(true);
      setResetViewSignal((n) => n + 1);
    }
  };

  const handleStepClick = (step: InspectorStep) => {
    setGearOpen(false);
    setNotesPopoverOpen(false);
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    const alreadyOpenSame =
      workMode === 'design' && step === activeStep && (isDesktop ? drawerOpen : mobileSheetOpen);

    if (alreadyOpenSame && step !== 'floorplan' && step !== 'route') {
      if (isDesktop) setDrawerOpen(false);
      else setMobileSheetOpen(false);
      return;
    }

    setWorkMode('design');
    setActiveStep(step);
    if (isDesktop) {
      setDrawerOpen(true);
    } else {
      setMobileSheetOpen(true);
    }

    if (step === 'floorplan') {
      viewportRef.current?.stopPlayback();
      setEditSubMode('plan');
      setMode('edit');
      setResetViewSignal((n) => n + 1);
    } else if (step === 'layout') {
      setEditSubMode('layout');
      setMode('orbit');
    } else if (step === 'route') {
      viewportRef.current?.stopPlayback();
      setRouteDrawMode('tap');
      setRouteLvIdx(walkLevel);
      setMode('route');
    } else if (mode === 'edit' || mode === 'route') {
      setMode('orbit');
    }
  };

  const handleSelectLevel = (idx: number) => {
    setSelected(null);
    setFocusRect(null);
    clearOptions();
    if (isMulti(plan)) {
      mutatePlan((draft) => {
        draft.activeLevel = idx;
      }, true);
    }
    setWalkLevel(idx);
    setResetViewSignal((n) => n + 1);
  };

  const handleRotateSelected = () => {
    if (!selected || selected.kind !== 'items') {
      setEditMessage('Hãy chọn một món đồ để xoay 90°.');
      return;
    }
    mutatePlan((draft) => {
      const it = curLevel(draft).items[selected.index];
      if (it) it.rot = (it.rot + 90) % 360;
    });
  };

  const handleFlipDoorHinge = () => {
    if (!selected || selected.kind !== 'openings') return;
    mutatePlan((draft) => {
      const o = curLevel(draft).openings[selected.index];
      if (!o || (o.type !== 'door' && o.type !== 'fold') || o.kind === 'rolling') return;
      const meta = resolveDoorMeta(o);
      const nextHingeSide: -1 | 1 = meta.hingeSide === -1 ? 1 : -1;
      o.hinge = meta.hor
        ? nextHingeSide === -1
          ? 'x0'
          : 'x1'
        : nextHingeSide === -1
          ? 'z0'
          : 'z1';
      if (o.type === 'door') {
        o.swing = (nextHingeSide * meta.localOpensSign) as -1 | 1;
      }
      setEditMessage(
        `${o.id ? `Cửa ${o.id}` : 'Cửa'}: bản lề đầu ${o.hinge}${o.opensTo ? `, mở về ${o.opensTo}` : ''}.`,
      );
    });
  };

  const handleFlipDoorSwing = () => {
    if (!selected || selected.kind !== 'openings') return;
    mutatePlan((draft) => {
      const o = curLevel(draft).openings[selected.index];
      if (
        !o ||
        (o.type !== 'door' && o.type !== 'slidedoor' && o.type !== 'fold') ||
        o.kind === 'rolling'
      ) {
        return;
      }
      const meta = resolveDoorMeta(o);
      if (o.type === 'slidedoor') {
        const nextSlide: -1 | 1 = meta.slideDir === -1 ? 1 : -1;
        o.opensTo = meta.hor ? (nextSlide === -1 ? 'x-' : 'x+') : nextSlide === -1 ? 'z-' : 'z+';
      } else {
        const nextLocalSign: -1 | 1 = meta.localOpensSign === -1 ? 1 : -1;
        o.opensTo = meta.hor
          ? nextLocalSign === -1
            ? 'z-'
            : 'z+'
          : nextLocalSign === -1
            ? 'x+'
            : 'x-';
        if (o.type === 'door') {
          o.swing = (meta.hingeSide * nextLocalSign) as -1 | 1;
        }
      }
      setEditMessage(
        `${o.id ? `Cửa ${o.id}` : 'Cửa'}: mở về ${o.opensTo}${o.hinge ? ` (bản lề ${o.hinge})` : ''}.`,
      );
    });
  };

  const handleCycleStairType = () => {
    if (!selected || selected.kind !== 'items') return;
    mutatePlan((draft) => {
      const it = curLevel(draft).items[selected.index] as FurnitureItem | undefined;
      if (it?.type === 'stair') {
        const order: ('straight' | 'l' | 'u')[] = ['straight', 'l', 'u'];
        const next = order[(order.indexOf(it.dir || 'straight') + 1) % 3];
        it.dir = next;
        setEditMessage(
          `Kiểu thang: ${{ straight: 'Thẳng', l: 'Chữ L', u: 'Chữ U' }[next]}.`,
        );
      }
    });
  };

  const handleDeleteSelected = () => {
    if (!selected) return;
    mutatePlan((draft) => {
      const lv = curLevel(draft);
      lv[selected.kind].splice(selected.index, 1);
    });
    setSelected(null);
  };

  const handleUndo = () => {
    const prev = histRef.current.pop();
    if (!prev) return;
    setPlan(JSON.parse(prev) as Plan);
    setSelected(null);
    setCanUndo(histRef.current.length > 0);
  };

  const loadFileAsImage = async (file: File): Promise<HTMLImageElement> => {
    const img = new Image();
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      const base = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const win = window as any;
      if (!win.pdfjsLib) {
        await new Promise<void>((ok, no) => {
          const s = document.createElement('script');
          s.src = base + 'pdf.min.js';
          s.onload = () => ok();
          s.onerror = () => no(new Error('Không tải được pdf.js'));
          document.head.append(s);
        });
      }
      win.pdfjsLib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js';
      const doc = await win.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
      const page = await doc.getPage(1);
      const vp = page.getViewport({ scale: 2.5 });
      const c = document.createElement('canvas');
      c.width = vp.width;
      c.height = vp.height;
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      img.src = c.toDataURL();
    } else {
      img.src = URL.createObjectURL(file);
    }
    await img.decode();
    return img;
  };

  const handleUploadBg = async (file: File, targetLevelIdx = activeIdx(plan)) => {
    setEditMessage('Đang nạp bản vẽ nền cho tầng này…');
    try {
      const img = await loadFileAsImage(file);
      setLevelBg(targetLevelIdx, { img, m: 10 / Math.max(img.width, img.height) });
      setTool('scale');
      setResetViewSignal((n) => n + 1);
      setEditMessage('Đã nạp ảnh nền. Bấm 2 điểm đầu của một kích thước đã biết trên bản vẽ để đặt tỷ lệ.');
    } catch {
      setEditMessage('Không đọc được file này. Hãy thử ảnh PNG/JPG hoặc PDF rõ nét.');
    }
  };

  const handleRotateBg = () => {
    const idx = activeIdx(plan);
    const curBg = bgsByLevel[idx];
    if (!curBg) return;
    const c = document.createElement('canvas');
    c.width = curBg.img.height;
    c.height = curBg.img.width;
    const g = c.getContext('2d');
    if (!g) return;
    g.translate(c.width / 2, c.height / 2);
    g.rotate(Math.PI / 2);
    g.drawImage(curBg.img, -curBg.img.width / 2, -curBg.img.height / 2);
    const img = new Image();
    img.onload = () => {
      setLevelBg(idx, { img, m: curBg.m });
      setResetViewSignal((n) => n + 1);
    };
    img.src = c.toDataURL();
  };

  const applyLoadedPlan = (
    loaded: Plan,
    note: string,
    targetLevelIdx = 0,
    switchToView3D = true,
    resetHistory = false,
  ) => {
    clearOptions();
    setFocusRect(null);
    setRoutePoints([]);
    setSelectedRouteId(null);
    setRouteName('');
    setRouteLvIdx(targetLevelIdx);
    setHasProject(true);
    if (resetHistory) {
      histRef.current = [];
      setPlan(loaded);
      setCanUndo(false);
    } else {
      setPlan((prev) => {
        if (hasProject) histRef.current.push(JSON.stringify(prev));
        return loaded;
      });
      setCanUndo(histRef.current.length > 0);
    }
    setSelected(null);
    setWalkLevel(targetLevelIdx);
    setResetViewSignal((n) => n + 1);
    setEditMessage(note);
    if (switchToView3D) {
      setWorkMode('view');
      setActiveStep(null);
      setDrawerOpen(false);
      setMobileSheetOpen(false);
      setMode('orbit');
      setOrbitView('all');
      setResetOverviewSignal((n) => n + 1);
    }
  };

  const openLoadedEntry = (entry: SavedPlanEntry, note: string) => {
    setBgsByLevel({});
    setActiveProjectId(entry.id);
    saveLastPlanId(entry.id);
    applyLoadedPlan(clonePlan(entry.plan), note, 0, true, true);
    const nextNotes = buildUnifiedNotes(entry.plan, runPlanChecks(entry.plan));
    if (nextNotes.some((n) => !n.acked && n.severity === 'error')) {
      setNotesModalOpen(true);
    }
  };

  const handleValidatedPlan = (parsed: unknown, sourceLabel: string): boolean => {
    const check = validatePlanSchema(parsed);
    if (!check.ok) {
      setEditMessage(`JSON không hợp lệ (${formatSchemaIssues(check.errors, 4)}).`);
      return false;
    }
    const normalized = normalizeToV2(parsed as Plan);
    normalized.isImported = true;
    const projName = deriveProjectName(normalized, sourceLabel);
    normalized.name = projName;

    const noteParts = [
      `Đã nạp ${sourceLabel} (${check.schema === 'canho3d/2' ? 'canho3d/2' : 'chuyển từ bản cũ sang canho3d/2'}).`,
    ];
    if (check.warnings.length) {
      noteParts.push(`${check.warnings.length} cảnh báo: ${formatSchemaIssues(check.warnings, 2)}.`);
    }
    if (normalized.conflicts?.length) {
      noteParts.push(`${normalized.conflicts.length} mâu thuẫn cần kiểm tra trong dữ liệu.`);
    }
    const note = noteParts.join(' ');

    const currentList = loadSavedPlans();
    const dup = findSavedPlanByName(currentList, projName);
    if (dup) {
      setDupPrompt({ plan: normalized, existing: dup, note });
      return true;
    }

    const saved = savePlanToLibrary(normalized, projName);
    if (!saved.ok || !saved.entry) {
      const msg =
        saved.reason === 'full'
          ? `Đã đủ ${MAX_SAVED_PLANS} dự án trong Dự án của tôi. Hãy xóa bớt trước khi nạp dự án mới.`
          : 'Bộ nhớ đầy — không thể lưu dự án mới. Hãy xóa bớt hoặc tải JSON để sao lưu.';
      setEditMessage(msg);
      showToast(msg);
      return false;
    }

    setSavedPlans(saved.list);
    openLoadedEntry(saved.entry, note);
    showToast(`Đã lưu & mở “${saved.entry.name}”`);
    return true;
  };

  const handleDupOverwrite = () => {
    if (!dupPrompt) return;
    const saved = savePlanToLibrary(dupPrompt.plan, dupPrompt.existing.name, dupPrompt.existing.id);
    if (!saved.ok || !saved.entry) {
      const msg = 'Bộ nhớ đầy — không thể ghi đè dự án. Hãy tải JSON để sao lưu.';
      setEditMessage(msg);
      showToast(msg);
      setDupPrompt(null);
      return;
    }
    setSavedPlans(saved.list);
    openLoadedEntry(saved.entry, dupPrompt.note);
    showToast(`Đã ghi đè “${saved.entry.name}”`);
    setDupPrompt(null);
  };

  const handleDupSaveNew = () => {
    if (!dupPrompt) return;
    const currentList = loadSavedPlans();
    if (currentList.length >= MAX_SAVED_PLANS) {
      const msg = `Đã đủ ${MAX_SAVED_PLANS} dự án trong Dự án của tôi. Hãy xóa bớt trước khi lưu thêm bản mới.`;
      setEditMessage(msg);
      showToast(msg);
      setDupPrompt(null);
      return;
    }
    const uniqueName = makeUniquePlanName(currentList, dupPrompt.existing.name);
    const copy = clonePlan(dupPrompt.plan);
    copy.name = uniqueName;
    const saved = savePlanToLibrary(copy, uniqueName);
    if (!saved.ok || !saved.entry) {
      const msg =
        saved.reason === 'full'
          ? `Đã đủ ${MAX_SAVED_PLANS} dự án trong Dự án của tôi. Hãy xóa bớt trước khi lưu thêm bản mới.`
          : 'Bộ nhớ đầy — không thể lưu thêm bản mới.';
      setEditMessage(msg);
      showToast(msg);
      setDupPrompt(null);
      return;
    }
    setSavedPlans(saved.list);
    openLoadedEntry(saved.entry, dupPrompt.note);
    showToast(`Đã lưu bản mới “${saved.entry.name}”`);
    setDupPrompt(null);
  };

  const handleImportJsonText = (txt: string): boolean => {
    try {
      const parsed = JSON.parse(txt);
      return handleValidatedPlan(parsed, 'mặt bằng');
    } catch {
      setEditMessage('Mã JSON mặt bằng không đúng cú pháp JSON.');
      return false;
    }
  };

  const handleImportSingleLevelJsonText = (txt: string): boolean => {
    try {
      const raw = JSON.parse(txt);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        setEditMessage('JSON tầng phải là một đối tượng (object).');
        return false;
      }
      const obj = raw as Record<string, unknown>;
      const incomingLevel = (
        Array.isArray(obj.levels) && obj.levels.length > 0 ? obj.levels[0] : obj
      ) as Partial<LevelPlan>;
      const base = normalizeToV2(toMultiPlan(clonePlan(plan)));
      const levels = base.levels || [];
      const newIdx = levels.length;
      const existingIds = new Set(levels.map((l) => l.id).filter(Boolean));
      let lvId =
        typeof incomingLevel.id === 'string' && incomingLevel.id.trim()
          ? incomingLevel.id.trim()
          : `t${newIdx + 1}`;
      if (existingIds.has(lvId)) lvId = `${lvId}_${newIdx + 1}`;

      const ceil = typeof incomingLevel.ceil === 'number' ? incomingLevel.ceil : 3.2;
      const floorHeight =
        typeof incomingLevel.floorHeight === 'number'
          ? incomingLevel.floorHeight
          : +(ceil + 0.15).toFixed(2);
      const nextLv: LevelPlan = {
        ...incomingLevel,
        id: lvId,
        name:
          typeof incomingLevel.name === 'string' && incomingLevel.name.trim()
            ? incomingLevel.name.trim()
            : `Tầng ${newIdx + 1}`,
        ceil,
        floorHeight,
        walls: Array.isArray(incomingLevel.walls) ? incomingLevel.walls : [],
        openings: Array.isArray(incomingLevel.openings) ? incomingLevel.openings : [],
        rooms: Array.isArray(incomingLevel.rooms) ? incomingLevel.rooms : [],
        items: Array.isArray(incomingLevel.items) ? incomingLevel.items : [],
      };

      const candidate: Plan = {
        ...base,
        levels: [...levels, nextLv],
        activeLevel: newIdx,
      };
      recomputeElevations(candidate);

      if (Array.isArray(obj.stairs)) {
        candidate.stairs = [...(base.stairs || []), ...(obj.stairs as StairSpec[])];
      }
      if (Array.isArray(obj.assumptions)) {
        candidate.assumptions = [...(base.assumptions || []), ...(obj.assumptions as string[])];
      }
      if (Array.isArray(obj.conflicts)) {
        candidate.conflicts = [...(base.conflicts || []), ...(obj.conflicts as string[])];
      }

      const check = validatePlanSchema(candidate);
      if (!check.ok) {
        setEditMessage(`JSON tầng không hợp lệ (${formatSchemaIssues(check.errors, 4)}).`);
        return false;
      }
      const warnText = check.warnings.length
        ? ` · ${check.warnings.length} cảnh báo: ${formatSchemaIssues(check.warnings, 2)}.`
        : '';
      applyLoadedPlan(
        candidate,
        `Đã thêm tầng “${nextLv.name}” (giữ nguyên ${levels.length} tầng trước)${warnText}`,
        newIdx,
        true,
      );
      showToast(`Đã thêm tầng “${nextLv.name}”`);
      return true;
    } catch {
      setEditMessage('JSON tầng không đúng cú pháp JSON.');
      return false;
    }
  };

  const handleStartManualFloor = async (opts: {
    file?: File;
    levelName: string;
    floorHeight: number;
    ceil: number;
    appendAsNewLevel: boolean;
  }) => {
    let targetIdx = activeIdx(plan);
    const base = normalizeToV2(toMultiPlan(clonePlan(plan)));
    const levels = base.levels || [];
    if (opts.appendAsNewLevel) {
      targetIdx = levels.length;
      levels.push({
        id: `t${targetIdx + 1}`,
        name: opts.levelName,
        floorHeight: opts.floorHeight,
        ceil: opts.ceil,
        walls: [],
        openings: [],
        rooms: [],
        items: [],
      });
    } else {
      const cur = levels[targetIdx];
      cur.name = opts.levelName;
      cur.floorHeight = opts.floorHeight;
      cur.ceil = opts.ceil;
    }
    base.levels = levels;
    base.activeLevel = targetIdx;
    recomputeElevations(base);

    setWorkMode('design');
    setActiveStep('floorplan');
    setEditSubMode('plan');
    setMode('edit');
    setDrawerOpen(true);
    applyLoadedPlan(
      base,
      opts.file
        ? `Đã mở tầng “${opts.levelName}”. Đang nạp ảnh nền…`
        : `Đã mở tầng “${opts.levelName}”. Chọn công cụ Tường hoặc Cột để vẽ.`,
      targetIdx,
      false,
    );

    if (opts.file) {
      await handleUploadBg(opts.file, targetIdx);
    } else {
      setTool('wall');
    }
  };

  const handleJumpNote = (note: UnifiedPlanNote) => {
    setNotesModalOpen(false);
    setWorkMode('design');
    setActiveStep('floorplan');
    setEditSubMode('plan');
    setMode('edit');
    setDrawerOpen(true);
    setSelected(null);
    const targetLv = note.levelIdx >= 0 ? note.levelIdx : activeIdx(plan);
    if (isMulti(plan) && targetLv !== activeIdx(plan)) {
      mutatePlan((draft) => {
        draft.activeLevel = targetLv;
      }, true);
    }
    setWalkLevel(targetLv);
    setFocusRect(note.rect ?? null);
    setResetViewSignal((n) => n + 1);
    setEditMessage(`[${note.levelLabel}] ${note.title}`);
  };

  const handleToggleNoteAck = (noteId: string) => {
    mutatePlan((draft) => {
      const list = new Set(draft.acknowledgedNotes || []);
      if (list.has(noteId)) list.delete(noteId);
      else list.add(noteId);
      draft.acknowledgedNotes = [...list];
      const match = (draft.notes || []).find((n) => n.id === noteId);
      if (match) match.ack = list.has(noteId);
    });
  };

  const handleAckAllNotes = () => {
    mutatePlan((draft) => {
      const allIds = unifiedNotes.map((n) => n.id);
      draft.acknowledgedNotes = [...new Set([...(draft.acknowledgedNotes || []), ...allIds])];
      for (const n of draft.notes || []) n.ack = true;
    });
  };

  const handleImportPlanFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      handleValidatedPlan(parsed, `mặt bằng từ ${file.name}`);
    } catch {
      setEditMessage(`File ${file.name} không đúng cú pháp JSON.`);
    }
  };

  const handleSaveToLibrary = () => {
    if (!hasProject) return;
    const targetName = (plan.name || 'Dự án mới').trim();
    const saved = savePlanToLibrary(plan, targetName, activeProjectId || undefined);
    setSavedPlans(saved.list);
    if (saved.ok && saved.entry) {
      setActiveProjectId(saved.entry.id);
      saveLastPlanId(saved.entry.id);
      showToast(`Đã lưu “${saved.entry.name}”`);
    } else if (saved.reason === 'full') {
      showToast(`Đã đủ ${MAX_SAVED_PLANS} dự án trong Dự án của tôi. Hãy xóa bớt trước khi lưu dự án mới.`);
    } else {
      showToast('Bộ nhớ đầy — hãy tải JSON dự án để sao lưu.');
    }
  };

  const downloadPlanJson = (targetPlan: Plan, name?: string) => {
    const blob = new Blob([JSON.stringify(targetPlan, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(name || targetPlan.name || 'du-an').toLowerCase().replace(/\s+/g, '-')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Đã tải JSON dự án');
  };

  const handleDownloadJson = () => {
    if (!hasProject) return;
    downloadPlanJson(plan, plan.name);
  };

  // Route planner callbacks
  const handleAddRoutePoint = (wx: number, wz: number, allowStairJump: boolean) => {
    if (allowStairJump) {
      for (const st of routeStairs) {
        if (st.fromIdx === routeLvIdx) {
          const [sx, sz] = st.path[0];
          if (Math.hypot(wx - sx, wz - sz) <= Math.max(0.55, st.width * 0.72)) {
            const [ex, ez] = st.path[st.path.length - 1];
            setRoutePoints((prev) => [
              ...prev,
              { lvIdx: routeLvIdx, x: +sx.toFixed(2), z: +sz.toFixed(2), stairId: st.id },
              { lvIdx: st.toIdx, x: +ex.toFixed(2), z: +ez.toFixed(2), stairId: st.id },
            ]);
            setRouteLvIdx(st.toIdx);
            setRouteNote(
              `Đã đi lên ${ls[st.toIdx]?.name || `Tầng ${st.toIdx + 1}`} qua thang ${st.id}. Vẽ tiếp trên tầng này.`,
            );
            return;
          }
        }
        if (st.toIdx === routeLvIdx) {
          const [ex, ez] = st.path[st.path.length - 1];
          if (Math.hypot(wx - ex, wz - ez) <= Math.max(0.55, st.width * 0.72)) {
            const [sx, sz] = st.path[0];
            setRoutePoints((prev) => [
              ...prev,
              { lvIdx: routeLvIdx, x: +ex.toFixed(2), z: +ez.toFixed(2), stairId: st.id },
              { lvIdx: st.fromIdx, x: +sx.toFixed(2), z: +sz.toFixed(2), stairId: st.id },
            ]);
            setRouteLvIdx(st.fromIdx);
            setRouteNote(
              `Đã đi xuống ${ls[st.fromIdx]?.name || `Tầng ${st.fromIdx + 1}`} qua thang ${st.id}. Vẽ tiếp trên tầng này.`,
            );
            return;
          }
        }
      }
    }

    const isExt = isPointExteriorToPlan(plan, routeLvIdx, wx, wz, 0.08);
    const extEyeY = isExt ? +(levelFloorY(routeLvIdx, plan) + PLAYBACK_EYE_Y).toFixed(2) : undefined;
    setRoutePoints((prev) => {
      const last = prev[prev.length - 1];
      if (
        last &&
        last.lvIdx === routeLvIdx &&
        Math.hypot(wx - last.x, wz - last.z) < (routeDrawMode === 'freehand' ? 0.28 : 0.1)
      ) {
        return prev;
      }
      if (isExt && !prev.some((p) => p.exterior)) {
        setRouteNote(
          `Đã thêm điểm ngoài nhà (độ cao ${extEyeY} m) — lộ trình sẽ tự dẫn vòng ngoài và đi qua cửa chính khi vào trong nhà.`,
        );
      }
      const nextPt: RoutePoint = { lvIdx: routeLvIdx, x: +wx.toFixed(2), z: +wz.toFixed(2) };
      if (isExt) {
        nextPt.exterior = true;
        nextPt.eyeY = extEyeY;
      }
      return [...prev, nextPt];
    });
  };

  const handleSaveRoutes = (routes: SavedRoute[]) => {
    mutatePlan((draft) => {
      draft.routes = routes;
    });
  };

  const handlePlayRoute = (route: SavedRoute) => {
    setMode('walk');
    setWorkMode('view');
    setActiveStep(null);
    setDrawerOpen(false);
    setMobileSheetOpen(false);
    window.setTimeout(() => {
      viewportRef.current?.startPlayback(route);
    }, 60);
  };

  const routeControls = {
    points: routePoints,
    routeName,
    selectedRouteId,
    note: routeNote,
    blockedCount: routeBlockedCount,
    savedRoutes: plan.routes || [],
    onRouteNameChange: setRouteName,
    onAutoPlay: () => {
      const pts = buildAutoTourRoute(plan);
      if (pts.length < 2) {
        setRouteNote('Chưa đủ không gian đi bộ để tự chạy trên bản vẽ này.');
        return;
      }
      setSelectedRouteId(null);
      setRouteName('Lộ trình tự động');
      setRoutePoints(pts);
      setRouteLvIdx(pts[0]?.lvIdx ?? 0);
      setRouteNote('');
      handlePlayRoute({
        id: 'auto',
        name: 'Lộ trình tự động',
        points: pts,
      });
    },
    onUndoPoint: () => setRoutePoints((prev) => prev.slice(0, -1)),
    onClearPoints: () => {
      setRoutePoints([]);
      setSelectedRouteId(null);
    },
    onSaveRoute: () => {
      if (routePoints.length < 2) {
        setRouteNote('Cần ít nhất 2 điểm để lưu lộ trình.');
        return;
      }
      const clean = applyDetoursToRoute(routePoints, plan);
      const savedRoutes = plan.routes || [];
      const id = selectedRouteId || `rt_${Date.now()}`;
      const name = routeName.trim() || `Lộ trình ${savedRoutes.length + 1}`;
      const entry: SavedRoute = { id, name, points: clean, createdAt: Date.now() };
      const next = selectedRouteId
        ? savedRoutes.map((r) => (r.id === selectedRouteId ? entry : r))
        : [...savedRoutes, entry];
      handleSaveRoutes(next);
      setSelectedRouteId(id);
      setRoutePoints(clean);
      setRouteName(name);
      setRouteNote(`Đã lưu “${name}” cùng dự án.`);
      showToast(`Đã lưu lộ trình “${name}”`);
    },
    onPreviewPlay: () => {
      if (routePoints.length < 2) return;
      const clean = applyDetoursToRoute(routePoints, plan);
      handlePlayRoute({
        id: selectedRouteId || 'preview',
        name: routeName.trim() || 'Xem trước',
        points: clean,
      });
    },
    onOpenSavedRoute: (rt: SavedRoute) => {
      setSelectedRouteId(rt.id);
      setRouteName(rt.name);
      setRoutePoints(rt.points);
      setRouteLvIdx(rt.points[0]?.lvIdx ?? 0);
      setRouteNote(`Đang mở “${rt.name}” (${rt.points.length} điểm).`);
    },
    onPlaySavedRoute: handlePlayRoute,
    onDeleteSavedRoute: (id: string) => {
      const next = (plan.routes || []).filter((r) => r.id !== id);
      handleSaveRoutes(next);
      if (selectedRouteId === id) setSelectedRouteId(null);
    },
  };

  const activeStepTitle =
    activeStep === 'export'
      ? 'Xuất'
      : (activeStep && DESIGN_TABS.find((t) => t.id === activeStep)?.label) || 'Công cụ';

  const activeIs2D = activeStep === 'floorplan' || activeStep === 'route';

  const panelContent =
    activeStep === 'project' ? (
      <ProjectPanel
        savedPlans={savedPlans}
        activeProjectId={activeProjectId}
        onOpenImport={() => setImportModalOpen(true)}
        onOpenSaved={(entry) => {
          openLoadedEntry(entry, `Đã mở “${entry.name}”.`);
          showToast(`Đã mở “${entry.name}”`);
        }}
        onRenameSaved={(id, name) => {
          setSavedPlans(renameSavedPlan(id, name));
          if (id === activeProjectId) {
            setPlan((prev) => ({ ...prev, name }));
          }
          showToast('Đã đổi tên dự án');
        }}
        onDownloadSaved={(entry) => downloadPlanJson(entry.plan, entry.name)}
        onDeleteSaved={(id) => {
          const next = deleteSavedPlan(id);
          setSavedPlans(next);
          if (id === activeProjectId) {
            const fallback = [...next].sort((a, b) => b.updatedAt - a.updatedAt)[0] || null;
            if (fallback) {
              openLoadedEntry(fallback, `Đã mở “${fallback.name}”.`);
            } else {
              setActiveProjectId(null);
              setHasProject(false);
              setPlan(EMPTY_PLAN);
              setSelected(null);
              setWorkMode('view');
              setActiveStep(null);
              setDrawerOpen(false);
              setMobileSheetOpen(false);
              setMode('orbit');
              saveLastPlanId(null);
            }
          }
          showToast('Đã xóa dự án');
        }}
      />
    ) : activeStep === 'style' ? (
      <StylePanel
        styles={stylesList}
        activeStyle={activeStyle}
        palette={palette}
        ui={ui}
        colorOverride={customColors[activeStyle.id]}
        hasCar={hasCar}
        isImportedPlan={plan.isImported}
        night={night}
        planKey={`${plan.name || 'plan'}|${ls.length}`}
        styleStatus={styleStatus}
        onSelectStyle={handleSelectStyle}
        onUiChange={(patch) => {
          if (patch.accentIdx !== undefined && customColors[activeStyle.id]?.accent) {
            setCustomColors((prev) => {
              const cur = { ...(prev[activeStyle.id] || {}) };
              delete cur.accent;
              return { ...prev, [activeStyle.id]: cur };
            });
          }
          setUi((prev) => ({ ...prev, ...patch }));
        }}
        onColorChange={handleColorChange}
        onResetColors={handleResetColors}
        onImportStyleFiles={handleImportStyleFiles}
        onReloadBuiltIn={() => reloadBuiltIn(false)}
        onResetLibrary={handleResetLibrary}
        onCaptureSnapshot={handleCaptureStyleSnapshot}
      />
    ) : activeStep === 'floorplan' || activeStep === 'layout' ? (
      <EditPanel
        plan={plan}
        subMode={activeStep === 'layout' ? 'layout' : 'plan'}
        hideSubTabs
        tool={tool}
        furnType={furnType}
        selected={selected}
        bg={bg}
        bgAlpha={bgAlpha}
        canUndo={canUndo}
        message={editMessage}
        options={options}
        chosenOption={chosenOption}
        optionNote={optionNote}
        goal={goal}
        onSubModeChange={(sub) => {
          setEditSubMode(sub);
          setActiveStep(sub === 'plan' ? 'floorplan' : 'layout');
          setMode(sub === 'plan' ? 'edit' : 'orbit');
          if (sub === 'plan') setResetViewSignal((n) => n + 1);
        }}
        onSelectLevel={handleSelectLevel}
        onAddLevel={() => {
          let addedNum = 2;
          mutatePlan((draft) => {
            const multi = toMultiPlan(draft);
            Object.assign(draft, multi);
            const prev = draft.levels![draft.levels!.length - 1];
            addedNum = draft.levels!.length + 1;
            draft.levels!.push({
              id: `t${addedNum}`,
              name: `Tầng ${addedNum}`,
              floorHeight: prev.floorHeight ?? +((prev.ceil || 3) + 0.15).toFixed(2),
              ceil: prev.ceil || 3,
              walls: prev.walls.map((w) => ({ ...w })),
              openings: [],
              rooms: [],
              items: [],
            });
            recomputeElevations(draft);
            draft.activeLevel = draft.levels!.length - 1;
          });
          setSelected(null);
          setFocusRect(null);
          clearOptions();
          setEditMessage(`Đã thêm tầng ${addedNum} (sao chép khung tường tầng dưới).`);
        }}
        onRenameLevel={(name) => {
          mutatePlan((draft) => {
            const multi = toMultiPlan(draft);
            Object.assign(draft, multi);
            curLevel(draft).name = name;
          });
        }}
        onCopyLowerLevel={() => {
          if (!actLv) return;
          mutatePlan((draft) => {
            const prev = levelsOf(draft)[actLv - 1];
            curLevel(draft).walls = prev.walls.map((w) => ({ ...w }));
          });
          setEditMessage('Đã chép khung tường từ tầng dưới lên.');
        }}
        onDeleteLevel={() => {
          if (!isMulti(plan) || (plan.levels?.length || 0) <= 1) return;
          const idx = activeIdx(plan);
          setBgsByLevel((prev) => {
            const next: Record<number, BgImage> = {};
            Object.entries(prev).forEach(([k, v]) => {
              const n = Number(k);
              if (n < idx) next[n] = v;
              else if (n > idx) next[n - 1] = v;
            });
            return next;
          });
          mutatePlan((draft) => {
            const dIdx = activeIdx(draft);
            draft.levels!.splice(dIdx, 1);
            draft.activeLevel = Math.max(0, dIdx - 1);
            if (draft.levels!.length === 1) {
              const l = draft.levels![0];
              delete draft.levels;
              delete draft.activeLevel;
              draft.ceil = l.ceil;
              draft.walls = l.walls;
              draft.openings = l.openings;
              draft.rooms = l.rooms;
              draft.items = l.items;
              draft.base = l.base;
            } else {
              recomputeElevations(draft);
            }
          });
          setSelected(null);
          setFocusRect(null);
          setWalkLevel(0);
        }}
        onToolChange={(t) => {
          setTool(t);
          const tips: Record<EditTool, string> = {
            select: 'Bấm để chọn, kéo để dời. Phím R xoay, Delete xóa.',
            wall: 'Kéo từ đầu này tới đầu kia để vẽ tường (ngang hoặc dọc).',
            column: 'Bấm vào giao điểm trục để đặt cột kết cấu 200×200 mm.',
            door: 'Kéo dọc theo tường đúng bề rộng cửa đi.',
            slidedoor: 'Kéo dọc theo tường đúng bề rộng cửa lùa.',
            window: 'Kéo dọc theo tường đúng bề rộng cửa sổ.',
            rail: 'Kéo dọc mép ban công / lô gia.',
            room: 'Kéo khung chữ nhật, đặt trùng tên để ghép phòng chữ L.',
            stair: 'Bấm để đặt cầu thang chữ U 1.5×3.0 m.',
            furn: 'Bấm vào vị trí cần đặt món đồ đã chọn.',
            scale: 'Bấm 2 điểm đầu của một kích thước đã biết trên ảnh nền.',
          };
          setEditMessage(tips[t]);
        }}
        onFurnTypeChange={setFurnType}
        onRotateSelected={handleRotateSelected}
        onFlipDoorHinge={handleFlipDoorHinge}
        onFlipDoorSwing={handleFlipDoorSwing}
        onCycleStairType={handleCycleStairType}
        onDeleteSelected={handleDeleteSelected}
        onUndo={handleUndo}
        onFloorHeightChange={(h) => {
          mutatePlan((draft) => {
            curLevel(draft).floorHeight = h;
            recomputeElevations(draft);
          });
        }}
        onCeilChange={(h) => {
          mutatePlan((draft) => {
            curLevel(draft).ceil = h;
            recomputeElevations(draft);
          });
        }}
        onUploadBg={(file) => handleUploadBg(file)}
        onRotateBg={handleRotateBg}
        onBgAlphaChange={setBgAlpha}
        onGoalChange={setGoal}
        onGenerateOptions={handleGenerateOptions}
        onApplyOption={(idx) => applyOption(options, idx)}
        onRestoreOriginal={handleRestoreOriginal}
        onDoneTo3D={() => {
          setFocusRect(null);
          setWorkMode('view');
          setDrawerOpen(false);
          setMobileSheetOpen(false);
          setMode('orbit');
        }}
      />
    ) : activeStep === 'export' ? (
      <ExportPanel
        planName={plan.name || 'Căn hộ & Nhà 3D'}
        onGoToVideo={() => {
          setWorkMode('view');
          setMode('walk');
          setDrawerOpen(false);
          setMobileSheetOpen(false);
          showToast('Đã chuyển sang Đi bộ — bấm nút Quay bên phải để bắt đầu quay');
        }}
        onDownloadJson={handleDownloadJson}
      />
    ) : (
      <RoutePanel {...routeControls} />
    );

  const showTopUndo = workMode === 'design' && activeStep === 'floorplan' && canUndo;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--bg)] text-[var(--ink)]">
      {/* Top Bar: Mobile = sleek 1-row bar (name ▾ · [Xem|Thiết kế] · ⋯); Desktop = full bar */}
      <header className="z-30 shrink-0 border-b border-[var(--line)] bg-white">
        {/* Mobile 1-row Header (< md) */}
        <div className="flex h-12 w-full items-center justify-between gap-2 px-2.5 md:hidden">
          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              handleOpenLibrary();
            }}
            aria-label="Mở Dự án của tôi"
            className="font-display group flex h-9 min-w-0 flex-1 items-center gap-1 rounded-lg px-1 text-left text-sm font-bold tracking-tight text-[var(--ink)] active:bg-[var(--surface-muted)]"
          >
            <span className="truncate">{hasProject ? plan.name || 'Dự án' : 'Căn hộ & Nhà 3D'}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--mute)]" />
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            {hasProject ? (
              <div
                role="group"
                aria-label="Chuyển chế độ Xem hoặc Thiết kế"
                className="flex shrink-0 items-center gap-0.5 rounded-xl bg-[var(--surface-muted)] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    handleWorkModeChange('view');
                  }}
                  aria-pressed={workMode === 'view'}
                  className={`h-8 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                    workMode === 'view'
                      ? 'bg-white text-[var(--accent)] shadow-xs'
                      : 'text-[var(--mute)]'
                  }`}
                >
                  Xem
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    handleWorkModeChange('design');
                  }}
                  aria-pressed={workMode === 'design'}
                  className={`h-8 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                    workMode === 'design'
                      ? 'bg-white text-[var(--accent)] shadow-xs'
                      : 'text-[var(--mute)]'
                  }`}
                >
                  Thiết kế
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-2.5 text-xs font-semibold text-white"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Nạp JSON</span>
              </button>
            )}

            <div ref={mobileMoreRef} className="relative">
              <button
                type="button"
                onClick={() => setMobileMoreOpen((v) => !v)}
                aria-expanded={mobileMoreOpen}
                aria-label="Menu dự án và cài đặt"
                className={`relative flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                  mobileMoreOpen
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                <MoreHorizontal className="h-5 w-5" />
                {unackedNotes.length > 0 && (
                  <span
                    className={`absolute top-1.5 right-1.5 h-2 w-2 rounded-full ring-2 ring-white ${
                      highestNoteSeverity === 'error'
                        ? 'bg-[#b42318]'
                        : highestNoteSeverity === 'warning'
                          ? 'bg-amber-500'
                          : 'bg-[var(--accent)]'
                    }`}
                  />
                )}
              </button>

              {mobileMoreOpen && (
                <div className="absolute top-full right-0 z-50 mt-1.5 w-56 rounded-2xl border border-[var(--line)] bg-white p-2 shadow-xl">
                  <div className="space-y-1">
                    {unifiedNotes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileMoreOpen(false);
                          setNotesModalOpen(true);
                        }}
                        className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3 text-left text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                      >
                        <span className="flex items-center gap-2">
                          {highestNoteSeverity === 'error' ? (
                            <AlertCircle className="h-4 w-4 text-[#b42318]" />
                          ) : highestNoteSeverity === 'warning' ? (
                            <AlertTriangle className="h-4 w-4 text-amber-600" />
                          ) : (
                            <Info className="h-4 w-4 text-[var(--accent)]" />
                          )}
                          <span>Lưu ý bản vẽ</span>
                        </span>
                        <span
                          className={`tabular-nums rounded-md px-1.5 py-0.5 text-xs font-bold ${
                            highestNoteSeverity === 'error'
                              ? 'bg-red-50 text-[#b42318]'
                              : highestNoteSeverity === 'warning'
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-[var(--surface-muted)] text-[var(--ink)]'
                          }`}
                        >
                          {unackedNotes.length > 0 ? unackedNotes.length : unifiedNotes.length}
                        </span>
                      </button>
                    )}

                    {showTopUndo && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileMoreOpen(false);
                          handleUndo();
                        }}
                        className="flex min-h-[44px] w-full items-center gap-2 rounded-xl px-3 text-left text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                      >
                        <Undo2 className="h-4 w-4 text-[var(--mute)]" />
                        <span>Hoàn tác</span>
                      </button>
                    )}

                    {hasProject && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileMoreOpen(false);
                          handleSaveToLibrary();
                        }}
                        className="flex min-h-[44px] w-full items-center gap-2 rounded-xl px-3 text-left text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                      >
                        <Save className="h-4 w-4 text-[var(--accent)]" />
                        <span>Lưu dự án</span>
                      </button>
                    )}
                  </div>

                  <div className="mt-2 border-t border-[var(--line)] pt-2">
                    <div className="mb-1.5 px-1 text-xs font-semibold text-[var(--mute)]">
                      Chất lượng đồ họa
                    </div>
                    <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--surface-muted)] p-1">
                      {(['lite', 'high'] as GraphicsQuality[]).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setUi((prev) => ({ ...prev, graphics: g }))}
                          className={`min-h-[38px] rounded-lg text-xs font-semibold ${
                            graphics === g
                              ? 'bg-white text-[var(--ink)] shadow-xs'
                              : 'text-[var(--mute)]'
                          }`}
                        >
                          {g === 'lite' ? 'Nhẹ' : 'Cao'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Desktop Full Header (>= md) */}
        <div className="hidden min-h-[52px] flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 px-3.5 py-1.5 md:flex">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          {/* Clickable project name opens Dự án của tôi */}
          <button
            type="button"
            onClick={handleOpenLibrary}
            aria-label="Mở Dự án của tôi"
            title={`${hasProject ? plan.name || 'Dự án' : 'Căn hộ & Nhà 3D'} — Bấm để mở Dự án của tôi`}
            className="font-display group flex h-9 min-w-0 max-w-[210px] items-center gap-1 rounded-lg px-2 text-left text-[15px] font-bold tracking-tight text-[var(--ink)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]"
          >
            <span className="truncate">{hasProject ? plan.name || 'Dự án' : 'Căn hộ & Nhà 3D'}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--mute)] transition-colors group-hover:text-[var(--accent)]" />
          </button>

          {/* Mode switch [Xem | Thiết kế] right after project name */}
          {hasProject && (
            <div
              role="group"
              aria-label="Chuyển chế độ Xem hoặc Thiết kế"
              className="flex shrink-0 items-center gap-0.5 rounded-xl bg-[var(--surface-muted)] p-0.5"
            >
              <button
                type="button"
                onClick={() => handleWorkModeChange('view')}
                aria-pressed={workMode === 'view'}
                className={`h-8 whitespace-nowrap rounded-lg px-2 text-xs font-semibold transition-colors sm:px-3 ${
                  workMode === 'view'
                    ? 'bg-white text-[var(--accent)] shadow-xs'
                    : 'text-[var(--mute)] hover:text-[var(--ink)]'
                }`}
              >
                Xem
              </button>
              <button
                type="button"
                onClick={() => handleWorkModeChange('design')}
                aria-pressed={workMode === 'design'}
                className={`h-8 whitespace-nowrap rounded-lg px-2 text-xs font-semibold transition-colors sm:px-3 ${
                  workMode === 'design'
                    ? 'bg-white text-[var(--accent)] shadow-xs'
                    : 'text-[var(--mute)] hover:text-[var(--ink)]'
                }`}
              >
                Thiết kế
              </button>
            </div>
          )}

          {/* Desktop 5 Design tabs placed on the same row (wrap cleanly to row 2 if viewport is narrow) */}
          {hasProject && workMode === 'design' && (
            <nav
              aria-label="Các công cụ thiết kế"
              className="hidden flex-wrap items-center gap-0.5 rounded-xl bg-[var(--surface-muted)] p-0.5 md:flex"
            >
              {DESIGN_TABS.map(({ id, label }) => {
                const active = drawerOpen && activeStep === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleStepClick(id)}
                    className={`h-8 whitespace-nowrap rounded-lg px-2.5 text-xs transition-colors lg:px-3 ${
                      active
                        ? 'bg-white font-bold text-[var(--accent)] shadow-xs'
                        : 'font-medium text-[var(--mute)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </nav>
          )}
        </div>

        {/* Right Actions */}
        <div className="flex shrink-0 items-center justify-end gap-1.5">

          {/* Inline Notes Popover Button (replaces Notes card inside Xem) */}
          {unifiedNotes.length > 0 && (
            <div ref={notesMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setGearOpen(false);
                  setNotesPopoverOpen((v) => !v);
                }}
                aria-expanded={notesPopoverOpen}
                title="Lưu ý của bản vẽ"
                aria-label="Lưu ý của bản vẽ"
                className={`flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-xs font-semibold transition-colors sm:h-8 ${
                  notesPopoverOpen
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : highestNoteSeverity === 'error'
                      ? 'border-red-200 bg-red-50 text-[#b42318] hover:border-red-300'
                      : highestNoteSeverity === 'warning'
                        ? 'border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-300'
                        : 'border-[var(--line)] bg-white text-[var(--ink)] hover:border-[var(--accent)]'
                }`}
              >
                {highestNoteSeverity === 'error' ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                ) : highestNoteSeverity === 'warning' ? (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Info className="h-3.5 w-3.5 shrink-0" />
                )}
                <span className="tabular-nums text-xs">
                  {unackedNotes.length > 0 ? unackedNotes.length : unifiedNotes.length}
                </span>
              </button>

              {notesPopoverOpen && (
                <div className="absolute top-full right-0 z-50 mt-1.5 flex w-[min(320px,calc(100vw-20px))] flex-col rounded-xl border border-[var(--line)] bg-white p-2.5 shadow-xl">
                  <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--line)] pb-1.5">
                    <span className="text-xs font-bold text-[var(--ink)]">
                      Lưu ý của bản vẽ ({unackedNotes.length}/{unifiedNotes.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotesPopoverOpen(false);
                        setNotesModalOpen(true);
                      }}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline"
                    >
                      Mở đầy đủ
                    </button>
                  </div>
                  <div className="clean-scroll max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
                    {unifiedNotes.slice(0, 8).map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-lg border p-2 text-xs ${
                          n.acked
                            ? 'border-[var(--line)] bg-[var(--surface-muted)]/40 opacity-70'
                            : n.severity === 'error'
                              ? 'border-red-200 bg-red-50/70'
                              : n.severity === 'warning'
                                ? 'border-amber-200 bg-amber-50/70'
                                : 'border-[var(--line)] bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setNotesPopoverOpen(false);
                              handleJumpNote(n);
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="font-semibold text-[var(--ink)]">{n.levelLabel}</div>
                            <div className="mt-0.5 leading-snug text-[var(--mute)]">{n.title}</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleNoteAck(n.id)}
                            className="shrink-0 rounded-md border border-[var(--line)] bg-white px-2 py-1 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                          >
                            {n.acked ? 'Mở lại' : 'Đã xem'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  {unackedNotes.length > 1 && (
                    <button
                      type="button"
                      onClick={handleAckAllNotes}
                      className="mt-2 min-h-[36px] rounded-lg border border-[var(--line)] bg-white text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                    >
                      Đánh dấu đã xem tất cả
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {showTopUndo && (
            <button
              type="button"
              onClick={handleUndo}
              title="Hoàn tác thao tác sửa mặt bằng"
              aria-label="Hoàn tác"
              className="flex h-9 items-center gap-1 rounded-lg border border-[var(--line)] bg-white px-2.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Hoàn tác</span>
            </button>
          )}

          {hasProject && workMode === 'design' && (
            <button
              type="button"
              onClick={() => handleStepClick('export')}
              title="Xuất dữ liệu dự án"
              aria-label="Xuất"
              className={`hidden h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors md:flex ${
                drawerOpen && activeStep === 'export'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--line)] bg-white text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]'
              }`}
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Xuất</span>
            </button>
          )}

          {hasProject && (
            <button
              type="button"
              onClick={handleSaveToLibrary}
              title="Lưu vào Dự án của tôi"
              aria-label="Lưu vào Dự án của tôi"
              className="flex h-9 items-center gap-1 rounded-lg border border-[var(--line)] bg-white px-2.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Save className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span className="hidden sm:inline">Lưu</span>
            </button>
          )}
          {!hasProject && (
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:opacity-95"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Nạp bản vẽ / JSON</span>
            </button>
          )}

          <div ref={gearMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setNotesPopoverOpen(false);
                setGearOpen((v) => !v);
              }}
              title="Cài đặt đồ họa"
              aria-label="Cài đặt đồ họa"
              aria-expanded={gearOpen}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors sm:h-8 sm:w-8 ${
                gearOpen
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--line)] bg-white text-[var(--ink)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>

            {gearOpen && (
              <div className="absolute top-full right-0 z-50 mt-1.5 w-48 rounded-xl border border-[var(--line)] bg-white p-2.5 shadow-lg">
                <div className="mb-1.5 text-xs font-bold tracking-wide text-[var(--mute)] uppercase">
                  Chất lượng đồ họa
                </div>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-muted)] p-0.5">
                  {(['lite', 'high'] as GraphicsQuality[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setUi((prev) => ({ ...prev, graphics: g }))}
                      className={`min-h-[34px] rounded-md text-xs font-semibold ${
                        graphics === g ? 'bg-white text-[var(--ink)] shadow-xs' : 'text-[var(--mute)]'
                      }`}
                    >
                      {g === 'lite' ? 'Nhẹ' : 'Cao'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        </div>
      </header>

      {/* Main Workspace Area */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        {/* Viewport container shrinks cleanly when desktop design drawer is open so renderer auto-resizes to full visible width */}
        <div
          className={`h-full w-full transition-[padding] duration-150 ${
            workMode === 'design' && drawerOpen ? 'md:pr-[320px]' : ''
          }`}
        >
          {!hasProject ? (
            <div className="flex h-full w-full items-center justify-center bg-[var(--bg)] p-6">
              <div className="flex w-full max-w-md flex-col items-center rounded-2xl border border-[var(--line)] bg-white px-6 py-8 text-center shadow-sm">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <FolderOpen className="h-6 w-6" />
                </div>
                <h1 className="font-display text-lg font-bold text-[var(--ink)]">
                  Chưa có dự án nào
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--mute)]">
                  Nạp file JSON mặt bằng (<code className="rounded bg-[var(--surface-muted)] px-1 py-0.5 text-xs text-[var(--ink)]">canho3d/2</code>) hoặc ảnh/PDF bản vẽ để bắt đầu dựng mô hình 3D.
                </p>
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white shadow-xs transition-opacity hover:opacity-95"
                >
                  <Upload className="h-4 w-4" />
                  <span>Nạp bản vẽ / JSON</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <Viewport3D
                ref={viewportRef}
                plan={plan}
                palette={palette}
                ui={ui}
                mode={mode}
                night={night}
                graphics={graphics}
                foldOpen={foldOpen}
                slideOpen={slideOpen}
                walkLevel={walkLevel}
                orbitView={orbitView}
                resetOverviewSignal={resetOverviewSignal}
                drawerOpen={workMode === 'design' && drawerOpen}
                mobileSheetOpen={workMode === 'design' && mobileSheetOpen}
                workMode={workMode}
                onWalkLevelChange={setWalkLevel}
                onSelectLevel={handleSelectLevel}
                onOrbitViewChange={setOrbitView}
                onSwitchMode={handleModeChange}
                onToggleNight={() => setNight((v) => !v)}
                onToggleFold={() => setFoldOpen((v) => !v)}
                onToggleSlide={() => setSlideOpen((v) => !v)}
                onStartAutoTour={routeControls.onAutoPlay}
                onOpenEdit={() => handleStepClick('floorplan')}
              />

              {mode === 'edit' && (
                <FloorPlanEditor
                  plan={plan}
                  tool={tool}
                  furnType={furnType}
                  selected={selected}
                  bg={bg}
                  bgAlpha={bgAlpha}
                  resetViewSignal={resetViewSignal}
                  focusRect={focusRect}
                  onSelect={setSelected}
                  onToolChange={setTool}
                  onMutate={mutatePlan}
                  onScaleBg={(multiplier) => {
                    const idx = activeIdx(plan);
                    setBgsByLevel((prev) => {
                      const cur = prev[idx];
                      if (!cur) return prev;
                      return { ...prev, [idx]: { ...cur, m: cur.m * multiplier } };
                    });
                  }}
                  onMessage={setEditMessage}
                />
              )}

              {mode === 'route' && (
                <RoutePlannerCanvas
                  plan={plan}
                  lvIdx={routeLvIdx}
                  drawMode={routeDrawMode}
                  points={routePoints}
                  segs={routeSegs}
                  stairs={routeStairs}
                  onLvIdxChange={setRouteLvIdx}
                  onAddPoint={handleAddRoutePoint}
                />
              )}
            </>
          )}
        </div>

        {/* Single Desktop Right Inspector Drawer (320 px, collapsible with H) in Thiết kế mode */}
        {workMode === 'design' && (
          <div
            className={`absolute top-0 right-0 bottom-0 z-20 hidden transition-transform duration-150 md:flex ${
              drawerOpen ? 'translate-x-0' : 'translate-x-[320px]'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setDrawerOpen((v) => {
                  const next = !v;
                  if (next && !activeStep) setActiveStep('style');
                  return next;
                });
              }}
              title={drawerOpen ? 'Thu gọn bảng phải (H)' : 'Mở bảng phải (H)'}
              aria-label={drawerOpen ? 'Thu gọn bảng điều khiển' : 'Mở bảng điều khiển'}
              className="mt-3 -ml-7 flex h-11 w-7 items-center justify-center rounded-l-xl border border-r-0 border-[var(--line)] bg-white/95 text-[var(--ink)] shadow-sm backdrop-blur-sm hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              {drawerOpen ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>

            <aside className="flex h-full w-[320px] flex-col border-l border-[var(--line)] bg-[var(--panel)] shadow-sm">
              <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] px-3.5">
                <h2 className="font-display text-[13px] font-bold text-[var(--ink)]">
                  {activeStepTitle}
                </h2>
                <span
                  className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                    activeIs2D
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]/20'
                  }`}
                >
                  {activeIs2D ? '2D' : '3D'}
                </span>
              </div>
              <div className="clean-scroll min-h-0 flex-1 overflow-y-auto p-3.5">
                {panelContent}
              </div>
            </aside>
          </div>
        )}

        {/* Mobile Draggable Bottom Sheet (defaults to 42% <= 45% so 3D model remains clearly visible) */}
        {workMode === 'design' && mobileSheetOpen && (
          <BottomSheet
            title={activeStepTitle}
            is2D={activeIs2D}
            resetKey={activeStep}
            onClose={() => {
              setMobileSheetOpen(false);
              if (activeStep === 'route' || mode === 'route') {
                setActiveStep(null);
                setMode('orbit');
              }
            }}
          >
            {panelContent}
          </BottomSheet>
        )}

        {/* Toast notification */}
        {toast && (
          <div className="pointer-events-none fixed bottom-16 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-xl bg-[#1f2428] px-3.5 py-2 text-center text-xs font-medium text-white shadow-lg md:bottom-5">
            {toast}
          </div>
        )}

        {/* Drag & drop overlay */}
        {dropActive && (
          <div className="pointer-events-none absolute inset-3 z-40 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--accent)] bg-[#1b5e4e]/12">
            <Upload className="h-8 w-8 text-[var(--accent)]" />
            <p className="font-display text-base font-semibold text-[var(--accent)]">
              Thả ảnh / PDF bản vẽ hoặc file .json vào đây
            </p>
          </div>
        )}
      </main>

      {/* Mobile 5-tab Bottom Navigation Bar (only in Thiết kế mode so Xem mode stays clean & unobstructed) */}
      {hasProject && workMode === 'design' && (
        <nav
          aria-label="Điều hướng thiết kế"
          className="z-30 grid h-14 shrink-0 grid-cols-5 border-t border-[var(--line)] bg-white md:hidden"
        >
          {DESIGN_TABS.map(({ id, label, shortLabel, icon: Icon }) => {
            const active = mobileSheetOpen && activeStep === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleStepClick(id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 px-0.5 text-xs leading-tight transition-colors ${
                  active ? 'font-bold text-[var(--accent)]' : 'font-medium text-[var(--mute)]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="whitespace-nowrap">{shortLabel || label}</span>
              </button>
            );
          })}
        </nav>
      )}

      <ImportModal
        open={importModalOpen}
        levelCount={ls.length}
        hasActivePlan={hasProject}
        onClose={() => setImportModalOpen(false)}
        onImportFullJsonText={handleImportJsonText}
        onImportSingleLevelJsonText={handleImportSingleLevelJsonText}
        onImportJsonFile={handleImportPlanFile}
        onStartManualFloor={handleStartManualFloor}
      />

      {dupPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dup-plan-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
          onClick={() => setDupPrompt(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[var(--line)] bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="dup-plan-title" className="font-display text-base font-bold text-[var(--ink)]">
              Trùng tên dự án
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--mute)]">
              Đã có dự án <strong className="font-semibold text-[var(--ink)]">“{dupPrompt.existing.name}”</strong> trong Dự án của tôi. Bạn muốn ghi đè lên bản cũ hay lưu thành bản mới?
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleDupOverwrite}
                className="min-h-[42px] w-full rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white transition-opacity hover:opacity-95"
              >
                Ghi đè
              </button>
              <button
                type="button"
                onClick={handleDupSaveNew}
                className="min-h-[42px] w-full rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
              >
                Lưu thành bản mới
              </button>
              <button
                type="button"
                onClick={() => setDupPrompt(null)}
                className="min-h-[38px] w-full rounded-xl px-4 text-sm font-medium text-[var(--mute)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
              >
                Hủy
              </button>
            </div>
          </div>
        </div>
      )}

      <NotesModal
        open={notesModalOpen}
        notes={unifiedNotes}
        onClose={() => setNotesModalOpen(false)}
        onJump={handleJumpNote}
        onToggleAck={handleToggleNoteAck}
        onAckAll={handleAckAllNotes}
      />
    </div>
  );
}
