import { assetUrl } from '../../content/loadContent';
import { playEffect, playSynth, type Effect } from '../../state/sound';

/**
 * 剧情的两个音效：警报、电话铃。story.json 的 sfx.alarm / sfx.ring 填了文件就放文件，
 * 空着就用代码合成（都走声音管家，跟着静音开关）。
 */

/** 警报：高低两个音来回拉（约 seconds 秒） */
export function playAlarm(file: string, seconds = 4): Effect {
  if (file) return playEffect(assetUrl(file), { volume: 0.8 });
  return playSynth(
    (ctx, out, at) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.18, at + 0.08);
      g.gain.setValueAtTime(0.18, at + seconds - 0.3);
      g.gain.linearRampToValueAtTime(0, at + seconds);
      // 一秒拉一个来回：620Hz ↔ 980Hz
      for (let t = 0; t < seconds; t += 1) {
        osc.frequency.setValueAtTime(620, at + t);
        osc.frequency.linearRampToValueAtTime(980, at + t + 0.5);
        osc.frequency.linearRampToValueAtTime(620, at + t + 1);
      }
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2400;
      osc.connect(lp).connect(g).connect(out);
      osc.start(at);
      osc.stop(at + seconds + 0.05);
      return seconds;
    },
    { volume: 0.9 },
  );
}

/** 老式电话铃：「铃铃——铃铃——」一次约 2 秒 */
export function playRing(file: string): Effect {
  if (file) return playEffect(assetUrl(file), { volume: 0.9, duck: false });
  return playSynth(
    (ctx, out, at) => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(out);
      for (const f of [440, 480]) {
        const o = ctx.createOscillator();
        o.type = 'square';
        o.frequency.value = f;
        const og = ctx.createGain();
        og.gain.value = 0.07;
        o.connect(og).connect(g);
        o.start(at);
        o.stop(at + 2);
      }
      // 两段「铃」，每段里 20 次/秒一开一关（铃锤敲铃）
      for (const [s, e] of [
        [0, 0.4],
        [0.6, 1.0],
      ]) {
        for (let t = s; t < e; t += 0.05) {
          g.gain.setValueAtTime(1, at + t);
          g.gain.setValueAtTime(0.2, at + t + 0.025);
        }
        g.gain.setValueAtTime(0, at + e);
      }
      return 2;
    },
    { volume: 0.8, duck: false },
  );
}
