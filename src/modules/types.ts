import type * as THREE from 'three';
import type { PlacedObject } from '../scene/shipRoom';

/**
 * 所有交互模块共用的“接口”（约定）。
 *
 * 流程：点击物件 → 镜头推近 → 框架调用模块的 open() → 用户玩 →
 *       点「返回飞船」/ 按 Esc / 模块自己调用 ctx.close() → 框架调用模块的 close() → 镜头退回。
 *
 * 模块只管自己那块界面，不用操心镜头、返回按钮、防连点这些事，框架都处理好了。
 */
export interface ModuleContext {
  /** 被点的物件 id（同一个模块可能负责好几个物件，比如 desk 管台历、手稿、杂志） */
  objectId: string;
  /** 物件中文名 */
  objectName: string;
  /**
   * 模块的界面放这里面。它铺满整个屏幕、叠在 3D 画面上面，
   * 默认不挡鼠标（想让某个元素能点，给它加 CSS：pointer-events: auto）。
   * 关闭后框架会自动清空它，所以模块不用自己删 DOM。
   */
  container: HTMLElement;
  /** 模块想自己关掉时调用（比如“完成”按钮），效果和点「返回飞船」一样 */
  close(): void;
}

/** 飞船建好以后交给模块的东西（模块要往场景里加会动的部分时用） */
export interface ShipContext {
  /** 飞船里所有物件（objects.ts 的清单 + 场景里对应的那一组模型） */
  objects: PlacedObject[];
  /** 镜头（算屏幕位置、点到了哪里用） */
  camera: THREE.Camera;
}

export interface FocusModule {
  /**
   * 可选：飞船场景建好以后调用一次（进飞船那一刻）。模块在这里往场景里加自己的东西、读存档，
   * 比如照片墙生成相框。出错只影响这个模块，不会白屏。
   */
  attach?(ship: ShipContext): void;
  /** 镜头推近完成后调用。可以是异步的（比如要先加载素材） */
  open(ctx: ModuleContext): void | Promise<void>;
  /** 返回时调用：停掉声音、动画、计时器等。界面 DOM 框架会清掉 */
  close(): void | Promise<void>;
  /**
   * 可选：objects.ts 里标了 noFocus 的物件被点时调用（镜头不动、不打开界面），
   * 模块在原地做反应，比如小蛙说话、黑猫被摸。objectId 是被点的物件 id
   */
  tap?(objectId: string): void;
}
