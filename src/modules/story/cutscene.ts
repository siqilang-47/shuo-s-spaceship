import { assetUrl, getContent } from '../../content/loadContent';
import { loadFrogSprite } from '../frog/sprite';

/**
 * 解法 1 的像素过场（约 19 秒）：五个角色依次登场，用各自的道具把黑化小蛙关回去——
 *   1900 帽子罩住 → 微岚 钢笔画封印圈 → 小六 吉他声波 → 程勃 弓箭射网 → 马特 积木搭笼子
 * 角色和道具用小游戏的像素图（game.json 每关的 npcImage、reward.icon），小蛙用电视墙同一张精灵图（frog.json 的 sprite），染红。
 * 每打中一下，小蛙就褪一点红、缩小一点；最后小蛙冷静下来眨眼，大家跳起来。
 *
 * 画在 256×144 的小画布上，CSS 放大（像素保持方块）。字幕是画布下面的 HTML。
 */
const W = 256;
const H = 144;
const GROUND = 122;
const INTRO = 2;
const SLOT = 3;
const OUTRO = 2.6;
const FROG_X = 186;

export interface CutsceneText {
  intro: string;
  captions: string[];
  outro: string;
}

interface Cast {
  npc: HTMLImageElement | null;
  item: HTMLImageElement | null;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      console.warn(`[黑化剧情] 过场动画的图读不到：${url}`);
      resolve(null);
    };
    img.src = url;
  });
}

async function loadCast(): Promise<{ cast: Cast[]; frog: HTMLCanvasElement[] }> {
  let levels: Array<{ npcImage?: string; reward?: { icon?: string } }> = [];
  let frogCfg: { sprite?: string; frames?: number } = {};
  try {
    levels = ((getContent().game as { levels?: typeof levels } | null)?.levels ?? []).slice(0, 5);
    frogCfg = (getContent().frog as typeof frogCfg | null) ?? {};
  } catch {
    // 内容没读好：用色块代替
  }
  const cast = await Promise.all(
    [0, 1, 2, 3, 4].map(async (i) => ({
      npc: levels[i]?.npcImage ? await loadImage(assetUrl(levels[i].npcImage!)) : null,
      item: levels[i]?.reward?.icon ? await loadImage(assetUrl(levels[i].reward!.icon!)) : null,
    })),
  );
  const sprite = frogCfg.sprite ? await loadFrogSprite(assetUrl(frogCfg.sprite), frogCfg.frames ?? 3) : null;
  return { cast, frog: sprite?.frames ?? [] };
}

