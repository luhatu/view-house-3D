import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import type {
  AppMode,
  BeautyShot,
  EffectivePalette,
  GraphicsQuality,
  LevelPlan,
  OrbitPreset,
  OrbitView,
  PhotoCaptureResult,
  PhotoFormat,
  PhotoQuality,
  Plan,
  Rect,
  SavedRoute,
  UiPrefs,
} from '../types/app';
import { addContactShadow, addMesh, box, buildFurniture, buildLushPlant, buildWallGreenPanel, cyl } from './furniture';
import { computeLevelDoorClearance } from './doorAngle';
import { hasFeature } from './styles';
import {
  activeIdx,
  bounds,
  curLevel,
  cut,
  foot,
  inside,
  levelFloorY,
  levelsOf,
  SOLID,
  subtractRects,
  useOf,
} from './plan';
import {
  applyDoorPose,
  buildDoorAssembly,
  buildEquipmentAssembly,
  buildExtraProp,
  buildRoofAssembly,
  buildSurroundings,
  levelCeilingRects,
  levelFloorThickness,
  levelFloorVoidHoles,
  mergeColumnRuns,
  resolveDoorMeta,
  DOOR_OPEN_REST_AMT,
  SWING_REST_OPEN_AMT,
  voidGuardrailSegments,
  type DoorAnimEntry,
} from './shell3d';
import {
  compileRoutePlayback,
  findFrontDoorInfo,
  samplePlaybackAt,
  type CompiledPlayback,
  type FrontDoorInfo,
} from './routes';
export { findFrontDoorInfo, type FrontDoorInfo };
import { computeRoomDoorView } from './roomView';
import {
  buildCompiledStairMesh,
  createStairNavState,
  isWalkableOnStair,
  resolvePlanStairs,
  updateStairNavigation,
  type CompiledStair,
} from './stairs';
import { MaterialPool } from './textures';
import { applyLookDelta, SPRINT_MULT } from './walkRooms';

export interface SceneConfig {
  plan: Plan;
  pal: EffectivePalette;
  ui: UiPrefs;
  mode: AppMode;
  night: boolean;
  graphics: GraphicsQuality;
  foldOpen: boolean;
  slideOpen: boolean;
  walkLevel: number;
  orbitView: OrbitView;
}

export interface PhotoCallbacks {
  onStatus: (text: string, pct: number, samples: number, target: number, done: boolean) => void;
  onError: (text: string) => void;
}

export type PlaybackSpeed = 0.2 | 0.5 | 1 | 1.5 | 2;
export const PLAYBACK_SPEEDS: PlaybackSpeed[] = [0.2, 0.5, 1, 1.5, 2];

export interface PlaybackHudState {
  active: boolean;
  name: string;
  paused: boolean;
  speed: PlaybackSpeed;
  progress: number;
}

interface PhotoJob {
  ready: boolean;
  done: boolean;
  w: number;
  h: number;
  quality: PhotoQuality;
  targetSamples: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sky?: any;
  cb: PhotoCallbacks;
}

export const PHOTO_SAMPLES: Record<PhotoQuality, number> = {
  fast: 100,
  good: 300,
  best: 800,
};

const DEFAULT_EYE_Y = 1.44;
const DEFAULT_FOV = 70;
const DEFAULT_PITCH = -0.14;

const DAY_LIGHT = {
  hemiSky: '#dae7f6',
  hemiGround: '#b9a38b',
  hemiIntensity: 0.94,
  sunColor: '#ffe3ba',
  sunIntensity: 1.02,
  fillColor: '#dceaf7',
  fillIntensity: 0.24,
  pointBase: 0.72,
  windowSpotHigh: 1.05,
  windowSpotLite: 0.56,
  envIntensity: 0.36,
  gtaoBlend: 0.4,
} as const;

