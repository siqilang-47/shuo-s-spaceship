import './landscapeHint.css';
import { getContent } from '../content/loadContent';
import { commitSave, getSave } from '../state/save';
import { isPortrait } from '../scene/mobileView';

/**
 * 手机竖屏第一次进飞船：底部出现一次「横屏体验更好」小提示，seconds 秒后淡出，以后不再出现
 * （记在全站存档的 hints.landscape；「重新开始」后会再提示一次）。
 * 文字和开关在 public/content/room.json 的 mobileHint。
 */
export function maybeShowLandscapeHint(mobile: boolean): void {
  if (!mobile || !isPortrait() || getSave().hints.landscape) return;
  let cfg: { enabled?: unknown; text?: unknown; seconds?: unknown } | undefined;
  try {
    cfg = (getContent().room as { mobileHint?: typeof cfg } | null)?.mobileHint;
  } catch {
    cfg = undefined;
  }
  if (cfg?.enabled === false) return;
  const text = typeof cfg?.text === 'string' && cfg.text.trim() ? cfg.text : '横屏体验更好';
  const seconds = typeof cfg?.seconds === 'number' && cfg.seconds > 0 ? cfg.seconds : 3;

  getSave().hints.landscape = true;
  commitSave();

  const el = document.createElement('div');
  el.className = 'landscape-hint';
  el.setAttribute('role', 'status');
  el.innerHTML = '<span class="landscape-hint-icon" aria-hidden="true"></span>';
  el.append(text);
  document.body.appendChild(el);
  // 等加载页（0.7 秒）淡出完再出来，停 seconds 秒
  const delay = 900;
  window.setTimeout(() => el.classList.add('on'), delay);
  window.setTimeout(() => {
    el.classList.remove('on');
    window.setTimeout(() => el.remove(), 600);
  }, delay + seconds * 1000);
}
