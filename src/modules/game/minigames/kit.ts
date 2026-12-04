import type { GameKey } from '../input';
import { H, Painter, W } from '../paint';
import { PALETTE as C } from '../sprites';
import type { MiniGame, MiniGameHost } from './types';

/**
 * 三关真玩法共用的“小游戏外壳”：
 *   - 铺满游戏画面的 canvas（320×180 像素格，最近邻放大）
 *   - 开始前 3-2-1 倒计时（倒计时期间画面已经画出来，但还不动）
 *   - 每一帧调用小游戏的 update / draw
 *   - ?debug=1 时按 S 直接算成功
 *   - 读 game.json 里这一关的难度数字（settings），没写的用默认值
 * 失败后「再来一次 / 退出」、成功后的收藏动画由游戏主体（game.ts）负责。
 */
export const DEBUG = new URLSearchParams(location.search).get('debug') === '1';

export type Phase = 'countdown' | 'play' | 'over';

export interface Kit {
  host: MiniGameHost;
  p: Painter;
  /** 画面的 canvas（拖积木这类要直接听鼠标 / 手指的用） */
  canvas: HTMLCanvasElement;
  /** 屏幕上的一点（clientX / clientY）→ 画面里的像素格坐标 */
  toGrid(clientX: number, clientY: number): { x: number; y: number };
  /** 有没有被「放弃」暂停（暂停后鼠标 / 手指也不要再响应） */
  paused(): boolean;
  /** 现在在哪个阶段 */
  phase(): Phase;
  /** 正式开始后过了多少秒（倒计时期间是 0） */
  elapsed(): number;
  /** 结束这一关：可以先播一小段结束动画（delay 秒）再告诉主体输赢 */
  end(success: boolean, delay?: number): void;
  /** 读一个难度数字：game.json → minigame.settings[key]，没写或写错用 fallback */
  num(key: string, fallback: number): number;
  /** 读一个列表（障碍、节拍）：没写或不是列表就用 fallback */
  list<T>(key: string, fallback: T[]): T[];
  /** 读一段文字（比如音频路径） */
  str(key: string, fallback: string): string;
}

export interface Play {
  /** 被「放弃」暂停时：停声音（画面和按键 kit 会自己停） */
  pause?(): void;
  /** 「放弃」确认框里点了「再想想」：接着玩，把声音接上 */
  resume?(): void;
  /** 倒计时结束、正式开始的那一刻 */
  start?(): void;
  /** 每一帧（只在正式开始后、结束前调用）；dt 是这一帧过了多少秒 */
  update?(dt: number): void;
  /** 每一帧都画（倒计时期间也画，结束动画期间也画）；dt 给只在画面里动的东西用（雨、闪电） */
  draw(dt: number): void;
  /** 按键（正式开始后才收到） */
  key?(k: GameKey): void;
  /** 关掉时：停声音、停计时器 */
  destroy?(): void;
}

const COUNTDOWN = 3; // 3-2-1，每个数字 1 秒以内
const STEP = 0.75; // 每个数字停多久（秒）

export interface RunOptions {
  /** 只用操作键（跳跃、音游）：手机上把左右按钮藏起来，免得挡住画面 */
  actionOnly?: boolean;
  /** 完全不用按键（拖积木）：手机上把所有按钮都藏起来 */
  noButtons?: boolean;
}

