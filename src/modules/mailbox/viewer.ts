import gsap from 'gsap';
import { assetUrl } from '../../content/loadContent';
import './mailbox.css';

/**
 * 看信界面（全屏，铺在飞船上面）：
 *   1. 信封停在屏幕中央（和飞过来的 3D 信封同样大小、同一位置交接）→ 封口翻开 → 信纸滑出来 → 信纸放大到屏幕中间
 *   2. 看信：电脑滚轮缩放（右上角 + − 也行），手机双指放大，放大后可拖；多页信左右翻页（按钮 / ← → / 左右滑）
 *   3. 点一下信纸（或背景、×、Esc）= 放下：信纸缩小飞向信箱前面的地上 → 交给 index.ts 在 3D 里落地
 *   「再抽一封」= 放下这封、马上再从信箱抽一封；一轮抽完时换成「没有更多的来信了」。
 * 图片只在打开时才加载；显示这封时预加载它的其他页和下一封的第一页（preload）。
 */

export interface ViewerText {
  again: string;
  empty: string;
  close: string;
  tapHint: string;
  prev: string;
  next: string;
  loading: string;
  missing: string;
}

export interface ViewerOptions {
  pages: string[];
  /** 交接时 3D 信封在屏幕上的宽度（像素），信封居中 */
  envelopeWidth: number;
  /** 还有没有下一封（决定显示「再抽一封」还是「没有更多的来信了」） */
  hasMore: boolean;
  text: ViewerText;
  /** 放下信纸时飞向哪里（屏幕坐标，信箱前面的地上） */
  dropTarget: () => { x: number; y: number };
  /** 放下动画播完（again = 点的是「再抽一封」） */
  onDropped: (again: boolean) => void;
}

const preloaded = new Map<string, HTMLImageElement>();

/** 提前下载一张信的图片（只下载，不显示） */
export function preload(path: string): void {
  if (!path || preloaded.has(path)) return;
  const img = new Image();
  img.decoding = 'async';
  img.src = assetUrl(path);
  preloaded.set(path, img);
}

