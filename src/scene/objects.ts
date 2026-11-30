import { COCKPIT_WINDOW } from './views';

/**
 * 飞船舱里所有物件的清单（灰模占位）。
 * 以后换成真模型、调位置、改名字，都只改这个文件。
 *
 * ── 坐标怎么看 ──
 * 每个物件都“贴着某面墙”摆放。想象你正对着那面墙站着：
 *   x    左右位置（米）。0 = 墙的正中间，正数往右，负数往左
 *   y    离地高度（米），指物件的“底面”。0 = 放在地板上
 *   out  物件的“背面”离墙多远（米）。0 = 紧贴墙
 * 尺寸 size：
 *   w 宽（沿着墙左右）  h 高  d 厚（从墙往房间里伸出多少）
 *   圆柱体用 w 当直径，d 不起作用
 * rot  可选，旋转角度（度）[绕左右轴, 绕竖直轴, 绕前后轴]，比如躺倒的笔
 *
 * parts 是附加的小零件（椅子腿、酒瓶之类），坐标是“相对于这个物件自己”的：
 *   x、y、out 都从物件自己的位置算起。零件和物件属于同一个东西，点哪里都算点到它。
 */

export type WallId = 'front' | 'right' | 'back' | 'left';
export type ModuleId = 'desk' | 'computer' | 'game' | 'fireworks' | 'recordshop' | 'cat' | 'photowall' | 'bar';
/** box 方块 · cylinder 圆柱 · glass 半透明玻璃板（驾驶舱窗用） */
export type Shape = 'box' | 'cylinder' | 'glass';

export interface Size {
  w: number;
  h: number;
  d: number;
}

export interface Part {
  shape: Shape;
  x: number;
  y: number;
  out: number;
  size: Size;
  rot?: [number, number, number];
  /** 零件颜色深一点，方便看出结构 */
  dark?: boolean;
}

export interface SceneObject {
  /** 英文 id，以后点击、存档都用它 */
  id: string;
  /** 中文名（头顶的小标签显示它） */
  name: string;
  wall: WallId;
  /** 能不能点 */
  clickable: boolean;
  /** 以后负责它的模块文件夹（src/modules/ 下面）；只陈列的物件不填 */
  module?: ModuleId;
  shape: Shape;
  x: number;
  y: number;
  out: number;
  size: Size;
  rot?: [number, number, number];
  parts?: Part[];
  /**
   * 点它之后镜头怎么推近：
   *   'front'（默认）停在物件正前方
   *   'window' 穿过窗户，让窗外星空铺满屏幕（驾驶舱窗用）
   */
  focus?: 'front' | 'window';
}

/** 灰模颜色：都比墙浅。能点的更亮一点，只陈列的稍暗一点。 */
export const OBJECT_COLORS = {
  clickable: '#dcdce4',
  decor: '#bdbdc6',
  dark: '#9e9eaa', // 零件
};

// 书桌桌面高度，桌上的东西都放在这个高度
const DESK_TOP = 0.75;

