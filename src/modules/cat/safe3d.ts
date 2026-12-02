import gsap from 'gsap';
import * as THREE from 'three';
import { findPart } from '../../scene/models';
import { SAFE } from '../../scene/objects';
import type { PlacedObject } from '../../scene/shipRoom';
import { PALETTE } from '../../scene/views';

/**
 * 保险柜在 3D 场景里会动的部分：柜门（深海军蓝烤漆 + 银色转盘、把手，绕左边的合页转开）
 * 和柜子里卷起来的一张纸（证书）。柜身写在 objects.ts（SAFE 是尺寸）。
 * 保险柜换成正式模型、模型里有 door 部件时（docs/SCENE_SPEC.md 第 5 节）：用模型自己的柜门，
 * 绕它的原点（门轴）转开，代码不再画柜门。
 */

/** 柜门打开的角度（弧度，约 105°）和用多久（秒） */
const OPEN_ANGLE = 1.85;
const OPEN_TIME = 1.8;

export class SafeDoor {
  /** 合页在柜子左前角，柜门绕它转 */
  private readonly hinge = new THREE.Group();
  /** 转盘（连上面的小刻度一起转） */
  private readonly dial = new THREE.Group();

  constructor(obj: PlacedObject) {
    const navy = new THREE.MeshStandardMaterial({ color: PALETTE.navy, roughness: 0.35, metalness: 0.15 });
    const silver = new THREE.MeshStandardMaterial({ color: PALETTE.silver, roughness: 0.3, metalness: 0.85 });
    const paper = new THREE.MeshStandardMaterial({ color: PALETTE.white, roughness: 0.85 });

    // 物件的坐标原点在底板底面（objects.ts 里 y = SAFE.feet），柜子前面在 z = SAFE.d
    const w = SAFE.w;
    const h = SAFE.h;
    this.hinge.position.set(-w / 2, 0, SAFE.d);
    const modelDoor = obj.model ? findPart(obj.model, 'door') : null;
    if (modelDoor) {
      // 门轴 = 模型柜门的原点；把柜门原样挂到 hinge 下面，hinge 一转门就转开
      obj.group.updateMatrixWorld(true);
      this.hinge.position.copy(obj.group.worldToLocal(modelDoor.getWorldPosition(new THREE.Vector3())));
      obj.group.add(this.hinge);
      this.hinge.updateMatrixWorld(true);
      this.hinge.attach(modelDoor);
    }

    const door = new THREE.Mesh(new THREE.BoxGeometry(w, h, SAFE.door), navy);
    // （有模型柜门时，下面这些代码画的门、转盘、把手、合页都不加）
    door.position.set(w / 2, h / 2, SAFE.door / 2);

    // 门上：一圈银色细框、转盘、把手、两片合页
    const front = SAFE.door + 0.001;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, h - 0.06, 0.004), silver);
    frame.position.set(w / 2, h / 2, front);
    const inset = new THREE.Mesh(new THREE.BoxGeometry(w - 0.072, h - 0.072, 0.006), navy);
    inset.position.set(w / 2, h / 2, front + 0.001);
    this.dial.position.set(w * 0.42, h * 0.55, front);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.064, 0.025, 40), silver);
    disc.rotation.x = Math.PI / 2;
    disc.position.z = 0.0125;
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 20), navy);
    knob.rotation.x = Math.PI / 2;
    knob.position.z = 0.03;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.02, 0.004), navy);
    tick.position.set(0, 0.045, 0.026);
    this.dial.add(disc, knob, tick);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.14, 0.03), silver);
    handle.position.set(w * 0.8, h * 0.5, front + 0.018);
    if (!modelDoor) {
      this.hinge.add(door, frame, inset, this.dial, handle);
      for (const y of [h * 0.2, h * 0.8]) {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.06, 12), silver);
        pin.position.set(-0.004, y, SAFE.door / 2);
        this.hinge.add(pin);
      }
    }

    // 柜子里：一张卷起来的纸，系着一条深蓝丝带
    const roll = new THREE.Group();
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.28, 28), paper);
    tube.rotation.z = Math.PI / 2;
    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.02, 28), navy);
    ribbon.rotation.z = Math.PI / 2;
    roll.add(tube, ribbon);
    roll.position.set(0, SAFE.panel + 0.04, SAFE.d * 0.5);
    roll.rotation.y = 0.15;

    for (const o of [this.hinge, roll]) {
      o.traverse((c) => (c.userData.objectId = obj.def.id));
      obj.group.add(o);
    }
  }

  /** 开门：转盘先转一圈，门再缓缓打开。instant = 直接开着（打开过一次以后） */
  open(instant = false): Promise<void> {
    if (instant) {
      this.hinge.rotation.y = -OPEN_ANGLE;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      gsap
        .timeline({ onComplete: resolve })
        .to(this.dial.rotation, { z: -Math.PI * 2, duration: 0.7, ease: 'power2.inOut' })
        .to(this.hinge.rotation, { y: -OPEN_ANGLE, duration: OPEN_TIME, ease: 'power2.inOut' }, '+=0.1');
    });
  }

  /** 关回去（?reset=1 以后） */
  close(): void {
    gsap.killTweensOf(this.hinge.rotation);
    this.hinge.rotation.y = 0;
  }
}
