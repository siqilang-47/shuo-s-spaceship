/**
 * 整理收件箱：把 _inbox/ 里的素材按规则处理好，放进 public/，并更新对应的 JSON 和 docs/ASSETS.md。
 *
 * 用法（在项目根目录）：  npm run inbox
 *
 * 自动处理的三种文件（原文件不会被改动或删除）：
 *   1. 专辑：「数字-专辑名.jpg/png」是封面，「数字-专辑名.mp3」是音频
 *        → 封面裁成 512×512 webp，音频转成 128kbps mp3，放进 public/assets/albums/（01-cover.webp、01.mp3）
 *        → public/content/albums.json 里同名专辑自动填上路径；没有这张专辑就加到最后
 *   2. 背景音乐：「背景音乐.mp3」（其他音频格式也行）
 *        → 转成 128kbps mp3，放到 public/assets/audio/bgm.mp3，写进 public/content/audio.json
 *   4. 演出照片：「六位日期 + 演出名.jpg」（比如「260912上海南墙.JPG」；也可以放在子文件夹里，HEIC 也行；
 *        和照片清单放在同一个文件夹时，开头也可以是清单里写的编号，比如 01.jpg）
 *        → 长边 1600 像素、每张不超过 400 KB 的 webp，放进 public/assets/photos/（260912.webp），写进 photos.json：
 *          有「照片清单.txt」（每行「编号|剧名|日期|城市剧场|备注」）就按它填剧名、日期、城市剧场、备注，顺序也按它；
 *          没有就按文件名猜剧名和日期、按日期排。横竖按照片自己的宽高自动判断
 *   3. 模型：「模型-物件名.glb」（物件名就是 src/scene/objects.ts 里的中文 name，比如「模型-黑猫水杯.glb」；
 *        房间壳叫「模型-房间.glb」）
 *        → 压缩（网格 meshopt 压缩、贴图转 webp 且不超过 1024），放到这个物件 model 字段写的路径（一般是 assets/models/<物件 id>.glb）
 *   5. 烟花形状：「烟花-名字.png」（可以放在 _inbox/烟花/ 文件夹里；黑底白线或透明底白线）
 *        → 缩到 512 以内的灰度 png，放进 public/assets/fireworks/名字.png；fireworks.json 里没有就加一行（颜色默认白色）
 * 已经处理过、而且原文件没变的会跳过，所以反复运行没关系。
 * 其他文件（视频、手稿图……）没有固定规则，脚本只列出来，交给 AI 助手手动处理。
 * 最后自动重新生成 docs/ASSETS.md。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpeg from 'ffmpeg-static';
import sharp from 'sharp';
import { writeAssetsDoc } from './assets-doc.mjs';
import { closeTs, loadTs } from './lib/load-ts.mjs';

const INBOX = '_inbox';
const AUDIO_EXT = /\.(mp3|m4a|wav|aac|flac|ogg)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;
const MODEL_EXT = /\.(glb|gltf)$/i;
/** 模型超过这个大小（MB）会提醒（PRD：每个模型 ≤ 5 MB） */
const MODEL_LIMIT_MB = 5;

const kb = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);
const size = (p) => statSync(p).size;
/** 输出文件已经存在、而且比原文件新：跳过 */
const fresh = (src, out) => existsSync(out) && statSync(out).mtimeMs >= statSync(src).mtimeMs;
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const writeJson = (p, data) => writeFileSync(p, JSON.stringify(data, null, 2) + '\n');

if (!existsSync(INBOX)) {
  console.log('没有 _inbox 文件夹，没什么要整理的。');
  process.exit(0);
}
const files = readdirSync(INBOX).filter((f) => !f.startsWith('.'));
const handled = new Set();
const report = [];

function toMp3(src, out) {
  mkdirSync(out.replace(/\/[^/]+$/, ''), { recursive: true });
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', src, '-map', '0:a', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', out]);
}

