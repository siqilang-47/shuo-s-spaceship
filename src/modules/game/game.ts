import { TAG, readGameContent, type GameContent, type Level } from './content';
import { GameInput, type GameKey } from './input';
import { miniGameFor, type MiniGame } from './minigames';
import { completeAll, completeLevel, getProgress, onProgress, type Progress } from './save';
import { H, Painter, W, drawPlayer, drawStanding, gameImage, grayOutline, preloadImages } from './paint';
import { ITEM_SPRITES, PALETTE as C, npcSprite, type Sprite } from './sprites';
import './game.css';

/**
 * Shuo's adventure 的主体（PRD 4.3.2）：像素横版小游戏，画面用 Canvas 2D 画，和 3D 飞船完全分开。
 *
 *   关卡选择  5 张关卡卡片横排（序号 + 角色名，通关打勾），下面一排 5 个收藏格子
 *   关卡场景  主角从左边出生 → 往右走遇到 NPC → 靠近自动弹对话 → 选「好啊」进小游戏 / 拒绝就结束对话
 *             → 成功拿到收藏 → 继续往右走到最右边，回到关卡选择
 *   小游戏    每关一个，放在 minigames/ 里，可以单独换成真玩法（现在都是占位）
 *
 * 画面按 320×180 的“像素格”来画，按窗口大小整体放大，所以像素块是方方正正的。
 * 文字、台词都在 public/content/game.json。进度存在浏览器里（save.ts）。
 */

/** 关卡场景：整关有多长、地面高度、NPC 在哪、走多快、离 NPC 多近会弹对话 */
const WORLD = 640;
const GROUND = 146;
const NPC_X = 360;
const SPEED = 72;
const TALK_RANGE = 28;
const DEBUG = new URLSearchParams(location.search).get('debug') === '1';

type Mode = 'select' | 'level';

interface LevelState {
  index: number;
  x: number;
  facing: 1 | -1;
  /** 走路动画用 */
  step: number;
  npc: 'idle' | 'busy' | 'done';
  /** 拒绝以后要先走开一点，再走回来才会再问 */
  armed: boolean;
}

/** 对话框、小游戏、奖励、失败这些盖在画面上的东西，同一时间只有一个 */
interface Panel {
  el: HTMLElement;
  /** 键盘 ← → 选按钮、操作键确认 */
  buttons: HTMLButtonElement[];
  focus: number;
  /** 小游戏自己处理按键时为 true，主体不插手 */
  passthrough?: boolean;
  destroy?: () => void;
}

export interface GameOptions {
  /** 按 Esc 时：关掉游戏窗口 */
  onEscape: () => void;
}

export class ShuoGame {
  readonly el = div('gm');
  private readonly canvas = document.createElement('canvas');
  private readonly p: Painter;
  private readonly overlay = div('gm-overlay');
  private readonly toastEl = div('gm-toast');
  private readonly input = new GameInput();
  private readonly content: GameContent;
  private progress: Progress = getProgress();
  private mode: Mode = 'select';
  private selected = 0;
  private level: LevelState | null = null;
  private panel: Panel | null = null;
  private frame = 0;
  private last = performance.now();
  private time = 0;
  private toastTimer = 0;
  private cardRects: Array<{ x: number; y: number; w: number; h: number }> = [];
  private readonly cleanups: Array<() => void> = [];

  constructor(
    parent: HTMLElement,
    private readonly opt: GameOptions,
  ) {
    this.content = readGameContent();
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器不支持 Canvas 2D');
    this.p = new Painter(ctx);
    // 像素图先开始下载（不进加载进度条），走到那里时已经好了
    preloadImages([this.content.player, ...this.content.levels.flatMap((l) => [l.npcImage, l.background, l.reward.icon])]);
    this.canvas.className = 'gm-canvas';
    this.canvas.setAttribute('aria-label', this.content.title);
    this.toastEl.hidden = true;
    this.el.append(this.canvas, this.overlay, this.toastEl);
    if (matchMedia('(pointer: coarse)').matches) this.input.mountTouch(this.el);
    parent.appendChild(this.el);

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.el);
    this.cleanups.push(() => ro.disconnect());
    this.cleanups.push(this.input.on((k) => this.onKey(k)));
    this.cleanups.push(onProgress((p) => (this.progress = p)));
    this.canvas.addEventListener('pointermove', (e) => this.onPointer(e, false));
    this.canvas.addEventListener('click', (e) => this.onPointer(e, true));

