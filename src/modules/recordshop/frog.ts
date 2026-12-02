import gsap from 'gsap';
import * as THREE from 'three';
import { assetUrl, getContent } from '../../content/loadContent';
import { boxIn, findPart } from '../../scene/models';
import { FROG_SPEAKER } from '../../scene/objects';
import type { PlacedObject } from '../../scene/shipRoom';
import { PALETTE } from '../../scene/views';
import { playEffect, type Effect } from '../../state/sound';
import { TAG } from './albums';

/**
 * 小蛙店长（PRD 4.5）：住在唱片机右边的小音响里，像被关在里面往外看。
 *   外观  frog.json 里有 standee（透明底立牌图）就用立牌，始终微微转向镜头；没有就用绿色几何体拼一只
 *   平时  像不倒翁一样轻轻左右摇
 *   点它  镜头不动（objects.ts 里标了 noFocus），小蛙从音响里探出来、变大，按顺序说一条语音：
 *         第 1 次点放第 1 条，第 2 次点放第 2 条……都说完以后再点，只冒气泡「欢迎光临音乐买手店」（frog.json 的 doneText）
 *         说话时摇得更厉害，头顶冒一个带音符的小气泡，说完消失、缩回音响
 *   声音  走声音管家：唱片在响的话先降到 30%，说完恢复；上一条没说完又点，就停掉上一条、放下一条
 *   模型  音响换成正式模型、模型里有 window（圆窗）部件时（docs/SCENE_SPEC.md 第 5 节），
 *         小蛙站在圆窗下沿、窗户后面一点往外看
 */
interface FrogContent {
  voices?: unknown;
  standee?: unknown;
  doneText?: unknown;
}

/** 平时 / 说话时的摇晃：幅度（弧度）和快慢 */
const IDLE_SWAY = { angle: 0.07, speed: 2.2 };
const TALK_SWAY = { angle: 0.2, speed: 5.5 };
/** 说话时探出来多少米、变大几倍 */
const POP_OUT = 0.16;
const POP_SCALE = 1.7;
/** 立牌最多转向镜头多少（弧度），和转向的比例（0.5 = 只转一半，「微微」朝向） */
const FACE_MAX = 0.5;
const FACE_AMOUNT = 0.5;
/** 只有文字的气泡显示多久（秒） */
const TEXT_BUBBLE_TIME = 2.6;

export class Frog {
  /** 摇晃的支点在小蛙脚底 */
  private readonly sway = new THREE.Group();
  /** 探出来 / 缩回去、变大变小 */
  private readonly pop = new THREE.Group();
  private readonly figure = new THREE.Group();
  private readonly bubble = document.createElement('div');
  private readonly voices: string[];
  private readonly doneText: string;
  private height = FROG_SPEAKER.standee;
  /** 小蛙平时站在哪（离音响背面多远）；探出来时在这基础上往外 */
  private homeZ = FROG_SPEAKER.d * 0.45;
  private next = 0;
  private talking: Effect | null = null;
  private talkTimer = 0;
  private swayAmp = IDLE_SWAY.angle;
  private swaySpeed = IDLE_SWAY.speed;
  private phase = 0;
  private last = performance.now();
  private readonly raycaster = new THREE.Raycaster();

