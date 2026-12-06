import gsap from 'gsap';
import * as THREE from 'three';
import type { Parallax } from './parallax';
import { isMobileView, mobileShot } from './mobileView';
import { CAMERA, MOBILE_CAMERA, PARALLAX_DEG, ROOM, SAFE_AREA, START_VIEW, TURN, VIEWS, type ViewConfig } from './views';

/**
 * 四视角相机：相机固定在房间正中间（人眼高度），只转方向不移动。
 * - turn('right') 向右转到下一个视角，turn('left') 反过来，首尾循环。
 * - 转身用 GSAP 缓动；转身途中再按，会记下来，等这次转完再转（不会转出怪角度）。
 * - 视角大小（FOV）和低头角度会根据窗口宽高、每个视角各自算：刚好把这面墙的物件完整塞进画面
 *   （避开箭头按钮和底部名字，见 views.ts 的 SAFE_AREA），物件少的视角镜头就拉得更近。
 *   转身时视野和低头角度跟着平滑过渡。
 * - 手机（mobileView.ts 的 isMobileView）：不用自动算法，用 views.ts 的 MOBILE_CAMERA 写死的镜头位置 /
 *   看向点 / 视野（竖屏、横屏各一套）；竖屏能左右拖着看两边（panBy），双指放大（zoomBy，最多 maxZoom 倍）。
 */
export type TurnDir = 'left' | 'right';

/** 某个视角要看全的东西：整面墙（可以被按钮压住一点）+ 墙上的物件（不能被按钮挡住） */
export interface ViewContent {
  wall: THREE.Box3;
  objects: THREE.Box3[];
}

/** 每个视角站好不动时的镜头：低头角度、视野、站位、在视角朝向上额外转多少（手机镜头看向的点不一定正对墙）、能左右拖多少 */
interface Fit {
  pitch: number;
  fov: number;
  pos: THREE.Vector3;
  yawOff: number;
  pan: number;
}

/** 要看全的东西在上下左右各占多大角度（弧度，已经算上视差的晃动） */
interface Extent {
  side: number;
  up: number;
  down: number;
}

const DEG = THREE.MathUtils.DEG2RAD;

export class ViewController {
  /** 当前视角在 VIEWS 里的序号 */
  index = START_VIEW;

