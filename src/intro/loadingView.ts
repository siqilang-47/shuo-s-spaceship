import { prefersReducedMotion, viewportSize } from './cover';
import { ART, LOADING } from './layout';
import {
  BULB_CENTERS,
  BULB_CENTER_Y,
  BULB_HALF_WIDTH,
  CAT_FOOT_Y,
  CAT_IMAGE,
  LIGHTS_IMAGE,
  WIRE_PROFILE,
} from './measurements';
import { artUrl } from './preload';
import texts from './texts.json';

/**
 * 加载页：黑猫沿着星月灯串往右走，走过一颗灯就点亮一颗。
 *
 * 进度从外面传进来（three.js LoadingManager 的真实进度），
 * 这里只负责把它「平滑地」画出来。
 */
export interface LoadingSource {
  /** 真实进度 0~1 */
  progress(): number;
  /** 是否全部加载完（成功或失败都算完） */
  done(): boolean;
}

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const wait = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 进度追赶的最低速度（每秒），避免最后一小段拖得太久 */
const MIN_CATCHUP_SPEED = 0.35;

export class LoadingView {
  private readonly root = $('#loading');
  private readonly bg = $('.loading-bg');
  private readonly lights = $('.lights');
  private readonly lightsOff = $<HTMLImageElement>('.lights-off');
  private readonly lightsOn = $<HTMLImageElement>('.lights-on');
  private readonly cat = $<HTMLImageElement>('.loading-cat');
  private readonly text = $('.loading-text');
  private readonly percent = $('.loading-percent');
  private readonly pops: HTMLElement[] = [];

  private readonly reduced = prefersReducedMotion();
  private geo = { left: 0, top: 0, width: 0, height: 0, catW: 0, catH: 0 };

  /** 当前显示的进度（平滑后） */
  shown = 0;
  private litCount = 0;

  constructor() {
    this.bg.style.backgroundImage = `url("${artUrl(ART.loadingBg)}")`;
    this.bg.style.backgroundPosition = `${LOADING.bgPosition.x * 100}% ${LOADING.bgPosition.y * 100}%`;
    this.lightsOff.src = artUrl(ART.lights);
    this.lightsOn.src = artUrl(ART.lights);
    this.cat.src = artUrl(ART.cat);
    $('.loading-prefix').textContent = texts.loadingPrefix;

    const s = document.documentElement.style;
    s.setProperty('--unlit-filter', LOADING.unlitFilter);
    s.setProperty('--unlit-opacity', String(LOADING.unlitOpacity));
    s.setProperty('--cat-height', LOADING.catHeight);
    s.setProperty('--loading-text-size', LOADING.textFontSize);
    s.setProperty('--loading-text-gap', LOADING.textGapPx);

    this.buildPops();
    this.setLit(0, false);
    window.addEventListener('resize', () => this.layout());
  }

  /** 显示加载页（透明度 0 → 1 由调用方决定动画） */
  mount(): void {
    this.root.hidden = false;
    this.layout();
    this.render(0, 0);
  }

