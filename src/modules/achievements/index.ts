import { getContent } from '../../content/loadContent';
import { commitSave, getSave, onCommit } from '../../state/save';
import { addDebugButton } from '../../ui/debugPanel';
import { isStoryActive, onStoryActiveChange } from '../story';
import { showFinale } from './finale';
import { playUnlock } from './sfx';
import { AchievementUi, type AchievementDef } from './ui';
import './achievements.css';

/**
 * 成就系统（12/4）。
 *
 * 十个成就（名字在 public/content/achievements.json，id 是代码认的，别改；界面上只显示名字，不写解锁条件）：
 *   never-give-up  永不言弃      小游戏 5 关都通关、而且现在没有一关是靠「放弃」过的（放弃过的关再真赢一次也算）
 *   give-up-all    知难而退      小游戏里点过一次「放弃」（真的放弃了、沙漏开始倒数那一刻就算；第 5 次点了又选「再想想」不算）
 *   phone-call     电话那头      黑化剧情走完解法 2（接电话）
 *   live-again     我想活很多次  黑化剧情走完解法 1（电脑里的信）
 *   offline-fan    线下达人      照片墙点亮 photowallRatio（三分之一）以上（照片墙模块报数：reportPhotowall）
 *   bartender      调酒大师      调出全部 10 款基础酒（drinks.json 里不是 hidden 的配方）
 *   milk-baby      被奶娃选中的人 调出隐藏款（hidden 的配方）
 *   fan-letter     粉丝来信      在结局信下面的输入框写了字
 *   cat-star       来自猫星的人  打开保险柜并点开证书（保险柜模块报：markCertificateSeen）
 *   star-roam      星际漫游      手势烟花里试过全部 5 种手势（烟花模块报：noteGesture）
 *
 * 大部分条件直接从全站存档算：存档每次 commitSave() 之后检查一遍（save.ts 的 onCommit）。
 * 解锁记在存档的 achievements（「重新开始」不清它，两条剧情线要走两趟；?reset=1 才清）。
 * 十个全解锁 → 等 finale.delaySeconds 秒（黑化剧情进行中就等它结束）弹那封信（finale.ts），只自动弹一次；
 * 成就面板里可以再看。
 */
const TAG = '[成就]';

/** 星际漫游要试的手势：握拳→张开放烟花 / 只伸食指仙女棒 / 比耶圣诞树 / 手指一滑流星 / 两只手一高一低倾斜 */
export const GESTURES = ['fire', 'sparkler', 'tree', 'meteor', 'tilt'] as const;
export type GestureKind = (typeof GESTURES)[number];

interface Config {
  enabled: boolean;
  ui: Record<string, string>;
  list: AchievementDef[];
  photowallRatio: number;
  finale: FinaleConfig;
}

export interface FinaleConfig {
  enabled: boolean;
  lines: Array<{ text: string; style?: string }>;
  qrcode: string;
  seconds: number;
  delaySeconds: number;
  skipHint: string;
  back: string;
  restart: string;
  confirmTitle: string;
  confirmMessage: string;
  confirmCancel: string;
  confirmOk: string;
}

let cfg: Config | null = null;
let ui: AchievementUi | null = null;
/** 还没 mount 时解锁的（比如照片墙一读存档就报数），mount 后再弹提示 */
const pending: string[] = [];
let finaleTimer = 0;

function config(): Config | null {
  if (cfg) return cfg;
  try {
    const raw = getContent().achievements as Config | null;
    if (!raw || !Array.isArray(raw.list)) return null;
    cfg = raw;
  } catch {
    return null;
  }
  return cfg;
}

const state = () => getSave().achievements;

export function isUnlocked(id: string): boolean {
  return id in state().unlocked;
}

/** 解锁一个成就（已经解锁过就什么都不做）。返回这次是不是新解锁的 */
export function unlock(id: string): boolean {
  const c = config();
  if (!c?.enabled || !c.list.some((a) => a.id === id) || isUnlocked(id)) return false;
  state().unlocked[id] = Date.now();
  commitSave();
  console.info(`${TAG} 解锁：${c.list.find((a) => a.id === id)?.name ?? id}`);
  if (ui) announce([id]);
  else pending.push(id);
  return true;
}

// ------------------------------------------------------------ 别的模块报事情

/** 烟花模块：试过某种手势 */
export function noteGesture(kind: GestureKind): void {
  const g = state().gestures;
  if (g.includes(kind)) return;
  g.push(kind);
  commitSave(); // 检查会在 onCommit 里跑
}

/** 保险柜：点开了证书 */
export function markCertificateSeen(): void {
  unlock('cat-star');
}

/** 照片墙：现在点亮了几张、一共几张（每次点亮 / 取消、读存档后都报一次） */
export function reportPhotowall(lit: number, total: number): void {
  const c = config();
  if (!c || total <= 0) return;
  if (lit >= Math.ceil(total * (c.photowallRatio || 1 / 3) - 1e-6)) unlock('offline-fan');
}

// ------------------------------------------------------------ 从存档算的条件

