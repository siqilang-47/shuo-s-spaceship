import { assetUrl, getContent } from '../../content/loadContent';

/**
 * 读 public/content/photos.json，以及照片墙的存档（位置、亮灭）。
 */
export interface Photo {
  index: number;
  /** 存档里用来认出这张照片的名字（就是 JSON 里的图片路径） */
  key: string;
  url: string;
  show: string;
  /** 显示用的日期，比如 2026.09.12 */
  dateText: string;
  /** photos.json 里写的初始亮灭 */
  lit: boolean;
}

export const TAG = '[照片墙]';
const SAVE_KEY = 'shuo.photowall.state';

// 网址带 ?reset=1 时：照片的亮灭恢复成初始样子
if (new URLSearchParams(location.search).get('reset') === '1') {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith('shuo.photowall.')) localStorage.removeItem(key);
    console.info(`${TAG} 网址带了 ?reset=1，照片墙恢复成初始样子了`);
  } catch {
    // 浏览器不让用存储，没什么可清的
  }
}

export function readPhotos(): Photo[] {
  let raw: unknown;
  try {
    raw = getContent().photos;
  } catch {
    raw = null;
  }
  const list = (raw as { photos?: unknown } | null)?.photos;
  if (!Array.isArray(list)) {
    console.warn(`${TAG} photos.json 读不到或者里面没有 photos 列表，照片墙先空着。`);
    return [];
  }
  const photos: Photo[] = [];
  list.forEach((item, i) => {
    const p = (item ?? {}) as Record<string, unknown>;
    if (typeof p.image !== 'string' || !p.image.trim()) {
      console.warn(`${TAG} photos.json 第 ${i + 1} 张没有 image（图片路径），跳过。`);
      return;
    }
    photos.push({
      index: photos.length,
      key: p.image,
      url: assetUrl(p.image),
      show: typeof p.show === 'string' ? p.show : '',
      dateText: typeof p.date === 'string' ? p.date.replace(/-/g, '.') : '',
      lit: p.lit === true,
    });
  });
  return photos;
}

/** 开关声的路径（photos.json 的 sounds.switch，留空就用代码合成的声音） */
export function switchSoundPath(): string | null {
  try {
    const s = (getContent().photos as { sounds?: { switch?: unknown } } | null)?.sounds?.switch;
    return typeof s === 'string' && s.trim() ? s : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ 存档

export interface SavedState {
  /** 每张照片点亮了没有（按图片路径记） */
  lit: Record<string, boolean>;
}

export function loadState(): SavedState {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}') as Partial<SavedState>;
    return { lit: s.lit ?? {} };
  } catch {
    return { lit: {} };
  }
}

export function saveState(state: SavedState): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // 存不了（无痕模式等），这次打开有效就行
  }
}

// ------------------------------------------------------------ 自动排版

export interface Area {
  /** 这一块照片墙的中心（沿墙 x，相对后墙中间）、宽、底边高度、高 */
  x: number;
  w: number;
  y: number;
  h: number;
}

export interface Slot {
  /** 夹子夹在绳子上的位置：沿墙 x（相对照片墙中心）、高度 y */
  x: number;
  y: number;
  /** 相框宽高（照片从夹子往下挂） */
  w: number;
  h: number;
  /** 歪了多少（弧度，绕夹子转，正数往左歪），像手挂上去的 */
  rot: number;
}

/** 一根绳子：两头钉在墙上（高度 y，左右到照片墙两边），中间往下垂 sag 米 */
export interface Line {
  y: number;
  sag: number;
  /** 两头的 x（相对照片墙中心） */
  from: number;
  to: number;
}

/** 绳子上的小装饰：小星星或小灯珠 */
export interface Charm {
  line: number;
  x: number;
  kind: 'star' | 'bead';
}

export interface Hanging {
  slots: Slot[];
  lines: Line[];
  charms: Charm[];
}

