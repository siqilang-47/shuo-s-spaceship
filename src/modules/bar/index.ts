import gsap from 'gsap';
import type * as THREE from 'three';
import { findPart } from '../../scene/models';
import { assetUrl, getContent } from '../../content/loadContent';
import type { Effect } from '../../state/sound';
import { addDebugButton } from '../../ui/debugPanel';
import type { FocusModule, ModuleContext, ShipContext } from '../types';
import { drawGlass, drawLocked, imageExists, mixColors, picture, type GlassColors } from './glass';
import { itemSvg } from './items';
import { COLUMNS, findRecipe, lintRecipes, type Choice, type Column, type Match, type Option, type Recipe } from './recipes';
import { clearAll, isUnlocked, unlock, unlockAll } from './save';
import { playPlop, playPour, playShake, prepareSounds } from './sfx';
import './bar.css';

/**
 * bar 模块：右墙吧台的调酒小游戏（PRD 4.7）。
 *   点吧台 → 调酒面板：基酒 / 果汁 / 水果 三列各选一个 → 「制作完成」→ 摇酒壶摇约 1.5 秒（带声音）
 *   → 弹出收藏卡（图、酒名、介绍）。命中配方就解锁进菜单；都不命中是「普通的一杯」，不进菜单。
 *   「菜单」：13 个格子，没解锁的是问号卡，解锁的显示图 + 名字，点开看介绍；隐藏款解锁后带闪光。
 * 选项、配方、文字、图片路径、摇酒声都在 public/content/drinks.json；判定在 recipes.ts；解锁存档在 save.ts。
 */
const TAG = '[吧台]';

interface DrinksContent {
  options: Record<Column, Option[]>;
  ui?: Partial<typeof UI_DEFAULT> & { columns?: Partial<Record<Column, string>> };
  shake?: { seconds?: number; sound?: string; volume?: number };
  sounds?: { pour?: string; plop?: string; volume?: number };
  locked?: string;
  plain: { name: string; description: string; image?: string };
  recipes: Recipe[];
}

const UI_DEFAULT = {
  title: '吧台 · 调一杯',
  make: '制作完成',
  pickHint: '把酒瓶、饮料和水果拖进杯子里',
  dragHint: '按住它，拖进杯子里',
  empty: '倒掉重来',
  glassEmpty: '杯子是空的',
  shaking: '摇一摇……',
  menu: '菜单',
  menuTitle: '酒单',
  collected: '已收集 {n} / {total}',
  again: '再调一杯',
  openMenu: '看看菜单',
  close: '关闭',
  newBadge: '新收藏！',
  hiddenBadge: '隐藏款',
  notInMenu: '这杯不进菜单',
};
const COLUMN_DEFAULT: Record<Column, string> = { base: '基酒', mixer: '果汁', fruit: '水果' };

let linted = false;

