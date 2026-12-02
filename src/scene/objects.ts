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
 * model / scale / offset / rotation：换成正式 3D 模型用的，见 SceneObject 里的说明。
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
  /** 中文名（头顶的小标签显示它）。收件箱里的模型按「模型-中文名.glb」对应到这个物件 */
  name: string;
  /**
   * 正式 3D 模型：public/ 下的 glb 文件，统一是 assets/models/<id>.glb。
   * 启动时文件在就用模型，不在就用下面写的占位几何体（不会报错）。
   * 模型会自动缩放到和占位几何体差不多大、底部对齐地面或桌面；点击、发光、推近都和占位时一样。
   * 只替换看得见的部分：驾驶舱窗的玻璃、照片墙那块看不见的点击范围会保留。
   */
  model: string;
  /** 模型微调①：在自动大小的基础上再放大/缩小几倍（1 = 不调整，1.2 = 大 20%） */
  scale: number;
  /** 模型微调②：在自动摆好的位置上再挪多少米 [沿墙左右, 上下, 离墙前后]（[0, 0, 0] = 不调整） */
  offset: [number, number, number];
  /** 模型微调③：模型先转多少度再摆放 [绕左右轴, 绕竖直轴, 绕前后轴]（模型躺倒、背对你时改这里） */
  rotation: [number, number, number];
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
  /**
   * 点击不推镜头：true 时点它镜头不动、不出现「返回飞船」，直接交给模块的 tap() 原地做反应
   * （小蛙店长原地说话；以后黑猫「摸一下」也用它）。
   */
  noFocus?: boolean;
}

// 唱盘中心在唱片机机身里的位置（沿墙 x、离机身背面 z），下面的 TURNTABLE 和物件清单共用
const TURNTABLE_X = -0.06;
const TURNTABLE_Z = 0.19;

/**
 * 黑胶唱片机上会动的部分放在哪（recordshop 模块用）。坐标是“唱片机物件自己”的：
 *   x 沿墙左右，y 从机身底面往上，z 从机身背面往房间里，单位米。
 */
export const TURNTABLE = {
  /** 唱盘中心和唱盘顶面高度；黑胶唱片放在这上面 */
  platter: { x: TURNTABLE_X, z: TURNTABLE_Z, top: 0.112 },
  /** 黑胶唱片半径；中间封面标签的半径 */
  discRadius: 0.148,
  labelRadius: 0.052,
  /** 唱针落在离唱片中心多远的地方 */
  grooveRadius: 0.12,
  /** 唱臂转轴位置、高度和长度 */
  pivot: { x: 0.18, z: 0.08, top: 0.13 },
  armLength: 0.25,
  /** 机身的大小（拖专辑时判断“放到唱片机上了没有”用） */
  body: { w: 0.5, h: 0.1, d: 0.38 },
};

/**
 * 小蛙住的音响（recordshop 模块按它把小蛙放进去），坐标是“小蛙物件自己”的，单位米：
 *   w 宽、h 高、d 深；panel 板子厚度；standee 小蛙立牌的高度
 */
export const FROG_SPEAKER = {
  w: 0.24,
  h: 0.34,
  d: 0.24,
  panel: 0.018,
  standee: 0.2,
};

/**
 * 保险柜（cat 模块按它装柜门、放纸卷），坐标是“保险柜物件自己”的，单位米：
 *   w 宽、h 高（柜身，不算脚）、d 深；panel 板子厚度；feet 小脚的高度；door 柜门厚度
 */
export const SAFE = {
  w: 0.5,
  h: 0.52,
  d: 0.44,
  panel: 0.035,
  feet: 0.05,
  door: 0.045,
};

/**
 * 专辑架上放专辑的那一层（recordshop 模块用），坐标是“专辑架物件自己”的：
 *   floor 这一层的底面高度；height 专辑高度；innerWidth 两块侧板之间的宽度；
 *   back 专辑背面离架子背面多远；depth 专辑的“深度”（从侧脊到最里面）。
 *   height 和 depth 要一样大：专辑转过来展示封面时，封面是正方形；
 *   maxThickness 每张专辑侧脊最厚多少（专辑多了会自动变薄，都排得下）；gap 专辑之间的缝。
 */
