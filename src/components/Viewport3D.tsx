import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  DoorOpen,
  Download,
  Eye,
  Footprints,
  Gamepad2,
  Home,
  Map as MapIcon,
  Moon,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Route,
  Square,
  Sun,
  Video,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Engine3D, PLAYBACK_SPEEDS, type PlaybackHudState } from '../core/engine3d';
import { activeIdx, levelsOf } from '../core/plan';
import {
  CanvasVideoRecorder,
  formatDuration,
  formatFileSize,
  type RecordedVideoResult,
  type RecorderStatus,
} from '../core/videoRecorder';
import type {
  AppMode,
  EffectivePalette,
  GraphicsQuality,
  OrbitPreset,
  OrbitView,
  Plan,
  SavedRoute,
  UiPrefs,
} from '../types/app';

export interface Viewport3DHandle {
  goToRoom: (view: [number, number, number, number] | undefined, lvIdx: number) => void;
  setOrbitPreset: (preset: OrbitPreset) => void;
  startPlayback: (route: SavedRoute) => boolean;
  stopPlayback: () => void;
  captureStyleSnapshot: (
    pal: EffectivePalette,
    area?: 'living' | 'kitchen',
    width?: number,
    height?: number,
  ) => string | null;
}

interface Viewport3DProps {
  plan: Plan;
  palette: EffectivePalette;
  ui: UiPrefs;
  mode: AppMode;
  night: boolean;
  graphics: GraphicsQuality;
  foldOpen: boolean;
  slideOpen: boolean;
  walkLevel: number;
  orbitView: OrbitView;
  resetOverviewSignal?: number;
  drawerOpen: boolean;
  mobileSheetOpen: boolean;
  workMode?: 'view' | 'design';
  onWalkLevelChange: (lv: number) => void;
  onSelectLevel: (lv: number) => void;
  onOrbitViewChange: (v: OrbitView) => void;
  onSwitchMode: (m: AppMode) => void;
  onToggleNight: () => void;
  onToggleFold: () => void;
  onToggleSlide: () => void;
  onStartAutoTour?: () => void;
  onOpenEdit?: () => void;
}

