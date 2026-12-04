/**
 * 烟花界面后面的太空背景（12/4）：一块铺满屏幕的 2D 画布，放在烟花画布下面。
 *   往前开：星星从远处（屏幕中间附近）朝你飞过来、越来越大、拖一点点光痕，像飞船一直在往前开
 *   路过：每隔一会儿有一颗星球从侧面远处慢慢变大、从屏幕边上擦过去；侧边偶尔划过流星
 *   轻晃：setLook(x, y)（-1~1，鼠标位置 / 手机倾斜）→ 视角往那边轻轻偏一点（近的星星动得多，远的动得少）
 *   倾斜：setRoll(度) → 整个太空往左 / 右歪（两只手张开一高一低）
 * 参数在 fireworks.json 的 space。只画在自己的画布上，不碰 3D 场景。
 */

export interface SpaceConfig {
  enabled: boolean;
  /** 往前开的速度（1 = 默认；越大越快） */
  speed: number;
  /** 星星数量（手机自动 × 0.6） */
  stars: number;
  /** 视角轻晃的幅度（0 = 不晃） */
  sway: number;
  /** 星球多久路过一颗（秒，随机） */
  planetEvery: [number, number];
  /** 侧边流星多久一颗（秒，随机） */
  meteorEvery: [number, number];
  /** 星球颜色：每颗随机挑一组 [亮面, 暗面] */
  planetColors: [string, string][];
  /** 两只手张开一高一低时，视角最多歪多少度 */
  maxRoll: number;
}

interface Star {
  x: number;
  y: number;
  z: number;
  c: string;
}

interface Planet {
  x: number;
  y: number;
  z: number;
  r: number;
  light: string;
  dark: string;
  ring: boolean;
  tilt: number;
}

interface Meteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  len: number;
}

const STAR_COLORS = ['#ffffff', '#ffffff', '#ffffff', '#e8f0ff', '#dfe7ff', '#fff3d6'];
/** 星星离你多远（z）从 FAR 往 0 走，走到 NEAR 就重新放回最远处（远处的星星挤在屏幕中间附近，越近越往四周散开） */
const NEAR = 0.04;
const FAR = 3;
/** 基础速度：每秒 z 减少多少（星星大约 10 秒从最远飞到眼前） */
const BASE_SPEED = 0.3;

export class SpaceBackdrop {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private readonly stars: Star[] = [];
  private readonly planets: Planet[] = [];
  private readonly meteors: Meteor[] = [];
  private look = { x: 0, y: 0 };
  private lookTarget = { x: 0, y: 0 };
  private roll = 0;
  private rollTarget = 0;
  private nextPlanet: number;
  private nextMeteor: number;
  private t = 0;
  private readonly reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(
    parent: HTMLElement,
    private readonly cfg: SpaceConfig,
    mobile: boolean,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'fw-space';
    this.canvas.setAttribute('aria-hidden', 'true');
    parent.prepend(this.canvas); // 最底下
    this.ctx = this.canvas.getContext('2d')!;
    const n = Math.round(cfg.stars * (mobile ? 0.6 : 1));
    for (let i = 0; i < n; i++) this.stars.push(this.newStar(Math.random()));
    this.nextPlanet = 2 + Math.random() * 3; // 进来不久就有第一颗
    this.nextMeteor = this.rand(cfg.meteorEvery);
    this.resize();
    window.addEventListener('resize', this.resize);
  }

  dispose(): void {
    window.removeEventListener('resize', this.resize);
    this.canvas.remove();
  }

  /** 视角往哪边偏（-1~1：左 / 上为负） */
  setLook(x: number, y: number): void {
    this.lookTarget.x = Math.max(-1, Math.min(1, x));
    this.lookTarget.y = Math.max(-1, Math.min(1, y));
  }

  /** 整个太空歪多少度（正 = 顺时针 = 往右歪） */
  setRoll(deg: number): void {
    this.rollTarget = deg;
  }

  /** 现在实际歪了多少度（平滑过渡后的，烟花层跟着它一起歪） */
  get rollDeg(): number {
    return this.roll;
  }

