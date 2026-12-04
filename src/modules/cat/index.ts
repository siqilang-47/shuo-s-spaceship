import type * as THREE from 'three';
import { assetUrl, getContent } from '../../content/loadContent';
import { setHidden } from '../../scene/interaction';
import { findPart } from '../../scene/models';
import type { PlacedObject } from '../../scene/shipRoom';
import { addDebugButton } from '../../ui/debugPanel';
import { isStoryActive, onStoryActiveChange } from '../story';
import type { FocusModule, ModuleContext } from '../types';
import { CertificateViewer, Keypad } from './keypad';
import { Kitty } from './kitty';
import { SafeDoor } from './safe3d';
import { playSfx } from './sfx';
import './cat.css';

/**
 * cat 模块：飞船后墙的黑猫角（PRD 4.6）。
 *   黑猫和猫粮盆 cat   点它镜头不动（noFocus），猫抬头眯眼、冒爱心、打呼噜，然后继续吃（kitty.ts）
 *   保险柜 safe        点它推近，弹出银色金属密码盘（keypad.ts，0–9 + 删除 + 确认，最多 4 位）。
 *                      输对 safe.json 的 code（默认 1211）：密码盘亮绿灯 → 把手 handle 转一圈 → 柜门 door
 *                      绕铰链慢慢打开约 100° + 开门声 → 柜子里亮起暖光（safe3d.ts）。
 *                      点柜子里的证书 certificate → 全屏放大（可缩放），关掉回到保险柜前。
 *                      输错：密码盘抖、闪红灯、错误音，清空重来；连续错 3 次下面出现小提示（safe.json 的 hint）。
 *                      打开过一次就记住（localStorage shuo.safe.opened，刷新还在），以后点保险柜直接开门；?reset=1 清除。
 *                      黑化剧情进行中保险柜不响应。调试面板（?debug=1）「保险柜」组有「重置保险柜」。
 * 文字、密码、证书图、音效路径都在 public/content/safe.json。
 */
interface SafeContent {
  code?: unknown;
  certificate?: unknown;
  certificateTitle?: unknown;
  hint?: unknown;
  hintAfter?: unknown;
}

const TAG = '[黑猫角]';
/** 保险柜打开过（存在浏览器里；state/index.ts 的 KEEP 里有它，刷新不清） */
const OPENED_KEY = 'shuo.safe.opened';

// 网址带 ?reset=1 时：保险柜关回去（顺便清掉以前版本留下的 shuo.cat.*）
if (new URLSearchParams(location.search).get('reset') === '1') {
  try {
    for (const key of Object.keys(localStorage)) if (key === OPENED_KEY || key.startsWith('shuo.cat.')) localStorage.removeItem(key);
    console.info(`${TAG} 网址带了 ?reset=1，保险柜已经关回去了`);
  } catch {
    // 浏览器不让用存储，没什么可清的
  }
}

let kitty: Kitty | null = null;
let door: SafeDoor | null = null;
let session: SafeSession | null = null;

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

function rememberOpened(on: boolean): void {
  try {
    if (on) localStorage.setItem(OPENED_KEY, '1');
    else localStorage.removeItem(OPENED_KEY);
  } catch {
    // 存不了也没关系，这次打开有效
  }
}

function certificateUrl(): string | null {
  const p = content().certificate;
  return typeof p === 'string' && p.trim() ? assetUrl(p) : null;
}

/**
 * 飞船场景建好以后调用一次（main.ts 里）：拼出黑猫、装上保险柜的柜门、把手、小密码盘和证书。
 * 有正式模型的物件不再拼几何体（黑猫模型里自带猫，代码只转它的 head、tail；
 * 保险柜模型里有 door 就用模型的 door / handle / keypad / certificate）。出错只在控制台提示，飞船照常能用。
 */
