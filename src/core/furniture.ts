import * as THREE from 'three';
import type { DecorProp, Density, EffectivePalette, FurnitureItem, LevelPlan } from '../types/app';
import { SLAB_THICK } from './plan';
import type { MaterialPool } from './textures';
import { attachGlbModel, MODEL_URLS } from './models';
import { hasFeature } from './styles';

export interface BuildContext {
  pal: EffectivePalette & {
    weave: THREE.CanvasTexture;
    grain: THREE.CanvasTexture;
    tiles: THREE.CanvasTexture;
    cntTex: THREE.CanvasTexture;
  };
  pool: MaterialPool;
  density: Density;
  night: boolean;
  spaceSaving?: boolean;
  /** Guard so async GLB loads only swap into the currently active rebuild generation. */
  isCurrent?: () => boolean;
}

export function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  shadow = true,
): THREE.Mesh {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}

export const box = (
  p: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh => addMesh(p, new THREE.BoxGeometry(w, h, d), m, x, y + h / 2, z);

export const cyl = (
  p: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  s = 24,
): THREE.Mesh => addMesh(p, new THREE.CylinderGeometry(rt, rb, h, s), m, x, y + h / 2, z);

export function soft(
  p: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  r = 0.06,
): THREE.Mesh {
  r = Math.min(r, w / 2.2, h / 2.2, d / 2.2);
  const a = w / 2 - r;
  const b = h / 2 - r;
  const s = new THREE.Shape();
  s.moveTo(-a, -b);
  s.lineTo(a, -b);
  s.lineTo(a, b);
  s.lineTo(-a, b);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.002, d - 2 * r),
    bevelEnabled: true,
    bevelThickness: r,
    bevelSize: r,
    bevelSegments: 3,
  });
  g.translate(0, 0, -(Math.max(0.002, d - 2 * r) / 2));
  return addMesh(p, g, m, x, y + h / 2, z);
}

function legs(g: THREE.Object3D, w: number, d: number, h: number, m: THREE.Material, r = 0.022): void {
  for (const i of [-1, 1]) {
    for (const j of [-1, 1]) {
      cyl(g, r, r * 0.7, h, m, i * (w / 2 - 0.05), 0, j * (d / 2 - 0.05), 10);
    }
  }
}

function splayedLegs(
  g: THREE.Object3D,
  w: number,
  d: number,
  h: number,
  m: THREE.Material,
  rTop = 0.022,
  rBot = 0.011,
  splay = 0.24,
  inset = 0.09,
): void {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const legLen = h / Math.cos(splay * 0.85);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, legLen, 10), m);
      leg.position.set(sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset));
      leg.rotation.z = sx * splay;
      leg.rotation.x = -sz * splay * 0.7;
      leg.castShadow = true;
      leg.receiveShadow = true;
      g.add(leg);
    }
  }
}

function buildDriedBranchVase(
  pool: MaterialPool,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  vaseColor: string,
  scale = 1,
): void {
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  grp.scale.setScalar(scale);
  parent.add(grp);
  const ceramic = pool.mat(vaseColor, { roughness: 0.92, metalness: 0.02 });
  // Organic stoneware lathe profile (rounded belly, narrow raw neck)
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.08, 0.0),
    new THREE.Vector2(0.115, 0.09),
    new THREE.Vector2(0.105, 0.19),
    new THREE.Vector2(0.048, 0.27),
    new THREE.Vector2(0.042, 0.34),
    new THREE.Vector2(0.052, 0.36),
  ];
  addMesh(grp, new THREE.LatheGeometry(pts, 18), ceramic, 0, 0, 0, true);
  // Sculptural curved dried branches / stems
  const twigMat = pool.mat('#6b523b', { roughness: 0.96 });
  const plumeMat = pool.mat('#d9cdb6', { roughness: 0.98 });
  const branchConfigs: [number, number, number, number][] = [
    [-0.14, 0.72, -0.04, 0.24],
    [0.16, 0.68, 0.06, -0.2],
    [0.02, 0.8, -0.08, 0.08],
  ];
  for (let i = 0; i < branchConfigs.length; i++) {
    const [tx, ty, tz, tilt] = branchConfigs[i];
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.26, 0),
      new THREE.Vector3(tx * 0.45, 0.5, tz * 0.4),
      new THREE.Vector3(tx, ty, tz),
    ]);
    const stem = addMesh(grp, new THREE.TubeGeometry(curve, 12, 0.0045, 6, false), twigMat, 0, 0, 0, true);
    stem.castShadow = true;
    // Soft dried seed/pampas tuft near tip
    const tuft = addMesh(grp, new THREE.SphereGeometry(0.036, 8, 7), plumeMat, tx * 0.92, ty - 0.03, tz * 0.92, false);
    tuft.scale.set(0.65, 2.2, 0.65);
    tuft.rotation.z = tilt;
    // Small secondary fork twig
    const forkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(tx * 0.45, 0.48, tz * 0.4),
      new THREE.Vector3(tx * 0.82 + (i === 0 ? -0.07 : 0.07), 0.62, tz + 0.04),
    ]);
    addMesh(grp, new THREE.TubeGeometry(forkCurve, 6, 0.003, 5, false), twigMat, 0, 0, 0, false);
  }
}

function buildBroadLeafPlant(
  p: THREE.Object3D,
  pool: MaterialPool,
  potColor: string,
  radius = 0.16,
  scale = 1,
  tall = false,
): void {
  const pg = new THREE.Group();
  pg.scale.setScalar(scale);
  p.add(pg);
  // Woven seagrass / terracotta pot
  cyl(pg, radius, radius * 0.72, 0.36, pool.mat(potColor, { roughness: 0.86 }));
  cyl(pg, radius * 0.88, radius * 0.88, 0.018, pool.mat('#362c22', { roughness: 0.96 }), 0, 0.344);
  const leafPalette = ['#236a35', '#2e803f', '#3d994e', '#1e582d'];
  const count = tall ? 11 : 8;
  for (let i = 0; i < count; i++) {
    const a = i * 2.399 + (tall ? 0.2 : 0.5);
    const stemH = (tall ? 0.56 : 0.38) + (i % 4) * (tall ? 0.16 : 0.11);
    const reach = (tall ? 0.28 : 0.21) + (i % 3) * 0.08;
    const tx = Math.cos(a) * reach;
    const tz = Math.sin(a) * reach;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.33, 0),
      new THREE.Vector3(tx * 0.45, 0.33 + stemH * 0.65, tz * 0.45),
      new THREE.Vector3(tx, 0.33 + stemH, tz),
    ]);
    addMesh(pg, new THREE.TubeGeometry(curve, 8, 0.009, 6, false), pool.mat('#2d5932', { roughness: 0.8 }), 0, 0, 0, true);
    // Broad tropical banana/monstera paddle leaf
    const leafMat = pool.mat(leafPalette[i % leafPalette.length], { roughness: 0.58, side: THREE.DoubleSide });
    const leafGeo = new THREE.SphereGeometry(tall ? 0.21 : 0.16, 10, 8);
    const leaf = addMesh(pg, leafGeo, leafMat, tx, 0.33 + stemH, tz, true);
    leaf.scale.set(1.45, 0.09, 0.78);
    leaf.rotation.set(0.32 * Math.sin(a), -a, -0.45);
  }
}

function fabricMat(ctx: BuildContext, color: string): THREE.MeshStandardMaterial {
  const fab = ctx.pal.st.materials.fabric;
  const bKind = fab === 'da' ? 'son_hieu_ung' : 'vai_tho';
  const nScale = fab === 'da' ? 0.25 : fab === 'nhung' ? 0.42 : 0.65;
  return ctx.pool.mat(color, {
    map: ctx.pal.weave,
    normalMap: ctx.pool.normalTexture(bKind, fab === 'da' ? 0.9 : 1.4),
    normalScale: new THREE.Vector2(nScale, nScale),
    roughnessMap: ctx.pool.roughnessTexture(bKind),
    roughness: fab === 'da' ? 0.55 : fab === 'nhung' ? 0.85 : 1.0,
  });
}

export function addContactShadow(
  parent: THREE.Object3D,
  pool: MaterialPool,
  w: number,
  d: number,
  opacity = 0.42,
): void {
  const mat = pool.mat('#ffffff', {
    map: pool.contactShadowTex(),
    transparent: true,
    opacity,
    depthWrite: false,
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.008;
  plane.castShadow = false;
  plane.receiveShadow = false;
  plane.renderOrder = 1;
  plane.userData.contactShadow = true;
  parent.add(plane);
}

function propColorsOf(ctx: BuildContext): string[] {
  const pcs = ctx.pal.st.decor.propColors;
  if (pcs && pcs.length >= 2) return pcs;
  return [ctx.pal.acc, '#e4ddd2', ctx.pal.metal, ctx.pal.wood];
}

function buildDecorProp(
  ctx: BuildContext,
  parent: THREE.Object3D,
  kind: DecorProp,
  x: number,
  y: number,
  z: number,
  colorHex: string,
  altHex: string,
  scale = 1,
): void {
  const { pool, night } = ctx;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  parent.add(g);

  const ceramic = pool.mat(colorHex, { roughness: 0.48 });
  const altMat = pool.mat(altHex, { roughness: 0.56 });
  const darkMetal = pool.mat('#222123', { metalness: 0.55, roughness: 0.34 });

  switch (kind) {
    case 'binh_gom': {
      // Ribbed ceramic vase with sculpted neck
      cyl(g, 0.048, 0.036, 0.12, ceramic, 0, 0, 0, 18);
      cyl(g, 0.03, 0.052, 0.08, ceramic, 0, 0.115, 0, 18);
      cyl(g, 0.022, 0.022, 0.045, ceramic, 0, 0.19, 0, 16);
      // Small decorative rim band
      cyl(g, 0.026, 0.026, 0.008, altMat, 0, 0.23, 0, 16);
      break;
    }
    case 'co_lau': {
      // Tall sculptural vase with airy dried pampas grass stems
      cyl(g, 0.046, 0.034, 0.13, ceramic, 0, 0, 0, 16);
      cyl(g, 0.024, 0.042, 0.07, ceramic, 0, 0.125, 0, 16);
      const stemMat = pool.mat('#9b8667', { roughness: 0.92 });
      const plumeMat = pool.mat('#e9decb', { roughness: 0.98 });
      const angles = [-0.24, -0.08, 0.09, 0.26, 0.0];
      angles.forEach((ang, i) => {
        const stem = cyl(g, 0.003, 0.003, 0.22 + (i % 2) * 0.05, stemMat, 0, 0.17, 0, 6);
        stem.rotation.z = ang;
        stem.rotation.x = (i % 2 ? 1 : -1) * 0.09;
        const plume = addMesh(
          g,
          new THREE.SphereGeometry(0.026, 8, 6),
          plumeMat,
          -Math.sin(ang) * 0.17,
          0.36 + (i % 2) * 0.045,
          (i % 2 ? 1 : -1) * 0.02,
          false,
        );
        plume.scale.set(0.75, 2.2, 0.75);
        plume.rotation.z = ang * 0.7;
      });
      break;
    }
    case 'sach': {
      // Horizontal stack of 3 hardcover coffee-table art books
      box(g, 0.22, 0.024, 0.16, altMat, 0, 0, 0);
      box(g, 0.2, 0.022, 0.145, ceramic, 0.006, 0.024, 0.004).rotation.y = 0.08;
      box(g, 0.175, 0.018, 0.13, pool.mat('#f1ece3', { roughness: 0.78 }), -0.005, 0.046, -0.004).rotation.y = -0.1;
      break;
    }
    case 'nen_thom': {
      // Amber/smoked glass scented candle with warm glowing wick
      cyl(g, 0.036, 0.034, 0.068, pool.mat(colorHex, { roughness: 0.18, metalness: 0.08 }), 0, 0, 0, 18);
      cyl(g, 0.031, 0.031, 0.006, pool.mat('#f5ede0', { roughness: 0.6 }), 0, 0.064, 0, 16);
      addMesh(
        g,
        new THREE.SphereGeometry(0.008, 8, 6),
        pool.mat('#ffe7a8', { emissive: '#ffaa3d', emissiveIntensity: night ? 2.4 : 0.9 }),
        0,
        0.078,
        0,
        false,
      );
      break;
    }
    case 'khay_da': {
      // Thin marble/stone round tray with raised rim
      cyl(g, 0.14, 0.135, 0.01, pool.mat('#eee9e1', { map: ctx.pal.cntTex, roughness: 0.24 }), 0, 0, 0, 24);
      addMesh(g, new THREE.TorusGeometry(0.137, 0.008, 8, 28), darkMetal, 0, 0.012, 0, false).rotation.x = Math.PI / 2;
      break;
    }
    case 'bat_trang_tri': {
      // Sculptural footed decorative ceramic bowl
      cyl(g, 0.045, 0.038, 0.034, altMat, 0, 0, 0, 16);
      cyl(g, 0.11, 0.052, 0.055, ceramic, 0, 0.03, 0, 22);
      // 2 small decorative spheres nested inside
      addMesh(g, new THREE.SphereGeometry(0.024, 12, 10), pool.mat('#e5ddd1', { roughness: 0.4 }), -0.025, 0.082, 0.01, false);
      addMesh(g, new THREE.SphereGeometry(0.02, 12, 10), altMat, 0.024, 0.078, -0.012, false);
      break;
    }
    case 'lo_thuy_tinh': {
      // Apothecary smoked/tinted glass bottle with matte black pump/cap
      cyl(g, 0.034, 0.034, 0.125, pool.mat(colorHex, { roughness: 0.12, metalness: 0.15 }), 0, 0, 0, 16);
      cyl(g, 0.015, 0.032, 0.026, pool.mat(colorHex, { roughness: 0.12, metalness: 0.15 }), 0, 0.125, 0, 14);
      cyl(g, 0.013, 0.013, 0.022, darkMetal, 0, 0.15, 0, 12);
      break;
    }
    case 'qua_cau': {
      // Sculptural matte ceramic knot/orb accent on tiny ring base
      cyl(g, 0.032, 0.036, 0.012, darkMetal, 0, 0, 0, 16);
      addMesh(g, new THREE.SphereGeometry(0.048, 16, 12), ceramic, 0, 0.056, 0, true);
      break;
    }
    case 'dong_ho': {
      // Minimalist tabletop round clock on small stand
      cyl(g, 0.058, 0.058, 0.028, darkMetal, 0, 0.068, 0, 20).rotation.x = Math.PI / 2;
      cyl(g, 0.048, 0.048, 0.006, pool.mat('#f4efe8', { roughness: 0.65 }), 0, 0.068, 0.014, 20).rotation.x = Math.PI / 2;
      box(g, 0.005, 0.026, 0.004, darkMetal, 0, 0.068, 0.018);
      box(g, 0.022, 0.005, 0.004, ceramic, 0.01, 0.066, 0.018);
      box(g, 0.04, 0.012, 0.032, darkMetal, 0, 0, 0);
      break;
    }
    case 'khung_nho': {
      // Small leaning brass/dark tabletop photo frame
      const fr = new THREE.Group();
      fr.position.set(0, 0.082, 0);
      fr.rotation.x = -0.14;
      g.add(fr);
      box(fr, 0.12, 0.16, 0.014, darkMetal, 0, -0.08, 0);
      box(fr, 0.098, 0.138, 0.005, pool.mat('#f4efe6', { roughness: 0.85 }), 0, -0.069, 0.009);
      addMesh(fr, new THREE.CircleGeometry(0.028, 16), ceramic, 0, 0.008, 0.013, false);
      break;
    }
  }
}

function buildPropCluster(
  ctx: BuildContext,
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  span = 0.34,
  seed = 0,
  count = 3,
): void {
  if (ctx.density === 'it') return;
  const list = ctx.pal.st.decor.props;
  const props: DecorProp[] = list && list.length ? list : ['binh_gom', 'sach', 'nen_thom'];
  const cols = propColorsOf(ctx);
  const actual = Math.min(count, ctx.density === 'vua' ? Math.max(1, count - 1) : count);
  for (let i = 0; i < actual; i++) {
    const p = props[(seed + i) % props.length];
    const c1 = cols[(seed + i) % cols.length];
    const c2 = cols[(seed + i + 1) % cols.length];
    const ox = actual === 1 ? 0 : ((i / (actual - 1)) - 0.5) * span;
    const oz = (i % 2 ? 0.04 : -0.03) * (span > 0.2 ? 1 : 0.4);
    buildDecorProp(ctx, parent, p, x + ox, y, z + oz, c1, c2, 0.92 + ((i * 7) % 3) * 0.07);
  }
}

function sculptedUpholsteredChair(
  ctx: BuildContext,
  g: THREE.Object3D,
  x: number,
  z: number,
  face: number,
  upholsteryHex: string,
): void {
  const c = new THREE.Group();
  c.position.set(x, 0, z);
  c.rotation.y = face;
  g.add(c);
  const fallback = new THREE.Group();
  c.add(fallback);
  const legMat = ctx.pool.mat('#2e2824', { roughness: 0.42, metalness: 0.18 });
  const sm = fabricMat(ctx, upholsteryHex);

  // Subtle splayed tapered legs
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = cyl(fallback, 0.015, 0.01, 0.44, legMat, sx * 0.175, 0, sz * 0.165, 10);
      leg.rotation.z = sx * (sz < 0 ? 0.07 : 0.045);
      leg.rotation.x = sz * 0.065;
    }
  }
  // Plump rounded cushion seat
  cyl(fallback, 0.225, 0.205, 0.072, sm, 0, 0.415, 0.015, 24);
  // Curved wrap-around upholstered backrest shell
  const backGeo = new THREE.CylinderGeometry(0.225, 0.215, 0.34, 24, 1, false, Math.PI * 0.56, Math.PI * 0.88);
  addMesh(fallback, backGeo, sm, 0, 0.65, -0.02, true);
  // Outer thick curved backrest rim cushion
  const topArch = addMesh(
    fallback,
    new THREE.TorusGeometry(0.22, 0.032, 10, 24, Math.PI * 0.88),
    sm,
    0,
    0.815,
    -0.02,
    true,
  );
  topArch.rotation.x = Math.PI / 2;
  topArch.rotation.z = -Math.PI * 0.44;
  // Sleek dark rear support collar connecting backrest
  const rail = addMesh(
    fallback,
    new THREE.TorusGeometry(0.232, 0.013, 8, 22, Math.PI * 0.82),
    legMat,
    0,
    0.58,
    -0.02,
    false,
  );
  rail.rotation.x = Math.PI / 2;
  rail.rotation.z = -Math.PI * 0.41;
  addContactShadow(c, ctx.pool, 0.5, 0.5, 0.28);

  const guard = ctx.isCurrent ?? (() => true);
  attachGlbModel(
    c,
    fallback,
    {
      id: 'chair-upholstered',
      url: MODEL_URLS.chairUpholstered,
      w: 0.46,
      d: 0.54,
      h: 0.85,
      tintRole: 'fabric',
      tintColor: upholsteryHex,
      tintStrength: 0.7,
    },
    guard,
  );
}

