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
export type ModuleId = 'desk' | 'computer' | 'game' | 'fireworks' | 'recordshop' | 'frog' | 'cat' | 'photowall' | 'bar' | 'story' | 'easter' | 'mailbox' | 'decor';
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
  /**
   * 可选：零件在场景里的名字。模块按名字找零件用（和正式模型里的部件名一个规矩，
   * 比如电视墙的 screen_01…screen_07），这样占位和正式模型都能被找到。
   */
  name?: string;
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
  /**
   * 模型微调④（可选）：给模型里带颜色贴图的材质（比如木纹）乘一个颜色，越深越暗。
   * 不写 = 不调整。银色把手、纯色材质这类没有颜色贴图的不受影响。
   */
  tint?: string;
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
   * 可选：按 Blender 里摆好的位置原样放（左墙 12/3 按概念图重建的模型都用它）。
   *   at    模型根物体在 Blender 里的位置 [X, Y, Z]（米，Blender 的坐标：Z 朝上，原点在地板正中）
   *   rotZ  模型根物体绕竖直轴转了多少度（Blender 的 Rotation Z）
   * 有模型文件时：不缩放、不自动对齐，和 Blender 里一模一样；scale / offset / rotation 还能再微调
   * （offset 是 [物件自己的左右, 上下, 前后]）。没有模型文件时：照旧按 x / y / out / size 摆占位。
   */
  blender?: { at: [number, number, number]; rotZ: number };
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
   * 算默认视角“要装下哪些东西”时不算它（铺满整面墙的装饰用：不然镜头为了装下它会退得很远）。
   */
  notInView?: boolean;
  /**
   * 点击不推镜头：true 时点它镜头不动、不出现「返回飞船」，直接交给模块的 tap() 原地做反应
   * （小蛙店长原地说话；以后黑猫「摸一下」也用它）。
   */
  noFocus?: boolean;
  /**
   * 隐藏彩蛋：能点，但鼠标移上去不发光、不显示名字，只把鼠标变成小手；
   * 也不出现在按 D 的物件名字标签里（舷窗传送门用）。
   */
  secret?: boolean;
  /** 悬停照样发光、能点，但不显示名字小标签（12/4：黑猫去掉「黑猫和猫粮盆」提示） */
  noLabel?: boolean;
  /**
   * 模块自己处理鼠标 / 手指（照片墙：悬停字幕、点亮、拖动换位置都在模块里）：
   * 主程序不让它发光、不显示名字、点了也不推镜头，只用它挡住后面的东西。
   */
  ownPointer?: boolean;
  /**
   * 模型里只有这几个部件（和它们的子物体）算这个物件：能点、悬停发光。
   * 其余部件只陈列（会挡住后面，但点了没反应、不发光）。吧台用：只有 bar_counter 能点，凳子、杯子不能点。
   */
  hitParts?: string[];
}

/**
 * 房间壳的正式模型（建模规格见 docs/SCENE_SPEC.md 第 6 节）：地板、墙、穹顶、窗框，不含任何物件。
 * 原点在地板中心，按真实尺寸摆放（不缩放）。文件在就用它代替代码画的房间，不在就照旧。
 * 收件箱里叫「模型-房间.glb」。舷窗玻璃命名 window_glass，代码会把它变成透明的。
 */
export const ROOM_SHELL = {
  id: 'room',
  name: '房间',
  model: 'assets/models/room.glb',
};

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
 * 电视墙（frog 模块在这些屏幕上画小蛙）：整体大小，单位米。
 * 占位是 7 个灰色方块堆成的金字塔：下面一排 4 台、中间 2 台、最上面 1 台，每台正面一块 4:3 的屏幕。
 */
export const TVWALL = { w: 1.4, h: 1.6, d: 0.5 };
/** 电视墙沿墙的位置（占位用）：左角 */
const TVWALL_X = -1.84;

/** 占位：一台电视 = 灰色机身 + 正面的屏幕（4:3，屏幕名字 screen_01…） */
function tvPlaceholder(n: number, x: number, y: number, w: number, h: number, d: number): Part[] {
  const sw = Math.min(w * 0.74, (h * 0.7 * 4) / 3);
  const sh = (sw * 3) / 4;
  return [
    { shape: 'box', x, y, out: 0, size: { w, h, d }, mat: 'white', color: '#8A9099' }, // 灰色机身（要写 mat，不然会跟着外框变成看不见）
    {
      name: `screen_${String(n).padStart(2, '0')}`,
      shape: 'box',
      x: x - (w - sw) * 0.18, // 屏幕稍微偏左，右边留出旋钮的位置
      y: y + (h - sh) * 0.62,
      out: d,
      size: { w: sw, h: sh, d: 0.004 },
      mat: 'screen',
    },
  ];
}

