import * as THREE from 'three';
import type { FireworksConfig } from './config';
import { loadShape, pickPoints, type ShapePoints } from './shapes';

/**
 * 烟花粒子：一张铺满屏幕的透明画布（自己的 WebGL，叠在飞船画面上），坐标就是屏幕像素（y 朝下）。
 *
 * 所有发光的点都是「粒子」，放在一大块预先分配好的数组里（不会边放边申请内存，所以不卡）：
 *   ROCKET 升空的火箭头：从屏幕下方飞到瞄准点，到了就炸开
 *   BALL   普通球形烟花的星点：往四面八方飞、越飞越慢、往下掉、闪一闪熄灭
 *   SHAPE  形状烟花的星点：从爆点飞到图片里白线的位置拼成形状 → 停 shapeHoldSeconds 秒 → 慢慢下沉消失
 *   SPARK  小火花：火箭尾巴、星点掉下的碎屑、仙女棒的火花
 * 全场粒子有上限（particles.max，手机 × mobileFactor）：满了就少放一点，不会越积越多。
 */

const ROCKET = 0;
const BALL = 1;
const SHAPE = 2;
const SPARK = 3;

export interface LaunchOptions {
  /** 'shape' 一定是形状、'ball' 一定是球形；不写就按 shapeChance 随机 */
  kind?: 'shape' | 'ball';
  /** 指定哪个形状（fireworks.json 里的 name），调试用 */
  shapeName?: string;
}

export interface BurstInfo {
  x: number;
  y: number;
  power: number;
  shape: boolean;
}

interface Payload {
  power: number;
  shape: ShapePoints | null;
  colors: THREE.Color[];
}

