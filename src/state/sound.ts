import { getAudioContext } from '../audio';
import { commitSave, getSave } from './save';

/**
 * 全站声音管家：网站里所有会出声的东西都通过它来放。
 *
 * 声音分三类：
 *   背景音乐（BGM）：登船后 2 秒淡入、一直循环。有别的音乐在响时自动淡出暂停，那边停了再淡入回来。
 *   音乐（长的）：黑胶唱片、电脑视频，以后的生日歌……
 *     → 同一时间只能有一个在响：一个开始放，其他的自动暂停。
 *   短音效：小蛙语音，以后的烟花、小游戏音效……
 *     → 可以和音乐叠在一起。响的时候音乐（和 BGM）自动降到 30% 音量，说完再慢慢恢复。
 * 另外有一个总开关「静音」（右上角的小喇叭），状态存在浏览器里，下次打开还记得。
 *
 * 用法：
 *   // 音乐：把 <audio> / <video> 交给管家，之后照常 play() / pause() 就行
 *   const detach = sound.attachMusic('record', audioElement);
 *   detach(); // 不用了（比如关掉播放窗口）时取消登记
 *
 *   // 短音效：给一个素材地址
 *   sound.playEffect(assetUrl('assets/audio/frog-1.mp3'));
 *   sound.playEffect(url, { duck: false }); // 不需要压低音乐（比如很密的烟花声）
 *
 *   // 背景音乐（main.ts 登船时调用）
 *   sound.startBgm(assetUrl('assets/audio/bgm.mp3'), 0.35);
 *
 *   // 场景音乐（小游戏每关的 BGM）：代替网站背景音乐循环播放；有别的音乐响（比如音游的歌）时降到 30%，不暂停
 *   sound.playSceneMusic(assetUrl('assets/audio/game/level-1.mp3'), 0.5);
 *   sound.stopSceneMusic(); // 淡出，网站背景音乐回来
 */

/** 短音效响的时候，音乐降到多少音量（0.3 = 30%） */
const DUCK_LEVEL = 0.3;
/** 压低 / 恢复音乐用多久（秒），太快会听起来“咔”一下 */
const DUCK_FADE = 0.25;
/** 背景音乐：登船时淡入多久；被别的音乐顶掉时淡出多久；那边停了以后等多久再回来（秒） */
const BGM_FADE_IN = 2;
const BGM_FADE_OUT = 0.8;
const BGM_RETURN_DELAY = 1.2;
const TAG = '[声音]';

interface Track {
  id: string;
  kind: 'music' | 'bgm' | 'scene';
  el: HTMLMediaElement;
  /** 网页音频通道里的音量旋钮；拿不到时退回去直接改 el.volume */
  gain: GainNode | null;
  /** 这一轨本身的音量（BGM 是 audio.json 里的 volume，音乐是 1） */
  base: number;
  /** 淡入淡出到哪了（0~1） */
  fade: number;
  fadeFrame: number;
}

const tracks = new Map<string, Track>();
/** 每个 <audio>/<video> 只能接一次音频通道，接过的记下来重复用 */
const routed = new WeakMap<HTMLMediaElement, GainNode>();
/** 每段音乐的“音量表”（量现在有多响，小蛙跟着节拍跳、喇叭跟着弹用） */
const meters = new WeakMap<HTMLMediaElement, { node: AnalyserNode; buf: Float32Array<ArrayBuffer> }>();
const effects = new Set<HTMLAudioElement>();
const muteListeners = new Set<(muted: boolean) => void>();
let ducks = 0;
let duckLevel = 1;
let duckFrame = 0;
let muted = readMuted();
let bgm: Track | null = null;
let bgmTimer = 0;
/** 场景音乐（小游戏关卡 BGM）：在的时候网站背景音乐不回来 */
let scene: Track | null = null;
let sceneTimer = 0;
/** 场景音乐淡入 / 淡出多久（秒） */
const SCENE_FADE = 1;

// ------------------------------------------------------------ 音乐

/**
 * 登记一段音乐（<audio> 或 <video>）。它一开始播放，其他音乐就自动暂停，背景音乐淡出。
 * 返回“取消登记”的函数。
 */
