import { assetUrl } from '../../content/loadContent';
import { PALETTE as C, PLAYER_SPRITE, type Sprite } from './sprites';

/**
 * 按“像素格”画画的小工具：游戏画面是 320×180 格，按窗口大小整体放大。
 * 图片一律最近邻放大（imageSmoothingEnabled = false），像素保持方方正正。
 * 主体（game.ts）和每关的小游戏（minigames/）都用它。
 */
export const W = 320;
export const H = 180;

export class Painter {
  scale = 1;
  /** 画面右上角被「放弃」按钮挡住多宽（像素格），顶部右边的字往左让开 */
  reserveRight = 0;
  constructor(readonly ctx: CanvasRenderingContext2D) {}

  /** 跟着 canvas 的真实像素大小重新算放大倍数 */
  fit(canvas: HTMLCanvasElement, el: HTMLElement): void {
    const r = el.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.scale = canvas.width / W;
  }

  clear(color: string): void {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }

  rect(x: number, y: number, w: number, h: number, color: string, alpha = 1): void {
    const s = this.scale;
    const ctx = this.ctx;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x * s), Math.round(y * s), Math.ceil(w * s), Math.ceil(h * s));
    ctx.globalAlpha = 1;
  }

  /** 像素风的方框：2 格粗的边 + 里面的底色，四个角缺一格 */
  pixelBox(x: number, y: number, w: number, h: number, border: string, fill: string): void {
    this.rect(x + 1, y, w - 2, h, border);
    this.rect(x, y + 1, w, h - 2, border);
    this.rect(x + 2, y + 2, w - 4, h - 4, fill);
  }

  text(str: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', weight = 400, alpha = 1): void {
    const s = this.scale;
    const ctx = this.ctx;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.font = `${weight} ${size * s}px -apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
    ctx.fillText(str, Math.round(x * s), Math.round(y * s));
    ctx.globalAlpha = 1;
  }

  sprite(spr: Sprite | undefined, x: number, y: number, size: number, tint?: string, flip = false): void {
    if (!spr) return;
    spr.rows.forEach((row, j) => {
      [...row].forEach((ch, i) => {
        const color = spr.colors[ch];
        if (!color) return;
        const col = flip ? row.length - 1 - i : i;
        this.rect(x + col * size, y + j * size, size, size, tint ?? color);
      });
    });
  }

  /** 画一张图（左上角在 x, y；w/h 是像素格，不写就用图片原大小）；flip = 左右翻转 */
  image(
    img: CanvasImageSource & { width: number; height: number },
    x: number,
    y: number,
    w = img.width,
    h = img.height,
    flip = false,
  ): void {
    const s = this.scale;
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    const px = Math.round(x * s);
    const py = Math.round(y * s);
    const pw = Math.round(w * s);
    const ph = Math.round(h * s);
    if (!flip) {
      ctx.drawImage(img, px, py, pw, ph);
      return;
    }
    ctx.save();
    ctx.translate(px + pw, py);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, pw, ph);
    ctx.restore();
  }

  /** 绕 (cx, cy) 转 angle 弧度来画（平衡木上倾斜的主角用） */
  rotated(cx: number, cy: number, angle: number, draw: () => void): void {
    const s = this.scale;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(cx * s, cy * s);
    ctx.rotate(angle);
    ctx.translate(-cx * s, -cy * s);
    draw();
    ctx.restore();
  }
}

// ---------------------------------------------------------------- 像素图片（懒加载，不进加载进度条）

const images = new Map<string, HTMLImageElement | null>();

/**
 * 读一张像素图（game.json 里写的路径）。第一次调用时开始下载，下载好之前返回 null（先画色块），
 * 下载好以后返回图片。路径为空或文件不在，一直返回 null，控制台提示一次。
 */
export function gameImage(path: string, quiet = false): HTMLImageElement | null {
  if (!path) return null;
  if (images.has(path)) {
    const img = images.get(path)!;
    return img && img.complete && img.naturalWidth ? img : null;
  }
  const img = new Image();
  img.decoding = 'async';
  img.onerror = () => {
    images.set(path, null);
    if (!quiet) console.warn(`[小游戏] 像素图 public/${path} 读不到，先用色块代替。`);
  };
  img.src = assetUrl(path);
  images.set(path, img);
  return null;
}

/** 预先开始下载（进游戏时调用，等走到那里时图已经在了） */
export function preloadImages(paths: string[]): void {
  for (const p of paths) gameImage(p);
}

const outlines = new WeakMap<HTMLImageElement, HTMLCanvasElement>();

/**
 * 收藏品还没拿到时的“灰色轮廓版”：只留图标最外面一圈像素，涂成灰色，里面空着。
 */
export function grayOutline(img: HTMLImageElement): HTMLCanvasElement {
  const cached = outlines.get(img);
  if (cached) return cached;
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const src = document.createElement('canvas');
  src.width = w;
  src.height = h;
  const g = src.getContext('2d')!;
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, w, h);
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data.data[(y * w + x) * 4 + 3] > 128;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const o = out.getContext('2d')!;
  const [r, gg, b] = [1, 3, 5].map((i) => parseInt(C.dimText.slice(i, i + 2), 16));
  const od = o.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!solid(x, y)) continue;
      const edge = !solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1);
      const i = (y * w + x) * 4;
      od.data[i] = r;
      od.data[i + 1] = gg;
      od.data[i + 2] = b;
      od.data[i + 3] = edge ? 255 : 40; // 里面留一点点影子，看得出形状
    }
  o.putImageData(od, 0, 0);
  outlines.set(img, out);
  return out;
}

// ---------------------------------------------------------------- 主角

/** 主角高 32 格；色块版是 10×16 的小人放大 2 倍 */
export const PLAYER_H = 32;

/**
 * 画主角：脚底中心在 (x, bottom)。
 * walking 时一上一下小弹跳（step 是走路的相位），facing = -1 时左右翻转。
 * game.json 里 player 有图就画图，没有就画色块小人。
 */
export function drawPlayer(p: Painter, playerPath: string, x: number, bottom: number, facing: 1 | -1, step = 0): void {
  const bob = step ? Math.round(Math.abs(Math.sin(step)) * 2) : 0;
  const img = gameImage(playerPath);
  if (img) {
    const h = PLAYER_H;
    const w = Math.round((img.naturalWidth / img.naturalHeight) * h);
    p.image(img, Math.round(x - w / 2), bottom - h - bob, w, h, facing < 0);
    return;
  }
  const size = 2;
  const w = PLAYER_SPRITE.rows[0].length * size;
  const h = PLAYER_SPRITE.rows.length * size;
  p.sprite(PLAYER_SPRITE, Math.round(x - w / 2), bottom - h - bob, size, undefined, facing < 0);
}

/** 画一张高度固定的图（宽按比例），脚底中心在 (x, bottom)；图还没好就返回 false */
export function drawStanding(p: Painter, path: string, x: number, bottom: number, height: number, flip = false): boolean {
  const img = gameImage(path);
  if (!img) return false;
  const w = Math.round((img.naturalWidth / img.naturalHeight) * height);
  p.image(img, Math.round(x - w / 2), bottom - height, w, height, flip);
  return true;
}
