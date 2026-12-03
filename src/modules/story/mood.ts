import * as THREE from 'three';
import { setScreenCrack, setScreenNoise, setScreenRed } from '../frog';

/**
 * 全舱红色调（PRD 4.8「渐变」）：三样东西一起变——
 *   红色叠层   盖在 3D 画面上的一层红（四周更浓），界面按钮不受影响
 *   灯光偏红   场景里每盏灯的颜色往红色靠
 *   电视屏幕   小蛙模块的 setScreenRed(0~1)：屏幕和小蛙越来越红
 * 另外负责「偶尔闪一下雪花」和裂纹（setScreenNoise / setScreenCrack）。
 */
const RED = new THREE.Color('#FF2A1F');
/** 红到满时：叠层多浓、灯光往红色靠多少 */
const MAX_OVERLAY = 0.6;
const MAX_LIGHT = 0.6;

interface LitBase {
  light: THREE.Light;
  color: THREE.Color;
  ground?: THREE.Color;
}

export class Mood {
  private readonly overlay: HTMLElement;
  private readonly lights: LitBase[] = [];
  /** 现在红到哪（0~1） */
  private level = 0;
  private tween: { from: number; to: number; start: number; seconds: number } | null = null;
  private crack = 0;
  private crackTween: { from: number; to: number; start: number; seconds: number } | null = null;
  /** 偶尔闪雪花 */
  private flickerOn = false;
  private nextFlicker = 0;
  private flickerUntil = 0;
  /** 警报那几秒：雪花一直闪 */
  private storm = false;
  private frame = 0;

  constructor(scene: THREE.Object3D | null) {
    this.overlay = document.createElement('div');
    this.overlay.className = 'st-red';
    this.overlay.setAttribute('aria-hidden', 'true');
    const stage = document.querySelector('#stage');
    // 紧挨着 3D 画面后面：盖住画面，但在所有界面（按钮、电脑桌面）下面
    if (stage) stage.after(this.overlay);
    else document.body.appendChild(this.overlay);
    scene?.traverse((o) => {
      if (!(o instanceof THREE.Light)) return;
      const ground = o instanceof THREE.HemisphereLight ? o.groundColor.clone() : undefined;
      this.lights.push({ light: o, color: o.color.clone(), ground });
    });
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop);
      this.update(now);
    };
    this.frame = requestAnimationFrame(loop);
  }

  get red(): number {
    return this.level;
  }

  /** 红到 level（0~1），用 seconds 秒慢慢变过去 */
  setRed(level: number, seconds = 1.5): void {
    const to = Math.min(1, Math.max(0, level));
    if (seconds <= 0) {
      this.tween = null;
      this.apply(to);
      return;
    }
    this.tween = { from: this.level, to, start: performance.now(), seconds };
  }

  /** 屏幕裂纹到 amount（0~1），用 seconds 秒 */
  setCrack(amount: number, seconds = 0): void {
    const to = Math.min(1, Math.max(0, amount));
    if (seconds <= 0) {
      this.crackTween = null;
      this.crack = to;
      setScreenCrack(to);
      return;
    }
    this.crackTween = { from: this.crack, to, start: performance.now(), seconds };
  }

  /** 变红阶段：偶尔闪一下雪花（开 / 关） */
  setFlicker(on: boolean): void {
    this.flickerOn = on;
    this.nextFlicker = performance.now() + 2000 + Math.random() * 4000;
    if (!on && !this.storm) setScreenNoise(false);
  }

  /** 警报那几秒：雪花一阵一阵地闪（开 / 关） */
  setStorm(on: boolean): void {
    this.storm = on;
    if (!on) setScreenNoise(false);
  }

  private update(now: number): void {
    if (this.tween) {
      const k = Math.min(1, (now - this.tween.start) / (this.tween.seconds * 1000));
      const e = k * k * (3 - 2 * k);
      this.apply(this.tween.from + (this.tween.to - this.tween.from) * e);
      if (k >= 1) this.tween = null;
    }
    if (this.crackTween) {
      const k = Math.min(1, (now - this.crackTween.start) / (this.crackTween.seconds * 1000));
      this.crack = this.crackTween.from + (this.crackTween.to - this.crackTween.from) * k;
      setScreenCrack(this.crack);
      if (k >= 1) this.crackTween = null;
    }
    if (this.storm) {
      // 大约一半时间是雪花，一阵一阵
      setScreenNoise(Math.floor(now / 160) % 3 !== 0);
    } else if (this.flickerOn) {
      if (this.flickerUntil && now >= this.flickerUntil) {
        this.flickerUntil = 0;
        setScreenNoise(false);
      }
      if (now >= this.nextFlicker) {
        // 闪 0.15~0.4 秒，越红隔得越近
        setScreenNoise(true);
        this.flickerUntil = now + 150 + Math.random() * 250;
        this.nextFlicker = now + (6 - this.level * 3.5) * 1000 * (0.6 + Math.random() * 0.8);
      }
    }
  }

  private apply(level: number): void {
    this.level = level;
    this.overlay.style.opacity = String(level * MAX_OVERLAY);
    this.overlay.hidden = level <= 0.001;
    const k = level * MAX_LIGHT;
    for (const l of this.lights) {
      l.light.color.copy(l.color).lerp(RED, k);
      if (l.ground && l.light instanceof THREE.HemisphereLight) l.light.groundColor.copy(l.ground).lerp(RED, k * 0.7);
    }
    setScreenRed(level);
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.overlay.remove();
  }
}
