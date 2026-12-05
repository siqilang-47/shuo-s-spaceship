import gsap from 'gsap';
import * as THREE from 'three';
import { assetUrl, getContent } from '../../content/loadContent';
import { ship } from '../../scene/interaction';
import type { PlacedObject } from '../../scene/shipRoom';
import { addDebugButton } from '../../ui/debugPanel';
import { isStoryActive, onStoryActiveChange } from '../story';
import type { FocusModule } from '../types';
import { drawNext, peekNext, remaining, resetDraws, syncOrder } from './draw';
import { LETTER_W, makeFlyingLetter, makeLetter } from './letter';
import { playRustle } from './sfx';
import { LetterViewer, preload, type ViewerText } from './viewer';

/**
 * 左墙的落地信箱「信箱来信」（物件 mailbox，noFocus：镜头不推近）。
 *   点一下  信箱以底部为轴左右晃 + 纸张「沙沙」声 → 一封信封从投信口飞出来、飞向镜头 →
 *           在屏幕中央打开，信纸滑出放大（看信界面在 viewer.ts）
 *   看完    点一下信纸 = 放下：信纸缩小飞向信箱前面，一封信封在 3D 里翻着落到地上（地上最多 maxOnFloor 封，不存档）
 *           「再抽一封」= 放下后马上再抽
 *   顺序    第一次一定是 letters.json 的 pinnedFirst，之后打乱、一轮不重复（draw.ts，存在全站存档 mailbox）；
 *           一轮抽完再点信箱：只晃 + 提示「没有更多的来信了」。「重新开始」清掉后从头来。
 * 黑化剧情进行中（story 的 isStoryActive）点了没反应；剧情开始时开着的信马上收起。
 * 参数：public/content/mailbox.json（晃动、声音、地上几封）；信：public/content/letters.json。
 */
const TAG = '[信箱]';
const ID = 'mailbox';

interface MailboxConfig {
  enabled: boolean;
  maxOnFloor: number;
  wobbleSeconds: number;
  wobbleDegrees: number;
  sound: string;
  volume: number;
}

interface LetterDef {
  id: string;
  from?: string;
  pages: string[];
}

interface LettersConfig {
  enabled: boolean;
  pinnedFirst: string;
  letters: LetterDef[];
  ui: ViewerText;
}

const DEFAULTS: MailboxConfig = {
  enabled: true,
  maxOnFloor: 14,
  wobbleSeconds: 0.8,
  wobbleDegrees: 3,
  sound: '',
  volume: 0.6,
};

const DEFAULT_TEXT: ViewerText = {
  again: '再抽一封',
  empty: '没有更多的来信了',
  close: '放下这封信',
  tapHint: '点一下信纸，把它放下',
  prev: '上一页',
  next: '下一页',
  loading: '信纸展开中…',
  missing: '这封信的图片暂时读不到',
};

/**
 * 信箱模型自己的坐标（单位米：x 左右、y 高度、z 朝房间里；原点在底面中心）。量自 mailbox.glb：
 * 投信口在上面（高约 0.93）。
 */
const SLOT = { at: new THREE.Vector3(0, 0.92, 0.17), out: new THREE.Vector3(0, 0.03, 0.12) };

/** 放下的信落在哪（同一个坐标）：信箱前面这一片地，避开信箱本身 */
const FLOOR = { x: [-0.36, 0.36], z: [0.26, 0.62] } as const;

function readConfig(): MailboxConfig {
  try {
    const c = (getContent() as Record<string, unknown>).mailbox as Partial<MailboxConfig> | null;
    const cfg = { ...DEFAULTS, ...c };
    cfg.maxOnFloor = Math.max(0, Math.floor(Number(cfg.maxOnFloor) || 0));
    return cfg;
  } catch {
    return DEFAULTS;
  }
}

function readLetters(): LettersConfig {
  const empty: LettersConfig = { enabled: false, pinnedFirst: '', letters: [], ui: DEFAULT_TEXT };
  try {
    const c = (getContent() as Record<string, unknown>).letters as Partial<LettersConfig> | null;
    if (!c) return empty;
    const letters = (Array.isArray(c.letters) ? c.letters : []).filter(
      (l): l is LetterDef => !!l && typeof l.id === 'string' && Array.isArray(l.pages) && l.pages.length > 0,
    );
    const ids = new Set<string>();
    const unique = letters.filter((l) => (ids.has(l.id) ? (console.warn(`${TAG} letters.json 里 id「${l.id}」重复了，只用第一封`), false) : (ids.add(l.id), true)));
    const pinned = typeof c.pinnedFirst === 'string' ? c.pinnedFirst : '';
    if (pinned && !ids.has(pinned)) console.warn(`${TAG} letters.json 的 pinnedFirst「${pinned}」不在信件列表里，第一封改成随机`);
    return {
      enabled: c.enabled !== false,
      pinnedFirst: ids.has(pinned) ? pinned : '',
      letters: unique,
      ui: { ...DEFAULT_TEXT, ...(c.ui ?? {}) },
    };
  } catch {
    return empty;
  }
}

