/**
 * 在 node 脚本里读取 src/ 下的 TypeScript 文件（借用 Vite 把它转成能运行的代码）。
 * 用法：const { OBJECTS } = await loadTs('/src/scene/objects.ts');
 */
import { createServer } from 'vite';

let server = null;

export async function loadTs(path) {
  server ??= await createServer({
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  return server.ssrLoadModule(path);
}

export async function closeTs() {
  await server?.close();
  server = null;
}