/** 把小蛙的一帧染红（amount 0~1） */
function tint(frame: HTMLCanvasElement, amount: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = frame.width;
  c.height = frame.height;
  const g = c.getContext('2d')!;
  g.drawImage(frame, 0, 0);
  if (amount > 0) {
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = `rgba(255, 40, 30, ${0.75 * amount})`;
    g.fillRect(0, 0, c.width, c.height);
  }
  return c;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (k: number) => k * k * (3 - 2 * k);

/** 播放过场，播完 resolve。parent 里会放一块画布和字幕 */
export async function playCutscene(parent: HTMLElement, text: CutsceneText): Promise<void> {
  const { cast, frog } = await loadCast();
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '五个角色把黑化的小蛙关回笼子里');
  const cap = document.createElement('p');
  cap.className = 'st-cut-cap';
  parent.append(canvas, cap);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // 小蛙：几种红色程度先染好（每打中一下褪一级）
  const tints = [1, 0.8, 0.6, 0.42, 0.25, 0].map((a) => frog.map((f) => tint(f, a)));
  const stars = Array.from({ length: 40 }, (_, i) => ({ x: (i * 97) % W, y: (i * 53) % 90, p: i * 0.7 }));
  const total = INTRO + SLOT * 5 + OUTRO;
  const setCap = (s: string) => {
    if (cap.textContent !== s) cap.textContent = s;
  };

  return new Promise((resolve) => {
    const start = performance.now();
    const draw = (now: number) => {
      const t = (now - start) / 1000;
      if (t >= total) return resolve();
      requestAnimationFrame(draw);

      const step = t < INTRO ? -1 : Math.min(4, Math.floor((t - INTRO) / SLOT));
      const local = step < 0 ? t : t - INTRO - step * SLOT; // 这一段里过了几秒
      const outro = t >= INTRO + SLOT * 5;
      // 第几下打完了（0~5）
      const hits = outro ? 5 : step < 0 ? 0 : step + (local > 2 ? 1 : 0);
      const redness = 1 - hits / 5;

      // 背景：暗红渐变（越冷静越蓝）+ 星星 + 地面
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, `rgb(${Math.round(18 + 60 * redness)}, ${Math.round(14 + 18 * (1 - redness))}, ${Math.round(40 + 20 * (1 - redness))})`);
      bg.addColorStop(1, '#05060B');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      for (const s of stars) {
        if (Math.sin(t * 3 + s.p) > -0.3) {
          ctx.fillStyle = '#F4F5F7';
          ctx.fillRect(s.x, s.y, 1, 1);
        }
      }
      ctx.fillStyle = '#12204A';
      ctx.fillRect(0, GROUND, W, H - GROUND);
      ctx.fillStyle = '#23377A';
      ctx.fillRect(0, GROUND, W, 1);

      // 小蛙：越红抖得越厉害、身上冒红光；被打中一下缩小一点
      const scale = 2 - hits * 0.12;
      const frames = tints[hits];
      const frameIdx = outro ? (Math.floor(t * 2) % 4 === 0 ? 1 : 0) : 2; // 黑化时是张嘴跳的那帧；冷静下来眨眼
      const f = frames[Math.min(frameIdx, frames.length - 1)];
      const shake = redness > 0 ? Math.round(Math.sin(t * 40) * redness * 1.5) : 0;
      const fw = f ? Math.round(f.width * scale) : 60;
      const fh = f ? Math.round(f.height * scale) : 70;
      const fx = FROG_X - fw / 2 + shake;
      const fy = GROUND - fh;
      if (redness > 0) {
        const r = fw * (0.75 + Math.sin(t * 6) * 0.05);
        const glow = ctx.createRadialGradient(FROG_X, fy + fh / 2, 4, FROG_X, fy + fh / 2, r);
        glow.addColorStop(0, `rgba(255,40,30,${0.5 * redness})`);
        glow.addColorStop(1, 'rgba(255,40,30,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(FROG_X - r, fy + fh / 2 - r, r * 2, r * 2);
      }
      if (f) ctx.drawImage(f, Math.round(fx), Math.round(fy), fw, fh);
      else {
        ctx.fillStyle = `rgb(${Math.round(80 + 170 * redness)},${Math.round(160 - 120 * redness)},70)`;
        ctx.fillRect(fx, fy, fw, fh);
      }
      const head = { x: FROG_X, y: fy };

      // 已经用上的道具留在小蛙身上
      drawProps(ctx, cast, hits, step, local, t, head, fw, fh, fy);

      // 角色：依次走进来站成一排，正在出手的那个高亮跳一下
      for (let i = 0; i < 5; i++) {
        if (step < i && !outro) continue;
        const slotX = 14 + i * 24;
        const walk = step === i && !outro ? ease(clamp01(local / 0.6)) : 1;
        const x = Math.round(-30 + (slotX + 30) * walk);
        let y = GROUND;
        if (step === i && !outro && local < 0.6) y -= Math.abs(Math.round(Math.sin(local * 18) * 2)); // 走路一颠一颠
        if (outro) y -= Math.max(0, Math.round(Math.sin(t * 8 + i) * 6)); // 欢呼跳
        const npc = cast[i].npc;
        if (npc) ctx.drawImage(npc, x, y - npc.height);
        else {
          ctx.fillStyle = ['#F4F5F7', '#6FB4F2', '#FFE14D', '#4E9A3E', '#B88A5A'][i];
          ctx.fillRect(x, y - 30, 18, 30);
        }
        // 正在出手的人举着道具
        if (step === i && !outro && local >= 0.6 && local < 1.0 && cast[i].item) ctx.drawImage(cast[i].item!, x + 14, y - 40);
      }

      setCap(outro ? text.outro : step < 0 ? text.intro : text.captions[step] ?? '');
    };
    requestAnimationFrame(draw);
  });
}

