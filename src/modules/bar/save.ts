/**
 * 调酒菜单的解锁存档：localStorage 的 shuo.bar.unlocked（解锁过的酒 id 列表）。
 * 刷新后还在（它在 src/state/index.ts 的 KEEP 里，不会被“每次打开从头开始”清掉）；网址加 ?reset=1 清空。
 */
const KEY = 'shuo.bar.unlocked';
const TAG = '[吧台]';

if (new URLSearchParams(location.search).get('reset') === '1') {
  try {
    localStorage.removeItem(KEY);
    console.info(`${TAG} 网址带了 ?reset=1，酒单清空了`);
  } catch {
    // 浏览器不让用存储，没什么可清的
  }
}

let unlocked: Set<string> | null = null;

function load(): Set<string> {
  if (unlocked) return unlocked;
  unlocked = new Set();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (Array.isArray(raw)) for (const id of raw) if (typeof id === 'string') unlocked.add(id);
  } catch {
    // 存档坏了就当空的
  }
  return unlocked;
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...load()]));
  } catch {
    // 存不了也没关系，这次打开有效
  }
}

export function isUnlocked(id: string): boolean {
  return load().has(id);
}

/** 解锁一款酒；返回 true = 这次是第一次解锁 */
export function unlock(id: string): boolean {
  const set = load();
  if (set.has(id)) return false;
  set.add(id);
  save();
  return true;
}

export function unlockAll(ids: string[]): void {
  for (const id of ids) load().add(id);
  save();
}

export function clearAll(): void {
  load().clear();
  save();
}
