import { gameImage } from './paint';
import { PALETTE as C } from './sprites';

/**
 * 「放弃」以后画面正中的像素沙漏：每一秒里沙子从上往下流（前 0.8 秒），然后整个沙漏翻个身（后 0.2 秒），
 * 翻过来以后满的那一头又在上面，接着流。
 * 默认用代码画（13×21 格）；game.json → giveUp.hourglass 指的图片在的话就用那张图（只翻身，不画沙子）。
 */
const GW = 13;
const GH = 21;
const FLOW = 0.8; // 每秒里沙子流多久，剩下的时间用来翻身

/** 第 r 行玻璃里面的半宽（0 = 只有中间一格）；-1 = 这一行不是玻璃 */
function halfWidth(r: number): number {
  if (r >= 2 && r <= 9) return Math.max(0, Math.round(((9 - r) / 7) * 5));
  if (r === 10) return 0;
  if (r >= 11 && r <= 18) return Math.max(0, Math.round(((r - 11) / 7) * 5));
  return -1;
}

/** 上半 / 下半玻璃里的格子，按“沙子先填哪格”排好：上半从细腰往上，下半从底往上；同一行从中间往两边 */
function cells(top: boolean): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const rows = top ? [9, 8, 7, 6, 5, 4, 3, 2] : [18, 17, 16, 15, 14, 13, 12, 11];
  const mid = (GW - 1) / 2;
  for (const r of rows) {
    const hw = halfWidth(r);
    const row: Array<[number, number]> = [];
    for (let c = mid - hw; c <= mid + hw; c++) row.push([c, r]);
    row.sort((a, b) => Math.abs(a[0] - mid) - Math.abs(b[0] - mid));
    out.push(...row);
  }
  return out;
}
const TOP = cells(true);
const BOTTOM = cells(false);

export class Hourglass {
  readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;

  constructor(private readonly imagePath: string) {
    this.canvas.className = 'gm-hourglass-canvas';
    this.ctx = this.canvas.getContext('2d')!;
    gameImage(imagePath, true); // 先开始下载；文件不在也不提示（就用代码画的）
  }

  /** t = 开始后过了多少秒 */
  draw(t: number): void {
    const cv = this.canvas;
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    const g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.imageSmoothingEnabled = false;

    const f = Math.max(0, t) % 1;
    const flowing = f < FLOW;
    const k = flowing ? Math.min(1, f / FLOW) : 1; // 这一秒流了多少
    const flip = flowing ? 0 : (f - FLOW) / (1 - FLOW); // 翻身进度 0~1
    const ease = flip * flip * (3 - 2 * flip);

    g.translate(w / 2, h / 2);
    g.rotate(ease * Math.PI);

    const img = gameImage(this.imagePath, true);
    if (img) {
      const s = Math.min(w / img.naturalWidth, h / img.naturalHeight);
      const iw = Math.round(img.naturalWidth * s);
      const ih = Math.round(img.naturalHeight * s);
      g.drawImage(img, -iw / 2, -ih / 2, iw, ih);
      return;
    }

    const cell = Math.max(1, Math.floor(Math.min(w / GW, h / GH)));
    g.translate(-Math.round((GW * cell) / 2), -Math.round((GH * cell) / 2));
    const px = (c: number, row: number, color: string) => {
      g.fillStyle = color;
      g.fillRect(c * cell, row * cell, cell, cell);
    };

    // 玻璃（淡淡的冷白）和边上的亮线
    for (let row = 2; row <= 18; row++) {
      const hw = halfWidth(row);
      const mid = (GW - 1) / 2;
      for (let c = mid - hw - 1; c <= mid + hw + 1; c++) {
        const edge = c === mid - hw - 1 || c === mid + hw + 1;
        px(c, row, edge ? C.white : '#1d2b55');
      }
    }
    // 沙子：上半剩 1-k，下半有 k
    const sand = C.warm;
    const topN = Math.round(TOP.length * (1 - k));
    const botN = Math.round(BOTTOM.length * k);
    for (let i = 0; i < topN; i++) px(TOP[i][0], TOP[i][1], sand);
    for (let i = 0; i < botN; i++) px(BOTTOM[i][0], BOTTOM[i][1], sand);
    // 往下流的一条细沙（闪一闪）
    if (flowing && topN > 0) {
      const mid = (GW - 1) / 2;
      const lowest = botN ? BOTTOM[botN - 1][1] : 19;
      for (let row = 10; row < lowest; row++) if ((row + Math.floor(t * 20)) % 3 !== 0) px(mid, row, sand);
    }
    // 上下两块胡桃木板 + 两根银色柱子
    for (let c = 0; c < GW; c++) {
      px(c, 0, C.walnut);
      px(c, 1, C.walnut);
      px(c, GH - 2, C.walnut);
      px(c, GH - 1, C.walnut);
    }
    for (let row = 2; row <= 18; row++) {
      px(0, row, C.silver);
      px(GW - 1, row, C.silver);
    }
  }
}