/** 五样道具：飞过去（出手那一下）+ 留在小蛙身上（打完以后） */
function drawProps(
  ctx: CanvasRenderingContext2D,
  cast: Cast[],
  hits: number,
  step: number,
  local: number,
  t: number,
  head: { x: number; y: number },
  fw: number,
  fh: number,
  fy: number,
): void {
  const cy = fy + fh / 2;
  const act = (i: number) => (step === i && local >= 1 && local < 2 ? (local - 1) / 1 : -1); // 0~1 = 正在飞
  const from = (i: number) => ({ x: 14 + i * 24 + 16, y: GROUND - 36 });

  // 0 · 1900 的帽子：抛物线飞到小蛙头上
  const hat = cast[0].item;
  if (hits >= 1 && hat) ctx.drawImage(hat, Math.round(head.x - hat.width), Math.round(head.y - hat.height * 2 + 6), hat.width * 2, hat.height * 2);
  else if (act(0) >= 0 && hat) {
    const k = act(0);
    const a = from(0);
    const x = a.x + (head.x - hat.width - a.x) * k;
    const y = a.y + (head.y - hat.height * 2 + 6 - a.y) * k - Math.sin(k * Math.PI) * 40;
    ctx.drawImage(hat, Math.round(x), Math.round(y), hat.width * 2, hat.height * 2);
  }

  // 1 · 微岚的钢笔：绕小蛙画一圈金色封印
  const sealR = Math.max(fw, fh) * 0.62;
  const sealK = hits >= 2 ? 1 : act(1) >= 0 ? act(1) : 0;
  if (sealK > 0) {
    ctx.strokeStyle = `rgba(255, 225, 77, ${0.75 + Math.sin(t * 8) * 0.2})`;
    ctx.lineWidth = 1;
    const segs = Math.floor(48 * sealK);
    for (let s = 0; s < segs; s++) {
      const a = (s / 48) * Math.PI * 2 - Math.PI / 2;
      ctx.fillStyle = '#FFE14D';
      ctx.fillRect(Math.round(head.x + Math.cos(a) * sealR), Math.round(cy + Math.sin(a) * sealR), 1, 1);
      if (s % 8 === 0) ctx.fillRect(Math.round(head.x + Math.cos(a) * (sealR - 3)), Math.round(cy + Math.sin(a) * (sealR - 3)), 2, 2);
    }
    const pen = cast[1].item;
    if (pen && hits < 2) {
      const a = sealK * Math.PI * 2 - Math.PI / 2;
      ctx.drawImage(pen, Math.round(head.x + Math.cos(a) * sealR - 4), Math.round(cy + Math.sin(a) * sealR - 18));
    }
  }

  // 2 · 小六的吉他：一圈圈声波往小蛙那边推
  if (act(2) >= 0) {
    const a = from(2);
    for (let w = 0; w < 4; w++) {
      const k = (act(2) * 3 + w * 0.25) % 1;
      const x = a.x + (head.x - a.x) * k;
      ctx.strokeStyle = `rgba(111, 180, 242, ${1 - k})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, cy, 6 + k * 10, -0.9, 0.9);
      ctx.stroke();
    }
  }

  // 3 · 程勃的弓箭：一支箭飞过去，张开一张网罩住
  const netK = hits >= 4 ? 1 : act(3) >= 0.5 ? (act(3) - 0.5) * 2 : 0;
  if (act(3) >= 0 && act(3) < 0.5) {
    const k = act(3) * 2;
    const a = from(3);
    const x = a.x + (head.x - a.x) * k;
    const y = a.y + (cy - a.y) * k - Math.sin(k * Math.PI) * 14;
    ctx.fillStyle = '#F4F5F7';
    ctx.fillRect(Math.round(x) - 6, Math.round(y), 7, 1);
    ctx.fillStyle = '#B8BEC8';
    ctx.fillRect(Math.round(x), Math.round(y) - 1, 2, 3);
  }
  if (netK > 0) {
    const half = (fw / 2 + 6) * netK;
    const top = fy - 4;
    ctx.fillStyle = 'rgba(244, 245, 247, 0.8)';
    for (let x = -half; x <= half; x += 6) ctx.fillRect(Math.round(head.x + x), top, 1, GROUND - top);
    for (let y = top; y < GROUND; y += 6) ctx.fillRect(Math.round(head.x - half), y, Math.round(half * 2), 1);
  }

  // 4 · 马特的积木：一块块落下，搭成笼子的柱子和顶
  const cageK = hits >= 5 ? 1 : act(4) >= 0 ? act(4) : 0;
  if (cageK > 0) {
    const half = fw / 2 + 10;
    const top = fy - 14;
    const colors = ['#E8464F', '#FFE14D', '#6FB4F2', '#4E9A3E'];
    const blocks: Array<[number, number]> = [];
    for (let y = GROUND - 8; y >= top; y -= 8) {
      blocks.push([head.x - half, y], [head.x + half - 8, y]);
    }
    for (let x = head.x - half + 8; x < head.x + half - 8; x += 8) blocks.push([x, top]);
    const shown = Math.floor(blocks.length * cageK);
    blocks.slice(0, shown).forEach(([x, y], i) => {
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(Math.round(x), Math.round(y), 8, 8);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(Math.round(x), Math.round(y) + 7, 8, 1);
      ctx.fillRect(Math.round(x) + 7, Math.round(y), 1, 8);
    });
    // 正在落下的那一块
    if (cageK < 1 && shown < blocks.length) {
      const [x, y] = blocks[shown];
      const fall = (act(4) * blocks.length) % 1;
      ctx.fillStyle = colors[shown % colors.length];
      ctx.fillRect(Math.round(x), Math.round(y - 30 * (1 - fall)), 8, 8);
    }
  }
}