  update(dt: number): void {
    this.t += dt;
    const ease = (k: number) => 1 - Math.exp(-k * dt);
    this.look.x += (this.lookTarget.x - this.look.x) * ease(3);
    this.look.y += (this.lookTarget.y - this.look.y) * ease(3);
    this.roll += (this.rollTarget - this.roll) * ease(5);
    const speed = BASE_SPEED * this.cfg.speed * (this.reduce ? 0.35 : 1);
    const dz = speed * dt;

    // 星星往前飞
    for (const s of this.stars) {
      s.z -= dz;
      if (s.z < NEAR) Object.assign(s, this.newStar(1));
    }
    // 星球
    this.nextPlanet -= dt;
    if (this.nextPlanet <= 0 && this.planets.length < 2) {
      this.planets.push(this.newPlanet());
      this.nextPlanet = this.rand(this.cfg.planetEvery);
    }
    for (let i = this.planets.length - 1; i >= 0; i--) {
      const p = this.planets[i];
      p.z -= dz * 0.7;
      if (p.z < 0.06) this.planets.splice(i, 1);
    }
    // 侧边流星
    this.nextMeteor -= dt;
    if (this.nextMeteor <= 0) {
      this.meteors.push(this.newMeteor());
      this.nextMeteor = this.rand(this.cfg.meteorEvery);
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.age += dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.age > m.life) this.meteors.splice(i, 1);
    }
    this.draw(dz);
  }

  // ------------------------------------------------------------------ 画

  private draw(dz: number): void {
    const { ctx, w, h } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // 深蓝夜空（中间稍亮一点，像远处有光）
    const bg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
    bg.addColorStop(0, '#0d1433');
    bg.addColorStop(0.55, '#070a1d');
    bg.addColorStop(1, '#03040c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 歪（绕屏幕中心转）
    ctx.translate(w / 2, h / 2);
    ctx.rotate((this.roll * Math.PI) / 180);
    ctx.translate(-w / 2, -h / 2);

    const sway = this.reduce ? 0 : this.cfg.sway;
    const camX = this.look.x * 0.12 * sway;
    const camY = this.look.y * 0.08 * sway;
    // 消失点（最远处）往视角反方向挪一点：看向哪边，那边的东西就往中间来
    const cx = w / 2 - this.look.x * w * 0.05 * sway;
    const cy = h / 2 - this.look.y * h * 0.05 * sway;
    const F = Math.max(w, h) * 0.5;
    const proj = (x: number, y: number, z: number) => [cx + ((x - camX) / z) * F, cy + ((y - camY) / z) * F] as const;

    // 远处淡淡的星云（很慢地飘）
    this.nebula(cx, cy, F);

    // 星球（比星星远的先画）
    const planets = [...this.planets].sort((a, b) => b.z - a.z);
    for (const p of planets) this.drawPlanet(p, proj, F);

    // 星星：一条短短的光痕（从刚才的位置到现在的位置，拉长一点）
    ctx.lineCap = 'round';
    for (const s of this.stars) {
      const [x1, y1] = proj(s.x, s.y, s.z);
      if (x1 < -40 || x1 > w + 40 || y1 < -40 || y1 > h + 40) continue;
      const [x0, y0] = proj(s.x, s.y, s.z + dz * 4);
      const near = 1 - Math.min(1, s.z);
      const a = Math.min(1, near * near * 1.4 + 0.1 * (1 - s.z / FAR) + 0.05);
      const size = 0.5 + near * near * 2.4;
      ctx.strokeStyle = s.c;
      ctx.globalAlpha = a;
      ctx.lineWidth = size;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 侧边流星（屏幕坐标）
    for (const m of this.meteors) {
      const k = m.age / m.life;
      const a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      const sp = Math.hypot(m.vx, m.vy);
      const tx = m.x - (m.vx / sp) * m.len;
      const ty = m.y - (m.vy / sp) * m.len;
      const g = ctx.createLinearGradient(m.x, m.y, tx, ty);
      g.addColorStop(0, `rgba(255,255,255,${0.95 * a})`);
      g.addColorStop(0.3, `rgba(255,230,184,${0.5 * a})`);
      g.addColorStop(1, 'rgba(255,230,184,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      const glow = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 8);
      glow.addColorStop(0, `rgba(255,255,255,${a})`);
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(m.x - 8, m.y - 8, 16, 16);
    }
  }

  private nebula(cx: number, cy: number, F: number): void {
    const { ctx } = this;
    const blobs: [number, number, number, string][] = [
      [-0.55, -0.25, 0.9, 'rgba(70, 90, 190, 0.10)'],
      [0.6, 0.3, 0.8, 'rgba(150, 90, 170, 0.07)'],
    ];
    for (const [bx, by, br, color] of blobs) {
      const x = cx + (bx + Math.sin(this.t * 0.03 + bx) * 0.05) * F;
      const y = cy + by * F;
      const r = br * F;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }

  private drawPlanet(p: Planet, proj: (x: number, y: number, z: number) => readonly [number, number], F: number): void {
    const { ctx } = this;
    const [x, y] = proj(p.x, p.y, p.z);
    const r = (p.r / p.z) * F;
    if (x + r * 2.4 < 0 || x - r * 2.4 > this.w || y + r * 2.4 < 0 || y - r * 2.4 > this.h) return;
    // 远的时候淡一点，像隔着一层薄雾
    const a = Math.min(1, (2.4 - p.z) * 1.2);
    ctx.globalAlpha = Math.max(0, a);
    const ring = (front: boolean) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.tilt);
      ctx.scale(1, 0.28);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.9, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 236, 205, 0.55)';
      ctx.lineWidth = Math.max(1, r * 0.22);
      ctx.stroke();
      ctx.restore();
    };
    if (p.ring) ring(false);
    // 球：左上亮、右下暗，边上一圈淡淡的大气光
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r);
    g.addColorStop(0, p.light);
    g.addColorStop(1, p.dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    const atm = ctx.createRadialGradient(x, y, r * 0.92, x, y, r * 1.25);
    atm.addColorStop(0, 'rgba(200, 220, 255, 0.25)');
    atm.addColorStop(1, 'rgba(200, 220, 255, 0)');
    ctx.fillStyle = atm;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.25, 0, Math.PI * 2);
    ctx.fill();
    if (p.ring) ring(true);
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ 生成

  private newStar(z: number): Star {
    // 散在一个比屏幕大的范围里；正中间留一点空，免得一直有星星「堵」在消失点
    let x = 0;
    let y = 0;
    do {
      x = (Math.random() * 2 - 1) * 1.4;
      y = (Math.random() * 2 - 1) * 1.0;
    } while (Math.abs(x) < 0.04 && Math.abs(y) < 0.04);
    return { x, y, z: NEAR + z * (FAR - NEAR), c: STAR_COLORS[(Math.random() * STAR_COLORS.length) | 0] };
  }

  private newPlanet(): Planet {
    const side = Math.random() < 0.5 ? -1 : 1;
    const colors = this.cfg.planetColors[(Math.random() * this.cfg.planetColors.length) | 0] ?? ['#c9b8ff', '#2a2160'];
    return {
      x: side * (0.55 + Math.random() * 0.4), // 偏到侧面：飞近时从屏幕边上擦过去，不会撞到正中间
      y: (Math.random() * 2 - 1) * 0.35,
      z: 2.4,
      r: 0.05 + Math.random() * 0.08,
      light: colors[0],
      dark: colors[1],
      ring: Math.random() < 0.45,
      tilt: (Math.random() - 0.5) * 0.8,
    };
  }

  private newMeteor(): Meteor {
    // 从上方左右两侧斜着划下来（只在两边，不挡中间的烟花和圣诞树）
    const left = Math.random() < 0.5;
    const x = left ? this.w * (0.02 + Math.random() * 0.22) : this.w * (0.76 + Math.random() * 0.22);
    const y = this.h * (0.02 + Math.random() * 0.3);
    const sp = Math.max(this.w, this.h) * (0.5 + Math.random() * 0.4);
    const ang = (left ? 0.35 : Math.PI - 0.35) + (Math.random() - 0.5) * 0.4;
    return { x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, age: 0, life: 0.7 + Math.random() * 0.6, len: 80 + Math.random() * 120 };
  }

  private rand([a, b]: [number, number]): number {
    return a + Math.random() * Math.max(0, b - a);
  }

  private readonly resize = () => {
    this.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.w = this.canvas.clientWidth || window.innerWidth;
    this.h = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  };
}
