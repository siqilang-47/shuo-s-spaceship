import { playSfx } from './sfx';

/**
 * 保险柜的密码盘（展示层里）：银色拉丝金属面板，上面一个小指示灯和 4 个数字格，
 * 下面 1–9、删除、0、确认。键盘上直接按数字、退格、回车也行。每按一下「嗒」一声。最多 4 位。
 *   按「确认」：对了 → 指示灯亮绿、「叮咚」，调用 onUnlock（外面负责开门）
 *              错了 → 面板左右抖、指示灯闪红、「嘟嘟」，清空重来；连续错 hintAfter 次，下面出现一行小提示
 */
export interface KeypadOptions {
  code: string;
  hint: string;
  hintAfter: number;
  onUnlock: () => void;
  /** 每次输错（给 3D 门上的小密码盘闪红灯） */
  onWrong?: () => void;
}

const MAX_DIGITS = 4;

export class Keypad {
  readonly el = div('safe-pad');
  private readonly slots: HTMLElement[] = [];
  private readonly led = div('safe-led');
  private readonly hintEl = document.createElement('p');
  private readonly abort = new AbortController();
  private value = '';
  private wrong = 0;
  private busy = false;

  constructor(
    parent: HTMLElement,
    private readonly opt: KeypadOptions,
  ) {
    this.el.setAttribute('role', 'group');
    this.el.setAttribute('aria-label', '保险柜密码盘');
    const head = div('safe-head');
    const screws = ['tl', 'tr', 'bl', 'br'].map((p) => div(`safe-screw safe-screw-${p}`));
    head.append(this.led);
    const screen = div('safe-slots');
    screen.setAttribute('aria-live', 'polite');
    for (let i = 0; i < MAX_DIGITS; i++) {
      const s = div('safe-slot');
      this.slots.push(s);
      screen.appendChild(s);
    }

    const keys = div('safe-keys');
    const order = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0', 'ok'];
    for (const k of order) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `safe-key${k === 'back' ? ' safe-key-back' : k === 'ok' ? ' safe-key-ok' : ''}`;
      b.textContent = k === 'back' ? '删除' : k === 'ok' ? '确认' : k;
      b.addEventListener('click', () => this.press(k), { signal: this.abort.signal });
      keys.appendChild(b);
    }

    this.hintEl.className = 'safe-hint';
    this.hintEl.hidden = true;
    this.el.append(...screws, head, screen, keys, this.hintEl);
    parent.appendChild(this.el);

    window.addEventListener(
      'keydown',
      (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (/^[0-9]$/.test(e.key)) this.press(e.key);
        else if (e.key === 'Backspace') {
          e.preventDefault();
          this.press('back');
        } else if (e.key === 'Enter') {
          e.preventDefault();
          this.press('ok');
        }
      },
      { signal: this.abort.signal },
    );
    this.render();
  }

  destroy(): void {
    this.abort.abort();
  }

  /** 淡出并移除 */
  fadeOut(): void {
    this.destroy();
    this.el.classList.add('is-leaving');
    window.setTimeout(() => this.el.remove(), 450);
  }

  private press(k: string): void {
    if (this.busy) return;
    playSfx('click');
    if (k === 'back') {
      this.value = this.value.slice(0, -1);
      this.render();
      return;
    }
    if (k === 'ok') {
      this.check();
      return;
    }
    if (this.value.length >= MAX_DIGITS) return;
    this.value += k;
    this.render();
  }

  private check(): void {
    if (!this.value) return;
    this.busy = true;
    if (this.value === this.opt.code) {
      this.el.classList.add('is-right');
      playSfx('ok');
      window.setTimeout(() => this.opt.onUnlock(), 650);
      return;
    }
    this.wrong++;
    playSfx('wrong');
    this.opt.onWrong?.();
    this.el.classList.remove('is-wrong');
    void this.el.offsetWidth; // 让抖动动画可以重新播放
    this.el.classList.add('is-wrong');
    window.setTimeout(() => {
      this.el.classList.remove('is-wrong');
      this.value = '';
      this.busy = false;
      this.render();
      if (this.wrong >= this.opt.hintAfter && this.opt.hint) {
        this.hintEl.textContent = this.opt.hint;
        this.hintEl.hidden = false;
      }
    }, 560);
  }

  private render(): void {
    this.slots.forEach((s, i) => {
      s.textContent = this.value[i] ?? '';
      s.classList.toggle('is-filled', i < this.value.length);
    });
  }
}

/**
 * 证书全屏大图：可以放大缩小（滚轮、双指、双击、右下角 + −），放大后能拖着看；点 × / 空白处 / Esc 关闭。
 */
