/**
 * 全局的「能点哪些物件」开关 + 剧情要用的几个飞船操作（PRD 4.8 对其他模块的要求）。
 *
 *   onlyAllow(['computer'])   禁用所有物件，只开放电脑（悬停不发光、点了没反应）；onlyAllow(null) 恢复
 *   setBeacon('computer', true)  让某个物件一直发光（提示玩家去点它），false 关掉
 *   setHidden('redphone', true)  平时点不到的物件（红色电话平时是装饰）
 *   ship.turnTo('right')     镜头转到某个视角；ship.exitFocus() 从推近状态退回飞船
 *
 * main.ts 在拾取物件时问 isObjectAllowed()，并在登船后把 ship 的几个操作接上。
 */
import type { WallId } from './objects';

type Listener = () => void;

let only: Set<string> | null = null;
const hidden = new Set<string>();
const beacons = new Set<string>();
const listeners = new Set<Listener>();

function emit(): void {
  listeners.forEach((fn) => fn());
}

/** 只开放这几个物件（null = 全部恢复正常） */
export function onlyAllow(ids: string[] | null): void {
  only = ids ? new Set(ids) : null;
  emit();
}

/** 平时不让点的物件（比如剧情外的红色电话）；onlyAllow 里写了它时仍然能点 */
export function setHidden(id: string, on: boolean): void {
  if (on) hidden.add(id);
  else hidden.delete(id);
  emit();
}

export function isObjectAllowed(id: string): boolean {
  if (only) return only.has(id);
  return !hidden.has(id);
}

/** 现在是不是只开放了某几个物件（剧情进行中） */
export function isRestricted(): boolean {
  return only !== null;
}

/** 让物件一直发光（提示「去点这个」） */
export function setBeacon(id: string, on: boolean): void {
  if (on) beacons.add(id);
  else beacons.delete(id);
  emit();
}

export function beaconIds(): ReadonlySet<string> {
  return beacons;
}

export function onInteractionChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** 飞船的几个操作：main.ts 登船后填进来；还没登船时调用什么都不做 */
export const ship = {
  /** 镜头转到某个视角（转完时 resolve） */
  turnTo: (_wall: WallId): Promise<void> => Promise.resolve(),
  /** 现在看的是哪面墙 */
  currentWall: (): WallId => 'front',
  /** 推近着某个物件时退回飞船（退完时 resolve） */
  exitFocus: (): Promise<void> => Promise.resolve(),
  /** 现在有没有推近着某个物件；推近的是哪个 */
  focusedObject: (): string | null => null,
  /** 推近某个物件（剧情里自动打开电脑之类时用）；返回是否成功 */
  focusObject: (_id: string): boolean => false,
  /** 现在能不能和飞船里的物件互动（在飞船里、没推近、没在转身）。照片墙这种自己处理鼠标的模块用 */
  canInteract: (): boolean => false,
  /** 暂停 / 恢复转视角（照片墙按住相框时暂停，免得拖着拖着画面转走了） */
  holdTurn: (_on: boolean): void => {},
};
