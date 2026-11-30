/**
 * 飞船主场景的界面层：左右箭头、底部视角名称和小圆点。
 * 开场页、加载页的界面在 src/intro/ 里。
 */
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const shipUi = $('#ship-ui');
const viewName = $('.view-name');
const viewDots = $('.view-dots');

export function showShipUi(): void {
  shipUi.hidden = false;
}

export function onArrow(handler: (dir: 'left' | 'right') => void): void {
  $('.arrow-left').addEventListener('click', () => handler('left'));
  $('.arrow-right').addEventListener('click', () => handler('right'));
}

/** 准备底部指示器：每个视角一个小圆点 */
export function initViewIndicator(count: number): void {
  viewDots.replaceChildren(...Array.from({ length: count }, () => document.createElement('i')));
}

/** 显示当前视角：名字 + 高亮对应的小圆点 */
export function setViewIndicator(index: number, label: string): void {
  viewName.textContent = label;
  Array.from(viewDots.children).forEach((dot, i) => dot.classList.toggle('active', i === index));
}
