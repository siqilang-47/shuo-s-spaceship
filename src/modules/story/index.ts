import * as THREE from 'three';
import { assetUrl, getContent } from '../../content/loadContent';
import { onlyAllow, setBeacon, setHidden, ship } from '../../scene/interaction';
import { findPart } from '../../scene/models';
import { getSave } from '../../state/save';
import { attachMusic, breakMusic, fadeMusic } from '../../state/sound';
import { addDebugButton, DEBUG } from '../../ui/debugPanel';
import { setAutoPopup } from '../computer';
import { isGameCleared } from '../game';
import { currentDeck, onTrackStart } from '../recordshop';
import type { FocusModule } from '../types';
import { playCutscene } from './cutscene';
import { Mood } from './mood';
import { playAlarm, playRing } from './sfx';
import { getStory, saveStory } from './state';
import { alarm, black, caption, danmaku, tip } from './ui';
import { hangUpCasualCall, isCasualCallActive, startCasualCall } from './casualCall';

/**
 * story 模块：买手店小蛙黑化（PRD 4.8）。唱片机每「开始播放一首」计 1：
 *   第 1~3 首    一切如常
 *   第 4 首起    放歌时小蛙电视旁冒小气泡（「音准 +2」…）：开头 1 秒多冒第一个，之后每 2~5 秒一个，越往后越频繁
 *   第 5~11 首   每多一首红一级（红色叠层 + 灯光偏红 + 电视屏幕和小蛙变红、偶尔闪雪花）
 *   裂纹         第 5 / 9 / 12 首各加深一级（story.json 的 cracks）
 *   第 12 首     红到满 → 音乐失真后中断 → 震屏 + 警报音，电视屏幕 4 秒内裂满、夹雪花
 *                → 这一刻读小游戏是否通关（放弃拿到的也算）：
 *     解法 1（通关）  字幕「去电脑前看看吧」，只有电脑能点、一直发光；打开电脑自动弹出一封信 →「继续」
 *                     → 像素过场（五个角色把黑化小蛙关回去）→ 回到左墙，红色 2 秒退去、裂纹消失
 *     解法 2（没通关）字幕「怎么办」，镜头转到右墙 →「……电话？」→「接电话……？」→「接电话！」→ 变粗
 *                     → 全屏红字「接电话！！！」，红色电话震动响铃，只有它能点 → 点了放音频
 *                     → 音频放完画面黑 1.5 秒，淡回来一切恢复
 *   做完以后 story.done，之后放歌不再触发。
 *   红色电话（12/5）：剧情外随时能点，拿起听筒随机放 phone.json 的一段音频（casualCall.ts）；剧情进行中只有解法 2 响铃时能点；
 *   剧情做完后也是放这几段，story.json 的 allowReplay 改 true 才改成重听《声入人心》那一通。
 *
 * 一次性 + 刷新：进度存在全站存档 src/state/save.ts 的 story（刷新后接着算），「重新开始」按钮或，?reset=1 清掉；
 * 剧情进行中刷新，回到警告阶段重新走一遍同一个解法。
 * 调试：?debug=1 时按 K 把计数跳到 11（再放一首就触发）；右下角调试面板也有按钮。
 * 舷窗彩蛋等别的模块：isStoryActive() / onStoryActiveChange() 判断剧情是不是正在进行（进行中不响应）。
 *
 * 文案、阈值、素材路径都在 public/content/story.json。
 */

const TAG = '[黑化剧情]';
const PHONE = 'redphone';
const COMPUTER = 'computer';

interface StoryContent {
  warm: number;
  warn: number;
  tipStart: number;
  tipFirst: number;
  tipMin: number;
  tipMax: number;
  cracks: Array<{ song: number; amount: number }>;
  tips: string[];
  sub: { solution1: string; solution2: string[]; solution2Final: string; calling: string; noAudio: string; tryOther: string; tryOtherSeconds: number };
  letter: { title: string; text: string; button: string };
  cutscene: { video: string };
  phoneAudio: string;
  /** 电话音频的字幕：start / end 是音频里第几秒（end 之后这句一直留着，直到下一句或黑屏） */
  phoneCaptions: Array<{ start: number; end: number; text: string }>;
  /** 电话音频最后几秒慢慢淡出 */
  phoneFadeOut: number;
  /** 电话放完后黑屏停多久（秒） */
  phoneBlack: number;
  /** 电话音频放完时红色还剩多少（0~1）：越大退得越慢，剩下的趁黑屏一起退掉 */
  phoneRedEnd: number;
  /** 满屏弹幕的字 */
  danmaku: string;
  sfx: { alarm: string; ring: string };
  allowReplay: boolean;
}

