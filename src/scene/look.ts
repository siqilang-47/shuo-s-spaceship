import * as THREE from 'three';
import { getContent } from '../content/loadContent';
import { LIGHTS } from './views';

/**
 * 网页里的灯光、色彩微调（public/content/look.json）。
 * 不改模型文件，只在网页里调：
 *   lights      各盏灯的亮度，覆盖 views.ts 里 LIGHTS 的默认值（没写的项用默认）
 *   materials   按材质名（包含这几个字就算）调整模型材质：
 *                 sheen       绒毛光泽的强度倍数（0 = 关掉；黑猫的毛在网页里会泛白，调小它）
 *                 brightness  颜色深浅倍数（<1 变暗，>1 变亮）
 *                 roughness   直接改粗糙度（0 光滑反光 ~ 1 完全哑光）
 *                 color       直接换颜色（"#774D2F"）。给 Blender 里用程序化节点（噪声 → 颜色渐变）上色、
 *                             导出后变成纯白的材质临时补颜色；模型修好后删掉这一条
 */
interface LookFile {
  lights?: Partial<Record<'ambient' | 'environment' | 'ceilingLamp' | 'barPendant' | 'barSpot' | 'photoSpot' | 'deskLamp' | 'stringLights', number>>;
  materials?: { name: string; sheen?: number; brightness?: number; roughness?: number; color?: string }[];
}

function readLook(): LookFile {
  try {
    return (getContent().look as LookFile | null) ?? {};
  } catch {
    return {};
  }
}

/** 搭场景之前调用：把 look.json 里的灯光亮度写进 LIGHTS */
export function applyLookLights(): void {
  const l = readLook().lights;
  if (!l) return;
  if (l.ambient !== undefined) LIGHTS.ambient = l.ambient;
  if (l.environment !== undefined) LIGHTS.environment = l.environment;
  if (l.ceilingLamp !== undefined) LIGHTS.ceilingLamp.intensity = l.ceilingLamp;
  if (l.barPendant !== undefined) LIGHTS.barPendant.intensity = l.barPendant;
  if (l.barSpot !== undefined) LIGHTS.barSpot.intensity = l.barSpot;
  if (l.photoSpot !== undefined) LIGHTS.photoSpot.intensity = l.photoSpot;
  if (l.deskLamp !== undefined) LIGHTS.deskLamp.intensity = l.deskLamp;
  if (l.stringLights !== undefined) LIGHTS.stringLights = l.stringLights;
}

/** 场景搭好以后调用：按材质名微调模型材质 */
export function applyLookMaterials(root: THREE.Object3D): void {
  const rules = readLook().materials ?? [];
  if (!rules.length) return;
  const done = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (done.has(m)) continue;
      const rule = rules.find((r) => r.name && m.name.includes(r.name));
      if (!rule) continue;
      done.add(m);
      const std = m as THREE.MeshPhysicalMaterial;
      if (rule.color && std.color) std.color.set(rule.color);
      if (rule.sheen !== undefined && 'sheen' in std) std.sheen *= rule.sheen;
      if (rule.brightness !== undefined && std.color) std.color.multiplyScalar(rule.brightness);
      if (rule.roughness !== undefined && 'roughness' in std) std.roughness = rule.roughness;
      std.needsUpdate = true;
    }
  });
}
