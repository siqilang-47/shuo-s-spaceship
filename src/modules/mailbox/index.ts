import gsap from 'gsap';
import * as THREE from 'three';
import { assetUrl, getContent } from '../../content/loadContent';
import type { PlacedObject } from '../../scene/shipRoom';
import { isStoryActive } from '../story';
import type { FocusModule } from '../types';
import { makeLetter } from './letter';
import { playClink } from './sfx';

/**
 * 左墙的落地信箱（物件 mailbox，noFocus：镜头不推近）。
 *   点一下  信箱以底部为轴左右晃几下（越晃越小，像被碰了一下）+ 很轻的金属「叮当」
 *           每次有 chance 的概率从投信口或半开的小门里掉出一封信：先往外弹一点，
 *           再轻飘飘地翻着落到地上，躺着不动
 *   地上最多攒 maxLetters 封，攒满就不再掉；刷新页面就没了（不存档）。掉出来的信不能点。
 * 黑化剧情进行中（story 的 isStoryActive）点了没反应。参数在 public/content/mailbox.json。
 */
const TAG = '[信箱]';
const ID = 'mailbox';

interface MailboxConfig {
  enabled: boolean;
  chance: number;
  maxLetters: number;
  wobbleSeconds: number;
  wobbleDegrees: number;
  sound: string;
  volume: number;
}

const DEFAULTS: MailboxConfig = {
  enabled: true,
  chance: 0.3,
  maxLetters: 8,
  wobbleSeconds: 0.8,
  wobbleDegrees: 3,
  sound: '',
  volume: 0.6,
};

/**
 * 信从哪里出来（信箱模型自己的坐标，单位米：x 左右、y 高度、z 朝房间里；原点在底面中心）。
 * 量自 mailbox.glb：投信口在上面（高约 0.93），半开的小门在下面。
 */
const EXITS = [
  { name: '投信口', at: new THREE.Vector3(0, 0.92, 0.17), out: new THREE.Vector3(0, 0.02, 0.09) },
  { name: '小门', at: new THREE.Vector3(0.02, 0.42, 0.2), out: new THREE.Vector3(0.02, 0.03, 0.1) },
];

/** 落地范围（同一个坐标）：信箱前面这一片地，避开信箱本身 */
const FLOOR = { x: [-0.36, 0.36], z: [0.26, 0.62] } as const;

function readConfig(): MailboxConfig {
  try {
    const c = (getContent() as Record<string, unknown>).mailbox as Partial<MailboxConfig> | null;
    const cfg = { ...DEFAULTS, ...c };
    cfg.chance = Math.min(1, Math.max(0, Number(cfg.chance) || 0));
    cfg.maxLetters = Math.max(0, Math.floor(Number(cfg.maxLetters) || 0));
    return cfg;
  } catch {
    return DEFAULTS;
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
  /** 地上已经有几封（包括正在往下落的） */
  private dropped = 0;

  constructor(
    obj: PlacedObject,
    private readonly cfg: MailboxConfig,
  ) {
    this.body = obj.model!;
    this.frame = obj.model!.parent ?? obj.group;
    void exists(cfg.sound).then((ok) => (this.soundFile = ok ? cfg.sound : null));
  }

  tap(): void {
    if (!this.cfg.enabled || isStoryActive()) return;
    playClink(this.soundFile, this.cfg.volume);
    this.shake();
    if (this.dropped < this.cfg.maxLetters && Math.random() < this.cfg.chance) this.dropLetter();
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

  /** 掉一封信：先往外弹一点，再翻着轻轻飘到地上 */
  private dropLetter(): void {
    const index = this.dropped++;
    const exit = EXITS[Math.floor(Math.random() * EXITS.length)];
    const letter = makeLetter();
    this.frame.add(letter);

    const from = exit.at.clone();
    const popped = from.clone().add(exit.out);
    // 落点：信箱前面随便一处；一封比一封高一点点，叠在一起时不闪
    const to = new THREE.Vector3(rand(FLOOR.x[0], FLOOR.x[1]), 0.004 + index * 0.0012, rand(FLOOR.z[0], FLOOR.z[1]));
    const yaw0 = rand(-0.3, 0.3);
    const yaw1 = rand(-Math.PI, Math.PI);
    const flips = Math.random() < 0.5 ? 1 : -1; // 往前翻还是往后翻
    const swayX = rand(0.04, 0.08) * (Math.random() < 0.5 ? 1 : -1);
    const fall = rand(1.2, 1.5);

    // 从投信口 / 小门里平着露出来
    letter.position.copy(from);
    letter.rotation.set(-Math.PI / 2, yaw0, 0);
    letter.scale.setScalar(0.6);

    const tl = gsap.timeline();
    tl.to(letter.position, { x: popped.x, y: popped.y, z: popped.z, duration: 0.22, ease: 'power2.out' }, 0);
    tl.to(letter.scale, { x: 1, y: 1, z: 1, duration: 0.22, ease: 'power2.out' }, 0);
    const p = { t: 0 };
    tl.to(
      p,
      {
        t: 1,
        duration: fall,
        ease: 'none',
        onUpdate: () => {
          const t = p.t;
          // 高度：先慢后快再慢（像纸被空气托着），最后轻轻贴地
          const down = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
          letter.position.y = popped.y + (to.y - popped.y) * down;
          // 水平：朝落点走，边走边左右飘
          const k = 1 - (1 - t) ** 2;
          letter.position.x = popped.x + (to.x - popped.x) * k + swayX * Math.sin(t * Math.PI * 2.5) * (1 - t);
          letter.position.z = popped.z + (to.z - popped.z) * k;
          // 翻一整圈（最后正好平躺）+ 左右侧倾，越落越稳
          letter.rotation.x = -Math.PI / 2 + flips * Math.PI * 2 * k;
          letter.rotation.z = 0.7 * Math.sin(t * Math.PI * 3) * (1 - t);
          letter.rotation.y = yaw0 + (yaw1 - yaw0) * k;
        },
        onComplete: () => {
          letter.position.copy(to);
          letter.rotation.set(-Math.PI / 2, yaw1, 0);
        },
      },
      0.22,
    );
    console.info(`${TAG} 从${exit.name}掉出来一封信（地上第 ${index + 1} / ${this.cfg.maxLetters} 封）`);
  }
}

let mailbox: Mailbox | null = null;

const module: FocusModule = {
  attach({ objects }) {
    try {
      const obj = objects.find((o) => o.def.id === ID);
      if (!obj?.model) {
        console.info(`${TAG} 没有信箱模型（mailbox.glb），点信箱只会晃不起来`);
        return;
      }
      mailbox = new Mailbox(obj, readConfig());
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

export default module;