export class CertificateViewer {
  private readonly el = div('safe-cert');
  private readonly img = document.createElement('img');
  private readonly abort = new AbortController();
  private scale = 1;
  private x = 0;
  private y = 0;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinch: { dist: number; scale: number } | null = null;
  private moved = false;
  private lastTap = 0;

  constructor(
    url: string | null,
    title: string,
    private readonly onClose: () => void,
  ) {
    const signal = this.abort.signal;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', title);
    const stage = div('safe-cert-stage');
    if (url) {
      this.img.src = url;
      this.img.alt = title;
      this.img.draggable = false;
      this.img.addEventListener('error', () => {
        this.img.remove();
        stage.appendChild(Object.assign(div('safe-cert-missing'), { textContent: '证书图片暂时读不到' }));
      });
      stage.appendChild(this.img);
    } else {
      stage.appendChild(Object.assign(div('safe-cert-missing'), { textContent: '证书图片还没放进来' }));
    }
    const close = button('safe-cert-close', '关闭', '<path d="M6 6l12 12M18 6L6 18"/>');
    const tools = div('safe-cert-tools');
    const minus = button('safe-cert-zoom', '缩小', '<path d="M6 12h12"/>');
    const plus = button('safe-cert-zoom', '放大', '<path d="M6 12h12M12 6v12"/>');
    tools.append(minus, plus);
    this.el.append(stage, close, tools);
    document.body.appendChild(this.el);
    requestAnimationFrame(() => this.el.classList.add('on'));

    close.addEventListener('click', () => this.close(), { signal });
    plus.addEventListener('click', () => this.zoomAt(this.scale * 1.5), { signal });
    minus.addEventListener('click', () => this.zoomAt(this.scale / 1.5), { signal });
    stage.addEventListener(
      'click',
      (e) => {
        // 点证书外面的空白处关闭（拖动、双击不算）
        if (!this.moved && e.target === stage && this.scale === 1) this.close();
      },
      { signal },
    );
    stage.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoomAt(this.scale * Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
      },
      { passive: false, signal },
    );
    stage.addEventListener('pointerdown', (e) => this.down(e), { signal });
    window.addEventListener('pointermove', (e) => this.move(e), { signal });
    window.addEventListener('pointerup', (e) => this.up(e), { signal });
    window.addEventListener('pointercancel', (e) => this.up(e), { signal });
    // Esc 先关大图（不让它直接退出保险柜）
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape') return;
        e.stopImmediatePropagation();
        this.close();
      },
      { capture: true, signal },
    );
  }

  close(): void {
    if (this.abort.signal.aborted) return;
    this.abort.abort();
    this.el.classList.remove('on');
    window.setTimeout(() => this.el.remove(), 300);
    this.onClose();
  }

  private down(e: PointerEvent): void {
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.moved = false;
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: this.scale };
    }
    // 双击 / 双指轻点两下：放大到 2.5 倍或者还原
    const now = performance.now();
    if (this.pointers.size === 1 && now - this.lastTap < 300) {
      this.zoomAt(this.scale > 1.05 ? 1 : 2.5, e.clientX, e.clientY);
      this.lastTap = 0;
    } else {
      this.lastTap = now;
    }
  }

  private move(e: PointerEvent): void {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) this.moved = true;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.pinch && this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.zoomAt((this.pinch.scale * Math.hypot(a.x - b.x, a.y - b.y)) / this.pinch.dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (this.scale > 1) {
      this.x += dx;
      this.y += dy;
      this.apply();
    }
  }

  private up(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
  }

  /** 以屏幕上 (cx, cy) 为中心缩放到 next 倍（1–4 倍） */
  private zoomAt(next: number, cx = window.innerWidth / 2, cy = window.innerHeight / 2): void {
    const s = Math.min(4, Math.max(1, next));
    const ox = cx - window.innerWidth / 2;
    const oy = cy - window.innerHeight / 2;
    this.x = ox - ((ox - this.x) * s) / this.scale;
    this.y = oy - ((oy - this.y) * s) / this.scale;
    this.scale = s;
    if (s === 1) this.x = this.y = 0;
    this.apply();
  }

  private apply(): void {
    // 别拖得太远：图片至少有一半还在屏幕里
    const mx = (this.img.offsetWidth * this.scale) / 2;
    const my = (this.img.offsetHeight * this.scale) / 2;
    this.x = Math.min(mx, Math.max(-mx, this.x));
    this.y = Math.min(my, Math.max(-my, this.y));
    this.img.style.transform = `translate(${this.x}px, ${this.y}px) scale(${this.scale})`;
    this.el.classList.toggle('is-zoomed', this.scale > 1.01);
  }
}

function div(className: string): HTMLDivElement {
  const e = document.createElement('div');
  e.className = className;
  return e;
}

function button(className: string, label: string, svg: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.setAttribute('aria-label', label);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${svg}</svg>`;
  return b;
}