/** 素材文件在不在（网页服务器找不到时会返回网页本身，所以也看类型） */
async function exists(path: string): Promise<boolean> {
  if (!path) return false;
  try {
    const res = await fetch(assetUrl(path), { method: 'HEAD' });
    return res.ok && !(res.headers.get('content-type') ?? '').includes('text/html');
  } catch {
    return false;
  }
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

class Mailbox {
  /** 被晃的那一层（模型外面包的一层，原点就在信箱底面中心） */
  private readonly body: THREE.Object3D;
  /** 信放在这一层（信箱的位置 / 朝向，但不跟着晃） */
  private readonly frame: THREE.Object3D;
  private wobble: gsap.core.Tween | null = null;
  private soundFile: string | null = null;
  /** 地上的信（多了把最早的拿走） */
  private readonly floor: THREE.Object3D[] = [];
  private flying: { mesh: THREE.Mesh; tl: gsap.core.Timeline } | null = null;
  private viewer: LetterViewer | null = null;
  /** 抽信 → 看信 → 放下 整个过程中为 true（这时点信箱没反应） */
  private busy = false;
  /** 盖住飞船的透明层：信封飞过来时就挡住别的点击 */
  private shield: HTMLDivElement | null = null;
  private toastTimer = 0;

  constructor(
    obj: PlacedObject,
    private readonly cfg: MailboxConfig,
    private readonly letters: LettersConfig,
    private readonly camera: THREE.Camera,
  ) {
    this.body = obj.model!;
    this.frame = obj.model!.parent ?? obj.group;
    void exists(cfg.sound).then((ok) => (this.soundFile = ok ? cfg.sound : null));
    syncOrder(this.ids(), letters.pinnedFirst);
    onStoryActiveChange((on) => on && this.abortAll());
  }

  private ids(): string[] {
    return this.letters.letters.map((l) => l.id);
  }

  private find(id: string | null): LetterDef | null {
    return (id && this.letters.letters.find((l) => l.id === id)) || null;
  }

  tap(): void {
    if (!this.cfg.enabled || isStoryActive() || this.busy) return;
    playRustle(this.soundFile, this.cfg.volume);
    this.shake();
    if (!this.letters.enabled || !this.letters.letters.length) return;
    // 存档可能刚被「重新开始」清掉：每次点都先对一下顺序
    syncOrder(this.ids(), this.letters.pinnedFirst);
    const letter = this.find(drawNext());
    if (!letter) {
      this.toast(this.letters.ui.empty);
      return;
    }
    console.info(`${TAG} 抽到第 ${letter.id} 封（${letter.from ?? ''}），还剩 ${remaining()} 封`);
    // 信封还在飞的时候就开始下载图片
    preload(letter.pages[0]);
    this.flyOut(letter);
  }

  /** 以底部为轴左右晃：正弦来回 3 下，幅度越来越小 */
  private shake(): void {
    this.wobble?.kill();
    const amp = THREE.MathUtils.degToRad(this.cfg.wobbleDegrees);
    const p = { t: 0 };
    // 从现在的角度接着晃（连点时不会突然跳回去）
    const start = this.body.rotation.z;
    this.wobble = gsap.to(p, {
      t: 1,
      duration: this.cfg.wobbleSeconds,
      ease: 'none',
      onUpdate: () => {
        const t = p.t;
        const fade = (1 - t) ** 2;
        this.body.rotation.z = start * (1 - t) ** 3 + amp * fade * Math.sin(t * Math.PI * 6);
      },
      onComplete: () => {
        this.body.rotation.z = 0;
      },
    });
  }

  // ------------------------------------------------------------ 信封飞向镜头

  /** 飞到镜头前多远：让信封在屏幕上差不多 min(42% 屏宽, 300px) 宽 */
  private envelopePx(): number {
    return Math.round(Math.min(window.innerWidth * 0.42, 300));
  }

  private flyDistance(px: number): number {
    const cam = this.camera as THREE.PerspectiveCamera;
    if (!cam.isPerspectiveCamera) return 0.4;
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
    return (LETTER_W * window.innerHeight) / (px * 2 * tan);
  }

  private flyOut(letter: LetterDef): void {
    this.busy = true;
    ship.holdTurn(true);
    this.shield = document.createElement('div');
    this.shield.className = 'mb-shield';
    Object.assign(this.shield.style, { position: 'fixed', inset: '0', zIndex: '59' });
    document.body.appendChild(this.shield);

    let root: THREE.Object3D = this.frame;
    while (root.parent) root = root.parent;
    const mesh = makeFlyingLetter();
    // 先平着从投信口探出来（信箱自己的坐标），再交给整个场景，往镜头飞
    this.frame.add(mesh);
    mesh.position.copy(SLOT.at);
    mesh.rotation.set(-Math.PI / 2, 0, 0);
    mesh.scale.setScalar(0.5);

    const px = this.envelopePx();
    const dist = this.flyDistance(px);
    const startPos = new THREE.Vector3();
    const startQuat = new THREE.Quaternion();
    const camDir = new THREE.Vector3();
    const target = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();
    const spin = new THREE.Quaternion();
    const zAxis = new THREE.Vector3(0, 0, 1);
    const p = { t: 0 };
    const fast = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const tl = gsap.timeline();
    const popped = SLOT.at.clone().add(SLOT.out);
    tl.to(mesh.position, { x: popped.x, y: popped.y, z: popped.z, duration: 0.3, ease: 'power2.out' }, 0.12);
    tl.to(mesh.scale, { x: 1, y: 1, z: 1, duration: 0.3, ease: 'power2.out' }, 0.12);
    tl.call(() => {
      root.attach(mesh);
      startPos.copy(mesh.position);
      startQuat.copy(mesh.quaternion);
    });
    tl.to(
      p,
      {
        t: 1,
        duration: fast ? 0.2 : 0.95,
        ease: 'power2.inOut',
        onUpdate: () => {
          const t = p.t;
          // 每帧按镜头现在的位置算终点（镜头有轻微视差，也能对准屏幕正中）
          this.camera.getWorldDirection(camDir);
          target.copy(this.camera.position).addScaledVector(camDir, dist);
          mesh.position.lerpVectors(startPos, target, t);
          mesh.position.y += Math.sin(t * Math.PI) * 0.12; // 往上划一道弧
          // 转过来正对镜头，路上多转一圈（像被抛过来）
          tmpQ.slerpQuaternions(startQuat, this.camera.quaternion, t);
          spin.setFromAxisAngle(zAxis, (1 - t) * Math.PI * 2 * (fast ? 0 : 1));
          mesh.quaternion.copy(tmpQ).multiply(spin);
        },
      },
      '>',
    );
    tl.call(() => {
      mesh.removeFromParent();
      this.flying = null;
      this.openViewer(letter, px);
    });
    this.flying = { mesh, tl };
  }

  // ------------------------------------------------------------ 看信 / 放下

  private openViewer(letter: LetterDef, px: number): void {
    // 显示这封时，提前下载下一封的第一页
    const next = this.find(peekNext());
    if (next) preload(next.pages[0]);
    this.viewer = new LetterViewer({
      pages: letter.pages,
      envelopeWidth: px,
      hasMore: remaining() > 0,
      text: this.letters.ui,
      dropTarget: () => this.floorScreenPoint(),
      onDropped: (again) => {
        this.viewer = null;
        this.landOnFloor();
        this.finish();
        if (again) window.setTimeout(() => this.tap(), 450);
      },
    });
    // 界面已经盖住了，透明挡板可以拿掉
    this.shield?.remove();
    this.shield = null;
  }

  private finish(): void {
    this.shield?.remove();
    this.shield = null;
    this.busy = false;
    ship.holdTurn(false);
  }

  /** 下一封落地的位置（信箱自己的坐标），先算好，放下动画朝它在屏幕上的位置飞 */
  private nextSpot: THREE.Vector3 | null = null;

  private pickSpot(): THREE.Vector3 {
    this.nextSpot ??= new THREE.Vector3(rand(FLOOR.x[0], FLOOR.x[1]), 0, rand(FLOOR.z[0], FLOOR.z[1]));
    return this.nextSpot;
  }

  private floorScreenPoint(): { x: number; y: number } {
    const v = this.frame.localToWorld(this.pickSpot().clone().setY(0.3)).project(this.camera);
    return { x: ((v.x + 1) / 2) * window.innerWidth, y: ((1 - v.y) / 2) * window.innerHeight };
  }

  /** 一封信封从放下的地方上方翻着飘到地上，平躺不动 */
  private landOnFloor(): void {
    if (this.cfg.maxOnFloor <= 0) return;
    const to = this.pickSpot().clone();
    this.nextSpot = null;
    while (this.floor.length >= this.cfg.maxOnFloor) this.floor.shift()?.removeFromParent();
    // 一封比一封高一点点，叠在一起时不闪
    to.y = 0.004 + (this.floor.length % 12) * 0.0012;
    const letter = makeLetter();
    this.frame.add(letter);
    this.floor.push(letter);

    const from = new THREE.Vector3(to.x + rand(-0.05, 0.05), 0.55, to.z + 0.05);
    const yaw0 = rand(-0.3, 0.3);
    const yaw1 = rand(-Math.PI, Math.PI);
    const flips = Math.random() < 0.5 ? 1 : -1; // 往前翻还是往后翻
    const swayX = rand(0.04, 0.08) * (Math.random() < 0.5 ? 1 : -1);
    letter.position.copy(from);
    letter.rotation.set(-Math.PI / 2, yaw0, 0);
    const p = { t: 0 };
    gsap.to(p, {
      t: 1,
      duration: rand(1.0, 1.3),
      ease: 'none',
      onUpdate: () => {
        const t = p.t;
        // 高度：先慢后快再慢（像纸被空气托着），最后轻轻贴地
        const down = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        letter.position.y = from.y + (to.y - from.y) * down;
        const k = 1 - (1 - t) ** 2;
        letter.position.x = from.x + (to.x - from.x) * k + swayX * Math.sin(t * Math.PI * 2.5) * (1 - t);
        letter.position.z = from.z + (to.z - from.z) * k;
        // 翻一整圈（最后正好平躺）+ 左右侧倾，越落越稳
        letter.rotation.x = -Math.PI / 2 + flips * Math.PI * 2 * k;
        letter.rotation.z = 0.7 * Math.sin(t * Math.PI * 3) * (1 - t);
        letter.rotation.y = yaw0 + (yaw1 - yaw0) * k;
      },
      onComplete: () => {
        letter.position.copy(to);
        letter.rotation.set(-Math.PI / 2, yaw1, 0);
      },
    });
  }

  /** 屏幕下方的小提示（抽完一轮时） */
  private toast(text: string): void {
    let el = document.querySelector<HTMLDivElement>('.mb-toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'mb-toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = text;
    requestAnimationFrame(() => el!.classList.add('on'));
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el!.classList.remove('on'), 2600);
  }

  /** 剧情开始：飞着的信封、开着的信全部马上收掉（这封已经算抽过了） */
  abortAll(): void {
    if (this.flying) {
      this.flying.tl.kill();
      this.flying.mesh.removeFromParent();
      this.flying = null;
    }
    this.viewer?.destroy();
    this.viewer = null;
    if (this.busy) this.finish();
  }

  // ------------------------------------------------------------ 调试

  debugReset(): void {
    resetDraws(this.ids(), this.letters.pinnedFirst);
    for (const l of this.floor.splice(0)) l.removeFromParent();
    console.info(`${TAG} 抽信进度清空了，下一封是 ${peekNext()}`);
  }
}

let mailbox: Mailbox | null = null;

const module: FocusModule = {
  attach({ objects, camera }) {
    try {
      const obj = objects.find((o) => o.def.id === ID);
      if (!obj?.model) {
        console.info(`${TAG} 没有信箱模型（mailbox.glb），点信箱没反应`);
        return;
      }
      mailbox = new Mailbox(obj, readConfig(), readLetters(), camera);
    } catch (err) {
      console.error(`${TAG} 信箱没能准备好：`, err);
    }
  },
  tap() {
    mailbox?.tap();
  },
  // 信箱是 noFocus：镜头不推近，不会走到 open / close
  open() {},
  close() {},
};

addDebugButton('信箱来信', '抽一封信', () => {
  void ship.turnTo('left').then(() => mailbox?.tap());
});
addDebugButton('信箱来信', () => `清空抽信进度（下一封：${peekNext() ?? '—'}）`, () => mailbox?.debugReset());

export default module;
