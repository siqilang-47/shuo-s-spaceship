import { H, W, gameImage, type Painter } from '../paint';
import { PALETTE as C } from '../sprites';
import { caption, rand, runMiniGame } from './kit';
import type { MiniGameFactory } from './types';

/**
 * 第 5 关（马特）· 搭积木
 *
 * 画面：左边桌上画着一座小房子的轮廓（由 6–9 块积木组成），右边散落着打乱的积木。
 * 玩法：用鼠标或手指把每块积木拖回轮廓里对应的位置（形状、颜色都一样的格子才放得进去），
 *       拖到离位置 snap 格以内会自动吸过去，松手就放好了（放好的不能再拖）。
 * 判定：seconds 秒内全部归位 → 成功；时间到 → 失败。
 *
 * 难度数字在 game.json → 第 5 关 minigame.settings：count（用几块，6–9）、seconds（限时）、snap（吸附距离）。
 * 积木一律从下往上取：count = 6 就是下面 6 块，房子照样站得住。
 */
interface Shape {
  /** 在轮廓里的位置和大小（单位：格子，1 格 = UNIT 像素格） */
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

/** 小房子：从下往上 9 块（count 小于 9 时只用下面的几块） */
const HOUSE: Shape[] = [
  { x: 0, y: 5, w: 4, h: 1, color: C.walnut },
  { x: 4, y: 5, w: 4, h: 1, color: C.walnut },
  { x: 0, y: 3, w: 2, h: 2, color: C.sky },
  { x: 6, y: 3, w: 2, h: 2, color: C.green },
  { x: 2, y: 3, w: 4, h: 2, color: C.warm },
  { x: 0, y: 2, w: 8, h: 1, color: C.white },
  { x: 1, y: 1, w: 2, h: 1, color: C.green },
  { x: 5, y: 1, w: 2, h: 1, color: C.sky },
  { x: 2, y: 0, w: 4, h: 1, color: C.warm },
];

const UNIT = 11;
const OUT_X = 26; // 轮廓左上角
const OUT_Y = 62;
const TABLE_Y = OUT_Y + 6 * UNIT; // 桌面
const PILE = { x0: 170, x1: 306, y0: 34, y1: TABLE_Y }; // 散落的地方

interface Piece {
  shape: Shape;
  /** 现在的左上角（像素格） */
  x: number;
  y: number;
  /** 放进了哪个格子（null = 还没放好） */
  slot: number | null;
}

const play: MiniGameFactory = (host) =>
  runMiniGame(
    host,
    (kit) => {
      const count = Math.max(1, Math.min(HOUSE.length, Math.round(kit.num('count', 8))));
      const seconds = kit.num('seconds', 20);
      const snap = kit.num('snap', 14);
      const shapes = HOUSE.slice(0, count);
      const slotFilled = shapes.map(() => false);
      const key = (s: Shape) => `${s.w}x${s.h}:${s.color}`;

      // 打乱：一块一块随便放进右边，尽量别叠在一起
      const pieces: Piece[] = [];
      for (const shape of [...shapes].sort(() => Math.random() - 0.5)) {
        const w = shape.w * UNIT;
        const h = shape.h * UNIT;
        let best = { x: PILE.x0, y: PILE.y0, overlap: Infinity };
        for (let tries = 0; tries < 40; tries++) {
          const x = Math.round(rand(PILE.x0, PILE.x1 - w));
          const y = Math.round(rand(PILE.y0, PILE.y1 - h));
          const overlap = pieces.reduce((sum, q) => sum + area(x, y, w, h, q), 0);
          if (overlap < best.overlap) best = { x, y, overlap };
          if (!overlap) break;
        }
        pieces.push({ shape, x: best.x, y: best.y, slot: null });
      }

      const slotPos = (i: number) => ({ x: OUT_X + shapes[i].x * UNIT, y: OUT_Y + shapes[i].y * UNIT });
      /** 离 (x, y) 最近、形状颜色一样、还空着的格子（在 snap 以内才算） */
      const nearSlot = (pc: Piece): number | null => {
        let best: number | null = null;
        let bd = snap;
        shapes.forEach((s, i) => {
          if (slotFilled[i] || key(s) !== key(pc.shape)) return;
          const sp = slotPos(i);
          const d = Math.hypot(sp.x - pc.x, sp.y - pc.y);
          if (d <= bd) {
            bd = d;
            best = i;
          }
        });
        return best;
      };

      let drag: { piece: Piece; dx: number; dy: number; id: number } | null = null;
      let doneAt = -1;
      let flash = 0;

      const canvas = kit.canvas;
      canvas.style.touchAction = 'none'; // 手机上手指拖积木时不要滚动页面
      const active = () => kit.phase() === 'play' && !kit.paused();
      const onDown = (e: PointerEvent) => {
        if (!active() || drag) return;
        const g = kit.toGrid(e.clientX, e.clientY);
        // 从最上面那块开始找（后画的在上面）
        for (let i = pieces.length - 1; i >= 0; i--) {
          const pc = pieces[i];
          if (pc.slot !== null) continue;
          const pad = 3; // 手指粗，四周多算一点
          if (g.x >= pc.x - pad && g.x <= pc.x + pc.shape.w * UNIT + pad && g.y >= pc.y - pad && g.y <= pc.y + pc.shape.h * UNIT + pad) {
            drag = { piece: pc, dx: g.x - pc.x, dy: g.y - pc.y, id: e.pointerId };
            pieces.splice(i, 1);
            pieces.push(pc); // 拿起来的放到最上面
            try {
              canvas.setPointerCapture(e.pointerId); // 手指拖出画面也还算在拖
            } catch {
              // 个别浏览器不支持，照样能拖
            }
            e.preventDefault();
            return;
          }
        }
      };
      const onMove = (e: PointerEvent) => {
        if (!drag || e.pointerId !== drag.id) return;
        if (!active()) return;
        const g = kit.toGrid(e.clientX, e.clientY);
        const pc = drag.piece;
        pc.x = Math.max(0, Math.min(W - pc.shape.w * UNIT, g.x - drag.dx));
        pc.y = Math.max(18, Math.min(H - pc.shape.h * UNIT, g.y - drag.dy));
      };
      const onUp = (e: PointerEvent) => {
        if (!drag || e.pointerId !== drag.id) return;
        if (e.type === 'pointerup') onMove(e); // 松手的位置也算（快速拖动或手机上，最后一下移动有时收不到）
        const pc = drag.piece;
        drag = null;
        if (!active()) return;
        const slot = nearSlot(pc);
        if (slot === null) return;
        // 吸过去、放好
        const sp = slotPos(slot);
        pc.x = sp.x;
        pc.y = sp.y;
        pc.slot = slot;
        slotFilled[slot] = true;
        flash = 1;
        if (slotFilled.every(Boolean)) {
          doneAt = kit.elapsed();
          kit.end(true, 1.1);
        }
      };
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onUp);

      return {
        update() {
          if (kit.elapsed() >= seconds) kit.end(false, 0.6);
        },

        draw(dt) {
          const p = kit.p;
          p.clear(C.night);
          const bg = gameImage(host.level.background);
          if (bg) {
            const bw = Math.round((bg.naturalWidth / bg.naturalHeight) * H);
            p.image(bg, Math.round((W - bw) / 2), 0, bw, H);
          }
          // 桌子
          p.rect(0, TABLE_Y, W, H - TABLE_Y, C.walnut);
          p.rect(0, TABLE_Y, W, 2, '#7a5640');

          // 目标轮廓：每个格子一圈虚线 + 一点点它的颜色，看得出哪块放哪儿
          shapes.forEach((s, i) => {
            if (slotFilled[i]) return;
            const sp = slotPos(i);
            const w = s.w * UNIT;
            const h = s.h * UNIT;
            p.rect(sp.x, sp.y, w, h, s.color, 0.16);
            dashed(p, sp.x, sp.y, w, h, C.silver);
          });
          // 拖着的积木离格子够近：那个格子亮起来（松手就吸过去）
          if (drag) {
            const slot = nearSlot(drag.piece);
            if (slot !== null) {
              const sp = slotPos(slot);
              p.rect(sp.x - 1, sp.y - 1, drag.piece.shape.w * UNIT + 2, drag.piece.shape.h * UNIT + 2, C.warm, 0.5);
            }
          }

          // 积木（放好的先画，拖着的最后画）
          for (const pc of pieces) if (pc.slot !== null) drawBlock(p, pc.x, pc.y, pc.shape, false);
          for (const pc of pieces) if (pc.slot === null) drawBlock(p, pc.x, pc.y, pc.shape, drag?.piece === pc);

          // 放好一块：轮廓闪一下
          if (flash > 0) {
            p.rect(OUT_X - 2, OUT_Y - 2, 8 * UNIT + 4, 6 * UNIT + 4, C.warm, flash * 0.25);
            flash = Math.max(0, flash - dt * 4);
          }
          if (doneAt >= 0) p.text('♥', OUT_X + 4 * UNIT, OUT_Y - 12, 12, C.warm, 'center', 800);

          // 顶部：规则 + 倒计时；左上：放好了几块
          const left = Math.max(0, seconds - kit.elapsed());
          caption(p, host.level.minigame.rule, `${left.toFixed(1)}s`);
          const placed = slotFilled.filter(Boolean).length;
          p.text(`${placed} / ${count}`, 8, 23, 6, C.gray, 'left');
        },

        destroy() {
          canvas.removeEventListener('pointerdown', onDown);
          canvas.removeEventListener('pointermove', onMove);
          canvas.removeEventListener('pointerup', onUp);
          canvas.removeEventListener('pointercancel', onUp);
        },
      };
    },
    { noButtons: true },
  );

