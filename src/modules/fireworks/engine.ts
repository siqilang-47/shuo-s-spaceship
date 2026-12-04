import * as THREE from 'three';
import type { BurstType, FireworksConfig } from './config';
import { loadShape, pickPoints, type ShapePoints } from './shapes';

/**
 * 烟花粒子：一张铺满屏幕的透明画布（自己的 WebGL，叠在飞船画面上），坐标就是屏幕像素（y 朝下）。
 *
 * 所有发光的点都是「粒子」，放在一大块预先分配好的数组里（不会边放边申请内存，所以不卡）：
 *   ROCKET 升空的火箭头：从屏幕下方飞到瞄准点，到了就炸开
 *   BALL   球形一类烟花的星点：往外飞、越飞越慢、往下掉、熄灭
 *   SHAPE  图案烟花的星点：从爆点飞到图片白线的位置拼成形状 → 停一会儿 → 慢慢下沉消失
 *   SPARK  小火花：火箭尾巴、掉下的碎屑、仙女棒
 *   FORM   粒子造型（圣诞树）：旋转着聚拢成一棵立体的树、一直转；手指 / 鼠标靠近会把粒子拨开，离开再弹回去
 *
 * 炸开的种类（BurstType）：
 *   peony 牡丹（普通球形）  double 双层球（内外两种颜色）  ring 圆环（斜着的光圈）
 *   willow 垂柳（金色长尾巴往下垂）  glitter 满天星（一大片一闪一闪的小星星，久久挂在天上）
 *   crossette 分裂（十几颗星飞出去再各自炸成小十字）  heart 爱心  shape 图片 / 文字图案
 * 全场粒子有上限（particles.max，手机 × mobileFactor）：满了就少放一点，不会越积越多。
 */

const ROCKET = 0;
const BALL = 1;
const SHAPE = 2;
const SPARK = 3;
const FORM = 4;

// 粒子的小特效
const FX_NONE = 0;
const FX_STROBE = 1; // 一闪一闪（满天星、树上的彩灯）
const FX_TRAIL = 2; // 一路掉金色碎屑（垂柳）
const FX_SPLIT = 3; // 到时间分裂成小十字（分裂烟花）
const FX_FACE = 4; // 造型里一直朝着屏幕、不跟着转（树顶的星星）

export interface LaunchOptions {
  /** 'shape' 一定是图案、'ball' 一定不是图案；不写就按 shapeChance 随机 */
  kind?: 'shape' | 'ball';
  /** 指定炸开的种类（不是 shape 时用）；不写就按 burstTypes 的权重随机 */
  type?: BurstType;
  /** 指定哪个图案（fireworks.json 里的 name） */
  shapeName?: string;
  /** 指定颜色（1–2 个） */
  colors?: string[];
  /** 火箭飞多久（秒）；想让它准时在某一刻炸开时用 */
  flight?: number;
  /** 大小倍数，默认 1 */
  size?: number;
  /** 不放升空哨声 */
  quiet?: boolean;
}

export interface BurstInfo {
  x: number;
  y: number;
  power: number;
  type: BurstType;
}

interface Payload {
  power: number;
  type: BurstType;
  shape: ShapePoints | null;
  colors: THREE.Color[];
  size: number;
}

const SPARKLER_COLORS = ['#ffd27a', '#ffe6b8', '#ffb347', '#fff3d6'].map((c) => new THREE.Color(c));
const ROCKET_COLOR = new THREE.Color('#ffe6b8');
const WILLOW_GOLD = new THREE.Color('#ffc65c');
const GLITTER_COLORS = ['#ffffff', '#e8f0ff', '#fff3d6', '#ffe6b8'].map((c) => new THREE.Color(c));
/** 互动时冒的亮闪闪小星（白、淡金、淡粉、淡蓝） */
const GLINT_COLORS = ['#ffffff', '#fff3d6', '#ffe6b8', '#ffd6e8', '#dff0ff'].map((c) => new THREE.Color(c));

/** 爱心的轮廓点（只算一次） */
const HEART: ShapePoints = (() => {
  const n = 600;
  const pts = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    pts[i * 2] = (16 * Math.sin(t) ** 3) / 34;
    pts[i * 2 + 1] = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 34 - 0.03;
  }
  return {
    def: { name: '爱心', image: '', text: '', colors: ['#ff6b9a', '#ffb3c8'], weight: 0, scale: 0.8 },
    pts,
    count: n,
    halfW: 0.48,
    halfH: 0.45,
  };
})();

const VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform vec2 uRes;
  uniform float uPR;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec2 ndc = vec2(position.x / uRes.x * 2.0 - 1.0, 1.0 - position.y / uRes.y * 2.0);
    gl_Position = vec4(ndc, 0.0, 1.0);
    // 点的画布比亮核大 3 倍，留地方给外面那圈光晕
    gl_PointSize = aSize * uPR * 3.0;
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float core = smoothstep(0.36, 0.0, d);
    float halo = exp(-d * d * 7.0) * 0.55;
    float a = (core + halo) * vAlpha;
    vec3 col = mix(vColor, vec3(1.0), core * 0.55);
    gl_FragColor = vec4(col * a, a);
  }
