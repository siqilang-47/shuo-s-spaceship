/**
 * 飞船舱贴图处理脚本
 *
 * 用法（在项目根目录）：  npm run assets:room
 *
 * 做的事：
 *   1. 从 art-src/textures/ 读原图（原图不会被改动）
 *   2. 地板（人字拼）：原图的边缘没有对上花纹的周期，平铺会有明显接缝。
 *      脚本自动测出花纹横向、竖向重复一次是多少像素，裁出整数个周期，平铺就严丝合缝了
 *   3. 长边超过 2048 的缩到 2048
 *   4. 全部转成 WebP，输出到 public/assets/textures/
 *   5. 打印每张图平铺后接缝处的差异（接缝差异 ≈ 普通相邻像素差异 = 没有接缝）
 *
 * 换了新贴图（同名覆盖 art-src/textures/ 里的文件）后重新跑一次即可。
 */
import sharp from 'sharp';
import { mkdir, stat } from 'node:fs/promises';

const SRC = 'art-src/textures';
const OUT = 'public/assets/textures';
const MAX_SIDE = 2048;

/** name：文件名（不带后缀）；periodic：是否要按花纹周期裁剪 */
const TEXTURES = [
  { name: 'room-floor', periodic: true },
  { name: 'room-wall-upper' },
  { name: 'room-wall-lower' },
  { name: 'room-ceiling' },
  { name: 'wood-walnut' },
  { name: 'metal-brushed' },
];

await mkdir(OUT, { recursive: true });

async function grey(input) {
  const { data, info } = await sharp(input).greyscale().raw().toBuffer({ resolveWithObject: true });
  return { data, W: info.width, H: info.height };
}

/** 图案平移 (dx, dy) 后和自己的平均差异，越小说明越像“重复了一次” */
function shiftDiff({ data, W, H }, dx, dy) {
  let s = 0, n = 0;
  for (let y = 0; y + dy < H; y += 2) for (let x = 0; x + dx < W; x += 2) {
    s += Math.abs(data[y * W + x] - data[(y + dy) * W + x + dx]);
    n++;
  }
  return s / n;
}

/** 在接近整图大小的范围内，找让花纹刚好重复整数次的宽 / 高 */
function bestSpan(img, axis) {
  const size = axis === 'x' ? img.W : img.H;
  let best = { d: size, score: Infinity };
  for (let d = Math.floor(size * 0.6); d < size - 8; d++) {
    const score = axis === 'x' ? shiftDiff(img, d, 0) : shiftDiff(img, 0, d);
    if (score < best.score) best = { d, score };
  }
  return best.d;
}

/** 平铺后接缝处差异 vs 图内普通相邻像素差异 */
function seamReport({ data, W, H }) {
  const col = (a, b) => { let s = 0; for (let y = 0; y < H; y++) s += Math.abs(data[y * W + a] - data[y * W + b]); return s / H; };
  const row = (a, b) => { let s = 0; for (let x = 0; x < W; x++) s += Math.abs(data[a * W + x] - data[b * W + x]); return s / W; };
  let ic = 0, ir = 0, n = 0;
  for (let i = 10; i < Math.min(W, H) - 10; i += 37) { ic += col(i, i + 1); ir += row(i, i + 1); n++; }
  return `左右接缝 ${col(W - 1, 0).toFixed(1)}（普通 ${(ic / n).toFixed(1)}） · 上下接缝 ${row(H - 1, 0).toFixed(1)}（普通 ${(ir / n).toFixed(1)}）`;
}

/** 从灰度图正中间裁一块 */
function cropGrey({ data, W, H }, w, h) {
  const x0 = Math.floor((W - w) / 2), y0 = Math.floor((H - h) / 2);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) out.set(data.subarray((y0 + y) * W + x0, (y0 + y) * W + x0 + w), y * w);
  return { data: out, W: w, H: h };
}

/** 平铺后左右、上下接缝的平均差异之和 */
function seamScore({ data, W, H }) {
  let s = 0;
  for (let y = 0; y < H; y++) s += Math.abs(data[y * W + W - 1] - data[y * W]) / H;
  for (let x = 0; x < W; x++) s += Math.abs(data[(H - 1) * W + x] - data[x]) / W;
  return s;
}

/*
 * 说明：墙纸上（软包）和墙纸下（护墙板）的“左右接缝”数值偏大是正常的——
 * 接缝正好落在墙板之间的竖缝上（图里本来每隔一段就有一条），看上去就是一条普通的板缝。
 */
for (const t of TEXTURES) {
  const src = `${SRC}/${t.name}.png`;
  const out = `${OUT}/${t.name}.webp`;
  let pipeline = sharp(src).removeAlpha();
  const meta = await sharp(src).metadata();

  if (t.periodic) {
    const img = await grey(src);
    // 先粗找周期，再在附近 ±2 像素里挑“裁出来平铺接缝最小”的那组宽高
    const w0 = bestSpan(img, 'x');
    const h0 = bestSpan(img, 'y');
    let best = { w: w0, h: h0, score: Infinity };
    for (let w = w0 - 2; w <= w0 + 2; w++) for (let h = h0 - 2; h <= h0 + 2; h++) {
      const score = seamScore(cropGrey(img, w, h));
      if (score < best.score) best = { w, h, score };
    }
    const { w, h } = best;
    pipeline = pipeline.extract({ left: Math.floor((meta.width - w) / 2), top: Math.floor((meta.height - h) / 2), width: w, height: h });
    // 裁完以后放回 2 的整数次方大小（显卡做远处缩小图更干净）
    const side = Math.min(MAX_SIDE, 2 ** Math.round(Math.log2(Math.max(w, h))));
    pipeline = pipeline.resize(side, side);
    console.log(`  ${t.name}：花纹按 ${w}×${h} 像素裁剪，缩放到 ${side}×${side}`);
  } else if (Math.max(meta.width, meta.height) > MAX_SIDE) {
    pipeline = pipeline.resize(MAX_SIDE, MAX_SIDE, { fit: 'inside' });
  }

  const buf = await pipeline.png().toBuffer();
  await sharp(buf).webp({ quality: 88 }).toFile(out);
  const { size } = await stat(out);
  const m = await sharp(out).metadata();
  console.log(`✓ ${out}  ${m.width}×${m.height}  ${(size / 1024).toFixed(0)} KB  ${seamReport(await grey(buf))}`);
}
