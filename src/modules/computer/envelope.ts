/**
 * 「信」打开时的像素动画：信封被撕开（约 1.5 秒），信纸从里面抽出来，然后交给信纸界面。
 *
 * 画在一块很小的画布上（120×90 个“像素”），再用 CSS 放大（image-rendering: pixelated），
 * 所以每个像素都是清清楚楚的小方块。颜色和桌面上的「信」图标一致：米白信封、红色爱心封蜡。
 *
 * 时间线（秒）：
 *   0    ~ 0.25  信封落下来、抖两下
 *   0.25 ~ 0.85  从左到右沿着锯齿线撕开，撕开的那一条往上翘，掉出小纸屑
 *   0.85 ~ 1.1   撕下来的纸条飞走
 *   0.8  ~ 1.35  信纸从信封口往上抽出来
 *   1.3  ~ 1.5   整块画面淡成白色，接上信纸界面
 * 点一下画面可以跳过；系统设置了“减少动态效果”时不播，直接显示信纸。
 */

const W = 120;
const H = 90;
const DURATION = 1.5;

const C = {
  paper: '#FFF8EC', // 信封米白
  paperShade: '#F1E6D2',
  edge: '#D9C8AE', // 信封折线、描边
  inside: '#B9A88E', // 信封里面（暗）
  seal: '#E8464F', // 爱心封蜡
  sealLight: '#FF8A7A',
  letter: '#F4F5F7', // 信纸（冷白）
  line: '#B8C6E6', // 信纸上的横线
  ink: '#12204A',
};

/** 信封在画布上的位置 */
const ENV = { x: 20, y: 32, w: 80, h: 48 };
/** 撕开的那条线在信封顶上往下几格 */
const TEAR_Y = ENV.y + 7;

const HEART = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
}

/** 在 parent 里播放撕信封动画，播完（或被点击跳过）时 resolve */
export function playEnvelope(parent: HTMLElement): Promise<void> {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return Promise.resolve();

  const wrap = document.createElement('div');
  wrap.className = 'pc-envelope';
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', '信封被撕开');
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  wrap.appendChild(canvas);
  const skip = document.createElement('span');
  skip.className = 'pc-envelope-skip';
  skip.textContent = '点一下跳过';
  wrap.appendChild(skip);
  parent.appendChild(wrap);

  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const tear = tearLine();
  const bits: Bit[] = [];
  let lastBitX = ENV.x;

  return new Promise((resolve) => {
    let frame = 0;
    let done = false;
    const start = performance.now();
    let prev = start;
    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
      wrap.remove();
      resolve();
    };
    wrap.addEventListener('click', finish);

    const draw = (now: number) => {
      const t = (now - start) / 1000;
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      if (t >= DURATION) return finish();

      ctx.clearRect(0, 0, W, H);

      // 0 ~ 0.25：落下来 + 抖
      const drop = t < 0.18 ? Math.round((1 - t / 0.18) * -10) : 0;
      const shake = t > 0.12 && t < 0.3 ? (Math.floor(t * 40) % 2 ? 1 : -1) : 0;
      const ox = shake;
      const oy = drop;

      // 撕到哪了（信封上的 x）
      const tk = clamp01((t - 0.25) / 0.6);
      const tearX = ENV.x + Math.round(easeInOut(tk) * ENV.w);

      // 撕开后：信封里面露出来（暗色的口）
      if (tearX > ENV.x) {
        ctx.fillStyle = C.inside;
        ctx.fillRect(ENV.x + 2 + ox, TEAR_Y - 1 + oy, Math.max(0, Math.min(tearX, ENV.x + ENV.w - 2) - ENV.x - 2), 3);
      }

      // 信纸从口里往上抽（画在信封正面后面，所以只露出口上面那截）
      const pk = clamp01((t - 0.8) / 0.55);
      if (pk > 0) {
        const lift = Math.round(easeOut(pk) * 34);
        const px = ENV.x + 7 + ox;
        const py = TEAR_Y + 2 - lift + oy;
        ctx.fillStyle = C.letter;
        ctx.fillRect(px, py, ENV.w - 14, ENV.h);
        ctx.fillStyle = C.line;
        for (let y = py + 6; y < TEAR_Y + oy; y += 5) ctx.fillRect(px + 5, y, ENV.w - 24, 1);
        // 信纸顶上一行小字的样子
        ctx.fillStyle = C.ink;
        ctx.fillRect(px + 5, py + 3, 14, 1);
      }

      // 信封正面（撕口以下）
      drawBody(ctx, ox, oy);

      // 撕口上面那条纸：没撕到的地方还连着；撕开的地方往上翘
      const stripFly = clamp01((t - 0.85) / 0.25);
      for (let x = ENV.x; x < ENV.x + ENV.w; x++) {
        const torn = x < tearX;
        // 没撕到的列一直画到信封正面的上沿，不留缝
        const yTear = torn ? TEAR_Y + tear[x - ENV.x] : TEAR_Y + 1;
        let lift = torn ? Math.min(6, Math.floor((tearX - x) * 0.12)) : 0;
        let dx = 0;
        if (stripFly > 0) {
          lift += Math.round(stripFly * stripFly * 50);
          dx = Math.round(stripFly * 30);
        }
        for (let y = ENV.y; y < yTear; y++) {
          const edge = x === ENV.x || x === ENV.x + ENV.w - 1 || y === ENV.y;
          ctx.fillStyle = edge ? C.edge : (y - ENV.y) % 3 === 0 ? C.paperShade : C.paper;
          ctx.fillRect(x + ox + dx, y + oy - lift, 1, 1);
        }
        // 撕开的毛边（白色小锯齿）
        if (torn) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(x + ox + dx, yTear + oy - lift, 1, 1);
        }
      }

      // 纸屑：撕的时候从撕口往下掉
      if (tk > 0 && tk < 1) {
        while (lastBitX < tearX - 3) {
          lastBitX += 4 + Math.random() * 5;
          bits.push({ x: lastBitX, y: TEAR_Y, vx: (Math.random() - 0.3) * 18, vy: -20 - Math.random() * 25, color: Math.random() < 0.7 ? C.paper : C.edge });
        }
      }
      ctx.save();
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        b.vy += 120 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.y > H) {
          bits.splice(i, 1);
          continue;
        }
        ctx.fillStyle = b.color;
        ctx.fillRect(Math.round(b.x) + ox, Math.round(b.y) + oy, 1, 1);
      }
      ctx.restore();

      // 最后 0.2 秒：淡成白色，接上信纸
      const fade = clamp01((t - 1.3) / 0.2);
      if (fade > 0) {
        ctx.fillStyle = `rgba(244,245,247,${fade})`;
        ctx.fillRect(0, 0, W, H);
      }

      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
  });
}

