import { H, W, drawPlayer, gameImage, type Painter } from '../paint';
import { PALETTE as C } from '../sprites';
import { caption, rand, runMiniGame } from './kit';
import type { MiniGameFactory } from './types';

/**
 * 第 4 关（程勃）· 射箭
 *
 * 画面：主角站在画面下方正中，往上射；上方一根绳子，靶子挂在上面从右往左一个一个滑过。
 * 玩法：按操作键（空格 / ↑ / 手机右下角）放箭。箭往上飞要一点时间，所以要提前放（预判）。
 *       每个靶子只能射一箭：射中算中；射偏了，或者一箭没射让它滑走了，算没中。
 * 判定：中 needHits 个 → 成功；没中 allowMiss 个 → 失败（默认 5 个靶子，中 3 个成功，没中 3 个失败）。
 *
 * 难度数字在 game.json → 第 4 关 minigame.settings。默认值是按「普通人试 2 次左右能过」调的：
 * 靶子越快（targetSpeed）、越小（targetRadius）、箭越慢（arrowSpeed，要提前得越多）就越难。
 */
const LANE_Y = 40; // 靶心高度
const BOW_Y = 136; // 箭从这里出发（离靶道 96 格）
const AIM_X = W / 2;

interface Target {
  speed: number;
  x: number;
  state: 'flying' | 'hit' | 'missed';
  /** 被射中后往下掉的动画 */
  fall: number;
}

interface Arrow {
  y: number;
  target: Target;
  done: boolean;
}

const play: MiniGameFactory = (host) =>
  runMiniGame(
    host,
    (kit) => {
      const total = Math.max(1, Math.round(kit.num('targets', 5)));
      const need = Math.max(1, Math.round(kit.num('needHits', 3)));
      const allowMiss = Math.max(1, Math.round(kit.num('allowMiss', 3)));
      const speed = kit.num('targetSpeed', 80);
      const jitter = kit.num('speedJitter', 0.2);
      const arrowSpeed = kit.num('arrowSpeed', 170);
      const radius = kit.num('targetRadius', 8);
      const gap = kit.num('targetGap', 0.7);

      let spawned = 0;
      let current: Target | null = null;
      const gone: Target[] = []; // 判完了还在画面上（掉下去 / 滑走）的靶子
      let nextIn = 0.4;
      let arrow: Arrow | null = null;
      const spent: Arrow[] = []; // 射偏了继续往上飞的箭
      let hits = 0;
      let misses = 0;
      const results: Array<'hit' | 'miss'> = [];
      let draw = 0; // 拉弓的小动画

      const judge = (t: Target, ok: boolean) => {
        t.state = ok ? 'hit' : 'missed';
        results.push(ok ? 'hit' : 'miss');
        if (ok) hits++;
        else misses++;
        gone.push(t);
        current = null;
        nextIn = gap;
        if (hits >= need) kit.end(true, 0.9);
        else if (misses >= allowMiss) kit.end(false, 0.9);
        else if (spawned >= total && !current) kit.end(hits >= need, 0.9);
      };

      return {
        key(k) {
          if (k !== 'action' || arrow || !current || current.state !== 'flying') return;
          // 每个靶子一箭：这一箭射出去，这个靶子就等结果了
          arrow = { y: BOW_Y, target: current, done: false };
          draw = 1;
        },

        update(dt) {
          // 下一个靶子
          if (!current && spawned < total && kit.phase() === 'play') {
            nextIn -= dt;
            if (nextIn <= 0) {
              current = { speed: speed * (1 + rand(-jitter, jitter)), x: W + radius + 4, state: 'flying', fall: 0 };
              spawned++;
            }
          }
          const t = current;
          if (t) {
            t.x -= t.speed * dt;
            // 一箭没射就滑出画面左边：没中
            if (t.x < -radius - 4 && !arrow) judge(t, false);
          }
          for (const g of gone) {
            if (g.state === 'hit') g.fall += dt;
            else g.x -= g.speed * dt;
          }
          // 箭往上飞；箭头到靶道那一刻看靶心离得多远
          const a = arrow;
          if (a) {
            a.y -= arrowSpeed * dt;
            if (!a.done && a.y <= LANE_Y) {
              a.done = true;
              const ok = Math.abs(a.target.x - AIM_X) <= radius + 1.5;
              if (ok) a.y = LANE_Y;
              else spent.push(a);
              arrow = null;
              judge(a.target, ok);
            }
          }
          for (const s of spent) s.y -= arrowSpeed * dt;
          draw = Math.max(0, draw - dt * 4);
        },

        draw() {
          const p = kit.p;
          p.clear(C.navy);
          const bg = gameImage(host.level.background);
          if (bg) {
            const bw = Math.round((bg.naturalWidth / bg.naturalHeight) * H);
            p.image(bg, Math.round((W - bw) / 2), 0, bw, H);
          }
          p.rect(0, 0, W, H, C.night, 0.15);

          // 挂靶子的绳子
          p.rect(0, LANE_Y - 16, W, 1, C.walnut);
          // 准星那一列：一条淡淡的虚线，看得出箭会往哪儿飞
          for (let y = LANE_Y + 12; y < BOW_Y - 4; y += 6) p.rect(AIM_X, y, 1, 3, C.white, 0.35);

          for (const g of gone) {
            if (g.state === 'hit') drawTarget(p, g.x, LANE_Y + g.fall * g.fall * 160, radius, true);
            else drawTarget(p, g.x, LANE_Y, radius, false, 0.45);
          }
          if (current) drawTarget(p, current.x, LANE_Y, radius, false);

          // 箭
          for (const s of spent) drawArrow(p, AIM_X, s.y);
          if (arrow) drawArrow(p, AIM_X, arrow.y);
          for (const g of gone) if (g.state === 'hit') drawArrow(p, g.x, LANE_Y + g.fall * g.fall * 160 + 3);

          // 主角 + 弓（拉弓时弓弦往后缩一下）
          drawPlayer(p, host.player, AIM_X - 10, 160, 1);
          drawBow(p, AIM_X, BOW_Y + 6, draw);

          // 顶部：规则 + 中 / 没中
          caption(p, host.level.minigame.rule, `中 ${hits}/${need}  没中 ${misses}/${allowMiss}`);
          // 左上：5 个小圈，看已经射了几个、哪个中了
          for (let i = 0; i < total; i++) {
            const r = results[i];
            const x = 10 + i * 10;
            p.rect(x, 21, 7, 7, C.night, 0.6);
            p.rect(x + 1, 22, 5, 5, r === 'hit' ? C.warm : r === 'miss' ? C.silverDim : C.navy);
          }
        },
      };
    },
    { actionOnly: true },
  );

