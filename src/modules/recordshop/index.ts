import { createPlaceholderModule } from '../placeholder';
import type { FocusModule } from '../types';

/**
 * recordshop 模块：专辑架、黑胶唱片机、小蛙店长。
 * 现在是占位实现；做真模块时只需要换掉这个文件夹里的内容，
 * 保证默认导出一个有 open() / close() 的对象就行（接口见 ../types.ts）。
 */
const module: FocusModule = createPlaceholderModule();

export default module;
