import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  X,
} from 'lucide-react';
import { Engine3D } from '../core/engine3d';
import { activeIdx, levelsOf } from '../core/plan';
import type {
  AppMode,
  EffectivePalette,
  OrbitPreset,
  OrbitView,
  Plan,
  UiPrefs,
} from '../types/app';

export interface Viewport3DHandle {
  startPhoto: () => void;
  stopPhoto: () => void;
  goToRoom: (view: [number, number, number, number] | undefined, lvIdx: number) => void;
  setOrbitPreset: (preset: OrbitPreset) => void;
}

interface Viewport3DProps {
  plan: Plan;
  palette: EffectivePalette;
  ui: UiPrefs;
  mode: AppMode;
  night: boolean;
  foldOpen: boolean;
  slideOpen: boolean;
  walkLevel: number;
  orbitView: OrbitView;
  drawerOpen: boolean;
  mobileSheetOpen: boolean;
  onWalkLevelChange: (lv: number) => void;
  onSelectLevel: (lv: number) => void;
  onOrbitViewChange: (v: OrbitView) => void;
  onJumpRoom: (view: [number, number, number, number] | undefined, lvIdx: number) => void;
  onPhotoStateChange: (active: boolean) => void;
}

export const Viewport3D = React.forwardRef<Viewport3DHandle, Viewport3DProps>(
  (
    {
      plan,
      palette,
      ui,
      mode,
      night,
      foldOpen,
      slideOpen,
      walkLevel,
      orbitView,
      drawerOpen,
      mobileSheetOpen,
      onWalkLevelChange,
      onSelectLevel,
      onOrbitViewChange,
      onJumpRoom,
      onPhotoStateChange,
    },
    ref,
  ) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const miniRef = useRef<HTMLCanvasElement | null>(null);
    const engineRef = useRef<Engine3D | null>(null);
    const prevBuildKeyRef = useRef<string>('');

    const [photoActive, setPhotoActive] = useState(false);
    const [photoStatus, setPhotoStatus] = useState('');
    const [photoError, setPhotoError] = useState('');
    const [shotUrl, setShotUrl] = useState<string | null>(null);
    const [contextLost, setContextLost] = useState(false);
    const [webglError, setWebglError] = useState('');

    // Mount Three.js engine once
    useEffect(() => {
      const cv = canvasRef.current;
      if (!cv) return;
      let engine: Engine3D;
      try {
        engine = new Engine3D(
          cv,
          { plan, pal: palette, ui, mode, night, foldOpen, slideOpen, walkLevel, orbitView },
          {
            onWalkLevelChange,
            onContextLost: () => setContextLost(true),
            onContextRestored: () => setContextLost(false),
          },
        );
      } catch (err) {
        console.error('Engine3D init failed:', err);
        setWebglError(err instanceof Error ? err.message : 'Không khởi tạo được WebGL trên trình duyệt này.');
        return;
      }
      engine.setMinimapCanvas(miniRef.current);
      engineRef.current = engine;
      prevBuildKeyRef.current = JSON.stringify({
        plan,
        pal: palette.st.id,
        wall: palette.wall,
        floor: palette.floor,
        wood: palette.wood,
        sofa: palette.sofa,
        acc: palette.acc,
        dens: ui.density,
        night,
        foldOpen,
        slideOpen,
      });

      const onKeyDown = (e: KeyboardEvent) => {
        if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName || '')) return;
        const map: Record<string, string> = {
          KeyW: 'f',
          ArrowUp: 'f',
          KeyS: 'b',
          ArrowDown: 'b',
          KeyA: 'l',
          ArrowLeft: 'l',
          KeyD: 'r',
          ArrowRight: 'r',
        };
        const k = map[e.code];
        if (k) {
          engine.keys[k] = true;
          e.preventDefault();
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        const map: Record<string, string> = {
          KeyW: 'f',
          ArrowUp: 'f',
          KeyS: 'b',
          ArrowDown: 'b',
          KeyA: 'l',
          ArrowLeft: 'l',
          KeyD: 'r',
          ArrowRight: 'r',
        };
        const k = map[e.code];
        if (k) engine.keys[k] = false;
      };
      const onBlur = () => {
        engine.keys = {};
      };

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);

      return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
        engine.dispose();
        engineRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Keep minimap canvas reference synced
    useEffect(() => {
      engineRef.current?.setMinimapCanvas(miniRef.current);
    }, [mode, photoActive]);

    // Sync config changes into engine, rebuilding 3D scene only when geometry/material state changed
    useEffect(() => {
      const engine = engineRef.current;
      if (!engine) return;
      const buildKey = JSON.stringify({
        plan,
        pal: palette.st.id,
        wall: palette.wall,
        floor: palette.floor,
        wood: palette.wood,
        sofa: palette.sofa,
        acc: palette.acc,
        dens: ui.density,
        night,
        foldOpen,
        slideOpen,
      });
      const needsRebuild = buildKey !== prevBuildKeyRef.current;
      prevBuildKeyRef.current = buildKey;
      engine.updateConfig(
        { plan, pal: palette, ui, mode, night, foldOpen, slideOpen, walkLevel, orbitView },
        needsRebuild,
      );
    }, [plan, palette, ui, mode, night, foldOpen, slideOpen, walkLevel, orbitView]);

    const startPhoto = () => {
      const engine = engineRef.current;
      if (!engine || photoActive) return;
      setPhotoActive(true);
      setPhotoError('');
      setPhotoStatus('Đang chuẩn bị…');
      onPhotoStateChange(true);
      engine.startPhoto({
        onStatus: (t) => setPhotoStatus(t),
        onError: (err) => {
          setPhotoError(err);
          setPhotoActive(false);
          onPhotoStateChange(false);
        },
      });
    };

    const stopPhoto = () => {
      engineRef.current?.stopPhoto();
      setPhotoActive(false);
      setShotUrl(null);
      setPhotoStatus('');
      onPhotoStateChange(false);
    };

    const capturePhoto = () => {
      const url = engineRef.current?.capturePhoto();
      if (url) setShotUrl(url);
    };

    useImperativeHandle(ref, () => ({
      startPhoto,
      stopPhoto,
      goToRoom: (view, lvIdx) => {
        engineRef.current?.goTo(view, lvIdx);
      },
      setOrbitPreset: (preset) => {
        engineRef.current?.setOrbitPreset(preset);
      },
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
    const uniqueRooms = lv.rooms.filter(
      (rm, idx, arr) => arr.findIndex((x) => x.name === rm.name) === idx,
    );

    const hidden = mode === 'edit';
    const rightOffset = drawerOpen ? 'md:right-[316px]' : 'md:right-4';
    const mobileBottom = mobileSheetOpen ? 'bottom-[calc(42%+12px)]' : 'bottom-16';

    return (
      <div className={`relative h-full w-full ${hidden ? 'hidden' : 'block'}`}>
        {/* Isolated WebGL canvas */}
        <canvas ref={canvasRef} className="block h-full w-full touch-none" />

        {(contextLost || webglError) && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#f3f1ed] p-6 text-center">
            <div className="max-w-sm rounded-xl border border-[var(--line)] bg-white p-5 shadow-sm">
              <h3 className="font-display text-sm font-semibold text-[var(--ink)]">
                {webglError ? 'Không khởi tạo được đồ họa 3D' : 'Mất kết nối đồ họa WebGL'}
              </h3>
              <p className="mt-1 text-xs text-[var(--mute)]">
                {webglError ||
                  'Vui lòng tải lại trang hoặc thu gọn bớt tab trình duyệt để khôi phục cảnh 3D.'}
              </p>
            </div>
          </div>
        )}

        {/* Quick Level & Room Dock */}
        {!photoActive && (
          <div className="clean-scroll absolute top-2.5 right-2.5 left-2.5 z-10 flex max-w-full flex-row items-center gap-1.5 overflow-x-auto md:top-3 md:right-auto md:left-3 md:max-h-[calc(100%-210px)] md:flex-col md:items-start md:overflow-x-visible md:overflow-y-auto">
            {ls.length > 1 && (
              <div className="flex shrink-0 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-1 shadow-xs md:flex-wrap">
                {ls.map((l, i) => {
                  const isActive =
                    mode === 'orbit' ? orbitView === 'level' && activeIdx(plan) === i : walkLevel === i;
                  return (
                    <button
                      key={i}
                      onClick={() => {
                        onOrbitViewChange('level');
                        onSelectLevel(i);
                      }}
                      className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                        isActive
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                      }`}
                    >
                      {l.name || `Tầng ${i + 1}`}
                    </button>
                  );
                })}
                {mode === 'orbit' && (
                  <button
                    onClick={() => onOrbitViewChange('all')}
                    className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      orbitView === 'all'
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--ink)] hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    Cả nhà
                  </button>
                )}
              </div>
            )}

            {uniqueRooms.length > 0 && (
              <div className="flex shrink-0 items-center gap-1 md:flex-col md:items-start md:gap-1">
                {uniqueRooms.map((r) => (
                  <button
                    key={r.name}
                    onClick={() =>
                      onJumpRoom(
                        r.view || [
                          (r.x0 + r.x1) / 2,
                          (r.z0 + r.z1) / 2,
                          (r.x0 + r.x1) / 2,
                          r.z1,
                        ],
                        lvIdx,
                      )
                    }
                    className="whitespace-nowrap rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] shadow-xs transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    {r.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Orbit Camera Preset Bar */}
        {!photoActive && mode === 'orbit' && (
          <div
            className={`absolute ${mobileBottom} left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-1 shadow-sm md:bottom-4`}
          >
            {(
              [
                ['iso', 'Góc chéo'],
                ['top', 'Từ trên'],
                ['front', 'Mặt trước'],
                ['side', 'Mặt bên'],
              ] as [OrbitPreset, string][]
            ).map(([k, lbl]) => (
              <button
                key={k}
                onClick={() => engineRef.current?.setOrbitPreset(k)}
                className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                {lbl}
              </button>
            ))}
          </div>
        )}

        {/* Subtle desktop hint */}
        {!photoActive && mode === 'walk' && (
          <div className="pointer-events-none absolute top-3 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-1 text-[11px] text-[var(--mute)] shadow-xs lg:block">
            Kéo để nhìn quanh · WASD / mũi tên để đi · Kéo thả file .json để gộp phong cách
          </div>
        )}

        {/* Minimap */}
        {!photoActive && mode === 'walk' && (
          <canvas
            ref={miniRef}
            title="Bấm lên bản đồ nhỏ để nhảy tới vị trí đó"
            onClick={(e) => engineRef.current?.handleMinimapClick(e.clientX, e.clientY)}
            className={`absolute ${mobileBottom} left-2.5 z-10 cursor-crosshair rounded-xl border border-[var(--line)] bg-[var(--panel)] shadow-sm md:bottom-3 md:left-3`}
            style={{ maxWidth: 112, maxHeight: 140 }}
          />
        )}

        {/* Touch D-Pad */}
        {!photoActive && mode === 'walk' && (
          <div
            className={`absolute ${mobileBottom} right-2.5 z-10 grid grid-cols-3 gap-1 md:bottom-3 ${rightOffset}`}
          >
            <span />
            <button
              {...bindPad('f')}
              aria-label="Đi tới"
              className="flex h-11 w-11 touch-none select-none items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] shadow-xs active:bg-[var(--accent)] active:text-white"
            >
              <ChevronUp className="h-5 w-5" />
            </button>
            <span />
            <button
              {...bindPad('l')}
              aria-label="Sang trái"
              className="flex h-11 w-11 touch-none select-none items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] shadow-xs active:bg-[var(--accent)] active:text-white"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              {...bindPad('b')}
              aria-label="Đi lùi"
              className="flex h-11 w-11 touch-none select-none items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] shadow-xs active:bg-[var(--accent)] active:text-white"
            >
              <ChevronDown className="h-5 w-5" />
            </button>
            <button
              {...bindPad('r')}
              aria-label="Sang phải"
              className="flex h-11 w-11 touch-none select-none items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] shadow-xs active:bg-[var(--accent)] active:text-white"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        )}

        {/* Photo Mode Error Toast */}
        {photoError && !photoActive && (
          <div className="absolute bottom-4 left-1/2 z-20 flex max-w-[92%] -translate-x-1/2 items-center gap-3 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-xs text-[#b42318] shadow-md">
            <span>{photoError}</span>
            <button onClick={() => setPhotoError('')} className="font-semibold">
              Đóng
            </button>
          </div>
        )}

        {/* Photo Mode Progress Bar */}
        {photoActive && (
          <div className="absolute bottom-4 left-1/2 z-20 flex max-w-[94%] -translate-x-1/2 items-center gap-2.5 whitespace-nowrap rounded-xl border border-[var(--line)] bg-[var(--panel)] px-3.5 py-2 shadow-md">
            <Camera className="h-4 w-4 text-[var(--accent)]" />
            <span className="tabular-nums text-xs font-medium text-[var(--ink)]">{photoStatus}</span>
            <button
              onClick={capturePhoto}
              className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-muted)]"
            >
              Lưu ảnh
            </button>
            <button
              onClick={stopPhoto}
              className="rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              Quay lại
            </button>
          </div>
        )}

        {/* Captured Photo Modal */}
        {shotUrl && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/45 p-4">
            <div className="flex max-h-[90%] w-full max-w-4xl flex-col gap-3 rounded-2xl border border-[var(--line)] bg-white p-4 shadow-xl">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-semibold text-[var(--ink)]">
                  Ảnh chân thực của góc đang xem
                </h4>
                <button
                  onClick={() => setShotUrl(null)}
                  className="rounded-lg p-1 text-[var(--mute)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <img
                src={shotUrl}
                alt="Ảnh chân thực của góc đang xem"
                className="min-h-0 flex-1 rounded-lg bg-[#f3f1ed] object-contain"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mute)]">
                <span>Bấm chuột phải (hoặc giữ ngón tay) lên ảnh, hoặc bấm Tải xuống.</span>
                <div className="flex gap-2">
                  <a
                    href={shotUrl}
                    download="can-ho-3d.jpg"
                    className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 font-medium text-white hover:bg-[var(--accent-hover)]"
                  >
                    <Download className="h-3.5 w-3.5" /> Tải ảnh JPG
                  </a>
                  <button
                    onClick={() => setShotUrl(null)}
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