/** 靶子：白 / 天蓝 / 暖白三圈，挂在绳子上；faded = 判完滑走的（变淡） */
function drawTarget(p: Painter, cx: number, cy: number, r: number, hit: boolean, alpha = 1): void {
  const x = Math.round(cx);
  const y = Math.round(cy);
  if (!hit) p.rect(x, y - r - 8, 1, 8, C.silver, alpha); // 吊绳
  disc(p, x, y, r, C.white, alpha);
  disc(p, x, y, Math.max(1, Math.round(r * 0.66)), C.sky, alpha);
  disc(p, x, y, Math.max(1, Math.round(r * 0.3)), C.warm, alpha);
}

function disc(p: Painter, cx: number, cy: number, r: number, color: string, alpha: number): void {
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.floor(Math.sqrt(r * r - dy * dy));
    p.rect(cx - half, cy + dy, half * 2 + 1, 1, color, alpha);
  }
}

/** 箭：箭头朝上，(x, y) 是箭头尖 */
function drawArrow(p: Painter, x: number, y: number): void {
  const ax = Math.round(x);
  const ay = Math.round(y);
  p.rect(ax - 1, ay, 3, 2, C.silver);
  p.rect(ax, ay - 1, 1, 1, C.silver);
  p.rect(ax, ay + 2, 1, 14, C.walnut);
  p.rect(ax - 1, ay + 14, 1, 3, C.white);
  p.rect(ax + 1, ay + 14, 1, 3, C.white);
}

/** 弓：一道胡桃木弧 + 弓弦；pull 0~1 是拉弓的程度 */
function drawBow(p: Painter, x: number, y: number, pull: number): void {
  for (let i = -9; i <= 9; i++) {
    const bend = Math.round((1 - (i * i) / 81) * 4);
    p.rect(x - 8 + i + 8, y - bend, 1, 2, C.walnut);
  }
  const back = Math.round(pull * 3);
  p.rect(x - 9, y + 1, 1, 1, C.silver);
  p.rect(x + 9, y + 1, 1, 1, C.silver);
  for (let i = -8; i <= 8; i++) p.rect(x + i, y + 1 + Math.round(back * (1 - Math.abs(i) / 8)), 1, 1, C.white, 0.8);
}

export default play;