export function attachCat(objects: PlacedObject[], camera: THREE.Camera): void {
  const find = (id: string) => objects.find((o) => o.def.id === id);
  try {
    const cat = find('cat');
    if (cat?.model) {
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
    if (safe) door = new SafeDoor(safe, camera, certificateUrl());
  } catch (err) {
    console.error(`${TAG} 保险柜的柜门没能装上：`, err);
  }
  // 黑化剧情进行中：保险柜点不到、悬停也不亮
  onStoryActiveChange((on) => {
    setHidden('safe', on);
    if (on) session?.ctx.close();
  });
  if (isStoryActive()) setHidden('safe', true);
}

/** 推近保险柜以后的这一段：密码盘 / 开门 / 点证书 */
class SafeSession {
  private keypad: Keypad | null = null;
  private viewer: CertificateViewer | null = null;
  private readonly tip = document.createElement('p');
  private readonly abort = new AbortController();
  private readonly stage = document.querySelector<HTMLElement>('#stage');

  constructor(readonly ctx: ModuleContext) {
    this.tip.className = 'safe-tip';
    this.tip.textContent = '点柜子里的证书看大图';
    this.tip.hidden = true;
    ctx.container.appendChild(this.tip);

    if (isOpened()) {
      // 打开过：不用再输密码，直接开门
      this.openDoor();
    } else {
      this.showKeypad();
    }

    const signal = this.abort.signal;
    this.stage?.addEventListener(
      'click',
      (e) => {
        const ev = e as MouseEvent;
        if (this.viewer) return;
        if (door?.hitCertificate(ev.clientX, ev.clientY)) this.showCertificate();
        else if (kitty?.hit(ev.clientX, ev.clientY)) kitty.pet(); // 推近的画面里也能摸旁边的猫
      },
      { signal },
    );
    this.stage?.addEventListener(
      'pointermove',
      (e) => {
        if (this.viewer || !this.stage) return;
        const on = !!door?.hitCertificate(e.clientX, e.clientY);
        door?.highlightCertificate(on);
        this.stage.style.cursor = on ? 'pointer' : '';
      },
      { signal },
    );
  }

  destroy(): void {
    this.abort.abort();
    this.keypad?.destroy();
    this.keypad = null;
    this.viewer?.close();
    this.viewer = null;
    door?.highlightCertificate(false);
    if (this.stage) this.stage.style.cursor = '';
  }

  private showKeypad(): void {
    const c = content();
    const code = typeof c.code === 'string' && /^\d{1,4}$/.test(c.code) ? c.code : null;
    if (!code) console.warn(`${TAG} safe.json 里的 code（密码）没写或者不是 1–4 位数字，保险柜先打不开。`);
    this.keypad = new Keypad(this.ctx.container, {
      code: code ?? '----',
      hint: typeof c.hint === 'string' ? c.hint : '',
      hintAfter: typeof c.hintAfter === 'number' && c.hintAfter > 0 ? c.hintAfter : 3,
      onWrong: () => door?.flashKeypad('wrong'),
      onUnlock: () => {
        rememberOpened(true);
        door?.flashKeypad('ok');
        this.keypad?.fadeOut();
        this.keypad = null;
        this.openDoor();
      },
    });
  }

  private openDoor(): void {
    if (!door) return;
    if (door.isOpen) {
      this.tip.hidden = false;
      return;
    }
    void door
      .open(false, () => playSfx('open'))
      .then(() => {
        if (!this.abort.signal.aborted) this.tip.hidden = false;
      });
  }

  private showCertificate(): void {
    const c = content();
    this.tip.hidden = true;
    door?.highlightCertificate(false);
    if (this.stage) this.stage.style.cursor = '';
    this.viewer = new CertificateViewer(certificateUrl(), typeof c.certificateTitle === 'string' ? c.certificateTitle : '捐赠证书', () => {
      this.viewer = null;
      if (!this.abort.signal.aborted) this.tip.hidden = false;
    });
  }
}

function resetSafe(): void {
  rememberOpened(false);
  session?.ctx.close();
  door?.close();
}

addDebugButton('保险柜', '重置保险柜', resetSafe);
addDebugButton('保险柜', () => `打开过：${isOpened() ? '是' : '否'}`, () => {});

const module: FocusModule = {
  open(ctx) {
    if (ctx.objectId !== 'safe') {
      console.warn(`${TAG} 不认识的物件「${ctx.objectName}」（${ctx.objectId}）`);
      return;
    }
    if (isStoryActive()) {
      ctx.close();
      return;
    }
    session = new SafeSession(ctx);
  },
  close() {
    session?.destroy();
    session = null;
  },
  // 黑猫标了 noFocus：点它镜头不动，直接到这里
  tap(objectId) {
    if (objectId === 'cat') kitty?.pet();
  },
};

export default module;
