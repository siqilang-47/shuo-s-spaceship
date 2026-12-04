import { isCollectionComplete, onCollectionChange, startGame } from '../game';
import { playEnvelope } from './envelope';
import { LetterView, loadLetterFonts, readLetter } from './letter';
import { VideoPlayer } from './player';

/**
 * 点开电脑后的「电脑桌面」（HTML 做的，不是 3D 贴图）：
 *   白色显示器边框（和飞船里那台 CRT 一样） → 里面是壁纸
 *   顶部菜单栏：左边「Shuo's Spaceship」，右边当前日期和时间
 *   底部毛玻璃图标栏：影视（播放器）、Shuo's adventure（像素小游戏窗口）、
 *                     信（小游戏 5 个收藏没集齐时是灰的、带小锁，点了只提示；全亮后点开：
 *                         撕信封的像素动画 → 铺满屏幕的结局信 letter.ts，内容在 letter.json）
 */
/** 打开电脑时自动弹出的窗口 */
export interface AutoPopup {
  /** 窗口标题栏的字 */
  title: string;
  /** 额外的 CSS class（调样式用） */
  className?: string;
  /** 按 Esc 能不能关（默认能） */
  escToClose?: boolean;
  /** 往窗口里放东西；close() 关掉窗口。可以返回一个函数，窗口关掉时调用（停动画、停声音） */
  build(body: HTMLElement, close: () => void): void | (() => void);
}

export interface DesktopOptions {
  wallpaper?: string;
  menuTitle: string;
  /** letterIcon = 桌面上「信」图标下面 / 悬停时显示的名字（12/4 改成「？？？」，打开的信窗口标题还是 letter） */
  labels: { video: string; game: string; letter: string; letterIcon: string };
  comingSoon: string;
  /** 收藏没集齐时点「信」的提示 */
  letterLocked: string;
  video: { src?: string; poster?: string; title: string };
}

const TAG = '[电脑]';

// ------------------------------------------------------------ 「信」图标的开关

/**
 * 「信」图标：一直在桌面上；小游戏 5 个收藏全亮后才能点开（读小游戏的存档，拿齐的那一刻自动解锁，
 * 「放弃」拿到的收藏也算）。没集齐时是灰的、带一把小锁，点了只提示 letterLocked。
 * 调试时想直接解锁，有四种办法：
 *   1. 网址后面加 ?letter=1（比如 http://localhost:5173/?letter=1）
 *   2. 打开浏览器控制台，输入 shuoDebug.showLetter()（再输入 shuoDebug.showLetter(false) 锁回去）
 *   3. 网址加 ?debug=1，在小游戏里按 D，点调试面板里的「一键点亮 5 个收藏」
 *   4. 网址加 ?debug=1，在小游戏里按 U
 */
/** 小游戏调试面板「重播信件」发出的消息 */
export const LETTER_REPLAY_EVENT = 'shuo:letter-replay';

let letterVisible = new URLSearchParams(location.search).get('letter') === '1';
const letterListeners = new Set<(v: boolean) => void>();

export function setLetterVisible(visible: boolean): void {
  letterVisible = visible;
  letterListeners.forEach((cb) => cb(visible));
}

(window as unknown as { shuoDebug?: Record<string, unknown> }).shuoDebug = {
  ...((window as unknown as { shuoDebug?: Record<string, unknown> }).shuoDebug ?? {}),
  showLetter: (v = true) => {
    setLetterVisible(v);
    return v ? '「信」已解锁（重新点开电脑也会保持）' : '「信」已锁回去（集齐 5 个收藏时还是会解锁）';
  },
};

// ------------------------------------------------------------ 图标

