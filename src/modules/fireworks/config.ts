import { getContent } from '../../content/loadContent';
import type { SpaceConfig } from './space';

/**
 * 读 public/content/fireworks.json。缺的字段用下面的默认值，JSON 坏了也照样能放烟花（只是没有形状）。
 */
export interface ShapeDef {
  name: string;
  /** 图片路径（黑底白线）；和 text 二选一 */
  image: string;
  /** 文字形状：直接用这几个字拼烟花（比如「生日快乐」），不用图片 */
  text: string;
  colors: string[];
  weight: number;
  /** 大小倍数，默认 1（生日系列调大一点）；太大时自动缩到屏幕放得下 */
  scale: number;
}

/** 炸开的种类（见 engine.ts 开头的说明） */
export type BurstType = 'peony' | 'double' | 'ring' | 'willow' | 'glitter' | 'crossette' | 'heart' | 'shape';
const BURST_TYPES: BurstType[] = ['peony', 'double', 'ring', 'willow', 'glitter', 'crossette', 'heart'];

export interface FireworksConfig {
  shapes: ShapeDef[];
  shapeChance: number;
  palette: string[];
  particles: { shapeMin: number; shapeMax: number; ball: number; max: number; mobileFactor: number };
  shapeHoldSeconds: number;
  gestureFps: number;
  /** launchSound = 升空时要不要出声（12/4 用户要求只在炸开时有声音，默认 false） */
  sounds: { launch: string; burst: string; volume: number; launchSound: boolean };
  /** 进烟花界面后循环播放的音乐（src 空着 = 不放，只把背景音乐压低） */
  music: { src: string; volume: number };
  /** 手势蓄满力（握拳 2 秒）发射时一定是图案烟花 */
  fullChargeShape: boolean;
  /** 摄像头小窗里显示不显示真实画面（false = 只画手的骨架，看不到脸） */
  showCameraVideo: boolean;
  /** 没人操作时自动放：停手 idleSeconds 秒后开始，每隔 minSeconds~maxSeconds 秒放一发 */
  /**
   * 没人操作时自动放。followMusic = 跟着音乐（music）的节拍放：听到鼓点（音量突然变大）就放一发，
   * 两发至少隔 beatGap 秒；sensitivity 越小越容易算成鼓点；安静段落超过 maxSeconds 没鼓点也放一发。
   * 量不到音乐（没有音乐、浏览器不支持）时按 minSeconds~maxSeconds 随机放。
   */
  auto: {
    enabled: boolean;
    idleSeconds: number;
    minSeconds: number;
    maxSeconds: number;
    followMusic: boolean;
    beatGap: number;
    sensitivity: number;
  };
  /** 每发烟花的大小倍数（普通烟花和图案都算；1 = 原来的大小） */
  burstSize: number;
  /** 平时随机放的烟花里，各种类的权重 */
  burstTypes: Record<Exclude<BurstType, 'shape'>, number>;
  /** 粒子圣诞树 */
  tree: {
    /** 一进烟花界面就自动聚成圣诞树、一直留在屏幕上 */
    enabled: boolean;
    count: number;
    /** 每秒转多少（弧度） */
    spin: number;
    colors: { leaves: string[]; lights: string[]; ornaments: string[]; star: string; snow: string[] };
  };
  /** 烟花后面的太空背景（往前开的星星、路过的星球、侧边流星、视角轻晃 / 倾斜） */
  space: SpaceConfig;
  ui: Record<UiKey, string>;
}

export type UiKey =
  | 'back'
  | 'modeTitle'
  | 'gesture'
  | 'keys'
  | 'hintKeys'
  | 'hintTouch'
  | 'hintGesture'
  | 'privacy'
  | 'privacyOk'
  | 'privacyCancel'
  | 'loading'
  | 'denied'
  | 'noCamera'
  | 'failed'
  | 'noHand'
  | 'treeHint';

const UI: Record<UiKey, string> = {
  back: '返回',
  modeTitle: '玩法',
  gesture: '手势',
  keys: '按键',
  hintKeys: '空格：随机发射 · 点击：在那里发射 · 移动鼠标：仙女棒',
  hintTouch: '点一下：在那里发射 · 手指滑动：仙女棒',
  hintGesture: '握拳蓄力（手的位置就是准星）→ 张开手发射 · 只伸食指：仙女棒',
  privacy: '摄像头只在你的设备上识别手势，不会上传、不会录像；屏幕上也不显示画面，只画出手的骨架。',
  privacyOk: '打开摄像头',
  privacyCancel: '还是用按键',
  loading: '正在准备手势识别…',
  denied: '没有拿到摄像头权限，已切换到按键模式',
  noCamera: '没有找到摄像头，已切换到按键模式',
  failed: '手势识别没加载成功，已切换到按键模式',
  noHand: '把手举到摄像头前面',
  treeHint: '用鼠标 / 手指（手势模式：食指）拨一拨',
};

