import * as THREE from 'three';
import type { FocusModule, ModuleContext, ShipContext } from '../types';
import { TAG, hangLayout, loadState, readPhotos, saveState, type Photo, type SavedState } from './photos';
import { playSwitch } from './sfx';
import { PhotoViewer } from './viewer';
import { PhotoWall3D } from './wall3d';
import './photowall.css';

/**
 * photowall 模块：后墙的照片墙（PRD 4.6）。
 *   飞船里  后墙上半部分的深蓝墙是一整块照片墙（上下留空）。几根白色细绳横着串过墙面，
 *           照片按 photos.json 的日期顺序用小木夹夹在绳子上：竖照片竖相框、横照片横相框，
 *           大小不一、跟着绳子微微歪着；照片之间挂着小星星和小灯珠，像手工串起来挂在墙上的。
 *           照片一直是彩色的；相框一开始是灰的，点亮（看过）以后只有相框变成发着暖白微光的白框
 *   点照片墙 镜头推近，直接在墙上操作：
 *           点照片        点亮 / 熄灭（「咔哒」一声）
 *           双击 / 长按   大图，下面写剧名和日期，可以左右翻
 *           右下角        「已点亮 3 / 18 场」
 *   亮灭存在浏览器里，刷新、返回飞船都保持；网址加 ?reset=1 恢复初始样子。
 * 加照片：照片放进 _inbox（文件名「六位日期+演出名.jpg」），让 AI 助手整理收件箱（npm run inbox）。
 */

/** 手机上按住多久算「长按」（毫秒） */
const LONG_PRESS = 500;
/** 点一下以后等多久再点亮（这段时间里又点了一下就算双击，不改亮灭）（毫秒） */
const DOUBLE_CLICK_WAIT = 260;

let wall: PhotoWall3D | null = null;
let photos: Photo[] = [];
let state: SavedState = { lit: {} };
let view: WallView | null = null;

/** 飞船建好以后：读照片、排版，拉好绳子，把照片一张张夹上去 */
function attach(ship: ShipContext): void {
  const obj = ship.objects.find((o) => o.def.module === 'photowall');
  if (!obj) {
    console.warn(`${TAG} objects.ts 里找不到照片墙，照片先不挂。`);
    return;
  }
  photos = readPhotos();
  state = loadState();
  // 照片墙范围 = objects.ts 里那块看不见的薄片
  const area = { x: obj.def.x, w: obj.def.size.w, y: obj.def.y, h: obj.def.size.h };
  wall = new PhotoWall3D(obj, ship.camera, area);
  if (!photos.length) return;

  // 先把照片都读进来（要知道横竖才能排版），读不到的按竖照片占位
  const loader = new THREE.TextureLoader();
  void Promise.all(
    photos.map(
      (p) =>
        new Promise<THREE.Texture | null>((resolve) =>
          loader.load(p.url, resolve, undefined, () => {
            console.warn(`${TAG} 读不到照片 ${p.url}（「${p.show}」），先用空相框占位。`);
            resolve(null);
          }),
        ),
    ),
  ).then((textures) => {
    const portrait = textures.map((t) => {
      const img = t?.image as { width: number; height: number } | undefined;
      return img ? img.height >= img.width : true;
    });
    const hang = hangLayout(portrait, area);
    hang.lines.forEach((line) => wall!.addLine(line));
    hang.charms.forEach((c) => wall!.addCharm(c, hang.lines[c.line]));
    hang.slots.forEach((slot, i) => wall!.add(photos[i], textures[i], slot, state.lit[photos[i].key] ?? photos[i].lit));
    view?.refresh();
  });
}

function setLit(i: number, on: boolean): void {
  if (!wall || wall.isLit(i) === on) return;
  wall.setLit(i, on);
  state.lit[photos[i].key] = on;
  saveState(state);
  view?.refresh();
}

// ------------------------------------------------------------ 推近以后：直接在墙上操作

class WallView {
  private readonly hint = document.createElement('p');
  private readonly counter = document.createElement('p');
  private readonly abort = new AbortController();
  private readonly stage = document.querySelector<HTMLElement>('#stage');
  private press: { i: number; id: number; x0: number; y0: number; timer: number } | null = null;
  /** 等着看是不是双击的那一下单击（计时器、点的是哪张） */
  private pending = 0;
  private pendingIndex = -1;
  /** 刚长按打开大图，接下来那一下 click 不算数 */
  private swallowClick = false;
  private viewer: PhotoViewer | null = null;

