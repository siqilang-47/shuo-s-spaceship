/**
 * 飞船舱的集中配置：房间尺寸、相机、四个视角、转身速度。
 * 想调什么，只改这个文件就行（单位：米、度、秒）。
 */

/**
 * 舱室形状（见 docs/STYLE.md「舱体形状」）：俯视是一个椭圆，相机站在正中间。
 * 墙从地板竖直往上，过了护墙板以后微微向里弯，到起拱高度变成一圈低矮的穹顶。
 */
export const ROOM = {
  width: 7, // 左右方向（X）椭圆的直径
  depth: 6, // 前后方向（Z）椭圆的直径
  height: 3, // 穹顶正中最高处
  wainscot: 1.0, // 下半部白色护墙板的高度
  wallHeight: 2.35, // 墙到这里开始变成穹顶（起拱高度）
  lean: 0.06, // 墙在起拱处比地面向里收多少米（“墙面向内微微弯曲”）
};

/** 前方大驾驶舱舷窗：跑道形（长圆角矩形），x = 0 是前墙正中。宽度沿着弧形墙量 */
export const COCKPIT_WINDOW = {
  width: 3.4,
  height: 0.9,
  bottom: 1.25, // 窗台离地高度（比桌上的电脑高，桌上的东西不会挡住窗户）
  radius: 0.4, // 四个角的圆角半径
  frame: 0.17, // 白色烤漆窗框宽度
  frameDepth: 0.09, // 窗框凸出墙面多少
};

/** 左右墙正中的小圆舷窗 */
export const PORTHOLE = {
  radius: 0.27, // 玻璃半径
  ring: 0.11, // 银色窗圈宽度
  centerY: 1.72, // 圆心离地高度
  bolts: 12, // 螺栓个数
};

/** 色板（docs/STYLE.md「色板」），场景里的颜色都从这里取 */
export const PALETTE = {
  navy: '#12204A', // 深海军蓝：上半墙、穹顶、地毯、椅面
  white: '#F4F5F7', // 冷白：下半墙、窗框、肋条、电脑
  night: '#05060B', // 夜空黑：窗外
  floor: '#D9DCE2', // 浅灰白：地板
  silver: '#B8BEC8', // 拉丝银：窗圈、踢脚线、椅架、台灯、把手
  walnut: '#5A3A28', // 深胡桃木：家具
  warmLight: '#FFE6B8', // 暖白灯光
  screen: '#6FB4F2', // 天蓝屏幕
  plant: '#4E9A3E', // 绿植绿
  catBlack: '#14141A', // 猫黑
};

/** 贴图在材质上的“亮度倍数”：深蓝丝绒原图很暗，乘一点让它接近概念图 */
export const TEXTURE_TINT = {
  wallUpper: 1.25,
  ceiling: 1.2,
};

/** 窗外星空（STYLE：纯黑夜空，星星由代码画成闪烁效果） */
export const STARFIELD = {
  sky: '#05060B', // 夜空
  skyDeep: '#05060B',
  star: '#F4F5F7', // 冷白星星
  starWarm: '#FFE6B8', // 少量暖白星星
  count: 2200,
  /**
   * 三层星星：share = 占多少，size = 大小范围（像素），brightness = 亮度，twinkle = 闪烁快慢的随机范围
   * （越小越慢）。远处的又小又暗、最多；近处的少、大、亮。
   */
  layers: {
    far: { share: 0.7, size: [1.8, 2.8], brightness: 0.75, twinkle: 1 },
    mid: { share: 0.25, size: [3, 4.6], brightness: 1, twinkle: 0.8 },
    near: { share: 0.05, size: [5, 8], brightness: 1.15, twinkle: 0.4 },
  } as Record<'far' | 'mid' | 'near', { share: number; size: [number, number]; brightness: number; twinkle: number }>,
  /** 流星：进飞船 firstSeconds 秒后第一颗，之后每 minSeconds~maxSeconds 秒一颗，每颗 seconds 秒划完 */
  meteor: {
    enabled: true,
    firstSeconds: 8,
    minSeconds: 20,
    maxSeconds: 40,
    seconds: 0.8,
    travel: 34, // 头部走多远（星空球半径 200）
    length: 26, // 尾巴最长多长
    width: 0.8,
  },
};

/**
 * 灯光（STYLE「灯光」）：整体是冷白环境光，每个生活区域一盏暖白光源。
 * intensity 是亮度，distance 是照多远（米）。位置写成“贴着哪面墙”的坐标，和 objects.ts 一样：
 *   x 沿墙左右，y 离地高度，out 离墙多远。
 */
