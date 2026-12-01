/**
 * 彩色铅笔笔刷：让线条看起来像真的用彩铅画在纸上。
 *
 * 原理（大白话）：
 * - 先做一张“纸纹”小图（纸面上细细的凹凸颗粒），平铺在整张画布上、位置固定不动。
 * - 画线时，沿着手指/鼠标走过的路线，密密地盖很多个半透明的小圆点（“笔触点”），
 *   每个点都透过纸纹上色：纸纹凸起的地方颜色多、凹下去的地方颜色少，于是有了颗粒感。
 * - 每个点都很淡，叠在一起才显出颜色，所以同一个地方多画几遍会更深。
 * - 画得快：点更细、更淡；画得慢：更粗、更深。
 * - 路线先做平滑（把折线变成圆滑的曲线），点又盖得很密，所以线条是连贯的。
 *
 * 每一笔都记成“点的列表 + 随机种子”，重画时一模一样，所以撤销、刷新、导出 PNG 都保留铅笔质感。
 */

/**
 * ★ 想调铅笔质感，改这里 ★
 * 单位：像素，指台历大图原图上的像素（大图宽 1086 像素）。
 */
export const PENCIL = {
  /** 笔芯粗细（直径）。数字越大线越粗 */
  size: 12,
  /** 每个笔触点的透明度（0~1）。越大，一笔画下去越深；越小越透明、要多画几遍才深 */
  stampAlpha: 0.13,
  /** 笔触点之间的间距（相对于半径）。越小线越连贯、越细腻，但画起来越费电脑 */
  spacing: 0.28,
  /** 线条边缘的毛糙程度（0 = 光滑，0.3 = 很毛） */
  edgeJitter: 0.16,
  /** 纸纹颗粒大小。1 = 很细的颗粒，3 = 粗颗粒 */
  grainSize: 1.4,
  /** 纸纹深浅对比（0~1）。越大颗粒越明显，越小越接近实心线 */
  grainContrast: 0.75,
  /** 纸纹凹下去的地方最少留多少颜色（0~1）。越小颗粒间的“白点”越明显 */
  grainFloor: 0.18,
  /** 速度影响：手速达到 fastSpeed（像素/毫秒）时，线变成 fastWidth 倍粗、fastAlpha 倍深 */
  fastSpeed: 2.4,
  fastWidth: 0.7,
  fastAlpha: 0.55,
};

/** 橡皮：只擦画上去的铅笔线（不碰台历原图和贴纸） */
export const ERASER = {
  /** 橡皮直径（像素） */
  size: 34,
};

export interface Stroke {
  tool: 'pencil' | 'eraser';
  color: string;
  /** 随机种子：同一笔每次重画的颗粒、毛边都一样 */
  seed: number;
  /** 依次是 x, y, t（毫秒，从这一笔开始算），三个数一组 */
  pts: number[];
}

// ------------------------------------------------------------ 纸纹

let grainCanvas: HTMLCanvasElement | null = null;

