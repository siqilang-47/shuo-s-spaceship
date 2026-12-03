import gsap from 'gsap';
import * as THREE from 'three';
import type { PlacedObject } from '../../scene/shipRoom';
import { PALETTE } from '../../scene/views';
import { playSfx } from './sfx';

/**
 * 黑猫（PRD 4.6）：几何体拼的一只圆润小黑猫，趴在白色猫碗后面。
 *   平时  低头吃猫粮，头一上一下；尾巴慢慢摇
 *   点它  （objects.ts 里标了 noFocus，镜头不动）抬起头、眼睛眯成两条弯弯的线约 1.5 秒，
 *         头上冒出 3–5 个白色小爱心往上飘，打一声轻轻的呼噜，然后低头继续吃
 * 颜色：身体用 STYLE.md 的猫黑，眼睛用天蓝（和开场图里的小黑猫一样）。
 *
 * 换成正式模型以后（模型里自己带猫）：不再拼几何体，改成转动模型里的 head（绕脖子点头）和
 * tail（绕尾巴根左右摆）两个部件（docs/SCENE_SPEC.md 第 5 节）；被摸时抬头约 30 度、2 秒后低回去，不眯眼。
 */

/** 正式模型里会动的部件（找不到的就是 null） */
export interface KittyParts {
  head: THREE.Object3D | null;
  tail: THREE.Object3D | null;
}

/** 吃饭时头低多少（弧度）、上下点头的幅度和快慢 */
const EAT = { pitch: 0.5, bob: 0.14, speed: 3.6 };
/** 被摸时抬头的角度、眯眼多久（秒） */
const PET = { pitch: -0.18, time: 1.5 };
/**
 * 正式模型（PRD 4.6）：模型里的 head 本来就是低头吃粮的姿势，所以在它的基础上只小幅上下点；
 * 被摸时抬头约 30 度（-0.52 弧度），停 2 秒再低回去
 */
const MODEL_EAT = { pitch: 0, bob: 0.07, speed: 3.6 };
const MODEL_PET = { pitch: -0.52, time: 2 };
/** 尾巴摇的幅度和快慢 */
const TAIL = { angle: 0.35, speed: 1.3 };
/** 整只猫放大几倍（风格化：比真猫大一点，在房间里看得清表情） */
const SIZE = 1.5;

const TURN_EULER = new THREE.Euler();
const TURN_Q = new THREE.Quaternion();

export class Kitty {
  /** 点击判断的范围：几何体小猫 / 整个模型 */
  private root: THREE.Object3D = new THREE.Group();
  private head: THREE.Object3D = new THREE.Group();
  private readonly eyes: THREE.Object3D[] = [];
  private readonly squints: THREE.Object3D[] = [];
  private tail: THREE.Object3D[] = [];
  /** 正式模型：尾巴绕竖直轴摆（几何体小猫的尾巴绕自己的 z 轴摆） */
  private tailAxis: 'y' | 'z' = 'z';
  /** 每个会动的部件原来的姿势，动作都是在它的基础上再转 */
  private readonly base = new Map<THREE.Object3D, THREE.Quaternion>();
  private eat = EAT;
  private petPose = PET;
  private readonly look = { pitch: EAT.pitch, eating: 1 };
  private petting: gsap.core.Timeline | null = null;
  private time = 0;
  private last = performance.now();
  private readonly raycaster = new THREE.Raycaster();