/** 加载一张图，最多等 timeout 毫秒；读不到返回 null */
function loadImage(path: string, timeout = 8000): Promise<HTMLImageElement | null> {
  preload(path);
  const img = preloaded.get(path)!;
  if (img.complete && img.naturalWidth) return Promise.resolve(img);
  return new Promise((resolve) => {
    const t = window.setTimeout(() => resolve(null), timeout);
    img.addEventListener('load', () => (window.clearTimeout(t), resolve(img)), { once: true });
    img.addEventListener('error', () => (window.clearTimeout(t), preloaded.delete(path), resolve(null)), { once: true });
  });
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function iconButton(className: string, label: string, svg: string): HTMLButtonElement {
  const b = el('button', className);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.title = label;
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${svg}</svg>`;
  return b;
}

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export class LetterViewer {
  readonly root = el('div', 'mb-view');
  private readonly stage = el('div', 'mb-stage');
  private readonly sheet = el('div', 'mb-sheet');
  private readonly zoomBox = el('div', 'mb-zoom');
  private readonly paper = el('div', 'mb-sheet-paper');
  private readonly img = el('img', 'mb-img');
  private readonly note = el('div', 'mb-note');
  private readonly ui = el('div', 'mb-ui');
  private readonly pageLabel = el('span', 'mb-page');
  private readonly prevBtn: HTMLButtonElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly abort = new AbortController();
  private page = 0;
  private aspect = 4 / 3;
  private ready = false;
  /** 信纸放大到位了（之后窗口大小变了 / 翻页换比例时重新排） */
  private opened = false;
  private closing = false;
  // 缩放 / 拖动
  private scale = 1;
  private x = 0;
  private y = 0;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinch: { dist: number; scale: number } | null = null;
  private gesture = { x0: 0, y0: 0, t0: 0, moved: false, multi: false };

  constructor(private readonly opt: ViewerOptions) {
    const t = opt.text;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', '来信');
    this.img.alt = '来信';
    this.img.draggable = false;
    this.zoomBox.append(this.paper, this.img);
    this.sheet.append(this.zoomBox);
    this.stage.append(this.sheet, this.note);

    const close = iconButton('mb-btn mb-close', t.close, '<path d="M6 6l12 12M18 6L6 18"/>');
    const minus = iconButton('mb-btn', '缩小', '<path d="M6 12h12"/>');
    const plus = iconButton('mb-btn', '放大', '<path d="M6 12h12M12 6v12"/>');
    const tools = el('div', 'mb-tools');
    tools.append(minus, plus, close);

    this.prevBtn = iconButton('mb-btn mb-turn', t.prev, '<path d="M15 5l-7 7 7 7"/>');
    this.nextBtn = iconButton('mb-btn mb-turn', t.next, '<path d="M9 5l7 7-7 7"/>');
    const pager = el('div', 'mb-pager');
    pager.append(this.prevBtn, this.pageLabel, this.nextBtn);
    pager.hidden = opt.pages.length < 2;

    const bar = el('div', 'mb-bar');
    let again: HTMLElement;
    if (opt.hasMore) {
      again = el('button', 'mb-again', t.again);
      (again as HTMLButtonElement).type = 'button';
    } else {
      again = el('div', 'mb-empty', t.empty);
    }
    bar.append(pager, again);
    const hint = el('div', 'mb-hint', t.tapHint);
    this.ui.append(tools, bar, hint);
    this.root.append(this.stage, this.ui);
    document.body.appendChild(this.root);
    requestAnimationFrame(() => this.root.classList.add('on'));

    const signal = this.abort.signal;
    close.addEventListener('click', () => this.drop(false), { signal });
    plus.addEventListener('click', () => this.zoomAt(this.scale * 1.5), { signal });
    minus.addEventListener('click', () => this.zoomAt(this.scale / 1.5), { signal });
    this.prevBtn.addEventListener('click', () => this.turn(-1), { signal });
    this.nextBtn.addEventListener('click', () => this.turn(1), { signal });
    if (opt.hasMore) again.addEventListener('click', () => this.drop(true), { signal });
    this.stage.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (this.ready) this.zoomAt(this.scale * Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
      },
      { passive: false, signal },
    );
    this.stage.addEventListener('pointerdown', (e) => this.down(e), { signal });
    window.addEventListener('pointermove', (e) => this.move(e), { signal });
    window.addEventListener('pointerup', (e) => this.up(e), { signal });
    window.addEventListener('pointercancel', (e) => this.up(e, true), { signal });
    window.addEventListener('resize', () => this.layout(), { signal });
    // 看信时键盘只管看信：Esc 放下、← → 翻页（不让飞船转身）
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') this.drop(false);
        else if (e.key === 'ArrowLeft') this.turn(-1);
        else if (e.key === 'ArrowRight') this.turn(1);
        else return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      { capture: true, signal },
    );

    void this.openEnvelope();
  }

  // ------------------------------------------------------------ 打开信封

  private async openEnvelope(): Promise<void> {
    const first = loadImage(this.opt.pages[0]);
    for (const p of this.opt.pages.slice(1)) preload(p);
    const W = this.opt.envelopeWidth;
    const H = W * (2 / 3);
    const env = el('div', 'mb-env');
    env.style.width = `${W}px`;
    env.style.height = `${H}px`;
    const back = el('div', 'mb-env-back');
    const inner = el('div', 'mb-env-paper');
    const front = el('div', 'mb-env-front');
    const flap = el('div', 'mb-env-flap');
    env.append(back, inner, front, flap);
    this.stage.appendChild(env);

    const fast = reduceMotion();
    const tl = gsap.timeline();
    tl.to(flap, { rotateX: 180, duration: fast ? 0.01 : 0.45, ease: 'power2.inOut' });
    tl.set(flap, { zIndex: 0 }, fast ? 0 : 0.22);
    tl.to(inner, { yPercent: -78, duration: fast ? 0.01 : 0.55, ease: 'power2.out' }, '>-0.05');
    await tl.then();

    // 拿到图片大小再算信纸最后多大（一般飞过来时已经下好了；没下好就先按 4:3 放大，边等边显示「展开中」）
    let img = await Promise.race([first, new Promise<null | undefined>((r) => window.setTimeout(() => r(undefined), 600))]);
    if (img === undefined) {
      this.note.textContent = this.opt.text.loading;
      img = await first;
      this.note.textContent = '';
    }
    if (this.closing) return;

    // 信纸从信封里的位置接过来，放大到屏幕中间；信封往下淡出
    const r = inner.getBoundingClientRect();
    if (img) this.aspect = img.naturalWidth / img.naturalHeight;
    Object.assign(this.sheet.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    this.sheet.classList.add('on');
    // 处理后的信图片四周带深蓝底，信纸在中间：小米白纸先填满，放大时撑到图片里信纸那么大
    gsap.set(this.paper, { top: '0%', left: '0%', right: '0%', bottom: '0%' });
    inner.style.visibility = 'hidden';
    gsap.to(env, { y: H * 0.6, opacity: 0, duration: fast ? 0.01 : 0.45, ease: 'power2.in', onComplete: () => env.remove() });
    const to = this.targetRect();
    gsap.to(this.paper, { top: '9%', left: '9%', right: '9%', bottom: '9%', duration: fast ? 0.01 : 0.65, ease: 'power3.out' });
    await gsap.to(this.sheet, { left: to.left, top: to.top, width: to.width, height: to.height, duration: fast ? 0.01 : 0.65, ease: 'power3.out' }).then();
    if (this.closing) return;
    this.opened = true;
    this.showPage(0, img);
    this.ready = true;
    this.root.classList.add('ready');
  }

  /** 信纸（整张图）在屏幕上的位置：留出上下按钮的地方，按图片比例尽量大 */
  private targetRect(): { left: number; top: number; width: number; height: number } {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const padX = vw < 640 ? 8 : 40;
    const padTop = vw < 640 ? 64 : 70;
    const padBottom = vw < 640 ? 128 : 120;
    const maxW = Math.min(vw - padX * 2, 1100);
    const maxH = vh - padTop - padBottom;
    let w = maxW;
    let h = w / this.aspect;
    if (h > maxH) {
      h = maxH;
      w = h * this.aspect;
    }
    return { left: (vw - w) / 2, top: padTop + (maxH - h) / 2, width: w, height: h };
  }

  private layout(): void {
    if (!this.opened || this.closing) return;
    const r = this.targetRect();
    Object.assign(this.sheet.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    this.zoomAt(this.scale);
  }

  // ------------------------------------------------------------ 翻页

  private showPage(n: number, img: HTMLImageElement | null): void {
    this.page = n;
    const total = this.opt.pages.length;
    this.pageLabel.textContent = `${n + 1} / ${total}`;
    this.prevBtn.disabled = n === 0;
    this.nextBtn.disabled = n === total - 1;
    if (img) {
      this.img.src = img.src;
      this.aspect = img.naturalWidth / img.naturalHeight;
      this.note.textContent = '';
      this.sheet.classList.remove('missing');
    } else {
      this.img.removeAttribute('src');
      this.note.textContent = this.opt.text.missing;
      this.sheet.classList.add('missing');
    }
    this.img.classList.remove('on');
    requestAnimationFrame(() => this.img.classList.add('on'));
    this.layout();
  }

  private async turn(dir: number): Promise<void> {
    if (!this.ready || this.closing) return;
    const n = this.page + dir;
    if (n < 0 || n >= this.opt.pages.length) return;
    this.scale = 1;
    this.x = this.y = 0;
    this.applyZoom();
    const out = dir > 0 ? -40 : 40;
    this.ready = false;
    await gsap.to(this.sheet, { x: out, opacity: 0, duration: 0.18, ease: 'power1.in' }).then();
    const img = await loadImage(this.opt.pages[n]);
    if (this.closing) return;
    this.showPage(n, img);
    this.ready = true;
    gsap.fromTo(this.sheet, { x: -out, opacity: 0 }, { x: 0, opacity: 1, duration: 0.25, ease: 'power2.out' });
  }

  // ------------------------------------------------------------ 放下

  /** 放下信纸：缩小飞向地上，界面淡出 */
  drop(again: boolean): void {
    if (this.closing) return;
    this.closing = true;
    this.root.classList.remove('ready');
    this.root.classList.add('closing');
    const r = this.sheet.getBoundingClientRect();
    const p = this.opt.dropTarget();
    const fast = reduceMotion();
    gsap.killTweensOf([this.sheet, this.paper]);
    gsap.set(this.sheet, { opacity: 1 });
    gsap.to(this.sheet, {
      x: p.x - (r.left + r.width / 2),
      y: p.y - (r.top + r.height / 2),
      scale: 0.06,
      rotate: (Math.random() - 0.5) * 40,
      opacity: 0.2,
      duration: fast ? 0.01 : 0.5,
      ease: 'power2.in',
      onComplete: () => {
        this.destroy();
        this.opt.onDropped(again);
      },
    });
  }

  /** 马上拆掉（剧情开始时之类），不播动画 */
  destroy(): void {
    this.closing = true;
    this.abort.abort();
    gsap.killTweensOf(this.root.querySelectorAll('*'));
    this.root.classList.remove('on');
    window.setTimeout(() => this.root.remove(), 280);
  }

  // ------------------------------------------------------------ 缩放 / 拖动 / 点一下

  private down(e: PointerEvent): void {
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) {
      this.gesture = { x0: e.clientX, y0: e.clientY, t0: performance.now(), moved: false, multi: false };
    }
    if (this.pointers.size === 2) {
      this.gesture.multi = true;
      const [a, b] = [...this.pointers.values()];
      this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: this.scale };
    }
  }

  private move(e: PointerEvent): void {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (Math.hypot(e.clientX - this.gesture.x0, e.clientY - this.gesture.y0) > 8) this.gesture.moved = true;
    if (!this.ready) return;
    if (this.pinch && this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.zoomAt((this.pinch.scale * Math.hypot(a.x - b.x, a.y - b.y)) / this.pinch.dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (this.scale > 1.01) {
      this.x += dx;
      this.y += dy;
      this.applyZoom();
    }
  }

  private up(e: PointerEvent, cancelled = false): void {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    if (this.pointers.size > 0 || cancelled || !this.ready) return;
    const g = this.gesture;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    // 没放大时左右滑 = 翻页
    if (!g.multi && this.scale <= 1.01 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      void this.turn(dx < 0 ? 1 : -1);
      return;
    }
    // 点一下（没拖、没双指、没放大）= 放下这封信
    if (!g.multi && !g.moved && performance.now() - g.t0 < 400 && this.scale <= 1.01) this.drop(false);
  }

  /** 以屏幕上 (cx, cy) 为中心缩放到 next 倍（1–4 倍） */
  private zoomAt(next: number, cx?: number, cy?: number): void {
    const r = this.sheet.getBoundingClientRect();
    const ox = (cx ?? r.left + r.width / 2) - (r.left + r.width / 2);
    const oy = (cy ?? r.top + r.height / 2) - (r.top + r.height / 2);
    const s = Math.min(4, Math.max(1, next));
    this.x = ox - ((ox - this.x) * s) / this.scale;
    this.y = oy - ((oy - this.y) * s) / this.scale;
    this.scale = s;
    if (s === 1) this.x = this.y = 0;
    this.applyZoom();
  }

  private applyZoom(): void {
    // 别拖得太远：信纸至少有一半还在屏幕里
    const mx = (this.sheet.offsetWidth * this.scale) / 2;
    const my = (this.sheet.offsetHeight * this.scale) / 2;
    this.x = Math.min(mx, Math.max(-mx, this.x));
    this.y = Math.min(my, Math.max(-my, this.y));
    this.zoomBox.style.transform = `translate(${this.x}px, ${this.y}px) scale(${this.scale})`;
    this.root.classList.toggle('is-zoomed', this.scale > 1.01);
  }
}