const TVWALL_PARTS: Part[] = (() => {
  const gap = 0.006;
  const feet = 0; // 直接放在地上
  // 下面一排：4 台，宽度加起来正好 1.4
  const bw = (TVWALL.w - gap * 3) / 4;
  const bh = 0.5;
  // 中间：2 台，各压在下面两台中间
  const mw = 0.56;
  const mh = 0.54;
  // 最上面：1 台；高度补齐到 1.6
  const th = TVWALL.h - feet - bh - mh - gap * 2;
  const tw = 0.5;
  const parts: Part[] = [];
  let n = 1;
  for (let i = 0; i < 4; i++) {
    const x = -TVWALL.w / 2 + bw / 2 + i * (bw + gap);
    parts.push(...tvPlaceholder(n++, x, feet, bw, bh - (i % 2) * 0.02, TVWALL.d - (i % 2) * 0.03));
  }
  for (const x of [-0.33, 0.33]) parts.push(...tvPlaceholder(n++, x, feet + bh + gap, mw, mh, TVWALL.d - 0.05));
  parts.push(...tvPlaceholder(n++, 0.02, feet + bh + mh + gap * 2, tw, th, TVWALL.d - 0.1));
  return parts;
})();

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
 * 专辑柜占位里放专辑的那一层（recordshop 模块用；有专辑柜模型时用模型里的 album_01…album_12，这些数不用），
 * 坐标是“专辑柜物件自己”的：
 *   floor 这一层的底面高度；height 专辑高度；innerWidth 两块侧板之间的宽度；
 *   back 专辑背面离架子背面多远；depth 专辑的“深度”（从侧脊到最里面）。
 *   height 和 depth 要一样大：专辑转过来展示封面时，封面是正方形；
 *   maxThickness 每张专辑侧脊最厚多少（专辑多了会自动变薄，都排得下）；gap 专辑之间的缝。
 */