const APP_ICONS = {
  // 影视：红色底 + 胶片 + 播放三角
  video: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="pc-g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF8A7A"/><stop offset="1" stop-color="#E8464F"/></linearGradient></defs>
    <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#pc-g1)"/>
    <rect x="12" y="17" width="40" height="30" rx="5" fill="#fff"/>
    <g fill="#E8464F">${[0, 1, 2, 3].map((i) => `<rect x="${15 + i * 9.5}" y="19.5" width="4.5" height="3" rx="1"/><rect x="${15 + i * 9.5}" y="41.5" width="4.5" height="3" rx="1"/>`).join('')}</g>
    <path d="M28 26.5v11l9.5-5.5z" fill="#E8464F"/>
  </svg>`,
  // Shuo's adventure：绿色底 + 像素手柄
  game: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="pc-g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8ED96B"/><stop offset="1" stop-color="#3E9A3E"/></linearGradient></defs>
    <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#pc-g2)"/>
    <path d="M14 26h36v4h4v12h-4v4h-8v-4h-20v4h-8v-4h-4V30h4z" fill="#fff"/>
    <path d="M19 33h3v-3h3v3h3v3h-3v3h-3v-3h-3z" fill="#3E9A3E"/>
    <rect x="38" y="31" width="4" height="4" fill="#E8464F"/><rect x="43" y="36" width="4" height="4" fill="#2F6FD6"/>
  </svg>`,
  // 信：米白信封 + 红色爱心封蜡
  letter: `<svg viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="pc-g3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9CC9FF"/><stop offset="1" stop-color="#4C86E0"/></linearGradient></defs>
    <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#pc-g3)"/>
    <rect x="11" y="18" width="42" height="29" rx="4" fill="#FFF8EC"/>
    <path d="M11 21l21 15 21-15" fill="none" stroke="#D9C8AE" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M32 41c-5-3.4-7.5-6-6.6-8.6.8-2.3 4-2.6 6.6-.2 2.6-2.4 5.8-2.1 6.6.2.9 2.6-1.6 5.2-6.6 8.6z" fill="#E8464F"/>
  </svg>`,
};

// ------------------------------------------------------------ 桌面

export class Desktop {
  readonly el: HTMLElement;
  private readonly screen: HTMLElement;
  private readonly clock: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly letterIcon: HTMLElement;
  private player: VideoPlayer | null = null;
  private gameWin: AppWindow | null = null;
  private letterWin: AppWindow | null = null;
  private letterView: LetterView | null = null;
  private unlocked = false;
  private offCollection: () => void = () => {};
  private clockTimer = 0;
  private toastTimer = 0;
  private readonly onLetter = (v: boolean) => this.setUnlocked(v || isCollectionComplete(), true);
  /** 小游戏 D 调试面板的「重播信件」：不管解没解锁都从撕信封开始再播一遍 */
  private readonly onReplay = () => {
    this.letterView?.close();
    this.letterWin?.close();
    this.openLetter();
  };

