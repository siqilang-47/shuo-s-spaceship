/**
 * 把霞鹜文楷（LXGW WenKai）裁成只包含页面上用到的字，体积从几 MB 变成几 KB。
 *
 * 用法（在项目根目录）：  npm run fonts
 *
 * 要显示的中文在 src/intro/texts.json 里；改了那里的文字，记得重新运行一次。
 */
import subsetFont from 'subset-font';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';

const SOURCE = 'node_modules/@fontsource/lxgw-wenkai/files/lxgw-wenkai-latin-500-normal.woff2';
const OUT = 'src/assets/fonts/lxgw-wenkai-subset.woff2';

const texts = JSON.parse(await readFile('src/intro/texts.json', 'utf8'));
// 页面上的中文 + 百分比数字
const chars = [...new Set([...Object.values(texts).join(''), ...'0123456789% '])].join('');

const font = await readFile(SOURCE);
const subset = await subsetFont(font, chars, { targetFormat: 'woff2' });
await mkdir('src/assets/fonts', { recursive: true });
await writeFile(OUT, subset);
const kb = (await stat(OUT)).size / 1024;
console.log(`✓ ${OUT}  ${kb.toFixed(1)} KB，包含 ${chars.length} 个字符：${chars}`);