function area(x: number, y: number, w: number, h: number, q: Piece): number {
  const qw = q.shape.w * UNIT;
  const qh = q.shape.h * UNIT;
  const ox = Math.max(0, Math.min(x + w, q.x + qw) - Math.max(x, q.x));
  const oy = Math.max(0, Math.min(y + h, q.y + qh) - Math.max(y, q.y));
  return ox * oy;
}

/** 积木：实色 + 上亮下暗的边，看起来是一块一块的；lifted = 正被拖着（有影子） */
function drawBlock(p: Painter, x: number, y: number, s: Shape, lifted: boolean): void {
  const w = s.w * UNIT;
  const h = s.h * UNIT;
  const rx = Math.round(x);
  const ry = Math.round(y);
  if (lifted) p.rect(rx + 3, ry + 3, w, h, C.night, 0.45);
  p.rect(rx, ry, w, h, C.night);
  p.rect(rx + 1, ry + 1, w - 2, h - 2, s.color);
  p.rect(rx + 1, ry + 1, w - 2, 1, C.white, 0.45);
  p.rect(rx + 1, ry + h - 2, w - 2, 1, C.night, 0.3);
}

/** 虚线方框 */
function dashed(p: Painter, x: number, y: number, w: number, h: number, color: string): void {
  for (let i = 0; i < w; i += 3) {
    p.rect(x + i, y, 2, 1, color, 0.8);
    p.rect(x + i, y + h - 1, 2, 1, color, 0.8);
  }
  for (let j = 0; j < h; j += 3) {
    p.rect(x, y + j, 1, 2, color, 0.8);
    p.rect(x + w - 1, y + j, 1, 2, color, 0.8);
  }
}

export default play;
