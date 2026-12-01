import { assetUrl, getContent } from '../../content/loadContent';
import type { FocusModule, ModuleContext } from '../types';
import { DoodleBoard } from './doodle';
import { PageViewer } from './pageViewer';
import './desk.css';

/**
 * desk 模块：书桌上能点的两样东西。
 *   台历 calendar     第一次点：镜头推近看桌上的台历；在近景里再点一下：打开台历大图，可以涂鸦
 *                     （彩铅、橡皮、贴纸、撤销、清空、保存成图片，画的内容自动保存）
 *   手稿 manuscript   第一次点：镜头移到正上方往下看桌上的三张手稿（objects.ts 里 focus: 'top'）；
 *                     在那里再点一下：三张「手稿-大图」像翻纸一样按顺序看（只能看，不能画）
 * 少年新知杂志只是桌上的装饰，不能点。
 *
 * 图片路径、铅笔颜色、贴纸列表都在 public/content/desk.json 里。
 */
interface DeskContent {
  calendar?: { image?: string };
  brushColors?: Array<{ name?: string; color?: string }>;
  manuscript?: { pages?: string[] };
  stickers?: string[];
}

const TAG = '[书桌]';
/** 台历涂鸦存档在浏览器里的名字（key 前缀 shuo.） */
const DOODLE_KEY = 'shuo.desk.calendarDoodle';
/** 没写铅笔颜色时用这三支 */
const DEFAULT_COLORS = [
  { name: '黑', color: '#2B2A33' },
  { name: '红', color: '#D8343F' },
  { name: '蓝', color: '#2F6FD6' },
];

// 网址带 ?reset=1 时清掉书桌的存档（台历涂鸦）
if (new URLSearchParams(location.search).get('reset') === '1') {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith('shuo.desk.')) localStorage.removeItem(key);
    console.info(`${TAG} 网址带了 ?reset=1，已清掉台历涂鸦的存档`);
  } catch {
    // 浏览器不让用存储（比如无痕模式限制），没什么可清的
  }
}

let viewer: PageViewer | null = null;
let board: DoodleBoard | null = null;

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

/** 近景里：整个画面可以点，底部一句提示；点一下执行 onOpen */
function peek(ctx: ModuleContext, hintText: string, onOpen: () => void): void {
  const layer = document.createElement('button');
  layer.type = 'button';
  layer.className = 'desk-peek';
  layer.setAttribute('aria-label', hintText);
  const hint = document.createElement('span');
  hint.className = 'desk-peek-hint';
  hint.textContent = hintText;
  layer.appendChild(hint);
  layer.addEventListener('click', () => {
    layer.remove();
    onOpen();
  });
  ctx.container.appendChild(layer);
}

function openCalendar(ctx: ModuleContext): void {
  const c = content();
  const path = c.calendar?.image;
  if (!path) {
    console.warn(`${TAG} desk.json 里没有 calendar.image（台历大图），没法打开涂鸦。`);
    missing(ctx, '台历图片还没放进来');
    return;
  }
  const colors = (c.brushColors ?? [])
    .filter((b): b is { name: string; color: string } => typeof b?.color === 'string' && /^#[0-9a-f]{3,6}$/i.test(b.color))
    .map((b) => ({ name: b.name || '铅笔', color: b.color }));
  if (colors.length === 0) console.warn(`${TAG} desk.json 里的 brushColors 没写或写错了，先用黑、红、蓝三支铅笔。`);
  const stickers = (c.stickers ?? []).filter((s) => typeof s === 'string' && s.trim());
  board = new DoodleBoard(ctx.container, {
    imageUrl: assetUrl(path),
    colors: colors.length ? colors : DEFAULT_COLORS,
    stickers: stickers.map((p) => ({ path: p, url: assetUrl(p) })),
    storageKey: DOODLE_KEY,
    fileName: '修树台历涂鸦.png',
    title: ctx.objectName,
  });
}

function openManuscript(ctx: ModuleContext): void {
  const pages = (content().manuscript?.pages ?? []).filter((p) => typeof p === 'string' && p.trim());
  if (pages.length === 0) {
    console.warn(`${TAG} desk.json 里没有 manuscript.pages（手稿大图），只能显示提示。`);
    missing(ctx, '手稿图片还没放进来');
    return;
  }
  viewer = new PageViewer(ctx.container, pages.map(assetUrl), ctx.objectName);
}

const module: FocusModule = {
  open(ctx) {
    if (ctx.objectId === 'calendar') peek(ctx, '点击台历打开大图，可以涂鸦', () => openCalendar(ctx));
    else if (ctx.objectId === 'manuscript') peek(ctx, '点击手稿查看大图', () => openManuscript(ctx));
    else console.warn(`${TAG} 不认识的物件「${ctx.objectName}」（${ctx.objectId}），没有可显示的内容`);
  },
  close() {
    // 界面 DOM 框架会清掉；这里存好涂鸦、解除键盘和触摸的监听
    board?.destroy();
    board = null;
    viewer?.destroy();
    viewer = null;
  },
};

export default module;