const str = (v: unknown, d: string) => (typeof v === 'string' && v.trim() ? v : d);
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const strs = (v: unknown, d: string[]) => (Array.isArray(v) && v.some((x) => typeof x === 'string') ? v.filter((x): x is string => typeof x === 'string') : d);

function readContent(): StoryContent {
  let r: Record<string, any> = {};
  try {
    r = (getContent().story as Record<string, any> | null) ?? {};
  } catch {
    // 内容没读好：全用默认
  }
  const warm = Math.max(1, Math.round(num(r.thresholds?.warm, 5)));
  const warn = Math.max(warm + 1, Math.round(num(r.thresholds?.warn, 12)));
  const tipMin = Math.max(0.5, num(r.tips?.minSeconds, 2));
  return {
    warm,
    warn,
    tipStart: Math.max(1, Math.round(num(r.tips?.startAt, 4))),
    tipFirst: Math.max(0.2, num(r.tips?.firstSeconds, 1.2)),
    tipMin,
    tipMax: Math.max(tipMin, num(r.tips?.maxSeconds, 5)),
    cracks: (Array.isArray(r.cracks) ? r.cracks : [
      { song: 5, amount: 0.3 },
      { song: 9, amount: 0.6 },
      { song: 12, amount: 1 },
    ])
      .filter((x: any) => typeof x?.song === 'number' && typeof x?.amount === 'number')
      .map((x: any) => ({ song: x.song, amount: Math.min(1, Math.max(0, x.amount)) })),
    tips: strs(r.tips?.list, ['音准 +3', '情感 −2', '音量降低 5%']),
    sub: {
      solution1: str(r.subtitles?.solution1, '他们好像有话要告诉你，去电脑前看看吧'),
      solution2: strs(r.subtitles?.solution2, ['怎么办', '……电话？', '接电话……？', '接电话！']),
      solution2Final: str(r.subtitles?.solution2Final, '接电话！！！'),
      tryOther: typeof r.subtitles?.tryOther === 'string' ? r.subtitles.tryOther.trim() : '点击右上角重新开始按钮，试试另一个剧情吧',
      tryOtherSeconds: typeof r.subtitles?.tryOtherSeconds === 'number' ? r.subtitles.tryOtherSeconds : 7,
      calling: str(r.subtitles?.calling, '通话中……'),
      noAudio: str(r.subtitles?.noAudio, '（电话那头还没有声音）'),
    },
    letter: {
      title: str(r.letter?.title, '信'),
      text: str(r.letter?.text, 'Hi 我的朋友，你好像遇到了一些麻烦，让我们来帮助你吧！'),
      button: str(r.letter?.button, '继续'),
    },
    cutscene: {
      video: typeof r.cutscene?.video === 'string' ? r.cutscene.video.trim() : '',
    },
    phoneAudio: typeof r.phoneAudio === 'string' ? r.phoneAudio.trim() : '',
    phoneCaptions: (Array.isArray(r.phoneCaptions) ? r.phoneCaptions : [])
      .filter((x: any) => typeof x?.text === 'string' && typeof x?.start === 'number')
      .map((x: any) => ({ start: x.start, end: num(x.end, x.start + 3), text: x.text }))
      .sort((a: { start: number }, b: { start: number }) => a.start - b.start),
    phoneFadeOut: Math.max(0, num(r.phoneEnd?.fadeOutSeconds, 1.2)),
    phoneBlack: Math.max(0, num(r.phoneEnd?.blackSeconds, 3)),
    phoneRedEnd: Math.min(1, Math.max(0, num(r.phoneEnd?.redAtEnd, 0.45))),
    danmaku: str(r.subtitles?.danmaku, '接电话'),
    sfx: { alarm: typeof r.sfx?.alarm === 'string' ? r.sfx.alarm.trim() : '', ring: typeof r.sfx?.ring === 'string' ? r.sfx.ring.trim() : '' },
    allowReplay: r.allowReplay !== false,
  };
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

// ------------------------------------------------------------ 剧情是不是正在进行（给舷窗彩蛋等用）

let active = false;
const activeListeners = new Set<(on: boolean) => void>();

/** 黑化剧情正在进行（第 12 首触发以后、解法走完之前）。舷窗彩蛋这段时间不响应 */
export function isStoryActive(): boolean {
  return active;
}

export function onStoryActiveChange(fn: (on: boolean) => void): () => void {
  activeListeners.add(fn);
  return () => activeListeners.delete(fn);
}

function setActive(on: boolean): void {
  if (active === on) return;
  active = on;
  if (on) hangUpCasualCall(); // 剧情开始：平时的电话马上挂断
  activeListeners.forEach((fn) => fn(on));
}

// ------------------------------------------------------------ 剧情本体

let c: StoryContent = readContent();
let mood: Mood | null = null;
let handset: THREE.Object3D | null = null;
/** 电话机身（正式模型的 phone_body；占位时是整组），响铃时整部轻微震 */
let phoneBody: THREE.Object3D | null = null;
let camera: THREE.Camera | null = null;
/** 电视墙上每块屏幕（小气泡从它们旁边冒出来） */
let tvScreens: THREE.Object3D[] = [];
let tipTimer = 0;
let ringTimer = 0;
let ringFrame = 0;
let waitingPhone = false;
let phoneBusy = false;
/** 满屏弹幕还在时：调用它让弹幕一下子全部消失 */
let stopDanmaku: (() => void) | null = null;
let running = false;

/** 第 count 首对应的红色程度（0~1）：warm 之前 0，warn 时 1 */
function redFor(count: number): number {
  if (count < c.warm) return 0;
  if (count >= c.warn) return 1;
  return (count - c.warm + 1) / (c.warn - c.warm + 1);
}

/** 第 count 首对应的裂纹程度（0~1）：cracks 里 song ≤ count 的最深那一级 */
function crackFor(count: number): number {
  let a = 0;
  for (const k of c.cracks) if (count >= k.song) a = Math.max(a, k.amount);
  return a;
}

function applyLevel(seconds: number): void {
  const count = getStory().count;
  const r = redFor(count);
  mood?.setRed(r, seconds);
  mood?.setFlicker(r > 0);
  mood?.setCrack(crackFor(count), seconds);
}

/** 一首开始放了 */
function onTrack(): void {
  const s = getStory();
  if (s.phase !== 'normal' || running) return;
  const count = s.count + 1;
  saveStory({ count });
  console.info(`${TAG} 第 ${count} 首`);
  if (count >= c.warn) void runWarning(false);
  else {
    applyLevel(2.5);
    scheduleTip(c.tipFirst * 1000);
  }
}

// ---------------------------------------------- 小气泡：第 4 首起放歌时冒，越往后越频繁

function tipDelay(): number {
  const p = Math.min(1, Math.max(0, (getStory().count - c.tipStart) / Math.max(1, c.warn - 1 - c.tipStart)));
  const span = c.tipMax - c.tipMin;
  const lo = c.tipMin + span * 0.5 * (1 - p);
  const hi = c.tipMax - span * 0.7 * p;
  return (lo + Math.random() * Math.max(0, hi - lo)) * 1000;
}

/** 排下一个气泡；delay 不给就按 tipDelay() 随机 */
function scheduleTip(delay?: number): void {
  window.clearTimeout(tipTimer);
  tipTimer = 0;
  const s = getStory();
  if (s.phase !== 'normal' || s.count < c.tipStart) return;
  if (currentDeck()?.state.status !== 'playing') return;
  tipTimer = window.setTimeout(() => {
    if (currentDeck()?.state.status !== 'playing' || getStory().phase !== 'normal') return;
    tip(pickTip(), tipAnchor());
    scheduleTip();
  }, delay ?? tipDelay());
}

let lastTip = '';
function pickTip(): string {
  let t = c.tips[Math.floor(Math.random() * c.tips.length)];
  if (t === lastTip && c.tips.length > 1) t = c.tips[(c.tips.indexOf(t) + 1) % c.tips.length];
  lastTip = t;
  return t;
}

/** 随便挑一台电视屏幕，算出它在屏幕上的位置（看不见就返回 null，气泡改成随机位置） */
function tipAnchor(): { x: number; y: number } | null {
  if (!camera || tvScreens.length === 0) return null;
  const s = tvScreens[Math.floor(Math.random() * tvScreens.length)];
  const box = new THREE.Box3().setFromObject(s);
  if (box.isEmpty()) return null;
  // 屏幕上沿中间偏一点
  const p = new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2);
  p.project(camera);
  if (p.z > 1 || Math.abs(p.x) > 0.92 || p.y > 0.9 || p.y < -0.9) return null;
  return { x: (p.x * 0.5 + 0.5) * window.innerWidth, y: (-p.y * 0.5 + 0.5) * window.innerHeight };
}

