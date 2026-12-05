import { assetUrl, getContent } from '../../content/loadContent';
import { playEffect, type Effect } from '../../state/sound';

/**
 * 红色电话「平时」的通话（12/5）：剧情外点电话 → 听筒拿起来一点 → 随机放 phone.json 里的一段音频
 * （不连续两次放同一段）→ 屏幕下方小小的「通话中」+「挂断」按钮 → 放完或点挂断，听筒放回去。
 * 走声音管家的短音效（playEffect）：放的时候背景音乐 / 唱片自动压低让位，跟着静音开关。
 * 加第三段：public/content/phone.json 的 clips 里加一行 { "src": "assets/audio/phone/xxx.mp3" }。
 * 剧情里的那一通（响铃、《声入人心》）不归这里管，在 index.ts 的 answerPhone。
 */
const TAG = '[红色电话]';

interface PhoneConfig {
  enabled: boolean;
  clips: string[];
  volume: number;
  calling: string;
  hangUp: string;
}

function readConfig(): PhoneConfig {
  const d: PhoneConfig = { enabled: true, clips: [], volume: 1, calling: '通话中', hangUp: '挂断' };
  try {
    const r = (getContent() as Record<string, unknown>).phone as Record<string, unknown> | null;
    if (!r) return d;
    const clips = Array.isArray(r.clips)
      ? r.clips.map((x) => (x && typeof x === 'object' ? (x as { src?: unknown }).src : x)).filter((s): s is string => typeof s === 'string' && !!s.trim())
      : [];
    const ui = (r.ui ?? {}) as Record<string, unknown>;
    return {
      enabled: r.enabled !== false,
      clips,
      volume: typeof r.volume === 'number' ? Math.min(1, Math.max(0, r.volume)) : 1,
      calling: typeof ui.calling === 'string' ? ui.calling : d.calling,
      hangUp: typeof ui.hangUp === 'string' ? ui.hangUp : d.hangUp,
    };
  } catch {
    return d;
  }
}

let last = -1;
let current: { effect: Effect | null; hang: () => void } | null = null;

/** 现在是不是正在打（平时那种） */
export function isCasualCallActive(): boolean {
  return current !== null;
}

/** 挂断（剧情开始时也调用） */
export function hangUpCasualCall(): void {
  current?.hang();
}

/**
 * 打一通。lift(true/false) = 拿起 / 放回听筒（index.ts 的 liftHandset）。
 * 返回 false = 没打（关掉了、没有音频）。
 */
export function startCasualCall(lift: (up: boolean) => Promise<void>): boolean {
  if (current) return false;
  const c = readConfig();
  if (!c.enabled || !c.clips.length) {
    if (!c.clips.length) console.info(`${TAG} phone.json 的 clips 是空的，平时点电话没有声音`);
    return false;
  }
  // 随机挑一段，和上一次不一样（只有一段时就放那一段）
  let i = Math.floor(Math.random() * c.clips.length);
  if (c.clips.length > 1 && i === last) i = (i + 1 + Math.floor(Math.random() * (c.clips.length - 1))) % c.clips.length;
  last = i;

  const bar = document.createElement('div');
  bar.className = 'phone-call';
  bar.setAttribute('role', 'status');
  const dot = document.createElement('span');
  dot.className = 'phone-call-dot';
  const label = document.createElement('span');
  label.textContent = c.calling;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'phone-call-hang';
  btn.textContent = c.hangUp;
  bar.append(dot, label, btn);
  document.body.appendChild(bar);
  requestAnimationFrame(() => bar.classList.add('on'));

  let ended = false;
  const call = {
    effect: null as Effect | null,
    hang: () => {
      if (ended) return;
      ended = true;
      call.effect?.stop();
      bar.classList.remove('on');
      window.setTimeout(() => bar.remove(), 300);
      void lift(false).then(() => {
        if (current === call) current = null;
      });
    },
  };
  current = call;
  btn.addEventListener('click', () => call.hang());

  void lift(true).then(() => {
    if (ended) return;
    call.effect = playEffect(assetUrl(c.clips[i]), { volume: c.volume });
    void call.effect.done.then(() => call.hang());
  });
  console.info(`${TAG} 平时的电话：放第 ${i + 1} 段（${c.clips[i]}）`);
  return true;
}