    this.resize();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.update(dt);
      this.draw();
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.closePanel();
    this.input.destroy();
    window.clearTimeout(this.toastTimer);
    for (const fn of this.cleanups) fn();
    this.el.remove();
  }

  // ================================================================ 按键 / 点击

  private onKey(key: GameKey): void {
    if (key === 'escape') {
      this.opt.onEscape();
      return;
    }
    if (key === 'u' && DEBUG) {
      completeAll(this.content.levels);
      this.toast(this.content.ui.debugAll);
      return;
    }
    const p = this.panel;
    if (p) {
      if (p.passthrough) return; // 小游戏自己听按键
      if (key === 'left' || key === 'right') {
        if (p.buttons.length > 1) {
          p.focus = (p.focus + (key === 'left' ? -1 : 1) + p.buttons.length) % p.buttons.length;
          p.buttons.forEach((b, i) => b.classList.toggle('is-focus', i === p.focus));
        }
      } else if (key === 'action') {
        p.buttons[p.focus]?.click();
      }
      return;
    }
    if (this.mode === 'select') {
      const n = this.content.levels.length;
      if (!n) return;
      if (key === 'left') this.selected = (this.selected - 1 + n) % n;
      else if (key === 'right') this.selected = (this.selected + 1) % n;
      else if (key === 'action') this.enterLevel(this.selected);
    }
  }

  private onPointer(e: PointerEvent | MouseEvent, click: boolean): void {
    if (this.mode !== 'select' || this.panel) return;
    const r = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const y = ((e.clientY - r.top) / r.height) * H;
    const i = this.cardRects.findIndex((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
    this.canvas.style.cursor = i >= 0 ? 'pointer' : '';
    if (i < 0) return;
    this.selected = i;
    if (click) this.enterLevel(i);
  }

  // ================================================================ 流程

  private enterLevel(index: number): void {
    if (!this.content.levels[index]) return;
    this.mode = 'level';
    this.level = { index, x: 24, facing: 1, step: 0, npc: 'idle', armed: true };
    // 通关过的关卡再进来，NPC 也会再问一次（可以再玩）
  }

  private backToSelect(): void {
    const index = this.level?.index ?? 0;
    this.closePanel();
    this.level = null;
    this.mode = 'select';
    this.selected = index;
  }

  /** 靠近 NPC：弹对话。step = 第几句（1900 拒绝一次会再问第二句） */
  private talk(step: number): void {
    const lv = this.level;
    if (!lv) return;
    const level = this.content.levels[lv.index];
    const line = level.dialog[step];
    if (!line) return this.endTalk();
    lv.npc = 'busy';
    const box = div('gm-dialog');
    const name = el('p', 'gm-dialog-name', level.character);
    const text = el('p', 'gm-dialog-text', line.text);
    const row = div('gm-dialog-options');
    const yes = btn('gm-btn gm-btn-yes', line.yes);
    const no = btn('gm-btn', line.no);
    row.append(yes, no);
    box.append(name, text, row);
    yes.addEventListener('click', () => this.startMiniGame());
    no.addEventListener('click', () => (level.dialog[step + 1] ? this.talk(step + 1) : this.endTalk()));
    this.showPanel({ el: box, buttons: [yes, no], focus: 0 });
  }

  /** 拒绝了：对话结束，要走开再回来才会再问 */
  private endTalk(): void {
    this.closePanel();
    if (this.level) {
      this.level.npc = 'idle';
      this.level.armed = false;
    }
  }

  private startMiniGame(): void {
    const lv = this.level;
    if (!lv) return;
    const level = this.content.levels[lv.index];
    const box = div('gm-mini');
    const root = div('gm-mini-root');
    box.appendChild(root);
    let done = false;
    let game: MiniGame | null = null;
    const panel: Panel = { el: box, buttons: [], focus: 0, passthrough: true, destroy: () => game?.destroy() };
    this.showPanel(panel);
    try {
      game = miniGameFor(level.minigame.type)({
        root,
        level,
        ui: this.content.ui,
        player: this.content.player,
        input: this.input,
        finish: (success) => {
          if (done) return;
          done = true;
          // 等这一下按键处理完再换画面，免得同一下按键又点到下一个窗口
          window.setTimeout(() => (success ? this.win(level) : this.lose()), 0);
        },
      });
    } catch (err) {
      console.error(`${TAG} 「${level.character}」的小游戏出错了：`, err);
      this.lose();
    }
  }

  private win(level: Level): void {
    completeLevel(level.id, level.reward.item);
    if (this.level) this.level.npc = 'done';
    const box = div('gm-popup');
    box.classList.add('gm-popup-win');
    const icon = document.createElement('canvas');
    icon.className = 'gm-popup-icon';
    const art = gameImage(level.reward.icon);
    if (art) drawImageTo(icon, art);
    else drawSpriteTo(icon, ITEM_SPRITES[level.reward.item]);
    // 获得动画：图标从小弹出来、转一下，四周一圈小星星闪一下（game.css 里的 gm-popup-win）
    const burst = div('gm-burst');
    for (let i = 0; i < 8; i++) {
      const star = div('gm-burst-star');
      star.style.setProperty('--a', `${i * 45}deg`);
      burst.appendChild(star);
    }
    const iconWrap = div('gm-popup-iconwrap');
    iconWrap.append(burst, icon);
    const text = el('p', 'gm-popup-text', this.content.ui.reward.replace('{reward}', level.reward.name));
    const ok = btn('gm-btn gm-btn-yes', 'OK');
    ok.addEventListener('click', () => this.closePanel());
    box.append(iconWrap, text, ok);
    this.showPanel({ el: box, buttons: [ok], focus: 0 });
  }

  private lose(): void {
    const ui = this.content.ui;
    const box = div('gm-popup');
    const text = el('p', 'gm-popup-text', ui.fail);
    const row = div('gm-dialog-options');
    const retry = btn('gm-btn gm-btn-yes', ui.retry);
    const quit = btn('gm-btn', ui.quit);
    retry.addEventListener('click', () => this.startMiniGame());
    quit.addEventListener('click', () => this.endTalk());
    row.append(retry, quit);
    box.append(text, row);
    this.showPanel({ el: box, buttons: [retry, quit], focus: 0 });
  }

  private showPanel(p: Panel): void {
    this.closePanel();
    this.panel = p;
    p.buttons.forEach((b, i) => b.classList.toggle('is-focus', i === p.focus));
    this.overlay.appendChild(p.el);
  }

  private closePanel(): void {
    const p = this.panel;
    this.panel = null;
    if (!p) return;
    try {
      p.destroy?.();
    } catch (err) {
      console.warn(`${TAG} 关小游戏时出错：`, err);
    }
    p.el.remove();
  }

  private toast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.hidden = false;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toastEl.hidden = true), 1800);
  }

  // ================================================================ 每一帧

  private update(dt: number): void {
    this.time += dt;
    const lv = this.level;
    if (this.mode !== 'level' || !lv || this.panel) return;
    const dir = (this.input.held.right ? 1 : 0) - (this.input.held.left ? 1 : 0);
    if (dir) {
      lv.facing = dir as 1 | -1;
      lv.x = Math.max(8, lv.x + dir * SPEED * dt);
      lv.step += dt * 10;
    } else {
      lv.step = 0;
    }
    const near = Math.abs(lv.x - NPC_X) < TALK_RANGE;
    if (!near) lv.armed = true;
    if (near && lv.armed && lv.npc === 'idle') this.talk(0);
    // 走到最右边：回到关卡选择
    if (lv.x >= WORLD - 6) this.backToSelect();
  }

  private resize(): void {
    this.p.fit(this.canvas, this.el);
  }

  private draw(): void {
    this.p.clear(C.night);
    if (this.mode === 'select') this.drawSelect();
    else this.drawLevel();
  }

  // ---------------------------------------------------------------- 关卡选择

  private drawSelect(): void {
    const { levels, ui } = this.content;
    this.drawStars(0);
    this.text(ui.selectTitle, W / 2, 19, 11, C.white, 'center', 700);

    // 5 张关卡卡片
    const n = levels.length;
    const cw = 52;
    const ch = 66;
    const gap = 8;
    const x0 = Math.round((W - (n * cw + (n - 1) * gap)) / 2);
    this.cardRects = [];
    levels.forEach((lv, i) => {
      const sel = i === this.selected;
      const x = x0 + i * (cw + gap);
      const y = 32 - (sel ? 2 : 0);
      this.cardRects.push({ x, y, w: cw, h: ch });
      this.pixelBox(x, y, cw, ch, sel ? C.warm : C.silver, C.navy);
      this.text(`第 ${i + 1} 关`, x + cw / 2, y + 9, 6, C.gray, 'center');
      if (!drawStanding(this.p, lv.npcImage, x + cw / 2, y + 47, 32)) this.sprite(npcSprite(i), x + cw / 2 - 5, y + 28, 1);
      this.text(lv.character, x + cw / 2, y + 53, 7, C.white, 'center', 700);
      this.text(lv.npc, x + cw / 2, y + 61, 5, C.gray, 'center');
      // 通关：右上角绿色小方块打勾
      if (this.progress.cleared.includes(lv.id)) {
        this.rect(x + cw - 12, y + 2, 10, 10, C.green);
        this.sprite(CHECK, x + cw - 11, y + 3, 1);
      }
    });

    // 收藏栏
    const items = levels.map((l) => l.reward);
    this.text(ui.collectionTitle, W / 2, 112, 7, C.warm, 'center', 700);
    const sw = 30;
    const sgap = 12;
    const sx0 = Math.round((W - (items.length * sw + (items.length - 1) * sgap)) / 2);
    items.forEach((it, i) => {
      const got = this.progress.items.includes(it.item);
      const x = sx0 + i * (sw + sgap);
      const y = 118;
      this.pixelBox(x, y, sw, sw, got ? C.warm : C.dim, got ? C.navy : C.night);
      const art = gameImage(it.icon);
      if (art) {
        // 拿到了：原图；没拿到：代码生成的灰色轮廓
        const pic = got ? art : grayOutline(art);
        const k = 22 / Math.max(art.naturalWidth, art.naturalHeight);
        const iw = Math.round(art.naturalWidth * k);
        const ih = Math.round(art.naturalHeight * k);
        this.p.image(pic, x + Math.round((sw - iw) / 2), y + Math.round((sw - ih) / 2), iw, ih);
      } else {
        const spr = ITEM_SPRITES[it.item];
        if (spr) this.sprite(spr, x + 7, y + 7, 2, got ? undefined : C.dim);
      }
      this.text(it.label, x + sw / 2, y + sw + 8, 6, got ? C.white : C.dimText, 'center');
    });

    this.text(ui.selectHint, W / 2, 173, 6, C.gray, 'center');
  }

  // ---------------------------------------------------------------- 关卡场景

  private drawLevel(): void {
    const lv = this.level;
    if (!lv) return;
    const level = this.content.levels[lv.index];
    const cam = Math.round(Math.min(Math.max(lv.x - 120, 0), WORLD - W));
    const bg = gameImage(level.background);
    if (bg) {
      // 场景图 180 格高，比画面宽一些：跟着镜头慢慢移，走到最右边刚好露出图的最右边
      const bw = Math.round((bg.naturalWidth / bg.naturalHeight) * H);
      const bx = -Math.round((cam / (WORLD - W)) * Math.max(0, bw - W));
      this.p.image(bg, bx, 0, bw, H);
      this.rect(0, GROUND, W, 1, C.night, 0.35);
    } else {
      this.drawStars(cam * 0.3);
      // 远处的舱壁窗户（视差）
      for (let wx = 20; wx < WORLD; wx += 90) {
        const x = Math.round(wx - cam * 0.6);
        if (x < -30 || x > W) continue;
        this.pixelBox(x, 40, 26, 30, C.silver, C.night);
      }
      // 地面：浅灰白地板 + 一条胡桃木边
      this.rect(0, GROUND, W, H - GROUND, C.gray);
      this.rect(0, GROUND, W, 3, C.walnut);
      for (let gx = -(cam % 16); gx < W; gx += 16) this.rect(gx, GROUND + 9, 8, 1, C.silver);
    }

    // NPC 和它在做的事：有像素图就画图（图里已经带着钢琴、书桌这些道具），没有就画色块
    const nx = NPC_X - cam;
    const npcTop = drawStanding(this.p, level.npcImage, nx, GROUND, 32) ? GROUND - 32 : GROUND - 16;
    if (npcTop === GROUND - 16) {
      this.drawProp(level.minigame.type, nx + 14, GROUND);
      this.sprite(npcSprite(lv.index), nx - 5, GROUND - 16, 1, undefined, true);
    }
    this.text(level.character, nx, npcTop - 6, 6, C.white, 'center', 700);
    if (lv.npc === 'done') this.text('♥', nx, npcTop - 14 - Math.abs(Math.sin(this.time * 3)) * 3, 8, C.warm, 'center');

    // 最右边的出口牌子
    const ex = WORLD - 20 - cam;
    this.rect(ex, GROUND - 26, 2, 26, C.walnut);
    this.pixelBox(ex - 10, GROUND - 34, 22, 10, C.warm, C.navy);
    this.text('→', ex + 1, GROUND - 26.5, 7, C.warm, 'center', 700);

    // 主角：走路时一上一下小弹跳，往左走时左右翻转
    drawPlayer(this.p, this.content.player, Math.round(lv.x - cam), GROUND, lv.facing, lv.step);

    // 顶上：第几关 · 角色；操作提示
    this.text(`第 ${lv.index + 1} 关 · ${level.character}`, 8, 12, 7, C.white, 'left', 700);
    const hint = lv.npc === 'done' ? this.content.ui.exitHint : this.content.ui.walkHint;
    this.text(hint, W - 8, 12, 6, C.gray, 'right');
  }

  /** 每关 NPC 身边的小道具：钢琴 / 书桌 / 音箱 / 靶子 / 积木 */
  private drawProp(type: string, x: number, ground: number): void {
    switch (type) {
      case 'balance': // 钢琴
        this.rect(x, ground - 14, 24, 14, C.black);
        this.rect(x + 1, ground - 10, 22, 3, C.white);
        for (let k = 0; k < 5; k++) this.rect(x + 3 + k * 4, ground - 10, 2, 2, C.black);
        break;
      case 'jump': // 写信的小桌子 + 信
        this.rect(x, ground - 10, 20, 2, C.walnut);
        this.rect(x + 2, ground - 8, 2, 8, C.walnut);
        this.rect(x + 16, ground - 8, 2, 8, C.walnut);
        this.rect(x + 6, ground - 13, 8, 3, C.white);
        break;
      case 'rhythm': // 音箱
        this.rect(x, ground - 16, 14, 16, C.black);
        this.rect(x + 4, ground - 12, 6, 6, C.silver);
        this.rect(x + 5, ground - 4, 4, 2, C.silver);
        break;
      case 'archery': // 靶子
        this.rect(x + 8, ground - 8, 2, 8, C.walnut);
        this.rect(x + 2, ground - 22, 14, 14, C.white);
        this.rect(x + 5, ground - 19, 8, 8, C.sky);
        this.rect(x + 8, ground - 16, 2, 2, C.warm);
        break;
      case 'blocks': // 积木
        this.rect(x, ground - 6, 6, 6, C.sky);
        this.rect(x + 7, ground - 6, 6, 6, C.green);
        this.rect(x + 3, ground - 12, 6, 6, C.warm);
        break;
    }
  }

  private drawStars(offset: number): void {
    for (let i = 0; i < 40; i++) {
      const x = Math.round(((i * 73.7) % (W + 40)) - (offset % (W + 40)));
      const y = Math.round((i * 37.3) % 100) + 4;
      const xx = x < -2 ? x + W + 40 : x;
      const tw = (Math.sin(this.time * 2 + i) + 1) / 2;
      this.rect(xx, y, 1, 1, tw > 0.5 ? C.white : C.silverDim);
    }
  }

  // ---------------------------------------------------------------- 画画的小工具（按像素格）

  private rect(x: number, y: number, w: number, h: number, color: string, alpha = 1): void {
    this.p.rect(x, y, w, h, color, alpha);
  }

  private pixelBox(x: number, y: number, w: number, h: number, border: string, fill: string): void {
    this.p.pixelBox(x, y, w, h, border, fill);
  }

  private sprite(spr: Sprite | undefined, x: number, y: number, size: number, tint?: string, flip = false): void {
    this.p.sprite(spr, x, y, size, tint, flip);
  }

  private text(str: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', weight = 400): void {
    this.p.text(str, x, y, size, color, align, weight);
  }
}

