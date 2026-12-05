import * as THREE from 'three';
import { roomTexture } from '../../scene/roomTextures';
import { PALETTE } from '../../scene/views';

/**
 * 装饰用的材质（都是 MeshStandardMaterial，受场景灯光影响），颜色按 docs/STYLE.md：
 * 深胡桃木、拉丝银、冷白；画架和毛毡板的浅色木是代码画的木纹。
 */
let lightWoodMap: THREE.Texture | null = null;

/** 浅色木（画架木条、毛毡板边框）：代码画一张竖纹木头贴图 */
function lightWood(): THREE.Texture {
  if (lightWoodMap) return lightWoodMap;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d6b588';
  g.fillRect(0, 0, c.width, c.height);
  // 一条条细木纹：颜色深浅不一、微微弯
  for (let i = 0; i < 46; i++) {
    const x0 = Math.random() * c.width;
    const dark = Math.random() < 0.6;
    g.strokeStyle = dark ? `rgba(150, 104, 58, ${0.12 + Math.random() * 0.22})` : `rgba(245, 222, 186, ${0.15 + Math.random() * 0.2})`;
    g.lineWidth = 0.6 + Math.random() * 2.2;
    g.beginPath();
    const amp = 2 + Math.random() * 5;
    const freq = 0.004 + Math.random() * 0.01;
    const phase = Math.random() * 6;
    for (let y = 0; y <= c.height; y += 8) {
      const x = x0 + Math.sin(y * freq + phase) * amp;
      if (y === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  lightWoodMap = tex;
  return tex;
}

const cache = new Map<string, THREE.Material>();

export function woodMaterial(kind: 'walnut' | 'wood'): THREE.MeshStandardMaterial {
  const key = `wood:${kind}`;
  let m = cache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (m) return m;
  if (kind === 'walnut') {
    const map = roomTexture('walnut')?.map ?? null;
    m = new THREE.MeshStandardMaterial({ color: map ? '#ffffff' : PALETTE.walnut, map, roughness: 0.55 });
  } else {
    m = new THREE.MeshStandardMaterial({ color: '#ffffff', map: lightWood(), roughness: 0.7 });
  }
  cache.set(key, m);
  return m;
}

export function silverMaterial(): THREE.MeshStandardMaterial {
  let m = cache.get('silver') as THREE.MeshStandardMaterial | undefined;
  if (m) return m;
  const map = roomTexture('metal')?.map ?? null;
  m = new THREE.MeshStandardMaterial({ color: map ? '#ffffff' : PALETTE.silver, map, metalness: 0.75, roughness: 0.36 });
  cache.set('silver', m);
  return m;
}

/** 白色卡纸 / 画布布面 */
export function paperMaterial(color = '#f4f2ec', roughness = 0.95): THREE.MeshStandardMaterial {
  const key = `paper:${color}:${roughness}`;
  let m = cache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ color, roughness });
  cache.set(key, m);
  return m;
}

/**
 * 贴图片的材质：受灯光影响，再加一点点用图片自己当颜色的自发光（brightness），
 * 免得暗角落里的图看不清。读不到图时是浅灰色。
 */
export function pictureMaterial(map: THREE.Texture | null, brightness: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: map ? '#ffffff' : '#c9ccd3',
    map,
    roughness: 0.82,
    emissive: map ? '#ffffff' : '#000000',
    emissiveMap: map,
    emissiveIntensity: map ? brightness : 0,
  });
}

/** 一根从 a 到 b 的方木条（截面 w × d） */
export function beam(a: THREE.Vector3, b: THREE.Vector3, w: number, d: number, mat: THREE.Material): THREE.Mesh {
  const len = a.distanceTo(b);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, len, d), mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return mesh;
}

export function box(w: number, h: number, d: number, mat: THREE.Material | THREE.Material[]): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}
