import { H, W, drawPlayer } from '../paint';
import { PALETTE as C } from '../sprites';
import { caption, clamp, rand, runMiniGame } from './kit';
import type { MiniGameFactory } from './types';

/**
 * 第 1 关（1900）· 暴风雨里的平衡木
 *
 * 画面：主角站在一根横木上，暗蓝色的暴风雨（斜的雨线、偶尔一道闪电把画面照亮），
 *       顶部字幕「在暴风雨中保持平衡 10 秒」+ 倒计时，底部一个小水平仪。
 * 玩法：风把主角往一侧吹（风向、风力隔一会儿随机变），按 ← → 把它拉回来。
 * 判定：倾斜超过 tiltLimit 度就掉下去 → 失败；坚持 seconds 秒 → 成功。
 *
 * 倾斜的算法（每一帧）：角加速度 = 风 + fall × 现在的倾斜（越歪越容易倒）− damping × 转动速度 + push × 按键方向
 * 难度数字都在 game.json → 第 1 关 minigame.settings，说明见那里。
 */
const play: MiniGameFactory = (host) =>
  runMiniGame(host, (kit) => {
    const seconds = kit.num('seconds', 10);
    const limit = kit.num('tiltLimit', 30);
    const windMin = kit.num('windMin', 12);
    const windMax = kit.num('windMax', 30);
    const changeMin = kit.num('windChangeMin', 1.0);
    const changeMax = kit.num('windChangeMax', 2.2);
    const fall = kit.num('fall', 2.0);
    const push = kit.num('push', 70);
    const damping = kit.num('damping', 1.6);
    const playerPath = host.player;

    let tilt = 0; // 度，正 = 往右歪
    let spin = 0; // 度/秒
    let wind = 0;
    let windTarget = 0;
    let nextChange = 0.6; // 开始后先安静一小会儿
    let flash = 0; // 闪电亮度 0~1
    let nextBolt = rand(1.5, 3.5);
    let bolt: number[] = [];
    let fallen = 0; // 掉下去以后的动画时间
    const drops = Array.from({ length: 70 }, () => ({ x: rand(0, W + 60), y: rand(0, H), v: rand(220, 320) }));

    const BEAM_Y = 128;
    const CX = W / 2;

    return {
      update(dt) {
        const t = kit.elapsed();
        if (t >= nextChange) {
          windTarget = (Math.random() < 0.5 ? -1 : 1) * rand(windMin, windMax);
          nextChange = t + rand(changeMin, changeMax);
        }
        wind += (windTarget - wind) * Math.min(1, dt * 2.5);
        const input = (host.input.held.right ? 1 : 0) - (host.input.held.left ? 1 : 0);
        spin += (wind + fall * tilt - damping * spin + push * input) * dt;
        tilt += spin * dt;
        if (Math.abs(tilt) > limit) {
          kit.end(false, 1.1); // 先播掉下去的动画
          return;
        }
        if (t >= seconds) kit.end(true, 0.5);
      },

      draw(dt) {
        const p = kit.p;
        // 暴风雨的天：暗蓝，越往下越深
        p.clear(C.navy);
        p.rect(0, H * 0.55, W, H * 0.45, C.night, 0.6);
        // 远处的海浪
        for (let x = 0; x < W; x += 4) {
          const y = 150 + Math.sin(x * 0.06 + performance.now() / 500) * 3;
          p.rect(x, y, 4, H - y, C.night);
        }
        // 闪电：偶尔一道，整个画面亮一下
        nextBolt -= dt;
        if (nextBolt <= 0) {
          flash = 1;
          nextBolt = rand(2.5, 5);
          bolt = [rand(30, W - 30)];
          for (let i = 1; i < 7; i++) bolt.push(bolt[i - 1] + rand(-14, 14));
        }
        if (flash > 0.3 && bolt.length) {
          for (let i = 0; i < bolt.length - 1; i++) {
            const y0 = 16 + i * 14;
            const x0 = bolt[i];
            const x1 = bolt[i + 1];
            for (let k = 0; k < 14; k++) p.rect(Math.round(x0 + ((x1 - x0) * k) / 14), y0 + k, 2, 1, C.warm, flash);
          }
        }
        // 斜的雨线（风越大越斜）
        const slant = 0.35 + Math.abs(wind) / 80;
        const dir = wind >= 0 ? 1 : -1;
        for (const d of drops) {
          d.y += d.v * dt;
          d.x += d.v * slant * dir * dt;
          if (d.y > H) {
            d.y -= H + 10;
            d.x = rand(-60, W + 60);
          }
          for (let k = 0; k < 6; k++) p.rect(Math.round(d.x - k * slant * dir), Math.round(d.y - k), 1, 1, C.silver, 0.55);
        }

        // 横木（两头立柱）
        p.rect(CX - 90, BEAM_Y, 180, 5, C.walnut);
        p.rect(CX - 90, BEAM_Y + 5, 180, 1, C.night);
        p.rect(CX - 84, BEAM_Y + 6, 4, H - BEAM_Y, C.walnut);
        p.rect(CX + 80, BEAM_Y + 6, 4, H - BEAM_Y, C.walnut);

        // 主角：以脚底为轴倾斜；掉下去时往倾斜那边滑、往下掉
        let angle = tilt;
        let x = CX;
        let y = BEAM_Y;
        if (kit.phase() === 'over' && Math.abs(tilt) > limit) {
          fallen += dt;
          const side = Math.sign(tilt);
          angle = tilt + side * fallen * 160;
          x += side * fallen * 50;
          y += fallen * fallen * 260;
        }
        p.rotated(x, y, (angle * Math.PI) / 180, () => drawPlayer(p, playerPath, x, y, tilt >= 0 ? 1 : -1));

        // 风向：画面边上一排箭头，风越大越多
        const arrows = Math.round(Math.abs(wind) / 8);
        for (let i = 0; i < arrows; i++) {
          const ax = wind > 0 ? 18 + i * 9 : W - 18 - i * 9;
          p.text(wind > 0 ? '›' : '‹', ax, 76, 14, C.silver, 'center', 700, 0.7);
        }

        // 小水平仪：底下一条槽，气泡跟着倾斜跑；两头红线 = 掉下去的界限
        const lx = CX - 50;
        const ly = 162;
        p.pixelBox(lx - 3, ly - 4, 106, 12, C.silver, C.night);
        const danger = Math.abs(tilt) / limit;
        const bx = CX + clamp(tilt / limit, -1, 1) * 46;
        p.rect(lx + 1, ly - 1, 1, 6, C.warm);
        p.rect(lx + 98, ly - 1, 1, 6, C.warm);
        p.rect(CX - 0.5, ly - 1, 1, 6, C.silverDim);
        p.rect(bx - 4, ly, 8, 4, danger > 0.7 ? C.warm : C.green);

        // 闪电时整个画面亮一下
        if (flash > 0) {
          p.rect(0, 0, W, H, C.white, flash * 0.45);
          flash = Math.max(0, flash - dt * 3);
        }

        // 顶部字幕 + 倒计时
        const left = Math.max(0, seconds - kit.elapsed());
        caption(p, host.level.minigame.rule, `${left.toFixed(1)}s`);
      },
    };
  });

export default play;
