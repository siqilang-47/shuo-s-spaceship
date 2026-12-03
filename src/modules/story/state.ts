/**
 * 黑化剧情的存档（localStorage 的 shuo.story，刷新后延续；网址加 ?reset=1 清掉）。
 *   count     唱片机一共「开始播放」了几首
 *   phase     normal 平时（包括变红阶段） / warning 第 12 首已经触发，正在走解法 / done 做完了
 *   solution  触发那一刻决定的解法：1 = 小游戏已通关，2 = 没通关（刷新后接着走同一个）
 */
export type StoryPhase = 'normal' | 'warning' | 'done';

export interface StoryState {
  count: number;
  phase: StoryPhase;
  solution: 1 | 2 | null;
}

const KEY = 'shuo.story';
const TAG = '[黑化剧情]';

if (new URLSearchParams(location.search).get('reset') === '1') {
  try {
    localStorage.removeItem(KEY);
    console.info(`${TAG} 网址带了 ?reset=1，剧情从头开始`);
  } catch {
    // 浏览器不让用存储
  }
}

function read(): StoryState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<StoryState> | null;
    if (raw && typeof raw === 'object') {
      return {
        count: typeof raw.count === 'number' && raw.count >= 0 ? Math.floor(raw.count) : 0,
        phase: raw.phase === 'warning' || raw.phase === 'done' ? raw.phase : 'normal',
        solution: raw.solution === 1 || raw.solution === 2 ? raw.solution : null,
      };
    }
  } catch {
    // 存档坏了：从头开始
  }
  return { count: 0, phase: 'normal', solution: null };
}

let state = read();

export function getStory(): Readonly<StoryState> {
  return state;
}

export function saveStory(patch: Partial<StoryState>): void {
  state = { ...state, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // 浏览器不让存：这次有效
  }
}
