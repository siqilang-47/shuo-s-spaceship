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
 *   4. 演出照片：「六位日期 + 演出名.jpg」（比如「260912上海南墙.JPG」，也可以放在子文件夹里，HEIC 也行）
 *        → 长边压到 1200 像素的 webp，放进 public/assets/photos/（260912.webp），
 *          日期和演出名写进 public/content/photos.json，整个列表按日期排好
 *   3. 模型：「模型-物件名.glb」（物件名就是 src/scene/objects.ts 里的中文 name，比如「模型-黑猫水杯.glb」；
 *        房间壳叫「模型-房间.glb」）
 *        → 压缩（网格 meshopt 压缩、贴图转 webp 且不超过 1024），放到这个物件 model 字段写的路径（一般是 assets/models/<物件 id>.glb）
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
  const PHOTO = /^(\d{6})(.+)\.(jpe?g|png|webp|heic|heif)$/i;
  // 收件箱本身和一层子文件夹里的照片（比如「桃乐丝/260912上海南墙.JPG」）
  const found = [];
  for (const f of files) {
    const full = `${INBOX}/${f}`;
    if (statSync(full).isDirectory()) {
      let any = false;
      for (const g of readdirSync(full).filter((x) => !x.startsWith('.'))) {
        if (PHOTO.test(g)) {
          found.push({ name: g, path: `${full}/${g}`, label: `${f}/${g}` });
          any = true;
        } else if (!statSync(`${full}/${g}`).isDirectory()) {
          report.push(`⚠️ ${f}/${g}：文件名开头不是六位日期，不知道是哪天哪场，先跳过（改成「251221南京粉来.jpg」这样再整理一次）`);
        }
      }
      if (any) handled.add(f);
    } else if (PHOTO.test(f)) {
      found.push({ name: f, path: full, label: f });
      handled.add(f);
    }
  }
  if (found.length) {
    const OUT = 'public/assets/photos';
    mkdirSync(OUT, { recursive: true });
    const photosPath = 'public/content/photos.json';
    const data = existsSync(photosPath) ? readJson(photosPath) : { photos: [] };
    data.photos ??= [];
    // 以前的占位照片（文件不存在的）去掉
    data.photos = data.photos.filter((p) => typeof p.image === 'string' && existsSync(`public/${p.image}`));
    const used = new Set();
    let tmp = null;
    for (const p of found.sort((a, b) => a.name.localeCompare(b.name, 'zh'))) {
      const [, d, rawShow] = p.name.match(PHOTO);
      const show = rawShow.trim();
      const date = `20${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4, 6)}`;
      let base = d;
      for (let n = 2; used.has(base); n++) base = `${d}-${n}`;
      used.add(base);
      const out = `${OUT}/${base}.webp`;
      const rel = out.replace('public/', '');
      if (!fresh(p.path, out)) {
        let src = p.path;
        if (/\.(heic|heif)$/i.test(p.name)) {
          // HEIC 先用 macOS 自带的 sips 转成 jpg
          tmp ??= mkdtempSync(join(tmpdir(), 'shuo-photos-'));
          src = join(tmp, `${base}.jpg`);
          execFileSync('sips', ['-s', 'format', 'jpeg', p.path, '--out', src], { stdio: 'ignore' });
        }
        await sharp(src).rotate().resize(1200, 1200, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(out);
        report.push(`照片 ${p.label}  ${kb(size(p.path))} → ${rel}  ${kb(size(out))}`);
      }
      const old = data.photos.find((x) => x.image === rel);
      if (old) Object.assign(old, { show, date });
      else data.photos.push({ image: rel, show, date, lit: false });
    }
    if (tmp) rmSync(tmp, { recursive: true, force: true });
    data.photos.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.image).localeCompare(String(b.image)));
    writeJson(photosPath, data);
  }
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

// ------------------------------------------------------------ 汇报 + 更新 ASSETS.md
const rest = files.filter((f) => !handled.has(f));
console.log(report.length ? `处理了：\n  ${report.join('\n  ')}` : '没有新的或改动过的素材（已处理过的会跳过）。');
if (rest.length) console.log(`\n这些文件没有自动规则（可能已经手动处理过），请 AI 助手看一下：\n  ${rest.join('\n  ')}`);
await writeAssetsDoc();
console.log('\n已更新 docs/ASSETS.md');
