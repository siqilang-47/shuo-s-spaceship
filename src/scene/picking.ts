import * as THREE from 'three';
import type { WallId } from './objects';
import type { PlacedObject } from './shipRoom';

/**
 * 点击拾取：鼠标/手指指向哪个物件。
 * - 只有“能点”的物件、而且在当前朝向那面墙上的，才会被选中。
 * - 只陈列的物件不参与，但会挡住它后面的东西（和眼睛看到的一致）。
 * - 悬停时物件轻微发光。
 */
const GLOW = new THREE.Color('#fff1d6');
const GLOW_INTENSITY = 0.28;
const GLASS_HOVER_OPACITY = 0.16;

export class Picker {
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private hovered: PlacedObject | null = null;
  /** 一直发光的物件（剧情提示「去点这个」），见 interaction.ts 的 setBeacon */
  private beacons = new Set<string>();

  constructor(
    private readonly camera: THREE.Camera,
    private readonly objects: PlacedObject[],
  ) {}

  /** 屏幕坐标（像素）处，当前墙上能点的物件；没有就返回 null */
  pick(clientX: number, clientY: number, wall: WallId): PlacedObject | null {
    this.ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    // 先看所有实心物件（包括只陈列的，它们会挡住后面）；玻璃窗不挡东西，单独判断
    const solid = this.objects.filter((o) => o.def.shape !== 'glass');
    const hit = this.raycaster.intersectObjects(
      solid.map((o) => o.group),
      true,
    )[0];
    let found = hit ? this.objects.find((o) => o.def.id === hit.object.userData.objectId) ?? null : null;
    if (!found) {
      // 没点到实心物件，再看是不是点到了窗户玻璃
      const glass = this.objects.filter((o) => o.def.shape === 'glass');
      const g = this.raycaster.intersectObjects(
        glass.map((o) => o.group),
        true,
      )[0];
      found = g ? this.objects.find((o) => o.def.id === g.object.userData.objectId) ?? null : null;
    }
    if (!found || !found.def.clickable || found.def.wall !== wall) return null;
    return found;
  }

  /** 设置悬停的物件（null = 取消），负责发光效果 */
  setHover(obj: PlacedObject | null): void {
    if (obj === this.hovered) return;
    if (this.hovered && !this.beacons.has(this.hovered.def.id)) glow(this.hovered, false);
    this.hovered = obj;
    if (obj) glow(obj, true);
  }

  /** 设置一直发光的物件（其余的恢复原样，正被悬停的除外） */
  setBeacons(ids: ReadonlySet<string>): void {
    for (const o of this.objects) {
      const was = this.beacons.has(o.def.id);
      const now = ids.has(o.def.id);
      if (was === now) continue;
      if (now) glow(o, true);
      else if (o !== this.hovered) glow(o, false);
    }
    this.beacons = new Set(ids);
  }

  get hoveredObject(): PlacedObject | null {
    return this.hovered;
  }
}

function glow(obj: PlacedObject, on: boolean): void {
  obj.group.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || child.userData.noGlow) return;
    const mat = child.material as THREE.Material;
    if (mat instanceof THREE.MeshStandardMaterial) {
      // 记住原来的自发光（电脑屏幕、灯泡本来就亮），取消悬停时还原
      mat.userData.baseEmissive ??= { color: mat.emissive.clone(), intensity: mat.emissiveIntensity };
      const base = mat.userData.baseEmissive as { color: THREE.Color; intensity: number };
      if (on && base.intensity * Math.max(base.color.r, base.color.g, base.color.b) < GLOW_INTENSITY) {
        mat.emissive.copy(GLOW);
        mat.emissiveIntensity = GLOW_INTENSITY;
      } else if (!on) {
        mat.emissive.copy(base.color);
        mat.emissiveIntensity = base.intensity;
      }
    } else if (mat instanceof THREE.MeshBasicMaterial && mat.transparent) {
      // 玻璃：稍微亮一点
      mat.userData.baseOpacity ??= mat.opacity;
      mat.opacity = on ? GLASS_HOVER_OPACITY : mat.userData.baseOpacity;
    }
  });
}
