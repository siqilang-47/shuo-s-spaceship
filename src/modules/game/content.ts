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
  /** 这一关的难度数字（每关不一样，见 game.json 里的说明）；没写的用小游戏文件里的默认值 */
  settings: Record<string, unknown>;
}

export interface Level {
  id: string;
  character: string;
  npc: string;
  dialog: DialogStep[];
  minigame: MiniGameInfo;
  /** 收藏品：icon 是像素小图标（public/ 下的路径，空 = 用代码画的色块） */
  reward: { item: string; label: string; name: string; icon: string };
  /** NPC 的像素图（含道具，32 像素高）；空 = 用色块小人 */
  npcImage: string;
  /** 这一关的场景背景（180 像素高）；空 = 星空 + 舱壁 */
  background: string;
  /** 这一关循环放的 BGM（进关卡才下载）；src 空 = 这关照常放网站背景音乐 */
  bgm: { src: string; volume: number };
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
  /** 3-2-1 倒计时之后显示的字 */
  go: string;
  perfect: string;
  good: string;
  miss: string;
}

/**
 * 「放弃」：小游戏进行中右上角的按钮、失败弹窗里的按钮。
 * 点了（needConfirm 时要 3 秒内再点一次）→ 画面暂停、出现沙漏倒数 seconds 秒 → 和赢了完全一样发收藏。
 */
export interface GiveUpConfig {
  enabled: boolean;
  seconds: number;
  label: string;
  confirmLabel: string;
  needConfirm: boolean;
  /** 沙漏图（public/ 下的路径）；文件不在就用代码画的像素沙漏 */
  hourglass: string;
  /**
   * 按「这是第几次放弃」（整个游戏累计，存档里记着）加点花样：times[n-1] = 第 n 次放弃时——
   * sound 放一段声音（不挡操作，沙漏照常倒数）；move = 按钮先往旁边跳一下（很快）；
   * confirm = 再弹「确认要放弃吗？」确认框（点「放弃」才出沙漏）。没写到的次数就是普通放弃。
   */
  times: GiveUpTime[];
  /** times 里 confirm 那一次弹的确认框的字 */
  confirmDialog: { text: string; yes: string; no: string };
}

export interface GiveUpTime {
  sound: string;
  move: boolean;
  confirm: boolean;
}

export interface GameContent {
  title: string;
  giveUp: GiveUpConfig;
  /** 主角的像素图（32 像素高、面朝右）；空 = 用代码画的色块小人 */
  player: string;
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
  go: '开始！',
  perfect: 'Perfect',
  good: 'Good',
  miss: 'Miss',
};

const text = (v: unknown, fallback: string) => (typeof v === 'string' && v.trim() ? v : fallback);
/** 素材路径：可以是空字符串（= 还没有，用色块） */
const path = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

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
        settings: obj(mg.settings),
      },
      reward: {
        item: text(rw.item, `item-${i + 1}`),
        label: text(rw.label, '收藏'),
        name: text(rw.name, `${character}的礼物`),
        icon: path(rw.icon),
      },
      npcImage: path(l.npcImage),
      background: path(l.background),
      bgm: {
        src: path(obj(l.bgm).src),
        volume: typeof obj(l.bgm).volume === 'number' ? Math.min(1, Math.max(0, obj(l.bgm).volume as number)) : 0.5,
      },
    });
  });
  if (!levels.length) console.warn(`${TAG} game.json 读不到或里面没有关卡，小游戏是空的。`);
  return { title: text(raw.title, "Shuo's adventure"), player: path(raw.player), giveUp: readGiveUp(raw.giveUp), ui, levels };
}

function readGiveUp(v: unknown): GiveUpConfig {
  const g = obj(v);
  const bool = (x: unknown, fallback: boolean) => (typeof x === 'boolean' ? x : fallback);
  const seconds = typeof g.seconds === 'number' && g.seconds >= 0 ? Math.round(g.seconds) : 5;
  return {
    enabled: bool(g.enabled, true),
    seconds,
    label: text(g.label, '放弃'),
    confirmLabel: text(g.confirmLabel, '确定放弃？'),
    needConfirm: bool(g.needConfirm, false),
    hourglass: typeof g.hourglass === 'string' ? g.hourglass.trim() : 'assets/game/hourglass.png',
    times: (Array.isArray(g.times) ? g.times : []).map((x) => {
      const st = obj(x);
      return { sound: path(st.sound), move: st.move === true, confirm: st.confirm === true };
    }),
    confirmDialog: {
      text: text(obj(g.confirmDialog).text, '确认要放弃吗？'),
      yes: text(obj(g.confirmDialog).yes, '放弃'),
      no: text(obj(g.confirmDialog).no, '再想想'),
    },
  };
}