export const ALBUM_SHELF = {
  floor: 0.88,
  height: 0.31,
  innerWidth: 0.82,
  back: 0.02,
  depth: 0.31,
  maxThickness: 0.05,
  gap: 0.004,
};

// 书桌桌面高度，桌上的东西都放在这个高度
const DESK_TOP = 0.75;

export const OBJECTS: SceneObject[] = [
  // ================================================================ 前墙
  {
    id: 'desk',
    name: '书桌',
    model: 'assets/models/desk.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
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
    model: 'assets/models/calendar.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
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
    model: 'assets/models/computer.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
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
    model: 'assets/models/manuscript.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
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
    model: 'assets/models/pen.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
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
    model: 'assets/models/desk-lamp.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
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
    model: 'assets/models/magazine.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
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
    model: 'assets/models/mug.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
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
    model: 'assets/models/chair.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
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
    model: 'assets/models/cockpit-window.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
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
    // 专辑架：三层开放式胡桃木架子（换正式模型时，最上面一层要空着，专辑由程序摆上去）。专辑本身（竖着一排、侧脊朝外）不写在这里，
    // 由 recordshop 模块按 albums.json 的顺序摆到最上面一层（尺寸见文件前面的 ALBUM_SHELF）。
    // 点它：镜头把专辑架和旁边的唱片机一起框进画面。
    id: 'album-shelf',
    name: '专辑架',
    model: 'assets/models/album-shelf.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    wall: 'left',
    clickable: true,
    module: 'recordshop',
    shape: 'box', // 最下面的底座
    mat: 'walnut',
    x: -1.55,
    y: 0,
    out: 0,
    size: { w: 0.9, h: 0.06, d: 0.34 },
    parts: [
      { shape: 'box', x: -0.4325, y: 0, out: 0, size: { w: 0.035, h: 1.3, d: 0.34 }, mat: 'walnut' }, // 左侧板
      { shape: 'box', x: 0.4325, y: 0, out: 0, size: { w: 0.035, h: 1.3, d: 0.34 }, mat: 'walnut' }, // 右侧板
      { shape: 'box', x: 0, y: 0.06, out: 0, size: { w: 0.83, h: 1.24, d: 0.015 }, mat: 'walnut' }, // 背板
      { shape: 'box', x: 0, y: 0.44, out: 0, size: { w: 0.83, h: 0.03, d: 0.33 }, mat: 'walnut' }, // 中间隔板
      { shape: 'box', x: 0, y: 0.85, out: 0, size: { w: 0.83, h: 0.03, d: 0.33 }, mat: 'walnut' }, // 上层隔板（专辑放在这上面）
      { shape: 'box', x: 0, y: 1.27, out: 0, size: { w: 0.9, h: 0.03, d: 0.34 }, mat: 'walnut' }, // 顶板
      // 中层：一叠平放的唱片（装饰）+ 白色小花盆
      ...(['navy', 'white', 'navy', 'silver'] as const).map((mat, i) => ({
        shape: 'box' as const,
        x: -0.2 + (i % 2) * 0.008,
        y: 0.47 + i * 0.022,
        out: 0.02,
        size: { w: 0.32, h: 0.02, d: 0.3 },
        mat,
        rot: [0, i % 2 ? 3 : -2, 0] as [number, number, number],
      })),
      { shape: 'cylinder', x: 0.24, y: 0.47, out: 0.1, size: { w: 0.12, h: 0.12, d: 0.12 }, mat: 'white' }, // 花盆
      { shape: 'cylinder', x: 0.24, y: 0.59, out: 0.09, size: { w: 0.14, h: 0.12, d: 0.14 }, mat: 'plant' }, // 绿植
      // 下层：另一叠平放的唱片（装饰）
      ...(['white', 'navy', 'white'] as const).map((mat, i) => ({
        shape: 'box' as const,
        x: 0.15 - (i % 2) * 0.01,
        y: 0.06 + i * 0.022,
        out: 0.02,
        size: { w: 0.32, h: 0.02, d: 0.3 },
        mat,
        rot: [0, i % 2 ? -4 : 2, 0] as [number, number, number],
      })),
    ],
  },
  {
    // 唱片机下面的胡桃木矮柜（只是家具，不能点；和唱片机分开，点唱片机时镜头只推近唱片机）
    id: 'record-cabinet',
    name: '矮柜',
    model: 'assets/models/record-cabinet.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    wall: 'left',
    clickable: false,
    shape: 'box',
    mat: 'walnut',
    x: -0.35, // 柜子比唱片机宽：右边放小蛙住的音响
    y: 0,
    out: 0,
    size: { w: 1.0, h: 0.6, d: 0.45 },
    parts: [
      { shape: 'box', x: 0, y: 0.6, out: 0, size: { w: 1.02, h: 0.02, d: 0.47 }, mat: 'walnut' }, // 柜面
      { shape: 'box', x: -0.22, y: 0.29, out: 0.45, size: { w: 0.012, h: 0.12, d: 0.015 }, mat: 'silver' }, // 柜门把手
      { shape: 'box', x: 0.22, y: 0.29, out: 0.45, size: { w: 0.012, h: 0.12, d: 0.015 }, mat: 'silver' },
      { shape: 'box', x: 0, y: 0.58, out: 0.45, size: { w: 1.0, h: 0.008, d: 0.004 }, mat: 'silver' }, // 柜面银边
    ],
  },
  {
    // 黑胶唱片机：白色机身，放在上面的矮柜上。
    // 会动的部分（黑胶唱片、中间贴封面的标签、唱臂）由 recordshop 模块按文件前面 TURNTABLE 的位置加上去。
    // 所以换正式模型时，模型里只要机身，不要带唱片和唱臂。
    id: 'record-player',
    name: '黑胶唱片机',
    model: 'assets/models/record-player.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    wall: 'left',
    clickable: true,
    module: 'recordshop',
    shape: 'box', // 唱片机机身
    mat: 'white',
    x: -0.4,
    y: 0.62,
    out: 0.04,
    size: { w: 0.5, h: 0.1, d: 0.38 },
    parts: [
      // 唱盘底座（银色）：黑胶唱片放在它上面
      {
        shape: 'cylinder',
        x: TURNTABLE_X,
        y: 0.1,
        out: TURNTABLE_Z - 0.16,
        size: { w: 0.32, h: 0.012, d: 0.32 },
        mat: 'silver',
      },
      // 唱臂底座
      { shape: 'cylinder', x: 0.18, y: 0.1, out: 0.08 - 0.025, size: { w: 0.05, h: 0.03, d: 0.05 }, mat: 'silver' },
      // 转速旋钮
      { shape: 'cylinder', x: 0.19, y: 0.1, out: 0.3, size: { w: 0.045, h: 0.014, d: 0.045 }, mat: 'silver' },
    ],
  },
  {
    // 小蛙店长：唱片机右边一个白色小音响，里面是深蓝丝绒，前面两根银色栏杆，
    // 小蛙像被关在里面往外看（PRD 4.8 的剧情设定）。音响写在这里；小蛙本身由 recordshop 模块放进去：
    // frog.json 里有 standee（透明底的小蛙立牌图）就用立牌，没有就用绿色几何体拼一只。
    // 点击范围是小蛙和音响一起。点了不推镜头（noFocus），小蛙原地探出来说话。
    // 换正式模型时：模型只做音响外壳，小蛙还是立牌。
    id: 'frog',
    name: '小蛙店长',
    model: 'assets/models/frog.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    wall: 'left',
    clickable: true,
    module: 'recordshop',
    noFocus: true,
    shape: 'box', // 音响底板，放在矮柜上
    mat: 'white',
    x: 0.02,
    y: 0.62,
    out: 0.06,
    size: { w: FROG_SPEAKER.w, h: FROG_SPEAKER.panel, d: FROG_SPEAKER.d },
    parts: [
      { shape: 'box', x: 0, y: 0, out: 0, size: { w: FROG_SPEAKER.w, h: FROG_SPEAKER.h, d: FROG_SPEAKER.panel }, mat: 'navy' }, // 背板（里面深蓝丝绒）
      { shape: 'box', x: -(FROG_SPEAKER.w - FROG_SPEAKER.panel) / 2, y: 0, out: 0, size: { w: FROG_SPEAKER.panel, h: FROG_SPEAKER.h, d: FROG_SPEAKER.d }, mat: 'white' }, // 左侧板
      { shape: 'box', x: (FROG_SPEAKER.w - FROG_SPEAKER.panel) / 2, y: 0, out: 0, size: { w: FROG_SPEAKER.panel, h: FROG_SPEAKER.h, d: FROG_SPEAKER.d }, mat: 'white' }, // 右侧板
      { shape: 'box', x: 0, y: FROG_SPEAKER.h - FROG_SPEAKER.panel, out: 0, size: { w: FROG_SPEAKER.w, h: FROG_SPEAKER.panel, d: FROG_SPEAKER.d }, mat: 'white' }, // 顶板
      { shape: 'box', x: 0, y: FROG_SPEAKER.h - 0.035, out: FROG_SPEAKER.d, size: { w: FROG_SPEAKER.w, h: 0.035, d: 0.008 }, mat: 'white' }, // 前面上沿
      { shape: 'box', x: 0, y: 0, out: FROG_SPEAKER.d, size: { w: FROG_SPEAKER.w, h: 0.045, d: 0.008 }, mat: 'white' }, // 前面下沿
      { shape: 'cylinder', x: 0.075, y: 0.012, out: FROG_SPEAKER.d + 0.008, size: { w: 0.022, h: 0.02, d: 0.022 }, rot: [90, 0, 0], mat: 'silver' }, // 小旋钮
      // 两根银色栏杆：小蛙从中间往外看
      ...[-0.06, 0.06].map((x) => ({
        shape: 'cylinder' as const,
        x,
        y: 0.045,
        out: FROG_SPEAKER.d - 0.006,
        size: { w: 0.008, h: FROG_SPEAKER.h - 0.08, d: 0.008 },
        mat: 'silver' as const,
      })),
    ],
  },
  {
    // 装饰：落地灯旁边的深蓝丝绒小凳
    id: 'velvet-stool',
    name: '丝绒小凳',
    model: 'assets/models/velvet-stool.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    wall: 'left',
    clickable: false,
    shape: 'cylinder',
    mat: 'navy',
    x: 0.65,
    y: 0,
    out: 0.06,
    size: { w: 0.36, h: 0.45, d: 0.36 },
  },
  {
    id: 'mailbox',
    name: '信件和信箱',
    model: 'assets/models/mailbox.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    wall: 'left',
    clickable: false, // 只陈列：不发光、不显示名字、点了没反应（和杂志一样）
    // 挂在墙上的信箱，在唱片机右上方。以后有「信箱-远看」图，就换成按图片比例贴墙的薄片
    shape: 'box',
    mat: 'white',
    x: 0.42,
    y: 1.0,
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
    model: 'assets/models/photo-wall.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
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
    // 黑猫和猫粮盆：这里写的是白色猫碗和碗里的猫粮。黑猫本身由 cat 模块用几何体拼出来放在碗后面
    // （它要低头吃猫粮、摇尾巴、被摸时抬头眯眼，所以不写在这里）。
    // 点它不推镜头（noFocus）：猫原地抬头、眯眼、冒爱心、打呼噜。
    // 换正式模型时：模型会替换猫碗，并且不再拼几何体小猫（模型里自己带猫）。
    id: 'cat',
    name: '黑猫和猫粮盆',
    model: 'assets/models/cat.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    wall: 'back',
    clickable: true,
    module: 'cat',
    noFocus: true,
    shape: 'cylinder', // 白色猫碗
    mat: 'white',
    x: 0.65,
    y: 0,
    out: 0.62, // 猫趴在碗后面、身子朝墙那边伸，所以碗离墙远一点
    size: { w: 0.24, h: 0.07, d: 0.24 },
    parts: [
      { shape: 'cylinder', x: 0, y: 0.07, out: 0.025, size: { w: 0.19, h: 0.003, d: 0.19 }, mat: 'navy' }, // 碗里面（看起来是凹下去的）
      // 几颗猫粮
      ...(
        [
          [-0.036, 0.03, 10],
          [0.018, 0.06, -20],
          [0.048, 0.11, 35],
          [-0.024, 0.12, 60],
          [0.0, 0.09, 5],
          [-0.054, 0.08, -40],
          [0.036, 0.045, 80],
          [0.012, 0.14, 15],
        ] as const
      ).map(([x, out, r]) => ({
        shape: 'box' as const,
        x,
        y: 0.072,
        out,
        size: { w: 0.02, h: 0.012, d: 0.016 },
        rot: [0, r, 0] as [number, number, number],
        mat: 'walnut' as const,
      })),
    ],
  },
  {
    // 装饰：猫碗旁边的圆形猫窝（白色外圈 + 深蓝丝绒软垫 + 银色细边）
    id: 'cat-bed',
    name: '猫窝',
    model: 'assets/models/cat-bed.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    wall: 'back',
    clickable: false,
    shape: 'cylinder', // 白色外圈
    mat: 'white',
    x: 1.18,
    y: 0,
    out: 0.12,
    size: { w: 0.5, h: 0.1, d: 0.5 },
    parts: [
      { shape: 'cylinder', x: 0, y: 0.1, out: 0.002, size: { w: 0.496, h: 0.008, d: 0.496 }, mat: 'silver' }, // 银色细边
      { shape: 'cylinder', x: 0, y: 0.06, out: 0.05, size: { w: 0.4, h: 0.05, d: 0.4 }, mat: 'navy' }, // 丝绒软垫
    ],
  },
  {
    // 保险柜：矮墩墩的复古保险柜，深海军蓝烤漆，四只银色小脚，前面是空的。
    // 柜门（带银色转盘和把手，能单独转开）和里面卷起来的纸由 cat 模块按 SAFE 的尺寸加上去。
    // 换正式模型时：模型只做柜身，不要带柜门。
    id: 'safe',
    name: '保险柜',
    model: 'assets/models/safe.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    wall: 'back',
    clickable: true,
    module: 'cat',
    shape: 'box', // 底板
    mat: 'navy',
    x: 1.9,
    y: SAFE.feet,
    out: 0,
    size: { w: SAFE.w, h: SAFE.panel, d: SAFE.d },
    parts: [
      { shape: 'box', x: 0, y: 0, out: 0, size: { w: SAFE.w, h: SAFE.h, d: SAFE.panel }, mat: 'navy' }, // 背板
      { shape: 'box', x: -(SAFE.w - SAFE.panel) / 2, y: 0, out: 0, size: { w: SAFE.panel, h: SAFE.h, d: SAFE.d }, mat: 'navy' }, // 左
      { shape: 'box', x: (SAFE.w - SAFE.panel) / 2, y: 0, out: 0, size: { w: SAFE.panel, h: SAFE.h, d: SAFE.d }, mat: 'navy' }, // 右
      { shape: 'box', x: 0, y: SAFE.h - SAFE.panel, out: 0, size: { w: SAFE.w, h: SAFE.panel, d: SAFE.d }, mat: 'navy' }, // 顶
      { shape: 'box', x: 0, y: SAFE.h, out: -0.01, size: { w: SAFE.w + 0.03, h: 0.025, d: SAFE.d + 0.02 }, mat: 'navy' }, // 顶上的盖沿
      { shape: 'box', x: 0, y: SAFE.h + 0.025, out: SAFE.d + 0.009, size: { w: SAFE.w + 0.03, h: 0.006, d: 0.002 }, mat: 'silver' }, // 盖沿银线
      { shape: 'box', x: 0, y: SAFE.panel, out: SAFE.panel, size: { w: SAFE.w - SAFE.panel * 2, h: 0.004, d: SAFE.d - SAFE.panel }, mat: 'walnut' }, // 柜子里的木底
      // 四只银色小脚
      ...([-1, 1] as const).flatMap((sx) =>
        ([0.05, SAFE.d - 0.09] as const).map((out) => ({
          shape: 'cylinder' as const,
          x: sx * (SAFE.w / 2 - 0.06),
          y: -SAFE.feet,
          out,
          size: { w: 0.04, h: SAFE.feet, d: 0.04 },
          mat: 'silver' as const,
        })),
      ),
    ],
  },

  // ================================================================ 右墙
  {
    id: 'bar',
    name: '吧台',
    model: 'assets/models/bar.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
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
