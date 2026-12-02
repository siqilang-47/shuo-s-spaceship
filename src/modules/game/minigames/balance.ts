import placeholderGame from './placeholder';
import type { MiniGameFactory } from './types';

/**
 * 第 1 关（1900）平衡木：暴风雨中随机左右摆动，用 ← → 纠正，倾斜角不超过界限坚持 10 秒
 *
 * 现在先用占位（按操作键算成功，按 F 算失败）。
 * 做真玩法时：把下面这一行换成自己写的函数，按 ./types.ts 的约定来——
 * 收到 host 以后在 host.root 里画游戏，用 host.input 读按键，赢了调用 host.finish(true)，输了 host.finish(false)，
 * 返回 { destroy() { …停掉计时器和动画… } }。其他文件都不用改。
 */
const play: MiniGameFactory = placeholderGame;

export default play;
