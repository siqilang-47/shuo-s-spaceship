import { assetUrl, getContent } from '../../content/loadContent';

/**
 * 读取 public/content/albums.json 里的专辑清单，并算出唱片架上每张专辑侧脊的颜色。
 */
export interface Album {
  /** 在 albums.json 里排第几（从 0 开始） */
  index: number;
  title: string;
  subtitle?: string;
  /** 显示用的全名：「专辑名 · 副标题」 */
  fullTitle: string;
  coverUrl: string;
  /** 没有音频时是 undefined（放上唱片机会提示「这张还在路上」） */
  audioUrl?: string;
  /** albums.json 里写了 spineColor 就用它，没写就是 undefined，之后从封面里取 */
  spineColor?: string;
}

export const TAG = '[音乐买手店]';

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

export function readAlbums(): Album[] {
  let raw: unknown;
  try {
    raw = getContent().albums;
  } catch {
    raw = null;
  }
  const list = (raw as { albums?: unknown } | null)?.albums;
  if (!Array.isArray(list)) {
    console.warn(`${TAG} albums.json 读不到或者里面没有 albums 列表，唱片架先空着。`);
    return [];
  }
  const albums: Album[] = [];
  list.forEach((item, i) => {
    const a = (item ?? {}) as Record<string, unknown>;
    if (!isText(a.title) || !isText(a.cover)) {
      console.warn(`${TAG} albums.json 第 ${i + 1} 张专辑缺少 title（专辑名）或 cover（封面），先跳过它。`);
      return;
    }
    const subtitle = isText(a.subtitle) ? a.subtitle : undefined;
    albums.push({
      index: albums.length,
      title: a.title,
      subtitle,
      fullTitle: subtitle ? `${a.title} · ${subtitle}` : a.title,
      coverUrl: assetUrl(a.cover),
      audioUrl: isText(a.audio) ? assetUrl(a.audio) : undefined,
      spineColor: typeof a.spineColor === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(a.spineColor) ? a.spineColor : undefined,
    });
  });
  return albums;
}

// ------------------------------------------------------------ 从封面取侧脊颜色

/**
 * 侧脊能用的颜色：全部来自 docs/STYLE.md 的色板（深海军蓝、白、浅灰白、拉丝银、胡桃木、天蓝、绿植绿、猫黑），
 * 外加两种在色板范围里调深浅的蓝（中蓝、浅天蓝），让一排侧脊不至于只有两三种颜色。
 * 从封面取出主色以后，挑这里面最接近的一个——这样封面再花哨，侧脊也不会出现紫色、青色、金色。
 */
const SPINE_SWATCHES = [
  '#12204A', // 深海军蓝
  '#2B4488', // 中蓝（深海军蓝调亮）
  '#6FB4F2', // 天蓝
  '#B5D3F2', // 浅天蓝（天蓝调浅）
  '#F4F5F7', // 白
  '#D9DCE2', // 浅灰白
  '#B8BEC8', // 拉丝银
  '#5A3A28', // 深胡桃木
  '#4E9A3E', // 绿植绿
  '#14141A', // 猫黑
];

const SWATCH_RGB = SPINE_SWATCHES.map(hexToRgb);

/** 读封面图，取出主色，再换成色板里最接近的颜色。读不到图时返回深海军蓝 */
export async function spineColorFromCover(url: string): Promise<string> {
  try {
    const img = await loadImage(url);
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    if (!g) return SPINE_SWATCHES[0];
    g.drawImage(img, 0, 0, size, size);
    const { data } = g.getImageData(0, 0, size, size);

    // 把颜色分到“相近色”的格子里，数哪个格子最多（鲜艳一点的颜色多算一点分，免得总被大片背景盖过）
    const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const gg = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, gg, b);
      const min = Math.min(r, gg, b);
      const sat = max === 0 ? 0 : (max - min) / max;
      const w = 1 + sat * 1.5;
      const key = ((r >> 5) << 6) | ((gg >> 5) << 3) | (b >> 5);
      const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      e.n += w;
      e.r += r * w;
      e.g += gg * w;
      e.b += b * w;
      buckets.set(key, e);
    }
    let best = { n: 0, r: 0, g: 0, b: 0 };
    for (const e of buckets.values()) if (e.n > best.n) best = e;
    const main: [number, number, number] = [best.r / best.n, best.g / best.n, best.b / best.n];
    return nearestSwatch(main);
  } catch {
    console.warn(`${TAG} 读不到封面 ${url}，侧脊先用深海军蓝。`);
    return SPINE_SWATCHES[0];
  }
}

function nearestSwatch([r, g, b]: [number, number, number]): string {
  let best = 0;
  let bestD = Infinity;
  SWATCH_RGB.forEach(([sr, sg, sb], i) => {
    // 人眼对绿色最敏感、蓝色最不敏感，按这个比例算距离
    const rm = (r + sr) / 2;
    const d = (2 + rm / 256) * (r - sr) ** 2 + 4 * (g - sg) ** 2 + (2 + (255 - rm) / 256) * (b - sb) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return SPINE_SWATCHES[best];
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}
