import { assetUrl } from '../../content/loadContent';
import { playEffect, playSynth } from '../../state/sound';

/**
 * 信箱被碰了一下的「叮当」（走声音管家，跟着静音开关）：
 * mailbox.json 的 sound 文件在就放它，不在就用代码合成一个很轻的金属碰撞声
 * （几个不成和弦的高音一起响、很快衰减，再加一点点「咔」的噪声）。
 */
export function playClink(file: string | null, volume: number): void {
  if (file) {
    playEffect(assetUrl(file), { volume, duck: false });
    return;
  }
  playSynth(
    (ctx, out, at) => {
      const len = 0.6;
      const master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(out);
      // 金属板的几个泛音：频率不成整数倍，听起来才像铁皮
      const partials: Array<[freq: number, gain: number, decay: number]> = [
        [1180, 0.12, 0.42],
        [1795, 0.08, 0.3],
        [2630, 0.05, 0.22],
        [3870, 0.03, 0.14],
      ];
      for (const [f, g, decay] of partials) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f * (0.98 + Math.random() * 0.04);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0, at);
        env.gain.linearRampToValueAtTime(g, at + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, at + decay);
        o.connect(env).connect(master);
        o.start(at);
        o.stop(at + decay + 0.02);
      }
      // 碰上去那一下的「咔」：极短的高通噪声
      const n = Math.floor(ctx.sampleRate * 0.03);
      const buf = ctx.createBuffer(1, n, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2500;
      const ng = ctx.createGain();
      ng.gain.value = 0.15;
      src.connect(hp).connect(ng).connect(master);
      src.start(at);
      return len;
    },
    { volume, duck: false },
  );
}
