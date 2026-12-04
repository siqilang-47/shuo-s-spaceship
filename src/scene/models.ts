import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assetUrl } from '../content/loadContent';
import { loadingManager } from './loading';
import { OBJECTS, ROOM_SHELL, type SceneObject } from './objects';

/**
 * 物件的正式 3D 模型（objects.ts 里每个物件的 model 字段，统一是 assets/models/<id>.glb）。
 *
 * 启动时先问一下服务器“这个文件在不在”：在就下载（算进加载进度条），不在就什么都不做，
 * 飞船里继续用占位几何体，控制台也不报错。文件在但坏了，只在控制台用中文提示一句。
 * 模型是 npm run inbox 压缩过的（meshopt），这里用 three.js 自带的解压器读。
 */
const TAG = '[模型]';
const models = new Map<string, THREE.Object3D>();

export function loadObjectModels(): Promise<void> {
  const placeholder = 'object-models';
  loadingManager.itemStart(placeholder);
  const loader = new GLTFLoader(loadingManager).setMeshoptDecoder(MeshoptDecoder);

  return Promise.all(
    [...OBJECTS, ROOM_SHELL].map(async (o) => {
      const path = typeof o.model === 'string' ? o.model.trim() : '';
      if (!path || !(await exists(assetUrl(path)))) return;
      try {
        const gltf = await loader.loadAsync(assetUrl(path));
        models.set(o.id, gltf.scene);
      } catch (err) {
        console.warn(`${TAG} 「${o.name}」的模型 public/${path} 读不出来（文件坏了或不是 glb），先用占位几何体：`, err);
      }
    }),
  )
    .then(() => {
      if (models.size) console.info(`${TAG} ✅ 用上了 ${models.size} 个正式模型：${[...models.keys()].join('、')}`);
    })
    .finally(() => loadingManager.itemEnd(placeholder));
}

/** 这个物件有没有加载好的模型（没有就是 null） */
export function objectModel(id: string): THREE.Object3D | null {
  return models.get(id) ?? null;
}

/** 房间壳模型（public/assets/models/room.glb；没有就是 null，飞船照旧用代码画的房间） */
export function roomModel(): THREE.Object3D | null {
  return models.get(ROOM_SHELL.id) ?? null;
}

/**
 * 在模型里按名字找部件（名字约定见 docs/SCENE_SPEC.md 第 5 节，比如 screen、door、tonearm）。
 * 不分大小写。Blender 里重名时自动加的后缀也认：door.001（读进来变成 door001）、door_1。
 */
export function findPart(root: THREE.Object3D, name: string): THREE.Object3D | null {
  return findParts(root, name)[0] ?? null;
}

/** 同上，但把所有叫这个名字的部件都找出来（比如好几块 window_glass） */
export function findParts(root: THREE.Object3D, name: string): THREE.Object3D[] {
  const want = new RegExp(`^${name.toLowerCase().replace(/[^a-z0-9_]/g, '')}(\\d{3})?(_\\d+)?$`);
  const found: THREE.Object3D[] = [];
  root.traverse((o) => {
    // 已经找到的部件里面的子物体不再重复算
    if (found.some((f) => isInside(o, f))) return;
    if (want.test(o.name.toLowerCase())) found.push(o);
  });
  return found;
}

function isInside(o: THREE.Object3D, parent: THREE.Object3D): boolean {
  for (let p = o.parent; p; p = p.parent) if (p === parent) return true;
  return false;
}

/** 一个部件在某个坐标系（frame）里占的范围（按真实顶点量，比 Box3.setFromObject 准） */
export function boxIn(obj: THREE.Object3D, frame: THREE.Object3D): THREE.Box3 {
  frame.updateMatrixWorld(true);
  obj.updateMatrixWorld(true);
  const toFrame = new THREE.Matrix4().copy(frame.matrixWorld).invert();
  const box = new THREE.Box3();
  const m = new THREE.Matrix4();
  obj.traverse((c) => {
    if (!(c instanceof THREE.Mesh)) return;
    c.geometry.computeBoundingBox();
    box.union(c.geometry.boundingBox!.clone().applyMatrix4(m.multiplyMatrices(toFrame, c.matrixWorld)));
  });
  return box;
}

