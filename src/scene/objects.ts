import { COCKPIT_WINDOW } from './views';

/**
 * 飞船舱里所有物件的清单（灰模占位，颜色按 docs/STYLE.md 的色板）。
 * 以后换成真模型、调位置、改名字，都只改这个文件。
 *
 * ── 坐标怎么看 ──
 * 舱室是椭圆形的，墙是弯的。每个物件都“贴着某面墙”摆放。想象你正对着那面墙站着：
 *   x    沿着弧形墙左右走多少米。0 = 墙的正中间，正数往右，负数往左
 *        （物件会自动转过来正对它所在那一小段墙）
 *   y    离地高度（米），指物件的“底面”。0 = 放在地板上
 *   out  物件的“背面”离墙多远（米）。0 = 紧贴墙
 *        又宽又平的物件（书桌、吧台）两头会碰到弯进来的墙，程序会自动把它往房间里挪一点，不会穿墙
 * 尺寸 size：
 *   w 宽（沿着墙左右）  h 高  d 厚（从墙往房间里伸出多少）
 *   圆柱体用 w 当直径，d 不起作用
 * rot  可选，旋转角度（度）[绕左右轴, 绕竖直轴, 绕前后轴]，比如躺倒的笔
 * mat  材质（颜色），见下面的 MatId；不写就是白色烤漆
 *
 * parts 是附加的小零件（椅子腿、酒瓶之类），坐标是“相对于这个物件自己”的：
 *   x、y、out 都从物件自己的位置算起。零件和物件属于同一个东西，点哪里都算点到它。
 */

export type WallId = 'front' | 'right' | 'back' | 'left';
export type ModuleId = 'desk' | 'computer' | 'game' | 'fireworks' | 'recordshop' | 'cat' | 'photowall' | 'bar';
/**
 * box 方块 · cylinder 圆柱
 * glass 半透明玻璃（驾驶舱窗用，会贴着弧形墙弯过来）
 * patch 贴着弧形墙弯过来的一块薄片（照片墙用它当“看不见的点击范围”）
 * card  一张竖着的图片“剪影”：按图片轮廓显示，透明的地方看不见（台历用）。必须配 picture
 */
export type Shape = 'box' | 'cylinder' | 'glass' | 'patch' | 'card';

/**
 * 贴图（远看图）：物件表面贴一张图。图片路径不写在这里，写在 public/content/*.json 里，
 * 这里只写“去哪个文件的哪个字段找路径”，格式是 文件名.字段.字段，列表用数字（从 0 开始），比如：
 *   'desk.calendar.desk'          → desk.json 里 calendar.desk
 *   'desk.manuscript.pages.0'     → desk.json 里 manuscript.pages 的第 1 张
 * 图片会算进加载进度条。为了不拉伸，物件尺寸跟着图片比例自动调整：
 *   宽 w 不变，card / 贴正面时自动改高 h，贴顶面时自动改厚 d（平放的纸张、杂志）。
 * 图片读不到时，物件用 mat / color 的纯色显示，并在控制台提示。
 */
export interface Picture {
  picture?: string;
  /** 贴在哪一面：'front' 正面（默认）、'top' 顶面（平放在桌上的东西用） */
  pictureFace?: 'front' | 'top';
  /** 纯色覆盖：不想用 mat 的颜色时直接写颜色，比如 '#9AD065' */
  color?: string;
}
/**
 * 材质（颜色取自 docs/STYLE.md 色板）：
 *   white 冷白烤漆 · walnut 深胡桃木 · navy 深蓝丝绒 · silver 拉丝银 · screen 天蓝屏幕（自己发光）
 *   black 猫黑 · paper 纸张 · plant 绿植绿 · magazine 蓝紫色杂志封面 · bottle 玻璃瓶 · lamp 暖白灯泡（自己发光）
 *   photo 照片占位（浅灰蓝，以后换成真照片） · hidden 看不见（只用来扩大点击范围）
 */