  /**
   * 跑完整个加载流程：猫走完 → 最后一颗灯亮 → 停顿 → 全部闪两下。
   * 返回时可以开始淡出进飞船了。
   */
  async run(source: LoadingSource): Promise<void> {
    const start = performance.now();
    let last = start;
    let walkPhase = 0;
    let motion = 1; // 1 = 正常走路，渐变到 idle 系数 = 原地等
    let lastMoveAt = start;
    let lastMoveValue = 0;
    let lastReal = -1;
    let lastRealChangeAt = start;
    let gaveUp = false;

    await new Promise<void>((resolve) => {
      const tick = (now: number) => {
        const dt = Math.min((now - last) / 1000, 0.1);
        last = now;
        const elapsed = (now - start) / 1000;

        // 真实进度；太久没有任何进展就不等了，免得卡死
        let real = source.done() ? 1 : Math.min(source.progress(), 0.999);
        if (real !== lastReal) {
          lastReal = real;
          lastRealChangeAt = now;
        } else if (!gaveUp && real < 1 && (now - lastRealChangeAt) / 1000 > LOADING.stallTimeout) {
          gaveUp = true;
          console.warn(
            `[加载] 已经 ${LOADING.stallTimeout} 秒没有进展了，可能网络不好。先进入飞船，没加载完的东西之后会再试。`,
          );
        }
        if (gaveUp) real = 1;

        // 目标进度 = 真实进度，但不超过「时间进度」（保证至少显示 minDuration 秒）
        const target = Math.min(real, elapsed / LOADING.minDuration);
        const diff = target - this.shown;
        if (diff > 0) {
          const step = Math.max(diff * (1 - Math.exp(-dt * LOADING.progressEase)), MIN_CATCHUP_SPEED * dt);
          this.shown = Math.min(target, this.shown + step);
        }

        // 是否在「原地等」
        if (this.shown - lastMoveValue > 0.002) {
          lastMoveValue = this.shown;
          lastMoveAt = now;
        }
        const idle = (now - lastMoveAt) / 1000 > LOADING.idleAfter && this.shown < 1;
        motion = lerp(motion, idle ? 0 : 1, 1 - Math.exp(-dt * 4));
        const speed = lerp(LOADING.idleSpeed, 1, motion);
        walkPhase += (dt / LOADING.bobPeriod) * Math.PI * 2 * speed;

        this.render(this.shown, walkPhase, lerp(LOADING.idleAmplitude, 1, motion));

        if (this.shown >= 1) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    // 收尾：最后一颗灯亮了，停一下，然后所有灯一起闪两下
    this.render(1, 0, 0);
    await wait(LOADING.endPause);
    if (!this.reduced) await this.blinkAll();
  }

  /** 加载页淡出 */
  fadeOut(): Promise<void> {
    return this.root
      .animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: LOADING.fadeOut * 1000,
        easing: 'ease-in-out',
        fill: 'forwards',
      })
      .finished.then(() => {
        this.root.hidden = true;
      });
  }

  // -------------------------------------------------------------- 布局

  private layout(): void {
    const vp = viewportSize();
    const portrait = vp.height > vp.width;
    const width = vp.width * (portrait ? LOADING.lightsWidthPortrait : LOADING.lightsWidth);
    const height = (width * LIGHTS_IMAGE.height) / LIGHTS_IMAGE.width;
    const left = (vp.width - width) / 2;
    // 让电线（中间那段）正好在屏幕 wireTop 的高度
    const midWire = WIRE_PROFILE[Math.floor(WIRE_PROFILE.length / 2)];
    const top = vp.height * LOADING.wireTop - midWire * height;

    Object.assign(this.lights.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
    });

    const catH = this.cat.getBoundingClientRect().height || vp.height * 0.16;
    const catW = (catH * CAT_IMAGE.width) / CAT_IMAGE.height;
    this.geo = { left, top, width, height, catW, catH };

    // 进度文字在灯串下方
    this.text.style.top = `${top + height}px`;
  }

  /** 电线在某个横向比例处的高度（占灯串图高度的比例） */
  private wireYAt(ratio: number): number {
    const n = WIRE_PROFILE.length - 1;
    const f = Math.min(Math.max(ratio, 0), 1) * n;
    const i = Math.min(Math.floor(f), n - 1);
    return lerp(WIRE_PROFILE[i], WIRE_PROFILE[i + 1], f - i);
  }

  // -------------------------------------------------------------- 画面