  constructor(private readonly ctx: ModuleContext) {
    this.hint.className = 'pw-hint';
    const touch = matchMedia('(pointer: coarse)').matches;
    this.hint.textContent = touch ? '点照片点亮 / 熄灭 · 长按看大图' : '点照片点亮 / 熄灭 · 双击看大图';
    this.counter.className = 'pw-counter';
    this.counter.setAttribute('aria-live', 'polite');
    ctx.container.append(this.hint, this.counter);
    this.refresh();

    const signal = this.abort.signal;
    this.stage?.addEventListener('pointerdown', (e) => this.onDown(e), { signal });
    window.addEventListener('pointermove', (e) => this.onMove(e), { signal });
    window.addEventListener('pointerup', () => this.endPress(), { signal });
    window.addEventListener('pointercancel', () => this.endPress(), { signal });
    this.stage?.addEventListener('click', (e) => this.onClick(e), { signal });
    this.stage?.addEventListener('dblclick', (e) => this.onDouble(e), { signal });
  }

  destroy(): void {
    this.endPress();
    this.flushPending();
    this.abort.abort();
    this.viewer = null;
    if (this.stage) this.stage.style.cursor = '';
  }

  refresh(): void {
    const total = wall?.count || photos.length;
    this.counter.textContent = `已点亮 ${wall?.litCount ?? 0} / ${total} 场`;
  }

  /** 手机长按：看大图 */
  private onDown(e: PointerEvent): void {
    if (e.button !== 0 || !wall || this.viewer || e.pointerType === 'mouse') return;
    this.swallowClick = false;
    const i = wall.photoAt(e.clientX, e.clientY);
    if (i < 0) return;
    const timer = window.setTimeout(() => {
      this.press = null;
      this.swallowClick = true;
      this.openViewer(i);
    }, LONG_PRESS);
    this.press = { i, id: e.pointerId, x0: e.clientX, y0: e.clientY, timer };
  }

  private onMove(e: PointerEvent): void {
    const p = this.press;
    if (p && e.pointerId === p.id && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 10) this.endPress();
    // 电脑上：鼠标移到照片上变成小手
    if (!p && wall && !this.viewer && e.pointerType === 'mouse' && this.stage) {
      this.stage.style.cursor = wall.photoAt(e.clientX, e.clientY) >= 0 ? 'pointer' : '';
    }
  }

  private endPress(): void {
    if (this.press) window.clearTimeout(this.press.timer);
    this.press = null;
  }

  /** 点一下照片：点亮 / 熄灭。稍等一下，看是不是双击（双击是看大图，不改亮灭） */
  private onClick(e: MouseEvent): void {
    if (!wall || this.viewer) return;
    if (this.swallowClick) {
      this.swallowClick = false;
      return;
    }
    const i = wall.photoAt(e.clientX, e.clientY);
    if (i < 0) return;
    if (this.pendingIndex === i) {
      // 同一张又点了一下：是双击，不改亮灭（dblclick 会打开大图）
      this.cancelPending();
      return;
    }
    this.flushPending(); // 上一张还在等的，马上执行（快速连点不同照片时不会丢）
    this.pendingIndex = i;
    this.pending = window.setTimeout(() => this.flushPending(), DOUBLE_CLICK_WAIT);
  }

  /** 执行在等的那一下单击：点亮 / 熄灭 */
  private flushPending(): void {
    const i = this.pendingIndex;
    this.cancelPending();
    if (i < 0 || !wall) return;
    const on = !wall.isLit(i);
    playSwitch(on);
    setLit(i, on);
  }

  private cancelPending(): void {
    window.clearTimeout(this.pending);
    this.pendingIndex = -1;
  }

  private onDouble(e: MouseEvent): void {
    if (!wall || this.viewer) return;
    this.cancelPending();
    const i = wall.photoAt(e.clientX, e.clientY);
    if (i >= 0) this.openViewer(i);
  }

  private openViewer(i: number): void {
    this.endPress();
    this.hint.hidden = true;
    this.viewer = new PhotoViewer(this.ctx.container, photos, i, () => {
      this.viewer = null;
      this.hint.hidden = false;
    });
  }
}

const module: FocusModule = {
  attach,
  open(ctx) {
    if (!photos.length) {
      const card = document.createElement('div');
      card.className = 'placeholder-card placeholder-center';
      card.textContent = '照片还没放进来';
      ctx.container.appendChild(card);
      return;
    }
    view = new WallView(ctx);
  },
  close() {
    view?.destroy();
    view = null;
  },
};

export default module;
