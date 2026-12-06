/**
 * 全站唯一的存档（localStorage 的一个键：shuo.save）。
 *
 * 大白话：网站里所有“要记住的东西”都放在这一个盒子里——小游戏进度、结局信、黑化剧情、保险柜、
 * 照片墙、吧台酒单、台历涂鸦、静音开关。同一台设备、同一个浏览器再打开，进度都还在。
 *
 * 规则：
 * - 每次状态变化，模块改完 getSave() 里对应的那一块后调 commitSave()，马上写进浏览器；
 *   页面关闭 / 切到后台时再写一次兜底。
 * - 这个文件在 main.ts 里第一个 import：先读存档，各模块再初始化。
 * - 存档带版本号（version）。以后加新功能：在 SaveData 里加字段、在 DEFAULTS 里写默认值、
 *   在 normalize() 里补一行读取。旧存档缺的字段自动补默认值——**绝不因为版本变了就清空旧存档**。
 * - 「重新开始」按钮（src/ui/resetButton.ts）调 resetSave()：除了静音开关和成就，全部清空（成就里的「结尾的信弹过了」也清掉）。
 * - 网址带 ?reset=1（调试用）：清空存档（包括静音），然后马上把这个参数从地址栏去掉（不刷新）。
 * - 浏览器不让用存储（无痕模式、某些 App 内置浏览器）：照常能玩，只是不存档，绝不报错卡住。
 */

export const SAVE_KEY = 'shuo.save';
/** 存档格式的版本号。加字段不用改它；只有字段的意思变了、需要转换旧数据时才 +1，并在 migrate() 里写转换 */
export const SAVE_VERSION = 1;
const TAG = '[存档]';

export type StoryPhase = 'normal' | 'warning' | 'done';

export interface SaveData {
  version: number;
  /** 最后一次写进浏览器的时间（毫秒） */
  savedAt: number;
  /** 进过飞船（老玩家）：开场页显示「继续旅程 →」 */
  visited: boolean;
  sound: { muted: boolean };
  /** 像素小游戏：通关的关卡 id、拿到的收藏、靠「放弃」过的关卡 id、一共放弃过几次（决定第几次放弃有没有声音、按钮跳不跳） */
  game: { cleared: string[]; items: string[]; gaveUp: string[]; giveUps: number };
  /** 结局信：看过没有、玩家写的祝福 */
  letter: { seen: boolean; wish: string };
  /** 黑化剧情：唱片开始播放了几首（红色等级由它算出来）、阶段、解法 */
  story: { count: number; phase: StoryPhase; solution: 1 | 2 | null };
  /** 保险柜打开过没有 */
  safe: { opened: boolean };
  /**
   * 照片墙：每张点亮没有（按图片路径）、每个位置挂哪张；layout = 这份 order 是按哪套相框排的。
   * 换了相框模型（photowall 模块的 LAYOUT 变了）时 order 清掉一次，用新模型里的位置当初始位置，点亮保留
   */
  photowall: { lit: Record<string, boolean>; order: string[]; layout: string };
  /** 吧台：解锁过的酒 id */
  bar: { unlocked: string[] };
  /**
   * 信箱来信：order = 这一轮的抽信顺序（信的 id，第一封固定是 letters.json 的 pinnedFirst，其余打乱）；
   * drawn = 已经抽了几封（order 的前几个）。抽完一轮 drawn = order.length，信箱显示「没有更多的来信了」
   */
  mailbox: { order: string[]; drawn: number };
  /** 书桌台历涂鸦（笔画和贴纸，格式见 desk/doodle.ts；null = 没画） */
  desk: { doodle: unknown };
  /**
   * 成就（src/modules/achievements）：unlocked = 成就 id → 解锁时间（毫秒）；gestures = 烟花界面试过的手势；
   * finaleSeen = 十个全解锁后的那封信自动弹过没有。
   * **「重新开始」不清它**（两条剧情线要走两趟才能都拿到）；?reset=1 才清。
   */
  achievements: { unlocked: Record<string, number>; gestures: string[]; finaleSeen: boolean };
  /** 一次性小提示：landscape = 手机竖屏底部「横屏体验更好」出现过没有（src/ui/landscapeHint.ts） */
  hints: { landscape: boolean };
}

function defaults(): SaveData {
  return {
    version: SAVE_VERSION,
    savedAt: 0,
    visited: false,
    sound: { muted: false },
    game: { cleared: [], items: [], gaveUp: [], giveUps: 0 },
    letter: { seen: false, wish: '' },
    story: { count: 0, phase: 'normal', solution: null },
    safe: { opened: false },
    photowall: { lit: {}, order: [], layout: '' },
    bar: { unlocked: [] },
    mailbox: { order: [], drawn: 0 },
    desk: { doodle: null },
    achievements: { unlocked: {}, gestures: [], finaleSeen: false },
    hints: { landscape: false },
  };
}