  /** 相机朝向（弧度）。一直累加不取模，这样每次都沿着按的方向转，不会绕远路。 */
  private yaw = VIEWS[START_VIEW].yaw * DEG;
  /** 当前低头角度（弧度）。转身时在两个视角的数值之间过渡 */
  private pitch = typeof CAMERA.pitch === 'number' ? CAMERA.pitch * DEG : 0;
  /** 每个视角站好不动时的低头角度和视野（按屏幕大小算出来） */
  private fits: Fit[] = VIEWS.map((v) => ({ pitch: this.pitch, fov: 60, pos: eyeFor(v), yawOff: 0, pan: 0 }));
  /** 手机镜头：在视角朝向上额外转的角度（弧度，转身时跟着过渡） */
  private yawOff = 0;
  /** 手机：手指拖动带来的左右 / 上下偏转（弧度）和双指放大倍数（1 = 默认） */
  private panX = 0;
  private panY = 0;
  private zoom = 1;
  /** 现在是不是手机镜头（屏幕大小变了时重新判断） */
  mobile = false;
  private turning = false;
  private queued: TurnDir | null = null;
  private lastSize = '';
  /** 相机站的位置（转身时在两个视角的站位之间移动） */
  private pos = eyeFor(VIEWS[START_VIEW]);
  /** 当前视野（度） */
  private fov = 60;
  /** 暂停时（聚焦某个物件期间）不再控制相机，交给聚焦流程 */
  private paused = false;
  private content: Partial<Record<string, ViewContent>> = {};
  private readonly listeners = new Set<(index: number) => void>();

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly parallax: Parallax,
  ) {}

  /** 进入飞船时调用：把相机放到房间中间 */
  place(): void {
    this.syncSize();
    this.snapToFit();
    this.pos = this.fits[this.index].pos.clone();
    this.camera.position.copy(this.pos);
    this.camera.rotation.set(this.pitch, this.yaw + this.yawOff, 0);
    this.lastSize = ''; // 强制重新算一次视野
  }

  /** 告诉相机每个视角要看全哪些东西（按视角 id 给出），之后会按它们来算视野 */
  setContent(content: Partial<Record<string, ViewContent>>): void {
    this.content = content;
    this.lastSize = '';
  }

  /** 当前视角（也是当前对着的那面墙） */
  get current() {
    return VIEWS[this.index];
  }

  /** 是否正在转身 */
  get isTurning(): boolean {
    return this.turning;
  }

  /** 暂停：聚焦物件期间由聚焦流程接管相机 */
  pause(): void {
    this.paused = true;
    this.queued = null;
  }

  /** 恢复：回到四视角模式，视差从“正中”重新缓动，不会跳一下 */
  resume(): void {
    this.paused = false;
    this.parallax.reset();
    this.syncSize();
    this.snapToFit();
    this.pos.copy(this.fits[this.index].pos);
    this.clampPan();
    this.applyFov();
  }

  /**
   * 当前视角“站好不动”时相机应该在的位置、朝向和视野（不含视差）。
   * 从物件返回时就退回到这里，所以来回多少次都不会越来越偏。
   */
  restPose(): { position: THREE.Vector3; quaternion: THREE.Quaternion; fov: number } {
    if (this.syncSize()) this.clampPan();
    const fit = this.fits[this.index];
    // 手机上拖过 / 放大过：退回到拖好的那个位置（不弹回默认）
    return {
      position: fit.pos.clone(),
      quaternion: new THREE.Quaternion().setFromEuler(
        new THREE.Euler(fit.pitch + this.panY, this.yaw + fit.yawOff + this.panX, 0, 'YXZ'),
      ),
      fov: zoomedFov(fit.fov, this.zoom),
    };
  }

  // ------------------------------------------------------------ 手机：拖动看两边 + 双指放大

  /** 现在能不能拖 / 缩放（手机镜头、没在转身、没在聚焦） */
  get canPan(): boolean {
    return this.mobile && !this.paused && !this.turning;
  }

  /** 手指拖了 dx、dy 像素：画面跟着手指走（往右拖 = 看左边），拖到边界就停 */
  panBy(dx: number, dy: number): void {
    if (!this.canPan) return;
    const perPx = (2 * Math.tan(zoomedFov(this.fov, this.zoom) * DEG * 0.5)) / window.innerHeight;
    this.panX += Math.atan(dx * perPx);
    this.panY += Math.atan(dy * perPx);
    this.clampPan();
  }

  /** 双指缩放：factor > 1 放大。最多 MOBILE_CAMERA.maxZoom 倍，不能比默认还远；松手不弹回 */
  zoomBy(factor: number): void {
    if (!this.canPan || !Number.isFinite(factor)) return;
    this.zoom = THREE.MathUtils.clamp(this.zoom * factor, 1, MOBILE_CAMERA.maxZoom);
    this.clampPan();
    this.applyFov();
  }

  /** 拖动的边界：竖屏能左右拖 pan 度；放大以后，多出来的那圈（默认画面里被放大挤出去的部分）也能拖着看 */
  private clampPan(): void {
    const fit = this.fits[this.index];
    if (!this.mobile) {
      this.panX = this.panY = 0;
      this.zoom = 1;
      return;
    }
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const half = (fov: number) => Math.atan(Math.tan(fov * DEG * 0.5));
    const halfH = (fov: number) => Math.atan(Math.tan(fov * DEG * 0.5) * aspect);
    const zf = zoomedFov(fit.fov, this.zoom);
    const limX = fit.pan + Math.max(0, halfH(fit.fov) - halfH(zf));
    const limY = Math.max(0, half(fit.fov) - half(zf));
    this.panX = THREE.MathUtils.clamp(this.panX, -limX, limX);
    this.panY = THREE.MathUtils.clamp(this.panY, -limY, limY);
  }

  /** 调试面板改了手机镜头数值：马上按新数值重新摆 */
  refit(): void {
    this.lastSize = '';
    if (this.syncSize() && !this.paused && !this.turning) {
      this.snapToFit();
      this.pos.copy(this.fits[this.index].pos);
      this.clampPan();
      this.applyFov();
    }
  }

  /** 视角切换时通知（用来更新底部的名字和小圆点） */
  onChange(cb: (index: number) => void): void {
    this.listeners.add(cb);
  }

  turn(dir: TurnDir): void {
    if (this.paused) return;
    if (this.turning) {
      this.queued = dir; // 记住最后一次按键，转完再响应
      return;
    }
    const n = VIEWS.length;
    const next = (this.index + (dir === 'right' ? 1 : -1) + n) % n;

    // 算出要转多少度：向右转一定是顺时针（角度变小），向左一定是逆时针
    let delta = (VIEWS[next].yaw - VIEWS[this.index].yaw) % 360;
    if (dir === 'right' && delta > 0) delta -= 360;
    if (dir === 'left' && delta < 0) delta += 360;

    this.index = next;
    this.listeners.forEach((cb) => cb(next));
    this.turning = true;
    this.movePos(next, TURN.duration);
    gsap.to(this, {
      yaw: this.yaw + delta * DEG,
      pitch: this.fits[next].pitch,
      fov: this.fits[next].fov,
      ...this.turnExtras(next),
      duration: TURN.duration,
      ease: TURN.ease,
      onUpdate: () => {
        if (!this.paused) this.applyFov();
      },
      onComplete: () => {
        this.turning = false;
        const q = this.queued;
        this.queued = null;
        if (q) this.turn(q);
      },
    });
  }

  /** 直接转到某个视角（剧情用：比如自动转到右墙）。走最短的方向，转完时 resolve；已经在那就马上 resolve */
  turnTo(id: ViewConfig['id']): Promise<void> {
    const next = VIEWS.findIndex((v) => v.id === id);
    if (next < 0 || (next === this.index && !this.turning)) return Promise.resolve();
    return new Promise((resolve) => {
      const go = () => {
        if (next === this.index) return resolve();
        let delta = (VIEWS[next].yaw - VIEWS[this.index].yaw) % 360;
        if (delta > 180) delta -= 360;
        if (delta < -180) delta += 360;
        this.index = next;
        this.listeners.forEach((cb) => cb(next));
        this.turning = true;
        this.queued = null;
        const duration = TURN.duration * Math.max(1, Math.abs(delta) / 90) * 0.85;
        this.movePos(next, duration);
        gsap.to(this, {
          yaw: this.yaw + delta * DEG,
          pitch: this.fits[next].pitch,
          fov: this.fits[next].fov,
          ...this.turnExtras(next),
          duration,
          ease: TURN.ease,
          onUpdate: () => {
            if (!this.paused) this.applyFov();
          },
          onComplete: () => {
            this.turning = false;
            resolve();
          },
        });
      };
      if (this.turning) {
        // 正在转：等这一下转完再转过去
        const wait = () => (this.turning ? requestAnimationFrame(wait) : go());
        requestAnimationFrame(wait);
      } else go();
    });
  }

  /** 转身时一起过渡的：手机镜头的额外转角回到下一个视角的值，拖动和放大慢慢归零 */
  private turnExtras(next: number): Record<string, number> {
    return { yawOff: this.fits[next].yawOff, panX: 0, panY: 0, zoom: 1 };
  }

  /** 每帧调用 */
  update(dt: number): void {
    if (this.syncSize() && !this.paused && !this.turning) {
      this.snapToFit();
      this.pos.copy(this.fits[this.index].pos);
      this.clampPan();
      this.applyFov();
    }
    if (!this.paused) {
      this.camera.position.copy(this.pos);
      this.parallax.apply(this.camera, dt, this.yaw + this.yawOff + this.panX, this.pitch + this.panY);
    }
  }

  /** 转身时，站位从现在的位置平滑走到下一个视角的站位 */
  private movePos(next: number, duration: number): void {
    const to = this.fits[next].pos;
    gsap.to(this.pos, { x: to.x, y: to.y, z: to.z, duration, ease: TURN.ease, overwrite: true });
  }

  /** 屏幕大小变了就重新算视野；返回是否变了 */
  private syncSize(): boolean {
    const size = `${window.innerWidth}x${window.innerHeight}`;
    if (size === this.lastSize) return false;
    this.lastSize = size;
    this.fitView();
    return true;
  }

  /** 直接用当前视角算好的数值（不过渡） */
  private snapToFit(): void {
    this.pitch = this.fits[this.index].pitch;
    this.fov = this.fits[this.index].fov;
    this.yawOff = this.fits[this.index].yawOff;
  }

  private applyFov(): void {
    this.camera.fov = zoomedFov(this.fov, this.zoom);
    this.camera.updateProjectionMatrix();
  }

  /**
   * 根据屏幕大小，给每个视角各算一套视野和低头角度：
   * 这面墙的物件必须落在按钮和底部名字以外的区域，墙中间那一段要在画面里。
   * 低头角度为 'auto' 时，会试一遍不同角度，挑视野最小（物件显得最大、画面最不变形）的那个。
   * 视野不超过 CAMERA.maxFov，避免手机竖屏时画面严重变形。
   */
  private fitView(): void {
    this.mobile = isMobileView();
    if (this.mobile) {
      this.fits = VIEWS.map((view) => mobileFit(view));
      return;
    }
    this.fits = VIEWS.map((view) => {
      let best = { tan: Infinity, pitch: typeof CAMERA.pitch === 'number' ? CAMERA.pitch * DEG : 0 };
      if (CAMERA.pitch === 'auto') {
        for (let deg = -20; deg <= 5; deg += 0.5) {
          const tan = this.tanNeeded(view, deg * DEG);
          if (tan < best.tan) best = { tan, pitch: deg * DEG };
        }
      } else {
        best.tan = this.tanNeeded(view, best.pitch);
      }
      const fov = 2 * Math.atan(best.tan * CAMERA.fitMargin) * THREE.MathUtils.RAD2DEG;
      return { pitch: best.pitch, fov: Math.min(fov, CAMERA.maxFov), pos: eyeFor(view), yawOff: 0, pan: 0 };
    });
  }

  /** 某个视角、低头 pitch 弧度时，装下要看的东西需要的 tan(竖直半视角) */
  private tanNeeded(view: (typeof VIEWS)[number], pitch: number): number {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const aspect = this.camera.aspect;
    const usable = (px: number, total: number) => Math.max(0.2, 1 - (2 * px) / total);
    const eye = eyeFor(view);
    // 这个视角下相机的“反向”变换：把世界里的点换成相机眼里的坐标
    const toCam = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(pitch, view.yaw * DEG, 0, 'YXZ'))
      .setPosition(eye)
      .invert();

    let tan = 0;
    const need = (ext: Extent, top: number, bottom: number, side: number) => {
      tan = Math.max(tan, Math.tan(ext.up) / top, Math.tan(ext.down) / bottom, Math.tan(ext.side) / side / aspect);
    };
    const c = this.content[view.id];
    // 墙中间那一段：在画面里就行（边缘被按钮压住一点没关系）
    need(c ? measure([c.wall], toCam) : wallOnlyExtent(pitch), 1, 1, 1);
    // 物件：必须落在按钮和底部名字以外的区域
    if (c?.objects.length) {
      const k = CAMERA.objectFit;
      const core = c.objects.map((b) => {
        const center = b.getCenter(new THREE.Vector3());
        const half = b.getSize(new THREE.Vector3()).multiplyScalar(k / 2);
        return new THREE.Box3(center.clone().sub(half), center.clone().add(half));
      });
      need(measure(core, toCam), usable(SAFE_AREA.top, H), usable(SAFE_AREA.bottom, H), usable(SAFE_AREA.side, W));
    }
    return tan;
  }
}

