import { assetUrl } from '../../content/loadContent';
import { openResetDialog } from '../../ui/resetButton';
import type { FinaleConfig } from './index';

/**
 * 十个成就全解锁后的那封信：铺满屏幕，整封信从屏幕下面慢慢往上升（像片尾字幕），每一行升进来时渐渐显出来。
 * 升完之后下面出现两个按钮：
 *   「回到飞船」          关掉信
 *   「重新开始新的旅程」  弹确认框（重启后所有进度归零）→ 确认 = 和右上角「重新开始」一样（成就保留）
 * 点一下屏幕直接跳到升完。信太长、屏幕放不下时，升到最后一行露出来为止，之后可以往上滚动重看。
 * 文字、二维码、按钮字都在 achievements.json 的 finale。
 */
let open: HTMLElement | null = null;

export function showFinale(c: FinaleConfig): void {
  if (open) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  const wrap = document.createElement('div');
  wrap.className = 'ach-finale';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  for (const type of ['click', 'pointerdown', 'pointerup', 'wheel'] as const) {
    wrap.addEventListener(type, (e) => e.stopPropagation());
  }

  const scroller = document.createElement('div');
  scroller.className = 'ach-finale-scroll';
  const roll = document.createElement('div');
  roll.className = 'ach-finale-roll';

  const rows: HTMLElement[] = [];
  for (const line of c.lines) {
    const style = line.style ?? 'normal';
    if (style === 'qrcode') {
      if (!c.qrcode) continue; // 还没放二维码图：这一行不显示
      const fig = document.createElement('div');
      fig.className = 'ach-line ach-line-qrcode';
      const img = document.createElement('img');
      img.src = assetUrl(c.qrcode);
      img.alt = '二维码';
      img.addEventListener('error', () => {
        console.warn(`[成就] 二维码图片读不到：${c.qrcode}`);
        fig.remove();
      });
      fig.appendChild(img);
      roll.appendChild(fig);
      rows.push(fig);
      continue;
    }
    const p = document.createElement('p');
    p.className = `ach-line ach-line-${style}`;
    if (style === 'thanks') {
      // 致谢名单：按空格切开，每个「@名字」不在中间换行（名字里本身有空格的，json 里写成不换行空格 \u00a0）
      line.text.split(' ').forEach((word, i) => {
        if (i) p.append(' ');
        const span = document.createElement('span');
        span.className = 'ach-thanks-word';
        span.textContent = word;
        p.appendChild(span);
      });
    } else p.textContent = line.text;
    roll.appendChild(p);
    rows.push(p);
  }

  const actions = document.createElement('div');
  actions.className = 'ach-finale-actions';
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'ach-finale-btn';
  back.textContent = c.back;
  const restart = document.createElement('button');
  restart.type = 'button';
  restart.className = 'ach-finale-btn is-primary';
  restart.textContent = c.restart;
  actions.append(back, restart);
  roll.appendChild(actions);

  const hint = document.createElement('p');
  hint.className = 'ach-finale-hint';
  hint.textContent = c.skipHint;

  scroller.appendChild(roll);
  wrap.append(scroller, hint);
  document.body.appendChild(wrap);
  open = wrap;
  requestAnimationFrame(() => wrap.classList.add('on'));

  // ---------------------------------------------------------- 往上升
  let raf = 0;
  let done = false;
  const start = performance.now() + 600; // 先让黑底淡进来
  const duration = reduce ? 0 : Math.max(4, c.seconds) * 1000;
  /** 从哪儿升到哪儿（像素，transform 的 Y）：开始 = 整封信在屏幕下面；结束 = 放得下就停在原位，放不下就停在最后一行露出来 */
  const range = () => {
    const vh = scroller.clientHeight;
    return { from: vh, to: Math.min(0, vh - roll.offsetHeight) };
  };
  const fadeRows = () => {
    const vh = window.innerHeight;
    for (const r of rows) {
      const top = r.getBoundingClientRect().top;
      r.style.opacity = String(Math.max(0, Math.min(1, (vh - top) / (vh * 0.3))));
    }
  };
  const finish = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    const { to } = range();
    roll.style.transform = '';
    for (const r of rows) r.style.opacity = '1';
    scroller.scrollTop = -to; // 放不下时滚到底，信可以往上滚着重看
    wrap.classList.add('is-done');
    back.focus();
  };
  const tick = (now: number) => {
    const t = duration ? Math.max(0, Math.min(1, (now - start) / duration)) : 1;
    const { from, to } = range();
    const k = 1 - Math.pow(1 - t, 2.2); // 最后慢慢停下
    roll.style.transform = `translateY(${from + (to - from) * k}px)`;
    fadeRows();
    if (t >= 1) finish();
    else raf = requestAnimationFrame(tick);
  };
  roll.style.transform = `translateY(${range().from}px)`;
  fadeRows();
  raf = requestAnimationFrame(tick);
  // 页面在后台时 rAF 不跑：保底时间到了直接写完
  const safety = window.setTimeout(finish, duration + 2500);

  wrap.addEventListener('click', (e) => {
    if (!done && !(e.target as HTMLElement).closest('button')) finish();
  });

  // ---------------------------------------------------------- 按钮
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !done || document.querySelector('.reset-dialog')) return;
    e.stopPropagation();
    close();
  };
  window.addEventListener('keydown', onKey, true);
  const close = () => {
    window.clearTimeout(safety);
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey, true);
    wrap.classList.remove('on');
    window.setTimeout(() => wrap.remove(), 600);
    open = null;
  };
  back.addEventListener('click', close);
  restart.addEventListener('click', () =>
    openResetDialog({ title: c.confirmTitle, message: c.confirmMessage, cancel: c.confirmCancel, confirm: c.confirmOk }),
  );
}