function content(): DrinksContent | null {
  try {
    const c = getContent().drinks as DrinksContent | null;
    if (!c || !Array.isArray(c.recipes) || !c.options) return null;
    if (!linted) {
      linted = true;
      const problems = lintRecipes(c.recipes, c.options);
      if (problems.length) console.warn(`${TAG} drinks.json 的配方有问题：\n${problems.join('\n')}`);
    }
    return c;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ 占位图的颜色

const h = (el: string, cls?: string, text?: string) => {
  const e = document.createElement(el);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

function optionColor(c: DrinksContent, col: Column, name: string): string | undefined {
  return c.options[col].find((o) => o.name === name)?.color;
}

/** 配方里这一列“代表”的选项：写死的就是它；几选一取第一个；任意 / 除了…… 就取第一个能用的 */
function representative(c: DrinksContent, col: Column, rule: Match): string | undefined {
  if (typeof rule === 'string' && optionColor(c, col, rule)) return optionColor(c, col, rule);
  if (Array.isArray(rule)) return optionColor(c, col, rule[0]);
  const not = typeof rule === 'object' ? rule.not : [];
  return c.options[col].find((o) => !not.includes(o.name))?.color;
}

function recipeColors(c: DrinksContent, r: Recipe): GlassColors {
  const liquid = r.color ?? mixColors([representative(c, 'base', r.base) ?? '#cfd8e8', representative(c, 'mixer', r.mixer) ?? '#cfd8e8']);
  const mixer = typeof r.mixer === 'string' ? optionColor(c, 'mixer', r.mixer) : Array.isArray(r.mixer) ? optionColor(c, 'mixer', r.mixer[0]) : undefined;
  return {
    liquid,
    bottom: mixer ? mixColors([liquid, mixer]) : undefined,
    fruit: representative(c, 'fruit', r.fruit),
  };
}

function plainColors(c: DrinksContent, choice: Choice): GlassColors {
  const [b, m, f] = COLUMNS.map((col) => optionColor(c, col, choice[col]) ?? '#cfd8e8');
  return { liquid: mixColors([b, m, f], [1, 2, 0.6]), bottom: m, fruit: f };
}

// ------------------------------------------------------------ 界面

/** 杯子（SVG 坐标，画布 200×240）：杯口 y=30，杯底 y=228；基酒倒 80 高，饮料再叠 70 高 */
const GLASS = { bottom: 228, rim: 30, base: 80, mixer: 70 };
const GLASS_PATH = 'M38 30 L162 30 L149 219 Q148 228 139 228 L61 228 Q52 228 51 219 Z';

interface Item {
  col: Column;
  opt: Option;
  el: HTMLElement;
  pic: HTMLElement;
}

class BarUi {
  private readonly root = h('div', 'bar');
  private readonly ui: typeof UI_DEFAULT;
  private readonly cols: Record<Column, string>;
  /** 放进杯子里的东西（松手那一刻就算数：按钮、杯子下面的清单都看它） */
  private choice: Partial<Choice> = {};
  /** 杯子画面上现在画着的（倒酒动画排着队，会比 choice 慢一点跟上） */
  private shown: Partial<Choice> = {};
  private readonly items: Item[] = [];
  private readonly makeBtn = h('button', 'bar-make') as HTMLButtonElement;
  private readonly emptyBtn = h('button', 'bar-btn bar-empty') as HTMLButtonElement;
  private readonly hint = h('p', 'bar-hint');
  private readonly slots = new Map<Column, HTMLElement>();
  private readonly glassBox = h('div', 'bar-glass');
  private readonly svg: SVGSVGElement;
  private readonly layers: Record<'base' | 'mixer', SVGRectElement>;
  private readonly stream: SVGRectElement;
  private readonly rim: SVGGElement;
  private readonly counts: HTMLElement[] = [];
  private overlay: HTMLElement | null = null;
  private menuEl: HTMLElement | null = null;
  private sound: Effect | null = null;
  private timer = 0;
  private hintTimer = 0;
  private busy = false;
  /** 杯子的动画排队：手快连着拖几样，一样一样倒。动画只管好看，不挡任何操作 */
  private queue: Promise<void> = Promise.resolve();
  /** 第几杯：做完一杯就 +1，还没倒完的旧动画看到号码变了就不再往杯子里画 */
  private round = 0;
  /** 手上正拿着东西 */
  private dragging = false;
  private readonly ghosts = new Set<HTMLElement>();
  private readonly abort = new AbortController();

  constructor(
    private readonly c: DrinksContent,
    container: HTMLElement,
  ) {
    this.ui = { ...UI_DEFAULT, ...c.ui };
    this.cols = { ...COLUMN_DEFAULT, ...c.ui?.columns };
    this.glassBox.innerHTML = GLASS_SVG;
    this.svg = this.glassBox.querySelector('svg')!;
    this.layers = {
      base: this.svg.querySelector<SVGRectElement>('.bar-lay-base')!,
      mixer: this.svg.querySelector<SVGRectElement>('.bar-lay-mixer')!,
    };
    this.stream = this.svg.querySelector<SVGRectElement>('.bar-stream')!;
    this.rim = this.svg.querySelector<SVGGElement>('.bar-rim')!;
    container.appendChild(this.root);
    this.root.appendChild(this.buildPanel());
    this.update();
    prepareSounds(c.shake?.sound ?? '', c.sounds?.pour ?? '', c.sounds?.plop ?? '');

    // Esc：先关上面盖着的卡片 / 菜单，没有盖着的再交给框架退出吧台
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || (!this.overlay && !this.menuEl)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (this.busy) return; // 正在摇，等它摇完
        if (this.overlay) this.closeOverlay();
        else this.closeMenu();
      },
      { capture: true, signal: this.abort.signal },
    );
  }

  destroy(): void {
    this.abort.abort();
    window.clearTimeout(this.timer);
    window.clearTimeout(this.hintTimer);
    this.sound?.stop();
    this.sound = null;
    for (const g of this.ghosts) g.remove(); // 拖到一半 / 倒到一半关掉
    this.ghosts.clear();
    gsap.killTweensOf([this.layers.base, this.layers.mixer, this.stream, this.rim]);
  }

  /** 调试按钮改了存档以后刷新数字和菜单 */
  refresh(): void {
    this.updateCount();
    if (this.menuEl) {
      this.closeMenu();
      this.openMenu();
    }
  }

  // ---------------------------------------------------------- 调酒面板：左边三层架子，右边杯子

  private buildPanel(): HTMLElement {
    const panel = h('section', 'bar-panel');
    panel.setAttribute('aria-label', this.ui.title);

    const head = h('header', 'bar-head');
    head.appendChild(h('h2', 'bar-title', this.ui.title));
    const right = h('div', 'bar-head-right');
    right.appendChild(this.countEl());
    const menuBtn = h('button', 'bar-btn bar-menu-btn', this.ui.menu) as HTMLButtonElement;
    menuBtn.type = 'button';
    menuBtn.addEventListener('click', () => !this.busy && this.openMenu());
    right.appendChild(menuBtn);
    head.appendChild(right);
    panel.appendChild(head);

    const body = h('div', 'bar-body');
    const shelves = h('div', 'bar-shelves');
    for (const col of COLUMNS) {
      const shelf = h('div', `bar-shelf bar-shelf-${col}`);
      shelf.appendChild(h('h3', 'bar-shelf-title', this.cols[col]));
      const row = h('div', 'bar-items');
      for (const opt of this.c.options[col]) row.appendChild(this.buildItem(col, opt));
      shelf.appendChild(row);
      shelves.appendChild(shelf);
    }
    body.appendChild(shelves);

    const mix = h('div', 'bar-mix');
    mix.appendChild(this.glassBox);
    const side = h('div', 'bar-mix-side');
    const slots = h('ul', 'bar-slots');
    for (const col of COLUMNS) {
      const li = h('li', 'bar-slot');
      this.slots.set(col, li);
      slots.appendChild(li);
    }
    side.appendChild(slots);
    side.appendChild(this.hint);
    const btns = h('div', 'bar-mix-btns');
    this.emptyBtn.type = 'button';
    this.emptyBtn.textContent = this.ui.empty;
    this.emptyBtn.addEventListener('click', () => {
      if (this.busy) return;
      this.choice = {};
      this.update();
      this.enqueue(async () => {
        this.shown = {};
        this.drawGlass(false);
      });
    });
    this.makeBtn.type = 'button';
    this.makeBtn.textContent = this.ui.make;
    this.makeBtn.addEventListener('click', () => void this.make());
    btns.append(this.emptyBtn, this.makeBtn);
    side.appendChild(btns);
    mix.appendChild(side);
    body.appendChild(mix);
    panel.appendChild(body);
    return panel;
  }

  /** 架子上的一样东西：按住拖进杯子；只点不拖会提示「拖进杯子里」；键盘回车 / 空格直接放进去 */
  private buildItem(col: Column, opt: Option): HTMLElement {
    const el = h('div', 'bar-item');
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', `${opt.name}：拖进杯子里（也可以按回车）`);
    const pic = h('div', 'bar-item-pic');
    pic.innerHTML = itemSvg(col, opt);
    if (opt.image) {
      void imageExists(opt.image).then((ok) => {
        if (!ok) return;
        const img = document.createElement('img');
        img.src = assetUrl(opt.image!);
        img.alt = '';
        img.draggable = false;
        pic.replaceChildren(img);
      });
    }
    el.append(pic, h('span', 'bar-item-name', opt.name));
    const item: Item = { col, opt, el, pic };
    this.items.push(item);

    el.addEventListener('pointerdown', (e) => this.startDrag(item, e));
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (this.busy) return;
      const r = pic.getBoundingClientRect();
      this.drop(item, this.makeGhost(item, r.left, r.top));
    });
    return el;
  }

  // ---------------------------------------------------------- 拖动

  private startDrag(item: Item, down: PointerEvent): void {
    if (this.busy || this.dragging || down.button > 0) return;
    down.preventDefault();
    const { el, pic } = item;
    try {
      el.setPointerCapture(down.pointerId);
    } catch {
      // 个别浏览器不支持也没关系，照样能拖
    }
    const r = pic.getBoundingClientRect();
    const dx = down.clientX - r.left;
    const dy = down.clientY - r.top;
    let ghost: HTMLElement | null = null;

    // 放到右边整块「杯子区」（杯子、清单、按钮那一块）都算放进杯子，再往外放宽一点
    const zone = this.glassBox.parentElement ?? this.glassBox;
    const over = (e: PointerEvent) => {
      const g = zone.getBoundingClientRect();
      const pad = 24;
      return e.clientX > g.left - pad && e.clientX < g.right + pad && e.clientY > g.top - pad && e.clientY < g.bottom + pad;
    };
    let ended = false;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== down.pointerId) return;
      if (!ghost) {
        if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 6) return;
        ghost = this.makeGhost(item, r.left, r.top);
        this.dragging = true;
        el.classList.add('is-lifted');
        this.glassBox.classList.add('is-target');
      }
      ghost.style.left = `${e.clientX - dx}px`;
      ghost.style.top = `${e.clientY - dy}px`;
      this.glassBox.classList.toggle('is-over', over(e));
    };
    const end = (e: PointerEvent, cancelled: boolean) => {
      if (e.pointerId !== down.pointerId || ended) return;
      ended = true;
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('lostpointercapture', cancel);
      el.classList.remove('is-lifted');
      this.glassBox.classList.remove('is-target', 'is-over');
      this.dragging = false;
      if (!ghost) {
        if (!cancelled) this.nudge(item); // 只点了一下
        return;
      }
      if (!cancelled && over(e)) this.drop(item, ghost);
      else this.flyBack(item, ghost);
    };
    const up = (e: PointerEvent) => end(e, false);
    const cancel = (e: PointerEvent) => end(e, true);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    // 系统把手指“抢走”了（来电、切后台、浏览器手势）却没发 pointerup：当作取消，不然下一次拖不起来
    el.addEventListener('lostpointercapture', cancel);
  }

  /** 跟着手指走的那个“拿起来的东西”（放在 body 上，不受面板位移影响） */
  private makeGhost(item: Item, x: number, y: number): HTMLElement {
    const r = item.pic.getBoundingClientRect();
    const g = h('div', 'bar-ghost');
    g.innerHTML = item.pic.innerHTML;
    g.style.width = `${r.width}px`;
    g.style.height = `${r.height}px`;
    g.style.left = `${x}px`;
    g.style.top = `${y}px`;
    document.body.appendChild(g);
    this.ghosts.add(g);
    return g;
  }

  private flyBack(item: Item, ghost: HTMLElement): void {
    const r = item.pic.getBoundingClientRect();
    gsap.to(ghost, {
      left: r.left,
      top: r.top,
      duration: 0.3,
      ease: 'power2.out',
      onComplete: () => this.dropGhost(ghost),
    });
  }

  private dropGhost(ghost: HTMLElement): void {
    ghost.remove();
    this.ghosts.delete(ghost);
  }

  /** 只点不拖：东西晃一下，杯子旁边冒提示 */
  private nudge(item: Item): void {
    item.el.classList.remove('is-nudge');
    void item.el.offsetWidth; // 让动画能重播
    item.el.classList.add('is-nudge');
    this.showHint(this.ui.dragHint);
  }

  private showHint(text: string): void {
    window.clearTimeout(this.hintTimer);
    this.hint.textContent = text;
    this.hint.classList.add('is-flash');
    this.hintTimer = window.setTimeout(() => {
      this.hint.classList.remove('is-flash');
      this.updateHint();
    }, 1800);
  }

  /** 放进杯子：松手就算放进去了（清单、按钮马上更新），倒酒动画排队慢慢播 */
  private drop(item: Item, ghost: HTMLElement): void {
    this.choice[item.col] = item.opt.name;
    this.update();
    this.enqueue(() => this.pour(item, ghost), () => this.dropGhost(ghost));
  }

  /**
   * 把一段杯子动画排进队里。出错或者超过 8 秒没播完就跳过（正常一样约 1.3 秒）（onSkip 收拾残局），
   * 保证队伍永远不会堵住。
   */
  private enqueue(fn: () => Promise<void>, onSkip?: () => void): void {
    this.queue = this.queue.then(async () => {
      if (this.abort.signal.aborted) return;
      let timer = 0;
      try {
        const ok = await Promise.race([
          fn().then(() => true),
          new Promise<boolean>((resolve) => (timer = window.setTimeout(() => resolve(false), 8000))),
        ]);
        if (!ok) {
          console.warn(`${TAG} 杯子动画超过 8 秒没播完，跳过`);
          onSkip?.();
        }
      } catch (err) {
        console.warn(`${TAG} 杯子动画出错了，跳过：`, err);
        onSkip?.();
      } finally {
        window.clearTimeout(timer);
      }
    });
  }

  /** 等排着队的杯子动画都播完（最多等 3 秒，再久就不等了，直接摇） */
  private settle(): Promise<void> {
    return Promise.race([this.queue, new Promise<void>((resolve) => window.setTimeout(resolve, 3000))]);
  }

  /** 酒和饮料是瓶子飞到杯口歪过来倒，水果是掉到杯沿上 */
  private async pour(item: Item, ghost: HTMLElement): Promise<void> {
    const { col, opt } = item;
    if (this.abort.signal.aborted) return;
    const round = this.round;
    const g = this.glassBox.getBoundingClientRect();
    const scale = g.width / 200;
    const gw = ghost.offsetWidth;
    const gh = ghost.offsetHeight;
    const vol = this.c.sounds?.volume ?? 0.7;
    // 排队期间这一样又被换掉 / 拿出来了：不用倒了，瓶子飞回去
    if (this.choice[col] !== opt.name) {
      this.flyBack(item, ghost);
      return;
    }
    {
      if (col === 'fruit') {
        // 掉到杯沿右上角
        await gsap.to(ghost, {
          left: g.left + 150 * scale - gw / 2,
          top: g.top + 4 * scale - gh * 0.75,
          scale: 0.7,
          duration: 0.3,
          ease: 'power2.in',
        });
        this.dropGhost(ghost);
        if (round !== this.round) return; // 这杯已经做完了
        void playPlop(this.c.sounds?.plop ?? '', vol);
        this.shown.fruit = opt.name;
        this.drawGlass(false, 'fruit');
      } else {
        // 瓶子飞到杯子右上方，往左歪 115°，瓶口对着杯子中间
        const tilt = -115;
        const cx = g.left + g.width / 2 + gh * 0.45;
        const cy = g.top - gh * 0.12;
        await gsap.to(ghost, { left: cx - gw / 2, top: cy - gh / 2, duration: 0.26, ease: 'power2.out' });
        await gsap.to(ghost, { rotation: tilt, duration: 0.18, ease: 'power1.inOut' });
        const mouthY = (cy + (gh / 2) * Math.abs(Math.cos((tilt * Math.PI) / 180)) - g.top) / scale;
        if (round !== this.round) {
          this.flyBack(item, ghost);
          return;
        }
        this.shown[col] = opt.name;
        void playPour(this.c.sounds?.pour ?? '', vol);
        const surface = this.levels()[col].y;
        gsap.set(this.stream, { attr: { y: mouthY, height: 0, fill: opt.color } });
        await gsap.to(this.stream, { attr: { height: Math.max(0, surface - mouthY) }, duration: 0.12, ease: 'none' });
        this.drawGlass(false, col);
        await new Promise((resolve) => gsap.delayedCall(0.45, resolve)); // 等杯子满上来
        await gsap.to(this.stream, { attr: { y: surface, height: 0 }, duration: 0.12, ease: 'none' });
        const r = item.pic.getBoundingClientRect();
        // 瓶子回架子上（不等它，下一样可以接着倒）
        gsap.to(ghost, { rotation: 0, left: r.left, top: r.top, opacity: 0.2, duration: 0.3, ease: 'power2.inOut', onComplete: () => this.dropGhost(ghost) });
      }
    }
  }

  /** 每一层酒在杯子里的位置：基酒在下，饮料叠在上面（没有基酒时饮料就在杯底） */
  private levels(): Record<'base' | 'mixer', { y: number; h: number }> {
    const baseH = this.shown.base ? GLASS.base : 0;
    const mixerH = this.shown.mixer ? GLASS.mixer : 0;
    return {
      base: { y: GLASS.bottom - baseH, h: baseH },
      mixer: { y: GLASS.bottom - baseH - mixerH, h: mixerH },
    };
  }

  /** 按现在选了什么画杯子；instant = 不要动画（倒掉重来、做完一杯） */
  private drawGlass(instant: boolean, changed?: Column): void {
    const lv = this.levels();
    for (const col of ['base', 'mixer'] as const) {
      const rect = this.layers[col];
      const name = this.shown[col];
      if (name) rect.setAttribute('fill', optionColor(this.c, col, name) ?? '#cfd8e8');
      const to = { attr: { y: lv[col].y, height: lv[col].h } };
      if (instant) gsap.set(rect, to);
      else gsap.to(rect, { ...to, duration: col === changed ? 0.55 : 0.35, ease: 'power1.out' });
    }
    // 杯沿上的水果
    const fruit = this.shown.fruit && this.c.options.fruit.find((o) => o.name === this.shown.fruit);
    if (!fruit) {
      if (instant) this.rim.replaceChildren();
      else gsap.to(this.rim, { opacity: 0, duration: 0.2, onComplete: () => this.rim.replaceChildren() });
      return;
    }
    if (changed === 'fruit' || instant) {
      const pic = this.items.find((i) => i.col === 'fruit' && i.opt === fruit)?.pic;
      const img = pic?.querySelector('img');
      this.rim.innerHTML = img
        ? `<image href="${img.src}" x="112" y="-28" width="80" height="100" preserveAspectRatio="xMidYMax meet"/>`
        : `<svg x="112" y="-28" width="80" height="100" viewBox="0 0 80 100">${itemSvg('fruit', fruit).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>`;
      gsap.fromTo(
        this.rim,
        { opacity: 1, scale: instant ? 1 : 0.4, svgOrigin: '152 50' },
        { scale: 1, duration: instant ? 0 : 0.4, ease: 'back.out(2.5)' },
      );
    }
  }

  private removeFrom(col: Column): void {
    if (this.busy || !this.choice[col]) return;
    this.choice[col] = undefined;
    this.update();
    this.enqueue(async () => {
      this.shown[col] = undefined;
      this.drawGlass(false);
    });
  }

  private countEl(): HTMLElement {
    const el = h('span', 'bar-count');
    this.counts.push(el);
    return el;
  }

  private updateCount(): void {
    const n = this.c.recipes.filter((r) => isUnlocked(r.id)).length;
    const text = this.ui.collected.replace('{n}', String(n)).replace('{total}', String(this.c.recipes.length));
    for (const el of this.counts) if (el.isConnected) el.textContent = text;
  }

  private update(): void {
    for (const it of this.items) it.el.classList.toggle('is-used', this.choice[it.col] === it.opt.name);
    for (const col of COLUMNS) {
      const li = this.slots.get(col)!;
      const name = this.choice[col];
      li.replaceChildren(h('span', 'bar-slot-label', this.cols[col]));
      li.classList.toggle('is-filled', !!name);
      if (name) {
        const dot = h('span', 'bar-dot');
        dot.style.background = optionColor(this.c, col, name) ?? '#cfd8e8';
        const x = h('button', 'bar-slot-x', '×') as HTMLButtonElement;
        x.type = 'button';
        x.setAttribute('aria-label', `把${name}拿出来`);
        x.addEventListener('click', () => this.removeFrom(col));
        li.append(dot, h('span', 'bar-slot-name', name), x);
      } else li.appendChild(h('span', 'bar-slot-name is-empty', '—'));
    }
    const ready = COLUMNS.every((col) => this.choice[col]);
    this.makeBtn.disabled = !ready || this.busy;
    this.emptyBtn.disabled = !COLUMNS.some((col) => this.choice[col]) || this.busy;
    this.updateHint();
    this.updateCount();
  }

  private updateHint(): void {
    if (this.hint.classList.contains('is-flash')) return;
    this.hint.textContent = COLUMNS.every((col) => this.choice[col]) ? '' : this.ui.pickHint;
  }

  // ---------------------------------------------------------- 摇酒 → 收藏卡

  private async make(): Promise<void> {
    if (this.busy || !COLUMNS.every((col) => this.choice[col])) return;
    const choice = { ...this.choice } as Choice;
    this.busy = true;
    this.update();
    await this.settle(); // 最后一样还在倒的话，倒完再摇
    if (this.abort.signal.aborted) return;

    const seconds = Math.max(0.3, this.c.shake?.seconds ?? 1.5);
    const stage = h('div', 'bar-overlay bar-shaking');
    stage.style.setProperty('--shake-time', `${seconds}s`);
    stage.innerHTML = SHAKER_SVG;
    stage.appendChild(h('p', 'bar-shake-text', this.ui.shaking));
    this.showOverlay(stage);
    shakeSceneShaker(seconds); // 场景里吧台上的摇酒壶也一起摇
    // 声音不等：文件慢慢查，查到了再响，动画照常按时结束
    void playShake(this.c.shake?.sound ?? '', seconds, this.c.shake?.volume ?? 0.8)
      .then((fx) => {
        if (this.abort.signal.aborted) fx.stop();
        else this.sound = fx;
      })
      .catch((err) => console.warn(`${TAG} 摇酒声没放出来：`, err));
    await new Promise<void>((resolve) => (this.timer = window.setTimeout(resolve, seconds * 1000)));
    if (this.abort.signal.aborted) return;

    const recipe = findRecipe(this.c.recipes, choice);
    const isNew = recipe ? unlock(recipe.id) : false;
    if (recipe) console.info(`${TAG} ${choice.base} + ${choice.mixer} + ${choice.fruit} → ${recipe.name}${isNew ? '（新解锁）' : ''}`);
    else console.info(`${TAG} ${choice.base} + ${choice.mixer} + ${choice.fruit} → ${this.c.plain.name}`);

    // 杯子倒空，等下一杯（卡片盖在上面，看不到这一步）
    this.round++;
    this.choice = {};
    this.shown = {};
    this.drawGlass(true);
    this.busy = false;
    this.update();
    const card = recipe ? this.recipeCard(recipe, { isNew }) : this.plainCard(choice);
    const actions = h('div', 'bar-card-actions');
    actions.append(
      this.button(this.ui.again, () => this.closeOverlay(), 'bar-btn bar-btn-primary'),
      this.button(this.ui.openMenu, () => {
        this.closeOverlay();
        this.openMenu();
      }),
    );
    card.appendChild(actions);
    const wrap = h('div', 'bar-overlay');
    wrap.appendChild(card);
    this.showOverlay(wrap);
    (actions.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true });
  }

  private recipeCard(r: Recipe, opt: { isNew?: boolean } = {}): HTMLElement {
    const card = h('article', 'bar-card');
    if (r.hidden) card.classList.add('is-hidden-drink');
    card.appendChild(picture(r.image, drawGlass(recipeColors(this.c, r)), r.name));
    const badges = h('div', 'bar-badges');
    if (opt.isNew) badges.appendChild(h('span', 'bar-badge', this.ui.newBadge));
    if (r.hidden) badges.appendChild(h('span', 'bar-badge bar-badge-hidden', this.ui.hiddenBadge));
    if (badges.childElementCount) card.appendChild(badges);
    card.appendChild(h('h3', 'bar-card-name', r.name));
    card.appendChild(h('p', 'bar-card-text', r.description));
    if (r.hidden) card.appendChild(sparkles());
    return card;
  }

  private plainCard(choice: Choice): HTMLElement {
    const card = h('article', 'bar-card is-plain');
    card.appendChild(picture(this.c.plain.image ?? '', drawGlass(plainColors(this.c, choice)), this.c.plain.name));
    card.appendChild(h('h3', 'bar-card-name', this.c.plain.name));
    card.appendChild(h('p', 'bar-card-text', this.c.plain.description));
    card.appendChild(h('p', 'bar-card-note', `${COLUMNS.map((col) => choice[col]).join(' + ')} · ${this.ui.notInMenu}`));
    return card;
  }

  private button(text: string, onClick: () => void, cls = 'bar-btn'): HTMLButtonElement {
    const b = h('button', cls, text) as HTMLButtonElement;
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  private showOverlay(el: HTMLElement): void {
    this.overlay?.remove();
    this.overlay = el;
    this.root.appendChild(el);
  }

  private closeOverlay(): void {
    this.overlay?.remove();
    this.overlay = null;
  }

  // ---------------------------------------------------------- 菜单

  private openMenu(): void {
    this.closeMenu();
    const menu = h('section', 'bar-overlay bar-menu');
    menu.setAttribute('aria-label', this.ui.menuTitle);
    const box = h('div', 'bar-menu-box');
    const head = h('header', 'bar-head');
    head.appendChild(h('h2', 'bar-title', this.ui.menuTitle));
    const right = h('div', 'bar-head-right');
    right.append(this.countEl(), this.button(this.ui.close, () => this.closeMenu(), 'bar-btn bar-close'));
    head.appendChild(right);
    box.appendChild(head);

    const grid = h('div', 'bar-grid');
    this.c.recipes.forEach((r, i) => {
      const open = isUnlocked(r.id);
      const cell = h('button', 'bar-cell') as HTMLButtonElement;
      cell.type = 'button';
      if (open) {
        if (r.hidden) cell.classList.add('is-hidden-drink');
        cell.appendChild(picture(r.image, drawGlass(recipeColors(this.c, r)), r.name));
        cell.appendChild(h('span', 'bar-cell-name', r.name));
        if (r.hidden) cell.appendChild(sparkles());
        cell.addEventListener('click', () => this.showDetail(r));
      } else {
        cell.classList.add('is-locked');
        cell.setAttribute('aria-disabled', 'true');
        cell.setAttribute('aria-label', `第 ${i + 1} 款，还没解锁`);
        cell.appendChild(picture(this.c.locked ?? '', drawLocked, '？'));
        cell.appendChild(h('span', 'bar-cell-name', '？？？'));
      }
      grid.appendChild(cell);
    });
    box.appendChild(grid);
    menu.appendChild(box);
    menu.addEventListener('click', (e) => e.target === menu && this.closeMenu()); // 点空白处关菜单
    this.menuEl = menu;
    this.root.appendChild(menu);
    this.updateCount();
  }

  private closeMenu(): void {
    this.menuEl?.remove();
    this.menuEl = null;
  }

  private showDetail(r: Recipe): void {
    const card = this.recipeCard(r);
    const actions = h('div', 'bar-card-actions');
    actions.appendChild(this.button(this.ui.close, () => this.closeOverlay(), 'bar-btn bar-btn-primary'));
    card.appendChild(actions);
    const wrap = h('div', 'bar-overlay');
    wrap.appendChild(card);
    wrap.addEventListener('click', (e) => e.target === wrap && this.closeOverlay());
    this.showOverlay(wrap);
  }
}