export const LIGHTS = {
  ambientSky: '#EEF2FA', // 环境光（上方）
  ambientGround: '#AEB5C4', // 环境光（下方）
  ambient: 1.15,
  environment: 0.45, // 柔和的整体反光（让银色金属看得出是金属）
  ceilingLamp: { intensity: 5, distance: 7 }, // 穹顶正中的吸顶灯
  barPendant: { wall: 'right' as const, x: 0, y: 1.95, out: 0.55, intensity: 1.4, distance: 2.6 },
  // 吧台上方两处往下打一圈暖光到台面（吊灯 12/5 删掉了，光保留）
  barSpot: { intensity: 5, angle: 34, distance: 2.6 },
  // 照片墙：从穹顶往墙上打的射灯，xs = 每盏灯沿墙的位置（两盏把三排照片都照到）
  photoSpot: { wall: 'back' as const, x: -1.1, xs: [-1.0, 1.0], y: 1.6, out: 0, intensity: 6, angle: 40 },
  // 书桌：桌面上一小片暖光，像台灯照着（电脑左边）
  deskLamp: { wall: 'front' as const, x: -0.75, y: 1.2, out: 0.45, intensity: 1.6, distance: 1.9 },
  stringLights: 0.9, // 舷窗串灯本身的亮度
};

/** 相机 */
export const CAMERA = {
  eyeHeight: 1.6, // 离地高度（人眼）
  /**
   * 每个视角站在哪：从房间正中往这面墙走近多少米（0 = 站在正中）。
   * 走得越近，物件显得越大、视野越小，弧形墙也更像弧形（视野太大时画面边缘会被拉平）。
   * 左右墙离正中 3.5 米、前后墙 3 米；物件离墙最远约 0.7 米，别走到物件跟前。
   */
  /**
   * 物件至少要有多大一部分落在画面里（1 = 必须完整，0.9 = 从物件中心往外 90% 的范围）。
   * 小于 1 时，两边的物件可以被画面边缘切掉一点点，换来视野更小、东西更大。
   */
  objectFit: 0.3,
  /**
   * 每个视角相机站在哪：从房间正中朝这面墙走多少米（正数 = 走近，负数 = 往后退，0 = 站在正中）。
   * 往后退反而让东西显得更大：墙两头的物件（比如左墙的电视墙和信箱）站在正中看要转很大角度，
   * 视野只能开得很宽，画面边缘被拉平、房间看起来不圆；退后几步，视野就能收窄（像长焦镜头），
   * 中间的物件在屏幕上更大，弧形墙也更像弧形。左右墙离正中 3.5 米、前后墙 3 米，别退到身后的墙上。
   */
  step: { front: -0.8, right: -0.8, back: -1.0, left: -1.5 } as Record<'front' | 'right' | 'back' | 'left', number>,
  /**
   * 低头角度（度，负数 = 低头）。
   * 'auto' = 按屏幕大小自动挑一个让画面最不变形的角度；也可以写死一个数字，比如 -6。
   */
  pitch: 'auto' as number | 'auto',
  /**
   * 竖直视野角度的上限。屏幕越窄（手机竖屏），想塞下整面墙需要的视野就越大，
   * 太大会让画面边缘被拉得很变形，所以封个顶。超过上限时，手机竖屏会只看到墙的中间部分。
   */
  maxFov: 100,
  /** 在“刚好塞下整面墙和墙上物件”的基础上再留一点边（1 = 不留，1.04 = 多看 4%） */
  fitMargin: 1.02,
  /**
   * 每个视角至少要看到的那段弧形墙：从墙正中往左右各多少米（沿墙量），高度从护墙板顶到起拱处。
   * 舱室是椭圆形的，没有“墙角”。这个值越小，镜头越能贴近物件；墙上的物件不管多宽都会完整显示。
   */
  wallSpan: 0.9,
};

/**
 * 画面四周被界面挡住的地方（像素）：左右是箭头按钮，下面是视角名称。
 * 算视野时会避开这些地方，保证物件不被按钮盖住。
 */
export const SAFE_AREA = {
  side: 76,
  top: 12,
  bottom: 88,
};

/** 转身动画 */
export const TURN = {
  duration: 1.2, // 秒
  ease: 'power2.inOut', // GSAP 缓动名称
};