export function attachMusic(id: string, el: HTMLMediaElement): () => void {
  const old = tracks.get(id);
  if (old) unlisten(old.el);
  const t: Track = { id, kind: 'music', el, gain: route(el), base: 1, fade: 1, fadeFrame: 0 };
  tracks.set(id, t);
  el.dataset.soundId = id;
  el.addEventListener('play', onMusicPlay);
  el.addEventListener('pause', onMusicStop);
  el.addEventListener('ended', onMusicStop);
  apply(t);
  return () => {
    unlisten(el);
    if (tracks.get(id) === t) tracks.delete(id);
    onMusicStop();
  };
}

/** 暂停所有音乐（除了 except 这一个） */
export function pauseMusic(except?: string): void {
  for (const t of tracks.values()) {
    if (t.kind !== 'music' || t.id === except || t.el.paused) continue;
    try {
      t.el.pause();
    } catch (err) {
      console.warn(`${TAG} 暂停「${t.id}」时出错：`, err);
    }
  }
}

/** 现在有没有音乐在响（不算背景音乐） */
export function isMusicPlaying(): boolean {
  for (const t of tracks.values()) if (t.kind === 'music' && !t.el.paused && !t.el.ended) return true;
  return false;
}

/**
 * 某段音乐（attachMusic 时的 id，比如 'record'）现在有多响：0 = 没声音，1 左右 = 很响。
 * 量的是音乐本身（不受静音、压低影响），没在放时是 0。
 * 音频通道没接上（少数浏览器）时返回 null：这时没法量，调用的地方自己按固定节奏模拟。
 */
export function musicLevel(id: string): number | null {
  const t = tracks.get(id);
  if (!t) return 0;
  const m = meters.get(t.el);
  if (!m) return null;
  if (t.el.paused || t.el.ended) return 0;
  m.node.getFloatTimeDomainData(m.buf);
  let sum = 0;
  for (let i = 0; i < m.buf.length; i++) sum += m.buf[i] * m.buf[i];
  // 均方根音量，乘一点让一般流行歌落在 0.3~1 之间
  return Math.min(1.5, Math.sqrt(sum / m.buf.length) * 3);
}

/** 调试用：现在每一轨的状态（在控制台看：(await import('/src/state/sound.ts')).soundStatus()） */
export function soundStatus(): Record<string, { playing: boolean; volume: number }> {
  const out: Record<string, { playing: boolean; volume: number }> = {};
  for (const t of tracks.values()) {
    out[t.id] = { playing: !t.el.paused && !t.el.ended, volume: Number((muted ? 0 : t.base * t.fade * duckLevel).toFixed(2)) };
  }
  return out;
}

/**
 * 让一段正在放的音乐「坏掉」：音调往下掉、一卡一卡（失真），seconds 秒后停住（黑化剧情第 12 首用）。
 * 停住时 resolve；之后这段音乐的速度、音调都恢复正常（下次放就是好的）。没在放就马上 resolve。
 */
export function breakMusic(id: string, seconds = 1.6): Promise<void> {
  const t = tracks.get(id);
  if (!t || t.el.paused || t.el.ended) return Promise.resolve();
  const el = t.el as HTMLMediaElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean };
  el.preservesPitch = false; // 变慢时音调跟着降（磁带卡住的感觉）
  el.webkitPreservesPitch = false;
  cancelAnimationFrame(t.fadeFrame);
  return new Promise((resolve) => {
    const start = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / (seconds * 1000));
      // 越来越慢，带一点忽快忽慢的晃动
      const wobble = Math.sin(now / 45) * 0.08 * k;
      try {
        el.playbackRate = Math.max(0.3, 1 - 0.6 * k + wobble);
      } catch {
        // 少数浏览器不让改速度，只做卡顿
      }
      // 后半段一卡一卡：音量忽有忽无
      t.fade = k < 0.35 ? 1 : Math.floor(now / 70) % 3 === 0 ? 0.15 : 1 - k * 0.5;
      apply(t);
      if (k < 1) {
        t.fadeFrame = requestAnimationFrame(step);
        return;
      }
      el.pause();
      el.playbackRate = 1;
      el.preservesPitch = true;
      el.webkitPreservesPitch = true;
      t.fade = 1;
      apply(t);
      resolve();
    };
    t.fadeFrame = requestAnimationFrame(step);
  });
}