function content<T>(name: string): T | null {
  try {
    return ((getContent() as Record<string, unknown>)[name] as T) ?? null;
  } catch {
    return null;
  }
}

/** 按存档把能解锁的都解锁（onCommit 里跑；解锁会再 commit，但 save.ts 不会套娃） */
function check(): void {
  const c = config();
  if (!c?.enabled) return;
  const s = getSave();
  const found: string[] = [];
  const hit = (id: string, ok: boolean) => {
    if (ok && !isUnlocked(id)) found.push(id);
  };

  const levels = (content<{ levels?: Array<{ id: string }> }>('game')?.levels ?? []).map((l) => l.id);
  const allCleared = levels.length > 0 && levels.every((id) => s.game.cleared.includes(id));
  hit('never-give-up', allCleared && !levels.some((id) => s.game.gaveUp.includes(id)));
  hit('give-up-all', s.game.giveUps > 0 || s.game.gaveUp.length > 0); // 12/6 改：放弃过一次就算（gaveUp 兼容没有 giveUps 计数的老存档）

  hit('phone-call', s.story.phase === 'done' && s.story.solution === 2);
  hit('live-again', s.story.phase === 'done' && s.story.solution === 1);

  const recipes = content<{ recipes?: Array<{ id: string; hidden?: boolean }> }>('drinks')?.recipes ?? [];
  const basic = recipes.filter((r) => !r.hidden);
  const hidden = recipes.filter((r) => r.hidden);
  hit('bartender', basic.length > 0 && basic.every((r) => s.bar.unlocked.includes(r.id)));
  hit('milk-baby', hidden.some((r) => s.bar.unlocked.includes(r.id)));

  hit('fan-letter', s.letter.wish.trim() !== '');
  hit('star-roam', GESTURES.every((g) => s.achievements.gestures.includes(g)));

  if (!found.length) return;
  const now = Date.now();
  for (const id of found) state().unlocked[id] = now;
  commitSave();
  console.info(`${TAG} 解锁：${found.map((id) => c.list.find((a) => a.id === id)?.name ?? id).join('、')}`);
  if (ui) announce(found);
  else pending.push(...found);
}

onCommit(check);

// ------------------------------------------------------------ 提示 + 结尾信

function allUnlocked(): boolean {
  const c = config();
  return !!c && c.list.every((a) => isUnlocked(a.id));
}

function announce(ids: string[]): void {
  const c = config();
  if (!c || !ui) return;
  const defs = ids.map((id) => c.list.find((a) => a.id === id)).filter((a): a is AchievementDef => !!a);
  if (!defs.length) return;
  ui.toast(defs);
  playUnlock();
  maybeFinale();
}

/** 十个全解锁、信还没自动弹过 → 过几秒弹（剧情进行中就等剧情结束） */
function maybeFinale(): void {
  const c = config();
  if (!c?.finale.enabled || !allUnlocked() || state().finaleSeen) return;
  window.clearTimeout(finaleTimer);
  finaleTimer = window.setTimeout(
    () => {
      if (isStoryActive() || state().finaleSeen) return; // 剧情结束时 onStoryActiveChange 再叫一次
      openFinale();
    },
    Math.max(0, c.finale.delaySeconds) * 1000,
  );
}

export function openFinale(): void {
  const c = config();
  if (!c) return;
  ui?.closePanel();
  state().finaleSeen = true;
  commitSave();
  showFinale(c.finale);
}

/** 登船后调（main.ts）：右上角按钮、先把之前攒下的解锁提示弹出来 */
export function mountAchievements(): void {
  const c = config();
  if (!c?.enabled || ui) return;
  try {
    ui = new AchievementUi(c.list, c.ui, () => ({
      unlocked: { ...state().unlocked },
      all: allUnlocked(),
    }), openFinale);
  } catch (err) {
    console.error(`${TAG} 成就按钮没能准备好：`, err);
    return;
  }
  onStoryActiveChange((on) => {
    if (!on) maybeFinale();
  });
  check(); // 老存档：之前做到的事直接算上（提示合并成一条）
  if (pending.length) announce(pending.splice(0));
  else maybeFinale();

  // 一键完成：全部解锁 + 「信已弹过」清掉 → 和真玩到最后一样，几秒后自动弹信
  addDebugButton('成就', () => `一键完成全部成就（现在 ${Object.keys(state().unlocked).length} / ${c.list.length}）`, () => {
    const now = Date.now();
    const fresh = c.list.filter((a) => !isUnlocked(a.id)).map((a) => a.id);
    for (const id of fresh) state().unlocked[id] = now;
    state().finaleSeen = false;
    commitSave();
    if (fresh.length) announce(fresh);
    else maybeFinale();
  });
  addDebugButton('成就', '解锁下一个', () => {
    const next = c.list.find((a) => !isUnlocked(a.id));
    if (next) unlock(next.id);
  });
  addDebugButton('成就', '清空成就', () => {
    getSave().achievements = { unlocked: {}, gestures: [], finaleSeen: false };
    commitSave();
    ui?.refresh();
  });
  addDebugButton('成就', '直接打开成就信', () => openFinale());
}