/** 一个部件所有顶点在某个坐标系（frame）里的位置（找唱针尖这种“最远的点”用） */
export function pointsIn(obj: THREE.Object3D, frame: THREE.Object3D): THREE.Vector3[] {
  frame.updateMatrixWorld(true);
  obj.updateMatrixWorld(true);
  const toFrame = new THREE.Matrix4().copy(frame.matrixWorld).invert();
  const pts: THREE.Vector3[] = [];
  const m = new THREE.Matrix4();
  obj.traverse((c) => {
    if (!(c instanceof THREE.Mesh)) return;
    const pos = c.geometry.attributes.position;
    m.multiplyMatrices(toFrame, c.matrixWorld);
    for (let i = 0; i < pos.count; i++) pts.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m));
  });
  return pts;
}

/** 文件在不在（本地预览时不存在的文件会返回网页本身，也算不在） */
async function exists(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    return res.ok && !(res.headers.get('content-type') ?? '').includes('text/html');
  } catch {
    return false;
  }
}

// ------------------------------------------------------------ 把模型摆到占位几何体的位置

/** 复制一份模型给这个物件：每个物件一份材质（悬停发光互不影响），按 tint 压暗木纹，标上物件 id */
function cloneFor(def: SceneObject, source: THREE.Object3D): THREE.Object3D {
  const model = source.clone(true);
  const tint = def.tint ? new THREE.Color(def.tint) : null;
  model.traverse((c) => {
    if (c instanceof THREE.Mesh) {
      c.material = Array.isArray(c.material) ? c.material.map((m) => m.clone()) : c.material.clone();
      // tint：只压暗带颜色贴图的材质（木纹），银色、纯色的不动
      if (tint) {
        for (const m of [c.material].flat() as THREE.MeshStandardMaterial[]) if (m.map) m.color.multiply(tint);
      }
    }
    c.userData.objectId = def.id;
  });
  // hitParts：只有这几个部件算这个物件（能点、发光），其余只陈列：挡住后面，但点了没反应、不发光
  if (def.hitParts?.length) {
    const hits = def.hitParts.flatMap((n) => findParts(model, n));
    if (!hits.length) console.warn(`[模型] ${def.id} 的模型里找不到 hitParts（${def.hitParts.join('、')}），整个模型都能点`);
    else {
      model.traverse((c) => {
        c.userData.objectId = `${def.id}:decor`;
        c.userData.noGlow = true;
      });
      for (const h of hits)
        h.traverse((c) => {
          c.userData.objectId = def.id;
          c.userData.noGlow = false;
        });
    }
  }
  return model;
}

/**
 * 写了 blender 字段的物件（左墙按概念图重建的那批）：模型不缩放、不对齐，原样放在 frame 里
 * （frame 已经放到了 Blender 里那个位置和朝向）。scale / offset / rotation 照样能微调。
 * 返回摆好的模型；null = 没有模型。
 */
export function placeModelAt(def: SceneObject, frame: THREE.Object3D): THREE.Object3D | null {
  const source = objectModel(def.id);
  if (!source) return null;
  const model = cloneFor(def, source);
  const [rx, ry, rz] = def.rotation ?? [0, 0, 0];
  model.rotation.set(THREE.MathUtils.degToRad(rx), THREE.MathUtils.degToRad(ry), THREE.MathUtils.degToRad(rz));
  model.scale.setScalar(def.scale > 0 ? def.scale : 1);
  const [ox, oy, oz] = def.offset ?? [0, 0, 0];
  model.position.set(ox, oy, oz);
  const wrapper = new THREE.Group();
  wrapper.name = `${def.id}-model`;
  wrapper.userData.objectId = def.id;
  wrapper.add(model);
  frame.add(wrapper);
  return wrapper;
}

