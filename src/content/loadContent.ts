import * as THREE from 'three';
import { loadingManager } from '../scene/loading';
import { CONTENT_FILES, type ContentName, type Rule } from './schema';

/**
 * 读取 public/content/ 下所有 JSON，并逐个检查。
 * 出问题只在控制台打印中文提示，绝不让页面白屏：
 * 读不到 / 写坏的文件，对应的值是 null，后面的模块自己跳过即可。
 */
export type ContentBundle = Record<ContentName, unknown | null>;

const TAG = '[内容配置]';
const BASE = import.meta.env.BASE_URL; // 部署到子路径时也能找对文件

let bundle: ContentBundle | null = null;

/** 读取完成后，在任何地方用它拿内容，比如 getContent().letter */
export function getContent(): ContentBundle {
  if (!bundle) throw new Error('内容还没读取完，请先等待 loadAllContent()');
  return bundle;
}

/** 把 JSON 里写的素材路径（如 "assets/video/clip.mp4"）变成网页能用的地址 */
export function assetUrl(path: string): string {
  return BASE + path.replace(/^\/+/, '');
}

export async function loadAllContent(): Promise<ContentBundle> {
  const loader = new THREE.FileLoader(loadingManager);
  loader.setResponseType('text');

  const names = Object.keys(CONTENT_FILES) as ContentName[];
  const problems: string[] = [];
  const assetPaths = new Map<string, string>(); // 路径 → 在哪个文件哪个字段里

  const results = await Promise.all(
    names.map(async (name) => {
      const file = `content/${name}.json`;
      const { label, rule } = CONTENT_FILES[name];

      let text: string;
      try {
        text = (await loader.loadAsync(BASE + file)) as string;
      } catch {
        problems.push(
          `❌ 读不到 public/${file}（文件不存在，或者文件名写错了）。「${label}」模块暂时会用不了。`,
        );
        return [name, null] as const;
      }

      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch (err) {
        const looksLikeHtml = text.trimStart().startsWith('<');
        problems.push(
          looksLikeHtml
            ? `❌ 读不到 public/${file}（文件不存在，或者文件名写错了）。「${label}」模块暂时会用不了。`
            : `❌ public/${file} 格式写坏了，不是合法的 JSON。\n` +
                `   常见原因：少了/多了逗号、用了中文引号 “ ”、最后一项后面多了逗号。\n` +
                `   浏览器给的原因：${(err as Error).message}`,
        );
        return [name, null] as const;
      }

      const issues: string[] = [];
      check(data, rule, '', issues, (path, where) => assetPaths.set(path, `${file} → ${where}`));
      for (const issue of issues) problems.push(`⚠️ public/${file}：${issue}`);
      return [name, data] as const;
    }),
  );

  bundle = Object.fromEntries(results) as ContentBundle;

  if (problems.length === 0) {
    console.info(`${TAG} ✅ ${names.length} 个内容文件全部读取成功，格式正确。`);
  } else {
    console.warn(
      `${TAG} 发现 ${problems.length} 个问题，网站会继续运行，但相关功能可能缺内容：\n\n` +
        problems.join('\n\n'),
    );
  }

  // 素材文件是否存在：后台慢慢查，不耽误进场
  void checkAssetsExist(assetPaths);

  return bundle;
}

// ---------------------------------------------------------------------------
// 字段检查
// ---------------------------------------------------------------------------

function describe(rule: Rule): string {
  if (typeof rule === 'string') {
    return {
      text: '文字（要带引号）',
      number: '数字（不带引号）',
      boolean: 'true 或 false（不带引号）',
      asset: '素材路径，比如 "assets/photos/01.jpg"',
      optionalAsset: '素材路径，比如 "assets/audio/bgm.mp3"，还没有就写 ""',
      color: '颜色，比如 "#ffcc00"',
      match: '"任意"（或 "any"）、一个选项名、["选项1", "选项2"]（其中任意一个），或 {"not": [...]}',
    }[rule];
  }
  if ('list' in rule) return '列表 [ ... ]';
  if ('fields' in rule) return '对象 { ... }';
  return rule.desc;
}

