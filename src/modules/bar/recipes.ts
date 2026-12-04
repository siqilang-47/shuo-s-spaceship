/**
 * 调酒配方判定（PRD 4.7）。只做计算，不碰网页，所以测试脚本 scripts/test-drinks.mjs 也直接用它。
 *
 * drinks.json 的 recipes 按顺序匹配，第一个命中的就是结果；都不命中返回 null（=「普通的一杯」）。
 * 每个配方的 base / mixer / fruit 可以写：
 *   "金酒"                  只能是这个
 *   ["龙舌兰","白兰地"]      这几个里任意一个
 *   "任意" 或 "any"         什么都行
 *   {"not": ["柠檬","蓝莓"]} 除了这几个都行
 */
export type Column = 'base' | 'mixer' | 'fruit';
export const COLUMNS: Column[] = ['base', 'mixer', 'fruit'];

export type Match = string | string[] | { not: string[] };

export interface Option {
  name: string;
  color: string;
  /** 代码画成什么样（见 items.ts） */
  shape?: string;
  /** 放了这张图就用图代替代码画的 */
  image?: string;
}

export interface Recipe {
  id: string;
  name: string;
  base: Match;
  mixer: Match;
  fruit: Match;
  image: string;
  color?: string;
  description: string;
  hidden: boolean;
}

export type Choice = Record<Column, string>;

const ANY = new Set(['任意', 'any']);

export function matches(rule: Match, value: string): boolean {
  if (typeof rule === 'string') return ANY.has(rule.trim()) || rule.trim() === value;
  if (Array.isArray(rule)) return rule.some((r) => r.trim() === value);
  return Array.isArray(rule?.not) && !rule.not.includes(value);
}

/** 按顺序找第一个命中的配方；都不命中返回 null */
export function findRecipe(recipes: Recipe[], choice: Choice): Recipe | null {
  return recipes.find((r) => COLUMNS.every((c) => matches(r[c], choice[c]))) ?? null;
}

/**
 * 检查配方里写的选项名是不是都在选项列表里（写错一个字，这个配方就永远调不出来）。
 * 返回中文问题清单，空的就是没问题。
 */
export function lintRecipes(recipes: Recipe[], options: Record<Column, Option[]>): string[] {
  const label: Record<Column, string> = { base: '基酒', mixer: '果汁', fruit: '水果' };
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const r of recipes) {
    if (ids.has(r.id)) problems.push(`配方「${r.name}」的 id「${r.id}」和前面的重复了`);
    ids.add(r.id);
    for (const c of COLUMNS) {
      const names = new Set(options[c].map((o) => o.name));
      const rule = r[c];
      const used =
        typeof rule === 'string' ? (ANY.has(rule.trim()) ? [] : [rule.trim()]) : Array.isArray(rule) ? rule.map((r) => r.trim()) : (rule?.not ?? []);
      for (const n of used) {
        if (!names.has(n)) problems.push(`配方「${r.name}」的${label[c]}写了「${n}」，但${label[c]}选项里没有这个`);
      }
    }
  }
  return problems;
}
