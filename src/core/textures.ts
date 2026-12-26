import * as THREE from 'three';

export class MaterialPool {
  mats = new Map<string, THREE.MeshStandardMaterial>();
  texPool: THREE.CanvasTexture[] = [];
  private maxAnisotropy = 4;

  setMaxAnisotropy(val: number): void {
    this.maxAnisotropy = Math.max(1, Math.min(8, val));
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
          g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${rnd() * 0.09})`;
          g.fillRect(i * 64, y, 64, L);
          g.fillStyle = 'rgba(0,0,0,.22)';
          g.fillRect(i * 64, y, 64, 1.5);
          y += L;
        }
        g.fillStyle = 'rgba(0,0,0,.2)';
        g.fillRect(i * 64, 0, 1.5, 512);
        for (let j = 0; j < 18; j++) {
          g.fillStyle = 'rgba(60,30,10,.08)';
          g.fillRect(i * 64 + rnd() * 62, rnd() * 512, 1, 40 + rnd() * 90);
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
          g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${rnd() * 0.11})`;
          g.fillRect(0, 0, w, h);
          g.strokeStyle = 'rgba(0,0,0,.24)';
          g.lineWidth = 1.5;
          g.strokeRect(0, 0, w, h);
          g.restore();
        }
      }
    } else if (kind === 'gach_lon') {
      g.strokeStyle = 'rgba(0,0,0,.22)';
      g.lineWidth = 4;
      for (let i = 0; i <= 512; i += 256) {
        g.strokeRect(i, 0, 0, 512);
        g.strokeRect(0, i, 512, 0);
      }
      for (let i = 0; i < 3000; i++) {
        g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},.035)`;
        g.fillRect(rnd() * 512, rnd() * 512, 4, 4);
      }
    } else if (kind === 'da' || kind === 'da_van') {
      for (let v = 0; v < 10; v++) {
        g.strokeStyle = `rgba(${v % 2 ? '255,255,255' : '40,35,30'},${0.08 + rnd() * 0.08})`;
        g.lineWidth = 1 + rnd() * 2.5;
        g.beginPath();
        let x = rnd() * 512;
        let y = 0;
        g.moveTo(x, y);
        while (y < 512) {
          x += (rnd() - 0.5) * 44;
          y += 24;
          g.lineTo(x, y);
        }
        g.stroke();
      }
    } else if (kind === 'be_tong') {
      for (let i = 0; i < 6000; i++) {
        g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},.05)`;
        g.fillRect(rnd() * 512, rnd() * 512, 3 + rnd() * 10, 3 + rnd() * 10);
      }
    } else if (kind === 'son_hieu_ung') {
      for (let i = 0; i < 1400; i++) {
        g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '60,45,30'},.035)`;
        g.beginPath();
        g.arc(rnd() * 512, rnd() * 512, 8 + rnd() * 22, 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind === 'op_go') {
      for (let i = 0; i < 16; i++) {
        g.fillStyle = `rgba(${i % 2 ? '0,0,0' : '255,255,255'},.07)`;
        g.fillRect(i * 32, 0, 30, 512);
        g.fillStyle = 'rgba(0,0,0,.22)';
        g.fillRect(i * 32 + 30, 0, 2, 512);
      }
    } else if (kind === 'giay_dan') {
      g.strokeStyle = 'rgba(0,0,0,.08)';
      g.lineWidth = 2;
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
      for (let i = 0; i < 14000; i++) {
        g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},.08)`;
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
      g.strokeStyle = 'rgba(0,0,0,.22)';
      g.lineWidth = 8;
      for (let y = 32; y < 512; y += 64) {
        g.beginPath();
        for (let x = 0; x <= 512; x += 32) {
          g.lineTo(x, y + (x % 64 ? 14 : -14));
        }
        g.stroke();
      }
    } else if (kind === 'tile') {
      g.strokeStyle = 'rgba(0,0,0,.2)';
      g.lineWidth = 3;
      for (let i = 0; i <= 512; i += 128) {
        g.strokeRect(i, 0, 0, 512);
        g.strokeRect(0, i, 512, 0);
      }
    } else {
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},.05)`;
        g.fillRect(rnd() * 512, rnd() * 512, 2 + rnd() * 5, 2);
      }
    }

    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.maxAnisotropy;
    this.texPool.push(t);
    return t;
  }

  mat(color: string, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    const k =
      color +
      JSON.stringify(opts, (key, v) => (key === 'map' && v && typeof v === 'object' ? (v as THREE.Texture).uuid : v));
    let m = this.mats.get(k);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...opts });
      this.mats.set(k, m);
    }
    return m;
  }

  floorMat(base: string, kind: string, w: number, d: number): THREE.MeshStandardMaterial {
    const t = this.texture(base, kind);
    const s = kind === 'go_xuong_ca' ? 1.8 : kind === 'go_thang' || kind === 'wood' ? 1.4 : 2.4;
    t.repeat.set(Math.max(0.5, w / s), Math.max(0.5, d / s));
    return new THREE.MeshStandardMaterial({
      map: t,
      roughness: kind === 'gach_lon' || kind === 'da' || kind === 'tile' ? 0.35 : kind === 'be_tong' ? 0.88 : 0.55,
    });
  }

  dispose(): void {
    this.mats.forEach((m) => m.dispose());
    this.mats.clear();
    this.texPool.forEach((t) => t.dispose());
    this.texPool = [];
  }
}
