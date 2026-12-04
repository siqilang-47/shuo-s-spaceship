/**
 * 黑化剧情的存档（全站存档 src/state/save.ts 的 story，刷新后延续；「重新开始」按钮会清掉）。
 *   count     唱片机一共「开始播放」了几首（红色等级、裂纹都由它算出来，不单独存）
 *   phase     normal 平时（包括变红阶段） / warning 第 12 首已经触发，正在走解法 / done 做完了
 *   solution  触发那一刻决定的解法：1 = 小游戏已通关，2 = 没通关（刷新后接着走同一个）
 */
import { commitSave, getSave, type SaveData, type StoryPhase } from '../../state/save';

export type { StoryPhase };
export type StoryState = SaveData['story'];

export function getStory(): Readonly<StoryState> {
  return getSave().story;
}

export function saveStory(patch: Partial<StoryState>): void {
  getSave().story = { ...getSave().story, ...patch };
  commitSave();
}
