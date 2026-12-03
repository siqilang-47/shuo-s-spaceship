import * as THREE from 'three';
import type { PlacedObject } from '../scene/shipRoom';

/**
 * 调试用：每个可点击物件头顶浮一个中文名字小标签。
 * 按键盘 D 显示 / 隐藏，默认隐藏（上线时也是隐藏的）。
 */
const LIFT = 0.08; // 标签比物件顶部高多少米

export class ObjectLabels {
  private readonly root = document.querySelector<HTMLElement>('.object-labels')!;
  private items: Array<{ el: HTMLElement; anchor: THREE.Vector3 }> = [];
  private readonly v = new THREE.Vector3();

  get visible(): boolean {
    return !this.root.hidden;
  }

  /** 给每个可点击物件建一个标签 */
  build(objects: PlacedObject[]): void {
    this.items = objects
      .filter((o) => o.def.clickable && !o.def.secret)
      .map((o) => {
        const el = document.createElement('span');
        el.className = 'object-label';
        el.textContent = o.def.name;
        this.root.appendChild(el);
        const b = o.bounds;
        const anchor = new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y + LIFT, (b.min.z + b.max.z) / 2);
        return { el, anchor };
      });
  }

  toggle(): void {
    this.root.hidden = !this.root.hidden;
  }

  /** 每帧调用：把 3D 位置换算成屏幕位置 */
  update(camera: THREE.Camera): void {
    if (this.root.hidden) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (const { el, anchor } of this.items) {
      this.v.copy(anchor).project(camera);
      // z > 1 表示在相机身后，不显示
      const show = this.v.z < 1 && Math.abs(this.v.x) < 1.2 && Math.abs(this.v.y) < 1.2;
      el.style.display = show ? '' : 'none';
      if (show) {
        el.style.transform = `translate(${((this.v.x + 1) / 2) * w}px, ${((1 - this.v.y) / 2) * h}px) translate(-50%, -100%)`;
      }
    }
  }
}
