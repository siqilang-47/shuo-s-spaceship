import type { Photo } from './photos';

/**
 * 照片大图（展示层里）：一张大照片，下面是剧名和日期，左右按钮 / 键盘 ← → / 手指左右滑可以翻到别的照片。
 * 点 × 或者点照片外面的空白处关掉，回到照片墙。
 */
export class PhotoViewer {
  private readonly el = document.createElement('div');
  private readonly img = document.createElement('img');
  private readonly caption = document.createElement('p');
  private readonly count = document.createElement('span');
  private readonly abort = new AbortController();
  private touchX: number | null = null;

  constructor(
    parent: HTMLElement,
    private readonly photos: Photo[],
    private index: number,
    private readonly onClose: () => void,
  ) {
    const signal = this.abort.signal;
    this.el.className = 'pw-viewer';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', '照片大图');
    const figure = document.createElement('figure');
    figure.className = 'pw-figure';
    this.img.decoding = 'async';
    this.caption.className = 'pw-caption';
    this.count.className = 'pw-count';
    figure.append(this.img, this.caption);

    const prev = button('pw-nav pw-prev', '上一张', 'M15 5l-7 7 7 7');
    const next = button('pw-nav pw-next', '下一张', 'M9 5l7 7-7 7');
    const close = button('pw-close', '关闭大图', 'M6 6l12 12M18 6L6 18');
    this.el.append(figure, prev, next, close, this.count);
    parent.appendChild(this.el);

    prev.addEventListener('click', () => this.go(-1), { signal });
    next.addEventListener('click', () => this.go(1), { signal });
    close.addEventListener('click', () => this.close(), { signal });
    this.el.addEventListener('click', (e) => e.target === this.el && this.close(), { signal });
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowLeft') this.go(-1);
        else if (e.key === 'ArrowRight') this.go(1);
      },
      { signal },
    );
    this.el.addEventListener('touchstart', (e) => (this.touchX = e.touches[0]?.clientX ?? null), { passive: true, signal });
    this.el.addEventListener(
      'touchend',
      (e) => {
        const x = e.changedTouches[0]?.clientX;
        if (this.touchX !== null && x !== undefined && Math.abs(x - this.touchX) > 50) this.go(x < this.touchX ? 1 : -1);
        this.touchX = null;
      },
      { passive: true, signal },
    );
    this.show();
    requestAnimationFrame(() => this.el.classList.add('on'));
  }

  close(): void {
    this.abort.abort();
    this.el.classList.remove('on');
    window.setTimeout(() => this.el.remove(), 250);
    this.onClose();
  }

  private go(dir: number): void {
    const n = this.photos.length;
    this.index = (this.index + dir + n) % n;
    this.show();
  }

  private show(): void {
    const p = this.photos[this.index];
    this.img.src = p.url;
    this.img.alt = p.show;
    this.caption.textContent = [p.show, p.dateText].filter(Boolean).join(' · ');
    this.count.textContent = `${this.index + 1} / ${this.photos.length}`;
    this.img.classList.remove('pw-in');
    void this.img.offsetWidth;
    this.img.classList.add('pw-in');
  }
}

function button(className: string, label: string, path: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.setAttribute('aria-label', label);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  return b;
}
