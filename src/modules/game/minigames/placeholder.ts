import type { MiniGame, MiniGameHost } from './types';

/**
 * 占位小游戏：还没做真玩法的关卡先用它。
 * 显示这一关的玩法名字、规则文字；按操作键（空格 / ↑ / 手机右下角大按钮）算成功，按 F 算失败。
 * 手机上没有 F 键，所以也放了「成功」「失败」两个小按钮。
 */
export default function placeholderGame(host: MiniGameHost): MiniGame {
  const { root, level, ui, input } = host;
  const mg = level.minigame;
  root.classList.add('gm-mini-placeholder');
  root.innerHTML = '';

  const title = el('h3', 'gm-mini-title', mg.name);
  const rule = el('p', 'gm-mini-rule', mg.rule);
  const how = el('p', 'gm-mini-how', mg.howTo);
  const win = el('p', 'gm-mini-win', mg.win ? `✓ ${mg.win}` : '');
  const note = el('p', 'gm-mini-note', ui.placeholderNote);
  const row = el('div', 'gm-mini-buttons', '');
  const ok = el('button', 'gm-btn gm-btn-yes', `${ui.success}（空格）`) as HTMLButtonElement;
  const bad = el('button', 'gm-btn', `${ui.failButton}（F）`) as HTMLButtonElement;
  ok.type = bad.type = 'button';
  row.append(ok, bad);
  root.append(title, rule, how, win, note, row);

  ok.addEventListener('click', () => host.finish(true));
  bad.addEventListener('click', () => host.finish(false));
  const off = input.on((key) => {
    if (key === 'action') host.finish(true);
    else if (key === 'f') host.finish(false);
  });
  return { destroy: off };
}

function el(tag: string, className: string, text: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
}
