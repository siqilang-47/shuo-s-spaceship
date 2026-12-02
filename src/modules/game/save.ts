/**
 * 小游戏的存档（存在浏览器里，key 前缀 shuo.）：哪几关通关了、拿到了哪些收藏。
 * 网址加 ?reset=1 会清掉。电脑桌面靠它决定「信」图标出不出现。
 */
const KEY = 'shuo.game.progress';
const TAG = '[小游戏]';

export interface Progress {
  /** 通关的关卡 id */
  cleared: string[];
  /** 拿到的收藏品（game.json 里 reward.item） */
  items: string[];
  /** 靠「放弃」过的关卡 id（只给调试面板看；通关、收藏和正常赢的完全一样） */
  gaveUp: string[];
}

if (new URLSearchParams(location.search).get('reset') === '1') {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith('shuo.game.')) localStorage.removeItem(key);
    console.info(`${TAG} 网址带了 ?reset=1，小游戏进度已清空`);
  } catch {
    // 浏览器不让用存储，没什么可清的
  }
}

const listeners = new Set<(p: Progress) => void>();
let progress: Progress = load();

function load(): Progress {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Progress>;
    const list = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);
    return { cleared: list(p.cleared), items: list(p.items), gaveUp: list(p.gaveUp) };
  } catch {
    return { cleared: [], items: [], gaveUp: [] };
  }
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // 存不了（无痕模式等），这次打开有效就行
  }
  for (const fn of listeners) fn(getProgress());
}

export function getProgress(): Progress {
  return { cleared: [...progress.cleared], items: [...progress.items], gaveUp: [...progress.gaveUp] };
}

/** 通关一关、拿到它的收藏 */
/**
 * 通关一关、拿到它的收藏。gaveUp = 是靠「放弃」过的。
 * 放弃过的和真赢的走同一条路：关卡打勾、收藏点亮、算进「5 个收藏全亮」和「全部通关」，
 * 只在 gaveUp 列表里记一笔给调试面板看（之后真的赢了就把这一笔划掉）。
 */
export function completeLevel(levelId: string, item: string, gaveUp = false): void {
  if (!progress.cleared.includes(levelId)) progress.cleared.push(levelId);
  if (!progress.items.includes(item)) progress.items.push(item);
  const was = progress.gaveUp.includes(levelId);
  if (gaveUp && !was) progress.gaveUp.push(levelId);
  if (!gaveUp && was) progress.gaveUp = progress.gaveUp.filter((id) => id !== levelId);
  save();
}

/** 调试用：一次拿到全部（?debug=1 时游戏里按 U） */
export function completeAll(levels: Array<{ id: string; reward: { item: string } }>): void {
  progress = { cleared: levels.map((l) => l.id), items: levels.map((l) => l.reward.item), gaveUp: [] };
  save();
}

/** 收藏是不是全亮了（items = 全部收藏品的英文名） */
export function hasAll(items: string[]): boolean {
  return items.length > 0 && items.every((i) => progress.items.includes(i));
}

/** 这些关是不是都通关了（levelIds = 全部关卡的英文 id） */
export function hasCleared(levelIds: string[]): boolean {
  return levelIds.length > 0 && levelIds.every((id) => progress.cleared.includes(id));
}

export function onProgress(fn: (p: Progress) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