const SPARKLER_COLORS = ['#ffd27a', '#ffe6b8', '#ffb347', '#fff3d6'].map((c) => new THREE.Color(c));
const ROCKET_COLOR = new THREE.Color('#ffe6b8');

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

  // 每个粒子的数据（同一个下标 = 同一个粒子）
  private n = 0;
  private readonly x: Float32Array;
  private readonly y: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly ax: Float32Array; // 出发点
  private readonly ay: Float32Array;
  private readonly tx: Float32Array; // 目标点
  private readonly ty: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly t1: Float32Array; // 形状：飞到位用多久；火箭：飞多久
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
  private disposed = false;

  constructor(
    host: HTMLElement,
    private readonly cfg: FireworksConfig,
    mobile: boolean,
  ) {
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

  /**
   * 发射一发：从屏幕下方升空，飞到 (x, y) 炸开。
   * power 0.6（轻轻一点）~ 1.4（蓄满力）：越大炸得越大、形状粒子越多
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
    this.t1[i] = 0.85 + 0.45 * ((sy - y) / this.h);
    this.life[i] = this.t1[i] + 1;
    this.size[i] = 4.5;
    this.setColor(i, ROCKET_COLOR);
    this.seed[i] = Math.random() * 100;
    const id = this.nextPid++;
    this.payloads.set(id, payload);
    this.pid[i] = id;
    this.onLaunch(this.t1[i]);
  }

  /** 不升空、直接在 (x, y) 炸开（调试用） */
  burstAt(x: number, y: number, power: number, opt: LaunchOptions = {}): void {
    this.explode(x, y, this.makePayload(Math.min(1.4, Math.max(0.5, power)), opt));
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
  };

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
    let shape: ShapePoints | null = null;
    if (opt.shapeName) shape = this.shapes.find((s) => s.def.name === opt.shapeName) ?? null;
    else if (opt.kind === 'shape' || (opt.kind !== 'ball' && Math.random() < this.cfg.shapeChance)) shape = this.pickShape();
    if (shape) return { power, shape, colors: shape.def.colors.map((c) => this.color(c)) };
    // 普通烟花：调色板里挑 1–2 个颜色
    const pal = this.cfg.palette;
    const a = pal[Math.floor(Math.random() * pal.length)];
    const b = Math.random() < 0.5 ? pal[Math.floor(Math.random() * pal.length)] : a;
    return { power, shape: null, colors: [this.color(a), this.color(b)] };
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

  /** 拿一个空位；满了返回 -1 */
  private spawn(): number {
    if (this.n >= this.cap) return -1;
    const i = this.n++;
    this.age[i] = 0;
    this.drag[i] = 0;
    this.grav[i] = 0;
    this.pid[i] = 0;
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

  private spark(x: number, y: number, vx: number, vy: number, life: number, size: number, c: THREE.Color, drag = 2.5, grav = 160): void {
    const i = this.spawn();
    if (i < 0) return;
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
  }

  private explode(x: number, y: number, p: Payload): void {
    const unit = Math.min(this.w, this.h);
    const pn = (p.power - 0.5) / 0.9; // 0 ~ 1
    const free = this.free();
    if (p.shape) {
      const { shapeMin, shapeMax } = this.cfg.particles;
      const big = p.shape.def.scale;
      // 大的形状（生日系列）粒子也多一点，不然会显得稀
      // 文字是实心笔画，点要更多才清楚
      const more = p.shape.def.text ? 2.2 : Math.min(1.6, Math.max(1, big));
      let count = Math.round((shapeMin + (shapeMax - shapeMin) * pn) * more);
      count = Math.min(count, Math.floor(free * 0.85));
      if (count >= 40) {
        const { halfW, halfH } = p.shape;
        // 大小：屏幕短边 × (0.34~0.54，蓄力越久越大) × 形状自己的 scale；但不能超出屏幕
        const scale = Math.min(unit * (0.34 + 0.2 * pn) * big, (this.w * 0.92) / (2 * halfW), (this.h * 0.8) / (2 * halfH));
        // 炸在边上时，形状整体往里挪一点，别被屏幕边切掉
        const mx = halfW * scale + this.w * 0.03;
        const my = halfH * scale + this.h * 0.03;
        const cx = Math.min(this.w - mx, Math.max(mx, x));
        const cy = Math.min(this.h - my, Math.max(my, y));
        const pts = pickPoints(p.shape, count);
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
        // 炸开那一下：几颗很快熄灭的小火花（不留在中间，免得挡住形状里的五官）
        for (let k = 0, m = Math.min(30, this.free()); k < m; k++) {
          const a = Math.random() * Math.PI * 2;
          const v = unit * (0.3 + Math.random() * 0.5);
          this.spark(x, y, Math.cos(a) * v, Math.sin(a) * v, 0.25 + Math.random() * 0.2, 2.2, p.colors[k % p.colors.length], 4, 0);
        }
      } else {
        this.ball(x, y, Math.min(this.cfg.particles.ball, Math.floor(free * 0.9)), unit * (0.18 + 0.14 * pn), p.colors, 1);
      }
    } else {
      const count = Math.min(Math.round(this.cfg.particles.ball * (0.7 + 0.6 * pn)), Math.floor(free * 0.9));
      this.ball(x, y, count, unit * (0.18 + 0.14 * pn), p.colors, 1);
    }
    this.onBurst({ x, y, power: p.power, shape: !!p.shape });
  }

  private ball(x: number, y: number, count: number, radius: number, colors: THREE.Color[], lifeK: number): void {
    const c = 2.2; // 阻力：v 每秒乘 e^-c，飞出去的距离 ≈ v0 / c
    for (let k = 0; k < count; k++) {
      const i = this.spawn();
      if (i < 0) break;
      // 球面投影到屏幕：看起来像一个立体的球
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const s = Math.sin(ph) * radius * c * (0.92 + Math.random() * 0.12);
      this.mode[i] = BALL;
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
    const bursts: [number, number, Payload | undefined][] = [];
    const lowLoad = this.n < this.cap * 0.75;
    let i = 0;
    while (i < this.n) {
      this.age[i] += dt;
      const age = this.age[i];
      if (age >= this.life[i]) {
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
        this.vx[i] = (nx - this.x[i]) / dt;
        this.vy[i] = (ny - this.y[i]) / dt;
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
          if (lowLoad && Math.random() < 0.012) this.dropSpark(i);
        }
      } else {
        const d = Math.exp(-this.drag[i] * dt);
        this.vx[i] *= d;
        this.vy[i] = this.vy[i] * d + this.grav[i] * dt;
        this.x[i] += this.vx[i] * dt;
        this.y[i] += this.vy[i] * dt;
        if (m === BALL && lowLoad && Math.random() < 0.05) this.dropSpark(i);
      }
      i++;
    }
    for (const [x, y, p] of bursts) if (p) this.explode(x, y, p);
  }

  /** 星点后面掉下来的小碎屑，拖出一点尾巴 */
  private dropSpark(i: number): void {
    const j = this.spawn();
    if (j < 0) return;
    this.mode[j] = SPARK;
    this.x[j] = this.x[i];
    this.y[j] = this.y[i];
    this.vx[j] = this.vx[i] * 0.1;
    this.vy[j] = this.vy[i] * 0.1 + 10;
    this.life[j] = 0.4 + Math.random() * 0.4;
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
    // 亮亮的棒头
    this.spark(p.x, p.y, 0, 0, 0.06, 7, SPARKLER_COLORS[3], 0, 0);
  }

  private kill(i: number): void {
    const last = --this.n;
    if (this.mode[i] === ROCKET) this.payloads.delete(this.pid[i]);
    if (i === last) return;
    this.x[i] = this.x[last];
    this.y[i] = this.y[last];
    this.vx[i] = this.vx[last];
    this.vy[i] = this.vy[last];
    this.ax[i] = this.ax[last];
    this.ay[i] = this.ay[last];
    this.tx[i] = this.tx[last];
    this.ty[i] = this.ty[last];
    this.age[i] = this.age[last];
    this.life[i] = this.life[last];
    this.t1[i] = this.t1[last];
    this.t2[i] = this.t2[last];
    this.size[i] = this.size[last];
    this.r[i] = this.r[last];
    this.g[i] = this.g[last];
    this.b[i] = this.b[last];
    this.drag[i] = this.drag[last];
    this.grav[i] = this.grav[last];
    this.seed[i] = this.seed[last];
    this.pid[i] = this.pid[last];
    this.mode[i] = this.mode[last];
  }

  private render(): void {
    const n = this.n;
    for (let i = 0; i < n; i++) {
      const age = this.age[i];
      const life = this.life[i];
      const m = this.mode[i];
      let a = 1;
      let flash = 0;
      if (m === BALL) {
        const t = age / life;
        a = 1 - t * t;
        if (t > 0.6) a *= 0.55 + 0.45 * Math.sin(this.seed[i] + age * 38);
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
      }
      const j = i * 3;
      this.aPos[j] = this.x[i];
      this.aPos[j + 1] = this.y[i];
      this.aPos[j + 2] = 0;
      this.aColor[j] = this.r[i] + (1 - this.r[i]) * flash;
      this.aColor[j + 1] = this.g[i] + (1 - this.g[i]) * flash;
      this.aColor[j + 2] = this.b[i] + (1 - this.b[i]) * flash;
      this.aSize[i] = this.size[i] * (1 + flash * 0.6);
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