// ------------------------------------------------------------ 1. 专辑
{
  const OUT = 'public/assets/albums';
  mkdirSync(OUT, { recursive: true });
  const albumsPath = 'public/content/albums.json';
  const data = existsSync(albumsPath) ? readJson(albumsPath) : { albums: [] };
  data.albums ??= [];
  let changed = false;
  // 「数字-名字」，名字里要有中文（避免把「01-red.png」这类贴纸当成专辑封面）
  const albumFile = /^(\d+)-(.*[一-鿿].*)\.(\w+)$/;
  const groups = new Map();
  for (const f of files) {
    const m = f.match(albumFile);
    if (!m || !(IMAGE_EXT.test(f) || AUDIO_EXT.test(f))) continue;
    const key = `${Number(m[1])}-${m[2]}`;
    const g = groups.get(key) ?? { n: String(Number(m[1])).padStart(2, '0'), title: m[2] };
    if (IMAGE_EXT.test(f)) g.cover = f;
    else g.audio = f;
    groups.set(key, g);
    handled.add(f);
  }
  for (const g of [...groups.values()].sort((a, b) => Number(a.n) - Number(b.n))) {
    let album = data.albums.find((a) => a.title === g.title);
    if (!album) {
      album = { title: g.title };
      data.albums.push(album);
      changed = true;
      report.push(`新专辑「${g.title}」已加到 albums.json 最后`);
    }
    if (g.cover) {
      const out = `${OUT}/${g.n}-cover.webp`;
      if (!fresh(`${INBOX}/${g.cover}`, out)) {
        await sharp(`${INBOX}/${g.cover}`).resize(512, 512, { fit: 'cover' }).webp({ quality: 86 }).toFile(out);
        report.push(`封面 ${g.cover}  ${kb(size(`${INBOX}/${g.cover}`))} → ${out.replace('public/', '')}  ${kb(size(out))}`);
      }
      const rel = out.replace('public/', '');
      if (album.cover !== rel) ((album.cover = rel), (changed = true));
    }
    if (g.audio) {
      const out = `${OUT}/${g.n}.mp3`;
      if (!fresh(`${INBOX}/${g.audio}`, out)) {
        toMp3(`${INBOX}/${g.audio}`, out);
        report.push(`音频 ${g.audio}  ${kb(size(`${INBOX}/${g.audio}`))} → ${out.replace('public/', '')}  ${kb(size(out))}`);
      }
      const rel = out.replace('public/', '');
      if (album.audio !== rel) ((album.audio = rel), (changed = true));
    }
  }
  if (changed) writeJson(albumsPath, data);
}

// ------------------------------------------------------------ 2. 背景音乐
{
  const src = files.find((f) => /^背景音乐\./.test(f) && AUDIO_EXT.test(f));
  const audioPath = 'public/content/audio.json';
  const data = existsSync(audioPath) ? readJson(audioPath) : { bgm: { src: '', volume: 0.35 } };
  data.bgm ??= { src: '', volume: 0.35 };
  if (src) {
    handled.add(src);
    const out = 'public/assets/audio/bgm.mp3';
    if (!fresh(`${INBOX}/${src}`, out)) {
      toMp3(`${INBOX}/${src}`, out);
      report.push(`背景音乐 ${src}  ${kb(size(`${INBOX}/${src}`))} → assets/audio/bgm.mp3  ${kb(size(out))}`);
    }
    if (data.bgm.src !== 'assets/audio/bgm.mp3') {
      data.bgm.src = 'assets/audio/bgm.mp3';
      writeJson(audioPath, data);
    }
  } else if (!existsSync(audioPath)) {
    writeJson(audioPath, data);
  }
}

