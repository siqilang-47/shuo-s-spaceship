import './fireworks.css';
import { assetUrl } from '../../content/loadContent';
import { ship } from '../../scene/interaction';
import { attachMusic, duck, musicLevel } from '../../state/sound';
import { addDebugButton, DEBUG } from '../../ui/debugPanel';
import { noteGesture } from '../achievements';
import { isStoryActive, onStoryActiveChange } from '../story';
import type { FocusModule, ModuleContext } from '../types';
import { readConfig, type FireworksConfig } from './config';
import { FireworksEngine } from './engine';
import { GestureError, GestureSession, type HandFrame } from './gesture';
import { playBurst, playLaunch } from './sfx';
import { preloadShapes } from './shapes';
import { SpaceBackdrop } from './space';

/**
 * 前墙驾驶舱的手势烟花（PRD 4.4）。点驾驶舱窗 → 镜头穿出窗外、满屏星空 → open()。
 *
 * 界面：右上角「返回」；左下角小面板选「手势 / 按键」；手势模式右下角摄像头小画面（镜像）。
 *   按键：空格随机位置发射；点击在点的位置发射；移动鼠标 = 仙女棒。手机：点一下发射，手指滑动 = 仙女棒。
 *   手势：握拳蓄力（手的位置 = 准星，越久准星越大）→ 张开发射（蓄力越久越大）；只伸食指 = 仙女棒。
 *        选「手势」时先弹说明，同意了才请求摄像头；拒绝 / 没摄像头 / 加载失败 → 自动切回按键并提示。
 *        离开烟花界面就关摄像头。
 * 进来时背景音乐压低（sound.ts 的 duck），出去恢复。黑化剧情进行中（isStoryActive）什么都不响应。
 * 粒子：engine.ts；形状图片采样：shapes.ts；声音：sfx.ts；手势识别：gesture.ts。参数都在 public/content/fireworks.json。
 */
const TAG = '[烟花]';
const COCKPIT = 'cockpit-window';
/** 握拳蓄满力要多久（秒） */
const FULL_CHARGE = 2;
/** 手离开画面多久就取消蓄力（毫秒） */
const LOST_CANCEL = 700;
/** 比耶 ✌ 要保持多久（毫秒）才算数，免得换手势时一闪而过误触 */
const TREE_GESTURE_HOLD = 350;
/**
 * 手指左右一滑 = 流星：0.45 秒内横着走过摄像头画面宽度的 SWIPE_DIST 以上，而且主要是横着走（竖着的不到横着的 0.6）。
 * 握拳（蓄力瞄准）时不算。同一只手两次流星至少隔 SWIPE_COOLDOWN 毫秒。
 */
const SWIPE_WINDOW = 450;
/** 双手张开像飞机翅膀：两个手掌连线歪过多少度才开始倾斜 */
const STEER_START = 12;
/** 两只手都张开要保持多少毫秒才算（免得刚放完烟花、手还张着就歪了） */
const STEER_HOLD = 300;
const SWIPE_DIST = 0.28;
const SWIPE_COOLDOWN = 700;

interface HandState {
  id: string;
  frame: HandFrame | null;
  seenAt: number;
  aim: { x: number; y: number };
  charging: boolean;
  chargeStart: number;
  reticle: HTMLElement;
  /** 食指指尖最近 0.5 秒走过的位置（摄像头里的 0~1 坐标），认「左右一滑」用 */
  trail: { t: number; x: number; y: number }[];
  /** 上一次认出滑动的时间（同一只手两次之间至少隔 SWIPE_COOLDOWN） */
  lastSwipe: number;
}

type Mode = 'keys' | 'gesture';

/** 手的骨架连线（MediaPipe 21 个关键点：0 手腕，1–4 拇指，5–8 食指，9–12 中指，13–16 无名指，17–20 小指） */
const HAND_LINES: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

/** 素材文件在不在（找不到时 vite / vercel 会返回网页本身，所以也看类型） */
const existCache = new Map<string, Promise<boolean>>();
function exists(path: string): Promise<boolean> {
  if (!path) return Promise.resolve(false);
  let p = existCache.get(path);
  if (!p) {
    p = fetch(assetUrl(path), { method: 'HEAD' })
      .then((r) => r.ok && !(r.headers.get('content-type') ?? '').includes('text/html'))
      .catch(() => false);
    existCache.set(path, p);
  }
  return p;
}

class FireworksView {
  private readonly cfg: FireworksConfig;
  private readonly mobile = window.matchMedia('(pointer: coarse)').matches;
  private readonly engine: FireworksEngine;
  /** 烟花后面的太空背景（往前开的星星、路过的星球 / 流星、视角轻晃 / 倾斜） */
  private readonly space: SpaceBackdrop | null;
  /** 双手张开一高一低、视角倾斜中（这时两只手的蓄力都取消、滑动不算流星） */
  private steering = false;
  /** 两只手从什么时候开始都张着（0 = 现在不是） */
  private bothOpenSince = 0;
  private readonly root: HTMLElement;
  /** 进烟花界面：有 music 就循环放它（背景音乐自动淡出），没有就把背景音乐压低；出去时恢复 */
  private stopMusic: () => void = () => {};
  private readonly cleanups: (() => void)[] = [];
  private mode: Mode = 'keys';
  private sounds = { launch: null as string | null, burst: null as string | null };

