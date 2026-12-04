import { assetUrl } from '../../../content/loadContent';
import { attachMusic } from '../../../state/sound';
import { H, W, drawPlayer, gameImage } from '../paint';
import { PALETTE as C } from '../sprites';
import { caption, runMiniGame } from './kit';
import type { MiniGameFactory } from './types';

/**
 * 第 3 关（小六）· 10 秒音游
 *
 * 画面：排练室背景，左边一条判定线，音符从右往左滑过来。
 * 玩法：音符碰到判定线时按操作键（空格 / ↑ / 手机右下角）。
 * 判定：离音符的时间 ±window 秒以内算命中（±perfectWindow 以内是 Perfect，其余 Good），
 *       没按到或按晚了是 Miss；Miss 超过 maxMiss 个就失败，全部打完没超过就成功。
 *
 * 音乐：game.json 里 settings.audio 写了路径就放那首歌，notes 是每个音符在歌里的第几秒；
 *       audio 是空的时候，用 Web Audio 现场合成一段约 10 秒的摇滚鼓点 + 吉他和弦（每个音符就是一下和弦）。
 * 声音走声音管家：开始放时背景音乐和唱片自动停下，结束后背景音乐自动回来。
 */
const DEFAULT_NOTES = [2.0, 2.5, 3.0, 4.0, 4.5, 5.0, 6.0, 6.5, 7.0, 8.0, 8.5, 9.0];
const SOUND_ID = 'game-rhythm';
const LINE_X = 72;
const LANE_Y = 112;

interface Note {
  time: number;
  result: '' | 'perfect' | 'good' | 'miss';
}

interface Pop {
  text: string;
  color: string;
  age: number;
}

