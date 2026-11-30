/**
 * 开场页 + 加载页：所有尺寸、位置、时间都在这里，想微调改这个文件就行。
 *
 * 坐标约定：
 *   「原图坐标」= 在原始图片里的位置，0~1（左上角是 0,0；右下角是 1,1）
 *   时间单位都是「秒」
 */

// ============================================================ 素材文件
export const ART = {
  introBg: 'assets/textures/intro-bg.webp',
  loadingBg: 'assets/textures/intro-loading-bg.webp',
  lights: 'assets/textures/intro-loading-lights.webp',
  cat: 'assets/textures/intro-loading-cat.webp',
  /** 开场背景原图的像素尺寸（换图后改这里） */
  introBgSize: { width: 1672, height: 941 },
  loadingBgSize: { width: 1672, height: 941 },
} as const;

// ============================================================ 颜色
export const COLORS = {
  cream: '#F3E7CC',
  warmYellow: '#FFD45E',
  night: '#0B1A3F',
} as const;

// ============================================================ 开场页
export const INTRO = {
  /** 背景的对齐点：72% 横向、100% 纵向（贴底），窄屏时飞船和猫尽量留在画面里 */
  bgPosition: { x: 0.72, y: 1 },
  /** 竖屏（手机）时的对齐点：72% 会把圆窗挤到屏幕边缘外，所以再往右一点 */
  bgPositionPortrait: { x: 0.8, y: 1 },
  /** 视差：背景先放大这么多倍防止露边，再最多平移这么多像素 */
  parallaxScale: 1.05,
  parallaxMaxPx: 12,
  /** 视差跟随鼠标的速度（越大越快） */
  parallaxEase: 4,

  /** 标题位置：距左边、距顶部，占屏幕的比例 */
  titleLeft: 0.08,
  titleTop: 0.2,
  /** 标题字号：最小、随屏宽变化、最大 */
  titleFontSize: 'clamp(40px, 7.2vw, 112px)',
  hintFontSize: 'clamp(14px, 1.6vw, 20px)',
  /** 标题进场：淡入 + 上浮 */
  titleRiseTime: 1.0,
  titleRisePx: 10,
  /** 提示语呼吸：透明度在这两个数之间来回，一个来回这么多秒 */
  hintOpacity: [0.45, 1] as const,
  hintBreathTime: 2.4,
  /** 蜡笔毛边：数值越大越毛，太大会看不清 */
  crayonRoughness: 2.2,

  /** 闪烁小星星 */
  twinkleCount: 26,
  twinkleSizePx: [1.5, 3.2] as const,
  twinkleDuration: [3.5, 7] as const, // 每颗星一明一暗的时间（秒），随机
  twinkleMaxOpacity: 0.75,
  /** 星星只撒在这片天空里（原图坐标） */
  twinkleArea: { x0: 0.02, y0: 0.03, x1: 0.98, y1: 0.74 },
  /** 这些区域不放星星（飞船+猫、标题），原图坐标 */
  twinkleAvoid: [
    { x0: 0.5, y0: 0.36, x1: 1, y1: 1 }, // 飞船和猫
    { x0: 0.06, y0: 0.16, x1: 0.62, y1: 0.42 }, // 标题和提示语
  ],
} as const;

// ============================================================ 推进圆窗转场
export const WINDOW_ZOOM = {
  /** 圆窗中心在开场原图里的位置 */
  center: { x: 0.79, y: 0.755 },
  /** 放大倍数、用时 */
  scale: 8,
  duration: 1.1,
  /** 标题淡出用时 */
  copyFadeOut: 0.3,
  /** 暖光从第几秒开始扩散（相对放大开始） */
  glowDelay: 0.25,
  /** 全屏暖光后，加载页淡入用时 */
  loadingFadeIn: 0.6,
  /** 减少动态效果时：开场直接淡出、加载页淡入的用时 */
  reducedFade: 0.5,
} as const;

// ============================================================ 加载页
export const LOADING = {
  /** 加载页背景对齐点：靠右，竖屏时右上角的小飞船也不会被裁掉 */
  bgPosition: { x: 1, y: 0.3 },

  /** 电线在屏幕上的高度（占屏幕高度的比例） */
  wireTop: 0.7,
  /** 灯串宽度（占屏幕宽度）：横屏 / 竖屏 */
  lightsWidth: 0.84,
  lightsWidthPortrait: 0.9,

  /** 猫的高度 */
  catHeight: 'clamp(72px, 16vh, 190px)',
  /** 猫图里哪一点代表「猫的位置」：0.5 = 正中间 */
  catAnchorX: 0.5,
  /** 猫脚往下压多少（猫高度的比例），让爪子正好踩在线上 */
  catFootSink: 0.015,
  /** 猫离屏幕边缘至少留这么多像素（窄屏时不让猫跑出画面） */
  catEdgeMarginPx: 4,

  /** 走路颠簸 */
  bobPx: 3,
  bobPeriod: 0.45,
  swayDeg: 2,
  /** 进度超过这么久没变，就算「在原地等」 */
  idleAfter: 0.6,
  /** 等待时颠簸的速度和幅度（相对正常走路） */
  idleSpeed: 0.35,
  idleAmplitude: 0.4,

  /** 显示进度追真实进度的速度（越大越快，不会跳变） */
  progressEase: 3.2,
  /** 加载页至少显示这么久（秒），有缓存时也能看到猫走完 */
  minDuration: 1.8,
  /** 一直没有任何进展超过这么久，就不等了，直接进飞船（防止卡死） */
  stallTimeout: 20,

  /** 灯泡点亮的 pop 动画 */
  popScale: 1.15,
  popDuration: 0.3,
  /** 点亮的 pop 层左右各多露出多少（灯泡半宽的倍数） */
  popWidthFactor: 1.9,

  /** 没点亮的灯：滤镜（灰、暗、偏蓝） */
  unlitFilter: 'grayscale(1) brightness(0.55) sepia(0.35) hue-rotate(180deg) saturate(1.6)',
  unlitOpacity: 0.85,

  /** 到 100% 后：停顿、闪两下、淡出 */
  endPause: 0.4,
  blinkCount: 2,
  blinkTime: 0.32, // 每次闪烁（暗→亮）的时间
  fadeOut: 0.7,

  /** 进度文字 */
  textGapPx: 'clamp(28px, 5vh, 56px)', // 文字在灯串下方多远
  textFontSize: 'clamp(12px, 1.25vw, 16px)',
} as const;