// ------------------------------------------------------------ 4. 演出照片
{
  /** 照片：文件名开头是编号（六位日期 260912，或 01、2 这样的数字），后面可以跟演出名 */
  const PHOTO = /^(\d+)(.*)\.(jpe?g|png|webp|heic|heif)$/i;
  /** 照片长边（像素）和每张的大小上限 */
  const LONG_SIDE = 1600;
  const MAX_BYTES = 400 * 1024;
  const LIST_NAME = '照片清单.txt';

  // 照片清单（可选）：每行「编号|剧名|日期|城市剧场|备注」，备注可以空；# 开头的行不算
  const listPath = [`${INBOX}/${LIST_NAME}`, ...files.map((f) => `${INBOX}/${f}/${LIST_NAME}`)].find((p) => existsSync(p));
  const list = [];
  if (listPath) {
    handled.add(listPath.slice(INBOX.length + 1).split('/')[0]);
    readFileSync(listPath, 'utf8')
      .split(/\r?\n/)
      .forEach((line, n) => {
        const t = line.replace(/^﻿/, '').trim();
        if (!t || t.startsWith('#')) return;
        const cols = t.split(/[|｜]/).map((c) => c.trim());
        if (cols.length < 4) {
          report.push(`⚠️ ${LIST_NAME} 第 ${n + 1} 行少了几项（要「编号|剧名|日期|城市剧场|备注」），跳过：${t}`);
          return;
        }
        const date = normDate(cols[2]);
        if (!date) report.push(`⚠️ ${LIST_NAME} 第 ${n + 1} 行的日期「${cols[2]}」看不懂（写成 2026-09-12 这样），先空着`);
        list.push({ id: cols[0], show: cols[1], date: date ?? '', venue: cols[3], note: cols[4] ?? '' });
      });
  }
  const sameId = (a, b) => a === b || (/^\d+$/.test(a) && /^\d+$/.test(b) && Number(a) === Number(b));

  // 收件箱本身和一层子文件夹里的照片（比如「桃乐丝/260912上海南墙.JPG」）。
  // 算照片的：文件名开头是六位日期；或者和照片清单在同一个文件夹、开头的编号在清单里
  // （不然专辑封面「1-黑猫.jpg」这种也会被当成照片）
  const listDir = listPath ? listPath.slice(0, listPath.lastIndexOf('/')) : null;
  const isPhoto = (dir, name) => {
    const m = name.match(PHOTO);
    if (!m) return false;
    if (m[1].length === 6) return true;
    return dir === listDir && list.some((r) => sameId(r.id, m[1]));
  };
  const found = [];
  for (const f of files) {
    const full = `${INBOX}/${f}`;
    if (statSync(full).isDirectory()) {
      let any = false;
      for (const g of readdirSync(full).filter((x) => !x.startsWith('.'))) {
        if (isPhoto(full, g)) {
          found.push({ name: g, path: `${full}/${g}`, label: `${f}/${g}` });
          any = true;
        } else if (/\.(jpe?g|png|webp|heic|heif)$/i.test(g) && !/^烟花-/.test(g)) {
          report.push(`⚠️ ${f}/${g}：文件名开头不是六位日期、照片清单里也没有它的编号，不知道是哪一场，先跳过（改成「251221南京粉来.jpg」再整理一次）`);
        }
      }
      if (any) handled.add(f);
    } else if (isPhoto(INBOX, f)) {
      found.push({ name: f, path: full, label: f });
      handled.add(f);
    }
  }
  if (found.length) {
    const OUT = 'public/assets/photos';
    mkdirSync(OUT, { recursive: true });
    const photosPath = 'public/content/photos.json';
    const data = existsSync(photosPath) ? readJson(photosPath) : {};
    data.photos ??= [];
    const old = new Map(data.photos.filter((p) => typeof p.image === 'string').map((p) => [p.image, p]));
    const next = [];
    const used = new Set();
    let tmp = null;
    for (const p of found.sort((a, b) => a.name.localeCompare(b.name, 'zh'))) {
      const [, id, rawShow] = p.name.match(PHOTO);
      const row = list.find((r) => sameId(r.id, id));
      if (list.length && !row) report.push(`⚠️ ${p.label}：${LIST_NAME} 里没有编号 ${id} 这一行，剧名和日期先按文件名猜`);
      let base = id;
      for (let n = 2; used.has(base); n++) base = `${id}-${n}`;
      used.add(base);
      const out = `${OUT}/${base}.webp`;
      const rel = out.replace('public/', '');
      let src = p.path;
      if (/\.(heic|heif)$/i.test(p.name)) {
        // HEIC 先用 macOS 自带的 sips 转成 jpg
        tmp ??= mkdtempSync(join(tmpdir(), 'shuo-photos-'));
        src = join(tmp, `${base}.jpg`);
        execFileSync('sips', ['-s', 'format', 'jpeg', p.path, '--out', src], { stdio: 'ignore' });
      }
      const meta = await sharp(src).rotate().toBuffer({ resolveWithObject: true }).then((r) => r.info);
      const want = Math.min(LONG_SIDE, Math.max(meta.width, meta.height));
      const outMeta = existsSync(out) ? await sharp(out).metadata() : null;
      const ok = outMeta && fresh(p.path, out) && Math.max(outMeta.width, outMeta.height) === want && size(out) <= MAX_BYTES;
      if (!ok) {
        // 长边 1600，画质从 82 往下降，直到不超过 400 KB
        for (let q = 82; q >= 40; q -= 6) {
          await sharp(src).rotate().resize(LONG_SIDE, LONG_SIDE, { fit: 'inside', withoutEnlargement: true }).webp({ quality: q }).toFile(out);
          if (size(out) <= MAX_BYTES) break;
        }
        report.push(`照片 ${p.label}  ${kb(size(p.path))} → ${rel}  ${kb(size(out))}`);
      }
      const dims = await sharp(out).metadata();
      const prev = old.get(rel) ?? {};
      const guessDate = id.length === 6 ? `20${id.slice(0, 2)}-${id.slice(2, 4)}-${id.slice(4, 6)}` : '';
      next.push({
        image: rel,
        show: row?.show ?? prev.show ?? (rawShow.replace(/^[-_\s]+/, '').trim() || '演出'),
        date: row?.date || prev.date || guessDate,
        venue: row?.venue ?? prev.venue ?? '',
        note: row?.note ?? prev.note ?? '',
        orientation: dims.height >= dims.width ? '竖' : '横',
        _order: row ? list.indexOf(row) : Infinity,
      });
    }
    if (tmp) rmSync(tmp, { recursive: true, force: true });
    // 有照片清单：按清单的顺序；没有：按日期
    next.sort((a, b) => a._order - b._order || String(a.date).localeCompare(String(b.date)) || a.image.localeCompare(b.image));
    for (const n of next) delete n._order;
    data.photos = next;
    writeJson(photosPath, data);
    if (!listPath) report.push(`（没找到 ${LIST_NAME}：剧名按文件名、日期按前六位数字，城市剧场和备注保持 photos.json 里原来写的）`);
  }
}

