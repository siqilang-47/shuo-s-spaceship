import './story.css';

/**
 * 剧情的界面层（都是盖在 3D 画面上的 HTML，不挡鼠标，除非特别说明）：
 *   caption    屏幕下方的字幕
 *   tip        随机位置飘出来的小提示（「音准 +3」）
 *   alarm      轻微震屏（警报那几秒）
 *   shout      铺满全屏的红色大字（「接电话！！！」）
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

// ------------------------------------------------------------ 全屏大字

/** 铺满全屏的红色大字 + 一圈感叹号，seconds 秒后收起 */
export async function shout(text: string, seconds: number): Promise<void> {
  const s = el('st-shout');
  s.setAttribute('role', 'alert');
  const big = el('st-shout-text', s);
  big.textContent = text;
  for (let i = 0; i < 14; i++) {
    const m = el('st-shout-mark', s);
    m.textContent = '！';
    const a = (i / 14) * Math.PI * 2;
    m.style.left = `${50 + Math.cos(a) * (34 + Math.random() * 10)}%`;
    m.style.top = `${50 + Math.sin(a) * (32 + Math.random() * 10)}%`;
    m.style.fontSize = `${6 + Math.random() * 7}vmin`;
    m.style.animationDelay = `${Math.random() * 0.4}s`;
    m.style.setProperty('--tilt', `${(Math.random() - 0.5) * 50}deg`);
  }
  await sleep(seconds * 1000);
  s.classList.add('is-out');
  window.setTimeout(() => s.remove(), 400);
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
