import { createPlaceholderModule } from '../placeholder';
import type { FocusModule } from '../types';

/**
 * desk 模块：台历、双城之战手稿、少年新知杂志。
 * 现在是占位实现；做真模块时只需要换掉这个文件夹里的内容，
 * 保证默认导出一个有 open() / close() 的对象就行（接口见 ../types.ts）。
 */
const module: FocusModule = createPlaceholderModule();

export default module;