/** 「2026-09-12」「2026.9.12」「2026/9/12」「260912」「20260912」→ 2026-09-12；看不懂返回 null */
function normDate(s) {
  const t = String(s).trim();
  let m = t.match(/^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{2}|\d{4})(\d{2})(\d{2})$/);
  if (m) return `${m[1].length === 2 ? `20${m[1]}` : m[1]}-${m[2]}-${m[3]}`;
  return null;
}

// ------------------------------------------------------------ 3. 模型
{
  const models = files.filter((f) => /^模型-/.test(f) && MODEL_EXT.test(f));
  if (models.length) {
    const { OBJECTS, ROOM_SHELL } = await loadTs('/src/scene/objects.ts');
    // 「模型-房间.glb」是房间壳（docs/SCENE_SPEC.md 第 6 节），存成 assets/models/room.glb
    const byName = new Map([...OBJECTS, ROOM_SHELL].flatMap((o) => [[o.name, o], [o.id, o]]));
    const { compressModel } = await import('./lib/compress-model.mjs');
    mkdirSync('public/assets/models', { recursive: true });
    for (const f of models) {
      handled.add(f);
      const name = f.replace(/^模型-/, '').replace(MODEL_EXT, '');
      const obj = byName.get(name);
      if (!obj) {
        report.push(`⚠️ ${f}：objects.ts 里没有叫「${name}」的物件，跳过。可选的名字：${[...OBJECTS, ROOM_SHELL].map((o) => o.name).join('、')}`);
        continue;
      }
      // 存到 objects.ts 里这个物件 model 字段写的路径（专辑柜 → albumshelf.glb、唱片机 → turntable.glb，不一定等于 id）
      const rel = typeof obj.model === 'string' && obj.model.trim() ? obj.model.trim() : `assets/models/${obj.id}.glb`;
      const out = `public/${rel}`;
      if (fresh(`${INBOX}/${f}`, out)) continue;
      try {
        await compressModel(`${INBOX}/${f}`, out);
        const big = size(out) > MODEL_LIMIT_MB * 1024 * 1024 ? `  ⚠️ 超过 ${MODEL_LIMIT_MB} MB，网页加载会慢` : '';
        report.push(`模型 ${f}  ${kb(size(`${INBOX}/${f}`))} → ${rel}  ${kb(size(out))}${big}`);
      } catch (err) {
        report.push(`⚠️ ${f} 压缩失败：${err.message}`);
      }
    }
  }
}