  private render(p: number, walkPhase: number, amplitude = 1): void {
    const g = this.geo;
    const vp = viewportSize();

    // 猫：x = 灯串左端 + 进度 × 灯串宽度；窄屏时不让猫跑出屏幕
    const pathX = g.left + p * g.width;
    const half = g.catW * LOADING.catAnchorX;
    const minX = half + LOADING.catEdgeMarginPx;
    const maxX = vp.width - (g.catW - half) - LOADING.catEdgeMarginPx;
    const catX = Math.min(Math.max(pathX, minX), Math.max(minX, maxX));
    const wireRatio = (catX - g.left) / g.width;
    const wireY = g.top + this.wireYAt(wireRatio) * g.height;
    const catTop = wireY - CAT_FOOT_Y * g.catH + LOADING.catFootSink * g.catH;

    const bob = this.reduced ? 0 : Math.sin(walkPhase) * LOADING.bobPx * amplitude;
    const sway = this.reduced ? 0 : Math.sin(walkPhase / 2) * LOADING.swayDeg * amplitude;
    this.cat.style.transform =
      `translate3d(${catX - half}px, ${catTop + bob}px, 0) rotate(${sway}deg)`;

    // 灯：猫走过（进度超过灯泡中心）就点亮
    let lit = 0;
    while (lit < BULB_CENTERS.length && p >= BULB_CENTERS[lit]) lit++;
    if (p >= 1) lit = BULB_CENTERS.length;
    if (lit !== this.litCount) this.setLit(lit, true);

    this.percent.textContent = `${Math.round(p * 100)}%`;
  }

  /**
   * 点亮前 n 颗灯。裁剪边界吸附到「刚点亮的灯」和「下一颗」的中点，
   * 所以永远不会出现半个灯泡亮的情况。
   */
  private setLit(n: number, animate: boolean): void {
    const prev = this.litCount;
    this.litCount = n;
    const c = BULB_CENTERS;
    const edge = n <= 0 ? 0 : n >= c.length ? 1 : (c[n - 1] + c[n]) / 2;
    this.lightsOn.style.clipPath = `inset(0 ${((1 - edge) * 100).toFixed(3)}% 0 0)`;
    if (animate && !this.reduced) for (let i = prev; i < n; i++) this.pop(i);
  }

  private buildPops(): void {
    const container = $('.bulb-pops');
    const w = BULB_HALF_WIDTH * LOADING.popWidthFactor;
    const wireAvg = WIRE_PROFILE.reduce((a, b) => a + b, 0) / WIRE_PROFILE.length;
    BULB_CENTERS.forEach((cx) => {
      // 一整张亮灯串图，只露出这一颗灯；以挂点为中心放大
      const pop = document.createElement('div');
      pop.className = 'bulb-pop';
      const img = document.createElement('img');
      img.src = artUrl(ART.lights);
      img.alt = '';
      img.style.clipPath = `inset(${(wireAvg * 100).toFixed(2)}% ${((1 - cx - w) * 100).toFixed(3)}% 0 ${((cx - w) * 100).toFixed(3)}%)`;
      img.style.transformOrigin = `${cx * 100}% ${wireAvg * 100}%`;
      const halo = document.createElement('span');
      halo.className = 'bulb-halo';
      halo.style.left = `${cx * 100}%`;
      halo.style.top = `${BULB_CENTER_Y * 100}%`;
      pop.append(img, halo);
      container.appendChild(pop);
      this.pops.push(pop);
    });
  }

  private pop(i: number): void {
    const pop = this.pops[i];
    const [img, halo] = pop.children as unknown as [HTMLElement, HTMLElement];
    const ms = LOADING.popDuration * 1000;
    img.animate(
      [
        { opacity: 1, transform: 'scale(1)', filter: 'brightness(1)' },
        { opacity: 1, transform: `scale(${LOADING.popScale})`, filter: 'brightness(1.35)', offset: 0.4 },
        { opacity: 1, transform: 'scale(1)', filter: 'brightness(1)' },
      ],
      { duration: ms, easing: 'cubic-bezier(.3,1.6,.5,1)' },
    );
    halo.animate(
      [
        { opacity: 0.9, transform: 'translate(-50%, -50%) scale(0.4)' },
        { opacity: 0, transform: 'translate(-50%, -50%) scale(1.6)' },
      ],
      { duration: ms * 1.5, easing: 'ease-out' },
    );
  }

  private async blinkAll(): Promise<void> {
    const t = LOADING.blinkTime * 1000;
    await this.lightsOn
      .animate([{ opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }], {
        duration: t,
        iterations: LOADING.blinkCount,
        easing: 'ease-in-out',
      })
      .finished.catch(() => undefined);
  }
}
