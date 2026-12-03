import type { Album } from './albums';
import type { DeckState, RecordDeck } from './deck';
import type { RecordShop3D } from './scene3d';

/**
 * 音乐买手店的界面：
 *   ShelfView   点专辑柜推近以后：
 *                 鼠标移到柜子里某张专辑上 → 它往前探出、放大预览，头顶显示专辑名（没有专辑柜模型时：侧脊转过来露出封面）
 *                 按住它拖到唱片机上松手 → 开始放（拖的时候唱片机发光）
 *                 手机上：点一下专辑（转过来），再点一下唱片机
 *                 点唱片机（没有选专辑时）→ 暂停 / 继续
 *   PlayerView  点唱片机推近以后：没有专辑可选，点唱片机 = 暂停 / 继续
 *   NowPlaying  屏幕左下角的「正在播放：专辑名」+ 暂停按钮，在哪个视角都看得到
 */

const MISSING_TEXT = '这张还在路上';

/** 推近画面里能顺手点的东西（电视墙上的小蛙）：点在它上面吗、点了以后做什么 */
export interface TapTarget {
  hit(clientX: number, clientY: number): boolean;
  tap(clientX: number, clientY: number): void;
}

/** 两种推近界面共用的：底部提示、一句话气泡、点唱片机暂停 / 继续 */
abstract class ShopView {
  protected readonly root = el('div', 'rs-ui');
  protected readonly hint = el('p', 'rs-hint');
  protected readonly abort = new AbortController();
  protected readonly stage = document.querySelector<HTMLElement>('#stage');
  private readonly toastEl = el('div', 'rs-toast');
  private toastTimer = 0;
  private readonly unsubscribe: () => void;

  constructor(
    parent: HTMLElement,
    protected readonly deck: RecordDeck,
    protected readonly scene: RecordShop3D,
    private readonly frog: TapTarget | null,
  ) {
    this.toastEl.setAttribute('role', 'status');
    this.toastEl.setAttribute('aria-live', 'polite');
    this.root.append(this.toastEl, this.hint);
    parent.appendChild(this.root);
    this.stage?.addEventListener(
      'click',
      (e) => {
        // 推近的画面里也能点旁边电视墙上的小蛙：它原地说话
        if (this.frog?.hit(e.clientX, e.clientY)) this.frog.tap(e.clientX, e.clientY);
        else this.onStageClick(e);
      },
      { signal: this.abort.signal },
    );
    this.unsubscribe = deck.onChange((s) => this.render(s));
  }

  destroy(): void {
    this.abort.abort();
    this.unsubscribe();
    window.clearTimeout(this.toastTimer);
    this.scene.setDropHint('off');
    if (this.stage) this.stage.style.cursor = '';
  }

  protected abstract onStageClick(e: MouseEvent): void;
  protected abstract render(s: DeckState): void;

  /** 点唱片机：暂停 / 继续 */
  protected tapPlayer(emptyText: string): void {
    const { album, status } = this.deck.state;
    if (status === 'empty') this.toast(emptyText);
    else if (status === 'silent' && album) this.toast(`「${album.title}」${MISSING_TEXT}`);
    else this.deck.toggle();
  }

  protected toast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('on');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('on'), 2200);
  }

  protected setCursor(c: string): void {
    if (this.stage) this.stage.style.cursor = c;
  }
}

// ------------------------------------------------------------ 专辑架推近

export class ShelfView extends ShopView {
  private readonly label = el('div', 'rs-label');
  /** 鼠标悬停转过来的那张 */
  private hovered = -1;
  /** 点选的那张（手机：点一下专辑，再点唱片机） */
  private selected = -1;
  private drag: { index: number; id: number; x0: number; y0: number; ghost: HTMLElement | null; over: boolean } | null = null;
  /** 刚拖完一次，接下来那一下 click 不算数 */
  private justDragged = false;
  private readonly oldTouchAction: string;

  constructor(
    parent: HTMLElement,
    private readonly albums: Album[],
    deck: RecordDeck,
    scene: RecordShop3D,
    frog: TapTarget | null,
  ) {
    super(parent, deck, scene, frog);
    this.label.hidden = true;
    parent.appendChild(this.label);
    // 手指在画面上拖专辑时，浏览器不要把它当成滚动 / 缩放
    this.oldTouchAction = this.stage?.style.touchAction ?? '';
    if (this.stage) this.stage.style.touchAction = 'none';

    const signal = this.abort.signal;
    this.stage?.addEventListener('pointerdown', (e) => this.onDown(e), { signal });
    window.addEventListener('pointermove', (e) => this.onMove(e), { signal });
    window.addEventListener('pointerup', (e) => this.onUp(e), { signal });
    window.addEventListener('pointercancel', () => this.cancelDrag(), { signal });
    window.addEventListener('keydown', (e) => this.onKey(e), { signal });
    this.render(deck.state);
  }

  override destroy(): void {
    this.cancelDrag();
    this.scene.showFront(-1);
    if (this.stage) this.stage.style.touchAction = this.oldTouchAction;
    super.destroy();
  }

  // ---------------------------------------------------------- 悬停：转过来给你看