/** 信封正面（撕口以下）：米白底、描边、两条斜折线、爱心封蜡 */
function drawBody(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  const x0 = ENV.x + ox;
  const top = TEAR_Y + 1 + oy;
  const bottom = ENV.y + ENV.h + oy;
  ctx.fillStyle = C.paper;
  ctx.fillRect(x0, top, ENV.w, bottom - top);
  // 下面一点阴影，让信封有厚度
  ctx.fillStyle = C.paperShade;
  ctx.fillRect(x0 + 1, bottom - 3, ENV.w - 2, 2);
  // 描边
  ctx.fillStyle = C.edge;
  ctx.fillRect(x0, top, 1, bottom - top);
  ctx.fillRect(x0 + ENV.w - 1, top, 1, bottom - top);
  ctx.fillRect(x0, bottom - 1, ENV.w, 1);
  // 两条从左右上角斜到中间的折线（信封盖子的边）
  const cx = x0 + ENV.w / 2;
  const cy = ENV.y + 30 + oy;
  for (let i = 0; i <= ENV.w / 2; i++) {
    const y = Math.round(ENV.y + 2 + oy + ((cy - ENV.y - 2 - oy) * i) / (ENV.w / 2));
    if (y < top) continue;
    ctx.fillRect(x0 + 1 + i, y, 1, 1);
    ctx.fillRect(x0 + ENV.w - 2 - i, y, 1, 1);
  }
  // 爱心封蜡
  const hx = Math.round(cx - 3);
  const hy = cy - 2;
  HEART.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] !== 'X') continue;
      ctx.fillStyle = j === 1 && (i === 1 || i === 2) ? C.sealLight : C.seal;
      ctx.fillRect(hx + i, hy + j, 1, 1);
    }
  });
}

/** 撕口的锯齿：每一列往下偏 0~2 格 */
function tearLine(): number[] {
  const out: number[] = [];
  let v = 1;
  for (let i = 0; i < ENV.w; i++) {
    if (i % 2 === 0) v = Math.max(0, Math.min(2, v + (Math.random() < 0.5 ? -1 : 1)));
    out.push(v);
  }
  return out;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}
function easeOut(k: number): number {
  return 1 - (1 - k) * (1 - k);
}
function easeInOut(k: number): number {
  return k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k);
}
