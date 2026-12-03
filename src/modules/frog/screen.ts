import * as THREE from 'three';
import type { FrogSprite } from './sprite';

/** 屏幕光晕：平时冷蓝，变红时慢慢变红 */
const HALO_NORMAL = new THREE.Color('#9FE6FF');
const HALO_RED = new THREE.Color('#FF5A4D');

/**
 * 一块旧电视屏幕：自己有一张小画布（128×96 像素），画布就是屏幕的贴图。
 *   画面  黑底 + 像素小蛙；很淡的横向扫描线、四角稍暗；屏幕自己发光，前面还有一圈很淡的光晕
 *   动作  平时：正常 → 眨眼 → 正常，每块屏幕的节奏都不一样
 *         跳：换成第 3 帧并往上蹦一下（放唱片时跟着节拍、被点时其他屏幕一起跳）
 *         说话：被点的那块，小蛙一上一下地点头
 *   剧情  变红 / 雪花干扰 / 裂纹（0~1），由 tvwall.ts 统一开关
 * 贴图用“最近点取色”（NearestFilter），像素边缘不会糊。
 */

export const SCREEN_PX = { w: 128, h: 96 };
/** 画面细节（数字可以调） */
const LOOK = {
  scanline: 0.14, // 扫描线深浅（0 = 没有）
  vignette: 0.35, // 四角变暗多少
  halo: 0.16, // 屏幕前那圈光晕的亮度（再乘 frog.json 的 screenGlow）
  frogHeight: 0.78, // 小蛙最多占屏幕高度的多少
};
/** 平时多久眨一次眼（秒，随机）、眨眼那一帧停多久 */
const BLINK = { min: 2.4, max: 6.5, hold: 0.16, double: 0.2 };

export interface ScreenFlags {
  /** 变红程度：0 = 正常，1 = 全红（剧情里一首一首慢慢加） */
  red: number;
  noise: boolean;
  crack: number;
}

export class TvScreen {
  readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.MeshStandardMaterial;
  /** 屏幕在电视墙坐标系里的中心和大小（音符、光晕用） */
  readonly center = new THREE.Vector3();
  readonly size = new THREE.Vector2();
  private readonly halo: THREE.Mesh;
  private readonly haloMat: THREE.MeshBasicMaterial;

  private nextBlink: number;
  private blinkUntil = 0;
  private doubleBlink = false;
  /** 跳：还剩多久（秒）、蹦多高（小像素） */
  private jumpLeft = 0;
  private jumpTotal = 0;
  private jumpHeight = 0;
  private talking = false;
  private talkPhase = 0;
  private dirty = true;
  private noiseClock = 0;
  private readonly crackPath: CrackSegment[];
  private lastKey = '';