// ------------------------------------------------------------ 浏览器存储能不能用

function probeStorage(): Storage | null {
  try {
    const s = window.localStorage;
    const k = 'shuo.__probe';
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}

const storage = probeStorage();
if (!storage) console.info(`${TAG} 这个浏览器不让存东西（无痕模式或 App 内置浏览器），照常能玩，只是关掉后进度不会保留。`);

/** 能不能存档（无痕模式等返回 false） */
export function canSave(): boolean {
  return storage !== null;
}

// ------------------------------------------------------------ 读取 + 补默认值

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const bool = (v: unknown, d = false): boolean => (typeof v === 'boolean' ? v : d);

/**
 * 把读到的任何东西整理成完整的 SaveData：缺的字段补默认值、类型不对的换成默认值。
 * 认不出来的字段（比如以后新版本加的）原样留着，不丢。
 */
function normalize(raw: unknown): SaveData {
  const r = obj(raw);
  const d = defaults();
  const game = obj(r.game);
  const letter = obj(r.letter);
  const story = obj(r.story);
  const photo = obj(r.photowall);
  const lit: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(obj(photo.lit))) if (v === true) lit[k] = true;
  const ach = obj(r.achievements);
  const unlocked: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(ach.unlocked))) if (typeof v === 'number') unlocked[k] = v;
  const count = typeof story.count === 'number' && story.count >= 0 ? Math.floor(story.count) : 0;
  return {
    ...r, // 保留认不出来的字段
    version: Math.max(SAVE_VERSION, typeof r.version === 'number' ? r.version : 0),
    savedAt: typeof r.savedAt === 'number' ? r.savedAt : 0,
    visited: bool(r.visited),
    sound: { muted: bool(obj(r.sound).muted) },
    game: {
      cleared: strList(game.cleared),
      items: strList(game.items),
      gaveUp: strList(game.gaveUp),
      giveUps: typeof game.giveUps === 'number' && game.giveUps >= 0 ? Math.floor(game.giveUps) : 0,
    },
    letter: { seen: bool(letter.seen), wish: typeof letter.wish === 'string' ? letter.wish : '' },
    story: {
      count,
      phase: story.phase === 'warning' || story.phase === 'done' ? story.phase : 'normal',
      solution: story.solution === 1 || story.solution === 2 ? story.solution : null,
    },
    safe: { opened: bool(obj(r.safe).opened) },
    photowall: { lit, order: strList(photo.order), layout: typeof photo.layout === 'string' ? photo.layout : '' },
    bar: { unlocked: strList(obj(r.bar).unlocked) },
    mailbox: {
      order: strList(obj(r.mailbox).order),
      drawn: typeof obj(r.mailbox).drawn === 'number' && (obj(r.mailbox).drawn as number) >= 0 ? Math.floor(obj(r.mailbox).drawn as number) : 0,
    },
    desk: { doodle: obj(r.desk).doodle ?? d.desk.doodle },
    achievements: { unlocked, gestures: strList(ach.gestures), finaleSeen: bool(ach.finaleSeen) },
    hints: { landscape: bool(obj(r.hints).landscape) },
  };
}

/** 以后需要转换旧数据时写在这里（按 version 判断）。现在只有第 1 版，什么都不用转 */
function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  return raw;
}

/** 旧版本每个模块各存各的键。第一次打开新版本时，把它们搬进 shuo.save，然后删掉旧键 */
const OLD_KEYS = [
  'shuo.sound.muted',
  'shuo.game.progress',
  'shuo.letter.wish',
  'shuo.story',
  'shuo.safe.opened',
  'shuo.photowall.state',
  'shuo.bar.unlocked',
  'shuo.desk.calendarDoodle',
];

function fromOldKeys(s: Storage): Record<string, unknown> | null {
  const get = (k: string) => s.getItem(k);
  const json = (k: string): unknown => {
    try {
      return JSON.parse(get(k) ?? 'null');
    } catch {
      return null;
    }
  };
  if (!OLD_KEYS.some((k) => get(k) !== null)) return null;
  const game = obj(json('shuo.game.progress'));
  const out: Record<string, unknown> = {
    sound: { muted: get('shuo.sound.muted') === '1' },
    game,
    letter: { wish: get('shuo.letter.wish') ?? '' },
    story: json('shuo.story'),
    safe: { opened: get('shuo.safe.opened') === '1' },
    photowall: json('shuo.photowall.state'),
    bar: { unlocked: json('shuo.bar.unlocked') },
    desk: { doodle: json('shuo.desk.calendarDoodle') },
  };
  // 有任何进度就算来过
  out.visited = OLD_KEYS.some((k) => k !== 'shuo.sound.muted' && get(k) !== null);
  return out;
}

