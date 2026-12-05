import { commitSave, getSave } from '../../state/save';

/**
 * 抽信顺序（存在全站存档的 mailbox：order 这一轮的顺序、drawn 抽了几封）。
 *   - 第一封固定是 letters.json 的 pinnedFirst；其余打乱，一轮里不重复。
 *   - 一轮抽完 = drawn 到头，信箱显示「没有更多的来信了」；「重新开始」清掉存档后从头再来（第一封还是 pinnedFirst）。
 *   - letters.json 以后加了新信：随机插进这一轮还没抽的那一段；删掉的信：从顺序里去掉。
 */

function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 按现在的信件清单整理存档里的顺序（不一致时改好并保存） */
export function syncOrder(ids: string[], pinned: string): void {
  const m = getSave().mailbox;
  const known = new Set(ids);
  const seen = new Set<string>();
  const order = m.order.filter((id) => known.has(id) && !seen.has(id) && (seen.add(id), true));
  let drawn = Math.min(m.drawn, order.length);
  // 删掉的信如果在已抽的部分里，drawn 跟着减
  if (m.drawn > 0) drawn = Math.min(drawn, m.order.slice(0, m.drawn).filter((id) => known.has(id)).length);
  // 新加的信：随机插到这一轮还没抽的那一段里
  for (const id of shuffle(ids.filter((x) => !seen.has(x)))) {
    const at = drawn + Math.floor(Math.random() * (order.length - drawn + 1));
    order.splice(at, 0, id);
  }
  // 一封都没抽时，第一封放到最前面
  if (drawn === 0 && pinned && known.has(pinned)) {
    order.splice(order.indexOf(pinned), 1);
    order.unshift(pinned);
  }
  if (order.join('\n') !== m.order.join('\n') || drawn !== m.drawn) {
    m.order = order;
    m.drawn = drawn;
    commitSave();
  }
}

/** 下一封会抽到哪封（预加载用）；抽完了返回 null */
export function peekNext(): string | null {
  const m = getSave().mailbox;
  return m.order[m.drawn] ?? null;
}

/** 抽一封（马上存档）；抽完了返回 null */
export function drawNext(): string | null {
  const m = getSave().mailbox;
  const id = m.order[m.drawn] ?? null;
  if (id) {
    m.drawn++;
    commitSave();
  }
  return id;
}

/** 还剩几封没抽 */
export function remaining(): number {
  const m = getSave().mailbox;
  return Math.max(0, m.order.length - m.drawn);
}

/** 调试：清空抽信进度（第一封又是 pinnedFirst） */
export function resetDraws(ids: string[], pinned: string): void {
  const m = getSave().mailbox;
  m.order = [];
  m.drawn = 0;
  commitSave();
  syncOrder(ids, pinned);
}