  /** 现在该转过来的是哪张：正在拖的不算；有点选的就是点选的；否则是鼠标下面那张 */
  private updateFront(): void {
    const i = this.drag?.ghost ? -1 : this.selected >= 0 ? this.selected : this.hovered;
    this.scene.showFront(i);
    const album = this.albums[i];
    if (!album) {
      this.label.hidden = true;
      return;
    }
    // 等它转过来再显示名字
    window.setTimeout(() => {
      const p = this.scene.frontLabelPoint(i);
      const now = this.drag?.ghost ? -1 : this.selected >= 0 ? this.selected : this.hovered;
      if (!p || now !== i) return;
      this.label.textContent = album.audioUrl ? album.fullTitle : `${album.fullTitle} · ${MISSING_TEXT}`;
      this.label.style.transform = `translate(${p.x}px, ${p.y}px)`;
      this.label.hidden = false;
    }, 120);
    this.label.hidden = true;
  }

  private select(i: number): void {
    this.selected = i;
    this.scene.setDropHint(i >= 0 ? 'ready' : 'off');
    this.updateFront();
    this.render(this.deck.state);
  }

  private putOn(i: number): void {
    const album = this.albums[i];
    if (!album) return;
    this.selected = -1;
    this.hovered = -1;
    this.scene.setDropHint('off');
    this.updateFront();
    this.deck.put(album);
    if (!album.audioUrl) this.toast(`「${album.title}」${MISSING_TEXT}`);
  }

  protected onStageClick(e: MouseEvent): void {
    if (this.justDragged) return;
    if (this.scene.isOverPlayer(e.clientX, e.clientY)) {
      if (this.selected >= 0) this.putOn(this.selected);
      else this.tapPlayer('先把架子上的一张专辑拖到唱片机上吧');
      return;
    }
    const i = this.scene.spineAt(e.clientX, e.clientY);
    // 鼠标：点专辑 = 选中它（之后点唱片机也能放）；手指：点一下专辑转过来，再点一下唱片机
    if (i >= 0) this.select(this.selected === i ? -1 : i);
    else if (this.selected >= 0) this.select(-1);
  }

  // ---------------------------------------------------------- 拖动

  private onDown(e: PointerEvent): void {
    if (e.button !== 0 || this.drag) return;
    this.justDragged = false;
    const i = this.scene.spineAt(e.clientX, e.clientY);
    if (i < 0) return;
    this.drag = { index: i, id: e.pointerId, x0: e.clientX, y0: e.clientY, ghost: null, over: false };
  }

  private onMove(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) {
      if (!d && e.pointerType === 'mouse' && e.target === this.stage?.querySelector('canvas')) this.onHover(e);
      return;
    }
    if (!d.ghost) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
      this.startDrag(d);
    }
    e.preventDefault();
    d.ghost!.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    const over = this.scene.isOverPlayer(e.clientX, e.clientY);
    if (over !== d.over) {
      d.over = over;
      d.ghost!.classList.toggle('is-over', over);
      this.scene.setDropHint(over ? 'over' : 'ready');
    }
  }

  private onHover(e: PointerEvent): void {
    const i = this.scene.spineAt(e.clientX, e.clientY);
    const overPlayer = this.scene.isOverPlayer(e.clientX, e.clientY);
    this.setCursor(i >= 0 ? 'grab' : overPlayer ? 'pointer' : '');
    if (i !== this.hovered) {
      this.hovered = i;
      if (this.selected < 0) this.updateFront();
    }
  }

  private startDrag(d: NonNullable<ShelfView['drag']>): void {
    const album = this.albums[d.index];
    const ghost = el('div', 'rs-ghost');
    const vinyl = el('div', 'rs-ghost-vinyl');
    const img = document.createElement('img');
    img.src = album.coverUrl;
    img.alt = '';
    ghost.append(vinyl, img);
    ghost.style.transform = `translate(${d.x0}px, ${d.y0}px)`;
    document.body.appendChild(ghost);
    d.ghost = ghost;
    this.selected = -1;
    this.label.hidden = true;
    this.scene.setTaken(d.index); // 架子上那张先藏起来：像是被拿在手里
    this.updateFront();
    this.root.classList.add('is-dragging');
    this.scene.setDropHint('ready');
    this.setCursor('grabbing');
  }

  private onUp(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    if (!d.ghost) return; // 没拖起来：交给 click（选中 / 点唱片机）
    this.justDragged = true;
    window.setTimeout(() => (this.justDragged = false), 0);
    this.root.classList.remove('is-dragging');
    this.scene.setDropHint('off');
    this.setCursor('');
    const ghost = d.ghost;
    if (d.over) {
      ghost.classList.add('is-dropped');
      this.scene.setTaken(-1);
      this.putOn(d.index);
      window.setTimeout(() => ghost.remove(), 320);
    } else {
      // 没放到唱片机上：飞回架子
      const p = this.scene.frontLabelPoint(d.index);
      ghost.classList.add('is-returning');
      if (p) ghost.style.transform = `translate(${p.x}px, ${p.y + 60}px) scale(0.6)`;
      window.setTimeout(() => {
        ghost.remove();
        this.scene.setTaken(-1);
      }, 300);
    }
  }

  private cancelDrag(): void {
    const d = this.drag;
    this.drag = null;
    if (!d?.ghost) return;
    d.ghost.remove();
    this.scene.setTaken(-1);
    this.root.classList.remove('is-dragging');
    this.scene.setDropHint('off');
  }

  /** 键盘：← → 挑专辑，回车放上唱片机，空格暂停 / 继续 */
  private onKey(e: KeyboardEvent): void {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      const n = this.albums.length;
      const from = this.selected >= 0 ? this.selected : e.key === 'ArrowLeft' ? 0 : -1;
      this.select((from + (e.key === 'ArrowLeft' ? -1 : 1) + n) % n);
    } else if (e.key === 'Enter' && this.selected >= 0) {
      this.putOn(this.selected);
    } else if (e.key === ' ') {
      e.preventDefault();
      this.tapPlayer('先把架子上的一张专辑拖到唱片机上吧');
    }
  }

  protected render(s: DeckState): void {
    const touch = matchMedia('(pointer: coarse)').matches;
    if (this.selected >= 0) {
      this.hint.textContent = `再点一下唱片机，放上「${this.albums[this.selected].title}」`;
    } else if (s.status === 'playing' || s.status === 'paused') {
      this.hint.textContent = touch ? '点唱片机暂停 / 继续，点另一张专辑再点唱片机换歌' : '点唱片机暂停 / 继续，拖另一张专辑上去换歌';
    } else {
      this.hint.textContent = touch ? '点一下柜子里的专辑，再点一下唱片机' : '把鼠标移到柜子里的专辑上看看，拖到唱片机上就能放';
    }
  }
}

