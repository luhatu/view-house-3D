import * as THREE from 'three';
import type { Density, EffectivePalette, FurnitureItem, LevelPlan } from '../types/app';
import { SLAB_THICK } from './plan';
import type { MaterialPool } from './textures';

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

function fabricMat(ctx: BuildContext, color: string): THREE.MeshStandardMaterial {
  const fab = ctx.pal.st.materials.fabric;
  return ctx.pool.mat(color, {
    map: ctx.pal.weave,
    roughness: fab === 'da' ? 0.42 : fab === 'nhung' ? 0.65 : 0.9,
  });
}

function chair(ctx: BuildContext, g: THREE.Object3D, x: number, z: number, face: number): void {
  const c = new THREE.Group();
  c.position.set(x, 0, z);
  c.rotation.y = face;
  g.add(c);
  const kind = ctx.pal.st.furniture.chair;
  const wood = ctx.pool.mat(ctx.pal.wood, { map: ctx.pal.grain });
  const seat = fabricMat(ctx, kind === 'may' ? '#c79b5c' : ctx.pal.sofa);
  legs(c, 0.4, 0.4, 0.44, kind === 'nhua_cong' ? ctx.pool.mat(ctx.pal.metal, { metalness: 0.5, roughness: 0.35 }) : wood, 0.017);
  if (kind === 'go') {
    box(c, 0.42, 0.04, 0.42, wood, 0, 0.43);
    for (const i of [-0.18, 0.18]) box(c, 0.03, 0.42, 0.03, wood, i, 0.47, -0.19);
    for (let k = -2; k <= 2; k++) box(c, 0.025, 0.28, 0.02, wood, k * 0.065, 0.5, -0.19);
    box(c, 0.43, 0.08, 0.03, wood, 0, 0.81, -0.19);
  } else if (kind === 'nhua_cong') {
    const sh = ctx.pool.mat(ctx.pal.sofa, { roughness: 0.35 });
    cyl(c, 0.21, 0.19, 0.04, sh, 0, 0.43, 0, 24);
    addMesh(
      c,
      new THREE.CylinderGeometry(0.21, 0.2, 0.34, 20, 1, true, Math.PI * 0.6, Math.PI * 0.8),
      ctx.pool.mat(ctx.pal.sofa, { roughness: 0.35, side: THREE.DoubleSide }),
      0,
      0.62,
      0,
    );
  } else if (kind === 'may') {
    soft(c, 0.43, 0.05, 0.43, seat, 0, 0.43, 0, 0.02);
    for (const i of [-0.19, 0.19]) box(c, 0.028, 0.4, 0.028, wood, i, 0.47, -0.19);
    box(c, 0.42, 0.32, 0.03, ctx.pool.mat('#c79b5c', { map: ctx.pal.weave }), 0, 0.52, -0.19);
    box(c, 0.44, 0.04, 0.04, wood, 0, 0.83, -0.19);
  } else {
    soft(c, 0.44, 0.08, 0.44, seat, 0, 0.42, 0, 0.03);
    soft(c, 0.42, 0.38, 0.07, seat, 0, 0.5, -0.18, 0.03);
  }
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
  const creamMat = pool.mat('#ede7de', { roughness: 0.88 });
  const walnutMat = pool.mat(pal.wood, { map: pal.grain, roughness: 0.62 });
  const blk = pool.mat('#1c1b1d', { metalness: 0.6, roughness: 0.32 });
  const led = pool.mat('#fff1d2', { emissive: '#ffcb7e', emissiveIntensity: night ? 2.1 : 0.85, roughness: 0.2 });

  const whiteW = totalW * 0.64;
  const walW = totalW - whiteW;
  const whiteCx = -totalW / 2 + whiteW / 2;
  const walCx = totalW / 2 - walW / 2;

  // Base backing panels
  box(p, whiteW, h, 0.018, creamMat, whiteCx, 0, zBack + 0.009);
  box(p, walW, h, 0.022, walnutMat, walCx, 0, zBack + 0.011);

  // Vertical white flutes
  const nW = Math.max(8, Math.floor(whiteW / 0.065));
  const stepW = whiteW / nW;
  for (let i = 0; i < nW; i++) {
    box(p, stepW * 0.56, h, 0.016, creamMat, -totalW / 2 + stepW * (i + 0.5), 0, zBack + 0.024);
  }
  // Vertical walnut flutes on inner strip of walnut section
  const nWal = Math.max(4, Math.floor((walW * 0.62) / 0.055));
  const stepWal = (walW * 0.62) / nWal;
  for (let i = 0; i < nWal; i++) {
    box(p, stepWal * 0.55, h, 0.014, walnutMat, walCx - walW / 2 + stepWal * (i + 0.5), 0, zBack + 0.026);
  }
  // Warm vertical recessed LED cove strip separating white flutes & walnut panel
  box(p, 0.018, h - 0.04, 0.014, led, -totalW / 2 + whiteW, 0.02, zBack + 0.016);

  // Sleek linear matte-black vertical wall sconce
  if (withSconce) {
    const sx = walCx + walW * 0.08;
    box(p, 0.016, 0.72, 0.018, blk, sx, 1.32, zBack + 0.04);
    box(p, 0.01, 0.68, 0.01, led, sx, 1.34, zBack + 0.032);
    box(p, 0.08, 0.1, 0.03, blk, sx, 1.62, zBack + 0.036);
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
  const wood = () => pool.mat(pal.wood, { map: pal.grain });
  const metal = (m = 0.55, r = 0.35) => pool.mat(pal.metal, { metalness: m, roughness: r });
  const isLightWoodMulti = pal.st.id === 'hien-dai-go-sang-da-nang';
  const isWarmFluted = pal.st.id === 'hien-dai-am-lam-song';
  const warmLed = () =>
    pool.mat('#fff3d6', { emissive: '#ffcf86', emissiveIntensity: night ? 1.85 : 0.65, roughness: 0.3 });
  const glossyWhite = () => pool.mat('#f8f6f2', { roughness: 0.16, metalness: 0.04 });

  switch (type) {
    case 'sofa': {
      const f = fabricMat(ctx, pal.sofa);
      const a = fabricMat(ctx, pal.acc);
      if (isLightWoodMulti) {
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
      const k = pal.st.furniture.sofa;
      const legH = k === 'chan_go' ? 0.14 : k === 'module_thap' ? 0.02 : 0.05;
      if (k === 'chan_go') legs(g, w, d, legH, pool.mat(pal.wood), 0.026);
      else box(g, w - 0.08, legH, d - 0.08, pool.mat('#222'), 0, 0);
      const r = k === 'bo_tron' ? 0.09 : k === 'vuong' ? 0.015 : 0.05;
      soft(g, w, 0.2, d, f, 0, legH, 0, r);
      soft(g, w, 0.48, 0.19, f, 0, legH + 0.18, -d / 2 + 0.1, r);
      if (k !== 'module_thap') {
        for (const i of [-1, 1]) {
          soft(g, k === 'bo_tron' ? 0.2 : 0.15, 0.28, d, f, i * (w / 2 - 0.085), legH + 0.18, 0, r);
        }
      }
      const n = Math.max(1, Math.round((w - 0.3) / 0.65));
      const sw = (w - (k === 'module_thap' ? 0.04 : 0.34)) / n;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (k === 'module_thap' ? 0.02 : 0.17) + sw * (i + 0.5);
        soft(g, sw - 0.015, 0.14, d - 0.2, f, x, legH + 0.19, 0.09, r);
        soft(g, sw - 0.04, 0.3, 0.13, f, x, legH + 0.32, -d / 2 + 0.25, r);
      }
      for (const i of [-1, 1]) {
        soft(g, 0.34, 0.32, 0.09, a, i * Math.max(0.1, w / 2 - 0.38), legH + 0.33, -d / 2 + 0.36, 0.04).rotation.x =
          -0.18;
      }
      break;
    }

    case 'coffee': {
      const k = pal.st.furniture.coffeeTable;
      const top = wood();
      const cnt = pool.mat(pal.counter, { roughness: 0.3 });
      if (isWarmFluted) {
        // Glossy dark veined marble round coffee table with black sculptural cylinder pedestal
        const r = Math.min(w, d) / 2;
        const darkMarble = pool.mat('#1e1d1e', { map: pal.cntTex, roughness: 0.14, metalness: 0.22 });
        cyl(g, r, r, 0.04, darkMarble, 0, 0.34, 0, 40);
        cyl(g, r * 0.48, r * 0.54, 0.34, pool.mat('#19181a', { roughness: 0.35, metalness: 0.3 }), 0, 0, 0, 28);
        cyl(g, 0.045, 0.036, 0.18, pool.mat('#2e2b29', { roughness: 0.4 }), 0.08, 0.38, 0.02);
        box(g, 0.22, 0.032, 0.16, pool.mat('#ebe5dc'), -0.1, 0.38, -0.05);
        break;
      }
      if (isLightWoodMulti) {
        // Rectangular matte-white top with light-oak tapered wooden legs & lower tray
        soft(g, w * 0.96, 0.042, d * 0.96, glossyWhite(), 0, 0.36, 0, 0.015);
        box(g, w * 0.92, 0.032, d * 0.92, top, 0, 0.332);
        legs(g, w * 0.86, d * 0.86, 0.34, top, 0.022);
        box(g, w * 0.78, 0.02, d * 0.78, top, 0, 0.13);
      } else if (k === 'doi_long_nhau') {
        const r1 = Math.min(w, d) * 0.34;
        const r2 = r1 * 0.72;
        cyl(g, r1, r1, 0.035, top, -w * 0.15, 0.36, -d * 0.08, 32);
        cyl(g, r1 * 0.85, r1 * 0.9, 0.36, metal(), -w * 0.15, 0, -d * 0.08, 16);
        cyl(g, r2, r2, 0.035, cnt, w * 0.18, 0.28, d * 0.14, 28);
        cyl(g, r2 * 0.85, r2 * 0.9, 0.28, metal(), w * 0.18, 0, d * 0.14, 16);
      } else if (k === 'vuong') {
        box(g, w * 0.92, 0.04, d * 0.92, top, 0, 0.35);
        legs(g, w * 0.88, d * 0.88, 0.35, metal(), 0.018);
        box(g, w * 0.78, 0.02, d * 0.78, cnt, 0, 0.13);
      } else {
        const r = Math.min(w, d) / 2;
        cyl(g, r, r, 0.05, top, 0, 0.34, 0, 36);
        cyl(g, r * 0.45, r * 0.55, 0.34, top);
      }
      if (density !== 'it') {
        cyl(g, 0.055, 0.04, 0.12, pool.mat(pal.acc, { roughness: 0.45 }), 0.08, 0.4, 0.04);
        if (density === 'nhieu') box(g, 0.2, 0.03, 0.15, pool.mat('#f2efe8'), -0.12, 0.4, -0.04);
      }
      break;
    }

    case 'tvunit': {
      const k = pal.st.furniture.tvUnit;
      const m = wood();
      const y = k === 'treo_tuong' ? 0.28 : k === 'thap_chan_go' ? 0.16 : 0;
      const h = k === 'treo_tuong' ? 0.28 : 0.32;
      if (k === 'thap_chan_go') legs(g, w - 0.06, d - 0.04, 0.16, m, 0.02);
      box(g, w, h, d - 0.02, m, 0, y, -0.01);
      frontPanels(ctx, g, w, h, d - 0.02, y, 3, m);
      const tw = Math.min(1.25, w * 0.85);
      box(g, tw, tw * 0.58, 0.035, pool.mat('#0d0e10', { roughness: 0.25, metalness: 0.2 }), 0, y + h + 0.25, -d / 2 + 0.03);
      break;
    }

    case 'console': {
      const m = wood();
      box(g, w, 0.05, d, m, 0, 0.72);
      for (const i of [-1, 1]) box(g, 0.42, 0.72, d - 0.03, m, i * (w / 2 - 0.21), 0, -0.01);
      frontPanels(ctx, g, 0.42, 0.66, d - 0.02, 0.03, 1, m);
      if (density !== 'it') cyl(g, 0.05, 0.08, 0.24, pool.mat(pal.acc), w / 2 - 0.2, 0.77);
      if (isLightWoodMulti) {
        // Round mirror hung by a leather strap from a wall peg
        const mrX = -0.2;
        const mrY = 1.24;
        const mrZ = -d / 2 + 0.02;
        const mr = addMesh(
          g,
          new THREE.CircleGeometry(0.3, 40),
          pool.mat('#cfdde2', { metalness: 0.45, roughness: 0.06, emissive: '#6f858e', emissiveIntensity: 0.28 }),
          mrX,
          mrY,
          mrZ,
          false,
        );
        addMesh(g, new THREE.TorusGeometry(0.3, 0.016, 8, 48), pool.mat('#2b2a2c', { metalness: 0.4, roughness: 0.38 }), mrX, mrY, mrZ, false);
        const leather = pool.mat('#6e4326', { roughness: 0.72 });
        const pegY = mrY + 0.46;
        // Left and right leather strap segments meeting at peg
        const strapLen = Math.hypot(0.28, pegY - mrY - 0.1);
        const ang = Math.atan2(0.28, pegY - mrY - 0.1);
        const strapY = (mrY + 0.1 + pegY) / 2 - strapLen / 2;
        for (const s of [-1, 1]) {
          const stMesh = box(g, 0.018, strapLen, 0.008, leather, mrX + s * 0.14, strapY, mrZ + 0.004);
          stMesh.rotation.z = s * ang;
        }
        cyl(g, 0.024, 0.024, 0.032, pool.mat('#2b2a2c', { metalness: 0.6, roughness: 0.3 }), mrX, pegY - 0.012, mrZ + 0.012).rotation.x =
          Math.PI / 2;
        mr.castShadow = false;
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
        // Oval dark marble dining table with sculpted pedestals & alternating taupe/terracotta curved chairs
        const darkMarble = pool.mat('#242223', { map: pal.cntTex, roughness: 0.16, metalness: 0.2 });
        const top = cyl(g, 0.5, 0.5, 0.042, darkMarble, 0, 0.72, 0, 40);
        top.scale.set(w, 1, th);
        for (const i of [-1, 1]) cyl(g, 0.09, 0.11, 0.72, pool.mat('#1d1c1d', { roughness: 0.38 }), i * w * 0.26, 0, 0, 20);
        const places: [number, number, number, string][] = [
          [-w * 0.22, -th / 2 - 0.1, 0, pal.acc],
          [w * 0.22, -th / 2 - 0.1, 0, pal.sofa],
          [-w * 0.22, th / 2 + 0.1, Math.PI, pal.sofa],
          [w * 0.22, th / 2 + 0.1, Math.PI, pal.acc],
        ];
        for (const [cx, cz, fa, col] of places) {
          const ch = new THREE.Group();
          ch.position.set(cx, 0, cz);
          ch.rotation.y = fa;
          g.add(ch);
          legs(ch, 0.38, 0.38, 0.44, wood(), 0.017);
          const sm = fabricMat(ctx, col);
          soft(ch, 0.43, 0.08, 0.43, sm, 0, 0.42, 0, 0.035);
          soft(ch, 0.42, 0.36, 0.065, sm, 0, 0.49, -0.18, 0.035);
        }
        cyl(g, 0.08, 0.05, 0.09, pool.mat('#d9d1c7', { roughness: 0.45 }), 0, 0.762);
        break;
      }
      if (k === 'tron') {
        const r = Math.min(w, th) / 2;
        cyl(g, r, r, 0.045, m, 0, 0.72, 0, 36);
        cyl(g, r * 0.14, r * 0.28, 0.72, m, 0, 0, 0, 20);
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
      if (density !== 'it') cyl(g, 0.08, 0.05, 0.09, pool.mat(pal.acc, { roughness: 0.4 }), 0, 0.765);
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
      if (isLightWoodMulti) {
        // Murphy / fold-up wall-bed surround with headboard niche, wood shelf & glossy white overhead cabinets
        const H = (lv.ceil || 3) - 0.08;
        const unitD = 0.42;
        const zBack = -d / 2;
        const sideW = 0.04;
        const whiteCab = glossyWhite();
        const led = warmLed();
        // Cream recessed arch/rounded backdrop panel behind the bed
        roundedPanel(g, w + 0.14, H - 0.04, 0.018, 0.12, pool.mat('#f4ece1', { roughness: 0.9 }), 0, 0, zBack + 0.002);
        // Side vertical light-oak cheeks framing the Murphy bed unit
        for (const s of [-1, 1]) {
          box(g, sideW, H, unitD, m, s * (w / 2 + sideW / 2), 0, zBack + unitD / 2);
          // Fold-down hinge plate detailing along inner sides of bed base
          box(g, 0.014, 0.14, 0.12, pool.mat('#2b2a2c', { metalness: 0.7, roughness: 0.3 }), s * (w / 2 + 0.004), baseY + 0.08, zBack + unitD + 0.08);
        }
        // Headboard niche back panel + wood shelf + warm LED strip
        box(g, w, 1.05, 0.03, m, 0, 0.14, zBack + 0.025);
        box(g, w, 0.035, 0.24, m, 0, 1.12, zBack + 0.14);
        box(g, w - 0.08, 0.016, 0.02, led, 0, 1.88, zBack + unitD - 0.06);
        // Overhead closed cabinets (glossy white with wood trim) above bed
        const cabH = Math.max(0.32, H - 1.9);
        box(g, w, cabH, unitD - 0.02, whiteCab, 0, 1.9, zBack + unitD / 2 - 0.01);
        box(g, w + sideW * 2, 0.035, unitD, m, 0, H - 0.035, zBack + unitD / 2);
        frontPanels(ctx, g, w, cabH - 0.04, unitD - 0.02, 1.9, Math.max(2, Math.round(w / 0.45)), whiteCab, 'phang');
      }
      soft(g, w - 0.08, 0.22, d - 0.14, white, 0, matY, 0.04, 0.07);
      soft(g, w - 0.04, 0.09, d * 0.62, f, 0, matY + 0.18, d * 0.17, 0.04);
      soft(g, w - 0.02, 0.04, 0.45, fabricMat(ctx, pal.acc), 0, matY + 0.25, d * 0.3, 0.015);
      for (const i of [-1, 1]) soft(g, w * 0.38, 0.15, 0.4, white, i * w * 0.23, matY + 0.21, -d / 2 + 0.36, 0.07);
      if (isWarmFluted) {
        for (const i of [-1, 1]) soft(g, 0.34, 0.26, 0.09, fabricMat(ctx, pal.acc), i * 0.26, matY + 0.21, -d / 2 + 0.56, 0.04);
      }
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
        pool.mat('#fff3da', { emissive: '#ffcf82', emissiveIntensity: night ? 1.2 : 0.15 }),
        0,
        0.64,
      );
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
      break;
    }

    case 'shoecab': {
      const h = (lv.ceil || 3) - 0.35;
      const m = wood();
      box(g, w, 0.9, d - 0.02, m, 0, 0.15, -0.01);
      frontPanels(ctx, g, w, 0.9, d - 0.02, 0.15, 4, m);
      box(g, w, 0.02, d, pool.mat(pal.counter, { roughness: 0.3 }), 0, 1.05);
      const upper = new THREE.Group();
      upper.position.z = -d * 0.1;
      g.add(upper);
      box(upper, w, Math.max(0.2, h - 1.6), d * 0.8, m, 0, 1.6, 0);
      frontPanels(ctx, upper, w, Math.max(0.2, h - 1.6), d * 0.8, 1.6, 4, pool.mat(pal.counter));
      if (density !== 'it') cyl(g, 0.07, 0.05, 0.22, pool.mat(pal.acc), -w * 0.25, 1.07);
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
      if (isLightWoodMulti) {
        // Glossy black fridge recessed in a full-height light-oak wood surround with built-in microwave niche
        const H = (lv.ceil || 3) - 0.08;
        const wm = wood();
        const blkGlass = pool.mat('#141518', { metalness: 0.4, roughness: 0.12 });
        const trim = pool.mat('#2e2d2b', { metalness: 0.65, roughness: 0.28 });
        // Outer wood frame housing
        for (const s of [-1, 1]) box(g, 0.04, H, d, wm, s * (w / 2 - 0.02), 0, 0);
        box(g, w, 0.04, d, wm, 0, H - 0.04, 0);
        box(g, w, 0.035, d, wm, 0, 1.84, 0);
        // Glossy black double-door fridge
        const fw = w - 0.1;
        box(g, fw, 1.82, d - 0.04, blkGlass, 0, 0, -0.015);
        for (const [y, h] of [
          [0.02, 0.62],
          [0.66, 1.14],
        ]) {
          box(g, fw - 0.01, h, 0.022, blkGlass, 0, y, d / 2 - 0.015);
          box(g, 0.016, h * 0.46, 0.026, trim, -fw / 2 + 0.06, y + h * 0.26, d / 2 + 0.01);
        }
        // Built-in microwave inside upper compartment framed by wood
        const mwY = 1.88;
        const mwH = Math.min(0.42, Math.max(0.28, H - 1.98));
        box(g, fw, mwH, d - 0.06, pool.mat('#1b1c1f', { roughness: 0.18, metalness: 0.45 }), 0, mwY, -0.02);
        box(g, fw * 0.62, mwH * 0.66, 0.012, pool.mat('#0a0b0d', { roughness: 0.08, emissive: '#ffcf86', emissiveIntensity: night ? 0.25 : 0.04 }), -fw * 0.12, mwY + mwH * 0.17, d / 2 - 0.042);
        box(g, 0.012, mwH * 0.62, 0.016, trim, fw * 0.26, mwY + mwH * 0.19, d / 2 - 0.04);
        // Remaining upper cabinet closed in glossy white
        const topY = mwY + mwH + 0.025;
        if (H - 0.04 - topY > 0.16) {
          box(g, fw, H - 0.04 - topY, d - 0.02, glossyWhite(), 0, topY, -0.01);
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
        // White marble veined backsplash + warm LED + fluted greige 2-tier upper cabinets
        box(g, w, 0.66, 0.016, pool.mat('#eeeae3', { map: pal.cntTex, roughness: 0.2 }), 0, 0.86, -d / 2 + 0.008);
        const upper = new THREE.Group();
        upper.position.z = -d / 2 + 0.175;
        g.add(upper);
        const greige = pool.mat('#d6cec4', { roughness: 0.55 });
        const t1H = 0.74;
        const t2H = Math.max(0.2, H - 1.52 - t1H - 0.06);
        box(upper, w, t1H, 0.34, greige, 0, 1.52, 0);
        // Subtle fluted panels on upper tier 1
        frontPanels(ctx, upper, w, t1H, 0.34, 1.52, n, greige, 'nan_go');
        box(upper, w, t2H, 0.35, greige, 0, 1.52 + t1H + 0.012, 0.005);
        frontPanels(ctx, upper, w, t2H, 0.35, 1.52 + t1H + 0.012, n, greige, 'phang');
        box(upper, w - 0.06, 0.014, 0.028, warmLed(), 0, 1.506, 0.08);
        break;
      }

      if (isLightWoodMulti) {
        // Pale greenish-white tempered glass backsplash + warm under-cabinet LED strip
        box(
          g,
          w,
          0.66,
          0.016,
          pool.mat('#dde8e1', { roughness: 0.08, metalness: 0.12 }),
          0,
          0.86,
          -d / 2 + 0.008,
        );
        const upper = new THREE.Group();
        upper.position.z = -d / 2 + 0.175;
        g.add(upper);
        const uWhite = glossyWhite();
        const tier1H = 0.72;
        const tier2H = Math.max(0.2, H - 1.52 - tier1H - 0.08);
        // Wood surround frame around glossy white 2-tier upper cabinets
        for (const s of [-1, 1]) {
          box(upper, 0.028, tier1H + tier2H + 0.02, 0.35, m, s * (w / 2 - 0.014), 1.52, 0);
        }
        box(upper, w, 0.026, 0.35, m, 0, 1.52, 0);
        box(upper, w, 0.028, 0.35, m, 0, 1.52 + tier1H + tier2H, 0);
        // Tier 1 (lower upper cabinet) — glossy warm white
        const t1Y = 1.546;
        const t1H = tier1H - 0.02;
        box(upper, w - 0.05, t1H, 0.33, uWhite, 0, t1Y, 0);
        frontPanels(ctx, upper, w - 0.05, t1H, 0.33, t1Y, n, uWhite, 'phang');
        // Tier 2 (ceiling-high upper cabinet) — glossy warm white
        const t2Y = t1Y + t1H + 0.012;
        const t2H = Math.max(0.18, tier2H - 0.018);
        box(upper, w - 0.05, t2H, 0.34, uWhite, 0, t2Y, 0.005);
        frontPanels(ctx, upper, w - 0.05, t2H, 0.34, t2Y, n, uWhite, 'phang');
        // Continuous warm LED strip under upper cabinet
        box(upper, w - 0.08, 0.014, 0.028, warmLed(), 0, 1.506, 0.08);
        break;
      }

      box(g, w, 0.66, 0.015, pool.mat(pal.tile, { map: pal.tiles, roughness: 0.35 }), 0, 0.86, -d / 2 + 0.008);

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
      box(g, w, 0.012, d, pool.mat(pal.tile, { map: pal.tiles, roughness: 0.4 }), 0, 0.012);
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
      if (density !== 'it') cyl(g, 0.05, 0.04, 0.14, pool.mat(pal.acc), 0, 0.76, z - 0.1);
      break;
    }

    case 'shelf': {
      if (density === 'it') return;
      const m = wood();
      const tallShelf = isLightWoodMulti || isWarmFluted;
      const h = tallShelf ? (lv.ceil || 3) - 0.08 : 1.9;
      for (const i of [-1, 1]) box(g, 0.03, h, d, m, i * (w / 2 - 0.015));
      box(g, w, h, 0.012, pool.mat(isLightWoodMulti ? '#f1ede8' : isWarmFluted ? '#593d2b' : pal.wall), 0, 0, -d / 2 + 0.006);
      const tiers = tallShelf ? 7 : 6;
      const led = tallShelf ? warmLed() : null;
      if (isLightWoodMulti) {
        // Closed warm-white bottom drawer base
        box(g, w - 0.04, 0.36, d - 0.01, glossyWhite(), 0, 0.02, 0.005);
        frontPanels(ctx, g, w - 0.04, 0.36, d - 0.01, 0.02, 2, glossyWhite(), 'phang');
      }
      for (let k = 0; k < tiers; k++) {
        const startY = isLightWoodMulti ? 0.38 : 0.02;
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
              cyl(g, 0.04, 0.06, 0.16, pool.mat(isLightWoodMulti ? '#e6e0d6' : pal.acc), x, y + 0.028);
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
      if (k === 'hoa_van') {
        const t = pool.texture(pal.wall, 'rug_pattern');
        box(g, w, 0.012, d, pool.mat(pal.wall, { map: t, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0, 0.012);
      } else if (k === 'vien') {
        box(g, w, 0.012, d, pool.mat(pal.acc, { map: pal.weave, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0, 0.012);
        box(g, Math.max(0.1, w - 0.26), 0.003, Math.max(0.1, d - 0.26), pool.mat(pal.wall, { map: pal.weave }), 0, 0.024);
      } else {
        box(g, w, 0.012, d, pool.mat(pal.sofa, { map: pal.weave, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0, 0.012);
      }
      break;
    }

    case 'plant': {
      const k = pal.st.decor.plants;
      const cnt = k === 'nhieu' ? 3 : k === 'vua' ? 2 : 1;
      const spots: [number, number, number, boolean][] =
        cnt === 1
          ? [[0, 0, 1, false]]
          : cnt === 2
            ? [
                [-0.09, -0.04, 1.0, true],
                [0.11, 0.08, 0.68, false],
              ]
            : [
                [-0.1, -0.05, 1.08, true],
                [0.11, 0.06, 0.78, false],
                [0, 0.12, 0.56, false],
              ];
      const potCol = pal.st.furniture.chair === 'may' ? '#b98a4e' : isWarmFluted ? '#694a34' : pal.acc;
      for (const [px, pz, sc, tall] of spots) {
        const slot = new THREE.Group();
        slot.position.set(px, 0, pz);
        g.add(slot);
        buildLushPlant(slot, pool, potCol, Math.max(0.11, w * 0.3), sc, tall);
      }
      break;
    }

    case 'pendant': {
      const H = lv.ceil || 3;
      const y = Math.min(1.85, H - 0.6);
      const glow = pool.mat('#fff0d0', { emissive: '#ffc873', emissiveIntensity: night ? 1.4 : 0.25 });
      const me = metal();
      const lk = pal.st.furniture.lamp;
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
      if (lk === 'thanh_ngang') {
        for (const i of [-0.3, 0.3]) cyl(g, 0.004, 0.004, Math.max(0.1, H - y), me, i, y);
        box(g, 0.9, 0.04, 0.06, me, 0, y);
        box(g, 0.86, 0.008, 0.05, glow, 0, y - 0.008);
      } else if (lk === 'chup_non') {
        cyl(g, 0.004, 0.004, Math.max(0.1, H - y - 0.2), me, 0, y + 0.2);
        addMesh(g, new THREE.CylinderGeometry(0.07, 0.28, 0.24, 32, 1, true), pool.mat(pal.acc, { side: THREE.DoubleSide }), 0, y + 0.1, 0, false);
        addMesh(g, new THREE.SphereGeometry(0.07, 14, 10), glow, 0, y + 0.04, 0, false);
      } else if (lk === 'may_dan') {
        cyl(g, 0.004, 0.004, Math.max(0.1, H - y - 0.2), me, 0, y + 0.2);
        addMesh(
          g,
          new THREE.SphereGeometry(0.24, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.65),
          pool.mat('#c79b5c', { map: pal.weave, side: THREE.DoubleSide }),
          0,
          y + 0.04,
          0,
          false,
        );
        addMesh(g, new THREE.SphereGeometry(0.07, 14, 10), glow, 0, y + 0.05, 0, false);
      } else {
        cyl(g, 0.004, 0.004, Math.max(0.1, H - y - 0.2), me, 0, y + 0.2);
        addMesh(g, new THREE.SphereGeometry(0.2, 28, 18), glow, 0, y + 0.05, 0, false);
      }
      break;
    }

    case 'art': {
      const k = pal.st.decor.art;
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
      if (isLightWoodMulti) {
        // Cream rounded-corner wall accent paint panel + crisp 2x2 grid of 4 black & white photo frames
        roundedPanel(g, w + 0.28, 1.55, 0.008, 0.18, pool.mat('#f4ece0', { roughness: 0.94 }), 0, 0.88, -0.006);
        const fw = Math.min(0.42, (w - 0.14) / 2);
        const fh = 0.44;
        const gx = 0.06;
        const gy = 0.06;
        const blk = pool.mat('#1a1b1d');
        const matBoard = pool.mat('#f7f6f2');
        const inks = ['#1e1f22', '#4a4c50', '#2b2c30', '#606266'];
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 2; c++) {
            const x = (c - 0.5) * (fw + gx);
            const y = 1.15 + r * (fh + gy);
            box(g, fw, fh, 0.024, blk, x, y, 0.015);
            box(g, fw - 0.04, fh - 0.04, 0.004, matBoard, x, y + 0.02, 0.028);
            const ink = pool.mat(inks[r * 2 + c]);
            if ((r + c) % 2 === 0) {
              addMesh(g, new THREE.CircleGeometry(fw * 0.22, 24), ink, x, y + fh * 0.52, 0.033, false);
            } else {
              box(g, fw * 0.48, fh * 0.44, 0.003, ink, x, y + fh * 0.28, 0.032);
            }
          }
        }
        break;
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
        const m = pool.mat(pal.wall, { map: pal.weave });
        const m2 = fabricMat(ctx, pal.sofa);
        for (const s of [-1, 1]) {
          for (let i = 0; i < 7; i++) {
            cyl(g, part / 12, part / 10, Math.max(0.1, H - 0.03), i % 2 ? m : m2, s * (w / 2 - (part / 14) * (2 * i + 1)), 0.03, (i % 2) * 0.028, 10);
          }
        }
      }
      break;
    }
  }
}