const play: MiniGameFactory = (host) =>
  runMiniGame(
    host,
    (kit) => {
      const ui = host.ui;
      const win = kit.num('window', 0.15);
      const perfect = kit.num('perfectWindow', 0.06);
      const maxMiss = kit.num('maxMiss', 2);
      const travel = kit.num('travelTime', 1.6);
      const bpm = kit.num('bpm', 120);
      const notes: Note[] = kit
        .list<number>('notes', DEFAULT_NOTES)
        .filter((t) => typeof t === 'number' && t >= 0)
        .sort((a, b) => a - b)
        .map((time) => ({ time, result: '' }));
      const songPath = kit.str('audio', '');

      const audio = new Audio();
      audio.preload = 'auto';
      let objectUrl = '';
      let detach: (() => void) | null = null;
      let ready = false;
      /** 有声音可放：节奏跟着音乐走；放不了（合成失败、浏览器不让放）就自己数秒，照样能玩 */
      let audioOk = true;
      const noAudio = (err?: unknown) => {
        if (audioOk) console.warn('[小游戏] 音游的音乐放不了，先没有声音（节奏照常）：', err ?? '');
        audioOk = false;
      };
      audio.addEventListener('error', () => noAudio(audio.error));
      if (songPath) {
        audio.src = assetUrl(songPath);
        ready = true;
      } else {
        void synthSong(
          notes.map((n) => n.time),
          bpm,
        )
          .then((url) => {
            objectUrl = url;
            audio.src = url;
            ready = true;
          })
          .catch(noAudio);
      }

      let clock = -0.0001; // 歌放到第几秒（自己数，再对齐 audio.currentTime，画面更顺）
      let started = false;
      let misses = 0;
      let flash = 0;
      let pops: Pop[] = [];
      let doneAt = -1;

      const judge = (n: Note, r: Note['result']) => {
        n.result = r;
        const text = r === 'perfect' ? ui.perfect : r === 'good' ? ui.good : ui.miss;
        const color = r === 'perfect' ? C.warm : r === 'good' ? C.sky : C.silverDim;
        pops.push({ text, color, age: 0 });
        if (r === 'miss') {
          misses++;
          if (misses > maxMiss) kit.end(false, 0.8);
        }
      };

      return {
        start() {
          started = true;
          clock = 0;
          detach = attachMusic(SOUND_ID, audio);
          const go = () => void audio.play().catch(noAudio);
          if (ready) go();
          else audio.addEventListener('canplay', () => kit.phase() === 'play' && go(), { once: true });
        },

        key(k) {
          if (k !== 'action') return;
          flash = 1;
          // 离现在最近、还没判过的音符
          let best: Note | null = null;
          for (const n of notes) {
            if (n.result) continue;
            if (!best || Math.abs(n.time - clock) < Math.abs(best.time - clock)) best = n;
          }
          if (!best) return;
          const off = Math.abs(best.time - clock);
          if (off <= perfect) judge(best, 'perfect');
          else if (off <= win) judge(best, 'good');
          // 离得太远的按键不算 Miss（乱按不罚），只有错过音符才算
        },

        update(dt) {
          if (!started) return;
          if (audioOk) {
            // 跟着音乐走：音乐还没真正响起来（合成中、缓冲中）就先等着
            if (audio.paused || audio.readyState < 3) {
              if (audio.ended) clock += dt;
              else return;
            } else {
              clock += dt;
              if (Math.abs(audio.currentTime - clock) > 0.05) clock = audio.currentTime;
            }
          } else {
            clock += dt;
          }
          for (const n of notes) if (!n.result && clock - n.time > win) judge(n, 'miss');
          if (kit.phase() !== 'play') return;
          if (notes.every((n) => n.result) && doneAt < 0) doneAt = clock;
          if (doneAt >= 0 && clock - doneAt > 0.4) kit.end(misses <= maxMiss, 0.6);
        },

        draw(dt) {
          const p = kit.p;
          p.clear(C.night);
          const bg = gameImage(host.level.background);
          if (bg) {
            const bw = Math.round((bg.naturalWidth / bg.naturalHeight) * H);
            p.image(bg, Math.round((W - bw) / 2), 0, bw, H);
          }
          p.rect(0, 0, W, H, C.night, 0.35);

          // 主角跟着节拍点头
          const beat = (clock * bpm) / 60;
          const nod = started && kit.phase() !== 'over' ? (beat % 1 < 0.2 ? 1 : 0) : 0;
          drawPlayer(p, host.player, 34, 150 + nod, 1);

          // 轨道
          p.rect(0, LANE_Y - 11, W, 22, C.night, 0.7);
          p.rect(0, LANE_Y - 11, W, 1, C.silverDim);
          p.rect(0, LANE_Y + 10, W, 1, C.silverDim);
          // 节拍小格（跟着歌往左走，看得出速度）
          const pxPerSec = (W - LINE_X) / travel;
          const beatLen = 60 / bpm;
          for (let b = Math.floor(clock / beatLen); b < (clock + travel + 1) / beatLen; b++) {
            const bx = LINE_X + (b * beatLen - clock) * pxPerSec;
            if (bx > LINE_X && bx < W) p.rect(Math.round(bx), LANE_Y - 2, 1, 4, C.silverDim);
          }
          // 判定线（按下去时亮一下）
          flash = Math.max(0, flash - dt * 6);
          p.rect(LINE_X - 1, LANE_Y - 16, 3, 32, flash > 0 ? C.white : C.sky);
          p.rect(LINE_X - 4, LANE_Y - 16, 9, 2, C.sky);
          p.rect(LINE_X - 4, LANE_Y + 14, 9, 2, C.sky);

          // 音符：像素小菱形
          for (const n of notes) {
            if (n.result && n.result !== 'miss') continue;
            const x = LINE_X + (n.time - clock) * pxPerSec;
            if (x < -10 || x > W + 10) continue;
            drawNote(p, Math.round(x), LANE_Y, n.result === 'miss');
          }

          // 判定线上飘起来的 Perfect / Good / Miss
          pops = pops.filter((pp) => (pp.age += dt) < 0.7);
          for (const pp of pops) p.text(pp.text, LINE_X, LANE_Y - 24 - pp.age * 18, 9, pp.color, 'center', 800, 1 - pp.age / 0.7);

          // 顶部：规则 + Miss 计数
          caption(p, host.level.minigame.rule, `${ui.miss} ${misses}/${maxMiss}`);
          const hit = notes.filter((n) => n.result === 'perfect' || n.result === 'good').length;
          p.text(`${hit} / ${notes.length}`, 8, 23, 6, C.gray, 'left'); // 放左边，右上角是「放弃」按钮
        },

        pause() {
          audio.pause(); // 放弃了：音乐停下（背景音乐会自己回来）
        },

        resume() {
          if (kit.phase() === 'play' && audioOk && !audio.ended) void audio.play().catch(noAudio);
        },

        destroy() {
          audio.pause();
          detach?.();
          audio.removeAttribute('src');
          if (objectUrl) URL.revokeObjectURL(objectUrl);
        },
      };
    },
    { actionOnly: true },
  );

