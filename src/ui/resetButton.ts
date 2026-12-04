import { getContent } from '../content/loadContent';
import { isStoryActive, onStoryActiveChange } from '../modules/story';
import { getSave, resetSave } from '../state/save';
import { fadeOutAll } from '../state/sound';
import './resetButton.css';

/**
 * 右上角小喇叭左边的「重新开始」小按钮（弯箭头）。
 * 点了先弹确认框（网站风格，不用浏览器自带弹窗）→ 确认后清空存档 → 画面淡出到黑 → 刷新回到开场星空，像第一次打开一样。
 * 黑化剧情进行中按钮变灰、点不了。文字和开关在 public/content/save.json 的 resetButton。
 */
interface ResetText {
  enabled: boolean;
  tooltip: string;
  title: string;
  message: string;
  wishNote: string;
  cancel: string;
  confirm: string;
  storyBusy: string;
}

const DEFAULT_TEXT: ResetText = {
  enabled: true,
  tooltip: '重新开始',
  title: '要从头开始旅程吗？',
  message: '小游戏、收藏、调酒、照片墙、剧情等所有进度都会清空（已经解锁的成就会保留）。',
  wishNote: '你写的祝福也会清除，可以先去结局信里保存到相册',
  cancel: '再想想',
  confirm: '重新开始',
  storyBusy: '剧情进行中，暂时不能重新开始',
};

function readText(): ResetText {
  let raw: Record<string, unknown> = {};
  try {
    raw = ((getContent().save as Record<string, unknown> | null)?.resetButton as Record<string, unknown>) ?? {};
  } catch {
    raw = {};
  }
  const t = { ...DEFAULT_TEXT };
  for (const k of Object.keys(DEFAULT_TEXT) as Array<keyof ResetText>) {
    const v = raw[k];
    if (k === 'enabled') t.enabled = v !== false;
    else if (typeof v === 'string' && v.trim()) t[k] = v;
  }
  return t;
}

/** 弯箭头（逆时针转一圈回来） */
const ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.2 13.5a7 7 0 1 0 1.9-6.4L4.5 9.6"/><path d="M4.5 4.8v4.8h4.8"/></svg>';

export function mountResetButton(): void {
  if (document.querySelector('.reset-toggle')) return;
  const text = readText();
  if (!text.enabled) return;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'reset-toggle';
  btn.innerHTML = ICON;
  const tip = document.createElement('span');
  tip.className = 'reset-tip';
  tip.setAttribute('aria-hidden', 'true');
  btn.appendChild(tip);

  const render = (busy: boolean) => {
    btn.classList.toggle('is-busy', busy);
    btn.setAttribute('aria-disabled', String(busy));
    const label = busy ? text.storyBusy : text.tooltip;
    tip.textContent = label;
    btn.setAttribute('aria-label', label);
  };
  render(isStoryActive());
  onStoryActiveChange((on) => {
    render(on);
    if (on) closeDialog();
  });

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isStoryActive()) return;
    openDialog(text);
  });
  document.body.appendChild(btn);
  requestAnimationFrame(() => btn.classList.add('on'));
}

// ------------------------------------------------------------ 确认框

/**
 * 别的地方也能弹同一个确认框（比如成就结尾信的「重新开始新的旅程」），只换文字；确认后的流程完全一样。
 * 黑化剧情进行中不弹。
 */
export function openResetDialog(text: Partial<Pick<ResetText, 'title' | 'message' | 'cancel' | 'confirm'>> = {}): void {
  if (isStoryActive()) return;
  const base = readText();
  const pick = (v: string | undefined, d: string) => (typeof v === 'string' && v.trim() ? v : d);
  openDialog({
    ...base,
    title: pick(text.title, base.title),
    message: pick(text.message, base.message),
    cancel: pick(text.cancel, base.cancel),
    confirm: pick(text.confirm, base.confirm),
  });
}

let dialog: HTMLElement | null = null;
let lastFocus: HTMLElement | null = null;

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.stopPropagation();
    e.preventDefault();
    closeDialog();
  }
}

function openDialog(t: ResetText): void {
  if (dialog) return;
  lastFocus = document.activeElement as HTMLElement | null;
  const hasWish = getSave().letter.wish.trim() !== '';
  const el = document.createElement('div');
  el.className = 'reset-dialog';
  el.innerHTML = `
    <div class="reset-card" role="alertdialog" aria-modal="true" aria-labelledby="reset-title" aria-describedby="reset-msg">
      <p class="reset-title" id="reset-title"></p>
      <p class="reset-msg" id="reset-msg"></p>
      ${hasWish ? '<p class="reset-note"></p>' : ''}
      <div class="reset-row">
        <button type="button" class="reset-cancel"></button>
        <button type="button" class="reset-ok"></button>
      </div>
    </div>`;
  el.querySelector('.reset-title')!.textContent = t.title;
  el.querySelector('.reset-msg')!.textContent = t.message;
  if (hasWish) el.querySelector('.reset-note')!.textContent = t.wishNote;
  const cancel = el.querySelector<HTMLButtonElement>('.reset-cancel')!;
  const ok = el.querySelector<HTMLButtonElement>('.reset-ok')!;
  cancel.textContent = t.cancel;
  ok.textContent = t.confirm;

  // 点到确认框上的任何地方都不穿透到飞船；点卡片外面 = 再想想
  for (const type of ['click', 'pointerdown', 'pointerup', 'wheel'] as const) {
    el.addEventListener(type, (e) => e.stopPropagation());
  }
  el.addEventListener('click', (e) => {
    if (e.target === el) closeDialog();
  });
  cancel.addEventListener('click', closeDialog);
  ok.addEventListener('click', () => void restart());
  window.addEventListener('keydown', onKey, true);

  document.body.appendChild(el);
  dialog = el;
  requestAnimationFrame(() => el.classList.add('on'));
  cancel.focus();
}

function closeDialog(): void {
  if (!dialog) return;
  const el = dialog;
  dialog = null;
  window.removeEventListener('keydown', onKey, true);
  el.classList.remove('on');
  window.setTimeout(() => el.remove(), 250);
  lastFocus?.focus?.();
}

/** 清空存档 → 淡出到黑 → 刷新（回到开场星空，像第一次打开一样） */
async function restart(): Promise<void> {
  window.removeEventListener('keydown', onKey, true);
  const fade = document.createElement('div');
  fade.className = 'reset-fade';
  document.body.appendChild(fade);
  fadeOutAll(0.9); // 声音跟着画面一起淡下去（走声音管家）
  resetSave();
  const anim = fade.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease-in', fill: 'forwards' }).finished;
  // 万一动画卡住（页面在后台等），最多等 1.5 秒也照样刷新
  await Promise.race([anim.catch(() => undefined), new Promise((r) => window.setTimeout(r, 1500))]);
  location.reload();
}
