import { H, W, drawPlayer, gameImage } from '../paint';
import { PALETTE as C } from '../sprites';
import { caption, runMiniGame } from './kit';
import type { MiniGameFactory } from './types';

/**
 * 第 2 关（微岚）· 送信到邮局
 *
 * 画面：横版卷轴，主角拿着一封信自动向右跑，终点是邮局。
 * 玩法：按操作键（空格 / ↑ / 手机右下角）跳，跳过 8 个障碍：水坑、台阶、箱子、横着飘过来的信纸。
 * 判定：碰到障碍 → 失败；跑到邮局 → 成功（信投进邮筒有一个小动画）。
 *
 * 障碍的顺序和间距写在 game.json → 第 2 关 minigame.settings.obstacles：
 *   { "type": "box", "gap": 270 }  gap = 离上一个障碍多远（第一个是离起点多远），单位是像素格，
 *   主角每秒跑 speed 格。全程时间 ≈（所有 gap 加起来 + postOfficeGap）÷ speed。
 */
type Kind = 'puddle' | 'step' | 'box' | 'letter';

interface Obstacle {
  kind: Kind;
  /** 主角跑到这里时碰上它（世界坐标） */
  at: number;
  w: number;
  h: number;
  /** 离地多高（飘着的信纸才有） */
  lift: number;
}

const SIZE: Record<Kind, { w: number; h: number; lift: number }> = {
  puddle: { w: 24, h: 4, lift: 0 }, // 很扁，但站在里面（没跳起来）就算踩到
  step: { w: 26, h: 10, lift: 0 },
  box: { w: 14, h: 14, lift: 0 },
  letter: { w: 12, h: 8, lift: 9 },
};

const DEFAULT_OBSTACLES = [
  { type: 'puddle', gap: 280 },
  { type: 'box', gap: 270 },
  { type: 'step', gap: 250 },
  { type: 'letter', gap: 300 },
  { type: 'box', gap: 260 },
  { type: 'puddle', gap: 290 },
  { type: 'step', gap: 250 },
  { type: 'letter', gap: 300 },
];

const GROUND = 150;
const PX = 64; // 主角在画面上的位置
const HIT_W = 10;
const HIT_H = 26;

const play: MiniGameFactory = (host) =>
  runMiniGame(
    host,
    (kit) => {
      const speed = kit.num('speed', 96);
      const jumpV = kit.num('jumpVelocity', 270);
      const gravity = kit.num('gravity', 760);
      const letterSpeed = kit.num('letterSpeed', 40);
      const officeGap = kit.num('postOfficeGap', 220);
      const forgive = kit.num('hitboxMargin', 2);

      let at = 0;
      const obstacles: Obstacle[] = [];
      for (const o of kit.list<{ type?: string; gap?: number }>('obstacles', DEFAULT_OBSTACLES)) {
        const kind = (o.type && o.type in SIZE ? o.type : 'box') as Kind;
        at += typeof o.gap === 'number' && o.gap > 0 ? o.gap : 260;
        obstacles.push({ kind, at, ...SIZE[kind] });
      }
      const mailboxAt = at + officeGap;

      let x = 0; // 主角跑了多远
      let y = 0; // 离地多高
      let vy = 0;
      let buffered = 0; // 提前一点按跳也算（落地瞬间自动跳）
      let step = 0;
      let state: 'run' | 'hit' | 'deliver' = 'run';
      let anim = 0;

      /** 飘着的信纸自己也往左飘：算它现在在世界里的哪儿 */
      const posOf = (o: Obstacle) => (o.kind === 'letter' ? o.at + letterSpeed * (o.at / speed - x / speed) : o.at);

      const jump = () => {
        if (y <= 0 && state === 'run') vy = jumpV;
        else buffered = 0.12;
      };

      return {
        key(k) {
          if (k === 'action') jump();
        },

        update(dt) {
          if (state === 'run') {
            x += speed * dt;
            step += dt * 14;
            vy -= gravity * dt;
            y = Math.max(0, y + vy * dt);
            if (y === 0) {
              vy = 0;
              if (buffered > 0) vy = jumpV;
            }
            buffered = Math.max(0, buffered - dt);

            // 碰撞：主角的框和障碍的框重叠就算碰到（四周各让 hitboxMargin 格，别太严）
            for (const o of obstacles) {
              const ox = posOf(o);
              if (Math.abs(ox - x) > 40) continue;
              const bob = o.kind === 'letter' ? Math.sin(kit.elapsed() * 5 + o.at) * 3 : 0;
              const oBottom = o.lift + bob;
              const overlapX = x + HIT_W / 2 - forgive > ox - o.w / 2 && x - HIT_W / 2 + forgive < ox + o.w / 2;
              const overlapY = y + forgive < oBottom + o.h && y + HIT_H - forgive > oBottom;
              if (overlapX && overlapY) {
                state = 'hit';
                kit.end(false, 0.9);
                return;
              }
            }
            if (x >= mailboxAt - 18) {
              state = 'deliver';
              anim = 0;
              y = 0;
              kit.end(true, 1.6);
            }
          }
        },

        draw(dt) {
          const p = kit.p;
          anim += dt;
          if (state !== 'run') step = 0;
          const cam = x - PX;

          // 背景：微岚的书房图横着接起来，慢一点移动（远处）
          p.clear(C.navy);
          const bg = gameImage(host.level.background);
          if (bg) {
            const bw = Math.round((bg.naturalWidth / bg.naturalHeight) * H);
            const off = -Math.round((((cam * 0.5) % bw) + bw) % bw);
            for (let bx = off; bx < W; bx += bw) p.image(bg, bx, 0, bw, H);
            p.rect(0, 0, W, H, C.night, 0.25);
          }
          // 地面：一条石板路
          p.rect(0, GROUND, W, H - GROUND, C.silverDim);
          p.rect(0, GROUND, W, 2, C.gray);
          for (let gx = -Math.round(cam % 20); gx < W; gx += 20) p.rect(gx, GROUND + 8, 10, 1, C.silver);

          // 邮局 + 邮筒（终点）
          const mx = Math.round(mailboxAt - cam);
          if (mx < W + 120) drawPostOffice(p, mx, state === 'deliver' ? anim : -1);

          // 障碍
          for (const o of obstacles) {
            const ox = Math.round(posOf(o) - cam);
            if (ox < -30 || ox > W + 30) continue;
            const bob = o.kind === 'letter' ? Math.sin(kit.elapsed() * 5 + o.at) * 3 : 0;
            drawObstacle(p, o, ox, GROUND - o.lift - bob);
          }

          // 主角 + 手里的信（投信动画时信飞走了）
          const hit = state === 'hit';
          const bottom = GROUND - Math.round(y) + (hit ? Math.min(6, anim * 20) : 0);
          if (!hit || Math.floor(anim * 10) % 2 === 0) drawPlayer(p, host.player, PX, bottom, 1, y > 0 ? 0 : step);
          if (state !== 'deliver') {
            p.rect(PX + 5, bottom - 16, 8, 6, C.white);
            p.rect(PX + 5, bottom - 16, 8, 1, C.silver);
            p.rect(PX + 8, bottom - 14, 2, 1, C.silver);
          }

          // 顶部：规则 + 离邮局还有多远
          const left = Math.max(0, Math.round((mailboxAt - x) / 10));
          caption(p, host.level.minigame.rule, state === 'deliver' ? '✉' : `${left} m`);
          const prog = Math.min(1, x / mailboxAt);
          const barW = W - 16 - p.reserveRight; // 右边让开「放弃」按钮
          p.rect(8, 18, barW, 2, C.night, 0.6);
          p.rect(8, 18, Math.round(barW * prog), 2, C.warm);
        },
      };
    },
    { actionOnly: true },
  );