/** 隐藏款卡片上的闪光：一道斜着扫过的光 + 几颗一闪一闪的小星 */
function sparkles(): HTMLElement {
  const box = h('span', 'bar-sparkles');
  box.setAttribute('aria-hidden', 'true');
  box.appendChild(h('span', 'bar-sheen'));
  for (let i = 0; i < 5; i++) {
    const s = h('span', 'bar-star');
    s.style.setProperty('--i', String(i));
    s.style.setProperty('--x', `${10 + i * 19}%`);
    s.style.setProperty('--y', `${8 + ((i * 37) % 70)}%`);
    box.appendChild(s);
  }
  return box;
}

/**
 * 调酒用的杯子（200×240）：bar-lay-base / bar-lay-mixer 两层酒（代码改高度），
 * bar-stream 倒酒时的那道细流，bar-rim 杯沿上的水果。杯子是冷白描边的透明玻璃。
 */
const GLASS_SVG = `
<svg viewBox="0 0 200 240" aria-hidden="true">
  <defs>
    <clipPath id="bar-glass-inside"><path d="${GLASS_PATH}"/></clipPath>
    <linearGradient id="bar-glass-shine" x1="0" x2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".25" stop-color="#fff" stop-opacity=".05"/>
      <stop offset=".8" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".12"/>
    </linearGradient>
  </defs>
  <ellipse cx="100" cy="230" rx="70" ry="7" fill="rgba(5,8,22,.35)"/>
  <path d="${GLASS_PATH}" fill="rgba(244,245,247,.08)"/>
  <g clip-path="url(#bar-glass-inside)">
    <rect class="bar-lay-base" x="0" y="${GLASS.bottom}" width="200" height="0" fill="#cfd8e8" opacity=".92"/>
    <rect class="bar-lay-mixer" x="0" y="${GLASS.bottom}" width="200" height="0" fill="#cfd8e8" opacity=".88"/>
    <path d="${GLASS_PATH}" fill="url(#bar-glass-shine)"/>
  </g>
  <rect class="bar-stream" x="96" y="0" width="8" height="0" rx="4" fill="#cfd8e8"/>
  <path d="${GLASS_PATH}" fill="none" stroke="#f4f5f7" stroke-width="4" stroke-linejoin="round"/>
  <path d="M30 30 h140" stroke="#f4f5f7" stroke-width="5" stroke-linecap="round"/>
  <g class="bar-rim"></g>
</svg>`;

