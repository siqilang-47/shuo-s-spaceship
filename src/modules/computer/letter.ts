import './letter.css';
import { assetUrl, getContent } from '../../content/loadContent';
import { commitSave, getSave } from '../../state/save';

/**
 * 结局信（PRD 4.3.2「结局信」）：撕完信封以后铺满屏幕的一张信纸。
 *
 * 内容全在 public/content/letter.json：
 *   fonts  字体表。每个字体：name（给 lines 用的名字）、family（字体名）、file（裁好的 woff2）、
 *          source（原始字体下载地址）、common（true = 收常用字，给玩家祝福用）
 *   lines  信的每一行：role 角色（只给代码看，信上不显示）、font（字体表里的 name）、text、style、speed
 *   pause  每行写完停多久再写下一行（毫秒）
 *   wish   信纸下面的输入框；save 「保存到相册」
 * 改了信的文字或换了字体，要运行一次  npm run fonts:letter  重新裁字体（不然新字用系统楷体显示）。
 *
 * 出场方式（style）：
 *   title        抬头，字大一点，一字一字写出
 *   normal       正常慢速，一字一字写出（像笔尖从左往右划过）
 *   normal-fast  同上，快一点
 *   ancient      每个字很慢地淡入、略往下沉（古人慢慢开口）
 *   rush         很快地弹进来（少年急着插话）
 *   angry        很快弹进来，写完的字一直轻轻抖（暴躁）
 *   strike       先在上一行画一道手写删除线，再整句一下子出现
 *   finale       每个角色的字体各写一个 text（「生日快乐」），同时出现在信纸空白处，大小角度各不相同
 * 点一下屏幕只跳过当前这个角色的这一段（这一行和紧跟着的同一角色的行一下子写完），接着按正常速度写下一个角色（12/4 用户定）。
 * 系统开了“减少动态效果”、或者点了「写上去」时直接显示全部写完的样子。
 *
 * 玩家祝福存在全站存档（src/state/save.ts 的 letter.wish），下次打开还在、可以改；「重新开始」会清掉。
 */

const TAG = '[结局信]';
/** lines 里 font 写这个 = 每个角色的字体各写一遍（结尾的「生日快乐」） */
const ALL_FONTS = '全部';
/** 字体没加载上时用的系统楷体 */
const FALLBACK = `'Kaiti SC', 'STKaiti', 'KaiTi', 'BiauKai', 'Songti SC', serif`;
/** 结尾「生日快乐」的颜色（取自 STYLE.md 色板 + 信封封蜡红） */
const FINALE_COLORS = ['#12204A', '#E8464F', '#3E7FC4', '#4E9A3E', '#5A3A28', '#7A4FB0', '#14141A'];
/** 保存图片时信纸的宽度（CSS 像素），画出来再放大 2 倍 = 1080 宽 */
const EXPORT_WIDTH = 540;

type Style = 'title' | 'normal' | 'normal-fast' | 'ancient' | 'rush' | 'angry' | 'strike' | 'finale';
const STYLES: Style[] = ['title', 'normal', 'normal-fast', 'ancient', 'rush', 'angry', 'strike', 'finale'];
const DEFAULT_SPEED: Record<Style, number> = { title: 160, normal: 150, 'normal-fast': 75, ancient: 520, rush: 38, angry: 32, strike: 0, finale: 0 };

interface FontDef {
  name: string;
  family: string;
  file: string;
  common: boolean;
}
interface LineDef {
  role: string;
  font: string;
  text: string;
  style: Style;
  speed: number;
}
export interface LetterContent {
  pause: number;
  fonts: FontDef[];
  lines: LineDef[];
  wish: { font: string; placeholder: string; maxLength: number; button: string; speed: number };
  save: { button: string; fileName: string; longPressHint: string; close: string };
}

// ------------------------------------------------------------ 读 letter.json

const str = (v: unknown, d: string) => (typeof v === 'string' && v.trim() ? v : d);
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);

