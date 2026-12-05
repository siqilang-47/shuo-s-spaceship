/**
 * npm run decor:models —— 在 Blender 里（后台，不开界面）重新生成装饰的模型，压缩后放进 public/assets/models/：
 *   - 画架：tools/build_easel.py → assets/models/easel.glb
 *   - 相框 / 海报 / 毛毡板：tools/build_frames.py（decor.json 里每个 type = frame / poster / board 的，按图片比例）→ assets/models/decor-<id>.glb
 *     毛毡板有 pieces（单独能晃的拍立得）时先跑 tools/felt_base.py 做软木底图（写回 decor.json 的 base）
 * 然后把模型路径写回 decor.json 每一项的 model。
 *
 * 换了相框 / 海报图片、改了 width / style / mat / mount / pins 之后跑一次。
 * 只重建某几个：npm run decor:models -- frame-1,frame-3（画架叫 easel）
 * Blender 不在默认位置：BLENDER=/路径/Blender npm run decor:models
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { compressModel } from './lib/compress-model.mjs';

const BLENDER = process.env.BLENDER || '/Applications/Blender.app/Contents/MacOS/Blender';
const ONLY = new Set((process.argv[2] || '').split(',').filter(Boolean));
const want = (id) => !ONLY.size || ONLY.has(id);
const kb = (f) => `${Math.round(statSync(f).size / 1024)} KB`;

if (!existsSync(BLENDER)) {
  console.error(`找不到 Blender：${BLENDER}（用 BLENDER=/路径 指定）`);
  process.exit(1);
}

const run = (script, args) =>
  execFileSync(BLENDER, ['-b', '--factory-startup', '--python', script, '--', ...args], { encoding: 'utf8', maxBuffer: 64 << 20 })
    .split('\n')
    .filter((l) => /^\[(画架|相框|海报|毛毡板)\]/.test(l) || /Error|Traceback/.test(l))
    .forEach((l) => console.log(l));

const decorPath = 'public/content/decor.json';
const decor = JSON.parse(readFileSync(decorPath, 'utf8'));
const items = decor.items ?? [];
const built = [];

if (items.some((i) => i.type === 'easel' && want(i.id))) {
  run('tools/build_easel.py', ['--glb', '_inbox/模型-画架.glb']);
  built.push({ src: '_inbox/模型-画架.glb', out: 'public/assets/models/easel.glb', ids: items.filter((i) => i.type === 'easel').map((i) => i.id) });
}

const frames = items.filter((i) => ['frame', 'poster', 'board'].includes(i.type) && want(i.id));
// 毛毡板上有单独能晃的纸片（pieces）：先把纸片原来的位置补成软木，做一张底图（tools/felt_base.py）
for (const b of frames.filter((i) => i.type === 'board' && i.pieces?.length)) {
  console.log(execFileSync('python3', ['tools/felt_base.py', '.', b.id], { encoding: 'utf8' }).trim());
  b.base = `assets/decor/${b.id}-base.webp`; // 脚本也写进了文件，这里同步一下（最后整份写回时不丢）
}
if (frames.length) {
  run('tools/build_frames.py', ['--project', '.', '--out', '_inbox', '--only', frames.map((f) => f.id).join(',')]);
  for (const f of frames) built.push({ src: `_inbox/模型-装饰-${f.id}.glb`, out: `public/assets/models/decor-${f.id}.glb`, ids: [f.id] });
}

for (const b of built) {
  if (!existsSync(b.src)) {
    console.warn(`⚠️ 没生成 ${b.src}，跳过`);
    continue;
  }
  await compressModel(b.src, b.out);
  console.log(`压缩：${b.src}（${kb(b.src)}）→ ${b.out}（${kb(b.out)}）`);
  for (const item of items) if (b.ids.includes(item.id)) item.model = b.out.replace(/^public\//, '');
}

writeFileSync(decorPath, JSON.stringify(decor, null, 2) + '\n');
console.log(`已更新 ${decorPath} 里的 model 路径`);
