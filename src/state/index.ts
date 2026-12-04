/**
 * 存档模块（localStorage，key 前缀 shuo.）
 *
 * 每次打开网站都从头开始：一打开就把上次留下的存档清掉，
 * 包括小游戏进度、保险柜开没开、台历涂鸦、照片墙亮灭。
 * 打开以后这一次里照常存（比如拿到的收藏、开过的保险柜），关掉或刷新页面后再进来就是全新的。
 *
 * 保留的：静音开关（是你的设置，不是“上次的画面”）、黑化剧情的进度、结局信里写的祝福、吧台酒单、
 * 保险柜开过没有、照片墙的点亮和顺序（?reset=1 才清）。
 * 想保留上次的进度来测试：网址加 ?keep=1。
 *
 * 这个文件要在 main.ts 里第一个 import：各模块一加载就会读存档，必须在那之前清掉。
 */
const PREFIX = 'shuo.';
// 黑化剧情（PRD 4.8：计数、红色等级、做没做完，刷新后延续，?reset=1 清掉）、结局信里玩家写的祝福、
// 吧台解锁过的酒（PRD 4.7 菜单）、保险柜开过没有、照片墙的点亮和顺序也留着
const KEEP = new Set([
  'shuo.sound.muted',
  'shuo.story',
  'shuo.letter.wish',
  'shuo.bar.unlocked',
  'shuo.safe.opened',
  'shuo.photowall.state',
]);

if (new URLSearchParams(location.search).get('keep') !== '1') {
  try {
    const old = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX) && !KEEP.has(k));
    for (const k of old) localStorage.removeItem(k);
    if (old.length) console.info(`[存档] 新的一次：清掉了上次留下的 ${old.length} 项存档（网址加 ?keep=1 可以保留）`);
  } catch {
    // 浏览器不让用存储（无痕模式等），本来就不会留下存档
  }
}

export {};