/** 摇酒壶（拉丝银三段式：壶盖、滤网、壶身） */
const SHAKER_SVG = `
<svg class="bar-shaker" viewBox="0 0 120 220" aria-hidden="true">
  <defs>
    <linearGradient id="bar-steel" x1="0" x2="1">
      <stop offset="0" stop-color="#8a94a6"/><stop offset=".35" stop-color="#f4f5f7"/>
      <stop offset=".6" stop-color="#c3c9d4"/><stop offset="1" stop-color="#7d8698"/>
    </linearGradient>
  </defs>
  <rect x="48" y="8" width="24" height="20" rx="6" fill="url(#bar-steel)"/>
  <path d="M44 28 h32 l10 38 h-52 z" fill="url(#bar-steel)"/>
  <rect x="31" y="64" width="58" height="9" rx="3" fill="#b8bec8"/>
  <path d="M32 73 h56 l-7 135 a6 6 0 0 1 -6 6 h-30 a6 6 0 0 1 -6 -6 z" fill="url(#bar-steel)"/>
  <rect x="34" y="118" width="52" height="5" fill="rgba(18,32,74,.22)"/>
</svg>`;

// ------------------------------------------------------------ 模块

let ui: BarUi | null = null;

addDebugButton('吧台调酒', '解锁全部酒', () => {
  const c = content();
  if (!c) return;
  unlockAll(c.recipes.map((r) => r.id));
  console.info(`${TAG} 调试：${c.recipes.length} 款酒全部解锁`);
  ui?.refresh();
});
addDebugButton('吧台调酒', '清空酒单', () => {
  clearAll();
  console.info(`${TAG} 调试：酒单清空了`);
  ui?.refresh();
});

