import './story.css';

/**
 * 剧情的界面层（都是盖在 3D 画面上的 HTML，不挡鼠标，除非特别说明）：
 *   caption    屏幕下方的字幕
 *   tip        随机位置飘出来的小提示（「音准 +3」）
 *   alarm      轻微震屏（警报那几秒）
 *   danmaku    满屏「接电话」弹幕（从左往右飘，一直不停，调用返回的函数才一下子全部消失）
 *   black      全屏变黑 / 淡回来
 */

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

function el(className: string, parent: HTMLElement = document.body): HTMLElement {
  const e = document.createElement('div');
  e.className = className;
  parent.appendChild(e);
  return e;
}

// ------------------------------------------------------------ 字幕

let captionEl: HTMLElement | null = null;

/** 显示字幕（null = 收起）。bold：变粗变大（解法 2「停 3 秒后变粗」） */
export function caption(text: string | null, opt: { bold?: boolean; alarm?: boolean } = {}): void {
  captionEl ??= el('st-caption');
  captionEl.setAttribute('role', 'status');
  if (!text) {
    captionEl.classList.remove('is-in');
    return;
  }
  const changed = captionEl.textContent !== text;
  captionEl.textContent = text;
  captionEl.classList.toggle('is-bold', !!opt.bold);
  captionEl.classList.toggle('is-alarm', !!opt.alarm);
  if (changed) {
    // 换字时轻轻弹一下
    captionEl.classList.remove('is-in');
    void captionEl.offsetWidth;
  }
  captionEl.classList.add('is-in');
}

// ------------------------------------------------------------ 小提示

/** 冒一个小气泡，2.5 秒后消失。at = 电视屏幕在画面上的位置（气泡冒在它上方）；不给就随机位置 */
export function tip(text: string, at: { x: number; y: number } | null = null): void {
  const t = el('st-tip');
  t.textContent = text;
  t.setAttribute('aria-hidden', 'true');
  if (at) {
    const x = Math.min(window.innerWidth - 80, Math.max(80, at.x + (Math.random() - 0.5) * 60));
    const y = Math.max(40, at.y - 18 - Math.random() * 24);
    t.style.left = `${x}px`;
    t.style.top = `${y}px`;
  } else {
    // 别挡在正中间：左右各留 12%，上下在 14%~58% 之间
    t.style.left = `${12 + Math.random() * 76}%`;
    t.style.top = `${14 + Math.random() * 44}%`;
  }
  t.style.setProperty('--tilt', `${(Math.random() - 0.5) * 10}deg`);
  window.setTimeout(() => t.remove(), 2600);
}

// ------------------------------------------------------------ 警报

/** 轻微震屏，seconds 秒（12/3 起不要旋转的红光） */
export async function alarm(seconds: number): Promise<void> {
  const stage = document.querySelector<HTMLElement>('#stage');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce) stage?.classList.add('st-shake');
  await sleep(seconds * 1000);
  stage?.classList.remove('st-shake');
}

// ------------------------------------------------------------ 满屏弹幕

/**
 * 满屏「接电话」弹幕：一行一行从左往右飘，循环不停（12/4 用户要求：不要自己退出，
 * 让玩家在弹幕里找红色电话点）。弹幕不挡鼠标，点得到下面的电话。
 * 返回「收起」函数：调用后全部一下子消失。
 */
export function danmaku(text: string): () => void {
  const layer = el('st-danmaku');
  layer.setAttribute('role', 'alert');
  layer.setAttribute('aria-label', text);
  const rowH = Math.max(44, Math.min(window.innerHeight, window.innerWidth) * 0.1);
  const rows = Math.max(5, Math.floor(window.innerHeight / rowH));
  for (let r = 0; r < rows; r++) {
    // 每行字号、速度不一样；一行里的几条错开出发，前后至少隔一条的长度（不叠在一起，透过空隙看得到电话）。
    // 负的延迟 = 一打开就已经铺满屏幕
    const size = Math.round(rowH * (0.55 + Math.random() * 0.3));
    const itemW = size * (text.length + 2); // 大约一条有多宽（字 + 平均两个感叹号）
    const n = Math.max(1, Math.floor((window.innerWidth + itemW) / (itemW * 2.2)));
    const dur = (window.innerWidth + itemW) / (90 + Math.random() * 70); // 每秒 90~160 像素
    const offset = Math.random();
    for (let i = 0; i < n; i++) {
      const item = el('st-danmaku-item', layer);
      item.setAttribute('aria-hidden', 'true');
      item.textContent = text + '！'.repeat(Math.floor(Math.random() * 4));
      item.style.top = `${((r + 0.5) / rows) * 100}%`;
      item.style.fontSize = `${size}px`;
      item.style.animationDuration = `${dur.toFixed(2)}s`;
      item.style.animationDelay = `${(-((i + offset) / n) * dur).toFixed(2)}s`;
      item.style.setProperty('--x', `${((i + offset) / n) * 100}vw`); // 「减少动态效果」时静止摆放的位置
      const tone = Math.random();
      item.classList.add(tone < 0.45 ? 'is-white' : tone < 0.8 ? 'is-pink' : 'is-red');
    }
  }
  return () => layer.remove();
}

// ------------------------------------------------------------ 变黑

let blackEl: HTMLElement | null = null;

/** 全屏变黑（on）或淡回来（off），用 seconds 秒 */
export async function black(on: boolean, seconds: number): Promise<void> {
  blackEl ??= el('st-black');
  blackEl.style.transitionDuration = `${seconds}s`;
  void blackEl.offsetWidth;
  blackEl.classList.toggle('is-on', on);
  await sleep(seconds * 1000);
}
