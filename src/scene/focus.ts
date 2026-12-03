import gsap from 'gsap';
import * as THREE from 'three';
import { OBJECT_MODULES } from '../modules/registry';
import type { FocusModule } from '../modules/types';
import type { FocusUi } from '../ui/focusUi';
import { distanceToWall } from './cabin';
import { ROOM, FOCUS } from './views';
import type { PlacedObject } from './shipRoom';
import type { ViewController } from './viewController';

/**
 * 聚焦态（所有模块共用的流程）：
 *
 *   idle（平时） ──点物件──▶ entering（镜头推近中）──推完──▶ open（模块打开）
 *        ▲                        │                               │
 *        │                     返回/Esc                         返回/Esc/模块自己关
 *        │                        ▼                               ▼
 *        └──────退回完成────── leaving（镜头退回中）◀──────────────┘
 *
 * 防出错的几条规矩：
 * - 只有 idle 时才能点物件，所以不会同时打开两个模块。
 * - 推近途中也可以返回：直接从当前位置退回，不会卡在半路。
 * - 退回的目标永远是“当前视角站好不动的标准位置”，不是记下来的位置，
 *   所以来回点多少次，镜头都不会越来越偏。
 * - 每次聚焦有一个编号；旧的回调（比如慢吞吞的 open）发现编号过期就什么都不做。
 */
export type FocusPhase = 'idle' | 'entering' | 'open' | 'leaving';

interface Pose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  fov: number;
}

interface Session {
  id: number;
  obj: PlacedObject;
  module: FocusModule;
  container: HTMLElement;
  /** open() 的执行过程；关闭时要等它结束再调用 close() */
  opening: Promise<void> | null;
}

export class FocusController {
  phase: FocusPhase = 'idle';
  private tween: gsap.core.Tween | null = null;
  private counter = 0;
  private session: Session | null = null;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly views: ViewController,
    private readonly ui: FocusUi,
  ) {}

  /** 现在推近着的物件 id（没有就是 null） */
  get currentObjectId(): string | null {
    return this.session?.obj.def.id ?? null;
  }

  /** 点了某个物件：推近并打开它的模块。返回 false 表示这次点击不算数 */
  enter(obj: PlacedObject): boolean {
    if (this.phase !== 'idle' || this.views.isTurning) return false;
    const module = OBJECT_MODULES[obj.def.id];
    if (!module) return false;

    const session: Session = { id: ++this.counter, obj, module, container: this.ui.createModuleRoot(), opening: null };
    this.session = session;
    this.phase = 'entering';
    this.views.pause();
    this.ui.enterFocus(obj.def.focus === 'window' ? 'clear' : 'dim');

    this.tweenTo(focusPose(obj, this.camera.aspect), () => {
      if (this.session !== session) return; // 推近途中已经返回了
      this.phase = 'open';
      session.opening = this.openModule(session);
    });
    return true;
  }

  /** 返回飞船（按钮、Esc、模块自己关都走这里）。平时或已经在退回时调用，什么都不做 */
  back(): void {
    if (this.phase !== 'entering' && this.phase !== 'open') return;
    const session = this.session;
    this.session = null;
    this.phase = 'leaving';
    this.ui.exitFocus();
    if (session) this.closeModule(session);

    this.tweenTo(this.views.restPose(), () => {
      if (this.phase !== 'leaving' || this.session) return;
      this.phase = 'idle';
      this.views.resume();
      this.ui.showShipControls();
    });
  }

  private async openModule(s: Session): Promise<void> {
    try {
      await s.module.open({
        objectId: s.obj.def.id,
        objectName: s.obj.def.name,
        container: s.container,
        close: () => {
          if (this.session === s) this.back();
        },
      });
    } catch (err) {
      console.error(`[模块] 打开「${s.obj.def.name}」时出错了：`, err);
    }
  }

  private closeModule(s: Session): void {
    // 界面立刻淡出；模块的 close() 等 open() 跑完再调用，避免“还没开完就被关”
    this.ui.removeModuleRoot(s.container);
    if (!s.opening) return; // 推近途中就返回了，模块根本没打开
    void s.opening.then(async () => {
      try {
        await s.module.close();
      } catch (err) {
        console.error(`[模块] 关闭「${s.obj.def.name}」时出错了：`, err);
      }
    });
  }

  /** 镜头从当前位置平滑移动到目标位置（位置、朝向、视野一起变） */
  private tweenTo(target: Pose, done: () => void): void {
    this.tween?.kill();
    const from: Pose = {
      position: this.camera.position.clone(),
      quaternion: this.camera.quaternion.clone(),
      fov: this.camera.fov,
    };
    const p = { t: 0 };
    this.tween = gsap.to(p, {
      t: 1,
      duration: FOCUS.duration,
      ease: FOCUS.ease,
      onUpdate: () => {
        this.camera.position.lerpVectors(from.position, target.position, p.t);
        this.camera.quaternion.slerpQuaternions(from.quaternion, target.quaternion, p.t);
        this.camera.fov = THREE.MathUtils.lerp(from.fov, target.fov, p.t);
        this.camera.updateProjectionMatrix();
      },
      onComplete: () => {
        this.tween = null;
        done();
      },
    });
  }
}