/** 每张照片的相框大小在这几档里轮着来（大小不一） */
const SIZE_STEPS = [1.08, 0.8, 0.95, 0.74, 1.0, 0.86, 1.12, 0.8];
/** 竖相框 3:4，横相框 4:3 */
const PORTRAIT = 3 / 4;
const LANDSCAPE = 4 / 3;
/** 一根绳子上的照片大约隔多远（米）：照片多了自动多拉几根绳子 */
const MIN_SPACING = 0.46;
/** 绳子中间往下垂多少（占一行高度的比例） */
const SAG = 0.3;
/** 照片自己随手歪的最大角度（度），再加上绳子斜的那一点 */
const MAX_TILT_DEG = 5;
/** 夹子下面到相框上沿留多少（米） */
export const CLIP_GAP = 0.012;

/** 绳子在 x 处的高度（中间最低，两头最高） */
export function lineY(line: Line, x: number): number {
  const half = (line.to - line.from) / 2;
  const mid = (line.to + line.from) / 2;
  const k = (x - mid) / half;
  return line.y - line.sag * (1 - k * k);
}

/**
 * 排版：几根绳子横着串过墙面，照片按时间顺序从左到右、从上到下夹在绳子上。
 * 照片大小不一、间距有松有紧、跟着绳子的斜度再随手歪一点；照片之间挂小星星、小灯珠。
 * 所有的“随意”都是按照片序号算出来的固定值，所以每次打开都一样。
 * portrait[i] = 这张是不是竖照片。照片多了自动多拉几根绳子、照片变小。
 */
export function hangLayout(portrait: boolean[], area: Area): Hanging {
  const n = portrait.length;
  if (n === 0) return { slots: [], lines: [], charms: [] };
  const perRowMax = Math.max(1, Math.floor(area.w / MIN_SPACING));
  const rows = Math.ceil(n / perRowMax);
  const perRow = Math.ceil(n / rows);
  const rowH = area.h / rows;
  const lines: Line[] = [];
  const slots: Slot[] = [];
  const charms: Charm[] = [];

  for (let r = 0; r < rows; r++) {
    const line: Line = {
      y: area.y + area.h - rowH * r - 0.02,
      sag: rowH * SAG * (0.85 + hash(r * 17 + 3) * 0.3),
      from: -area.w / 2,
      to: area.w / 2,
    };
    lines.push(line);
    const first = r * perRow;
    const count = Math.min(perRow, n - first);
    if (count <= 0) continue;
    // 夹子之间的距离；隔一根绳子往右错开一点，上下两排照片不会正好对齐
    const spacing = (area.w - 0.2) / perRow;
    const offset = (perRow - count) / 2 + (r % 2 ? 0.25 : -0.1);
    const xs: number[] = [];
    for (let k = 0; k < count; k++) {
      const i = first + k;
      let h = Math.min(rowH * 0.58 * SIZE_STEPS[i % SIZE_STEPS.length], rowH * 0.64);
      let w = h * (portrait[i] ? PORTRAIT : LANDSCAPE);
      if (w > spacing * 0.92) {
        w = spacing * 0.92;
        h = w / LANDSCAPE;
      }
      const x = clamp(
        -area.w / 2 + 0.1 + spacing * (k + 0.5 + offset) + (hash(i * 7 + 1) * 2 - 1) * spacing * 0.12,
        -area.w / 2 + w / 2 + 0.06,
        area.w / 2 - w / 2 - 0.06,
      );
      xs.push(x);
      const y = lineY(line, x);
      // 跟着绳子斜一点（夹子在斜的地方，照片会顺着歪），再随手歪一点
      const half = (line.to - line.from) / 2;
      const slope = Math.atan((2 * line.sag * (x - (line.to + line.from) / 2)) / (half * half));
      const t = hash(i * 31 + 11) * 2 - 1;
      const rot = slope * 0.6 + (Math.PI / 180) * MAX_TILT_DEG * t;
      slots.push({ x, y, w, h, rot });
    }
    // 照片之间挂小装饰：星星、灯珠轮着来；两头也各挂一颗灯珠
    for (let k = 0; k < xs.length - 1; k++) {
      charms.push({ line: r, x: (xs[k] + xs[k + 1]) / 2, kind: (k + r) % 2 ? 'bead' : 'star' });
    }
    charms.push({ line: r, x: line.from + 0.08, kind: 'bead' }, { line: r, x: line.to - 0.08, kind: 'bead' });
  }
  return { slots, lines, charms };
}

function clamp(v: number, lo: number, hi: number): number {
  return lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));
}

/** 固定的“随机数”：同一张照片每次算出来都一样，所以排版刷新也不变 */
function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
