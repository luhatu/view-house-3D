import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  PanelRightClose,
  PanelRightOpen,
  Upload,
} from 'lucide-react';
import { EditPanel } from './components/EditPanel';
import { FloorPlanEditor } from './components/FloorPlanEditor';
import { StylePanel } from './components/StylePanel';
import { Viewport3D, type Viewport3DHandle } from './components/Viewport3D';
import { makeOptions } from './core/layoutGen';
import {
  activeIdx,
  clonePlan,
  curLevel,
  isMulti,
  levelsOf,
  sampleC16,
  sampleTownhouse3F,
  toMultiPlan,
  validPlan,
} from './core/plan';
import {
  analyzeFloorplanImage,
  buildPlanFromTrace,
  populateLevelFurniture,
  type TraceResult,
} from './core/floorplanTrace';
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
  OrbitView,
  Plan,
  SelectedEntity,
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

  const [drawerOpen, setDrawerOpen] = useState(true);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [dropActive, setDropActive] = useState(false);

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
  const [bg, setBg] = useState<BgImage | null>(null);
  const [bgAlpha, setBgAlpha] = useState(0.6);
  const [traceResult, setTraceResult] = useState<TraceResult | null>(null);
  const [traceWallM, setTraceWallM] = useState(0.1);
  const [traceWidthM, setTraceWidthM] = useState('');
  const [traceDepthM, setTraceDepthM] = useState('');
  const [traceName, setTraceName] = useState('');
  const [savedPlans, setSavedPlans] = useState<SavedPlanEntry[]>(() => loadSavedPlans());
  const [editMessage, setEditMessage] = useState('Bấm để chọn, kéo để dời. Phím R xoay, Delete xóa.');
  const [resetViewSignal, setResetViewSignal] = useState(0);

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
            if (validPlan(parsed)) {
              applyLoadedPlan(parsed, `Đã nạp mặt bằng từ ${f.name}.`);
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
    const targetLevel = lv.items.length === 0 ? { ...lv, items: populateLevelFurniture(lv, activeIdx(plan)) } : lv;
    const opts = makeOptions(targetLevel, goal, nextSeed, ui.density);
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
    if (photoActive) viewportRef.current?.stopPhoto();
    setMode(m);
    if (m === 'edit') {
      setResetViewSignal((n) => n + 1);
    }
  };

  const handleSelectLevel = (idx: number) => {
    setSelected(null);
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

  const runTrace = useCallback(
    (img: HTMLImageElement, wallM: number, widthStr: string, depthStr: string): TraceResult | null => {
      try {
        const tw = Number(widthStr);
        const td = Number(depthStr);
        const res = analyzeFloorplanImage(img, {
          wallThicknessM: wallM,
          targetWidthM: Number.isFinite(tw) && tw > 1.5 ? tw : undefined,
          targetDepthM: Number.isFinite(td) && td > 1.5 ? td : undefined,
        });
        setTraceResult(res);
        setBg({ img, m: res.metersPerPx });
        return res;
      } catch {
        setTraceResult(null);
        return null;
      }
    },
    [],
  );

  const handleUploadBg = async (file: File) => {
    setEditMessage('Đang đọc & tự đo tỷ lệ bản vẽ…');
    try {
      const img = new Image();
      if (file.type === 'application/pdf') {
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
      const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setTraceName(baseName.slice(0, 40) || 'Bản vẽ mới');
      setTraceWidthM('');
      setTraceDepthM('');
      const res = runTrace(img, traceWallM, '', '');
      if (!res) {
        setBg({ img, m: 10 / Math.max(img.width, img.height) });
        setEditMessage('Đã nạp ảnh. Bấm 2 điểm đầu của một kích thước đã biết để đặt tỷ lệ.');
      } else {
        setEditMessage(
          `Đã đo tự động: ${res.levelCount} tầng · tường ~${res.wallThickPx}px · ước tính ${res.widthM} × ${res.depthM} m. Kiểm tra tỷ lệ rồi bấm “Tự dựng mặt bằng & Lưu”.`,
        );
      }
      setTool('select');
      setResetViewSignal((n) => n + 1);
    } catch {
      setEditMessage('Không đọc được file này. Hãy thử ảnh PNG/JPG chụp rõ mặt bằng.');
    }
  };

  const handleRotateBg = () => {
    if (!bg) return;
    const c = document.createElement('canvas');
    c.width = bg.img.height;
    c.height = bg.img.width;
    const g = c.getContext('2d');
    if (!g) return;
    g.translate(c.width / 2, c.height / 2);
    g.rotate(Math.PI / 2);
    g.drawImage(bg.img, -bg.img.width / 2, -bg.img.height / 2);
    const img = new Image();
    img.onload = () => {
      const res = runTrace(img, traceWallM, traceWidthM, traceDepthM);
      if (!res) setBg({ img, m: bg.m });
      setResetViewSignal((n) => n + 1);
    };
    img.src = c.toDataURL();
  };

  const handleBuildFromTrace = () => {
    if (!traceResult) return;
    const tw = Number(traceWidthM);
    const td = Number(traceDepthM);
    const built = buildPlanFromTrace(traceResult, traceName, {
      wallThicknessM: traceWallM,
      targetWidthM: Number.isFinite(tw) && tw > 1.5 ? tw : undefined,
      targetDepthM: Number.isFinite(td) && td > 1.5 ? td : undefined,
    });
    const saved = savePlanToLibrary(built, built.name);
    setSavedPlans(saved.list);
    const lsBuilt = built.levels || [built];
    const totalItems = lsBuilt.reduce((s, l) => s + l.items.length, 0);
    applyLoadedPlan(
      built,
      `Đã tự dựng ${traceResult.levelCount} tầng (${traceResult.wallCount} tường, ${traceResult.roomCount} phòng, ${totalItems} vật dụng)` +
        (saved.ok ? ' và lưu vào Thư viện.' : '. (Bộ nhớ trình duyệt đầy, chưa lưu được vào Thư viện).'),
    );
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(plan));
      setEditMessage('Đã sao chép mã mặt bằng vào khay nhớ tạm.');
    } catch {
      setEditMessage('Đã điền mã vào ô bên trên. Hãy bấm Ctrl+C để sao chép.');
    }
  };

  const applyLoadedPlan = (loaded: Plan, note: string) => {
    clearOptions();
    setPlan((prev) => {
      histRef.current.push(JSON.stringify(prev));
      return loaded;
    });
    setCanUndo(true);
    setSelected(null);
    setWalkLevel(0);
    setResetViewSignal((n) => n + 1);
    setEditMessage(note);
  };

  const handleImportJsonText = (txt: string) => {
    try {
      const parsed = JSON.parse(txt);
      if (!validPlan(parsed)) throw new Error('Invalid');
      applyLoadedPlan(parsed, 'Đã nạp mặt bằng thành công.');
    } catch {
      setEditMessage('Mã JSON mặt bằng không đúng định dạng.');
    }
  };

  const handleImportPlanFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      if (!validPlan(parsed)) throw new Error('Invalid');
      applyLoadedPlan(parsed, `Đã nạp mặt bằng từ ${file.name}.`);
    } catch {
      setEditMessage('File .json không đúng cấu trúc mặt bằng (walls/openings/rooms/items hoặc levels).');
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
              ceil: prev.ceil || 3,
              walls: prev.walls.map((w) => ({ ...w })),
              openings: [],
              rooms: [],
              items: [],
            });
            draft.activeLevel = draft.levels!.length - 1;
          });
          setSelected(null);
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
          mutatePlan((draft) => {
            const idx = activeIdx(draft);
            draft.levels!.splice(idx, 1);
            draft.activeLevel = Math.max(0, idx - 1);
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
            }
          });
          setSelected(null);
          setWalkLevel(0);
        }}
        onToolChange={(t) => {
          setTool(t);
          const tips: Record<EditTool, string> = {
            select: 'Bấm để chọn, kéo để dời. Phím R xoay, Delete xóa.',
            wall: 'Kéo từ đầu này tới đầu kia để vẽ tường (ngang hoặc dọc).',
            door: 'Kéo dọc theo tường đúng bề rộng cửa đi.',
            slidedoor: 'Kéo dọc theo tường đúng bề rộng cửa lùa.',
            window: 'Kéo dọc theo tường đúng bề rộng cửa sổ.',
            rail: 'Kéo dọc mép ban công / lô gia.',
            room: 'Kéo khung chữ nhật, đặt trùng tên để ghép phòng chữ L.',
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
        onCeilChange={(h) => {
          mutatePlan((draft) => {
            curLevel(draft).ceil = h;
          });
        }}
        onUploadBg={handleUploadBg}
        onRotateBg={handleRotateBg}
        onBgAlphaChange={setBgAlpha}
        onNewPlan={() => {
          clearOptions();
          histRef.current.push(JSON.stringify(plan));
          setCanUndo(true);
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
          setBg(null);
          setTraceResult(null);
          setPlan(sampleC16());
          setSelected(null);
          setWalkLevel(0);
          setResetViewSignal((n) => n + 1);
          setEditMessage('Đã khôi phục mẫu căn hộ C-16.');
        }}
        onCopyJson={handleCopyJson}
        onImportJsonText={handleImportJsonText}
        onImportPlanFile={handleImportPlanFile}
        onLoadTownhouse3F={() => {
          setBg(null);
          setTraceResult(null);
          applyLoadedPlan(sampleTownhouse3F(), 'Đã nạp mẫu Nhà phố 3 tầng (Trệt – Lầu 1 – Sân thượng).');
        }}
        onDownloadJson={handleDownloadJson}
        traceResult={traceResult}
        traceWallM={traceWallM}
        traceWidthM={traceWidthM}
        traceDepthM={traceDepthM}
        traceName={traceName}
        onTraceWallMChange={(v) => {
          setTraceWallM(v);
          if (bg) runTrace(bg.img, v, traceWidthM, traceDepthM);
        }}
        onTraceWidthMChange={(v) => {
          setTraceWidthM(v);
          if (bg) runTrace(bg.img, traceWallM, v, traceDepthM);
        }}
        onTraceDepthMChange={(v) => {
          setTraceDepthM(v);
          if (bg) runTrace(bg.img, traceWallM, traceWidthM, v);
        }}
        onTraceNameChange={setTraceName}
        onBuildFromTrace={handleBuildFromTrace}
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
          setBg(null);
          setTraceResult(null);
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
      {/* Compact responsive header — 2 neat rows on <640px so every button is visible on 390px */}
      <header className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-[var(--line)] bg-white px-3 py-2 sm:h-13 sm:flex-nowrap sm:gap-4 sm:px-4 sm:py-0">
        <span className="font-display order-1 shrink-0 whitespace-nowrap text-[15px] font-bold tracking-tight text-[var(--ink)] md:text-base">
          Căn hộ &amp; Nhà 3D
        </span>

        {/* Workspace Mode Tabs */}
        <nav className="order-3 flex w-full items-center gap-0.5 rounded-lg bg-[var(--surface-muted)] p-0.5 sm:order-2 sm:w-auto sm:p-1">
          {(
            [
              ['walk', 'Đi bộ'],
              ['orbit', 'Toàn cảnh'],
              ['edit', 'Sửa mặt bằng'],
            ] as [AppMode, string][]
          ).map(([m, lbl]) => (
            <button
              key={m}
              onClick={() => handleModeChange(m)}
              className={`flex-1 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-semibold transition-colors sm:flex-none sm:px-3 ${
                mode === m
                  ? 'bg-white text-[var(--ink)] shadow-xs'
                  : 'text-[var(--mute)] hover:text-[var(--ink)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </nav>

        {/* Actions */}
        <div className="order-2 flex shrink-0 items-center gap-1.5 sm:order-3">
          <button
            onClick={() => {
              if (mode !== 'walk') handleModeChange('walk');
              setTimeout(() => viewportRef.current?.startPhoto(), 60);
            }}
            disabled={photoActive}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50 md:px-3"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Ảnh chân thực</span>
          </button>
          <button
            onClick={() => setDrawerOpen((v) => !v)}
            title="Ẩn/hiện bảng điều khiển (H)"
            aria-label="Ẩn/hiện bảng điều khiển"
            className="hidden h-8 w-8 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-[var(--ink)] hover:bg-[var(--surface-muted)] md:flex"
          >
            {drawerOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
          </button>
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
            viewportRef.current?.goToRoom(view, lvIdx);
          }}
          onEnsureWalk={() => {
            if (mode !== 'walk') setMode('walk');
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
              onSelect={setSelected}
              onToolChange={setTool}
              onMutate={mutatePlan}
              onScaleBg={(multiplier) => {
                setBg((prev) => (prev ? { ...prev, m: prev.m * multiplier } : prev));
              }}
              onMessage={setEditMessage}
            />
          </div>
        )}

        {/* Desktop Right Inspector Drawer */}
        {!photoActive && drawerOpen && (
          <aside className="clean-scroll absolute top-3 right-3 bottom-3 z-10 hidden w-[292px] overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-3.5 shadow-md md:block">
            {panelContent}
          </aside>
        )}

        {/* Mobile Collapsible Bottom Sheet */}
        {!photoActive && (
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
    </div>
  );
}
