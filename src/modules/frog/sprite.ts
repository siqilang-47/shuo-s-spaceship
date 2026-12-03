/**
 * 读小蛙精灵图并自动切帧（frog.json 的 sprite + frames）。
 *
 * 图的要求：几帧横着排成一行，背景是黑色（或透明），帧和帧之间隔着黑边。
 * 切法：
 *   1. 找出“不是黑色”的像素，按列统计，连续有内容的一段算一帧；段数和 frames 对不上时，
 *      合并离得最近的两段 / 改成平均切开，并在控制台提示。
 *   2. AI 画的像素图往往是放大过的（一个“像素”其实是 9×9 左右的方块），还带一点点模糊。
 *      这里会量出方块有多大，再按方块中心取色，还原成真正的小像素图（每帧大约 32×37）。
 *      量不出来时就直接用原图（画的时候照样不糊，只是方块大小可能不太均匀）。
 *   3. 黑色背景变成透明，屏幕的黑底由屏幕自己画。
 * 所有帧大小一样、底边对齐，跳跃帧原本画得高一点，就保留高一点。
 */

const TAG = '[小蛙电视]';
/** 亮度（RGB 里最大的那个）低于它算黑色背景 */
const BLACK = 60;

export interface FrogSprite {
  /** 每一帧（透明底），宽高都一样 */
  frames: HTMLCanvasElement[];
  /** 是不是已经还原成真正的小像素（是的话画的时候按整数倍放大） */
  native: boolean;
}

export async function loadFrogSprite(url: string, frameCount: number): Promise<FrogSprite | null> {
  let img: HTMLImageElement;
  try {
    img = await loadImage(url);
  } catch {
    console.warn(`${TAG} 读不到小蛙精灵图 ${url}，屏幕上先只显示雪花。请检查 frog.json 的 sprite。`);
    return null;
  }
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const src = document.createElement('canvas');
  src.width = W;
  src.height = H;
  const sctx = src.getContext('2d', { willReadFrequently: true })!;
  sctx.drawImage(img, 0, 0);
  const data = sctx.getImageData(0, 0, W, H).data;
  const solid = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    return data[i + 3] > 128 && Math.max(data[i], data[i + 1], data[i + 2]) > BLACK;
  };

  // 1. 按列找出每一帧左右的范围
  const n = Math.max(1, Math.round(frameCount) || 1);
  const colHas: boolean[] = [];
  for (let x = 0; x < W; x++) {
    let has = false;
    for (let y = 0; y < H && !has; y += 2) has = solid(x, y);
    colHas.push(has);
  }
  let spans: Array<[number, number]> = [];
  let start = -1;
  for (let x = 0; x <= W; x++) {
    const has = x < W && colHas[x];
    if (has && start < 0) start = x;
    if (!has && start >= 0) {
      spans.push([start, x - 1]);
      start = -1;
    }
  }
  // 去掉零星的噪点（很窄的一小条）
  spans = spans.filter(([a, b]) => b - a >= 4);
  if (spans.length === 0) {
    console.warn(`${TAG} 小蛙精灵图 ${url} 里找不到图案（是不是整张都是黑的？）`);
    return null;
  }
  while (spans.length > n) {
    // 合并离得最近的两段（一帧里有断开的部分，比如飘起来的汗珠）
    let best = 0;
    for (let i = 1; i < spans.length - 1; i++) if (spans[i + 1][0] - spans[i][1] < spans[best + 1][0] - spans[best][1]) best = i;
    spans.splice(best, 2, [spans[best][0], spans[best + 1][1]]);
  }
  if (spans.length < n) {
    console.warn(`${TAG} 小蛙精灵图里只找到 ${spans.length} 帧，frog.json 写的是 ${n} 帧；改成把整张图平均切成 ${n} 份。`);
    spans = Array.from({ length: n }, (_, i) => [Math.floor((i * W) / n), Math.floor(((i + 1) * W) / n) - 1] as [number, number]);
  }

  // 每一帧上下的范围
  const boxes = spans.map(([x0, x1]) => {
    let top = H;
    let bottom = -1;
    for (let y = 0; y < H; y++) {
      for (let x = x0; x <= x1; x++) {
        if (solid(x, y)) {
          if (y < top) top = y;
          bottom = y;
          break;
        }
      }
    }
    if (bottom < 0) {
      top = 0;
      bottom = H - 1;
    }
    return { x0, x1, top, bottom };
  });

  // 2. 量“方块”有多大，能量出来就还原成小像素图
  const block = measureBlock(data, W, boxes);
  if (block) {
    const unionTop = Math.min(...boxes.map((b) => b.top));
    const unionBottom = Math.max(...boxes.map((b) => b.bottom));
    const cols = Math.max(...boxes.map((b) => Math.round((b.x1 - b.x0 + 1) / block)));
    const rows = Math.round((unionBottom - unionTop + 1) / block);
    const frames = boxes.map((b) => {
      const c = makeCanvas(cols, rows);
      const ctx = c.getContext('2d')!;
      const out = ctx.createImageData(cols, rows);
      const w = Math.round((b.x1 - b.x0 + 1) / block);
      const h = Math.round((b.bottom - b.top + 1) / block);
      const dx = Math.floor((cols - w) / 2); // 左右居中
      const dy = Math.round((b.top - unionTop) / block); // 上下保留原来的高低
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const sx = Math.min(W - 1, Math.floor(b.x0 + (i + 0.5) * block));
          const sy = Math.min(H - 1, Math.floor(b.top + (j + 0.5) * block));
          const si = (sy * W + sx) * 4;
          if (!solid(sx, sy)) continue;
          const ox = i + dx;
          const oy = j + dy;
          if (ox < 0 || oy < 0 || ox >= cols || oy >= rows) continue;
          const oi = (oy * cols + ox) * 4;
          out.data[oi] = data[si];
          out.data[oi + 1] = data[si + 1];
          out.data[oi + 2] = data[si + 2];
          out.data[oi + 3] = 255;
        }
      }
      ctx.putImageData(out, 0, 0);
      return c;
    });
    return { frames, native: true };
  }

  // 量不出方块：直接用原图切下来（黑色变透明）
  console.info(`${TAG} 小蛙精灵图看不出像素方块的大小，直接用原图（画的时候照样不糊）。`);
  const unionTop = Math.min(...boxes.map((b) => b.top));
  const unionBottom = Math.max(...boxes.map((b) => b.bottom));
  const cw = Math.max(...boxes.map((b) => b.x1 - b.x0 + 1));
  const ch = unionBottom - unionTop + 1;
  const frames = boxes.map((b) => {
    const c = makeCanvas(cw, ch);
    const ctx = c.getContext('2d')!;
    const out = ctx.createImageData(cw, ch);
    const dx = Math.floor((cw - (b.x1 - b.x0 + 1)) / 2);
    for (let y = unionTop; y <= unionBottom; y++) {
      for (let x = b.x0; x <= b.x1; x++) {
        if (!solid(x, y)) continue;
        const si = (y * W + x) * 4;
        const oi = ((y - unionTop) * cw + (x - b.x0 + dx)) * 4;
        out.data[oi] = data[si];
        out.data[oi + 1] = data[si + 1];
        out.data[oi + 2] = data[si + 2];
        out.data[oi + 3] = 255;
      }
    }
    ctx.putImageData(out, 0, 0);
    return c;
  });
  return { frames, native: false };
}

