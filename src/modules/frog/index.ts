import * as THREE from 'three';
import { assetUrl, getContent } from '../../content/loadContent';
import type { PlacedObject } from '../../scene/shipRoom';
import { addDebugButton } from '../../ui/debugPanel';
import type { FocusModule } from '../types';
import { loadFrogSprite } from './sprite';
import { FrogTvWall, currentTvWall } from './tvwall';

/**
 * frog 模块：左墙电视墙里的小蛙店长（像素动画，概念图 docs/style/A2-left-v3.png）。
 *   电视墙 tvwall   7 台旧电视堆成的金字塔（objects.ts）；每块屏幕（名字以 screen_ 开头）都住着一只像素小蛙
 *   平时            每块屏幕自己循环「正常 → 眨眼 → 正常」，各屏节奏错开
 *   放唱片          小蛙换成第 3 帧跟着节拍跳；模型里的喇叭（speaker_cone_ 开头）跟着音量前后弹
 *   点任意一块屏幕  镜头不动（noFocus）；随机说一条语音（不和上一条重复），被点的屏幕上方飘出像素音符，
 *                   其他屏幕的小蛙一起跳一下
 *
 * 可替换内容都在 public/content/frog.json：
 *   voices      语音文件列表
 *   sprite      小蛙精灵图（几帧横排、黑底、帧间黑边，程序自动切）；frames 是有几帧（正常、眨眼、跳）
 *   speed       动画速度（1 = 正常，2 = 快一倍，0.5 = 慢一半）
 *   screenGlow  屏幕发光强度（1 = 正常，越大越亮）
 *
 * 剧情要用的三个开关（别的模块 import 这几个函数）：
 *   setScreenRed(true / false / 0~1)  屏幕变红（数字 = 红到什么程度，剧情里一级一级加）
 *   setScreenNoise(true / false)   屏幕雪花干扰
 *   setScreenCrack(0 ~ 1)          屏幕裂纹程度（0 = 没有，1 = 裂满）
 * 网址加 ?debug=1，右下角调试面板里有这三个开关的按钮。
 */

const TAG = '[小蛙电视]';

interface FrogContent {
  voices?: unknown;
  sprite?: unknown;
  frames?: unknown;
  speed?: unknown;
  screenGlow?: unknown;
}

/** 电视墙还没建好时先记下开关，建好后马上用上 */
const pending = { red: 0, noise: false, crack: 0 };
/** 最后一次按下鼠标 / 手指的位置（判断点的是哪块屏幕） */
let pointer: { x: number; y: number } | null = null;

export function setScreenRed(on: boolean | number): void {
  pending.red = typeof on === 'number' ? Math.min(1, Math.max(0, on)) : on ? 1 : 0;
  currentTvWall()?.setRed(pending.red);
}

export function setScreenNoise(on: boolean): void {
  pending.noise = !!on;
  currentTvWall()?.setNoise(pending.noise);
}

export function setScreenCrack(amount: number): void {
  pending.crack = Math.min(1, Math.max(0, Number(amount) || 0));
  currentTvWall()?.setCrack(pending.crack);
}

/** 现在三个开关的状态 */
export function screenEffects(): { red: number; noise: boolean; crack: number } {
  return { ...pending };
}

function readContent(): FrogContent {
  try {
    return (getContent().frog as FrogContent | null) ?? {};
  } catch {
    return {};
  }
}

function num(v: unknown, fallback: number, min: number, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

async function build(obj: PlacedObject, camera: THREE.Camera): Promise<void> {
  const c = readContent();
  const voices = (Array.isArray(c.voices) ? c.voices : []).filter((v): v is string => typeof v === 'string' && v.trim() !== '').map(assetUrl);
  if (voices.length === 0) console.warn(`${TAG} frog.json 里没有 voices（小蛙语音），点屏幕只会飘音符。`);
  const frames = Math.round(num(c.frames, 3, 1, 12));
  const speed = num(c.speed, 1, 0.1, 5);
  const glow = num(c.screenGlow, 1, 0, 5);

  // 精灵图读好之前，屏幕先黑着（不要露出占位的天蓝色）
  const black = new THREE.MeshBasicMaterial({ color: '#000000' });
  obj.group.traverse((o) => {
    if (o instanceof THREE.Mesh && /^screen_/i.test(nameChain(o))) o.material = black;
  });

  const sprite = typeof c.sprite === 'string' && c.sprite.trim() ? await loadFrogSprite(assetUrl(c.sprite), frames) : null;
  if (!sprite && !(typeof c.sprite === 'string' && c.sprite.trim())) console.warn(`${TAG} frog.json 里没有 sprite（小蛙精灵图），屏幕上只有黑底。`);
  const wall = new FrogTvWall(obj, camera, { sprite, voices, speed, glow });
  wall.setRed(pending.red);
  wall.setNoise(pending.noise);
  wall.setCrack(pending.crack);
}

/** 自己或上面某一层的名字（正式模型里网格常在「screen_01_mesh」或 screen_01 下面的子物体里） */
function nameChain(o: THREE.Object3D): string {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (/^screen_/i.test(p.name)) return p.name;
  return o.name;
}

const module: FocusModule = {
  attach({ objects, camera }) {
    const obj = objects.find((o) => o.def.id === 'tvwall');
    if (!obj) {
      console.warn(`${TAG} objects.ts 里找不到电视墙（tvwall），小蛙先不出现。`);
      return;
    }
    window.addEventListener('pointerdown', (e) => (pointer = { x: e.clientX, y: e.clientY }), { capture: true });
    void build(obj, camera).catch((err) => console.error(`${TAG} 电视墙没能准备好：`, err));

    // ?debug=1 的调试面板：剧情的三个开关
    addDebugButton('小蛙电视', () => `屏幕变红：${pending.red > 0 ? '开' : '关'}`, () => setScreenRed(pending.red > 0 ? 0 : 1));
    addDebugButton('小蛙电视', () => `雪花干扰：${pending.noise ? '开' : '关'}`, () => setScreenNoise(!pending.noise));
    const steps = [0, 0.3, 0.6, 1];
    addDebugButton('小蛙电视', () => `屏幕裂纹：${pending.crack}（点一下加深）`, () => {
      const i = steps.findIndex((s) => s >= pending.crack - 1e-6);
      setScreenCrack(steps[(i + 1) % steps.length]);
    });
  },
  // 电视墙标了 noFocus：点了不推镜头，只会走 tap()
  open() {},
  close() {},
  tap(objectId) {
    if (objectId !== 'tvwall') return;
    const wall = currentTvWall();
    if (!wall) return;
    if (pointer) wall.tapAt(pointer.x, pointer.y);
    else wall.tapAt(window.innerWidth / 2, window.innerHeight / 2);
  },
};

export default module;