  constructor(parent: HTMLElement, private readonly opt: DesktopOptions) {
    // 白色显示器外壳
    this.el = div('pc');
    this.el.setAttribute('role', 'region');
    this.el.setAttribute('aria-label', '电脑桌面');

    this.screen = div('pc-screen');
    if (opt.wallpaper) {
      const probe = new Image();
      probe.onload = () => (this.screen.style.backgroundImage = `url("${opt.wallpaper}")`);
      probe.onerror = () => console.warn(`${TAG} 读不到桌面壁纸：${opt.wallpaper}，先用天蓝色代替`);
      probe.src = opt.wallpaper;
    }

    // 顶部菜单栏
    const menubar = div('pc-menubar');
    const brand = div('pc-brand');
    brand.textContent = opt.menuTitle;
    this.clock = div('pc-clock');
    menubar.append(brand, this.clock);

    // 底部图标栏
    const dock = div('pc-dock');
    const video = this.app('video', opt.labels.video, () => this.openVideo());
    const game = this.app('game', opt.labels.game, () => this.openGame());
    this.letterIcon = this.app('letter', opt.labels.letterIcon, () => (this.unlocked ? this.openLetter() : this.showToast(opt.letterLocked)));
    const lock = document.createElement('span');
    lock.className = 'pc-app-lock';
    lock.setAttribute('aria-hidden', 'true');
    lock.innerHTML = '<svg viewBox="0 0 10 12"><path d="M2 5V3.5a3 3 0 0 1 6 0V5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="0.5" y="5" width="9" height="6.5" rx="1.2" fill="currentColor"/></svg>';
    this.letterIcon.appendChild(lock);
    this.setUnlocked(letterVisible || isCollectionComplete(), false);
    letterListeners.add(this.onLetter);
    window.addEventListener(LETTER_REPLAY_EVENT, this.onReplay);
    // 小游戏里拿齐 5 个收藏的那一刻，「信」图标解锁（跳一下提醒）
    this.offCollection = onCollectionChange((complete) => this.setUnlocked(complete || letterVisible, true));
    dock.append(video, game, this.letterIcon);

    this.toast = div('pc-toast');
    this.toast.hidden = true;

    // 老屏幕感：细扫描线 + 四角稍暗（盖在最上面，不挡鼠标）
    const crt = div('pc-crt');

    this.screen.append(menubar, dock, this.toast, crt);
    const chin = div('pc-chin');
    chin.innerHTML = '<span class="pc-slot"></span><span class="pc-led"></span>';
    this.el.append(this.screen, chin);
    parent.appendChild(this.el);

    this.tick();
    this.clockTimer = window.setInterval(() => this.tick(), 1000);
  }

  /** 关掉电脑时调用：停视频、停时钟 */
  destroy(): void {
    this.player?.close();
    this.player = null;
    this.gameWin?.close();
    this.letterWin?.close();
    this.letterView?.close();
    window.removeEventListener(LETTER_REPLAY_EVENT, this.onReplay);
    this.offCollection();
    window.clearInterval(this.clockTimer);
    window.clearTimeout(this.toastTimer);
    letterListeners.delete(this.onLetter);
  }

