import { assetUrl, getContent } from '../../content/loadContent';
import type { FocusModule, ModuleContext } from '../types';
import { PageViewer } from './pageViewer';
import './desk.css';

/**
 * desk 模块：书桌上能点开的两样东西（PRD 4.2）。
 *   台历 calendar     点开显示「台历-大图」，原样显示（日期、圆圈都在图上画好了）
 *   手稿 manuscript   点开后三张「手稿-大图」像翻纸一样按顺序看（涂鸦功能下一步再加）
 * 少年新知杂志现在只是桌上的装饰，不能点开。
 *
 * 图片路径都在 public/content/desk.json 里。
 */
interface DeskContent {
  calendar?: { image?: string };
  manuscript?: { pages?: string[] };
}

const TAG = '[书桌]';
let viewer: PageViewer | null = null;

function content(): DeskContent {
  try {
    return (getContent().desk as DeskContent | null) ?? {};
  } catch {
    return {};
  }
}

/** 图片读不到时显示的一句话（不白屏） */
function missing(ctx: ModuleContext, text: string): void {
  const card = document.createElement('div');
  card.className = 'placeholder-card placeholder-center';
  card.textContent = text;
  ctx.container.appendChild(card);
}

function showCalendar(ctx: ModuleContext): void {
  const path = content().calendar?.image;
  if (!path) {
    console.warn(`${TAG} desk.json 里没有 calendar.image（台历大图），点开台历只能显示提示。`);
    missing(ctx, '台历图片还没放进来');
    return;
  }
  const wrap = document.createElement('div');
  wrap.className = 'desk-single';
  const img = document.createElement('img');
  img.className = 'desk-calendar';
  img.src = assetUrl(path);
  img.alt = ctx.objectName;
  img.draggable = false;
  img.addEventListener('error', () => {
    console.warn(`${TAG} 读不到台历大图 public/${path}`);
    wrap.remove();
    missing(ctx, '台历图片暂时读不到');
  });
  wrap.appendChild(img);
  ctx.container.appendChild(wrap);
}

function showManuscript(ctx: ModuleContext): void {
  const pages = (content().manuscript?.pages ?? []).filter((p) => typeof p === 'string' && p.trim());
  if (pages.length === 0) {
    console.warn(`${TAG} desk.json 里没有 manuscript.pages（手稿大图），点开手稿只能显示提示。`);
    missing(ctx, '手稿图片还没放进来');
    return;
  }
  viewer = new PageViewer(ctx.container, pages.map(assetUrl), ctx.objectName);
}

const module: FocusModule = {
  open(ctx) {
    if (ctx.objectId === 'calendar') showCalendar(ctx);
    else if (ctx.objectId === 'manuscript') showManuscript(ctx);
    else console.warn(`${TAG} 不认识的物件「${ctx.objectName}」（${ctx.objectId}），没有可显示的内容`);
  },
  close() {
    // 界面 DOM 框架会清掉；这里只解除翻页的键盘、滑动监听
    viewer?.destroy();
    viewer = null;
  },
};

export default module;
