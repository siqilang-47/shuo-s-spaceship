import { createPlaceholderModule } from '../placeholder';
import type { FocusModule } from '../types';

/**
 * fireworks 模块：驾驶舱窗（手势烟花）。
 * 现在是占位实现；做真模块时只需要换掉这个文件夹里的内容，
 * 保证默认导出一个有 open() / close() 的对象就行（接口见 ../types.ts）。
 * 占位卡片放在屏幕下方，不挡住窗外星空。
 */
const module: FocusModule = createPlaceholderModule('bottom');

export default module;