/** 聚焦态：点物件后镜头推近 */
export const FOCUS = {
  duration: 1.0, // 推近 / 退回各用多少秒
  ease: 'power2.inOut',
  fov: 40, // 推近后的视野（度），越小越像“望远”
  fill: 0.55, // 物件推近后大约占屏幕多大（0.55 = 一半多一点）
  minDistance: 0.6, // 镜头离物件最近多少米
  lookDown: 0.25, // 镜头比物件中心高一点、往下看，桌面上的东西更好认（数值越大越俯视）
  /** 驾驶舱窗：镜头穿过窗户，停在窗外这么远（米），整个屏幕只剩星空 */
  throughWindow: 0.4,
  windowFov: 60, // 窗外星空的视野（度）
};

/** 视差：鼠标带来的最大偏转角度 */
export const PARALLAX_DEG = 3;

/**
 * 四个视角，按“向右转”的顺序排列（按 → 走到下一个，按 ← 回到上一个，首尾循环）。
 * yaw：朝向角度。0 = 面向前墙，-90 = 面向右墙，180 = 面向后墙，90 = 面向左墙。
 * label：屏幕底部显示的名字。
 */
export interface ViewConfig {
  id: 'front' | 'right' | 'back' | 'left';
  yaw: number;
  label: string;
}
// id 同时也是“墙”的名字：objects.ts 里每个物件写 wall: 'front' 之类，就是放在这个视角对着的墙上

export const VIEWS: ViewConfig[] = [
  { id: 'front', yaw: 0, label: '前 · 书桌' },
  { id: 'right', yaw: -90, label: '右 · 吧台' },
  { id: 'back', yaw: 180, label: '后 · 黑猫角' },
  { id: 'left', yaw: 90, label: '左 · 音乐买手店' },
];

/** 进入飞船时先看哪个视角（VIEWS 里的序号，0 = 第一个） */
export const START_VIEW = 0;

/**
 * 手机专用镜头（12/6）。屏幕宽度小于 768，或者是触屏设备（手指操作）时，用这里的值代替上面电脑版的自动算法；
 * 电脑版完全不受影响。竖屏（高 > 宽）用 portrait，横屏用 landscape。
 *   pos  = 镜头站在哪 [x, y, z]（米）。x 左右（右为正）、y 离地高度、z 前后（前墙方向为负）
 *   look = 镜头看向的那个点 [x, y, z]
 *   fov  = 竖直视野角度（度），越小东西越大
 *   pan  = 能左右拖多少度看两边（0 = 不能拖）。拖到头就停，拖不出房间
 * 竖屏：每面墙中间最重要的几样占满屏幕宽度，两边的（正面画架、左墙电视墙 / 信箱、右墙毛毡板、后墙保险柜）拖过去看；
 *   照片墙、吧台、电话特意往上抬一点，躲开左右两个箭头按钮。横屏：接近电脑版的构图，稍微推近一点。
 * 调试：?debug=1 右下角面板「手机视角」组有滑块，拖好点「复制数值」，把复制的内容整段替换掉下面的 portrait / landscape。
 * 网址加 ?mobile=1 在电脑上强制用手机镜头（?mobile=0 强制电脑版），截图、调试用。
 */
export interface MobileShot {
  pos: [number, number, number];
  look: [number, number, number];
  fov: number;
  pan: number;
}

export const MOBILE_CAMERA = {
  /** 双指最多放大几倍（不能缩到比默认还远，松手不弹回；转到别的视角时恢复） */
  maxZoom: 1.6,
  /** 屏幕上小于这么多像素（宽或高）的可点物件，点击范围往外扩一圈 */
  smallTarget: 20,
  /** 往外扩多少像素（每边） */
  hitPadding: 16,
  portrait: {
    front: { pos: [0.1, 1.45, 1.6], look: [0.1, 1.15, -2.5], fov: 60, pan: 15 },
    right: { pos: [-1.6, 1.45, 0], look: [3, 0.85, 0.3], fov: 64, pan: 16 },
    back: { pos: [0, 1.45, -1.8], look: [0, 0.95, 2.6], fov: 70, pan: 12 },
    left: { pos: [1.5, 1.45, 0], look: [-3, 1.1, 0], fov: 60, pan: 17 },
  } as Record<ViewConfig['id'], MobileShot>,
  landscape: {
    front: { pos: [0.15, 1.55, 0.8], look: [0.2, 1.12, -2.3], fov: 45, pan: 6 },
    right: { pos: [-0.8, 1.5, 0], look: [2.4, 1.1, 0.2], fov: 44, pan: 6 },
    back: { pos: [0, 1.5, -1], look: [0, 1.08, 2.3], fov: 45, pan: 6 },
    left: { pos: [1.5, 1.5, 0], look: [-2.6, 0.98, 0], fov: 45, pan: 6 },
  } as Record<ViewConfig['id'], MobileShot>,
};
