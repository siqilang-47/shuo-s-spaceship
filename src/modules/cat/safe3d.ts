import gsap from 'gsap';
import * as THREE from 'three';
import { findPart } from '../../scene/models';
import { SAFE } from '../../scene/objects';
import type { PlacedObject } from '../../scene/shipRoom';
import { PALETTE } from '../../scene/views';

/**
 * 保险柜在 3D 场景里会动的部分。部件名和正式模型（今晚到）一样：
 *   door         柜门，原点（轴心）在铰链那一边，开门时绕它转约 100°
 *   handle       门上的把手，开门前原地转一圈
 *   keypad       门上的小密码盘（3D 的），输对闪绿、输错闪红
 *   certificate  柜子里的证书平面（点它全屏放大）
 * 模型里有这些部件就直接用；没有就按 objects.ts 的 SAFE 尺寸用代码拼一套同名的占位。
 * 开门时柜子里亮起一点暖光（一盏小点光源）。
 */

/** 柜门打开的角度（度）、用多久（秒）；DIR = 往哪边转（-1：铰链在左边、门往右前方转开） */
const OPEN_DEG = 100;
const OPEN_TIME = 2.2;
const DIR = -1;
/** 柜内暖光的亮度 */
const INNER_LIGHT = 0.12;

const UP = new THREE.Vector3(0, 1, 0);

export class SafeDoor {
  readonly door: THREE.Object3D;
  readonly handle: THREE.Object3D | null;
  readonly keypad: THREE.Object3D | null;
  readonly certificate: THREE.Object3D | null;
  private readonly doorBase: THREE.Quaternion;
  private readonly handleBase: THREE.Quaternion | null;
  /** 门、把手各自绕哪根轴转（在它们父物体的坐标里） */
  private readonly doorAxis: THREE.Vector3;
  private readonly handleAxis: THREE.Vector3;
  private readonly light: THREE.PointLight;
  private readonly keypadMats: THREE.MeshStandardMaterial[] = [];
  private readonly certMats: THREE.MeshStandardMaterial[] = [];
  private readonly anim = { door: 0, handle: 0, light: 0 };
  private readonly raycaster = new THREE.Raycaster();
  private opened = false;

  constructor(
    private readonly obj: PlacedObject,
    private readonly camera: THREE.Camera,
    certificateUrl: string | null,
  ) {
    const model = obj.model ?? null;
    const part = (name: string) => (model ? findPart(model, name) : null);
    const modelDoor = part('door');
    if (modelDoor) {
      this.door = modelDoor;
      this.handle = part('handle');
      this.keypad = part('keypad');
      this.certificate = part('certificate');
    } else {
      const built = this.buildPlaceholder();
      this.door = built.door;
      this.handle = built.handle;
      this.keypad = built.keypad;
      this.certificate = built.certificate;
    }
    this.doorBase = this.door.quaternion.clone();
    this.handleBase = this.handle?.quaternion.clone() ?? null;
    obj.group.updateMatrixWorld(true);
    // 门绕竖直方向转；把手绕“柜子正面朝外”的方向转
    this.doorAxis = toLocalDir(this.door.parent, UP);
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(obj.group.getWorldQuaternion(new THREE.Quaternion()));
    this.handleAxis = toLocalDir(this.handle?.parent ?? null, front);

    // 3D 小密码盘：灯光颜色用自发光来闪
    this.keypad?.traverse((c) => {
      if (c instanceof THREE.Mesh && c.material instanceof THREE.MeshStandardMaterial) {
        c.material = c.material.clone();
        this.keypadMats.push(c.material as THREE.MeshStandardMaterial);
      }
    });

    // 证书：贴上 safe.json 里的证书图（模型里的证书面也贴；glb 的 UV 是 v 朝下）
    this.certificate?.traverse((c) => {
      if (!(c instanceof THREE.Mesh)) return;
      const m = new THREE.MeshStandardMaterial({ color: PALETTE.white, roughness: 0.8, emissive: PALETTE.warmLight, emissiveIntensity: 0 });
      c.material = m;
      this.certMats.push(m);
    });
    if (certificateUrl && this.certMats.length) {
      new THREE.TextureLoader().load(
        certificateUrl,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = 4;
          if (modelDoor) tex.flipY = false;
          for (const m of this.certMats) {
            m.map = tex;
            m.needsUpdate = true;
          }
        },
        undefined,
        () => console.warn('[黑猫角] 柜子里的证书贴图读不到，先用白纸。'),
      );
    }