/** 算出推近某个物件时，镜头应该站在哪、看向哪 */
function focusPose(obj: PlacedObject, aspect: number): Pose {
  // 墙是弯的：镜头正对物件贴着的那一小段墙推近（不是正对整个视角）
  const toWall = obj.anchor.normal.clone().negate();
  const right = new THREE.Vector3(-toWall.z, 0, toWall.x);
  const center = obj.bounds.getCenter(new THREE.Vector3());
  const size = obj.bounds.getSize(new THREE.Vector3());

  if (obj.def.focus === 'window') {
    // 穿过窗户停在窗外，正对着外面：满屏星空
    const position = obj.anchor.point.clone().addScaledVector(toWall, FOCUS.throughWindow);
    return { position, quaternion: lookAt(position, position.clone().add(toWall)), fov: FOCUS.windowFov };
  }

  // 物件沿墙方向的宽、高、厚
  const width = Math.abs(size.x * right.x) + Math.abs(size.z * right.z);
  const depth = Math.abs(size.x * toWall.x) + Math.abs(size.z * toWall.z);
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(FOCUS.fov / 2));

  if (obj.def.focus === 'top') {
    // 移到物件正上方往下看：屏幕上方朝墙，桌上的纸从房间里看是正的
    const high = Math.max(depth / 2, width / 2 / aspect) / FOCUS.fill / tanHalf + size.y / 2;
    const position = center.clone().add(new THREE.Vector3(0, Math.min(high, ROOM.wallHeight - 0.2 - center.y), 0));
    const up = toWall.clone(); // 屏幕上方
    const back = new THREE.Vector3(0, 1, 0); // 相机背后（往上）
    const sideways = new THREE.Vector3().crossVectors(up, back); // 屏幕右方
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(sideways, up, back));
    return { position, quaternion, fov: FOCUS.fov };
  }
  // 让物件占屏幕大约 FOCUS.fill 那么大：高度和宽度都要装得下
  const need = Math.max(size.y / 2, width / 2 / aspect) / FOCUS.fill / tanHalf + depth / 2;
  // 别退到对面墙外面去：最多退到离身后的墙 0.3 米
  const maxDist = distanceToWall(new THREE.Vector3(center.x, 0, center.z), toWall.clone().negate()) - 0.3;
  const dist = THREE.MathUtils.clamp(need, FOCUS.minDistance, maxDist);

  const position = center.clone().addScaledVector(toWall, -dist);
  position.y = THREE.MathUtils.clamp(center.y + dist * FOCUS.lookDown, 0.4, ROOM.wallHeight - 0.2);
  return { position, quaternion: lookAt(position, center), fov: FOCUS.fov };
}

function lookAt(eye: THREE.Vector3, target: THREE.Vector3): THREE.Quaternion {
  const m = new THREE.Matrix4().lookAt(eye, target, new THREE.Vector3(0, 1, 0));
  return new THREE.Quaternion().setFromRotationMatrix(m);
}
