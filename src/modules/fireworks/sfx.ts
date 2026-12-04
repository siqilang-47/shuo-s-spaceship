import { assetUrl } from '../../content/loadContent';
import { playEffect, playSynth } from '../../state/sound';

/**
 * 烟花的声音（都走声音管家 sound.ts，跟着静音开关；不压低音乐，进烟花界面时已经整体压低了）：
 *   升空：fireworks.json 的 sounds.launch 文件在就放它，不在就代码合成一个往上滑的「咻——」
 *   炸开：sounds.burst 文件在就放它，不在就合成「噗」（柔和的低音）+ 一串清脆的「叮铃铃」（像拨动亮晶晶的小东西）
 *         （12/4 用户不要噪声做的噼啪声，听着像电流）
 *   拨动粒子：playTinkle —— 仙女棒划过、拨圣诞树、点一下时，轻轻几声高音「叮」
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

/** 炸开；power 0.5~1.4 越大越响越长，shape = true（图案、满天星、分裂）叮铃声多一些 */
export function playBurst(file: string | null, volume: number, power: number, shape: boolean): void {
  const v = volume * (0.6 + 0.4 * Math.min(1, power));
  if (file) return voice(() => playEffect(assetUrl(file), { volume: v, duck: false }));
  voice(() =>
    playSynth(
      (ctx, out, at) => {
        const len = 1.4 + power * 0.7;
        // 「噗」：柔和的低音，往下滑（没有噪声，不会有沙沙的电流声）
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(150, at);
        o.frequency.exponentialRampToValueAtTime(46, at + 0.45);
        const og = ctx.createGain();
        og.gain.setValueAtTime(0.0001, at);
        og.gain.exponentialRampToValueAtTime(0.55, at + 0.012);
        og.gain.exponentialRampToValueAtTime(0.001, at + 0.6);
        o.connect(og).connect(out);
        o.start(at);
        o.stop(at + 0.65);
        // 叮铃铃：一串清脆的高音小铃，像亮片撒开；先密后疏，左右散开
        const n = shape ? 16 : 9;
        for (let k = 0; k < n; k++) {
          const t = at + 0.08 + Math.pow(Math.random(), 1.6) * (len - 0.6);
          bell(ctx, out, t, pickNote(), 0.05 + Math.random() * 0.06, 0.5 + Math.random() * 0.7, (Math.random() - 0.5) * 1.4);
        }
        return len;
      },
      { volume: v, duck: false },
    ),
  );
}

/** 拨动亮闪闪粒子时的几声轻「叮」（仙女棒、拨圣诞树、点一下）。strength 0~1 越大越多越响 */
const MAX_TINKLES = 4;
let tinkles = 0;
export function playTinkle(volume: number, strength = 0.5): void {
  if (tinkles >= MAX_TINKLES) return;
  tinkles++;
  try {
    const fx = playSynth(
      (ctx, out, at) => {
        const n = 1 + Math.round(strength * 3 * Math.random() + strength);
        for (let k = 0; k < n; k++) {
          bell(ctx, out, at + k * (0.04 + Math.random() * 0.05), pickNote() * (Math.random() < 0.3 ? 2 : 1), 0.05 + 0.05 * strength, 0.35 + Math.random() * 0.4, (Math.random() - 0.5) * 1.2);
        }
        return 0.9;
      },
      { volume: volume * 0.7, duck: false },
    );
    void fx.done.finally(() => tinkles--);
  } catch {
    tinkles--;
  }
}