/**
 * 用模型替换占位几何体：
 *   frame    模型放进哪个“墙坐标系”（x 沿墙、y 向上、z 朝房间里）
 *   sources  要被替换掉的占位几何体（量完大小就从场景里拿掉）；空的话按 def.size 量
 * 模型先按 rotation 转好，再等比缩放到刚好装进占位几何体的范围（再乘 scale），
 * 左右、前后居中，底部贴着占位几何体的底（地面或桌面），最后加上 offset。
 * 返回摆好的模型（按名字找部件用）；null 表示这个物件没有模型，什么都没动。
 */
export function placeModel(def: SceneObject, frame: THREE.Object3D, sources: THREE.Object3D[]): THREE.Object3D | null {
  const source = objectModel(def.id);
  if (!source) return null;

  // 1. 量占位几何体在 frame 里占多大
  frame.updateMatrixWorld(true);
  const target = new THREE.Box3();
  const toFrame = new THREE.Matrix4().copy(frame.matrixWorld).invert();
  const lights: THREE.Vector3[] = [];
  for (const s of sources) {
    s.traverse((c) => {
      if (!(c instanceof THREE.Mesh)) return;
      c.geometry.computeBoundingBox();
      const m = new THREE.Matrix4().multiplyMatrices(toFrame, c.matrixWorld);
      target.union(c.geometry.boundingBox!.clone().applyMatrix4(m));
      // 占位里发光的灯泡：记下位置，灯光还要从这里照出来
      const mat = c.material as THREE.MeshStandardMaterial;
      if (mat?.emissiveIntensity > 1) lights.push(new THREE.Vector3().setFromMatrixPosition(m));
    });
  }
  if (target.isEmpty()) {
    target.set(
      new THREE.Vector3(-def.size.w / 2, def.y, def.out),
      new THREE.Vector3(def.size.w / 2, def.y + def.size.h, def.out + Math.max(def.size.d, 0.01)),
    );
  }

  // 2. 拿掉占位几何体，灯泡位置留一个看不见的记号（addLights 用）
  for (const s of sources) s.removeFromParent();
  for (const p of lights) {
    const mark = new THREE.Object3D();
    mark.position.copy(p);
    mark.userData.lightSpot = true;
    frame.add(mark);
  }

  // 3. 模型：先转、量大小、缩放、对齐
  const model = cloneFor(def, source);
  const [rx, ry, rz] = def.rotation ?? [0, 0, 0];
  model.rotation.set(THREE.MathUtils.degToRad(rx), THREE.MathUtils.degToRad(ry), THREE.MathUtils.degToRad(rz));
  const turned = new THREE.Group();
  turned.add(model);
  turned.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(turned);
  const have = box.getSize(new THREE.Vector3());
  const want = target.getSize(new THREE.Vector3());
  // 等比缩放，三个方向都装得下（太薄的方向不算，比如平放的纸）
  const ratios = (['x', 'y', 'z'] as const).filter((k) => want[k] > 0.01 && have[k] > 1e-6).map((k) => want[k] / have[k]);
  const fit = ratios.length ? Math.min(...ratios) : 1;
  const k = fit * (def.scale > 0 ? def.scale : 1);

  const wrapper = new THREE.Group();
  wrapper.name = `${def.id}-model`;
  wrapper.userData.objectId = def.id;
  wrapper.add(turned);
  turned.scale.setScalar(k);
  const mc = box.getCenter(new THREE.Vector3());
  const tc = target.getCenter(new THREE.Vector3());
  const [ox, oy, oz] = def.offset ?? [0, 0, 0];
  turned.position.set(tc.x - mc.x * k + ox, target.min.y - box.min.y * k + oy, tc.z - mc.z * k + oz);
  frame.add(wrapper);
  return wrapper;
}
