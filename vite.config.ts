import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    // three.js 本身就有 600 KB 左右，这是正常的，不需要每次都提醒
    chunkSizeWarningLimit: 1000,
  },
});