const TREE: FireworksConfig['tree'] = {
  enabled: true,
  count: 2600,
  spin: 0.5,
  colors: {
    leaves: ['#2fbf71', '#5fe08f', '#1e8f55', '#9cf0b8'],
    lights: ['#ffd27a', '#fff3d6'],
    ornaments: ['#ff4d6d', '#6fb4f2', '#ff9ecb', '#ffd27a', '#c9b6ff'],
    star: '#ffe08a',
    snow: ['#ffffff', '#e8f0ff', '#bfe4ff'],
  },
};
const BURSTS: FireworksConfig['burstTypes'] = { peony: 0, double: 2, ring: 1.2, willow: 1.2, glitter: 1.6, crossette: 1.2, heart: 0.6 };

const DEFAULTS: FireworksConfig = {
  shapes: [],
  shapeChance: 0.4,
  palette: ['#8fc8ff', '#5aa0ff', '#ffffff', '#ffd27a', '#ffbe5c', '#c9b6ff', '#b9a4ff'],
  particles: { shapeMin: 300, shapeMax: 800, ball: 220, max: 9000, mobileFactor: 0.5 },
  shapeHoldSeconds: 1.5,
  gestureFps: 20,
  sounds: { launch: '', burst: '', volume: 0.6, launchSound: false },
  music: { src: '', volume: 0.8 },
  fullChargeShape: true,
  showCameraVideo: false,
  auto: { enabled: true, idleSeconds: 1.5, minSeconds: 0.6, maxSeconds: 1.3, followMusic: true, beatGap: 0.35, sensitivity: 1.15 },
  burstSize: 0.7,
  burstTypes: BURSTS,
  tree: TREE,
  space: {
    enabled: true,
    speed: 1,
    stars: 800,
    sway: 1,
    planetEvery: [10, 18],
    meteorEvery: [2.5, 6],
    planetColors: [
      ['#c9b8ff', '#2a2160'],
      ['#ffd9a8', '#6b3a2a'],
      ['#a8e1ff', '#1d3d6b'],
      ['#ffc2d6', '#5a2346'],
    ],
    maxRoll: 28,
  },
  ui: UI,
};

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d);

