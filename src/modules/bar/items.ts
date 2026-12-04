import type { Column, Option } from './recipes';

/**
 * 吧台上可以拖的东西：代码画的酒瓶、饮料、水果（SVG）。
 * drinks.json 每个选项的 shape 决定画成什么样，color 是酒 / 饮料 / 水果的颜色。
 * 选项的 image 文件在的话，界面会改用那张图（见 index.ts），这里只管代码画的。
 * 画布都是 80×100，底部对齐，冷白描边（docs/STYLE.md：不用金色）。
 */
const LINE = 'stroke="#f4f5f7" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"';
const GLASS = 'fill="rgba(244,245,247,0.16)"';
const LEAF = '#5fa84a';

export function itemSvg(col: Column, opt: Option): string {
  const c = opt.color;
  const shape = opt.shape ?? DEFAULT_SHAPE[col];
  const body = (col === 'base' ? BOTTLES : col === 'mixer' ? MIXERS : FRUITS)[shape] ?? (col === 'fruit' ? FRUITS.orange : col === 'base' ? BOTTLES.tall : MIXERS.bottle);
  return `<svg viewBox="0 0 80 100" aria-hidden="true">${body(c)}</svg>`;
}

const DEFAULT_SHAPE: Record<Column, string> = { base: 'tall', mixer: 'bottle', fruit: 'orange' };

