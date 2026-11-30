import type { FocusModule } from './types';

/**
 * 还没做好的模块先用这个：显示一张「〇〇 · 模块开发中」的小卡片。
 * position：'center' 卡片在屏幕中间；'bottom' 卡片放在下面，不挡住画面（驾驶舱窗用）。
 */
export function createPlaceholderModule(position: 'center' | 'bottom' = 'center'): FocusModule {
  return {
    open(ctx) {
      const card = document.createElement('div');
      card.className = `placeholder-card placeholder-${position}`;
      card.textContent = `${ctx.objectName} · 模块开发中`;
      ctx.container.appendChild(card);
    },
    close() {
      // 占位卡片没有声音、计时器要停；DOM 由框架清掉
    },
  };
}
