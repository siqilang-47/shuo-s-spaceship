import * as THREE from 'three';
import { assetUrl, type ContentBundle } from '../content/loadContent';
import { loadingManager } from './loading';
import { OBJECTS } from './objects';

/**
 * 飞船舱的六张贴图（地板、上下墙、天花板、胡桃木、金属）。
 * 路径和铺设大小写在 public/content/room.json 里，换贴图不用改代码。
 *
 * 贴图走 loadingManager，所以算进加载进度条；进飞船时已经全部下载好。
 * 某张读不到时只在控制台提示，对应的表面改用纯色，不会白屏。
 *
 * 另外也在这里下载 objects.ts 里物件的贴图（picture 字段，比如台历、手稿的远看图），一样算进进度条。
 */
export type RoomTextureName = 'floor' | 'wallUpper' | 'wallLower' | 'ceiling' | 'walnut' | 'metal';

export interface RoomTexture {
  map: THREE.Texture;
  /** 一张贴图在场景里铺多少米（墙面两张不用这个值） */
  size: number;
}

const NAMES: RoomTextureName[] = ['floor', 'wallUpper', 'wallLower', 'ceiling', 'walnut', 'metal'];
const TAG = '[飞船贴图]';
const textures: Partial<Record<RoomTextureName, RoomTexture>> = {};

/**
 * 开始下载贴图。要在网页一打开就调用（和读取内容同时），
 * 这样进度条从一开始就把贴图算进去，不会出现“到 100% 又往回跳”。
 */
export function loadRoomTextures(content: Promise<ContentBundle>): Promise<void> {
  // 先占一个位置：内容 JSON 读完之前，进度条也知道后面还有贴图要等
  const placeholder = 'room-textures';
  loadingManager.itemStart(placeholder);

  return content
    .then(async (bundle) => {
      const room = bundle.room as { textures?: Record<string, { image?: unknown; size?: unknown }> } | null;
      const list = room?.textures ?? {};
      const loader = new THREE.TextureLoader(loadingManager);
      await Promise.all(
        NAMES.map(async (name) => {
          const entry = list[name];
          if (!entry || typeof entry.image !== 'string') {
            console.warn(`${TAG} room.json 里没有「${name}」的贴图，这一部分先用纯色代替。`);
            return;
          }
          try {
            const map = await loader.loadAsync(assetUrl(entry.image));
            map.colorSpace = THREE.SRGBColorSpace;
            map.wrapS = map.wrapT = THREE.RepeatWrapping;
            map.anisotropy = 8; // 斜着看地板时更清楚（显卡不支持时会自动降低）
            textures[name] = { map, size: typeof entry.size === 'number' && entry.size > 0 ? entry.size : 1 };
          } catch {
            console.warn(`${TAG} 读不到贴图 public/${entry.image}（「${name}」），这一部分先用纯色代替。`);
          }
        }),
      );
      await loadObjectPictures(bundle, loader);
    })
    .catch((err) => console.warn(`${TAG} 读取贴图时出错，飞船先用纯色显示：`, err))
    .finally(() => loadingManager.itemEnd(placeholder));
}

/**
 * 拿某张贴图（没读到就是 null）。
 * 贴图本身只重复 1 次；模型的 UV 坐标按“米 ÷ size”算好，所以同一张图到处共用也不会被拉伸。
 */
export function roomTexture(name: RoomTextureName): RoomTexture | null {
  return textures[name] ?? null;
}

// ------------------------------------------------------------ 物件贴图（objects.ts 的 picture）

const pictures = new Map<string, THREE.Texture>();

/** 'desk.manuscript.pages.0' → 去 desk.json 里找 manuscript.pages[0] 的路径 */
function resolvePath(bundle: ContentBundle, ref: string): string | null {
  const [file, ...keys] = ref.split('.');
  let v: unknown = (bundle as Record<string, unknown>)[file];
  for (const k of keys) {
    if (v === null || typeof v !== 'object') return null;
    v = (v as Record<string, unknown>)[k];
  }
  return typeof v === 'string' && v.trim() ? v : null;
}

async function loadObjectPictures(bundle: ContentBundle, loader: THREE.TextureLoader): Promise<void> {
  const refs = new Map<string, string>(); // 引用 → 用到它的物件名
  for (const o of OBJECTS) {
    for (const piece of [o, ...(o.parts ?? [])]) if (piece.picture) refs.set(piece.picture, o.name);
  }
  await Promise.all(
    [...refs].map(async ([ref, name]) => {
      const path = resolvePath(bundle, ref);
      if (!path) {
        console.warn(`${TAG} 「${name}」要贴的图在内容配置里找不到（${ref}），先用纯色代替。`);
        return;
      }
      try {
        const map = await loader.loadAsync(assetUrl(path));
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 8;
        pictures.set(ref, map);
      } catch {
        console.warn(`${TAG} 读不到「${name}」的贴图 public/${path}，先用纯色代替。`);
      }
    }),
  );
}

/** 拿物件贴图（没读到就是 null） */
export function objectPicture(ref: string): THREE.Texture | null {
  return pictures.get(ref) ?? null;
}
