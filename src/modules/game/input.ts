/**
 * 小游戏的操作：
 *   电脑  ← → 走路 / 选择；空格或 ↑ 是操作键（确认、小游戏里用）；F 在占位小游戏里算失败；Esc 关掉游戏窗口
 *         （?debug=1 时：U 拿到全部收藏，S 在小游戏里直接算成功）；D 打开 / 关掉调试面板
 *   手机  左下角「左 / 右」按钮，右下角一个大操作键
 * 游戏开着的时候，这些按键只给游戏用：不会让飞船转身，Esc 也只关游戏窗口（再按一次才退出电脑）。
 * 做法是在键盘消息最先到达的地方（捕获阶段）拦下来，不再往下传。
 */
export type GameKey = 'left' | 'right' | 'action' | 'escape' | 'f' | 'u' | 's' | 'd';

type Listener = (key: GameKey) => void;

export class GameInput {
  /** 现在是不是按着（走路、平衡这类要“一直按着”的用） */
  readonly held = { left: false, right: false, action: false };
  private readonly listeners = new Set<Listener>();
  private readonly abort = new AbortController();

  constructor() {
    const opt = { capture: true, signal: this.abort.signal };
    window.addEventListener('keydown', (e) => this.onKey(e, true), opt);
    window.addEventListener('keyup', (e) => this.onKey(e, false), opt);
    window.addEventListener('blur', () => this.releaseAll(), { signal: this.abort.signal });
  }

  /** 有按键按下时通知（按住不放只通知一次） */
  on(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  destroy(): void {
    this.abort.abort();
    this.listeners.clear();
  }

  /** 手机按钮：左 / 右 / 操作键 */
  mountTouch(parent: HTMLElement): void {
    const pad = div('gm-touch');
    const left = button('gm-touch-btn gm-touch-left', '向左', '<path d="M15 5l-7 7 7 7"/>');
    const right = button('gm-touch-btn gm-touch-right', '向右', '<path d="M9 5l7 7-7 7"/>');
    const action = button('gm-touch-btn gm-touch-action', '操作键', '<circle cx="12" cy="12" r="5"/>');
    const bind = (b: HTMLElement, key: 'left' | 'right' | 'action') => {
      const signal = this.abort.signal;
      b.addEventListener(
        'pointerdown',
        (e) => {
          e.preventDefault();
          b.setPointerCapture(e.pointerId);
          b.classList.add('is-down');
          if (!this.held[key]) {
            this.held[key] = true;
            this.emit(key);
          }
        },
        { signal },
      );
      const up = () => {
        b.classList.remove('is-down');
        this.held[key] = false;
      };
      b.addEventListener('pointerup', up, { signal });
      b.addEventListener('pointercancel', up, { signal });
      b.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    };
    bind(left, 'left');
    bind(right, 'right');
    bind(action, 'action');
    const dpad = div('gm-touch-dpad');
    dpad.append(left, right);
    pad.append(dpad, action);
    parent.appendChild(pad);
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const key = toGameKey(e.key);
    if (!key) return;
    // 只给游戏用：不让飞船转身、不让 Esc 直接退出电脑、不让空格去点页面上的按钮
    e.preventDefault();
    e.stopImmediatePropagation();
    if (key === 'left' || key === 'right' || key === 'action') {
      const was = this.held[key];
      this.held[key] = down;
      if (down && !was) this.emit(key);
      return;
    }
    if (down && !e.repeat) this.emit(key);
  }

  private emit(key: GameKey): void {
    for (const fn of [...this.listeners]) fn(key);
  }

  private releaseAll(): void {
    this.held.left = this.held.right = this.held.action = false;
  }
}

function toGameKey(k: string): GameKey | null {
  switch (k) {
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    case ' ':
    case 'ArrowUp':
    case 'Enter':
      return 'action';
    case 'Escape':
      return 'escape';
    case 'f':
    case 'F':
      return 'f';
    case 'u':
    case 'U':
      return 'u';
    case 's':
    case 'S':
      return 's';
    case 'd':
    case 'D':
      return 'd';
    default:
      return null;
  }
}

function div(className: string): HTMLDivElement {
  const e = document.createElement('div');
  e.className = className;
  return e;
}

function button(className: string, label: string, icon: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.setAttribute('aria-label', label);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
  return b;
}
