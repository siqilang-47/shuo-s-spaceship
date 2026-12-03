import './debugPanel.css';

/**
 * 飞船里的调试面板：只有网址带 ?debug=1 时才出现（右下角一个小框），平时完全不显示。
 * 模块用 addDebugButton() 往里面放按钮，按钮按“分组”排在一起。
 *   addDebugButton('小蛙电视', () => `屏幕变红：${on ? '开' : '关'}`, () => { ... });
 * 按钮上的字可以是函数：点完以后会重新读一次，用来显示“现在是开还是关”。
 * （像素小游戏里另有自己的调试面板，在游戏里按 D。）
 */
export const DEBUG = new URLSearchParams(location.search).get('debug') === '1';

let panel: HTMLElement | null = null;
const groups = new Map<string, HTMLElement>();

function ensurePanel(): HTMLElement {
  if (panel) return panel;
  panel = document.createElement('section');
  panel.className = 'debug-panel';
  panel.setAttribute('aria-label', '调试面板');
  const title = document.createElement('h2');
  title.textContent = '调试（?debug=1）';
  const fold = document.createElement('button');
  fold.type = 'button';
  fold.className = 'debug-fold';
  fold.textContent = '收起';
  fold.addEventListener('click', () => {
    const folded = panel!.classList.toggle('is-folded');
    fold.textContent = folded ? '展开' : '收起';
  });
  title.appendChild(fold);
  panel.appendChild(title);
  document.body.appendChild(panel);
  return panel;
}

export function addDebugButton(group: string, label: string | (() => string), onClick: () => void): void {
  if (!DEBUG) return;
  const root = ensurePanel();
  let box = groups.get(group);
  if (!box) {
    box = document.createElement('div');
    box.className = 'debug-group';
    const h = document.createElement('h3');
    h.textContent = group;
    box.appendChild(h);
    root.appendChild(box);
    groups.set(group, box);
  }
  const btn = document.createElement('button');
  btn.type = 'button';
  const text = () => (typeof label === 'function' ? label() : label);
  btn.textContent = text();
  btn.addEventListener('click', (e) => {
    e.stopPropagation(); // 不要穿过去点到飞船里的物件
    try {
      onClick();
    } catch (err) {
      console.error('[调试面板] 按钮出错了：', err);
    }
    btn.textContent = text();
  });
  box.appendChild(btn);
}
