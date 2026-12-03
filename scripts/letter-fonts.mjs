/**
 * 结局信的手写字体：按 letter.json 里实际用到的字「裁剪」字体（子集化），每个字体只剩几十 KB。
 *
 * 用法（在项目根目录）：  npm run fonts:letter
 * 改了 letter.json 里信的文字、或换了字体，都要重新运行一次（不然新写的字会用备用字体显示）。
 *
 * 需要 Python 的 fonttools：  pip install fonttools brotli
 *
 * 做的事：
 *   1. 读 public/content/letter.json 的 fonts（字体表，每个字体有 name 名字）和 lines（每一行信）
 *   2. 每个字体收集“用它写的字”：哪几行的 font 是它，就收哪几行的字；
 *      font 写「全部」的那一行（结尾的「生日快乐」）每个字体都要
 *   3. 标了 "common": true 的字体（玩家祝福用的霞鹜文楷）不知道玩家会写什么，
 *      收常用汉字（GB2312 里的 6763 个）+ 英文数字标点
 *   4. 原始字体文件放在 _fonts/（不进仓库）；没有就按 source 的网址自动下载
 *   5. 用 pyftsubset 裁好，存成 woff2 放到 file 写的路径（public/ 下面）
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const LETTER = 'public/content/letter.json';
const SRC_DIR = '_fonts';
const ALL = '全部';

const letter = JSON.parse(readFileSync(LETTER, 'utf8'));
const fonts = Array.isArray(letter.fonts) ? letter.fonts : [];
const lines = Array.isArray(letter.lines) ? letter.lines : [];

// 英文、数字、常用中英文标点（每个字体都带上，写信时随手打的标点不会掉字体）
const BASIC = [...Array(95)].map((_, i) => String.fromCharCode(32 + i)).join('') + '，。、；：？！…—～·“”‘’（）《》「」『』【】〈〉';

/** GB2312 全部汉字和符号（常用字表） */
function gb2312() {
  const dec = new TextDecoder('gbk');
  let s = '';
  for (let hi = 0xa1; hi <= 0xf7; hi++) {
    for (let lo = 0xa1; lo <= 0xfe; lo++) {
      const ch = dec.decode(new Uint8Array([hi, lo]));
      if (ch !== '�' && ch.trim()) s += ch;
    }
  }
  return s;
}

const kb = (f) => `${(statSync(f).size / 1024).toFixed(1)} KB`;
const uniq = (s) => [...new Set([...s])].filter((c) => c !== '\n').join('');

mkdirSync(SRC_DIR, { recursive: true });
mkdirSync('public/assets/fonts', { recursive: true });

for (const f of fonts) {
  const name = f?.name;
  if (!f || typeof f.file !== 'string' || typeof f.source !== 'string') {
    console.warn(`⚠ 字体「${name}」缺少 file 或 source，跳过`);
    continue;
  }
  // 1. 这个字体要写哪些字
  let text = '';
  for (const l of lines) if (l && (l.font === name || l.font === ALL) && typeof l.text === 'string') text += l.text;
  if (f.common) text += gb2312();
  if (!text.trim()) {
    console.warn(`⚠ 字体「${name}」信里没有用到，跳过`);
    continue;
  }
  text = uniq(text + BASIC);

  // 2. 原始字体：_fonts/ 里有就用，没有就下载
  const src = /^https?:/.test(f.source) ? `${SRC_DIR}/${basename(decodeURIComponent(f.source))}` : f.source;
  if (!existsSync(src)) {
    console.log(`  下载 ${f.source} …`);
    execFileSync('curl', ['-sSfL', '-o', src, f.source], { stdio: 'inherit' });
  }

  // 3. 裁剪
  const out = `public/${f.file}`;
  const tmp = `${SRC_DIR}/.chars-${Date.now()}.txt`;
  writeFileSync(tmp, text);
  try {
    execFileSync('pyftsubset', [src, `--text-file=${tmp}`, `--output-file=${out}`, '--flavor=woff2', '--layout-features=*', '--no-hinting', '--desubroutinize'], { stdio: 'inherit' });
  } catch {
    console.error('✗ pyftsubset 运行失败。先安装：pip install fonttools brotli');
    process.exit(1);
  }

  // 4. 字体里缺哪些字（缺的字网页会用备用字体显示）
  const missing = execFileSync('python3', ['-c', `
import sys
from fontTools.ttLib import TTFont
cmap = TTFont(sys.argv[1]).getBestCmap()
t = open(sys.argv[2], encoding='utf-8').read()
print(''.join(c for c in t if c.strip() and ord(c) not in cmap))`, src, tmp], { encoding: 'utf8' }).trim();
  execFileSync('rm', [tmp]);

  console.log(`✓ ${name}（${f.family}）  ${kb(src)} → ${out}  ${kb(out)}，${f.common ? '常用字' : `${text.length} 个字`}`);
  const realMissing = f.common ? [...missing].filter((c) => /[一-鿿]/.test(c) && lines.some((l) => l.text?.includes(c))).join('') : [...missing].filter((c) => !BASIC.includes(c)).join('');
  if (realMissing) {
    console.warn(`  ⚠ 这个字体里没有这些字（网页上会用备用字体代替）：${realMissing}`);
  }
}
