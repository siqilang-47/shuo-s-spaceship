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

/**
 * 调试滑块：一行文字 + 一根滑块（数值显示在文字后面）。get 读当前值、set 改值。
 * 返回 sync()：外面把值改了（比如换了视角）时调一下，滑块跟着更新。
 */
export function addDebugSlider(
  group: string,
  label: string,
  opts: { min: number; max: number; step: number },
  get: () => number,
  set: (v: number) => void,
): () => void {
  if (!DEBUG) return () => {};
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
  const row = document.createElement('label');
  row.className = 'debug-slider';
  const name = document.createElement('span');
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(opts.min);
  input.max = String(opts.max);
  input.step = String(opts.step);
  const digits = Math.max(0, -Math.floor(Math.log10(opts.step)));
  const sync = () => {
    const v = get();
    input.value = String(v);
    name.textContent = `${label}：${v.toFixed(digits)}`;
  };
  input.addEventListener('input', () => {
    try {
      set(Number(input.value));
    } catch (err) {
      console.error('[调试面板] 滑块出错了：', err);
    }
    sync();
  });
  // 拖滑块时别让飞船以为在拖镜头 / 点物件
  for (const ev of ['pointerdown', 'click'] as const) input.addEventListener(ev, (e) => e.stopPropagation());
  row.append(name, input);
  box.appendChild(row);
  sync();
  return sync;
}

/** 调试面板里一行说明文字（返回一个改字的函数） */
export function addDebugText(group: string, text: string): (t: string) => void {
  if (!DEBUG) return () => {};
  ensurePanel();
  let box = groups.get(group);
  if (!box) {
    box = document.createElement('div');
    box.className = 'debug-group';
    const h = document.createElement('h3');
    h.textContent = group;
    box.appendChild(h);
    panel!.appendChild(box);
    groups.set(group, box);
  }
  const p = document.createElement('p');
  p.className = 'debug-text';
  p.textContent = text;
  box.appendChild(p);
  return (t) => (p.textContent = t);
}
