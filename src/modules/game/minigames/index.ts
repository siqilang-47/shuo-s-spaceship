import archery from './archery';
import balance from './balance';
import blocks from './blocks';
import jump from './jump';
import placeholderGame from './placeholder';
import rhythm from './rhythm';
import type { MiniGameFactory } from './types';

/**
 * 小游戏总表：game.json 里每关 minigame.type 写的名字 → 对应文件里的小游戏。
 * 一关一关换成真玩法时只改那一关自己的文件（比如平衡木改 balance.ts），这里不用动。
 * 写了没有的 type，就用占位小游戏。
 */
const MINIGAMES: Record<string, MiniGameFactory> = { balance, jump, rhythm, archery, blocks };

export function miniGameFor(type: string): MiniGameFactory {
  const game = MINIGAMES[type];
  if (!game) console.warn(`[小游戏] game.json 里的小游戏种类「${type}」没有对应的文件，先用占位。`);
  return game ?? placeholderGame;
}

export type { MiniGame, MiniGameFactory, MiniGameHost } from './types';