  constructor(
    obj: PlacedObject,
    private readonly camera: THREE.Camera,
    parts?: KittyParts,
  ) {
    if (parts) this.useModel(obj, parts);
    else this.build(obj);
    for (const o of [this.head, ...this.tail]) this.base.set(o, o.quaternion.clone());

    const loop = (now: number) => {
      this.tick(Math.min(0.1, (now - this.last) / 1000));
      this.last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** 正式模型：只拿 head、tail 两个部件来动 */
  private useModel(obj: PlacedObject, parts: KittyParts): void {
    this.root = obj.group;
    if (parts.head) this.head = parts.head;
    else {
      // 模型没有 head：爱心从碗上方冒出来
      this.head.position.set(0, 0.2, obj.def.size.d);
      obj.group.add(this.head);
    }
    this.tail = parts.tail ? [parts.tail] : [];
    this.tailAxis = 'y';
    this.eat = MODEL_EAT;
    this.petPose = MODEL_PET;
    this.look.pitch = MODEL_EAT.pitch;
  }

  /** 没有模型：几何体拼一只 */
  private build(obj: PlacedObject): void {
    const black = new THREE.MeshStandardMaterial({ color: PALETTE.catBlack, roughness: 0.55 });
    const sky = new THREE.MeshStandardMaterial({ color: PALETTE.screen, roughness: 0.3, emissive: PALETTE.screen, emissiveIntensity: 0.25 });
    const pupil = new THREE.MeshStandardMaterial({ color: PALETTE.catBlack, roughness: 0.3 });
    const light = new THREE.MeshStandardMaterial({ color: PALETTE.white, roughness: 0.5 });
    const ball = (r: number, m: THREE.Material) => new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18), m);

    // 整只猫绕着碗的中心转一点点，从房间里看是四分之三侧面；猫本身往墙那边挪，头刚好伸到碗上
    const bowlRadius = obj.def.size.w / 2;
    this.root.position.set(0, 0, bowlRadius);
    this.root.rotation.y = 0.35;
    this.root.scale.setScalar(SIZE);
    const cat = new THREE.Group();
    cat.position.z = -0.17;
    this.root.add(cat);

    // 身体（趴着，椭圆）+ 两只前爪
    const body = ball(1, black);
    body.scale.set(0.105, 0.075, 0.16);
    body.position.set(0, 0.072, -0.1);
    cat.add(body);
    for (const x of [-0.045, 0.045]) {
      const paw = ball(1, black);
      paw.scale.set(0.028, 0.02, 0.05);
      paw.position.set(x, 0.02, 0.03);
      cat.add(paw);
    }

    // 头：绕脖子点头
    this.head.position.set(0, 0.1, 0.0);
    cat.add(this.head);
    const skull = ball(1, black);
    skull.scale.set(0.075, 0.066, 0.068);
    skull.position.set(0, 0.025, 0.055);
    this.head.add(skull);
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.06, 16), black);
      ear.position.set(sx * 0.042, 0.088, 0.05);
      ear.rotation.z = -sx * 0.32;
      this.head.add(ear);

      // 睁着的眼睛：天蓝眼珠 + 竖着的瞳孔
      const eye = new THREE.Group();
      const iris = ball(0.0135, sky);
      iris.scale.z = 0.6;
      const slit = ball(0.006, pupil);
      slit.scale.set(0.5, 1.6, 0.6);
      slit.position.z = 0.006;
      eye.add(iris, slit);
      eye.position.set(sx * 0.029, 0.034, 0.115);
      this.head.add(eye);
      this.eyes.push(eye);

      // 眯起来的眼睛：一条弯弯的线（像 ^ ^）
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0025, 6, 16, Math.PI), light);
      arc.position.set(sx * 0.029, 0.03, 0.118);
      arc.visible = false;
      this.head.add(arc);
      this.squints.push(arc);
    }
    const nose = ball(0.005, light);
    nose.position.set(0, 0.016, 0.122);
    nose.scale.set(1.2, 0.8, 0.6);
    this.head.add(nose);

    // 尾巴：四节，一节接一节，从屁股往旁边绕过来
    let parent: THREE.Object3D = cat;
    const seg = 0.06;
    for (let i = 0; i < 4; i++) {
      const joint = new THREE.Group();
      if (i === 0) {
        joint.position.set(0.04, 0.04, -0.24);
        joint.rotation.set(-1.35, 0.9, 0);
      } else {
        joint.position.set(0, seg, 0);
      }
      const piece = new THREE.Mesh(new THREE.CapsuleGeometry(0.013 - i * 0.0015, seg, 4, 10), black);
      piece.position.y = seg / 2;
      joint.add(piece);
      parent.add(joint);
      this.tail.push(joint);
      parent = joint;
    }

    this.root.traverse((c) => (c.userData.objectId = obj.def.id));
    obj.group.add(this.root);
  }

  /** 屏幕上这一点是不是点在猫身上 */
  hit(clientX: number, clientY: number): boolean {
    const ndc = new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.intersectObject(this.root, true).length > 0;
  }

  /** 摸一下 */
  pet(): void {
    this.petting?.kill();
    this.setSquint(true);
    this.hearts();
    playSfx('purr');
    const tl = gsap.timeline({ onComplete: () => (this.petting = null) });
    tl.to(this.look, { pitch: this.petPose.pitch, eating: 0, duration: 0.3, ease: 'back.out(1.8)' })
      .call(() => this.setSquint(false), [], `+=${this.petPose.time}`)
      .to(this.look, { pitch: this.eat.pitch, eating: 1, duration: 0.5, ease: 'power2.inOut' });
    this.petting = tl;
  }

  private setSquint(on: boolean): void {
    for (const e of this.eyes) e.visible = !on;
    for (const s of this.squints) s.visible = on;
  }

  /** 头上冒 3–5 个白色小爱心，往上飘着消失（网页上的小图标，跟着猫头的位置） */
  private hearts(): void {
    const top = new THREE.Vector3(0, 0.13, 0.06);
    this.head.localToWorld(top);
    top.project(this.camera);
    if (top.z > 1) return;
    const x = ((top.x + 1) / 2) * window.innerWidth;
    const y = ((1 - top.y) / 2) * window.innerHeight;
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const h = document.createElement('div');
      h.className = 'cat-heart';
      h.setAttribute('aria-hidden', 'true');
      h.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"/></svg>';
      h.style.left = `${x + (Math.random() - 0.5) * 60}px`;
      h.style.top = `${y}px`;
      h.style.setProperty('--drift', `${(Math.random() - 0.5) * 50}px`);
      h.style.setProperty('--size', `${14 + Math.random() * 10}px`);
      h.style.animationDelay = `${i * 0.14}s`;
      document.body.appendChild(h);
      window.setTimeout(() => h.remove(), 2200 + i * 140);
    }
  }

  private tick(dt: number): void {
    this.time += dt;
    // 吃饭：在低头的基础上一点一点；被摸时 eating 变成 0，头就停在抬起来的位置
    this.turn(this.head, this.look.pitch + Math.sin(this.time * this.eat.speed) * this.eat.bob * this.look.eating, 'x');
    // 尾巴：每一节晚一点点，像波浪一样慢慢摇（模型只有一节，摇得大一点）
    const single = this.tail.length === 1;
    this.tail.forEach((j, i) => {
      const wave = Math.sin(this.time * TAIL.speed - i * 0.7) * TAIL.angle * (single ? 1 : 0.4 + i * 0.25);
      this.turn(j, i === 0 && !single ? wave * 0.6 : wave, this.tailAxis);
    });
  }

  /** 在部件原来姿势的基础上，绕它自己的某个轴再转 angle 弧度 */
  private turn(o: THREE.Object3D, angle: number, axis: 'x' | 'y' | 'z'): void {
    const base = this.base.get(o);
    if (!base) return;
    TURN_EULER.set(axis === 'x' ? angle : 0, axis === 'y' ? angle : 0, axis === 'z' ? angle : 0);
    o.quaternion.copy(base).multiply(TURN_Q.setFromEuler(TURN_EULER));
  }
}