export function readLetter(): LetterContent {
  let raw: Record<string, unknown> = {};
  try {
    raw = (getContent().letter as Record<string, unknown> | null) ?? {};
  } catch {
    // 内容没读好，下面用默认
  }
  const fonts: FontDef[] = (Array.isArray(raw.fonts) ? raw.fonts : [])
    .filter((f): f is Record<string, unknown> => !!f && typeof f === 'object')
    .filter((f) => typeof f.name === 'string' && typeof f.family === 'string' && typeof f.file === 'string')
    .map((f) => ({ name: f.name as string, family: f.family as string, file: f.file as string, common: f.common === true }));
  const lines: LineDef[] = [];
  for (const l of Array.isArray(raw.lines) ? raw.lines : []) {
    if (!l || typeof l !== 'object' || typeof (l as LineDef).text !== 'string') continue;
    const o = l as Record<string, unknown>;
    let style = o.style as Style;
    if (!STYLES.includes(style)) {
      console.warn(`${TAG} letter.json 里「${String(o.text).slice(0, 10)}…」的 style「${String(o.style)}」不认识，先按 normal 写`);
      style = 'normal';
    }
    const font = str(o.font, '');
    if (font !== ALL_FONTS && !fonts.some((f) => f.name === font)) {
      console.warn(`${TAG} letter.json 里「${String(o.text).slice(0, 10)}…」用的字体「${font}」不在 fonts 里，先用系统楷体`);
    }
    lines.push({ role: str(o.role, ''), font, text: o.text as string, style, speed: num(o.speed, DEFAULT_SPEED[style]) });
  }
  if (!lines.length) {
    console.warn(`${TAG} letter.json 里没有 lines（信的内容），先只写一个抬头`);
    lines.push({ role: '抬头', font: '', text: 'To 神秘人', style: 'title', speed: DEFAULT_SPEED.title });
  }
  const w = (raw.wish ?? {}) as Record<string, unknown>;
  const s = (raw.save ?? {}) as Record<string, unknown>;
  return {
    pause: num(raw.pause, 600),
    fonts,
    lines,
    wish: {
      font: str(w.font, ''),
      placeholder: str(w.placeholder, '写下你想对均朔说的话'),
      maxLength: Math.max(1, Math.round(num(w.maxLength, 200))),
      button: str(w.button, '写上去'),
      speed: num(w.speed, 90),
    },
    save: {
      button: str(s.button, '保存到相册'),
      fileName: str(s.fileName, '给均朔的信.png'),
      longPressHint: str(s.longPressHint, '长按图片保存'),
      close: str(s.close, '关闭'),
    },
  };
}

// ------------------------------------------------------------ 字体

const fontLoads = new Map<string, Promise<void>>();

function fontByName(c: LetterContent, name: string): FontDef | undefined {
  return c.fonts.find((f) => f.name === name);
}

function familyCss(f: FontDef | undefined): string {
  return f ? `'${f.family.replace(/'/g, '')}', ${FALLBACK}` : FALLBACK;
}

/** 加载一个字体（同一个只加载一次）；失败只提示，用系统楷体 */
function loadFont(f: FontDef): Promise<void> {
  let p = fontLoads.get(f.file);
  if (!p) {
    p = (async () => {
      const face = new FontFace(f.family, `url("${assetUrl(f.file)}") format("woff2")`, { display: 'swap' });
      await face.load();
      document.fonts.add(face);
    })().catch((err) => console.warn(`${TAG} 字体「${f.name}」（${f.file}）没加载上，先用系统楷体代替：`, err));
    fontLoads.set(f.file, p);
  }
  return p;
}

function timeout(ms: number): Promise<void> {
  return new Promise((r) => window.setTimeout(r, ms));
}

/** 信正文用的字体（不含玩家祝福的大字体）。最多等 ms 毫秒 */
export function loadLetterFonts(c: LetterContent, ms = 4000): Promise<void> {
  const used = new Set(c.lines.map((l) => l.font));
  const all = used.has(ALL_FONTS);
  const list = c.fonts.filter((f) => !f.common && (all || used.has(f.name)));
  return Promise.race([Promise.all(list.map(loadFont)).then(() => undefined), timeout(ms)]);
}

function loadWishFont(c: LetterContent, ms = 6000): Promise<void> {
  const f = fontByName(c, c.wish.font);
  if (!f) return Promise.resolve();
  return Promise.race([loadFont(f), timeout(ms)]);
}

// ------------------------------------------------------------ 信纸（排版）

