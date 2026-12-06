/**
 * 照片墙照片：按「照片清单.txt」压缩、重命名照片，重写 public/content/photos.json。
 *
 * 用法（项目根目录）：  npm run photos            （默认读 _inbox/照片墙/）
 *                      npm run photos -- 别的文件夹
 *
 * 照片清单.txt（和照片放在同一个文件夹）：每行「编号|剧名|日期|城市剧场|备注」，# 开头的行不算。
 *   编号 = 照片文件名开头的数字（六位日期 260912，或 01、2 这样的编号）；行的先后 = 照片墙上从左上到右下的顺序。
 *
 * 每张照片：
 *   → public/assets/photos/NN-编号.webp    长边 1200、不超过 300 KB（NN = 清单里第几行，比如 01-251221.webp）
 *   → public/assets/photos/thumbs/NN-编号.webp   长边 48 的小图（网页里先显示它，模糊的；看向后墙时才换高清）
 *   → photos.json 一条：image / thumb / show / date / venue / note / aspect（宽 ÷ 高，相框按它做，不拉伸不裁切）
 * photos.json 里 photos 以外的设置（counter、sounds、charms、wall……）原样保留。
 * 清单里有但找不到图的、有图但清单里没有的，最后列出来（不会处理）。
 * 不在新清单里的旧照片文件会从 public/assets/photos 删掉（原图在收件箱里，不会动）。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';

const DIR = process.argv[2] ?? '_inbox/照片墙';
const LIST = join(DIR, '照片清单.txt');
const OUT = 'public/assets/photos';
const THUMBS = `${OUT}/thumbs`;
const JSON_PATH = 'public/content/photos.json';
const LONG_SIDE = 1200;
const MAX_BYTES = 300 * 1024;
const THUMB_SIDE = 48;
const PHOTO = /^(\d+)(.*)\.(jpe?g|png|webp|heic|heif)$/i;

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
const size = (p) => statSync(p).size;
const sameId = (a, b) => a === b || Number(a) === Number(b);

if (!existsSync(LIST)) {
  console.error(`找不到 ${LIST}。每行写「编号|剧名|日期|城市剧场|备注」再运行。`);
  process.exit(1);
}

const rows = [];
const problems = [];
readFileSync(LIST, 'utf8')
  .split(/\r?\n/)
  .forEach((line, n) => {
    const t = line.replace(/^﻿/, '').trim();
    if (!t || t.startsWith('#')) return;
    const c = t.split(/[|｜]/).map((x) => x.trim());
    if (c.length < 3) return problems.push(`清单第 ${n + 1} 行少了几项：${t}`);
    rows.push({ id: c[0], show: c[1], date: normDate(c[2]) ?? '', venue: c[3] ?? '', note: c[4] ?? '' });
  });

const files = readdirSync(DIR).filter((f) => PHOTO.test(f));
const missing = rows.filter((r) => !files.some((f) => sameId(f.match(PHOTO)[1], r.id)));
const extra = files.filter((f) => !rows.some((r) => sameId(f.match(PHOTO)[1], r.id)));

mkdirSync(THUMBS, { recursive: true });
const old = existsSync(JSON_PATH) ? JSON.parse(readFileSync(JSON_PATH, 'utf8')) : {};
const tmp = mkdtempSync(join(tmpdir(), 'shuo-photos-'));
const photos = [];
const keep = new Set();
let total = 0;
for (const r of rows) {
  const matches = files.filter((f) => sameId(f.match(PHOTO)[1], r.id));
  if (!matches.length) continue;
  if (matches.length > 1) problems.push(`编号 ${r.id} 有 ${matches.length} 张图（${matches.join('、')}），用第一张`);
  const file = matches[0];
  const nn = String(photos.length + 1).padStart(2, '0');
  const name = `${nn}-${r.id}.webp`;
  let src = join(DIR, file);
  if (/\.(heic|heif)$/i.test(file)) {
    const jpg = join(tmp, `${nn}.jpg`);
    execFileSync('sips', ['-s', 'format', 'jpeg', src, '--out', jpg], { stdio: 'ignore' });
    src = jpg;
  }
  const out = `${OUT}/${name}`;
  for (let q = 82; q >= 30; q -= 6) {
    await sharp(src).rotate().resize(LONG_SIDE, LONG_SIDE, { fit: 'inside', withoutEnlargement: true }).webp({ quality: q }).toFile(out);
    if (size(out) <= MAX_BYTES) break;
  }
  const meta = await sharp(out).metadata();
  await sharp(out).resize(THUMB_SIDE, THUMB_SIDE, { fit: 'inside' }).webp({ quality: 50 }).toFile(`${THUMBS}/${name}`);
  keep.add(name);
  total += size(out);
  console.log(`${nn}  ${file}  ${kb(size(join(DIR, file)))} → ${name}  ${kb(size(out))}  ${meta.width}×${meta.height}`);
  photos.push({
    image: `assets/photos/${name}`,
    thumb: `assets/photos/thumbs/${name}`,
    show: r.show,
    date: r.date,
    venue: r.venue,
    note: r.note,
    aspect: Math.round((meta.width / meta.height) * 1000) / 1000,
  });
}
rmSync(tmp, { recursive: true, force: true });

// 不在清单里的旧照片文件删掉
for (const f of readdirSync(OUT)) if (/\.webp$/.test(f) && !keep.has(f)) rmSync(`${OUT}/${f}`);
for (const f of readdirSync(THUMBS)) if (!keep.has(f)) rmSync(`${THUMBS}/${f}`);

writeFileSync(JSON_PATH, `${JSON.stringify({ ...old, photos }, null, 2)}\n`);
console.log(`\n共 ${photos.length} 张，合计 ${kb(total)}，已写进 ${JSON_PATH}`);
if (missing.length) console.log(`\n⚠️ 清单里有、但文件夹里找不到图的：\n${missing.map((r) => `  ${r.id}|${r.show}`).join('\n')}`);
if (extra.length) console.log(`\n⚠️ 有图、但清单里没有的（没处理）：\n${extra.map((f) => `  ${f}`).join('\n')}`);
for (const p of problems) console.log(`⚠️ ${p}`);

/** 「2026-09-12」「2026.9.12」「260912」→ 2026-09-12；看不懂返回 null */
function normDate(s) {
  const t = String(s).trim();
  let m = t.match(/^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{2})(\d{2})(\d{2})$/);
  if (m) return `20${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}