/**
 * 把一段登记过的音乐（attachMusic 的 id）在 seconds 秒内淡到 to（0~1，1 = 原音量）。
 * 比如电话音频结尾慢慢淡出。淡完 resolve；没登记过就马上 resolve。
 */
export function fadeMusic(id: string, to: number, seconds: number): Promise<void> {
  const t = tracks.get(id);
  if (!t || t.kind !== 'music') return Promise.resolve();
  return new Promise((resolve) => fadeTrack(t, clamp01(to), Math.max(0.01, seconds), resolve));
}

// ------------------------------------------------------------ 背景音乐

/**
 * 开始放背景音乐：循环播放，2 秒淡入。有别的音乐在响时先不出声，等那边停了再淡入。
 * url 为空（audio.json 里 bgm.src 没填）时什么都不做。
 */
export function startBgm(url: string, volume = 0.35): void {
  if (!url || bgm) return;
  const el = new Audio(url);
  el.loop = true;
  el.preload = 'auto';
  el.addEventListener('error', () => console.warn(`${TAG} 背景音乐读不到或格式不支持：${url}（请用 mp3）`), { once: true });
  bgm = { id: 'bgm', kind: 'bgm', el, gain: route(el), base: clamp01(volume), fade: 0, fadeFrame: 0 };
  tracks.set('bgm', bgm);
  apply(bgm);
  if (!isMusicPlaying()) bgmIn();
}

function bgmIn(): void {
  const t = bgm;
  if (!t || scene) return; // 小游戏关卡 BGM 在放时网站背景音乐不回来
  window.clearTimeout(bgmTimer);
  const p = t.el.play();
  p?.catch((err) => {
    if ((err as DOMException)?.name === 'AbortError') return;
    // 浏览器没让自动出声（少数手机浏览器）：等用户下一次点屏幕再开始
    console.info(`${TAG} 背景音乐要等你点一下屏幕才能开始：`, err);
    window.addEventListener('pointerdown', () => !isMusicPlaying() && bgmIn(), { once: true });
  });
  fadeTrack(t, 1, BGM_FADE_IN);
}

function bgmOut(): void {
  const t = bgm;
  if (!t) return;
  window.clearTimeout(bgmTimer);
  fadeTrack(t, 0, BGM_FADE_OUT, () => t.el.pause());
}

function onMusicPlay(this: HTMLMediaElement): void {
  // 有的浏览器网页音频通道会“睡着”，开始放音乐时顺手叫醒
  void getAudioContext()?.resume().catch(() => {});
  pauseMusic(this.dataset.soundId);
  bgmOut();
  // 关卡 BGM 不暂停，降到 30% 给这段音乐让位（音游的歌、唱片……）
  if (scene) {
    window.clearTimeout(sceneTimer);
    fadeTrack(scene, DUCK_LEVEL, 0.4);
  }
}

function onMusicStop(): void {
  const sc = scene;
  if (sc) {
    window.clearTimeout(sceneTimer);
    sceneTimer = window.setTimeout(() => {
      if (scene === sc && !isMusicPlaying()) fadeTrack(sc, 1, 0.6);
    }, 300);
  }
  if (!bgm) return;
  window.clearTimeout(bgmTimer);
  // 等一小会儿再判断：换歌时会先停一下再放，别让背景音乐冒一下头
  bgmTimer = window.setTimeout(() => {
    if (!isMusicPlaying()) bgmIn();
  }, BGM_RETURN_DELAY * 1000);
}

function unlisten(el: HTMLMediaElement): void {
  el.removeEventListener('play', onMusicPlay);
  el.removeEventListener('pause', onMusicStop);
  el.removeEventListener('ended', onMusicStop);
}

// ------------------------------------------------------------ 场景音乐（小游戏关卡 BGM）

/**
 * 开始循环放一段场景音乐（代替网站背景音乐）：背景音乐淡出，这段淡入。
 * 跟着静音开关、短音效响时一样压低；有别的音乐（attachMusic 登记的）在响时降到 30%，不暂停。
 * 已经在放同一首就什么都不做。音频这时才开始下载（不进加载进度条）。
 */
