import { assetUrl } from '../../content/loadContent';
import { playEffect, playSynth, type Effect } from '../../state/sound';

/**
 * 传送门的声音（都走声音管家，跟着静音开关）：
 *   打开：easter.json 的 sound 文件在就放它，不在就用代码合成一个「嗡——」（低频嗡鸣 + 往上扫的风声）
 *   收回：代码合成一个短短的「呼」（往下扫）
 */
export function playOpen(file: string | null, volume: number): Effect {
  if (file) return playEffect(assetUrl(file), { volume });
  return playSynth(
    (ctx, out, at) => {
      const len = 2.2;
      const master = ctx.createGain();
      master.gain.setValueAtTime(0, at);
      master.gain.linearRampToValueAtTime(1, at + 0.18);
      master.gain.setValueAtTime(1, at + len - 0.7);
      master.gain.linearRampToValueAtTime(0, at + len);
      master.connect(out);

      // 低沉的嗡鸣：两个略微跑调的锯齿波，过一个慢慢打开的低通
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 6;
      lp.frequency.setValueAtTime(180, at);
      lp.frequency.exponentialRampToValueAtTime(1400, at + 0.6);
      lp.frequency.exponentialRampToValueAtTime(380, at + len);
      const hum = ctx.createGain();
      hum.gain.value = 0.12;
      lp.connect(hum).connect(master);
      for (const [f, d] of [
        [55, 0],
        [55.7, 0],
        [110, 0.4],
      ]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f * 0.7, at);
        o.frequency.exponentialRampToValueAtTime(f, at + 0.5);
        // 轻微颤动（「嗡嗡」的波动感）
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 7 + d * 5;
        const lg = ctx.createGain();
        lg.gain.value = f * 0.02;
        lfo.connect(lg).connect(o.frequency);
        o.connect(lp);
        o.start(at);
        lfo.start(at);
        o.stop(at + len);
        lfo.stop(at + len);
      }

      // 风声：白噪声过一个往上扫的带通
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 2.5;
      bp.frequency.setValueAtTime(250, at);
      bp.frequency.exponentialRampToValueAtTime(2600, at + 0.55);
      bp.frequency.exponentialRampToValueAtTime(700, at + len);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0, at);
      ng.gain.linearRampToValueAtTime(0.22, at + 0.4);
      ng.gain.linearRampToValueAtTime(0.06, at + len);
      noise.connect(bp).connect(ng).connect(master);
      noise.start(at);
      noise.stop(at + len);
      return len;
    },
    { volume },
  );
}

export function playClose(volume: number): Effect {
  return playSynth(
    (ctx, out, at) => {
      const len = 0.55;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(420, at);
      o.frequency.exponentialRampToValueAtTime(60, at + len);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.25, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + len);
      o.connect(g).connect(out);
      o.start(at);
      o.stop(at + len);
      return len;
    },
    { volume: volume * 0.8, duck: false },
  );
}
