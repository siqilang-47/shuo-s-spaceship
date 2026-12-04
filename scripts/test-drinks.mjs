/**
 * 调酒配方测试：把 6×6×6 种组合全部跑一遍（用网页里同一份判定代码 src/modules/bar/recipes.ts）。
 *
 * 用法（在项目根目录）：  npm run test:drinks          （试别的文件：npm run test:drinks -- docs/xxx.json）
 *
 * 打印：每款酒能被多少种组合调出来、占多少概率、「普通的一杯」有多少种；
 * 有调不出来的酒会说明原因（被上面哪个配方抢先、或者选项名写错）；最后验证几组指定的配方。
 * 只报告，不改配方。有问题时退出码是 1。
 */
import { readFileSync } from 'node:fs';
import { closeTs, loadTs } from './lib/load-ts.mjs';

// 可以指定别的文件试配方：npm run test:drinks -- 路径.json
const file = process.argv[2] ?? 'public/content/drinks.json';
console.log(`配方文件：${file}`);
const data = JSON.parse(readFileSync(file, 'utf8'));
const { COLUMNS, findRecipe, matches, lintRecipes } = await loadTs('/src/modules/bar/recipes.ts');
await closeTs();

const { recipes, options } = data;
const names = Object.fromEntries(COLUMNS.map((c) => [c, options[c].map((o) => o.name)]));
const total = COLUMNS.reduce((n, c) => n * names[c].length, 1);

/** 按显示宽度补空格（中文占两格），让表格对齐 */
const pad = (t, w) => t + ' '.repeat(Math.max(0, w - [...t].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 2 : 1), 0)));

const count = new Map(recipes.map((r) => [r.id, 0]));
const examples = new Map();
let plain = 0;
const plainList = [];
for (const base of names.base)
  for (const mixer of names.mixer)
    for (const fruit of names.fruit) {
      const r = findRecipe(recipes, { base, mixer, fruit });
      if (!r) {
        plain++;
        plainList.push(`${base}+${mixer}+${fruit}`);
        continue;
      }
      count.set(r.id, count.get(r.id) + 1);
      if (!examples.has(r.id)) examples.set(r.id, `${base}+${mixer}+${fruit}`);
    }

let failed = false;
console.log(`\n全部组合：${names.base.length} × ${names.mixer.length} × ${names.fruit.length} = ${total} 种\n`);
console.log(`顺序  ${pad('酒名', 16)}  组合数   概率    例子`);
const pct = (n) => `${((n / total) * 100).toFixed(1).padStart(5)}%`;
recipes.forEach((r, i) => {
  const n = count.get(r.id);
  const name = pad(r.name + (r.hidden ? '（隐藏）' : ''), 16);
  console.log(`${String(i + 1).padStart(2)}    ${name}  ${String(n).padStart(4)}   ${pct(n)}   ${examples.get(r.id) ?? '—'}`);
});
console.log(`      ${pad('普通的一杯', 16)}  ${String(plain).padStart(4)}   ${pct(plain)}`);
console.log('（概率 = 三样都随便选时调出这款的机会，即 组合数 ÷ ' + total + '）');
const sum = [...count.values()].reduce((a, b) => a + b, 0) + plain;
console.log(`\n合计 ${sum}（应该等于 ${total}）${sum === total ? ' ✅' : ' ❌'}`);
if (sum !== total) failed = true;
if (plain > 0) {
  failed = true;
  console.log(`❌ 有 ${plain} 种组合不对应任何角色（会弹「普通的一杯」），清单在最后`);
} else console.log('✅ 每一种组合都对应一个角色');

// 永远调不出来的酒：说明原因
for (const lint of lintRecipes(recipes, options)) {
  console.log(`❌ ${lint}`);
  failed = true;
}
recipes.forEach((r, i) => {
  if (count.get(r.id) > 0) return;
  failed = true;
  // 自己能命中的组合，都被上面哪些配方抢走了
  const stolen = new Map();
  for (const base of names.base)
    for (const mixer of names.mixer)
      for (const fruit of names.fruit) {
        const c = { base, mixer, fruit };
        if (!COLUMNS.every((k) => matches(r[k], c[k]))) continue;
        const winner = recipes.slice(0, i).find((p) => COLUMNS.every((k) => matches(p[k], c[k])));
        if (winner) stolen.set(winner.name, (stolen.get(winner.name) ?? 0) + 1);
      }
  const why = stolen.size
    ? `它能命中的组合全被排在前面的配方先拿走了：${[...stolen].map(([n, k]) => `「${n}」${k} 种`).join('、')}`
    : '没有任何组合符合它的条件（检查选项名有没有写错）';
  console.log(`❌ 「${r.name}」永远调不出来：${why}`);
});

// 指定验证
const CASES = [
  ['金酒', '牛奶', '芒果', '奶娃朔'],
  ['金酒', '牛奶', '蓝莓', '陈明亮'],
  ['朗姆酒', '菠萝汁', '柠檬', '1900'],
  ['朗姆酒', '菠萝汁', '芒果', '金发朔'],
];
console.log('\n指定验证：');
for (const [base, mixer, fruit, want] of CASES) {
  const got = findRecipe(recipes, { base, mixer, fruit })?.name ?? '普通的一杯';
  const ok = got === want;
  if (!ok) failed = true;
  console.log(`${ok ? '✅' : '❌'} ${base} + ${mixer} + ${fruit} → ${got}${ok ? '' : `（应该是 ${want}）`}`);
}

console.log(`\n「普通的一杯」的 ${plain} 种组合：\n${plainList.join('、')}\n`);
process.exit(failed ? 1 : 0);