export const OBJECTS: SceneObject[] = [
  // ================================================================ 前墙
  {
    id: 'desk',
    name: '书桌',
    wall: 'front',
    clickable: false,
    shape: 'box', // 桌面
    x: 0,
    y: DESK_TOP - 0.04,
    out: 0,
    size: { w: 2.1, h: 0.04, d: 0.7 },
    parts: [
      // 两侧桌腿板 + 背板（中间空着，椅子可以塞进去）
      { shape: 'box', x: -1.02, y: -(DESK_TOP - 0.04), out: 0, size: { w: 0.05, h: DESK_TOP - 0.04, d: 0.7 } },
      { shape: 'box', x: 1.02, y: -(DESK_TOP - 0.04), out: 0, size: { w: 0.05, h: DESK_TOP - 0.04, d: 0.7 } },
      { shape: 'box', x: 0, y: -0.4, out: 0, size: { w: 2.0, h: 0.4, d: 0.03 }, dark: true },
    ],
  },
  {
    id: 'calendar',
    name: '台历',
    wall: 'front',
    clickable: true,
    module: 'desk',
    shape: 'box',
    x: -0.8,
    y: DESK_TOP,
    out: 0.25,
    size: { w: 0.24, h: 0.17, d: 0.1 },
    rot: [-12, 0, 0],
  },
  {
    id: 'computer',
    name: '电脑',
    wall: 'front',
    clickable: true,
    module: 'computer',
    shape: 'box', // 显示器
    x: -0.3,
    y: DESK_TOP + 0.1,
    out: 0.12,
    size: { w: 0.56, h: 0.36, d: 0.04 },
    parts: [
      { shape: 'box', x: 0, y: -0.1, out: 0.0, size: { w: 0.06, h: 0.1, d: 0.06 }, dark: true }, // 支架
      { shape: 'box', x: 0, y: -0.1, out: -0.04, size: { w: 0.22, h: 0.015, d: 0.16 }, dark: true }, // 底座
      { shape: 'box', x: 0, y: -0.1, out: 0.2, size: { w: 0.42, h: 0.02, d: 0.14 } }, // 键盘
    ],
  },
  {
    id: 'manuscript',
    name: '双城之战手稿',
    wall: 'front',
    clickable: true,
    module: 'desk',
    shape: 'box', // 一沓纸
    x: 0.22,
    y: DESK_TOP,
    out: 0.2,
    size: { w: 0.24, h: 0.03, d: 0.31 },
    rot: [0, 8, 0],
  },
  {
    id: 'pen',
    name: '笔',
    wall: 'front',
    clickable: false,
    shape: 'cylinder', // 躺着的笔
    x: 0.43,
    y: DESK_TOP,
    out: 0.28,
    size: { w: 0.012, h: 0.15, d: 0.012 },
    rot: [90, 0, 20],
  },
  {
    id: 'magazine',
    name: '少年新知杂志',
    wall: 'front',
    clickable: true,
    module: 'desk',
    shape: 'box', // 立在小架子上的杂志
    x: 0.68,
    y: DESK_TOP + 0.02,
    out: 0.15,
    size: { w: 0.21, h: 0.28, d: 0.015 },
    rot: [-15, 0, 0],
    parts: [{ shape: 'box', x: 0, y: -0.02, out: 0.02, size: { w: 0.18, h: 0.02, d: 0.08 }, dark: true }],
  },
  {
    id: 'mug',
    name: '黑猫水杯',
    wall: 'front',
    clickable: false,
    shape: 'cylinder',
    x: 0.92,
    y: DESK_TOP,
    out: 0.38,
    size: { w: 0.08, h: 0.1, d: 0.08 },
  },
  {
    id: 'chair',
    name: '椅子',
    wall: 'front',
    clickable: false,
    shape: 'box', // 坐垫，大半塞在桌子下面（离镜头太近会让画面变广角）
    x: 0.1,
    y: 0.44,
    out: 0.3,
    size: { w: 0.44, h: 0.05, d: 0.42 },
    parts: [
      { shape: 'box', x: 0, y: 0.05, out: 0.38, size: { w: 0.44, h: 0.28, d: 0.04 } }, // 靠背（矮一点，不挡桌上的东西）
      { shape: 'box', x: -0.19, y: -0.44, out: 0.02, size: { w: 0.04, h: 0.44, d: 0.04 }, dark: true },
      { shape: 'box', x: 0.19, y: -0.44, out: 0.02, size: { w: 0.04, h: 0.44, d: 0.04 }, dark: true },
      { shape: 'box', x: -0.19, y: -0.44, out: 0.36, size: { w: 0.04, h: 0.44, d: 0.04 }, dark: true },
      { shape: 'box', x: 0.19, y: -0.44, out: 0.36, size: { w: 0.04, h: 0.44, d: 0.04 }, dark: true },
    ],
  },
  {
    id: 'cockpit-window',
    name: '驾驶舱窗',
    wall: 'front',
    clickable: true,
    module: 'fireworks',
    shape: 'glass', // 窗户本身在 views.ts 的 COCKPIT_WINDOW 里，这里只是一块可以点的玻璃
    focus: 'window',
    x: 0,
    y: COCKPIT_WINDOW.bottom,
    out: 0.01,
    size: { w: COCKPIT_WINDOW.width, h: COCKPIT_WINDOW.height, d: 0.01 },
  },

  // ================================================================ 左墙
  {
    id: 'album-shelf',
    name: '专辑架',
    wall: 'left',
    clickable: true,
    module: 'recordshop',
    shape: 'box',
    x: -1.75,
    y: 0,
    out: 0,
    size: { w: 1.0, h: 1.7, d: 0.35 },
    parts: [0.42, 0.84, 1.26].map((y) => ({
      shape: 'box' as const,
      x: 0,
      y,
      out: 0.35,
      size: { w: 0.96, h: 0.03, d: 0.02 },
      dark: true,
    })),
  },
  {
    id: 'record-player',
    name: '黑胶唱片机',
    wall: 'left',
    clickable: true,
    module: 'recordshop',
    shape: 'box', // 唱片机机身，放在矮柜上
    x: -0.4,
    y: 0.62,
    out: 0.04,
    size: { w: 0.46, h: 0.12, d: 0.36 },
    parts: [
      { shape: 'box', x: 0, y: -0.62, out: -0.04, size: { w: 0.7, h: 0.62, d: 0.45 }, dark: true }, // 矮柜
      { shape: 'cylinder', x: -0.04, y: 0.12, out: 0.04, size: { w: 0.3, h: 0.015, d: 0.3 } }, // 唱盘
      { shape: 'box', x: 0.17, y: 0.12, out: 0.06, size: { w: 0.02, h: 0.03, d: 0.2 }, dark: true }, // 唱臂
    ],
  },
  {
    id: 'frog',
    name: '小蛙店长',
    wall: 'left',
    clickable: true,
    module: 'recordshop',
    shape: 'cylinder', // 身体，坐在小凳上
    x: 0.65,
    y: 0.5,
    out: 0.12,
    size: { w: 0.24, h: 0.2, d: 0.24 },
    parts: [
      { shape: 'box', x: 0, y: 0.2, out: 0.02, size: { w: 0.22, h: 0.12, d: 0.18 } }, // 头
      { shape: 'cylinder', x: -0.07, y: 0.32, out: 0.08, size: { w: 0.06, h: 0.04, d: 0.06 } }, // 眼睛
      { shape: 'cylinder', x: 0.07, y: 0.32, out: 0.08, size: { w: 0.06, h: 0.04, d: 0.06 } },
      { shape: 'cylinder', x: 0, y: -0.5, out: -0.06, size: { w: 0.36, h: 0.5, d: 0.36 }, dark: true }, // 小凳
    ],
  },
  {
    id: 'mailbox',
    name: '信件和信箱',
    wall: 'left',
    clickable: false,
    shape: 'box', // 挂在墙上的信箱
    x: 1.75,
    y: 0.95,
    out: 0,
    size: { w: 0.32, h: 0.42, d: 0.16 },
    parts: [
      { shape: 'box', x: 0, y: 0.3, out: 0.02, size: { w: 0.24, h: 0.14, d: 0.02 } }, // 露出来的信
      { shape: 'box', x: 0, y: 0.28, out: 0.16, size: { w: 0.22, h: 0.02, d: 0.01 }, dark: true }, // 投信口
    ],
  },

  // ================================================================ 后墙
  {
    id: 'photo-wall',
    name: '照片墙',
    wall: 'back',
    clickable: true,
    module: 'photowall',
    shape: 'box', // 贴在墙上的一大块平板
    x: -1.1,
    y: 0.95,
    out: 0,
    size: { w: 2.0, h: 1.3, d: 0.03 },
    parts: [
      // 板上几张“照片”
      ...[
        [-0.6, 0.75],
        [-0.05, 0.85],
        [0.5, 0.7],
        [-0.55, 0.2],
        [0.0, 0.25],
        [0.55, 0.15],
      ].map(([x, y]) => ({
        shape: 'box' as const,
        x,
        y,
        out: 0.03,
        size: { w: 0.4, h: 0.32, d: 0.01 },
        dark: true,
      })),
    ],
  },
  {
    id: 'cat',
    name: '黑猫和猫粮盆',
    wall: 'back',
    clickable: true,
    module: 'cat',
    shape: 'cylinder', // 坐着的猫身子
    x: 0.75,
    y: 0,
    out: 0.25,
    size: { w: 0.24, h: 0.3, d: 0.24 },
    parts: [
      { shape: 'box', x: 0, y: 0.3, out: 0.03, size: { w: 0.18, h: 0.15, d: 0.16 } }, // 头
      { shape: 'box', x: -0.06, y: 0.45, out: 0.08, size: { w: 0.04, h: 0.06, d: 0.03 } }, // 耳朵
      { shape: 'box', x: 0.06, y: 0.45, out: 0.08, size: { w: 0.04, h: 0.06, d: 0.03 } },
      { shape: 'cylinder', x: 0.32, y: 0, out: 0.06, size: { w: 0.2, h: 0.06, d: 0.2 }, dark: true }, // 猫粮盆
    ],
  },
  {
    id: 'safe',
    name: '保险柜',
    wall: 'back',
    clickable: true,
    module: 'cat',
    shape: 'box',
    x: 1.9,
    y: 0,
    out: 0,
    size: { w: 0.5, h: 0.62, d: 0.48 },
    parts: [
      { shape: 'cylinder', x: 0.08, y: 0.28, out: 0.48, size: { w: 0.12, h: 0.03, d: 0.12 }, rot: [90, 0, 0], dark: true }, // 转盘
      { shape: 'box', x: -0.14, y: 0.28, out: 0.48, size: { w: 0.03, h: 0.12, d: 0.03 }, dark: true }, // 把手
    ],
  },

  // ================================================================ 右墙
  {
    id: 'bar',
    name: '吧台',
    wall: 'right',
    clickable: true,
    module: 'bar',
    shape: 'box', // 台身
    x: 0,
    y: 0,
    out: 0,
    size: { w: 2.4, h: 1.02, d: 0.52 },
    parts: [
      { shape: 'box', x: 0, y: 1.02, out: 0, size: { w: 2.5, h: 0.04, d: 0.58 }, dark: true }, // 台面
      { shape: 'box', x: 0, y: 1.55, out: 0, size: { w: 1.8, h: 0.03, d: 0.2 }, dark: true }, // 墙上的酒架
      // 酒架上的瓶子
      ...[-0.7, -0.45, -0.2, 0.1, 0.35, 0.65].map((x, i) => ({
        shape: 'cylinder' as const,
        x,
        y: 1.58,
        out: 0.04,
        size: { w: 0.08, h: i % 2 ? 0.26 : 0.32, d: 0.08 },
      })),
      // 台面上的杯子
      { shape: 'cylinder', x: -0.4, y: 1.06, out: 0.3, size: { w: 0.08, h: 0.12, d: 0.08 } },
      { shape: 'cylinder', x: 0.5, y: 1.06, out: 0.25, size: { w: 0.1, h: 0.08, d: 0.1 } },
    ],
  },
];