function drawNote(p: import('../paint').Painter, x: number, y: number, missed: boolean): void {
  const fill = missed ? C.silverDim : C.warm;
  p.rect(x - 1, y - 6, 3, 13, C.white);
  p.rect(x - 4, y - 3, 9, 7, C.white);
  p.rect(x - 3, y - 2, 7, 5, fill);
  p.rect(x - 1, y - 5, 3, 11, fill);
}

// ---------------------------------------------------------------- 合成一段摇滚：鼓 + 吉他强力和弦

/**
 * 用 Web Audio 在后台“录”一段约 10 秒的音乐，做成一个 wav 文件交给 <audio> 放。
 * 鼓：每拍底鼓 / 军鼓交替，八分音符踩镲；吉他：每个音符一下失真的强力和弦（E → C → D → E）。
 */
async function synthSong(noteTimes: number[], bpm: number): Promise<string> {
  const Ctx =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!Ctx) throw new Error('浏览器不支持 OfflineAudioContext');
  const rate = 22050;
  const length = Math.max(...noteTimes, 8) + 1.5;
  const ctx = new Ctx(1, Math.ceil(rate * length), rate);
  const master = ctx.createGain();
  master.gain.value = 0.7;
  master.connect(ctx.destination);

  const noise = ctx.createBuffer(1, rate, rate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  const beat = 60 / bpm;
  const env = (g: GainNode, t: number, peak: number, decay: number) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  };
  const kick = (t: number) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    env(g, t, 0.9, 0.28);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.3);
  };
  const hiss = (t: number, freq: number, peak: number, decay: number) => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    env(g, t, peak, decay);
    s.connect(f).connect(g).connect(master);
    s.start(t, Math.random() * 0.5);
    s.stop(t + decay + 0.02);
  };
  for (let t = 0, i = 0; t < length - 0.6; t += beat, i++) {
    if (i % 2 === 0) kick(t);
    else hiss(t, 1500, 0.5, 0.18); // 军鼓
    hiss(t, 7000, 0.15, 0.05); // 踩镲
    hiss(t + beat / 2, 7000, 0.1, 0.04);
  }

  // 吉他：锯齿波（根音 + 五度 + 八度）→ 失真 → 低通
  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * 4);
  }
  shaper.curve = curve;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 2400;
  const gGain = ctx.createGain();
  gGain.gain.value = 0.32;
  shaper.connect(tone).connect(gGain).connect(master);
  const roots = [82.41, 65.41, 73.42, 82.41]; // E2, C2, D2, E2：每 3 个音符换一个和弦
  noteTimes.forEach((t, i) => {
    const root = roots[Math.floor(i / 3) % roots.length];
    const last = i === noteTimes.length - 1;
    const g = ctx.createGain();
    env(g, t, 0.8, last ? 1.2 : 0.42);
    g.connect(shaper);
    for (const mult of [1, 1.5, 2]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = root * mult;
      o.connect(g);
      o.start(t);
      o.stop(t + (last ? 1.3 : 0.5));
    }
  });

  const buf = await ctx.startRendering();
  return URL.createObjectURL(toWav(buf));
}

/** AudioBuffer → 16 位单声道 wav 文件 */
function toWav(buf: AudioBuffer): Blob {
  const data = buf.getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + data.length * 2));
  const str = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  out.setUint32(4, 36 + data.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, buf.sampleRate, true);
  out.setUint32(28, buf.sampleRate * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  str(36, 'data');
  out.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 0x7fff, true);
  return new Blob([out], { type: 'audio/wav' });
}

export default play;
