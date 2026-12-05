import { assetUrl } from '../../content/loadContent';
import { playEffect, playSynth } from '../../state/sound';

/**
 * 点信箱的「沙沙」声（12/5：从金属叮当改成纸张声；走声音管家，跟着静音开关）：
 * mailbox.json 的 sound 文件在就放它，不在就用代码合成——
 * 几下很短、高低不一的带通噪声（像信纸互相蹭、被抽出来），一下比一下轻，最后一下稍长（信滑出来）。
 */
export function playRustle(file: string | null, volume: number): void {
  if (file) {
    playEffect(assetUrl(file), { volume, duck: false });
    return;
  }
  playSynth(
    (ctx, out, at) => {
      const master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(out);
      // 一段白噪声，各下共用
      const len = Math.floor(ctx.sampleRate * 0.6);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      // [开始时间, 长度, 中心频率, 音量]：前面几下短促的「嚓」，最后一下长一点的「沙——」
      const rubs: Array<[number, number, number, number]> = [
        [0, 0.07, 3200, 0.5],
        [0.06, 0.06, 4600, 0.35],
        [0.13, 0.09, 2600, 0.42],
        [0.2, 0.32, 3800, 0.3],
      ];
      let end = 0;
      for (const [t0, dur, freq, gain] of rubs) {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = freq * (0.9 + Math.random() * 0.2);
        bp.Q.value = 0.9;
        // 纸是「毛」的声音：再叠一点高通，去掉低频的「呼」
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 1400;
        const env = ctx.createGain();
        const s = at + t0;
        env.gain.setValueAtTime(0, s);
        env.gain.linearRampToValueAtTime(gain, s + Math.min(0.015, dur * 0.3));
        // 中间抖几下，像纸面一顿一顿地蹭
        const steps = Math.max(2, Math.round(dur / 0.03));
        for (let k = 1; k < steps; k++) {
          env.gain.linearRampToValueAtTime(gain * (0.45 + Math.random() * 0.55) * (1 - k / steps), s + (dur * k) / steps);
        }
        env.gain.linearRampToValueAtTime(0.0001, s + dur);
        src.connect(bp).connect(hp).connect(env).connect(master);
        src.start(s, Math.random() * 0.2, dur + 0.02);
        end = Math.max(end, t0 + dur);
      }
      return end + 0.05;
    },
    { volume, duck: false },
  );
}