/**
 * 量像素方块的边长（原图像素）：沿着几行数“同一种颜色连着几个像素”，
 * 最常见的长度大约就是一个方块；再用所有长度修正成带小数的准确值。量不出来返回 0。
 */
function measureBlock(data: Uint8ClampedArray, W: number, boxes: Array<{ x0: number; x1: number; top: number; bottom: number }>): number {
  const runs: number[] = [];
  const key = (i: number) => (data[i] >> 5) * 64 + (data[i + 1] >> 5) * 8 + (data[i + 2] >> 5);
  for (const b of boxes) {
    for (let y = b.top; y <= b.bottom; y += 5) {
      let prev = -1;
      let len = 0;
      for (let x = b.x0; x <= b.x1 + 1; x++) {
        const k = x <= b.x1 ? key((y * W + x) * 4) : -2;
        if (k === prev) len++;
        else {
          if (prev >= 0 && len >= 3) runs.push(len);
          prev = k;
          len = 1;
        }
      }
    }
  }
  if (runs.length < 30) return 0;
  const hist = new Map<number, number>();
  for (const r of runs) if (r >= 4 && r <= 40) hist.set(r, (hist.get(r) ?? 0) + 1);
  // 最常见的长度（把相邻的 ±1 也算上，抗模糊）
  let b0 = 0;
  let bestScore = 0;
  for (const [len] of hist) {
    const score = (hist.get(len) ?? 0) + (hist.get(len - 1) ?? 0) + (hist.get(len + 1) ?? 0);
    if (score > bestScore || (score === bestScore && len < b0)) {
      bestScore = score;
      b0 = len;
    }
  }
  if (b0 < 4) return 0;
  // 用长度是 b0 整数倍的那些段修正
  let sum = 0;
  let count = 0;
  for (const r of runs) {
    const k = Math.round(r / b0);
    if (k < 1 || k > 8 || Math.abs(r / k - b0) > b0 * 0.2) continue;
    sum += r;
    count += k;
  }
  if (count < 20) return 0;
  const block = sum / count;
  // 太小的方块说明不是放大过的像素图，按原图用
  return block >= 3 ? block : 0;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}
