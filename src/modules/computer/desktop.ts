import { VideoPlayer } from './player';

/**
 * 点开电脑后的「电脑桌面」（HTML 做的，不是 3D 贴图）：
 *   白色显示器边框（和飞船里那台 CRT 一样） → 里面是壁纸
 *   顶部菜单栏：左边「Shuo's Spaceship」，右边当前日期和时间
 *   底部毛玻璃图标栏：影视（播放器）、Shuo's adventure（即将开放）、信（先隐藏）
 */
export interface DesktopOptions {
  wallpaper?: string;
  menuTitle: string;
  labels: { video: string; game: string; letter: string };
  comingSoon: string;
  video: { src?: string; poster?: string; title: string };
}

const TAG = '[电脑]';

// ------------------------------------------------------------ 「信」图标的开关

/**
 * 「信」图标：PRD 里小游戏 5 个收藏全亮后才出现。以后小游戏模块调用 setLetterVisible(true) 即可。
 * 调试时想先看看它，有两种办法：
 *   1. 网址后面加 ?letter=1（比如 http://localhost:5173/?letter=1）
 *   2. 打开浏览器控制台，输入 shuoDebug.showLetter()（再输入 shuoDebug.showLetter(false) 隐藏）
 */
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
    return v ? '已显示「信」图标（重新点开电脑也会保持）' : '已隐藏「信」图标';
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
  private clockTimer = 0;
  private toastTimer = 0;
  private readonly onLetter = (v: boolean) => (this.letterIcon.hidden = !v);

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
    const game = this.app('game', opt.labels.game, () => this.showToast(opt.comingSoon));
    this.letterIcon = this.app('letter', opt.labels.letter, () => this.showToast(opt.comingSoon));
    this.letterIcon.hidden = !letterVisible;
    letterListeners.add(this.onLetter);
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

function div(className: string): HTMLElement {
  const e = document.createElement('div');
  e.className = className;
  return e;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