interface Token {
  el: HTMLElement;
  text: string;
}
interface BuiltLine {
  def: LineDef;
  el: HTMLElement;
  tokens: Token[];
}
interface FinaleItem {
  text: string;
  family: string;
  color: string;
  size: number;
  angle: number;
  cx: number;
  cy: number;
}
interface Built {
  paper: HTMLElement;
  lines: BuiltLine[];
  space: HTMLElement;
  wishLine: HTMLElement;
  wishTokens: Token[];
  strikeSvg: SVGSVGElement;
  finaleLayer: HTMLElement;
  strikes: string[];
  finale: FinaleItem[];
}

/**
 * 一行字切成一个个“字”：英文单词和数字连在一起（不在中间断行）；
 * 逗号句号这类标点粘在前一个字后面（不会跑到下一行开头），前引号粘在后一个字前面
 */
const CLOSE_PUNCT = '，。、；：？！…—～）》」』”’,.;:?!)';
const OPEN_PUNCT = '（《「『“‘(';
function splitText(text: string): string[] {
  const re = new RegExp(`[${OPEN_PUNCT}]*(?:[A-Za-z0-9]+|[\\s\\S])[${CLOSE_PUNCT}]*`, 'gu');
  return text.match(re) ?? [];
}

function tokenEls(parent: HTMLElement, text: string): Token[] {
  return splitText(text).map((t) => {
    const el = document.createElement('span');
    el.className = t === '\n' ? 'lt-br' : 'lt-ch';
    el.textContent = t;
    parent.appendChild(el);
    return { el, text: t };
  });
}

function buildPaper(c: LetterContent): Built {
  const paper = document.createElement('div');
  paper.className = 'lt-paper';
  const lines: BuiltLine[] = [];
  for (const def of c.lines) {
    if (def.style === 'finale') continue;
    const el = document.createElement(def.style === 'title' ? 'h3' : 'p');
    el.className = 'lt-line';
    el.dataset.style = def.style;
    el.style.fontFamily = familyCss(fontByName(c, def.font));
    paper.appendChild(el);
    lines.push({ def, el, tokens: tokenEls(el, def.text) });
  }
  // 结尾「生日快乐」主要写在这块空白里（也会写在短句右边的空处）
  const space = document.createElement('div');
  space.className = 'lt-space';
  paper.appendChild(space);
  const wishLine = document.createElement('p');
  wishLine.className = 'lt-line lt-wish-line';
  wishLine.style.fontFamily = familyCss(fontByName(c, c.wish.font));
  paper.appendChild(wishLine);
  const strikeSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  strikeSvg.classList.add('lt-strike');
  strikeSvg.setAttribute('aria-hidden', 'true');
  const finaleLayer = document.createElement('div');
  finaleLayer.className = 'lt-finale';
  finaleLayer.setAttribute('aria-hidden', 'true');
  paper.append(strikeSvg, finaleLayer);
  return { paper, lines, space, wishLine, wishTokens: [], strikeSvg, finaleLayer, strikes: [], finale: [] };
}

function setWishText(b: Built, text: string): void {
  b.wishLine.textContent = '';
  b.wishTokens = text ? tokenEls(b.wishLine, text) : [];
  b.wishLine.classList.toggle('is-empty', !text);
}

