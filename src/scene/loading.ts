import * as THREE from 'three';

/**
 * 全站共用的加载管理器。以后加载模型、贴图时都传入它，
 * 进度条就会自动把它们算进去。
 * （按 PRD：视频、音频、小游戏素材是懒加载，不走这里。）
 */
export const loadingManager = new THREE.LoadingManager();

const progress = { loaded: 0, total: 0 };
let waiters: Array<() => void> = [];

loadingManager.onStart = (_url, loaded, total) => {
  progress.loaded = loaded;
  progress.total = total;
};
loadingManager.onProgress = (_url, loaded, total) => {
  progress.loaded = loaded;
  progress.total = total;
};
loadingManager.onLoad = () => {
  progress.loaded = progress.total;
  waiters.forEach((resolve) => resolve());
  waiters = [];
};

/** 当前真实进度，0 ~ 1。没有任何要加载的东西时算 1。 */
export function getLoadProgress(): number {
  return progress.total === 0 ? 1 : progress.loaded / progress.total;
}

/** 等到所有已经开始的加载都结束（成功或失败都算结束） */
export function waitForLoads(): Promise<void> {
  if (getLoadProgress() >= 1) return Promise.resolve();
  return new Promise((resolve) => waiters.push(resolve));
}
