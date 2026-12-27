import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  FolderOpen,
  Home,
  Moon,
  MoreHorizontal,
  Palette,
  PanelRightClose,
  PanelRightOpen,
  Save,
  Sun,
  Upload,
} from 'lucide-react';
import { EditPanel } from './components/EditPanel';
import { FloorPlanEditor } from './components/FloorPlanEditor';
import { ImportModal } from './components/ImportModal';
import { RoutePlanner } from './components/RoutePlanner';
import { StylePanel } from './components/StylePanel';
import { Viewport3D, type Viewport3DHandle } from './components/Viewport3D';
import { makeOptions } from './core/layoutGen';
import {
  activeIdx,
  clonePlan,
  curLevel,
  formatSchemaIssues,
  isMulti,
  levelsOf,
  normalizeToV2,
  sampleC16,
  sampleTownhouse3F,
  toMultiPlan,
  validatePlanSchema,
} from './core/plan';
import { runPlanChecks, type PlanCheckIssue } from './core/planChecks';
import { sampleHouseA } from './core/sampleHouseA';
import {
  deleteSavedPlan,
  loadSavedPlans,
  savePlanToLibrary,
  type SavedPlanEntry,
} from './core/savedPlans';
import {
  BUILTIN_STYLES,
  computeEffectivePalette,
  DEF_STYLE,
  fetchBuiltInStyles,
  loadSavedUserStyles,
  mergeStyles,
  parseStyleFiles,
  saveUserStyles,
  STATE_KEY,
  STYLE_KEY,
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
  SavedRoute,
  SelectedEntity,
  StairSpec,
  StyleStatus,
  UiPrefs,
} from './types/app';

const DEFAULT_GRAPHICS: GraphicsQuality =
  typeof window !== 'undefined' && window.innerWidth < 768 ? 'lite' : 'high';

const INITIAL_UI: UiPrefs = {
  tone: 'mid',
  accentIdx: 0,
  density: 'vua',
  search: '',
  graphics: DEFAULT_GRAPHICS,
};

function loadInitialState() {
  let plan = sampleC16();
  let styleId = 'japandi';
  let custom: Record<string, ColorOverride> = {};
  let ui: UiPrefs = { ...INITIAL_UI };
  try {
    const saved = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
    if (saved) {
      if (saved.plan && (Array.isArray(saved.plan.walls) || isMulti(saved.plan))) {
        plan = saved.plan;
      }
      if (typeof saved.style === 'string') styleId = saved.style;
      if (saved.custom && typeof saved.custom === 'object') custom = saved.custom;
      if (saved.ui && typeof saved.ui === 'object') {
        ui = { ...ui, ...saved.ui };
        if (ui.graphics !== 'lite' && ui.graphics !== 'high') ui.graphics = DEFAULT_GRAPHICS;
      }
    }
  } catch {
    // ignore corrupted localStorage
  }
  return { plan, styleId, custom, ui };
}