/** 某个视角相机站的位置：从房间正中朝这面墙走近 CAMERA.step 米 */
export function eyeFor(view: ViewConfig): THREE.Vector3 {
  const d = CAMERA.step[view.id] ?? 0;
  const yaw = view.yaw * DEG;
  // yaw = 0 面向 -Z（前墙），yaw = 90 面向 -X（左墙）
  return new THREE.Vector3(-Math.sin(yaw) * d, CAMERA.eyeHeight, -Math.cos(yaw) * d);
}

/** 放大 zoom 倍以后的竖直视野（度） */
function zoomedFov(fov: number, zoom: number): number {
  if (zoom === 1) return fov;
  return 2 * Math.atan(Math.tan(fov * DEG * 0.5) / zoom) * THREE.MathUtils.RAD2DEG;
}

/** 手机镜头：按 views.ts 的 MOBILE_CAMERA（当前屏幕方向那一套）算站位、朝向和视野 */
function mobileFit(view: ViewConfig): Fit {
  const shot = mobileShot(view.id);
  const pos = new THREE.Vector3(...shot.pos);
  const dir = new THREE.Vector3(...shot.look).sub(pos);
  if (dir.lengthSq() < 1e-6) dir.set(-Math.sin(view.yaw * DEG), 0, -Math.cos(view.yaw * DEG));
  // yaw：0 = 看 -Z，90 = 看 -X。算出看向点的方向，再减去视角本来的朝向（取 -180 ~ 180 度之间）
  const yaw = Math.atan2(-dir.x, -dir.z);
  let off = yaw - view.yaw * DEG;
  off = Math.atan2(Math.sin(off), Math.cos(off));
  const pitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
  return { pitch, fov: THREE.MathUtils.clamp(shot.fov, 20, 110), pos, yawOff: off, pan: Math.max(0, shot.pan) * DEG };
}

