import * as THREE from 'three';

/**
 * 代码画的信封：约 12 × 8 厘米的米白色薄片，正反面都画信封口的三角线，
 * 颜色取自信箱模型里地上那些信（材质「信纸 · 米白 / 米白折盖 / 米白压线」）。
 */
export const LETTER_W = 0.12;
export const LETTER_H = 0.08;

let shared: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial } | null = null;

function drawTexture(): THREE.CanvasTexture {
  const w = 384;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2e8d9'; // 米白
  g.fillRect(0, 0, w, h);
  // 上面的封口三角（颜色深一点）
  g.fillStyle = '#e7dbc5'; // 米白折盖
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(w / 2, h * 0.56);
  g.lineTo(w, 0);
  g.closePath();
  g.fill();
  // 压线：封口三角 + 下面两条斜线
  g.strokeStyle = '#cfbfa4'; // 米白压线
  g.lineWidth = 5;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(3, 3);
  g.lineTo(w / 2, h * 0.56);
  g.lineTo(w - 3, 3);
  g.moveTo(3, h - 3);
  g.lineTo(w * 0.42, h * 0.5);
  g.moveTo(w - 3, h - 3);
  g.lineTo(w * 0.58, h * 0.5);
  g.stroke();
  // 一圈细边
  g.lineWidth = 4;
  g.strokeRect(2, 2, w - 4, h - 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** 新的一封信（几何体和材质大家共用） */
export function makeLetter(): THREE.Mesh {
  if (!shared) {
    shared = {
      geo: new THREE.PlaneGeometry(LETTER_W, LETTER_H),
      mat: new THREE.MeshStandardMaterial({ map: drawTexture(), roughness: 0.85, metalness: 0, side: THREE.DoubleSide }),
    };
  }
  const m = new THREE.Mesh(shared.geo, shared.mat);
  m.name = 'dropped_letter';
  m.raycast = () => {}; // 掉出来的信不能点，也不挡别的东西
  m.rotation.order = 'YXZ'; // 先转朝向（绕竖直轴），再翻、再侧倾
  return m;
}