/** 通关的小勾 */
const CHECK: Sprite = {
  colors: { X: C.white },
  rows: ['........', '.......X', '......X.', 'X....X..', '.X..X...', '..XX....', '........'],
};

/** 把一张像素图片原样（最近邻放大）画到小 canvas 上（奖励弹窗里用） */
function drawImageTo(canvas: HTMLCanvasElement, img: HTMLImageElement): void {
  const k = Math.max(1, Math.floor(48 / Math.max(img.naturalWidth, img.naturalHeight)));
  canvas.width = img.naturalWidth * k;
  canvas.height = img.naturalHeight * k;
  const g = canvas.getContext('2d');
  if (!g) return;
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
}

/** 把一个像素小图画到一张小 canvas 上（奖励弹窗里用） */
function drawSpriteTo(canvas: HTMLCanvasElement, spr: Sprite | undefined): void {
  const size = 6;
  const rows = spr?.rows ?? [];
  canvas.width = (rows[0]?.length ?? 8) * size;
  canvas.height = Math.max(1, rows.length) * size;
  const g = canvas.getContext('2d');
  if (!g || !spr) return;
  rows.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      const color = spr.colors[ch];
      if (!color) return;
      g.fillStyle = color;
      g.fillRect(i * size, j * size, size, size);
    }),
  );
}

function div(className: string): HTMLDivElement {
  const e = document.createElement('div');
  e.className = className;
  return e;
}

function el(tag: string, className: string, text: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
}

function btn(className: string, text: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = text;
  return b;
}
