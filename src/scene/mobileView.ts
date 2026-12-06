import { MOBILE_CAMERA, type MobileShot, type ViewConfig } from './views';

/**
 * 现在是不是手机镜头（views.ts 的 MOBILE_CAMERA）：
 * 屏幕宽度小于 768，或者主要靠手指操作（触屏手机、平板）。
 * 网址 ?mobile=1 强制手机镜头、?mobile=0 强制电脑版（截图、调试用）。
 */
const FORCE = new URLSearchParams(location.search).get('mobile');
const coarse = window.matchMedia?.('(pointer: coarse)');

export function isMobileView(): boolean {
  if (FORCE === '1') return true;
  if (FORCE === '0') return false;
  return window.innerWidth < 768 || !!coarse?.matches;
}

/** 竖屏：高比宽大 */
export function isPortrait(): boolean {
  return window.innerHeight > window.innerWidth;
}

/** 当前屏幕方向下某个视角的手机镜头 */
export function mobileShot(id: ViewConfig['id']): MobileShot {
  return (isPortrait() ? MOBILE_CAMERA.portrait : MOBILE_CAMERA.landscape)[id];
}
