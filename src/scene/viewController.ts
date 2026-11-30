import gsap from 'gsap';
import * as THREE from 'three';
import type { Parallax } from './parallax';
import { CAMERA, ROOM, START_VIEW, TURN, VIEWS } from './views';

/**
 * 四视角相机：相机固定在房间正中间（人眼高度），只转方向不移动。
 * - turn('right') 向右转到下一个视角，turn('left') 反过来，首尾循环。
 * - 转身用 GSAP 缓动；转身途中再按，会记下来，等这次转完再转（不会转出怪角度）。
 * - 视角大小（FOV）会根据窗口宽高自动调整，让当前那面墙刚好完整地塞进画面。
 */
export type TurnDir = 'left' | 'right';

const DEG = THREE.MathUtils.DEG2RAD;

export class ViewController {
  /** 当前视角在 VIEWS 里的序号 */
  index = START_VIEW;

  /** 相机朝向（弧度）。一直累加不取模，这样每次都沿着按的方向转，不会绕远路。 */
  private yaw = VIEWS[START_VIEW].yaw * DEG;
  private turning = false;
  private queued: TurnDir | null = null;
  private lastAspect = 0;
  private readonly listeners = new Set<(index: number) => void>();

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly parallax: Parallax,
  ) {}

  /** 进入飞船时调用：把相机放到房间中间 */
  place(): void {
    this.camera.position.set(0, CAMERA.eyeHeight, 0);
    this.camera.rotation.set(0, this.yaw, 0);
    this.lastAspect = 0; // 强制重新算一次视野
  }

  /** 视角切换时通知（用来更新底部的名字和小圆点） */
  onChange(cb: (index: number) => void): void {
    this.listeners.add(cb);
  }

  turn(dir: TurnDir): void {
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
    gsap.to(this, {
      yaw: this.yaw + delta * DEG,
      duration: TURN.duration,
      ease: TURN.ease,
      onComplete: () => {
        this.turning = false;
        const q = this.queued;
        this.queued = null;
        if (q) this.turn(q);
      },
    });
  }

  /** 每帧调用 */
  update(dt: number): void {
    if (this.camera.aspect !== this.lastAspect) this.fitFov();
    this.parallax.apply(this.camera, dt, this.yaw);
  }

  /**
   * 根据屏幕宽高比算视野：既要左右塞下整面墙，也要上下塞下整面墙，
   * 取两者里更大的那个；但不超过 CAMERA.maxFov，避免手机竖屏时画面严重变形。
   */
  private fitFov(): void {
    const aspect = this.camera.aspect;
    // 离相机最近的墙最“占画面”，按它来算
    const dist = Math.min(ROOM.width, ROOM.depth) / 2;
    const halfWallW = Math.max(ROOM.width, ROOM.depth) / 2;
    const tanH = halfWallW / dist; // 左右方向需要的 tan(半角)
    const tanV = Math.max(CAMERA.eyeHeight, ROOM.height - CAMERA.eyeHeight) / dist; // 上下方向
    const tanNeeded = Math.max(tanV, tanH / aspect) * CAMERA.fitMargin;
    const fov = 2 * Math.atan(tanNeeded) * THREE.MathUtils.RAD2DEG;
    this.camera.fov = Math.min(fov, CAMERA.maxFov);
    this.camera.updateProjectionMatrix();
    this.lastAspect = aspect;
  }
}
