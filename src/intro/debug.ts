import { loadingManager } from '../scene/loading';

/**
 * 仅用于测试「加载很慢」的情况：网址后面加 ?slowload 时，
 * 假装有 5 个文件在慢慢加载，中间还会卡住几秒，看猫会不会停下等待。
 * 正常访问不会触发。
 */
export function maybeSimulateSlowLoad(): void {
  if (!new URLSearchParams(location.search).has('slowload')) return;
  console.info('[测试] ?slowload：模拟慢速加载（约 9 秒，中间卡住 3.5 秒）');
  const items = ['slow-1', 'slow-2', 'slow-3', 'slow-4', 'slow-5'];
  items.forEach((id) => loadingManager.itemStart(id));
  const endAt = [1.5, 3, 6.5, 8, 9]; // 第 3 到第 6.5 秒之间没有任何进展
  items.forEach((id, i) => setTimeout(() => loadingManager.itemEnd(id), endAt[i] * 1000));
}