// ---------------------------------------------- 第 12 首：警告

async function runWarning(resumed: boolean): Promise<void> {
  if (running) return;
  running = true;
  setActive(true);
  window.clearTimeout(tipTimer);
  const s = getStory();
  // 这一刻决定走哪个解法（放弃拿到的收藏也算通关）；刷新后接着走同一个
  const solution = s.solution ?? (isGameCleared() ? 1 : 2);
  saveStory({ phase: 'warning', solution });
  console.info(`${TAG} 警告！走解法 ${solution}${resumed ? '（刷新后重新开始）' : ''}`);
  onlyAllow([]);
  caption(null);

  if (ship.focusedObject()) await ship.exitFocus();
  const turning = ship.turnTo('left'); // 去看电视墙
  if (resumed) {
    mood?.setRed(1, 0.6);
    await turning;
  } else {
    mood?.setRed(1, 1.2);
    await Promise.all([breakMusic('record', 1.6), turning]);
  }
  await sleep(250);

  // 警报 4 秒：震屏 + 警报音，屏幕裂满、夹雪花
  playAlarm(c.sfx.alarm, 4);
  mood?.setStorm(true);
  mood?.setCrack(Math.max(crackFor(c.warn), crackFor(getStory().count)), 3.8);
  await alarm(4);
  mood?.setStorm(false);
  mood?.setFlicker(true);
  await sleep(600);

  if (solution === 1) solutionOne();
  else void solutionTwo();
}

