import { playSfx } from './sfx';

/**
 * 保险柜的密码盘（展示层里）：上面 4 个数字格，下面 0–9 和退格键。键盘上直接按数字、退格也行。
 * 每按一下「嗒」一声。输满 4 位自动判断：
 *   错了 → 密码盘左右抖一下，数字格闪红后清空；错满 3 次，下面出现一句小提示
 *   对了 → 数字格亮一下，调用 onUnlock（外面负责开门、显示证书）
 */
export interface KeypadOptions {
  code: string;
  hint: string;
  onUnlock: () => void;
}

const WRONG_BEFORE_HINT = 3;

export class Keypad {
  readonly el = div('safe-pad');
  private readonly slots: HTMLElement[] = [];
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
    const screen = div('safe-slots');
    screen.setAttribute('aria-live', 'polite');
    for (let i = 0; i < opt.code.length; i++) {
      const s = div('safe-slot');
      this.slots.push(s);
      screen.appendChild(s);
    }

    const keys = div('safe-keys');
    const order = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'];
    for (const k of order) {
      if (!k) {
        keys.appendChild(div('safe-key-gap'));
        continue;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = k === 'back' ? 'safe-key safe-key-back' : 'safe-key';
      if (k === 'back') {
        b.setAttribute('aria-label', '退格');
        b.innerHTML =
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h10a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 18H9l-5.5-6z"/><path d="M12.5 10l4 4M16.5 10l-4 4"/></svg>';
      } else {
        b.textContent = k;
      }
      b.addEventListener('click', () => this.press(k), { signal: this.abort.signal });
      keys.appendChild(b);
    }

    this.hintEl.className = 'safe-hint';
    this.hintEl.hidden = true;
    this.el.append(screen, keys, this.hintEl);
    parent.appendChild(this.el);

    window.addEventListener(
      'keydown',
      (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (/^[0-9]$/.test(e.key)) this.press(e.key);
        else if (e.key === 'Backspace') {
          e.preventDefault();
          this.press('back');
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
    window.setTimeout(() => this.el.remove(), 400);
  }

  private press(k: string): void {
    if (this.busy) return;
    if (k === 'back') {
      if (!this.value) return;
      playSfx('click');
      this.value = this.value.slice(0, -1);
      this.render();
      return;
    }
    if (this.value.length >= this.opt.code.length) return;
    playSfx('click');
    this.value += k;
    this.render();
    if (this.value.length === this.opt.code.length) {
      this.busy = true;
      window.setTimeout(() => this.check(), 180);
    }
  }

  private check(): void {
    if (this.value === this.opt.code) {
      this.el.classList.add('is-right');
      window.setTimeout(() => this.opt.onUnlock(), 350);
      return;
    }
    this.wrong++;
    this.el.classList.remove('is-wrong');
    void this.el.offsetWidth; // 让抖动动画可以重新播放
    this.el.classList.add('is-wrong');
    window.setTimeout(() => {
      this.el.classList.remove('is-wrong');
      this.value = '';
      this.busy = false;
      this.render();
      if (this.wrong >= WRONG_BEFORE_HINT && this.opt.hint) {
        this.hintEl.textContent = `小提示：${this.opt.hint}`;
        this.hintEl.hidden = false;
      }
    }, 520);
  }

  private render(): void {
    this.slots.forEach((s, i) => {
      s.textContent = this.value[i] ?? '';
      s.classList.toggle('is-filled', i < this.value.length);
    });
  }
}

/** 证书大图（密码对了以后，或者打开过以后再点保险柜） */
export function showCertificate(parent: HTMLElement, url: string | null, title: string): HTMLElement {
  const wrap = div('safe-cert');
  if (url) {
    const img = document.createElement('img');
    img.src = url;
    img.alt = title;
    img.decoding = 'async';
    img.addEventListener('error', () => {
      img.remove();
      wrap.appendChild(Object.assign(div('safe-cert-missing'), { textContent: '证书图片暂时读不到' }));
    });
    wrap.appendChild(img);
  } else {
    wrap.appendChild(Object.assign(div('safe-cert-missing'), { textContent: '证书图片还没放进来' }));
  }
  parent.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('on'));
  return wrap;
}

function div(className: string): HTMLDivElement {
  const e = document.createElement('div');
  e.className = className;
  return e;
}
