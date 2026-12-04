import { assetUrl } from '../../content/loadContent';
import { playEffect, playSynth } from '../../state/sound';

/**
 * 烟花的声音（都走声音管家 sound.ts，跟着静音开关；不压低音乐，进烟花界面时已经整体压低了）：
 *   升空：fireworks.json 的 sounds.launch 文件在就放它，不在就代码合成一个往上滑的「咻——」
 *   炸开：sounds.burst 文件在就放它，不在就合成：清脆的「啪」一下 + 不太低的「嘭」+ 一串亮晶晶的「叮铃铃」+ 一点混响
 *         （12/4 用户：不要一串噪声噼啪（像电流）、也不要太闷）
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

/** 亮晶晶的音阶（五声音阶，高八度区，随便挑几个都好听不打架） */
const BELL_NOTES = [1568, 1760, 2093, 2349, 2637, 3136, 3520, 4186, 4699];

/**
 * 一声清脆的小「叮」：正弦主音 + 两个钟琴一样的泛音（2.76 倍、5.4 倍），很快冒出来、慢慢消失。
 * pan = 左右位置（-1~1）
 */
function bell(ctx: AudioContext, out: AudioNode, t: number, freq: number, gain: number, decay: number, pan = 0): void {
  const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (panner) {
    panner.pan.value = pan;
    panner.connect(out);
  }
  const dest = panner ?? out;
  for (const [mul, g, d] of [
    [1, 1, 1],
    [2.76, 0.32, 0.45],
    [5.4, 0.12, 0.25],
  ]) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq * mul * (1 + (Math.random() - 0.5) * 0.004);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(gain * g, t + 0.004);
    og.gain.exponentialRampToValueAtTime(0.0001, t + decay * d);
    o.connect(og).connect(dest);
    o.start(t);
    o.stop(t + decay * d + 0.05);
  }
}

const pickNote = () => BELL_NOTES[(Math.random() * BELL_NOTES.length) | 0];

/** 一点点空间感（混响）：用一段衰减的噪声做「房间」，炸开声听起来是在开阔的夜空里，不发闷 */
let reverbIr: AudioBuffer | null = null;
function reverb(ctx: AudioContext, out: AudioNode, wet: number): AudioNode {
  if (!reverbIr || reverbIr.sampleRate !== ctx.sampleRate) {
    const len = Math.floor(ctx.sampleRate * 1.8);
    reverbIr = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = reverbIr.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
  }
  const input = ctx.createGain();
  const conv = ctx.createConvolver();
  conv.buffer = reverbIr;
  const w = ctx.createGain();
  w.gain.value = wet;
  input.connect(out); // 干声
  input.connect(conv).connect(w).connect(out); // 湿声
  return input;
}

/**
 * 炸开；power 0.5~1.4 越大越响越长，shape = true（图案、满天星、分裂）叮铃声多一些。
 * 12/4 用户：之前太闷 → 现在是 清脆的「啪」（很短的一下，中高频）+ 不太低的「嘭」+ 亮晶晶的小铃 + 一点混响
 */
export function playBurst(file: string | null, volume: number, power: number, shape: boolean): void {
  const v = volume * (0.6 + 0.4 * Math.min(1, power));
  if (file) return voice(() => playEffect(assetUrl(file), { volume: v, duck: false }));
  voice(() =>
    playSynth(
      (ctx, out, at) => {
        const len = 1.8 + power * 0.6;
        const bus = reverb(ctx, out, 0.45);
        // 「啪」：只有一下的清脆爆点（中高频，0.12 秒就没了；不是一串噼啪，不会像电流）
        const n = ctx.createBufferSource();
        n.buffer = noise(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(2400, at);
        bp.frequency.exponentialRampToValueAtTime(900, at + 0.12);
        bp.Q.value = 0.8;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, at);
        ng.gain.exponentialRampToValueAtTime(0.9 * (0.7 + 0.3 * power), at + 0.003);
        ng.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
        n.connect(bp).connect(ng).connect(bus);
        n.start(at, Math.random() * 2);
        n.stop(at + 0.16);
        // 「嘭」：短一点、不那么低的身体感
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(260, at);
        o.frequency.exponentialRampToValueAtTime(75, at + 0.25);
        const og = ctx.createGain();
        og.gain.setValueAtTime(0.0001, at);
        og.gain.exponentialRampToValueAtTime(0.45, at + 0.006);
        og.gain.exponentialRampToValueAtTime(0.001, at + 0.32);
        o.connect(og).connect(bus);
        o.start(at);
        o.stop(at + 0.35);
        // 叮铃铃：亮晶晶的高音小铃，像亮片撒开；先密后疏，左右散开
        const count = shape ? 18 : 11;
        for (let k = 0; k < count; k++) {
          const t = at + 0.05 + Math.pow(Math.random(), 1.7) * (len - 0.8);
          bell(ctx, bus, t, pickNote(), 0.07 + Math.random() * 0.07, 0.45 + Math.random() * 0.6, (Math.random() - 0.5) * 1.5);
        }
        return len;
      },
      { volume: v, duck: false },
    ),
  );
}
