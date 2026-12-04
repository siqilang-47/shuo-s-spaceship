/**
 * 调酒菜单的解锁存档：解锁过的酒 id 列表。
 * 存在全站存档 src/state/save.ts 的 bar.unlocked（刷新还在；「重新开始」按钮会清掉）。
 */
import { commitSave, getSave } from '../../state/save';

const list = (): string[] => getSave().bar.unlocked;

export function isUnlocked(id: string): boolean {
  return list().includes(id);
}

/** 解锁一款酒；返回 true = 这次是第一次解锁 */
export function unlock(id: string): boolean {
  if (isUnlocked(id)) return false;
  list().push(id);
  commitSave();
  return true;
}

export function unlockAll(ids: string[]): void {
  for (const id of ids) if (!isUnlocked(id)) list().push(id);
  commitSave();
}

export function clearAll(): void {
  getSave().bar.unlocked = [];
  commitSave();
}
