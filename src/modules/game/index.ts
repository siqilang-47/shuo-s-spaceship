import type { FocusModule } from '../types';
import { readGameContent } from './content';
import { ShuoGame, type GameOptions } from './game';
import { getProgress, hasAll, hasCleared, onProgress } from './save';

/**
 * game 模块：像素小游戏 Shuo's adventure（PRD 4.3.2，S4a）。从电脑桌面的图标打开，在电脑桌面上开一个游戏窗口。
 *
 * 文件分工：
 *   game.ts        游戏主体：关卡选择、收藏栏、横版关卡、对话、小游戏的进出、奖励
 *   minigames/     五关的小游戏，一关一个文件（balance / jump / rhythm / archery / blocks），可以单独换成真玩法
 *   content.ts     读 public/content/game.json（台词、规则、奖励都在那里改）
 *   save.ts        进度存档（通关了哪几关、拿到哪些收藏；存在全站存档 src/state/save.ts）
 *   input.ts       键盘 + 手机按钮
 *   sprites.ts     色块小图（像素图还没有时的代替品）和色板
 *   paint.ts       按像素格画画、读像素图（game.json 里的路径）、灰色轮廓、画主角
 *
 * 调试：网址加 ?debug=1，游戏里按 U（或按 D 点调试面板里的「一键点亮 5 个收藏」）拿到全部收藏；D 面板的「重播信件」把结局信从撕信封开始再放一遍；小游戏里按 S 直接算成功。
 */

/** 在 parent 里开始游戏（电脑桌面的游戏窗口调用） */
export function startGame(parent: HTMLElement, opt: GameOptions): { destroy(): void } {
  return new ShuoGame(parent, opt);
}

/** 5 个收藏是不是都拿到了（电脑桌面用它决定「信」图标出不出现） */
export function isCollectionComplete(): boolean {
  return hasAll(readGameContent().levels.map((l) => l.reward.item));
}

/** 收藏变化时通知（拿齐了的那一刻，电脑桌面让「信」图标出现） */
export function onCollectionChange(fn: (complete: boolean) => void): () => void {
  return onProgress(() => fn(isCollectionComplete()));
}

/**
 * 小游戏是不是已经全部通关（game.json 里的每一关都赢过一次）。
 * 以后小蛙黑化的剧情（PRD 4.8）用它判断：
 *   import { isGameCleared, onGameClearedChange } from '../game';
 */
export function isGameCleared(): boolean {
  return hasCleared(readGameContent().levels.map((l) => l.id));
}

/** 通关情况变化时通知（参数 = 现在是不是全部通关了） */
export function onGameClearedChange(fn: (cleared: boolean) => void): () => void {
  return onProgress(() => fn(isGameCleared()));
}

export { getProgress };

/**
 * 飞船里没有直接对应小游戏的物件（它从电脑里打开），这里保留模块接口，万一以后有物件要直接打开游戏也能用。
 */
let running: { destroy(): void } | null = null;
const module: FocusModule = {
  open(ctx) {
    running = startGame(ctx.container, { onEscape: () => ctx.close() });
  },
  close() {
    running?.destroy();
    running = null;
  },
};

export default module;