    // 柜子里的暖光：放在柜体正中稍微靠上
    // （照得很近：只照亮柜子里面和证书，不照到后面的墙）
    const box = new THREE.Box3().setFromObject(obj.group);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    this.light = new THREE.PointLight(PALETTE.warmLight, 0, Math.max(size.x, size.y) * 0.9, 2);
    this.light.position.copy(obj.group.worldToLocal(center.add(new THREE.Vector3(0, size.y * 0.25, 0))));
    obj.group.add(this.light);
    for (const o of [this.door, this.certificate]) o?.traverse((c) => (c.userData.objectId = obj.def.id));
  }

  get isOpen(): boolean {
    return this.opened;
  }

  /** 开门：把手转一圈 → 门绕铰链慢慢打开约 100° → 柜子里亮起暖光。instant = 直接开着 */
  open(instant = false, onDoorStart?: () => void): Promise<void> {
    this.opened = true;
    gsap.killTweensOf(this.anim);
    if (instant) {
      Object.assign(this.anim, { door: 1, handle: 0, light: 1 });
      this.apply();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      gsap
        .timeline({ onUpdate: () => this.apply(), onComplete: resolve })
        .to(this.anim, { handle: 1, duration: 0.9, ease: 'power2.inOut' })
        .add(() => onDoorStart?.())
        .to(this.anim, { door: 1, duration: OPEN_TIME, ease: 'power2.inOut' }, '+=0.05')
        .to(this.anim, { light: 1, duration: 1.4, ease: 'power1.out' }, '<0.3');
    });
  }

  /** 关回去（重置保险柜） */
  close(): void {
    this.opened = false;
    gsap.killTweensOf(this.anim);
    Object.assign(this.anim, { door: 0, handle: 0, light: 0 });
    this.apply();
    this.flashKeypad(null);
    this.highlightCertificate(false);
  }

  /** 门上 3D 小密码盘的灯：'ok' 绿、'wrong' 红（闪一下）、null 灭 */
  flashKeypad(kind: 'ok' | 'wrong' | null): void {
    for (const m of this.keypadMats) {
      gsap.killTweensOf(m);
      if (!kind) {
        m.emissiveIntensity = 0;
        continue;
      }
      m.emissive.set(kind === 'ok' ? '#46D27A' : '#E0525B');
      m.emissiveIntensity = 0.9;
      if (kind === 'wrong') gsap.to(m, { emissiveIntensity: 0, duration: 0.6, delay: 0.25 });
    }
  }

  /** 屏幕上这一点有没有点在柜子里的证书上（门开着才算） */
  hitCertificate(x: number, y: number): boolean {
    if (!this.opened || this.anim.door < 0.8 || !this.certificate) return false;
    this.raycaster.setFromCamera(new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1), this.camera);
    const hit = this.raycaster.intersectObject(this.obj.group, true)[0];
    if (!hit) return false;
    let o: THREE.Object3D | null = hit.object;
    while (o && o !== this.obj.group) {
      if (o === this.certificate) return true;
      o = o.parent;
    }
    return false;
  }

  /** 鼠标移到证书上：证书微微发亮 */
  highlightCertificate(on: boolean): void {
    for (const m of this.certMats) m.emissiveIntensity = on ? 0.18 : 0;
  }

  private apply(): void {
    const q = new THREE.Quaternion();
    q.setFromAxisAngle(this.doorAxis, DIR * THREE.MathUtils.degToRad(OPEN_DEG) * this.anim.door);
    this.door.quaternion.copy(q).multiply(this.doorBase);
    if (this.handle && this.handleBase) {
      q.setFromAxisAngle(this.handleAxis, -Math.PI * 2 * this.anim.handle);
      this.handle.quaternion.copy(q).multiply(this.handleBase);
    }
    this.light.intensity = INNER_LIGHT * this.anim.light;
  }

  /** 没有正式模型：按 SAFE 尺寸拼柜门（深海军蓝 + 银色把手和小密码盘）和柜子里的证书 */
  private buildPlaceholder() {
    const navy = new THREE.MeshStandardMaterial({ color: PALETTE.navy, roughness: 0.35, metalness: 0.15 });
    const silver = new THREE.MeshStandardMaterial({ color: PALETTE.silver, roughness: 0.3, metalness: 0.85 });
    const dark = new THREE.MeshStandardMaterial({ color: '#0B1430', roughness: 0.5, emissive: '#000000' });
    const { w, h, d } = SAFE;
    const front = SAFE.door;

    // 门：原点在左边的铰链（物件坐标原点在底板底面中间，柜子前面在 z = SAFE.d）
    const door = new THREE.Group();
    door.name = 'door';
    door.position.set(-w / 2, 0, d);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h, front), navy);
    slab.position.set(w / 2, h / 2, front / 2);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, h - 0.06, 0.004), silver);
    frame.position.set(w / 2, h / 2, front + 0.001);
    const inset = new THREE.Mesh(new THREE.BoxGeometry(w - 0.072, h - 0.072, 0.006), navy);
    inset.position.set(w / 2, h / 2, front + 0.002);
    door.add(slab, frame, inset);

    // 把手：一个银色圆盘 + 三根辐条（像轮船舵），绕自己的中心转
    const handle = new THREE.Group();
    handle.name = 'handle';
    handle.position.set(w * 0.4, h * 0.5, front + 0.006);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.03, 32), silver);
    hub.rotation.x = Math.PI / 2;
    hub.position.z = 0.015;
    handle.add(hub);
    for (let k = 0; k < 3; k++) {
      const spoke = new THREE.Group();
      spoke.rotation.z = (k * Math.PI * 2) / 3;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.1, 10), silver);
      bar.position.set(0, 0.05, 0.022);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.011, 14, 10), silver);
      knob.position.set(0, 0.1, 0.022);
      spoke.add(bar, knob);
      handle.add(spoke);
    }

    // 小密码盘：门右上方一块深色小屏 + 银色边框 + 3×4 小按键
    const keypad = new THREE.Group();
    keypad.name = 'keypad';
    keypad.position.set(w * 0.8, h * 0.6, front + 0.003);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.11, 0.006), silver);
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.02, 0.004), dark);
    screen.position.set(0, 0.035, 0.004);
    keypad.add(plate, screen);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        const key = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.011, 0.004), navy);
        key.position.set((c - 1) * 0.019, 0.008 - r * 0.016, 0.004);
        keypad.add(key);
      }
    }
    door.add(handle, keypad);
    for (const y of [h * 0.2, h * 0.8]) {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.06, 12), silver);
      pin.position.set(-0.004, y, front / 2);
      door.add(pin);
    }

    // 柜子里：一张斜靠在后面的证书（A4 竖版比例）
    const certificate = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.25 * 1.449), new THREE.MeshStandardMaterial());
    certificate.name = 'certificate';
    certificate.position.set(0, SAFE.panel + 0.005 + (0.25 * 1.449 * Math.cos(0.12)) / 2, SAFE.panel + 0.06);
    certificate.rotation.x = -0.12;
    this.obj.group.add(door, certificate);
    return { door, handle, keypad, certificate };
  }
}

/** 把一个世界方向换算成 parent 自己坐标里的方向 */
function toLocalDir(parent: THREE.Object3D | null, dir: THREE.Vector3): THREE.Vector3 {
  if (!parent) return dir.clone();
  const q = parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  return dir.clone().applyQuaternion(q).normalize();
}
