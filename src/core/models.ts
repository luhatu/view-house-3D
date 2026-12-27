import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type ModelTintRole = 'none' | 'fabric' | 'wood' | 'metal' | 'lamp';

export interface GlbFitSpec {
  id: string;
  url: string;
  w: number;
  d: number;
  /** Optional explicit target height in meters (e.g. 0.75 for dining table, 0.42 for coffee table). */
  h?: number;
  /** If true, rotate model 90° around Y when its native X/Z aspect flips relative to (w, d). */
  autoRotate90?: boolean;
  /** Offset added to model base Y after flushing min.y to 0 (e.g. hanging lamp height). */
  baseY?: number;
  /** How strongly to shift the model's albedo toward the active style color (0..1). */
  tintRole: ModelTintRole;
  tintColor?: string;
  tintStrength?: number;
  /** Night glow for lamp glass/globe meshes. */
  night?: boolean;
}

const loader = new GLTFLoader();
const cache = new Map<string, Promise<THREE.Group | null>>();

export function loadGlbTemplate(url: string): Promise<THREE.Group | null> {
  const existing = cache.get(url);
  if (existing) return existing;
  const p = new Promise<THREE.Group | null>((resolve) => {
    loader.load(
      url,
      (gltf) => {
        resolve(gltf.scene);
      },
      undefined,
      () => {
        resolve(null);
      },
    );
  });
  cache.set(url, p);
  return p;
}

const normalizedMapCache = new WeakMap<THREE.Texture, THREE.CanvasTexture>();

/**
 * Strips baked dark pigment (e.g. black leather on Poly Haven sofas) by remapping
 * a texture's luminance into a bright high-key detail map (`0.68..1.0`), preserving
 * cushion folds, stitches, and wood grain so `material.color` reflects the exact style.
 */
function normalizeDetailMap(srcMap: THREE.Texture, contrast: number): THREE.CanvasTexture | null {
  const cached = normalizedMapCache.get(srcMap);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const img = srcMap.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined;
  if (!img) return null;
  const natW = 'width' in img ? Number(img.width) : 0;
  const natH = 'height' in img ? Number(img.height) : 0;
  if (natW < 2 || natH < 2) return null;

  try {
    const scale = Math.min(1, 512 / Math.max(natW, natH));
    const w = Math.max(2, Math.round(natW * scale));
    const h = Math.max(2, Math.round(natH * scale));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
    const id = ctx.getImageData(0, 0, w, h);
    const data = id.data;

    let sumLum = 0;
    const nPx = w * h;
    for (let i = 0; i < data.length; i += 4) {
      sumLum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    const mean = sumLum / Math.max(1, nPx);

    // Remap around mean into high-key [0.68..1.0] (around ~0.90) so target tint is faithful
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const delta = ((lum - mean) / 255) * contrast;
      const out = Math.max(0.68, Math.min(1, 0.9 + delta));
      const v = Math.round(out * 255);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
    }
    ctx.putImageData(id, 0, 0);

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = srcMap.flipY;
    tex.wrapS = srcMap.wrapS;
    tex.wrapT = srcMap.wrapT;
    tex.repeat.copy(srcMap.repeat);
    tex.offset.copy(srcMap.offset);
    tex.rotation = srcMap.rotation;
    tex.anisotropy = srcMap.anisotropy;
    tex.needsUpdate = true;
    normalizedMapCache.set(srcMap, tex);
    return tex;
  } catch {
    return null;
  }
}

/**
 * Applies the active interior style's exact color & PBR roughness/metalness to CC0 GLB
 * models while preserving baked seam/fold/grain detail (eliminating mismatched dark leather).
 */
