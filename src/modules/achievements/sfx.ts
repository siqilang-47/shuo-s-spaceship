import { playSynth } from '../../state/sound';

/** 解锁成就的提示音：两声往上走的小玻璃铃（代码合成，走声音管家，跟静音开关，不压低音乐） */
export function playUnlock(): void {
  playSynth(
    (ctx, out, at) => {
      const notes: Array<[number, number]> = [
        [1318.5, 0], // E6
        [1975.5, 0.12], // B6
      ];
      for (const [freq, dt] of notes) {
        for (const [mul, vol, len] of [
          [1, 0.16, 1.2],
          [2.003, 0.05, 0.6],
        ] as const) {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.value = freq * mul;
          const g = ctx.createGain();
          const t = at + dt;
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(vol, t + 0.006);
          g.gain.exponentialRampToValueAtTime(0.0001, t + len);
          osc.connect(g).connect(out);
          osc.start(t);
          osc.stop(t + len + 0.05);
        }
      }
      return 1.4;
    },
    { volume: 0.55, duck: false },
  );
}