export function runMiniGame(host: MiniGameHost, make: (kit: Kit) => Play, opt: RunOptions = {}): MiniGame {
  const root = host.root;
  root.innerHTML = '';
  root.classList.add('gm-play');
  const gameEl = root.closest('.gm');
  if (opt.actionOnly) gameEl?.classList.add('gm-action-only');
  if (opt.noButtons) gameEl?.classList.add('gm-no-buttons');
  const canvas = document.createElement('canvas');
  canvas.className = 'gm-play-canvas';
  root.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持 Canvas 2D');
  const p = new Painter(ctx);
  const fit = () => p.fit(canvas, root);
  const ro = new ResizeObserver(fit);
  ro.observe(root);
  fit();

  const settings = host.level.minigame.settings ?? {};
  let phase: Phase = 'countdown';
  let count = 0; // 倒计时过了多久
  let played = 0; // 正式开始后过了多久
  let endTimer = 0;
  let paused = false;
  let ended: boolean | null = null; // 已经分出输赢（结束动画还没放完）

  const kit: Kit = {
    host,
    p,
    canvas,
    toGrid(cx, cy) {
      const r = canvas.getBoundingClientRect();
      return { x: ((cx - r.left) / r.width) * W, y: ((cy - r.top) / r.height) * H };
    },
    paused: () => paused,
    phase: () => phase,
    elapsed: () => played,
    end(success, delay = 0) {
      if (phase === 'over') return;
      phase = 'over';
      ended = success;
      endTimer = window.setTimeout(() => host.finish(success), delay * 1000);
    },
    num(key, fallback) {
      const v = settings[key];
      if (typeof v === 'number' && Number.isFinite(v)) return v;
      if (v !== undefined) console.warn(`[小游戏] game.json「${host.level.character}」settings.${key} 应该是数字，先用默认 ${fallback}`);
      return fallback;
    },
    list<T>(key: string, fallback: T[]): T[] {
      const v = settings[key];
      if (Array.isArray(v) && v.length) return v as T[];
      if (v !== undefined) console.warn(`[小游戏] game.json「${host.level.character}」settings.${key} 应该是一个列表，先用默认`);
      return fallback;
    },
    str(key, fallback) {
      const v = settings[key];
      return typeof v === 'string' ? v.trim() : fallback;
    },
  };

  const play = make(kit);

  const offKey = host.input.on((k) => {
    if (paused) return;
    if (k === 's' && DEBUG) {
      kit.end(true);
      return;
    }
    if (phase === 'play') play.key?.(k);
  });

  let last = performance.now();
  let frame = 0;
  const loop = (now: number) => {
    const dt = paused ? 0 : Math.min(0.05, (now - last) / 1000);
    last = now;
    // 右上角的「放弃」按钮占多宽（像素格）：顶上字幕右边的数字往左让开它
    const btn = root.parentElement?.querySelector<HTMLElement>('.gm-giveup');
    const rw = root.getBoundingClientRect().width;
    p.reserveRight = btn && rw ? ((btn.getBoundingClientRect().width + 8) / rw) * W : 0;
    if (paused) {
      // 停在这一刻：不再更新，只把这一帧原样画出来
    } else if (phase === 'countdown') {
      count += dt;
      if (count >= COUNTDOWN * STEP + 0.35) {
        phase = 'play';
        play.start?.();
      }
    } else if (phase === 'play') {
      played += dt;
      play.update?.(dt);
    }
    play.draw(dt);
    if (phase === 'countdown') drawCountdown(p, count, host.ui.go);
    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);

  return {
    pause() {
      if (paused) return;
      paused = true;
      window.clearTimeout(endTimer);
      play.pause?.();
    },
    resume() {
      if (!paused) return;
      paused = false;
      last = performance.now();
      play.resume?.();
      if (phase === 'over' && ended !== null) {
        const success = ended;
        endTimer = window.setTimeout(() => host.finish(success), 300);
      }
    },
    destroy() {
      cancelAnimationFrame(frame);
      window.clearTimeout(endTimer);
      offKey();
      ro.disconnect();
      gameEl?.classList.remove('gm-action-only', 'gm-no-buttons');
      play.destroy?.();
    },
  };
}

/** 画面中间的大数字 3 → 2 → 1 → 开始！ */
function drawCountdown(p: Painter, t: number, go: string): void {
  const n = COUNTDOWN - Math.floor(t / STEP);
  const k = (t % STEP) / STEP; // 每个数字从大变小
  p.rect(0, 0, W, H, C.night, 0.35);
  const label = n > 0 ? String(n) : go;
  const size = (n > 0 ? 40 : 24) * (1.25 - 0.25 * Math.min(1, k * 2));
  p.text(label, W / 2 + 1, H / 2 + 1, size, C.night, 'center', 800);
  p.text(label, W / 2, H / 2, size, C.warm, 'center', 800);
}

/** 画面顶上一条字幕（规则 + 右边的数字） */
export function caption(p: Painter, text: string, right = ''): void {
  p.rect(0, 0, W, 16, C.night, 0.6);
  p.text(text, 8, 8.5, 7, C.white, 'left', 700);
  if (right) p.text(right, W - 8 - p.reserveRight, 8.5, 8, C.warm, 'right', 800);
}

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