  // 界面
  private readonly camBox: HTMLElement;
  private readonly video: HTMLVideoElement;
  private readonly camCanvas: HTMLCanvasElement;
  private readonly camLabel: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly modeBtns: Record<Mode, HTMLButtonElement>;
  private readonly toastEl: HTMLElement;
  private readonly loadingEl: HTMLElement;
  private readonly fpsEl: HTMLElement | null;
  private readonly loadingText: HTMLElement;
  private treeHinted = false;
  private readonly openedAt = performance.now();
  private modal: HTMLElement | null = null;

  // 按键模式
  private down: { id: number; x: number; y: number; t: number; type: string; drag: boolean } | null = null;
  private sparkTimer = 0;

  // 手势模式
  private session: GestureSession | null = null;
  private token = 0;
  /** 每只手（最多两只，按 HandFrame.id 分）各自的蓄力状态和准星 */
  private readonly hands = new Map<string, HandState>();
  /** 这一帧认出来的手 */
  private handFrames: HandFrame[] = [];
  private tip = { x: 0, y: 0 };
  private wasPointing = false;
  /** 比耶 ✌ 控制圣诞树：从什么时候开始比的；用过一次要先放下手势才能再用 */
  private victoryStart = 0;
  private victoryUsed = false;
  /** 用手势把树散开了：先不自动聚拢，等再比一次 ✌ */
  private treeScattered = false;

  private raf = 0;
  private last = performance.now();
  /** 最后一次有人操作的时间；停手 auto.idleSeconds 秒后开始自动放 */
  private activeAt = performance.now();
  private nextAuto = 0;
  /** 跟着节拍自动放：上一发的时间、音量的快 / 慢平均、上一帧的值、是不是正处在一个鼓点里 */
  private lastAuto = 0;
  private beatFast = 0;
  private beatSlow = 0;
  private beatPrev = 0;
  private beatArmed = false;
  private toastTimer = 0;
  private fpsTimer = 0;
  private salvoMin: { until: number; min: number } | null = null;