/** 可重复的随机数（屏幕上和保存的图片里「生日快乐」摆法一致） */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 字在信纸上的位置（不受动画位移影响） */
function boxOf(el: HTMLElement): Box {
  return { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
}

/** 把一行的字按“屏幕上的一行”分组，每组合成一个框 */
function rowsOf(tokens: Token[]): Box[] {
  const rows: Box[] = [];
  for (const t of tokens) {
    if (t.el.className === 'lt-br' || !t.text.trim()) continue;
    const b = boxOf(t.el);
    const row = rows.find((r) => Math.abs(r.y - b.y) < b.h / 2);
    if (row) {
      const x2 = Math.max(row.x + row.w, b.x + b.w);
      row.x = Math.min(row.x, b.x);
      row.w = x2 - row.x;
      row.h = Math.max(row.h, b.h);
    } else rows.push({ ...b });
  }
  return rows;
}

/** 手写删除线：每一行一道微微起伏、略带倾斜的线 */
function strikePaths(target: BuiltLine, seed: number): string[] {
  const r = rng(seed);
  return rowsOf(target.tokens).map((row) => {
    const x0 = row.x - 4;
    const x1 = row.x + row.w + 6;
    const mid = row.y + row.h * 0.52;
    const tilt = (r() - 0.5) * 6;
    const n = Math.max(2, Math.round((x1 - x0) / 26));
    let d = `M ${x0.toFixed(1)} ${(mid - tilt / 2 + (r() - 0.5) * 2).toFixed(1)}`;
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      const x = x0 + (x1 - x0) * k;
      const y = mid - tilt / 2 + tilt * k + (r() - 0.5) * 3;
      const cx = x - (x1 - x0) / n / 2;
      const cy = y + (r() - 0.5) * 4;
      d += ` Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return d;
  });
}

function drawStrikeSvg(b: Built): void {
  const svg = b.strikeSvg;
  svg.setAttribute('width', String(b.paper.offsetWidth));
  svg.setAttribute('height', String(b.paper.offsetHeight));
  svg.textContent = '';
  for (const [i, d] of b.strikes.entries()) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    p.setAttribute('pathLength', '1');
    p.style.transitionDelay = `${i * 0.26}s`; // 跨好几行时一行一行划
    svg.appendChild(p);
  }
}

/**
 * 「生日快乐」摆在哪：在信纸里随机找不压住正文、也不互相压住的空位，
 * 每个随机大小和角度；在候选位置里挑离已经摆好的最远的，铺得开一点。
 */
function placeFinale(b: Built, c: LetterContent, def: LineDef | undefined, seed: number): FinaleItem[] {
  if (!def) return [];
  const names =
    def.font === ALL_FONTS
      ? [...new Set(c.lines.filter((l) => l.style !== 'finale' && l.style !== 'title').map((l) => l.font))]
      : [def.font];
  const fonts = names.map((n) => fontByName(c, n)).filter((f): f is FontDef => !!f && !f.common);
  if (!fonts.length) fonts.push(undefined as unknown as FontDef);
  const r = rng(seed);
  const W = b.paper.offsetWidth;
  const base = parseFloat(getComputedStyle(b.paper).fontSize) || 18;
  const pad = Math.max(8, W * 0.035);
  const top = b.lines[0] ? b.lines[0].el.offsetTop : pad;
  const bottom = b.space.offsetTop + b.space.offsetHeight;
  const obstacles = b.lines.flatMap((l) => rowsOf(l.tokens)).map((o) => ({ x: o.x - 6, y: o.y - 4, w: o.w + 12, h: o.h + 8 }));
  const ctx = document.createElement('canvas').getContext('2d')!;
  const hit = (a: Box, o: Box) => a.x < o.x + o.w && o.x < a.x + a.w && a.y < o.y + o.h && o.y < a.y + a.h;
  const items: FinaleItem[] = [];
  const placed: Box[] = [];
  fonts.forEach((f, i) => {
    const family = familyCss(f);
    const color = FINALE_COLORS[i % FINALE_COLORS.length];
    let size = base * (1.35 + r() * 0.95);
    const angle = (r() * 2 - 1) * 18;
    for (let attempt = 0; attempt < 5; attempt++) {
      ctx.font = `${size}px ${family}`;
      const w = ctx.measureText(def.text).width;
      const h = size * 1.2;
      const rad = (angle * Math.PI) / 180;
      const bw = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad));
      const bh = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
      let best: { cx: number; cy: number; score: number } | null = null;
      for (let k = 0; k < 500; k++) {
        const cx = pad + bw / 2 + r() * Math.max(0, W - pad * 2 - bw);
        const cy = top + bh / 2 + r() * Math.max(0, bottom - top - bh);
        const box = { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
        if (obstacles.some((o) => hit(box, o)) || placed.some((o) => hit(box, { x: o.x - 6, y: o.y - 6, w: o.w + 12, h: o.h + 12 }))) continue;
        const score = placed.length ? Math.min(...placed.map((o) => Math.hypot(o.x + o.w / 2 - cx, o.y + o.h / 2 - cy))) : r();
        if (!best || score > best.score) best = { cx, cy, score };
      }
      if (best) {
        placed.push({ x: best.cx - bw / 2, y: best.cy - bh / 2, w: bw, h: bh });
        items.push({ text: def.text, family, color, size, angle, cx: best.cx, cy: best.cy });
        return;
      }
      size *= 0.82; // 找不到空位：写小一点再找
    }
    // 实在没空位：放在下面空白处排成一排
    const cx = pad + ((i + 0.5) / fonts.length) * (W - pad * 2);
    items.push({ text: def.text, family, color, size: base, angle, cx, cy: b.space.offsetTop + b.space.offsetHeight / 2 });
  });
  return items;
}

function drawFinale(b: Built, animate: boolean): void {
  b.finaleLayer.textContent = '';
  b.finale.forEach((it, i) => {
    const el = document.createElement('span');
    el.className = 'lt-finale-word';
    el.textContent = it.text;
    el.style.cssText = `left:${it.cx}px;top:${it.cy}px;font-family:${it.family};font-size:${it.size}px;color:${it.color};--rot:${it.angle}deg;`;
    if (animate) el.style.animationDelay = `${i * 60}ms`;
    else el.classList.add('is-instant');
    b.finaleLayer.appendChild(el);
  });
}

// ------------------------------------------------------------ 保存成图片

/** 把整张信（全部写完 + 玩家祝福）画成竖版 PNG（宽 1080） */
async function renderLetterImage(c: LetterContent, wish: string): Promise<Blob> {
  await loadLetterFonts(c);
  if (wish) await loadWishFont(c);
  const host = document.createElement('div');
  host.className = 'lt-export-host';
  host.style.width = `${EXPORT_WIDTH}px`;
  document.body.appendChild(host);
  try {
    const b = buildPaper(c);
    b.paper.classList.add('is-static');
    host.appendChild(b.paper);
    setWishText(b, wish);
    for (const l of b.lines) l.tokens.forEach((t) => t.el.classList.add('on', 'is-instant'));
    b.wishTokens.forEach((t) => t.el.classList.add('on', 'is-instant'));
    layoutExtras(b, c);

    const scale = 2;
    const W = b.paper.offsetWidth;
    const H = b.paper.offsetHeight;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.fillStyle = getComputedStyle(b.paper).backgroundColor || '#F4F5F7';
    ctx.fillRect(0, 0, W, H);

    const drawTokens = (lineEl: HTMLElement, tokens: Token[]) => {
      const cs = getComputedStyle(lineEl);
      ctx.font = `${cs.fontSize} ${cs.fontFamily}`;
      ctx.fillStyle = cs.color;
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      for (const t of tokens) {
        if (!t.text.trim()) continue;
        const box = boxOf(t.el);
        const m = ctx.measureText(t.text);
        const asc = m.fontBoundingBoxAscent ?? parseFloat(cs.fontSize) * 0.88;
        const desc = m.fontBoundingBoxDescent ?? parseFloat(cs.fontSize) * 0.12;
        const baseline = box.y + (box.h - (asc + desc)) / 2 + asc;
        ctx.fillText(t.text, box.x, baseline);
      }
    };
    for (const l of b.lines) drawTokens(l.el, l.tokens);
    if (b.wishTokens.length) drawTokens(b.wishLine, b.wishTokens);

    // 删除线
    ctx.strokeStyle = '#12204A';
    ctx.lineWidth = Math.max(2, parseFloat(getComputedStyle(b.paper).fontSize) * 0.12);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const d of b.strikes) ctx.stroke(new Path2D(d));

    // 生日快乐
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const it of b.finale) {
      ctx.save();
      ctx.translate(it.cx, it.cy);
      ctx.rotate((it.angle * Math.PI) / 180);
      ctx.font = `${it.size}px ${it.family}`;
      ctx.fillStyle = it.color;
      ctx.fillText(it.text, 0, 0);
      ctx.restore();
    }
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((bl) => (bl ? resolve(bl) : reject(new Error('图片没生成出来'))), 'image/png'));
  } finally {
    host.remove();
  }
}

/** 删除线 + 「生日快乐」的位置（排版好以后算；屏幕大小变了重新算） */
function layoutExtras(b: Built, c: LetterContent): void {
  const idx = c.lines.findIndex((l) => l.style === 'strike');
  const built = b.lines.findIndex((l) => l.def === c.lines[idx]);
  b.strikes = built > 0 ? strikePaths(b.lines[built - 1], 1211) : [];
  b.finale = placeFinale(b, c, c.lines.find((l) => l.style === 'finale'), 20261211);
  drawStrikeSvg(b);
  if (b.paper.classList.contains('is-static')) {
    b.strikeSvg.classList.add('is-drawn', 'is-instant');
    drawFinale(b, false);
  }
}

// ------------------------------------------------------------ 铺满屏幕的信

// 玩家写的祝福存在全站存档 src/state/save.ts 的 letter.wish（刷新还在；「重新开始」清掉）
function readWish(): string {
  return getSave().letter.wish;
}

function saveWish(text: string): void {
  getSave().letter.wish = text;
  if (!commitSave()) console.warn(`${TAG} 浏览器不让存东西，祝福这次能看到，下次打开就没有了`);
}

export class LetterView {
  private readonly el: HTMLElement;
  private readonly scroller: HTMLElement;
  private readonly b: Built;
  private readonly tip: HTMLElement;
  private readonly input: HTMLTextAreaElement;
  private readonly count: HTMLElement;
  private readonly viewer: HTMLElement;
  private readonly abort = new AbortController();
  private readonly ro: ResizeObserver;
  private skipped = false;
  /** 正在写（或者停顿之后马上要写）的是第几行；写祝福时 = lines.length */
  private cur = 0;
  /** 点了一下：到第几行为止都一下子写完（同一角色连着的几行） */
  private fastUntil = -1;
  private wakers = new Set<() => void>();
  private finaleShown = false;
  private strikeShown = false;
  private wish = readWish();
  private image: Promise<Blob> | null = null;
  private imageUrl = '';
  private closed = false;
  private writingWish = 0;

  constructor(private readonly c: LetterContent, private readonly onClose: () => void) {
    // 记下「结局信看过了」（全站存档 letter.seen）
    if (!getSave().letter.seen) {
      getSave().letter.seen = true;
      commitSave();
    }
    this.el = document.createElement('div');
    this.el.className = 'lt-overlay';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', '结局信');

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'lt-close';
    close.setAttribute('aria-label', '关闭信');
    close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

    this.scroller = document.createElement('div');
    this.scroller.className = 'lt-scroll';
    this.b = buildPaper(c);
    setWishText(this.b, this.wish);

    // 信纸下面：输入框 + 保存
    const compose = document.createElement('div');
    compose.className = 'lt-compose';
    this.input = document.createElement('textarea');
    this.input.className = 'lt-input';
    this.input.maxLength = c.wish.maxLength;
    this.input.rows = 3;
    this.input.placeholder = c.wish.placeholder;
    this.input.setAttribute('aria-label', c.wish.placeholder);
    this.input.value = this.wish;
    this.input.style.fontFamily = familyCss(fontByName(c, c.wish.font));
    const row = document.createElement('div');
    row.className = 'lt-compose-row';
    this.count = document.createElement('span');
    this.count.className = 'lt-count';
    const write = document.createElement('button');
    write.type = 'button';
    write.className = 'lt-btn lt-btn-write';
    write.textContent = c.wish.button;
    row.append(this.count, write);
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'lt-btn lt-btn-save';
    save.textContent = c.save.button;
    compose.append(this.input, row, save);

    this.scroller.append(this.b.paper, compose);
    this.tip = document.createElement('p');
    this.tip.className = 'lt-tip';
    this.tip.textContent = '点一下跳过这一段';

    // 手机上不能分享时：直接显示图片，长按保存
    this.viewer = document.createElement('div');
    this.viewer.className = 'lt-viewer';
    this.viewer.hidden = true;

    this.el.append(this.scroller, this.tip, close, this.viewer);
    document.body.appendChild(this.el);
    this.updateCount();

    const sig = { signal: this.abort.signal };
    close.addEventListener('click', () => this.close(), sig);
    this.el.addEventListener(
      'click',
      (e) => {
        if ((e.target as HTMLElement).closest('button, textarea, .lt-viewer')) return;
        this.skipSegment();
      },
      sig,
    );
    // 别让点击、滚轮穿过去点到飞船里的东西
    for (const type of ['pointerdown', 'pointerup', 'wheel', 'touchstart'] as const) {
      this.el.addEventListener(type, (e) => e.stopPropagation(), { signal: this.abort.signal, passive: true });
    }
    // 打开输入框时才加载祝福用的字体
    this.input.addEventListener('focus', () => void loadWishFont(c), sig);
    this.input.addEventListener('input', () => this.updateCount(), sig);
    write.addEventListener('click', () => void this.submitWish(), sig);
    save.addEventListener('click', () => void this.saveImage(), sig);
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!this.viewer.hidden) this.hideViewer();
        else this.close();
      },
      { capture: true, signal: this.abort.signal },
    );
    // 屏幕大小变了：删除线和「生日快乐」重新摆
    let lastW = 0;
    this.ro = new ResizeObserver(() => {
      const w = this.b.paper.offsetWidth;
      if (!w || w === lastW) return;
      lastW = w;
      layoutExtras(this.b, c);
      if (this.strikeShown) this.b.strikeSvg.classList.add('is-drawn', 'is-instant');
      if (this.finaleShown) drawFinale(this.b, false);
    });

    void this.run();
  }

  /** 先等字体，再按 lines 一行一行写 */
  private async run(): Promise<void> {
    await loadLetterFonts(this.c);
    if (this.wish) await loadWishFont(this.c, 3000);
    if (this.closed) return;
    layoutExtras(this.b, this.c);
    this.ro.observe(this.b.paper);
    this.el.classList.add('is-ready');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.skip();
    await this.wait(450); // 信纸落定

    let built = 0;
    for (let i = 0; i < this.c.lines.length; i++) {
      if (this.closed) return;
      this.cur = i;
      const def = this.c.lines[i];
      if (def.style === 'finale') {
        this.showFinale(!this.fast());
        await this.wait(900);
      } else {
        const line = this.b.lines[built++];
        if (def.style === 'strike') await this.strike(line);
        else await this.writeTokens(line.tokens, def.speed);
      }
      this.cur = i + 1; // 停顿的时候点一下 = 跳过下一个角色
      if (i < this.c.lines.length - 1) await this.wait(this.c.pause);
    }
    if (this.wish && !this.closed) {
      this.cur = this.c.lines.length;
      await this.wait(this.c.pause);
      await this.writeTokens(this.b.wishTokens, this.c.wish.speed);
    }
    this.finish();
  }

  private finish(): void {
    if (this.closed) return;
    this.tip.hidden = true;
    this.el.classList.add('is-done');
    this.prepareImage();
  }

  private async writeTokens(tokens: Token[], speed: number): Promise<void> {
    for (const t of tokens) {
      if (this.closed) return;
      if (this.fast()) {
        t.el.classList.add('on', 'is-instant');
        continue;
      }
      t.el.classList.add('on');
      this.follow(t.el);
      if (t.text.trim()) await this.wait(speed);
    }
  }

  /** strike：先在上一行画删除线，再整句一下子出现 */
  private async strike(line: BuiltLine): Promise<void> {
    this.strikeShown = true;
    const svg = this.b.strikeSvg;
    if (this.fast()) svg.classList.add('is-instant');
    else this.follow(line.el);
    svg.classList.add('is-drawn');
    if (!this.fast()) await this.wait(240 + this.b.strikes.length * 260);
    for (const t of line.tokens) t.el.classList.add('on', ...(this.fast() ? ['is-instant'] : []));
    if (!this.fast()) this.follow(line.el);
    await this.wait(300);
  }

  private showFinale(animate: boolean): void {
    if (this.finaleShown) return;
    this.finaleShown = true;
    drawFinale(this.b, animate);
  }

  /** 正在写的字快到看不见的地方时，往下滚一点 */
  private follow(el: HTMLElement): void {
    const s = this.scroller;
    const y = this.b.paper.offsetTop + el.offsetTop + el.offsetHeight;
    if (y > s.scrollTop + s.clientHeight - 60) s.scrollTo({ top: y - s.clientHeight * 0.6, behavior: 'smooth' });
  }

  private wait(ms: number): Promise<void> {
    if (this.fast() || ms <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        window.clearTimeout(t);
        this.wakers.delete(done);
        resolve();
      };
      const t = window.setTimeout(done, ms);
      this.wakers.add(done);
    });
  }

  /** 现在这一行要不要一下子写完（全部跳过了，或者点一下跳过了这一段） */
  private fast(): boolean {
    return this.skipped || this.cur <= this.fastUntil;
  }

  /** 点一下屏幕：只把当前这个角色的这一段一下子写完（连着的同一角色的行一起），后面照常写 */
  private skipSegment(): void {
    if (this.skipped || this.el.classList.contains('is-done') || !this.el.classList.contains('is-ready')) return;
    const lines = this.c.lines;
    let end = this.cur;
    if (end < lines.length) {
      const role = lines[end].role;
      while (role && end + 1 < lines.length && lines[end + 1].role === role && lines[end + 1].style !== 'finale') end++;
    }
    this.fastUntil = Math.max(this.fastUntil, end);
    [...this.wakers].forEach((w) => w());
  }

  /** 跳到全部写完 */
  skip(): void {
    if (this.skipped) return;
    this.skipped = true;
    for (const l of this.b.lines) l.tokens.forEach((t) => t.el.classList.add('on', 'is-instant'));
    this.b.wishTokens.forEach((t) => t.el.classList.add('on', 'is-instant'));
    this.b.strikeSvg.classList.add('is-drawn', 'is-instant');
    this.strikeShown = true;
    if (this.el.classList.contains('is-ready') && !this.finaleShown && this.c.lines.some((l) => l.style === 'finale')) this.showFinale(false);
    [...this.wakers].forEach((w) => w());
  }

  private updateCount(): void {
    this.count.textContent = `${[...this.input.value].length} / ${this.c.wish.maxLength}`;
  }

  /** 「写上去」：存起来，用祝福字体一字一字写在信纸最下方 */
  private async submitWish(): Promise<void> {
    const text = this.input.value.trim().slice(0, this.c.wish.maxLength);
    this.skip();
    this.wish = text;
    saveWish(text);
    this.input.blur();
    await loadWishFont(this.c);
    if (this.closed) return;
    setWishText(this.b, text);
    this.image = null;
    const mine = ++this.writingWish;
    const s = this.scroller;
    s.scrollTo({ top: this.b.paper.offsetTop + this.b.wishLine.offsetTop - s.clientHeight * 0.35, behavior: 'smooth' });
    for (const t of this.b.wishTokens) {
      if (this.closed || mine !== this.writingWish) return;
      t.el.classList.add('on');
      if (t.text.trim()) await timeout(this.c.wish.speed);
    }
    if (mine === this.writingWish) this.prepareImage();
  }

  /** 写完就先把图片画好：点「保存到相册」时能马上弹出分享面板（iPhone 要求点击后立刻分享） */
  private prepareImage(): Promise<Blob> {
    if (!this.image) {
      this.image = renderLetterImage(this.c, this.wish);
      this.image.catch((err) => console.error(`${TAG} 信纸图片没画出来：`, err));
    }
    return this.image;
  }

  private async saveImage(): Promise<void> {
    let blob: Blob;
    try {
      blob = await this.prepareImage();
    } catch {
      this.image = null;
      return;
    }
    const name = this.c.save.fileName;
    const phone = matchMedia('(pointer: coarse)').matches;
    if (phone) {
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          return;
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') return; // 用户自己关掉了分享面板
          console.warn(`${TAG} 分享面板打不开，改成直接显示图片：`, err);
        }
      }
      this.showViewer(blob);
      return;
    }
    // 电脑：直接下载
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  private showViewer(blob: Blob): void {
    if (this.imageUrl) URL.revokeObjectURL(this.imageUrl);
    this.imageUrl = URL.createObjectURL(blob);
    this.viewer.textContent = '';
    const img = document.createElement('img');
    img.src = this.imageUrl;
    img.alt = '信纸图片';
    const hint = document.createElement('p');
    hint.textContent = this.c.save.longPressHint;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lt-btn';
    btn.textContent = this.c.save.close;
    btn.addEventListener('click', () => this.hideViewer());
    this.viewer.append(hint, img, btn);
    this.viewer.hidden = false;
  }

  private hideViewer(): void {
    this.viewer.hidden = true;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    [...this.wakers].forEach((w) => w());
    this.abort.abort();
    this.ro.disconnect();
    this.el.classList.add('is-closing');
    window.setTimeout(() => {
      this.el.remove();
      if (this.imageUrl) URL.revokeObjectURL(this.imageUrl);
    }, 220);
    this.onClose();
  }
}
