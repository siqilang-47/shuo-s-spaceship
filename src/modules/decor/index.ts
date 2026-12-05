import * as THREE from 'three';
import { inwardNormal, thetaAt, wallPoint, WALL_CENTER_S } from '../../scene/cabin';
import type { SceneObject } from '../../scene/objects';
import type { PlacedObject } from '../../scene/shipRoom';
import { FOCUS } from '../../scene/views';
import { OBJECT_MODULES } from '../registry';
import type { FocusModule, ModuleContext, ShipContext } from '../types';
import { decorModel, decorTexture, imageAspect, readConfig, TAG, type DecorConfig, type DecorItem } from './config';
import { buildEasel, buildEaselModel } from './easel';
import { buildFrameModel, buildFrameSimple, hangOnWall } from './frame';
import { pictureMaterial } from './materials';

/**
 * 飞船里的装饰（public/content/decor.json）：画架、相框、海报、毛毡板。全部代码生成，
 * 图片比例自动算（不拉伸、不裁切），材质是场景里同样的胡桃木 / 拉丝银 / 冷白，受灯光影响。
 *
 * 和别的物件的关系：每个装饰在 ship.objects 里也算一个物件（id 就是 decor.json 的 id），
 * 但标了 secret —— 悬停不发光、不显示名字，只变小手；点了走和别的物件同一套推近流程，
 * 镜头推近到正对着它（12/5 用户定：不弹全屏大图），「返回飞船」/ Esc 退回。
 * decor.json 的 zoom（总开关）或每项的 zoom 写 false = 不能点，只陈列。
 * 黑化剧情只开放某几个物件时，装饰自然也点不了（interaction.ts 的 onlyAllow）。
 */
/** 毛毡板上单独能晃的纸片（拍立得、车票、小票）：物件 id（「毛毡板 id#第几张」）→ 那个部件（原点在图钉上） */
const pieces = new Map<string, THREE.Object3D>();
let camera: THREE.Camera | null = null;
let config: DecorConfig = { enabled: false, brightness: 0, zoomDistance: 1.6, items: [] };
const byId = new Map<string, DecorItem>();

function attach(ship: ShipContext): void {
  config = readConfig();
  camera = ship.camera;
  if (!config.enabled) return;
  // 物件的 group 外面还套着「墙边坐标」的组，一直往上找到场景本身
  let scene: THREE.Object3D | null = ship.objects[0]?.group ?? null;
  while (scene?.parent) scene = scene.parent;
  if (!scene) {
    console.warn(`${TAG} 找不到场景，装饰先不摆。`);
    return;
  }
  for (const item of config.items) {
    try {
      const placed = build(item);
      if (!placed) continue;
      scene.add(placed.group);
      ship.objects.push(placed);
      for (const p of placed.extra ?? []) {
        ship.objects.push(p);
        OBJECT_MODULES[p.def.id] = module;
      }
      byId.set(item.id, item);
      if (placed.def.clickable) OBJECT_MODULES[item.id] = module;
    } catch (err) {
      console.error(`${TAG} 摆「${item.name}」时出错了，先跳过它：`, err);
    }
  }
  exposeDebug(ship.objects);
}