function typeName(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return '列表';
  return { string: '文字', number: '数字', boolean: 'true/false', object: '对象' }[
    typeof value as string
  ] ?? typeof value;
}

function check(
  value: unknown,
  rule: Rule,
  where: string,
  issues: string[],
  onAsset: (path: string, where: string) => void,
): void {
  const at = where || '最外层';
  const wrong = () =>
    issues.push(`字段「${at}」类型不对：应该是 ${describe(rule)}，现在是 ${typeName(value)}。`);

  if (typeof rule === 'string') {
    switch (rule) {
      case 'text':
        if (typeof value !== 'string') wrong();
        return;
      case 'number':
        if (typeof value !== 'number') wrong();
        return;
      case 'boolean':
        if (typeof value !== 'boolean') wrong();
        return;
      case 'color':
        if (typeof value !== 'string' || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)) wrong();
        return;
      case 'asset':
        if (typeof value !== 'string' || value.trim() === '') wrong();
        else onAsset(value, at);
        return;
      case 'optionalAsset':
        if (typeof value !== 'string') wrong();
        else if (value.trim() !== '') onAsset(value, at);
        return;
      case 'match': {
        const ok =
          typeof value === 'string' ||
          (Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === 'string')) ||
          (typeof value === 'object' &&
            value !== null &&
            Array.isArray((value as { not?: unknown }).not));
        if (!ok) wrong();
        return;
      }
    }
  }

  if ('pattern' in rule) {
    if (typeof value !== 'string' || !rule.pattern.test(value)) wrong();
    return;
  }

  if ('list' in rule) {
    if (!Array.isArray(value)) {
      wrong();
      return;
    }
    if (rule.min && value.length < rule.min) {
      issues.push(`字段「${at}」至少要有 ${rule.min} 项，现在是空的。`);
    }
    value.forEach((item, i) => check(item, rule.list, `${at}[${i + 1}]`, issues, onAsset));
    return;
  }

  // 对象
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    wrong();
    return;
  }
  const obj = value as Record<string, unknown>;
  for (const [rawKey, sub] of Object.entries(rule.fields)) {
    const optional = rawKey.endsWith('?');
    const key = optional ? rawKey.slice(0, -1) : rawKey;
    const childWhere = where ? `${where}.${key}` : key;
    if (!(key in obj)) {
      if (!optional) issues.push(`缺少字段「${childWhere}」（应该是 ${describe(sub)}）。`);
      continue;
    }
    check(obj[key], sub, childWhere, issues, onAsset);
  }
}

// ---------------------------------------------------------------------------
// 素材文件存在性检查
// ---------------------------------------------------------------------------

async function checkAssetsExist(paths: Map<string, string>): Promise<void> {
  const missing: string[] = [];
  await Promise.all(
    [...paths].map(async ([path, where]) => {
      try {
        const res = await fetch(assetUrl(path), { method: 'HEAD' });
        // 本地预览时，不存在的文件有时会返回网页本身（text/html），也算没找到
        const type = res.headers.get('content-type') ?? '';
        if (!res.ok || type.includes('text/html')) missing.push(`   · ${path}   （写在 ${where}）`);
      } catch {
        missing.push(`   · ${path}   （写在 ${where}）`);
      }
    }),
  );

  if (missing.length === 0) {
    console.info(`${TAG} ✅ JSON 里写到的 ${paths.size} 个素材文件都找到了。`);
    return;
  }
  console.groupCollapsed(
    `${TAG} 📁 有 ${missing.length} 个素材文件还没找到（点开看清单）。还没放正式素材时这是正常的。`,
  );
  console.warn(
    `下面这些路径在 public/ 里找不到。请检查：文件有没有放进去、文件名和后缀是否一字不差（大小写也算）。\n\n` +
      missing.sort().join('\n'),
  );
  console.groupEnd();
}
