/**
 * 通用的多页图片展示（展示层的多页功能）：一张一张按顺序看，像翻纸一样翻页。
 * 不只书桌能用——以后别的模块要“看几张图”，直接 new PageViewer(容器, 图片地址列表) 就行。
 *
 * 操作：左右两侧的按钮、键盘 ← →、手机左右滑动。翻到头再按不会动。
 * 页面上的样式在 desk.css 里（类名都以 page- 开头）。
 */
export class PageViewer {
  readonly root: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly counter: HTMLElement;
  private readonly prevBtn: HTMLButtonElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly pages: HTMLElement[];
  private index = 0;
  private busy = false;
  private readonly abort = new AbortController();
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /**
   * @param urls 图片地址（已经用 assetUrl 转换好的）
   * @param label 给读屏软件看的名字，比如「双城之战手稿」
   */
  constructor(container: HTMLElement, urls: string[], label: string) {
    this.root = el('div', 'page-viewer');
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', label);

    this.stage = el('div', 'page-stage');
    this.pages = urls.map((url, i) => {
      const page = el('div', 'page');
      const img = document.createElement('img');
      img.src = url;
      img.alt = `${label} 第 ${i + 1} 张`;
      img.draggable = false;
      img.decoding = 'async';
      img.addEventListener('error', () => {
        console.warn(`[展示层] 读不到图片：${url}（「${label}」第 ${i + 1} 张）`);
        page.classList.add('is-missing');
        page.textContent = `第 ${i + 1} 张图片暂时读不到`;
      });
      // 第一张图读到以后，按它的比例定纸张大小
      if (i === 0) img.addEventListener('load', () => this.fitStage(img), { once: true });
      page.appendChild(img);
      page.hidden = i !== 0;
      this.stage.appendChild(page);
      return page;
    });

    this.prevBtn = button('page-btn page-prev', '上一张', '<path d="M15 5l-7 7 7 7"/>');
    this.nextBtn = button('page-btn page-next', '下一张', '<path d="M9 5l7 7-7 7"/>');
    this.counter = el('div', 'page-counter');
    this.root.append(this.prevBtn, this.stage, this.nextBtn, this.counter);
    container.appendChild(this.root);

    const signal = this.abort.signal;
    this.prevBtn.addEventListener('click', () => this.go(-1), { signal });
    this.nextBtn.addEventListener('click', () => this.go(1), { signal });
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowRight') this.go(1);
        else if (e.key === 'ArrowLeft') this.go(-1);
      },
      { signal },
    );
    // 手机左右滑动
    let startX: number | null = null;
    this.stage.addEventListener('pointerdown', (e) => (startX = e.clientX), { signal });
    this.stage.addEventListener(
      'pointerup',
      (e) => {
        if (startX === null) return;
        const dx = e.clientX - startX;
        startX = null;
        if (Math.abs(dx) > 40) this.go(dx < 0 ? 1 : -1);
      },
      { signal },
    );
    window.addEventListener('resize', () => this.fitStage(), { signal });
    this.update();
  }

  /** 关掉时调用：解除键盘、滑动的监听 */
  destroy(): void {
    this.abort.abort();
  }

  /** 纸张大小：按图片比例，尽量大，但不超过屏幕（留出返回按钮和底部页码的位置） */
  private ratio = 1160 / 720;
  private fitStage(img?: HTMLImageElement): void {
    if (img?.naturalWidth) this.ratio = img.naturalWidth / img.naturalHeight;
    // 手机竖屏时按钮挪到纸张下面，纸张可以几乎占满宽度
    const narrow = window.innerWidth <= 600;
    const maxW = narrow ? window.innerWidth - 24 : Math.min(window.innerWidth * 0.8, window.innerWidth - 150);
    const maxH = window.innerHeight - (narrow ? 200 : 170);
    const w = Math.max(120, Math.min(maxW, maxH * this.ratio));
    this.stage.style.width = `${w}px`;
    this.stage.style.height = `${w / this.ratio}px`;
  }

  private update(): void {
    this.counter.textContent = `${this.index + 1} / ${this.pages.length}`;
    this.prevBtn.disabled = this.index === 0;
    this.nextBtn.disabled = this.index === this.pages.length - 1;
    const single = this.pages.length < 2;
    this.prevBtn.hidden = this.nextBtn.hidden = this.counter.hidden = single;
    this.fitStage();
  }

  /** 翻页：dir = 1 下一张，-1 上一张 */
  private async go(dir: 1 | -1): Promise<void> {
    const to = this.index + dir;
    if (this.busy || to < 0 || to >= this.pages.length) return;
    this.busy = true;
    const from = this.pages[this.index];
    const next = this.pages[to];
    this.index = to;
    this.update();

    if (this.reduced) {
      // 减少动态效果：直接淡入淡出
      next.hidden = false;
      await Promise.all([fade(from, 1, 0), fade(next, 0, 1)]);
      from.hidden = true;
    } else if (dir === 1) {
      // 下一张：当前这张从左边像纸一样掀起来翻走，露出下面那张
      next.hidden = false;
      next.style.zIndex = '1';
      from.style.zIndex = '2';
      await Promise.all([
        flip(from, [
          { transform: 'rotateY(0deg)', opacity: 1, filter: 'brightness(1)' },
          { transform: 'rotateY(-60deg) translateZ(30px)', opacity: 1, filter: 'brightness(0.92)', offset: 0.55 },
          { transform: 'rotateY(-105deg) translateZ(40px)', opacity: 0, filter: 'brightness(0.8)' },
        ]),
        flip(next, [
          { transform: 'scale(0.97)', filter: 'brightness(0.85)' },
          { transform: 'scale(1)', filter: 'brightness(1)' },
        ]),
      ]);
      from.hidden = true;
    } else {
      // 上一张：上一张纸从左边翻回来盖在上面
      next.hidden = false;
      next.style.zIndex = '2';
      from.style.zIndex = '1';
      await Promise.all([
        flip(next, [
          { transform: 'rotateY(-105deg) translateZ(40px)', opacity: 0, filter: 'brightness(0.8)' },
          { transform: 'rotateY(-60deg) translateZ(30px)', opacity: 1, filter: 'brightness(0.92)', offset: 0.45 },
          { transform: 'rotateY(0deg)', opacity: 1, filter: 'brightness(1)' },
        ]),
        flip(from, [
          { transform: 'scale(1)', filter: 'brightness(1)' },
          { transform: 'scale(0.97)', filter: 'brightness(0.85)' },
        ]),
      ]);
      from.hidden = true;
    }
    from.style.zIndex = next.style.zIndex = '';
    this.busy = false;
  }
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

function button(className: string, label: string, path: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.setAttribute('aria-label', label);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
  return b;
}

function flip(target: HTMLElement, frames: Keyframe[]): Promise<unknown> {
  return target.animate(frames, { duration: 700, easing: 'cubic-bezier(0.45, 0.05, 0.3, 1)' }).finished.catch(() => {});
}

function fade(target: HTMLElement, a: number, b: number): Promise<unknown> {
  return target.animate([{ opacity: a }, { opacity: b }], { duration: 250 }).finished.catch(() => {});
}
