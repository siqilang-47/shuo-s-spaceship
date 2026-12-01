import { assetUrl, getContent } from '../../content/loadContent';
import type { FocusModule, ModuleContext } from '../types';
import { PageViewer } from './pageViewer';
import './desk.css';

/**
 * desk 模块：书桌上能点的两样东西。
 *   台历 calendar     点了只是镜头推近看桌上的台历（远看图），不弹别的窗口；「返回飞船」直接回去
 *   手稿 manuscript   第一次点：镜头移到正上方往下看桌上的三张手稿（objects.ts 里 focus: 'top'）；
 *                     在那里再点一下：三张「手稿-大图」像翻纸一样按顺序看。涂鸦功能下一步再加
 * 少年新知杂志只是桌上的装饰，不能点。
 *
 * 图片路径都在 public/content/desk.json 里。
 */
interface DeskContent {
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

/** 俯视桌上的手稿：整个画面可以点，点一下打开大图翻看 */
function showManuscriptDesk(ctx: ModuleContext): void {
  const pages = (content().manuscript?.pages ?? []).filter((p) => typeof p === 'string' && p.trim());
  const layer = document.createElement('button');
  layer.type = 'button';
  layer.className = 'desk-peek';
  layer.setAttribute('aria-label', '查看手稿大图');
  const hint = document.createElement('span');
  hint.className = 'desk-peek-hint';
  hint.textContent = '点击手稿查看大图';
  layer.appendChild(hint);
  layer.addEventListener('click', () => {
    layer.remove();
    if (pages.length === 0) {
      console.warn(`${TAG} desk.json 里没有 manuscript.pages（手稿大图），只能显示提示。`);
      missing(ctx, '手稿图片还没放进来');
      return;
    }
    viewer = new PageViewer(ctx.container, pages.map(assetUrl), ctx.objectName);
  });
  ctx.container.appendChild(layer);
}

const module: FocusModule = {
  open(ctx) {
    if (ctx.objectId === 'calendar') return; // 只看桌上的台历，不加任何界面
    if (ctx.objectId === 'manuscript') showManuscriptDesk(ctx);
    else console.warn(`${TAG} 不认识的物件「${ctx.objectName}」（${ctx.objectId}），没有可显示的内容`);
  },
  close() {
    // 界面 DOM 框架会清掉；这里只解除翻页的键盘、滑动监听
    viewer?.destroy();
    viewer = null;
  },
};

export default module;
