import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  AppMode,
  EffectivePalette,
  OrbitPreset,
  OrbitView,
  Plan,
  Rect,
  UiPrefs,
} from '../types/app';
import { box, buildFurniture, buildLushPlant, buildWallGreenPanel, cyl } from './furniture';
import {
  activeIdx,
  bounds,
  curLevel,
  cut,
  foot,
  inside,
  levelFloorY,
  levelsOf,
  SLAB_THICK,
  SOLID,
  stairExitEdges,
  stairProgress,
  subtractRects,
  useOf,
} from './plan';
import { MaterialPool } from './textures';

export interface SceneConfig {
  plan: Plan;
  pal: EffectivePalette;
  ui: UiPrefs;
  mode: AppMode;
  night: boolean;
  foldOpen: boolean;
  slideOpen: boolean;
  walkLevel: number;
  orbitView: OrbitView;
}

export interface PhotoCallbacks {
  onStatus: (text: string) => void;
  onError: (text: string) => void;
}

interface PhotoJob {
  ready: boolean;
  w: number;
  h: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sky?: any;
  cb: PhotoCallbacks;
}

const SAMPLES = 240;

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class Engine3D {
  readonly isSoftwareGl: boolean;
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
  private levelBlockers: Rect[][] = [[]];
  private config: SceneConfig;
  private onWalkLevelChange: (lv: number) => void;
  private onContextLost: () => void;
  private onContextRestored: () => void;

  // Camera state
  eye = { x: 3, z: 3, yaw: Math.PI, pitch: -0.14 };
  orb = { th: 0.58, ph: 0.68, r: 9.5 };
  private orbTarget = { th: 0.58, ph: 0.68, r: 9.5 };
  private orbAnimating = false;
  keys: Record<string, boolean> = {};

  // Pointer tracking
  private pts = new Map<number, [number, number]>();
  private frameId = 0;
  private lastTime = performance.now();
  private disposed = false;

  // Minimap metrics
  private mm = { s: 1, b: { x0: 0, z0: 0, x1: 6, z1: 8 } as Rect };

  // Photo path-tracer state
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private lib: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private tracer: any = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private denoise: any = null;
  private photoJob: PhotoJob | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    initialConfig: SceneConfig,
    callbacks: {
      onWalkLevelChange: (lv: number) => void;
      onContextLost?: () => void;
      onContextRestored?: () => void;
    },
  ) {
    this.canvas = canvas;
    this.config = initialConfig;
    this.onWalkLevelChange = callbacks.onWalkLevelChange;
    this.onContextLost = callbacks.onContextLost || (() => {});
    this.onContextRestored = callbacks.onContextRestored || (() => {});
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.pool.setMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    // Procedural studio environment reflections
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = this.envTex;
      pmrem.dispose();
    } catch {
      // ignore if unsupported
    }

    this.scene.add(this.root);
    this.bindEvents();
    this.rebuild();

    const lv = levelsOf(initialConfig.plan)[initialConfig.walkLevel] || curLevel(initialConfig.plan);
    this.goTo(lv.rooms[1]?.view || lv.rooms[0]?.view, initialConfig.walkLevel);
    if (!this.isSoftwareGl) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // ignore shader prewarm failure
      }
    }
    this.scheduleNextFrame();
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
    if (next.mode === 'walk' && prevMode !== 'walk') {
      const lv = levelsOf(next.plan)[next.walkLevel] || curLevel(next.plan);
      const b = bounds(next.plan, lv);
      if (!inside(b, this.eye.x, this.eye.z, 0) || !this.free(this.eye.x, this.eye.z, next.walkLevel)) {
        const rm = lv.rooms[0];
        if (rm) {
          this.goTo(
            rm.view || [(rm.x0 + rm.x1) / 2, (rm.z0 + rm.z1) / 2, (rm.x0 + rm.x1) / 2, rm.z1],
            next.walkLevel,
          );
        } else {
          this.eye.x = (b.x0 + b.x1) / 2;
          this.eye.z = (b.z0 + b.z1) / 2;
        }
      }
    }
  }

  goTo(v: [number, number, number, number] | undefined, lvIdx = this.config.walkLevel): void {
    const clamped = Math.max(0, Math.min(levelsOf(this.config.plan).length - 1, lvIdx));
    if (clamped !== this.config.walkLevel) {
      this.config.walkLevel = clamped;
      this.onWalkLevelChange(clamped);
    }
    if (!v) return;
    this.eye.x = v[0];
    this.eye.z = v[1];
    this.eye.yaw = Math.atan2(v[0] - v[2], v[1] - v[3]);
    this.eye.pitch = -0.14;
  }

  setOrbitPreset(preset: OrbitPreset): void {
    const ls = levelsOf(this.config.plan);
    const rBase = this.config.orbitView === 'all' && ls.length > 1 ? 11.5 + ls.length * 1.4 : 9.2;
    this.orbAnimating = true;
    switch (preset) {
      case 'iso':
        this.orbTarget = { th: 0.62, ph: 0.7, r: rBase };
        break;
      case 'top':
        this.orbTarget = { th: 0.0, ph: 0.08, r: rBase + 2.2 };
        break;
      case 'front':
        this.orbTarget = { th: 0.0, ph: 1.08, r: rBase + 0.8 };
        break;
      case 'side':
        this.orbTarget = { th: Math.PI / 2, ph: 0.96, r: rBase + 1.0 };
        break;
    }
  }

  zoom(factor: number): void {
    this.orbAnimating = false;
    this.orb.r = Math.max(4, Math.min(35, this.orb.r * factor));
    this.orbTarget.r = this.orb.r;
  }

  handleMinimapClick(clientX: number, clientY: number): void {
    if (!this.miniCanvas) return;
    const r = this.miniCanvas.getBoundingClientRect();
    const k = this.miniCanvas.width / 2 / r.width;
    const x = ((clientX - r.left) * k - 6) / this.mm.s + this.mm.b.x0;
    const z = ((clientY - r.top) * k - 6) / this.mm.s + this.mm.b.z0;
    if (this.free(x, z, this.config.walkLevel)) {
      this.eye.x = x;
      this.eye.z = z;
    }
  }

  rebuild(): void {
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry?.dispose();
    });
    this.scene.remove(this.root);
    this.pool.dispose();
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.ceilingGroups = [];
    this.levelGroups = [];

    const { plan, pal, night, foldOpen, slideOpen, ui } = this.config;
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

    const wallTex = st.materials.wall === 'son_phang' ? null : this.pool.texture('#ffffff', st.materials.wall);
    const wallBump = st.materials.wall === 'son_phang' ? null : this.pool.bumpTexture(st.materials.wall).clone();
    const wallRough = st.materials.wall === 'son_phang' ? null : this.pool.roughnessTexture(st.materials.wall).clone();
    if (wallTex && wallBump && wallRough) {
      const rep = st.materials.wall === 'op_go' ? 1.5 : 1;
      wallTex.repeat.set(rep, 1);
      wallBump.repeat.set(rep, 1);
      wallBump.needsUpdate = true;
      wallRough.repeat.set(rep, 1);
      wallRough.needsUpdate = true;
      this.pool.texPool.push(wallBump, wallRough);
    }
    const wall = this.pool.mat(
      pal.wall,
      wallTex && wallBump && wallRough
        ? {
            map: wallTex,
            bumpMap: wallBump,
            bumpScale: st.materials.wall === 'op_go' ? 0.022 : 0.008,
            roughnessMap: wallRough,
            roughness: st.materials.wall === 'op_go' ? 0.72 : 0.94,
          }
        : { roughness: 0.92 },
    );
    const glass = this.pool.mat('#bcdbe6', {
      transparent: true,
      opacity: 0.24,
      roughness: 0.05,
      metalness: 0.1,
      depthWrite: false,
    });
    const frame = this.pool.mat(pal.metal, { metalness: 0.58, roughness: 0.32 });
    const wood = this.pool.mat(pal.wood, {
      map: fullPal.grain,
      bumpMap: this.pool.bumpTexture('go_thang'),
      bumpScale: 0.008,
      roughness: 0.62,
    });
    const ls = levelsOf(plan);
    this.levelBlockers = ls.map(() => []);
    const bAll = bounds(plan);

    const slab = (g: THREE.Group, r: Rect, y: number, h: number, m: THREE.Material) => {
      const w = r.x1 - r.x0;
      const d = r.z1 - r.z0;
      if (w <= 0 || d <= 0 || h <= 0) return null;
      return box(g, w, h, d, m, r.x0 + w / 2, y, r.z0 + d / 2);
    };

    ls.forEach((lv, li) => {
      const lg = new THREE.Group();
      const y0 = levelFloorY(li, plan);
      const H = lv.ceil || 3;
      const blk = this.levelBlockers[li];
      lg.position.y = y0;
      this.root.add(lg);
      this.levelGroups.push(lg);

      const b = bounds(plan, lv);
      const holes = li > 0 ? ls[li - 1].items.filter((i) => i.type === 'stair').map(foot) : [];

      for (const sr of subtractRects([b], holes)) {
        slab(lg, sr, -SLAB_THICK, SLAB_THICK, this.pool.floorMat(pal.floor, st.materials.floor, sr.x1 - sr.x0, sr.z1 - sr.z0));
      }
      for (const r of lv.rooms) {
        if (r.floor !== 'wood') {
          for (const sr of subtractRects([r], holes)) {
            slab(
              lg,
              sr,
              0,
              r.floor === 'out' ? 0.008 : 0.01,
              this.pool.floorMat(r.floor === 'out' ? '#a8a49c' : pal.tile, st.materials.floor === 'gach_lon' ? 'gach_lon' : 'tile', sr.x1 - sr.x0, sr.z1 - sr.z0),
            );
          }
        }
      }

      // Guardrail around stairwell opening on upper floors, keeping accurate exit edge open
      if (li > 0) {
        for (const stItem of ls[li - 1].items.filter((i) => i.type === 'stair')) {
          const f = foot(stItem);
          const openEdges = stairExitEdges(stItem);
          const edges: ['t' | 'b' | 'l' | 'r', Rect][] = [
            ['t', { x0: f.x0, x1: f.x1, z0: f.z0 - 0.04, z1: f.z0 + 0.04 }],
            ['b', { x0: f.x0, x1: f.x1, z0: f.z1 - 0.04, z1: f.z1 + 0.04 }],
            ['l', { x0: f.x0 - 0.04, x1: f.x0 + 0.04, z0: f.z0, z1: f.z1 }],
            ['r', { x0: f.x1 - 0.04, x1: f.x1 + 0.04, z0: f.z0, z1: f.z1 }],
          ];
          for (const [k, er] of edges) {
            if (openEdges.has(k)) continue;
            slab(lg, er, 0, 0.95, frame);
            blk.push(er);
          }
        }
      }

      // Walls + baseboards
      for (const r of cut(lv.walls, lv.openings)) {
        slab(lg, r, 0, H, wall);
        blk.push(r);
        slab(lg, { x0: r.x0 - 0.008, z0: r.z0 - 0.008, x1: r.x1 + 0.008, z1: r.z1 + 0.008 }, 0.012, 0.07, this.pool.mat(pal.wood));
      }

      // Openings (door, slide door, fold, window, rail)
      for (const o of lv.openings) {
        const hor = o.x1 - o.x0 >= o.z1 - o.z0;
        const len = hor ? o.x1 - o.x0 : o.z1 - o.z0;
        const th = hor ? o.z1 - o.z0 : o.x1 - o.x0;
        const g = new THREE.Group();
        g.position.set((o.x0 + o.x1) / 2, 0, (o.z0 + o.z1) / 2);
        if (!hor) g.rotation.y = -Math.PI / 2;
        lg.add(g);

        if (o.type === 'window') {
          const sill = 0.9;
          const top = Math.min(2.4, H - 0.2);
          box(g, len, sill, th, wall);
          box(g, len, H - top, th, wall, 0, top);
          box(g, len, 0.04, th + 0.08, this.pool.mat(pal.counter, { roughness: 0.3 }), 0, sill);
          const pane = box(g, len, top - sill, 0.02, glass, 0, sill);
          pane.castShadow = false;
          pane.userData.pane = true;
          const n = Math.max(2, Math.round(len / 0.8));
          for (let i = 0; i <= n; i++) box(g, 0.04, top - sill, 0.06, frame, -len / 2 + (len * i) / n, sill);
          box(g, len, 0.05, 0.06, frame, 0, top - 0.05);
          blk.push(o);
        } else if (o.type === 'rail') {
          box(g, len, 0.15, th, wall);
          box(g, len, 0.05, 0.07, frame, 0, 1.15);
          for (let x = -len / 2 + 0.06; x < len / 2; x += 0.12) cyl(g, 0.01, 0.01, 1, frame, x, 0.15, 0, 6);
          box(g, len, 0.35, th, wall, 0, H - 0.35);
          blk.push(o);
        } else {
          const dh = Math.min(o.h || (o.type === 'fold' ? H - 0.3 : 2.2), H);
          box(g, len, H - dh, th, wall, 0, dh);
          for (const i of [-1, 1]) box(g, 0.04, dh, th + 0.02, o.type === 'slidedoor' ? frame : wood, i * (len / 2 - 0.02));
          box(g, len, 0.04, th + 0.02, o.type === 'slidedoor' ? frame : wood, 0, dh - 0.04);
          if (o.type === 'door') {
            const piv = new THREE.Group();
            piv.position.set(len / 2 - 0.04, 0, 0);
            g.add(piv);
            const lw = Math.max(0.2, len - 0.08);
            box(piv, lw, dh - 0.06, 0.045, wood, -lw / 2, 0.01);
            box(piv, 0.12, 0.025, 0.1, frame, -lw + 0.1, 1);
            if (o.closed) blk.push(o);
            else piv.rotation.y = Math.PI * 0.5 * (o.swing || 1);
          } else if (o.type === 'slidedoor') {
            const p = new THREE.Group();
            p.position.set(slideOpen ? len * 0.92 : 0, 0, th / 2 + 0.04);
            g.add(p);
            box(p, len, dh - 0.05, 0.012, glass, 0, 0.02).castShadow = false;
            for (const i of [-1, 0, 1]) box(p, 0.035, dh - 0.05, 0.03, frame, i * (len / 2 - 0.018), 0.02);
            for (const y of [0.02, dh - 0.07]) box(p, len, 0.04, 0.03, frame, 0, y);
            if (!slideOpen) blk.push(o);
          } else if (o.type === 'fold') {
            const n = 6;
            const pw = len / n;
            const a = foldOpen ? 1.38 : 0;
            for (let i = 0; i < n; i++) {
              const pan = new THREE.Group();
              const run = pw * Math.cos(a);
              pan.position.set(-len / 2 + run * (i + 0.5), 0, 0);
              pan.rotation.y = (i % 2 ? 1 : -1) * a;
              g.add(pan);
              box(pan, pw - 0.012, dh - 0.06, 0.03, wood, 0, 0.01);
              box(
                pan,
                pw * 0.6,
                dh * 0.62,
                0.034,
                this.pool.mat('#f2ead8', { transparent: true, opacity: 0.75, depthWrite: false }),
                0,
                dh * 0.24,
              );
            }
            if (!foldOpen) blk.push(o);
          }
        }
      }

      // Furniture items
      const ctx = { pal: fullPal, pool: this.pool, density: ui.density, night };
      for (const it of lv.items) {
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

      // Automatic non-blocking indoor greenery & vertical green wall panels driven by style decor.plants
      const potCol = st.furniture.chair === 'may' ? '#b98a4e' : st.id === 'hien-dai-am-lam-song' ? '#694a34' : pal.acc;
      const spotFree = (px: number, pz: number, pad = 0.24) => {
        if (lv.items.some((i) => i.type === 'plant' && Math.hypot(i.x - px, i.z - pz) < 0.75)) return false;
        return !blk.some((r) => px > r.x0 - pad && px < r.x1 + pad && pz > r.z0 - pad && pz < r.z1 + pad);
      };
      for (const r of lv.rooms) {
        const use = useOf(r);
        if (use !== 'balcony' && use !== 'living' && use !== 'entry') continue;
        const corners: [number, number][] = [
          [r.x0 + 0.3, r.z0 + 0.3],
          [r.x1 - 0.3, r.z0 + 0.3],
          [r.x0 + 0.3, r.z1 - 0.3],
          [r.x1 - 0.3, r.z1 - 0.3],
        ];
        if (use === 'balcony' || (use === 'living' && st.decor.plants !== 'it')) {
          const hitCorner = corners.find(([cx, cz]) => spotFree(cx, cz, 0.2));
          if (hitCorner) {
            const pg = new THREE.Group();
            pg.position.set(hitCorner[0], 0, hitCorner[1]);
            lg.add(pg);
            buildLushPlant(pg, this.pool, potCol, 0.14, use === 'balcony' ? 0.96 : 1.05, true);
          }
        }
        // Subtle indoor framed vertical green wall accent for 'nhieu' styles or Warm Fluted lounge
        if (use === 'living' && st.decor.plants === 'nhieu' && r.x1 - r.x0 > 2.4 && r.z1 - r.z0 > 2.4) {
          const zMid = (r.z0 + r.z1) / 2;
          const wallItems = new Set(['art', 'tv', 'shelf', 'wardrobe', 'fridge', 'counter', 'mirror', 'sofa']);
          const spanClear = (wx: number) => {
            const hitOpening = lv.openings.some(
              (o) => Math.abs((o.x0 + o.x1) / 2 - wx) < 0.28 && o.z1 > zMid - 0.55 && o.z0 < zMid + 0.55,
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
          const hitCorner = corners.find(([cx, cz]) => spotFree(cx, cz, 0.2));
          if (hitCorner) {
            const pg = new THREE.Group();
            pg.position.set(hitCorner[0], 0, hitCorner[1]);
            lg.add(pg);
            buildLushPlant(pg, this.pool, potCol, 0.12, 0.78, false);
          }
        }
      }

      // Ceiling slab + recessed point lights (+ matte-black magnetic track lighting for Hiện đại ấm lam sóng)
      const cg = new THREE.Group();
      lg.add(cg);
      this.ceilingGroups.push(cg);
      const cm = this.pool.mat('#fbfaf6', { emissive: '#ffffff', emissiveIntensity: night ? 0.04 : 0.14 });
      cm.userData.ceiling = true;
      const upperHoles = li < ls.length - 1 ? lv.items.filter((i) => i.type === 'stair').map(foot) : [];
      for (const cr of subtractRects([b], upperHoles)) {
        const m = slab(cg, cr, H, 0.08, cm);
        if (m) m.castShadow = false;
      }
      const trackMat = this.pool.mat('#19191b', { metalness: 0.68, roughness: 0.28 });
      for (const r of lv.rooms.slice(0, 8)) {
        const x = (r.x0 + r.x1) / 2;
        const z = (r.z0 + r.z1) / 2;
        const area = (r.x1 - r.x0) * (r.z1 - r.z0);
        const l = new THREE.PointLight(
          night ? '#ffc88a' : '#fff0dc',
          (night ? 3.8 : 1.35) * Math.min(2.2, 0.45 + area / 7.5),
          8.5,
          1.55,
        );
        l.position.set(x, H - 0.35, z);
        lg.add(l);
        if (st.id === 'hien-dai-am-lam-song' && ['living', 'kitchen', 'bed'].includes(useOf(r))) {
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
              this.pool.mat('#fff5dd', { emissive: '#ffcf86', emissiveIntensity: night ? 2.4 : 1.05 }),
              x + sx,
              H - 0.095,
              z - rd / 2,
              12,
            ).castShadow = false;
          }
          // Subtle warm accent wash under the north magnetic track rail
          const wash = new THREE.PointLight('#ffdca8', night ? 1.8 : 0.72, 4.8, 1.8);
          wash.position.set(x, H - 0.25, z - rd / 2 + 0.12);
          lg.add(wash);
        } else {
          cyl(
            cg,
            0.09,
            0.09,
            0.015,
            this.pool.mat('#fff6e0', { emissive: '#ffe2b0', emissiveIntensity: night ? 1.8 : 0.65 }),
            x,
            H - 0.015,
            z,
          ).castShadow = false;
        }
      }
    });

    // Global warm/cool key + balanced hemisphere + subtle opposite bounce fill rig
    const cx = (bAll.x0 + bAll.x1) / 2;
    const cz = (bAll.z0 + bAll.z1) / 2;
    const halfSpan = Math.max(7.5, Math.max(bAll.x1 - bAll.x0, bAll.z1 - bAll.z0) * 0.72);
    this.root.add(
      new THREE.HemisphereLight(night ? '#7a86ab' : '#eef4ff', night ? '#2c221b' : '#b39d82', night ? 0.26 : 0.76),
    );
    const sun = new THREE.DirectionalLight(night ? '#8ea0d0' : '#ffecd2', night ? 0.22 : 1.75);
    sun.position.set(cx - 5.2, 13.5, cz + 6.8);
    sun.target.position.set(cx, 0, cz);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -halfSpan, right: halfSpan, top: halfSpan, bottom: -halfSpan, far: 48 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.022;
    this.root.add(sun, sun.target);

    const fillBounce = new THREE.DirectionalLight(night ? '#5a6b90' : '#dfeaf6', night ? 0.12 : 0.28);
    fillBounce.position.set(cx + 6.5, 6.5, cz - 5.5);
    fillBounce.castShadow = false;
    this.root.add(fillBounce);

    const bgHex = night ? '#151a27' : '#d8e3ea';
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.Fog(bgHex, 26, 70);
    this.renderer.toneMappingExposure = night ? 1.12 : 1.04;
  }

  private currentEyeY(): number {
    const ls = levelsOf(this.config.plan);
    const wl = this.config.walkLevel;
    if (wl < ls.length - 1) {
      for (const st of ls[wl].items.filter((i) => i.type === 'stair')) {
        const t = stairProgress(st, this.eye.x, this.eye.z);
        if (t !== null) {
          if (t > 0.88) {
            this.config.walkLevel = wl + 1;
            this.onWalkLevelChange(wl + 1);
            return levelFloorY(wl + 1, this.config.plan) + 1.44;
          }
          return levelFloorY(wl, this.config.plan) + t * ((ls[wl].ceil || 3) + SLAB_THICK) + 1.44;
        }
      }
    }
    if (wl > 0) {
      for (const st of ls[wl - 1].items.filter((i) => i.type === 'stair')) {
        const t = stairProgress(st, this.eye.x, this.eye.z);
        if (t !== null) {
          if (t < 0.12) {
            this.config.walkLevel = wl - 1;
            this.onWalkLevelChange(wl - 1);
            return levelFloorY(wl - 1, this.config.plan) + 1.44;
          }
          return levelFloorY(wl - 1, this.config.plan) + t * ((ls[wl - 1].ceil || 3) + SLAB_THICK) + 1.44;
        }
      }
    }
    return levelFloorY(wl, this.config.plan) + 1.44;
  }

  free(x: number, z: number, lvIdx = this.config.walkLevel): boolean {
    const ls = levelsOf(this.config.plan);
    if (ls[lvIdx]?.items.some((i) => i.type === 'stair' && stairProgress(i, x, z) !== null)) return true;
    if (lvIdx > 0 && ls[lvIdx - 1]?.items.some((i) => i.type === 'stair' && stairProgress(i, x, z) !== null)) return true;
    return !(this.levelBlockers[lvIdx] || []).some((r) => {
      const dx = x - Math.max(r.x0, Math.min(x, r.x1));
      const dz = z - Math.max(r.z0, Math.min(z, r.z1));
      return dx * dx + dz * dz < 0.18 * 0.18;
    });
  }

  private moveWalk(dt: number): void {
    const f = (this.keys.f ? 1 : 0) - (this.keys.b ? 1 : 0);
    const s = (this.keys.r ? 1 : 0) - (this.keys.l ? 1 : 0);
    if (!f && !s) return;
    const v = (1.65 * dt) / Math.hypot(f, s);
    const sn = Math.sin(this.eye.yaw);
    const cs = Math.cos(this.eye.yaw);
    const nx = this.eye.x + (-sn * f + cs * s) * v;
    const nz = this.eye.z + (-cs * f - sn * s) * v;
    const stuck = !this.free(this.eye.x, this.eye.z);
    if (stuck || this.free(nx, this.eye.z)) this.eye.x = nx;
    if (stuck || this.free(this.eye.x, nz)) this.eye.z = nz;
  }

  private drawMini(): void {
    const mini = this.miniCanvas;
    if (!mini) return;
    const lv = levelsOf(this.config.plan)[this.config.walkLevel] || curLevel(this.config.plan);
    const b = bounds(this.config.plan, lv);
    const s = Math.min(118 / Math.max(1, b.x1 - b.x0), 156 / Math.max(1, b.z1 - b.z0));
    const W = (b.x1 - b.x0) * s + 12;
    const H = (b.z1 - b.z0) * s + 12;
    this.mm = { s, b };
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
    g.translate(6 - b.x0 * s, 6 - b.z0 * s);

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
    g.translate(this.eye.x * s, this.eye.z * s);
    g.rotate(-this.eye.yaw);
    g.fillStyle = '#d9480f';
    g.beginPath();
    g.moveTo(0, -8);
    g.lineTo(5, 5);
    g.lineTo(-5, 5);
    g.closePath();
    g.fill();
  }

  async startPhoto(cb: PhotoCallbacks): Promise<void> {
    if (this.photoJob) return;
    const job: PhotoJob = { ready: false, w: 0, h: 0, cb };
    this.photoJob = job;
    cb.onStatus('Đang chuẩn bị bộ dựng ảnh chân thực…');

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
      this.scene.background = sky;
      this.scene.fog = null;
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
        dn.sigma = n < 60 ? 3.8 : n < 150 ? 2.6 : 1.8;
        dn.kSigma = 1;
        dn.threshold = n < 40 ? 0.11 : n < 120 ? 0.06 : 0.032;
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
      cb.onError('Trình duyệt hoặc GPU hiện tại không chạy được chế độ ảnh chân thực.');
    }
  }

  capturePhoto(): string | null {
    if (!this.photoJob?.ready || !this.tracer || this.tracer.samples < 1) return null;
    this.tracer.pausePathTracing = true;
    this.tracer.renderSample();
    const url = this.canvas.toDataURL('image/jpeg', 0.93);
    this.tracer.pausePathTracing = false;
    return url;
  }

  stopPhoto(skipRebuild = false): void {
    if (!this.photoJob) return;
    const sky = this.photoJob.sky;
    this.photoJob = null;
    sky?.dispose?.();
    this.scene.environment = this.envTex;
    if (!skipRebuild && !this.disposed) this.rebuild();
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

    if (this.config.mode === 'edit') {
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
        } else if (this.tracer.samples < SAMPLES) {
          this.tracer.renderSample();
          const n = Math.floor(this.tracer.samples);
          this.photoJob.cb.onStatus(
            n < 1
              ? 'Đang khởi động bộ dựng ảnh…'
              : n < SAMPLES
                ? `Đang làm mịn ảnh: ${Math.round((n / SAMPLES) * 100)}%`
                : 'Ảnh chân thực đã hoàn tất.',
          );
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
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
      }
    }

    if (this.config.mode === 'walk') {
      this.moveWalk(dt);
      this.camera.position.set(this.eye.x, this.currentEyeY(), this.eye.z);
      this.camera.rotation.set(this.eye.pitch, this.eye.yaw, 0, 'YXZ');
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
        if (
          Math.abs(this.orb.th - this.orbTarget.th) < 0.002 &&
          Math.abs(this.orb.ph - this.orbTarget.ph) < 0.002 &&
          Math.abs(this.orb.r - this.orbTarget.r) < 0.01
        ) {
          this.orbAnimating = false;
        }
      }
      const ls = levelsOf(this.config.plan);
      const b = bounds(this.config.plan);
      const cx = (b.x0 + b.x1) / 2;
      const cz = (b.z0 + b.z1) / 2;
      const act = activeIdx(this.config.plan);
      const baseY = this.config.orbitView === 'all' ? levelFloorY(ls.length - 1, this.config.plan) / 2 : levelFloorY(act, this.config.plan);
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
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }

  private onPointerDown = (e: PointerEvent) => {
    this.canvas.setPointerCapture(e.pointerId);
    this.pts.set(e.pointerId, [e.clientX, e.clientY]);
    this.orbAnimating = false;
  };

  private onPointerUp = (e: PointerEvent) => {
    this.pts.delete(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent) => {
    const p = this.pts.get(e.pointerId);
    if (!p || this.photoJob) return;
    const dx = e.clientX - p[0];
    const dy = e.clientY - p[1];
    if (this.pts.size === 2 && this.config.mode === 'orbit') {
      const other = [...this.pts].find((q) => q[0] !== e.pointerId)?.[1];
      if (other) {
        const distPrev = Math.hypot(p[0] - other[0], p[1] - other[1]);
        const distNow = Math.hypot(e.clientX - other[0], e.clientY - other[1]);
        if (distNow > 0) this.zoom(distPrev / distNow);
      }
    } else if (this.config.mode === 'walk') {
      this.eye.yaw += dx * 0.005;
      this.eye.pitch = Math.max(-1.2, Math.min(1.2, this.eye.pitch + dy * 0.004));
    } else {
      this.orb.th -= dx * 0.006;
      this.orb.ph = Math.max(0.06, Math.min(1.38, this.orb.ph - dy * 0.005));
    }
    p[0] = e.clientX;
    p[1] = e.clientY;
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (this.photoJob) return;
    if (this.config.mode === 'orbit') {
      this.zoom(1 + e.deltaY * 0.001);
    } else {
      this.camera.fov = Math.max(45, Math.min(90, this.camera.fov + e.deltaY * 0.03));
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
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry?.dispose();
    });
    this.pool.dispose();
    this.envTex?.dispose();
    this.renderer.dispose();
  }
}