export type MatId =
  | 'white'
  | 'walnut'
  | 'navy'
  | 'silver'
  | 'screen'
  | 'black'
  | 'paper'
  | 'plant'
  | 'magazine'
  | 'bottle'
  | 'lamp'
  | 'photo'
  | 'hidden';

export interface Size {
  w: number;
  h: number;
  d: number;
}

export interface Part extends Picture {
  shape: Shape;
  x: number;
  y: number;
  out: number;
  size: Size;
  rot?: [number, number, number];
  mat?: MatId;
}

export interface SceneObject extends Picture {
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
  mat?: MatId;
  parts?: Part[];
  /**
   * 跟着另一个物件一起挪（填它的 id）。弧形墙会把宽物件自动往房间里推一点，
   * 比如书桌被推开了，椅子写 follows: 'desk' 就会跟着挪同样的距离，两者相对位置不变。
   */
  follows?: string;
  /**
   * 零件各自贴墙：每个零件按自己的 x 沿弧形墙摆放、各自正对那一小段墙（照片墙用：
   * 每张照片都紧贴弯曲的墙面，不会像一整块平板那样中间离墙）。
   */
  followWall?: boolean;
  /**
   * 点它之后镜头怎么推近：
   *   'front'（默认）停在物件正前方
   *   'top'    移到物件正上方，从上往下看（平放在桌上的手稿用）
   *   'window' 穿过窗户，让窗外星空铺满屏幕（驾驶舱窗用）
   */
  focus?: 'front' | 'top' | 'window';
}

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
    mat: 'walnut',
    x: 0,
    y: DESK_TOP - 0.04,
    out: 0,
    size: { w: 2.1, h: 0.04, d: 0.7 },
    parts: [
      // 两侧桌腿板 + 背板（中间空着，椅子可以塞进去）
      { shape: 'box', x: -1.02, y: -(DESK_TOP - 0.04), out: 0, size: { w: 0.05, h: DESK_TOP - 0.04, d: 0.7 }, mat: 'walnut' },
      { shape: 'box', x: 1.02, y: -(DESK_TOP - 0.04), out: 0, size: { w: 0.05, h: DESK_TOP - 0.04, d: 0.7 }, mat: 'walnut' },
      { shape: 'box', x: 0, y: -0.4, out: 0, size: { w: 2.0, h: 0.4, d: 0.03 }, mat: 'walnut' },
      { shape: 'box', x: 0, y: 0.0, out: 0.7, size: { w: 2.1, h: 0.04, d: 0.012 }, mat: 'silver' }, // 桌沿银边
    ],
  },
  {
    id: 'calendar',
    name: '台历',
    wall: 'front',
    clickable: true,
    module: 'desk',
    // 「台历-远看」图片剪影（连木头底座），高度按图片比例自动算，略微后仰
    shape: 'card',
    picture: 'desk.calendar.desk',
    mat: 'paper',
    x: -0.8,
    y: DESK_TOP,
    out: 0.25,
    size: { w: 0.22, h: 0.28, d: 0 },
    rot: [-8, 0, 0],
  },
  {
    id: 'computer',
    name: '电脑',
    wall: 'front',
    clickable: true,
    module: 'computer',
    // 粗略的老式 CRT 显示器（白色外壳 + 屏幕 + 底座），以后换真模型。
    // 屏幕贴 computer.json 的 desktop.wallpaper（黑猫桌面），微微发光、带扫描线
    shape: 'box', // 前面的外壳（屏幕框）
    mat: 'white',
    follows: 'desk', // 跟着书桌挪，不会悬在书桌后面
    x: -0.3,
    y: DESK_TOP + 0.035,
    out: 0.14,
    size: { w: 0.44, h: 0.38, d: 0.22 },
    parts: [
      { shape: 'box', x: 0, y: 0.03, out: -0.14, size: { w: 0.34, h: 0.3, d: 0.15 }, mat: 'white' }, // 后面凸出来的显像管
      {
        shape: 'box',
        x: 0,
        y: 0.085,
        out: 0.22,
        size: { w: 0.34, h: 0.255, d: 0.006 },
        mat: 'screen',
        picture: 'computer.desktop.wallpaper',
      }, // 屏幕
      { shape: 'box', x: 0.11, y: 0.035, out: 0.22, size: { w: 0.1, h: 0.008, d: 0.004 }, mat: 'black' }, // 软盘口
      { shape: 'box', x: -0.16, y: 0.035, out: 0.22, size: { w: 0.012, h: 0.012, d: 0.004 }, mat: 'lamp' }, // 电源灯
      { shape: 'box', x: 0, y: -0.035, out: -0.02, size: { w: 0.26, h: 0.035, d: 0.24 }, mat: 'white' }, // 底座
      { shape: 'box', x: 0, y: -0.035, out: 0.3, size: { w: 0.42, h: 0.022, d: 0.14 }, mat: 'white' }, // 键盘
    ],
  },
  {
    id: 'manuscript',
    name: '双城之战手稿',
    wall: 'front',
    clickable: true,
    module: 'desk',
    // 三张手稿散落在桌上，每张顶面贴对应的「手稿-大图」（纸张长宽按图片比例自动算）
    // 第一次点：镜头移到正上方往下看；在那里再点一次才打开大图（desk 模块负责）
    focus: 'top',
    shape: 'box',
    mat: 'paper',
    picture: 'desk.manuscript.pages.0',
    pictureFace: 'top',
    x: 0.12,
    y: DESK_TOP,
    out: 0.3,
    size: { w: 0.26, h: 0.002, d: 0.16 },
    rot: [0, 10, 0],
    parts: [
      {
        shape: 'box',
        mat: 'paper',
        picture: 'desk.manuscript.pages.1',
        pictureFace: 'top',
        x: 0.15,
        y: 0.003,
        out: -0.06,
        size: { w: 0.26, h: 0.002, d: 0.16 },
        rot: [0, -14, 0],
      },
      {
        shape: 'box',
        mat: 'paper',
        picture: 'desk.manuscript.pages.2',
        pictureFace: 'top',
        x: 0.07,
        y: 0.006,
        out: 0.13,
        size: { w: 0.26, h: 0.002, d: 0.17 },
        rot: [0, 4, 0],
      },
    ],
  },
  {
    id: 'pen',
    name: '笔',
    wall: 'front',
    clickable: false,
    shape: 'cylinder', // 躺着的笔
    mat: 'black',
    x: 0.43,
    y: DESK_TOP,
    out: 0.28,
    size: { w: 0.012, h: 0.15, d: 0.012 },
    rot: [90, 0, 20],
  },
  {
    id: 'desk-lamp',
    name: '台灯',
    wall: 'front',
    clickable: false,
    shape: 'cylinder', // 底座
    mat: 'silver',
    x: 0.48,
    y: DESK_TOP,
    out: 0.08,
    size: { w: 0.13, h: 0.02, d: 0.13 },
    parts: [
      { shape: 'cylinder', x: 0, y: 0.02, out: 0.055, size: { w: 0.018, h: 0.34, d: 0.018 }, rot: [0, 0, 12], mat: 'silver' }, // 灯杆
      { shape: 'cylinder', x: -0.1, y: 0.3, out: 0.02, size: { w: 0.13, h: 0.11, d: 0.13 }, rot: [0, 0, 55], mat: 'silver' }, // 灯罩
      { shape: 'cylinder', x: -0.13, y: 0.29, out: 0.045, size: { w: 0.06, h: 0.03, d: 0.06 }, rot: [0, 0, 55], mat: 'lamp' }, // 灯泡
    ],
  },
  {
    // 装饰：桌上一叠歪歪的杂志，不能点（鼠标移上去不发光、不显示名字）。
    // 按「杂志-远看」：最上面一本贴封面（desk.json 的 magazineCover），下面 4 本是图里露出的书边颜色，
    // 从上到下黄、粉、蓝、绿。封面接近正方形，所以每本都是 0.21 × 0.207 米（封面那本按图片比例自动算）
    id: 'magazine',
    name: '少年新知杂志',
    wall: 'front',
    clickable: false,
    shape: 'box', // 最下面一本（绿）
    mat: 'paper',
    color: '#9CCB51',
    x: 0.72,
    y: DESK_TOP,
    out: 0.24,
    size: { w: 0.21, h: 0.007, d: 0.207 },
    rot: [0, 5, 0],
    parts: [
      { shape: 'box', mat: 'paper', color: '#7ABDF5', x: 0.006, y: 0.007, out: -0.004, size: { w: 0.21, h: 0.007, d: 0.207 }, rot: [0, -3, 0] },
      { shape: 'box', mat: 'paper', color: '#FAA9CD', x: -0.006, y: 0.014, out: 0.005, size: { w: 0.21, h: 0.007, d: 0.207 }, rot: [0, 6, 0] },
      { shape: 'box', mat: 'paper', color: '#FDC404', x: 0.004, y: 0.021, out: -0.002, size: { w: 0.21, h: 0.007, d: 0.207 }, rot: [0, -2, 0] },
      {
        shape: 'box',
        mat: 'paper',
        color: '#62A8DF',
        picture: 'desk.magazineCover',
        pictureFace: 'top',
        x: 0.002,
        y: 0.028,
        out: 0.003,
        size: { w: 0.21, h: 0.007, d: 0.207 },
        rot: [0, -7, 0],
      },
    ],
  },
  {
    id: 'mug',
    name: '黑猫水杯',
    wall: 'front',
    clickable: false,
    shape: 'cylinder',
    mat: 'black',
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
    shape: 'box', // 坐垫，一半塞在桌子下面；靠背在桌沿外面一点，不会插进桌面
    mat: 'navy',
    follows: 'desk',
    x: 0.1,
    y: 0.44,
    out: 0.36,
    size: { w: 0.44, h: 0.05, d: 0.42 },
    parts: [
      { shape: 'box', x: 0, y: 0.05, out: 0.38, size: { w: 0.44, h: 0.28, d: 0.04 }, mat: 'navy' }, // 靠背（矮一点，不挡桌上的东西）
      { shape: 'box', x: -0.19, y: -0.44, out: 0.02, size: { w: 0.03, h: 0.44, d: 0.03 }, mat: 'silver' },
      { shape: 'box', x: 0.19, y: -0.44, out: 0.02, size: { w: 0.03, h: 0.44, d: 0.03 }, mat: 'silver' },
      { shape: 'box', x: -0.19, y: -0.44, out: 0.36, size: { w: 0.03, h: 0.44, d: 0.03 }, mat: 'silver' },
      { shape: 'box', x: 0.19, y: -0.44, out: 0.36, size: { w: 0.03, h: 0.44, d: 0.03 }, mat: 'silver' },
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
    mat: 'walnut',
    x: -1.75,
    y: 0,
    out: 0,
    size: { w: 1.0, h: 1.7, d: 0.35 },
    parts: [
      ...[0.42, 0.84, 1.26].map((y) => ({
        shape: 'box' as const,
        x: 0,
        y,
        out: 0.35,
        size: { w: 0.96, h: 0.03, d: 0.02 },
        mat: 'silver' as const,
      })),
      // 一排排专辑的侧面（深蓝 / 白交替）
      ...[0.04, 0.46, 0.88].flatMap((y) =>
        [-0.3, -0.1, 0.1, 0.3].map((x, i) => ({
          shape: 'box' as const,
          x,
          y,
          out: 0.36,
          size: { w: 0.17, h: 0.34, d: 0.012 },
          mat: (i % 2 ? 'white' : 'navy') as MatId,
        })),
      ),
    ],
  },
  {
    id: 'record-player',
    name: '黑胶唱片机',
    wall: 'left',
    clickable: true,
    module: 'recordshop',
    shape: 'box', // 唱片机机身，放在矮柜上
    mat: 'white',
    x: -0.4,
    y: 0.62,
    out: 0.04,
    size: { w: 0.46, h: 0.12, d: 0.36 },
    parts: [
      { shape: 'box', x: 0, y: -0.62, out: -0.04, size: { w: 0.7, h: 0.62, d: 0.45 }, mat: 'walnut' }, // 矮柜
      { shape: 'cylinder', x: -0.04, y: 0.12, out: 0.04, size: { w: 0.3, h: 0.015, d: 0.3 }, mat: 'black' }, // 唱盘
      { shape: 'box', x: 0.17, y: 0.12, out: 0.06, size: { w: 0.02, h: 0.03, d: 0.2 }, mat: 'silver' }, // 唱臂
    ],
  },
  {
    id: 'frog',
    name: '小蛙店长',
    wall: 'left',
    clickable: true,
    module: 'recordshop',
    shape: 'cylinder', // 身体，坐在小凳上
    mat: 'plant',
    x: 0.65,
    y: 0.5,
    out: 0.12,
    size: { w: 0.24, h: 0.2, d: 0.24 },
    parts: [
      { shape: 'box', x: 0, y: 0.2, out: 0.02, size: { w: 0.22, h: 0.12, d: 0.18 }, mat: 'plant' }, // 头
      { shape: 'cylinder', x: -0.07, y: 0.32, out: 0.08, size: { w: 0.06, h: 0.04, d: 0.06 }, mat: 'white' }, // 眼睛
      { shape: 'cylinder', x: 0.07, y: 0.32, out: 0.08, size: { w: 0.06, h: 0.04, d: 0.06 }, mat: 'white' },
      { shape: 'cylinder', x: 0, y: -0.5, out: -0.06, size: { w: 0.36, h: 0.5, d: 0.36 }, mat: 'navy' }, // 丝绒小凳
    ],
  },
  {
    id: 'mailbox',
    name: '信件和信箱',
    wall: 'left',
    clickable: false,
    shape: 'box', // 挂在墙上的信箱
    mat: 'white',
    x: 1.75,
    y: 0.95,
    out: 0,
    size: { w: 0.32, h: 0.42, d: 0.16 },
    parts: [
      { shape: 'box', x: 0, y: 0.3, out: 0.02, size: { w: 0.24, h: 0.14, d: 0.02 }, mat: 'paper' }, // 露出来的信
      { shape: 'box', x: 0, y: 0.28, out: 0.16, size: { w: 0.22, h: 0.02, d: 0.01 }, mat: 'silver' }, // 投信口
    ],
  },

  // ================================================================ 后墙
  {
    id: 'photo-wall',
    name: '照片墙',
    wall: 'back',
    clickable: true,
    module: 'photowall',
    // 没有底板：照片直接挂在后墙上。这块看不见的薄片贴着墙，只用来让照片之间的空隙也能点
    shape: 'patch',
    mat: 'hidden',
    followWall: true,
    x: -1.1,
    y: 1.0,
    out: 0.003,
    size: { w: 2.05, h: 1.2, d: 0 },
    // 照片错落排开（白色相框 + 里面的照片）。坐标：[沿墙 x, 底边高度 y, 宽, 高]，都相对上面的 x、y
    parts: (
      [
        [-0.78, 0.62, 0.36, 0.46],
        [-0.35, 0.72, 0.42, 0.32],
        [0.12, 0.6, 0.3, 0.4],
        [0.55, 0.7, 0.4, 0.3],
        [-0.72, 0.08, 0.4, 0.3],
        [-0.27, 0.12, 0.3, 0.38],
        [0.16, 0.06, 0.42, 0.32],
        [0.62, 0.1, 0.32, 0.42],
      ] as const
    ).flatMap(([x, y, w, h]) => [
      { shape: 'box' as const, x, y, out: 0, size: { w, h, d: 0.018 }, mat: 'white' as const },
      {
        shape: 'box' as const,
        x,
        y: y + 0.035,
        out: 0.018,
        size: { w: w - 0.07, h: h - 0.07, d: 0.003 },
        mat: 'photo' as const,
      },
    ]),
  },
  {
    id: 'cat',
    name: '黑猫和猫粮盆',
    wall: 'back',
    clickable: true,
    module: 'cat',
    shape: 'cylinder', // 坐着的猫身子
    mat: 'black',
    x: 0.75,
    y: 0,
    out: 0.25,
    size: { w: 0.24, h: 0.3, d: 0.24 },
    parts: [
      { shape: 'box', x: 0, y: 0.3, out: 0.03, size: { w: 0.18, h: 0.15, d: 0.16 }, mat: 'black' }, // 头
      { shape: 'box', x: -0.06, y: 0.45, out: 0.08, size: { w: 0.04, h: 0.06, d: 0.03 }, mat: 'black' }, // 耳朵
      { shape: 'box', x: 0.06, y: 0.45, out: 0.08, size: { w: 0.04, h: 0.06, d: 0.03 }, mat: 'black' },
      { shape: 'cylinder', x: 0.32, y: 0, out: 0.06, size: { w: 0.2, h: 0.06, d: 0.2 }, mat: 'white' }, // 猫粮盆
    ],
  },
  {
    id: 'safe',
    name: '保险柜',
    wall: 'back',
    clickable: true,
    module: 'cat',
    shape: 'box',
    mat: 'navy',
    x: 1.9,
    y: 0,
    out: 0,
    size: { w: 0.5, h: 0.62, d: 0.48 },
    parts: [
      { shape: 'cylinder', x: 0.08, y: 0.28, out: 0.48, size: { w: 0.12, h: 0.03, d: 0.12 }, rot: [90, 0, 0], mat: 'silver' }, // 转盘
      { shape: 'box', x: -0.14, y: 0.28, out: 0.48, size: { w: 0.03, h: 0.12, d: 0.03 }, mat: 'silver' }, // 把手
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
    mat: 'white',
    x: 0,
    y: 0,
    out: 0,
    size: { w: 2.4, h: 1.02, d: 0.52 },
    parts: [
      { shape: 'box', x: 0, y: 1.02, out: 0, size: { w: 2.5, h: 0.04, d: 0.58 }, mat: 'walnut' }, // 台面
      // 墙上的酒架：分成左右两块，中间让出小圆舷窗
      { shape: 'box', x: -0.85, y: 1.5, out: 0, size: { w: 0.8, h: 0.03, d: 0.2 }, mat: 'walnut' },
      { shape: 'box', x: 0.85, y: 1.5, out: 0, size: { w: 0.8, h: 0.03, d: 0.2 }, mat: 'walnut' },
      // 酒架上的瓶子
      ...[-1.1, -0.85, -0.6, 0.6, 0.85, 1.1].map((x, i) => ({
        shape: 'cylinder' as const,
        x,
        y: 1.53,
        out: 0.04,
        size: { w: 0.08, h: i % 2 ? 0.26 : 0.32, d: 0.08 },
        mat: 'bottle' as const,
      })),
      // 台面上的杯子
      { shape: 'cylinder', x: -0.4, y: 1.06, out: 0.3, size: { w: 0.08, h: 0.12, d: 0.08 }, mat: 'bottle' },
      { shape: 'cylinder', x: 0.5, y: 1.06, out: 0.25, size: { w: 0.1, h: 0.08, d: 0.1 }, mat: 'silver' }, // 摇酒壶
    ],
  },
];
