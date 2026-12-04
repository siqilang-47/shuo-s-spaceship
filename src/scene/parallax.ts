import * as THREE from 'three';
import { PARALLAX_DEG } from './views';

/**
 * 视差：鼠标位置（或手机倾斜角度）让相机轻微转动，最多 ±3 度，带缓动。
 * 手机陀螺仪在 iOS 上需要用户点击后申请权限，拿不到就安静地忽略。
 */
// 系统开了「减少动态效果」：镜头只跟着晃三分之一
const REDUCED = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const MAX_ANGLE = THREE.MathUtils.degToRad(PARALLAX_DEG) * (REDUCED ? 0.33 : 1); // 角度在 views.ts 里改
const GYRO_RANGE = 25; // 手机倾斜 25 度就到达最大偏移
const EASE = 4; // 数值越大跟得越快

export class Parallax {
  enabled = true;

  /** 目标偏移，范围 -1 ~ 1 */
  private target = { x: 0, y: 0 };
  private current = { x: 0, y: 0 };
  private gyroBase: { beta: number; gamma: number } | null = null;

  constructor() {
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return; // 手指拖动不算，手机用陀螺仪
      this.target.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.target.y = (e.clientY / window.innerHeight) * 2 - 1;
    });
    window.addEventListener('deviceorientation', (e) => this.onOrientation(e));
  }

  /**
   * iOS 13+ 必须在用户点击时调用，才能拿到陀螺仪权限。
   * 失败或被拒绝都没关系，视差就只是不动。
   */
  async requestGyroPermission(): Promise<void> {
    const DOE = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DOE?.requestPermission !== 'function') return;
    try {
      await DOE.requestPermission();
    } catch {
      // 忽略：不支持或用户拒绝
    }
  }

  /** 偏移立即归零（之后再慢慢缓动到鼠标位置），从聚焦态返回时用 */
  reset(): void {
    this.current.x = 0;
    this.current.y = 0;
  }

  /**
   * 把当前的缓动偏移应用到相机上（每帧调用）。
   * baseYaw / basePitch：相机本来的朝向（弧度），视差在它的基础上叠加，所以转身时也照样生效。
   */
  apply(camera: THREE.Camera, dt: number, baseYaw = 0, basePitch = 0): void {
    const k = 1 - Math.exp(-dt * EASE);
    const tx = this.enabled ? this.target.x : 0;
    const ty = this.enabled ? this.target.y : 0;
    this.current.x += (tx - this.current.x) * k;
    this.current.y += (ty - this.current.y) * k;
    camera.rotation.y = baseYaw - this.current.x * MAX_ANGLE;
    camera.rotation.x = basePitch - this.current.y * MAX_ANGLE;
  }

  private onOrientation(e: DeviceOrientationEvent): void {
    if (e.beta == null || e.gamma == null) return;
    // 以第一次读数为“正中”，之后看相对变化
    if (!this.gyroBase) this.gyroBase = { beta: e.beta, gamma: e.gamma };
    const clamp = (v: number) => THREE.MathUtils.clamp(v / GYRO_RANGE, -1, 1);
    this.target.x = clamp(e.gamma - this.gyroBase.gamma);
    this.target.y = clamp(e.beta - this.gyroBase.beta);
  }
}