export function tintStandardMaterial(
  src: THREE.MeshStandardMaterial,
  role: ModelTintRole,
  targetHex: string | undefined,
  strength: number,
  night: boolean,
): THREE.MeshStandardMaterial {
  const m = src.clone();
  const n = (m.name || '').toLowerCase();

  if (role === 'lamp' && (n.includes('globe') || n.includes('glass') || n.includes('bulb'))) {
    m.emissive = new THREE.Color('#ffcf86');
    m.emissiveIntensity = night ? 2.2 : 0.45;
    m.roughness = 0.2;
    return m;
  }

  if (role === 'none' || !targetHex || strength <= 0) return m;
  if (n.includes('bolt') || n.includes('screw')) return m;

  const target = new THREE.Color(targetHex);
  const hsl = { h: 0, s: 0, l: 0 };
  target.getHSL(hsl);

  if (role === 'fabric') {
    if (m.map) {
      const detail = normalizeDetailMap(m.map, 0.85);
      m.map = detail;
    }
    m.color.copy(target);
    // Matte linen/bouclé fabric feel for light/warm styles; subtle satin sheen only for very dark leather styles
    m.roughnessMap = null;
    m.roughness = hsl.l < 0.16 ? 0.52 : 0.88;
    m.metalness = 0;
    m.needsUpdate = true;
    return m;
  }

  if (role === 'wood') {
    if (m.map) {
      const detail = normalizeDetailMap(m.map, 1.05);
      m.map = detail;
    }
    m.color.copy(target);
    m.roughnessMap = null;
    m.roughness = 0.6;
    m.metalness = 0;
    m.needsUpdate = true;
    return m;
  }

  // Metal / lamp shade
  if (m.map) {
    const detail = normalizeDetailMap(m.map, 0.7);
    if (detail) m.map = detail;
  }
  const white = new THREE.Color('#ffffff');
  m.color.copy(white).lerp(target, Math.min(1, Math.max(0.55, strength)));
  m.roughness = Math.min(m.roughness, 0.36);
  m.metalness = Math.max(m.metalness, 0.65);
  m.needsUpdate = true;
  return m;
}

/**
 * Lazy-loads a CC0 `.glb` model, scales it accurately to `(w, d)`, flushes its bottom
 * to `y = 0` (or `baseY`), applies style color tinting, and swaps out `fallback` only
 * if the rebuild generation (`isCurrent()`) is still active.
 */
export function attachGlbModel(
  host: THREE.Group,
  fallback: THREE.Object3D,
  spec: GlbFitSpec,
  isCurrent: () => boolean,
): void {
  loadGlbTemplate(spec.url).then((template) => {
    if (!template || !isCurrent() || !host.parent) return;

    const wrap = new THREE.Group();
    const model = template.clone(true);
    wrap.add(model);

    // Measure native bounding box
    const box0 = new THREE.Box3().setFromObject(model);
    const sz0 = new THREE.Vector3();
    box0.getSize(sz0);
    if (sz0.x < 1e-4 || sz0.y < 1e-4 || sz0.z < 1e-4) return;

    // Optional 90° alignment for symmetric rectangular tables
    if (spec.autoRotate90 && (sz0.x > sz0.z) !== (spec.w > spec.d)) {
      model.rotation.y = Math.PI / 2;
      model.updateMatrixWorld(true);
      box0.setFromObject(model);
      box0.getSize(sz0);
    }

    const sx = spec.w / sz0.x;
    const sz = spec.d / sz0.z;
    const avgXZ = (sx + sz) / 2;
    const sy = spec.h !== undefined ? spec.h / sz0.y : THREE.MathUtils.clamp(avgXZ, Math.min(sx, sz) * 0.85, Math.max(sx, sz) * 1.15);

    model.scale.set(sx, sy, sz);
    model.updateMatrixWorld(true);

    const box1 = new THREE.Box3().setFromObject(model);
    const center = new THREE.Vector3();
    box1.getCenter(center);

    // Center X/Z and flush bottom strictly to floor (y = 0) or hanging baseY
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= box1.min.y - (spec.baseY || 0);

    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.userData.sharedGeo = true;
        obj.castShadow = spec.tintRole !== 'lamp';
        obj.receiveShadow = true;
        if (obj.material instanceof THREE.MeshStandardMaterial) {
          obj.material = tintStandardMaterial(
            obj.material,
            spec.tintRole,
            spec.tintColor,
            spec.tintStrength ?? 0.65,
            Boolean(spec.night),
          );
        } else if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((mm) =>
            mm instanceof THREE.MeshStandardMaterial
              ? tintStandardMaterial(mm, spec.tintRole, spec.tintColor, spec.tintStrength ?? 0.65, Boolean(spec.night))
              : mm,
          );
        }
      }
    });

    fallback.visible = false;
    fallback.removeFromParent();
    wrap.userData.isGlbModel = true;
    host.add(wrap);
  });
}

export const MODEL_URLS = {
  sofaLegs: './models/sofa_02.glb',
  sofaLow: './models/sofa_03.glb',
  chairUpholstered: './models/dining_chair_02.glb',
  chairWood: './models/painted_wooden_chair_01.glb',
  coffeeRound: './models/coffee_table_round_01.glb',
  coffeeRect: './models/modern_coffee_table_01.glb',
  diningRound: './models/round_wooden_table_01.glb',
  pendantModern: './models/modern_ceiling_lamp_01.glb',
  plantTropical: './models/calathea_orbifolia_01.glb',
} as const;