export function playSceneMusic(url: string, volume = 0.5): void {
  if (!url) return;
  if (scene && scene.el.dataset.src === url) {
    scene.base = clamp01(volume);
    if (scene.el.paused) void scene.el.play().catch(() => {});
    fadeTrack(scene, isMusicPlaying() ? DUCK_LEVEL : 1, SCENE_FADE);
    return;
  }
  stopSceneMusic(0.4);
  const el = new Audio(url);
  el.loop = true;
  el.preload = 'auto';
  el.dataset.src = url;
  el.addEventListener('error', () => console.warn(`${TAG} 场景音乐读不到或格式不支持：${url}（请用 mp3）`), { once: true });
  const t: Track = { id: 'scene', kind: 'scene', el, gain: route(el), base: clamp01(volume), fade: 0, fadeFrame: 0 };
  scene = t;
  tracks.set('scene', t);
  apply(t);
  bgmOut();
  el.play().catch((err) => {
    if ((err as DOMException)?.name === 'AbortError') return;
    console.info(`${TAG} 场景音乐要等你点一下屏幕才能开始：`, err);
    window.addEventListener('pointerdown', () => scene === t && void t.el.play().catch(() => {}), { once: true });
  });
  fadeTrack(t, isMusicPlaying() ? DUCK_LEVEL : 1, SCENE_FADE);
}

/** 场景音乐在 seconds 秒内淡出并停掉，之后网站背景音乐回来（没有别的音乐在响时） */
export function stopSceneMusic(seconds = SCENE_FADE): void {
  const t = scene;
  if (!t) return;
  scene = null;
  window.clearTimeout(sceneTimer);
  fadeTrack(t, 0, seconds, () => {
    t.el.pause();
    t.el.removeAttribute('src');
    t.el.load();
    if (tracks.get('scene') === t) tracks.delete('scene');
  });
  window.clearTimeout(bgmTimer);
  bgmTimer = window.setTimeout(() => {
    if (!isMusicPlaying()) bgmIn();
  }, seconds * 1000);
}

/** 现在有没有场景音乐 */
export function isSceneMusicPlaying(): boolean {
  return scene !== null;
}

// ------------------------------------------------------------ 短音效

export interface EffectOptions {
  /** 音效本身的音量，0~1，默认 1 */
  volume?: number;
  /** 响的时候要不要把音乐压低，默认要 */
  duck?: boolean;
}

export interface Effect {
  /** 音效放完（或放不出来）时完成 */
  done: Promise<void>;
  /** 提前停掉 */
  stop(): void;
}

/** 放一个短音效。音效读不到时只在控制台提示，不报错 */
export function playEffect(url: string, opt: EffectOptions = {}): Effect {
  const el = new Audio(url);
  el.volume = clamp01(opt.volume ?? 1);
  el.muted = muted;
  effects.add(el);
  const release = opt.duck === false ? () => {} : duck();
  let finish!: () => void;
  const done = new Promise<void>((resolve) => (finish = resolve));
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    effects.delete(el);
    release();
    finish();
  };
  el.addEventListener('ended', end);
  el.addEventListener('error', () => {
    console.warn(`${TAG} 音效读不到或格式不支持：${url}`);
    end();
  });
  el.play().catch((err) => {
    console.info(`${TAG} 音效没放出来（浏览器还没允许出声？）：`, err);
    end();
  });
  return {
    done,
    stop() {
      el.pause();
      end();
    },
  };
}

/**
 * 代码合成的音效（还没有素材文件时用，比如剧情的警报、电话铃）：
 *   build(ctx, out, at) 在 out 上接好振荡器之类、从 at 秒开始，返回这段声音有多长（秒）
 * 跟着静音开关；默认也会压低音乐。
 */
export function playSynth(build: (ctx: AudioContext, out: AudioNode, at: number) => number, opt: EffectOptions = {}): Effect {
  const ctx = getAudioContext();
  let finish!: () => void;
  const done = new Promise<void>((resolve) => (finish = resolve));
  if (!ctx) {
    finish();
    return { done, stop() {} };
  }
  void ctx.resume().catch(() => {});
  const out = ctx.createGain();
  out.gain.value = muted ? 0 : clamp01(opt.volume ?? 1);
  out.connect(ctx.destination);
  const release = opt.duck === false ? () => {} : duck();
  const onMute = (m: boolean) => (out.gain.value = m ? 0 : clamp01(opt.volume ?? 1));
  muteListeners.add(onMute);
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    muteListeners.delete(onMute);
    window.clearTimeout(timer);
    try {
      out.disconnect();
    } catch {
      // 已经断开了
    }
    release();
    finish();
  };
  let length = 1;
  try {
    length = build(ctx, out, ctx.currentTime + 0.02);
  } catch (err) {
    console.warn(`${TAG} 合成音效出错了：`, err);
  }
  const timer = window.setTimeout(end, (length + 0.1) * 1000);
  return { done, stop: end };
}

