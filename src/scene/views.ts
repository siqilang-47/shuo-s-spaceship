/**
 * 飞船舱的集中配置：房间尺寸、相机、四个视角、转身速度。
 * 想调什么，只改这个文件就行（单位：米、度、秒）。
 */

/** 房间大小。相机站在房间正中间。 */
export const ROOM = {
  width: 6, // 左右方向（X）
  depth: 6, // 前后方向（Z）
  height: 3,
};

/** 前墙上的驾驶舱大窗（以前墙中心线为准左右对称） */
export const COCKPIT_WINDOW = {
  width: 3.4,
  height: 1.2,
  bottom: 1.3, // 窗台离地高度（比桌上的电脑高，桌上的东西不会挡住窗户）
  frame: 0.08, // 窗框粗细
};

/** 墙面、地板、天花板的灰度（深浅不同，方便分辨是哪一面） */
export const ROOM_COLORS = {
  floor: '#4b4b55',
  ceiling: '#c4c4cc',
  front: '#9a9aa4',
  right: '#8a8a94',
  back: '#7a7a84',
  left: '#a8a8b2',
  frame: '#5c5c68',
  edges: '#e4e1f0',
};

/** 窗外星空（和开场页同一套颜色） */
export const STARFIELD = {
  sky: '#0B1A3F', // 夜空底色
  skyDeep: '#050b22', // 远处更深的颜色
  star: '#F3E7CC', // 奶油色星星
  starWarm: '#FFD45E', // 少量暖黄星星
  count: 1400,
};

/** 相机 */
export const CAMERA = {
  eyeHeight: 1.6, // 离地高度（人眼）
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
