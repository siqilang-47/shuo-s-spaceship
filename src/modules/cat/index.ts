import { createPlaceholderModule } from '../placeholder';
import type { FocusModule } from '../types';

/**
 * cat 模块：黑猫和猫粮盆、保险柜。
 * 现在是占位实现；做真模块时只需要换掉这个文件夹里的内容，
 * 保证默认导出一个有 open() / close() 的对象就行（接口见 ../types.ts）。
 */
const module: FocusModule = createPlaceholderModule();

export default module;
