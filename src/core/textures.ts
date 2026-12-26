import * as THREE from 'three';

export class MaterialPool {
  mats = new Map<string, THREE.MeshStandardMaterial>();
  texPool: THREE.CanvasTexture[] = [];
  private bumpCache = new Map<string, THREE.CanvasTexture>();
  private normalCache = new Map<string, THREE.CanvasTexture>();
  private roughCache = new Map<string, THREE.CanvasTexture>();
  private shadowTex: THREE.CanvasTexture | null = null;
  private maxAnisotropy = 4;

  setMaxAnisotropy(val: number): void {
    this.maxAnisotropy = Math.max(1, Math.min(8, val));
  }

  private finishTex(c: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = this.maxAnisotropy;
    this.texPool.push(t);
    return t;
  }

  /**
   * Paired linear height/bump texture for crisp grazing-angle surface depth
   * (fluted slats, wood plank seams, marble veins, woven linen, tiles).
   */
  bumpTexture(kind: string): THREE.CanvasTexture {
    const cached = this.bumpCache.get(kind);
    if (cached) return cached;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const g = c.getContext('2d')!;
    g.fillStyle = '#808080';
    g.fillRect(0, 0, 512, 512);

    let s = 19;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);

    if (kind === 'op_go') {
      // Fine architectural vertical fluted slats (rounded ridge + deep recessed channel)
      const count = 32;
      const step = 512 / count;
      for (let i = 0; i < count; i++) {
        const grad = g.createLinearGradient(i * step, 0, (i + 1) * step, 0);
        grad.addColorStop(0.0, '#181818');
        grad.addColorStop(0.18, '#626262');
        grad.addColorStop(0.45, '#f2f2f2');
        grad.addColorStop(0.75, '#dadada');
        grad.addColorStop(0.88, '#4a4a4a');
        grad.addColorStop(1.0, '#181818');
        g.fillStyle = grad;
        g.fillRect(i * step, 0, step, 512);
      }
    } else if (kind === 'go_thang' || kind === 'wood') {
      for (let i = 0; i < 8; i++) {
        const x = i * 64;
        g.fillStyle = '#202020';
        g.fillRect(x, 0, 2, 512);
        for (let j = 0; j < 28; j++) {
          g.fillStyle = `rgba(${rnd() > 0.5 ? '210,210,210' : '60,60,60'},${0.08 + rnd() * 0.1})`;
          g.fillRect(x + 2 + rnd() * 60, rnd() * 512, 1 + rnd() * 1.4, 30 + rnd() * 120);
        }
        let y = rnd() * 180;
        while (y < 512) {
          g.fillStyle = '#252525';
          g.fillRect(x, y, 64, 2);
          y += 180 + rnd() * 180;
        }
      }
    } else if (kind === 'go_xuong_ca') {
      const w = 32;
      const h = 96;
      g.strokeStyle = '#1c1c1c';
      g.lineWidth = 2;
      for (let row = -2; row < 18; row++) {
        for (let col = -2; col < 18; col++) {
          g.save();
          g.translate(col * w * 1.4, row * w * 1.4);
          g.rotate(((col % 2 ? 1 : -1) * Math.PI) / 4);
          g.fillStyle = '#929292';
          g.fillRect(0, 0, w, h);
          g.strokeRect(0, 0, w, h);
          g.restore();
        }
      }
    } else if (kind === 'gach_lon' || kind === 'tile') {
      const step = kind === 'gach_lon' ? 256 : 128;
      g.strokeStyle = '#222222';
      g.lineWidth = 5;
      for (let i = 0; i <= 512; i += step) {
        g.strokeRect(i, 0, 0, 512);
        g.strokeRect(0, i, 512, 0);
      }
      for (let i = 0; i < 4000; i++) {
        const v = 115 + Math.floor(rnd() * 30);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(rnd() * 512, rnd() * 512, 4, 4);
      }
    } else if (kind === 'vai_tho' || kind === 'vai_tron') {
      for (let y = 0; y < 512; y += 4) {
        g.fillStyle = y % 8 ? '#a4a4a4' : '#6a6a6a';
        g.fillRect(0, y, 512, 2);
      }
      for (let x = 0; x < 512; x += 4) {
        g.fillStyle = x % 8 ? 'rgba(220,220,220,0.45)' : 'rgba(60,60,60,0.45)';
        g.fillRect(x, 0, 2, 512);
      }
    } else if (kind === 'son_hieu_ung' || kind === 'be_tong') {
      for (let i = 0; i < 3200; i++) {
        const v = 90 + Math.floor(rnd() * 75);
        g.fillStyle = `rgba(${v},${v},${v},0.16)`;
        g.beginPath();
        g.arc(rnd() * 512, rnd() * 512, 4 + rnd() * 14, 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind === 'da' || kind === 'da_van') {
      for (let v = 0; v < 8; v++) {
        g.strokeStyle = 'rgba(70,70,70,0.28)';
        g.lineWidth = 1.5;
        g.beginPath();
        let x = rnd() * 512;
        let y = 0;
        g.moveTo(x, y);
        while (y < 512) {
          x += (rnd() - 0.5) * 42;
          y += 22;
          g.lineTo(x, y);
        }
        g.stroke();
      }
    }

    const t = this.finishTex(c, false);
    this.bumpCache.set(kind, t);
    return t;
  }

  /**
   * True tangent-space linear normal map derived via Sobel gradient from bumpTexture(kind)
   * so floors, wood, marble, fluted walls, and fabrics catch soft directional light cleanly.
   */
  normalTexture(kind: string, strength = 1.6): THREE.CanvasTexture {
    const key = `${kind}:${strength.toFixed(2)}`;
    const cached = this.normalCache.get(key);
    if (cached) return cached;

    const src = this.bumpTexture(kind).image as HTMLCanvasElement;
    const w = src.width;
    const h = src.height;
    const sg = src.getContext('2d')!;
    const srcData = sg.getImageData(0, 0, w, h).data;

    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const og = out.getContext('2d')!;
    const outImg = og.createImageData(w, h);
    const dst = outImg.data;

    const sample = (x: number, y: number): number => {
      const xx = ((x % w) + w) % w;
      const yy = ((y % h) + h) % h;
      return srcData[(yy * w + xx) * 4] / 255;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const tl = sample(x - 1, y - 1);
        const t = sample(x, y - 1);
        const tr = sample(x + 1, y - 1);
        const l = sample(x - 1, y);
        const r = sample(x + 1, y);
        const bl = sample(x - 1, y + 1);
        const b = sample(x, y + 1);
        const br = sample(x + 1, y + 1);

        const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
        const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);
        const nx = -dX * strength;
        const ny = -dY * strength;
        const nz = 1.0;
        const inv = 1 / Math.hypot(nx, ny, nz);

        const i = (y * w + x) * 4;
        dst[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
        dst[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
        dst[i + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
        dst[i + 3] = 255;
      }
    }
    og.putImageData(outImg, 0, 0);

    const tex = this.finishTex(out, false);
    this.normalCache.set(key, tex);
    return tex;
  }

  /**
   * Soft linear roughness variation map so marble, timber, concrete & walls
   * catch light organically instead of looking uniform/plastic.
   */
  roughnessTexture(kind: string): THREE.CanvasTexture {
    const cached = this.roughCache.get(kind);
    if (cached) return cached;
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const g = c.getContext('2d')!;
    const base = kind === 'da' || kind === 'da_van' ? 75 : kind === 'gach_lon' || kind === 'tile' ? 105 : kind === 'go_thang' || kind === 'wood' ? 145 : 210;
    g.fillStyle = `rgb(${base},${base},${base})`;
    g.fillRect(0, 0, 512, 512);

    let s = 31;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);

    if (kind === 'go_thang' || kind === 'wood') {
      for (let i = 0; i < 8; i++) {
        const v = base + Math.floor((rnd() - 0.5) * 38);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(i * 64, 0, 62, 512);
        g.fillStyle = '#dcdcdc';
        g.fillRect(i * 64 + 62, 0, 2, 512);
      }
    } else if (kind === 'da' || kind === 'da_van') {
      for (let i = 0; i < 200; i++) {
        const v = 50 + Math.floor(rnd() * 65);
        g.fillStyle = `rgba(${v},${v},${v},0.16)`;
        g.beginPath();
        g.arc(rnd() * 512, rnd() * 512, 16 + rnd() * 44, 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind === 'op_go') {
      const count = 32;
      const step = 512 / count;
      for (let i = 0; i < count; i++) {
        const grad = g.createLinearGradient(i * step, 0, (i + 1) * step, 0);
        grad.addColorStop(0, '#f2f2f2');
        grad.addColorStop(0.5, '#b8b8b8');
        grad.addColorStop(1, '#f2f2f2');
        g.fillStyle = grad;
        g.fillRect(i * step, 0, step, 512);
      }
    } else {
      for (let i = 0; i < 1600; i++) {
        const v = Math.max(40, Math.min(248, base + Math.floor((rnd() - 0.5) * 44)));
        g.fillStyle = `rgba(${v},${v},${v},0.22)`;
        g.fillRect(rnd() * 512, rnd() * 512, 8 + rnd() * 14, 8 + rnd() * 14);
      }
    }

    const t = this.finishTex(c, false);
    this.roughCache.set(kind, t);
    return t;
  }

  /**
   * Soft elliptical radial contact shadow texture for grounding furniture
   * and cabinets flush to the floor with realistic AO falloff at zero GPU cost.
   */
  contactShadowTex(): THREE.CanvasTexture {
    if (this.shadowTex) return this.shadowTex;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(128, 128, 22, 128, 128, 124);
    grad.addColorStop(0.0, 'rgba(18, 14, 10, 0.55)');
    grad.addColorStop(0.55, 'rgba(18, 14, 10, 0.24)');
    grad.addColorStop(1.0, 'rgba(18, 14, 10, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.texPool.push(t);
    this.shadowTex = t;
    return t;
  }

  /**
   * Warm vertical LED wall-wash glow texture for fluted feature walls & coves.
   */
  glowStripTex(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 128, 0);
    grad.addColorStop(0.0, 'rgba(255, 200, 120, 0)');
    grad.addColorStop(0.35, 'rgba(255, 206, 132, 0.22)');
    grad.addColorStop(0.5, 'rgba(255, 232, 184, 0.72)');
    grad.addColorStop(0.65, 'rgba(255, 206, 132, 0.22)');
    grad.addColorStop(1.0, 'rgba(255, 200, 120, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.texPool.push(t);
    return t;
  }

  texture(base: string, kind: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const g = c.getContext('2d')!;
    g.fillStyle = base;
    g.fillRect(0, 0, 512, 512);

    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);

    if (kind === 'go_thang' || kind === 'wood') {
      for (let i = 0; i < 8; i++) {
        let y = -rnd() * 200;
        while (y < 512) {
          const L = 170 + rnd() * 200;
          g.fillStyle = `rgba(${rnd() > 0.5 ? '255,244,228' : '28,14,4'},${rnd() * 0.11})`;
          g.fillRect(i * 64, y, 64, L);
          g.fillStyle = 'rgba(25,12,4,.22)';
          g.fillRect(i * 64, y, 64, 1.5);
          y += L;
        }
        g.fillStyle = 'rgba(25,12,4,.24)';
        g.fillRect(i * 64, 0, 1.8, 512);
        for (let j = 0; j < 28; j++) {
          g.fillStyle = `rgba(48,22,8,${0.05 + rnd() * 0.08})`;
          g.fillRect(i * 64 + rnd() * 61, rnd() * 512, 0.9 + rnd() * 1.4, 40 + rnd() * 110);
        }
        // Subtle light highlight streaks along grain
        for (let j = 0; j < 8; j++) {
          g.fillStyle = `rgba(255,235,205,${0.04 + rnd() * 0.04})`;
          g.fillRect(i * 64 + rnd() * 61, rnd() * 512, 1, 50 + rnd() * 120);
        }
      }
    } else if (kind === 'go_xuong_ca') {
      const w = 32;
      const h = 96;
      for (let row = -2; row < 18; row++) {
        for (let col = -2; col < 18; col++) {
          g.save();
          g.translate(col * w * 1.4, row * w * 1.4);
          g.rotate(((col % 2 ? 1 : -1) * Math.PI) / 4);
          g.fillStyle = `rgba(${rnd() > 0.5 ? '255,244,225' : '25,12,4'},${rnd() * 0.13})`;
          g.fillRect(0, 0, w, h);
          g.strokeStyle = 'rgba(25,12,4,.26)';
          g.lineWidth = 1.6;
          g.strokeRect(0, 0, w, h);
          g.restore();
        }
      }
    } else if (kind === 'gach_lon') {
      g.strokeStyle = 'rgba(0,0,0,.2)';
      g.lineWidth = 4;
      for (let i = 0; i <= 512; i += 256) {
        g.strokeRect(i, 0, 0, 512);
        g.strokeRect(0, i, 512, 0);
      }
      for (let i = 0; i < 4500; i++) {
        g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},.032)`;
        g.fillRect(rnd() * 512, rnd() * 512, 3 + rnd() * 4, 3 + rnd() * 4);
      }
    } else if (kind === 'da' || kind === 'da_van') {
      // Soft cloudy marble base + organic multi-branching veins
      for (let c0 = 0; c0 < 40; c0++) {
        g.fillStyle = `rgba(${c0 % 2 ? '255,255,255' : '90,82,74'},${0.03 + rnd() * 0.04})`;
        g.beginPath();
        g.arc(rnd() * 512, rnd() * 512, 24 + rnd() * 58, 0, Math.PI * 2);
        g.fill();
      }
      const darkBase = new THREE.Color(base).getHSL({ h: 0, s: 0, l: 0 }).l < 0.35;
      for (let v = 0; v < 14; v++) {
        const veinCol = darkBase
          ? v % 3 === 0
            ? 'rgba(232,208,175,'
            : 'rgba(240,240,242,'
          : v % 3 === 0
            ? 'rgba(130,118,104,'
            : 'rgba(92,86,80,';
        g.strokeStyle = `${veinCol}${0.12 + rnd() * 0.16})`;
        g.lineWidth = 0.7 + rnd() * 2.2;
        g.beginPath();
        let x = rnd() * 512;
        let y = 0;
        g.moveTo(x, y);
        while (y < 512) {
          x += (rnd() - 0.45) * 46;
          y += 18 + rnd() * 14;
          g.lineTo(x, y);
        }
        g.stroke();
      }
    } else if (kind === 'be_tong') {
      for (let i = 0; i < 6500; i++) {
        g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},.048)`;
        g.fillRect(rnd() * 512, rnd() * 512, 3 + rnd() * 11, 3 + rnd() * 11);
      }
    } else if (kind === 'son_hieu_ung') {
      for (let i = 0; i < 1600; i++) {
        g.fillStyle = `rgba(${rnd() > 0.5 ? '255,252,246' : '68,52,36'},.036)`;
        g.beginPath();
        g.arc(rnd() * 512, rnd() * 512, 10 + rnd() * 26, 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind === 'op_go') {
      // Fine architectural fluted slats (32 slats per tile with sculpted shading gradient)
      const count = 32;
      const step = 512 / count;
      for (let i = 0; i < count; i++) {
        const grad = g.createLinearGradient(i * step, 0, (i + 1) * step, 0);
        grad.addColorStop(0.0, 'rgba(20,16,12,0.28)');
        grad.addColorStop(0.18, 'rgba(20,16,12,0.08)');
        grad.addColorStop(0.42, 'rgba(255,250,244,0.12)');
        grad.addColorStop(0.75, 'rgba(255,250,244,0.03)');
        grad.addColorStop(0.88, 'rgba(20,16,12,0.14)');
        grad.addColorStop(1.0, 'rgba(20,16,12,0.32)');
        g.fillStyle = grad;
        g.fillRect(i * step, 0, step, 512);
      }
    } else if (kind === 'giay_dan') {
      g.strokeStyle = 'rgba(0,0,0,.07)';
      g.lineWidth = 1.6;
      for (let y = 0; y < 512; y += 64) {
        for (let x = 0; x < 512; x += 64) {
          g.beginPath();
          g.moveTo(x + 32, y);
          g.lineTo(x + 64, y + 32);
          g.lineTo(x + 32, y + 64);
          g.lineTo(x, y + 32);
          g.closePath();
          g.stroke();
        }
      }
    } else if (kind === 'vai_tho') {
      for (let y = 0; y < 512; y += 4) {
        g.fillStyle = `rgba(${y % 8 ? '255,252,246' : '24,20,16'},${0.04 + rnd() * 0.05})`;
        g.fillRect(0, y, 512, 2);
      }
      for (let i = 0; i < 14000; i++) {
        g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},.065)`;
        g.fillRect(rnd() * 512, rnd() * 512, 3, 2);
      }
    } else if (kind === 'nhung') {
      for (let i = 0; i < 512; i += 4) {
        g.fillStyle = `rgba(255,255,255,${0.03 * Math.sin(i * 0.08) + 0.03})`;
        g.fillRect(0, i, 512, 3);
      }
    } else if (kind === 'da_fabric') {
      for (let i = 0; i < 5000; i++) {
        g.fillStyle = 'rgba(0,0,0,.04)';
        g.beginPath();
        g.arc(rnd() * 512, rnd() * 512, 2 + rnd() * 3, 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind === 'rug_pattern') {
      // Painterly abstract distressed rug motif (soft horizontal sweeps + charcoal/taupe/cream layers)
      g.fillStyle = '#e4ded5';
      g.fillRect(0, 0, 512, 512);
      const bands = ['#cbc1b4', '#5c5855', '#a99a89', '#2f3033', '#d7cfc4', '#b89476'];
      for (let i = 0; i < 90; i++) {
        g.fillStyle = bands[Math.floor(rnd() * bands.length)];
        g.globalAlpha = 0.08 + rnd() * 0.2;
        g.fillRect(rnd() * 360 - 40, rnd() * 480, 90 + rnd() * 240, 12 + rnd() * 68);
      }
      g.globalAlpha = 1;
      for (let i = 0; i < 6000; i++) {
        g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '25,22,20'},${0.04 + rnd() * 0.08})`;
        g.fillRect(rnd() * 512, rnd() * 512, 2 + rnd() * 8, 2);
      }
      // Subtle woven border frame
      g.strokeStyle = 'rgba(42,38,34,0.22)';
      g.lineWidth = 10;
      g.strokeRect(10, 10, 492, 492);
    } else if (kind === 'tile') {
      g.strokeStyle = 'rgba(0,0,0,.18)';
      g.lineWidth = 3;
      for (let i = 0; i <= 512; i += 128) {
        g.strokeRect(i, 0, 0, 512);
        g.strokeRect(0, i, 512, 0);
      }
    } else {
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},.042)`;
        g.fillRect(rnd() * 512, rnd() * 512, 2 + rnd() * 5, 2);
      }
    }

    return this.finishTex(c, true);
  }

  mat(color: string, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    const k =
      color +
      JSON.stringify(opts, (key, v) =>
        (key === 'map' ||
          key === 'bumpMap' ||
          key === 'normalMap' ||
          key === 'roughnessMap' ||
          key === 'alphaMap') &&
        v &&
        typeof v === 'object'
          ? (v as THREE.Texture).uuid
          : v,
      );
    let m = this.mats.get(k);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...opts });
      this.mats.set(k, m);
    }
    return m;
  }

  floorMat(base: string, kind: string, w: number, d: number): THREE.MeshStandardMaterial {
    const t = this.texture(base, kind);
    const nStrength = kind === 'go_thang' || kind === 'go_xuong_ca' ? 1.5 : kind === 'gach_lon' ? 1.8 : 1.1;
    const norm = this.normalTexture(kind, nStrength).clone();
    norm.needsUpdate = true;
    this.texPool.push(norm);
    const rough = this.roughnessTexture(kind).clone();
    rough.needsUpdate = true;
    this.texPool.push(rough);
    const s = kind === 'go_xuong_ca' ? 1.8 : kind === 'go_thang' || kind === 'wood' ? 1.45 : 2.2;
    const rx = Math.max(0.5, w / s);
    const ry = Math.max(0.5, d / s);
    t.repeat.set(rx, ry);
    norm.repeat.set(rx, ry);
    rough.repeat.set(rx, ry);
    const nScale = kind === 'gach_lon' ? 0.85 : kind === 'go_thang' || kind === 'go_xuong_ca' ? 0.72 : 0.55;
    return new THREE.MeshStandardMaterial({
      map: t,
      normalMap: norm,
      normalScale: new THREE.Vector2(nScale, nScale),
      roughnessMap: rough,
      roughness: kind === 'gach_lon' || kind === 'da' || kind === 'tile' ? 0.42 : kind === 'be_tong' ? 0.9 : 0.62,
      metalness: kind === 'da' ? 0.06 : 0.0,
    });
  }

  dispose(): void {
    this.mats.forEach((m) => m.dispose());
    this.mats.clear();
    this.texPool.forEach((t) => t.dispose());
    this.texPool = [];
    this.bumpCache.clear();
    this.normalCache.clear();
    this.roughCache.clear();
    this.shadowTex = null;
  }
}
