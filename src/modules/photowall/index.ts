import { commitSave, getSave } from '../../state/save';
import gsap from 'gsap';
import * as THREE from 'three';
import { isObjectAllowed, ship } from '../../scene/interaction';
import { addDebugButton } from '../../ui/debugPanel';
import { reportPhotowall } from '../achievements';
import type { FocusModule, ShipContext } from '../types';
import {
  TAG,
  applyOrder,
  captionLine,
  hangLayout,
  loadState,
  readConfig,
  readPhotos,
  saveState,
  type Photo,
  type SavedState,
  type WallConfig,
} from './photos';
import { playDing } from './sfx';
import { KICK_HOVER, KICK_LIT, PhotoWall3D } from './wall3d';
import './photowall.css';

/**
 * photowall 模块：后墙的照片墙（PRD 4.6）——「手工穿起来的绳子相框串」。
 * 不推镜头，在飞船后视角里直接玩：
 *   悬停相框    屏幕下方渐入字幕「剧名 · 日期 · 城市剧场」（有备注再加一行小字），相框以挂夹为轴轻轻晃
 *               （手机没有悬停：第一次点相框先出字幕，再点才是点亮）
 *   点相框      点亮 / 取消点亮：只有相框慢慢亮起暖白光（照片和墙面不发光，照片一直是彩色的），轻轻晃一下，「叮」
 *   拖相框      按住拖到另一个相框上松手：两张照片飞过去交换位置（电脑按住拖，手机长按 0.4 秒再拖）
 *               按着相框时暂停转视角；拖动不算点击
 *   绳子        星星月亮一直轻轻摆；点亮越多越亮，全亮时星星微微发光（不能点）
 *   小字        照片墙右下角「已点亮 x / 总数」（photos.json 的 counter.enabled 可以关掉）
 * 点亮和顺序存在浏览器里（全站存档 src/state/save.ts 的 photowall，刷新还在），「重新开始」按钮或网址加 ?reset=1 恢复初始样子。
 * 加照片 / 改场次信息：见 CLAUDE.md「照片墙」一节。
 */

/** 手机长按多久开始拖（毫秒） */
const LONG_PRESS = 400;
/** 电脑上按住移动超过多少像素算拖（手指长按前移动超过它就算放弃） */
const DRAG_PX = 6;
const TOUCH_SLOP = 10;
/** 手机上字幕显示多久后自动淡出（毫秒） */
const TOUCH_CAPTION_MS = 3500;

let wall: PhotoWall3D | null = null;
let photos: Photo[] = [];
let cfg: WallConfig = readConfig();
let state: SavedState = { lit: {}, order: [] };
/** 第几个槽位挂的是哪张照片（photos 的序号） */
let order: number[] = [];
let ui: WallUi | null = null;

function attach(shipCtx: ShipContext): void {
  const obj = shipCtx.objects.find((o) => o.def.module === 'photowall');
  if (!obj) {
    console.warn(`${TAG} objects.ts 里找不到照片墙，照片先不挂。`);
    return;
  }
  photos = readPhotos();
  cfg = readConfig();
  state = loadState();
  forgetOldOrder();
  const area = { x: obj.def.x, w: obj.def.size.w, y: obj.def.y, h: obj.def.size.h };
  wall = new PhotoWall3D(obj, shipCtx.camera, area);
  if (!photos.length) return;
  if (!wall.fromModel) wall.build(hangLayout(photos.map((p) => p.portrait), area));
  if (photos.length > wall.count) console.warn(`${TAG} 照片有 ${photos.length} 张，但只有 ${wall.count} 个相框，后面的先不挂。`);
  order = applyOrder(photos, state.order);
  ui = new WallUi(shipCtx.camera);

  // 照片读进来以后再挂（读不到的先空相框占位）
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
    wall!.setTextures(textures);
    hangAll();
  });
}

/**
 * 这套相框的名字。换相框模型（比如 Codex 加相框）时改一下它：旧的拖动顺序是按旧相框排的，清掉一次，
 * 照片按 photos.json 的顺序挂到新模型的 photo_01…；点亮的保留（按图片路径记，不受影响）
 */
const LAYOUT = 'photowall.glb@2026-12-04';

function forgetOldOrder(): void {
  const saved = getSave().photowall;
  if (saved.layout === LAYOUT) return;
  if (saved.order.length) console.info(`${TAG} 相框换成了新模型，之前拖动的顺序是占位相框时的，清掉一次，按 photos.json 的顺序挂`);
  state.order = [];
  getSave().photowall = { ...saved, order: [], layout: LAYOUT };
  commitSave();
}

/** 按 order 把照片挂到各个槽位上 */
function hangAll(): void {
  if (!wall) return;
  for (let s = 0; s < wall.count; s++) {
    const p = photos[order[s]] ?? null;
    wall.assign(s, p, p ? state.lit[p.key] === true : false);
  }
  wall.setCharmLevel(litRatio(), true);
  ui?.refresh();
}

function litRatio(): number {
  const n = Math.min(wall?.count ?? 0, photos.length);
  return n ? (wall?.litCount ?? 0) / n : 0;
}

