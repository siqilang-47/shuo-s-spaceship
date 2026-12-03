import * as THREE from 'three';

/**
 * 像素音符：从被点的那块屏幕上沿飘出来，一边往上飘一边左右晃，最后淡掉。
 * 音符图是代码画的小像素图（单音符 ♪ 和双音符 ♫），贴图用最近点取色，边缘是方的。
 */

const NOTE_SINGLE = [
  '...XX...',
  '...XXX..',
  '...X.XX.',
  '...X..X.',
  '...X....',
  '...X....',
  '.XXX....',
  'XXXX....',
  'XXXX....',
  '.XX.....',
];
const NOTE_DOUBLE = [
  '...XXXXXX',
  '...XXXXXX',
  '...X....X',
  '...X....X',
  '...X....X',
  '.XXX..XXX',
  'XXXX.XXXX',
  'XXXX.XXXX',
  '.XX...XX.',
];
const COLORS = ['#FFE14D', '#5CF2FF', '#FF8FB8', '#F4F5F7'];
/** 一个音符多大（米）、飘多高、飘多久（秒） */
const NOTE = { size: 0.075, rise: 0.32, life: 1.6, sway: 0.035 };

const textures = new Map<string, THREE.Texture>();

function noteTexture(shape: string[], color: string): THREE.Texture {
  const key = `${shape.length}|${color}`;
  const hit = textures.get(key);
  if (hit) return hit;
  const w = Math.max(...shape.map((r) => r.length));
  const h = shape.length;
  // 外面加一圈深色描边，在深蓝墙前面也看得清
  const c = document.createElement('canvas');
  c.width = w + 2;
  c.height = h + 2;
  const ctx = c.getContext('2d')!;
  const on = (x: number, y: number) => shape[y]?.[x] === 'X';
  ctx.fillStyle = '#05060B';
  for (let y = -1; y <= h; y++) {
    for (let x = -1; x <= w; x++) {
      if (on(x, y)) continue;
      if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) ctx.fillRect(x + 1, y + 1, 1, 1);
    }
  }
  ctx.fillStyle = color;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) ctx.fillRect(x + 1, y + 1, 1, 1);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  textures.set(key, tex);
  return tex;
}

interface Flying {
  sprite: THREE.Sprite;
  from: THREE.Vector3;
  age: number;
  delay: number;
  phase: number;
  drift: number;
}

export class PixelNotes {
  private readonly flying: Flying[] = [];

  constructor(private readonly parent: THREE.Object3D) {}

  /** 从 at（电视墙坐标系）飘出 count 个音符，一个接一个 */
  burst(at: THREE.Vector3, count = 3): void {
    for (let i = 0; i < count; i++) {
      const shape = Math.random() < 0.4 ? NOTE_DOUBLE : NOTE_SINGLE;
      const tex = noteTexture(shape, COLORS[Math.floor(Math.random() * COLORS.length)]);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 });
      const sprite = new THREE.Sprite(mat);
      const img = tex.image as { width: number; height: number };
      sprite.scale.set((NOTE.size * img.width) / img.height, NOTE.size, 1);
      sprite.raycast = () => {}; // 音符点不到
      sprite.renderOrder = 5;
      const from = at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.12, 0.02, 0.03));
      sprite.position.copy(from);
      this.parent.add(sprite);
      this.flying.push({ sprite, from, age: 0, delay: i * 0.22, phase: Math.random() * Math.PI * 2, drift: (Math.random() - 0.5) * 0.08 });
    }
  }

  update(dt: number): void {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      if (f.delay > 0) {
        f.delay -= dt;
        continue;
      }
      f.age += dt;
      const k = f.age / NOTE.life;
      if (k >= 1) {
        f.sprite.removeFromParent();
        f.sprite.material.dispose();
        this.flying.splice(i, 1);
        continue;
      }
      // 一格一格往上跳（像素动画的感觉），左右轻轻晃
      const rise = Math.floor(k * 16) / 16;
      f.sprite.position.set(
        f.from.x + Math.sin(f.phase + k * 7) * NOTE.sway + f.drift * k,
        f.from.y + rise * NOTE.rise,
        f.from.z,
      );
      f.sprite.material.opacity = k < 0.1 ? k / 0.1 : k > 0.65 ? (1 - k) / 0.35 : 1;
    }
  }
}