`;

/** 粒子造型（圣诞树）的状态 */
interface Formation {
  cx: number;
  cy: number;
  /** 树高（像素） */
  s: number;
  angle: number;
  /** 每秒转多少（弧度） */
  spin: number;
  /** 聚拢用多久（秒） */
  gather: number;
  age: number;
}

export class FireworksEngine {
  readonly canvas: HTMLCanvasElement;
  /** 每颗烟花炸开时调用（放爆炸声） */
  onBurst: (b: BurstInfo) => void = () => {};
  /** 每发升空时调用（放哨声），seconds = 飞多久 */
  onLaunch: (seconds: number) => void = () => {};

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly geo = new THREE.BufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private readonly cap: number;
  private readonly mobile: boolean;

  // 每个粒子的数据（同一个下标 = 同一个粒子）
  private n = 0;
  private readonly x: Float32Array;
  private readonly y: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly ax: Float32Array; // 出发点；FORM：这一帧算出的深度
  private readonly ay: Float32Array;
  private readonly tx: Float32Array; // 目标点；FORM：造型里的 x / y / z
  private readonly ty: Float32Array;
  private readonly tz: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly t1: Float32Array; // 形状：飞到位用多久；火箭：飞多久；分裂：什么时候分裂
  private readonly t2: Float32Array; // 形状：停到什么时候开始下沉
  private readonly size: Float32Array;
  private readonly r: Float32Array;
  private readonly g: Float32Array;
  private readonly b: Float32Array;
  private readonly drag: Float32Array;
  private readonly grav: Float32Array;
  private readonly seed: Float32Array;
  private readonly pid: Int32Array; // 火箭带的「弹药」编号
  private readonly mode: Uint8Array;
  private readonly fx: Uint8Array;
  private readonly floats: Float32Array[];

  // 交给显卡的数据
  private readonly aPos: Float32Array;
  private readonly aColor: Float32Array;
  private readonly aSize: Float32Array;
  private readonly aAlpha: Float32Array;

  private readonly payloads = new Map<number, Payload>();
  private nextPid = 1;
  private readonly shapes: ShapePoints[] = [];
  private readonly colorCache = new Map<string, THREE.Color>();

  private w = 1;
  private h = 1;
  private raf = 0;
  private last = 0;
  private fpsValue = 60;
  private sparkler: { x: number; y: number } | null = null;
  private sparklerLast: { x: number; y: number } | null = null;
  /** 正在划过天空的流星（手势左右一滑） */
  private meteors: { x: number; y: number; vx: number; vy: number; age: number; life: number }[] = [];
  /** 会拨开造型粒子的点（鼠标 / 手指 / 食指指尖） */
  private pusher: { x: number; y: number } | null = null;
  private formation: Formation | null = null;
  private disposed = false;

  constructor(
    host: HTMLElement,
    private readonly cfg: FireworksConfig,
    mobile: boolean,
  ) {
    this.mobile = mobile;
    this.cap = Math.round(cfg.particles.max * (mobile ? cfg.particles.mobileFactor : 1));
    const N = this.cap;
    const f = () => new Float32Array(N);
    this.x = f();
    this.y = f();
    this.vx = f();
    this.vy = f();
    this.ax = f();
    this.ay = f();
    this.tx = f();
    this.ty = f();
    this.tz = f();
    this.age = f();
    this.life = f();
    this.t1 = f();
    this.t2 = f();
    this.size = f();
    this.r = f();
    this.g = f();
    this.b = f();
    this.drag = f();
    this.grav = f();
    this.seed = f();
    this.pid = new Int32Array(N);
    this.mode = new Uint8Array(N);
    this.fx = new Uint8Array(N);
    this.floats = [
      this.x, this.y, this.vx, this.vy, this.ax, this.ay, this.tx, this.ty, this.tz, this.age, this.life,
      this.t1, this.t2, this.size, this.r, this.g, this.b, this.drag, this.grav, this.seed,
    ];
    this.aPos = new Float32Array(N * 3);
    this.aColor = new Float32Array(N * 3);
    this.aSize = f();
    this.aAlpha = f();

    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'fw-canvas';
    host.appendChild(this.canvas);

    const attr = (arr: Float32Array, size: number) => {
      const a = new THREE.BufferAttribute(arr, size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.geo.setAttribute('position', attr(this.aPos, 3));
    this.geo.setAttribute('aColor', attr(this.aColor, 3));
    this.geo.setAttribute('aSize', attr(this.aSize, 1));
    this.geo.setAttribute('aAlpha', attr(this.aAlpha, 1));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uRes: { value: new THREE.Vector2(1, 1) }, uPR: { value: this.renderer.getPixelRatio() } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
    });
    const points = new THREE.Points(this.geo, this.mat);
    points.frustumCulled = false;
    this.scene.add(points);

    for (const d of cfg.shapes) {
      void loadShape(d).then((s) => {
        if (s && !this.disposed) this.shapes.push(s);
      });
    }

    this.resize();
    window.addEventListener('resize', this.resize);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  get width(): number {
    return this.w;
  }
  get height(): number {
    return this.h;
  }

  stats(): { fps: number; alive: number; cap: number } {
    return { fps: this.fpsValue, alive: this.n, cap: this.cap };
  }

  shapeNames(): string[] {
    return this.cfg.shapes.map((s) => s.name);
  }

  /** 仙女棒的位置（屏幕像素）；null = 收起 */
  setSparkler(p: { x: number; y: number } | null): void {
    if (!p) this.sparklerLast = null;
    this.sparkler = p;
  }

  /** 点一下 / 发射时，手指或鼠标那里炸开一小圈亮闪闪的星点（互动反馈） */
  sparkleAt(x: number, y: number, count = 14): void {
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + Math.random() * 0.4;
      const s = 50 + Math.random() * 90;
      this.glint(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.7 + Math.random() * 0.6);
    }
  }

  /**
   * 一颗粒子流星：从 (x, y) 往 dir 方向（1 = 往右，-1 = 往左）斜着划过整个屏幕，
   * 亮亮的头 + 长长的金白色尾巴 + 一路撒下一闪一闪的小星。speed = 每秒多少屏幕宽（手滑得越快越快）
   */
  meteor(x: number, y: number, dir: 1 | -1, speed = 1): void {
    if (this.meteors.length >= 4) return;
    const v = this.w * Math.min(2.2, Math.max(0.7, speed)) * 1.1;
    const vy = v * (0.12 + Math.random() * 0.12); // 微微往下斜
    const dist = dir > 0 ? this.w + 80 - x : x + 80;
    this.meteors.push({ x, y, vx: v * dir, vy, age: 0, life: Math.max(0.5, dist / v) });
  }

  private updateMeteors(dt: number): void {
    for (let k = this.meteors.length - 1; k >= 0; k--) {
      const m = this.meteors[k];
      m.age += dt;
      const px = m.x;
      const py = m.y;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.age > m.life) {
        this.meteors.splice(k, 1);
        continue;
      }
      const sp = Math.hypot(m.vx, m.vy);
      const ux = m.vx / sp;
      const uy = m.vy / sp;
      // 沿这一帧走过的路补点，尾巴才连得上
      const steps = Math.min(40, Math.ceil(Math.hypot(m.x - px, m.y - py) / 3));
      for (let j = 0; j < steps; j++) {
        const t = j / steps;
        const x = px + (m.x - px) * t;
        const y = py + (m.y - py) * t;
        // 尾巴：留在原地慢慢变暗，往后一点点飘（金色和白色）
        const c = Math.random() < 0.5 ? GLITTER_COLORS[(Math.random() * GLITTER_COLORS.length) | 0] : SPARKLER_COLORS[(Math.random() * SPARKLER_COLORS.length) | 0];
        this.spark(x + (Math.random() - 0.5) * 4, y + (Math.random() - 0.5) * 4, -ux * 30 + (Math.random() - 0.5) * 20, -uy * 30 + (Math.random() - 0.5) * 20, 0.5 + Math.random() * 0.7, 2 + Math.random() * 1.8, c, 2.2, 25);
      }
      // 往两边蹦的小火星 + 一闪一闪的小星
      if (Math.random() < 0.8) {
        const a = Math.random() * Math.PI * 2;
        this.spark(m.x, m.y, Math.cos(a) * 90 - ux * 60, Math.sin(a) * 90 - uy * 60, 0.3 + Math.random() * 0.3, 2, SPARKLER_COLORS[3], 3, 120);
      }
      if (Math.random() < 0.5) this.glint(m.x + (Math.random() - 0.5) * 30, m.y + (Math.random() - 0.5) * 30, -ux * 20, 10 - Math.random() * 20, 0.8 + Math.random() * 0.8);
      // 亮亮的流星头
      this.spark(m.x, m.y, 0, 0, 0.05, 9, GLITTER_COLORS[0], 0, 0);
      this.spark(m.x - ux * 6, m.y - uy * 6, 0, 0, 0.05, 6, SPARKLER_COLORS[1], 0, 0);
    }
  }

  /** 一颗会一闪一闪的小亮星（慢慢飘、几乎不往下掉） */
  private glint(x: number, y: number, vx: number, vy: number, life: number): void {
    const i = this.spark(x, y, vx, vy, life, 3.2 + Math.random() * 3, GLINT_COLORS[(Math.random() * GLINT_COLORS.length) | 0], 3, 18);
    if (i >= 0) this.fx[i] = FX_STROBE;
  }

  /** 会拨开圣诞树粒子的点（鼠标 / 手指 / 指尖）；null = 没有 */
  setPusher(p: { x: number; y: number } | null): void {
    this.pusher = p;
  }

  /**
   * 发射一发：从屏幕下方升空，飞到 (x, y) 炸开。
   * power 0.6（轻轻一点）~ 1.4（蓄满力）：越大炸得越大、粒子越多
   */
  launch(x: number, y: number, power: number, opt: LaunchOptions = {}): void {
    power = Math.min(1.4, Math.max(0.5, power));
    const payload = this.makePayload(power, opt);
    const i = this.spawn();
    if (i < 0) return;
    const sx = x + (Math.random() - 0.5) * this.w * 0.12;
    const sy = this.h + 12;
    this.mode[i] = ROCKET;
    this.ax[i] = sx;
    this.ay[i] = sy;
    this.x[i] = sx;
    this.y[i] = sy;
    this.tx[i] = x;
    this.ty[i] = y;
    this.vx[i] = 0;
    this.vy[i] = 0;
    this.t1[i] = opt.flight ?? 0.85 + 0.45 * ((sy - y) / this.h);
    this.life[i] = this.t1[i] + 1;
    this.size[i] = 4.5;
    this.setColor(i, ROCKET_COLOR);
    this.seed[i] = Math.random() * 100;
    const id = this.nextPid++;
    this.payloads.set(id, payload);
    this.pid[i] = id;
    if (!opt.quiet) this.onLaunch(this.t1[i]);
  }

  /** 不升空、直接在 (x, y) 炸开 */
  burstAt(x: number, y: number, power: number, opt: LaunchOptions = {}): void {
    this.explode(x, y, this.makePayload(Math.min(1.4, Math.max(0.5, power)), opt));
  }

  /** 现在有没有圣诞树 */
  hasFormation(): boolean {
    return !!this.formation;
  }

  /**
   * 粒子旋转着聚拢成一棵立体的圣诞树（一直慢慢转）。已经有树就什么都不做。
   * gather：聚拢用几秒
   */
  formTree(gather = 3.2): void {
    if (this.formation) return;
    const t = this.cfg.tree;
    const want = Math.round(t.count * (this.mobile ? this.cfg.particles.mobileFactor : 1));
    const count = Math.min(want, Math.floor(this.free() * 0.95));
    if (count < 100) return;
    const f: Formation = { ...this.treeBox(), angle: 0, spin: t.spin, gather, age: 0 };
    this.formation = f;
    const pts = treePoints(count, t.colors, (hex) => this.color(hex));
    for (const p of pts) {
      const i = this.spawn();
      if (i < 0) break;
      this.mode[i] = FORM;
      this.fx[i] = p.fx;
      // 从屏幕四周、下方随机的地方出发，绕着中心旋进去
      const a = Math.random() * Math.PI * 2;
      const rr = Math.max(this.w, this.h) * (0.45 + Math.random() * 0.4);
      this.x[i] = f.cx + Math.cos(a) * rr;
      this.y[i] = f.cy + Math.sin(a) * rr * 0.8;
      this.vx[i] = -Math.sin(a) * 300;
      this.vy[i] = Math.cos(a) * 300;
      this.tx[i] = p.x;
      this.ty[i] = p.y;
      this.tz[i] = p.z;
      this.life[i] = 1e9;
      this.size[i] = p.size;
      this.seed[i] = Math.random() * 100;
      this.t1[i] = Math.random() * 0.6; // 晚一点才被吸进去，一圈一圈陆续到位
      this.setColor(i, p.color);
    }
  }

  /** 圣诞树炸开散掉（变成一闪一闪往外飞的星星） */
  releaseTree(): void {
    const f = this.formation;
    if (!f) return;
    this.formation = null;
    for (let i = 0; i < this.n; i++) {
      if (this.mode[i] !== FORM) continue;
      const dx = this.x[i] - f.cx;
      const dy = this.y[i] - f.cy;
      const d = Math.hypot(dx, dy) || 1;
      const sp = 120 + Math.random() * 380;
      this.mode[i] = BALL;
      this.fx[i] = FX_STROBE;
      this.vx[i] = (dx / d) * sp + (Math.random() - 0.5) * 80;
      this.vy[i] = (dy / d) * sp + (Math.random() - 0.5) * 80 - 60;
      this.drag[i] = 1.8;
      this.grav[i] = 60;
      this.age[i] = 0;
      this.life[i] = 1.6 + Math.random() * 1.4;
    }
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    this.geo.dispose();
    this.mat.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  // ---------------------------------------------------------------- 内部

  private readonly resize = () => {
    this.w = Math.max(1, window.innerWidth);
    this.h = Math.max(1, window.innerHeight);
    this.renderer.setSize(this.w, this.h, false);
    (this.mat.uniforms.uRes.value as THREE.Vector2).set(this.w, this.h);
    if (this.formation) Object.assign(this.formation, this.treeBox());
  };

  /** 圣诞树放在哪、多大：屏幕正中稍微偏下，留出上面的天空给烟花 */
  private treeBox(): { cx: number; cy: number; s: number } {
    return { cx: this.w / 2, cy: this.h * 0.56, s: Math.min(this.h * 0.62, this.w * 0.95) };
  }

  private color(hex: string): THREE.Color {
    let c = this.colorCache.get(hex);
    if (!c) {
      c = new THREE.Color();
      try {
        c.set(hex);
      } catch {
        c.set('#ffffff');
      }
      this.colorCache.set(hex, c);
    }
    return c;
  }

  private makePayload(power: number, opt: LaunchOptions): Payload {
    const size = (opt.size ?? 1) * this.cfg.burstSize;
    let shape: ShapePoints | null = null;
    if (opt.shapeName) shape = this.shapes.find((s) => s.def.name === opt.shapeName) ?? null;
    else if (opt.kind === 'shape' || (opt.kind !== 'ball' && !opt.type && Math.random() < this.cfg.shapeChance)) shape = this.pickShape();
    if (shape) {
      const colors = (opt.colors?.length ? opt.colors : shape.def.colors).map((c) => this.color(c));
      return { power, type: 'shape', shape, colors, size };
    }
    const type = opt.type && opt.type !== 'shape' ? opt.type : this.pickType();
    let colors: THREE.Color[];
    if (opt.colors?.length) colors = opt.colors.map((c) => this.color(c));
    else {
      // 调色板里挑 1–2 个颜色（双层球一定是两个不同的）
      const pal = this.cfg.palette;
      const a = pal[Math.floor(Math.random() * pal.length)];
      let b = Math.random() < 0.5 || type === 'double' ? pal[Math.floor(Math.random() * pal.length)] : a;
      if (type === 'double' && b === a && pal.length > 1) b = pal[(pal.indexOf(a) + 1 + Math.floor(Math.random() * (pal.length - 1))) % pal.length];
      colors = [this.color(a), this.color(b)];
    }
    return { power, type, shape: type === 'heart' ? HEART : null, colors, size };
  }

  private pickShape(): ShapePoints | null {
    const list = this.shapes.filter((s) => s.def.weight > 0);
    const total = list.reduce((s, x) => s + x.def.weight, 0);
    if (!total) return null;
    let r = Math.random() * total;
    for (const s of list) {
      r -= s.def.weight;
      if (r <= 0) return s;
    }
    return list[list.length - 1];
  }

  private pickType(): BurstType {
    const entries = Object.entries(this.cfg.burstTypes).filter(([, w]) => w > 0) as [BurstType, number][];
    const total = entries.reduce((s, [, w]) => s + w, 0);
    if (!total) return 'glitter';
    let r = Math.random() * total;
    for (const [t, w] of entries) {
      r -= w;
      if (r <= 0) return t;
    }
    return 'glitter';
  }

  /** 拿一个空位；满了返回 -1 */
  private spawn(): number {
    if (this.n >= this.cap) return -1;
    const i = this.n++;
    this.age[i] = 0;
    this.drag[i] = 0;
    this.grav[i] = 0;
    this.pid[i] = 0;
    this.fx[i] = FX_NONE;
    return i;
  }

  private free(): number {
    return this.cap - this.n;
  }

  private setColor(i: number, c: THREE.Color): void {
    this.r[i] = c.r;
    this.g[i] = c.g;
    this.b[i] = c.b;
  }

  private spark(x: number, y: number, vx: number, vy: number, life: number, size: number, c: THREE.Color, drag = 2.5, grav = 160): number {
    const i = this.spawn();
    if (i < 0) return -1;
    this.mode[i] = SPARK;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.life[i] = life;
    this.size[i] = size;
    this.drag[i] = drag;
    this.grav[i] = grav;
    this.setColor(i, c);
    this.seed[i] = Math.random() * 100;
    return i;
  }

  private explode(x: number, y: number, p: Payload): void {
    const unit = Math.min(this.w, this.h);
    const pn = (p.power - 0.5) / 0.9; // 0 ~ 1
    const R = unit * (0.18 + 0.14 * pn) * p.size; // 炸开的半径
    const ball = this.cfg.particles.ball * (0.7 + 0.6 * pn) * Math.sqrt(p.size);
    const budget = (n: number) => Math.min(Math.round(n), Math.floor(this.free() * 0.9));
    const [c0, c1] = [p.colors[0], p.colors[1] ?? p.colors[0]];
    switch (p.type) {
      case 'shape':
      case 'heart':
        if (!this.explodeShape(x, y, p, pn, unit)) this.ball(x, y, budget(ball), R, p.colors, 1);
        break;
      case 'double':
        this.ball(x, y, budget(ball * 0.7), R * 1.05, [c0], 1);
        this.ball(x, y, budget(ball * 0.45), R * 0.5, [c1], 0.9);
        break;
      case 'ring':
        this.ring(x, y, budget(ball * 0.6), R * 1.1, c0);
        this.ball(x, y, budget(30), R * 0.25, [c1], 0.8);
        break;
      case 'willow':
        // 垂柳：金色为主，稍微带一点指定的颜色
        this.ball(x, y, budget(ball * 0.6), R * 1.05, [WILLOW_GOLD, WILLOW_GOLD.clone().lerp(c0, 0.3)], 2.1, FX_TRAIL);
        break;
      case 'glitter':
        // 满天星：一大片小星星，飞得远、停在天上一闪一闪
        this.ball(x, y, budget(ball * 2.2), R * 1.4, [...GLITTER_COLORS, c0], 1.9, FX_STROBE);
        break;
      case 'crossette':
        this.ball(x, y, budget(10 + 6 * pn), R * 0.75, p.colors, 1, FX_SPLIT);
        break;
      default:
        this.ball(x, y, budget(ball), R, p.colors, 1);
    }
    this.onBurst({ x, y, power: p.power, type: p.type });
  }

  /** 图案（图片 / 文字 / 爱心）：粒子飞到图案的线上，停一会儿再下沉。粒子不够时返回 false */
  private explodeShape(x: number, y: number, p: Payload, pn: number, unit: number): boolean {
    const shape = p.shape;
    if (!shape) return false;
    const { shapeMin, shapeMax } = this.cfg.particles;
    const big = shape.def.scale * p.size;
    // 大的图案粒子也多一点，不然会显得稀；文字是实心笔画，点要更多才清楚
    const more = shape.def.text ? 2.2 : Math.min(1.6, Math.max(1, big));
    let count = Math.round((shapeMin + (shapeMax - shapeMin) * pn) * more);
    if (shape === HEART) count = Math.round(count * 0.5);
    count = Math.min(count, Math.floor(this.free() * 0.85));
    if (count < 40) return false;
    const { halfW, halfH } = shape;
    // 大小：屏幕短边 × (0.34~0.54，蓄力越久越大) × 图案自己的 scale；但不能超出屏幕
    const scale = Math.min(unit * (0.34 + 0.2 * pn) * big, (this.w * 0.92) / (2 * halfW), (this.h * 0.8) / (2 * halfH));
    // 炸在边上时，图案整体往里挪一点，别被屏幕边切掉
    const mx = halfW * scale + this.w * 0.03;
    const my = halfH * scale + this.h * 0.03;
    const cx = Math.min(this.w - mx, Math.max(mx, x));
    const cy = Math.min(this.h - my, Math.max(my, y));
    const pts = pickPoints(shape, count);
    const [c0, c1] = [p.colors[0], p.colors[1] ?? p.colors[0]];
    const tmp = new THREE.Color();
    const hold = this.cfg.shapeHoldSeconds;
    for (let k = 0; k < pts.length / 2; k++) {
      const i = this.spawn();
      if (i < 0) break;
      const px = pts[k * 2];
      const py = pts[k * 2 + 1];
      this.mode[i] = SHAPE;
      this.ax[i] = x;
      this.ay[i] = y;
      this.x[i] = x;
      this.y[i] = y;
      this.tx[i] = cx + px * scale;
      this.ty[i] = cy + py * scale;
      this.vx[i] = (Math.random() - 0.5) * 16;
      this.vy[i] = 0;
      this.t1[i] = 0.55 + Math.random() * 0.25;
      this.t2[i] = this.t1[i] + hold + Math.random() * 0.3;
      this.life[i] = this.t2[i] + 1.6 + Math.random() * 0.9;
      this.size[i] = 3 + Math.random() * 1.2;
      this.grav[i] = 26 + Math.random() * 22;
      this.seed[i] = Math.random() * 100;
      // 两个颜色：上面偏第一个、下面偏第二个，带一点随机
      tmp.copy(c0).lerp(c1, Math.min(1, Math.max(0, py + 0.5 + (Math.random() - 0.5) * 0.35)));
      this.setColor(i, tmp);
    }
    // 炸开那一下：几颗很快熄灭的小火花（不留在中间，免得挡住图案里的五官）
    for (let k = 0, m = Math.min(30, this.free()); k < m; k++) {
      const a = Math.random() * Math.PI * 2;
      const v = unit * (0.3 + Math.random() * 0.5);
      this.spark(x, y, Math.cos(a) * v, Math.sin(a) * v, 0.25 + Math.random() * 0.2, 2.2, p.colors[k % p.colors.length], 4, 0);
    }
    return true;
  }

  private ball(x: number, y: number, count: number, radius: number, colors: THREE.Color[], lifeK: number, fx = FX_NONE): void {
    const c = 2.2; // 阻力：v 每秒乘 e^-c，飞出去的距离 ≈ v0 / c
    for (let k = 0; k < count; k++) {
      const i = this.spawn();
      if (i < 0) break;
      // 球面投影到屏幕：看起来像一个立体的球
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const s = Math.sin(ph) * radius * c * (0.92 + Math.random() * 0.12);
      this.mode[i] = BALL;
      this.fx[i] = fx;
      this.x[i] = x;
      this.y[i] = y;
      this.vx[i] = Math.cos(th) * s;
      this.vy[i] = Math.sin(th) * s;
      this.drag[i] = c;
      this.grav[i] = 55;
      this.life[i] = (1.4 + Math.random() * 0.8) * lifeK;
      this.size[i] = 3.2 + Math.random() * 1.6;
      this.seed[i] = Math.random() * 100;
      this.setColor(i, colors[k % colors.length]);
      if (fx === FX_STROBE) {
        this.size[i] = 2.2 + Math.random() * 1.2;
        this.grav[i] = 16;
        this.drag[i] = 2.8;
      } else if (fx === FX_TRAIL) {
        this.size[i] = 2.6 + Math.random();
        this.drag[i] = 1.7;
        this.grav[i] = 75;
      } else if (fx === FX_SPLIT) {
        this.t1[i] = 0.45 + Math.random() * 0.2;
        this.life[i] = this.t1[i] + 0.02;
        this.size[i] = 4.5;
        this.drag[i] = 1.6;
        this.grav[i] = 40;
      }
    }
  }

  /** 斜着的光圈：一圈点在一个倾斜的平面上往外飞 */
  private ring(x: number, y: number, count: number, radius: number, color: THREE.Color): void {
    const c = 2.2;
    const tilt = 0.3 + Math.random() * 0.9;
    const rot = Math.random() * Math.PI;
    const ct = Math.cos(tilt);
    const cr = Math.cos(rot);
    const sr = Math.sin(rot);
    for (let k = 0; k < count; k++) {
      const i = this.spawn();
      if (i < 0) break;
      const th = (k / count) * Math.PI * 2;
      const dx = Math.cos(th);
      const dy = Math.sin(th) * ct;
      const s = radius * c * (0.97 + Math.random() * 0.06);
      this.mode[i] = BALL;
      this.x[i] = x;
      this.y[i] = y;
      this.vx[i] = (dx * cr - dy * sr) * s;
      this.vy[i] = (dx * sr + dy * cr) * s;
      this.drag[i] = c;
      this.grav[i] = 45;
      this.life[i] = 1.5 + Math.random() * 0.6;
      this.size[i] = 3.4;
      this.seed[i] = Math.random() * 100;
      this.setColor(i, color);
    }
  }

  /** 分裂烟花的一颗星到时间了：炸成一个小十字 */
  private split(i: number): void {
    const x = this.x[i];
    const y = this.y[i];
    const c = new THREE.Color(this.r[i], this.g[i], this.b[i]);
    const a0 = Math.random() * Math.PI;
    const sp = Math.min(this.w, this.h) * 0.22;
    for (let k = 0; k < 4; k++) {
      const a = a0 + (k * Math.PI) / 2;
      const j = this.spark(x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.7 + Math.random() * 0.3, 3, c, 2.4, 60);
      if (j >= 0) this.fx[j] = FX_TRAIL;
    }
  }

  private readonly frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    this.fpsValue += (1 / dt - this.fpsValue) * 0.05;
    this.update(dt);
    this.render();
  };

  private update(dt: number): void {
    this.emitSparkler(dt);
    this.updateMeteors(dt);
    const f = this.formation;
    if (f) {
      f.age += dt;
      f.angle += f.spin * dt * (f.age < f.gather ? 2.5 - (1.5 * f.age) / f.gather : 1); // 聚拢时转得快一点
    }
    const cosA = f ? Math.cos(f.angle) : 1;
    const sinA = f ? Math.sin(f.angle) : 0;
    const push = this.pusher ?? this.sparkler;
    const pushR = Math.min(this.w, this.h) * 0.14;
    const bursts: [number, number, Payload | undefined][] = [];
    const lowLoad = this.n < this.cap * 0.75;
    let i = 0;
    while (i < this.n) {
      this.age[i] += dt;
      const age = this.age[i];
      if (age >= this.life[i]) {
        if (this.fx[i] === FX_SPLIT && this.mode[i] === BALL) this.split(i);
        this.kill(i);
        continue;
      }
      const m = this.mode[i];
      if (m === ROCKET) {
        const t = Math.min(1, age / this.t1[i]);
        const e = 1 - (1 - t) * (1 - t); // 先快后慢
        const wob = Math.sin(age * 9 + this.seed[i]) * 3 * (1 - t);
        const nx = this.ax[i] + (this.tx[i] - this.ax[i]) * e + wob;
        const ny = this.ay[i] + (this.ty[i] - this.ay[i]) * e;
        this.x[i] = nx;
        this.y[i] = ny;
        // 尾巴
        if (Math.random() < 0.9) {
          this.spark(nx, ny + 3, (Math.random() - 0.5) * 30, 30 + Math.random() * 40, 0.35 + Math.random() * 0.35, 1.8 + Math.random(), ROCKET_COLOR, 2, 60);
        }
        if (t >= 1) {
          bursts.push([nx, ny, this.payloads.get(this.pid[i])]);
          this.kill(i);
          continue;
        }
      } else if (m === FORM && f) {
        // 造型里的目标点：绕竖轴转，近大远小
        let X = this.tx[i];
        let Z = this.tz[i];
        if (this.fx[i] !== FX_FACE) {
          const rx = X * cosA + Z * sinA;
          Z = -X * sinA + Z * cosA;
          X = rx;
        }
        const persp = 1 / (1 + Z * 0.55);
        const gx = f.cx + X * f.s * persp;
        const gy = f.cy + this.ty[i] * f.s * persp;
        this.ax[i] = Z;
        const g = Math.min(1, Math.max(0, (f.age - this.t1[i]) / f.gather));
        const k = 2 + 34 * g * g; // 一开始松松地被吸过去，越来越紧
        let ax = (gx - this.x[i]) * k;
        let ay = (gy - this.y[i]) * k;
        // 聚拢时绕着树中心旋转（漩涡）
        if (g < 1) {
          const dx = this.x[i] - f.cx;
          const dy = this.y[i] - f.cy;
          const d = Math.hypot(dx, dy) || 1;
          const sw = 1400 * (1 - g);
          ax += (-dy / d) * sw;
          ay += (dx / d) * sw;
        }
        // 鼠标 / 手指靠近：把粒子拨开，离开后被弹簧拉回去
        if (push) {
          const dx = this.x[i] - push.x;
          const dy = this.y[i] - push.y;
          const d = Math.hypot(dx, dy);
          if (d < pushR && d > 0.01) {
            const s = (1 - d / pushR) * 9000;
            ax += (dx / d) * s;
            ay += (dy / d) * s;
            // 被拨开的粒子偶尔冒一颗亮闪闪的小星（离得越近越多）
            if (lowLoad && Math.random() < 0.06 * (1 - d / pushR)) {
              this.glint(this.x[i], this.y[i], (dx / d) * 40 + (Math.random() - 0.5) * 30, (dy / d) * 40 - 20, 0.5 + Math.random() * 0.5);
            }
          }
        }
        const damp = Math.exp(-(3 + 5 * g) * dt);
        this.vx[i] = (this.vx[i] + ax * dt) * damp;
        this.vy[i] = (this.vy[i] + ay * dt) * damp;
        this.x[i] += this.vx[i] * dt;
        this.y[i] += this.vy[i] * dt;
      } else if (m === FORM) {
        this.life[i] = age + 1.5; // 树没了还剩下的：慢慢消失
        this.mode[i] = SPARK;
      } else if (m === SHAPE) {
        if (age < this.t1[i]) {
          const t = age / this.t1[i];
          const e = 1 - Math.pow(1 - t, 4);
          this.x[i] = this.ax[i] + (this.tx[i] - this.ax[i]) * e;
          this.y[i] = this.ay[i] + (this.ty[i] - this.ay[i]) * e;
        } else if (age < this.t2[i]) {
          this.x[i] = this.tx[i];
          this.y[i] = this.ty[i];
        } else {
          this.vy[i] += this.grav[i] * dt;
          this.x[i] += this.vx[i] * dt;
          this.y[i] += this.vy[i] * dt;
          if (lowLoad && Math.random() < 0.012) this.dropSpark(i, 0.4);
        }
      } else {
        const d = Math.exp(-this.drag[i] * dt);
        this.vx[i] *= d;
        this.vy[i] = this.vy[i] * d + this.grav[i] * dt;
        this.x[i] += this.vx[i] * dt;
        this.y[i] += this.vy[i] * dt;
        if (m === BALL && lowLoad) {
          const fxi = this.fx[i];
          if (fxi === FX_TRAIL || fxi === FX_SPLIT) {
            if (Math.random() < 0.5) this.dropSpark(i, fxi === FX_TRAIL ? 1 : 0.5);
          } else if (fxi === FX_NONE && Math.random() < 0.05) this.dropSpark(i, 0.4);
        } else if (m === SPARK && this.fx[i] === FX_TRAIL && lowLoad && Math.random() < 0.3) this.dropSpark(i, 0.4);
      }
      i++;
    }
    for (const [x, y, p] of bursts) if (p) this.explode(x, y, p);
  }

  /** 星点后面掉下来的小碎屑，拖出一点尾巴；long 越大尾巴越长 */
  private dropSpark(i: number, long: number): void {
    const j = this.spawn();
    if (j < 0) return;
    this.mode[j] = SPARK;
    this.x[j] = this.x[i];
    this.y[j] = this.y[i];
    this.vx[j] = this.vx[i] * 0.1;
    this.vy[j] = this.vy[i] * 0.1 + 10;
    this.life[j] = (0.4 + Math.random() * 0.4) * (1 + long);
    this.size[j] = this.size[i] * 0.55;
    this.drag[j] = 3;
    this.grav[j] = 40;
    this.r[j] = this.r[i];
    this.g[j] = this.g[i];
    this.b[j] = this.b[i];
    this.seed[j] = Math.random() * 100;
  }

  private emitSparkler(dt: number): void {
    const p = this.sparkler;
    if (!p) return;
    const from = this.sparklerLast ?? p;
    this.sparklerLast = { ...p };
    const dist = Math.hypot(p.x - from.x, p.y - from.y);
    // 动得越快火花越多（沿路径补点，尾巴才是连着的）
    const n = Math.min(80, Math.round((12 + dist * 0.8) * dt * 60));
    for (let k = 0; k < n; k++) {
      const t = Math.random();
      const x = from.x + (p.x - from.x) * t;
      const y = from.y + (p.y - from.y) * t;
      const c = SPARKLER_COLORS[(Math.random() * SPARKLER_COLORS.length) | 0];
      if (Math.random() < 0.55) {
        // 往外蹦的火花
        const a = Math.random() * Math.PI * 2;
        const s = 60 + Math.random() * 220;
        this.spark(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.25 + Math.random() * 0.4, 2 + Math.random() * 1.4, c, 3.2, 220);
      } else {
        // 留在原地慢慢落下的金色尾巴
        this.spark(x, y, (Math.random() - 0.5) * 14, Math.random() * 10, 0.8 + Math.random() * 0.6, 2.6 + Math.random() * 1.6, c, 2, 45);
      }
    }
    // 一路撒下一闪一闪的小亮星（动得越快越多），留在空中慢慢飘散
    const g = Math.min(8, dist * 0.1 + (Math.random() < 0.5 ? 1 : 0));
    for (let k = 0; k < g; k++) {
      const t = Math.random();
      this.glint(from.x + (p.x - from.x) * t + (Math.random() - 0.5) * 18, from.y + (p.y - from.y) * t + (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 24, -8 - Math.random() * 16, 0.7 + Math.random() * 0.7);
    }
    // 亮亮的棒头
    this.spark(p.x, p.y, 0, 0, 0.06, 7, SPARKLER_COLORS[3], 0, 0);
  }

  private kill(i: number): void {
    const last = --this.n;
    if (this.mode[i] === ROCKET) this.payloads.delete(this.pid[i]);
    if (i === last) return;
    for (const a of this.floats) a[i] = a[last];
    this.pid[i] = this.pid[last];
    this.mode[i] = this.mode[last];
    this.fx[i] = this.fx[last];
  }

  private render(): void {
    const n = this.n;
    for (let i = 0; i < n; i++) {
      const age = this.age[i];
      const life = this.life[i];
      const m = this.mode[i];
      const fx = this.fx[i];
      let a = 1;
      let flash = 0;
      let size = this.size[i];
      if (m === BALL) {
        const t = age / life;
        a = 1 - t * t;
        if (fx === FX_STROBE) {
          // 满天星：一闪一闪（每颗节奏不一样），快熄的时候闪得更厉害
          a = (1 - t * t * t) * (Math.sin(this.seed[i] * 7 + age * (14 + (this.seed[i] % 9))) > -0.2 ? 1 : 0.12);
        } else if (t > 0.6) a *= 0.55 + 0.45 * Math.sin(this.seed[i] + age * 38);
        flash = Math.max(0, 1 - age / 0.12);
      } else if (m === SHAPE) {
        if (age < this.t2[i]) {
          a = 0.82 + 0.18 * Math.sin(this.seed[i] + age * 7);
          flash = Math.max(0, 1 - age / 0.15);
        } else {
          const t = (age - this.t2[i]) / (life - this.t2[i]);
          a = (1 - t) * (0.6 + 0.4 * Math.sin(this.seed[i] + age * 20));
        }
      } else if (m === SPARK) {
        a = 1 - age / life;
        if (fx === FX_STROBE) {
          // 亮闪闪的小星：一亮一暗地眨，亮的时候变大一点，刚出来时闪一下白
          const tw = Math.sin(this.seed[i] * 7 + age * (16 + (this.seed[i] % 7)));
          a *= tw > 0 ? 1 : 0.25;
          size *= 1 + Math.max(0, tw) * 0.7;
          flash = Math.max(0, 1 - age / 0.1);
        }
      } else if (m === FORM) {
        // 前面的亮、大，后面的暗、小，看起来是立体的；彩灯和星星会闪
        const z = this.ax[i];
        const near = Math.min(1, Math.max(0, 0.5 - z));
        a = Math.min(1, age / 0.6) * (0.35 + 0.65 * near);
        size *= 0.75 + 0.5 * near;
        if (fx === FX_STROBE) a *= 0.55 + 0.45 * Math.sin(this.seed[i] * 5 + age * 4);
        if (fx === FX_FACE) a = Math.min(1, age / 0.6) * (0.85 + 0.15 * Math.sin(age * 3 + this.seed[i]));
      }
      const j = i * 3;
      this.aPos[j] = this.x[i];
      this.aPos[j + 1] = this.y[i];
      this.aPos[j + 2] = 0;
      this.aColor[j] = this.r[i] + (1 - this.r[i]) * flash;
      this.aColor[j + 1] = this.g[i] + (1 - this.g[i]) * flash;
      this.aColor[j + 2] = this.b[i] + (1 - this.b[i]) * flash;
      this.aSize[i] = size * (1 + flash * 0.6);
      this.aAlpha[i] = Math.max(0, a);
    }
    const attrs = this.geo.attributes;
    for (const name of ['position', 'aColor', 'aSize', 'aAlpha']) {
      const at = attrs[name] as THREE.BufferAttribute;
      at.clearUpdateRanges();
      at.addUpdateRange(0, n * at.itemSize);
      at.needsUpdate = true;
    }
    this.geo.setDrawRange(0, n);
    this.renderer.render(this.scene, this.camera);
  }
}

// ------------------------------------------------------------------ 圣诞树的点

interface TreePoint {
  x: number;
  y: number;
  z: number;
  color: THREE.Color;
  size: number;
  fx: number;
}

/**
 * 一棵立体圣诞树（高 1，y 从 -0.5 树顶到 0.5 树底，底部半径 0.36）：
 *   树叶 52%（圆锥表面，越往下越多）、金色彩带 18%（绕树螺旋 5 圈）、彩球 12%（一小团一小团会闪）、
 *   树顶五角星 6%（一直朝着屏幕）、树下一圈雪 12%
 */
function treePoints(n: number, colors: FireworksConfig['tree']['colors'], col: (hex: string) => THREE.Color): TreePoint[] {
  const out: TreePoint[] = [];
  const pick = (arr: string[]) => col(arr[Math.floor(Math.random() * arr.length)] ?? '#ffffff');
  const top = -0.42;
  const bottom = 0.45;
  const radiusAt = (y: number) => (0.36 * (y - top)) / (bottom - top);
  const leaves = Math.round(n * 0.52);
  for (let k = 0; k < leaves; k++) {
    const y = top + (bottom - top) * Math.sqrt(Math.random());
    const r = radiusAt(y) * (0.72 + 0.28 * Math.sqrt(Math.random()));
    const a = Math.random() * Math.PI * 2;
    out.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, color: pick(colors.leaves), size: 2.4 + Math.random() * 1.2, fx: FX_NONE });
  }
  const garland = Math.round(n * 0.18);
  for (let k = 0; k < garland; k++) {
    const t = k / garland;
    const y = top + 0.02 + (bottom - top - 0.04) * t;
    const r = radiusAt(y) + 0.015;
    const a = t * Math.PI * 2 * 5;
    out.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, color: pick(colors.lights), size: 2.6 + Math.random(), fx: FX_STROBE });
  }
  const balls = 30;
  const per = Math.max(3, Math.round((n * 0.12) / balls));
  for (let b = 0; b < balls; b++) {
    const y = top + 0.08 + (bottom - top - 0.1) * Math.sqrt(Math.random());
    const r = radiusAt(y) * 0.98;
    const a = Math.random() * Math.PI * 2;
    const c = pick(colors.ornaments);
    for (let k = 0; k < per; k++) {
      out.push({
        x: Math.cos(a) * r + (Math.random() - 0.5) * 0.024,
        y: y + (Math.random() - 0.5) * 0.024,
        z: Math.sin(a) * r + (Math.random() - 0.5) * 0.024,
        color: c,
        size: 3.4 + Math.random(),
        fx: FX_STROBE,
      });
    }
  }
  const star = Math.round(n * 0.06);
  const star5 = (t: number) => {
    // 五角星的轮廓：10 个顶点（外 0.075 / 内 0.032）之间连线
    const seg = Math.floor(t * 10);
    const f = t * 10 - seg;
    const p = (s: number) => {
      const r = s % 2 === 0 ? 0.075 : 0.032;
      const a = -Math.PI / 2 + (s * Math.PI) / 5;
      return [Math.cos(a) * r, Math.sin(a) * r];
    };
    const [x0, y0] = p(seg);
    const [x1, y1] = p(seg + 1);
    return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
  };
  for (let k = 0; k < star; k++) {
    const inner = Math.random() < 0.3;
    const [sx, sy] = star5(Math.random());
    const s = inner ? Math.random() * 0.7 : 1;
    out.push({ x: sx * s, y: top - 0.06 + sy * s, z: 0, color: col(colors.star), size: 3.6 + Math.random() * 1.2, fx: FX_FACE });
  }
  while (out.length < n) {
    const a = Math.random() * Math.PI * 2;
    const r = 0.12 + Math.random() * 0.34;
    out.push({ x: Math.cos(a) * r, y: bottom + 0.03 + Math.random() * 0.02, z: Math.sin(a) * r, color: pick(colors.snow), size: 1.8 + Math.random(), fx: FX_STROBE });
  }
  return out;
}
