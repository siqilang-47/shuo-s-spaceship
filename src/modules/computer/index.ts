import { assetUrl, getContent } from '../../content/loadContent';
import type { FocusModule } from '../types';
import { Desktop, type AutoPopup } from './desktop';
import './computer.css';

export { setLetterVisible } from './desktop';
export type { AutoPopup } from './desktop';

/**
 * 「打开电脑时自动弹出某个窗口」（PRD 4.8 剧情解法 1：打开电脑自动弹出一封信）。
 * setAutoPopup(popup) 以后，每次打开电脑都会弹它，直到 setAutoPopup(null)。
 * 电脑已经开着时设置，马上弹出来。
 */
let autoPopup: AutoPopup | null = null;
export function setAutoPopup(p: AutoPopup | null): void {
  autoPopup = p;
  if (p && desktop) desktop.openPopup(p);
}

/**
 * computer 模块：书桌上的老式电脑（PRD 4.3）。
 * 点电脑 → 镜头推近 → 展示层里出现「电脑桌面」（desktop.ts）
 *   影视：播放器小窗口（player.ts），播 computer.json 的 video.src
 *   Shuo's adventure：现在提示「即将开放」，以后接像素小游戏
 *   信：小游戏 5 个收藏没集齐时是灰的、带小锁，点了只提示；全亮后能点：先播撕信封的像素动画（envelope.ts），
 *       再显示 letter.json 的信纸，太长可以滚动（调试：网址加 ?letter=1，或 ?debug=1 在小游戏里按 D 一键点亮）
 * 关掉电脑时视频会停。
 *
 * 文字、壁纸、视频路径都在 public/content/computer.json 里。
 */
interface ComputerContent {
  video?: { src?: string; poster?: string; title?: string };
  desktop?: {
    wallpaper?: string;
    menuTitle?: string;
    apps?: { video?: string; game?: string; letter?: string; letterIcon?: string };
    comingSoon?: string;
    letterLocked?: string;
  };
}

let desktop: Desktop | null = null;

function content(): ComputerContent {
  try {
    return (getContent().computer as ComputerContent | null) ?? {};
  } catch {
    return {};
  }
}

const url = (p?: string) => (typeof p === 'string' && p.trim() ? assetUrl(p) : undefined);
const text = (v: unknown, fallback: string) => (typeof v === 'string' && v.trim() ? v : fallback);

const module: FocusModule = {
  open(ctx) {
    const c = content();
    desktop = new Desktop(ctx.container, {
      wallpaper: url(c.desktop?.wallpaper),
      menuTitle: text(c.desktop?.menuTitle, "Shuo's Spaceship"),
      labels: {
        video: text(c.desktop?.apps?.video, '影视'),
        game: text(c.desktop?.apps?.game, "Shuo's adventure"),
        letter: text(c.desktop?.apps?.letter, '信'),
        letterIcon: text(c.desktop?.apps?.letterIcon, text(c.desktop?.apps?.letter, '信')),
      },
      comingSoon: text(c.desktop?.comingSoon, '即将开放'),
      letterLocked: text(c.desktop?.letterLocked, '集齐 5 个收藏后才能拆开'),
      video: { src: url(c.video?.src), poster: url(c.video?.poster), title: text(c.video?.title, '影视') },
    });
    if (autoPopup) desktop.openPopup(autoPopup);
  },
  close() {
    // 返回飞船：视频还在播的话停掉，时钟也停掉；界面 DOM 框架会清掉
    desktop?.destroy();
    desktop = null;
  },
};

export default module;
