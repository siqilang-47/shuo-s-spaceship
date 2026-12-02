/**
 * 色块小图：game.json 里的像素图还没有（或还没下载好）时，用它们代替。
 * 每张图是几行字：一个字母 = 一格，字母对应 colors 里的颜色，'.' 是透明。
 * 颜色都取自 docs/STYLE.md 的色板。
 */
export interface Sprite {
  colors: Record<string, string>;
  rows: string[];
}

export const PALETTE = {
  night: '#0B1430', // 比深海军蓝再深一点的底色
  navy: '#12204A',
  white: '#F4F5F7',
  gray: '#D9DCE2',
  silver: '#B8BEC8',
  silverDim: '#5B6584',
  dim: '#3A4566', // 没拿到的收藏：灰色轮廓
  dimText: '#7C86A3',
  walnut: '#5A3A28',
  warm: '#FFE6B8',
  sky: '#6FB4F2',
  green: '#4E9A3E',
  black: '#14141A',
};

const P = PALETTE;

/** 主角（代表徐均朔的小人）：黑头发、白脸、天蓝上衣、深蓝裤子 */
export const PLAYER_SPRITE: Sprite = {
  colors: { H: P.black, F: P.white, E: P.navy, B: P.sky, L: P.navy, S: P.white },
  rows: [
    '..HHHHHH..',
    '.HHHHHHHH.',
    '.HFFFFFFH.',
    '.HFFEFFEF.',
    '..FFFFFF..',
    '..FFFFFF..',
    '...BBBB...',
    '.BBBBBBBB.',
    'BBBBBBBBBB',
    'F.BBBBBB.F',
    '..BBBBBB..',
    '..LLLLLL..',
    '..LL..LL..',
    '..LL..LL..',
    '..LL..LL..',
    '.SSS..SSS.',
  ],
};

/** 五关的 NPC：同一个小人，衣服颜色不同（1900 黑、微岚白、小六胡桃木、程勃绿、马特暖白） */
const NPC_COLORS = [P.black, P.gray, P.walnut, P.green, P.warm];

export function npcSprite(i: number): Sprite {
  return {
    colors: { H: P.walnut, F: P.white, E: P.navy, B: NPC_COLORS[i % NPC_COLORS.length], L: P.navy, S: P.silver },
    rows: PLAYER_SPRITE.rows,
  };
}

/** 收藏品小图标：帽子、钢笔、吉他、弓箭、积木（8×8） */
export const ITEM_SPRITES: Record<string, Sprite> = {
  hat: {
    colors: { X: P.black, R: P.walnut },
    rows: ['........', '..XXXX..', '..XXXX..', '..XXXX..', '..RRRR..', 'XXXXXXXX', '.XXXXXX.', '........'],
  },
  pen: {
    colors: { X: P.sky, N: P.silver },
    rows: ['......XX', '.....XXX', '....XXX.', '...XXX..', '..XXX...', '.NXX....', '.NN.....', 'N.......'],
  },
  guitar: {
    colors: { X: P.walnut, N: P.silver, H: P.black },
    rows: ['......NN', '.....NN.', '....NN..', '.XXNX...', 'XXXXX...', 'XXHXX...', 'XXXXX...', '.XXX....'],
  },
  bow: {
    colors: { X: P.walnut, A: P.silver },
    rows: ['.XX.....', 'X..A....', 'X...A...', 'X....A..', 'X...AAAA', 'X....A..', 'X...A...', '.XX.....'],
  },
  blocks: {
    colors: { A: P.sky, B: P.green, C: P.warm },
    rows: ['..CCC...', '..CCC...', '..CCC...', 'AAA.BBB.', 'AAA.BBB.', 'AAA.BBB.', '........', '........'],
  },
};
