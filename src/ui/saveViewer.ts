import { getContent } from '../content/loadContent';
import { canSave, getSave, SAVE_KEY } from '../state/save';
import { addDebugButton, DEBUG } from './debugPanel';

/**
 * ?debug=1 调试面板里的「查看存档」：把全站存档（src/state/save.ts）用人能看懂的中文列出来。
 * 以后存档里加了新东西，在 lines() 里加一行就能在这里看到。
 */
type Row = [label: string, value: string];

function content(name: string): Record<string, unknown> {
  try {
    return ((getContent() as Record<string, unknown>)[name] as Record<string, unknown> | null) ?? {};
  } catch {
    return {};
  }
}

const yes = (b: boolean) => (b ? '是' : '否');
const join = (list: string[]) => (list.length ? list.join('、') : '（没有）');

function lines(): Array<[group: string, rows: Row[]]> {
  const s = getSave();

  // 关卡 id / 收藏英文名 → 中文（game.json 里有就用）
  const levels = (content('game').levels as Array<{ id?: string; reward?: { item?: string; name?: string } }>) ?? [];
  const levelName = (id: string) => {
    const l = levels.find((x) => x.id === id);
    return l?.reward?.name ? `${id}（${l.reward.name}）` : id;
  };
  const itemName = (item: string) => levels.find((x) => x.reward?.item === item)?.reward?.name ?? item;

  // 红色等级：和剧情模块 redFor() 同样的算法（第 warm 首起一级一级红，到 warn 满）
  const th = (content('story').thresholds as { warm?: number; warn?: number }) ?? {};
  const warm = th.warm ?? 5;
  const warn = th.warn ?? 12;
  const steps = warn - warm + 1;
  const level = s.story.count < warm ? 0 : Math.min(steps, s.story.count - warm + 1);
  const phase = { normal: '平时', warning: '警报已触发，正在走解法', done: '已完成' }[s.story.phase];

  const recipes = (content('drinks').recipes as Array<{ id?: string; name?: string }>) ?? [];
  const drinkName = (id: string) => recipes.find((r) => r.id === id)?.name ?? id;

  const photos = (content('photos').photos as Array<{ image?: string; show?: string; date?: string }>) ?? [];
  const photoName = (key: string) => {
    const p = photos.find((x) => x.image === key);
    return p ? `${p.show || '照片'} ${p.date ?? ''}`.trim() : key;
  };
  const litList = Object.keys(s.photowall.lit);

  const achList = (content('achievements').list as Array<{ id?: string; name?: string }>) ?? [];
  const gestureName: Record<string, string> = { fire: '握拳放烟花', sparkler: '仙女棒', tree: '比耶圣诞树', meteor: '滑动流星', tilt: '双手倾斜' };

  const doodle = s.desk.doodle as { strokes?: unknown[]; stickers?: unknown[] } | null;

  return [
    [
      '存档本身',
      [
        ['能不能存', canSave() ? `能（浏览器 localStorage 的 ${SAVE_KEY}）` : '不能（无痕模式等），这次打开有效，关掉就没了'],
        ['版本号', String(s.version)],
        ['最后保存', s.savedAt ? new Date(s.savedAt).toLocaleString('zh-CN') : '还没存过'],
        ['来过飞船（开场显示「继续旅程」）', yes(s.visited)],
      ],
    ],
    [
      '像素小游戏',
      [
        ['通关的关卡', join(s.game.cleared.map(levelName))],
        ['拿到的收藏', `${s.game.items.length} / ${levels.length || 5}：${join(s.game.items.map(itemName))}`],
        ['靠「放弃」过的关', join(s.game.gaveUp.map(levelName))],
        ['一共放弃过几次', String(s.game.giveUps)],
      ],
    ],
    [
      '结局信',
      [
        ['看过没有', yes(s.letter.seen)],
        ['玩家写的祝福', s.letter.wish ? `「${s.letter.wish.length > 40 ? `${s.letter.wish.slice(0, 40)}…` : s.letter.wish}」` : '（没写）'],
      ],
    ],
    [
      '黑化剧情',
      [
        ['唱片开始播放了几首', `${s.story.count} 首（第 ${warn} 首触发警报）`],
        ['红色等级（由首数算出，不单独存）', `${level} / ${steps}`],
        ['阶段', phase],
        ['解法', s.story.solution ? `解法 ${s.story.solution}` : '（还没触发）'],
      ],
    ],
    ['保险柜', [['打开过', yes(s.safe.opened)]]],
    ['一次性小提示', [['手机竖屏「横屏体验更好」出现过', yes(s.hints.landscape)]]],
    [
      '照片墙',
      [
        ['点亮的照片', `${litList.length} 张：${join(litList.map(photoName))}`],
        ['顺序', s.photowall.order.length ? '调换过（按存档的顺序挂）' : '默认顺序'],
        ['相框版本', s.photowall.layout || '（还没进过飞船）'],
      ],
    ],
    [
      '信箱来信',
      [
        ['已经抽了', `${Math.min(s.mailbox.drawn, s.mailbox.order.length)} / ${s.mailbox.order.length || '（还没抽过）'} 封`],
        ['抽过的信', join(s.mailbox.order.slice(0, s.mailbox.drawn))],
      ],
    ],
    ['吧台', [['解锁的酒', `${s.bar.unlocked.length} / ${recipes.length}：${join(s.bar.unlocked.map(drinkName))}`]]],
    [
      '书桌台历涂鸦',
      [['涂鸦', doodle ? `${doodle.strokes?.length ?? 0} 笔、${doodle.stickers?.length ?? 0} 个贴纸` : '（没画）']],
    ],
    ['声音', [['静音', yes(s.sound.muted)]]],
    [
      '成就（「重新开始」不清）',
      [
        [
          '已解锁',
          `${Object.keys(s.achievements.unlocked).length} / ${achList.length || 10}：${join(
            Object.keys(s.achievements.unlocked).map((id) => achList.find((a) => a.id === id)?.name ?? id),
          )}`,
        ],
        ['烟花里试过的手势', join(s.achievements.gestures.map((g) => gestureName[g] ?? g))],
        ['结尾的信自动弹过', yes(s.achievements.finaleSeen)],
      ],
    ],
  ];
}

