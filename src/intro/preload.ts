/**
 * 预加载图片：下载并解码完成后再显示，避免出现时闪白或一块块地出现。
 * 失败也不会报错卡住，只在控制台提示。
 */
const cache = new Map<string, Promise<void>>();

export function artUrl(path: string): string {
  return import.meta.env.BASE_URL + path;
}

export function preloadImage(path: string): Promise<void> {
  const url = artUrl(path);
  let p = cache.get(url);
  if (!p) {
    p = new Promise<void>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        img.decode().catch(() => undefined).then(() => resolve());
      };
      img.onerror = () => {
        console.warn(`[开场素材] 图片加载失败：${url}，页面会继续，只是缺这张图。`);
        resolve();
      };
      img.src = url;
    });
    cache.set(url, p);
  }
  return p;
}