/** 一张可以无缝平铺的纸纹灰度图（透明度 = 纸面凸起的程度） */
function paperGrain(): HTMLCanvasElement {
  if (grainCanvas) return grainCanvas;
  const size = 256;
  const rand = mulberry32(20261211);
  // 两层随机：细颗粒 + 稍大一点的起伏，叠起来像纸面
  const layer = (wanted: number) => {
    // 格子数取整，保证纸纹左右、上下能无缝接上
    const n = Math.max(2, Math.round(size / wanted));
    const cell = size / n;
    const grid = Array.from({ length: n * n }, () => rand());
    return (x: number, y: number) => {
      const gx = x / cell;
      const gy = y / cell;
      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      const fx = smooth(gx - x0);
      const fy = smooth(gy - y0);
      const at = (i: number, j: number) => grid[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
      const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
      const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
      return top * (1 - fy) + bottom * fy;
    };
  };
  const fine = layer(PENCIL.grainSize);
  const soft = layer(PENCIL.grainSize * 4);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = 0.62 * fine(x, y) + 0.38 * soft(x, y);
      // 对比度：把中间值拉开，凸起的更实、凹下去的更空
      const c = Math.min(1, Math.max(0, 0.5 + (v - 0.5) * (1 + PENCIL.grainContrast * 3)));
      const a = PENCIL.grainFloor + (1 - PENCIL.grainFloor) * c;
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  grainCanvas = canvas;
  return canvas;
}

const patterns = new Map<string, CanvasPattern>();

/** 某个颜色的“透过纸纹上色”的填充样式（颜色只落在纸纹凸起的地方） */
function grainPattern(ctx: CanvasRenderingContext2D, color: string): CanvasPattern | string {
  const cached = patterns.get(color);
  if (cached) return cached;
  const grain = paperGrain();
  const tinted = document.createElement('canvas');
  tinted.width = grain.width;
  tinted.height = grain.height;
  const t = tinted.getContext('2d')!;
  t.drawImage(grain, 0, 0);
  t.globalCompositeOperation = 'source-in';
  t.fillStyle = color;
  t.fillRect(0, 0, tinted.width, tinted.height);
  const pattern = ctx.createPattern(tinted, 'repeat');
  if (!pattern) return color;
  patterns.set(color, pattern);
  return pattern;
}

// ------------------------------------------------------------ 画一笔

/**
 * 一笔的绘制器：一个点一个点地喂进来，边喂边画（画的时候）；
 * 重画时把同样的点再喂一遍，结果一模一样（撤销、刷新、导出时）。
 */
export class StrokeRenderer {
  private readonly rand: () => number;
  private readonly pts: Array<{ x: number; y: number; t: number }> = [];
  private carry = 0; // 距离下一个笔触点还差多少
  private speed = 0; // 平滑后的手速
  private width: number;
  private alpha: number;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly stroke: Stroke,
  ) {
    this.rand = mulberry32(stroke.seed);
    this.width = stroke.tool === 'eraser' ? ERASER.size : PENCIL.size;
    this.alpha = PENCIL.stampAlpha;
  }

  /** 把整笔一次画完（重画用） */
  static replay(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
    const r = new StrokeRenderer(ctx, stroke);
    for (let i = 0; i < stroke.pts.length; i += 3) r.add(stroke.pts[i], stroke.pts[i + 1], stroke.pts[i + 2]);
    r.end();
  }

  /** 新来一个点。路线用“相邻两点中点”做平滑曲线，所以总是画到上一个点附近，最后 end() 补齐 */
  add(x: number, y: number, t: number): void {
    const prev = this.pts[this.pts.length - 1];
    if (prev && Math.hypot(x - prev.x, y - prev.y) < 0.5) return; // 几乎没动，不算
    this.pts.push({ x, y, t });
    const n = this.pts.length;
    if (n === 1) {
      this.stampAt(x, y, 1);
      return;
    }
    if (prev) this.updateSpeed(prev, { x, y, t });
    if (n === 2) {
      // 第一段：从起点画到两点中间
      const a = this.pts[0];
      this.line(a, mid(a, this.pts[1]));
      return;
    }
    const a = this.pts[n - 3];
    const b = this.pts[n - 2];
    const c = this.pts[n - 1];
    this.curve(mid(a, b), b, mid(b, c));
  }

  /** 一笔结束：画完最后半段 */
  end(): void {
    const n = this.pts.length;
    if (n >= 2) this.line(mid(this.pts[n - 2], this.pts[n - 1]), this.pts[n - 1]);
  }

  private updateSpeed(a: { x: number; y: number; t: number }, b: { x: number; y: number; t: number }): void {
    const dt = Math.max(1, b.t - a.t);
    const v = Math.hypot(b.x - a.x, b.y - a.y) / dt;
    this.speed = this.speed * 0.75 + v * 0.25; // 平滑一下，粗细深浅不会忽大忽小
    if (this.stroke.tool === 'eraser') return;
    const f = Math.min(1, this.speed / PENCIL.fastSpeed); // 0 = 很慢，1 = 很快
    this.width = PENCIL.size * (1 + (PENCIL.fastWidth - 1) * f);
    this.alpha = PENCIL.stampAlpha * (1 + (PENCIL.fastAlpha - 1) * f);
  }

  private line(a: { x: number; y: number }, b: { x: number; y: number }): void {
    this.walk((s) => ({ x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s }), Math.hypot(b.x - a.x, b.y - a.y));
  }

  private curve(a: { x: number; y: number }, ctrl: { x: number; y: number }, b: { x: number; y: number }): void {
    const at = (s: number) => ({
      x: (1 - s) * (1 - s) * a.x + 2 * (1 - s) * s * ctrl.x + s * s * b.x,
      y: (1 - s) * (1 - s) * a.y + 2 * (1 - s) * s * ctrl.y + s * s * b.y,
    });
    const approx = Math.hypot(ctrl.x - a.x, ctrl.y - a.y) + Math.hypot(b.x - ctrl.x, b.y - ctrl.y);
    this.walk(at, approx);
  }

  /** 沿着一段路线，每隔 spacing 盖一个笔触点 */
  private walk(at: (s: number) => { x: number; y: number }, length: number): void {
    if (length <= 0) return;
    const steps = Math.max(2, Math.ceil(length / 0.5));
    let prev = at(0);
    for (let k = 1; k <= steps; k++) {
      const p = at(k / steps);
      let d = Math.hypot(p.x - prev.x, p.y - prev.y);
      let from = prev;
      const gap = Math.max(0.4, (this.width / 2) * (this.stroke.tool === 'eraser' ? 0.35 : PENCIL.spacing));
      while (this.carry + d >= gap) {
        const need = gap - this.carry;
        const f = need / d;
        const q = { x: from.x + (p.x - from.x) * f, y: from.y + (p.y - from.y) * f };
        this.stampAt(q.x, q.y, 1);
        from = q;
        d -= need;
        this.carry = 0;
      }
      this.carry += d;
      prev = p;
    }
  }

  private stampAt(x: number, y: number, strength: number): void {
    const ctx = this.ctx;
    const r = this.width / 2;
    if (this.stroke.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      return;
    }
    // 毛边：每个点的位置和大小都轻微随机
    const j = PENCIL.edgeJitter;
    const jx = (this.rand() - 0.5) * 2 * j * r;
    const jy = (this.rand() - 0.5) * 2 * j * r;
    const rr = r * (1 - j / 2 + this.rand() * j);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = Math.min(1, this.alpha * strength * (0.8 + this.rand() * 0.4));
    ctx.fillStyle = grainPattern(ctx, this.stroke.color);
    ctx.beginPath();
    ctx.arc(x + jx, y + jy, rr, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// ------------------------------------------------------------ 小工具

function mid(a: { x: number; y: number }, b: { x: number; y: number }) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** 可重复的随机数：同一个种子每次出来的数一样 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