let box: HTMLElement | null = null;

function show(): void {
  box?.remove();
  const el = document.createElement('div');
  el.className = 'save-viewer';
  Object.assign(el.style, {
    position: 'fixed',
    left: '50%',
    top: '50%',
    transform: 'translate(-50%, -50%)',
    zIndex: '250',
    width: 'min(520px, calc(100vw - 24px))',
    maxHeight: 'calc(100vh - 40px)',
    overflow: 'auto',
    padding: '16px 18px',
    borderRadius: '14px',
    background: 'rgba(10, 12, 32, 0.96)',
    border: '1px solid rgba(236, 232, 255, 0.25)',
    color: '#ece8ff',
    font: '13px/1.6 -apple-system, "PingFang SC", sans-serif',
    userSelect: 'text',
    boxShadow: '0 20px 50px rgba(0,0,0,0.5)',
  } satisfies Partial<CSSStyleDeclaration>);
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  el.innerHTML =
    `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">` +
    `<b style="font-size:15px">当前存档</b><button type="button" class="sv-close" style="min-width:44px;min-height:32px;cursor:pointer">关闭</button></div>` +
    lines()
      .map(
        ([g, rows]) =>
          `<div style="margin-top:10px;color:#b9a4ff;font-weight:600">${esc(g)}</div>` +
          rows.map(([k, v]) => `<div style="padding-left:10px"><span style="opacity:.65">${esc(k)}：</span>${esc(v)}</div>`).join(''),
      )
      .join('');
  for (const type of ['click', 'pointerdown', 'wheel'] as const) el.addEventListener(type, (e) => e.stopPropagation());
  el.querySelector('.sv-close')!.addEventListener('click', () => {
    el.remove();
    box = null;
  });
  document.body.appendChild(el);
  box = el;
}

/** main.ts 里调一次：网址带 ?debug=1 时，调试面板多一组「存档」 */
export function mountSaveViewer(): void {
  if (!DEBUG) return;
  addDebugButton('存档', '查看存档', show);
}
