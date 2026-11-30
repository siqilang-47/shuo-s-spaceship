/**
 * 背景图用 CSS 的 background-size: cover 铺满屏幕时，
 * 图会被等比放大并裁掉一部分。这个函数把「原图坐标（0~1）」
 * 换算成「屏幕上的像素坐标」，任何屏幕比例都能对准。
 */
export interface Size {
  width: number;
  height: number;
}

export function coverPoint(
  point: { x: number; y: number },
  image: Size,
  viewport: Size,
  position: { x: number; y: number } = { x: 0.5, y: 0.5 },
): { x: number; y: number; scale: number } {
  const scale = Math.max(viewport.width / image.width, viewport.height / image.height);
  const drawnW = image.width * scale;
  const drawnH = image.height * scale;
  // background-position 百分比的含义：图的 p% 点对齐屏幕的 p% 点
  const offsetX = (viewport.width - drawnW) * position.x;
  const offsetY = (viewport.height - drawnH) * position.y;
  return {
    x: offsetX + point.x * drawnW,
    y: offsetY + point.y * drawnH,
    scale,
  };
}

export function viewportSize(): Size {
  return { width: window.innerWidth, height: window.innerHeight };
}

/** 用户是否在系统里开了「减少动态效果」 */
export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
