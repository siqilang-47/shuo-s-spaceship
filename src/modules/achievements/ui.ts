/**
 * 成就的界面：
 *   右上角按钮（「重新开始」左边，四角星图标；有新解锁没看过时右上角一个小亮点）
 *   成就面板（点按钮打开：十张卡片，只写名字不写怎么解锁；解锁的亮、没解锁的暗；「已解锁 x / 10」；全解锁后多一个「再看一遍那封信」）
 *   解锁提示（屏幕上方滑下来一张小卡片，3.2 秒后收回；一次解锁好几个合成一张）
 */
export interface AchievementDef {
  id: string;
  name: string;
}

interface Snapshot {
  unlocked: Record<string, number>;
  all: boolean;
}

/** 白色四角星（STYLE 里的墙饰） */
const STAR =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c.6 4.6 2.4 7.3 9.5 9.5-7.1 2.2-8.9 4.9-9.5 9.5-.6-4.6-2.4-7.3-9.5-9.5 7.1-2.2 8.9-4.9 9.5-9.5z"/></svg>';

const fill = (t: string, n: number, total: number) => t.replace('{n}', String(n)).replace('{total}', String(total));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class AchievementUi {
  private readonly btn: HTMLButtonElement;
  private panel: HTMLElement | null = null;
  private lastFocus: HTMLElement | null = null;
  private readonly toasts: HTMLElement;
  private toastQueue: AchievementDef[][] = [];
  private toastBusy = false;

  constructor(
    private readonly list: AchievementDef[],
    private readonly text: Record<string, string>,
    private readonly snapshot: () => Snapshot,
    private readonly onOpenLetter: () => void,
  ) {
    this.btn = el('button', 'ach-toggle');
    this.btn.type = 'button';
    this.btn.innerHTML = `${STAR}<span class="ach-dot" aria-hidden="true"></span>`;
    const tip = el('span', 'ach-tip', text.button);
    tip.setAttribute('aria-hidden', 'true');
    this.btn.appendChild(tip);
    this.btn.setAttribute('aria-label', text.button);
    this.btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openPanel();
    });
    document.body.appendChild(this.btn);
    requestAnimationFrame(() => this.btn.classList.add('on'));

    this.toasts = el('div', 'ach-toasts');
    this.toasts.setAttribute('aria-live', 'polite');
    document.body.appendChild(this.toasts);
  }

  // ---------------------------------------------------------------- 解锁提示

  toast(defs: AchievementDef[]): void {
    this.btn.classList.add('has-new');
    this.refresh();
    // 一次好几个（比如老存档第一次打开）：合成一张，不要一张一张排很久
    this.toastQueue.push(defs);
    if (!this.toastBusy) void this.nextToast();
  }

  private async nextToast(): Promise<void> {
    const defs = this.toastQueue.shift();
    if (!defs) {
      this.toastBusy = false;
      return;
    }
    this.toastBusy = true;
    const card = el('div', 'ach-toast');
    const icon = el('span', 'ach-toast-icon');
    icon.innerHTML = STAR;
    const body = el('div', 'ach-toast-body');
    body.appendChild(el('p', 'ach-toast-label', defs.length > 1 ? `${this.text.toastTitle} × ${defs.length}` : this.text.toastTitle));
    body.appendChild(el('p', 'ach-toast-name', defs.map((d) => d.name).join(' · ')));
    card.append(icon, body);
    card.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openPanel();
    });
    this.toasts.appendChild(card);
    requestAnimationFrame(() => requestAnimationFrame(() => card.classList.add('on')));
    await wait(3200 + (defs.length > 1 ? 1200 : 0));
    card.classList.remove('on');
    await wait(450);
    card.remove();
    void this.nextToast();
  }

  // ---------------------------------------------------------------- 面板

  refresh(): void {
    if (this.panel) this.fillPanel(this.panel);
  }

  openPanel(): void {
    if (this.panel) return;
    this.btn.classList.remove('has-new');
    this.lastFocus = document.activeElement as HTMLElement | null;
    const wrap = el('div', 'ach-dialog');
    for (const type of ['click', 'pointerdown', 'pointerup', 'wheel'] as const) {
      wrap.addEventListener(type, (e) => e.stopPropagation());
    }
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) this.closePanel();
    });
    this.fillPanel(wrap);
    document.body.appendChild(wrap);
    this.panel = wrap;
    window.addEventListener('keydown', this.onKey, true);
    requestAnimationFrame(() => wrap.classList.add('on'));
    wrap.querySelector<HTMLButtonElement>('.ach-close')?.focus();
  }

  private fillPanel(wrap: HTMLElement): void {
    const snap = this.snapshot();
    const n = this.list.filter((a) => a.id in snap.unlocked).length;
    wrap.replaceChildren();
    const card = el('div', 'ach-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', this.text.title);

    const head = el('div', 'ach-head');
    head.appendChild(el('h2', 'ach-title', this.text.title));
    head.appendChild(el('p', 'ach-progress', fill(this.text.progress, n, this.list.length)));
    const close = el('button', 'ach-close');
    close.type = 'button';
    close.setAttribute('aria-label', this.text.close);
    close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    close.addEventListener('click', () => this.closePanel());
    head.appendChild(close);
    card.appendChild(head);

    const bar = el('div', 'ach-bar');
    const barFill = el('span', 'ach-bar-fill');
    barFill.style.width = `${(n / Math.max(1, this.list.length)) * 100}%`;
    bar.appendChild(barFill);
    card.appendChild(bar);

    const grid = el('ul', 'ach-grid');
    for (const a of this.list) {
      const got = a.id in snap.unlocked;
      const item = el('li', `ach-item${got ? ' is-got' : ''}`);
      const icon = el('span', 'ach-item-icon');
      icon.innerHTML = STAR;
      const body = el('div', 'ach-item-body');
      body.appendChild(el('p', 'ach-item-name', a.name));
      body.appendChild(el('p', 'ach-item-meta', got ? new Date(snap.unlocked[a.id]).toLocaleDateString('zh-CN') : this.text.locked));
      item.append(icon, body);
      grid.appendChild(item);
    }
    card.appendChild(grid);

    if (snap.all) {
      const letter = el('button', 'ach-letter', this.text.openLetter);
      letter.type = 'button';
      letter.addEventListener('click', () => this.onOpenLetter());
      card.appendChild(letter);
    }
    wrap.appendChild(card);
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    e.preventDefault();
    this.closePanel();
  };

  closePanel(): void {
    const wrap = this.panel;
    if (!wrap) return;
    this.panel = null;
    window.removeEventListener('keydown', this.onKey, true);
    wrap.classList.remove('on');
    window.setTimeout(() => wrap.remove(), 250);
    this.lastFocus?.focus?.();
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((r) => window.setTimeout(r, ms));
}
