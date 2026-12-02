import type * as THREE from 'three';
import { assetUrl, getContent } from '../../content/loadContent';
import { findPart } from '../../scene/models';
import type { PlacedObject } from '../../scene/shipRoom';
import type { FocusModule, ModuleContext } from '../types';
import { Keypad, showCertificate } from './keypad';
import { Kitty } from './kitty';
import { SafeDoor } from './safe3d';
import './cat.css';

/**
 * cat 模块：飞船后墙的黑猫角（PRD 4.6）。
 *   黑猫和猫粮盆 cat   点它镜头不动（noFocus），猫抬头眯眼、冒爱心、打呼噜，然后继续吃（kitty.ts）
 *   保险柜 safe        点它推近，展示层里出现密码盘（keypad.ts）；输对 safe.json 的 code 后
 *                      柜门缓缓打开（safe3d.ts），显示证书大图。打开过一次就记住，以后直接显示证书
 *                      （网址加 ?reset=1 可以把门关回去）
 * 文字、密码、证书图、音效路径都在 public/content/safe.json。
 */
interface SafeContent {
  code?: unknown;
  certificate?: unknown;
  hint?: unknown;
}

const TAG = '[黑猫角]';
/** 保险柜打开过（存在浏览器里，key 前缀 shuo.） */
const OPENED_KEY = 'shuo.cat.safeOpened';

// 网址带 ?reset=1 时：保险柜关回去
if (new URLSearchParams(location.search).get('reset') === '1') {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith('shuo.cat.')) localStorage.removeItem(key);
    console.info(`${TAG} 网址带了 ?reset=1，保险柜已经关回去了`);
  } catch {
    // 浏览器不让用存储，没什么可清的
  }
}

let kitty: Kitty | null = null;
let door: SafeDoor | null = null;
let keypad: Keypad | null = null;
let stageClick: AbortController | null = null;

function content(): SafeContent {
  try {
    return (getContent().safe as SafeContent | null) ?? {};
  } catch {
    return {};
  }
}

function isOpened(): boolean {
  try {
    return localStorage.getItem(OPENED_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberOpened(): void {
  try {
    localStorage.setItem(OPENED_KEY, '1');
  } catch {
    // 存不了也没关系，这次打开有效
  }
}

/**
 * 飞船场景建好以后调用一次（main.ts 里）：拼出黑猫、装上保险柜的柜门和纸卷。
 * 有正式模型的物件不再拼几何体（黑猫模型里自带猫，代码只转它的 head、tail；
 * 保险柜模型里有 door 就用它当柜门）。出错只在控制台提示，飞船照常能用。
 */
export function attachCat(objects: PlacedObject[], camera: THREE.Camera): void {
  const find = (id: string) => objects.find((o) => o.def.id === id);
  try {
    const cat = find('cat');
    if (cat?.model) {
      // 正式模型里自己带猫：转动模型里的 head、tail 部件（都没有就不动）
      const parts = { head: findPart(cat.model, 'head'), tail: findPart(cat.model, 'tail') };
      if (parts.head || parts.tail) kitty = new Kitty(cat, camera, parts);
      else console.warn(`${TAG} 黑猫模型里没有叫 head / tail 的部件，猫不会动`);
    } else if (cat) {
      kitty = new Kitty(cat, camera);
    }
  } catch (err) {
    console.error(`${TAG} 黑猫没能拼出来：`, err);
  }
  try {
    const safe = find('safe');
    if (safe) {
      door = new SafeDoor(safe);
      if (isOpened()) void door.open(true);
    }
  } catch (err) {
    console.error(`${TAG} 保险柜的柜门没能装上：`, err);
  }
}

function certificateUrl(): string | null {
  const p = content().certificate;
  return typeof p === 'string' && p.trim() ? assetUrl(p) : null;
}

function openSafe(ctx: ModuleContext): void {
  if (isOpened()) {
    showCertificate(ctx.container, certificateUrl(), '捐赠证书');
    return;
  }
  const c = content();
  const code = typeof c.code === 'string' && /^\d{4}$/.test(c.code) ? c.code : null;
  if (!code) {
    console.warn(`${TAG} safe.json 里的 code（密码）没写或者不是 4 位数字，保险柜先打不开。`);
  }
  keypad = new Keypad(ctx.container, {
    code: code ?? '----',
    hint: typeof c.hint === 'string' ? c.hint : '',
    onUnlock: () => {
      rememberOpened();
      keypad?.fadeOut();
      keypad = null;
      const opening = door ? door.open() : Promise.resolve();
      void opening.then(() => {
        // 门完全打开、看见柜子里的纸卷以后，再显示证书大图
        showCertificate(ctx.container, certificateUrl(), '捐赠证书');
      });
    },
  });

  // 推近的画面里也能摸旁边的猫
  stageClick = new AbortController();
  document.querySelector('#stage')?.addEventListener(
    'click',
    (e) => {
      const ev = e as MouseEvent;
      if (kitty?.hit(ev.clientX, ev.clientY)) kitty.pet();
    },
    { signal: stageClick.signal },
  );
}

const module: FocusModule = {
  open(ctx) {
    if (ctx.objectId === 'safe') openSafe(ctx);
    else console.warn(`${TAG} 不认识的物件「${ctx.objectName}」（${ctx.objectId}）`);
  },
  close() {
    // 界面 DOM 框架会清掉；这里解除键盘监听
    keypad?.destroy();
    keypad = null;
    stageClick?.abort();
    stageClick = null;
  },
  // 黑猫标了 noFocus：点它镜头不动，直接到这里
  tap(objectId) {
    if (objectId === 'cat') kitty?.pet();
  },
};

export default module;