  constructor(
    private readonly obj: PlacedObject,
    private readonly camera: THREE.Camera,
  ) {
    const c = readContent();
    this.voices = (Array.isArray(c.voices) ? c.voices : []).filter((v): v is string => typeof v === 'string' && v.trim() !== '').map(assetUrl);
    if (this.voices.length === 0) console.warn(`${TAG} frog.json 里没有 voices（小蛙语音），点小蛙只会冒气泡。`);
    this.doneText = typeof c.doneText === 'string' && c.doneText.trim() ? c.doneText : '欢迎光临音乐买手店';

    // 站在音响里面：底板上面，前后居中偏后一点
    const S = FROG_SPEAKER;
    this.pop.position.set(0, S.panel, this.homeZ);
    const win = obj.model ? findPart(obj.model, 'window') : null;
    if (win) {
      const box = boxIn(win, obj.group);
      this.homeZ = box.min.z - 0.03;
      this.pop.position.set((box.min.x + box.max.x) / 2, box.min.y, this.homeZ);
    }
    this.pop.add(this.sway);
    this.sway.add(this.figure);
    obj.group.add(this.pop);

    if (typeof c.standee === 'string' && c.standee.trim()) this.loadStandee(assetUrl(c.standee));
    else this.buildGeometryFrog();

    this.bubble.className = 'frog-bubble';
    this.bubble.hidden = true;
    this.bubble.setAttribute('aria-live', 'polite');
    document.body.appendChild(this.bubble);

    const loop = (now: number) => {
      this.tick(Math.min(0.1, (now - this.last) / 1000));
      this.last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** 点小蛙 */
  tap(): void {
    // 上一条还没说完：停掉
    window.clearTimeout(this.talkTimer);
    this.talking?.stop();
    this.talking = null;

    const url = this.voices[this.next];
    if (!url) {
      // 语音都说过了：只冒一句话
      this.showBubble(this.doneText);
      this.react(false);
      this.talkTimer = window.setTimeout(() => this.finish(), TEXT_BUBBLE_TIME * 1000);
      return;
    }
    this.next++;
    this.showBubble(null);
    this.react(true);
    const effect = playEffect(url);
    this.talking = effect;
    void effect.done.then(() => {
      if (this.talking === effect) this.finish();
    });
  }

  /** 屏幕上这一点是不是点在小蛙（或它的音响）上 */
  hit(clientX: number, clientY: number): boolean {
    const ndc = new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.intersectObject(this.obj.group, true).length > 0;
  }

  // ------------------------------------------------------------ 动作

  /** 开始说话：探出来、变大、摇得更厉害 */
  private react(talk: boolean): void {
    gsap.killTweensOf([this.pop.position, this.pop.scale]);
    gsap.to(this.pop.position, { z: this.homeZ + POP_OUT, duration: 0.35, ease: 'back.out(1.6)' });
    gsap.to(this.pop.scale, { x: POP_SCALE, y: POP_SCALE, z: POP_SCALE, duration: 0.35, ease: 'back.out(1.6)' });
    this.swayAmp = talk ? TALK_SWAY.angle : IDLE_SWAY.angle * 1.6;
    this.swaySpeed = talk ? TALK_SWAY.speed : IDLE_SWAY.speed * 1.5;
  }

  /** 说完了：气泡消失，缩回音响，恢复平时的摇晃 */
  private finish(): void {
    this.talking = null;
    this.hideBubble();
    gsap.killTweensOf([this.pop.position, this.pop.scale]);
    gsap.to(this.pop.position, { z: this.homeZ, duration: 0.45, ease: 'power2.inOut' });
    gsap.to(this.pop.scale, { x: 1, y: 1, z: 1, duration: 0.45, ease: 'power2.inOut' });
    this.swayAmp = IDLE_SWAY.angle;
    this.swaySpeed = IDLE_SWAY.speed;
  }

  /** 头顶的气泡：text 为 null 时是音符气泡（说话中），否则显示这句话 */
  private showBubble(text: string | null): void {
    this.bubble.classList.toggle('is-notes', text === null);
    this.bubble.innerHTML = '';
    if (text === null) {
      this.bubble.setAttribute('aria-label', '小蛙店长在说话');
      this.bubble.innerHTML =
        '<svg viewBox="0 0 48 24" aria-hidden="true"><path d="M10 18V5l10-2v13"/><circle cx="7.5" cy="18" r="2.6"/><circle cx="17.5" cy="16" r="2.6"/><path d="M34 19V6"/><circle cx="31.5" cy="19" r="2.6"/><path d="M34 6c3 1 5 3 5 6"/></svg>';
    } else {
      this.bubble.removeAttribute('aria-label');
      this.bubble.textContent = text;
    }
    this.bubble.hidden = false;
    this.bubble.classList.remove('on');
    requestAnimationFrame(() => this.bubble.classList.add('on'));
  }

  private hideBubble(): void {
    this.bubble.classList.remove('on');
    window.setTimeout(() => {
      if (!this.bubble.classList.contains('on')) this.bubble.hidden = true;
    }, 200);
  }

  private tick(dt: number): void {
    // 像不倒翁：绕脚底左右摇
    this.phase += dt * this.swaySpeed;
    this.sway.rotation.z = Math.sin(this.phase) * this.swayAmp;

    // 立牌微微转向镜头
    const cam = this.obj.group.worldToLocal(this.camera.getWorldPosition(new THREE.Vector3()));
    const want = THREE.MathUtils.clamp(Math.atan2(cam.x - this.pop.position.x, cam.z - this.pop.position.z), -FACE_MAX, FACE_MAX) * FACE_AMOUNT;
    this.figure.rotation.y += (want - this.figure.rotation.y) * Math.min(1, dt * 4);

    // 气泡跟着小蛙的头
    if (!this.bubble.hidden) {
      const head = new THREE.Vector3(0, this.height * 1.05, 0);
      this.sway.localToWorld(head);
      head.project(this.camera);
      const off = head.z > 1 || Math.abs(head.x) > 1.1 || Math.abs(head.y) > 1.1;
      this.bubble.style.visibility = off ? 'hidden' : 'visible';
      this.bubble.style.transform = `translate(${((head.x + 1) / 2) * window.innerWidth}px, ${((1 - head.y) / 2) * window.innerHeight}px)`;
    }
  }

  // ------------------------------------------------------------ 外观

  /** 立牌：透明底的薄片，按图片比例，不拉伸。读不到图就改用几何体小青蛙 */
  private loadStandee(url: string): void {
    new THREE.TextureLoader().load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        const img = tex.image as { width: number; height: number };
        const h = FROG_SPEAKER.standee;
        const w = (h * img.width) / img.height;
        this.height = h;
        const card = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.25 }),
        );
        card.position.y = h / 2;
        this.addFigure(card);
      },
      undefined,
      () => {
        console.warn(`${TAG} 读不到小蛙立牌图 ${url}，先用几何体小青蛙。`);
        this.buildGeometryFrog();
      },
    );
  }

  /** 没有立牌图时：绿色几何体拼一只圆滚滚的小青蛙 */
  private buildGeometryFrog(): void {
    const green = new THREE.MeshStandardMaterial({ color: PALETTE.plant, roughness: 0.6 });
    const white = new THREE.MeshStandardMaterial({ color: PALETTE.white, roughness: 0.5 });
    const black = new THREE.MeshStandardMaterial({ color: PALETTE.catBlack, roughness: 0.4 });
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), green);
    body.scale.set(1, 0.85, 0.9);
    body.position.y = 0.064;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.06, 24, 16), green);
    head.scale.set(1.15, 0.85, 0.95);
    head.position.set(0, 0.14, 0.01);
    g.add(body, head);
    for (const x of [-0.035, 0.035]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), white);
      eye.position.set(x, 0.185, 0.03);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.01, 12, 8), black);
      pupil.position.set(x, 0.187, 0.05);
      g.add(eye, pupil);
    }
    this.height = 0.2;
    this.addFigure(g);
  }

  private addFigure(o: THREE.Object3D): void {
    this.figure.clear();
    o.traverse((c) => (c.userData.objectId = this.obj.def.id));
    this.figure.add(o);
  }
}

function readContent(): FrogContent {
  try {
    return (getContent().frog as FrogContent | null) ?? {};
  } catch {
    return {};
  }
}