function linLum(hex: string): number {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/**
 * Luminance-adaptive daylight exposure (like camera auto-exposure):
 * gently pulls down bright white/pastel interiors (~0.85–0.89) to stop glare
 * while holding dark brick/walnut styles (~0.94–1.02) so texture stays crisp.
 */
function styleDayExposure(pal: EffectivePalette): number {
  const avgLin =
    linLum(pal.wall) * 0.44 +
    linLum(pal.floor) * 0.24 +
    linLum(pal.wood) * 0.14 +
    linLum(pal.sofa) * 0.12 +
    linLum(pal.counter) * 0.06;
  const raw = 1.02 - avgLin * 0.24;
  return Math.max(0.85, Math.min(1.02, Math.round(raw * 1000) / 1000));
}

function mixHexColor(hexA: string, hexB: string, t: number): string {
  const a = new THREE.Color(hexA);
  const b = new THREE.Color(hexB);
  a.lerp(b, t);
  return `#${a.getHexString()}`;
}

function resolveTileFloor(pal: EffectivePalette, rUse: string): { color: string; kind: string } {
  const floorKind = pal.st.materials.floor;
  if (rUse === 'wc') {
    return {
      color: mixHexColor(pal.tile, '#f4f2ee', 0.58),
      kind: 'tile',
    };
  }
  const isWoodFloor = floorKind === 'go_thang' || floorKind === 'go_xuong_ca';
  if (isWoodFloor) {
    return {
      color: mixHexColor('#e8e4dc', pal.floor, 0.2),
      kind: 'tile',
    };
  }
  return {
    color: pal.floor,
    kind: floorKind,
  };
}

interface CamAnim {
  start: number;
  dur: number;
  fromX: number;
  fromZ: number;
  fromY: number;
  fromYaw: number;
  fromPitch: number;
  fromFov: number;
  toX: number;
  toZ: number;
  toY: number;
  toYaw: number;
  toPitch: number;
  toFov: number;
}

function isMobileTouchDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function checkSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

/**
 * Safely creates a single WebGL2 renderer without spawning a throwaway probe
 * context (iOS Safari frequently returns null for getContext('webgl2') after
 * a forced loseContext() or under tight GPU memory).
 */
function createSafeWebGLRenderer(canvas: HTMLCanvasElement): {
  renderer: THREE.WebGLRenderer;
  context: WebGL2RenderingContext;
} {
  const attempts: WebGLContextAttributes[] = [
    {
      alpha: false,
      antialias: true,
      depth: true,
      stencil: false,
      powerPreference: 'default',
      preserveDrawingBuffer: false,
      failIfMajorPerformanceCaveat: false,
    },
    {
      alpha: false,
      antialias: false,
      depth: true,
      stencil: false,
      powerPreference: 'low-power',
      preserveDrawingBuffer: false,
      failIfMajorPerformanceCaveat: false,
    },
  ];
  let lastErr: unknown = null;
  for (const attrs of attempts) {
    try {
      const ctx = canvas.getContext('webgl2', attrs) as WebGL2RenderingContext | null;
      if (!ctx || ctx.isContextLost()) continue;
      const renderer = new THREE.WebGLRenderer({
        canvas,
        context: ctx,
        antialias: Boolean(attrs.antialias),
        powerPreference: attrs.powerPreference,
        preserveDrawingBuffer: false,
      });
      return { renderer, context: ctx };
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr instanceof Error && !/getShaderPrecisionFormat|null is not an object/i.test(lastErr.message)) {
    throw lastErr;
  }
  throw new Error(
    'Trình duyệt không thể cấp phát ngữ cảnh đồ họa WebGL2 (thường gặp trên iOS Safari khi mở nhiều tab 3D hoặc thiếu bộ nhớ GPU). Hãy đóng bớt tab rồi bấm Thử lại hoặc tải lại trang.',
  );
}

export class Engine3D {
  readonly isSoftwareGl: boolean;
  private readonly isMobileGpu: boolean;
  private canvas: HTMLCanvasElement;
  private miniCanvas: HTMLCanvasElement | null = null;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(70, 1, 0.05, 140);
  private envTex: THREE.Texture | null = null;
  private pool = new MaterialPool();
  private root = new THREE.Group();
  private ceilingGroups: THREE.Group[] = [];
  private levelGroups: THREE.Group[] = [];
  private wallEntries: { obj: THREE.Object3D; rect: Rect; lvIdx: number }[] = [];
  private doorEntries: DoorAnimEntry[] = [];
  private compiledStairs: CompiledStair[] = [];
  private stairNav = createStairNavState();
  private levelBlockers: Rect[][] = [[]];
  private config: SceneConfig;
  private onWalkLevelChange: (lv: number) => void;
  private onBeautyShotChange: (id: string | null) => void;
  private onPlaybackStateChange: (state: PlaybackHudState) => void;
  private onAutoWalkChange: (active: boolean) => void;
  private onContextLost: () => void;
  private onContextRestored: () => void;
  private playback: {
    data: CompiledPlayback;
    dist: number;
    elapsed: number;
    paused: boolean;
    speed: PlaybackSpeed;
    lookYawOffset: number;
    lookPitchOffset: number;
    smoothYaw: number;
    smoothPitch: number;
    smoothFov: number;
    lastEmit: number;
  } | null = null;

  // Camera state
  eye = { x: 3, z: 3, yaw: Math.PI, pitch: DEFAULT_PITCH };
  private curEyeY = DEFAULT_EYE_Y;
  private activeBeautyShot: BeautyShot | null = null;
  private camAnim: CamAnim | null = null;
  orb = { th: 0.58, ph: 0.68, r: 9.5, px: 0, py: 0, pz: 0 };
  private orbTarget = { th: 0.58, ph: 0.68, r: 9.5, px: 0, py: 0, pz: 0 };
  private orbAnimating = false;
  keys: Record<string, boolean> = {};
  private walkVec = { x: 0, z: 0 };
  private walkSprint = false;
  private autoWalk = false;
  private autoWalkSprint = false;

  // Pointer tracking
  private pts = new Map<number, [number, number]>();
  private panPointerId: number | null = null;
  private prevTwoFingerMid: [number, number] | null = null;
  private prevTwoFingerDist: number | null = null;
  private downMousePos: { x: number; y: number } | null = null;
  private frameId = 0;
  private lastTime = performance.now();
  private disposed = false;

  // Minimap metrics
  private mm = { s: 1, pad: 12, b: { x0: 0, z0: 0, x1: 6, z1: 8 } as Rect };

  // Photo path-tracer state
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private lib: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private tracer: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private denoise: any = null;
  private photoJob: PhotoJob | null = null;

  // Post-processing AO pipeline (only used outside photo mode on 'high' graphics)
  private composer: EffectComposer | null = null;
  private gtaoPass: GTAOPass | null = null;
  private composerTarget: THREE.WebGLRenderTarget | null = null;
  private rebuildGen = 0;

  constructor(
    canvas: HTMLCanvasElement,
    initialConfig: SceneConfig,
    callbacks: {
      onWalkLevelChange: (lv: number) => void;
      onBeautyShotChange?: (id: string | null) => void;
      onPlaybackStateChange?: (state: PlaybackHudState) => void;
      onAutoWalkChange?: (active: boolean) => void;
      onContextLost?: () => void;
      onContextRestored?: () => void;
    },
  ) {
    this.canvas = canvas;
    this.config = initialConfig;
    this.onWalkLevelChange = callbacks.onWalkLevelChange;
    this.onBeautyShotChange = callbacks.onBeautyShotChange || (() => {});
    this.onPlaybackStateChange = callbacks.onPlaybackStateChange || (() => {});
    this.onAutoWalkChange = callbacks.onAutoWalkChange || (() => {});
    this.onContextLost = callbacks.onContextLost || (() => {});
    this.onContextRestored = callbacks.onContextRestored || (() => {});
    this.isMobileGpu = isMobileTouchDevice();

    const { renderer, context } = createSafeWebGLRenderer(canvas);
    this.renderer = renderer;
    this.isSoftwareGl = checkSoftwareGl(context);

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const maxPr = this.isMobileGpu ? 1.5 : 2;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxPr));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = initialConfig.night
      ? THREE.ACESFilmicToneMapping
      : THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = initialConfig.night ? 0.96 : styleDayExposure(initialConfig.pal);
    this.pool.setMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    // Procedural studio environment reflections (intensity tuned in rebuild)
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = this.envTex;
      this.scene.environmentIntensity = initialConfig.night ? 0.32 : DAY_LIGHT.envIntensity;
      pmrem.dispose();
    } catch {
      // ignore if unsupported
    }

    this.scene.add(this.root);
    const hasHalfFloat = Boolean(
      context.getExtension('EXT_color_buffer_half_float') ||
        context.getExtension('EXT_color_buffer_float'),
    );
    if (!this.isSoftwareGl && !this.isMobileGpu && hasHalfFloat) {
      this.initComposer();
    }
    this.bindEvents();
    this.rebuild();
    this.resetOverviewToFrontDoor();
    if (!this.isSoftwareGl && !this.isMobileGpu) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // ignore shader prewarm failure
      }
    }
    this.scheduleNextFrame();
  }

  private initComposer(): void {
    try {
      const parent = this.canvas.parentElement;
      const w = Math.max(1, parent?.clientWidth || this.canvas.clientWidth || 640);
      const h = Math.max(1, parent?.clientHeight || this.canvas.clientHeight || 480);
      const pr = this.renderer.getPixelRatio();
      const target = new THREE.WebGLRenderTarget(Math.floor(w * pr), Math.floor(h * pr), {
        type: THREE.HalfFloatType,
      });
      const composer = new EffectComposer(this.renderer, target);
      composer.setPixelRatio(pr);
      composer.setSize(w, h);

      const renderPass = new RenderPass(this.scene, this.camera);
      composer.addPass(renderPass);

      const gtaoPass = new GTAOPass(this.scene, this.camera, Math.floor(w * pr), Math.floor(h * pr));
      gtaoPass.output = GTAOPass.OUTPUT.Default;
      gtaoPass.blendIntensity = this.config.night ? 0.52 : DAY_LIGHT.gtaoBlend;
      gtaoPass.updateGtaoMaterial({
        radius: 0.42,
        distanceExponent: 1.5,
        thickness: 1.2,
        scale: 1.0,
        samples: 16,
      });
      gtaoPass.updatePdMaterial({
        lumaPhi: 10,
        depthPhi: 2,
        normalPhi: 3,
        radius: 5,
        rings: 2,
        samples: 12,
      });

      // Prevent transparent decals & window glass from stamping dark boxes into AO buffer
      const origOverride = gtaoPass.overrideVisibility.bind(gtaoPass);
      gtaoPass.overrideVisibility = () => {
        origOverride();
        this.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            const mat = obj.material as THREE.Material | undefined;
            if (
              obj.userData.contactShadow ||
              obj.userData.ledWash ||
              obj.userData.pane ||
              obj.userData.glassCab ||
              (mat?.transparent && !mat.depthWrite)
            ) {
              obj.visible = false;
            }
          }
        });
      };
      composer.addPass(gtaoPass);

      const outputPass = new OutputPass();
      composer.addPass(outputPass);

      this.composerTarget = target;
      this.gtaoPass = gtaoPass;
      this.composer = composer;
    } catch {
      this.composer = null;
      this.gtaoPass = null;
      this.composerTarget?.dispose();
      this.composerTarget = null;
    }
  }

  setMinimapCanvas(canvas: HTMLCanvasElement | null): void {
    this.miniCanvas = canvas;
  }

  updateConfig(next: SceneConfig, needsRebuild: boolean): void {
    const prevMode = this.config.mode;
    this.config = next;
    if (needsRebuild && !this.photoJob) {
      this.rebuild();
    }
    if (next.mode !== 'walk' && prevMode === 'walk') {
      this.clearWalkControls(true);
      this.camAnim = null;
      if (this.activeBeautyShot) {
        this.activeBeautyShot = null;
        this.applyHiddenBackWalls(null);
        this.onBeautyShotChange(null);
      }
      this.curEyeY = DEFAULT_EYE_Y;
      this.camera.fov = DEFAULT_FOV;
      this.camera.updateProjectionMatrix();
    }
    if (next.mode === 'walk' && prevMode !== 'walk') {
      const lv = levelsOf(next.plan)[next.walkLevel] || curLevel(next.plan);
      const b = bounds(next.plan, lv);
      if (!this.activeBeautyShot && (!inside(b, this.eye.x, this.eye.z, 0) || !this.free(this.eye.x, this.eye.z, next.walkLevel))) {
        const rm = lv.rooms[0];
        if (rm) {
          this.goTo(computeRoomDoorView(lv, rm), next.walkLevel);
        } else {
          this.eye.x = (b.x0 + b.x1) / 2;
          this.eye.z = (b.z0 + b.z1) / 2;
        }
      }
    }
  }

  private applyHiddenBackWalls(shot: BeautyShot | null): void {
    for (const entry of this.wallEntries) entry.obj.visible = true;
    if (!shot || !shot.hideBackWall) return;
    const dxT = shot.tx - shot.x;
    const dzT = shot.tz - shot.z;
    const lenT = Math.hypot(dxT, dzT) || 1;
    const fx = dxT / lenT;
    const fz = dzT / lenT;
    const rr = shot.roomRect;

    for (const entry of this.wallEntries) {
      if (entry.lvIdx !== shot.lvIdx) continue;
      const r = entry.rect;
      const hor = r.x1 - r.x0 >= r.z1 - r.z0;
      // Only hide a wall whose normal faces roughly along the camera forward ray
      if (hor && Math.abs(fz) < 0.45) continue;
      if (!hor && Math.abs(fx) < 0.45) continue;
      // Wall must touch this room's boundary
      const wx = (r.x0 + r.x1) / 2;
      const wz = (r.z0 + r.z1) / 2;
      const dRoomX = wx - Math.max(rr.x0, Math.min(wx, rr.x1));
      const dRoomZ = wz - Math.max(rr.z0, Math.min(wz, rr.z1));
      if (Math.hypot(dRoomX, dRoomZ) > 0.48) continue;

      const px = Math.max(r.x0, Math.min(shot.x, r.x1));
      const pz = Math.max(r.z0, Math.min(shot.z, r.z1));
      const dist = Math.hypot(px - shot.x, pz - shot.z);
      const dot = (px - shot.x) * fx + (pz - shot.z) * fz;
      if (dist < 0.72 && dot <= 0.42) {
        entry.obj.visible = false;
      }
    }
  }

  goToBeautyShot(shot: BeautyShot): void {
    const clamped = Math.max(0, Math.min(levelsOf(this.config.plan).length - 1, shot.lvIdx));
    if (clamped !== this.config.walkLevel) {
      this.config.walkLevel = clamped;
      this.onWalkLevelChange(clamped);
    }
    const rawYaw = Math.atan2(shot.x - shot.tx, shot.z - shot.tz);
    const diff = Math.atan2(Math.sin(rawYaw - this.eye.yaw), Math.cos(rawYaw - this.eye.yaw));
    const toYaw = this.eye.yaw + diff;

    this.stairNav = createStairNavState();
    this.activeBeautyShot = shot;
    this.onBeautyShotChange(shot.id);
    this.applyHiddenBackWalls(shot);

    this.camAnim = {
      start: performance.now(),
      dur: 500,
      fromX: this.eye.x,
      fromZ: this.eye.z,
      fromY: this.curEyeY,
      fromYaw: this.eye.yaw,
      fromPitch: this.eye.pitch,
      fromFov: this.camera.fov,
      toX: shot.x,
      toZ: shot.z,
      toY: shot.eyeY,
      toYaw,
      toPitch: shot.pitch,
      toFov: shot.fov,
    };
  }

  exitBeautyShot(immediate = false): void {
    if (!this.activeBeautyShot && !this.camAnim) return;
    this.activeBeautyShot = null;
    this.applyHiddenBackWalls(null);
    this.onBeautyShotChange(null);
    if (immediate) {
      this.camAnim = null;
      this.curEyeY = DEFAULT_EYE_Y;
      this.eye.pitch = DEFAULT_PITCH;
      this.camera.fov = DEFAULT_FOV;
      this.camera.updateProjectionMatrix();
      return;
    }
    this.camAnim = {
      start: performance.now(),
      dur: 320,
      fromX: this.eye.x,
      fromZ: this.eye.z,
      fromY: this.curEyeY,
      fromYaw: this.eye.yaw,
      fromPitch: this.eye.pitch,
      fromFov: this.camera.fov,
      toX: this.eye.x,
      toZ: this.eye.z,
      toY: DEFAULT_EYE_Y,
      toYaw: this.eye.yaw,
      toPitch: DEFAULT_PITCH,
      toFov: DEFAULT_FOV,
    };
  }

  goTo(v: [number, number, number, number] | undefined, lvIdx = this.config.walkLevel): void {
    const clamped = Math.max(0, Math.min(levelsOf(this.config.plan).length - 1, lvIdx));
    if (clamped !== this.config.walkLevel) {
      this.config.walkLevel = clamped;
      this.onWalkLevelChange(clamped);
    }
    this.stairNav = createStairNavState();
    this.camAnim = null;
    if (this.activeBeautyShot) {
      this.activeBeautyShot = null;
      this.applyHiddenBackWalls(null);
      this.onBeautyShotChange(null);
    }
    this.curEyeY = DEFAULT_EYE_Y;
    this.camera.fov = DEFAULT_FOV;
    this.camera.updateProjectionMatrix();
    if (!v) return;
    this.eye.x = v[0];
    this.eye.z = v[1];
    this.eye.yaw = Math.atan2(v[0] - v[2], v[1] - v[3]);
    this.eye.pitch = DEFAULT_PITCH;
  }

  setWalkInput(x: number, z: number, sprint: boolean): void {
    this.walkVec.x = Math.max(-1, Math.min(1, x));
    this.walkVec.z = Math.max(-1, Math.min(1, z));
    this.walkSprint = sprint;
    if (this.autoWalk && z < -0.2) {
      this.setAutoWalk(false);
    }
  }

  setAutoWalk(active: boolean, sprint = false): void {
    const next = Boolean(active);
    this.autoWalkSprint = next ? sprint : false;
    if (this.autoWalk === next) return;
    this.autoWalk = next;
    this.onAutoWalkChange(next);
  }

  isAutoWalkActive(): boolean {
    return this.autoWalk;
  }

  isPlaybackActive(): boolean {
    return this.playback !== null;
  }

  private clearWalkControls(exitPointerLock = false): void {
    this.keys = {};
    this.walkVec.x = 0;
    this.walkVec.z = 0;
    this.walkSprint = false;
    this.setAutoWalk(false);
    if (exitPointerLock && typeof document !== 'undefined' && document.pointerLockElement === this.canvas) {
      try {
        document.exitPointerLock?.();
      } catch {
        // ignore pointer lock exit errors
      }
    }
  }

  jumpToWalkRoom(x: number, z: number, yaw: number, lvIdx: number): void {
    const clamped = Math.max(0, Math.min(levelsOf(this.config.plan).length - 1, lvIdx));
    this.setAutoWalk(false);
    if (this.playback) this.stopPlayback();
    if (clamped !== this.config.walkLevel) {
      this.config.walkLevel = clamped;
      this.onWalkLevelChange(clamped);
    }
    this.stairNav = createStairNavState();
    this.camAnim = null;
    if (this.activeBeautyShot) {
      this.activeBeautyShot = null;
      this.applyHiddenBackWalls(null);
      this.onBeautyShotChange(null);
    }
    this.curEyeY = DEFAULT_EYE_Y;
    this.camera.fov = DEFAULT_FOV;
    this.camera.updateProjectionMatrix();

    let tx = x;
    let tz = z;
    if (!this.free(tx, tz, clamped)) {
      const nudged = this.findNearestWalkableFloor(tx, tz, clamped);
      if (nudged) {
        tx = nudged[0];
        tz = nudged[1];
      }
    }
    this.eye.x = tx;
    this.eye.z = tz;
    this.eye.yaw = yaw;
    this.eye.pitch = DEFAULT_PITCH;
  }

  private getOrbitPresetState(preset: OrbitPreset): { th: number; ph: number; r: number } {
    const ls = levelsOf(this.config.plan);
    const bAll = bounds(this.config.plan);
    const spanXZ = Math.hypot(bAll.x1 - bAll.x0, bAll.z1 - bAll.z0);
    const isMultiAll = this.config.orbitView === 'all' && ls.length > 1;
    const totalH = isMultiAll
      ? levelFloorY(ls.length - 1, this.config.plan) + (ls[ls.length - 1].ceil || 3)
      : ls[0]?.ceil || 3;
    const span3D = Math.hypot(spanXZ, totalH);
    const rBase = isMultiAll ? Math.max(10.5, span3D * 0.84) : Math.max(8.8, spanXZ * 0.88);
    const { frontTh } = findFrontDoorInfo(this.config.plan);

    switch (preset) {
      case 'iso':
        return {
          th: frontTh + 0.48,
          ph: isMultiAll ? 0.92 : 0.72,
          r: rBase,
        };
      case 'top':
        return {
          th: 0.0,
          ph: 0.08,
          r: rBase + 1.8,
        };
      case 'front':
        return {
          th: frontTh,
          ph: isMultiAll ? 1.12 : 0.95,
          r: rBase + 0.4,
        };
      case 'side':
        return {
          th: frontTh + Math.PI / 2,
          ph: 0.98,
          r: rBase + 0.6,
        };
    }
  }

  private positionEyeAtFrontDoor(): void {
    const ls = levelsOf(this.config.plan);
    const lv0 = ls[0] || curLevel(this.config.plan);
    const info = findFrontDoorInfo(this.config.plan);
    if (info.found) {
      const ix = info.doorCenterX - info.outwardX * 0.95;
      const iz = info.doorCenterZ - info.outwardZ * 0.95;
      const spot = this.findNearestWalkableFloor(ix, iz, 0);
      if (spot) {
        this.stairNav = createStairNavState();
        this.camAnim = null;
        this.curEyeY = DEFAULT_EYE_Y;
        this.camera.fov = DEFAULT_FOV;
        this.camera.updateProjectionMatrix();
        this.eye.x = spot[0];
        this.eye.z = spot[1];
        this.eye.yaw = info.frontTh;
        this.eye.pitch = DEFAULT_PITCH;
        return;
      }
    }
    const startRm = lv0.rooms.find((r) => useOf(r) === 'entry') || lv0.rooms[1] || lv0.rooms[0];
    this.goTo(startRm ? computeRoomDoorView(lv0, startRm) : undefined, 0);
  }

  resetOverviewToFrontDoor(): void {
    const next = this.getOrbitPresetState('iso');
    this.orb = { ...next, px: 0, py: 0, pz: 0 };
    this.orbTarget = { ...next, px: 0, py: 0, pz: 0 };
    this.orbAnimating = false;
    this.positionEyeAtFrontDoor();
  }

  setOrbitPreset(preset: OrbitPreset): void {
    this.orbAnimating = true;
    this.orbTarget = { ...this.getOrbitPresetState(preset), px: 0, py: 0, pz: 0 };
  }

  private panOrbit(dxScreen: number, dyScreen: number): void {
    const scale = this.orb.r * 0.00145;
    // Camera right & up vectors projected from current spherical angles
    const sinT = Math.sin(this.orb.th);
    const cosT = Math.cos(this.orb.th);
    const cosP = Math.cos(this.orb.ph);
    const sinP = Math.sin(this.orb.ph);

    // Screen-right in world XZ
    const rx = cosT;
    const rz = -sinT;
    // Screen-up in world XYZ (perpendicular to forward & right)
    const ux = -cosP * sinT;
    const uy = sinP;
    const uz = -cosP * cosT;

    const moveX = -dxScreen * rx * scale + dyScreen * ux * scale;
    const moveY = dyScreen * uy * scale;
    const moveZ = -dxScreen * rz * scale + dyScreen * uz * scale;

    this.orb.px = Math.max(-18, Math.min(18, this.orb.px + moveX));
    this.orb.py = Math.max(-6, Math.min(12, this.orb.py + moveY));
    this.orb.pz = Math.max(-18, Math.min(18, this.orb.pz + moveZ));
    this.orbTarget.px = this.orb.px;
    this.orbTarget.py = this.orb.py;
    this.orbTarget.pz = this.orb.pz;
  }

  zoom(factor: number): void {
    this.orbAnimating = false;
    this.orb.r = Math.max(4, Math.min(35, this.orb.r * factor));
    this.orbTarget.r = this.orb.r;
  }

  private emitPlayback(force = false): void {
    const pb = this.playback;
    if (!pb) {
      this.onPlaybackStateChange({ active: false, name: '', paused: false, speed: 1, progress: 0 });
      return;
    }
    const now = performance.now();
    if (!force && now - pb.lastEmit < 90) return;
    pb.lastEmit = now;
    this.onPlaybackStateChange({
      active: true,
      name: pb.data.name,
      paused: pb.paused,
      speed: pb.speed,
      progress: pb.data.totalLen > 1e-4 ? Math.min(1, pb.dist / pb.data.totalLen) : 0,
    });
  }

  startPlayback(route: SavedRoute): boolean {
    const compiled = compileRoutePlayback(route, this.config.plan);
    if (!compiled) return false;
    this.setAutoWalk(false);
    this.walkVec.x = 0;
    this.walkVec.z = 0;
    this.walkSprint = false;
    this.stairNav = createStairNavState();
    this.camAnim = null;
    if (this.activeBeautyShot) {
      this.activeBeautyShot = null;
      this.applyHiddenBackWalls(null);
      this.onBeautyShotChange(null);
    }
    const start = samplePlaybackAt(compiled, 0);
    for (const d of this.doorEntries) {
      const openVal = d.kind === 'swing' ? SWING_REST_OPEN_AMT : DOOR_OPEN_REST_AMT;
      d.openAmt = Math.max(d.openAmt, openVal);
      d.targetAmt = d.openAmt;
      applyDoorPose(d);
    }
    this.playback = {
      data: compiled,
      dist: 0,
      elapsed: 0,
      paused: false,
      speed: 1,
      lookYawOffset: 0,
      lookPitchOffset: 0,
      smoothYaw: start.yaw,
      smoothPitch: start.slopePitch,
      smoothFov: start.fov,
      lastEmit: 0,
    };
    this.eye.x = start.x;
    this.eye.z = start.z;
    this.eye.yaw = start.yaw;
    this.eye.pitch = start.slopePitch;
    this.camera.position.set(start.x, start.eyeY, start.z);
    this.camera.rotation.set(this.eye.pitch, this.eye.yaw, 0, 'YXZ');
    this.camera.fov = start.fov;
    this.camera.updateProjectionMatrix();
    if (start.lvIdx !== this.config.walkLevel) {
      this.config.walkLevel = start.lvIdx;
      this.onWalkLevelChange(start.lvIdx);
    }
    this.emitPlayback(true);
    return true;
  }

  togglePlaybackPause(): void {
    if (!this.playback) return;
    this.playback.paused = !this.playback.paused;
    this.emitPlayback(true);
  }

  setPlaybackSpeed(speed: PlaybackSpeed): void {
    if (!this.playback) return;
    this.playback.speed = speed;
    this.emitPlayback(true);
  }

  seekPlayback(progress01: number): void {
    if (!this.playback) return;
    const clamped = Math.max(0, Math.min(1, progress01));
    this.playback.dist = clamped * this.playback.data.totalLen;
    const sp = samplePlaybackAt(this.playback.data, this.playback.dist);
    this.eye.x = sp.x;
    this.eye.z = sp.z;
    this.playback.smoothYaw = sp.yaw;
    this.playback.smoothPitch = sp.slopePitch;
    this.playback.smoothFov = sp.fov;
    this.camera.fov = sp.fov;
    this.camera.updateProjectionMatrix();
    if (sp.lvIdx !== this.config.walkLevel) {
      this.config.walkLevel = sp.lvIdx;
      this.onWalkLevelChange(sp.lvIdx);
    }
    this.emitPlayback(true);
  }

  restartPlayback(): void {
    if (!this.playback) return;
    this.playback.dist = 0;
    this.playback.elapsed = 0;
    this.playback.paused = false;
    this.playback.lookYawOffset = 0;
    this.playback.lookPitchOffset = 0;
    this.seekPlayback(0);
  }

  stopPlayback(): void {
    if (!this.playback) return;
    this.playback = null;
    this.stairNav = createStairNavState();
    this.camera.fov = DEFAULT_FOV;
    this.camera.updateProjectionMatrix();
    this.emitPlayback(true);
  }

  private hasFloorAt(x: number, z: number, lvIdx: number): boolean {
    if (isWalkableOnStair(this.stairNav, this.compiledStairs, lvIdx, x, z)) return true;
    const lv = levelsOf(this.config.plan)[lvIdx] || curLevel(this.config.plan);
    if (lv.rooms && lv.rooms.length > 0) {
      const m = 0.05;
      return lv.rooms.some((r) => x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m);
    }
    const b = bounds(this.config.plan, lv);
    return x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
  }

  private findNearestWalkableFloor(x: number, z: number, lvIdx: number): [number, number] | null {
    if (this.hasFloorAt(x, z, lvIdx) && this.free(x, z, lvIdx)) {
      return [x, z];
    }
    // Never teleport from far outside the house into random rooms
    const lv = levelsOf(this.config.plan)[lvIdx] || curLevel(this.config.plan);
    const onOrNearSlab =
      lv.rooms && lv.rooms.length > 0
        ? lv.rooms.some((r) => {
            const dx = x - Math.max(r.x0, Math.min(x, r.x1));
            const dz = z - Math.max(r.z0, Math.min(z, r.z1));
            return dx * dx + dz * dz <= 0.35 * 0.35;
          }) || isWalkableOnStair(this.stairNav, this.compiledStairs, lvIdx, x, z)
        : true;
    if (!onOrNearSlab) return null;

    const maxR = 2.0;
    const stepR = 0.12;
    const angles = 16;
    for (let rad = stepR; rad <= maxR; rad += stepR) {
      for (let i = 0; i < angles; i++) {
        const ang = (i / angles) * Math.PI * 2;
        const cx = x + Math.cos(ang) * rad;
        const cz = z + Math.sin(ang) * rad;
        if (this.hasFloorAt(cx, cz, lvIdx) && this.free(cx, cz, lvIdx)) {
          return [cx, cz];
        }
      }
    }
    return null;
  }

  handleMinimapClick(clientX: number, clientY: number): boolean {
    if (!this.miniCanvas) return false;
    const r = this.miniCanvas.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const k = this.miniCanvas.width / 2 / r.width;
    const x = ((clientX - r.left) * k - this.mm.pad) / this.mm.s + this.mm.b.x0;
    const z = ((clientY - r.top) * k - this.mm.pad) / this.mm.s + this.mm.b.z0;
    const lvIdx = this.config.mode === 'walk' ? this.config.walkLevel : activeIdx(this.config.plan);
    const target = this.findNearestWalkableFloor(x, z, lvIdx);
    if (!target) return false;
    this.stairNav = createStairNavState();
    this.exitBeautyShot(false);
    this.eye.x = target[0];
    this.eye.z = target[1];
    if (this.config.walkLevel !== lvIdx) {
      this.config.walkLevel = lvIdx;
      this.onWalkLevelChange(lvIdx);
    }
    return true;
  }

  rebuild(): void {
    const gen = ++this.rebuildGen;
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh && !o.userData.sharedGeo) o.geometry?.dispose();
    });
    this.scene.remove(this.root);
    this.pool.dispose();
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.ceilingGroups = [];
    this.levelGroups = [];
    this.wallEntries = [];
    this.doorEntries = [];

    const { plan, pal, night, graphics, foldOpen, slideOpen, ui } = this.config;
    this.compiledStairs = resolvePlanStairs(plan);
    const isHighGfx = graphics === 'high' && !this.isSoftwareGl;
    const st = pal.st;
    const fabKind = st.materials.fabric === 'da' ? 'da_fabric' : st.materials.fabric;
    const fullPal = {
      ...pal,
      weave: this.pool.texture('#ffffff', fabKind === 'vai_tron' ? 'weave' : fabKind),
      grain: this.pool.texture('#ffffff', 'go_thang'),
      tiles: this.pool.texture('#ffffff', 'tile'),
      cntTex: this.pool.texture(
        '#ffffff',
        st.materials.counter === 'da_van'
          ? 'da_van'
          : st.materials.counter === 'go'
            ? 'go_thang'
            : st.materials.counter === 'be_tong'
              ? 'be_tong'
              : 'son_phang',
      ),
    };

    const wallKind = st.materials.wall;
    const wallUsesBakedColor = wallKind === 'gach_tran' || wallKind === 'giay_dan';
    const wallTex =
      wallKind === 'son_phang'
        ? null
        : this.pool.texture(wallUsesBakedColor ? pal.wall : '#ffffff', wallKind);
    const wallNorm =
      wallKind === 'son_phang'
        ? null
        : this.pool
            .normalTexture(wallKind, wallKind === 'op_go' ? 1.8 : wallKind === 'gach_tran' ? 2.1 : 1.0)
            .clone();
    const wallRough = wallKind === 'son_phang' ? null : this.pool.roughnessTexture(wallKind).clone();
    if (wallTex && wallNorm && wallRough) {
      const repX = wallKind === 'op_go' ? 1.5 : wallKind === 'gach_tran' ? 2.2 : wallKind === 'giay_dan' ? 1.8 : 1;
      const repY = wallKind === 'gach_tran' ? 2.2 : wallKind === 'giay_dan' ? 1.8 : 1;
      wallTex.repeat.set(repX, repY);
      wallNorm.repeat.set(repX, repY);
      wallNorm.needsUpdate = true;
      wallRough.repeat.set(repX, repY);
      wallRough.needsUpdate = true;
      this.pool.texPool.push(wallNorm, wallRough);
    }
    const wall = this.pool.mat(
      wallUsesBakedColor ? '#ffffff' : pal.wall,
      wallTex && wallNorm && wallRough
        ? {
            map: wallTex,
            normalMap: wallNorm,
            normalScale:
              wallKind === 'op_go'
                ? new THREE.Vector2(0.85, 0.85)
                : wallKind === 'gach_tran'
                  ? new THREE.Vector2(1.15, 1.15)
                  : new THREE.Vector2(0.35, 0.35),
            roughnessMap: wallRough,
            roughness: wallKind === 'op_go' ? 1.0 : wallKind === 'gach_tran' ? 0.96 : 1.05,
          }
        : { roughness: 0.92 },
    );
    const glass = this.pool.mat('#c7e1ec', {
      transparent: true,
      opacity: 0.26,
      roughness: 0.04,
      metalness: 0.18,
      depthWrite: false,
    });
    const frame = this.pool.mat(pal.metal, { metalness: 0.72, roughness: 0.24 });
    const wood = this.pool.mat(pal.wood, {
      map: fullPal.grain,
      normalMap: this.pool.normalTexture('go_thang', 1.3),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: this.pool.roughnessTexture('go_thang'),
      roughness: 0.88,
    });
    const ls = levelsOf(plan);
    this.levelBlockers = ls.map(() => []);
    const bAll = bounds(plan);

    // Outdoor lot context (sidewalk, street, neighboring lots fading into fog)
    buildSurroundings(this.root, this.pool, bAll, night);

    // Continuous structural columns spanning foundation -> roof with zero breaks at floor slabs
    const colMat = this.pool.mat(pal.wall, { roughness: 0.88 });
    for (const cr of mergeColumnRuns(plan)) {
      const cw = cr.x1 - cr.x0;
      const cd = cr.z1 - cr.z0;
      const ch = cr.y1 - cr.y0;
      if (cw <= 0.02 || cd <= 0.02 || ch <= 0.05) continue;
      box(this.root, cw, ch, cd, colMat, cr.x0 + cw / 2, cr.y0, cr.z0 + cd / 2);
      for (const li of cr.levels) {
        this.levelBlockers[li]?.push({ x0: cr.x0, x1: cr.x1, z0: cr.z0, z1: cr.z1 });
      }
    }

    const slabEdgeMat = this.pool.mat('#e7e3db', { roughness: 0.92 });
    const slabBottomMat = this.pool.mat('#f4f2ec', { roughness: 0.96 });
    const slab = (g: THREE.Group, r: Rect, y: number, h: number, m: THREE.Material | THREE.Material[]) => {
      const w = r.x1 - r.x0;
      const d = r.z1 - r.z0;
      if (w <= 0 || d <= 0 || h <= 0) return null;
      if (Array.isArray(m)) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
        mesh.position.set(r.x0 + w / 2, y + h / 2, r.z0 + d / 2);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        g.add(mesh);
        return mesh;
      }
      return box(g, w, h, d, m, r.x0 + w / 2, y, r.z0 + d / 2);
    };

    ls.forEach((lv, li) => {
      const lg = new THREE.Group();
      const y0 = levelFloorY(li, plan);
      const H = lv.ceil || 3;
      const slabTh = levelFloorThickness(li, plan);
      const blk = this.levelBlockers[li];
      lg.position.y = y0;
      this.root.add(lg);
      this.levelGroups.push(lg);

      const b = bounds(plan, lv);
      const holes = levelFloorVoidHoles(li, plan);

      // Floor slab sealed flush to lower walls (zero gap), with matte plaster underside & edges
      // so floor tiles (e.g. terracotta/wood) NEVER bleed onto the ceiling of the floor below.
      for (const sr of subtractRects([b], holes)) {
        const topMat = this.pool.floorMat(pal.floor, st.materials.floor, sr.x1 - sr.x0, sr.z1 - sr.z0);
        slab(lg, sr, -slabTh, slabTh, [slabEdgeMat, slabEdgeMat, topMat, slabBottomMat, slabEdgeMat, slabEdgeMat]);
      }
      // Subtle exterior floor-band trim along front facade (+Z) on upper floors
      if (li > 0 && b.x1 - b.x0 > 0.5) {
        box(lg, b.x1 - b.x0 + 0.08, slabTh + 0.04, 0.06, frame, (b.x0 + b.x1) / 2, -slabTh, b.z1 + 0.02);
      }

      for (const r of lv.rooms) {
        if (r.floor !== 'wood') {
          const rf = r.floor === 'out' ? { color: '#a8a49c', kind: 'tile' } : resolveTileFloor(pal, useOf(r));
          for (const sr of subtractRects([r], holes)) {
            slab(
              lg,
              sr,
              0.003,
              r.floor === 'out' ? 0.007 : 0.009,
              this.pool.floorMat(rf.color, rf.kind, sr.x1 - sr.x0, sr.z1 - sr.z0),
            );
          }
        }
      }

      // Guardrails around every void cutout (`stair`, `skylight`, `atrium`) on upper floors
      if (li > 0) {
        const voidsToGuard = [...(lv.voids || [])];
        if (!voidsToGuard.some((v) => v.kind === 'stair')) {
          for (const stItem of ls[li - 1].items.filter((i) => i.type === 'stair')) {
            const f = foot(stItem);
            voidsToGuard.push({ kind: 'stair', ...f });
          }
        }
        for (const v of voidsToGuard) {
          for (const er of voidGuardrailSegments(li, plan, v)) {
            const hor = er.x1 - er.x0 >= er.z1 - er.z0;
            const len = hor ? er.x1 - er.x0 : er.z1 - er.z0;
            if (len < 0.08) continue;
            const rg = new THREE.Group();
            rg.position.set((er.x0 + er.x1) / 2, 0, (er.z0 + er.z1) / 2);
            if (!hor) rg.rotation.y = -Math.PI / 2;
            lg.add(rg);
            // Low curb + slender balusters + top handrail
            box(rg, len, 0.08, 0.07, wall, 0, 0, 0);
            box(rg, len, 0.045, 0.075, frame, 0, 0.92, 0);
            const steps = Math.max(2, Math.round(len / 0.14));
            for (let i = 0; i <= steps; i++) {
              const bx = -len / 2 + (len * i) / steps;
              cyl(rg, 0.009, 0.009, 0.84, frame, bx, 0.08, 0, 6);
            }
            blk.push(er);
          }
        }
      }

      // Walls + baseboards
      for (const r of cut(lv.walls, lv.openings)) {
        const wMesh = slab(lg, r, 0, H, wall);
        if (wMesh) this.wallEntries.push({ obj: wMesh, rect: r, lvIdx: li });
        blk.push(r);
        const bbMesh = slab(lg, { x0: r.x0 - 0.008, z0: r.z0 - 0.008, x1: r.x1 + 0.008, z1: r.z1 + 0.008 }, 0.012, 0.07, this.pool.mat(pal.wood));
        if (bbMesh) this.wallEntries.push({ obj: bbMesh, rect: r, lvIdx: li });
      }

      // Openings (door, rolling, slide door, fold, window, rail)
      const doorClearance = computeLevelDoorClearance(lv);
      for (let oi = 0; oi < lv.openings.length; oi++) {
        const o = lv.openings[oi];
        const hor = o.x1 - o.x0 >= o.z1 - o.z0;
        const len = hor ? o.x1 - o.x0 : o.z1 - o.z0;
        const th = hor ? o.z1 - o.z0 : o.x1 - o.x0;
        const g = new THREE.Group();
        g.position.set((o.x0 + o.x1) / 2, 0, (o.z0 + o.z1) / 2);
        if (!hor) g.rotation.y = -Math.PI / 2;
        lg.add(g);
        this.wallEntries.push({ obj: g, rect: o, lvIdx: li });

        if (o.type === 'window') {
          const sill = Math.max(0.1, Math.min(H - 0.4, o.sill ?? 0.9));
          const top = Math.max(sill + 0.3, Math.min(o.head ?? 2.4, H - 0.1));
          box(g, len, sill, th, wall);
          if (H - top > 0.01) box(g, len, H - top, th, wall, 0, top);
          box(g, len, 0.04, th + 0.08, this.pool.mat(pal.counter, { roughness: 0.3 }), 0, sill);
          const pane = box(g, len, top - sill, 0.02, glass, 0, sill);
          pane.castShadow = false;
          pane.userData.pane = true;
          const n =
            typeof o.leaves === 'number' && Number.isInteger(o.leaves) && o.leaves >= 1
              ? o.leaves
              : Math.max(2, Math.round(len / 0.8));
          for (let i = 0; i <= n; i++) box(g, 0.04, top - sill, 0.06, frame, -len / 2 + (len * i) / n, sill);
          box(g, len, 0.05, 0.06, frame, 0, top - 0.05);
          box(g, len, 0.04, 0.06, frame, 0, sill + 0.01);
          blk.push(o);
        } else if (o.type === 'rail') {
          // Open-sky balustrade (low curb + balusters + glass strip + handrail)
          box(g, len, 0.12, th, wall);
          box(g, len, 0.05, 0.075, frame, 0, 1.05);
          const railGlass = box(g, Math.max(0.1, len - 0.08), 0.88, 0.016, glass, 0, 0.14);
          railGlass.castShadow = false;
          railGlass.userData.pane = true;
          const count = Math.max(2, Math.round(len / 0.65));
          for (let i = 0; i <= count; i++) {
            box(g, 0.04, 0.94, 0.045, frame, -len / 2 + (len * i) / count, 0.12);
          }
          blk.push(o);
        } else {
          const { entry } = buildDoorAssembly(
            g,
            this.pool,
            o,
            len,
            th,
            H,
            li,
            wall,
            wood,
            frame,
            glass,
            foldOpen,
            slideOpen,
            doorClearance.byIndex.get(oi),
          );
          this.doorEntries.push(entry);
        }
      }

      // Roofs (`concrete` + parapet, `louver` pergola, `glass`, `metal`)
      for (const rf of lv.roofs || []) {
        buildRoofAssembly(lg, this.pool, rf, y0, wall, frame, wood, glass);
      }

      // Extras (`drying_rack`, `chair`) — never place `car` inside the house so walkways stay open
      for (const ex of lv.extras || []) {
        if (ex.type === 'car') continue;
        buildExtraProp(lg, this.pool, ex, wood, frame, ui.carColor);
        blk.push(foot(ex));
      }

      // Wall-mounted equipment & technical shafts (`indoor_ac`, `shaft`, `other`)
      for (const eq of lv.equipment || []) {
        const { blocksWalk } = buildEquipmentAssembly(lg, this.pool, eq, lv, wall, frame);
        if (blocksWalk) {
          blk.push({ x0: eq.x0, z0: eq.z0, x1: eq.x1, z1: eq.z1 });
        }
      }

      // Furniture items
      const ctx = {
        pal: fullPal,
        pool: this.pool,
        density: ui.density,
        night,
        spaceSaving: Boolean(ui.spaceSaving),
        isCurrent: () => gen === this.rebuildGen && !this.disposed,
      };
      for (const it of lv.items) {
        if (it.type === 'stair' && this.compiledStairs.length > 0) continue;
        const g = new THREE.Group();
        g.position.set(it.x, 0, it.z);
        g.rotation.y = (it.rot * Math.PI) / 180;
        lg.add(g);
        buildFurniture(ctx, g, it, lv);
        if (SOLID.has(it.type)) {
          const s = ((it.rot % 180) + 180) % 180 !== 0;
          const ed = it.type === 'dining' ? Math.max(0.6, it.d - 0.62) : it.d;
          const w = s ? ed : it.w;
          const d = s ? it.w : ed;
          blk.push({ x0: it.x - w / 2, x1: it.x + w / 2, z0: it.z - d / 2, z1: it.z + d / 2 });
        }
      }

      // Automatic non-blocking indoor greenery & vertical green wall panels:
      // Disabled by default (`ui.autoDecor === false`) and never added on imported JSON plans.
      if (ui.autoDecor && !plan.isImported) {
        const potCol = st.furniture.chair === 'may' ? '#b98a4e' : hasFeature(st, 'chau_go_tram') ? '#694a34' : pal.acc;
        const doorRects = lv.openings.filter((o) => o.type === 'door' || o.type === 'slidedoor' || o.type === 'fold');
        const voidRects = lv.voids || [];
        const stairEndPts = this.compiledStairs.flatMap((cs) => {
          const pts: [number, number][] = [];
          if (cs.fromIdx === li && cs.path.length) pts.push(cs.path[0]);
          if (cs.toIdx === li && cs.path.length) pts.push(cs.path[cs.path.length - 1]);
          return pts;
        });
        const spotFree = (px: number, pz: number, pad = 0.24) => {
          if (lv.items.some((i) => i.type === 'plant' && Math.hypot(i.x - px, i.z - pz) < 0.75)) return false;
          // Keep ≥ 0.9 m clearance from every door / passage opening
          if (
            doorRects.some((o) => {
              const dx = px - Math.max(o.x0, Math.min(px, o.x1));
              const dz = pz - Math.max(o.z0, Math.min(pz, o.z1));
              return Math.hypot(dx, dz) < 0.9;
            })
          ) {
            return false;
          }
          // Stay outside voids & skylight cutouts
          if (voidRects.some((v) => px > v.x0 - 0.15 && px < v.x1 + 0.15 && pz > v.z0 - 0.15 && pz < v.z1 + 0.15)) {
            return false;
          }
          // Stay ≥ 0.9 m clear of stair landing entries
          if (stairEndPts.some(([sx, sz]) => Math.hypot(px - sx, pz - sz) < 0.9)) {
            return false;
          }
          return !blk.some((r) => px > r.x0 - pad && px < r.x1 + pad && pz > r.z0 - pad && pz < r.z1 + pad);
        };
        for (const r of lv.rooms) {
          if (r.autoFurnish === false) continue;
          const use = useOf(r);
          if (use !== 'balcony' && use !== 'living' && use !== 'entry') continue;
          const corners: [number, number][] = [
            [r.x0 + 0.3, r.z0 + 0.3],
            [r.x1 - 0.3, r.z0 + 0.3],
            [r.x0 + 0.3, r.z1 - 0.3],
            [r.x1 - 0.3, r.z1 - 0.3],
          ];
          if (use === 'balcony' || (use === 'living' && st.decor.plants !== 'it')) {
            const hitCorner = corners.find(([cx, cz]) => spotFree(cx, cz, 0.24));
            if (hitCorner) {
              const pg = new THREE.Group();
              pg.position.set(hitCorner[0], 0, hitCorner[1]);
              lg.add(pg);
              buildLushPlant(pg, this.pool, potCol, 0.14, use === 'balcony' ? 0.96 : 1.05, true);
              addContactShadow(pg, this.pool, 0.42, 0.42, 0.34);
            }
          }
          if (use === 'living' && st.decor.plants === 'nhieu' && r.x1 - r.x0 > 2.4 && r.z1 - r.z0 > 2.4) {
            const zMid = (r.z0 + r.z1) / 2;
            const wallItems = new Set(['art', 'tv', 'shelf', 'wardrobe', 'fridge', 'counter', 'mirror', 'sofa']);
            const spanClear = (wx: number) => {
              const hitOpening = lv.openings.some(
                (o) => Math.abs((o.x0 + o.x1) / 2 - wx) < 0.35 && o.z1 > zMid - 0.9 && o.z0 < zMid + 0.9,
              );
              if (hitOpening) return false;
              const hitItem = lv.items.some(
                (i) => wallItems.has(i.type) && Math.abs(i.x - wx) < 0.65 && Math.abs(i.z - zMid) < 1.15,
              );
              return !hitItem;
            };
            const mount = spanClear(r.x0)
              ? { x: r.x0 + 0.04, ry: Math.PI / 2 }
              : spanClear(r.x1)
                ? { x: r.x1 - 0.04, ry: -Math.PI / 2 }
                : null;
            if (mount) {
              const gp = new THREE.Group();
              gp.position.set(mount.x, 1.05, zMid);
              gp.rotation.y = mount.ry;
              lg.add(gp);
              buildWallGreenPanel(ctx, gp, 0.72, 1.05, 0.055);
            }
          }
          if (use === 'entry' && st.decor.plants === 'nhieu') {
            const hitCorner = corners.find(([cx, cz]) => spotFree(cx, cz, 0.24));
            if (hitCorner) {
              const pg = new THREE.Group();
              pg.position.set(hitCorner[0], 0, hitCorner[1]);
              lg.add(pg);
              buildLushPlant(pg, this.pool, potCol, 0.12, 0.78, false);
              addContactShadow(pg, this.pool, 0.34, 0.34, 0.32);
            }
          }
        }
      }

      // Ceiling slab ONLY where there is an upper slab or solid roof above (skylights & terraces stay open)
      const cg = new THREE.Group();
      lg.add(cg);
      this.ceilingGroups.push(cg);
      const cm = this.pool.mat('#f4f2ec', { emissive: '#fff7e8', emissiveIntensity: night ? 0.015 : 0, roughness: 0.96 });
      cm.userData.ceiling = true;
      const ceilRects = levelCeilingRects(li, plan);
      for (const cr of ceilRects) {
        // Sit strictly below the upper floor slab's underside (y = H) to eliminate coplanar z-fighting lines
        const m = slab(cg, cr, H - 0.016, 0.014, cm);
        if (m) m.castShadow = false;
      }
      const trackMat = this.pool.mat('#19191b', { metalness: 0.72, roughness: 0.24 });
      const coveStripMat = this.pool.mat('#ffe9c6', {
        emissive: '#ffd59a',
        emissiveIntensity: night ? 1.85 : 0.62,
        roughness: 0.25,
      });
      const spotTrimMat = this.pool.mat('#242428', { metalness: 0.65, roughness: 0.32 });
      const spotLensMat = this.pool.mat('#fff6e4', {
        emissive: '#ffd492',
        emissiveIntensity: night ? 2.15 : 0.75,
        roughness: 0.15,
      });
      const chandBrassMat = this.pool.mat('#caa052', { metalness: 0.86, roughness: 0.22 });
      const opalGlowMat = this.pool.mat('#fff7e8', {
        emissive: '#ffd99e',
        emissiveIntensity: night ? 1.95 : 0.68,
        roughness: 0.18,
      });
      for (const r of lv.rooms.slice(0, 8)) {
        const x = (r.x0 + r.x1) / 2;
        const z = (r.z0 + r.z1) / 2;
        const rwFull = r.x1 - r.x0;
        const rdFull = r.z1 - r.z0;
        const hasCeiling = ceilRects.some(
          (cr) => x >= cr.x0 && x <= cr.x1 && z >= cr.z0 && z <= cr.z1,
        );
        if (!hasCeiling) continue;
        const area = rwFull * rdFull;
        const rUse = useOf(r);
        const l = new THREE.PointLight(
          night ? '#ffc67d' : '#ffebd2',
          (night ? 2.55 : DAY_LIGHT.pointBase) * Math.min(1.65, 0.44 + area / 8.5),
          night ? 9.0 : 10.0,
          night ? 1.55 : 1.4,
        );
        l.position.set(x, H - 0.38, z);
        lg.add(l);

        // Warm 3000K recessed perimeter cove lighting + 4 corner spotlights on main rooms
        if (['living', 'kitchen', 'bed', 'entry'].includes(rUse) && area >= 5.5 && rwFull >= 2.0 && rdFull >= 2.0) {
          const inset = 0.24;
          const cw = Math.max(0.9, rwFull - inset * 2);
          const cd = Math.max(0.9, rdFull - inset * 2);
          const cy = H - 0.042;
          const coveH = 0.014;
          const coveT = 0.028;
          // Slim recessed architectural cove lip & hidden 3000K LED glow strip
          box(cg, cw, coveH, coveT, coveStripMat, x, cy, z - cd / 2).castShadow = false;
          box(cg, cw, coveH, coveT, coveStripMat, x, cy, z + cd / 2).castShadow = false;
          box(cg, coveT, coveH, cd, coveStripMat, x - cw / 2, cy, z).castShadow = false;
          box(cg, coveT, coveH, cd, coveStripMat, x + cw / 2, cy, z).castShadow = false;

          // Layered 4-corner recessed architectural spotlights
          const sx = Math.min(rwFull * 0.32, Math.max(0.55, cw * 0.36));
          const sz = Math.min(rdFull * 0.32, Math.max(0.55, cd * 0.36));
          for (const ox of [-sx, sx]) {
            for (const oz of [-sz, sz]) {
              cyl(cg, 0.052, 0.052, 0.012, spotTrimMat, x + ox, H - 0.032, z + oz, 14).castShadow = false;
              cyl(cg, 0.034, 0.034, 0.014, spotLensMat, x + ox, H - 0.035, z + oz, 12).castShadow = false;
            }
          }
        }
        if (hasFeature(st, 'ong_lo') && ['living', 'kitchen', 'bed', 'entry'].includes(rUse)) {
          // Industrial exposed matte-black ceiling conduit pipes + mounting brackets
          const pipeLenX = Math.max(0.8, (r.x1 - r.x0) * 0.88);
          const pipeLenZ = Math.max(0.8, (r.z1 - r.z0) * 0.84);
          const pNorth = z - pipeLenZ / 2 + 0.12;
          const pWest = x - pipeLenX / 2 + 0.12;
          const pX = cyl(cg, 0.024, 0.024, pipeLenX, trackMat, x, H - 0.11, pNorth, 10);
          pX.rotation.z = Math.PI / 2;
          pX.castShadow = false;
          const pZ = cyl(cg, 0.024, 0.024, pipeLenZ, trackMat, pWest, H - 0.11, z, 10);
          pZ.rotation.x = Math.PI / 2;
          pZ.castShadow = false;
          // Drop elbows / hanger straps
          for (const ox of [-pipeLenX * 0.32, 0, pipeLenX * 0.32]) {
            box(cg, 0.04, 0.11, 0.032, trackMat, x + ox, H - 0.11, pNorth).castShadow = false;
          }
          addMesh(cg, new THREE.SphereGeometry(0.032, 10, 8), trackMat, pWest, H - 0.098, pNorth, false);
        }
        if (hasFeature(st, 'quat_tran') && ['living', 'bed'].includes(rUse)) {
          // Indochine dark-wood 5-blade ceiling fan with brass hub
          const fanBrass = this.pool.mat('#b48d44', { metalness: 0.78, roughness: 0.28 });
          const fanBlade = this.pool.mat(pal.wood, { roughness: 0.56 });
          cyl(cg, 0.055, 0.055, 0.04, fanBrass, x, H - 0.04, z, 16).castShadow = false;
          cyl(cg, 0.015, 0.015, 0.26, fanBrass, x, H - 0.28, z, 10).castShadow = false;
          cyl(cg, 0.12, 0.1, 0.08, fanBrass, x, H - 0.33, z, 18).castShadow = false;
          const bladeGrp = new THREE.Group();
          bladeGrp.position.set(x, H - 0.29, z);
          cg.add(bladeGrp);
          const bladeR = Math.min(0.62, Math.min(r.x1 - r.x0, r.z1 - r.z0) * 0.22);
          for (let bIdx = 0; bIdx < 5; bIdx++) {
            const ang = (bIdx / 5) * Math.PI * 2;
            const holder = new THREE.Group();
            holder.rotation.y = ang;
            bladeGrp.add(holder);
            const bl = box(holder, bladeR, 0.012, 0.115, fanBlade, bladeR / 2 + 0.08, 0, 0);
            bl.rotation.x = 0.12;
            bl.castShadow = false;
          }
          addMesh(
            cg,
            new THREE.SphereGeometry(0.068, 14, 10),
            this.pool.mat('#fff6e0', { emissive: '#ffe2b0', emissiveIntensity: night ? 1.65 : 0.25 }),
            x,
            H - 0.34,
            z,
            false,
          );
        } else if (hasFeature(st, 'den_ray_den') && ['living', 'kitchen', 'bed'].includes(rUse)) {
          const rw = Math.max(0.8, (r.x1 - r.x0) * 0.68);
          const rd = Math.max(0.8, (r.z1 - r.z0) * 0.62);
          box(cg, rw, 0.024, 0.032, trackMat, x, H - 0.024, z - rd / 2).castShadow = false;
          box(cg, rw, 0.024, 0.032, trackMat, x, H - 0.024, z + rd / 2).castShadow = false;
          box(cg, 0.032, 0.024, rd, trackMat, x - rw / 2, H - 0.024, z).castShadow = false;
          for (const sx of [-rw * 0.3, 0, rw * 0.3]) {
            cyl(cg, 0.022, 0.022, 0.065, trackMat, x + sx, H - 0.088, z - rd / 2, 12).castShadow = false;
            cyl(
              cg,
              0.018,
              0.018,
              0.01,
              this.pool.mat('#fff5dd', { emissive: '#ffcf86', emissiveIntensity: night ? 2.0 : 0.35 }),
              x + sx,
              H - 0.095,
              z - rd / 2,
              12,
            ).castShadow = false;
          }
          if (hasFeature(st, 'led_hat')) {
            // Subtle warm accent wash under the north magnetic track rail
            const wash = new THREE.PointLight('#ffdca8', night ? 1.45 : 0.16, 4.6, 1.85);
            wash.position.set(x, H - 0.25, z - rd / 2 + 0.12);
            lg.add(wash);
          }
        } else if (rUse === 'living' && area >= 7.5 && H >= 2.65) {
          // Sculptural luxury brushed-brass ring chandelier with suspended opal-glass globes
          const dropY = H - 0.34;
          const ringR = Math.min(0.46, Math.min(rwFull, rdFull) * 0.14);
          cyl(cg, 0.075, 0.075, 0.022, chandBrassMat, x, H - 0.036, z, 18).castShadow = false;
          for (const ang of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
            const wx = x + Math.cos(ang) * ringR * 0.85;
            const wz = z + Math.sin(ang) * ringR * 0.85;
            cyl(cg, 0.004, 0.004, H - dropY - 0.03, chandBrassMat, wx, dropY, wz, 6).castShadow = false;
          }
          const ringMesh = addMesh(
            cg,
            new THREE.TorusGeometry(ringR, 0.014, 12, 36),
            chandBrassMat,
            x,
            dropY,
            z,
            false,
          );
          ringMesh.rotation.x = Math.PI / 2;
          const ledRing = addMesh(
            cg,
            new THREE.TorusGeometry(ringR * 0.96, 0.009, 10, 36),
            opalGlowMat,
            x,
            dropY - 0.012,
            z,
            false,
          );
          ledRing.rotation.x = Math.PI / 2;
          for (let gi = 0; gi < 6; gi++) {
            const a = (gi / 6) * Math.PI * 2;
            const gR = ringR * 1.04;
            addMesh(
              cg,
              new THREE.SphereGeometry(0.042, 12, 10),
              opalGlowMat,
              x + Math.cos(a) * gR,
              dropY + (gi % 2 === 0 ? 0.038 : -0.028),
              z + Math.sin(a) * gR,
              false,
            );
          }
        } else {
          // Slim architectural recessed rim + warm glowing opal diffuser
          cyl(cg, 0.12, 0.12, 0.016, spotTrimMat, x, H - 0.031, z, 20).castShadow = false;
          cyl(cg, 0.095, 0.095, 0.018, opalGlowMat, x, H - 0.034, z, 20).castShadow = false;
        }
      }
    });

    // Build compiled polyline staircases attached to their `fromIdx` levelGroup
    // so single-level orbit view hides upper staircases cleanly.
    for (const st of this.compiledStairs) {
      const host = this.levelGroups[st.fromIdx] || this.root;
      const sg = buildCompiledStairMesh(host, st, this.pool, wood, frame, wall);
      if (host !== this.root) {
        sg.position.y -= levelFloorY(st.fromIdx, plan);
      }
    }

    // Soft daylight SpotLights through up to 2 largest windows (keeps total shadow casters ≤ 3)
    if (!night) {
      const activeLv = ls[Math.min(this.config.walkLevel, ls.length - 1)] || ls[0];
      const activeY = levelFloorY(Math.min(this.config.walkLevel, ls.length - 1), plan);
      const ab = bounds(plan, activeLv);
      const amx = (ab.x0 + ab.x1) / 2;
      const amz = (ab.z0 + ab.z1) / 2;
      const wins = activeLv.openings
        .filter((o) => o.type === 'window' || o.type === 'rail')
        .sort((a, b2) => {
          const la = Math.max(a.x1 - a.x0, a.z1 - a.z0);
          const lb = Math.max(b2.x1 - b2.x0, b2.z1 - b2.z0);
          return lb - la;
        })
        .slice(0, 2);
      for (const o of wins) {
        const hor = o.x1 - o.x0 >= o.z1 - o.z0;
        const ox = (o.x0 + o.x1) / 2;
        const oz = (o.z0 + o.z1) / 2;
        const nx = hor ? 0 : Math.sign(amx - ox) || 1;
        const nz = hor ? Math.sign(amz - oz) || 1 : 0;
        const spot = new THREE.SpotLight('#ffe6c2', isHighGfx ? DAY_LIGHT.windowSpotHigh : DAY_LIGHT.windowSpotLite, 11.5, 1.08, 0.9, 1.32);
        spot.position.set(ox - nx * 0.65, activeY + 1.95, oz - nz * 0.65);
        spot.target.position.set(ox + nx * 3.1, activeY + 0.1, oz + nz * 3.1);
        spot.castShadow = isHighGfx && !this.isMobileGpu;
        if (spot.castShadow) {
          spot.shadow.mapSize.set(1024, 1024);
          spot.shadow.bias = -0.0006;
          spot.shadow.normalBias = 0.025;
          spot.shadow.radius = 4;
          spot.shadow.camera.near = 0.3;
          spot.shadow.camera.far = 12;
        }
        this.root.add(spot, spot.target);
      }
    }

    // Balanced Golden Hour / night key + cool sky hemisphere + opposite bounce fill rig
    // Daylight uses NeutralToneMapping + crisp specular env reflections so gold, marble & glass gleam.
    // Night mode stays rich on ACESFilmicToneMapping with warm 3000K layered interior fixtures.
    const cx = (bAll.x0 + bAll.x1) / 2;
    const cz = (bAll.z0 + bAll.z1) / 2;
    const halfSpan = Math.max(7.5, Math.max(bAll.x1 - bAll.x0, bAll.z1 - bAll.z0) * 0.72);
    this.root.add(
      new THREE.HemisphereLight(
        night ? '#7a86ab' : DAY_LIGHT.hemiSky,
        night ? '#261d17' : DAY_LIGHT.hemiGround,
        night ? 0.18 : DAY_LIGHT.hemiIntensity,
      ),
    );
    const sun = new THREE.DirectionalLight(night ? '#8ea0d0' : DAY_LIGHT.sunColor, night ? 0.15 : DAY_LIGHT.sunIntensity);
    sun.position.set(cx - 6.8, 9.8, cz + 7.6);
    sun.target.position.set(cx, 0, cz);
    sun.castShadow = !this.isSoftwareGl;
    const sunMapSz = this.isMobileGpu ? 1024 : 2048;
    sun.shadow.mapSize.set(sunMapSz, sunMapSz);
    Object.assign(sun.shadow.camera, { left: -halfSpan, right: halfSpan, top: halfSpan, bottom: -halfSpan, far: 48 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.022;
    sun.shadow.radius = 4;
    this.root.add(sun, sun.target);

    const fillBounce = new THREE.DirectionalLight(night ? '#5a6b90' : DAY_LIGHT.fillColor, night ? 0.08 : DAY_LIGHT.fillIntensity);
    fillBounce.position.set(cx + 6.5, 6.2, cz - 5.5);
    fillBounce.castShadow = false;
    this.root.add(fillBounce);

    const bgHex = night ? '#141926' : '#cfdbe6';
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.Fog(bgHex, 26, 70);
    this.scene.environmentIntensity = night ? 0.32 : DAY_LIGHT.envIntensity;
    this.renderer.toneMapping = night ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = night ? 0.98 : styleDayExposure(pal);
    if (this.gtaoPass) {
      this.gtaoPass.blendIntensity = night ? 0.52 : DAY_LIGHT.gtaoBlend;
    }
    if (this.activeBeautyShot && this.config.mode === 'walk') {
      this.applyHiddenBackWalls(this.activeBeautyShot);
    }
  }

  private currentEyeY(): number {
    const sample = updateStairNavigation(
      this.stairNav,
      this.compiledStairs,
      this.config.plan,
      this.config.walkLevel,
      this.eye.x,
      this.eye.z,
    );
    if (sample.walkLevel !== this.config.walkLevel) {
      this.config.walkLevel = sample.walkLevel;
      this.onWalkLevelChange(sample.walkLevel);
    }
    return sample.floorY + this.curEyeY;
  }

  free(x: number, z: number, lvIdx = this.config.walkLevel): boolean {
    if (isWalkableOnStair(this.stairNav, this.compiledStairs, lvIdx, x, z)) return true;
    const hitClosedDoor = this.doorEntries.some((d) => {
      if (d.lvIdx !== lvIdx || d.openAmt >= 0.45) return false;
      const r = d.rect;
      const dx = x - Math.max(r.x0, Math.min(x, r.x1));
      const dz = z - Math.max(r.z0, Math.min(z, r.z1));
      return dx * dx + dz * dz < 0.16 * 0.16;
    });
    if (hitClosedDoor) return false;
    return !(this.levelBlockers[lvIdx] || []).some((r) => {
      const dx = x - Math.max(r.x0, Math.min(x, r.x1));
      const dz = z - Math.max(r.z0, Math.min(z, r.z1));
      return dx * dx + dz * dz < 0.18 * 0.18;
    });
  }

  private updateAutoDoors(dt: number): void {
    const wl = this.config.walkLevel;
    const inPlayback = !!this.playback;
    for (const d of this.doorEntries) {
      // Keep swing doors open >95% at all times when baseOpen or during route playback
      // so the camera glides cleanly without doors opening/closing repeatedly.
      const dx = this.eye.x - d.worldX;
      const dz = this.eye.z - d.worldZ;
      const hor = d.rect.x1 - d.rect.x0 >= d.rect.z1 - d.rect.z0;
      const alongDist = Math.abs(hor ? dx : dz);
      const perpDist = Math.abs(hor ? dz : dx);
      const passingThrough =
        this.config.mode === 'walk' &&
        d.lvIdx === wl &&
        alongDist < Math.max(0.55, d.len * 0.62) &&
        perpDist < 1.85;
      const restAmt =
        d.kind === 'swing'
          ? SWING_REST_OPEN_AMT
          : d.baseOpen || inPlayback
            ? DOOR_OPEN_REST_AMT
            : 0;
      d.targetAmt = passingThrough || inPlayback
        ? Math.max(restAmt, d.kind === 'swing' ? SWING_REST_OPEN_AMT : DOOR_OPEN_REST_AMT)
        : restAmt;
      if (Math.abs(d.openAmt - d.targetAmt) < 0.002) continue;
      d.openAmt = THREE.MathUtils.damp(d.openAmt, d.targetAmt, inPlayback ? 14.0 : 8.5, dt);
      applyDoorPose(d);
    }
  }

  private moveWalk(dt: number): void {
    const kf = (this.keys.f ? 1 : 0) - (this.keys.b ? 1 : 0);
    const ks = (this.keys.r ? 1 : 0) - (this.keys.l ? 1 : 0);
    const turn = (this.keys.ql ? 1 : 0) - (this.keys.qr ? 1 : 0);
    const jx = this.walkVec.x;
    const jz = this.walkVec.z;
    const manualMove = kf !== 0 || ks !== 0 || Math.hypot(jx, jz) > 0.001;

    if (this.autoWalk && kf < 0) {
      this.setAutoWalk(false);
    }

    let moveF = kf + jz;
    let moveS = ks + jx;
    let autoStep = false;
    if (!manualMove && this.autoWalk) {
      moveF = 1;
      moveS = 0;
      autoStep = true;
    }

    const rawMag = Math.hypot(moveF, moveS);
    if (rawMag < 0.001 && !turn) return;

    if (this.activeBeautyShot) {
      this.exitBeautyShot(false);
    } else if (this.camAnim && this.camAnim.toY !== DEFAULT_EYE_Y) {
      this.exitBeautyShot(false);
    }
    if (turn) {
      this.eye.yaw += turn * 1.75 * dt;
    }
    if (rawMag >= 0.001) {
      const sprint = Boolean(
        this.keys.sprint || this.walkSprint || (autoStep && this.autoWalkSprint),
      );
      const speedMag = Math.min(1, rawMag);
      const baseSpeed = 1.65 * (sprint ? SPRINT_MULT : 1);
      const dist = baseSpeed * speedMag * dt;
      const df = moveF / rawMag;
      const ds = moveS / rawMag;
      const sn = Math.sin(this.eye.yaw);
      const cs = Math.cos(this.eye.yaw);
      const prevX = this.eye.x;
      const prevZ = this.eye.z;
      const nx = prevX + (-sn * df + cs * ds) * dist;
      const nz = prevZ + (-cs * df - sn * ds) * dist;
      const stuck = !this.free(prevX, prevZ);
      if (stuck || this.free(nx, prevZ)) this.eye.x = nx;
      if (stuck || this.free(this.eye.x, nz)) this.eye.z = nz;
      if (autoStep && !stuck && dist > 0.002) {
        const moved = Math.hypot(this.eye.x - prevX, this.eye.z - prevZ);
        if (moved < dist * 0.25) {
          this.setAutoWalk(false);
        }
      }
    }
  }

  private drawMini(): void {
    const mini = this.miniCanvas;
    if (!mini) return;
    const lvIdx = this.config.mode === 'walk' ? this.config.walkLevel : activeIdx(this.config.plan);
    const lv = levelsOf(this.config.plan)[lvIdx] || curLevel(this.config.plan);
    const b = bounds(this.config.plan, lv);
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    const pad = isDesktop ? 14 : 11;
    const innerMaxW = (isDesktop ? 224 : 140) - pad * 2;
    const innerMaxH = (isDesktop ? 280 : 175) - pad * 2;
    const s = Math.min(innerMaxW / Math.max(1, b.x1 - b.x0), innerMaxH / Math.max(1, b.z1 - b.z0));
    const W = (b.x1 - b.x0) * s + pad * 2;
    const H = (b.z1 - b.z0) * s + pad * 2;
    this.mm = { s, pad, b };
    if (mini.width !== Math.round(W * 2) || mini.height !== Math.round(H * 2)) {
      mini.width = Math.round(W * 2);
      mini.height = Math.round(H * 2);
      mini.style.width = `${W}px`;
      mini.style.height = `${H}px`;
    }
    const g = mini.getContext('2d');
    if (!g) return;
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.clearRect(0, 0, W, H);
    g.translate(pad - b.x0 * s, pad - b.z0 * s);

    for (const it of lv.items) {
      if (!SOLID.has(it.type) && it.type !== 'stair') continue;
      const r = foot(it);
      g.fillStyle = it.type === 'stair' ? '#d09f68' : '#b7b2a8';
      g.fillRect(r.x0 * s, r.z0 * s, (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
    }
    g.fillStyle = '#3c4045';
    for (const r of cut(lv.walls, lv.openings)) {
      g.fillRect(r.x0 * s, r.z0 * s, (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
    }

    // Equipment blocks on minimap
    for (const eq of lv.equipment || []) {
      const ew = Math.max(2, (eq.x1 - eq.x0) * s);
      const ed = Math.max(2, (eq.z1 - eq.z0) * s);
      if (eq.type === 'shaft') {
        g.fillStyle = '#495057';
        g.fillRect(eq.x0 * s, eq.z0 * s, ew, ed);
      } else if (eq.type === 'indoor_ac') {
        g.fillStyle = 'rgba(25,113,194,0.45)';
        g.fillRect(eq.x0 * s, eq.z0 * s, ew, ed);
      } else {
        g.fillStyle = '#868e96';
        g.fillRect(eq.x0 * s, eq.z0 * s, ew, ed);
      }
    }

    // Door swing arcs, hinge dots, slide arrows, and fold zigzags on minimap
    for (const o of lv.openings) {
      if (o.type === 'window' || o.type === 'rail' || o.kind === 'rolling') continue;
      const meta = resolveDoorMeta(o);
      const len = meta.hor ? o.x1 - o.x0 : o.z1 - o.z0;
      const cx = ((o.x0 + o.x1) / 2) * s;
      const cz = ((o.z0 + o.z1) / 2) * s;
      const px = len * s;

      g.save();
      g.translate(cx, cz);
      // Match world-to-canvas orientation: horizontal stays (x, z), vertical rotates +π/2 so local +x = +z, local +z = -x
      if (!meta.hor) g.rotate(Math.PI / 2);

      if (o.type === 'door') {
        const drawArc = (hSide: -1 | 1, r: number) => {
          const hx = hSide * (px / 2);
          const lDir = -hSide;
          const oDir = meta.localOpensSign;
          g.strokeStyle = 'rgba(217,72,15,0.75)';
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(hx, 0);
          g.lineTo(hx, oDir * r);
          g.stroke();
          g.beginPath();
          const aLeaf = oDir > 0 ? Math.PI / 2 : -Math.PI / 2;
          const aClosed = lDir > 0 ? 0 : Math.PI;
          const ccw = (lDir > 0 && oDir < 0) || (lDir < 0 && oDir > 0);
          g.arc(hx, 0, r, aClosed, aLeaf, ccw);
          g.stroke();
          g.fillStyle = '#c92a2a';
          g.beginPath();
          g.arc(hx, 0, 1.8, 0, Math.PI * 2);
          g.fill();
        };
        if (meta.leaves >= 2) {
          drawArc(-1, px / 2);
          drawArc(1, px / 2);
        } else {
          drawArc(meta.hingeSide, px);
        }
      } else if (o.type === 'slidedoor') {
        const dir = meta.slideDir;
        const off = meta.faceSign * 3.2;
        g.strokeStyle = '#c92a2a';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(-dir * px * 0.35, off);
        g.lineTo(dir * px * 0.35, off);
        g.lineTo(dir * px * 0.16, off - 2.2);
        g.moveTo(dir * px * 0.35, off);
        g.lineTo(dir * px * 0.16, off + 2.2);
        g.stroke();
      } else if (o.type === 'fold') {
        const n = Math.max(2, meta.leaves);
        const step = px / n;
        const xEdge = meta.hingeSide * (px / 2);
        const dirFrom = -meta.hingeSide;
        const amp = Math.min(5, step * 0.45) * meta.localOpensSign;
        g.strokeStyle = '#9c36b5';
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(xEdge, 0);
        for (let i = 1; i <= n; i++) {
          g.lineTo(xEdge + dirFrom * step * i, i % 2 === 1 ? amp : 0);
        }
        g.stroke();
      }
      g.restore();
    }

    const m = isDesktop ? 1.2 : 1;
    const drawArrow = (px: number, pz: number, rot: number) => {
      g.save();
      g.translate(px, pz);
      g.rotate(rot);
      g.fillStyle = '#d9480f';
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.4;
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(0, -7 * m);
      g.lineTo(4.8 * m, 4.5 * m);
      g.lineTo(-4.8 * m, 4.5 * m);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    };

    if (this.config.mode === 'walk') {
      drawArrow(this.eye.x * s, this.eye.z * s, -this.eye.yaw);
    } else {
      // Unrotated minimap: place red arrow on the exact perimeter side matching the
      // current orbit camera azimuth and point it inward toward the house center.
      const cx = (b.x0 + b.x1) / 2;
      const cz = (b.z0 + b.z1) / 2;
      const hx = Math.max(0.5, (b.x1 - b.x0) / 2);
      const hz = Math.max(0.5, (b.z1 - b.z0) / 2);
      const dx = Math.sin(this.orb.th);
      const dz = Math.cos(this.orb.th);
      const tx = Math.abs(dx) > 1e-4 ? hx / Math.abs(dx) : Infinity;
      const tz = Math.abs(dz) > 1e-4 ? hz / Math.abs(dz) : Infinity;
      const tEdge = Math.min(tx, tz);
      const edgeX = cx + dx * tEdge;
      const edgeZ = cz + dz * tEdge;
      const offsetPx = isDesktop ? 6 : 4.5;
      drawArrow(edgeX * s + dx * offsetPx, edgeZ * s + dz * offsetPx, -this.orb.th);
    }
  }

  setPhotoQuality(quality: PhotoQuality): void {
    const job = this.photoJob;
    if (!job) return;
    job.quality = quality;
    job.targetSamples = PHOTO_SAMPLES[quality];
    const n = this.tracer ? Math.floor(this.tracer.samples) : 0;
    if (n < job.targetSamples) {
      job.done = false;
      if (this.tracer) this.tracer.pausePathTracing = false;
    } else if (job.ready && this.tracer) {
      this.applyFinalDenoise(n);
      job.done = true;
      job.cb.onStatus('Đã hoàn tất & khử hạt.', 100, n, job.targetSamples, true);
    }
  }

  private applyFinalDenoise(samples: number): void {
    if (!this.tracer || !this.denoise) return;
    const prevPaused = this.tracer.pausePathTracing;
    this.tracer.pausePathTracing = true;
    // Stronger clean finish pass that preserves architectural edges
    this.denoise.sigma = samples < 150 ? 2.6 : samples < 400 ? 2.0 : 1.5;
    this.denoise.kSigma = 1.15;
    this.denoise.threshold = samples < 150 ? 0.052 : samples < 400 ? 0.036 : 0.024;
    this.tracer.renderSample();
    this.tracer.pausePathTracing = prevPaused;
  }

  async startPhoto(cb: PhotoCallbacks, quality: PhotoQuality = 'good'): Promise<void> {
    if (this.photoJob) return;
    if (!this.renderer.capabilities.isWebGL2 || this.isSoftwareGl) {
      cb.onError(
        this.isSoftwareGl
          ? 'Máy hiện tại không dùng GPU phần cứng (WebGL phần mềm), giữ nguyên chế độ xem thường để tránh treo trình duyệt.'
          : 'Trình duyệt không hỗ trợ WebGL2 cho chế độ Ảnh chân thực. Đang giữ nguyên chế độ xem thường.',
      );
      return;
    }
    const targetSamples = PHOTO_SAMPLES[quality];
    const job: PhotoJob = { ready: false, done: false, w: 0, h: 0, quality, targetSamples, cb };
    this.photoJob = job;
    cb.onStatus('Đang chuẩn bị bộ dựng ảnh…', 0, 0, targetSamples, false);

    try {
      this.lib ??= await import('three-gpu-pathtracer');
      await new Promise((r) => setTimeout(r, 60));
      if (this.photoJob !== job || this.disposed) return;

      const c = this.canvas.parentElement!;
      const w = c.clientWidth;
      const h = c.clientHeight;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();
      this.camera.position.set(this.eye.x, this.currentEyeY(), this.eye.z);
      this.camera.rotation.set(this.eye.pitch, this.eye.yaw, 0, 'YXZ');
      this.camera.updateMatrixWorld();

      this.renderer.clippingPlanes = [];
      this.ceilingGroups.forEach((cg) => (cg.visible = true));
      this.levelGroups.forEach((lg) => (lg.visible = true));

      const drop: THREE.Object3D[] = [];
      const ledStripWorldPos: THREE.Vector3[] = [];
      this.root.traverse((o) => {
        if (
          o instanceof THREE.HemisphereLight ||
          o instanceof THREE.PointLight ||
          o instanceof THREE.SpotLight ||
          o.userData.pane ||
          o.userData.contactShadow ||
          o.userData.ledWash
        ) {
          drop.push(o);
        }
        if (o instanceof THREE.Mesh) {
          if (o.userData.ledStrip) {
            const wp = new THREE.Vector3();
            o.getWorldPosition(wp);
            ledStripWorldPos.push(wp);
          }
          const mat = o.material as THREE.MeshStandardMaterial;
          if (mat?.userData?.ceiling) mat.emissiveIntensity = 0;
          if (o.userData.glassCab) o.material = this.pool.mat('#8ea4ad', { roughness: 0.15 });
        }
      });
      drop.forEach((o) => o.removeFromParent());

      const { night, plan } = this.config;
      const area = (
        color: string,
        power: number,
        lw: number,
        lh: number,
        x: number,
        y: number,
        z: number,
        tx: number,
        ty: number,
        tz: number,
      ) => {
        const l = new THREE.RectAreaLight(color, power, lw, lh);
        l.position.set(x, y, z);
        l.lookAt(tx, ty, tz);
        this.root.add(l);
      };

      // Real warm LED bounce strips under cabinets & fluted coves inside path tracer
      for (const lp of ledStripWorldPos.slice(0, 6)) {
        area('#ffcf86', night ? 7.5 : 4.2, 0.85, 0.08, lp.x, lp.y - 0.02, lp.z, lp.x, lp.y - 1.2, lp.z);
      }

      const ls = levelsOf(plan);
      ls.forEach((lv, li) => {
        const y0 = levelFloorY(li, plan);
        const H = lv.ceil || 3;
        const b = bounds(plan, lv);
        const mx = (b.x0 + b.x1) / 2;
        const mz = (b.z0 + b.z1) / 2;
        for (const rm of lv.rooms) {
          const x = (rm.x0 + rm.x1) / 2;
          const z = (rm.z0 + rm.z1) / 2;
          const a = (rm.x1 - rm.x0) * (rm.z1 - rm.z0);
          const side = Math.max(0.35, Math.min(1.05, Math.sqrt(Math.max(0.2, a)) * 0.28));
          area(
            night ? '#ffbf7d' : '#fff0da',
            ((night ? 11 : 4.4) * Math.min(1.65, 0.5 + a / 12)) / (side * side) * 0.55,
            side,
            side,
            x,
            y0 + H - 0.04,
            z,
            x,
            y0,
            z,
          );
        }
        for (const o of lv.openings) {
          if (o.type !== 'window' && o.type !== 'rail') continue;
          const hor = o.x1 - o.x0 >= o.z1 - o.z0;
          const x = (o.x0 + o.x1) / 2;
          const z = (o.z0 + o.z1) / 2;
          const len = hor ? o.x1 - o.x0 : o.z1 - o.z0;
          const nx = hor ? 0 : Math.sign(mx - x) || 1;
          const nz = hor ? Math.sign(mz - z) || 1 : 0;
          area(night ? '#5a6ca8' : '#e4f0ff', night ? 0.7 : 9.2, len, 1.55, x + nx * 0.16, y0 + 1.65, z + nz * 0.16, x + nx * 3, y0 + 1.0, z + nz * 3);
        }
      });

      const sky = new this.lib.GradientEquirectTexture(64);
      sky.topColor.set(night ? '#10152a' : '#b2cee9');
      sky.bottomColor.set(night ? '#1b1a22' : '#ece5d9');
      sky.update();
      this.scene.environment = sky;
      this.scene.environmentIntensity = 1;
      this.scene.background = sky;
      this.scene.fog = null;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = night ? 1.52 : 1.58;

      const pt = (this.tracer ??= new this.lib.WebGLPathTracer(this.renderer));
      pt.bounces = 6;
      pt.filterGlossyFactor = 0.4;
      pt.minSamples = 1;
      pt.renderDelay = 0;
      pt.fadeDuration = 0;
      pt.dynamicLowRes = false;
      pt.renderScale = Math.min(1, 1600 / (w * this.renderer.getPixelRatio()));
      pt.tiles.set(2, 2);
      pt.setScene(this.scene, this.camera);

      const dn = (this.denoise ??= new this.lib.DenoiseMaterial());
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      pt.renderToCanvasCallback = (target: any, rd: any, quad: any) => {
        const n = pt.samples;
        const old = quad.material;
        dn.map = target.texture;
        // Keep preview responsive while accumulating; final pass uses applyFinalDenoise
        if (!job.done) {
          dn.sigma = n < 50 ? 3.8 : n < 150 ? 2.8 : 2.1;
          dn.kSigma = 1;
          dn.threshold = n < 40 ? 0.11 : n < 120 ? 0.065 : 0.04;
        }
        quad.material = dn;
        const auto = rd.autoClear;
        rd.autoClear = false;
        quad.render(rd);
        rd.autoClear = auto;
        quad.material = old;
      };

      Object.assign(job, { ready: true, w, h, sky });
    } catch (e) {
      console.error(e);
      this.stopPhoto();
      cb.onError('Trình duyệt hoặc GPU hiện tại không chạy được chế độ ảnh chân thực. Đang giữ chế độ xem thường.');
    }
  }

  capturePhoto(format: PhotoFormat = 'jpeg'): PhotoCaptureResult | null {
    if (!this.photoJob?.ready || !this.tracer || this.tracer.samples < 1) return null;
    const n = Math.floor(this.tracer.samples);
    this.applyFinalDenoise(n);

    const srcW = this.canvas.width;
    const srcH = this.canvas.height;
    const maxW = 1920;
    const scale = srcW > maxW ? maxW / srcW : 1;
    const outW = Math.max(1, Math.round(srcW * scale));
    const outH = Math.max(1, Math.round(srcH * scale));

    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    let url: string;
    if (scale < 1) {
      const tmp = document.createElement('canvas');
      tmp.width = outW;
      tmp.height = outH;
      const g = tmp.getContext('2d');
      if (g) {
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        g.drawImage(this.canvas, 0, 0, outW, outH);
        url = tmp.toDataURL(mime, format === 'jpeg' ? 0.92 : undefined);
      } else {
        url = this.canvas.toDataURL(mime, format === 'jpeg' ? 0.92 : undefined);
      }
    } else {
      url = this.canvas.toDataURL(mime, format === 'jpeg' ? 0.92 : undefined);
    }

    return { url, format, width: outW, height: outH };
  }

  stopPhoto(skipRebuild = false): void {
    if (!this.photoJob) return;
    const sky = this.photoJob.sky;
    this.photoJob = null;
    sky?.dispose?.();
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = this.config.night ? 0.32 : DAY_LIGHT.envIntensity;
    this.renderer.toneMapping = this.config.night
      ? THREE.ACESFilmicToneMapping
      : THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = this.config.night ? 0.98 : styleDayExposure(this.config.pal);
    if (!skipRebuild && !this.disposed) this.rebuild();
  }

  /**
   * Computes a deterministic hero camera for a room ('living' or 'kitchen')
   * so all style thumbnails and side-by-side comparisons share the exact same angle.
   */
  private pickShowcaseCamera(
    area: 'living' | 'kitchen',
  ): { lvIdx: number; lv: LevelPlan; pos: THREE.Vector3; target: THREE.Vector3 } | null {
    const ls = levelsOf(this.config.plan);
    if (!ls.length) return null;

    let lvIdx = 0;
    let chosenRoom = ls[0].rooms[0];
    let anchorItem = undefined as (typeof ls[0]['items'])[number] | undefined;

    for (let i = 0; i < ls.length; i++) {
      const lv = ls[i];
      if (area === 'kitchen') {
        const kr = lv.rooms.find((r) => useOf(r) === 'kitchen');
        const cnt = lv.items.find((it) => it.type === 'counter');
        if (kr || cnt) {
          lvIdx = i;
          chosenRoom = kr || lv.rooms[0];
          anchorItem = cnt;
          break;
        }
      } else {
        const lr = lv.rooms.find((r) => useOf(r) === 'living');
        const sf = lv.items.find((it) => it.type === 'sofa');
        if (lr || sf) {
          lvIdx = i;
          chosenRoom = lr || lv.rooms[0];
          anchorItem = sf;
          break;
        }
      }
    }

    const lv = ls[lvIdx];
    const y0 = levelFloorY(lvIdx, this.config.plan);
    const H = lv.ceil || 3;
    const rm = chosenRoom || { x0: 0, z0: 0, x1: 4, z1: 4, name: 'Phòng', floor: 'wood' as const };
    const rcx = (rm.x0 + rm.x1) / 2;
    const rcz = (rm.z0 + rm.z1) / 2;

    if (anchorItem) {
      // Aim from across the room toward the anchor sofa/counter front face
      const rad = (anchorItem.rot * Math.PI) / 180;
      const fx = Math.sin(rad);
      const fz = Math.cos(rad);
      const rx = Math.cos(rad);
      const rz = -Math.sin(rad);
      const dist = area === 'kitchen' ? 2.55 : 2.95;
      const side = area === 'kitchen' ? 0.65 : 0.88;
      let cx = anchorItem.x + fx * dist + rx * side;
      let cz = anchorItem.z + fz * dist + rz * side;
      // Keep camera comfortably inside the level bounding box
      const b = bounds(this.config.plan, lv);
      cx = Math.max(b.x0 + 0.42, Math.min(b.x1 - 0.42, cx));
      cz = Math.max(b.z0 + 0.42, Math.min(b.z1 - 0.42, cz));
      return {
        lvIdx,
        lv,
        pos: new THREE.Vector3(cx, y0 + Math.min(1.52, H * 0.52), cz),
        target: new THREE.Vector3(
          anchorItem.x,
          y0 + (area === 'kitchen' ? 1.12 : 0.82),
          anchorItem.z,
        ),
      };
    }

    return {
      lvIdx,
      lv,
      pos: new THREE.Vector3(rm.x0 + 0.55, y0 + 1.48, rm.z1 - 0.55),
      target: new THREE.Vector3(rcx + (rm.x1 - rm.x0) * 0.12, y0 + 0.88, rcz - (rm.z1 - rm.z0) * 0.12),
    };
  }

  /**
   * Synchronously renders a same-angle snapshot for any style using the real 3D engine
   * materials, procedural furniture, lighting, and tone mapping — with zero screen flicker.
   */
  captureStyleSnapshot(
    pal: EffectivePalette,
    area: 'living' | 'kitchen' = 'living',
    width = 360,
    height = 225,
  ): string | null {
    if (this.disposed || this.photoJob || this.canvas.width < 16 || this.canvas.height < 16) return null;
    const shot = this.pickShowcaseCamera(area);
    if (!shot) return null;
    const { lvIdx, lv, pos, target } = shot;
    const { plan, night, foldOpen, slideOpen, ui } = this.config;
    const st = pal.st;

    const snapPool = new MaterialPool();
    snapPool.setMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());
    const snapRoot = new THREE.Group();
    const y0 = levelFloorY(lvIdx, plan);
    const H = lv.ceil || 3;
    const lg = new THREE.Group();
    lg.position.y = y0;
    snapRoot.add(lg);

    const prevRootVis = this.root.visible;
    const prevClip = this.renderer.clippingPlanes;
    const prevBg = this.scene.background;
    const prevFog = this.scene.fog;
    const prevExposure = this.renderer.toneMappingExposure;
    const prevTm = this.renderer.toneMapping;
    const prevEnvI = this.scene.environmentIntensity;

    try {
      const fabKind = st.materials.fabric === 'da' ? 'da_fabric' : st.materials.fabric;
      const fullPal = {
        ...pal,
        weave: snapPool.texture('#ffffff', fabKind === 'vai_tron' ? 'weave' : fabKind),
        grain: snapPool.texture('#ffffff', 'go_thang'),
        tiles: snapPool.texture('#ffffff', 'tile'),
        cntTex: snapPool.texture(
          '#ffffff',
          st.materials.counter === 'da_van'
            ? 'da_van'
            : st.materials.counter === 'go'
              ? 'go_thang'
              : st.materials.counter === 'be_tong'
                ? 'be_tong'
                : 'son_phang',
        ),
      };

      const wallKind = st.materials.wall;
      const wallUsesBakedColor = wallKind === 'gach_tran' || wallKind === 'giay_dan';
      const wallTex =
        wallKind === 'son_phang'
          ? null
          : snapPool.texture(wallUsesBakedColor ? pal.wall : '#ffffff', wallKind);
      const wallNorm =
        wallKind === 'son_phang'
          ? null
          : snapPool
              .normalTexture(wallKind, wallKind === 'op_go' ? 1.8 : wallKind === 'gach_tran' ? 2.1 : 1.0)
              .clone();
      const wallRough = wallKind === 'son_phang' ? null : snapPool.roughnessTexture(wallKind).clone();
      if (wallTex && wallNorm && wallRough) {
        const repX = wallKind === 'op_go' ? 1.5 : wallKind === 'gach_tran' ? 2.2 : wallKind === 'giay_dan' ? 1.8 : 1;
        const repY = wallKind === 'gach_tran' ? 2.2 : wallKind === 'giay_dan' ? 1.8 : 1;
        wallTex.repeat.set(repX, repY);
        wallNorm.repeat.set(repX, repY);
        wallNorm.needsUpdate = true;
        wallRough.repeat.set(repX, repY);
        wallRough.needsUpdate = true;
        snapPool.texPool.push(wallNorm, wallRough);
      }
      const wallMat = snapPool.mat(
        wallUsesBakedColor ? '#ffffff' : pal.wall,
        wallTex && wallNorm && wallRough
          ? {
              map: wallTex,
              normalMap: wallNorm,
              normalScale:
                wallKind === 'op_go'
                  ? new THREE.Vector2(0.85, 0.85)
                  : wallKind === 'gach_tran'
                    ? new THREE.Vector2(1.15, 1.15)
                    : new THREE.Vector2(0.35, 0.35),
              roughnessMap: wallRough,
              roughness: wallKind === 'op_go' ? 1.0 : wallKind === 'gach_tran' ? 0.96 : 1.05,
            }
          : { roughness: 0.92 },
      );
      const woodMat = snapPool.mat(pal.wood, {
        map: fullPal.grain,
        normalMap: snapPool.normalTexture('go_thang', 1.3),
        normalScale: new THREE.Vector2(0.5, 0.5),
        roughnessMap: snapPool.roughnessTexture('go_thang'),
        roughness: 0.88,
      });
      const frameMat = snapPool.mat(pal.metal, { metalness: 0.72, roughness: 0.24 });
      const glassMat = snapPool.mat('#c7e1ec', {
        transparent: true,
        opacity: 0.26,
        roughness: 0.04,
        metalness: 0.18,
        depthWrite: false,
      });

      const b = bounds(plan, lv);
      const slab = (parent: THREE.Object3D, r: Rect, y: number, h: number, m: THREE.Material) => {
        const w = r.x1 - r.x0;
        const d = r.z1 - r.z0;
        if (w <= 0 || d <= 0 || h <= 0) return null;
        return box(parent, w, h, d, m, r.x0 + w / 2, y, r.z0 + d / 2);
      };
      const slabTh = levelFloorThickness(lvIdx, plan);
      const snapSlabEdge = snapPool.mat('#e7e3db', { roughness: 0.92 });
      const snapSlabBot = snapPool.mat('#f4f2ec', { roughness: 0.96 });
      const snapTopMat = snapPool.floorMat(pal.floor, st.materials.floor, b.x1 - b.x0, b.z1 - b.z0);
      const snapFloorMesh = new THREE.Mesh(
        new THREE.BoxGeometry(b.x1 - b.x0, slabTh, b.z1 - b.z0),
        [snapSlabEdge, snapSlabEdge, snapTopMat, snapSlabBot, snapSlabEdge, snapSlabEdge],
      );
      snapFloorMesh.position.set((b.x0 + b.x1) / 2, -slabTh / 2, (b.z0 + b.z1) / 2);
      snapFloorMesh.receiveShadow = true;
      lg.add(snapFloorMesh);
      for (const r of lv.rooms) {
        if (r.floor !== 'wood') {
          const rf = r.floor === 'out' ? { color: '#a8a49c', kind: 'tile' } : resolveTileFloor(pal, useOf(r));
          slab(
            lg,
            r,
            0.003,
            r.floor === 'out' ? 0.007 : 0.009,
            snapPool.floorMat(rf.color, rf.kind, r.x1 - r.x0, r.z1 - r.z0),
          );
        }
      }
      for (const r of cut(lv.walls, lv.openings)) {
        slab(lg, r, 0, H, wallMat);
        slab(lg, { x0: r.x0 - 0.008, z0: r.z0 - 0.008, x1: r.x1 + 0.008, z1: r.z1 + 0.008 }, 0.012, 0.07, snapPool.mat(pal.wood));
      }
      const snapDoorClearance = computeLevelDoorClearance(lv);
      for (let oi = 0; oi < lv.openings.length; oi++) {
        const o = lv.openings[oi];
        const hor = o.x1 - o.x0 >= o.z1 - o.z0;
        const len = hor ? o.x1 - o.x0 : o.z1 - o.z0;
        const th = hor ? o.z1 - o.z0 : o.x1 - o.x0;
        const og = new THREE.Group();
        og.position.set((o.x0 + o.x1) / 2, 0, (o.z0 + o.z1) / 2);
        if (!hor) og.rotation.y = -Math.PI / 2;
        lg.add(og);
        if (o.type === 'window') {
          const sill = Math.max(0.1, Math.min(H - 0.4, o.sill ?? 0.9));
          const top = Math.max(sill + 0.3, Math.min(o.head ?? 2.4, H - 0.1));
          box(og, len, sill, th, wallMat);
          if (H - top > 0.01) box(og, len, H - top, th, wallMat, 0, top);
          box(og, len, top - sill, 0.02, glassMat, 0, sill).castShadow = false;
          box(og, len, 0.05, 0.06, frameMat, 0, top - 0.05);
          box(og, len, 0.04, 0.06, frameMat, 0, sill + 0.01);
        } else if (o.type === 'rail') {
          box(og, len, 0.12, th, wallMat);
          box(og, len, 0.05, 0.075, frameMat, 0, 1.05);
        } else {
          buildDoorAssembly(
            og,
            snapPool,
            o,
            len,
            th,
            H,
            lvIdx,
            wallMat,
            woodMat,
            frameMat,
            glassMat,
            foldOpen,
            slideOpen,
            snapDoorClearance.byIndex.get(oi),
          );
        }
      }

      // Synchronous furniture build (no async GLB swaps for snapshot)
      const ctx = {
        pal: fullPal,
        pool: snapPool,
        density: ui.density,
        night,
        spaceSaving: Boolean(ui.spaceSaving),
        isCurrent: () => false,
      };
      for (const it of lv.items) {
        if (it.type === 'stair') continue;
        const fg = new THREE.Group();
        fg.position.set(it.x, 0, it.z);
        fg.rotation.y = (it.rot * Math.PI) / 180;
        lg.add(fg);
        buildFurniture(ctx, fg, it, lv);
      }

      // Ceiling + style ceiling signatures (ong_lo, quat_tran, den_ray_den)
      const cm = snapPool.mat('#f4f2ec', { emissive: '#fff7e8', emissiveIntensity: night ? 0.015 : 0, roughness: 0.96 });
      const trackMat = snapPool.mat('#19191b', { metalness: 0.72, roughness: 0.24 });
      const coveStripMat = snapPool.mat('#ffe9c6', {
        emissive: '#ffd59a',
        emissiveIntensity: night ? 1.85 : 0.62,
        roughness: 0.25,
      });
      const spotTrimMat = snapPool.mat('#242428', { metalness: 0.65, roughness: 0.32 });
      const spotLensMat = snapPool.mat('#fff6e4', {
        emissive: '#ffd492',
        emissiveIntensity: night ? 2.15 : 0.75,
        roughness: 0.15,
      });
      const chandBrassMat = snapPool.mat('#caa052', { metalness: 0.86, roughness: 0.22 });
      const opalGlowMat = snapPool.mat('#fff7e8', {
        emissive: '#ffd99e',
        emissiveIntensity: night ? 1.95 : 0.68,
        roughness: 0.18,
      });
      slab(lg, b, H, 0.08, cm);
      for (const r of lv.rooms.slice(0, 8)) {
        const rx = (r.x0 + r.x1) / 2;
        const rz = (r.z0 + r.z1) / 2;
        const rwFull = r.x1 - r.x0;
        const rdFull = r.z1 - r.z0;
        const rArea = rwFull * rdFull;
        const rUse = useOf(r);
        const pl = new THREE.PointLight(
          night ? '#ffc67d' : '#ffebd2',
          (night ? 2.55 : DAY_LIGHT.pointBase) * Math.min(1.65, 0.44 + rArea / 8.5),
          night ? 9.0 : 10.0,
          night ? 1.55 : 1.4,
        );
        pl.position.set(rx, H - 0.38, rz);
        lg.add(pl);
        if (['living', 'kitchen', 'bed', 'entry'].includes(rUse) && rArea >= 5.5 && rwFull >= 2.0 && rdFull >= 2.0) {
          const inset = 0.24;
          const cw = Math.max(0.9, rwFull - inset * 2);
          const cd = Math.max(0.9, rdFull - inset * 2);
          const cy = H - 0.042;
          box(lg, cw, 0.014, 0.028, coveStripMat, rx, cy, rz - cd / 2);
          box(lg, cw, 0.014, 0.028, coveStripMat, rx, cy, rz + cd / 2);
          box(lg, 0.028, 0.014, cd, coveStripMat, rx - cw / 2, cy, rz);
          box(lg, 0.028, 0.014, cd, coveStripMat, rx + cw / 2, cy, rz);
          const sx = Math.min(rwFull * 0.32, Math.max(0.55, cw * 0.36));
          const sz = Math.min(rdFull * 0.32, Math.max(0.55, cd * 0.36));
          for (const ox of [-sx, sx]) {
            for (const oz of [-sz, sz]) {
              cyl(lg, 0.052, 0.052, 0.012, spotTrimMat, rx + ox, H - 0.032, rz + oz, 12);
              cyl(lg, 0.034, 0.034, 0.014, spotLensMat, rx + ox, H - 0.035, rz + oz, 10);
            }
          }
        }
        if (hasFeature(st, 'ong_lo') && ['living', 'kitchen', 'bed', 'entry'].includes(rUse)) {
          const pipeLenX = Math.max(0.8, (r.x1 - r.x0) * 0.88);
          const pipeLenZ = Math.max(0.8, (r.z1 - r.z0) * 0.84);
          const pNorth = rz - pipeLenZ / 2 + 0.12;
          const pWest = rx - pipeLenX / 2 + 0.12;
          cyl(lg, 0.024, 0.024, pipeLenX, trackMat, rx, H - 0.11, pNorth, 8).rotation.z = Math.PI / 2;
          cyl(lg, 0.024, 0.024, pipeLenZ, trackMat, pWest, H - 0.11, rz, 8).rotation.x = Math.PI / 2;
        }
        if (hasFeature(st, 'quat_tran') && ['living', 'bed'].includes(rUse)) {
          const fanBrass = snapPool.mat('#b48d44', { metalness: 0.78, roughness: 0.28 });
          const fanBlade = snapPool.mat(pal.wood, { roughness: 0.56 });
          cyl(lg, 0.015, 0.015, 0.26, fanBrass, rx, H - 0.28, rz, 8);
          cyl(lg, 0.12, 0.1, 0.08, fanBrass, rx, H - 0.33, rz, 14);
          const bladeR = Math.min(0.62, Math.min(r.x1 - r.x0, r.z1 - r.z0) * 0.22);
          for (let bIdx = 0; bIdx < 5; bIdx++) {
            const h = new THREE.Group();
            h.position.set(rx, H - 0.29, rz);
            h.rotation.y = (bIdx / 5) * Math.PI * 2;
            lg.add(h);
            box(h, bladeR, 0.012, 0.115, fanBlade, bladeR / 2 + 0.08, 0, 0).rotation.x = 0.12;
          }
        } else if (hasFeature(st, 'den_ray_den') && ['living', 'kitchen', 'bed'].includes(rUse)) {
          const rw = Math.max(0.8, (r.x1 - r.x0) * 0.68);
          const rd = Math.max(0.8, (r.z1 - r.z0) * 0.62);
          box(lg, rw, 0.024, 0.032, trackMat, rx, H - 0.024, rz - rd / 2);
          box(lg, rw, 0.024, 0.032, trackMat, rx, H - 0.024, rz + rd / 2);
          for (const sx of [-rw * 0.3, 0, rw * 0.3]) {
            cyl(lg, 0.022, 0.022, 0.065, trackMat, rx + sx, H - 0.088, rz - rd / 2, 10);
          }
        } else if (rUse === 'living' && rArea >= 7.5 && H >= 2.65) {
          const dropY = H - 0.34;
          const ringR = Math.min(0.46, Math.min(rwFull, rdFull) * 0.14);
          cyl(lg, 0.075, 0.075, 0.022, chandBrassMat, rx, H - 0.036, rz, 14);
          const ringMesh = addMesh(lg, new THREE.TorusGeometry(ringR, 0.014, 10, 28), chandBrassMat, rx, dropY, rz, false);
          ringMesh.rotation.x = Math.PI / 2;
          const ledRing = addMesh(lg, new THREE.TorusGeometry(ringR * 0.96, 0.009, 8, 28), opalGlowMat, rx, dropY - 0.012, rz, false);
          ledRing.rotation.x = Math.PI / 2;
        }
      }

      // Match exact shared daylight rig
      const hemi = new THREE.HemisphereLight(
        night ? '#3d4c72' : DAY_LIGHT.hemiSky,
        night ? '#2e2620' : DAY_LIGHT.hemiGround,
        night ? 0.52 : DAY_LIGHT.hemiIntensity,
      );
      snapRoot.add(hemi);
      const sun = new THREE.DirectionalLight(night ? '#7f9ad6' : DAY_LIGHT.sunColor, night ? 0.55 : DAY_LIGHT.sunIntensity);
      sun.position.set(b.x1 + 8, y0 + 14, b.z1 + 6);
      snapRoot.add(sun);
      const fill = new THREE.DirectionalLight(night ? '#3b4a6e' : DAY_LIGHT.fillColor, night ? 0.12 : DAY_LIGHT.fillIntensity);
      fill.position.set(b.x0 - 6, y0 + 6, b.z0 - 5);
      snapRoot.add(fill);

      this.root.visible = false;
      this.scene.add(snapRoot);
      this.scene.background = new THREE.Color(night ? '#121626' : '#d8e3ee');
      this.scene.fog = null;
      this.renderer.clippingPlanes = [];
      this.renderer.toneMapping = night ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
      this.renderer.toneMappingExposure = night ? 0.98 : styleDayExposure(pal);
      this.scene.environmentIntensity = night ? 0.32 : DAY_LIGHT.envIntensity;

      const snapCam = new THREE.PerspectiveCamera(64, width / Math.max(1, height), 0.1, 80);
      snapCam.position.copy(pos);
      snapCam.lookAt(target);
      snapCam.updateMatrixWorld();

      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, snapCam);

      const out = document.createElement('canvas');
      out.width = width;
      out.height = height;
      const g2 = out.getContext('2d');
      if (!g2) return null;
      // Center-crop from main canvas preserving target aspect ratio
      const sw = this.canvas.width;
      const sh = this.canvas.height;
      const srcAspect = sw / Math.max(1, sh);
      const dstAspect = width / Math.max(1, height);
      let sx = 0;
      let sy = 0;
      let cw = sw;
      let ch = sh;
      if (srcAspect > dstAspect) {
        cw = sh * dstAspect;
        sx = (sw - cw) / 2;
      } else {
        ch = sw / dstAspect;
        sy = (sh - ch) / 2;
      }
      g2.drawImage(this.canvas, sx, sy, cw, ch, 0, 0, width, height);
      return out.toDataURL('image/jpeg', 0.84);
    } catch {
      return null;
    } finally {
      this.scene.remove(snapRoot);
      snapRoot.traverse((o) => {
        if (o instanceof THREE.Mesh && !o.userData.sharedGeo) o.geometry?.dispose();
      });
      snapPool.dispose();
      this.root.visible = prevRootVis;
      this.scene.background = prevBg;
      this.scene.fog = prevFog;
      this.renderer.clippingPlanes = prevClip;
      this.renderer.toneMapping = prevTm;
      this.renderer.toneMappingExposure = prevExposure;
      this.scene.environmentIntensity = prevEnvI;
      // Immediately repaint active scene in the same synchronous turn (zero flicker)
      if (this.config.graphics === 'high' && !this.isSoftwareGl && this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl && this.config.mode !== 'edit') {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush?.();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter?.(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 8);
        } else {
          if (sync) gl.deleteSync?.(sync);
          this.frameId = window.setTimeout(() => this.tick(), 65);
        }
      };
      this.frameId = window.setTimeout(poll, 8);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.config.mode === 'edit' || this.config.mode === 'route') {
      this.frameId = requestAnimationFrame(() => this.tick());
      return;
    }

    if (this.photoJob) {
      if (this.photoJob.ready && this.tracer) {
        const c = this.canvas.parentElement!;
        if (c.clientWidth !== this.photoJob.w || c.clientHeight !== this.photoJob.h) {
          const cb = this.photoJob.cb;
          this.stopPhoto();
          cb.onError('Kích thước cửa sổ thay đổi, đã quay lại chế độ xem thường.');
        } else if (!this.photoJob.done && this.tracer.samples < this.photoJob.targetSamples) {
          this.tracer.renderSample();
          const n = Math.floor(this.tracer.samples);
          const target = this.photoJob.targetSamples;
          const pct = Math.min(100, Math.round((n / target) * 100));
          if (n >= target) {
            this.photoJob.done = true;
            this.applyFinalDenoise(n);
            this.photoJob.cb.onStatus('Hoàn tất & đã khử hạt', 100, n, target, true);
          } else {
            this.photoJob.cb.onStatus(
              n < 1 ? 'Đang khởi động bộ dựng ảnh…' : `Đang dựng ảnh: ${pct}%`,
              pct,
              n,
              target,
              false,
            );
          }
        }
      }
      this.frameId = requestAnimationFrame(() => this.tick());
      return;
    }

    const parent = this.canvas.parentElement;
    if (parent) {
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      const pr = this.renderer.getPixelRatio();
      if (w > 0 && h > 0 && (this.canvas.width !== Math.floor(w * pr) || this.canvas.height !== Math.floor(h * pr))) {
        this.renderer.setSize(w, h, false);
        this.composer?.setPixelRatio(pr);
        this.composer?.setSize(w, h);
        this.gtaoPass?.setSize(Math.floor(w * pr), Math.floor(h * pr));
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
      }
    }

    if (this.config.mode === 'walk') {
      if (this.camAnim) {
        const a = this.camAnim;
        const rawT = Math.min(1, (now - a.start) / a.dur);
        const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
        this.eye.x = a.fromX + (a.toX - a.fromX) * t;
        this.eye.z = a.fromZ + (a.toZ - a.fromZ) * t;
        this.curEyeY = a.fromY + (a.toY - a.fromY) * t;
        this.eye.yaw = a.fromYaw + (a.toYaw - a.fromYaw) * t;
        this.eye.pitch = a.fromPitch + (a.toPitch - a.fromPitch) * t;
        const nextFov = a.fromFov + (a.toFov - a.fromFov) * t;
        if (Math.abs(nextFov - this.camera.fov) > 0.01) {
          this.camera.fov = nextFov;
          this.camera.updateProjectionMatrix();
        }
        if (rawT >= 1) this.camAnim = null;
      }
      if (this.playback) {
        const pb = this.playback;
        const previewSp = samplePlaybackAt(pb.data, pb.dist);
        const turnDelta = Math.atan2(
          Math.sin(previewSp.yaw - pb.smoothYaw),
          Math.cos(previewSp.yaw - pb.smoothYaw),
        );
        if (!pb.paused) {
          pb.elapsed += dt;
          // Smooth 1.2s ease-in at tour start + gentle slow-down during sharper indoor turns
          const u = Math.min(1, pb.elapsed / 1.2);
          const ramp = u * u * (3 - 2 * u);
          const turnEase = previewSp.exterior
            ? 1 - 0.15 * Math.min(1, Math.abs(turnDelta) / 0.85)
            : 1 - 0.5 * Math.min(1, Math.abs(turnDelta) / 0.65);
          const moveSpeed = 0.54 * pb.speed * ramp * turnEase * previewSp.speedScale;
          pb.dist = Math.min(pb.data.totalLen, pb.dist + moveSpeed * dt);
          if (pb.dist >= pb.data.totalLen - 0.01) pb.paused = true;
        }
        const sp = samplePlaybackAt(pb.data, pb.dist);
        this.eye.x = sp.x;
        this.eye.z = sp.z;

        // Exterior aerial orbit uses responsive center-tracking gimbal; interior keeps calm steady rate
        const dYaw = Math.atan2(Math.sin(sp.yaw - pb.smoothYaw), Math.cos(sp.yaw - pb.smoothYaw));
        const maxYawRate = (sp.exterior ? 1.05 : 0.42) * pb.speed;
        const yawGain = sp.exterior ? 2.6 : 3.2;
        const yawStep = Math.min(Math.abs(dYaw) * yawGain, maxYawRate) * dt;
        pb.smoothYaw += Math.sign(dYaw) * Math.min(Math.abs(dYaw), yawStep);

        // Gentle pitch slew
        const dPitch = sp.slopePitch - pb.smoothPitch;
        const maxPitchRate = (sp.exterior ? 0.42 : 0.16) * pb.speed;
        const pitchStep = Math.min(Math.abs(dPitch) * (sp.exterior ? 2.4 : 1.4), maxPitchRate) * dt;
        pb.smoothPitch += Math.sign(dPitch) * Math.min(Math.abs(dPitch), pitchStep);

        // Smooth lens transition between crisp exterior FOV (~68°) and ultra-wide interior (~99°)
        const dFov = sp.fov - pb.smoothFov;
        const maxFovRate = (sp.exterior ? 22 : 1.4) * pb.speed;
        const fovStep = Math.min(Math.abs(dFov) * (sp.exterior ? 2.4 : 1.0), maxFovRate) * dt;
        pb.smoothFov += Math.sign(dFov) * Math.min(Math.abs(dFov), fovStep);
        if (Math.abs(this.camera.fov - pb.smoothFov) > 0.01) {
          this.camera.fov = pb.smoothFov;
          this.camera.updateProjectionMatrix();
        }

        this.eye.yaw = pb.smoothYaw + pb.lookYawOffset;
        this.eye.pitch = Math.max(-1.15, Math.min(1.15, pb.smoothPitch + pb.lookPitchOffset));
        if (sp.lvIdx !== this.config.walkLevel) {
          this.config.walkLevel = sp.lvIdx;
          this.onWalkLevelChange(sp.lvIdx);
        }
        this.updateAutoDoors(dt);
        this.camera.position.set(this.eye.x, sp.eyeY, this.eye.z);
        this.camera.rotation.set(this.eye.pitch, this.eye.yaw, 0, 'YXZ');
        this.emitPlayback(pb.paused);
      } else {
        this.moveWalk(dt);
        this.updateAutoDoors(dt);
        this.camera.position.set(this.eye.x, this.currentEyeY(), this.eye.z);
        this.camera.rotation.set(this.eye.pitch, this.eye.yaw, 0, 'YXZ');
      }
      this.renderer.clippingPlanes = [];
      this.ceilingGroups.forEach((cg) => (cg.visible = true));
      this.levelGroups.forEach((lg) => (lg.visible = true));
      this.drawMini();
    } else {
      if (this.orbAnimating) {
        const lambda = 7.5;
        this.orb.th = THREE.MathUtils.damp(this.orb.th, this.orbTarget.th, lambda, dt);
        this.orb.ph = THREE.MathUtils.damp(this.orb.ph, this.orbTarget.ph, lambda, dt);
        this.orb.r = THREE.MathUtils.damp(this.orb.r, this.orbTarget.r, lambda, dt);
        this.orb.px = THREE.MathUtils.damp(this.orb.px, this.orbTarget.px, lambda, dt);
        this.orb.py = THREE.MathUtils.damp(this.orb.py, this.orbTarget.py, lambda, dt);
        this.orb.pz = THREE.MathUtils.damp(this.orb.pz, this.orbTarget.pz, lambda, dt);
        if (
          Math.abs(this.orb.th - this.orbTarget.th) < 0.002 &&
          Math.abs(this.orb.ph - this.orbTarget.ph) < 0.002 &&
          Math.abs(this.orb.r - this.orbTarget.r) < 0.01 &&
          Math.abs(this.orb.px - this.orbTarget.px) < 0.01 &&
          Math.abs(this.orb.py - this.orbTarget.py) < 0.01 &&
          Math.abs(this.orb.pz - this.orbTarget.pz) < 0.01
        ) {
          this.orbAnimating = false;
        }
      }
      const ls = levelsOf(this.config.plan);
      const b = bounds(this.config.plan);
      const cx = (b.x0 + b.x1) / 2 + this.orb.px;
      const cz = (b.z0 + b.z1) / 2 + this.orb.pz;
      const act = activeIdx(this.config.plan);
      const baseY =
        (this.config.orbitView === 'all' ? levelFloorY(ls.length - 1, this.config.plan) / 2 : levelFloorY(act, this.config.plan)) +
        this.orb.py;
      const r = this.orb.r * Math.max(1, 1 / Math.max(0.5, this.camera.aspect));
      this.camera.position.set(
        cx + r * Math.sin(this.orb.ph) * Math.sin(this.orb.th),
        baseY + r * Math.cos(this.orb.ph),
        cz + r * Math.sin(this.orb.ph) * Math.cos(this.orb.th),
      );
      this.camera.lookAt(cx, baseY + 0.5, cz);
      if (this.config.orbitView === 'all' || ls.length === 1) {
        this.levelGroups.forEach((lg) => (lg.visible = true));
        this.ceilingGroups.forEach((cg) => (cg.visible = false));
        this.renderer.clippingPlanes = ls.length === 1 ? [new THREE.Plane(new THREE.Vector3(0, -1, 0), 1.85)] : [];
      } else {
        this.levelGroups.forEach((lg, i) => (lg.visible = i <= act));
        this.ceilingGroups.forEach((cg, i) => (cg.visible = i < act));
        this.renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), levelFloorY(act, this.config.plan) + 1.85)];
      }
      this.drawMini();
    }

    if (this.config.graphics === 'high' && !this.isSoftwareGl && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.scheduleNextFrame();
  }

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private isPointerLocked(): boolean {
    return typeof document !== 'undefined' && document.pointerLockElement === this.canvas;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button === 0) {
      this.downMousePos = { x: e.clientX, y: e.clientY };
    }
    if (!this.isPointerLocked()) {
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore if pointer capture is unavailable
      }
      this.pts.set(e.pointerId, [e.clientX, e.clientY]);
    }
    if (e.button === 1 || e.button === 2 || (e.button === 0 && e.shiftKey)) {
      this.panPointerId = e.pointerId;
    }
    if (this.pts.size === 2) {
      const [a, b] = [...this.pts.values()];
      this.prevTwoFingerMid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      this.prevTwoFingerDist = Math.hypot(a[0] - b[0], a[1] - b[1]);
    }
    this.orbAnimating = false;
    this.camAnim = null;
  };

  private onPointerUp = (e: PointerEvent) => {
    this.pts.delete(e.pointerId);
    if (this.panPointerId === e.pointerId) this.panPointerId = null;
    if (this.pts.size < 2) {
      this.prevTwoFingerMid = null;
      this.prevTwoFingerDist = null;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.photoJob) return;

    // Pointer Lock look in walk mode (mouse move right -> look right, up -> look up)
    if (this.config.mode === 'walk' && this.isPointerLocked()) {
      const dx = e.movementX || 0;
      const dy = e.movementY || 0;
      if (dx === 0 && dy === 0) return;
      if (this.playback) {
        const next = applyLookDelta(
          this.playback.lookYawOffset,
          this.playback.lookPitchOffset,
          dx,
          dy,
          0.0028,
          0.0024,
          0.95,
        );
        this.playback.lookYawOffset = next.yaw;
        this.playback.lookPitchOffset = next.pitch;
      } else {
        const next = applyLookDelta(this.eye.yaw, this.eye.pitch, dx, dy, 0.0028, 0.0024, 1.2);
        this.eye.yaw = next.yaw;
        this.eye.pitch = next.pitch;
      }
      return;
    }

    const p = this.pts.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p[0];
    const dy = e.clientY - p[1];
    p[0] = e.clientX;
    p[1] = e.clientY;

    if (this.pts.size === 2 && this.config.mode === 'orbit') {
      const [a, b] = [...this.pts.values()];
      const midX = (a[0] + b[0]) / 2;
      const midY = (a[1] + b[1]) / 2;
      const distNow = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (this.prevTwoFingerDist && distNow > 4) {
        this.zoom(this.prevTwoFingerDist / distNow);
      }
      if (this.prevTwoFingerMid) {
        this.panOrbit(midX - this.prevTwoFingerMid[0], midY - this.prevTwoFingerMid[1]);
      }
      this.prevTwoFingerMid = [midX, midY];
      this.prevTwoFingerDist = distNow;
    } else if (this.config.mode === 'walk') {
      if (this.playback) {
        const next = applyLookDelta(
          this.playback.lookYawOffset,
          this.playback.lookPitchOffset,
          dx,
          dy,
          0.005,
          0.004,
          0.95,
        );
        this.playback.lookYawOffset = next.yaw;
        this.playback.lookPitchOffset = next.pitch;
      } else {
        const next = applyLookDelta(this.eye.yaw, this.eye.pitch, dx, dy, 0.005, 0.004, 1.2);
        this.eye.yaw = next.yaw;
        this.eye.pitch = next.pitch;
      }
    } else if (this.panPointerId === e.pointerId || e.shiftKey) {
      this.panOrbit(dx, dy);
    } else {
      this.orb.th -= dx * 0.006;
      this.orb.ph = Math.max(0.06, Math.min(1.38, this.orb.ph - dy * 0.005));
    }
  };

  wasRecentCanvasClick(clientX: number, clientY: number): boolean {
    if (!this.downMousePos) return false;
    return Math.hypot(clientX - this.downMousePos.x, clientY - this.downMousePos.y) < 6;
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (this.photoJob) return;
    if (this.config.mode === 'orbit') {
      this.zoom(1 + e.deltaY * 0.001);
    } else {
      this.camera.fov = Math.max(45, Math.min(105, this.camera.fov + e.deltaY * 0.03));
      this.camera.updateProjectionMatrix();
    }
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.onContextLost();
  };

  private handleContextRestored = () => {
    this.rebuild();
    this.onContextRestored();
  };

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.stopPhoto(true);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh && !o.userData.sharedGeo) o.geometry?.dispose();
    });
    this.gtaoPass?.dispose();
    this.composerTarget?.dispose();
    this.composer?.dispose();
    this.pool.dispose();
    this.envTex?.dispose();
    this.renderer.dispose();
  }
}