function removeOldKeys(s: Storage): void {
  for (const k of Object.keys(s)) {
    if (k.startsWith('shuo.') && k !== SAVE_KEY && k !== 'shuo.save.broken') s.removeItem(k);
  }
}

function load(): SaveData {
  if (!storage) return defaults();
  try {
    const text = storage.getItem(SAVE_KEY);
    if (text !== null) {
      try {
        const raw = obj(JSON.parse(text));
        if (typeof raw.version === 'number' && raw.version > SAVE_VERSION) {
          console.info(`${TAG} 存档来自更新的版本（${raw.version}），能认的字段照常用，其他原样保留。`);
        }
        return normalize(migrate(raw));
      } catch {
        // 存档写坏了：备份一份，换新存档（只在控制台提示）
        storage.setItem('shuo.save.broken', text);
        console.warn(`${TAG} 存档读不出来（格式坏了），已备份到 shuo.save.broken，这次从头开始。`);
        return defaults();
      }
    }
    const old = fromOldKeys(storage);
    if (old) {
      const data = normalize(old);
      storage.setItem(SAVE_KEY, JSON.stringify({ ...data, savedAt: Date.now() }));
      removeOldKeys(storage);
      console.info(`${TAG} 把旧版本分散的存档搬进了 ${SAVE_KEY}`);
      return data;
    }
  } catch (err) {
    console.warn(`${TAG} 读存档时出错，这次从头开始：`, err);
  }
  return defaults();
}

// ------------------------------------------------------------ ?reset=1（调试用）

const params = new URLSearchParams(location.search);
if (params.get('reset') === '1') {
  try {
    if (storage) for (const k of Object.keys(storage)) if (k.startsWith('shuo.')) storage.removeItem(k);
    console.info(`${TAG} 网址带了 ?reset=1：存档全部清空（包括静音开关）。`);
  } catch {
    // 清不了就算了
  }
  // 马上把 reset=1 从地址栏去掉（不刷新），免得这个链接被收藏 / 转发后每次打开都清空
  try {
    params.delete('reset');
    const q = params.toString();
    history.replaceState(history.state, '', `${location.pathname}${q ? `?${q}` : ''}${location.hash}`);
  } catch {
    // 改不了地址栏也不影响
  }
}

let data: SaveData = load();

// ------------------------------------------------------------ 对外

/** 当前存档（直接改里面的字段，改完调 commitSave()） */
export function getSave(): SaveData {
  return data;
}

const commitListeners = new Set<() => void>();
/** 每次 commitSave() 之后通知（成就模块用它检查「是不是该解锁了」）。返回取消函数 */
export function onCommit(fn: () => void): () => void {
  commitListeners.add(fn);
  return () => commitListeners.delete(fn);
}
let notifying = false;
function notifyCommit(): void {
  if (notifying) return; // 监听里再 commitSave 不会套娃
  notifying = true;
  try {
    for (const fn of commitListeners) fn();
  } catch (err) {
    console.warn(`${TAG} 存档变化的监听出错了：`, err);
  } finally {
    notifying = false;
  }
}

let warned = false;
/** 点了「重新开始」以后锁住：页面马上刷新，这期间模块再改什么都不写进去 */
let locked = false;

/** 马上写进浏览器。返回 false = 没存进去（无痕模式 / 空间满了），这次打开照样有效 */
export function commitSave(): boolean {
  if (locked) return false;
  notifyCommit();
  if (!storage) return false;
  try {
    data.savedAt = Date.now();
    storage.setItem(SAVE_KEY, JSON.stringify(data));
    return true;
  } catch (err) {
    if (!warned) console.warn(`${TAG} 存档没写进去（浏览器存储空间可能满了），这次打开照样能玩：`, err);
    warned = true;
    return false;
  }
}

/** 老玩家：进过飞船（「重新开始」或 ?reset=1 之后变回 false） */
export function isReturning(): boolean {
  return data.visited;
}

/** 进飞船时调：记下「来过」 */
export function markVisited(): void {
  if (data.visited) return;
  data.visited = true;
  commitSave();
}

/** 「重新开始」：所有进度清空，只留静音开关（那是这台设备的设置，不算进度）和已经拿到的成就 */
export function resetSave(): void {
  const muted = data.sound.muted;
  const achievements = data.achievements;
  data = defaults();
  data.sound.muted = muted;
  data.achievements = { ...achievements, finaleSeen: false }; // 成就保留；结尾的信重新算「没弹过」，十个都亮着就再弹一次
  if (storage) {
    try {
      removeOldKeys(storage);
      storage.removeItem('shuo.save.broken');
    } catch {
      // 清不了就算了
    }
  }
  commitSave();
  locked = true;
  console.info(`${TAG} 重新开始：存档已清空。`);
}

// 页面关闭 / 切到后台时再存一次（手机切 App 时可能直接被杀掉，不一定有关闭事件）
window.addEventListener('pagehide', () => commitSave());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') commitSave();
});
