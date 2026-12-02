import { assetUrl, getContent } from '../../content/loadContent';
import { playEffect } from '../../state/sound';

/**
 * 黑猫和保险柜的两个音效：摸猫时的呼噜声、密码盘按键的「嗒」。
 * safe.json 的 sounds.purr / sounds.click 填了路径就放那个录音；留空就用 Web Audio 现场“合成”一段声音。
 * 合成的声音先离线渲染成一小段 wav，再交给声音管家播放（所以静音开关、压低音乐这些规则都照样生效）。
 */
export type SfxName = 'purr' | 'click';

const TAG = '[黑猫·音效]';
const synthCache = new Map<SfxName, Promise<string | null>>();

export function playSfx(name: SfxName): void {
  const path = configuredPath(name);
  const opts = name === 'purr' ? { volume: 0.7 } : { volume: 0.45, duck: false };
  if (path) {
    playEffect(assetUrl(path), opts);
    return;
  }
  if (!synthCache.has(name)) synthCache.set(name, synth(name));
  void synthCache.get(name)!.then((url) => url && playEffect(url, opts));
}

function configuredPath(name: SfxName): string | null {
  try {
    const sounds = (getContent().safe as { sounds?: Record<string, unknown> } | null)?.sounds;
    const p = sounds?.[name];
    return typeof p === 'string' && p.trim() ? p : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ 用 Web Audio 合成

async function synth(name: SfxName): Promise<string | null> {
  const Offline =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!Offline) {
    console.info(`${TAG} 这个浏览器不支持合成声音，${name === 'purr' ? '呼噜声' : '按键声'}先不放。`);
    return null;
  }
  try {
    const rate = 22050;
    const seconds = name === 'purr' ? 1.6 : 0.06;
    const ctx = new Offline(1, Math.ceil(rate * seconds), rate);
    if (name === 'purr') buildPurr(ctx, seconds);
    else buildClick(ctx);
    const buffer = await ctx.startRendering();
    return URL.createObjectURL(toWav(buffer));
  } catch (err) {
    console.warn(`${TAG} 合成声音失败：`, err);
    return null;
  }
}

/** 呼噜声：低沉的噪声，每秒“咕噜”二十几下，整体两口气一吸一呼 */
function buildPurr(ctx: OfflineAudioContext, seconds: number): void {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer(ctx, seconds);
  const low = ctx.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = 260;
  low.Q.value = 0.8;

  // 咕噜咕噜：音量每秒抖 24 下
  const rumble = ctx.createGain();
  rumble.gain.value = 0.5;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 24;
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = 0.5;
  lfo.connect(lfoDepth).connect(rumble.gain);

  // 一吸一呼：两段轻轻鼓起来又落下去
  const breath = ctx.createGain();
  const g = breath.gain;
  g.setValueAtTime(0, 0);
  g.linearRampToValueAtTime(0.9, 0.25);
  g.linearRampToValueAtTime(0.35, 0.75);
  g.linearRampToValueAtTime(0.8, 1.05);
  g.linearRampToValueAtTime(0, seconds);

  // 再垫一点很低的嗡嗡声，听起来更“胸腔”
  const hum = ctx.createOscillator();
  hum.frequency.value = 48;
  const humGain = ctx.createGain();
  humGain.gain.value = 0.18;

  noise.connect(low).connect(rumble).connect(breath).connect(ctx.destination);
  hum.connect(humGain).connect(rumble);
  for (const n of [noise, lfo, hum]) n.start(0);
}

/** 按键「嗒」：一下很短的高音 + 一点点沙沙声 */
function buildClick(ctx: OfflineAudioContext): void {
  const tone = ctx.createOscillator();
  tone.type = 'triangle';
  tone.frequency.setValueAtTime(1900, 0);
  tone.frequency.exponentialRampToValueAtTime(900, 0.03);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.6, 0);
  env.gain.exponentialRampToValueAtTime(0.001, 0.04);
  tone.connect(env).connect(ctx.destination);

  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer(ctx, 0.02);
  const high = ctx.createBiquadFilter();
  high.type = 'highpass';
  high.frequency.value = 2500;
  const nEnv = ctx.createGain();
  nEnv.gain.setValueAtTime(0.35, 0);
  nEnv.gain.exponentialRampToValueAtTime(0.001, 0.02);
  noise.connect(high).connect(nEnv).connect(ctx.destination);
  tone.start(0);
  noise.start(0);
}

function noiseBuffer(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** 把合成好的声音打包成 wav 文件（16 位单声道） */
function toWav(buffer: AudioBuffer): Blob {
  const data = buffer.getChannelData(0);
  const bytes = new ArrayBuffer(44 + data.length * 2);
  const v = new DataView(bytes);
  const text = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + data.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, buffer.sampleRate, true);
  v.setUint32(28, buffer.sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 0x7fff, true);
  return new Blob([bytes], { type: 'audio/wav' });
}
