/**
 * 开场 / 加载页素材处理脚本
 *
 * 用法（在项目根目录）：  npm run assets:intro
 *
 * 做的事：
 *   1. 从 art-src/textures/ 读原始 PNG（原图不会被改动）
 *   2. 灯串、黑猫：按不透明区域裁掉多余空白（光晕外留一点边）
 *   3. 全部转成 WebP，输出到 public/assets/textures/
 *   4. 从灯串图里测量 10 个灯泡的中心位置、电线高度，
 *      从猫图里测量脚底位置，写进 src/intro/measurements.ts
 *
 * 换了新图以后重新跑一次即可，代码会自动用上新的测量值。
 */
import sharp from 'sharp';
import { mkdir, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';

const SRC = 'art-src/textures';
const OUT = 'public/assets/textures';
const MEASURE_FILE = 'src/intro/measurements.ts';
const EXPECTED_BULBS = 10;
const ALPHA_VISIBLE = 12; // 透明度低于这个值的像素当作“看不见”

await mkdir(OUT, { recursive: true });
await mkdir(path.dirname(MEASURE_FILE), { recursive: true });

async function readRGBA(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** 找出所有“看得见”的像素的外框 */
function alphaBBox({ data, width, height }, threshold = ALPHA_VISIBLE) {
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > threshold) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return { x0, y0, x1, y1 };
}

function padBox(box, pad, width, height) {
  const left = Math.max(0, box.x0 - pad);
  const top = Math.max(0, box.y0 - pad);
  const right = Math.min(width - 1, box.x1 + pad);
  const bottom = Math.min(height - 1, box.y1 + pad);
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

async function toWebp(input, outName, { crop, quality = 82 } = {}) {
  let img = sharp(input);
  if (crop) img = img.extract(crop);
  const out = path.join(OUT, outName);
  await img.webp({ quality, alphaQuality: 100, effort: 6, smartSubsample: true }).toFile(out);
  const kb = (await stat(out)).size / 1024;
  console.log(`  ✓ ${out}  ${kb.toFixed(0)} KB${kb > 400 ? '   ⚠️ 超过 400 KB' : ''}`);
  return out;
}

// ---------------------------------------------------------------- 背景图
console.log('背景图：');
await toWebp(`${SRC}/intro-bg.png`, 'intro-bg.webp');
await toWebp(`${SRC}/intro-loading-bg.png`, 'intro-loading-bg.webp');

// ---------------------------------------------------------------- 灯串
console.log('灯串：');
const lightsSrc = `${SRC}/intro-loading-lights.png`;
const lightsRaw = await readRGBA(lightsSrc);
// 只看比较实的像素来定范围，避免被几乎看不见的噪点撑大
const lightsBox = alphaBBox(lightsRaw, 40);
const lightsCrop = padBox(lightsBox, 28, lightsRaw.width, lightsRaw.height);
await toWebp(lightsSrc, 'intro-loading-lights.webp', { crop: lightsCrop, quality: 88 });

// 在裁剪后的坐标系里测量
const lights = await readRGBA(await sharp(lightsSrc).extract(lightsCrop).png().toBuffer());
const A = (x, y) => lights.data[(y * lights.width + x) * 4 + 3];

// 电线：不透明像素横向覆盖最多的那一行
let wireY = 0, wireBest = -1;
for (let y = 0; y < lights.height; y++) {
  let n = 0;
  for (let x = 0; x < lights.width; x++) if (A(x, y) > 60) n++;
  if (n > wireBest) { wireBest = n; wireY = y; }
}

// 灯泡：电线下方，按列统计“很实”的像素，连在一起的列就是一颗灯
const startY = wireY + 6;
const colScore = new Array(lights.width).fill(0);
for (let x = 0; x < lights.width; x++) {
  for (let y = startY; y < lights.height; y++) if (A(x, y) > 150) colScore[x]++;
}
const clusters = [];
let cur = null;
for (let x = 0; x < lights.width; x++) {
  if (colScore[x] > 2) {
    if (cur && x - cur.x1 <= 6) cur.x1 = x;
    else clusters.push((cur = { x0: x, x1: x, mass: 0 }));
    cur.mass += colScore[x];
  }
}
const bulbs = clusters
  .filter((c) => c.x1 - c.x0 > 8) // 去掉细碎噪点
  .sort((a, b) => b.mass - a.mass)
  .slice(0, EXPECTED_BULBS)
  .sort((a, b) => a.x0 - b.x0);

if (bulbs.length !== EXPECTED_BULBS) {
  console.error(`❌ 只测到 ${bulbs.length} 颗灯泡，应该是 ${EXPECTED_BULBS} 颗。请检查灯串图。`);
  process.exit(1);
}
const bulbCenters = bulbs.map((c) => +(((c.x0 + c.x1) / 2) / lights.width).toFixed(4));

// 灯泡的垂直中心：每颗灯“很实”的像素的平均高度，再取平均
let ySum = 0, yN = 0;
for (const c of bulbs) {
  for (let x = c.x0; x <= c.x1; x++) {
    for (let y = startY + 6; y < lights.height; y++) if (A(x, y) > 150) { ySum += y; yN++; }
  }
}
const bulbCenterY = ySum / yN / lights.height;

// 电线不是完全水平的：沿横向取 25 个点，测每个点电线的实际高度
const WIRE_SAMPLES = 25;
const wireProfile = [];
for (let i = 0; i < WIRE_SAMPLES; i++) {
  const x0 = Math.round((i / (WIRE_SAMPLES - 1)) * (lights.width - 1));
  let s = 0, n = 0;
  for (let x = Math.max(0, x0 - 3); x <= Math.min(lights.width - 1, x0 + 3); x++) {
    for (let y = Math.max(0, wireY - 14); y <= Math.min(lights.height - 1, wireY + 5); y++) {
      const a = A(x, y);
      if (a > 60) { s += y * a; n += a; }
    }
  }
  wireProfile.push(+((n ? s / n : wireY) / lights.height).toFixed(4));
}
const bulbHalfWidth = +(
  bulbs.reduce((s, c) => s + (c.x1 - c.x0) / 2, 0) / bulbs.length / lights.width
).toFixed(4);
console.log(`  灯串裁剪后尺寸 ${lights.width}×${lights.height}，电线在 y=${wireY}`);
console.log(`  灯泡中心 x（像素）：${bulbs.map((c) => Math.round((c.x0 + c.x1) / 2)).join(', ')}`);

// ---------------------------------------------------------------- 黑猫
console.log('黑猫：');
const catSrc = `${SRC}/intro-loading-cat.png`;
const catRaw = await readRGBA(catSrc);
const catBox = alphaBBox(catRaw, 40);
const catCrop = padBox(catBox, 10, catRaw.width, catRaw.height);
await toWebp(catSrc, 'intro-loading-cat.webp', { crop: catCrop, quality: 86 });
// 脚底 = 实像素最低处，换算成裁剪后高度的比例
const catFootFromTop = (catBox.y1 - catCrop.top) / catCrop.height;
console.log(`  猫裁剪后尺寸 ${catCrop.width}×${catCrop.height}`);

// ---------------------------------------------------------------- 写测量结果
const ts = `// ⚠️ 这个文件由 scripts/process-intro-assets.mjs 自动生成，不要手改。
// 换图后运行  npm run assets:intro  会重新测量。

/** 灯串图（裁剪后）的像素尺寸 */
export const LIGHTS_IMAGE = { width: ${lights.width}, height: ${lights.height} } as const;

/** 电线所在高度，占灯串图高度的比例（0 = 顶，1 = 底） */
export const LIGHTS_WIRE_Y = ${(wireY / lights.height).toFixed(4)};

/** ${EXPECTED_BULBS} 颗灯泡的中心 x，占灯串图宽度的比例（从左到右） */
export const BULB_CENTERS: readonly number[] = [${bulbCenters.join(', ')}];

/** 灯泡平均半宽，占灯串图宽度的比例（用来放点亮光晕） */
export const BULB_HALF_WIDTH = ${bulbHalfWidth};

/** 灯泡的垂直中心，占灯串图高度的比例 */
export const BULB_CENTER_Y = ${bulbCenterY.toFixed(4)};

/** 电线沿横向等距 ${WIRE_SAMPLES} 个点的实际高度（占灯串图高度的比例），猫顺着它走 */
export const WIRE_PROFILE: readonly number[] = [${wireProfile.join(', ')}];

/** 猫图（裁剪后）的像素尺寸 */
export const CAT_IMAGE = { width: ${catCrop.width}, height: ${catCrop.height} } as const;

/** 猫脚底所在高度，占猫图高度的比例 */
export const CAT_FOOT_Y = ${catFootFromTop.toFixed(4)};
`;
await writeFile(MEASURE_FILE, ts);
console.log(`\n✓ 测量结果已写入 ${MEASURE_FILE}`);