// ---------------------------------------------- 解法 1：电脑里的信 + 像素过场

function solutionOne(): void {
  caption(c.sub.solution1);
  onlyAllow([COMPUTER]);
  setBeacon(COMPUTER, true);
  setAutoPopup({
    title: c.letter.title,
    className: 'st-popup',
    escToClose: false,
    build(body, close) {
      const wrap = document.createElement('div');
      wrap.className = 'st-letter';
      const p = document.createElement('p');
      p.textContent = c.letter.text;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'st-letter-btn';
      btn.textContent = c.letter.button;
      btn.addEventListener('click', () => {
        close();
        void runCutscene();
      });
      wrap.append(p, btn);
      body.appendChild(wrap);
      btn.focus({ preventScroll: true });
    },
  });
}

async function runCutscene(): Promise<void> {
  setAutoPopup(null);
  setBeacon(COMPUTER, false);
  onlyAllow([]);
  caption(null);
  const layer = document.createElement('div');
  layer.className = 'st-cutscene';
  document.body.appendChild(layer);
  // 过场盖住画面的时候，镜头悄悄退出电脑、转回左墙
  void ship.exitFocus().then(() => ship.turnTo('left'));
  try {
    if (c.cutscene.video) await playMedia(layer, assetUrl(c.cutscene.video));
    else await playCutscene(layer);
  } catch (err) {
    console.error(`${TAG} 过场动画出错了，直接跳到结尾：`, err);
  }
  await ship.exitFocus();
  await ship.turnTo('left');
  layer.classList.add('is-out');
  await sleep(600);
  layer.remove();
  // 红色 2 秒内退去，裂纹消失，小蛙回到屏幕里眨眼
  mood?.setFlicker(false);
  mood?.setRed(0, 2);
  mood?.setCrack(0, 2);
  await sleep(2000);
  finish();
}

