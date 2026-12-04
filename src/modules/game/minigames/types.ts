import type { GameUi, Level } from '../content';
import type { GameInput } from '../input';

/**
 * 每一关的小游戏都按这个约定来写，这样一关一关换成真玩法时，别的地方都不用动。
 *
 * 游戏主体（game.ts）在玩家选了「好啊」以后，会：
 *   1. 在游戏画面上盖一个小窗口（root），把这一关的信息（level）、按键（input）交给小游戏
 *   2. 等小游戏自己判断输赢，调用 finish(true) 成功 / finish(false) 失败
 *   3. 关掉小窗口时调用小游戏返回的 destroy()，停掉计时器、动画
 * 成功以后发奖励、失败以后「再来一次 / 退出」都由游戏主体负责，小游戏不用管。
 */
export interface MiniGameHost {
  /** 小游戏的地盘：一个空的小窗口（HTML 元素），可以往里放 <canvas> 或者按钮 */
  root: HTMLElement;
  /** 这一关的信息：角色、玩法名字、规则文字（game.json 里的 minigame）等 */
  level: Level;
  /** 界面固定文字 */
  ui: GameUi;
  /** 主角像素图的路径（game.json 的 player；空 = 色块小人），用 paint.ts 的 drawPlayer 画 */
  player: string;
  /** 按键：input.held.left / right 是不是按着；input.on(key => …) 有按键按下时通知 */
  input: GameInput;
  /** 小游戏结束：true 成功，false 失败（只算第一次调用） */
  finish(success: boolean): void;
}

export interface MiniGame {
  /** 关掉小游戏时调用：停计时器、停动画、取消按键监听 */
  destroy(): void;
  /**
   * 玩家点了「放弃」：画面停在这一刻，不再动、不再响应按键、停掉声音（之后会被 destroy）。
   * 用 kit.ts 的 runMiniGame 写的小游戏自动就有；自己从头写的小游戏可以不实现（主体会把按键全部拦住）。
   */
  pause?(): void;
  /** 暂停后又接着玩（「放弃」确认框里点了「再想想」）。kit 写的自动就有 */
  resume?(): void;
}

/** 每个小游戏文件默认导出一个这样的函数 */
export type MiniGameFactory = (host: MiniGameHost) => MiniGame;