/** 酒标：一条白色带子 + 一道细线 */
const label = (x: number, y: number, w: number, h: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="#f4f5f7"/><rect x="${x + 5}" y="${y + h / 2 - 1}" width="${w - 10}" height="2" fill="#12204a" opacity=".55"/>`;

const BOTTLES: Record<string, (c: string) => string> = {
  // 细高瓶（金酒、伏特加）
  tall: (c) => `
    <rect x="35" y="4" width="10" height="7" rx="1.5" fill="#b8bec8"/>
    <path d="M36 11 h8 v16 q14 6 14 20 v44 q0 5 -5 5 h-26 q-5 0 -5 -5 v-44 q0 -14 14 -20 z" ${GLASS} ${LINE}/>
    <path d="M24 58 h32 v33 q0 3 -3 3 h-26 q-3 0 -3 -3 z" fill="${c}" opacity=".9"/>
    ${label(24, 64, 32, 14)}`,
  // 方瓶（威士忌、龙舌兰）
  square: (c) => `
    <rect x="34" y="6" width="12" height="8" rx="1.5" fill="#b8bec8"/>
    <path d="M35 14 h10 v10 h12 q4 0 4 4 v64 q0 4 -4 4 h-34 q-4 0 -4 -4 v-64 q0 -4 4 -4 h12 z" ${GLASS} ${LINE}/>
    <path d="M21 46 h38 v46 q0 2 -2 2 h-34 q-2 0 -2 -2 z" fill="${c}" opacity=".9"/>
    ${label(21, 56, 38, 16)}`,
  // 圆肚瓶（朗姆酒）
  round: (c) => `
    <rect x="35" y="4" width="10" height="8" rx="1.5" fill="#b8bec8"/>
    <path d="M36 12 h8 v22 a28 28 0 1 1 -8 0 z" ${GLASS} ${LINE}/>
    <path d="M14 66 a26 26 0 0 0 52 0 z" fill="${c}" opacity=".9"/>
    ${label(24, 56, 32, 12)}`,
  // 扁酒壶形（白兰地）
  flask: (c) => `
    <rect x="35" y="6" width="10" height="7" rx="1.5" fill="#b8bec8"/>
    <path d="M36 13 h8 v10 q18 4 18 22 v44 q0 7 -7 7 h-30 q-7 0 -7 -7 v-44 q0 -18 18 -22 z" ${GLASS} ${LINE}/>
    <path d="M19 54 h42 v35 q0 5 -5 5 h-32 q-5 0 -5 -5 z" fill="${c}" opacity=".9"/>
    ${label(22, 60, 36, 14)}`,
};

const MIXERS: Record<string, (c: string) => string> = {
  // 屋顶形纸盒（牛奶、橙汁）
  carton: (c) => `
    <path d="M22 34 l6 -16 h24 l6 16 z" fill="#e6eaf0" ${LINE}/>
    <rect x="34" y="10" width="12" height="8" rx="1" fill="#e6eaf0" ${LINE}/>
    <rect x="22" y="34" width="36" height="62" rx="2" fill="#f4f5f7" ${LINE}/>
    <rect x="22" y="56" width="36" height="24" fill="${c}"/>
    <circle cx="40" cy="68" r="7" fill="#f4f5f7" opacity=".85"/>`,
  // 易拉罐（可乐、菠萝汁）
  can: (c) => `
    <rect x="24" y="24" width="32" height="72" rx="5" fill="${c}" ${LINE}/>
    <ellipse cx="40" cy="25" rx="16" ry="4" fill="#d5dae2" ${LINE}/>
    <rect x="35" y="20" width="10" height="3" rx="1" fill="#8a94a6"/>
    <path d="M24 52 q16 8 32 0 v10 q-16 8 -32 0 z" fill="#f4f5f7" opacity=".9"/>
    <rect x="28" y="30" width="4" height="58" rx="2" fill="#fff" opacity=".25"/>`,
  // 果汁瓶（苏打水、柠檬汁）
  bottle: (c) => `
    <rect x="31" y="12" width="18" height="8" rx="2" fill="#6fb4f2"/>
    <path d="M32 20 h16 v8 q10 4 10 14 v50 q0 4 -4 4 h-28 q-4 0 -4 -4 v-50 q0 -10 10 -14 z" ${GLASS} ${LINE}/>
    <path d="M24 46 h32 v46 q0 2 -2 2 h-28 q-2 0 -2 -2 z" fill="${c}" opacity=".85"/>
    <circle cx="33" cy="58" r="2.4" fill="#fff" opacity=".7"/><circle cx="45" cy="72" r="1.8" fill="#fff" opacity=".7"/>`,
};

const FRUITS: Record<string, (c: string) => string> = {
  lemon: (c) => `
    <path d="M14 70 q4 -6 10 -8 q16 -10 32 0 q6 2 10 8 q-4 6 -10 8 q-16 10 -32 0 q-6 -2 -10 -8 z" fill="${c}" ${LINE}/>
    <path d="M28 64 q12 -6 22 0" stroke="#fff" stroke-width="2.4" fill="none" opacity=".6"/>`,
  berries: (c) => `
    ${[
      [30, 74],
      [50, 74],
      [40, 58],
    ]
      .map(
        ([x, y]) =>
          `<circle cx="${x}" cy="${y}" r="12" fill="${c}" ${LINE}/><path d="M${x - 3} ${y - 6} l3 3 l3 -3" stroke="#f4f5f7" stroke-width="1.6" fill="none"/>`,
      )
      .join('')}`,
  mango: (c) => `
    <path d="M24 82 q-10 -22 8 -36 q18 -12 30 4 q10 16 -6 32 q-18 14 -32 0 z" fill="${c}" ${LINE}/>
    <path d="M50 44 q8 -12 20 -10 q-6 12 -20 10 z" fill="${LEAF}" ${LINE}/>
    <path d="M32 58 q6 -6 14 -6" stroke="#fff" stroke-width="2.4" fill="none" opacity=".55"/>`,
  cherry: (c) => `
    <path d="M30 70 q4 -30 18 -44 M50 70 q-2 -26 -2 -44" stroke="${LEAF}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <path d="M48 26 q12 -8 20 0 q-10 8 -20 0 z" fill="${LEAF}"/>
    <circle cx="28" cy="78" r="13" fill="${c}" ${LINE}/>
    <circle cx="52" cy="78" r="13" fill="${c}" ${LINE}/>
    <circle cx="24" cy="74" r="3" fill="#fff" opacity=".6"/><circle cx="48" cy="74" r="3" fill="#fff" opacity=".6"/>`,
  // 切开的一片（青柠）
  slice: (c) => `
    <circle cx="40" cy="70" r="24" fill="${c}" ${LINE}/>
    <circle cx="40" cy="70" r="18" fill="#eaf7d8" opacity=".9"/>
    ${Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      const a2 = ((i + 1) / 8) * Math.PI * 2;
      const p = (r: number, t: number) => `${(40 + Math.cos(t) * r).toFixed(1)} ${(70 + Math.sin(t) * r).toFixed(1)}`;
      return `<path d="M${p(3, (a + a2) / 2)} L${p(15, a + 0.12)} A15 15 0 0 1 ${p(15, a2 - 0.12)} Z" fill="${c}" opacity=".85"/>`;
    }).join('')}`,
  // 整个的橘子
  orange: (c) => `
    <circle cx="40" cy="70" r="24" fill="${c}" ${LINE}/>
    <path d="M40 46 q4 -10 14 -12 q-2 10 -14 12 z" fill="${LEAF}" ${LINE}/>
    <circle cx="31" cy="62" r="4" fill="#fff" opacity=".45"/>
    ${[
      [46, 64],
      [36, 78],
      [50, 80],
    ]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.2" fill="#12204a" opacity=".25"/>`)
      .join('')}`,
};