  constructor(ctx: ModuleContext) {
    this.cfg = readConfig();
    const ui = this.cfg.ui;
    preloadShapes(this.cfg.shapes);
    void exists(this.cfg.sounds.launch).then((ok) => (this.sounds.launch = ok ? this.cfg.sounds.launch : null));
    void exists(this.cfg.sounds.burst).then((ok) => (this.sounds.burst = ok ? this.cfg.sounds.burst : null));

    const root = (this.root = document.createElement('div'));
    root.className = 'fw-root';
    ctx.container.appendChild(root);
    document.body.classList.add('fw-open');

    this.space = this.cfg.space.enabled ? new SpaceBackdrop(root, this.cfg.space, this.mobile) : null;
    this.engine = new FireworksEngine(root, this.cfg, this.mobile);
    this.watchTilt();
    const vol = () => this.cfg.sounds.volume;
    // 升空不出声（launchSound 打开才有哨声），只在炸开时响
    this.engine.onLaunch = (s) => {
      if (this.cfg.sounds.launchSound) playLaunch(this.sounds.launch, vol(), s);
    };
    this.engine.onBurst = (b) => playBurst(this.sounds.burst, vol(), b.power, b.type === 'shape' || b.type === 'glitter' || b.type === 'crossette');

    const capture = el('div', 'fw-capture', root);
    capture.addEventListener('pointerdown', this.onDown);
    capture.addEventListener('pointermove', this.onMove);
    capture.addEventListener('pointerup', this.onUp);
    capture.addEventListener('pointercancel', this.onCancel);
    capture.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') {
        this.engine.setSparkler(null);
        this.space?.setLook(0, 0);
      }
    });


    const back = el('button', 'fw-back', root) as HTMLButtonElement;
    back.type = 'button';
    back.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg><span></span>`;
    back.querySelector('span')!.textContent = ui.back;
    back.addEventListener('click', () => ctx.close());

    const panel = el('div', 'fw-panel', root);
    el('div', 'fw-panel-title', panel).textContent = ui.modeTitle;
    const seg = el('div', 'fw-seg', panel);
    const mk = (m: Mode, text: string) => {
      const b = el('button', 'fw-seg-btn', seg) as HTMLButtonElement;
      b.type = 'button';
      b.textContent = text;
      b.addEventListener('click', () => {
        b.blur(); // 不然按空格会再点一次这个按钮
        this.chooseMode(m);
      });
      return b;
    };
    this.modeBtns = { gesture: mk('gesture', ui.gesture), keys: mk('keys', ui.keys) };
    this.hint = el('div', 'fw-hint', panel);


    this.camBox = el('div', 'fw-cam', root);
    this.camBox.hidden = true;
    const mirror = el('div', 'fw-cam-mirror', this.camBox);
    this.video = el('video', 'fw-cam-video', mirror) as HTMLVideoElement;
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.setAttribute('playsinline', '');
    // 默认不显示真实画面（看不到脸），只画手的骨架；fireworks.json 的 showCameraVideo 改成 true 才显示
    this.video.classList.toggle('fw-cam-hidden', !this.cfg.showCameraVideo);
    this.camCanvas = el('canvas', 'fw-cam-dots', mirror) as HTMLCanvasElement;
    this.camCanvas.width = 320;
    this.camCanvas.height = 240;
    this.camLabel = el('div', 'fw-cam-label', this.camBox);

    this.toastEl = el('div', 'fw-toast', root);
    this.loadingEl = el('div', 'fw-loading', root);
    this.loadingEl.hidden = true;
    el('span', 'fw-spinner', this.loadingEl);
    this.loadingText = el('span', '', this.loadingEl);
    this.loadingText.textContent = ui.loading;

    this.fpsEl = DEBUG ? el('div', 'fw-fps', root) : null;

    window.addEventListener('keydown', this.onKey);
    this.cleanups.push(() => window.removeEventListener('keydown', this.onKey));
    this.cleanups.push(
      onStoryActiveChange((on) => {
        if (!on) return;
        this.resetInput();
      }),
    );

    this.setMode('keys');
    this.startMusic();
    this.raf = requestAnimationFrame(this.frame);
  }

  /** 进来就循环放 fireworks.json 的 music（走声音管家：静音开关管它，别的音乐、背景音乐自动让开） */
  private startMusic(): void {
    const m = this.cfg.music;
    if (!m.src) {
      this.stopMusic = duck();
      return;
    }
    const audio = new Audio(assetUrl(m.src));
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = m.volume;
    audio.addEventListener('error', () => console.warn(`[手势烟花] 音乐读不到：${m.src}（fireworks.json 的 music.src）`), { once: true });
    const detach = attachMusic('fireworks', audio);
    audio.play().catch((err) => {
      if ((err as DOMException)?.name !== 'AbortError') console.info('[手势烟花] 音乐没能自动开始：', err);
    });
    this.stopMusic = () => {
      audio.pause();
      detach();
      audio.removeAttribute('src');
      audio.load();
    };
  }

  destroy(): void {
    this.token++; // 正在等摄像头 / 模型的那次作废
    this.stopGesture();
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.sparkTimer);
    window.clearTimeout(this.toastTimer);
    for (const c of this.cleanups) c();
    this.engine.dispose();
    this.space?.dispose();
    this.stopMusic();
    document.body.classList.remove('fw-open');
  }

  // ---------------------------------------------------------------- 调试

  salvo(): void {
    const { width: w, height: h } = this.engine;
    for (let k = 0; k < 5; k++) {
      this.engine.launch(w * (0.18 + k * 0.16), h * (0.26 + (k % 2) * 0.12), 1.4, { kind: 'shape' });
    }
    this.salvoMin = { until: performance.now() + 6000, min: 999 };
  }

  /** 调试：在屏幕中间炸一个指定种类（peony double ring willow glitter crossette heart） */
  testBurst(type: string): void {
    this.engine.burstAt(this.engine.width / 2, this.engine.height * 0.4, 1.2, { type: type as never });
  }

  private shapeTurn = 0;
  /** 在屏幕中间直接炸一个形状；不写名字就按 fireworks.json 的顺序轮流 */
  testShape(name?: string): string {
    const names = this.engine.shapeNames();
    if (!names.length) return '';
    name ??= names[this.shapeTurn++ % names.length];
    this.engine.burstAt(this.engine.width / 2, this.engine.height * 0.42, 1.2, { shapeName: name });
    return name;
  }

  // ---------------------------------------------------------------- 圣诞树

  /**
   * 圣诞树一直在：一进来 0.5 秒后自动聚拢；没有树（粒子不够、调试时散开了）就每帧再试一次。
   * fireworks.json 的 tree.enabled = false 关掉。
   */
  private keepTree(now: number): void {
    if (!this.cfg.tree.enabled || this.treeScattered || now - this.openedAt < 500 || this.engine.hasFormation()) return;
    this.engine.formTree();
    if (this.engine.hasFormation() && !this.treeHinted) {
      this.treeHinted = true;
      window.setTimeout(() => this.toast(this.cfg.ui.treeHint), 2500);
    }
  }

  /** 调试：树散开，下一帧自动重新聚拢 */
  regatherTree(): void {
    this.engine.releaseTree();
  }

  // ---------------------------------------------------------------- 模式

  private chooseMode(m: Mode): void {
    if (m === this.mode) return;
    if (m === 'keys') {
      this.token++;
      this.stopGesture();
      this.setMode('keys');
      return;
    }
    this.askCamera();
  }

  private setMode(m: Mode): void {
    this.mode = m;
    const ui = this.cfg.ui;
    for (const k of ['keys', 'gesture'] as Mode[]) {
      this.modeBtns[k].classList.toggle('on', k === m);
      this.modeBtns[k].setAttribute('aria-pressed', String(k === m));
    }
    this.renderHint(m === 'gesture' ? ui.hintGesture : this.mobile ? ui.hintTouch : ui.hintKeys);
    this.camBox.hidden = m !== 'gesture' || !this.session;
    this.resetInput();
  }

  /** 请求摄像头之前先说清楚：只在本机识别、不上传、不录像 */
  private askCamera(): void {
    if (this.modal) return;
    const ui = this.cfg.ui;
    const modal = (this.modal = el('div', 'fw-modal', this.root));
    const card = el('div', 'fw-modal-card', modal);
    el('p', 'fw-modal-text', card).textContent = ui.privacy;
    const row = el('div', 'fw-modal-row', card);
    const no = el('button', 'fw-btn', row) as HTMLButtonElement;
    no.type = 'button';
    no.textContent = ui.privacyCancel;
    const ok = el('button', 'fw-btn fw-btn-main', row) as HTMLButtonElement;
    ok.type = 'button';
    ok.textContent = ui.privacyOk;
    const done = () => {
      modal.remove();
      this.modal = null;
    };
    no.addEventListener('click', done);
    ok.addEventListener('click', () => {
      done();
      void this.startGesture();
    });
    ok.focus();
  }

  private async startGesture(): Promise<void> {
    const my = ++this.token;
    this.setMode('gesture');
    this.loadingEl.hidden = false;
    try {
      const s = await GestureSession.start(this.video, this.cfg.gestureFps, (f) => this.onHand(f), () => my !== this.token);
      if (my !== this.token) {
        s?.stop();
        return;
      }
      this.session = s;
      this.loadingEl.hidden = true;
      this.camBox.hidden = !s;
      this.camLabel.textContent = this.cfg.ui.noHand;
    } catch (err) {
      if (my !== this.token) return;
      this.loadingEl.hidden = true;
      const kind = err instanceof GestureError ? err.kind : 'failed';
      if (!(err instanceof GestureError)) console.warn(`${TAG} 手势识别出错：`, err);
      else console.info(`${TAG} ${err.message}`);
      this.toast(this.cfg.ui[kind]);
      this.setMode('keys');
    }
  }

  private stopGesture(): void {
    this.session?.stop();
    this.session = null;
    this.handFrames = [];
    this.clearHands();
    this.loadingEl.hidden = true;
    this.camBox.hidden = true;
  }

  private resetInput(): void {
    this.clearHands();
    this.wasPointing = false;
    this.engine.setSparkler(null);
    this.down = null;
  }

  private toast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('on');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('on'), 3600);
  }

  // ---------------------------------------------------------------- 按键模式

  private blocked(): boolean {
    return isStoryActive() || !!this.modal;
  }

  private readonly onKey = (e: KeyboardEvent) => {
    if (e.code !== 'Space' && e.key !== ' ') return;
    e.preventDefault(); // 不让页面滚动
    if (e.repeat || this.mode !== 'keys' || this.blocked()) return;
    this.touch();
    const [x, y] = this.randomSpot();
    this.engine.launch(x, y, 0.7 + Math.random() * 0.5);
  };

  private readonly onDown = (e: PointerEvent) => {
    if (this.mode !== 'keys' || this.blocked() || !e.isPrimary) return;
    this.touch();
    this.down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType, drag: false };
    if (e.pointerType !== 'mouse') (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  private readonly onMove = (e: PointerEvent) => {
    // 鼠标上下左右晃：视角往那边轻轻偏（手势模式也有）
    if (e.pointerType === 'mouse' && e.isPrimary) {
      this.space?.setLook((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    }
    if (this.mode !== 'keys' || this.blocked() || !e.isPrimary) return;
    this.touch();
    if (e.pointerType === 'mouse') {
      // 电脑：移动鼠标就是仙女棒，停下 0.3 秒后收起
      this.engine.setSparkler({ x: e.clientX, y: e.clientY });
      window.clearTimeout(this.sparkTimer);
      this.sparkTimer = window.setTimeout(() => this.engine.setSparkler(null), 300);
      return;
    }
    const d = this.down;
    if (!d || d.id !== e.pointerId) return;
    if (!d.drag && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) d.drag = true;
    if (d.drag) this.engine.setSparkler({ x: e.clientX, y: e.clientY });
  };

  private readonly onUp = (e: PointerEvent) => {
    const d = this.down;
    this.down = null;
    if (e.pointerType !== 'mouse') this.engine.setSparkler(null);
    if (!d || d.id !== e.pointerId || this.mode !== 'keys' || this.blocked()) return;
    const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (d.drag || moved > 12) return; // 滑动是仙女棒，不算点
    this.engine.sparkleAt(e.clientX, e.clientY); // 点的地方先闪一小圈亮星
    this.engine.launch(e.clientX, e.clientY, 0.8 + Math.random() * 0.35);
  };

  private readonly onCancel = () => {
    this.down = null;
    this.engine.setSparkler(null);
  };

  // ---------------------------------------------------------------- 手势模式

  private onHand(hands: HandFrame[]): void {
    this.handFrames = hands;
    const now = performance.now();
    for (const f of hands) {
      const h = this.hands.get(f.id) ?? this.newHand(f.id);
      h.frame = f;
      h.seenAt = now;
    }
    this.camLabel.textContent = hands.length ? '' : this.cfg.ui.noHand;
    this.drawDots(hands);
  }

  /** 新认出一只手：给它一个自己的准星 */
  private newHand(id: string): HandState {
    const reticle = el('div', 'fw-reticle', this.root);
    reticle.hidden = true;
    const h: HandState = { id, frame: null, seenAt: 0, aim: { x: 0, y: 0 }, charging: false, chargeStart: 0, reticle, trail: [], lastSwipe: 0 };
    this.hands.set(id, h);
    return h;
  }

  /** 所有手的蓄力取消、准星收起 */
  private clearHands(): void {
    for (const h of this.hands.values()) h.reticle.remove();
    this.hands.clear();
  }

  private anyCharging(): boolean {
    for (const h of this.hands.values()) if (h.charging) return true;
    return false;
  }

  /** 摄像头小窗上画出手的骨架：21 个关键点 + 连线（画布和视频一起镜像，所以直接用原始坐标）；两只手都画 */
  private drawDots(hands: HandFrame[]): void {
    const c = this.camCanvas.getContext('2d');
    if (!c) return;
    const { width: w, height: h } = this.camCanvas;
    c.clearRect(0, 0, w, h);
    for (const f of hands) {
      const lm = f.landmarks;
      if (!lm) continue;
      const color =
        f.pose === 'fist' ? '#ffd27a' : f.pose === 'point' ? '#ffe6b8' : f.pose === 'open' ? '#8fc8ff' : f.pose === 'victory' ? '#9ff0c8' : '#ece8ff';
      c.strokeStyle = color;
      c.fillStyle = color;
      c.lineWidth = 3;
      c.lineCap = 'round';
      c.shadowColor = color;
      c.shadowBlur = 8;
      c.beginPath();
      for (const [a, b] of HAND_LINES) {
        c.moveTo(lm[a].x * w, lm[a].y * h);
        c.lineTo(lm[b].x * w, lm[b].y * h);
      }
      c.stroke();
      for (const p of lm) {
        c.beginPath();
        c.arc(p.x * w, p.y * h, 4, 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  /** 摄像头里的位置（0~1）→ 屏幕像素。边上放大一点，手不用伸到画面最边上 */
  private toScreen(p: { x: number; y: number }): { x: number; y: number } {
    const s = (v: number) => Math.min(0.97, Math.max(0.03, (v - 0.5) * 1.4 + 0.5));
    return { x: s(p.x) * this.engine.width, y: s(p.y) * this.engine.height };
  }

  /**
   * 手势模式每一帧：两只手各管各的——握拳蓄力（准星跟着手）→ 张开发射；
   * 只伸食指 = 仙女棒（两只手都指着时跟第一只）；比耶 ✌ 停一下 = 圣诞树散开 / 再比一次聚拢。
   */
  private updateGesture(dt: number, now: number): void {
    if (this.mode !== 'gesture' || !this.session || this.blocked()) {
      this.steering = false;
      if (this.hands.size || this.wasPointing) this.resetInput();
      return;
    }
    this.updateSteering(now);
    const k = Math.min(1, dt * 14);
    let pointer: HandFrame | null = null;
    let victory = false;
    for (const h of [...this.hands.values()]) {
      const f = this.handFrames.find((x) => x.id === h.id) ?? null;
      if (!f) {
        // 这只手不见了：等一会儿再取消蓄力（可能只是一两帧没认出来）
        if (now - h.seenAt > LOST_CANCEL) {
          h.reticle.remove();
          this.hands.delete(h.id);
        }
        continue;
      }
      if (f.pose !== 'other' && (f.pose !== 'open' || h.charging)) this.touch();
      if (f.palm) {
        const t = this.toScreen(f.palm);
        h.aim.x += (t.x - h.aim.x) * k;
        h.aim.y += (t.y - h.aim.y) * k;
      }
      this.checkSwipe(h, f, now);
      if (f.pose === 'point' && f.tip) {
        pointer ??= f;
        h.charging = false;
      } else if (f.pose === 'victory') {
        victory = true;
        h.charging = false;
      } else if (f.pose === 'fist') {
        if (!h.charging && !this.steering) {
          h.charging = true;
          h.chargeStart = now;
          if (f.palm) h.aim = this.toScreen(f.palm);
        }
      } else if (f.pose === 'open' && h.charging) {
        const charge = Math.min(1, (now - h.chargeStart) / 1000 / FULL_CHARGE);
        // 蓄满力一定是图案烟花（fireworks.json 的 fullChargeShape）；没蓄满按 shapeChance 随机
        const kind = charge >= 1 && this.cfg.fullChargeShape ? 'shape' : undefined;
        this.engine.sparkleAt(h.aim.x, h.aim.y, Math.round(10 + 14 * charge)); // 张开手的地方闪一圈亮星（蓄得越久越多）
        this.engine.launch(h.aim.x, h.aim.y, 0.6 + 0.8 * charge, { kind });
        h.charging = false;
        noteGesture('fire'); // 成就「星际漫游」
      }
      this.drawReticle(h, now);
    }

    // 仙女棒：跟着第一只只伸食指的手
    if (pointer?.tip) {
      const t = this.toScreen(pointer.tip);
      if (!this.wasPointing) this.tip = t;
      this.tip.x += (t.x - this.tip.x) * Math.min(1, dt * 20);
      this.tip.y += (t.y - this.tip.y) * Math.min(1, dt * 20);
      this.engine.setSparkler({ ...this.tip });
      if (!this.wasPointing) noteGesture('sparkler');
      this.wasPointing = true;
    } else if (this.wasPointing) {
      this.engine.setSparkler(null);
      this.wasPointing = false;
    }

    // 比耶 ✌ 保持 tree.gestureHold 秒：树在就散开，散开了就聚拢；放下手势才能再来一次
    if (victory) {
      this.touch();
      if (!this.victoryStart) this.victoryStart = now;
      if (!this.victoryUsed && now - this.victoryStart > TREE_GESTURE_HOLD) {
        this.victoryUsed = true;
        this.toggleTree();
        noteGesture('tree');
      }
    } else {
      this.victoryStart = 0;
      this.victoryUsed = false;
    }
  }

  /** 看这只手的食指是不是刚刚左右一滑：是就放一颗流星（往手滑的方向飞） */
  private checkSwipe(h: HandState, f: HandFrame, now: number): void {
    if (!f.tip || f.pose === 'fist' || this.steering) {
      h.trail.length = 0;
      return;
    }
    h.trail.push({ t: now, x: f.tip.x, y: f.tip.y });
    while (h.trail.length && now - h.trail[0].t > SWIPE_WINDOW) h.trail.shift();
    if (now - h.lastSwipe < SWIPE_COOLDOWN || h.trail.length < 3) return;
    const first = h.trail[0];
    const dx = f.tip.x - first.x;
    const dy = f.tip.y - first.y;
    if (Math.abs(dx) < SWIPE_DIST || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    h.lastSwipe = now;
    h.trail.length = 0;
    this.touch();
    const dir = dx > 0 ? 1 : -1;
    const speed = Math.abs(dx) / Math.max(0.05, (now - first.t) / 1000); // 每秒滑过多少个画面宽
    // 从屏幕边上进来，高度跟着手（限制在天空上半部分）
    const y = Math.min(0.55, Math.max(0.12, (first.y + f.tip.y) / 2)) * this.engine.height;
    this.engine.meteor(dir > 0 ? -40 : this.engine.width + 40, y, dir, speed * 0.8);
    noteGesture('meteor');
  }

  /** 调试：放一颗流星（往右 / 往左轮流） */
  private meteorDir: 1 | -1 = 1;
  testMeteor(): void {
    this.engine.meteor(this.meteorDir > 0 ? -40 : this.engine.width + 40, this.engine.height * (0.18 + Math.random() * 0.25), this.meteorDir, 1.2);
    this.meteorDir = this.meteorDir > 0 ? -1 : 1;
  }

  /**
   * 手机晃一晃：视角跟着手机的倾斜轻轻偏（以刚进来时拿手机的角度为准）。
   * iPhone 要先问一次权限，只能在点屏幕的那一下问：第一次点烟花界面时问。
   */
  private watchTilt(): void {
    if (!this.mobile || !this.space || typeof DeviceOrientationEvent === 'undefined') return;
    let base: { b: number; g: number } | null = null;
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      base ??= { b: e.beta, g: e.gamma };
      // 慢慢跟上新的拿法（一直歪着拿，过几秒就当成新的「正」）
      base.b += (e.beta - base.b) * 0.004;
      base.g += (e.gamma - base.g) * 0.004;
      this.space?.setLook((e.gamma - base.g) / 22, (e.beta - base.b) / 22);
    };
    window.addEventListener('deviceorientation', onTilt);
    this.cleanups.push(() => window.removeEventListener('deviceorientation', onTilt));
    const D = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof D.requestPermission === 'function') {
      const ask = () => {
        void D.requestPermission!().catch(() => {});
      };
      this.root.addEventListener('pointerdown', ask, { once: true });
    }
  }

  /**
   * 双手张开一高一低 = 视角倾斜（12/4 第三版：握拳会和蓄力搞混，合十时两只手叠在一起摄像头认不出来，
   * 改成「两只手都张开、像飞机翅膀一样一边高一边低」，张开的手掌最好认）：
   * 左手低右手高 = 往左歪，反过来往右歪；两只手都张开保持 STEER_HOLD 毫秒、连线歪过 STEER_START 度才开始；
   * 开始后两只手的蓄力取消、手指滑动不算流星；任何一只手不张开了 / 离开画面就慢慢回正。
   */
  private updateSteering(now: number): void {
    const open = this.handFrames.filter((f) => f.palm && (f.pose === 'open' || (this.steering && f.pose === 'other')));
    if (open.length !== 2 || !this.space) {
      this.steering = false;
      this.bothOpenSince = 0;
      return;
    }
    if (!this.bothOpenSince) this.bothOpenSince = now;
    const [a, b] = open.map((f) => this.toScreen(f.palm!)).sort((p, q) => p.x - q.x);
    // 两只手要左右分开一点（叠在一起时角度乱跳）
    if (b.x - a.x < 80) {
      this.steering = false;
      return;
    }
    const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI; // 右手高 = 负数 = 往左歪
    if (!this.steering && (now - this.bothOpenSince < STEER_HOLD || Math.abs(angle) < STEER_START)) return;
    if (!this.steering) {
      this.steering = true;
      noteGesture('tilt');
      for (const h of this.hands.values()) {
        h.charging = false;
        h.trail.length = 0;
      }
    }
    this.touch();
    const max = this.cfg.space.maxRoll;
    // 歪过的角度先减掉一点死区，回到水平附近时画面也正
    const eff = Math.sign(angle) * Math.max(0, Math.abs(angle) - STEER_START * 0.5);
    this.space.setRoll(Math.max(-max, Math.min(max, eff * 1.2)));
  }

  /**
   * 玩法说明：一行一条（fireworks.json 里用 \n 分行），每行「：」前面是动作（亮一点），后面是效果。
   */
  private renderHint(text: string): void {
    this.hint.replaceChildren();
    for (const line of text.split('\n')) {
      const t = line.trim();
      if (!t) continue;
      const row = el('div', 'fw-hint-row', this.hint);
      const i = t.indexOf('：');
      if (i > 0) {
        el('span', 'fw-hint-key', row).textContent = t.slice(0, i);
        el('span', 'fw-hint-val', row).textContent = t.slice(i + 1);
      } else {
        el('span', 'fw-hint-val', row).textContent = t;
      }
    }
  }

  /** 圣诞树：在就散开（之后不自动聚拢），散开了就重新聚拢 */
  toggleTree(): void {
    if (this.engine.hasFormation()) {
      this.engine.releaseTree();
      this.treeScattered = true;
    } else {
      this.treeScattered = false; // keepTree 下一帧会重新聚拢
    }
  }

  private drawReticle(h: HandState, now: number): void {
    if (!h.charging) {
      h.reticle.hidden = true;
      return;
    }
    const charge = Math.min(1, (now - h.chargeStart) / 1000 / FULL_CHARGE);
    const size = 30 + charge * 90;
    h.reticle.hidden = false;
    h.reticle.style.width = h.reticle.style.height = `${size}px`;
    h.reticle.style.transform = `translate(${h.aim.x - size / 2}px, ${h.aim.y - size / 2}px)`;
    h.reticle.classList.toggle('full', charge >= 1);
  }

  private touch(): void {
    this.activeAt = performance.now();
  }

  /**
   * 没人操作时自动放（fireworks.json 的 auto）；在蓄力、仙女棒、弹窗、黑化剧情时不放。
   * followMusic：跟着《星宿》的节拍——每帧量音乐有多响，比最近一秒的平均响很多 = 鼓点，放一发（越响越大）；
   * 两发至少隔 beatGap 秒，安静段落 maxSeconds 秒没鼓点也放一发。量不到音乐就按 min~maxSeconds 随机放。
   */
  private updateAuto(now: number, dt: number): void {
    const a = this.cfg.auto;
    const level = a.followMusic && this.cfg.music.src ? musicLevel('fireworks') : null;
    // 一直在量（停手前也量，平均值才准）：fast = 这一瞬间，slow = 最近一秒左右
    let beat = false;
    if (level !== null) {
      this.beatFast += (level - this.beatFast) * Math.min(1, dt * 30);
      const rising = this.beatFast > this.beatPrev;
      beat = rising && this.beatFast > this.beatSlow * a.sensitivity + 0.02 && !this.beatArmed;
      this.beatArmed = this.beatFast > this.beatSlow * a.sensitivity + 0.02; // 一个鼓点只算一次，降下去才能算下一个
      this.beatPrev = this.beatFast;
      this.beatSlow += (this.beatFast - this.beatSlow) * Math.min(1, dt * 1.2);
    }
    if (!a.enabled || this.blocked() || this.anyCharging() || this.wasPointing || this.down) return;
    if (now - this.activeAt < a.idleSeconds * 1000) {
      this.nextAuto = 0;
      return;
    }
    if (level !== null && now - this.lastAuto < a.beatGap * 1000) return;
    if (level !== null) {
      // 跟着节拍：鼓点来了就放；太久没鼓点（安静段落）也放一发
      const quiet = now - this.lastAuto > a.maxSeconds * 1000;
      if (!beat && !quiet) return;
      this.lastAuto = now;
      const punch = Math.min(1, Math.max(0, this.beatFast / Math.max(0.05, this.beatSlow) - 1)); // 鼓点越重越大
      const [x, y] = this.randomSpot();
      this.engine.launch(x, y, beat ? 0.7 + 0.6 * punch : 0.7);
      return;
    }
    if (!this.nextAuto) this.nextAuto = now + 400; // 刚停手：很快放第一发
    if (now < this.nextAuto) return;
    this.nextAuto = now + (a.minSeconds + Math.random() * (a.maxSeconds - a.minSeconds)) * 1000;
    this.lastAuto = now;
    const [x, y] = this.randomSpot();
    this.engine.launch(x, y, 0.7 + Math.random() * 0.6);
  }

  /** 随机炸开的位置：有圣诞树时放在树的左右两边和上方，不挡住树 */
  private randomSpot(): [number, number] {
    const { width: w, height: h } = this.engine;
    if (!this.engine.hasFormation()) return [w * (0.15 + Math.random() * 0.7), h * (0.15 + Math.random() * 0.35)];
    const r = Math.random();
    if (r < 0.2) return [w * (0.38 + Math.random() * 0.24), h * (0.08 + Math.random() * 0.1)]; // 树顶上方
    const side = r < 0.6 ? 0 : 1;
    return [w * (side ? 0.66 + Math.random() * 0.26 : 0.08 + Math.random() * 0.26), h * (0.12 + Math.random() * 0.45)];
  }

  private readonly frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.updateGesture(dt, now);
    this.updateAuto(now, dt);
    if (this.space) {
      if (!this.steering) this.space.setRoll(0); // 两只手分开：慢慢回正
      this.space.update(dt);
      // 烟花层跟着太空一起歪（不歪时清掉，免得影响点的位置）
      const r = this.space.rollDeg;
      this.engine.canvas.style.transform = Math.abs(r) > 0.05 ? `rotate(${r.toFixed(2)}deg)` : '';
    }
    this.keepTree(now);
    if (this.fpsEl) {
      const s = this.engine.stats();
      if (this.salvoMin) {
        if (now > this.salvoMin.until) this.salvoMin = null;
        else this.salvoMin.min = Math.min(this.salvoMin.min, s.fps);
      }
      if (now - this.fpsTimer > 250) {
        this.fpsTimer = now;
        this.fpsEl.textContent =
          `FPS ${s.fps.toFixed(0)} · 粒子 ${s.alive} / ${s.cap}` + (this.salvoMin ? ` · 连发中最低 ${this.salvoMin.min.toFixed(0)}` : '');
      }
    }
  };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  parent.appendChild(e);
  return e;
}

// ------------------------------------------------------------------ 模块

let view: FireworksView | null = null;
/** 调试面板按了「连发」但烟花还没打开：先推镜头，打开后马上放 */
let pending: ((v: FireworksView) => void) | null = null;

function withView(fn: (v: FireworksView) => void): void {
  if (view) return fn(view);
  if (isStoryActive()) return;
  pending = fn;
  if (!ship.focusObject(COCKPIT)) pending = null;
}

const module: FocusModule = {
  attach() {
    addDebugButton('手势烟花', '连发 5 发（看 FPS）', () => withView((v) => v.salvo()));
    addDebugButton('手势烟花', '放一个形状（轮流）', () => withView((v) => console.info(`${TAG} 形状：${v.testShape()}`)));
    addDebugButton('手势烟花', '圣诞树散开再聚拢', () => withView((v) => v.regatherTree()));
    addDebugButton('手势烟花', '圣诞树散开 / 聚拢（同比耶手势）', () => withView((v) => v.toggleTree()));
    addDebugButton('手势烟花', '放一颗流星（同手指左右一滑）', () => withView((v) => v.testMeteor()));
    // 控制台里也能用：fireworksDebug.shape('黑猫1')、fireworksDebug.salvo()
    if (DEBUG) {
      (window as unknown as Record<string, unknown>).fireworksDebug = {
        shape: (name?: string) => withView((v) => v.testShape(name)),
        salvo: () => withView((v) => v.salvo()),
        tree: () => withView((v) => v.regatherTree()),
        meteor: () => withView((v) => v.testMeteor()),
        burst: (type: string) => withView((v) => v.testBurst(type)),
      };
    }
  },
  open(ctx) {
    view?.destroy();
    view = new FireworksView(ctx);
    const fn = pending;
    pending = null;
    if (fn) window.setTimeout(() => view && fn(view), 300);
  },
  close() {
    pending = null;
    view?.destroy();
    view = null;
  },
};

export default module;