/** 过场换成文件时：mp4 放完为止；gif 放 18 秒 */
function playMedia(parent: HTMLElement, url: string): Promise<void> {
  return new Promise((resolve) => {
    if (/\.gif$/i.test(url)) {
      const img = document.createElement('img');
      img.src = url;
      img.alt = '过场动画';
      parent.appendChild(img);
      window.setTimeout(resolve, 18000);
      return;
    }
    const v = document.createElement('video');
    v.src = url;
    v.playsInline = true;
    parent.appendChild(v);
    const detach = attachMusic('story-cutscene', v);
    const done = () => {
      detach();
      resolve();
    };
    v.addEventListener('ended', done, { once: true });
    v.addEventListener('error', () => {
      console.warn(`${TAG} 过场视频读不到：${url}`);
      done();
    });
    void v.play().catch(done);
  });
}

// ---------------------------------------------- 解法 2：红色电话

async function solutionTwo(): Promise<void> {
  onlyAllow([]);
  const [first, ...rest] = c.sub.solution2;
  caption(first);
  await sleep(1200);
  await ship.turnTo('right');
  for (const line of rest) {
    await sleep(1500);
    caption(line);
  }
  await sleep(3000);
  caption(rest.at(-1) ?? first, { bold: true });
  await sleep(1000);
  startRinging();
  // 满屏「接电话」弹幕从左往右飘，一直不停，直到点了红色电话才一下子全部消失（弹幕不挡鼠标）
  stopDanmaku = danmaku(c.danmaku);
  caption(c.sub.solution2Final, { bold: true, alarm: true });
  onlyAllow([PHONE]);
  setBeacon(PHONE, true);
  waitingPhone = true;
}

function startRinging(): void {
  stopRinging();
  const ring = () => {
    playRing(c.sfx.ring);
    ringTimer = window.setTimeout(ring, 2600);
  };
  ring();
  // 响铃的那 1 秒：听筒在钩子上快速抖 + 整部电话轻微震；停的时候不动
  const hBase = handset ? { y: handset.position.y, rz: handset.rotation.z } : null;
  const bBase = phoneBody ? { p: phoneBody.position.clone(), r: phoneBody.rotation.clone() } : null;
  const start = performance.now();
  const shake = (now: number) => {
    ringFrame = requestAnimationFrame(shake);
    const t = ((now - start) / 1000) % 2.6;
    const on = t < 0.4 || (t > 0.6 && t < 1.0);
    if (handset && hBase) {
      handset.position.y = hBase.y + (on ? Math.abs(Math.sin(now / 14)) * 0.01 : 0);
      handset.rotation.z = hBase.rz + (on ? Math.sin(now / 16) * 0.09 : 0);
    }
    if (phoneBody && bBase) {
      phoneBody.position.x = bBase.p.x + (on ? Math.sin(now / 9) * 0.0018 : 0);
      phoneBody.position.y = bBase.p.y + (on ? Math.sin(now / 11) * 0.0012 : 0);
      phoneBody.rotation.y = bBase.r.y + (on ? Math.sin(now / 13) * 0.012 : 0);
    }
  };
  if (handset) handset.userData.storyBase = hBase;
  if (phoneBody) phoneBody.userData.storyBase = bBase;
  ringFrame = requestAnimationFrame(shake);
}

function stopRinging(): void {
  window.clearTimeout(ringTimer);
  cancelAnimationFrame(ringFrame);
  const hb = handset?.userData.storyBase as { y: number; rz: number } | undefined;
  if (handset && hb) {
    handset.position.y = hb.y;
    handset.rotation.z = hb.rz;
  }
  const bb = phoneBody?.userData.storyBase as { p: THREE.Vector3; r: THREE.Euler } | undefined;
  if (phoneBody && bb) {
    phoneBody.position.copy(bb.p);
    phoneBody.rotation.copy(bb.r);
  }
}

