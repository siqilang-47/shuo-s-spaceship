import { assetUrl } from '../../content/loadContent';
import type { ShapeDef } from './config';

/**
 * 形状烟花的「落点」：把图片里白色（亮）的像素找出来，变成一串点。
 * 图片黑底白线、透明底白线都行（亮度 × 不透明度 > 一半就算白）。
 * 点的坐标已经居中、按形状最长边缩放到 -0.5 ~ 0.5，y 朝下（和屏幕一样）。
 * 每张图只读一次，结果记下来；读不到的图只在控制台提示一次，以后这张就当普通烟花放。
 */
export interface ShapePoints {
  def: ShapeDef;
  /** x0, y0, x1, y1 … */
  pts: Float32Array;
  count: number;
  /** 形状半宽、半高（同一个单位，最长的那边是 0.5） */
  halfW: number;
  halfH: number;
}

const TAG = '[烟花]';
/** 采样时把图缩到这么大（最长边，像素）：够看清形状，又不会点太多 */
const SAMPLE_SIZE = 220;

const cache = new Map<string, Promise<ShapePoints | null>>();

export function loadShape(def: ShapeDef): Promise<ShapePoints | null> {
  const key = def.text ? `text:${def.text}` : def.image;
  let p = cache.get(key);
  if (!p) {
    p = def.text ? Promise.resolve(sampleCanvas(def, textCanvas(def.text))) : sample(def);
    cache.set(key, p);
  }
  return p;
}

/** 文字形状：用系统的粗体中文字把字写在画布上（白字黑底），再和图片一样找白点 */
function textCanvas(text: string): HTMLCanvasElement {
  const size = 96;
  const font = `700 ${size}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`;
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d')!;
  c.font = font;
  const w = Math.ceil(c.measureText(text).width) + 16;
  canvas.width = Math.max(16, w);
  canvas.height = Math.round(size * 1.3);
  c.fillStyle = '#000';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.font = font;
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, canvas.width / 2, canvas.height / 2);
  return canvas;
}

/** 进烟花界面时先把所有形状读好，第一发就不用等 */
export function preloadShapes(defs: ShapeDef[]): void {
  for (const d of defs) void loadShape(d);
}

async function sample(def: ShapeDef): Promise<ShapePoints | null> {
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = assetUrl(def.image);
    await img.decode();
    return sampleCanvas(def, img);
  } catch {
    console.warn(`${TAG} 形状图片读不到：${def.image}（检查 public/${def.image} 在不在、fireworks.json 里路径写对没有）`);
    return null;
  }
}

function sampleCanvas(def: ShapeDef, src: HTMLImageElement | HTMLCanvasElement): ShapePoints | null {
  const sw = src instanceof HTMLImageElement ? src.naturalWidth : src.width;
  const sh = src instanceof HTMLImageElement ? src.naturalHeight : src.height;
  // 文字笔画细、又是横长条，采样大一点才看得清
  const k = (def.text ? SAMPLE_SIZE * 1.6 : SAMPLE_SIZE) / Math.max(sw, sh, 1);
  const w = Math.max(1, Math.round(sw * k));
  const h = Math.max(1, Math.round(sh * k));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(src, 0, 0, w, h);
  const data = c.getImageData(0, 0, w, h).data;

  const xs: number[] = [];
  const ys: number[] = [];
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const lum = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;
      if (lum * (data[i + 3] / 255) < 0.5) continue;
      xs.push(x);
      ys.push(y);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (xs.length < 20) {
    console.warn(`${TAG} 形状「${def.name}」里几乎没有白色的地方，当普通烟花放。图片要黑底白线或透明底白线`);
    return null;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const span = Math.max(maxX - minX, maxY - minY, 1);
  const pts = new Float32Array(xs.length * 2);
  for (let i = 0; i < xs.length; i++) {
    pts[i * 2] = (xs[i] - cx) / span;
    pts[i * 2 + 1] = (ys[i] - cy) / span;
  }
  return { def, pts, count: xs.length, halfW: (maxX - minX) / span / 2, halfH: (maxY - minY) / span / 2 };
}

/** 从形状的所有亮点里随机挑 n 个（不重复；亮点不够就全用） */
export function pickPoints(shape: ShapePoints, n: number): Float32Array {
  const total = shape.count;
  const take = Math.min(n, total);
  const idx = new Uint32Array(total);
  for (let i = 0; i < total; i++) idx[i] = i;
  const out = new Float32Array(take * 2);
  for (let i = 0; i < take; i++) {
    const j = i + Math.floor(Math.random() * (total - i));
    const t = idx[i];
    idx[i] = idx[j];
    idx[j] = t;
    out[i * 2] = shape.pts[idx[i] * 2];
    out[i * 2 + 1] = shape.pts[idx[i] * 2 + 1];
  }
  return out;
}
