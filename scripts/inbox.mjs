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
 *   4. 演出照片：和「照片清单.txt」放在同一个文件夹（比如 _inbox/照片墙/），文件名开头是清单里的编号（六位日期 260912）
 *        → 交给 scripts/photos.mjs（npm run photos）：按清单顺序压成 public/assets/photos/NN-编号.webp（长边 1200、≤ 300 KB）
 *          + thumbs/ 模糊小图，重写 photos.json（剧名、日期、城市剧场、备注、宽高比）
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

// ------------------------------------------------------------ 4. 演出照片（照片墙）
// 12/5 起交给 scripts/photos.mjs：按「照片清单.txt」压图（长边 1200、≤ 300 KB）+ 模糊小图 + 宽高比，重写 photos.json。
// 清单所在的文件夹（收件箱本身或一层子文件夹，比如 _inbox/照片墙/）就是照片文件夹
{
  const LIST_NAME = '照片清单.txt';
  const listPath = [`${INBOX}/${LIST_NAME}`, ...files.map((f) => `${INBOX}/${f}/${LIST_NAME}`)].find((p) => existsSync(p));
  if (listPath) {
    const dir = listPath.slice(0, listPath.lastIndexOf('/'));
    if (dir !== INBOX) handled.add(dir.slice(INBOX.length + 1));
    else handled.add(LIST_NAME);
    const out = execFileSync('node', ['scripts/photos.mjs', dir], { encoding: 'utf8' });
    report.push(...out.trim().split('\n'));
    report.push('照片墙照片有变化（加减了照片或改了顺序）时，要重新生成照片墙模型：见 CLAUDE.md「照片墙」');
  } else if (files.some((f) => /^\d{6}.*\.(jpe?g|png|webp|heic|heif)$/i.test(f))) {
    report.push(`⚠️ 收件箱里有演出照片，但没找到 ${LIST_NAME}（和照片放在同一个文件夹，每行「编号|剧名|日期|城市剧场|备注」），照片墙先不动`);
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