export const Viewport3D = React.forwardRef<Viewport3DHandle, Viewport3DProps>(
  (
    {
      plan,
      palette,
      ui,
      mode,
      night,
      graphics,
      foldOpen,
      slideOpen,
      walkLevel,
      orbitView,
      resetOverviewSignal = 0,
      drawerOpen,
      mobileSheetOpen,
      workMode = 'view',
      onWalkLevelChange,
      onSelectLevel,
      onOrbitViewChange,
      onSwitchMode,
      onToggleNight,
      onToggleFold,
      onToggleSlide,
      onStartAutoTour,
      onOpenEdit,
    },
    ref,
  ) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const miniRef = useRef<HTMLCanvasElement | null>(null);
    const engineRef = useRef<Engine3D | null>(null);
    const prevBuildKeyRef = useRef<string>('');
    const prevResetOverviewRef = useRef<number>(resetOverviewSignal);
    const doorsRef = useRef<HTMLDivElement | null>(null);
    const mobileTopLeftRef = useRef<HTMLDivElement | null>(null);
    const mobileMapRef = useRef<HTMLDivElement | null>(null);
    const presetMenuRef = useRef<HTMLDivElement | null>(null);

    const recorderRef = useRef<CanvasVideoRecorder | null>(null);
    const prevVideoUrlRef = useRef<string | null>(null);
    const [recStatus, setRecStatus] = useState<RecorderStatus>('idle');
    const [recElapsedMs, setRecElapsedMs] = useState(0);
    const [recStopping, setRecStopping] = useState(false);
    const [recError, setRecError] = useState('');
    const [videoResult, setVideoResult] = useState<RecordedVideoResult | null>(null);
    const [contextLost, setContextLost] = useState(false);
    const [webglError, setWebglError] = useState('');
    const [sceneLoading, setSceneLoading] = useState(true);
    const [orbitHintDismissed, setOrbitHintDismissed] = useState<boolean>(() => {
      try {
        return typeof window !== 'undefined' && window.localStorage.getItem('canho3d.orbitHintSeen') === '1';
      } catch {
        return false;
      }
    });
    const [retryTick, setRetryTick] = useState(0);
    const [doorsOpen, setDoorsOpen] = useState<boolean>(false);
    const [mobileViewMenuOpen, setMobileViewMenuOpen] = useState(false);
    const [viewPresetMenuOpen, setViewPresetMenuOpen] = useState(false);
    const [mobileMapOpen, setMobileMapOpen] = useState(false);
    const [activeOrbitPreset, setActiveOrbitPreset] = useState<OrbitPreset>('iso');
    const [padOpen, setPadOpen] = useState<boolean>(true);
    const [playbackHud, setPlaybackHud] = useState<PlaybackHudState>({
      active: false,
      name: '',
      paused: false,
      speed: 1,
      progress: 0,
    });

    const dismissOrbitHint = () => {
      setOrbitHintDismissed(true);
      try {
        window.localStorage.setItem('canho3d.orbitHintSeen', '1');
      } catch {
        // ignore storage errors
      }
    };

    // Mount Three.js engine once
    useEffect(() => {
      const cv = canvasRef.current;
      if (!cv) return;
      let engine: Engine3D;
      try {
        engine = new Engine3D(
          cv,
          { plan, pal: palette, ui, mode, night, graphics, foldOpen, slideOpen, walkLevel, orbitView },
          {
            onWalkLevelChange,
            onPlaybackStateChange: (state) => setPlaybackHud(state),
            onContextLost: () => {
              setContextLost(true);
              if (recorderRef.current?.getStatus() === 'recording') {
                if (recorderRef.current.pause()) {
                  setRecStatus('paused');
                  setRecElapsedMs(recorderRef.current.getElapsedMs());
                }
              }
            },
            onContextRestored: () => setContextLost(false),
          },
        );
      } catch (err) {
        console.error('Engine3D init failed:', err);
        const raw = err instanceof Error ? err.message : '';
        const friendly = /getShaderPrecisionFormat|null is not an object|webgl/i.test(raw)
          ? 'Trình duyệt chưa cấp phát được đồ họa WebGL2 (thường gặp trên iOS Safari khi thiếu bộ nhớ GPU hoặc mở nhiều tab). Hãy đóng bớt tab rồi bấm Thử lại.'
          : raw || 'Không khởi tạo được WebGL trên trình duyệt này.';
        setWebglError(friendly);
        setSceneLoading(false);
        return;
      }
      setWebglError('');
      setContextLost(false);
      engine.setMinimapCanvas(miniRef.current);
      engineRef.current = engine;
      const raf1 = window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => setSceneLoading(false));
      });
      prevBuildKeyRef.current = JSON.stringify({
        plan,
        pal: palette.st.id,
        feats: (palette.st.features || []).join(','),
        matFloor: palette.st.materials.floor,
        matWall: palette.st.materials.wall,
        sofaK: palette.st.furniture.sofa,
        lampK: palette.st.furniture.lamp,
        wall: palette.wall,
        floor: palette.floor,
        wood: palette.wood,
        sofa: palette.sofa,
        acc: palette.acc,
        dens: ui.density,
        autoDecor: Boolean(ui.autoDecor),
        spaceSaving: Boolean(ui.spaceSaving),
        carColor: ui.carColor || '',
        night,
        graphics,
        foldOpen,
        slideOpen,
      });

      const keyMap: Record<string, string> = {
        KeyW: 'f',
        ArrowUp: 'f',
        KeyS: 'b',
        ArrowDown: 'b',
        KeyA: 'l',
        KeyD: 'r',
        ArrowLeft: 'ql',
        ArrowRight: 'qr',
        KeyQ: 'ql',
        KeyE: 'qr',
      };
      const onKeyDown = (e: KeyboardEvent) => {
        if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName || '')) return;
        const k = keyMap[e.code];
        if (k) {
          engine.keys[k] = true;
          e.preventDefault();
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        const k = keyMap[e.code];
        if (k) engine.keys[k] = false;
      };
      const onBlur = () => {
        engine.keys = {};
      };

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);

      return () => {
        window.cancelAnimationFrame(raf1);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        engine.dispose();
        engineRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [retryTick]);

    // Keep minimap canvas reference synced
    useEffect(() => {
      engineRef.current?.setMinimapCanvas(miniRef.current);
    }, [mode, playbackHud.active, mobileMapOpen]);

    // Close popovers (doors, view menus, preset menu, mobile minimap) on outside click or Escape
    useEffect(() => {
      if (!doorsOpen && !mobileViewMenuOpen && !viewPresetMenuOpen && !mobileMapOpen) return;
      const onDown = (e: PointerEvent) => {
        const target = e.target as Node;
        if (doorsOpen && doorsRef.current && !doorsRef.current.contains(target)) {
          setDoorsOpen(false);
        }
        if (mobileViewMenuOpen && mobileTopLeftRef.current && !mobileTopLeftRef.current.contains(target)) {
          setMobileViewMenuOpen(false);
        }
        if (viewPresetMenuOpen && presetMenuRef.current && !presetMenuRef.current.contains(target)) {
          setViewPresetMenuOpen(false);
        }
        if (mobileMapOpen && mobileMapRef.current && !mobileMapRef.current.contains(target)) {
          setMobileMapOpen(false);
        }
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setDoorsOpen(false);
          setMobileViewMenuOpen(false);
          setViewPresetMenuOpen(false);
          setMobileMapOpen(false);
        }
      };
      window.addEventListener('pointerdown', onDown);
      window.addEventListener('keydown', onKey);
      return () => {
        window.removeEventListener('pointerdown', onDown);
        window.removeEventListener('keydown', onKey);
      };
    }, [doorsOpen, mobileViewMenuOpen, viewPresetMenuOpen, mobileMapOpen]);

    // Stop playback and pause active recording when leaving 3D view
    useEffect(() => {
      if (mode !== 'walk') {
        engineRef.current?.stopPlayback();
      }
      if ((mode === 'edit' || mode === 'route') && recorderRef.current?.getStatus() === 'recording') {
        if (recorderRef.current.pause()) {
          setRecStatus('paused');
          setRecElapsedMs(recorderRef.current.getElapsedMs());
        }
      }
    }, [mode]);

    // Update live recording duration timer while actively recording
    useEffect(() => {
      if (recStatus !== 'recording') return;
      const id = window.setInterval(() => {
        if (recorderRef.current) {
          setRecElapsedMs(recorderRef.current.getElapsedMs());
        }
      }, 200);
      return () => window.clearInterval(id);
    }, [recStatus]);

    // Revoke previous object URL when video result changes
    useEffect(() => {
      const prev = prevVideoUrlRef.current;
      prevVideoUrlRef.current = videoResult?.url ?? null;
      if (prev && prev !== videoResult?.url) {
        URL.revokeObjectURL(prev);
      }
    }, [videoResult]);

    // Clean up recorder and object URL on unmount
    useEffect(() => {
      return () => {
        recorderRef.current?.dispose();
        recorderRef.current = null;
        if (prevVideoUrlRef.current) {
          URL.revokeObjectURL(prevVideoUrlRef.current);
          prevVideoUrlRef.current = null;
        }
      };
    }, []);

    // Sync config changes into engine, rebuilding 3D scene only when geometry/material state changed
    useEffect(() => {
      const engine = engineRef.current;
      if (!engine) return;
      const buildKey = JSON.stringify({
        plan,
        pal: palette.st.id,
        feats: (palette.st.features || []).join(','),
        matFloor: palette.st.materials.floor,
        matWall: palette.st.materials.wall,
        sofaK: palette.st.furniture.sofa,
        lampK: palette.st.furniture.lamp,
        wall: palette.wall,
        floor: palette.floor,
        wood: palette.wood,
        sofa: palette.sofa,
        acc: palette.acc,
        dens: ui.density,
        autoDecor: Boolean(ui.autoDecor),
        spaceSaving: Boolean(ui.spaceSaving),
        carColor: ui.carColor || '',
        night,
        graphics,
        foldOpen,
        slideOpen,
      });
      const needsRebuild = buildKey !== prevBuildKeyRef.current;
      prevBuildKeyRef.current = buildKey;
      let rafA = 0;
      let rafB = 0;
      if (needsRebuild) {
        setSceneLoading(true);
      }
      engine.updateConfig(
        { plan, pal: palette, ui, mode, night, graphics, foldOpen, slideOpen, walkLevel, orbitView },
        needsRebuild,
      );
      if (needsRebuild) {
        rafA = window.requestAnimationFrame(() => {
          rafB = window.requestAnimationFrame(() => setSceneLoading(false));
        });
      }
      if (resetOverviewSignal !== prevResetOverviewRef.current) {
        prevResetOverviewRef.current = resetOverviewSignal;
        setActiveOrbitPreset('iso');
        engine.resetOverviewToFrontDoor();
      }
      return () => {
        if (rafA) window.cancelAnimationFrame(rafA);
        if (rafB) window.cancelAnimationFrame(rafB);
      };
    }, [plan, palette, ui, mode, night, graphics, foldOpen, slideOpen, walkLevel, orbitView, resetOverviewSignal]);

    const getRecorder = () => {
      if (!recorderRef.current) {
        recorderRef.current = new CanvasVideoRecorder();
      }
      return recorderRef.current;
    };

    const startRecording = () => {
      const cv = canvasRef.current;
      if (!cv || contextLost || webglError || recStopping) return;
      setRecError('');
      setVideoResult(null);
      const res = getRecorder().start(cv, 30);
      if (!res.ok) {
        setRecError(res.error);
        setRecStatus('idle');
        setRecElapsedMs(0);
        return;
      }
      setRecStatus('recording');
      setRecElapsedMs(0);
    };

    const pauseRecording = () => {
      const rec = recorderRef.current;
      if (!rec) return;
      if (rec.pause()) {
        setRecStatus('paused');
        setRecElapsedMs(rec.getElapsedMs());
      }
    };

    const resumeRecording = () => {
      const rec = recorderRef.current;
      if (!rec) return;
      if (rec.resume()) {
        setRecStatus('recording');
        setRecElapsedMs(rec.getElapsedMs());
      }
    };

    const stopRecording = async () => {
      const rec = recorderRef.current;
      if (!rec || recStopping) return;
      setRecStopping(true);
      try {
        const result = await rec.stop();
        setRecStatus('idle');
        setRecElapsedMs(0);
        if (result) {
          setVideoResult(result);
        } else {
          setRecError('Chưa có dữ liệu video được ghi lại. Hãy quay ít nhất 1 giây rồi bấm Kết thúc.');
        }
      } finally {
        setRecStopping(false);
      }
    };

    const closeVideoModal = () => {
      setVideoResult(null);
    };

    useImperativeHandle(ref, () => ({
      goToRoom: (view, lvIdx) => {
        engineRef.current?.goTo(view, lvIdx);
      },
      setOrbitPreset: (preset) => {
        setActiveOrbitPreset(preset);
        engineRef.current?.setOrbitPreset(preset);
      },
      startPlayback: (route) => engineRef.current?.startPlayback(route) ?? false,
      stopPlayback: () => {
        engineRef.current?.stopPlayback();
      },
      captureStyleSnapshot: (pal, area = 'living', width = 360, height = 225) =>
        engineRef.current?.captureStyleSnapshot(pal, area, width, height) ?? null,
    }));

    const bindPad = (key: string) => ({
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        if (engineRef.current) engineRef.current.keys[key] = true;
      },
      onPointerUp: () => {
        if (engineRef.current) engineRef.current.keys[key] = false;
      },
      onPointerCancel: () => {
        if (engineRef.current) engineRef.current.keys[key] = false;
      },
    });

    const ls = levelsOf(plan);
    const lvIdx = mode === 'walk' ? walkLevel : activeIdx(plan);
    const lv = ls[lvIdx] || ls[0];
    const isAllView = mode === 'orbit' && orbitView === 'all';
    const hasAnyWalls = ls.some((l) => (l.walls?.length || 0) > 0);
    const PRESET_LIST: [OrbitPreset, string][] = [
      ['iso', 'Góc chéo'],
      ['top', 'Từ trên'],
      ['front', 'Mặt trước'],
      ['side', 'Mặt bên'],
    ];
    const activeViewLabel = isAllView ? 'Toàn cảnh' : lv?.name || `Tầng ${lvIdx + 1}`;
    const activePresetLabel = PRESET_LIST.find(([k]) => k === activeOrbitPreset)?.[1] || 'Góc chéo';

    const hidden = mode === 'edit' || mode === 'route';
    // Viewport container already shrinks via md:pr-[304px] when drawer is open
    const hideBottomMobile = mobileSheetOpen ? 'hidden md:flex' : 'flex';

    return (
      <div className={`relative h-full w-full ${hidden ? 'hidden' : 'block'}`}>
        {/* Isolated WebGL canvas */}
        <canvas
          key={retryTick}
          ref={canvasRef}
          role="img"
          aria-label="Khung nhìn 3D tương tác căn hộ và nhà nhiều tầng"
          onPointerDown={() => {
            if (mode === 'orbit' && !orbitHintDismissed) dismissOrbitHint();
          }}
          className="block h-full w-full touch-none"
        />

        {/* Scene loading overlay */}
        {sceneLoading && !contextLost && !webglError && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute inset-0 z-25 flex items-center justify-center bg-[#f3f1ed]/65 backdrop-blur-[2px]"
          >
            <div className="flex items-center gap-2.5 rounded-xl border border-[var(--line)] bg-white/95 px-4 py-2.5 text-[13px] font-medium text-[var(--ink)] shadow-sm">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--line)] border-t-[var(--accent)]" />
              <span>Đang tải mô hình 3D…</span>
            </div>
          </div>
        )}

        {/* First-time orbit gesture hint */}
        {mode === 'orbit' &&
          !playbackHud.active &&
          !sceneLoading &&
          !orbitHintDismissed &&
          !contextLost &&
          !webglError &&
          hasAnyWalls && (
            <div className="pointer-events-none absolute top-14 left-1/2 z-20 flex max-w-[92%] -translate-x-1/2 justify-center md:top-3">
              <div className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-[var(--line)] bg-white/95 px-3 py-2 text-xs text-[var(--ink)] shadow-md backdrop-blur-sm">
                <span className="leading-snug">
                  <strong>Kéo</strong> để xoay · <strong>Cuộn / chụm</strong> để phóng to, thu nhỏ ·{' '}
                  <strong>Chuột phải / Shift+kéo</strong> để dời
                </span>
                <button
                  type="button"
                  onClick={dismissOrbitHint}
                  className="shrink-0 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white"
                >
                  Đã hiểu
                </button>
              </div>
            </div>
          )}

        {/* Empty plan hint when user opens a blank project with no walls */}
        {!hasAnyWalls && !contextLost && !webglError && !sceneLoading && (
          <div className="pointer-events-none absolute inset-x-4 top-1/2 z-10 flex -translate-y-1/2 justify-center">
            <div className="pointer-events-auto flex max-w-xs flex-col items-center gap-2 rounded-2xl border border-[var(--line)] bg-white/95 px-4 py-3 text-center shadow-sm backdrop-blur-sm">
              <p className="text-[13px] font-medium text-[var(--ink)]">
                Chưa có tường — mở mục <strong>Mặt bằng</strong> để bắt đầu vẽ.
              </p>
              {onOpenEdit && (
                <button
                  type="button"
                  onClick={onOpenEdit}
                  className="min-h-[44px] rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] md:min-h-[36px]"
                >
                  Mở Mặt bằng
                </button>
              )}
            </div>
          </div>
        )}

        {(contextLost || webglError) && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#f3f1ed] p-6 text-center">
            <div className="max-w-sm rounded-xl border border-[var(--line)] bg-white p-5 shadow-sm">
              <h3 className="font-display text-sm font-semibold text-[var(--ink)]">
                {webglError ? 'Không khởi tạo được đồ họa 3D' : 'Mất kết nối đồ họa WebGL'}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--mute)]">
                {webglError ||
                  'Vui lòng bấm Thử lại hoặc tải lại trang để khôi phục cảnh 3D.'}
              </p>
              <div className="mt-4 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setWebglError('');
                    setContextLost(false);
                    setRetryTick((t) => t + 1);
                  }}
                  className="rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                >
                  Thử lại
                </button>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="rounded-lg border border-[var(--line)] bg-white px-3.5 py-2 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                >
                  Tải lại trang
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mobile Top-Left: Floor selector (when >1 level) + compact Thoát đi bộ in walk mode */}
        <div
          ref={mobileTopLeftRef}
          className="pointer-events-none absolute top-2 left-2 z-20 flex items-center gap-2 md:hidden"
        >
          {ls.length > 1 && (
            <div className="pointer-events-auto relative">
              <button
                type="button"
                onClick={() => {
                  setMobileViewMenuOpen((v) => !v);
                  setViewPresetMenuOpen(false);
                }}
                aria-expanded={mobileViewMenuOpen}
                aria-label="Chọn tầng"
                className="flex h-10 max-w-[138px] items-center gap-1 rounded-xl border border-black/10 bg-white/88 px-2.5 text-xs font-semibold text-[var(--ink)] shadow-sm backdrop-blur-md"
              >
                <span className="truncate">{activeViewLabel}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--mute)]" />
              </button>
              {mobileViewMenuOpen && (
                <div className="absolute top-full left-0 mt-1 flex min-w-[144px] flex-col gap-1 rounded-xl border border-[var(--line)] bg-white p-1.5 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      onOrbitViewChange('all');
                      onSwitchMode('orbit');
                      setMobileViewMenuOpen(false);
                    }}
                    className={`min-h-[44px] whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors ${
                      isAllView
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    Toàn cảnh
                  </button>
                  {ls.map((l, i) => {
                    const isActive = isAllView
                      ? false
                      : mode === 'orbit'
                        ? orbitView === 'level' && activeIdx(plan) === i
                        : walkLevel === i;
                    const label = l.name || `Tầng ${i + 1}`;
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          onOrbitViewChange('level');
                          onSelectLevel(i);
                          setMobileViewMenuOpen(false);
                        }}
                        className={`min-h-[44px] whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors ${
                          isActive
                            ? 'bg-[var(--accent)] text-white'
                            : 'text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {mode === 'walk' && !playbackHud.active && !contextLost && !webglError && (
            <button
              type="button"
              onClick={() => onSwitchMode('orbit')}
              className="pointer-events-auto flex h-11 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#14493c] px-3 text-xs font-bold text-white shadow-sm ring-1 ring-white/20 active:scale-[0.98]"
            >
              <X className="h-4 w-4 shrink-0" />
              <span>Thoát đi bộ</span>
            </button>
          )}
        </div>

        {/* Desktop Top-Left: Floor selector (hidden completely for 1-story houses, including Toàn cảnh) */}
        {ls.length > 1 && (
          <>

            {/* Desktop vertical floor selector stack */}
            <div className="pointer-events-none absolute top-3 left-3 z-10 hidden items-start gap-1.5 md:flex">
              <div className="pointer-events-auto flex w-fit flex-col gap-1 rounded-xl border border-[var(--line)] bg-[var(--panel)]/94 p-1.5 shadow-sm backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => {
                    onOrbitViewChange('all');
                    onSwitchMode('orbit');
                  }}
                  className={`min-h-[34px] whitespace-nowrap rounded-lg px-2.5 py-1 text-left text-xs font-semibold leading-tight transition-colors ${
                    isAllView
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                  }`}
                >
                  Toàn cảnh
                </button>
                {ls.map((l, i) => {
                  const isActive = isAllView
                    ? false
                    : mode === 'orbit'
                      ? orbitView === 'level' && activeIdx(plan) === i
                      : walkLevel === i;
                  const label = l.name || `Tầng ${i + 1}`;
                  return (
                    <button
                      key={i}
                      type="button"
                      title={label}
                      onClick={() => {
                        onOrbitViewChange('level');
                        onSelectLevel(i);
                      }}
                      className={`min-h-[34px] whitespace-nowrap rounded-lg px-2.5 py-1 text-left text-xs font-semibold leading-tight transition-colors ${
                        isActive
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* Top-Right: Ngày/Đêm & Cửa (grouped into one sleek capsule on mobile, clean on desktop) */}
        <div className="pointer-events-none absolute top-2 right-2 z-20 flex items-center md:top-3 md:right-3">
          <div className="pointer-events-auto flex items-center gap-0.5 rounded-xl border border-black/10 bg-white/88 p-0.5 shadow-sm backdrop-blur-md md:gap-1.5 md:rounded-none md:border-0 md:bg-transparent md:p-0 md:shadow-none md:backdrop-blur-none">
            <button
              type="button"
              onClick={onToggleNight}
              title={night ? 'Chuyển sang ban ngày' : 'Chuyển sang ban đêm'}
              aria-label={night ? 'Chuyển sang ban ngày' : 'Chuyển sang ban đêm'}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--ink)] transition-colors hover:bg-[var(--surface-muted)] md:rounded-xl md:border md:border-[var(--line)] md:bg-[var(--panel)]/95 md:shadow-xs md:backdrop-blur-sm md:hover:border-[var(--accent)]"
            >
              {night ? (
                <Moon className="h-4 w-4 text-indigo-600" />
              ) : (
                <Sun className="h-4 w-4 text-amber-500" />
              )}
            </button>

            <span className="h-4 w-px bg-black/10 md:hidden" aria-hidden="true" />

            <div ref={doorsRef} className="relative">
              <button
                type="button"
                onClick={() => setDoorsOpen((v) => !v)}
                aria-expanded={doorsOpen}
                title="Đóng/mở cửa"
                aria-label="Cửa"
                className={`flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors md:rounded-xl md:border md:shadow-xs md:backdrop-blur-sm ${
                  doorsOpen
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] md:border-[var(--accent)]'
                    : 'text-[var(--ink)] hover:bg-[var(--surface-muted)] md:border-[var(--line)] md:bg-[var(--panel)]/95 md:hover:border-[var(--accent)]'
                }`}
              >
                <DoorOpen className="h-4 w-4" />
                <span className="hidden md:inline">Cửa</span>
              </button>

              {doorsOpen && (
                <div className="absolute top-full right-0 z-30 mt-1.5 flex w-44 flex-col gap-1 rounded-xl border border-[var(--line)] bg-white p-1.5 shadow-lg">
                  <button
                    type="button"
                    onClick={onToggleFold}
                    className="min-h-[40px] rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] md:min-h-[36px]"
                  >
                    {foldOpen ? 'Đóng cửa xếp' : 'Mở cửa xếp'}
                  </button>
                  <button
                    type="button"
                    onClick={onToggleSlide}
                    className="min-h-[40px] rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)] md:min-h-[36px]"
                  >
                    {slideOpen ? 'Đóng cửa bếp' : 'Mở cửa bếp'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Subtle desktop hint */}
        {mode === 'walk' && !playbackHud.active && !drawerOpen && (
          <div className="pointer-events-none absolute top-3 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-xs text-[var(--mute)] shadow-xs xl:block">
            W/S hoặc ↑/↓ đi · A/D đi ngang · ←/→ hoặc Q/E xoay · Kéo nhìn quanh
          </div>
        )}

        {/* Minimap: collapsed into a compact toggle button on mobile; always visible large on desktop */}
        {!playbackHud.active && (
          <div
            ref={mobileMapRef}
            className={`pointer-events-none absolute bottom-2 left-2 z-20 ${hideBottomMobile} flex-col items-start gap-1.5 md:z-10 md:bottom-3 md:left-3`}
          >
            <div className={mobileMapOpen ? 'relative block' : 'hidden md:block'}>
              <button
                type="button"
                onClick={() => setMobileMapOpen(false)}
                aria-label="Thu gọn bản đồ"
                className="pointer-events-auto absolute top-1.5 right-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-[var(--ink)] shadow-sm md:hidden"
              >
                <X className="h-3.5 w-3.5" />
              </button>
              <canvas
                ref={miniRef}
                title="Bấm lên bản đồ nhỏ để nhảy tới vị trí gần nhất có sàn"
                onPointerDown={(e) => e.stopPropagation()}
                onPointerMove={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  const ok = engineRef.current?.handleMinimapClick(e.clientX, e.clientY);
                  if (ok && mode === 'orbit') onSwitchMode('walk');
                  if (ok && typeof window !== 'undefined' && window.innerWidth < 768) {
                    setMobileMapOpen(false);
                  }
                }}
                className="pointer-events-auto block max-h-[210px] max-w-[168px] cursor-crosshair touch-none rounded-xl border border-[var(--line)] bg-[var(--panel)] shadow-md lg:max-h-[280px] lg:max-w-[224px] md:shadow-sm"
              />
            </div>

            <button
              type="button"
              onClick={() => setMobileMapOpen((v) => !v)}
              aria-expanded={mobileMapOpen}
              aria-label={mobileMapOpen ? 'Ẩn bản đồ nhỏ' : 'Mở bản đồ nhỏ'}
              title={mobileMapOpen ? 'Ẩn bản đồ' : 'Bản đồ'}
              className={`pointer-events-auto flex h-11 w-11 items-center justify-center rounded-xl border shadow-sm backdrop-blur-md md:hidden ${
                mobileMapOpen
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-black/10 bg-white/90 text-[var(--accent)]'
              }`}
            >
              <MapIcon className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Bottom-Center Bar in Xem mode: single sleek row flanked by Map & Home on mobile (no double borders) */}
        {workMode === 'view' && !playbackHud.active && !contextLost && !webglError && (
          <div
            className={`pointer-events-none absolute inset-x-14 bottom-2 z-20 justify-center md:inset-x-2 md:bottom-3 ${
              mode === 'walk' ? 'hidden md:flex' : hideBottomMobile
            }`}
          >
            <div className="pointer-events-auto flex h-11 max-w-full items-center gap-0.5 rounded-2xl border border-black/10 bg-white/92 p-1 shadow-md backdrop-blur-md md:h-auto md:gap-2 md:border-[var(--line)] md:bg-[var(--panel)]/95 md:p-1.5">
              <div ref={presetMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (mode !== 'orbit') onSwitchMode('orbit');
                    setViewPresetMenuOpen((v) => !v);
                  }}
                  aria-expanded={viewPresetMenuOpen}
                  aria-label="Chọn góc nhìn 3D"
                  title="Chọn góc nhìn 3D"
                  className={`flex h-9 items-center gap-1 whitespace-nowrap rounded-xl px-2 text-xs font-semibold transition-colors md:border md:px-3 ${
                    viewPresetMenuOpen
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] md:border-[var(--accent)]'
                      : 'text-[var(--ink)] hover:bg-[var(--surface-muted)] md:border-[var(--line)] md:bg-white md:hover:border-[var(--accent)]'
                  }`}
                >
                  <Eye className="h-4 w-4 shrink-0" />
                  <span className="md:hidden">Góc</span>
                  <span className="hidden md:inline">Góc nhìn</span>
                  <span className="hidden text-xs font-normal text-[var(--mute)] xl:inline">
                    · {activePresetLabel}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--mute)]" />
                </button>
                {viewPresetMenuOpen && (
                  <div className="absolute bottom-full left-0 mb-2 flex min-w-[144px] flex-col gap-1 rounded-xl border border-[var(--line)] bg-white p-1.5 shadow-xl">
                    {PRESET_LIST.map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => {
                          onSwitchMode('orbit');
                          setActiveOrbitPreset(k);
                          engineRef.current?.setOrbitPreset(k);
                          setViewPresetMenuOpen(false);
                        }}
                        className={`min-h-[40px] whitespace-nowrap rounded-lg px-3 py-1.5 text-left text-xs font-semibold transition-colors md:min-h-[36px] ${
                          activeOrbitPreset === k
                            ? 'bg-[var(--accent)] text-white'
                            : 'text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => onSwitchMode(mode === 'walk' ? 'orbit' : 'walk')}
                aria-pressed={mode === 'walk'}
                className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-[13px] font-bold shadow-xs transition-colors md:h-10 md:px-4 ${
                  mode === 'walk'
                    ? 'bg-[#14493c] text-white ring-2 ring-[var(--accent)]/30'
                    : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
                }`}
              >
                <Footprints className="h-4 w-4 shrink-0" />
                <span>{mode === 'walk' ? 'Thoát đi bộ' : 'Đi bộ'}</span>
              </button>

              {onStartAutoTour && (
                <button
                  type="button"
                  onClick={onStartAutoTour}
                  aria-label="Tour tự động"
                  title="Chạy lộ trình tham quan tự động quanh nhà và vào trong"
                  className="flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--accent)] md:gap-1.5 md:border md:border-[var(--line)] md:bg-white md:px-3 md:hover:border-[var(--accent)]"
                >
                  <Route className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                  <span className="lg:hidden">Tour</span>
                  <span className="hidden lg:inline">Tour tự động</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Bottom-Right Orbit Zoom & Reset (mobile: single clean Home button matching Map button; desktop: +, −, Home) */}
        {mode === 'orbit' && !playbackHud.active && !contextLost && !webglError && (
          <div
            className={`pointer-events-none absolute right-2 bottom-2 z-20 ${hideBottomMobile} flex-col items-end gap-2 md:right-3 md:bottom-3`}
          >
            <div className="pointer-events-auto flex items-center gap-2 md:rounded-xl md:border md:border-[var(--line)] md:bg-[var(--panel)]/95 md:p-1 md:shadow-sm md:backdrop-blur-sm">
              <button
                type="button"
                onClick={() => engineRef.current?.zoom(0.8)}
                aria-label="Phóng to"
                title="Phóng to"
                className="hidden h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] md:flex"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.zoom(1.25)}
                aria-label="Thu nhỏ"
                title="Thu nhỏ"
                className="hidden h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] md:flex"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveOrbitPreset('iso');
                  if (ls.length > 1) onOrbitViewChange('all');
                  engineRef.current?.resetOverviewToFrontDoor();
                }}
                aria-label="Về góc nhìn ban đầu"
                title="Về góc nhìn ban đầu"
                className="flex h-11 w-11 items-center justify-center gap-1 rounded-xl border border-black/10 bg-white/90 text-xs font-semibold text-[var(--ink)] shadow-sm backdrop-blur-md transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] md:h-9 md:w-auto md:rounded-lg md:border-[var(--line)] md:bg-white md:px-2.5 md:shadow-none"
              >
                <Home className="h-4 w-4" />
                <span className="hidden lg:inline">Góc đầu</span>
              </button>
            </div>
          </div>
        )}

        {/* Route Playback Control Bar (replaces bottom-center bar during tour) */}
        {mode === 'walk' && playbackHud.active && (
          <div className="absolute right-2 bottom-2 left-2 z-20 mx-auto flex max-w-xl flex-col gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-2.5 shadow-md md:right-3 md:bottom-3 md:left-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-[13px] font-semibold text-[var(--ink)]">
                  {playbackHud.name || 'Lộ trình'}
                </span>
                <span className="tabular-nums shrink-0 text-xs font-medium text-[var(--mute)]">
                  {Math.round(playbackHud.progress * 100)}%
                </span>
              </div>
              <div className="flex items-center gap-1 rounded-lg bg-[var(--surface-muted)] p-0.5">
                {PLAYBACK_SPEEDS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => engineRef.current?.setPlaybackSpeed(sp)}
                    className={`min-h-[30px] rounded-md px-2 py-0.5 text-xs font-semibold transition-colors md:min-h-[26px] ${
                      playbackHud.speed === sp
                        ? 'bg-white text-[var(--ink)] shadow-xs'
                        : 'text-[var(--mute)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {sp}×
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => engineRef.current?.togglePlaybackPause()}
                aria-label={playbackHud.paused ? 'Phát tiếp' : 'Tạm dừng'}
                className="flex h-9 shrink-0 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                {playbackHud.paused ? (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    <span>Phát</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    <span>Tạm dừng</span>
                  </>
                )}
              </button>
              <button
                onClick={() => engineRef.current?.restartPlayback()}
                aria-label="Đi lại từ đầu"
                title="Đi lại từ đầu"
                className="flex h-9 shrink-0 items-center gap-1 rounded-lg border border-[var(--line)] bg-white px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Đi lại</span>
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={playbackHud.progress}
                onChange={(e) => engineRef.current?.seekPlayback(Number(e.target.value))}
                aria-label="Tiến độ lộ trình"
                className="min-w-0 flex-1 accent-[var(--accent)]"
              />
              <button
                onClick={() => engineRef.current?.stopPlayback()}
                aria-label="Thoát phát lộ trình"
                className="flex h-9 shrink-0 items-center gap-1 rounded-lg border border-[var(--line)] bg-white px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
              >
                <Square className="h-3 w-3" />
                <span className="hidden sm:inline">Thoát</span>
              </button>
            </div>
          </div>
        )}

        {/* Interactive Walk Navigation Pad (compact & collapsible; Ẩn phím button kept beside pad) */}
        {mode === 'walk' && !playbackHud.active && (
          <div
            className={`absolute right-2 bottom-2 z-10 ${hideBottomMobile} flex-col items-end gap-1.5 md:right-3 md:bottom-3`}
          >
            {padOpen && (
              <div className="grid grid-cols-3 gap-1">
                <button
                  {...bindPad('ql')}
                  aria-label="Xoay trái"
                  title="Xoay trái (← / Q)"
                  className="flex h-10 w-10 touch-none select-none items-center justify-center rounded-lg border border-[var(--line)] bg-white/85 text-[var(--ink)] shadow-xs backdrop-blur-sm hover:border-[var(--accent)] active:bg-[var(--accent)] active:text-white md:h-9 md:w-9"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  {...bindPad('f')}
                  aria-label="Đi tới"
                  title="Đi tới (W / ↑)"
                  className="flex h-10 w-10 touch-none select-none items-center justify-center rounded-lg border border-[var(--line)] bg-white/85 text-[var(--ink)] shadow-xs backdrop-blur-sm hover:border-[var(--accent)] active:bg-[var(--accent)] active:text-white md:h-9 md:w-9"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <button
                  {...bindPad('qr')}
                  aria-label="Xoay phải"
                  title="Xoay phải (→ / E)"
                  className="flex h-10 w-10 touch-none select-none items-center justify-center rounded-lg border border-[var(--line)] bg-white/85 text-[var(--ink)] shadow-xs backdrop-blur-sm hover:border-[var(--accent)] active:bg-[var(--accent)] active:text-white md:h-9 md:w-9"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
                <button
                  {...bindPad('l')}
                  aria-label="Sang trái"
                  title="Đi ngang trái (A)"
                  className="flex h-10 w-10 touch-none select-none items-center justify-center rounded-lg border border-[var(--line)] bg-white/85 text-[var(--ink)] shadow-xs backdrop-blur-sm hover:border-[var(--accent)] active:bg-[var(--accent)] active:text-white md:h-9 md:w-9"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  {...bindPad('b')}
                  aria-label="Đi lùi"
                  title="Đi lùi (S / ↓)"
                  className="flex h-10 w-10 touch-none select-none items-center justify-center rounded-lg border border-[var(--line)] bg-white/85 text-[var(--ink)] shadow-xs backdrop-blur-sm hover:border-[var(--accent)] active:bg-[var(--accent)] active:text-white md:h-9 md:w-9"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
                <button
                  {...bindPad('r')}
                  aria-label="Sang phải"
                  title="Đi ngang phải (D)"
                  className="flex h-10 w-10 touch-none select-none items-center justify-center rounded-lg border border-[var(--line)] bg-white/85 text-[var(--ink)] shadow-xs backdrop-blur-sm hover:border-[var(--accent)] active:bg-[var(--accent)] active:text-white md:h-9 md:w-9"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setPadOpen((v) => !v)}
              aria-pressed={padOpen}
              title={padOpen ? 'Ẩn nút di chuyển' : 'Hiện nút di chuyển'}
              className="flex h-11 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--panel)]/95 px-3 text-xs font-semibold text-[var(--ink)] shadow-xs backdrop-blur-sm hover:border-[var(--accent)] md:h-9 md:px-2.5"
            >
              <Gamepad2 className="h-4 w-4 text-[var(--accent)]" />
              <span>{padOpen ? 'Ẩn phím' : 'Di chuyển'}</span>
            </button>
          </div>
        )}

        {/* Option C: Floating Video Recorder Control (right edge, vertically centered, well separated from all other clusters) */}
        {!contextLost && !webglError && !videoResult && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className={`absolute right-2.5 top-1/2 -translate-y-1/2 flex-col items-end gap-1.5 md:right-4 ${
              recStatus !== 'idle' ? 'z-[35] flex' : mobileSheetOpen ? 'z-20 hidden md:flex' : 'z-20 flex'
            }`}
          >
            {recStatus === 'idle' ? (
              <button
                type="button"
                onClick={startRecording}
                title="Quay video 3D (chỉ ghi khung nhà, không dính giao diện)"
                aria-label="Bắt đầu quay video 3D"
                className="flex h-10 items-center gap-1.5 rounded-full border border-black/10 bg-white/88 px-2.5 text-xs font-semibold text-[var(--ink)] shadow-sm backdrop-blur-md transition-colors hover:border-red-300 hover:bg-white active:scale-[0.98] md:min-h-[46px] md:min-w-[46px] md:rounded-2xl md:border-[var(--line)] md:px-3 md:shadow-md"
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-600 shadow-[0_0_0_3px_rgba(220,38,38,0.16)] md:h-3 md:w-3" />
                <span>Quay</span>
              </button>
            ) : (
              <div className="flex flex-col items-stretch gap-1.5 rounded-2xl border border-[var(--line)] bg-white/94 p-2 shadow-lg backdrop-blur-md">
                <div
                  className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold tabular-nums ${
                    recStatus === 'recording'
                      ? 'bg-red-50 text-red-700'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      recStatus === 'recording' ? 'animate-pulse bg-red-600' : 'bg-amber-500'
                    }`}
                  />
                  <span>{formatDuration(recElapsedMs)}</span>
                </div>

                {recStatus === 'recording' ? (
                  <button
                    type="button"
                    onClick={pauseRecording}
                    title="Tạm dừng quay (bấm Quay tiếp để nối chung vào 1 video)"
                    aria-label="Tạm dừng quay"
                    className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100"
                  >
                    <Pause className="h-3.5 w-3.5 shrink-0" />
                    <span>Tạm dừng</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={resumeRecording}
                    title="Quay tiếp và nối chung vào cùng video"
                    aria-label="Quay tiếp"
                    className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-red-700"
                  >
                    <Play className="h-3.5 w-3.5 shrink-0 fill-current" />
                    <span>Quay tiếp</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={recStopping}
                  onClick={stopRecording}
                  title="Kết thúc quay và xem trước video"
                  aria-label="Kết thúc quay"
                  className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[#1f2428] px-3 text-xs font-semibold text-white transition-colors hover:bg-black disabled:opacity-50"
                >
                  <Square className="h-3 w-3 shrink-0 fill-current" />
                  <span>{recStopping ? 'Đang lưu…' : 'Kết thúc'}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Video Recorder Error Toast */}
        {recError && (
          <div className="absolute bottom-4 left-1/2 z-30 flex max-w-[92%] -translate-x-1/2 items-center gap-3 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-xs text-[#b42318] shadow-md">
            <span>{recError}</span>
            <button
              type="button"
              onClick={() => setRecError('')}
              className="shrink-0 font-semibold"
            >
              Đóng
            </button>
          </div>
        )}

        {/* Recorded Video Preview & Download Modal */}
        {videoResult && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/50 p-3 sm:p-4">
            <div className="flex max-h-[92%] w-full max-w-3xl flex-col gap-3 rounded-2xl border border-[var(--line)] bg-white p-4 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Video className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                  <h4 className="font-display text-sm font-semibold text-[var(--ink)]">
                    Video 3D đã quay
                  </h4>
                  <span className="tabular-nums text-xs text-[var(--mute)]">
                    {formatDuration(videoResult.durationMs)} · {formatFileSize(videoResult.sizeBytes)} ·{' '}
                    {videoResult.ext.toUpperCase()}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={closeVideoModal}
                  aria-label="Đóng xem trước video"
                  className="rounded-lg p-1 text-[var(--mute)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <video
                controls
                playsInline
                autoPlay
                muted
                loop
                src={videoResult.url}
                className="min-h-0 max-h-[58vh] w-full flex-1 rounded-lg bg-black object-contain"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mute)]">
                <span>Chỉ ghi hình khung 3D — không dính giao diện điều khiển.</span>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={videoResult.url}
                    download={`can-ho-3d.${videoResult.ext}`}
                    className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 font-medium text-white hover:bg-[var(--accent-hover)]"
                  >
                    <Download className="h-3.5 w-3.5" /> Tải video
                  </a>
                  <button
                    type="button"
                    onClick={startRecording}
                    className="flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                  >
                    <Video className="h-3.5 w-3.5 text-red-600" /> Quay mới
                  </button>
                  <button
                    type="button"
                    onClick={closeVideoModal}
                    className="rounded-lg border border-[var(--line)] px-3 py-1.5 font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  },
);