function chair(ctx: BuildContext, g: THREE.Object3D, x: number, z: number, face: number): void {
  const kind = ctx.pal.st.furniture.chair;
  if (kind === 'boc_nem') {
    sculptedUpholsteredChair(ctx, g, x, z, face, ctx.pal.sofa);
    return;
  }
  const c = new THREE.Group();
  c.position.set(x, 0, z);
  c.rotation.y = face;
  g.add(c);
  const fallback = new THREE.Group();
  c.add(fallback);
  const wood = ctx.pool.mat(ctx.pal.wood, {
    map: ctx.pal.grain,
    normalMap: ctx.pool.normalTexture('go_thang', 1.2),
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: ctx.pool.roughnessTexture('go_thang'),
    roughness: 1.0,
  });
  const seat = fabricMat(ctx, kind === 'may' ? '#c79b5c' : ctx.pal.sofa);
  if (kind === 'nhua_cong') {
    // Scandinavian/Mid-century molded curved plastic shell chair with splayed tapered wood legs in style accent color
    const shellCol = ctx.pal.acc;
    const shellMat = ctx.pool.mat(shellCol, { roughness: 0.36, metalness: 0.02, side: THREE.DoubleSide });
    const braceMat = ctx.pool.mat('#2a2a2d', { metalness: 0.55, roughness: 0.38 });

    // 4 splayed tapered wooden dowel legs + subtle dark under-seat mounting spider
    const legGeo = new THREE.CylinderGeometry(0.017, 0.01, 0.455, 10);
    const legDefs: [number, number, number, number][] = [
      [-0.14, -0.14, 0.14, -0.14],
      [0.14, -0.14, 0.14, 0.14],
      [-0.14, 0.14, -0.14, -0.14],
      [0.14, 0.14, -0.14, 0.14],
    ];
    for (const [lx, lz, rx, rz] of legDefs) {
      const lMesh = addMesh(fallback, legGeo, wood, lx, 0.218, lz);
      lMesh.rotation.x = rx;
      lMesh.rotation.z = rz;
    }
    box(fallback, 0.18, 0.016, 0.18, braceMat, 0, 0.412, 0).castShadow = false;
    // Delicate cross-brace wires between legs
    const wireGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.34, 6);
    const w1 = addMesh(fallback, wireGeo, braceMat, 0, 0.25, 0, false);
    w1.rotation.z = Math.PI / 2;
    w1.rotation.y = Math.PI / 4;
    const w2 = addMesh(fallback, wireGeo, braceMat, 0, 0.25, 0, false);
    w2.rotation.z = Math.PI / 2;
    w2.rotation.y = -Math.PI / 4;

    // Molded curved seat pan (rounded organic silhouette)
    const seatGeo = new THREE.CylinderGeometry(0.225, 0.205, 0.028, 24);
    const seatMesh = addMesh(fallback, seatGeo, shellMat, 0, 0.432, 0.015);
    seatMesh.scale.set(1.04, 1, 0.96);
    // Soft upturned front lip edge (aligned to +Z front)
    const lipGeo = new THREE.TorusGeometry(0.212, 0.013, 8, 24, Math.PI * 0.85);
    const lip = addMesh(fallback, lipGeo, shellMat, 0, 0.442, 0.018, false);
    lip.rotation.set(Math.PI / 2, 0, Math.PI * 0.075);
    lip.scale.set(1.04, 0.96, 1);

    // Curved enveloping molded backrest shell (sweeps around rear -Z with gentle recline)
    const backGeo = new THREE.CylinderGeometry(0.23, 0.205, 0.37, 28, 1, true, Math.PI * 0.56, Math.PI * 0.88);
    const back = addMesh(fallback, backGeo, shellMat, 0, 0.608, -0.01);
    back.rotation.x = -0.14;
    back.scale.set(1.04, 1, 0.96);

    // Smooth rolled rim along top edge of backrest (aligned to -Z rear)
    const rimGeo = new THREE.TorusGeometry(0.23, 0.013, 8, 28, Math.PI * 0.88);
    const rim = addMesh(fallback, rimGeo, shellMat, 0, 0.79, -0.036, false);
    rim.rotation.set(-Math.PI / 2 - 0.14, 0, Math.PI * 0.06);
    rim.scale.set(1.04, 0.96, 1);

    addContactShadow(c, ctx.pool, 0.48, 0.48, 0.26);
    return;
  }

  legs(fallback, 0.4, 0.4, 0.44, wood, 0.017);
  if (kind === 'go') {
    box(fallback, 0.42, 0.04, 0.42, wood, 0, 0.43);
    for (const i of [-0.18, 0.18]) box(fallback, 0.03, 0.42, 0.03, wood, i, 0.47, -0.19);
    for (let k = -2; k <= 2; k++) box(fallback, 0.025, 0.28, 0.02, wood, k * 0.065, 0.5, -0.19);
    box(fallback, 0.43, 0.08, 0.03, wood, 0, 0.81, -0.19);
  } else if (kind === 'may') {
    soft(fallback, 0.43, 0.05, 0.43, seat, 0, 0.43, 0, 0.02);
    for (const i of [-0.19, 0.19]) box(fallback, 0.028, 0.4, 0.028, wood, i, 0.47, -0.19);
    box(fallback, 0.42, 0.32, 0.03, ctx.pool.mat('#c79b5c', { map: ctx.pal.weave }), 0, 0.52, -0.19);
    box(fallback, 0.44, 0.04, 0.04, wood, 0, 0.83, -0.19);
  }
  addContactShadow(c, ctx.pool, 0.48, 0.48, 0.26);

  const guard = ctx.isCurrent ?? (() => true);
  attachGlbModel(
    c,
    fallback,
    {
      id: 'chair-wood',
      url: MODEL_URLS.chairWood,
      w: 0.45,
      d: 0.52,
      h: 0.86,
      tintRole: 'wood',
      tintColor: ctx.pal.wood,
      tintStrength: 0.62,
    },
    guard,
  );
}

/**
 * Returns a dedicated THREE.Group containing all door panels and handles,
 * fixing the original slice(-n*2) bug where canh_kinh/nan_go/vien_khung shifted wrong meshes.
 */
function frontPanels(
  ctx: BuildContext,
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  y: number,
  n: number,
  m: THREE.Material,
  kind = 'phang',
): THREE.Group {
  const grp = new THREE.Group();
  parent.add(grp);
  const metalMat = ctx.pool.mat(ctx.pal.metal, { metalness: 0.55, roughness: 0.35 });
  const woodMat = ctx.pool.mat(ctx.pal.wood, { map: ctx.pal.grain });
  for (let i = 0; i < n; i++) {
    const pw = w / n;
    const px = -w / 2 + pw * (i + 0.5);
    if (kind === 'canh_kinh') {
      box(grp, pw - 0.008, h - 0.01, 0.012, ctx.pool.mat('#1b1d20'), px, y + 0.005, d / 2 - 0.01);
      const gl = box(
        grp,
        Math.max(0.05, pw - 0.05),
        Math.max(0.05, h - 0.06),
        0.008,
        ctx.pool.mat('#9ec2cc', { transparent: true, opacity: 0.32, roughness: 0.1, depthWrite: false }),
        px,
        y + 0.03,
        d / 2 + 0.014,
      );
      gl.castShadow = false;
      gl.userData.glassCab = true;
      for (const s of [-1, 1]) {
        box(grp, 0.022, h - 0.01, 0.02, metalMat, px + s * (pw / 2 - 0.015), y + 0.005, d / 2 + 0.01);
      }
    } else if (kind === 'nan_go') {
      box(grp, pw - 0.008, h - 0.01, 0.016, m, px, y + 0.005, d / 2 + 0.006);
      const ns = Math.max(3, Math.round(pw / 0.045));
      for (let s = 0; s < ns; s++) {
        box(
          grp,
          0.016,
          Math.max(0.04, h - 0.02),
          0.012,
          woodMat,
          px - pw / 2 + 0.025 + (s * (pw - 0.04)) / Math.max(1, ns - 1),
          y + 0.01,
          d / 2 + 0.018,
        );
      }
    } else if (kind === 'vien_khung') {
      box(grp, pw - 0.008, h - 0.01, 0.016, m, px, y + 0.005, d / 2 + 0.008);
      for (const s of [-1, 1]) {
        box(grp, 0.035, Math.max(0.04, h - 0.02), 0.012, m, px + s * (pw / 2 - 0.022), y + 0.01, d / 2 + 0.016);
      }
      for (const yy of [y + 0.01, y + h - 0.045]) {
        box(grp, Math.max(0.04, pw - 0.02), 0.035, 0.012, m, px, yy, d / 2 + 0.016);
      }
    } else {
      box(grp, pw - 0.008, h - 0.01, 0.02, m, px, y + 0.005, d / 2 + 0.01);
    }
    box(
      grp,
      0.012,
      Math.min(0.16, h * 0.35),
      0.014,
      metalMat,
      px + (i % 2 ? -1 : 1) * (pw / 2 - 0.04),
      y + h / 2 - Math.min(0.08, h * 0.18),
      d / 2 + 0.027,
    );
  }
  return grp;
}

function roundedPanel(
  p: THREE.Object3D,
  w: number,
  h: number,
  depth: number,
  r: number,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const rr = Math.min(r, w / 2.2, h / 2.2);
  const hw = w / 2;
  const hh = h / 2;
  const s = new THREE.Shape();
  s.moveTo(-hw + rr, -hh);
  s.lineTo(hw - rr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rr);
  s.lineTo(hw, hh - rr);
  s.quadraticCurveTo(hw, hh, hw - rr, hh);
  s.lineTo(-hw + rr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rr);
  s.lineTo(-hw, -hh + rr);
  s.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  return addMesh(p, geo, m, x, y + hh, z, false);
}

