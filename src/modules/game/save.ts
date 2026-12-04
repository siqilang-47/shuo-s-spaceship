/**
 * 小游戏的存档：哪几关通关了、拿到了哪些收藏、哪几关靠「放弃」过。
 * 存在全站存档 src/state/save.ts 的 game 里（刷新、关掉再开都还在；「重新开始」按钮会清掉）。
 * 电脑桌面靠它决定「信」图标出不出现。
 */
import { commitSave, getSave } from '../../state/save';

export interface Progress {
  /** 通关的关卡 id */
  cleared: string[];
  /** 拿到的收藏品（game.json 里 reward.item） */
  items: string[];
  /** 靠「放弃」过的关卡 id（只给调试面板看；通关、收藏和正常赢的完全一样） */
  gaveUp: string[];
  /** 一共放弃过几次（第几次放弃有声音、按钮跳开，看 game.json 的 giveUp.times） */
  giveUps: number;
}

const listeners = new Set<(p: Progress) => void>();
const progress = (): Progress => getSave().game;

function save(): void {
  commitSave();
  for (const fn of listeners) fn(getProgress());
}

export function getProgress(): Progress {
  const p = progress();
  return { cleared: [...p.cleared], items: [...p.items], gaveUp: [...p.gaveUp], giveUps: p.giveUps };
}

/**
 * 通关一关、拿到它的收藏。gaveUp = 是靠「放弃」过的。
 * 放弃过的和真赢的走同一条路：关卡打勾、收藏点亮、算进「5 个收藏全亮」和「全部通关」，
 * 只在 gaveUp 列表里记一笔给调试面板看（之后真的赢了就把这一笔划掉）。
 */
export function completeLevel(levelId: string, item: string, gaveUp = false): void {
  const p = progress();
  if (!p.cleared.includes(levelId)) p.cleared.push(levelId);
  if (!p.items.includes(item)) p.items.push(item);
  const was = p.gaveUp.includes(levelId);
  if (gaveUp && !was) p.gaveUp.push(levelId);
  if (!gaveUp && was) p.gaveUp = p.gaveUp.filter((id) => id !== levelId);
  save();
}

/** 调试用：一次拿到全部（?debug=1 时游戏里按 U） */
export function completeAll(levels: Array<{ id: string; reward: { item: string } }>): void {
  getSave().game = { ...getSave().game, cleared: levels.map((l) => l.id), items: levels.map((l) => l.reward.item), gaveUp: [] };
  save();
}

/** 收藏是不是全亮了（items = 全部收藏品的英文名） */
export function hasAll(items: string[]): boolean {
  return items.length > 0 && items.every((i) => progress().items.includes(i));
}

/** 这些关是不是都通关了（levelIds = 全部关卡的英文 id） */
export function hasCleared(levelIds: string[]): boolean {
  return levelIds.length > 0 && levelIds.every((id) => progress().cleared.includes(id));
}

/** 又放弃了一次：返回这是第几次（从 1 数） */
export function countGiveUp(): number {
  const p = progress();
  p.giveUps += 1;
  commitSave();
  return p.giveUps;
}

export function onProgress(fn: (p: Progress) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