/** 接电话：听筒从钩子上拿起来一点（往上 + 往房间里），lift = false 放回去 */
function liftHandset(lift: boolean): Promise<void> {
  const h = handset;
  if (!h?.parent) return Promise.resolve();
  h.userData.hookPos ??= h.position.clone();
  const hook = h.userData.hookPos as THREE.Vector3;
  let to = hook;
  if (lift) {
    // 在世界坐标里算：往上 6 厘米、离墙 5 厘米（朝房间中心），再换回听筒父物体的坐标
    const world = h.parent.localToWorld(hook.clone());
    const inward = new THREE.Vector3(-world.x, 0, -world.z).normalize();
    world.add(new THREE.Vector3(0, 0.06, 0)).addScaledVector(inward, 0.05);
    to = h.parent.worldToLocal(world);
  }
  return new Promise((resolve) => {
    const from = h.position.clone();
    const t0 = performance.now();
    const dur = lift ? 450 : 350;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      const e = lift ? 1 - (1 - k) ** 3 : k * k;
      h.position.lerpVectors(from, to, e);
      if (k < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

/**
 * 放电话里的音频（《声入人心》自我介绍）；放完 resolve。还没放音频文件时提示 4 秒。
 * 一边放一边按 phoneCaptions 出字幕；最后 phoneFadeOut 秒慢慢淡出。
 * fadeRed = 剧情里接的这一通：红色跟着音频慢慢退去（放完时刚好退完）。
 */
function playPhone(fadeRed: boolean): Promise<void> {
  if (!c.phoneAudio) {
    caption(c.sub.noAudio);
    console.warn(`${TAG} story.json 的 phoneAudio 还是空的：电话接起来没有声音`);
    if (fadeRed) mood?.setRed(0, 4);
    return sleep(4000);
  }
  return new Promise((resolve) => {
    const a = new Audio(assetUrl(c.phoneAudio));
    const detach = attachMusic('story-phone', a);
    let frame = 0;
    let started = false;
    let fading = false;
    let shown = '';
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(frame);
      detach();
      resolve();
    };
    // 每一帧看音频放到第几秒：换字幕、到结尾开始淡出
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const t = a.currentTime;
      const dur = Number.isFinite(a.duration) ? a.duration : 0;
      if (!started && t > 0 && dur) {
        started = true;
        // 红色从现在起慢慢退：音频放完时还剩 phoneRedEnd（12/4 用户要退得慢一点），剩下的趁黑屏退掉
        if (fadeRed) mood?.setRed(c.phoneRedEnd, Math.max(1, dur - t));
      }
      let line = c.sub.calling;
      for (const cap of c.phoneCaptions) if (t >= cap.start) line = cap.text;
      if (line !== shown) {
        shown = line;
        caption(line);
      }
      if (!fading && dur && c.phoneFadeOut > 0 && t >= dur - c.phoneFadeOut) {
        fading = true;
        void fadeMusic('story-phone', 0, Math.max(0.1, dur - t));
      }
    };
    frame = requestAnimationFrame(tick);
    a.addEventListener('ended', done, { once: true });
    a.addEventListener('error', () => {
      console.warn(`${TAG} 电话音频读不到或格式不支持：${c.phoneAudio}（请用 mp3）`);
      cancelAnimationFrame(frame);
      caption(c.sub.noAudio);
      if (fadeRed) mood?.setRed(0, 3);
      window.setTimeout(done, 3000);
    });
    void a.play().catch(() => {
      if (fadeRed) mood?.setRed(0, 3);
      window.setTimeout(done, 3000);
    });
  });
}

async function answerPhone(): Promise<void> {
  waitingPhone = false;
  phoneBusy = true;
  stopRinging();
  // 弹幕和「接电话！！！」字幕一下子全部消失
  stopDanmaku?.();
  stopDanmaku = null;
  caption(null);
  setBeacon(PHONE, false);
  onlyAllow([]);
  mood?.setFlicker(false);
  await liftHandset(true);
  caption(c.sub.calling);
  await playPhone(true);
  void liftHandset(false);
  // 画面黑 phoneBlack 秒（默认 3 秒，比解法 1 的结尾停得久），淡回来时一切恢复（镜头趁黑转回左墙，看得到小蛙好了）
  await black(true, 0.8);
  caption(null);
  mood?.setRed(0, 0);
  mood?.setCrack(0);
  void ship.turnTo('left');
  await sleep(c.phoneBlack * 1000);
  await black(false, 1.2);
  phoneBusy = false;
  finish();
}

function finish(): void {
  stopDanmaku?.();
  stopDanmaku = null;
  saveStory({ phase: 'done' });
  onlyAllow(null);
  setBeacon(COMPUTER, false);
  setBeacon(PHONE, false);
  setHidden(PHONE, false);
  caption(null);
  running = false;
  setActive(false);
  console.info(`${TAG} 剧情完成。之后放歌不再触发（?reset=1 可以重来）`);
  suggestOther();
}

/**
 * 剧情走完：另一条线还没走过（看成就存档：解法 1 = 我想活很多次，解法 2 = 电话那头）就提示去重新开始试试。
 * 成就「重新开始」不清，所以两条都走过以后不再提示。文字在 story.json 的 subtitles.tryOther。
 */
function suggestOther(): void {
  const s = getStory();
  if (!c.sub.tryOther || !s.solution) return;
  const other = s.solution === 1 ? 'phone-call' : 'live-again';
  if (other in getSave().achievements.unlocked) return;
  window.setTimeout(() => {
    if (isStoryActive()) return;
    caption(c.sub.tryOther);
    window.setTimeout(() => caption(null), Math.max(2, c.sub.tryOtherSeconds) * 1000);
  }, 800);
}

// ---------------------------------------------- 调试

function debugJump(): void {
  const s = getStory();
  if (s.phase !== 'normal') {
    console.info(`${TAG} 剧情已经${s.phase === 'done' ? '做完了' : '在进行中'}，K 不起作用（网址加 ?reset=1 重来）`);
    return;
  }
  saveStory({ count: c.warn - 1 });
  applyLevel(1.2);
  caption(`调试：计数跳到 ${c.warn - 1}，再放一首就触发`);
  window.setTimeout(() => caption(null), 2200);
}

// ------------------------------------------------------------ 模块

const module: FocusModule = {
  attach({ objects, camera: cam }) {
    c = readContent();
    camera = cam;
    const tv = objects.find((o) => o.def.id === 'tvwall');
    tvScreens = [];
    tv?.group.traverse((o) => {
      if (!/^screen_/i.test(o.name)) return;
      for (let p = o.parent; p; p = p.parent) if (tvScreens.includes(p)) return;
      tvScreens.push(o);
    });
    let root: THREE.Object3D | null = objects[0]?.group ?? null;
    while (root?.parent) root = root.parent;
    mood = new Mood(root);
    const phone = objects.find((o) => o.def.id === PHONE);
    if (!phone) console.warn(`${TAG} objects.ts 里找不到红色电话（${PHONE}），解法 2 没法点电话`);
    handset = (phone?.model && findPart(phone.model, 'handset')) || (phone?.group.getObjectByName('handset') ?? null);
    phoneBody = (phone?.model && findPart(phone.model, 'phone_body')) || (phone?.group ?? null);

    const s = getStory();
    // 红色电话平时也能点（随机放一段 phone.json 的音频）；剧情进行中由 onlyAllow 管
    setHidden(PHONE, false);
    if (s.phase === 'normal') applyLevel(0);
    if (s.phase === 'warning') {
      // 剧情进行中刷新了：回到警告阶段重新开始解法
      mood.setRed(1, 0);
      window.setTimeout(() => void runWarning(true), 1500);
    }

    onTrackStart(() => onTrack());
    // 暂停 / 继续：小提示跟着停 / 开始
    currentDeck()?.onChange((d) => {
      if (d.status === 'playing' && !tipTimer) scheduleTip(c.tipFirst * 1000);
      else {
        window.clearTimeout(tipTimer);
        tipTimer = 0;
      }
    });

    if (DEBUG) {
      window.addEventListener('keydown', (e) => {
        if ((e.key === 'k' || e.key === 'K') && !e.repeat && !(e.target instanceof HTMLTextAreaElement) && !(e.target instanceof HTMLInputElement)) debugJump();
      });
      addDebugButton('黑化剧情', () => `计数：${getStory().count}（${getStory().phase}）· K 跳到 ${c.warn - 1}`, () => debugJump());
    }
  },
  // 红色电话标了 noFocus：点了不推镜头，只走 tap()
  open() {},
  close() {},
  tap(objectId) {
    if (objectId !== PHONE) return;
    if (waitingPhone) void answerPhone();
    else if (isStoryActive() || phoneBusy) return;
    else if (getStory().phase === 'done' && c.allowReplay) {
      phoneBusy = true;
      void liftHandset(true)
        .then(() => playPhone(false))
        .then(() => liftHandset(false))
        .then(() => {
          phoneBusy = false;
          caption(null);
        });
    } else if (isCasualCallActive()) hangUpCasualCall();
    else startCasualCall(liftHandset);
  },
};

export default module;