function build(item: DecorItem): (PlacedObject & { extra?: PlacedObject[] }) | null {
  const map = decorTexture(item.image);
  const aspect = imageAspect(map);
  const s = WALL_CENTER_S[item.wall] + item.x;
  const normal = inwardNormal(thetaAt(s));

  let group: THREE.Group;
  let picture: THREE.Object3D;
  if (item.type === 'easel') {
    const model = decorModel(item.model);
    const built = (model && buildEaselModel(model, aspect, map, config.brightness)) || buildEasel(item.width, item.height, aspect, map, config.brightness);
    ({ group, picture } = built);
    group.position.copy(wallPoint(s, 0, item.out));
    group.rotation.y = Math.atan2(normal.x, normal.z) + THREE.MathUtils.degToRad(item.turn);
  } else if (item.type === 'board') {
    // 毛毡板：浅色木框 + 软木（底图把纸片的位置补成了软木），纸片单独一块、贴原图，点了绕图钉晃
    const model = decorModel(item.model);
    const base = item.base ? decorTexture(item.base) : null;
    const built =
      (model && buildFrameModel(model, aspect, base ?? map, config.brightness, item.name)) ||
      buildFrameSimple(item.width, aspect, 'wood', 0, map, config.brightness);
    ({ group, picture } = built);
    if (model && map) {
      const tex = map.clone();
      tex.flipY = false;
      tex.needsUpdate = true;
      const mat = pictureMaterial(tex, config.brightness);
      model.traverse((o) => {
        if (!/^piece_\d+/.test(o.name)) return;
        o.traverse((m) => {
          // 纸面（模型里材质叫 piece）换成贴原图的；白纸边不动
          if (m instanceof THREE.Mesh && !Array.isArray(m.material) && m.material.name.startsWith('piece')) m.material = mat;
        });
        if (o.parent && !/^piece_\d+/.test(o.parent.name)) pieces.set(`${item.id}#${o.name.match(/\d+/)![0]}`, o);
      });
    }
    hangOnWall(group, wallPoint(s, item.y, item.out), normal, item.y, item.tilt);
  } else if (item.type === 'frame' || item.type === 'poster') {
    // 海报和相框一样挂墙：模型都由 tools/build_frames.py 生成（海报是起伏的纸 + 夹子 / 细银框）
    const model = decorModel(item.model);
    const built =
      (model && buildFrameModel(model, aspect, map, config.brightness, item.name, item.type === 'poster')) ||
      buildFrameSimple(item.width, aspect, item.style, item.mat, map, config.brightness);
    ({ group, picture } = built);
    hangOnWall(group, wallPoint(s, item.y, item.out), normal, item.y, item.tilt);
  } else {
    console.warn(`${TAG} 「${item.name}」的种类 ${item.type} 还没做，先不摆。`);
    return null;
  }

  group.name = `decor:${item.id}`;
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    o.userData.objectId = item.id;
    o.userData.noGlow = true;
  });
  // 毛毡板的纸片：各自算一个能点的小物件（镜头不动，点了原地晃）
  const extra: PlacedObject[] = [];
  for (const [pid, node] of pieces) {
    if (!pid.startsWith(`${item.id}#`)) continue;
    node.traverse((o) => (o.userData.objectId = pid));
    const pb = new THREE.Box3().setFromObject(node);
    const pc = pb.getCenter(new THREE.Vector3());
    const ps = pb.getSize(new THREE.Vector3());
    extra.push({
      def: {
        id: pid,
        name: `${item.name} · ${item.pieces[Number(pid.split('#')[1]) - 1]?.name ?? '纸片'}`,
        model: '',
        scale: 1,
        offset: [0, 0, 0],
        rotation: [0, 0, 0],
        wall: item.wall,
        clickable: true,
        noFocus: true,
        module: 'decor',
        shape: 'box',
        x: item.x,
        y: item.y,
        size: { w: ps.x, h: ps.y, d: ps.z },
        secret: true,
        noLabel: true,
      } as SceneObject,
      group: node as THREE.Group,
      bounds: pb,
      anchor: { point: pc, normal: new THREE.Vector3(0, 0, 1).transformDirection(group.matrixWorld) },
    });
  }

  // 推近看大图时镜头正对着画面：用画面的范围和朝向
  const bounds = new THREE.Box3().setFromObject(picture);
  const facing = new THREE.Vector3(0, 0, 1).transformDirection(picture.matrixWorld);
  facing.y = 0;
  facing.normalize();
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  // 推近只是「微微靠近」：镜头停在离画面大约 zoomDistance 米的地方。
  // 做法是把给镜头看的范围按比例放大（镜头按「占屏幕多大」算距离，范围大了就停得远）；点击判定不受影响，用的是模型本身
  const along = Math.max(size.x, size.z);
  const near = Math.max(size.y / 2, along / 2 / (16 / 9)) / FOCUS.fill / Math.tan(THREE.MathUtils.degToRad(FOCUS.fov / 2));
  const k = Math.max(1, config.zoomDistance / Math.max(near, 0.01));
  const view = bounds.clone().expandByVector(size.clone().multiplyScalar((k - 1) / 2));

  const def = {
    id: item.id,
    name: item.name,
    model: '',
    scale: 1,
    offset: [0, 0, 0],
    rotation: [0, 0, 0],
    wall: item.wall,
    clickable: item.zoom,
    module: 'decor',
    shape: 'box',
    x: item.x,
    y: item.y,
    out: item.out,
    size: { w: size.x, h: size.y, d: size.z },
    secret: true, // 悬停不发光、不显示名字，只变小手
    noLabel: true,
  } as SceneObject;
  return { def, group, bounds: view, anchor: { point: center, normal: facing }, extra };
}