await closeTs();

// ------------------------------------------------------------ 5. 烟花形状
// 「烟花-名字.png」（可以放在 _inbox/烟花/ 文件夹里）→ 512×512 以内的灰度 png，放进 public/assets/fireworks/名字.png；
// fireworks.json 里还没有这张图就加一行（颜色先给白色、权重 1，之后手动改）
{
  const FW = /^烟花-(.+)\.(png|jpe?g|webp)$/i;
  const found = [];
  for (const f of files) {
    const full = `${INBOX}/${f}`;
    if (statSync(full).isDirectory()) {
      let any = false;
      for (const g of readdirSync(full).filter((x) => FW.test(x))) {
        found.push({ name: g.match(FW)[1], path: `${full}/${g}`, label: `${f}/${g}` });
        any = true;
      }
      if (any && readdirSync(full).filter((x) => !x.startsWith('.')).every((x) => FW.test(x))) handled.add(f);
    } else if (FW.test(f)) {
      found.push({ name: f.match(FW)[1], path: full, label: f });
      handled.add(f);
    }
  }
  if (found.length) {
    mkdirSync('public/assets/fireworks', { recursive: true });
    const jsonPath = 'public/content/fireworks.json';
    const data = existsSync(jsonPath) ? readJson(jsonPath) : {};
    data.shapes ??= [];
    let added = 0;
    for (const p of found) {
      const rel = `assets/fireworks/${p.name}.png`;
      const out = `public/${rel}`;
      if (!fresh(p.path, out)) {
        // 只需要看清黑白：缩到 512 以内、转灰度，体积很小
        await sharp(p.path).resize(512, 512, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#000' }).grayscale().png({ compressionLevel: 9, palette: true, colors: 16 }).toFile(out);
        report.push(`烟花 ${p.label}  ${kb(size(p.path))} → ${rel}  ${kb(size(out))}`);
      }
      if (!data.shapes.some((s) => s.image === rel)) {
        data.shapes.push({ name: p.name, image: rel, colors: ['#ffffff'], weight: 1 });
        added++;
      }
    }
    if (added) {
      writeJson(jsonPath, data);
      report.push(`fireworks.json 新加了 ${added} 个形状（颜色默认白色，记得去改）`);
    }
  }
}

// ------------------------------------------------------------ 汇报 + 更新 ASSETS.md
const rest = files.filter((f) => !handled.has(f));
console.log(report.length ? `处理了：\n  ${report.join('\n  ')}` : '没有新的或改动过的素材（已处理过的会跳过）。');
if (rest.length) console.log(`\n这些文件没有自动规则（可能已经手动处理过），请 AI 助手看一下：\n  ${rest.join('\n  ')}`);
await writeAssetsDoc();
console.log('\n已更新 docs/ASSETS.md');
