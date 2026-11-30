import * as THREE from 'three';

/**
 * 舞台：整个网站只有一个渲染器和一个相机，
 * 不同阶段（开场星空 / 飞船）只是换一个 scene 来画。
 */
export type FrameCallback = (dt: number, elapsed: number) => void;

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  scene: THREE.Scene;

  private readonly timer = new THREE.Timer();
  private readonly callbacks = new Set<FrameCallback>();

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 2000);
    this.camera.rotation.order = 'YXZ'; // 先左右转、再上下转，视差更自然
    this.scene = new THREE.Scene();

    window.addEventListener('resize', () => this.resize());
    this.timer.connect(document);
    this.renderer.setAnimationLoop((time) => this.tick(time));
  }

  /** 每一帧都会调用的函数（动画、视差等） */
  onFrame(cb: FrameCallback): () => void {
    this.callbacks.add(cb);
    return () => this.callbacks.delete(cb);
  }

  private resize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  private tick(time: number): void {
    this.timer.update(time);
    const dt = Math.min(this.timer.getDelta(), 0.1);
    const elapsed = this.timer.getElapsed();
    for (const cb of this.callbacks) cb(dt, elapsed);
    this.renderer.render(this.scene, this.camera);
  }
}
