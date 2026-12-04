import gsap from 'gsap';
import { coverPoint, prefersReducedMotion, viewportSize } from './cover';
import { ART, COLORS, INTRO, WINDOW_ZOOM } from './layout';
import { artUrl, preloadImage } from './preload';
import texts from './texts.json';

/**
 * 开场页：背景图 + 视差 + 闪烁小星星 + 标题 + 提示语，
 * 以及点击后「推进圆窗」的转场。
 */
const SPARKLE_PATH = 'M12 0C13 7.5 16.5 11 24 12C16.5 13 13 16.5 12 24C11 16.5 7.5 13 0 12C7.5 11 11 7.5 12 0Z';
const sparkleSvg = (cls: string) =>
  `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${SPARKLE_PATH}"/></svg>`;

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

export class IntroView {
  private readonly root = $('#intro');
  private readonly zoom = $('.intro-zoom');
  private readonly parallaxLayer = $('.intro-parallax');
  private readonly bg = $('.intro-bg');
  private readonly twinkles = $('.intro-twinkles');
  private readonly copy = $('.intro-copy');
  private readonly title = $('.intro-title');
  private readonly hint = $('.intro-hint');
  private readonly glow = $('.intro-glow');

  private readonly reduced = prefersReducedMotion();
  private target = { x: 0, y: 0 };
  private offset = { x: 0, y: 0 };
  private parallaxOn = !this.reduced;
  private rafId = 0;
  private lastT = 0;
  private stars: Array<{ el: HTMLElement; x: number; y: number }> = [];
  private continueBtn: HTMLButtonElement | null = null;
  private onContinue: (() => void) | null = null;