// ---------------------------------------------------------- 场景里的摇酒壶（bar.glb 的 shaker）

let shaker: THREE.Object3D | null = null;
let shakerBase: { y: number; rx: number; rz: number } | null = null;
let shakerTween: gsap.core.Timeline | null = null;

/** 「制作完成」时吧台上的 shaker 跟着摇：先提起来一点，上下左右快速晃 seconds 秒，再放回原位 */
function shakeSceneShaker(seconds: number): void {
  if (!shaker || !shakerBase) return;
  const b = shakerBase;
  shakerTween?.kill();
  const s = shaker;
  const lift = 0.05;
  const beat = 0.11; // 每晃一下多少秒
  const n = Math.max(2, Math.round((seconds - 0.3) / (beat * 2)));
  const tl = gsap.timeline({
    onComplete: () => {
      s.position.y = b.y;
      s.rotation.x = b.rx;
      s.rotation.z = b.rz;
    },
  });
  tl.to(s.position, { y: b.y + lift, duration: 0.15, ease: 'power2.out' });
  for (let i = 0; i < n; i++) {
    const dir = i % 2 ? -1 : 1;
    tl.to(s.position, { y: b.y + lift + 0.025 * dir, duration: beat, ease: 'sine.inOut' });
    tl.to(s.rotation, { z: b.rz + 0.22 * dir, x: b.rx + 0.08 * dir, duration: beat, ease: 'sine.inOut' }, '<');
  }
  tl.to(s.position, { y: b.y, duration: 0.15, ease: 'power2.in' });
  tl.to(s.rotation, { x: b.rx, z: b.rz, duration: 0.15 }, '<');
  shakerTween = tl;
}

addDebugButton('吧台调酒', '摇一下摇酒壶（场景里）', () => shakeSceneShaker(1.5));

const module: FocusModule = {
  attach({ objects }: ShipContext) {
    const bar = objects.find((o) => o.def.id === 'bar');
    shaker = bar?.model ? findPart(bar.model, 'shaker') : null;
    if (shaker) shakerBase = { y: shaker.position.y, rx: shaker.rotation.x, rz: shaker.rotation.z };
    else if (bar?.model) console.warn(`${TAG} 吧台模型里找不到 shaker，「制作完成」时场景里不会摇`);
  },
  open(ctx: ModuleContext) {
    const c = content();
    if (!c) {
      console.warn(`${TAG} public/content/drinks.json 读不到或格式不对，吧台暂时用不了`);
      const card = h('div', 'placeholder-card placeholder-center', `${ctx.objectName} · 酒单还没准备好`);
      ctx.container.appendChild(card);
      return;
    }
    ui = new BarUi(c, ctx.container);
  },
  close() {
    ui?.destroy();
    ui = null;
  },
};

export default module;