  constructor(
    readonly meshes: THREE.Mesh[],
    private readonly sprite: FrogSprite | null,
    glow: number,
    box: THREE.Box3,
    parent: THREE.Object3D,
    private speed: number,
    seed: number,
    /** 屏幕是正式模型（glb）里的：glb 的贴图坐标上下和占位方块相反 */
    fromModel = false,
  ) {
    this.canvas.width = SCREEN_PX.w;
    this.canvas.height = SCREEN_PX.h;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.flipY = !fromModel;
    this.material = new THREE.MeshStandardMaterial({
      color: '#000000',
      emissive: '#ffffff',
      emissiveMap: this.texture,
      emissiveIntensity: glow,
      roughness: 0.22,
      metalness: 0,
    });
    for (const m of meshes) m.material = this.material;

    // 光晕：屏幕前面一块稍大的、中间亮四周透明的薄片（叠加发光，不挡东西、不参与点击）
    box.getCenter(this.center);
    this.size.set(box.max.x - box.min.x, box.max.y - box.min.y);
    this.haloMat = new THREE.MeshBasicMaterial({
      map: haloTexture(),
      color: '#9FE6FF',
      transparent: true,
      opacity: LOOK.halo * glow,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(this.size.x * 1.35, this.size.y * 1.4), this.haloMat);
    this.halo.position.set(this.center.x, this.center.y, box.max.z + 0.003);
    this.halo.raycast = () => {}; // 光晕点不到，点击落到后面的屏幕上
    parent.add(this.halo);

    const rand = mulberry(seed);
    this.nextBlink = 0.4 + rand() * BLINK.max; // 一开始就错开
    this.crackPath = makeCracks(rand);
  }

  /** 屏幕在电视墙坐标系里最上沿的中点（音符从这里飘出来） */
  get top(): THREE.Vector3 {
    return new THREE.Vector3(this.center.x, this.center.y + this.size.y / 2, this.center.z + 0.02);
  }

  setSpeed(speed: number): void {
    this.speed = speed;
  }

  /** 跳一下：height 是蹦多高（小像素），seconds 是这一跳用多久 */
  jump(height: number, seconds: number): void {
    this.jumpLeft = this.jumpTotal = seconds;
    this.jumpHeight = height;
    this.dirty = true;
  }

  setTalking(on: boolean): void {
    this.talking = on;
    this.talkPhase = 0;
    this.dirty = true;
  }

  /**
   * 每帧调用。dancing = 唱片在放（一直用第 3 帧）。flags 是剧情开关。
   */
  update(dt: number, dancing: boolean, flags: ScreenFlags): void {
    const s = this.speed;
    // 眨眼节奏
    this.nextBlink -= dt * s;
    if (this.nextBlink <= 0) {
      this.blinkUntil = BLINK.hold;
      this.doubleBlink = Math.random() < BLINK.double;
      this.nextBlink = BLINK.min + Math.random() * (BLINK.max - BLINK.min);
    }
    if (this.blinkUntil > 0) {
      this.blinkUntil -= dt * s;
      if (this.blinkUntil <= 0 && this.doubleBlink) {
        // 连眨两下：中间睁眼一小会儿
        this.doubleBlink = false;
        this.nextBlink = Math.min(this.nextBlink, 0.14);
      }
    }
    if (this.jumpLeft > 0) this.jumpLeft = Math.max(0, this.jumpLeft - dt);
    if (this.talking) this.talkPhase += dt * s;

    // 这一刻该画什么
    const last = (this.sprite?.frames.length ?? 1) - 1;
    const jumping = this.jumpLeft > 0;
    let frame = 0;
    if (dancing || jumping) frame = Math.min(2, last);
    else if (this.blinkUntil > 0) frame = Math.min(1, last);
    let hop = 0;
    if (jumping) hop = Math.round(Math.sin((1 - this.jumpLeft / this.jumpTotal) * Math.PI) * this.jumpHeight);
    if (this.talking && !jumping) hop = Math.floor(this.talkPhase * 5) % 2; // 说话：一上一下
    const key = `${frame}|${hop}|${flags.red.toFixed(2)}|${flags.noise}|${flags.crack.toFixed(3)}`;

    if (flags.noise) {
      // 雪花每秒刷新 20 次
      this.noiseClock += dt;
      if (this.noiseClock >= 0.05) {
        this.noiseClock = 0;
        this.dirty = true;
      }
    }
    if (!this.dirty && key === this.lastKey) return;
    this.dirty = false;
    this.lastKey = key;
    this.draw(frame, hop, flags);
    this.haloMat.color.set(HALO_NORMAL).lerp(HALO_RED, flags.red);
  }

  private draw(frame: number, hop: number, flags: ScreenFlags): void {
    const { ctx } = this;
    const W = SCREEN_PX.w;
    const H = SCREEN_PX.h;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);

    // 小蛙：整数倍放大，底边对齐，蹦起来往上挪
    const img = this.sprite?.frames[frame];
    if (img) {
      let k: number;
      if (this.sprite!.native) {
        // 整数倍放大：取最接近“占屏幕 frogHeight”的倍数，但不能超出屏幕
        k = Math.max(1, Math.round((H * LOOK.frogHeight) / img.height));
        while (k > 1 && (img.height * k > H - 4 || img.width * k > W - 4)) k--;
      }
      else k = Math.min((H * LOOK.frogHeight) / img.height, (W * 0.8) / img.width);
      const w = Math.round(img.width * k);
      const h = Math.round(img.height * k);
      const unit = this.sprite!.native ? k : Math.max(1, Math.round(k * 8));
      const x = Math.round((W - w) / 2);
      const y = Math.round((H - h) / 2) + 2 - hop * unit;
      ctx.drawImage(img, x, y, w, h);
    }

    // 雪花干扰：灰白噪点盖上去，再加一条滚动的亮带，小蛙隐约看得见
    if (flags.noise) {
      const noise = ctx.createImageData(W, H);
      const band = ((performance.now() / 1000) * 40) % (H + 30) - 15;
      for (let y = 0; y < H; y++) {
        const inBand = Math.abs(y - band) < 8;
        for (let x = 0; x < W; x++) {
          const v = Math.random() * 255;
          const i = (y * W + x) * 4;
          noise.data[i] = noise.data[i + 1] = noise.data[i + 2] = v;
          noise.data[i + 3] = inBand ? 230 : 150 + Math.random() * 60;
        }
      }
      const tmp = scratch(W, H);
      tmp.getContext('2d')!.putImageData(noise, 0, 0);
      ctx.drawImage(tmp, 0, 0);
    }

    // 变红：整块画面染成红色，黑底也带一点暗红
    if (flags.red > 0) {
      // 越红：乘上去的颜色越接近 #FF3A30，黑底加的暗红越多
      const r = flags.red;
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgb(255, ${Math.round(255 - (255 - 58) * r)}, ${Math.round(255 - (255 - 48) * r)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(70, 0, 4, ${r})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }

    // 扫描线：隔一行暗一点
    if (LOOK.scanline > 0) {
      ctx.fillStyle = `rgba(0,0,0,${LOOK.scanline})`;
      for (let y = 1; y < H; y += 2) ctx.fillRect(0, y, W, 1);
    }
    // 四角稍暗（像弧面显像管）
    if (LOOK.vignette > 0) {
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.72);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(0,0,0,${LOOK.vignette})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // 裂纹：画在最上面（玻璃裂了），像素线条
    if (flags.crack > 0) drawCracks(ctx, this.crackPath, flags.crack);

    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.halo.removeFromParent();
    this.halo.geometry.dispose();
    this.haloMat.dispose();
    this.texture.dispose();
    this.material.dispose();
  }
}

// ------------------------------------------------------------ 裂纹

interface CrackSegment {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** 离撞击点有多远（0~1）：裂纹程度越大，画到越远 */
  reach: number;
}

/** 每块屏幕一套固定的裂纹（撞击点 + 几条放射状的折线 + 一圈碎纹），程度只决定画到哪 */
function makeCracks(rand: () => number): CrackSegment[] {
  const W = SCREEN_PX.w;
  const H = SCREEN_PX.h;
  const cx = W * (0.3 + rand() * 0.4);
  const cy = H * (0.3 + rand() * 0.4);
  const segs: Omit<CrackSegment, 'reach'>[] = [];
  const dist: number[] = [];
  const branches = 6 + Math.floor(rand() * 3);
  const ends: Array<{ x: number; y: number; a: number }> = [];
  for (let b = 0; b < branches; b++) {
    let a = (b / branches) * Math.PI * 2 + (rand() - 0.5) * 0.6;
    let x = cx;
    let y = cy;
    for (let step = 0; step < 14; step++) {
      const len = 5 + rand() * 9;
      a += (rand() - 0.5) * 0.7;
      const nx = x + Math.cos(a) * len;
      const ny = y + Math.sin(a) * len;
      segs.push({ x0: x, y0: y, x1: nx, y1: ny });
      dist.push(Math.hypot(x - cx, y - cy));
      if (step === 1) ends.push({ x: nx, y: ny, a });
      // 偶尔分个小叉
      if (rand() < 0.22) {
        const fa = a + (rand() < 0.5 ? 1 : -1) * (0.5 + rand() * 0.5);
        const fl = 4 + rand() * 7;
        segs.push({ x0: nx, y0: ny, x1: nx + Math.cos(fa) * fl, y1: ny + Math.sin(fa) * fl });
        dist.push(Math.hypot(nx - cx, ny - cy) + 2);
      }
      x = nx;
      y = ny;
      if (x < -4 || y < -4 || x > W + 4 || y > H + 4) break;
    }
  }
  // 撞击点附近一圈碎纹：把相邻两条裂纹的第二节连起来
  for (let i = 0; i < ends.length; i++) {
    const p = ends[i];
    const q = ends[(i + 1) % ends.length];
    if (rand() < 0.8) {
      segs.push({ x0: p.x, y0: p.y, x1: q.x, y1: q.y });
      dist.push(Math.hypot(p.x - cx, p.y - cy) + 6);
    }
  }
  const max = Math.max(...dist, 1);
  return segs.map((s, i) => ({ ...s, reach: dist[i] / max }));
}

function drawCracks(ctx: CanvasRenderingContext2D, segs: CrackSegment[], amount: number): void {
  const a = Math.min(1, Math.max(0, amount));
  // 程度 0.15 时只有撞击点附近一点点，1 时裂满整块屏幕
  const reach = 0.08 + a * 0.92;
  for (const s of segs) {
    if (s.reach > reach) continue;
    pixelLine(ctx, s.x0 + 1, s.y0 + 1, s.x1 + 1, s.y1 + 1, 'rgba(0,0,0,0.75)'); // 阴影，让裂纹有立体感
    pixelLine(ctx, s.x0, s.y0, s.x1, s.y1, `rgba(225,236,255,${0.55 + a * 0.4})`);
  }
}

/** 一像素宽的直线（逐个像素画，边缘是方的） */
function pixelLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string): void {
  ctx.fillStyle = color;
  let x = Math.round(x0);
  let y = Math.round(y0);
  const tx = Math.round(x1);
  const ty = Math.round(y1);
  const dx = Math.abs(tx - x);
  const dy = -Math.abs(ty - y);
  const sx = x < tx ? 1 : -1;
  const sy = y < ty ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 400; guard++) {
    ctx.fillRect(x, y, 1, 1);
    if (x === tx && y === ty) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

// ------------------------------------------------------------ 小工具

let scratchCanvas: HTMLCanvasElement | null = null;
function scratch(w: number, h: number): HTMLCanvasElement {
  scratchCanvas ??= document.createElement('canvas');
  if (scratchCanvas.width !== w) scratchCanvas.width = w;
  if (scratchCanvas.height !== h) scratchCanvas.height = h;
  return scratchCanvas;
}

let haloTex: THREE.Texture | null = null;
/** 光晕贴图：中间亮、四周透明的圆角方形 */
function haloTexture(): THREE.Texture {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 6, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  haloTex = new THREE.CanvasTexture(c);
  return haloTex;
}

/** 可以重复的随机数（每块屏幕的裂纹每次打开都一样） */
function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
