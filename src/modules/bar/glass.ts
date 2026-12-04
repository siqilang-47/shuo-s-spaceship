import { assetUrl } from '../../content/loadContent';

/**
 * 酒的图片：assets/drinks/<id>.png 在就用图；不在就用代码画一杯占位酒（颜色按配方）。
 * 菜单里没解锁的格子：assets/drinks/locked.png 在就用图；不在就代码画一张问号卡。
 * 每张图只试读一次，结果记下来。
 */
const tried = new Map<string, Promise<boolean>>();

export function imageExists(path: string): Promise<boolean> {
  if (!path) return Promise.resolve(false);
  let p = tried.get(path);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img.naturalWidth > 0);
      img.onerror = () => resolve(false);
      img.src = assetUrl(path);
    });
    tried.set(path, p);
  }
  return p;
}

/**
 * 做一个装图的小框：先放代码画的占位，图片读到了再换成图片。
 * draw 是画占位用的函数（画在 512×512 的画布上）。
 */
export function picture(path: string, draw: (g: CanvasRenderingContext2D, s: number) => void, alt: string): HTMLElement {
  const box = document.createElement('div');
  box.className = 'bar-pic';
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', alt);
  const g = canvas.getContext('2d');
  if (g) draw(g, 512);
  box.appendChild(canvas);
  void imageExists(path).then((ok) => {
    if (!ok) return;
    const img = document.createElement('img');
    img.src = assetUrl(path);
    img.alt = alt;
    img.draggable = false;
    box.replaceChildren(img);
  });
  return box;
}

// ------------------------------------------------------------ 代码画的占位酒杯

export interface GlassColors {
  /** 酒的颜色 */
  liquid: string;
  /** 杯沿上水果的颜色（没有就不画水果） */
  fruit?: string;
  /** 底部沉淀的颜色（果汁），不写就和酒一样 */
  bottom?: string;
}

/** 一杯鸡尾酒：倒三角杯 + 细杯脚 + 杯沿一片水果 + 吸管，冷白描边，按 docs/STYLE.md 不用金色 */
export function drawGlass(c: GlassColors): (g: CanvasRenderingContext2D, s: number) => void {
  return (g, s) => {
    const k = s / 512;
    g.save();
    g.scale(k, k);
    g.lineJoin = g.lineCap = 'round';

    // 底下一圈淡淡的光
    const halo = g.createRadialGradient(256, 300, 20, 256, 300, 240);
    halo.addColorStop(0, 'rgba(111, 180, 242, 0.28)');
    halo.addColorStop(1, 'rgba(111, 180, 242, 0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, 512, 512);

    // 杯身（倒三角，边稍微鼓一点）
    const rimY = 130;
    const tipY = 330;
    const bowl = new Path2D();
    bowl.moveTo(110, rimY);
    bowl.quadraticCurveTo(150, 270, 246, tipY);
    bowl.lineTo(266, tipY);
    bowl.quadraticCurveTo(362, 270, 402, rimY);
    bowl.closePath();

    // 酒：从杯沿下 26 像素开始，上浅下深（底部掺果汁颜色）
    g.save();
    g.clip(bowl);
    const liquidTop = rimY + 26;
    const grad = g.createLinearGradient(0, liquidTop, 0, tipY);
    grad.addColorStop(0, c.liquid);
    grad.addColorStop(1, c.bottom ?? c.liquid);
    g.fillStyle = grad;
    g.fillRect(0, liquidTop, 512, tipY - liquidTop);
    // 酒面一条亮线
    g.fillStyle = 'rgba(255, 255, 255, 0.35)';
    g.fillRect(0, liquidTop, 512, 6);
    // 杯身左边的高光
    g.fillStyle = 'rgba(255, 255, 255, 0.22)';
    g.beginPath();
    g.moveTo(140, rimY + 10);
    g.quadraticCurveTo(168, 250, 236, 316);
    g.quadraticCurveTo(184, 240, 168, rimY + 10);
    g.closePath();
    g.fill();
    g.restore();

    // 吸管（在杯子后面斜插出来）
    g.strokeStyle = '#f4f5f7';
    g.lineWidth = 12;
    g.beginPath();
    g.moveTo(300, 260);
    g.lineTo(360, 74);
    g.stroke();
    g.strokeStyle = '#6fb4f2';
    g.lineWidth = 12;
    g.setLineDash([16, 16]);
    g.beginPath();
    g.moveTo(300, 260);
    g.lineTo(360, 74);
    g.stroke();
    g.setLineDash([]);

    // 杯子轮廓、杯脚、底座
    g.strokeStyle = 'rgba(244, 245, 247, 0.95)';
    g.lineWidth = 8;
    g.stroke(bowl);
    g.beginPath();
    g.moveTo(256, tipY);
    g.lineTo(256, 432);
    g.stroke();
    g.beginPath();
    g.ellipse(256, 438, 74, 14, 0, 0, Math.PI * 2);
    g.fillStyle = 'rgba(244, 245, 247, 0.25)';
    g.fill();
    g.stroke();

    // 杯沿上的一片水果
    if (c.fruit) {
      g.save();
      g.translate(392, rimY);
      g.fillStyle = c.fruit;
      g.beginPath();
      g.arc(0, 0, 40, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      g.lineWidth = 6;
      g.stroke();
      g.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      g.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(Math.cos(a) * 34, Math.sin(a) * 34);
        g.stroke();
      }
      g.restore();
    }

    // 几颗小气泡
    g.fillStyle = 'rgba(255, 255, 255, 0.55)';
    for (const [x, y, r] of [
      [230, 200, 6],
      [270, 240, 4],
      [250, 280, 5],
      [300, 190, 3],
    ]) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  };
}

/** 没解锁的问号卡：深海军蓝底、银色细框、白色大问号、四个角各一颗小星 */
export function drawLocked(g: CanvasRenderingContext2D, s: number): void {
  const k = s / 512;
  g.save();
  g.scale(k, k);
  const bg = g.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#1f3168');
  bg.addColorStop(1, '#12204a');
  g.fillStyle = bg;
  roundRect(g, 24, 24, 464, 464, 48);
  g.fill();
  g.strokeStyle = 'rgba(184, 190, 200, 0.7)';
  g.lineWidth = 6;
  roundRect(g, 44, 44, 424, 424, 34);
  g.stroke();
  g.fillStyle = '#f4f5f7';
  g.font = '700 280px "Gochi Hand", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('?', 256, 272);
  for (const [x, y] of [
    [96, 96],
    [416, 96],
    [96, 416],
    [416, 416],
  ]) star(g, x, y, 14);
  g.restore();
}

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.fillStyle = 'rgba(244, 245, 247, 0.8)';
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.quadraticCurveTo(x, y, x, y + r);
  g.quadraticCurveTo(x, y, x - r, y);
  g.quadraticCurveTo(x, y, x, y - r);
  g.fill();
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** 把几种颜色混在一起（「普通的一杯」用：三样颜色平均一下） */
export function mixColors(colors: string[], weights?: number[]): string {
  let r = 0;
  let gg = 0;
  let b = 0;
  let t = 0;
  colors.forEach((hex, i) => {
    const w = weights?.[i] ?? 1;
    const n = parseInt(hex.replace('#', '').replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3'), 16);
    if (Number.isNaN(n)) return;
    r += ((n >> 16) & 255) * w;
    gg += ((n >> 8) & 255) * w;
    b += (n & 255) * w;
    t += w;
  });
  if (!t) return '#cfd8e8';
  const h = (v: number) => Math.round(v / t).toString(16).padStart(2, '0');
  return `#${h(r)}${h(gg)}${h(b)}`;
}