/** 还没给物件范围时的保底：只按整面墙算 */
function wallOnlyExtent(pitch: number): Extent {
  const dist = Math.min(ROOM.width, ROOM.depth) / 2;
  const wobble = PARALLAX_DEG * DEG;
  return {
    side: Math.atan(Math.max(ROOM.width, ROOM.depth) / 2 / dist) + wobble,
    up: Math.atan((ROOM.height - CAMERA.eyeHeight) / dist) - pitch + wobble,
    down: Math.atan(CAMERA.eyeHeight / dist) + pitch + wobble,
  };
}

/** 量一组范围框在相机眼里上下左右各占多大角度（再加上视差的晃动幅度） */
function measure(boxes: THREE.Box3[], toCam: THREE.Matrix4): Extent {
  const ext = { side: 0, up: 0, down: 0 };
  const corner = new THREE.Vector3();
  for (const box of boxes) {
    for (let i = 0; i < 8; i++) {
      corner
        .set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
        .applyMatrix4(toCam);
      const ahead = -corner.z;
      if (ahead < 0.05) continue; // 在相机身后的点不管
      ext.side = Math.max(ext.side, Math.atan(Math.abs(corner.x) / ahead));
      const v = Math.atan(corner.y / ahead);
      ext.up = Math.max(ext.up, v);
      ext.down = Math.max(ext.down, -v);
    }
  }
  const wobble = PARALLAX_DEG * DEG;
  return { side: ext.side + wobble, up: ext.up + wobble, down: ext.down + wobble };
}
