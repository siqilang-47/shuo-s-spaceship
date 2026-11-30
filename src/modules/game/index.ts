import { createPlaceholderModule } from '../placeholder';
import type { FocusModule } from '../types';

/**
 * game 模块：Shuo's adventure 像素小游戏（从电脑里打开）。
 * 现在是占位实现；做真模块时只需要换掉这个文件夹里的内容，
 * 保证默认导出一个有 open() / close() 的对象就行（接口见 ../types.ts）。
 */
const module: FocusModule = createPlaceholderModule();

export default module;
