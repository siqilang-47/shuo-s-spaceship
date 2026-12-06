import * as THREE from 'three';
import { addDebugButton, addDebugSlider, addDebugText, DEBUG } from '../ui/debugPanel';
import { isMobileView, isPortrait } from './mobileView';
import type { PlacedObject } from './shipRoom';
import type { ViewController } from './viewController';
import { MOBILE_CAMERA, VIEWS, type MobileShot } from './views';

/**
 * ?debug=1 面板「手机视角」组：调当前视角、当前屏幕方向（竖屏 / 横屏）那一套手机镜头。
 * 拖滑块马上生效；「复制数值」把竖屏、横屏两套都复制下来（也打印在控制台），发给 AI 写进 views.ts 的 MOBILE_CAMERA。
 * 电脑上调：网址加 ?mobile=1，再把浏览器窗口拉成手机大小。
 */
const GROUP = '手机视角';
const NAMES: Record<string, string> = { front: '正面', right: '右墙', back: '后墙', left: '左墙' };

export function mountMobileCamDebug(views: ViewController, objects: PlacedObject[], camera: THREE.Camera): void {
  if (!DEBUG) return;
  const original = JSON.parse(JSON.stringify({ p: MOBILE_CAMERA.portrait, l: MOBILE_CAMERA.landscape }));
  const shot = (): MobileShot => (isPortrait() ? MOBILE_CAMERA.portrait : MOBILE_CAMERA.landscape)[views.current.id];
  const status = () =>
    isMobileView()
      ? `现在调：${isPortrait() ? '竖屏' : '横屏'} · ${NAMES[views.current.id]}`
      : '现在是电脑版镜头，滑块不生效（网址加 ?mobile=1 或把窗口拉窄）';
  const setStatus = addDebugText(GROUP, status());

  const syncs: Array<() => void> = [];
  const slider = (label: string, min: number, max: number, step: number, get: (s: MobileShot) => number, set: (s: MobileShot, v: number) => void) =>
    syncs.push(
      addDebugSlider(GROUP, label, { min, max, step }, () => get(shot()), (v) => {
        set(shot(), v);
        views.refit();
      }),
    );
  const axis = (key: 'pos' | 'look', i: 0 | 1 | 2, label: string, min: number, max: number) =>
    slider(label, min, max, 0.05, (s) => s[key][i], (s, v) => (s[key][i] = v));
  axis('pos', 0, '位置 X（左右）', -3, 3);
  axis('pos', 1, '位置 Y（高度）', 0.3, 2.6);
  axis('pos', 2, '位置 Z（前后）', -2.8, 2.8);
  axis('look', 0, '看向 X', -4, 4);
  axis('look', 1, '看向 Y', 0, 3);
  axis('look', 2, '看向 Z', -4, 4);
  slider('视野 FOV（度）', 20, 100, 1, (s) => s.fov, (s, v) => (s.fov = v));
  slider('左右能拖几度', 0, 60, 1, (s) => s.pan, (s, v) => (s.pan = v));

  const refresh = () => {
    setStatus(status());
    syncs.forEach((f) => f());
  };
  views.onChange(() => window.setTimeout(refresh, 0));
  window.addEventListener('resize', () => window.setTimeout(refresh, 50));

  addDebugButton(GROUP, '复制数值', () => void copy(dump()));
  addDebugButton(GROUP, '这个视角恢复原值', () => {
    const src = (isPortrait() ? original.p : original.l)[views.current.id] as MobileShot;
    Object.assign(shot(), JSON.parse(JSON.stringify(src)));
    views.refit();
    refresh();
  });

  // 控制台：mobileCamDebug.rects() 列出当前墙上每个物件在屏幕上占的范围（像素），调镜头时用
  const rects = () => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const v = new THREE.Vector3();
    return objects
      .filter((o) => o.def.wall === views.current.id && !o.def.notInView)
      .map((o) => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < 8; i++) {
          const b = o.bounds;
          v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(camera);
          x0 = Math.min(x0, ((v.x + 1) / 2) * W);
          x1 = Math.max(x1, ((v.x + 1) / 2) * W);
          y0 = Math.min(y0, ((1 - v.y) / 2) * H);
          y1 = Math.max(y1, ((1 - v.y) / 2) * H);
        }
        const r = Math.round;
        return { id: o.def.id, click: !!o.def.clickable, x: [r(x0), r(x1)], y: [r(y0), r(y1)], w: r(x1 - x0), h: r(y1 - y0) };
      });
  };
  const bounds = (id: string) => {
    const o = objects.find((x) => x.def.id === id);
    return o && { min: o.bounds.min.toArray().map((n) => +n.toFixed(2)), max: o.bounds.max.toArray().map((n) => +n.toFixed(2)) };
  };
  (window as unknown as { mobileCamDebug: unknown }).mobileCamDebug = { dump: () => console.log(dump()), refresh, rects, bounds, views, cam: MOBILE_CAMERA };
}

/** 两套数值写成 views.ts 里的样子 */
function dump(): string {
  const r = (n: number) => Math.round(n * 100) / 100;
  const block = (name: 'portrait' | 'landscape') => {
    const rows = VIEWS.map((v) => {
      const s = MOBILE_CAMERA[name][v.id];
      return `    ${v.id}: { pos: [${s.pos.map(r).join(', ')}], look: [${s.look.map(r).join(', ')}], fov: ${r(s.fov)}, pan: ${r(s.pan)} },`;
    });
    return `  ${name}: {\n${rows.join('\n')}\n  } as Record<ViewConfig['id'], MobileShot>,`;
  };
  return `${block('portrait')}\n${block('landscape')}`;
}

async function copy(text: string): Promise<void> {
  console.log('[手机视角] 数值：\n' + text);
  try {
    await navigator.clipboard.writeText(text);
    alert('已复制手机视角数值，直接粘贴发给 AI 就行');
    return;
  } catch {
    // 手机用局域网地址（http）打开时没有剪贴板权限，用老办法
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand?.('copy');
  ta.remove();
  if (ok) alert('已复制手机视角数值，直接粘贴发给 AI 就行');
  else window.prompt('复制下面的数值（全选 → 复制）：', text);
}