  private app(id: keyof typeof APP_ICONS, label: string, onClick: () => void): HTMLElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pc-app';
    b.dataset.app = id;
    b.setAttribute('aria-label', label);
    b.innerHTML = `${APP_ICONS[id]}<span class="pc-app-name">${escapeHtml(label)}</span>`;
    b.addEventListener('click', onClick);
    return b;
  }

  private openVideo(): void {
    if (this.player?.isOpen) return; // 已经开着就不再开一个
    const v = this.opt.video;
    if (!v.src) {
      console.warn(`${TAG} computer.json 里没有 video.src，影视打不开`);
      this.showToast('视频还没放进来');
      return;
    }
    this.player = new VideoPlayer(this.screen, {
      src: v.src,
      poster: v.poster,
      title: v.title,
      onClose: () => (this.player = null),
    });
  }

  /** Shuo's adventure：在桌面上开一个游戏窗口（和影视播放器同样的窗口样式）。Esc 先关这个窗口 */
  private openGame(): void {
    if (this.gameWin) return;
    this.player?.close(); // 一次只开一个大窗口
    this.letterWin?.close();
    const win = new AppWindow(this.screen, this.opt.labels.game, 'pc-window-game', () => {
      game?.destroy();
      this.gameWin = null;
    });
    let game: { destroy(): void } | null = null;
    try {
      game = startGame(win.body, { onEscape: () => win.close() });
    } catch (err) {
      console.error(`${TAG} 小游戏打不开：`, err);
      win.close();
      this.showToast('小游戏暂时打不开');
      return;
    }
    this.gameWin = win;
  }

  /**
   * 打开电脑时自动弹出的窗口（剧情用，见 computer/index.ts 的 setAutoPopup）。
   * 和别的大窗口一样一次只开一个；Esc 先关它
   */
  openPopup(p: AutoPopup): void {
    this.player?.close();
    this.gameWin?.close();
    this.letterWin?.close();
    let cleanup: void | (() => void);
    const win = new AppWindow(this.screen, p.title, `pc-window-popup ${p.className ?? ''}`, () => cleanup?.(), p.escToClose ?? true);
    try {
      cleanup = p.build(win.body, () => win.close());
    } catch (err) {
      console.error(`${TAG} 自动弹窗出错了：`, err);
      win.close();
    }
  }

  /** 「信」图标锁上 / 解锁。animate：刚解锁时图标跳一下 */
  private setUnlocked(on: boolean, animate: boolean): void {
    const was = this.unlocked;
    this.unlocked = on;
    this.letterIcon.classList.toggle('is-locked', !on);
    this.letterIcon.setAttribute('aria-label', on ? this.opt.labels.letterIcon : `${this.opt.labels.letterIcon}（${this.opt.letterLocked}）`);
    if (on && !was && animate) {
      this.letterIcon.classList.remove('is-new');
      void this.letterIcon.offsetWidth;
      this.letterIcon.classList.add('is-new');
    }
  }

  /** 信：先在电脑窗口里播撕信封的像素动画（点一下可跳过），再铺满屏幕打开结局信（letter.ts） */
  private openLetter(): void {
    if (this.letterWin || this.letterView) return;
    this.gameWin?.close();
    this.player?.close();
    const content = readLetter();
    void loadLetterFonts(content); // 撕信封的时候就开始下载字体
    const win = new AppWindow(this.screen, this.opt.labels.letter, 'pc-window-letter', () => (this.letterWin = null), true);
    this.letterWin = win;
    void playEnvelope(win.body).then(() => {
      if (this.letterWin !== win) return; // 撕到一半关掉了
      win.close();
      this.letterView = new LetterView(content, () => (this.letterView = null));
    });
  }

  private tick(): void {
    const now = new Date();
    const week = '日一二三四五六'[now.getDay()];
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    this.clock.textContent = `${now.getMonth() + 1}月${now.getDate()}日 周${week}  ${hh}:${mm}`;
  }

  private showToast(text: string): void {
    this.toast.textContent = text;
    this.toast.hidden = false;
    this.toast.classList.remove('is-in');
    void this.toast.offsetWidth; // 重新触发动画
    this.toast.classList.add('is-in');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toast.hidden = true), 2000);
  }
}

// ------------------------------------------------------------ 桌面上的小窗口（和影视播放器同样的样式）

/** 一个带标题栏（红黄绿三个圆点，红点关闭）的窗口。escToClose：按 Esc 先关掉它（游戏窗口自己处理 Esc） */
class AppWindow {
  readonly el: HTMLElement;
  readonly body: HTMLElement;
  private closed = false;
  private readonly abort = new AbortController();

  constructor(parent: HTMLElement, title: string, extraClass: string, private readonly onClose: () => void, escToClose = false) {
    this.el = div(`pc-window ${extraClass}`);
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', title);
    const bar = div('pc-titlebar');
    const dots = div('pc-dots');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'pc-dot pc-dot-red';
    close.setAttribute('aria-label', '关闭窗口');
    dots.append(close, div('pc-dot pc-dot-yellow'), div('pc-dot pc-dot-green'));
    const name = div('pc-title');
    name.textContent = title;
    bar.append(dots, name);
    this.body = div('pc-window-body');
    this.el.append(bar, this.body);
    parent.appendChild(this.el);
    close.addEventListener('click', () => this.close(), { signal: this.abort.signal });
    if (escToClose) {
      // 在键盘消息最先到达的地方拦下 Esc：先关窗口，不直接退出电脑
      window.addEventListener(
        'keydown',
        (e) => {
          if (e.key !== 'Escape') return;
          e.preventDefault();
          e.stopImmediatePropagation();
          this.close();
        },
        { capture: true, signal: this.abort.signal },
      );
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.abort.abort();
    this.el.classList.add('is-closing');
    window.setTimeout(() => this.el.remove(), 180);
    this.onClose();
  }
}

function div(className: string): HTMLElement {
  const e = document.createElement('div');
  e.className = className;
  return e;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
