import { assetUrl } from '../../content/loadContent';
import { playEffect, playSynth, type Effect } from '../../state/sound';

/**
 * 吧台的声音（都走声音管家，跟着静音开关）：摇酒、倒酒「咕嘟」、水果「扑通」。
 * drinks.json 里写的文件在就放文件；不在就用代码合成。
 */
const known = new Map<string, Promise<boolean>>();

/** 文件在不在（本地服务器找不到文件时会返回网页本身，所以也看类型）。只查一次 */
function exists(path: string): Promise<boolean> {
  if (!path) return Promise.resolve(false);
  let p = known.get(path);
  if (!p) {
    // 网慢时最多等 1.5 秒，查不出来就当没有（用代码合成的声音），不让界面干等
    const check = fetch(assetUrl(path), { method: 'HEAD' })
      .then((res) => res.ok && !(res.headers.get('content-type') ?? '').includes('text/html'))
      .catch(() => false);
    p = Promise.race([check, new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), 1500))]);
    known.set(path, p);
  }
  return p;
}

/** 打开吧台时先把几个声音文件查一下，免得用的时候慢半拍 */
export function prepareSounds(...paths: string[]): void {
  for (const p of paths) void exists(p);
}

export async function playShake(path: string, seconds: number, volume: number): Promise<Effect> {
  if (await exists(path)) return playEffect(assetUrl(path), { volume });
  return playSynth((ctx, out, at) => buildShake(ctx, out, at, seconds), { volume });
}

/**
 * 合成的摇酒声：一来一回每秒约 7 下，每下是一阵短促的「沙」（高通噪声）+ 几颗冰块的「叮」。
 * 最后一下稍重，像把壶往台面上一放。
 */
function buildShake(ctx: AudioContext, out: AudioNode, at: number, seconds: number): number {
  const len = Math.max(0.6, seconds);
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.12), ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);

  const hp = ctx.createBiquadFilter();
  hp.type = 'bandpass';
  hp.frequency.value = 4200;
  hp.Q.value = 0.8;
  hp.connect(out);

  const hits = Math.round(len * 7);
  for (let i = 0; i < hits; i++) {
    const t = at + (i / hits) * (len - 0.12);
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.5;
    const g = ctx.createGain();
    const peak = i === hits - 1 ? 0.9 : 0.35 + Math.random() * 0.3;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    src.connect(g).connect(hp);
    src.start(t);
    src.stop(t + 0.13);

    // 冰块碰壁的「叮」：两颗短促的高音
    for (let j = 0; j < 2; j++) {
      const ting = ctx.createOscillator();
      ting.type = 'sine';
      ting.frequency.value = 2400 + Math.random() * 2600;
      const tg = ctx.createGain();
      const tt = t + Math.random() * 0.05;
      tg.gain.setValueAtTime(0, tt);
      tg.gain.linearRampToValueAtTime(0.06, tt + 0.003);
      tg.gain.exponentialRampToValueAtTime(0.0005, tt + 0.07);
      ting.connect(tg).connect(out);
      ting.start(tt);
      ting.stop(tt + 0.08);
    }
  }
  return len;
}

/** 倒进杯子的「咕嘟咕嘟」：pour 文件在就放它，不在就合成（一串越来越高的小气泡声，像杯子慢慢满起来） */
export async function playPour(path: string, volume: number): Promise<Effect> {
  if (await exists(path)) return playEffect(assetUrl(path), { volume, duck: false });
  return playSynth(
    (ctx, out, at) => {
      const len = 0.7;
      const n = 9;
      for (let i = 0; i < n; i++) {
        const t = at + (i / n) * (len - 0.08) + Math.random() * 0.02;
        const o = ctx.createOscillator();
        o.type = 'sine';
        const f = 260 + i * 38 + Math.random() * 60;
        o.frequency.setValueAtTime(f, t);
        o.frequency.exponentialRampToValueAtTime(f * 1.8, t + 0.05);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.22, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        o.connect(g).connect(out);
        o.start(t);
        o.stop(t + 0.08);
      }
      return len;
    },
    { volume, duck: false },
  );
}

/** 水果掉进杯里的「扑通」：plop 文件在就放它，不在就合成（一声往下滑的短音） */
export async function playPlop(path: string, volume: number): Promise<Effect> {
  if (await exists(path)) return playEffect(assetUrl(path), { volume, duck: false });
  return playSynth(
    (ctx, out, at) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(720, at);
      o.frequency.exponentialRampToValueAtTime(140, at + 0.14);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.5, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
      o.connect(g).connect(out);
      o.start(at);
      o.stop(at + 0.22);
      return 0.25;
    },
    { volume, duck: false },
  );
}