export const ALBUM_SHELF = {
  floor: 0.39,
  height: 0.28,
  innerWidth: 1.5,
  back: 0.03,
  depth: 0.28,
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
    // 模型里的木纹贴图偏浅，在网页的亮光下像浅橡木；乘这个颜色压成 Blender 里看到的深胡桃木
    tint: '#5E3A2A',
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
    // 屏幕贴 computer.json 的 desktop.wallpaper（12/5 换成像素游戏风桌面），按比例铺满、居中裁切，微微发光、带扫描线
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
    // 躺倒以后笔的中心要在桌面上方半个笔杆粗细处，所以往下挪 (长 − 粗) / 2，不然会浮在桌面上方
    y: DESK_TOP - (0.15 - 0.012) / 2,
    out: 0.28,
    size: { w: 0.012, h: 0.15, d: 0.012 },
    rot: [90, 0, 20],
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
  // 12/3 按概念图 docs/style/A2-left-v3.png 整面重建（Blender：素材收集/blender/左墙-完整模型.blend）。
  // 从左到右：电视墙（斜放在左角）、专辑柜 + 上面的唱片机（正中）、落地信箱（斜放在右角）；舷窗在墙正中，墙上四角星。
  // 这几个都写了 blender 字段：有模型文件时按 Blender 里的位置原样放（不缩放）；没有模型时按 x / y / out / size 摆占位。
  {
    // 专辑柜：长条矮柜，最上面一格朝外立着 12 张专辑（模型里的 album_01…album_12，封面贴在 album_XX_cover 上，
    // 按 albums.json 前 12 条的顺序），上面放唱片机，台面下有一条暖白 LED 灯带（led_strip，放歌时稍微亮一点）。
    // 点它：镜头把专辑柜和唱片机一起框进画面；悬停专辑放大预览，按住拖到唱片机上播放（recordshop 模块）。
    id: 'album-shelf',
    name: '专辑柜',
    model: 'assets/models/albumshelf.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    blender: { at: [-3.133, 0, 0], rotZ: 90 },
    wall: 'left',
    clickable: true,
    module: 'recordshop',
    shape: 'box', // 占位：底板 + 侧板 + 背板 + 中间隔板 + 台面（中间隔板上由程序摆专辑）
    mat: 'walnut',
    x: 0,
    y: 0,
    out: 0.19,
    size: { w: 1.6, h: 0.06, d: 0.4 },
    parts: [
      { shape: 'box', x: -0.78, y: 0, out: 0, size: { w: 0.04, h: 0.75, d: 0.4 }, mat: 'walnut' }, // 左侧板
      { shape: 'box', x: 0.78, y: 0, out: 0, size: { w: 0.04, h: 0.75, d: 0.4 }, mat: 'walnut' }, // 右侧板
      { shape: 'box', x: 0, y: 0.06, out: 0, size: { w: 1.52, h: 0.65, d: 0.02 }, mat: 'walnut' }, // 背板
      { shape: 'box', x: 0, y: 0.38, out: 0, size: { w: 1.52, h: 0.02, d: 0.38 }, mat: 'walnut' }, // 中间隔板（专辑放在这上面）
      { shape: 'box', x: 0, y: 0.71, out: 0, size: { w: 1.6, h: 0.04, d: 0.4 }, mat: 'walnut' }, // 台面（唱片机放在这上面）
    ],
  },
  {
    // 黑胶唱片机：放在专辑柜台面正中。模型里的 platter（唱盘）、record（黑胶）跟着音乐转，tonearm（唱臂）绕它自己的原点
    // 抬起、落下；黑胶中间盖一张贴封面的圆标签（程序画的，模型的 record 没有贴图坐标）。
    // 没有模型时，黑胶、标签、唱臂都由 recordshop 模块按文件前面 TURNTABLE 的位置画出来。
    id: 'record-player',
    name: '黑胶唱片机',
    model: 'assets/models/turntable.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    blender: { at: [-3.133, 0, 0.75], rotZ: 90 },
    wall: 'left',
    clickable: true,
    module: 'recordshop',
    shape: 'box', // 唱片机机身
    mat: 'white',
    x: 0,
    y: 0.75,
    out: 0.2,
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
    ],
  },
  {
    // 电视墙：7 台旧电视叠在左角（斜着朝向房间），中间夹两只小音箱，顶上有蕨类，旁边靠一个电影胶片盘。
    // 小蛙店长住在每块屏幕里（screen_01…screen_07，frog 模块画像素小蛙）；音箱的 speaker_cone_01 / 02 跟着音乐弹。
    // 点任意一块屏幕：镜头不动（noFocus），小蛙说一条语音。黑化剧情的变红、雪花、裂纹也画在这些屏幕上。
    id: 'tvwall',
    name: '小蛙',
    model: 'assets/models/tvwall.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    blender: { at: [-2.633, -1.55, 0], rotZ: 128 },
    wall: 'left',
    clickable: true,
    module: 'frog',
    noFocus: true,
    shape: 'box',
    mat: 'hidden',
    x: TVWALL_X,
    y: 0,
    out: 0.05,
    size: { w: TVWALL.w, h: TVWALL.h, d: TVWALL.d },
    parts: TVWALL_PARTS,
  },
  {
    // 落地信箱：米白烤漆 + 银边，投信口和半开的柜门里塞满信，脚边散着几封。
    // 能点（src/modules/mailbox「信箱来信」）：镜头不动（noFocus），信箱晃一下 + 飞出一封来信，在屏幕中央打开
    id: 'mailbox',
    name: '信件和信箱',
    model: 'assets/models/mailbox.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    blender: { at: [-2.665, 1.58, 0], rotZ: 62 },
    wall: 'left',
    clickable: true,
    module: 'mailbox',
    noFocus: true,
    shape: 'box',
    mat: 'white',
    x: 1.85,
    y: 0,
    out: 0.08,
    size: { w: 0.45, h: 1.2, d: 0.4 },
  },
  {
    // 舷窗：左墙正中的大圆舷窗（拉丝银窗圈 + 一圈螺栓）。隐藏彩蛋（src/modules/easter）：
    // 玻璃 window_glass 上画缓慢移动的星空，点一下变成绿色漩涡传送门；悬停不发光，只变小手
    id: 'porthole',
    name: '舷窗',
    model: 'assets/models/porthole.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    blender: { at: [-3.43, 0, 1.72], rotZ: 90 },
    wall: 'left',
    clickable: true,
    module: 'easter',
    noFocus: true,
    secret: true,
    shape: 'box',
    mat: 'hidden',
    x: 0,
    y: 1.27,
    out: 0,
    size: { w: 0.9, h: 0.9, d: 0.13 },
  },
  {
    // 左墙装饰：上半墙的白色四角星浮雕（左右各两颗）。纯装饰：不能点、悬停不发光
    id: 'leftdecor',
    name: '左墙装饰',
    model: 'assets/models/leftdecor.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    blender: { at: [0, 0, 0], rotZ: 0 },
    wall: 'left',
    clickable: false,
    notInView: true,
    shape: 'box',
    mat: 'hidden',
    x: 0,
    y: 1.3,
    out: 0,
    size: { w: 3.8, h: 0.6, d: 0.05 },
  },

  // ================================================================ 后墙
  {
    // 照片墙：整面后墙的上半部分（深蓝丝绒墙，上下都留一点空），是一整块。
    // 这块看不见的薄片标出挂照片的范围，也挡住后面的东西。
    // 正式模型 photowall.glb（12/5 起由 tools/build_photowall.py 按 photos.json 在 Blender 里生成，集合「照片墙-新」）
    // 按 Blender 位置原样放：麻绳 rope_XX、每张照片一个槽位 photo_slot_XX（原点在木夹处，XX = photos.json 顺序），
    // 里面 clip_XX / frame_XX / photo_XX / glow_XX；挂饰 charms 下面 charm_XX。加减照片后要重新生成模型（见 CLAUDE.md「照片墙」）。
    // 没有模型时用下面这块看不见的薄片 + 代码拼的占位。
    // 不推镜头（ownPointer）：在飞船里直接悬停看字幕、点亮、拖动换位置，全由模块自己处理。
    id: 'photo-wall',
    name: '照片墙',
    model: 'assets/models/photowall.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    blender: { at: [0, 0, 0], rotZ: 0 }, // 集合没有根物体，部件都按世界坐标导出
    wall: 'back',
    clickable: true,
    module: 'photowall',
    ownPointer: true,
    shape: 'patch',
    mat: 'hidden',
    followWall: true,
    x: 0,
    y: 1.14, // 护墙板（1 米）以上再留一点
    out: 0.003,
    size: { w: 4.4, h: 1.0, d: 0 }, // 左右两头快到侧墙，顶上离穹顶也留一点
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
    // 正式模型（猫 + 猫碗 + 猫粮，后墙-完整模型.blend 的集合「黑猫」）原样放在猫角的猫垫上（12/4 从墙边挪过来，
    // 高 0.046 = 猫垫厚度）。没有模型时用下面的占位猫碗 + 代码画的猫
    blender: { at: [0.94, -2.085, 0.046], rotZ: -81 },
    wall: 'back',
    clickable: true,
    module: 'cat',
    noFocus: true,
    noLabel: true,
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
    // 装饰：猫角（胡桃木圆角猫窝 + 深蓝圆猫垫，黑猫趴在猫垫上）。正式模型 catcorner.glb
    // （后墙-完整模型.blend 的集合「猫角」，没有根物体，按世界坐标导出）。没有模型时画一个白色圆猫窝占位
    id: 'cat-bed',
    name: '猫窝',
    model: 'assets/models/catcorner.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    blender: { at: [0, 0, 0], rotZ: 0 },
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
    // 保险柜：银色拉丝金属保险柜。正式模型 safe.glb（后墙-完整模型.blend 的集合「保险柜」）按 Blender 位置原样放，
    // 部件 door（轴心在铰链边）/ handle、keypad（挂在 door 下面）/ certificate 由 cat 模块拿来开门、贴证书。
    // 没有模型时：下面的深蓝占位柜身 + cat 模块按 SAFE 的尺寸拼的同名占位柜门。
    id: 'safe',
    name: '保险柜',
    model: 'assets/models/safe.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    blender: { at: [-1.263, -2.495, 0], rotZ: 160.13 },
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

  {
    // 后墙装饰：上半墙的白色四角星浮雕 + 右边的白色盆栽（后墙-完整模型.blend 的集合「后墙装饰」）。纯装饰：不能点、悬停不发光
    id: 'backdecor',
    name: '后墙装饰',
    model: 'assets/models/backdecor.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    blender: { at: [0, 0, 0], rotZ: 0 },
    wall: 'back',
    clickable: false,
    notInView: true,
    shape: 'box',
    mat: 'hidden',
    x: 0,
    y: 1.3,
    out: 0,
    size: { w: 3.8, h: 0.6, d: 0.05 },
  },

  // ================================================================ 右墙
  // 12/4 按概念图（右墙-v4）重建，模型在 Blender「右墙-红色电话.blend」，三个集合都按房间坐标导出
  // （没有单一根物体），所以 blender.at 都是原点。吊灯 12/5 用户定删掉（不做模型，代码画的也去掉，只留吧台上方的暖光）。
  {
    // 集合「吧台」：bar_counter（台身，能点）、shaker（摇酒壶，「制作完成」时跟着摇）、glasses、stools
    id: 'bar',
    name: '吧台',
    model: 'assets/models/bar.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    blender: { at: [0, 0, 0], rotZ: 0 },
    hitParts: ['bar_counter'], // 只有台身能点、会发光；凳子、杯子、摇酒壶不能点
    wall: 'right',
    clickable: true,
    module: 'bar',
    shape: 'box', // 台身（占位）
    mat: 'white',
    x: 0,
    y: 0,
    out: 0,
    size: { w: 1.6, h: 1.01, d: 0.55 },
    parts: [{ shape: 'box', x: 0, y: 1.01, out: 0, size: { w: 1.6, h: 0.04, d: 0.58 }, mat: 'walnut' }], // 台面
  },
  {
    // 集合「酒架」：shelves（四块胡桃木板）、shelf_led（板下暖白灯带，亮度在 look.json 的 glow）、bottles（12 个瓶子）
    id: 'barshelf',
    name: '酒架',
    model: 'assets/models/barshelf.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    blender: { at: [0, 0, 0], rotZ: 0 },
    wall: 'right',
    clickable: false,
    shape: 'box', // 占位：左下一块板，其余在 parts
    mat: 'walnut',
    x: -0.73,
    y: 1.28,
    out: 0,
    size: { w: 0.66, h: 0.035, d: 0.2 },
    parts: [
      { shape: 'box', x: 0.73 * 2, y: 0, out: 0, size: { w: 0.66, h: 0.035, d: 0.2 }, mat: 'walnut' },
      { shape: 'box', x: 0, y: 0.39, out: 0, size: { w: 0.66, h: 0.035, d: 0.2 }, mat: 'walnut' },
      { shape: 'box', x: 0.73 * 2, y: 0.39, out: 0, size: { w: 0.66, h: 0.035, d: 0.2 }, mat: 'walnut' },
    ],
  },
  {
    // 吧台右边墙上挂着的红色电话（12/5 起平时也能点）：剧情外点了拿起听筒、随机放 phone.json 的一段音频；
    // 黑化剧情解法 2 走到「接电话！」时响铃，点了放《声入人心》（PRD 4.8，src/modules/story）。
    // 集合「红色电话」：phone_body（机身，响铃时整部轻微震）、handset（听筒，轴心在挂钩那头：响铃时在钩上抖，
    // 接听时先拿起来一点）、dial（拨号盘，轴心在圆心）、cord（电话线）。
    id: 'redphone',
    name: '红色电话',
    model: 'assets/models/phone.glb',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    blender: { at: [0, 0, 0], rotZ: 0 },
    wall: 'right',
    clickable: true,
    module: 'story',
    noFocus: true,
    shape: 'box',
    mat: 'hidden',
    x: 1.55,
    y: 1.12,
    out: 0,
    size: { w: 0.24, h: 0.34, d: 0.16 },
    parts: [
      { shape: 'box', x: 0, y: 0, out: 0, size: { w: 0.2, h: 0.3, d: 0.1 }, mat: 'white', color: '#C8262E' }, // 机身
      { shape: 'box', x: 0, y: 0.3, out: 0.02, size: { w: 0.16, h: 0.02, d: 0.06 }, mat: 'white', color: '#A81E26' }, // 挂听筒的托
      {
        name: 'handset',
        shape: 'box',
        x: 0,
        y: 0.04,
        out: 0.1,
        size: { w: 0.05, h: 0.26, d: 0.05 },
        mat: 'white',
        color: '#D8303A',
      }, // 听筒（竖着挂在机身前面）
      { shape: 'cylinder', x: 0.055, y: 0.1, out: 0.1, size: { w: 0.08, h: 0.012, d: 0.08 }, rot: [90, 0, 0], mat: 'silver' }, // 拨号盘
      { shape: 'cylinder', x: 0.055, y: 0.1, out: 0.112, size: { w: 0.03, h: 0.004, d: 0.03 }, rot: [90, 0, 0], mat: 'white' }, // 拨号盘中心
    ],
  },
];