function flutedFeatureWall(
  ctx: BuildContext,
  p: THREE.Object3D,
  totalW: number,
  h: number,
  zBack: number,
  withSconce = true,
): void {
  const { pal, pool, night } = ctx;
  const creamMat = pool.mat('#ece6dd', { roughness: 0.86 });
  const creamGroove = pool.mat('#dfd8ce', { roughness: 0.94 });
  const walnutMat = pool.mat(pal.wood, {
    map: pal.grain,
    bumpMap: pool.bumpTexture('go_thang'),
    bumpScale: 0.008,
    roughness: 0.62,
  });
  const blk = pool.mat('#19191b', { metalness: 0.65, roughness: 0.28 });
  const led = pool.mat('#fff3d4', { emissive: '#ffca78', emissiveIntensity: night ? 2.4 : 1.15, roughness: 0.2 });

  const whiteW = totalW * 0.64;
  const walW = totalW - whiteW;
  const whiteCx = -totalW / 2 + whiteW / 2;
  const walCx = totalW / 2 - walW / 2;

  // Base backing panels with recessed shadow tone
  box(p, whiteW, h, 0.018, creamGroove, whiteCx, 0, zBack + 0.009);
  box(p, walW, h, 0.022, walnutMat, walCx, 0, zBack + 0.011);

  // Fine architectural vertical white flutes (3.8–4.4cm spacing)
  const nW = Math.max(16, Math.floor(whiteW / 0.042));
  const stepW = whiteW / nW;
  for (let i = 0; i < nW; i++) {
    box(p, stepW * 0.62, h, 0.02, creamMat, -totalW / 2 + stepW * (i + 0.5), 0, zBack + 0.025);
  }
  // Fine vertical walnut flutes on inner strip of walnut section
  const nWal = Math.max(8, Math.floor((walW * 0.64) / 0.038));
  const stepWal = (walW * 0.64) / nWal;
  for (let i = 0; i < nWal; i++) {
    box(p, stepWal * 0.6, h, 0.018, walnutMat, walCx - walW / 2 + stepWal * (i + 0.5), 0, zBack + 0.028);
  }

  // Warm vertical recessed LED cove strip + soft wall-wash halo plane
  const seamX = -totalW / 2 + whiteW;
  box(p, 0.018, h - 0.03, 0.016, led, seamX, 0.015, zBack + 0.018);
  const washMat = pool.mat('#ffffff', {
    map: pool.glowStripTex(),
    transparent: true,
    opacity: night ? 0.92 : 0.62,
    emissive: '#ffcf86',
    emissiveIntensity: night ? 1.15 : 0.45,
    depthWrite: false,
    roughness: 1,
  });
  const wash = new THREE.Mesh(new THREE.PlaneGeometry(0.42, h - 0.04), washMat);
  wash.position.set(seamX, h / 2, zBack + 0.038);
  wash.renderOrder = 2;
  wash.userData.ledWash = true;
  p.add(wash);

  // Sleek linear matte-black vertical wall sconce with glowing wash halo
  if (withSconce) {
    const sx = walCx + walW * 0.1;
    box(p, 0.016, 0.78, 0.018, blk, sx, 1.3, zBack + 0.044);
    box(p, 0.01, 0.74, 0.01, led, sx, 1.32, zBack + 0.034);
    box(p, 0.078, 0.105, 0.032, blk, sx, 1.64, zBack + 0.039);
    const scWash = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.92), washMat);
    scWash.position.set(sx, 1.69, zBack + 0.031);
    scWash.renderOrder = 2;
    scWash.userData.ledWash = true;
    p.add(scWash);
  }
}

export function buildTrailingVine(
  p: THREE.Object3D,
  pool: MaterialPool,
  x: number,
  y: number,
  z: number,
  len = 0.55,
  strands = 3,
): void {
  const leafDark = pool.mat('#3f6438', { roughness: 0.75 });
  const leafMid = pool.mat('#587f47', { roughness: 0.75 });
  for (let s = 0; s < strands; s++) {
    const ox = (s - (strands - 1) / 2) * 0.065;
    const sl = len * (0.7 + ((s * 37) % 10) / 25);
    const steps = Math.max(4, Math.floor(sl / 0.085));
    for (let i = 0; i < steps; i++) {
      const ly = y - i * 0.08;
      const lx = x + ox + Math.sin(i * 1.1 + s) * 0.02;
      const lz = z + Math.cos(i * 0.9 + s) * 0.016;
      const lf = addMesh(
        p,
        new THREE.SphereGeometry(0.034, 6, 5),
        i % 2 ? leafDark : leafMid,
        lx,
        ly,
        lz,
        false,
      );
      lf.scale.set(1.25, 0.45, 0.85);
      lf.rotation.set(0.5, s + i * 0.8, (i % 2 ? 1 : -1) * 0.35);
    }
  }
}

export function buildWallGreenPanel(
  ctx: BuildContext,
  p: THREE.Object3D,
  w: number,
  h: number,
  depth = 0.06,
): void {
  const { pal, pool, night } = ctx;
  const frameMat = pool.mat(pal.wood, { map: pal.grain });
  const moss = pool.mat('#3e5f36', { roughness: 0.95 });
  const leafA = pool.mat('#4e7741', { roughness: 0.78 });
  const leafB = pool.mat('#6c9253', { roughness: 0.72 });
  const led = pool.mat('#fff2d6', { emissive: '#ffcf86', emissiveIntensity: night ? 1.5 : 0.45 });

  // Framed planter backing
  box(p, w, h, depth * 0.5, frameMat, 0, 0, 0);
  box(p, Math.max(0.1, w - 0.07), Math.max(0.1, h - 0.07), 0.018, moss, 0, 0.035, depth * 0.25);
  box(p, w - 0.08, 0.012, 0.015, led, 0, h - 0.04, depth * 0.38);

  // Layered foliage tufts across the vertical green panel
  const cols = Math.max(3, Math.round(w / 0.14));
  const rows = Math.max(3, Math.round(h / 0.16));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lx = -w / 2 + 0.09 + ((w - 0.18) * c) / Math.max(1, cols - 1);
      const ly = 0.09 + ((h - 0.18) * r) / Math.max(1, rows - 1);
      const sz = 0.045 + ((r * 7 + c * 3) % 4) * 0.01;
      const lf = addMesh(
        p,
        new THREE.SphereGeometry(sz, 7, 5),
        (r + c) % 2 ? leafA : leafB,
        lx + Math.sin(r * 2 + c) * 0.015,
        ly,
        depth * 0.46 + ((r + c) % 3) * 0.012,
        false,
      );
      lf.scale.set(1.2, 0.9, 0.55);
    }
  }
}

export function buildLushPlant(
  p: THREE.Object3D,
  pool: MaterialPool,
  potColor: string,
  radius: number,
  scale = 1,
  tall = false,
): void {
  const pg = new THREE.Group();
  pg.scale.setScalar(scale);
  p.add(pg);
  cyl(pg, radius, radius * 0.72, 0.34, pool.mat(potColor, { roughness: 0.72 }));
  cyl(pg, radius * 0.88, radius * 0.88, 0.016, pool.mat('#3a3026', { roughness: 0.95 }), 0, 0.326);
  const stemH = tall ? 0.76 : 0.54;
  cyl(pg, 0.012, 0.02, stemH, pool.mat('#4e5d3a'), 0, 0.33);
  const count = tall ? 22 : 18;
  for (let i = 0; i < count; i++) {
    const a = i * 2.399;
    const h = stemH * 0.78 + (i % 7) * (tall ? 0.11 : 0.08);
    const rr = 0.05 + (i % 3) * (tall ? 0.085 : 0.065);
    const l = addMesh(
      pg,
      new THREE.SphereGeometry(tall ? 0.115 : 0.095, 9, 7),
      pool.mat(i % 3 === 0 ? '#3f6336' : i % 2 ? '#527846' : '#6b9157', { roughness: 0.74 }),
      Math.cos(a) * rr,
      h,
      Math.sin(a) * rr,
    );
    l.scale.set(1.18, 0.25, 0.62);
    l.rotation.set(0.38 * Math.sin(a), -a, 0.44);
  }
}