function toggleLit(slot: number): void {
  if (!wall) return;
  const p = photos[order[slot]];
  if (!p) return;
  const on = !wall.isLit(slot);
  wall.setLit(slot, on);
  wall.kick(slot, KICK_LIT);
  if (on) playDing(cfg.ding);
  state.lit[p.key] = on;
  saveState(state);
  wall.setCharmLevel(litRatio());
  ui?.refresh();
}

function swapSlots(a: number, b: number): void {
  if (!wall) return;
  wall.swap(a, b, () => {
    [order[a], order[b]] = [order[b], order[a]];
    state.order = order.map((i) => photos[i].key);
    saveState(state);
    hangAll();
  });
}

// ------------------------------------------------------------ 飞船里的鼠标 / 手指

class WallUi {
  private readonly stage = document.querySelector<HTMLElement>('#stage')!;
  private readonly caption = document.createElement('div');
  private readonly capMain = document.createElement('p');
  private readonly capNote = document.createElement('p');
  private readonly counter = document.createElement('p');
  private readonly ghost = document.createElement('div');
  private hovered = -1;
  /** 字幕现在写的是哪个槽位（-1 = 没有） */
  private captionSlot = -1;
  private captionTimer = 0;
  private press: {
    slot: number;
    id: number;
    touch: boolean;
    x0: number;
    y0: number;
    timer: number;
    dragging: boolean;
  } | null = null;
  private dropTarget = -1;
  /** 刚拖完 / 手机刚点过：这个时间之前的 click 不算（毫秒） */
  private swallowUntil = 0;
  private last = performance.now();
  private readonly tmp = new THREE.Vector3();

  constructor(private readonly camera: THREE.Camera) {
    this.caption.className = 'pw-caption';
    this.caption.setAttribute('aria-live', 'polite');
    this.capMain.className = 'pw-caption-main';
    this.capNote.className = 'pw-caption-note';
    this.caption.append(this.capMain, this.capNote);
    this.counter.className = 'pw-counter';
    this.ghost.className = 'pw-ghost';
    document.body.append(this.caption, this.counter, this.ghost);

    this.stage.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', () => this.cancelPress());
    this.stage.addEventListener('click', (e) => this.onClick(e));
    this.stage.addEventListener('contextmenu', (e) => {
      if (this.press) e.preventDefault(); // 手机长按不弹菜单
    });
    gsap.ticker.add(() => this.tick());
  }

  /** 现在能不能玩照片墙：在飞船里、对着后墙、没推近、没在转身、剧情没禁用它 */
  private active(): boolean {
    return ship.canInteract() && ship.currentWall() === 'back' && isObjectAllowed('photo-wall');
  }

  refresh(): void {
    const total = Math.min(wall?.count ?? 0, photos.length);
    this.counter.textContent = cfg.counter.text.replace('{lit}', String(wall?.litCount ?? 0)).replace('{total}', String(total));
    reportPhotowall(wall?.litCount ?? 0, total); // 成就「线下达人」
  }

  private tick(): void {
    const now = performance.now();
    const dt = (now - this.last) / 1000;
    this.last = now;
    const back = ship.currentWall() === 'back';
    wall?.update(dt, now / 1000, back);
    // 「已点亮 x / 总数」跟着照片墙右下角走；只在平时看着后墙时显示
    const showCounter = cfg.counter.enabled && back && ship.canInteract() && !!wall?.count;
    this.counter.classList.toggle('on', showCounter);
    if (showCounter && wall) {
      const p = this.tmp.copy(wall.counterAnchor()).project(this.camera);
      this.counter.style.transform = `translate(${((p.x + 1) / 2) * window.innerWidth}px, ${((1 - p.y) / 2) * window.innerHeight}px) translate(-100%, 0)`;
    }
    if (!this.active()) {
      if (this.captionSlot >= 0 && !this.press) this.hideCaption();
      this.setHover(-1);
      if (this.press) this.cancelPress();
    }
  }

  private setHover(slot: number): void {
    if (slot === this.hovered) return;
    this.hovered = slot;
    this.stage.classList.toggle('pw-hand', slot >= 0);
    if (slot >= 0) {
      wall?.kick(slot, KICK_HOVER);
      this.showCaption(slot);
    } else if (!matchMedia('(pointer: coarse)').matches) {
      this.hideCaption();
    }
  }

  private showCaption(slot: number): void {
    const p = photos[order[slot]];
    if (!p) return;
    window.clearTimeout(this.captionTimer);
    this.captionSlot = slot;
    this.capMain.textContent = captionLine(p);
    this.capNote.textContent = p.note;
    this.capNote.hidden = !p.note;
    this.caption.classList.add('on');
  }

  private hideCaption(): void {
    window.clearTimeout(this.captionTimer);
    this.captionSlot = -1;
    this.caption.classList.remove('on');
  }

