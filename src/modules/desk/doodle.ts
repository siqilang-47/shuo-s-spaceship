import { StrokeRenderer, type Stroke } from './pencil';

/**
 * 台历涂鸦板：台历大图上叠一层和图一样大的透明画布，可以用彩铅画、用橡皮擦、贴贴纸。
 *
 * - 画布的“内部大小”就是大图原图的像素大小，屏幕上再按图片显示的大小缩放，
 *   所以无论窗口怎么缩放，画的内容都和台历图严丝合缝地对齐。
 * - 贴纸的位置、大小按“占图片的百分比”记，同样跟着图片一起缩放。
 * - 画的每一笔、每个贴纸都自动存进浏览器（localStorage），刷新、关掉再打开都还在。
 * - 「保存成图片」：台历 + 涂鸦 + 贴纸合成一张 PNG 下载。
 */
export interface DoodleOptions {
  /** 台历大图地址（已经用 assetUrl 转换好） */
  imageUrl: string;
  /** 铅笔颜色（按钮顺序） */
  colors: Array<{ name: string; color: string }>;
  /** 贴纸：path 是 desk.json 里写的路径（存档用），url 是网页地址 */
  stickers: Array<{ path: string; url: string }>;
  /** 存档用的名字（localStorage 的 key） */
  storageKey: string;
  /** 下载的图片文件名 */
  fileName: string;
  title: string;
}

interface StickerState {
  id: number;
  /** desk.json 里的贴纸路径 */
  src: string;
  /** 贴纸中心在图片上的位置（0~1，0 = 左/上边，1 = 右/下边） */
  x: number;
  y: number;
  /** 贴纸宽度占图片宽度的比例 */
  w: number;
}

interface BoardState {
  strokes: Stroke[];
  stickers: StickerState[];
}

interface Saved extends BoardState {
  v: 1;
  /** 画的时候大图的宽度（像素）。以后换了不同大小的大图，按比例缩放旧的笔画 */
  width: number;
}

type Tool = { kind: 'pencil'; color: string } | { kind: 'eraser' };

const TAG = '[台历涂鸦]';
const STICKER_WIDTH = 0.22; // 新贴纸默认占图片宽度的 22%
const LONG_PRESS = 600; // 手机上长按多少毫秒删掉贴纸
const HISTORY_LIMIT = 80;

const ICONS = {
  eraser: '<path d="M4 16l8-8 6 6-6 6H8z"/><path d="M12 20h8"/><path d="M8 12l6 6"/>',
  sticker: '<path d="M5 4h10l4 4v10a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"/><path d="M15 4v4h4"/><path d="M9 14c1 1.4 4 1.4 5 0"/><circle cx="9.5" cy="10" r=".6"/><circle cx="13.5" cy="10" r=".6"/>',
  undo: '<path d="M9 9H4V4"/><path d="M4.5 9A8 8 0 1 1 6 17"/>',
  clear: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>',
  save: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>',
};

export class DoodleBoard {
  private readonly root: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly frame: HTMLElement;
  private readonly img: HTMLImageElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly stickerLayer: HTMLElement;
  private readonly box: HTMLElement;
  private readonly confirm: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly undoBtn: HTMLButtonElement;
  private readonly toolButtons = new Map<string, HTMLButtonElement>();

  private state: BoardState = { strokes: [], stickers: [] };
  private history: BoardState[] = [];
  private tool: Tool;
  private drawing: { stroke: Stroke; renderer: StrokeRenderer; t0: number; id: number } | null = null;
  private ready = false;
  private saveTimer = 0;
  private toastTimer = 0;
  private readonly abort = new AbortController();

