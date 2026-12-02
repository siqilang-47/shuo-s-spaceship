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
    return { cleared: Array.isArray(p.cleared) ? p.cleared : [], items: Array.isArray(p.items) ? p.items : [] };
  } catch {
    return { cleared: [], items: [] };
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
  return { cleared: [...progress.cleared], items: [...progress.items] };
}

/** 通关一关、拿到它的收藏 */
export function completeLevel(levelId: string, item: string): void {
  if (!progress.cleared.includes(levelId)) progress.cleared.push(levelId);
  if (!progress.items.includes(item)) progress.items.push(item);
  save();
}

/** 调试用：一次拿到全部（?debug=1 时游戏里按 U） */
export function completeAll(levels: Array<{ id: string; reward: { item: string } }>): void {
  progress = { cleared: levels.map((l) => l.id), items: levels.map((l) => l.reward.item) };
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
