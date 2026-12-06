import type { ViewController } from './viewController';

/**
 * 手机镜头的手指操作（只有 ViewController 是手机镜头时才生效，电脑版不受影响）：
 * - 一根手指左右拖：在这个视角里轻轻转头看两边（有边界，见 views.ts 的 MOBILE_CAMERA 的 pan）。
 * - 两根手指捏合 / 张开：放大缩小（最多 maxZoom 倍，不能比默认还远，松手不弹回）。
 * - 拖过、捏过的那一下不算「点击」，不会误点到物件。
 * held()：照片墙按住相框时返回 true（main.ts 的 turnHeld），这时不拖镜头，让相框自己拖。
 */
const DRAG_START = 8; // 手指挪过这么多像素才算开始拖（以内算点击）
const SWALLOW_MS = 350; // 拖完 / 捏完之后这么久里的点击都吞掉

export function attachTouchCamera(stage: HTMLElement, views: ViewController, held: () => boolean): void {
  const pts = new Map<number, { x: number; y: number; x0: number; y0: number }>();
  let dragging = false;
  let pinchDist = 0;
  let swallowUntil = 0;

  const distance = () => {
    const [a, b] = [...pts.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  stage.addEventListener('pointerdown', (e) => {
    if (!views.mobile || (e.pointerType === 'mouse' && e.button !== 0)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    if (pts.size === 2) {
      pinchDist = distance();
      dragging = true; // 两根手指：不算点击
    }
  });

  window.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (!views.canPan) return;
    if (pts.size >= 2) {
      const d = distance();
      if (pinchDist > 0 && d > 0) views.zoomBy(d / pinchDist);
      pinchDist = d;
      return;
    }
    if (held()) {
      // 按在照片墙的相框上：交给照片墙，起点挪到这里，免得松开相框后镜头突然跳一下
      p.x0 = e.clientX;
      p.y0 = e.clientY;
      return;
    }
    if (!dragging && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < DRAG_START) return;
    dragging = true;
    views.panBy(dx, dy);
  });

  const up = (e: PointerEvent) => {
    if (!pts.delete(e.pointerId)) return;
    if (pts.size < 2) pinchDist = 0;
    if (dragging) swallowUntil = performance.now() + SWALLOW_MS;
    if (pts.size === 0) dragging = false;
  };
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);

  // 拖完松手时浏览器还会补一个 click：在最前面（捕获阶段）吞掉，物件和照片墙都收不到
  stage.addEventListener(
    'click',
    (e) => {
      if (performance.now() < swallowUntil) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    },
    true,
  );
}