/**
 * 手动把音乐压低（比如一段说话动画期间）。返回“恢复”的函数，记得调用。
 * 好几个同时压低时，等最后一个恢复了音乐才回到原来的音量。
 */
export function duck(): () => void {
  ducks++;
  duckTo(DUCK_LEVEL);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    ducks = Math.max(0, ducks - 1);
    if (ducks === 0) duckTo(1);
  };
}

// ------------------------------------------------------------ 静音

export function isMuted(): boolean {
  return muted;
}

/** 静音 / 取消静音（所有声音一起），状态存在浏览器里 */
export function setMuted(on: boolean): void {
  muted = on;
  getSave().sound.muted = on; // 全站存档（「重新开始」不清它，那是这台设备的设置）
  commitSave();
  for (const t of tracks.values()) apply(t);
  for (const el of effects) el.muted = on;
  for (const fn of muteListeners) fn(on);
}

/** 「重新开始」用：所有音乐（含背景音乐）在 seconds 秒内淡到无声，短音效直接静音。不改静音开关、不存档 */
export function fadeOutAll(seconds = 0.9): void {
  window.clearTimeout(bgmTimer);
  for (const t of tracks.values()) fadeTrack(t, 0, seconds);
  for (const el of effects) el.muted = true;
}

export function onMuteChange(fn: (muted: boolean) => void): () => void {
  muteListeners.add(fn);
  return () => muteListeners.delete(fn);
}

function readMuted(): boolean {
  return getSave().sound.muted;
}

// ------------------------------------------------------------ 内部：音量

/**
 * 把音乐接进网页音频通道，这样才能在手机上调音量（iPhone 不允许直接改 el.volume）。
 * 音频通道还没解锁（用户还没点过开场）时不接，直接改 el.volume。
 */
function route(el: HTMLMediaElement): GainNode | null {
  const old = routed.get(el);
  if (old) return old;
  const ctx = getAudioContext();
  if (!ctx || ctx.state === 'closed') return null;
  try {
    const gain = ctx.createGain();
    const source = ctx.createMediaElementSource(el);
    source.connect(gain).connect(ctx.destination);
    routed.set(el, gain);
    // 顺便接一个音量表（只“听”，不影响声音）
    const node = ctx.createAnalyser();
    node.fftSize = 1024;
    source.connect(node);
    meters.set(el, { node, buf: new Float32Array(node.fftSize) });
    return gain;
  } catch (err) {
    console.info(`${TAG} 没能接入音频通道，改用普通音量控制：`, err);
    return null;
  }
}

/** 一轨现在该有的音量 = 本身音量 × 淡入淡出 × 压低 × 静音 */
function apply(t: Track): void {
  const v = muted ? 0 : t.base * t.fade * duckLevel;
  if (t.gain) t.gain.gain.value = v;
  else t.el.volume = clamp01(v);
}

function duckTo(target: number): void {
  cancelAnimationFrame(duckFrame);
  const from = duckLevel;
  const start = performance.now();
  const step = (now: number) => {
    const k = Math.min(1, (now - start) / (DUCK_FADE * 1000));
    duckLevel = from + (target - from) * k;
    for (const t of tracks.values()) apply(t);
    if (k < 1) duckFrame = requestAnimationFrame(step);
  };
  duckFrame = requestAnimationFrame(step);
}

function fadeTrack(t: Track, target: number, seconds: number, done?: () => void): void {
  cancelAnimationFrame(t.fadeFrame);
  const from = t.fade;
  const start = performance.now();
  const step = (now: number) => {
    const k = Math.min(1, (now - start) / (seconds * 1000));
    t.fade = from + (target - from) * k;
    apply(t);
    if (k < 1) t.fadeFrame = requestAnimationFrame(step);
    else done?.();
  };
  t.fadeFrame = requestAnimationFrame(step);
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}
