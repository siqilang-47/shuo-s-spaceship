import { assetUrl } from '../../content/loadContent';
import { playEffect } from '../../state/sound';
import { switchSoundPath } from './photos';

/**
 * 点亮 / 熄灭照片时的开关声：photos.json 的 sounds.switch 填了路径就放那个录音；留空就用 Web Audio 合成一声轻轻的「咔哒」。
 * 合成的声音先离线渲染成一小段 wav，再交给声音管家播放（静音开关照样有效）。
 */
let synth: Promise<string | null> | null = null;

export function playSwitch(on: boolean): void {
  const path = switchSoundPath();
  const opts = { volume: on ? 0.55 : 0.45, duck: false };
  if (path) {
    playEffect(assetUrl(path), opts);
    return;
  }
  synth ??= render();
  void synth.then((url) => url && playEffect(url, opts));
}

async function render(): Promise<string | null> {
  const Offline =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!Offline) return null;
  try {
    const rate = 22050;
    const ctx = new Offline(1, Math.ceil(rate * 0.09), rate);
    // 两下很短的“咔”（按下去、弹起来），中间隔一点点
    for (const [at, freq, vol] of [
      [0, 3200, 0.5],
      [0.028, 2300, 0.3],
    ] as const) {
      const noise = ctx.createBufferSource();
      const buf = ctx.createBuffer(1, Math.ceil(rate * 0.015), rate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      noise.buffer = buf;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = freq;
      band.Q.value = 2.5;
      const g = ctx.createGain();
      g.gain.value = vol * 2.2;
      noise.connect(band).connect(g).connect(ctx.destination);
      noise.start(at);
    }
    const out = await ctx.startRendering();
    return URL.createObjectURL(toWav(out));
  } catch (err) {
    console.warn('[照片墙] 开关声合成失败：', err);
    return null;
  }
}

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