export function buildFurniture(
  ctx: BuildContext,
  g: THREE.Group,
  it: FurnitureItem,
  lv: LevelPlan,
): void {
  const { w, d, type } = it;
  const { pal, pool, density, night } = ctx;
  const wood = () =>
    pool.mat(pal.wood, {
      map: pal.grain,
      normalMap: pool.normalTexture('go_thang', 1.3),
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: pool.roughnessTexture('go_thang'),
      roughness: 1.0,
    });
  const metal = (m = 0.55, r = 0.35) => pool.mat(pal.metal, { metalness: m, roughness: r });
  const guard = ctx.isCurrent ?? (() => true);
  const isSpaceSaving = Boolean(ctx.spaceSaving);
  const isWarmFluted = hasFeature(pal.st, 'lam_song_tram');
  const warmLed = () =>
    pool.mat('#fff3d6', { emissive: '#ffcf86', emissiveIntensity: night ? 1.85 : 0.65, roughness: 0.3 });

  switch (type) {
    case 'sofa': {
      const f = fabricMat(ctx, pal.sofa);
      const a = fabricMat(ctx, pal.acc);
      if (isSpaceSaving) {
        const wm = wood();
        const legH = 0.16;
        // Tapered light-oak legs + lower side stretcher
        legs(g, w - 0.04, d - 0.04, legH, wm, 0.024);
        box(g, w - 0.1, 0.05, d - 0.1, wm, 0, legH - 0.01);
        // Taupe-grey seat base & backrest
        soft(g, w - 0.14, 0.18, d - 0.06, f, 0, legH + 0.02, 0.01, 0.05);
        soft(g, w - 0.14, 0.44, 0.16, f, 0, legH + 0.18, -d / 2 + 0.1, 0.05);
        // Bentwood curved armrests on both sides
        const armShape = new THREE.Shape();
        const ad = d - 0.06;
        armShape.moveTo(-ad / 2, 0);
        armShape.lineTo(ad / 2, 0);
        armShape.lineTo(ad / 2, 0.34);
        armShape.quadraticCurveTo(ad / 2, 0.46, ad / 2 - 0.14, 0.46);
        armShape.lineTo(-ad / 2 + 0.1, 0.46);
        armShape.quadraticCurveTo(-ad / 2, 0.46, -ad / 2, 0.34);
        armShape.closePath();
        const hole = new THREE.Path();
        hole.moveTo(-ad / 2 + 0.055, 0.055);
        hole.lineTo(ad / 2 - 0.055, 0.055);
        hole.lineTo(ad / 2 - 0.055, 0.32);
        hole.quadraticCurveTo(ad / 2 - 0.055, 0.4, ad / 2 - 0.13, 0.4);
        hole.lineTo(-ad / 2 + 0.11, 0.4);
        hole.quadraticCurveTo(-ad / 2 + 0.055, 0.4, -ad / 2 + 0.055, 0.32);
        hole.closePath();
        armShape.holes.push(hole);
        const armGeo = new THREE.ExtrudeGeometry(armShape, {
          depth: 0.048,
          bevelEnabled: true,
          bevelThickness: 0.008,
          bevelSize: 0.008,
          bevelSegments: 2,
        });
        armGeo.rotateY(Math.PI / 2);
        for (const s of [-1, 1]) {
          addMesh(g, armGeo, wm, s * (w / 2 - 0.045) - 0.024, legH, 0, true);
        }
        const n = Math.max(1, Math.round((w - 0.25) / 0.65));
        const sw = (w - 0.18) / n;
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + 0.09 + sw * (i + 0.5);
          soft(g, sw - 0.018, 0.13, d - 0.18, f, x, legH + 0.18, 0.08, 0.045);
          soft(g, sw - 0.04, 0.29, 0.12, f, x, legH + 0.3, -d / 2 + 0.23, 0.045);
        }
        for (const i of [-1, 1]) {
          soft(g, 0.32, 0.3, 0.085, a, i * Math.max(0.1, w / 2 - 0.34), legH + 0.31, -d / 2 + 0.33, 0.035).rotation.x =
            -0.18;
        }
        break;
      }
      const st = pal.st;
      const k = st.furniture.sofa;
      const wm = wood();
      const mm = metal(0.55, 0.38);
      const caneMat = pool.mat('#c69b5c', { map: pal.weave, roughness: 0.84 });
      const brassMat = pool.mat('#c69a4a', { metalness: 0.82, roughness: 0.26 });
      const yellowPillow = hasFeature(st, 'goi_vang') ? fabricMat(ctx, '#f2c233') : a;
      let seatTopY = 0.42;

      if (k === 'khung_go_thap') {
        // Japandi: very low straight wooden platform base + vertical wooden slat backrest rails
        const baseH = 0.09;
        legs(g, w - 0.06, d - 0.08, baseH, wm, 0.022);
        box(g, w, 0.06, d, wm, 0, baseH, 0);
        // Slatted wood back frame
        box(g, w, 0.036, 0.04, wm, 0, baseH + 0.56, -d / 2 + 0.025);
        const slats = Math.max(8, Math.round(w / 0.14));
        for (let i = 0; i <= slats; i++) {
          const sx = -w / 2 + 0.04 + (i * (w - 0.08)) / slats;
          box(g, 0.026, 0.52, 0.024, wm, sx, baseH + 0.05, -d / 2 + 0.025);
        }
        // Low straight cushions
        soft(g, w - 0.08, 0.15, d - 0.08, f, 0, baseH + 0.06, 0.02, 0.03);
        const n = Math.max(2, Math.round((w - 0.1) / 0.65));
        const sw = (w - 0.12) / n;
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + 0.06 + sw * (i + 0.5);
          soft(g, sw - 0.02, 0.34, 0.13, f, x, baseH + 0.2, -d / 2 + 0.13, 0.032).rotation.x = -0.14;
        }
        seatTopY = baseH + 0.21;
      } else if (k === 'khung_go_may') {
        // Indochine: clean dark wood frame + woven rattan cane side panels + plush cushions (NO carving/tufting)
        const legH = 0.15;
        legs(g, w - 0.08, d - 0.08, legH, wm, 0.028);
        box(g, w, 0.075, d, wm, 0, legH, 0);
        // Clean wood perimeter rails + cane weave panels on sides & back
        for (const s of [-1, 1]) {
          box(g, 0.055, 0.44, d - 0.04, wm, s * (w / 2 - 0.028), legH + 0.06, 0);
          box(g, 0.022, 0.32, d - 0.18, caneMat, s * (w / 2 - 0.028), legH + 0.12, 0);
        }
        box(g, w, 0.05, 0.055, wm, 0, legH + 0.64, -d / 2 + 0.028);
        box(g, w - 0.12, 0.46, 0.024, caneMat, 0, legH + 0.14, -d / 2 + 0.028);
        soft(g, w - 0.14, 0.16, d - 0.12, f, 0, legH + 0.075, 0.02, 0.045);
        const n = Math.max(2, Math.round((w - 0.2) / 0.62));
        const sw = (w - 0.18) / n;
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + 0.09 + sw * (i + 0.5);
          soft(g, sw - 0.02, 0.12, d - 0.16, f, x, legH + 0.21, 0.05, 0.04);
          soft(g, sw - 0.04, 0.36, 0.13, f, x, legH + 0.28, -d / 2 + 0.14, 0.042).rotation.x = -0.15;
        }
        seatTopY = legH + 0.33;
      } else if (k === 'module_huu_co') {
        // Wabi-sabi: floor-hugging organic irregular modular blocks with generous rounded bevels
        box(g, w - 0.12, 0.03, d - 0.12, pool.mat('#3a322a'), 0, 0, 0);
        const splits = [0.38, 0.34, 0.28];
        let cx = -w / 2;
        for (let i = 0; i < splits.length; i++) {
          const mw = w * splits[i];
          const md = d - (i === 1 ? 0.0 : i === 0 ? 0.06 : 0.1);
          const mh = i === 0 ? 0.3 : i === 1 ? 0.27 : 0.29;
          soft(g, mw + 0.02, mh, md, f, cx + mw / 2, 0.02, (i - 1) * 0.03, 0.11);
          // Organic curved back cushion slightly varied in height
          const bh = i === 1 ? 0.42 : 0.36;
          soft(g, mw + 0.01, bh, 0.22, f, cx + mw / 2, 0.22, -md / 2 + 0.11 + (i - 1) * 0.03, 0.095);
          cx += mw;
        }
        seatTopY = 0.32;
      } else if (k === 'xay_be') {
        // Mediterranean: built-in whitewashed masonry bench plinth + cobalt-blue seat & bolster cushions
        const masonry = pool.mat(pal.wall, {
          map: pool.texture(pal.wall, 'son_hieu_ung'),
          roughness: 0.94,
        });
        // Solid plastered masonry base & backrest + thick rounded side arms
        soft(g, w, 0.28, d, masonry, 0, 0, 0, 0.04);
        soft(g, w, 0.66, 0.2, masonry, 0, 0, -d / 2 + 0.1, 0.045);
        for (const s of [-1, 1]) {
          soft(g, 0.18, 0.5, d - 0.04, masonry, s * (w / 2 - 0.09), 0, 0.02, 0.045);
        }
        // Thick cobalt-blue fabric seat mattress & loose cushions
        soft(g, w - 0.38, 0.14, d - 0.22, f, 0, 0.28, 0.09, 0.045);
        const n = Math.max(2, Math.round((w - 0.42) / 0.64));
        const sw = (w - 0.42) / n;
        for (let i = 0; i < n; i++) {
          const x = -(w - 0.42) / 2 + sw * (i + 0.5);
          soft(g, sw - 0.025, 0.34, 0.13, f, x, 0.4, -d / 2 + 0.27, 0.045).rotation.x = -0.18;
        }
        // Cylindrical bolster cushions at each arm
        for (const s of [-1, 1]) {
          const bol = cyl(g, 0.08, 0.08, d - 0.34, f, s * (w / 2 - 0.27), 0.46, 0.08, 16);
          bol.rotation.x = Math.PI / 2;
        }
        seatTopY = 0.42;
      } else if (k === 'khung_may') {
        // Tropical: bent tubular rattan cane frame + vertical cane spindles + leaf-green cushions
        const legH = 0.16;
        legs(g, w - 0.06, d - 0.06, legH, caneMat, 0.024);
        // Bottom & top rattan hoop rails
        box(g, w, 0.045, d - 0.04, caneMat, 0, legH, 0);
        for (const s of [-1, 1]) {
          box(g, 0.036, 0.036, d - 0.06, caneMat, s * (w / 2 - 0.022), legH + 0.38, 0);
          for (let j = -2; j <= 2; j++) {
            cyl(g, 0.011, 0.011, 0.36, caneMat, s * (w / 2 - 0.022), legH + 0.04, j * ((d - 0.2) / 5), 8);
          }
        }
        box(g, w, 0.04, 0.04, caneMat, 0, legH + 0.58, -d / 2 + 0.024);
        const spindles = Math.max(8, Math.round(w / 0.16));
        for (let i = 0; i <= spindles; i++) {
          const sx = -w / 2 + 0.04 + (i * (w - 0.08)) / spindles;
          cyl(g, 0.011, 0.011, 0.56, caneMat, sx, legH + 0.04, -d / 2 + 0.024, 8);
        }
        soft(g, w - 0.1, 0.16, d - 0.1, f, 0, legH + 0.045, 0.02, 0.05);
        const n = Math.max(2, Math.round((w - 0.18) / 0.62));
        const sw = (w - 0.16) / n;
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + 0.08 + sw * (i + 0.5);
          soft(g, sw - 0.02, 0.38, 0.13, f, x, legH + 0.19, -d / 2 + 0.14, 0.045).rotation.x = -0.15;
        }
        seatTopY = legH + 0.21;
      } else if (k === 'chan_xien') {
        // Mid-century: retro crisp silhouette with outward-splayed tapered wooden legs
        const legH = 0.21;
        splayedLegs(g, w, d, legH, wm, 0.024, 0.011, 0.24, 0.11);
        box(g, w - 0.04, 0.055, d - 0.04, wm, 0, legH, 0);
        // Slim tapered retro armrests & angled back
        soft(g, w - 0.12, 0.16, d - 0.06, f, 0, legH + 0.055, 0.02, 0.04);
        const back = soft(g, w - 0.1, 0.44, 0.15, f, 0, legH + 0.14, -d / 2 + 0.09, 0.038);
        back.rotation.x = -0.1;
        for (const s of [-1, 1]) {
          soft(g, 0.11, 0.34, d - 0.06, f, s * (w / 2 - 0.06), legH + 0.055, 0.01, 0.032);
        }
        const n = Math.max(2, Math.round((w - 0.26) / 0.62));
        const sw = (w - 0.26) / n;
        for (let i = 0; i < n; i++) {
          const x = -(w - 0.26) / 2 + sw * (i + 0.5);
          soft(g, sw - 0.016, 0.12, d - 0.18, f, x, legH + 0.19, 0.06, 0.036);
          soft(g, sw - 0.03, 0.34, 0.12, f, x, legH + 0.28, -d / 2 + 0.22, 0.036).rotation.x = -0.16;
        }
        seatTopY = legH + 0.31;
      } else if (k === 'da_khung_thep') {
        // Industrial: exposed matte-black square steel tube frame + leather-sheen tan cushions
        const leatherMat = pool.mat(pal.sofa, {
          map: pool.texture(pal.sofa, 'da_fabric'),
          roughness: 0.44,
          metalness: 0.08,
        });
        const legH = 0.17;
        const tube = 0.034;
        // Exposed steel corner posts & perimeter sled frame
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            box(g, tube, sz < 0 ? 0.64 : 0.48, tube, mm, sx * (w / 2 - tube / 2), 0, sz * (d / 2 - tube / 2));
          }
          box(g, tube, tube, d, mm, sx * (w / 2 - tube / 2), legH, 0);
          box(g, tube, tube, d, mm, sx * (w / 2 - tube / 2), 0.48, 0);
          box(g, tube, tube, d, mm, sx * (w / 2 - tube / 2), 0.02, 0);
        }
        box(g, w, tube, tube, mm, 0, legH, d / 2 - tube / 2);
        box(g, w, tube, tube, mm, 0, legH, -d / 2 + tube / 2);
        box(g, w, tube, tube, mm, 0, 0.62, -d / 2 + tube / 2);
        // Boxy leather seat deck & stitched back cushions
        soft(g, w - 0.1, 0.17, d - 0.1, leatherMat, 0, legH + tube, 0.02, 0.028);
        const n = Math.max(2, Math.round((w - 0.18) / 0.64));
        const sw = (w - 0.12) / n;
        for (let i = 0; i < n; i++) {
          const x = -(w - 0.12) / 2 + sw * (i + 0.5);
          soft(g, sw - 0.02, 0.11, d - 0.18, leatherMat, x, legH + tube + 0.14, 0.06, 0.025);
          soft(g, sw - 0.025, 0.36, 0.14, leatherMat, x, legH + tube + 0.22, -d / 2 + 0.15, 0.032).rotation.x = -0.14;
        }
        seatTopY = legH + tube + 0.25;
      } else if (k === 'bo_tron') {
        // Pastel: plush pill-rounded curved barrel back & bulbous rounded bolster armrests
        const legH = 0.08;
        legs(g, w - 0.18, d - 0.18, legH, mm, 0.022);
        soft(g, w, 0.26, d, f, 0, legH, 0, 0.12);
        soft(g, w - 0.04, 0.52, 0.24, f, 0, legH + 0.16, -d / 2 + 0.13, 0.115);
        for (const s of [-1, 1]) {
          soft(g, 0.24, 0.42, d - 0.04, f, s * (w / 2 - 0.12), legH + 0.1, 0.01, 0.11);
        }
        const n = Math.max(2, Math.round((w - 0.36) / 0.62));
        const sw = (w - 0.42) / n;
        for (let i = 0; i < n; i++) {
          const x = -(w - 0.42) / 2 + sw * (i + 0.5);
          soft(g, sw - 0.015, 0.15, d - 0.22, f, x, legH + 0.2, 0.09, 0.07);
          soft(g, sw - 0.03, 0.34, 0.14, f, x, legH + 0.31, -d / 2 + 0.28, 0.068).rotation.x = -0.14;
        }
        seatTopY = legH + 0.35;
      } else if (k === 'vuong') {
        // Modern: sharp architectural boxy sofa, ultra-low recessed plinth, flat wide armrests
        const legH = 0.045;
        box(g, w - 0.12, legH, d - 0.12, pool.mat('#151618'), 0, 0, 0);
        soft(g, w, 0.22, d, f, 0, legH, 0, 0.012);
        soft(g, w, 0.46, 0.2, f, 0, legH + 0.2, -d / 2 + 0.1, 0.012);
        for (const s of [-1, 1]) {
          soft(g, 0.2, 0.34, d, f, s * (w / 2 - 0.1), legH + 0.2, 0, 0.012);
        }
        const n = Math.max(2, Math.round((w - 0.34) / 0.65));
        const sw = (w - 0.42) / n;
        for (let i = 0; i < n; i++) {
          const x = -(w - 0.42) / 2 + sw * (i + 0.5);
          soft(g, sw - 0.018, 0.14, d - 0.22, f, x, legH + 0.21, 0.1, 0.014);
          soft(g, sw - 0.03, 0.3, 0.14, f, x, legH + 0.34, -d / 2 + 0.26, 0.014).rotation.x = -0.12;
        }
        seatTopY = legH + 0.35;
      } else if (k === 'module_thap') {
        // Warm fluted luxury: wide low modular blocks + layered pillows + console tray
        const legH = 0.03;
        box(g, w - 0.08, legH, d - 0.08, pool.mat('#222'), 0, 0);
        soft(g, w, 0.2, d, f, 0, legH, 0, 0.05);
        soft(g, w, 0.48, 0.19, f, 0, legH + 0.18, -d / 2 + 0.1, 0.05);
        const n = Math.max(2, Math.round((w - 0.2) / 0.65));
        const sw = (w - 0.04) / n;
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + 0.02 + sw * (i + 0.5);
          soft(g, sw - 0.015, 0.14, d - 0.2, f, x, legH + 0.19, 0.09, 0.05);
          soft(g, sw - 0.04, 0.3, 0.13, f, x, legH + 0.32, -d / 2 + 0.25, 0.05);
        }
        if (hasFeature(st, 'lam_song_tram')) {
          const pCream = fabricMat(ctx, '#e6dfd5');
          const pDark = fabricMat(ctx, '#39383a');
          soft(g, 0.34, 0.33, 0.095, a, Math.max(0.12, w / 2 - 0.36), legH + 0.33, -d / 2 + 0.35, 0.04).rotation.x = -0.2;
          soft(g, 0.32, 0.31, 0.085, pCream, Math.max(0.12, w / 2 - 0.64), legH + 0.33, -d / 2 + 0.37, 0.038).rotation.x = -0.14;
          soft(g, 0.31, 0.29, 0.085, pDark, -Math.max(0.12, w / 2 - 0.38), legH + 0.32, -d / 2 + 0.35, 0.038).rotation.x = -0.18;
          box(g, 0.24, 0.045, d * 0.42, pool.mat(pal.acc, { roughness: 0.42 }), 0, legH + 0.32, 0.08);
        }
        seatTopY = legH + 0.33;
      } else {
        // Default `chan_go` (Scandinavian): soft rounded-square cushions + slim tapered oak legs
        const legH = 0.16;
        legs(g, w - 0.04, d - 0.04, legH, wm, 0.025);
        box(g, w - 0.08, 0.035, d - 0.08, wm, 0, legH - 0.015);
        soft(g, w, 0.18, d, f, 0, legH, 0, 0.055);
        soft(g, w, 0.46, 0.18, f, 0, legH + 0.17, -d / 2 + 0.1, 0.055);
        for (const s of [-1, 1]) {
          soft(g, 0.14, 0.28, d - 0.02, f, s * (w / 2 - 0.075), legH + 0.17, 0, 0.05);
        }
        const n = Math.max(2, Math.round((w - 0.3) / 0.64));
        const sw = (w - 0.32) / n;
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + 0.16 + sw * (i + 0.5);
          soft(g, sw - 0.016, 0.14, d - 0.2, f, x, legH + 0.18, 0.08, 0.052);
          soft(g, sw - 0.04, 0.32, 0.13, f, x, legH + 0.3, -d / 2 + 0.24, 0.052).rotation.x = -0.14;
        }
        seatTopY = legH + 0.32;
      }

      // Feature-driven accent pillows & brushed bronze/brass base trim
      if (!hasFeature(st, 'lam_song_tram')) {
        for (const s of [-1, 1]) {
          soft(
            g,
            0.34,
            0.32,
            0.09,
            s === 1 ? yellowPillow : a,
            s * Math.max(0.14, w / 2 - 0.38),
            seatTopY,
            -d / 2 + 0.35,
            0.042,
          ).rotation.x = -0.2;
        }
      }
      if (hasFeature(st, 'vien_dong')) {
        box(g, w + 0.01, 0.018, d + 0.01, brassMat, 0, 0.042, 0);
      }
      addContactShadow(g, pool, w + 0.24, d + 0.24, 0.42);
      break;
    }

    case 'coffee': {
      const k = pal.st.furniture.coffeeTable;
      const top = wood();
      const cnt = pool.mat(pal.counter, { roughness: 0.3 });
      if (isWarmFluted) {
        // Glossy dark veined marble round coffee table with black sculptural cylinder pedestal
        const r = Math.min(w, d) / 2;
        const darkMarble = pool.mat('#1e1d1e', {
          map: pool.texture('#1f1e20', 'da_van'),
          normalMap: pool.normalTexture('da_van', 0.8),
          normalScale: new THREE.Vector2(0.22, 0.22),
          roughnessMap: pool.roughnessTexture('da_van'),
          roughness: 0.45,
          metalness: 0.2,
        });
        cyl(g, r, r * 0.98, 0.042, darkMarble, 0, 0.34, 0, 44);
        cyl(g, r * 0.44, r * 0.52, 0.34, pool.mat('#181719', { roughness: 0.38, metalness: 0.26 }), 0, 0, 0, 28);
        cyl(g, r * 0.53, r * 0.53, 0.012, pool.mat('#9b8259', { metalness: 0.72, roughness: 0.28 }), 0, 0, 0, 28);
        addContactShadow(g, pool, r * 2.5, r * 2.5, 0.48);
        buildPropCluster(ctx, g, 0, 0.382, 0, Math.min(0.32, r * 0.95), 0, 3);
        break;
      }
      const fallback = new THREE.Group();
      g.add(fallback);
      if (k === 'doi_long_nhau') {
        const r1 = Math.min(w, d) * 0.34;
        const r2 = r1 * 0.72;
        cyl(fallback, r1, r1, 0.035, top, -w * 0.15, 0.36, -d * 0.08, 32);
        cyl(fallback, r1 * 0.85, r1 * 0.9, 0.36, metal(), -w * 0.15, 0, -d * 0.08, 16);
        cyl(fallback, r2, r2, 0.035, cnt, w * 0.18, 0.28, d * 0.14, 28);
        cyl(fallback, r2 * 0.85, r2 * 0.9, 0.28, metal(), w * 0.18, 0, d * 0.14, 16);
      } else if (k === 'vuong') {
        box(fallback, w * 0.92, 0.04, d * 0.92, top, 0, 0.35);
        legs(fallback, w * 0.88, d * 0.88, 0.35, metal(), 0.018);
        box(fallback, w * 0.78, 0.02, d * 0.78, cnt, 0, 0.13);
      } else {
        const r = Math.min(w, d) / 2;
        cyl(fallback, r, r, 0.05, top, 0, 0.34, 0, 36);
        cyl(fallback, r * 0.45, r * 0.55, 0.34, top);
      }
      addContactShadow(g, pool, w + 0.18, d + 0.18, 0.38);
      buildPropCluster(ctx, g, 0, 0.395, 0, Math.min(0.32, w * 0.48), 1, 3);
      attachGlbModel(
        g,
        fallback,
        k === 'tron'
          ? {
              id: 'coffee-round',
              url: MODEL_URLS.coffeeRound,
              w: Math.min(w, d),
              d: Math.min(w, d),
              h: 0.4,
              tintRole: 'wood',
              tintColor: pal.wood,
              tintStrength: 0.62,
            }
          : {
              id: 'coffee-rect',
              url: MODEL_URLS.coffeeRect,
              w,
              d,
              h: 0.39,
              autoRotate90: true,
              tintRole: 'wood',
              tintColor: pal.wood,
              tintStrength: 0.62,
            },
        guard,
      );
      break;
    }

    case 'tvunit': {
      const st = pal.st;
      const k = st.furniture.tvUnit;
      const m = wood();
      const y = k === 'treo_tuong' ? 0.28 : k === 'thap_chan_go' ? 0.18 : 0;
      const h = k === 'treo_tuong' ? 0.28 : 0.32;
      if (hasFeature(st, 'tu_chan_xien')) {
        splayedLegs(g, w - 0.04, d - 0.02, Math.max(0.18, y), m, 0.02, 0.01, 0.22, 0.08);
      } else if (k === 'thap_chan_go') {
        legs(g, w - 0.06, d - 0.04, 0.18, m, 0.02);
      }
      box(g, w, h, d - 0.02, m, 0, y, -0.01);
      frontPanels(ctx, g, w, h, d - 0.02, y, 3, m);
      if (hasFeature(st, 'vien_dong')) {
        box(g, w + 0.01, 0.014, d, pool.mat('#c69a4a', { metalness: 0.82, roughness: 0.26 }), 0, y + h, -0.006);
      }
      if (hasFeature(st, 'nan_go_manh')) {
        // Fine slim vertical wood slat accent panel behind TV
        const panelW = w * 0.92;
        const nS = Math.max(10, Math.round(panelW / 0.085));
        for (let i = 0; i <= nS; i++) {
          const sx = -panelW / 2 + (i * panelW) / nS;
          box(g, 0.024, 1.85, 0.022, m, sx, y + h + 0.02, -d / 2 + 0.012);
        }
      }
      const tw = Math.min(1.25, w * 0.85);
      box(g, tw, tw * 0.58, 0.035, pool.mat('#0d0e10', { roughness: 0.25, metalness: 0.2 }), 0, y + h + 0.25, -d / 2 + 0.038);
      if (hasFeature(st, 'ke_treo')) {
        // Minimalist floating wall shelf above TV
        box(g, w * 0.78, 0.032, 0.2, pool.mat(pal.metal, { roughness: 0.38, metalness: 0.35 }), 0, y + h + 1.18, -d / 2 + 0.1);
        buildPropCluster(ctx, g, 0, y + h + 1.212, -d / 2 + 0.11, w * 0.5, 2, 2);
      }
      addContactShadow(g, pool, w + 0.16, d + 0.18, 0.34);
      buildPropCluster(ctx, g, -w * 0.32, y + h, 0.02, 0.26, 4, 2);
      buildPropCluster(ctx, g, w * 0.32, y + h, 0.02, 0.22, 6, 2);
      break;
    }

    case 'console': {
      const st = pal.st;
      const m = wood();
      if (hasFeature(st, 'tu_chan_xien')) {
        // Mid-century angled-leg console sideboard
        splayedLegs(g, w - 0.04, d - 0.02, 0.22, m, 0.02, 0.01, 0.22, 0.09);
        box(g, w, 0.5, d - 0.02, m, 0, 0.22, -0.01);
        frontPanels(ctx, g, w, 0.5, d - 0.02, 0.22, 3, m);
      } else {
        box(g, w, 0.05, d, m, 0, 0.72);
        for (const i of [-1, 1]) box(g, 0.42, 0.72, d - 0.03, m, i * (w / 2 - 0.21), 0, -0.01);
        frontPanels(ctx, g, 0.42, 0.66, d - 0.02, 0.03, 1, m);
      }
      if (hasFeature(st, 'vien_dong')) {
        box(g, w + 0.01, 0.014, d + 0.01, pool.mat('#c69a4a', { metalness: 0.82, roughness: 0.26 }), 0, 0.72, 0);
      }
      addContactShadow(g, pool, w + 0.16, d + 0.18, 0.34);
      if (hasFeature(st, 'binh_gom') && hasFeature(st, 'canh_kho')) {
        buildDriedBranchVase(pool, g, w * 0.26, 0.77, 0.01, pal.wall, 0.95);
      } else {
        buildPropCluster(ctx, g, w * 0.24, 0.77, 0.02, Math.min(0.42, w * 0.42), 5, 3);
      }
      if (hasFeature(st, 'guong_cong')) {
        // Pastel: tall arched/curved decorative mirror with slim gold/blush frame
        const mw = 0.54;
        const mh = 1.04;
        const mx = -0.18;
        const mz = -d / 2 + 0.025;
        const archMat = pool.mat('#dfbf92', { metalness: 0.65, roughness: 0.28 });
        const glassMat = pool.mat('#d7e6ea', { metalness: 0.45, roughness: 0.06, emissive: '#9db4bc', emissiveIntensity: 0.22 });
        const ms = new THREE.Shape();
        ms.moveTo(-mw / 2, 0);
        ms.lineTo(mw / 2, 0);
        ms.lineTo(mw / 2, mh - mw / 2);
        ms.absarc(0, mh - mw / 2, mw / 2, 0, Math.PI, false);
        ms.closePath();
        addMesh(g, new THREE.ExtrudeGeometry(ms, { depth: 0.022, bevelEnabled: false }), archMat, mx, 0.82, mz - 0.01, false);
        const gi = new THREE.Shape();
        const pad = 0.025;
        gi.moveTo(-mw / 2 + pad, pad);
        gi.lineTo(mw / 2 - pad, pad);
        gi.lineTo(mw / 2 - pad, mh - mw / 2);
        gi.absarc(0, mh - mw / 2, mw / 2 - pad, 0, Math.PI, false);
        gi.closePath();
        addMesh(g, new THREE.ExtrudeGeometry(gi, { depth: 0.008, bevelEnabled: false }), glassMat, mx, 0.82, mz + 0.014, false);
      } else {
        const mr = addMesh(
          g,
          new THREE.CircleGeometry(0.3, 40),
          pool.mat('#cfdde2', { metalness: 0.4, roughness: 0.08, emissive: '#6f858e', emissiveIntensity: 0.3 }),
          -0.2,
          1.25,
          -d / 2 + 0.02,
          false,
        );
        addMesh(g, new THREE.TorusGeometry(0.3, 0.018, 8, 48), metal(), mr.position.x, 1.25, mr.position.z, false);
      }
      cyl(g, 0.18, 0.18, 0.42, fabricMat(ctx, pal.sofa), -0.2, 0, d / 2 + 0.05);
      break;
    }

    case 'desk': {
      const m = wood();
      box(g, w, 0.04, d, m, 0, 0.72);
      legs(g, w, d, 0.72, metal());
      box(g, 0.55, 0.34, 0.03, pool.mat('#14161a', { roughness: 0.25 }), 0, 0.86, -d / 2 + 0.12);
      box(g, 0.08, 0.1, 0.08, metal(), 0, 0.76, -d / 2 + 0.12);
      chair(ctx, g, 0, d / 2 + 0.1, Math.PI);
      break;
    }

    case 'dining': {
      const k = pal.st.furniture.diningTable;
      const th = Math.max(0.6, d - 0.62);
      const m = wood();
      if (isWarmFluted) {
        // Oval dark veined marble dining table with sculpted fluted pedestals & curved upholstered chairs
        const darkMarble = pool.mat('#1e1d1e', {
          map: pool.texture('#1f1e20', 'da_van'),
          normalMap: pool.normalTexture('da_van', 0.8),
          normalScale: new THREE.Vector2(0.22, 0.22),
          roughnessMap: pool.roughnessTexture('da_van'),
          roughness: 0.45,
          metalness: 0.18,
        });
        const top = cyl(g, 0.5, 0.5, 0.044, darkMarble, 0, 0.72, 0, 44);
        top.scale.set(w, 1, th);
        const pedMat = pool.mat('#1d1c1d', { roughness: 0.36, metalness: 0.22 });
        const collarMat = pool.mat('#9b8259', { metalness: 0.72, roughness: 0.3 });
        for (const i of [-1, 1]) {
          cyl(g, 0.092, 0.115, 0.72, pedMat, i * w * 0.26, 0, 0, 22);
          cyl(g, 0.122, 0.122, 0.012, collarMat, i * w * 0.26, 0, 0, 22);
        }
        const places: [number, number, number, string][] = [
          [-w * 0.22, -th / 2 - 0.14, 0, pal.acc],
          [w * 0.22, -th / 2 - 0.14, 0, pal.sofa],
          [-w * 0.22, th / 2 + 0.14, Math.PI, pal.sofa],
          [w * 0.22, th / 2 + 0.14, Math.PI, pal.acc],
        ];
        for (const [cx, cz, fa, col] of places) {
          sculptedUpholsteredChair(ctx, g, cx, cz, fa, col);
        }
        addContactShadow(g, pool, w + 0.55, d + 0.55, 0.5);
        buildPropCluster(ctx, g, 0, 0.764, 0, Math.min(0.36, w * 0.32), 2, 3);
        break;
      }
      if (k === 'tron') {
        const r = Math.min(w, th) / 2;
        const tableFallback = new THREE.Group();
        g.add(tableFallback);
        cyl(tableFallback, r, r, 0.045, m, 0, 0.72, 0, 36);
        cyl(tableFallback, r * 0.14, r * 0.28, 0.72, m, 0, 0, 0, 20);
        attachGlbModel(
          g,
          tableFallback,
          {
            id: 'dining-round',
            url: MODEL_URLS.diningRound,
            w: r * 2,
            d: r * 2,
            h: 0.765,
            tintRole: 'wood',
            tintColor: pal.wood,
            tintStrength: 0.6,
          },
          guard,
        );
        for (const [cx, cz, fa] of [
          [0, -r - 0.12, 0],
          [0, r + 0.12, Math.PI],
          [-r - 0.12, 0, Math.PI / 2],
          [r + 0.12, 0, -Math.PI / 2],
        ]) {
          chair(ctx, g, cx, cz, fa);
        }
      } else if (k === 'oval') {
        const top = cyl(g, 0.5, 0.5, 0.045, m, 0, 0.72, 0, 36);
        top.scale.set(w, 1, th);
        for (const i of [-1, 1]) cyl(g, 0.04, 0.06, 0.72, m, i * w * 0.26, 0, 0, 16);
        for (const i of [-1, 1]) {
          chair(ctx, g, i * w * 0.22, -th / 2 - 0.1, 0);
          chair(ctx, g, i * w * 0.22, th / 2 + 0.1, Math.PI);
        }
      } else {
        soft(g, w, 0.045, th, m, 0, 0.72, 0, 0.015);
        legs(g, w - 0.1, th - 0.1, 0.73, m, 0.032);
        for (const i of [-1, 1]) {
          chair(ctx, g, i * w * 0.23, -th / 2 - 0.1, 0);
          chair(ctx, g, i * w * 0.23, th / 2 + 0.1, Math.PI);
        }
      }
      addContactShadow(g, pool, w + 0.45, d + 0.45, 0.4);
      buildPropCluster(ctx, g, 0, 0.765, 0, Math.min(0.32, w * 0.3), 2, 2);
      break;
    }

    case 'bed': {
      const k = pal.st.furniture.bed;
      const m = wood();
      const f = fabricMat(ctx, pal.sofa);
      const white = fabricMat(ctx, '#f4f1ea');
      const baseY = k === 'bet_thap' ? 0.01 : 0.08;
      const baseH = k === 'bet_thap' ? 0.16 : 0.22;
      if (k === 'khung_go') {
        legs(g, w, d, 0.14, m, 0.03);
        box(g, w + 0.04, 0.18, d + 0.04, m, 0, 0.14);
      } else {
        soft(g, w, baseH, d, m, 0, baseY, 0, 0.025);
      }
      const hdH = k === 'bet_thap' ? 0.48 : 0.92;
      if (k === 'dau_may') {
        box(g, w + 0.04, hdH, 0.05, m, 0, 0.22, -d / 2 + 0.025);
        box(g, w - 0.08, hdH - 0.14, 0.06, pool.mat('#c79b5c', { map: pal.weave }), 0, 0.28, -d / 2 + 0.03);
      } else if (k === 'khung_go') {
        box(g, w + 0.06, 0.06, 0.06, m, 0, 0.22 + hdH, -d / 2 + 0.03);
        for (let i = -4; i <= 4; i++) box(g, 0.05, hdH, 0.03, m, i * (w * 0.1), 0.22, -d / 2 + 0.03);
      } else if (k === 'dau_boc_nem') {
        for (let i = 0; i < 4; i++) {
          soft(
            g,
            (w + 0.04) / 4 - 0.01,
            hdH,
            0.1,
            f,
            -(w + 0.04) / 2 + ((w + 0.04) / 4) * (i + 0.5),
            0.2,
            -d / 2 + 0.05,
            0.04,
          );
        }
      } else {
        soft(g, w + 0.04, hdH, 0.08, m, 0, 0.14, -d / 2 + 0.04, 0.025);
      }
      const matY = baseY + baseH - 0.02;
      if (isWarmFluted) {
        // Signature white fluted + walnut fluted full-height accent wall with warm LED cove behind bed
        flutedFeatureWall(ctx, g, Math.max(w + 0.85, 2.35), (lv.ceil || 3) - 0.08, -d / 2, true);
        // Upholstered taupe bed base & terracotta accent pillows
        soft(g, w, 0.26, d, f, 0, 0.01, 0, 0.03);
      }
      if (isSpaceSaving) {
        // Murphy / fold-up wall-bed surround using active style wood, counter & metal palette
        const H = (lv.ceil || 3) - 0.08;
        const unitD = 0.42;
        const zBack = -d / 2;
        const sideW = 0.04;
        const cabMat = pool.mat(pal.counter, { roughness: 0.28, metalness: 0.04 });
        const led = warmLed();
        // Recessed backdrop panel tinted by active style wall color
        roundedPanel(g, w + 0.14, H - 0.04, 0.018, 0.12, pool.mat(pal.wall, { roughness: 0.92 }), 0, 0, zBack + 0.002);
        // Side vertical wood cheeks framing the Murphy bed unit
        for (const s of [-1, 1]) {
          box(g, sideW, H, unitD, m, s * (w / 2 + sideW / 2), 0, zBack + unitD / 2);
          // Fold-down hinge plate detailing along inner sides of bed base
          box(g, 0.014, 0.14, 0.12, metal(0.7, 0.3), s * (w / 2 + 0.004), baseY + 0.08, zBack + unitD + 0.08);
        }
        // Headboard niche back panel + wood shelf + warm LED strip
        box(g, w, 1.05, 0.03, m, 0, 0.14, zBack + 0.025);
        box(g, w, 0.035, 0.24, m, 0, 1.12, zBack + 0.14);
        box(g, w - 0.08, 0.016, 0.02, led, 0, 1.88, zBack + unitD - 0.06);
        // Overhead closed cabinets matching active style counter/cabinet finish
        const cabH = Math.max(0.32, H - 1.9);
        box(g, w, cabH, unitD - 0.02, cabMat, 0, 1.9, zBack + unitD / 2 - 0.01);
        box(g, w + sideW * 2, 0.035, unitD, m, 0, H - 0.035, zBack + unitD / 2);
        frontPanels(ctx, g, w, cabH - 0.04, unitD - 0.02, 1.9, Math.max(2, Math.round(w / 0.45)), cabMat, 'phang');
      }
      soft(g, w - 0.08, 0.22, d - 0.14, white, 0, matY, 0.04, 0.07);
      soft(g, w - 0.04, 0.09, d * 0.62, f, 0, matY + 0.18, d * 0.17, 0.04);
      soft(g, w - 0.02, 0.04, 0.45, fabricMat(ctx, pal.acc), 0, matY + 0.25, d * 0.3, 0.015);
      for (const i of [-1, 1]) soft(g, w * 0.38, 0.15, 0.4, white, i * w * 0.23, matY + 0.21, -d / 2 + 0.36, 0.07);
      if (isWarmFluted) {
        for (const i of [-1, 1]) soft(g, 0.34, 0.26, 0.09, fabricMat(ctx, pal.acc), i * 0.26, matY + 0.21, -d / 2 + 0.56, 0.04);
      }
      addContactShadow(g, pool, w + 0.28, d + 0.24, 0.44);
      break;
    }

    case 'nightstand': {
      const m = wood();
      legs(g, w, d, 0.14, metal(), 0.015);
      box(g, w, 0.32, d, m, 0, 0.14);
      frontPanels(ctx, g, w, 0.32, d, 0.14, 1, m);
      cyl(g, 0.015, 0.05, 0.2, metal(), 0, 0.46);
      cyl(
        g,
        0.08,
        0.13,
        0.16,
        pool.mat('#fff3da', { emissive: '#ffcf82', emissiveIntensity: night ? 1.35 : 0.2 }),
        0,
        0.64,
      );
      addContactShadow(g, pool, w + 0.14, d + 0.14, 0.34);
      if (density === 'nhieu' && w >= 0.42) {
        buildPropCluster(ctx, g, w * 0.26, 0.46, 0.06, 0.12, 7, 1);
      }
      break;
    }

    case 'wardrobe': {
      const h = (lv.ceil || 3) - 0.35;
      const m = wood();
      const wk = pal.st.furniture.wardrobe;
      box(g, w, h, d - 0.04, m, 0, 0, -0.02);
      if (wk === 'canh_kinh') {
        for (let y = 0.45; y < h; y += 0.45) box(g, w - 0.04, 0.025, d - 0.08, m, 0, y, -0.02);
      }
      const doorM = wk === 'canh_may' ? pool.mat('#c79b5c', { map: pal.weave }) : pool.mat(pal.counter);
      frontPanels(ctx, g, w, h, d - 0.02, 0, Math.max(2, Math.round(w / 0.45)), doorM, wk === 'canh_may' ? 'phang' : wk);
      addContactShadow(g, pool, w + 0.16, d + 0.18, 0.36);
      break;
    }

    case 'shoecab': {
      const h = (lv.ceil || 3) - 0.3;
      const m = wood();
      const n = Math.max(2, Math.round(w / 0.45));
      if (isWarmFluted) {
        // Walnut lower sideboard + white veined marble top/backsplash + fluted greige upper cabinet + LED + decor props
        const greige = pool.mat('#d6cec4', { roughness: 0.52 });
        const whiteMarble = pool.mat('#eeebe4', {
          map: pool.texture('#eeeae3', 'da_van'),
          roughness: 0.2,
          metalness: 0.05,
        });
        box(g, w, 0.07, d - 0.06, pool.mat('#222021'), 0, 0, -0.03);
        box(g, w, 0.88, d - 0.02, m, 0, 0.07, -0.01);
        frontPanels(ctx, g, w, 0.88, d - 0.02, 0.07, n, m, 'phang');
        box(g, w, 0.032, d + 0.02, whiteMarble, 0, 0.95);
        box(g, w, 0.65, 0.014, whiteMarble, 0, 0.982, -d / 2 + 0.007);
        const upper = new THREE.Group();
        upper.position.z = -d * 0.1;
        g.add(upper);
        const uh = Math.max(0.45, h - 1.62);
        box(upper, w, uh, d * 0.8, greige, 0, 1.62, 0);
        frontPanels(ctx, upper, w, uh, d * 0.8, 1.62, n, greige, 'nan_go');
        box(upper, w - 0.06, 0.014, 0.026, warmLed(), 0, 1.606, d * 0.15);
        addContactShadow(g, pool, w + 0.2, d + 0.2, 0.42);
        buildPropCluster(ctx, g, 0, 0.982, 0.02, Math.min(w * 0.68, 0.85), 3, 4);
        break;
      }
      box(g, w, 0.9, d - 0.02, m, 0, 0.15, -0.01);
      frontPanels(ctx, g, w, 0.9, d - 0.02, 0.15, 4, m);
      box(g, w, 0.02, d, pool.mat(pal.counter, { roughness: 0.3 }), 0, 1.05);
      const upper = new THREE.Group();
      upper.position.z = -d * 0.1;
      g.add(upper);
      box(upper, w, Math.max(0.2, h - 1.6), d * 0.8, m, 0, 1.6, 0);
      frontPanels(ctx, upper, w, Math.max(0.2, h - 1.6), d * 0.8, 1.6, 4, pool.mat(pal.counter));
      addContactShadow(g, pool, w + 0.18, d + 0.18, 0.36);
      buildPropCluster(ctx, g, 0, 1.07, 0.02, Math.min(w * 0.62, 0.72), 3, 3);
      break;
    }

    case 'fridge': {
      if (isWarmFluted) {
        // Champagne/taupe fridge + stacked black oven/microwave inside full-height greige cabinet surround
        const H = (lv.ceil || 3) - 0.08;
        const greige = pool.mat('#d6cec4', { roughness: 0.45 });
        const champ = pool.mat('#b9aa9a', { metalness: 0.48, roughness: 0.24 });
        const blk = pool.mat('#19191b', { metalness: 0.5, roughness: 0.18 });
        for (const s of [-1, 1]) box(g, 0.032, H, d, greige, s * (w / 2 - 0.016), 0, 0);
        box(g, w, 0.035, d, greige, 0, H - 0.035, 0);
        const fw = w - 0.08;
        box(g, fw, 1.84, d - 0.03, champ, 0, 0, -0.012);
        for (const [y, h] of [
          [0.02, 0.62],
          [0.66, 1.16],
        ]) {
          box(g, fw - 0.01, h, 0.022, champ, 0, y, d / 2 - 0.012);
          box(g, 0.014, h * 0.42, 0.022, blk, -fw / 2 + 0.05, y + h * 0.28, d / 2 + 0.01);
        }
        // Overhead greige cabinet up to ceiling
        if (H - 1.88 > 0.2) {
          box(g, fw, H - 1.9, d - 0.02, greige, 0, 1.86, -0.01);
          frontPanels(ctx, g, fw, H - 1.9, d - 0.02, 1.86, 2, greige, 'phang');
        }
        break;
      }
      const m = pool.mat('#c9ccce', { metalness: 0.35, roughness: 0.32 });
      box(g, w, 1.8, d - 0.03, m, 0, 0, -0.015);
      for (const [y, h] of [
        [0.02, 0.62],
        [0.66, 1.12],
      ]) {
        box(g, w - 0.01, h, 0.02, m, 0, y, d / 2 - 0.015);
        box(g, 0.022, h * 0.5, 0.025, metal(), -w / 2 + 0.07, y + h * 0.25, d / 2 + 0.01);
      }
      break;
    }

    case 'counter': {
      const H = lv.ceil || 3;
      const m = wood();
      const n = Math.max(2, Math.round(w / 0.55));
      const kk = pal.st.furniture.kitchenCabinet;
      const cntMat = pool.mat(isWarmFluted ? '#ece8e1' : pal.counter, {
        map: pal.cntTex,
        roughness: pal.st.materials.counter === 'be_tong' ? 0.85 : pal.st.materials.counter === 'go' ? 0.55 : 0.24,
      });
      box(g, w, 0.08, d - 0.08, pool.mat('#222'), 0, 0, -0.04);
      box(g, w, 0.74, d - 0.02, m, 0, 0.08, -0.01);
      frontPanels(ctx, g, w, 0.74, d - 0.02, 0.08, n, m, isWarmFluted ? 'phang' : kk);
      box(g, w, 0.04, d + 0.02, cntMat, 0, 0.82);

      if (isWarmFluted) {
        // White marble veined backsplash + warm LED wash + fluted greige 2-tier upper cabinets + decor
        const whiteMarble = pool.mat('#eeeae3', {
          map: pool.texture('#eeeae3', 'da_van'),
          roughness: 0.18,
          metalness: 0.04,
        });
        box(g, w, 0.66, 0.016, whiteMarble, 0, 0.86, -d / 2 + 0.008);
        const upper = new THREE.Group();
        upper.position.z = -d / 2 + 0.175;
        g.add(upper);
        const greige = pool.mat('#d6cec4', { roughness: 0.52 });
        const t1H = 0.74;
        const t2H = Math.max(0.2, H - 1.52 - t1H - 0.06);
        box(upper, w, t1H, 0.34, greige, 0, 1.52, 0);
        // Subtle fluted panels on upper tier 1
        frontPanels(ctx, upper, w, t1H, 0.34, 1.52, n, greige, 'nan_go');
        box(upper, w, t2H, 0.35, greige, 0, 1.52 + t1H + 0.012, 0.005);
        frontPanels(ctx, upper, w, t2H, 0.35, 1.52 + t1H + 0.012, n, greige, 'phang');
        box(upper, w - 0.06, 0.014, 0.028, warmLed(), 0, 1.506, 0.08).userData.ledStrip = true;
        // Soft warm wall wash onto marble backsplash
        const wash = new THREE.Mesh(
          new THREE.PlaneGeometry(w - 0.1, 0.44),
          pool.mat('#ffffff', {
            map: pool.glowStripTex(),
            transparent: true,
            opacity: night ? 0.65 : 0.36,
            emissive: '#ffcf86',
            emissiveIntensity: night ? 0.9 : 0.35,
            depthWrite: false,
            roughness: 1,
          }),
        );
        wash.position.set(0, 1.28, -d / 2 + 0.026);
        wash.renderOrder = 2;
        wash.userData.ledWash = true;
        g.add(wash);
        if (w > 1.2) buildPropCluster(ctx, g, w * 0.32, 0.86, -d * 0.12, 0.28, 3, 2);
        break;
      }

      if (hasFeature(pal.st, 'gach_men_xanh')) {
        const blueTileTex = pool.texture(pal.sofa, 'gach_men_xanh');
        blueTileTex.repeat.set(Math.max(1, Math.round(w * 1.8)), 1.2);
        box(g, w, 0.66, 0.016, pool.mat('#ffffff', { map: blueTileTex, roughness: 0.24 }), 0, 0.86, -d / 2 + 0.008);
      } else {
        box(g, w, 0.66, 0.015, pool.mat(pal.tile, { map: pal.tiles, roughness: 0.35 }), 0, 0.86, -d / 2 + 0.008);
      }
      if (hasFeature(pal.st, 'vien_dong')) {
        box(g, w, 0.016, 0.022, pool.mat('#c69a4a', { metalness: 0.82, roughness: 0.26 }), 0, 0.81, d / 2 + 0.006);
      }

      // Fixed: wrap upper cabinet and panels inside dedicated group
      const upper = new THREE.Group();
      upper.position.z = -d / 2 + 0.165;
      g.add(upper);
      const u = pool.mat(pal.counter);
      box(upper, w, 0.75, 0.33, u, 0, 1.52, 0);
      frontPanels(ctx, upper, w, 0.75, 0.33, 1.52, n, u, kk);
      box(upper, w, Math.max(0.1, H - 2.27 - 0.05), 0.33, m, 0, 2.27, 0);
      break;
    }

    case 'sink': {
      const s = pool.mat('#aeb4b8', { metalness: 0.8, roughness: 0.28 });
      box(g, w, 0.012, d, s, 0, 0.86);
      for (const i of [-1, 1]) {
        box(g, w * 0.4, 0.004, d * 0.68, pool.mat('#6d7377', { metalness: 0.7, roughness: 0.4 }), i * w * 0.23, 0.872, 0.02);
      }
      cyl(g, 0.018, 0.022, 0.28, s, 0, 0.87, -d / 2 + 0.04);
      box(g, 0.025, 0.025, 0.2, s, 0, 1.13, -d / 2 + 0.13);
      break;
    }

    case 'stove': {
      box(g, w, 0.015, d, pool.mat('#0c0c0e', { roughness: 0.15 }), 0, 0.86);
      for (const i of [-1, 1]) {
        addMesh(g, new THREE.TorusGeometry(0.09, 0.006, 8, 32), pool.mat('#888'), i * w * 0.23, 0.877, 0, false).rotation.x =
          Math.PI / 2;
      }
      box(g, w, 0.12, 0.45, metal(0.65, 0.35), 0, 1.52, -0.02);
      break;
    }

    case 'basin': {
      const m = wood();
      if (isWarmFluted) {
        // Curved floating walnut vanity + thick white veined-marble integrated basin + backlit circular LED mirror
        soft(g, w, 0.42, d - 0.04, m, 0, 0.4, -0.02, 0.06);
        frontPanels(ctx, g, w - 0.06, 0.36, d - 0.03, 0.43, 2, m, 'phang');
        soft(g, w + 0.02, 0.14, d + 0.02, pool.mat('#edeae4', { map: pal.cntTex, roughness: 0.18 }), 0, 0.79, 0, 0.04);
        cyl(g, 0.014, 0.018, 0.24, pool.mat('#1d1d1f', { metalness: 0.65, roughness: 0.3 }), 0, 0.92, -d / 2 + 0.07);
        // Backlit circular LED mirror halo
        const mR = Math.min(0.42, w * 0.46);
        addMesh(g, new THREE.CircleGeometry(mR + 0.025, 44), warmLed(), 0, 1.52, -d / 2 + 0.012, false);
        addMesh(
          g,
          new THREE.CircleGeometry(mR, 44),
          pool.mat('#d2dfe4', { metalness: 0.5, roughness: 0.06, emissive: '#6f858e', emissiveIntensity: 0.25 }),
          0,
          1.52,
          -d / 2 + 0.02,
          false,
        );
        break;
      }
      box(g, w, 0.4, d - 0.05, m, 0, 0.42, -0.025);
      frontPanels(ctx, g, w, 0.4, d - 0.05, 0.42, 2, m);
      box(g, w, 0.04, d, pool.mat(pal.counter, { roughness: 0.3 }), 0, 0.82);
      soft(g, w * 0.6, 0.12, d * 0.7, pool.mat('#fafafa', { roughness: 0.2 }), 0, 0.86, 0.02, 0.04);
      cyl(g, 0.015, 0.02, 0.24, metal(0.85, 0.25), 0, 0.86, -d / 2 + 0.06);
      box(
        g,
        w * 0.95,
        0.75,
        0.025,
        pool.mat('#c8dbe2', { metalness: 0.45, roughness: 0.08, emissive: '#6f858e', emissiveIntensity: 0.35 }),
        0,
        1.15,
        -d / 2 + 0.015,
      );
      break;
    }

    case 'toilet': {
      const m = pool.mat('#fbfbfa', { roughness: 0.18 });
      soft(g, w * 0.95, 0.42, 0.19, m, 0, 0.36, -d / 2 + 0.1, 0.04);
      const b = cyl(g, w * 0.45, w * 0.3, 0.38, m, 0, 0, 0.06);
      b.scale.z = 1.35;
      const s = cyl(g, w * 0.47, w * 0.47, 0.04, m, 0, 0.38, 0.07);
      s.scale.z = 1.35;
      break;
    }

    case 'shower': {
      const gl = pool.mat('#bfe0e8', { transparent: true, opacity: 0.24, roughness: 0.05, depthWrite: false });
      const me = metal(0.75, 0.32);
      const wcTrayCol = `#${new THREE.Color(pal.tile).lerp(new THREE.Color('#f4f2ee'), 0.58).getHexString()}`;
      box(g, w, 0.012, d, pool.mat(wcTrayCol, { map: pal.tiles, roughness: 0.4 }), 0, 0.012);
      box(g, 0.012, 1.95, d * 0.55, gl, -w / 2, 0.03, -d * 0.22).castShadow = false;
      box(g, 0.02, 1.98, 0.02, me, -w / 2, 0.02, d * 0.05);
      if (isWarmFluted) {
        // Matte black top shower rail & recessed illuminated LED shower niche
        box(g, w, 0.022, 0.022, me, 0, 1.98, d * 0.05);
        box(g, w * 0.65, 0.022, 0.08, warmLed(), 0, 1.36, -d / 2 + 0.04);
        box(g, w * 0.68, 0.025, 0.1, pool.mat(pal.tile, { roughness: 0.4 }), 0, 1.04, -d / 2 + 0.05);
      }
      cyl(g, 0.012, 0.012, 1.6, me, 0, 0.7, -d / 2 + 0.05);
      cyl(g, 0.13, 0.13, 0.025, me, 0, 2.25, -d / 2 + 0.22);
      box(g, 0.02, 0.02, 0.2, me, 0, 2.27, -d / 2 + 0.12);
      break;
    }

    case 'washer': {
      box(g, w, 0.85, d, pool.mat('#f1f2f3', { roughness: 0.3 }));
      addMesh(g, new THREE.TorusGeometry(w * 0.28, 0.03, 10, 40), pool.mat('#9aa0a6', { metalness: 0.75 }), 0, 0.42, d / 2 + 0.01);
      addMesh(g, new THREE.CircleGeometry(w * 0.27, 40), pool.mat('#26333d', { roughness: 0.15 }), 0, 0.42, d / 2 + 0.006, false);
      break;
    }

    case 'acunit': {
      box(g, w, 0.55, d, pool.mat('#e8e8e4'));
      addMesh(g, new THREE.TorusGeometry(0.2, 0.012, 8, 40), pool.mat('#666'), -w * 0.12, 0.38, d / 2 + 0.008, false);
      break;
    }

    case 'stair': {
      const H = (lv.ceil || 3) + SLAB_THICK;
      const m = wood();
      const rail = metal(0.6, 0.35);
      const dir = it.dir || 'straight';
      if (dir === 'u') {
        const n = 7;
        const hw = w / 2 - 0.04;
        const ld = d * 0.72;
        const stD = ld / n;
        const sh = H / (2 * n + 1);
        for (let i = 0; i < n; i++) box(g, hw, sh * (i + 1), stD, m, -w / 4, 0, -d / 2 + stD * (i + 0.5));
        box(g, w, sh * (n + 1), d - ld, m, 0, 0, d / 2 - (d - ld) / 2);
        for (let i = 0; i < n; i++) box(g, hw, sh * (n + 2 + i), stD, m, w / 4, 0, d / 2 - (d - ld) - stD * (i + 0.5));
        // Central handrail posts
        cyl(g, 0.015, 0.015, 0.9, rail, 0, 0, -d / 2 + 0.1);
        cyl(g, 0.015, 0.015, 0.9, rail, 0, sh * (n + 1), d / 2 - (d - ld));
        cyl(g, 0.015, 0.015, 0.9, rail, 0, H, -d / 2 + 0.1);
      } else if (dir === 'l') {
        const n = 7;
        const sh = H / (2 * n);
        const stD = d / 2 / n;
        const stW = w / 2 / n;
        for (let i = 0; i < n; i++) box(g, w / 2, sh * (i + 1), stD, m, -w / 4, 0, -d / 2 + stD * (i + 0.5));
        box(g, w / 2, sh * n, d / 2, m, -w / 4, 0, d / 4);
        for (let i = 0; i < n; i++) box(g, stW, sh * (n + 1 + i), d / 2, m, stW * (i + 0.5), 0, d / 4);
        // Inner turn post
        cyl(g, 0.015, 0.015, 0.9, rail, 0, sh * n, 0);
        cyl(g, 0.015, 0.015, 0.9, rail, w / 2 - 0.03, H, 0);
      } else {
        const n = 14;
        const stD = d / n;
        const sh = H / n;
        for (let i = 0; i < n; i++) box(g, w - 0.06, sh * (i + 1), stD, m, 0, 0, -d / 2 + stD * (i + 0.5));
        for (const s of [-1, 1]) {
          cyl(g, 0.015, 0.015, 0.9, rail, s * (w / 2 - 0.03), 0, -d / 2 + 0.1);
          cyl(g, 0.015, 0.015, 0.9, rail, s * (w / 2 - 0.03), H, d / 2 - 0.1);
          const bar = box(g, 0.03, 0.03, Math.hypot(d, H), rail, s * (w / 2 - 0.03), H / 2 + 0.9, 0);
          bar.rotation.x = -Math.atan2(H, d);
        }
      }
      break;
    }

    case 'bar': {
      const m = wood();
      const td = Math.min(0.6, d - 0.4);
      const z = -d / 2 + td / 2;
      soft(g, w, 0.04, td, m, 0, 0.72, z, 0.012);
      for (const i of [-1, 1]) {
        box(g, 0.04, 0.72, td - 0.1, m, i * (w / 2 - 0.08), 0, z);
        chair(ctx, g, i * w * 0.23, -d / 2 + td + 0.16, Math.PI);
      }
      addContactShadow(g, pool, w + 0.25, d + 0.25, 0.36);
      buildPropCluster(ctx, g, 0, 0.76, z - 0.04, Math.min(0.32, w * 0.42), 1, 3);
      break;
    }

    case 'shelf': {
      if (density === 'it') return;
      const m = wood();
      const tallShelf = isSpaceSaving || isWarmFluted;
      const h = tallShelf ? (lv.ceil || 3) - 0.08 : 1.9;
      for (const i of [-1, 1]) box(g, 0.03, h, d, m, i * (w / 2 - 0.015));
      box(g, w, h, 0.012, pool.mat(isWarmFluted ? '#593d2b' : pal.wall), 0, 0, -d / 2 + 0.006);
      const tiers = tallShelf ? 7 : 6;
      const led = tallShelf ? warmLed() : null;
      if (isSpaceSaving) {
        // Closed bottom drawer base using active style counter/cabinet finish
        const baseCab = pool.mat(pal.counter, { roughness: 0.28, metalness: 0.04 });
        box(g, w - 0.04, 0.36, d - 0.01, baseCab, 0, 0.02, 0.005);
        frontPanels(ctx, g, w - 0.04, 0.36, d - 0.01, 0.02, 2, baseCab, 'phang');
      }
      for (let k = 0; k < tiers; k++) {
        const startY = isSpaceSaving ? 0.38 : 0.02;
        const y = startY + (k * (h - startY - 0.04)) / (tiers - 1);
        box(g, w, 0.028, d, m, 0, y);
        if (led && k > 0) {
          box(g, w - 0.08, 0.012, 0.022, led, 0, y - 0.012, -d / 2 + 0.035);
        }
        if (k < tiers - 1) {
          for (let j = 0; j < 4; j++) {
            if ((j + k) % 3 === 2) continue;
            const x = -w / 2 + 0.14 + (j * (w - 0.28)) / 3;
            if ((j * k) % 2) {
              cyl(g, 0.04, 0.06, 0.16, pool.mat(pal.acc), x, y + 0.028);
            } else {
              for (let n = 0; n < 4; n++) {
                box(
                  g,
                  0.028,
                  0.19 + (n % 2) * 0.04,
                  0.16,
                  pool.mat([pal.sofa, pal.acc, pal.wood, pal.counter][(n + j + k) % 4]),
                  x - 0.05 + n * 0.033,
                  y + 0.028,
                );
              }
            }
          }
        }
      }
      // Cascading indoor trailing greenery on shelves for all styles with plants !== 'it'
      if (pal.st.decor.plants !== 'it') {
        const vy = h * 0.84;
        cyl(g, 0.065, 0.05, 0.12, pool.mat('#d6cfc4'), -w * 0.26, vy + 0.02, 0.02);
        buildTrailingVine(g, pool, -w * 0.26, vy + 0.04, d / 2 - 0.02, isWarmFluted ? 0.85 : 0.55, isWarmFluted ? 4 : 3);
        if (pal.st.decor.plants === 'nhieu') {
          cyl(g, 0.06, 0.048, 0.11, pool.mat(pal.acc), w * 0.24, h * 0.56 + 0.02, 0.02);
          buildTrailingVine(g, pool, w * 0.24, h * 0.56 + 0.04, d / 2 - 0.02, 0.5, 3);
        }
      }
      break;
    }

    case 'rug': {
      const k = pal.st.decor.rug;
      if (k === 'khong') return;
      const rugBump = pool.bumpTexture('vai_tho');
      if (k === 'hoa_van') {
        const t = pool.texture(pal.wall, 'rug_pattern');
        box(
          g,
          w,
          0.014,
          d,
          pool.mat('#ffffff', {
            map: t,
            bumpMap: rugBump,
            bumpScale: 0.015,
            roughness: 0.96,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          }),
          0,
          0.01,
        );
      } else if (k === 'vien') {
        box(
          g,
          w,
          0.014,
          d,
          pool.mat(pal.acc, {
            map: pal.weave,
            bumpMap: rugBump,
            bumpScale: 0.012,
            roughness: 0.95,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          }),
          0,
          0.01,
        );
        box(g, Math.max(0.1, w - 0.26), 0.004, Math.max(0.1, d - 0.26), pool.mat(pal.wall, { map: pal.weave, roughness: 0.96 }), 0, 0.024);
      } else {
        box(
          g,
          w,
          0.014,
          d,
          pool.mat(pal.sofa, {
            map: pal.weave,
            bumpMap: rugBump,
            bumpScale: 0.012,
            roughness: 0.96,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          }),
          0,
          0.01,
        );
      }
      break;
    }

    case 'plant': {
      const st = pal.st;
      const isBroad = hasFeature(st, 'nhieu_cay_la_lon');
      const k = st.decor.plants;
      const cnt = isBroad ? 3 : k === 'nhieu' ? 3 : k === 'vua' ? 2 : 1;
      const spots: [number, number, number, boolean][] =
        cnt === 1
          ? [[0, 0, 1, false]]
          : cnt === 2
            ? [
                [-0.09, -0.04, 1.0, true],
                [0.11, 0.08, 0.68, false],
              ]
            : isBroad
              ? [
                  [-0.12, -0.06, 1.18, true],
                  [0.14, 0.08, 0.92, true],
                  [0.0, 0.14, 0.7, false],
                ]
              : [
                  [-0.1, -0.05, 1.08, true],
                  [0.11, 0.06, 0.78, false],
                  [0, 0.12, 0.56, false],
                ];
      const potCol = st.furniture.chair === 'may' ? '#b98a4e' : hasFeature(st, 'chau_go_tram') ? '#694a34' : pal.acc;
      spots.forEach(([px, pz, sc, tall], idx) => {
        const slot = new THREE.Group();
        slot.position.set(px, 0, pz);
        g.add(slot);
        const fallback = new THREE.Group();
        slot.add(fallback);
        if (isBroad) {
          buildBroadLeafPlant(fallback, pool, potCol, Math.max(0.12, w * 0.3), sc, tall);
        } else {
          buildLushPlant(fallback, pool, potCol, Math.max(0.11, w * 0.3), sc, tall);
          if (idx === 0) {
            attachGlbModel(
              slot,
              fallback,
              {
                id: 'plant-tropical',
                url: MODEL_URLS.plantTropical,
                w: Math.max(0.45, w),
                d: Math.max(0.45, d),
                h: Math.min(0.62, Math.max(0.45, w * 1.1)),
                tintRole: 'none',
              },
              guard,
            );
          }
        }
      });
      addContactShadow(g, pool, Math.max(0.36, w * 0.9), Math.max(0.36, d * 0.9), 0.34);
      break;
    }

    case 'pendant': {
      const st = pal.st;
      const H = lv.ceil || 3;
      const y = Math.min(1.85, H - 0.6);
      const glow = pool.mat('#fff2d4', { emissive: '#ffca78', emissiveIntensity: night ? 1.5 : 0.32 });
      const me = metal();
      const brassMat = pool.mat('#d1a854', { metalness: 0.85, roughness: 0.24 });
      const lk = st.furniture.lamp;
      if (isWarmFluted) {
        // Minimalist black arched + horizontal linear pendant light over dining area
        cyl(g, 0.005, 0.005, Math.max(0.1, H - y - 0.48), me, 0, y + 0.48);
        const arch = addMesh(g, new THREE.TorusGeometry(0.42, 0.012, 8, 36, Math.PI), me, 0, y + 0.06, 0, false);
        arch.castShadow = false;
        for (const s of [-1, 1]) {
          cyl(g, 0.016, 0.016, 0.12, me, s * 0.42, y - 0.06);
          addMesh(g, new THREE.SphereGeometry(0.016, 10, 8), glow, s * 0.42, y - 0.065, 0, false);
        }
        box(g, 0.92, 0.016, 0.022, me, 0, y + 0.1);
        box(g, 0.88, 0.008, 0.016, glow, 0, y + 0.092);
        break;
      }
      if (lk === 'den_tia' || hasFeature(st, 'den_toa_tia')) {
        // Mid-century Sputnik starburst chandelier (brass hub + 12 angled thin rods + glowing opal bulbs)
        cyl(g, 0.008, 0.008, Math.max(0.15, H - y - 0.12), brassMat, 0, y + 0.12);
        addMesh(g, new THREE.SphereGeometry(0.065, 16, 12), brassMat, 0, y + 0.12, 0, false);
        const nRays = 12;
        for (let i = 0; i < nRays; i++) {
          const az = (i / nRays) * Math.PI * 2;
          const el = i % 3 === 0 ? 0.35 : i % 3 === 1 ? -0.25 : 0.0;
          const rayLen = i % 2 === 0 ? 0.42 : 0.3;
          const dir = new THREE.Vector3(
            Math.cos(az) * Math.cos(el),
            Math.sin(el),
            Math.sin(az) * Math.cos(el),
          );
          const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, rayLen, 6), brassMat);
          rod.position.set(dir.x * rayLen * 0.5, y + 0.12 + dir.y * rayLen * 0.5, dir.z * rayLen * 0.5);
          rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
          g.add(rod);
          addMesh(g, new THREE.SphereGeometry(0.032, 12, 10), glow, dir.x * rayLen, y + 0.12 + dir.y * rayLen, dir.z * rayLen, false);
        }
      } else if (lk === 'chup_vai' || hasFeature(st, 'den_chup_vai')) {
        // Scandinavian wide drum linen fabric shade pendant
        cyl(g, 0.004, 0.004, Math.max(0.1, H - y - 0.22), me, 0, y + 0.22);
        const linen = pool.mat('#f7f2e6', {
          map: pool.texture('#f7f2e6', 'vai_tho'),
          roughness: 0.94,
          emissive: '#ffdfb0',
          emissiveIntensity: night ? 0.85 : 0.2,
          side: THREE.DoubleSide,
        });
        addMesh(g, new THREE.CylinderGeometry(0.24, 0.28, 0.22, 32, 1, true), linen, 0, y + 0.1, 0, false);
        addMesh(g, new THREE.CircleGeometry(0.26, 28), glow, 0, y + 0.02, 0, false).rotation.x = Math.PI / 2;
      } else if (lk === 'den_giay' || hasFeature(st, 'den_giay')) {
        // Japandi ribbed Akari washi paper lantern pendant
        cyl(g, 0.004, 0.004, Math.max(0.1, H - y - 0.24), me, 0, y + 0.24);
        const paper = pool.mat('#fbf4e2', {
          emissive: '#ffd89a',
          emissiveIntensity: night ? 1.1 : 0.34,
          roughness: 0.9,
        });
        const orb = addMesh(g, new THREE.SphereGeometry(0.24, 24, 18), paper, 0, y + 0.06, 0, false);
        orb.scale.set(1.12, 0.88, 1.12);
        const ribMat = pool.mat('#c8b694', { roughness: 0.9 });
        for (const ry of [-0.11, -0.04, 0.04, 0.11]) {
          const rRing = Math.sqrt(Math.max(0.01, 0.24 * 0.24 - ry * ry)) * 1.12;
          const rib = addMesh(g, new THREE.TorusGeometry(rRing, 0.004, 6, 28), ribMat, 0, y + 0.06 + ry * 0.88, 0, false);
          rib.rotation.x = Math.PI / 2;
        }
      } else if (lk === 'den_ray' || hasFeature(st, 'den_ray_den')) {
        // Industrial matte-black track spotlight bar
        const blk = pool.mat('#18191b', { metalness: 0.72, roughness: 0.28 });
        for (const i of [-0.36, 0.36]) cyl(g, 0.005, 0.005, Math.max(0.1, H - y - 0.15), blk, i, y + 0.15);
        box(g, 1.08, 0.032, 0.045, blk, 0, y + 0.12);
        for (const sx of [-0.36, 0, 0.36]) {
          const spot = cyl(g, 0.028, 0.032, 0.095, blk, sx, y + 0.035, 0, 12);
          spot.rotation.z = sx * 0.35;
          addMesh(g, new THREE.CircleGeometry(0.026, 12), glow, sx, y + 0.032, 0, false).rotation.x = Math.PI / 2;
        }
      } else if (lk === 'cau' || hasFeature(st, 'den_cau')) {
        // Pastel / minimal pure opal white globe pendant with slender brass stem
        cyl(g, 0.006, 0.006, Math.max(0.1, H - y - 0.22), brassMat, 0, y + 0.22);
        cyl(g, 0.042, 0.03, 0.035, brassMat, 0, y + 0.22);
        const opal = pool.mat('#ffffff', {
          emissive: '#ffe9c8',
          emissiveIntensity: night ? 1.15 : 0.38,
          roughness: 0.15,
        });
        addMesh(g, new THREE.SphereGeometry(0.2, 28, 18), opal, 0, y + 0.04, 0, false);
      } else if (lk === 'thanh_ngang') {
        for (const i of [-0.3, 0.3]) cyl(g, 0.004, 0.004, Math.max(0.1, H - y), me, i, y);
        box(g, 0.9, 0.04, 0.06, me, 0, y);
        box(g, 0.86, 0.008, 0.05, glow, 0, y - 0.008);
      } else if (lk === 'may_dan') {
        cyl(g, 0.004, 0.004, Math.max(0.1, H - y - 0.2), me, 0, y + 0.2);
        addMesh(
          g,
          new THREE.SphereGeometry(0.25, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.65),
          pool.mat('#c79b5c', { map: pal.weave, side: THREE.DoubleSide }),
          0,
          y + 0.04,
          0,
          false,
        );
        const rim = addMesh(g, new THREE.TorusGeometry(0.22, 0.01, 6, 28), pool.mat('#6e4823'), 0, y - 0.07, 0, false);
        rim.rotation.x = Math.PI / 2;
        addMesh(g, new THREE.SphereGeometry(0.07, 14, 10), glow, 0, y + 0.05, 0, false);
      } else {
        const fallback = new THREE.Group();
        g.add(fallback);
        cyl(fallback, 0.004, 0.004, Math.max(0.1, H - y - 0.2), me, 0, y + 0.2);
        addMesh(fallback, new THREE.CylinderGeometry(0.07, 0.28, 0.24, 32, 1, true), pool.mat(pal.acc, { side: THREE.DoubleSide }), 0, y + 0.1, 0, false);
        addMesh(fallback, new THREE.SphereGeometry(0.07, 14, 10), glow, 0, y + 0.04, 0, false);
        attachGlbModel(
          g,
          fallback,
          {
            id: 'pendant-modern',
            url: MODEL_URLS.pendantModern,
            w: 0.38,
            d: 0.38,
            h: 0.88,
            baseY: y - 0.1,
            tintRole: 'lamp',
            night,
          },
          guard,
        );
      }
      break;
    }

    case 'art': {
      const st = pal.st;
      const k = st.decor.art;
      if (k === 'khong') return;
      if (isWarmFluted) {
        // White fluted + walnut fluted accent wall + vertical warm LED + black sconce + tall monochrome arch art
        const wallW = Math.max(w + 1.0, 2.25);
        flutedFeatureWall(ctx, g, wallW, (lv.ceil || 3) - 0.08, -0.02, true);
        const ax = -wallW * 0.16;
        const aw = Math.min(0.76, w * 0.56);
        const ah = 1.08;
        box(g, aw, ah, 0.022, pool.mat('#1a1b1c'), ax, 1.08, 0.042);
        box(g, aw - 0.05, ah - 0.05, 0.005, pool.mat('#cdc9c2'), ax, 1.105, 0.054);
        // Monochrome arched hallway depth motif
        addMesh(g, new THREE.CircleGeometry((aw - 0.14) / 2, 24, 0, Math.PI), pool.mat('#343332'), ax, 1.78, 0.059, false);
        box(g, aw - 0.14, 0.65, 0.004, pool.mat('#343332'), ax, 1.13, 0.059);
        addMesh(g, new THREE.CircleGeometry((aw - 0.3) / 2, 24, 0, Math.PI), pool.mat('#625f5a'), ax, 1.72, 0.062, false);
        box(g, aw - 0.3, 0.56, 0.003, pool.mat('#625f5a'), ax, 1.15, 0.062);
        box(g, aw * 0.2, 0.38, 0.003, pool.mat('#e5e0d8'), ax, 1.24, 0.065);
        break;
      }
      if (hasFeature(st, 'vom_cong')) {
        // Mediterranean recessed arched masonry wall alcove around artwork
        const aw = Math.min(w + 0.2, 1.55);
        const rArch = aw / 2;
        const frameMat = pool.mat(pal.wall, { roughness: 0.94 });
        const nicheMat = pool.mat('#e9e2d4', { roughness: 0.92 });
        const archShape = new THREE.Shape();
        archShape.moveTo(-rArch, 0);
        archShape.lineTo(rArch, 0);
        archShape.lineTo(rArch, 0.72);
        archShape.absarc(0, 0.72, rArch, 0, Math.PI, false);
        archShape.closePath();
        addMesh(g, new THREE.ExtrudeGeometry(archShape, { depth: 0.05, bevelEnabled: false }), frameMat, 0, 0.92, -0.005, false);
        const inner = new THREE.Shape();
        const ri = rArch - 0.08;
        inner.moveTo(-ri, 0.06);
        inner.lineTo(ri, 0.06);
        inner.lineTo(ri, 0.72);
        inner.absarc(0, 0.72, ri, 0, Math.PI, false);
        inner.closePath();
        addMesh(g, new THREE.ExtrudeGeometry(inner, { depth: 0.012, bevelEnabled: false }), nicheMat, 0, 0.92, 0.042, false);
        // Built-in ledge & ceramic amphora vase inside arch
        box(g, ri * 2, 0.036, 0.14, frameMat, 0, 0.96, 0.07);
        cyl(g, 0.055, 0.04, 0.18, pool.mat(pal.sofa, { roughness: 0.4 }), -ri * 0.35, 0.996, 0.07);
        cyl(g, 0.045, 0.035, 0.14, pool.mat(pal.acc, { roughness: 0.7 }), ri * 0.28, 0.996, 0.07);
        break;
      }
      if (hasFeature(st, 'khung_cua_chop')) {
        // Indochine decorative louvered wooden shutter frames flanking artwork
        const wm = wood();
        for (const s of [-1, 1]) {
          const sx = s * (w / 2 + 0.14);
          box(g, 0.22, 0.92, 0.032, wm, sx, 1.12, 0.01);
          for (let l = 0; l < 11; l++) {
            const lou = box(g, 0.16, 0.018, 0.028, pool.mat(pal.wood, { roughness: 0.7 }), sx, 1.17 + l * 0.072, 0.028);
            lou.rotation.x = 0.35;
          }
        }
      }
      if (hasFeature(st, 'nan_go_manh')) {
        // Japandi slim vertical wood slat accent panel behind art
        const pw = w + 0.36;
        const nS = Math.max(8, Math.round(pw / 0.09));
        const wm = wood();
        for (let i = 0; i <= nS; i++) {
          box(g, 0.022, 1.4, 0.018, wm, -pw / 2 + (i * pw) / nS, 0.92, -0.004);
        }
      }
      if (hasFeature(st, 'mang_do')) {
        // Modern single architectural red accent plane beside framed art
        box(g, Math.max(0.45, w * 0.52), 1.48, 0.018, pool.mat(pal.acc, { roughness: 0.62 }), w * 0.38, 0.85, 0.005);
      }
      if (hasFeature(st, 'ke_treo')) {
        // Modern floating wall shelf below art
        box(g, Math.max(0.9, w * 0.92), 0.03, 0.18, pool.mat(pal.metal, { roughness: 0.38, metalness: 0.3 }), 0, 1.04, 0.09);
        buildPropCluster(ctx, g, 0, 1.07, 0.09, Math.min(0.6, w * 0.55), 1, 2);
      }
      if (k === 'anh_khung') {
        const n = w > 0.8 ? 3 : 2;
        const fw = (w - 0.08) / n;
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + (i + 0.5) * (w / n);
          box(g, fw - 0.04, 0.55, 0.025, pool.mat('#1d1e20'), x, 1.32);
          box(g, Math.max(0.05, fw - 0.1), 0.48, 0.004, pool.mat('#f6f4ee'), x, 1.355, 0.015);
          box(g, Math.max(0.04, fw * 0.4), 0.24, 0.003, pool.mat('#34373b'), x, 1.46, 0.019);
        }
      } else if (k === 'phong_canh') {
        box(g, w, 0.7, 0.025, pool.mat(pal.wood), 0, 1.25);
        box(g, Math.max(0.1, w - 0.07), 0.63, 0.004, pool.mat('#dce7ee'), 0, 1.285, 0.015);
        addMesh(g, new THREE.CircleGeometry(0.09, 24), pool.mat('#e08a4e'), w * 0.2, 1.72, 0.019, false);
        box(g, Math.max(0.1, w - 0.09), 0.22, 0.003, pool.mat('#597962'), 0, 1.3, 0.019);
      } else {
        box(g, w, 0.7, 0.025, pool.mat(pal.wood), 0, 1.25);
        box(g, Math.max(0.1, w - 0.07), 0.63, 0.004, pool.mat('#f4efe4'), 0, 1.285, 0.015);
        addMesh(g, new THREE.CircleGeometry(0.17, 32), pool.mat(pal.acc), -w * 0.18, 1.68, 0.019, false);
        box(g, Math.max(0.1, w * 0.45), 0.14, 0.003, pool.mat(pal.sofa), w * 0.1, 1.42, 0.019);
      }
      if (hasFeature(st, 'binh_gom') && hasFeature(st, 'canh_kho')) {
        // Wabi-sabi tall floor stoneware vase with dried branches beside wall art
        buildDriedBranchVase(pool, g, w / 2 + 0.26, 0, 0.22, pal.wall, 1.35);
      }
      break;
    }

    case 'curtain': {
      const k = pal.st.decor.curtain;
      if (k === 'khong') return;
      const H = (lv.ceil || 3) - 0.12;
      const part = Math.min(0.55, w * 0.26);
      box(g, w, 0.04, 0.06, metal(), 0, H);
      if (k === 'rem_cuon') {
        box(g, w, 0.07, 0.07, metal(), 0, H - 0.03);
        box(g, Math.max(0.1, w - 0.04), H * 0.42, 0.012, pool.mat(pal.sofa, { map: pal.weave }), 0, H * 0.56, 0);
      } else if (k === 'voan') {
        const vm = pool.mat('#faf8f3', { transparent: true, opacity: 0.58, roughness: 0.9, depthWrite: false });
        for (const s of [-1, 1]) {
          for (let i = 0; i < 7; i++) {
            cyl(g, part / 13, part / 11, Math.max(0.1, H - 0.03), vm, s * (w / 2 - (part / 14) * (2 * i + 1)), 0.03, (i % 2) * 0.02, 10).castShadow =
              false;
          }
        }
      } else {
        // Double-layer pleated drapes: inner sheer voan + heavy outer fabric reaching floor
        const sheer = pool.mat('#faf8f3', { transparent: true, opacity: 0.56, roughness: 0.92, depthWrite: false });
        const m1 = fabricMat(ctx, pal.sofa);
        const m2 = fabricMat(ctx, pal.wall);
        for (const s of [-1, 1]) {
          for (let i = 0; i < 6; i++) {
            cyl(g, part / 12, part / 10, Math.max(0.1, H - 0.02), sheer, s * (w / 2 - part * 0.45 - (part / 14) * (2 * i + 1)), 0.02, -0.025 + (i % 2) * 0.014, 10).castShadow = false;
          }
          for (let i = 0; i < 7; i++) {
            cyl(g, part / 12, part / 9.5, Math.max(0.1, H - 0.015), i % 3 === 0 ? m2 : m1, s * (w / 2 - (part / 14) * (2 * i + 1)), 0.015, 0.02 + (i % 2) * 0.026, 12);
          }
        }
      }
      break;
    }
  }
}
