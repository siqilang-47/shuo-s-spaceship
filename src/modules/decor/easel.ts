import * as THREE from 'three';
import { findPart } from '../../scene/models';
import { beam, box, paperMaterial, pictureMaterial, woodMaterial } from './materials';

/**
 * 三脚画架（原点 = 地面上竖杆正下方，正面朝 +Z）：
 * 两根浅色木条往外叉开当前腿、一根后腿撑在后面、中间一根竖杆、一条横托板（带挡边）、顶上一个夹子，
 * 整个前架往后仰一点。托板上立着一张有厚度的画布：正面是图片，四边白色布面。
 *
 * width = 画布宽（米），高按图片比例；height = 画架整体高。
 * 返回 picture = 画布（推近看大图时镜头对着它）。
 */
const LEAN = THREE.MathUtils.degToRad(11); // 前架往后仰
const TRAY_Y = 0.74; // 托板高度（沿前架量）
const CANVAS_T = 0.026; // 画布厚度

export function buildEasel(width: number, height: number, aspect: number, map: THREE.Texture | null, brightness: number): {
  group: THREE.Group;
  picture: THREE.Object3D;
} {
  const wood = woodMaterial('wood');
  const group = new THREE.Group();
  const front = new THREE.Group(); // 前架（腿、竖杆、托板、画布、夹子），整体往后仰
  front.rotation.x = -LEAN;
  group.add(front);

  const canvasH = width / aspect;
  const canvasTop = TRAY_Y + 0.03 + canvasH;
  const H = Math.max(height, canvasTop + 0.12); // 画太高时画架跟着变高，夹子总能夹住
  const splay = Math.max(0.3, width * 0.42); // 前腿脚之间的一半宽

  // 两根前腿：脚叉开，顶上收在竖杆两边
  for (const s of [-1, 1]) {
    front.add(beam(new THREE.Vector3(s * splay, 0, 0.0), new THREE.Vector3(s * 0.045, H, 0), 0.034, 0.022, wood));
  }
  // 中间竖杆（比腿稍粗，在腿后面一点）
  front.add(beam(new THREE.Vector3(0, 0.16, -0.022), new THREE.Vector3(0, H + 0.02, -0.022), 0.04, 0.026, wood));
  // 下面一根横撑把两腿连起来
  const legX = (y: number) => splay + (0.045 - splay) * (y / H);
  const crossY = 0.3;
  front.add(beam(new THREE.Vector3(-legX(crossY), crossY, 0.0), new THREE.Vector3(legX(crossY), crossY, 0.0), 0.022, 0.018, wood));

  // 托板：一条横木 + 前面一道挡边
  const trayW = Math.max(legX(TRAY_Y) * 2 + 0.08, width * 0.86);
  const tray = box(trayW, 0.024, 0.08, wood);
  tray.position.set(0, TRAY_Y, 0.04);
  front.add(tray);
  const lip = box(trayW, 0.03, 0.012, wood);
  lip.position.set(0, TRAY_Y + 0.025, 0.074);
  front.add(lip);

  // 画布：六个面，正面贴图，其余是白色布面
  const cloth = paperMaterial('#f3f0e8', 0.96);
  const back = paperMaterial('#e6dfcf', 0.96);
  const canvas = box(width, canvasH, CANVAS_T, [cloth, cloth, cloth, cloth, pictureMaterial(map, brightness), back]);
  canvas.position.set(0, TRAY_Y + 0.012 + canvasH / 2, 0.012 + CANVAS_T / 2 + 0.006);
  front.add(canvas);

  // 顶上的夹子：一块小横木压住画布上沿，后面连着竖杆
  const clamp = box(0.12, 0.035, 0.07, wood);
  clamp.position.set(0, canvasTop - 0.01, 0.02);
  front.add(clamp);
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 12), wood);
  knob.rotation.x = Math.PI / 2;
  knob.position.set(0, canvasTop - 0.01, -0.05);
  front.add(knob);

  // 后腿：从竖杆上部斜着撑到身后地上
  front.updateMatrix();
  const top = new THREE.Vector3(0, H - 0.12, -0.035).applyMatrix4(front.matrix);
  group.add(beam(top, new THREE.Vector3(0, 0, -H * 0.42), 0.03, 0.022, wood));

  return { group, picture: canvas };
}

/**
 * 用 Blender 建的正式画架模型（tools/build_easel.py 生成，assets/models/easel.glb）：
 * 原点在地面竖杆正下方、正面朝 +Z。网页只做两件事：
 *   1. canvas_face（画布正面）换成贴图片的材质；
 *   2. 模型里的画布是 16:10，图片比例不一样时把 canvas（原点在画布下沿）竖着拉伸 / 压扁，
 *      顶上的夹子 clamp 跟着挪，图片就不拉伸、不裁切。
 */
export function buildEaselModel(model: THREE.Object3D, aspect: number, map: THREE.Texture | null, brightness: number): {
  group: THREE.Group;
  picture: THREE.Object3D;
} | null {
  const face = findPart(model, 'canvas_face');
  const canvas = findPart(model, 'canvas');
  if (!face || !canvas) {
    console.warn('[装饰] 画架模型里找不到 canvas / canvas_face，改用代码拼的画架。');
    return null;
  }
  // glb 里的 UV 是 v 朝下：贴图要 flipY = false（复制一份，不影响别处用同一张图）
  const tex = map ? map.clone() : null;
  if (tex) {
    tex.flipY = false;
    tex.needsUpdate = true;
  }
  face.traverse((o) => {
    if (o instanceof THREE.Mesh) o.material = pictureMaterial(tex, brightness);
  });

  // 模型里画布正面有多宽多高（在 canvas 自己的坐标里量）
  canvas.updateMatrixWorld(true);
  const inv = canvas.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  face.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox!.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)));
  });
  const size = box.getSize(new THREE.Vector3());
  if (size.x > 0 && size.y > 0) {
    const k = size.x / aspect / size.y; // 竖直方向要拉伸多少倍
    canvas.scale.y *= k;
    const clamp = findPart(model, 'clamp');
    if (clamp) clamp.position.y += (canvas.position.y + box.max.y * k) - (canvas.position.y + box.max.y);
  }

  const group = new THREE.Group();
  group.add(model);
  return { group, picture: face };
}
