import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assetUrl, getContent, type ContentBundle } from '../../content/loadContent';
import { loadingManager } from '../../scene/loading';
import type { WallId } from '../../scene/objects';

/**
 * 读 public/content/decor.json，并在加载阶段把装饰的图片下载好（算进进度条，
 * 这样进飞船时相框大小已经按图片比例算好，不会先空着再跳一下）。
 */
export const TAG = '[装饰]';

export type DecorType = 'easel' | 'frame' | 'poster' | 'board';

export interface DecorPiece {
  name: string;
  /** 图片里四个角（左上、右上、右下、左下），0~1 */
  corners: Array<[number, number]>;
  /** 图钉位置（绕它晃），0~1 */
  pin: [number, number];
}

export interface DecorItem {
  id: string;
  name: string;
  type: DecorType;
  image: string;
  /** 毛毡板：纸片位置补成软木的底图（npm run decor:models 生成）；空着 = 直接用 image */
  base: string;
  /** 正式模型（assets/models/xxx.glb）；空着或文件不在 = 代码拼的几何体 */
  model: string;
  wall: WallId;
  x: number;
  y: number;
  width: number;
  height: number;
  out: number;
  tilt: number;
  turn: number;
  style: 'walnut' | 'silver' | 'wood';
  mat: number;
  mount: 'none' | 'clips' | 'frame';
  zoom: boolean;
  pieces: DecorPiece[];
}

export interface DecorConfig {
  enabled: boolean;
  brightness: number;
  /** 推近时镜头停在离画面多远（米） */
  zoomDistance: number;
  items: DecorItem[];
}

const WALLS: WallId[] = ['front', 'right', 'back', 'left'];
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);

export function readConfig(bundle: ContentBundle = getContent()): DecorConfig {
  const raw = (bundle.decor ?? null) as Record<string, unknown> | null;
  if (!raw) return { enabled: false, brightness: 0, zoomDistance: 1.6, items: [] };
  const zoomAll = raw.zoom !== false;
  const items: DecorItem[] = [];
  const seen = new Set<string>();
  for (const r of Array.isArray(raw.items) ? (raw.items as Array<Record<string, unknown>>) : []) {
    if (!r || typeof r.id !== 'string' || typeof r.image !== 'string' || !r.image.trim()) continue;
    if (seen.has(r.id)) {
      console.warn(`${TAG} decor.json 里有两个 id 都叫「${r.id}」，后面那个先不摆。`);
      continue;
    }
    seen.add(r.id);
    const type = pick(r.type, ['easel', 'frame', 'poster', 'board'] as const, 'frame');
    const size = Array.isArray(r.pixelSize) && r.pixelSize.length === 2 ? (r.pixelSize as number[]) : [1, 1];
    const toUv = (p: unknown): [number, number] => {
      const a = Array.isArray(p) ? (p as number[]) : [0, 0];
      return [num(a[0], 0) / (size[0] || 1), num(a[1], 0) / (size[1] || 1)];
    };
    const pieces: DecorPiece[] = [];
    for (const p of Array.isArray(r.pieces) ? (r.pieces as Array<Record<string, unknown>>) : []) {
      if (!Array.isArray(p?.corners) || p.corners.length !== 4) continue;
      pieces.push({ name: typeof p.name === 'string' ? p.name : '', corners: p.corners.map(toUv), pin: toUv(p.pin) });
    }
    items.push({
      id: r.id,
      name: typeof r.name === 'string' ? r.name : r.id,
      type,
      image: r.image,
      base: typeof r.base === 'string' ? r.base.trim() : '',
      model: typeof r.model === 'string' ? r.model.trim() : '',
      wall: pick(r.wall, WALLS, 'front'),
      x: num(r.x, 0),
      y: num(r.y, type === 'easel' ? 0 : 1.6),
      width: Math.max(0.05, num(r.width, 0.5)),
      height: Math.max(0.3, num(r.height, 1.5)),
      out: num(r.out, type === 'easel' ? 0.3 : 0),
      tilt: num(r.tilt, 0),
      turn: num(r.turn, 0),
      style: pick(r.style, ['walnut', 'silver', 'wood'] as const, type === 'board' ? 'wood' : 'walnut'),
      mat: Math.max(0, num(r.mat, type === 'frame' ? 0.03 : 0)),
      mount: pick(r.mount, ['none', 'clips', 'frame'] as const, 'none'),
      zoom: typeof r.zoom === 'boolean' ? r.zoom : zoomAll,
      pieces,
    });
  }
  return { enabled: raw.enabled !== false, brightness: Math.max(0, num(raw.brightness, 0.18)), zoomDistance: Math.max(0.6, num(raw.zoomDistance, 1.6)), items };
}

const textures = new Map<string, THREE.Texture>();
const models = new Map<string, THREE.Object3D>();

/** 网页一打开就调用（和读内容同时），装饰图片算进进度条 */
export function preloadDecor(content: Promise<ContentBundle>): Promise<void> {
  const placeholder = 'decor-pictures';
  loadingManager.itemStart(placeholder);
  return content
    .then(async (bundle) => {
      const cfg = readConfig(bundle);
      if (!cfg.enabled) return;
      const loader = new THREE.TextureLoader(loadingManager);
      const gltf = new GLTFLoader(loadingManager).setMeshoptDecoder(MeshoptDecoder);
      const modelLoads = [...new Set(cfg.items.map((i) => i.model).filter(Boolean))].map(async (path) => {
        try {
          const head = await fetch(assetUrl(path), { method: 'HEAD' });
          if (!head.ok || (head.headers.get('content-type') ?? '').includes('text/html')) return; // 文件不在：用代码拼的
          models.set(path, (await gltf.loadAsync(assetUrl(path))).scene);
        } catch (err) {
          console.warn(`${TAG} 模型 public/${path} 读不出来，先用代码拼的几何体：`, err);
        }
      });
      await Promise.all([
        ...modelLoads,
        ...[...new Set(cfg.items.flatMap((i) => (i.base ? [i.image, i.base] : [i.image])))].map(async (path) => {
          try {
            const map = await loader.loadAsync(assetUrl(path));
            map.colorSpace = THREE.SRGBColorSpace;
            map.anisotropy = 8;
            textures.set(path, map);
          } catch {
            console.warn(`${TAG} 读不到图片 public/${path}，这个装饰先用浅灰色代替。`);
          }
        }),
      ]);
    })
    .catch((err) => console.warn(`${TAG} 准备装饰图片时出错：`, err))
    .finally(() => loadingManager.itemEnd(placeholder));
}

/** 读好的模型（每次拿到的是一份新的副本）；没有就是 null */
export function decorModel(path: string): THREE.Object3D | null {
  const m = path ? models.get(path) : undefined;
  return m ? m.clone(true) : null;
}

export function decorTexture(path: string): THREE.Texture | null {
  return textures.get(path) ?? null;
}

/** 图片宽 ÷ 高（读不到图时按 4:3） */
export function imageAspect(tex: THREE.Texture | null): number {
  const img = tex?.image as { width?: number; height?: number } | undefined;
  return img?.width && img?.height ? img.width / img.height : 4 / 3;
}