function drawObstacle(p: import('../paint').Painter, o: Obstacle, cx: number, bottom: number): void {
  const x = cx - o.w / 2;
  switch (o.kind) {
    case 'puddle':
      p.rect(x, GROUND - 1, o.w, 3, C.sky);
      p.rect(x + 3, GROUND - 1, 6, 1, C.white, 0.8);
      break;
    case 'step':
      p.rect(x, bottom - o.h, o.w, o.h, C.gray);
      p.rect(x, bottom - o.h, o.w, 2, C.white);
      p.rect(x, bottom - 1, o.w, 1, C.silverDim);
      p.rect(x + o.w / 2, bottom - o.h + 3, 1, o.h - 3, C.silver);
      break;
    case 'box':
      p.rect(x, bottom - o.h, o.w, o.h, C.walnut);
      p.rect(x + 1, bottom - o.h + 1, o.w - 2, o.h - 2, '#7a5640');
      p.rect(x + o.w / 2 - 1, bottom - o.h, 2, o.h, C.warm);
      break;
    case 'letter':
      p.rect(x, bottom - o.h, o.w, o.h, C.white);
      p.rect(x, bottom - o.h, o.w, 1, C.silver);
      p.rect(x + 2, bottom - o.h + 2, o.w / 2, 1, C.silver);
      p.rect(x + 6, bottom - o.h + 1, 1, o.h - 2, C.silver, 0.5);
      break;
  }
}

/** 邮局：小房子 + 门口的绿色邮筒；t ≥ 0 时播投信动画（信飞进投信口、邮筒的小旗子立起来） */
function drawPostOffice(p: import('../paint').Painter, mx: number, t: number): void {
  // 房子
  const hx = mx + 14;
  p.rect(hx, GROUND - 58, 76, 58, C.white);
  p.rect(hx - 4, GROUND - 66, 84, 8, C.walnut);
  p.rect(hx + 8, GROUND - 52, 60, 12, C.navy);
  p.text('邮 局', hx + 38, GROUND - 46, 8, C.warm, 'center', 800);
  p.rect(hx + 30, GROUND - 30, 16, 30, C.walnut);
  p.rect(hx + 8, GROUND - 30, 14, 12, C.sky);
  p.rect(hx + 54, GROUND - 30, 14, 12, C.sky);
  // 邮筒
  p.rect(mx - 6, GROUND - 26, 12, 26, C.green);
  p.rect(mx - 7, GROUND - 28, 14, 3, '#3b7a2e');
  p.rect(mx - 4, GROUND - 20, 8, 2, C.night);
  // 小旗子：投进去以后立起来
  const up = t >= 0 && t > 0.7;
  if (up) {
    p.rect(mx + 6, GROUND - 34, 1, 10, C.silver);
    p.rect(mx + 7, GROUND - 34, 5, 4, C.warm);
  } else {
    p.rect(mx + 6, GROUND - 22, 6, 1, C.silver);
  }
  // 投信：信从主角手里沿一道弧线飞进投信口
  if (t >= 0 && t < 0.7) {
    const k = t / 0.7;
    const sx = PX + 9;
    const sy = GROUND - 13;
    const ex = mx;
    const ey = GROUND - 19;
    const lx = sx + (ex - sx) * k;
    const ly = sy + (ey - sy) * k - Math.sin(k * Math.PI) * 18;
    p.rect(lx - 4, ly - 3, 8 * (1 - k * 0.5), 6 * (1 - k * 0.5), C.white);
  }
  if (up) p.text('♥', mx, GROUND - 42 - Math.min(8, (t - 0.7) * 20), 9, C.warm, 'center', 800);
}

export default play;