// ------------------------------------------------------------ 唱片机推近

export class PlayerView extends ShopView {
  constructor(parent: HTMLElement, deck: RecordDeck, scene: RecordShop3D, frog: TapTarget | null) {
    super(parent, deck, scene, frog);
    this.stage?.addEventListener(
      'pointermove',
      (e) => this.setCursor(this.scene.isOverPlayer(e.clientX, e.clientY) ? 'pointer' : ''),
      { signal: this.abort.signal },
    );
    this.render(deck.state);
  }

  protected onStageClick(e: MouseEvent): void {
    if (this.scene.isOverPlayer(e.clientX, e.clientY)) this.tapPlayer('唱片机上还没有专辑，去下面的专辑柜挑一张吧');
  }

  protected render(s: DeckState): void {
    if (s.status === 'playing') this.hint.textContent = `正在放「${s.album?.title}」· 点唱片机暂停`;
    else if (s.status === 'paused') this.hint.textContent = `「${s.album?.title}」暂停了 · 点唱片机继续`;
    else if (s.status === 'ended') this.hint.textContent = `「${s.album?.title}」放完了 · 点唱片机再听一遍`;
    else this.hint.textContent = '唱片机上还没有专辑 · 去下面的专辑柜挑一张，拖过来就能放';
  }
}

// ------------------------------------------------------------ 左下角「正在播放」

const ICON_PAUSE =
  '<rect x="7" y="5.5" width="3.6" height="13" rx="1" fill="currentColor"/><rect x="13.4" y="5.5" width="3.6" height="13" rx="1" fill="currentColor"/>';
const ICON_PLAY = '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>';

export class NowPlaying {
  private readonly el = el('div', 'rs-now');
  private readonly text = el('span', 'rs-now-text');
  private readonly btn = document.createElement('button');
  private suppressed = false;
  private visible = false;

  constructor(private readonly deck: RecordDeck) {
    this.el.setAttribute('aria-live', 'polite');
    const disc = el('span', 'rs-now-disc');
    disc.setAttribute('aria-hidden', 'true');
    this.btn.type = 'button';
    this.btn.className = 'rs-now-btn';
    this.btn.addEventListener('click', () => deck.toggle());
    this.el.append(disc, this.text, this.btn);
    this.el.hidden = true;
    document.body.appendChild(this.el);
    deck.onChange(() => this.render());
  }

  /** 唱片机推近界面打开时先藏起来（唱片机就在眼前，不用重复显示） */
  setSuppressed(on: boolean): void {
    this.suppressed = on;
    this.render();
  }

  private render(): void {
    const { album, status } = this.deck.state;
    const playing = status === 'playing';
    const show = !!album && (playing || status === 'paused') && !this.suppressed;
    if (album) {
      this.text.textContent = `${playing ? '正在播放' : '已暂停'}：${album.fullTitle}`;
      this.btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${playing ? ICON_PAUSE : ICON_PLAY}</svg>`;
      this.btn.setAttribute('aria-label', playing ? '暂停' : '继续播放');
    }
    this.el.classList.toggle('is-playing', playing);
    if (show === this.visible) return;
    this.visible = show;
    if (show) {
      this.el.hidden = false;
      requestAnimationFrame(() => this.el.classList.add('on'));
    } else {
      this.el.classList.remove('on');
      window.setTimeout(() => {
        if (!this.visible) this.el.hidden = true;
      }, 250);
    }
  }
}

// ------------------------------------------------------------ 小工具

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}
