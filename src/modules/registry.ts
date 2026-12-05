import { OBJECTS, type ModuleId } from '../scene/objects';
import bar from './bar';
import cat from './cat';
import computer from './computer';
import decor from './decor';
import desk from './desk';
import easter from './easter';
import fireworks from './fireworks';
import frog from './frog';
import game from './game';
import mailbox from './mailbox';
import photowall from './photowall';
import recordshop from './recordshop';
import story from './story';
import type { FocusModule } from './types';

/**
 * 模块总表：模块文件夹名 → 这个文件夹导出的模块。
 * 换掉某个文件夹里的 index.ts，这里不用动。
 */
export const MODULES: Record<ModuleId, FocusModule> = {
  desk,
  computer,
  game,
  fireworks,
  recordshop,
  frog,
  cat,
  photowall,
  bar,
  story,
  easter,
  mailbox,
  decor,
};

/**
 * 物件 id → 模块。
 * 对应关系写在 src/scene/objects.ts 每个物件的 module 字段里（和位置、尺寸放在一起），
 * 这里根据它自动生成，所以只需要在 objects.ts 改一处。
 */
export const OBJECT_MODULES: Record<string, FocusModule> = {};
for (const obj of OBJECTS) {
  if (!obj.clickable) continue;
  const mod = obj.module && MODULES[obj.module];
  if (mod) OBJECT_MODULES[obj.id] = mod;
  else console.warn(`[模块] 「${obj.name}」能点，但没有对应的模块（objects.ts 里的 module 字段），点了不会有反应`);
}