/** ?debug=1：控制台 decorDebug.boxes() 看所有物件占的范围（摆位置时用） */
function exposeDebug(objects: PlacedObject[]): void {
  if (!new URLSearchParams(location.search).has('debug')) return;
  (window as unknown as Record<string, unknown>).decorDebug = {
    boxes: () =>
      objects.map((o) => {
        const b = new THREE.Box3().setFromObject(o.group);
        const r = (v: number) => Math.round(v * 100) / 100;
        return `${o.def.id}: x ${r(b.min.x)}~${r(b.max.x)}  y ${r(b.min.y)}~${r(b.max.y)}  z ${r(b.min.z)}~${r(b.max.z)}`;
      }),
    /** 毛毡板纸片现在歪了几度（看点了有没有晃） */
    pieces: () => [...pieces].map(([id, n]) => `${id}: ${THREE.MathUtils.radToDeg(n.rotation.z).toFixed(2)}°`),
    wobble: (id: string) => module.tap?.(id),
  };
}

/** 纸片绕图钉轻轻晃几下（越晃越小），同时微微翘起来一点 */
const wobbling = new Map<THREE.Object3D, number>();
function wobble(node: THREE.Object3D): void {
  if (wobbling.has(node)) cancelAnimationFrame(wobbling.get(node)!);
  const base = (node.userData.restZ ??= node.rotation.z) as number;
  const restPos = (node.userData.restPos ??= node.position.z) as number;
  const amp = THREE.MathUtils.degToRad(5 + Math.random() * 2) * (Math.random() < 0.5 ? -1 : 1);
  const start = performance.now();
  const step = () => {
    const t = (performance.now() - start) / 1000;
    if (t > 2.2) {
      node.rotation.z = base;
      node.position.z = restPos;
      wobbling.delete(node);
      return;
    }
    const decay = Math.exp(-t * 2.2);
    node.rotation.z = base + amp * decay * Math.sin(t * 11);
    node.position.z = restPos + 0.004 * decay; // 晃的时候离软木远一点点，不穿进去
    wobbling.set(node, requestAnimationFrame(step));
  };
  step();
}

/** 推近看毛毡板时，框架不管点击了：自己监听，点到纸片就晃 */
let focusOff: (() => void) | null = null;
function listenPieces(boardId: string): void {
  const stage = document.querySelector<HTMLElement>('#stage');
  const list = [...pieces].filter(([id]) => id.startsWith(`${boardId}#`)).map(([, n]) => n);
  if (!stage || !camera || !list.length) return;
  const ray = new THREE.Raycaster();
  const hit = (e: PointerEvent | MouseEvent) => {
    ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera!);
    const h = ray.intersectObjects(list, true)[0];
    if (!h) return null;
    let o: THREE.Object3D | null = h.object;
    while (o && !list.includes(o)) o = o.parent;
    return o;
  };
  const move = (e: PointerEvent) => (stage.style.cursor = hit(e) ? 'pointer' : '');
  const click = (e: MouseEvent) => {
    const n = hit(e);
    if (n) wobble(n);
  };
  stage.addEventListener('pointermove', move);
  stage.addEventListener('click', click);
  focusOff = () => {
    stage.removeEventListener('pointermove', move);
    stage.removeEventListener('click', click);
    stage.style.cursor = '';
  };
}

const module: FocusModule = {
  attach,
  // 点了只把镜头推近（框架做的），不弹大图；「返回飞船」/ Esc 退回
  open(ctx: ModuleContext) {
    if (!byId.has(ctx.objectId)) return ctx.close();
    if (byId.get(ctx.objectId)!.type === 'board') listenPieces(ctx.objectId);
  },
  close() {
    focusOff?.();
    focusOff = null;
  },
  // 毛毡板上的拍立得：平时点一下原地晃
  tap(objectId: string) {
    const node = pieces.get(objectId);
    if (node) wobble(node);
  },
};

export default module;
