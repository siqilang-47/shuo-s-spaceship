import { assetUrl } from '../../content/loadContent';
import { playEffect, playSynth } from '../../state/sound';

/**
 * 烟花的声音（都走声音管家 sound.ts，跟着静音开关；不压低音乐，进烟花界面时已经整体压低了）：
 *   升空：fireworks.json 的 sounds.launch 文件在就放它，不在就代码合成一个往上滑的「咻——」
 *   炸开：sounds.burst 文件在就放它，不在就合成「嘭」（低沉一下 + 噼里啪啦的碎响）
 * 文件在不在由 index.ts 打开时检查一次，传进来 null 就用合成的。
 * 同一时间响的声音有个数上限，连发很多时不会糊成一片、也不费电。
 */
const MAX_VOICES = 8;
let voices = 0;

function voice(play: () => { done: Promise<void> }): void {
  if (voices >= MAX_VOICES) return;
  voices++;
  try {
    void play().done.finally(() => voices--);
  } catch {
    voices--;
  }
}

let noiseBuf: AudioBuffer | null = null;
function noise(ctx: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const len = Math.floor(ctx.sampleRate * 2.5);
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

/** 升空的哨声；seconds = 火箭飞多久 */
export function playLaunch(file: string | null, volume: number, seconds: number): void {
  if (file) return voice(() => playEffect(assetUrl(file), { volume: volume * 0.7, duck: false }));
  voice(() =>
    playSynth(
      (ctx, out, at) => {
        const len = Math.max(0.5, seconds);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(0.09, at + 0.08);
        g.gain.setValueAtTime(0.09, at + len * 0.7);
        g.gain.exponentialRampToValueAtTime(0.001, at + len);
        g.connect(out);
        // 哨子：正弦往上滑，带一点颤
        const o = ctx.createOscillator();
        o.type = 'sine';
        const f0 = 700 + Math.random() * 250;
        o.frequency.setValueAtTime(f0, at);
        o.frequency.exponentialRampToValueAtTime(f0 * 2.6, at + len);
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 22;
        const lg = ctx.createGain();
        lg.gain.value = 18;
        lfo.connect(lg).connect(o.frequency);
        o.connect(g);
        // 气流声：噪声过一个跟着往上走的带通
        const n = ctx.createBufferSource();
        n.buffer = noise(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 3;
        bp.frequency.setValueAtTime(1200, at);
        bp.frequency.exponentialRampToValueAtTime(3600, at + len);
        const ng = ctx.createGain();
        ng.gain.value = 0.5;
        n.connect(bp).connect(ng).connect(g);
        for (const s of [o, lfo, n]) {
          s.start(at);
          s.stop(at + len);
        }
        return len;
      },
      { volume, duck: false },
    ),
  );
}

/** 炸开；power 0.5~1.4 越大越响越长，shape = true（图案、满天星、分裂）多一点噼啪声 */
export function playBurst(file: string | null, volume: number, power: number, shape: boolean): void {
  const v = volume * (0.6 + 0.4 * Math.min(1, power));
  if (file) return voice(() => playEffect(assetUrl(file), { volume: v, duck: false }));
  voice(() =>
    playSynth(
      (ctx, out, at) => {
        const len = 1.6 + power * 0.8;
        // 「嘭」：噪声过低通，一下子很响然后衰减
        const n = ctx.createBufferSource();
        n.buffer = noise(ctx);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(2600, at);
        lp.frequency.exponentialRampToValueAtTime(220, at + 0.9);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, at);
        ng.gain.exponentialRampToValueAtTime(0.9, at + 0.01);
        ng.gain.exponentialRampToValueAtTime(0.001, at + 1.4);
        n.connect(lp).connect(ng).connect(out);
        n.start(at);
        n.stop(at + 1.5);
        // 低频的胸腔震动
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(110, at);
        o.frequency.exponentialRampToValueAtTime(38, at + 0.5);
        const og = ctx.createGain();
        og.gain.setValueAtTime(0.0001, at);
        og.gain.exponentialRampToValueAtTime(0.7, at + 0.01);
        og.gain.exponentialRampToValueAtTime(0.001, at + 0.7);
        o.connect(og).connect(out);
        o.start(at);
        o.stop(at + 0.75);
        // 噼里啪啦：一串很短的高频小爆
        const crackles = shape ? 26 : 14;
        for (let k = 0; k < crackles; k++) {
          const t = at + 0.35 + Math.random() * (len - 0.5);
          const c = ctx.createBufferSource();
          c.buffer = noise(ctx);
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 2500 + Math.random() * 3000;
          const cg = ctx.createGain();
          cg.gain.setValueAtTime(0.0001, t);
          cg.gain.exponentialRampToValueAtTime(0.12 + Math.random() * 0.12, t + 0.004);
          cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
          c.connect(hp).connect(cg).connect(out);
          c.start(t, Math.random() * 2);
          c.stop(t + 0.05);
        }
        return len;
      },
      { volume: v, duck: false },
    ),
  );
}