export default function App() {
  const initial = useMemo(() => loadInitialState(), []);
  const viewportRef = useRef<Viewport3DHandle | null>(null);
  const dragDepthRef = useRef(0);
  const histRef = useRef<string[]>([]);

  const [plan, setPlan] = useState<Plan>(initial.plan);
  const [canUndo, setCanUndo] = useState(false);

  const [fetchedStyles, setFetchedStyles] = useState<Map<string, InteriorStyle>>(new Map());
  const [userStyles, setUserStyles] = useState<Map<string, InteriorStyle>>(() =>
    loadSavedUserStyles(),
  );
  const [styleId, setStyleId] = useState<string>(initial.styleId);
  const [customColors, setCustomColors] = useState<Record<string, ColorOverride>>(initial.custom);
  const [ui, setUi] = useState<UiPrefs>(initial.ui);
  const [styleStatus, setStyleStatus] = useState<StyleStatus>({ message: '', isError: false });

  const [mode, setMode] = useState<AppMode>('walk');
  const [night, setNight] = useState(false);
  const [foldOpen, setFoldOpen] = useState(true);
  const [slideOpen, setSlideOpen] = useState(true);
  const [walkLevel, setWalkLevel] = useState(0);
  const [orbitView, setOrbitView] = useState<OrbitView>('level');
  const [photoActive, setPhotoActive] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const projectMenuRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  // Layout generator state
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
  const [focusRect, setFocusRect] = useState<Rect | null>(null);
  const [savedPlans, setSavedPlans] = useState<SavedPlanEntry[]>(() => loadSavedPlans());
  const [editMessage, setEditMessage] = useState('Bấm để chọn, kéo để dời. Phím R xoay, Delete xóa.');
  const [resetViewSignal, setResetViewSignal] = useState(0);

  const actLv = activeIdx(plan);
  const bg = bgsByLevel[actLv] || null;
  const checkIssues = useMemo(() => runPlanChecks(plan), [plan]);

  useEffect(() => {
    if (!focusRect) return;
    const t = window.setTimeout(() => setFocusRect(null), 4500);
    return () => window.clearTimeout(t);
  }, [focusRect]);

  // Close top header popovers on outside click or Escape
  useEffect(() => {
    if (!projectMenuOpen && !moreMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (projectMenuOpen && projectMenuRef.current && !projectMenuRef.current.contains(target)) {
        setProjectMenuOpen(false);
      }
      if (moreMenuOpen && moreMenuRef.current && !moreMenuRef.current.contains(target)) {
        setMoreMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProjectMenuOpen(false);
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [projectMenuOpen, moreMenuOpen]);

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
  const graphics: GraphicsQuality = ui.graphics === 'lite' || ui.graphics === 'high' ? ui.graphics : DEFAULT_GRAPHICS;

  // Persist app state to localStorage (`canho3d.v1`)
  useEffect(() => {
    try {
      localStorage.setItem(
        STATE_KEY,
        JSON.stringify({ plan, style: activeStyle.id, custom: customColors, ui }),
      );
    } catch {
      // ignore storage quota errors
    }
  }, [plan, activeStyle.id, customColors, ui]);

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

  // Global drag-and-drop JSON style importer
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
            // fall through to style importer for error reporting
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
        setDrawerOpen((v) => !v);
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
  }, [mode, selected, plan]);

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
    const fallback = mergeStyles(fetchedStyles, new Map())[0]?.id || 'japandi';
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
      setOptionNote('Chưa có phòng trên tầng này. Vào "Sửa mặt bằng" và vẽ từng phòng trước.');
      return;
    }
    const opts = makeOptions(lv, goal, nextSeed, ui.density);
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

  const handleModeChange = (m: AppMode) => {
    setProjectMenuOpen(false);
    setMoreMenuOpen(false);
    if (photoActive) viewportRef.current?.stopPhoto();
    if (m !== 'walk') viewportRef.current?.stopPlayback();
    setMode(m);
    if (m === 'walk') {
      setDrawerOpen(false);
      setMobileSheetOpen(false);
    } else if (m === 'edit') {
      setDrawerOpen(true);
      setResetViewSignal((n) => n + 1);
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

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(plan));
      setEditMessage('Đã sao chép mã mặt bằng vào khay nhớ tạm.');
    } catch {
      setEditMessage('Đã điền mã vào ô bên trên. Hãy bấm Ctrl+C để sao chép.');
    }
  };

  const applyLoadedPlan = (loaded: Plan, note: string, targetLevelIdx = 0) => {
    clearOptions();
    setFocusRect(null);
    setPlan((prev) => {
      histRef.current.push(JSON.stringify(prev));
      return loaded;
    });
    setCanUndo(true);
    setSelected(null);
    setWalkLevel(targetLevelIdx);
    setResetViewSignal((n) => n + 1);
    setEditMessage(note);
  };

  const handleValidatedPlan = (parsed: unknown, sourceLabel: string): boolean => {
    const check = validatePlanSchema(parsed);
    if (!check.ok) {
      setEditMessage(`JSON không hợp lệ (${formatSchemaIssues(check.errors, 4)}).`);
      return false;
    }
    const normalized = normalizeToV2(parsed as Plan);
    const noteParts = [
      `Đã nạp ${sourceLabel} (${check.schema === 'canho3d/2' ? 'canho3d/2' : 'chuyển từ bản cũ sang canho3d/2'}).`,
    ];
    if (check.warnings.length) {
      noteParts.push(`${check.warnings.length} cảnh báo: ${formatSchemaIssues(check.warnings, 2)}.`);
    }
    if (normalized.conflicts?.length) {
      noteParts.push(`${normalized.conflicts.length} mâu thuẫn cần kiểm tra trong dữ liệu.`);
    }
    setBgsByLevel({});
    setMode('edit');
    applyLoadedPlan(normalized, noteParts.join(' '), 0);
    return true;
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
      setMode('edit');
      const warnText = check.warnings.length
        ? ` · ${check.warnings.length} cảnh báo: ${formatSchemaIssues(check.warnings, 2)}.`
        : '';
      applyLoadedPlan(candidate, `Đã thêm tầng “${nextLv.name}” (giữ nguyên ${levels.length} tầng trước)${warnText}`, newIdx);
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

    setMode('edit');
    applyLoadedPlan(
      base,
      opts.file
        ? `Đã mở tầng “${opts.levelName}”. Đang nạp ảnh nền…`
        : `Đã mở tầng “${opts.levelName}”. Chọn công cụ Tường hoặc Cột để vẽ.`,
      targetIdx,
    );

    if (opts.file) {
      await handleUploadBg(opts.file, targetIdx);
    } else {
      setTool('wall');
    }
  };

  const handleJumpIssue = (issue: PlanCheckIssue) => {
    setMode('edit');
    setSelected(null);
    if (isMulti(plan) && issue.levelIdx !== activeIdx(plan)) {
      mutatePlan((draft) => {
        draft.activeLevel = issue.levelIdx;
      }, true);
    }
    setWalkLevel(issue.levelIdx);
    setFocusRect(issue.rect);
    setResetViewSignal((n) => n + 1);
    setEditMessage(`[${issue.levelName}] ${issue.message}`);
  };

  const handleLoadSampleHouseA = () => {
    setBgsByLevel({});
    setMode('edit');
    applyLoadedPlan(
      sampleHouseA(),
      'Đã nạp mẫu Nhà phố 5x10 – phương án A (canho3d/2 · thang 21 bậc · cột thẳng trục).',
      0,
    );
  };

  const handleImportPlanFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      handleValidatedPlan(parsed, `mặt bằng từ ${file.name}`);
    } catch {
      setEditMessage(`File ${file.name} không đúng cú pháp JSON.`);
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(plan.name || 'mat-bang').toLowerCase().replace(/\s+/g, '-')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const panelContent =
    mode === 'edit' ? (
      <EditPanel
        plan={plan}
        tool={tool}
        furnType={furnType}
        selected={selected}
        bg={bg}
        bgAlpha={bgAlpha}
        canUndo={canUndo}
        message={editMessage}
        checkIssues={checkIssues}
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
          const act = activeIdx(plan);
          if (!act) return;
          mutatePlan((draft) => {
            const prev = levelsOf(draft)[act - 1];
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
        onNewPlan={() => {
          clearOptions();
          histRef.current.push(JSON.stringify(plan));
          setCanUndo(true);
          setBgsByLevel({});
          setFocusRect(null);
          setPlan({ name: 'Mới', ceil: 3, walls: [], openings: [], rooms: [], items: [] });
          setSelected(null);
          setWalkLevel(0);
          setResetViewSignal((n) => n + 1);
          setEditMessage('Bản trống. Tải ảnh nền, đặt tỷ lệ rồi bắt đầu vẽ.');
        }}
        onResetSample={() => {
          clearOptions();
          histRef.current.push(JSON.stringify(plan));
          setCanUndo(true);
          setBgsByLevel({});
          setFocusRect(null);
          setPlan(sampleC16());
          setSelected(null);
          setWalkLevel(0);
          setResetViewSignal((n) => n + 1);
          setEditMessage('Đã khôi phục mẫu căn hộ C-16.');
        }}
        onLoadSampleHouseA={handleLoadSampleHouseA}
        onLoadTownhouse3F={() => {
          setBgsByLevel({});
          applyLoadedPlan(sampleTownhouse3F(), 'Đã nạp mẫu Nhà phố 3 tầng cũ (Trệt – Lầu 1 – Sân thượng).');
        }}
        onOpenImportModal={() => setImportModalOpen(true)}
        onJumpIssue={handleJumpIssue}
        onConfirmAndBuild3D={() => {
          setFocusRect(null);
          setMode('orbit');
        }}
        onCopyJson={handleCopyJson}
        onImportJsonText={(txt) => {
          handleImportJsonText(txt);
        }}
        onImportPlanFile={handleImportPlanFile}
        onDownloadJson={handleDownloadJson}
        savedPlans={savedPlans}
        onSaveCurrentToLibrary={() => {
          const saved = savePlanToLibrary(plan, plan.name || 'Mặt bằng mới');
          setSavedPlans(saved.list);
          setEditMessage(
            saved.ok
              ? `Đã lưu “${saved.entry?.name}” vào Thư viện.`
              : 'Bộ nhớ trình duyệt đã đầy, hãy xuất JSON sao lưu hoặc xóa bớt bản cũ.',
          );
        }}
        onOpenSavedPlan={(entry) => {
          setBgsByLevel({});
          applyLoadedPlan(entry.plan, `Đã mở “${entry.name}” từ Thư viện.`);
        }}
        onDeleteSavedPlan={(id) => {
          setSavedPlans(deleteSavedPlan(id));
          setEditMessage('Đã xóa mặt bằng khỏi Thư viện.');
        }}
        onExportSavedPlan={(entry) => {
          const blob = new Blob([JSON.stringify(entry.plan, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${entry.name.toLowerCase().replace(/\s+/g, '-')}.json`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}
      />
    ) : (
      <StylePanel
        styles={stylesList}
        activeStyle={activeStyle}
        palette={palette}
        ui={ui}
        colorOverride={customColors[activeStyle.id]}
        styleStatus={styleStatus}
        night={night}
        graphics={graphics}
        foldOpen={foldOpen}
        slideOpen={slideOpen}
        currentLevel={curLevel(plan)}
        options={options}
        chosenOption={chosenOption}
        optionNote={optionNote}
        goal={goal}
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
        onToggleNight={() => setNight((v) => !v)}
        onGraphicsChange={(g) => setUi((prev) => ({ ...prev, graphics: g }))}
        onToggleFold={() => setFoldOpen((v) => !v)}
        onToggleSlide={() => setSlideOpen((v) => !v)}
        onImportFiles={handleImportStyleFiles}
        onReloadBuiltIn={() => reloadBuiltIn(false)}
        onResetLibrary={handleResetLibrary}
        onGoalChange={setGoal}
        onGenerateOptions={handleGenerateOptions}
        onApplyOption={(idx) => applyOption(options, idx)}
        onRestoreOriginal={handleRestoreOriginal}
      />
    );

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--bg)] text-[var(--ink)]">
      {/* Compact responsive header: Dự án · Đi bộ · Lộ trình · Toàn cảnh · Sửa */}
      <header className="z-30 flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-[var(--line)] bg-white px-3 py-2 sm:h-13 sm:flex-nowrap sm:gap-3 sm:px-4 sm:py-0">
        <span className="font-display order-1 shrink-0 whitespace-nowrap text-[15px] font-bold tracking-tight text-[var(--ink)] md:text-base">
          Căn hộ &amp; Nhà 3D
        </span>

        {/* Workspace Main Navigation */}
        <nav className="order-3 flex w-full items-center gap-0.5 rounded-lg bg-[var(--surface-muted)] p-0.5 sm:order-2 sm:w-auto sm:p-1">
          {/* Dự án dropdown trigger */}
          <div ref={projectMenuRef} className="relative flex-1 sm:flex-none">
            <button
              onClick={() => {
                setMoreMenuOpen(false);
                setProjectMenuOpen((v) => !v);
              }}
              aria-expanded={projectMenuOpen}
              className={`flex w-full items-center justify-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1.5 text-xs font-semibold transition-colors sm:w-auto sm:px-3 ${
                projectMenuOpen
                  ? 'bg-white text-[var(--ink)] shadow-xs'
                  : 'text-[var(--mute)] hover:text-[var(--ink)]'
              }`}
            >
              <span>Dự án</span>
              <ChevronDown className="h-3 w-3 shrink-0 opacity-70" />
            </button>

            {projectMenuOpen && (
              <div className="absolute top-full left-0 z-50 mt-1.5 w-60 rounded-xl border border-[var(--line)] bg-white p-1.5 shadow-lg">
                <button
                  onClick={() => {
                    setProjectMenuOpen(false);
                    setImportModalOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>Nhập bản vẽ / JSON…</span>
                </button>
                <div className="my-1 border-t border-[var(--line)]" />
                <button
                  onClick={() => {
                    setProjectMenuOpen(false);
                    handleLoadSampleHouseA();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                >
                  <Home className="h-3.5 w-3.5 text-[var(--mute)]" />
                  <span>Mẫu Nhà phố 5×10 (PA A)</span>
                </button>
                <button
                  onClick={() => {
                    setProjectMenuOpen(false);
                    clearOptions();
                    histRef.current.push(JSON.stringify(plan));
                    setCanUndo(true);
                    setBgsByLevel({});
                    setFocusRect(null);
                    setPlan(sampleC16());
                    setSelected(null);
                    setWalkLevel(0);
                    setResetViewSignal((n) => n + 1);
                    setEditMessage('Đã khôi phục mẫu căn hộ C-16.');
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                >
                  <Home className="h-3.5 w-3.5 text-[var(--mute)]" />
                  <span>Mẫu căn hộ C-16</span>
                </button>
                <div className="my-1 border-t border-[var(--line)]" />
                <button
                  onClick={() => {
                    setProjectMenuOpen(false);
                    const saved = savePlanToLibrary(plan, plan.name || 'Mặt bằng mới');
                    setSavedPlans(saved.list);
                    setEditMessage(
                      saved.ok
                        ? `Đã lưu “${saved.entry?.name}” vào Thư viện.`
                        : 'Bộ nhớ trình duyệt đã đầy, hãy xuất JSON sao lưu hoặc xóa bớt bản cũ.',
                    );
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                >
                  <Save className="h-3.5 w-3.5 text-[var(--mute)]" />
                  <span>Lưu vào Thư viện</span>
                </button>
                <button
                  onClick={() => {
                    setProjectMenuOpen(false);
                    handleDownloadJson();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--mute)]" />
                  <span>Xuất JSON</span>
                </button>
              </div>
            )}
          </div>

          {(
            [
              ['walk', 'Đi bộ'],
              ['route', 'Lộ trình'],
              ['orbit', 'Toàn cảnh'],
              ['edit', 'Sửa'],
            ] as [AppMode, string][]
          ).map(([m, lbl]) => (
            <button
              key={m}
              onClick={() => handleModeChange(m)}
              className={`flex-1 whitespace-nowrap rounded-md px-1.5 py-1.5 text-xs font-semibold transition-colors sm:flex-none sm:px-3 ${
                mode === m
                  ? 'bg-white text-[var(--ink)] shadow-xs'
                  : 'text-[var(--mute)] hover:text-[var(--ink)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </nav>

        {/* Secondary Actions & Submenu */}
        <div className="order-2 flex shrink-0 items-center gap-1.5 sm:order-3">
          <div ref={moreMenuRef} className="relative">
            <button
              onClick={() => {
                setProjectMenuOpen(false);
                setMoreMenuOpen((v) => !v);
              }}
              aria-label="Menu phụ"
              aria-expanded={moreMenuOpen}
              title="Menu phụ"
              className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-colors ${
                moreMenuOpen
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--line)] bg-white text-[var(--ink)] hover:bg-[var(--surface-muted)]'
              }`}
            >
              <MoreHorizontal className="h-4 w-4" />
              <span className="hidden sm:inline">Khác</span>
            </button>

            {moreMenuOpen && (
              <div className="absolute top-full right-0 z-50 mt-1.5 w-56 rounded-xl border border-[var(--line)] bg-white p-1.5 shadow-lg">
                <button
                  onClick={() => {
                    setMoreMenuOpen(false);
                    if (mode !== 'walk') handleModeChange('walk');
                    setTimeout(() => viewportRef.current?.startPhoto(), 60);
                  }}
                  disabled={photoActive}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-45"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Ảnh chân thực</span>
                </button>
                <button
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setNight((v) => !v);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                >
                  {night ? (
                    <Sun className="h-3.5 w-3.5 text-amber-500" />
                  ) : (
                    <Moon className="h-3.5 w-3.5 text-[var(--mute)]" />
                  )}
                  <span>{night ? 'Chuyển ánh sáng ngày' : 'Chuyển ánh sáng đêm'}</span>
                </button>
                <button
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setUi((prev) => ({
                      ...prev,
                      graphics: graphics === 'high' ? 'lite' : 'high',
                    }));
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                >
                  <span>Đồ họa 3D</span>
                  <span className="text-[11px] font-semibold text-[var(--mute)]">
                    {graphics === 'high' ? 'Cao' : 'Nhẹ'}
                  </span>
                </button>
                {mode !== 'route' && (
                  <>
                    <div className="my-1 border-t border-[var(--line)]" />
                    <button
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setDrawerOpen((v) => !v);
                        setMobileSheetOpen((v) => !v);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                    >
                      <Palette className="h-3.5 w-3.5 text-[var(--mute)]" />
                      <span>
                        {mode === 'edit' ? 'Ẩn/hiện bảng vẽ' : 'Ẩn/hiện phong cách'}
                      </span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {mode !== 'route' && (
            <button
              onClick={() => setDrawerOpen((v) => !v)}
              title="Ẩn/hiện bảng phong cách & điều khiển (H)"
              aria-label="Ẩn/hiện bảng điều khiển"
              className="hidden h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-[var(--ink)] hover:bg-[var(--surface-muted)] md:flex"
            >
              {drawerOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
            </button>
          )}
        </div>
      </header>

      {/* Main workspace area */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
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
          drawerOpen={drawerOpen}
          mobileSheetOpen={mobileSheetOpen}
          onWalkLevelChange={(lv) => {
            setWalkLevel(lv);
          }}
          onSelectLevel={handleSelectLevel}
          onOrbitViewChange={setOrbitView}
          onJumpRoom={(view, lvIdx) => {
            if (mode !== 'walk') setMode('walk');
            setDrawerOpen(false);
            setMobileSheetOpen(false);
            viewportRef.current?.goToRoom(view, lvIdx);
          }}
          onExitToOrbit={() => handleModeChange('orbit')}
          onPhotoStateChange={setPhotoActive}
        />

        {mode === 'edit' && (
          <div className={`h-full w-full ${drawerOpen ? 'md:pr-[304px]' : ''}`}>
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
          </div>
        )}

        {mode === 'route' && (
          <RoutePlanner
            plan={plan}
            initialLevel={walkLevel}
            onSaveRoutes={(routes: SavedRoute[]) => {
              mutatePlan((draft) => {
                draft.routes = routes;
              });
            }}
            onPlayRoute={(route: SavedRoute) => {
              setMode('walk');
              setDrawerOpen(false);
              setMobileSheetOpen(false);
              window.setTimeout(() => {
                viewportRef.current?.startPlayback(route);
              }, 60);
            }}
          />
        )}

        {/* Desktop Right Inspector Drawer */}
        {!photoActive && drawerOpen && mode !== 'route' && (
          <aside className="clean-scroll absolute top-3 right-3 bottom-3 z-10 hidden w-[292px] overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-3.5 shadow-md md:block">
            {panelContent}
          </aside>
        )}

        {/* Mobile Collapsible Bottom Sheet */}
        {!photoActive && mode !== 'route' && (
          <aside
            className={`absolute right-0 bottom-0 left-0 z-20 flex flex-col rounded-t-2xl border-t border-[var(--line)] bg-[var(--panel)] shadow-[0_-6px_24px_rgba(0,0,0,0.08)] transition-transform duration-200 md:hidden ${
              mobileSheetOpen ? 'h-[42%]' : 'h-12'
            }`}
          >
            <button
              onClick={() => setMobileSheetOpen((v) => !v)}
              className="flex h-12 shrink-0 items-center justify-between px-4 text-xs font-semibold text-[var(--ink)]"
            >
              <span>
                {mode === 'edit'
                  ? 'Bảng vẽ mặt bằng'
                  : `Phong cách: ${activeStyle.name}`}
              </span>
              {mobileSheetOpen ? (
                <ChevronDown className="h-4 w-4 text-[var(--mute)]" />
              ) : (
                <ChevronUp className="h-4 w-4 text-[var(--mute)]" />
              )}
            </button>
            {mobileSheetOpen && (
              <div className="clean-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4">
                {panelContent}
              </div>
            )}
          </aside>
        )}

        {/* Drag & drop JSON overlay */}
        {dropActive && (
          <div className="pointer-events-none absolute inset-3 z-40 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--accent)] bg-[#1b5e4e]/12">
            <Upload className="h-8 w-8 text-[var(--accent)]" />
            <p className="font-display text-base font-semibold text-[var(--accent)]">
              Thả ảnh / PDF bản vẽ hoặc file .json vào đây
            </p>
          </div>
        )}
      </main>

      <ImportModal
        open={importModalOpen}
        levelCount={levelsOf(plan).length}
        onClose={() => setImportModalOpen(false)}
        onImportFullJsonText={handleImportJsonText}
        onImportSingleLevelJsonText={handleImportSingleLevelJsonText}
        onImportJsonFile={handleImportPlanFile}
        onLoadSampleHouseA={handleLoadSampleHouseA}
        onStartManualFloor={handleStartManualFloor}
      />
    </div>
  );
}