  constructor() {
    this.applyStyleConstants();
    this.buildText();
    this.buildTwinkles();
    this.bg.style.backgroundImage = `url("${artUrl(ART.introBg)}")`;

    window.addEventListener('resize', () => this.layoutTwinkles());
    this.applyBgPosition();
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return; // 手机不做视差
      this.target.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.target.y = (e.clientY / window.innerHeight) * 2 - 1;
    });
  }

  /** 等背景图和字体准备好，再淡入开场页（避免白屏和字体闪变） */
  async show(): Promise<void> {
    const fontsReady = Promise.all([
      document.fonts.load(`400 40px "Gochi Hand"`),
      document.fonts.load(`500 16px "LXGW WenKai Intro"`, texts.hint),
    ]).catch(() => undefined);
    const timeout = new Promise((r) => setTimeout(r, 2500)); // 字体太慢就不等了
    await Promise.all([preloadImage(ART.introBg), Promise.race([fontsReady, timeout])]);

    this.root.hidden = false;
    this.startLoop();

    if (this.reduced) {
      gsap.fromTo(this.root, { opacity: 0 }, { opacity: 1, duration: 0.6 });
      return;
    }
    gsap.fromTo(this.root, { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'power1.out' });
    gsap.fromTo(
      [this.title, this.hint],
      { opacity: 0, y: INTRO.titleRisePx },
      {
        opacity: 1,
        y: 0,
        duration: INTRO.titleRiseTime,
        ease: 'power2.out',
        delay: 0.25,
        stagger: 0.25,
      },
    );
  }

  /** 点开场任意位置（或回车 / 空格）上船；skip = 点的是「继续旅程 →」（跳过推进圆窗动画） */
  onActivate(handler: (skip: boolean) => void): void {
    let done = false;
    const fire = (skip: boolean) => {
      if (done) return;
      done = true;
      window.removeEventListener('keydown', onKey);
      this.root.removeEventListener('click', onClick);
      handler(skip);
    };
    const onClick = () => fire(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') fire(document.activeElement === this.continueBtn);
    };
    this.onContinue = () => fire(true);
    this.root.addEventListener('click', onClick);
    window.addEventListener('keydown', onKey);
  }

  /** 老玩家：标题下方、提示语下面显示「继续旅程 →」，点了跳过开场动画直接上船（第一次来 / 刚重新开始的人不调用） */
  showContinue(label: string): void {
    if (this.continueBtn || this.root.style.pointerEvents === 'none') return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'intro-continue';
    btn.textContent = label;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onContinue?.();
    });
    this.copy.appendChild(btn); // 跟着标题、提示语左对齐
    this.continueBtn = btn;
    window.setTimeout(() => btn.classList.add('on'), 1200); // 等标题浮上来以后再慢慢出现
  }

  /** 跳过开场：不推进圆窗，开场页直接淡出 */
  playSkip(): Promise<void> {
    this.parallaxOn = false;
    this.root.style.pointerEvents = 'none';
    this.continueBtn?.classList.remove('on');
    return new Promise((resolve) => {
      gsap.to(this.root, { opacity: 0, duration: 0.35, ease: 'power1.out', onComplete: resolve });
    });
  }

  /**
   * 推进圆窗：以圆窗为中心放大背景，同时暖光从圆窗扩散铺满屏幕。
   * 结束时整个屏幕是暖光色。减少动态效果时只是简单淡出。
   */
  playEnter(): Promise<void> {
    this.parallaxOn = false;
    this.root.style.pointerEvents = 'none';
    this.continueBtn?.classList.remove('on'); // 「继续旅程」跟着文字一起淡出

    if (this.reduced) {
      return new Promise((resolve) => {
        gsap.to(this.root, { opacity: 0, duration: WINDOW_ZOOM.reducedFade, onComplete: resolve });
      });
    }

    // 圆窗在屏幕上的真实位置（要算上视差的放大和平移）
    const vp = viewportSize();
    const p = this.windowOnScreen();
    this.zoom.style.transformOrigin = `${p.x}px ${p.y}px`;

    // 暖光圆：半径要大到 65% 处（实色部分）也能盖住最远的屏幕角
    const far = Math.max(
      Math.hypot(p.x, p.y),
      Math.hypot(vp.width - p.x, p.y),
      Math.hypot(p.x, vp.height - p.y),
      Math.hypot(vp.width - p.x, vp.height - p.y),
    );
    const radius = far / 0.6;
    Object.assign(this.glow.style, {
      width: `${radius * 2}px`,
      height: `${radius * 2}px`,
      left: `${p.x - radius}px`,
      top: `${p.y - radius}px`,
    });

    return new Promise((resolve) => {
      gsap
        .timeline({ onComplete: resolve })
        .to(this.copy, { opacity: 0, duration: WINDOW_ZOOM.copyFadeOut, ease: 'power1.out' }, 0)
        .to(this.zoom, { scale: WINDOW_ZOOM.scale, duration: WINDOW_ZOOM.duration, ease: 'power2.in' }, 0)
        .fromTo(
          this.glow,
          { scale: 0.02, opacity: 0 },
          {
            scale: 1,
            opacity: 1,
            duration: WINDOW_ZOOM.duration - WINDOW_ZOOM.glowDelay,
            ease: 'power2.in',
          },
          WINDOW_ZOOM.glowDelay,
        );
    });
  }

  hide(): void {
    this.root.hidden = true;
    cancelAnimationFrame(this.rafId);
  }

  /** 圆窗中心此刻在屏幕上的像素位置（测试时也会用到） */
  windowOnScreen(): { x: number; y: number } {
    const vp = viewportSize();
    const base = coverPoint(WINDOW_ZOOM.center, ART.introBgSize, vp, introBgPosition());
    // 视差层以屏幕中心为原点放大 parallaxScale 倍，再平移 offset
    const s = INTRO.parallaxScale;
    return {
      x: vp.width / 2 + (base.x - vp.width / 2) * s + this.offset.x,
      y: vp.height / 2 + (base.y - vp.height / 2) * s + this.offset.y,
    };
  }

  // -------------------------------------------------------------- 内部

  private applyBgPosition(): void {
    const p = introBgPosition();
    this.bg.style.backgroundPosition = `${p.x * 100}% ${p.y * 100}%`;
  }

  private applyStyleConstants(): void {
    const s = document.documentElement.style;
    s.setProperty('--cream', COLORS.cream);
    s.setProperty('--warm', COLORS.warmYellow);
    s.setProperty('--night', COLORS.night);
    s.setProperty('--intro-parallax-scale', String(INTRO.parallaxScale));
    s.setProperty('--title-left', `${INTRO.titleLeft * 100}%`);
    s.setProperty('--title-top', `${INTRO.titleTop * 100}%`);
    s.setProperty('--title-size', INTRO.titleFontSize);
    s.setProperty('--hint-size', INTRO.hintFontSize);
    s.setProperty('--hint-min', String(INTRO.hintOpacity[0]));
    s.setProperty('--hint-max', String(INTRO.hintOpacity[1]));
    s.setProperty('--hint-breath', `${INTRO.hintBreathTime}s`);
    s.setProperty('--twinkle-max', String(INTRO.twinkleMaxOpacity));
    document
      .querySelector('#crayon feDisplacementMap')
      ?.setAttribute('scale', String(INTRO.crayonRoughness));
  }

  private buildText(): void {
    // 「Spaceship」里的 i 上方放一颗暖黄小四角星
    const t = texts.title;
    const i = t.lastIndexOf('i');
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    this.title.innerHTML =
      i < 0
        ? esc(t)
        : `${esc(t.slice(0, i))}<span class="title-i">i${sparkleSvg('title-sparkle')}</span>${esc(t.slice(i + 1))}`;
    this.title.setAttribute('aria-label', t);

    // 呼吸动画放在内层：外层留给进场淡入，两者互不打架
    this.hint.innerHTML = `<span class="hint-breathe">${sparkleSvg('hint-star')}<span>${esc(texts.hint)}</span>${sparkleSvg('hint-star')}</span>`;
  }

  private buildTwinkles(): void {
    const { twinkleArea: a, twinkleAvoid, twinkleCount, twinkleSizePx, twinkleDuration } = INTRO;
    const inAvoid = (x: number, y: number) =>
      twinkleAvoid.some((r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
    const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

    let guard = 0;
    while (this.stars.length < twinkleCount && guard++ < 2000) {
      const x = rand(a.x0, a.x1);
      const y = rand(a.y0, a.y1);
      if (inAvoid(x, y)) continue;
      const el = document.createElement('i');
      const size = rand(twinkleSizePx[0], twinkleSizePx[1]);
      const dur = rand(twinkleDuration[0], twinkleDuration[1]);
      el.style.width = el.style.height = `${size}px`;
      el.style.animationDuration = `${dur}s`;
      el.style.animationDelay = `${-Math.random() * dur}s`;
      this.twinkles.appendChild(el);
      this.stars.push({ el, x, y });
    }
    this.layoutTwinkles();
  }

  /** 星星跟着背景图走：用和背景同样的 cover 换算 */
  private layoutTwinkles(): void {
    this.applyBgPosition();
    const vp = viewportSize();
    for (const s of this.stars) {
      const p = coverPoint(s, ART.introBgSize, vp, introBgPosition());
      s.el.style.left = `${p.x}px`;
      s.el.style.top = `${p.y}px`;
    }
  }

  private startLoop(): void {
    const tick = (t: number) => {
      const dt = this.lastT ? Math.min((t - this.lastT) / 1000, 0.1) : 0;
      this.lastT = t;
      if (!this.reduced) {
        const k = 1 - Math.exp(-dt * INTRO.parallaxEase);
        const tx = this.parallaxOn ? -this.target.x * INTRO.parallaxMaxPx : this.offset.x;
        const ty = this.parallaxOn ? -this.target.y * INTRO.parallaxMaxPx : this.offset.y;
        this.offset.x += (tx - this.offset.x) * k;
        this.offset.y += (ty - this.offset.y) * k;
        this.parallaxLayer.style.transform = `translate3d(${this.offset.x}px, ${this.offset.y}px, 0) scale(${INTRO.parallaxScale})`;
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }
}

/** 当前屏幕用的背景对齐点（竖屏和横屏不同） */
function introBgPosition(): { x: number; y: number } {
  const vp = viewportSize();
  return vp.height > vp.width ? INTRO.bgPositionPortrait : INTRO.bgPosition;
}

/** 开场页显示期间，后台把加载页的三张图下好 */
export function preloadLoadingArt(): Promise<void> {
  return Promise.all([
    preloadImage(ART.loadingBg),
    preloadImage(ART.lights),
    preloadImage(ART.cat),
  ]).then(() => undefined);
}
