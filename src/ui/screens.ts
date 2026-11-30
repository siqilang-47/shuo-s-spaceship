/**
 * 飞船主场景的界面层（目前只有占位文字和左右箭头）。
 * 开场页、加载页的界面在 src/intro/ 里。
 */
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const shipUi = $('#ship-ui');

export function showShipUi(): void {
  shipUi.hidden = false;
}

export function onArrow(handler: (dir: 'left' | 'right') => void): void {
  $('.arrow-left').addEventListener('click', () => handler('left'));
  $('.arrow-right').addEventListener('click', () => handler('right'));
}