  private onDown(e: PointerEvent): void {
    if (e.button !== 0 || !wall || !this.active()) return;
    const slot = wall.slotAt(e.clientX, e.clientY);
    if (slot < 0) return;
    ship.holdTurn(true); // 按在相框上：暂停转视角
    const touch = e.pointerType !== 'mouse';
    this.press = { slot, id: e.pointerId, touch, x0: e.clientX, y0: e.clientY, timer: 0, dragging: false };
    if (touch) {
      // 手机：长按 0.4 秒才开始拖（短按是看字幕 / 点亮）
      this.press.timer = window.setTimeout(() => {
        if (!this.press) return;
        navigator.vibrate?.(15);
        this.startDrag(this.press.x0, this.press.y0);
      }, LONG_PRESS);
    }
  }

  private onMove(e: PointerEvent): void {
    const p = this.press;
    if (p && e.pointerId === p.id) {
      const moved = Math.hypot(e.clientX - p.x0, e.clientY - p.y0);
      if (!p.dragging) {
        if (!p.touch && moved > DRAG_PX) this.startDrag(e.clientX, e.clientY);
        else if (p.touch && moved > TOUCH_SLOP) this.cancelPress(); // 长按前手指挪开了：不算
      }
      if (p.dragging) this.dragTo(e.clientX, e.clientY);
      return;
    }
    // 电脑上：鼠标移到相框上出字幕、晃一下
    if (e.pointerType === 'mouse' && wall && this.stage.contains(e.target as Node)) {
      this.setHover(this.active() ? wall.slotAt(e.clientX, e.clientY) : -1);
    } else if (e.pointerType === 'mouse') {
      this.setHover(-1);
    }
  }

  private startDrag(x: number, y: number): void {
    const p = this.press;
    if (!p || !wall) return;
    p.dragging = true;
    window.clearTimeout(p.timer);
    const photo = photos[order[p.slot]];
    this.ghost.style.backgroundImage = photo ? `url("${photo.url}")` : '';
    this.ghost.classList.toggle('is-landscape', photo ? !photo.portrait : false);
    this.ghost.classList.add('on');
    document.body.classList.add('pw-dragging');
    this.hideCaption();
    this.dragTo(x, y);
  }

  private dragTo(x: number, y: number): void {
    this.ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, -60%) rotate(-4deg)`;
    const t = wall ? wall.slotAt(x, y) : -1;
    const target = t === this.press?.slot ? -1 : t;
    if (target !== this.dropTarget) {
      this.dropTarget = target;
      if (target >= 0) wall?.kick(target, KICK_HOVER * 0.7);
      this.ghost.classList.toggle('is-over', target >= 0);
    }
  }

  private onUp(e: PointerEvent): void {
    const p = this.press;
    if (!p || e.pointerId !== p.id) return;
    if (p.dragging) {
      const target = this.dropTarget;
      this.swallowUntil = performance.now() + 500;
      this.endPress();
      if (target >= 0) swapSlots(p.slot, target);
      return;
    }
    this.endPress();
    if (p.touch) {
      // 手机短按：第一次先出字幕，字幕已经是这一张了再点亮
      this.swallowUntil = performance.now() + 500;
      if (this.captionSlot !== p.slot) {
        wall?.kick(p.slot, KICK_HOVER);
        this.showCaption(p.slot);
      } else {
        toggleLit(p.slot);
      }
      window.clearTimeout(this.captionTimer);
      this.captionTimer = window.setTimeout(() => this.hideCaption(), TOUCH_CAPTION_MS);
    }
  }

  /** 电脑：点一下 = 点亮 / 取消点亮（拖完那一下不算） */
  private onClick(e: MouseEvent): void {
    if (performance.now() < this.swallowUntil) return;
    if (!wall || !this.active()) return;
    const slot = wall.slotAt(e.clientX, e.clientY);
    if (slot >= 0) toggleLit(slot);
  }

  private endPress(): void {
    if (this.press) window.clearTimeout(this.press.timer);
    this.press = null;
    this.dropTarget = -1;
    this.ghost.classList.remove('on', 'is-over');
    document.body.classList.remove('pw-dragging');
    ship.holdTurn(false);
  }

  private cancelPress(): void {
    this.endPress();
  }
}

// ------------------------------------------------------------ 调试面板（?debug=1）

addDebugButton('照片墙', '照片顺序复原', () => {
  state.order = [];
  saveState(state);
  order = applyOrder(photos, []);
  hangAll();
});
addDebugButton('照片墙', '全部取消点亮', () => {
  state.lit = {};
  saveState(state);
  for (let s = 0; s < (wall?.count ?? 0); s++) wall?.setLit(s, false);
  wall?.setCharmLevel(0);
  ui?.refresh();
});
addDebugButton('照片墙', '全部点亮', () => {
  for (const p of photos) state.lit[p.key] = true;
  saveState(state);
  for (let s = 0; s < (wall?.count ?? 0); s++) if (photos[order[s]]) wall?.setLit(s, true);
  wall?.setCharmLevel(litRatio());
  ui?.refresh();
});

const module: FocusModule = {
  attach,
  // 照片墙不推镜头（objects.ts 里标了 ownPointer），这两个不会被调用
  open() {},
  close() {},
};

export default module;
