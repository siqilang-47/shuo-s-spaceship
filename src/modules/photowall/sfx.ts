import { assetUrl } from '../../content/loadContent';
import { playEffect, playSynth } from '../../state/sound';

/**
 * 点亮相框时很轻的一声「叮」：photos.json 的 sounds.ding 填了路径就放那个文件；
 * 留空就用代码合成（走声音管家 playSynth，静音开关照样有效，不压低音乐）。
 */
export function playDing(path: string | null): void {
  if (path) {
    playEffect(assetUrl(path), { volume: 0.4, duck: false });
    return;
  }
  playSynth(
    (ctx, out, at) => {
      // 像小玻璃铃：一个高音 + 一个更高的泛音，很快衰减
      for (const [freq, vol, len] of [
        [1760, 0.18, 1.1],
        [3520 * 1.006, 0.06, 0.6],
      ] as const) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(vol, at + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, at + len);
        osc.connect(g).connect(out);
        osc.start(at);
        osc.stop(at + len + 0.05);
      }
      return 1.2;
    },
    { volume: 0.5, duck: false },
  );
}