export function readConfig(): FireworksConfig {
  let raw: Record<string, unknown> | null = null;
  try {
    raw = getContent().fireworks as Record<string, unknown> | null;
  } catch {
    raw = null;
  }
  if (!raw) return DEFAULTS;
  const p = (raw.particles ?? {}) as Record<string, unknown>;
  const s = (raw.sounds ?? {}) as Record<string, unknown>;
  const u = (raw.ui ?? {}) as Record<string, unknown>;
  const a = (raw.auto ?? {}) as Record<string, unknown>;
  const shapes = Array.isArray(raw.shapes)
    ? (raw.shapes as Partial<ShapeDef>[])
        .filter((x) => (typeof x?.image === 'string' && x.image.trim()) || (typeof x?.text === 'string' && x.text.trim()))
        .map((x) => {
          const image = typeof x.image === 'string' ? x.image.trim() : '';
          const text = typeof x.text === 'string' ? x.text.trim() : '';
          return {
            name: str(x.name, text || image),
            image: text ? '' : image,
            text,
            colors: Array.isArray(x.colors) && x.colors.length ? x.colors.slice(0, 2).map(String) : ['#ffffff'],
            weight: Math.max(0, num(x.weight, 1)),
            scale: Math.min(3, Math.max(0.3, num(x.scale, 1))),
          };
        })
    : [];
  const palette = Array.isArray(raw.palette) && raw.palette.length ? raw.palette.map(String) : DEFAULTS.palette;
  const shapeMin = Math.max(20, num(p.shapeMin, 300));
  const ui = { ...UI };
  for (const k of Object.keys(UI) as UiKey[]) ui[k] = str(u[k], UI[k]);
  return {
    shapes,
    shapeChance: Math.min(1, Math.max(0, num(raw.shapeChance, 0.4))),
    palette,
    particles: {
      shapeMin,
      shapeMax: Math.max(shapeMin, num(p.shapeMax, 800)),
      ball: Math.max(20, num(p.ball, 220)),
      max: Math.max(1000, num(p.max, 9000)),
      mobileFactor: Math.min(1, Math.max(0.1, num(p.mobileFactor, 0.5))),
    },
    shapeHoldSeconds: Math.max(0, num(raw.shapeHoldSeconds, 1.5)),
    gestureFps: Math.min(60, Math.max(1, num(raw.gestureFps, 20))),
    sounds: {
      launch: str(s.launch, '').trim(),
      burst: str(s.burst, '').trim(),
      volume: num(s.volume, 0.6),
      launchSound: s.launchSound === true,
    },
    music: {
      src: str(((raw.music ?? {}) as Record<string, unknown>).src, '').trim(),
      volume: Math.min(1, Math.max(0, num(((raw.music ?? {}) as Record<string, unknown>).volume, 0.8))),
    },
    fullChargeShape: typeof raw.fullChargeShape === 'boolean' ? raw.fullChargeShape : true,
    showCameraVideo: raw.showCameraVideo === true,
    auto: {
      enabled: typeof a.enabled === 'boolean' ? a.enabled : true,
      idleSeconds: Math.max(0, num(a.idleSeconds, DEFAULTS.auto.idleSeconds)),
      minSeconds: Math.max(0.2, num(a.minSeconds, DEFAULTS.auto.minSeconds)),
      maxSeconds: Math.max(Math.max(0.2, num(a.minSeconds, DEFAULTS.auto.minSeconds)), num(a.maxSeconds, DEFAULTS.auto.maxSeconds)),
      followMusic: a.followMusic !== false,
      beatGap: Math.max(0.15, num(a.beatGap, DEFAULTS.auto.beatGap)),
      sensitivity: Math.max(1.02, num(a.sensitivity, DEFAULTS.auto.sensitivity)),
    },
    burstSize: Math.min(2, Math.max(0.3, num(raw.burstSize, DEFAULTS.burstSize))),
    burstTypes: readBursts(raw.burstTypes),
    tree: readTree(raw.tree),
    space: readSpace(raw.space),
    ui,
  };
}

const colors = (v: unknown, d: string[]) => (Array.isArray(v) && v.length ? v.map(String) : d);

function readBursts(v: unknown): FireworksConfig['burstTypes'] {
  const o = (v ?? {}) as Record<string, unknown>;
  const out = { ...BURSTS };
  for (const t of BURST_TYPES) if (t !== 'shape') out[t as keyof typeof out] = Math.max(0, num(o[t], BURSTS[t as keyof typeof BURSTS]));
  return out;
}

function readSpace(v: unknown): SpaceConfig {
  const d = DEFAULTS.space;
  if (!v || typeof v !== 'object') return d;
  const s = v as Record<string, unknown>;
  const range = (x: unknown, def: [number, number]): [number, number] =>
    Array.isArray(x) && x.length === 2 && x.every((n) => typeof n === 'number' && n > 0) ? [Math.min(x[0], x[1]), Math.max(x[0], x[1])] : def;
  const colors = Array.isArray(s.planetColors)
    ? s.planetColors.filter((c): c is [string, string] => Array.isArray(c) && c.length === 2 && c.every((x) => typeof x === 'string'))
    : [];
  return {
    enabled: s.enabled !== false,
    speed: Math.min(5, Math.max(0, num(s.speed, d.speed))),
    stars: Math.round(Math.min(2000, Math.max(0, num(s.stars, d.stars)))),
    sway: Math.min(3, Math.max(0, num(s.sway, d.sway))),
    planetEvery: range(s.planetEvery, d.planetEvery),
    meteorEvery: range(s.meteorEvery, d.meteorEvery),
    planetColors: colors.length ? colors : d.planetColors,
    maxRoll: Math.min(60, Math.max(0, num(s.maxRoll, d.maxRoll))),
  };
}

function readTree(v: unknown): FireworksConfig['tree'] {
  const o = (v ?? {}) as Record<string, unknown>;
  const c = (o.colors ?? {}) as Record<string, unknown>;
  return {
    enabled: typeof o.enabled === 'boolean' ? o.enabled : TREE.enabled,
    count: Math.min(6000, Math.max(300, num(o.count, TREE.count))),
    spin: num(o.spin, TREE.spin),
    colors: {
      leaves: colors(c.leaves, TREE.colors.leaves),
      lights: colors(c.lights, TREE.colors.lights),
      ornaments: colors(c.ornaments, TREE.colors.ornaments),
      star: str(c.star, TREE.colors.star),
      snow: colors(c.snow, TREE.colors.snow),
    },
  };
}