  constructor(
    container: HTMLElement,
    private readonly opt: DoodleOptions,
  ) {
    this.tool = { kind: 'pencil', color: opt.colors[0]?.color ?? '#2B2A33' };

    this.root = el('div', 'doodle');
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', `${opt.title}（可以涂鸦）`);

    // 台历 + 画布 + 贴纸层：三层一样大，叠在一起
    this.stage = el('div', 'doodle-stage');
    this.frame = el('div', 'doodle-frame');
    this.img = document.createElement('img');
    this.img.className = 'doodle-img';
    this.img.alt = opt.title;
    this.img.draggable = false;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'doodle-canvas';
    this.ctx = this.canvas.getContext('2d')!;
    this.stickerLayer = el('div', 'doodle-stickers');
    this.frame.append(this.img, this.canvas, this.stickerLayer);
    this.stage.appendChild(this.frame);

    // 工具栏
    const tools = el('div', 'doodle-tools');
    tools.setAttribute('role', 'toolbar');
    tools.setAttribute('aria-label', '涂鸦工具');
    for (const c of opt.colors) {
      const b = toolButton(`${c.name}色铅笔`, c.name, `<circle cx="12" cy="12" r="7" fill="${c.color}" stroke="none"/>`);
      b.classList.add('is-color');
      b.style.setProperty('--swatch', c.color);
      b.addEventListener('click', () => this.setTool({ kind: 'pencil', color: c.color }));
      this.toolButtons.set(`pencil:${c.color}`, b);
      tools.appendChild(b);
    }
    const eraser = toolButton('橡皮（只擦画的线）', '橡皮', ICONS.eraser);
    eraser.addEventListener('click', () => this.setTool({ kind: 'eraser' }));
    this.toolButtons.set('eraser', eraser);
    const stickerBtn = toolButton('贴纸', '贴纸', ICONS.sticker);
    stickerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleBox();
    });
    this.undoBtn = toolButton('撤销上一步', '撤销', ICONS.undo);
    this.undoBtn.addEventListener('click', () => this.undo());
    const clearBtn = toolButton('全部清空', '清空', ICONS.clear);
    clearBtn.addEventListener('click', () => this.askClear());
    const saveBtn = toolButton('保存成图片', '保存', ICONS.save);
    saveBtn.addEventListener('click', () => void this.exportPng());
    tools.append(eraser, stickerBtn, sep(), this.undoBtn, clearBtn, saveBtn);

    // 贴纸盒
    this.box = el('div', 'doodle-box');
    this.box.hidden = true;
    this.box.setAttribute('role', 'dialog');
    this.box.setAttribute('aria-label', '贴纸盒');
    const boxTitle = el('div', 'doodle-box-title');
    boxTitle.textContent = '选一个贴纸';
    const grid = el('div', 'doodle-box-grid');
    for (const s of opt.stickers) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'doodle-box-item';
      const im = document.createElement('img');
      im.src = s.url;
      im.alt = '贴纸';
      im.draggable = false;
      im.addEventListener('error', () => {
        console.warn(`${TAG} 读不到贴纸图 public/${s.path}`);
        b.remove();
      });
      b.appendChild(im);
      b.addEventListener('click', () => {
        this.addSticker(s.path);
        this.box.hidden = true;
      });
      grid.appendChild(b);
    }
    if (opt.stickers.length === 0) grid.textContent = '还没有贴纸（desk.json 的 stickers 是空的）';
    this.box.append(boxTitle, grid);

    // 「确定要清空吗？」
    this.confirm = el('div', 'doodle-confirm');
    this.confirm.hidden = true;
    this.confirm.setAttribute('role', 'alertdialog');
    const q = el('div', 'doodle-confirm-text');
    q.textContent = '确定要清空吗？';
    const sub = el('div', 'doodle-confirm-sub');
    sub.textContent = '画的线和贴纸都会清掉（可以按「撤销」找回）';
    const row = el('div', 'doodle-confirm-row');
    const cancel = textButton('取消', 'doodle-confirm-cancel');
    cancel.addEventListener('click', () => (this.confirm.hidden = true));
    const ok = textButton('清空', 'doodle-confirm-ok');
    ok.addEventListener('click', () => {
      this.confirm.hidden = true;
      this.clearAll();
    });
    row.append(cancel, ok);
    this.confirm.append(q, sub, row);

    this.toast = el('div', 'doodle-toast');
    this.toast.hidden = true;

    this.root.append(this.stage, tools, this.box, this.confirm, this.toast);
    container.appendChild(this.root);

    this.bindEvents();
    this.setTool(this.tool);
    this.updateUndo();

    this.img.addEventListener('load', () => this.onImageReady(), { once: true });
    this.img.addEventListener('error', () => {
      console.warn(`${TAG} 读不到台历大图：${opt.imageUrl}`);
      this.stage.textContent = '台历图片暂时读不到';
      this.stage.classList.add('is-missing');
    });
    this.img.src = opt.imageUrl;
  }

  /** 关闭时调用：先把还没存的内容存好，再解除所有监听 */
  destroy(): void {
    if (this.drawing) this.finishStroke();
    this.flushSave();
    this.abort.abort();
    window.clearTimeout(this.toastTimer);
  }

  // ---------------------------------------------------------- 准备

  private onImageReady(): void {
    // 画布内部大小 = 原图像素大小；显示时跟着图片缩放
    this.canvas.width = this.img.naturalWidth;
    this.canvas.height = this.img.naturalHeight;
    this.frame.style.aspectRatio = `${this.img.naturalWidth} / ${this.img.naturalHeight}`;
    this.load();
    this.ready = true;
    this.fit();
    this.redraw();
    this.renderStickers();
  }

  /** 图片显示大小：在可用区域里尽量大，保持原图比例 */
  private fit(): void {
    if (!this.ready) return;
    const ratio = this.img.naturalWidth / this.img.naturalHeight;
    const r = this.stage.getBoundingClientRect();
    const w = Math.max(80, Math.min(r.width, r.height * ratio));
    this.frame.style.width = `${w}px`;
    this.frame.style.height = `${w / ratio}px`;
  }

  private bindEvents(): void {
    const signal = this.abort.signal;
    // 所有指针事件在涂鸦板里就停住，不让飞船（视差、以后的滑动切换）收到
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'wheel'] as const) {
      this.root.addEventListener(type, (e) => e.stopPropagation(), { signal });
    }
    this.canvas.addEventListener('pointerdown', (e) => this.onDown(e), { signal });
    this.canvas.addEventListener('pointermove', (e) => this.onMove(e), { signal });
    this.canvas.addEventListener('pointerup', (e) => this.onUp(e), { signal });
    this.canvas.addEventListener('pointercancel', (e) => this.onUp(e), { signal });
    // 手机上画的时候页面不要跟着滚动、缩放
    this.canvas.addEventListener('touchstart', (e) => e.preventDefault(), { signal, passive: false });
    this.canvas.addEventListener('touchmove', (e) => e.preventDefault(), { signal, passive: false });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });

    window.addEventListener('resize', () => this.fit(), { signal });
    new ResizeObserver(() => this.fit()).observe(this.stage);
    window.addEventListener(
      'keydown',
      (e) => {
        if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z')) {
          e.preventDefault();
          this.undo();
        }
      },
      { signal },
    );
    // 点贴纸盒外面就收起来
    this.root.addEventListener(
      'click',
      (e) => {
        if (!this.box.hidden && !this.box.contains(e.target as Node)) this.box.hidden = true;
      },
      { signal },
    );
  }

  // ---------------------------------------------------------- 画画

  private setTool(tool: Tool): void {
    this.tool = tool;
    const key = tool.kind === 'eraser' ? 'eraser' : `pencil:${tool.color}`;
    for (const [k, b] of this.toolButtons) {
      const on = k === key;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    this.canvas.classList.toggle('is-eraser', tool.kind === 'eraser');
  }

  private toCanvas(e: PointerEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - r.left) / r.width) * this.canvas.width * 10) / 10,
      y: Math.round(((e.clientY - r.top) / r.height) * this.canvas.height * 10) / 10,
    };
  }

  private onDown(e: PointerEvent): void {
    if (!this.ready || this.drawing || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    this.box.hidden = true;
    capture(this.canvas, e.pointerId);
    const stroke: Stroke = {
      tool: this.tool.kind,
      color: this.tool.kind === 'pencil' ? this.tool.color : '#000',
      seed: Math.floor(Math.random() * 2 ** 31),
      pts: [],
    };
    this.drawing = { stroke, renderer: new StrokeRenderer(this.ctx, stroke), t0: e.timeStamp, id: e.pointerId };
    this.addPoint(e);
  }

  private onMove(e: PointerEvent): void {
    if (!this.drawing || e.pointerId !== this.drawing.id) return;
    e.preventDefault();
    // 一帧里手指移动的所有中间点都要（画得快时线才不会变成折线）
    const events = e.getCoalescedEvents?.() ?? [e];
    for (const ev of events.length ? events : [e]) this.addPoint(ev);
  }

  private onUp(e: PointerEvent): void {
    if (!this.drawing || e.pointerId !== this.drawing.id) return;
    this.finishStroke();
  }

  private addPoint(e: PointerEvent): void {
    const d = this.drawing!;
    const { x, y } = this.toCanvas(e);
    const t = Math.max(0, Math.round(e.timeStamp - d.t0));
    d.stroke.pts.push(x, y, t);
    d.renderer.add(x, y, t);
  }

  private finishStroke(): void {
    const d = this.drawing!;
    this.drawing = null;
    d.renderer.end();
    if (d.stroke.pts.length === 0) return;
    this.pushHistory();
    this.state = { ...this.state, strokes: [...this.state.strokes, d.stroke] };
    this.changed();
  }

  /** 按记录把所有笔画重新画一遍（撤销、读档时） */
  private redraw(): void {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (const s of this.state.strokes) StrokeRenderer.replay(this.ctx, s);
  }

  // ---------------------------------------------------------- 贴纸

  private toggleBox(): void {
    this.confirm.hidden = true;
    this.box.hidden = !this.box.hidden;
  }

  private addSticker(src: string): void {
    this.pushHistory();
    const id = Math.max(0, ...this.state.stickers.map((s) => s.id)) + 1;
    this.state = { ...this.state, stickers: [...this.state.stickers, { id, src, x: 0.5, y: 0.5, w: STICKER_WIDTH }] };
    this.renderStickers();
    this.changed();
    const touch = window.matchMedia('(pointer: coarse)').matches;
    this.showToast(touch ? '拖动贴纸换位置，长按删掉' : '拖动贴纸换位置，双击删掉');
  }

  private removeSticker(id: number): void {
    this.pushHistory();
    this.state = { ...this.state, stickers: this.state.stickers.filter((s) => s.id !== id) };
    this.renderStickers();
    this.changed();
  }

  private renderStickers(): void {
    this.stickerLayer.replaceChildren();
    const urls = new Map(this.opt.stickers.map((s) => [s.path, s.url]));
    for (const s of this.state.stickers) {
      const im = document.createElement('img');
      im.className = 'doodle-sticker';
      im.src = urls.get(s.src) ?? s.src;
      im.alt = '贴纸';
      im.draggable = false;
      place(im, s);
      this.bindSticker(im, s);
      this.stickerLayer.appendChild(im);
    }
  }

  /** 拖动换位置；双击（电脑）或长按（手机）删掉 */
  private bindSticker(im: HTMLImageElement, s: StickerState): void {
    let drag: { id: number; sx: number; sy: number; ox: number; oy: number; moved: boolean; snapshot: BoardState } | null = null;
    let pressTimer = 0;
    im.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      capture(im, e.pointerId);
      drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: s.x, oy: s.y, moved: false, snapshot: clone(this.state) };
      im.classList.add('is-dragging');
      if (e.pointerType !== 'mouse') {
        pressTimer = window.setTimeout(() => {
          if (drag && !drag.moved) {
            drag = null;
            this.removeSticker(s.id);
          }
        }, LONG_PRESS);
      }
    });
    im.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const r = this.frame.getBoundingClientRect();
      const dx = e.clientX - drag.sx;
      const dy = e.clientY - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      window.clearTimeout(pressTimer);
      s.x = clamp01(drag.ox + dx / r.width);
      s.y = clamp01(drag.oy + dy / r.height);
      place(im, s);
    });
    const end = (e: PointerEvent) => {
      window.clearTimeout(pressTimer);
      im.classList.remove('is-dragging');
      if (!drag || e.pointerId !== drag.id) return;
      if (drag.moved) {
        this.history.push(drag.snapshot);
        if (this.history.length > HISTORY_LIMIT) this.history.shift();
        this.state = { ...this.state, stickers: this.state.stickers.map((t) => (t.id === s.id ? { ...s } : t)) };
        this.changed();
      }
      drag = null;
    };
    im.addEventListener('pointerup', end);
    im.addEventListener('pointercancel', end);
    im.addEventListener('dblclick', () => this.removeSticker(s.id));
    im.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ---------------------------------------------------------- 撤销、清空

  private pushHistory(): void {
    this.history.push(clone(this.state));
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
  }

  private undo(): void {
    const prev = this.history.pop();
    if (!prev) return;
    this.state = prev;
    this.redraw();
    this.renderStickers();
    this.changed();
  }

  private askClear(): void {
    this.box.hidden = true;
    if (this.state.strokes.length === 0 && this.state.stickers.length === 0) {
      this.showToast('台历上还什么都没有');
      return;
    }
    this.confirm.hidden = false;
    this.confirm.querySelector<HTMLButtonElement>('.doodle-confirm-cancel')?.focus();
  }

  private clearAll(): void {
    this.pushHistory();
    this.state = { strokes: [], stickers: [] };
    this.redraw();
    this.renderStickers();
    this.changed();
  }

  private updateUndo(): void {
    this.undoBtn.disabled = this.history.length === 0;
  }

  // ---------------------------------------------------------- 存档

  private changed(): void {
    this.updateUndo();
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.flushSave(), 300);
  }

  private flushSave(): void {
    window.clearTimeout(this.saveTimer);
    if (!this.ready) return;
    const data: Saved = { v: 1, width: this.canvas.width, ...this.state };
    try {
      if (data.strokes.length === 0 && data.stickers.length === 0) localStorage.removeItem(this.opt.storageKey);
      else localStorage.setItem(this.opt.storageKey, JSON.stringify(data));
    } catch (err) {
      console.warn(`${TAG} 自动保存失败（浏览器存储空间可能满了）：`, err);
      this.showToast('自动保存失败，可以先「保存成图片」');
    }
  }

  private load(): void {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(this.opt.storageKey);
    } catch {
      return;
    }
    if (!raw) return;
    try {
      const data = JSON.parse(raw) as Saved;
      if (data.v !== 1 || !Array.isArray(data.strokes) || !Array.isArray(data.stickers)) throw new Error('格式不对');
      // 换过不同大小的大图：旧笔画按比例缩放，位置还对得上
      const k = data.width ? this.canvas.width / data.width : 1;
      const strokes = data.strokes.map((s) => (k === 1 ? s : { ...s, pts: s.pts.map((v, i) => (i % 3 === 2 ? v : v * k)) }));
      this.state = { strokes, stickers: data.stickers };
    } catch (err) {
      console.warn(`${TAG} 之前保存的涂鸦读不出来，已忽略：`, err);
    }
  }

  // ---------------------------------------------------------- 保存成图片

  private async exportPng(): Promise<void> {
    if (!this.ready) return;
    this.box.hidden = true;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const c = out.getContext('2d')!;
    c.drawImage(this.img, 0, 0, W, H);
    c.drawImage(this.canvas, 0, 0);
    for (const im of this.stickerLayer.querySelectorAll<HTMLImageElement>('img')) {
      const s = this.state.stickers.find((t) => String(t.id) === im.dataset.id);
      if (!s || !im.naturalWidth) continue;
      const w = s.w * W;
      const h = (w * im.naturalHeight) / im.naturalWidth;
      c.drawImage(im, s.x * W - w / 2, s.y * H - h / 2, w, h);
    }
    try {
      const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('浏览器没有生成图片');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = this.opt.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      this.showToast('已保存成图片');
    } catch (err) {
      console.warn(`${TAG} 保存图片失败：`, err);
      this.showToast('保存失败，请再试一次');
    }
  }

  private showToast(text: string): void {
    this.toast.textContent = text;
    this.toast.hidden = false;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toast.hidden = true), 2400);
  }
}

// ------------------------------------------------------------ 小工具

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

function sep(): HTMLElement {
  return el('span', 'doodle-sep');
}

function toolButton(label: string, short: string, icon: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'doodle-tool';
  b.title = label;
  b.setAttribute('aria-label', label);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span>${short}</span>`;
  return b;
}

function textButton(text: string, className: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = text;
  return b;
}

function place(im: HTMLImageElement, s: StickerState): void {
  im.dataset.id = String(s.id);
  im.style.left = `${s.x * 100}%`;
  im.style.top = `${s.y * 100}%`;
  im.style.width = `${s.w * 100}%`;
}

function clone(s: BoardState): BoardState {
  return { strokes: [...s.strokes], stickers: s.stickers.map((t) => ({ ...t })) };
}

/** 让这根手指/鼠标的后续移动都交给这个元素（拖出边界也不断）；拿不到也不影响画画 */
function capture(target: Element, pointerId: number): void {
  try {
    target.setPointerCapture(pointerId);
  } catch {
    // 有些情况（比如指针已经抬起）拿不到，忽略
  }
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}
