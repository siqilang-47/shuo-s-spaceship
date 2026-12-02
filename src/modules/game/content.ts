import { getContent } from '../../content/loadContent';

/**
 * 读 public/content/game.json：五关的角色、NPC、对话、小游戏说明、奖励，以及界面上的固定文字。
 * 文件读不到或写错时，用这里的默认文字顶上，游戏照样能玩（控制台会有中文提示）。
 */
export interface DialogStep {
  text: string;
  yes: string;
  no: string;
}

export interface MiniGameInfo {
  /** 小游戏种类：balance / jump / rhythm / archery / blocks（对应 minigames/ 里同名文件） */
  type: string;
  name: string;
  rule: string;
  howTo: string;
  win: string;
}

export interface Level {
  id: string;
  character: string;
  npc: string;
  dialog: DialogStep[];
  minigame: MiniGameInfo;
  reward: { item: string; label: string; name: string };
}

export interface GameUi {
  selectTitle: string;
  collectionTitle: string;
  selectHint: string;
  walkHint: string;
  exitHint: string;
  reward: string;
  fail: string;
  retry: string;
  quit: string;
  placeholderNote: string;
  success: string;
  failButton: string;
  debugAll: string;
}

export interface GameContent {
  title: string;
  ui: GameUi;
  levels: Level[];
}

export const TAG = '[小游戏]';

const DEFAULT_UI: GameUi = {
  selectTitle: '选择一段旅程',
  collectionTitle: '收藏',
  selectHint: '← → 选择关卡 · 空格进入',
  walkHint: '← → 走路 · 空格 / ↑ 操作',
  exitHint: '往右走，回到关卡选择 →',
  reward: '获得 {reward}',
  fail: '失败了……',
  retry: '再来一次',
  quit: '退出',
  placeholderNote: '（玩法还在做，先按操作键算成功，按 F 算失败）',
  success: '成功',
  failButton: '失败',
  debugAll: '调试：已拿到全部收藏',
};

const text = (v: unknown, fallback: string) => (typeof v === 'string' && v.trim() ? v : fallback);

export function readGameContent(): GameContent {
  let raw: Record<string, unknown> = {};
  try {
    raw = (getContent().game as Record<string, unknown> | null) ?? {};
  } catch {
    // 内容还没读好，用默认
  }
  const ui = { ...DEFAULT_UI };
  const rawUi = (raw.ui ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(ui) as (keyof GameUi)[]) ui[k] = text(rawUi[k], ui[k]);

  const levels: Level[] = [];
  const list = Array.isArray(raw.levels) ? raw.levels : [];
  list.forEach((item, i) => {
    const l = (item ?? {}) as Record<string, unknown>;
    const mg = (l.minigame ?? {}) as Record<string, unknown>;
    const rw = (l.reward ?? {}) as Record<string, unknown>;
    const dialog = (Array.isArray(l.dialog) ? l.dialog : [])
      .map((d) => (d ?? {}) as Record<string, unknown>)
      .filter((d) => typeof d.text === 'string')
      .map((d) => ({ text: d.text as string, yes: text(d.yes, '好啊'), no: text(d.no, '还是算了吧') }));
    if (!dialog.length) {
      console.warn(`${TAG} game.json 第 ${i + 1} 关没有对话，先用一句默认的。`);
      dialog.push({ text: '要一起玩吗', yes: '好啊', no: '还是算了吧' });
    }
    const character = text(l.character, `第 ${i + 1} 关`);
    levels.push({
      id: text(l.id, `level-${i + 1}`),
      character,
      npc: text(l.npc, ''),
      dialog,
      minigame: {
        type: text(mg.type, 'placeholder'),
        name: text(mg.name, '小游戏'),
        rule: text(mg.rule, ''),
        howTo: text(mg.howTo, ''),
        win: text(mg.win, ''),
      },
      reward: { item: text(rw.item, `item-${i + 1}`), label: text(rw.label, '收藏'), name: text(rw.name, `${character}的礼物`) },
    });
  });
  if (!levels.length) console.warn(`${TAG} game.json 读不到或里面没有关卡，小游戏是空的。`);
  return { title: text(raw.title, "Shuo's adventure"), ui, levels };
}
