import * as THREE from 'three';
import { isInside, leanAt } from '../../scene/cabin';
import { findPart } from '../../scene/models';
import { ROOM } from '../../scene/views';
import { box, paperMaterial, pictureMaterial, silverMaterial, woodMaterial } from './materials';

/**
 * 相框（原点 = 相框背面正中，正面朝 +Z）。
 * 正式模型由 tools/build_frames.py 在 Blender 里按图片比例生成（npm run decor:models），
 * 网页只把 picture 部件换成贴图片的材质。图片换了比例但没重新生成模型时：按比例铺满、居中裁掉多的（不拉伸），
 * 并在控制台提醒去跑 npm run decor:models。模型不在时用代码拼一个简单的框。
 */
/** cutout = 图片是抠好的透明底（海报的撕边）：透明的地方不画 */
export function buildFrameModel(model: THREE.Object3D, aspect: number, map: THREE.Texture | null, brightness: number, name: string, cutout = false) {
  const picture = findPart(model, 'picture');
  if (!picture) {
    console.warn(`[装饰] 「${name}」的相框模型里找不到 picture，改用代码拼的相框。`);
    return null;
  }
  const tex = map ? map.clone() : null;
  if (tex) {
    tex.flipY = false; // glb 里的 UV 是 v 朝下
    const size = new THREE.Box3().setFromObject(picture).getSize(new THREE.Vector3());
    const w = Math.max(size.x, size.z);
    const modelAspect = w / (size.y || 1);
    if (Math.abs(modelAspect / aspect - 1) > 0.02) {
      console.warn(`[装饰] 「${name}」的图片比例和相框模型对不上，先按比例裁一点；运行 npm run decor:models 重新生成相框。`);
      if (aspect > modelAspect) {
        tex.repeat.set(modelAspect / aspect, 1);
        tex.offset.set((1 - tex.repeat.x) / 2, 0);
      } else {
        tex.repeat.set(1, aspect / modelAspect);
        tex.offset.set(0, (1 - tex.repeat.y) / 2);
      }
    }
    tex.needsUpdate = true;
  }
  picture.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = pictureMaterial(tex, brightness);
    if (cutout) {
      m.alphaTest = 0.5;
      m.side = THREE.DoubleSide;
    }
    o.material = m;
  });
  const group = new THREE.Group();
  group.add(model);
  return { group, picture };
}

/** 没有模型时：代码拼一个框（四根边条 + 白卡纸 + 画面） */
export function buildFrameSimple(width: number, aspect: number, style: 'walnut' | 'silver' | 'wood', mat: number, map: THREE.Texture | null, brightness: number) {
  const band = style === 'silver' ? 0.012 : 0.035;
  const depth = style === 'silver' ? 0.019 : 0.03;
  const frameMat = style === 'silver' ? silverMaterial() : woodMaterial(style === 'wood' ? 'wood' : 'walnut');
  const picH = width / aspect;
  const W = width + 2 * (band + mat);
  const H = picH + 2 * (band + mat);
  const group = new THREE.Group();
  for (const [w, h, x, y] of [
    [W, band, 0, (H - band) / 2],
    [W, band, 0, -(H - band) / 2],
    [band, H - 2 * band, (W - band) / 2, 0],
    [band, H - 2 * band, -(W - band) / 2, 0],
  ]) {
    const bar = box(w, h, depth, frameMat);
    bar.position.set(x, y, depth / 2);
    group.add(bar);
  }
  const card = box(W - 2 * band, H - 2 * band, 0.006, paperMaterial('#f2f0e9'));
  card.position.z = 0.003;
  group.add(card);
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(width, picH), pictureMaterial(map, brightness));
  picture.position.z = 0.0065;
  group.add(picture);
  return { group, picture };
}

/**
 * 把墙上的东西挂好：位置 = 墙上 (s, y) 往房间里 out 米；转到正对那一段墙；
 * 护墙板以上墙往里收，相框跟着往前倾一点贴住墙；tilt = 歪多少度。最后检查四个角，还在墙里就往外挪。
 */
export function hangOnWall(group: THREE.Object3D, point: THREE.Vector3, normal: THREE.Vector3, y: number, tilt: number): void {
  group.rotation.order = 'YXZ';
  group.rotation.set(slopeAt(y), Math.atan2(normal.x, normal.z), THREE.MathUtils.degToRad(tilt));
  group.position.copy(point);
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  for (let i = 0; i < 40; i++) {
    const corners = [
      new THREE.Vector3(box.min.x, box.min.y, box.min.z),
      new THREE.Vector3(box.max.x, box.min.y, box.min.z),
      new THREE.Vector3(box.min.x, box.max.y, box.max.z),
      new THREE.Vector3(box.max.x, box.max.y, box.max.z),
      new THREE.Vector3(box.min.x, box.max.y, box.min.z),
      new THREE.Vector3(box.max.x, box.min.y, box.max.z),
    ];
    // 只看贴墙那一面（背面）的角：用物体自己的坐标判断
    const inv = group.matrixWorld.clone().invert();
    const back = corners.filter((c) => c.clone().applyMatrix4(inv).z < 0.01);
    if ((back.length ? back : corners).every((c) => isInside(c, 0.004))) break;
    group.position.addScaledVector(normal, 0.002);
    group.updateMatrixWorld(true);
    box.setFromObject(group);
  }
}

/** 墙在高度 y 处往里倾的角度（护墙板以下是 0） */
function slopeAt(y: number): number {
  const d = 0.01;
  return Math.atan((leanAt(y + d) - leanAt(y - d)) / (2 * d)) * (y > ROOM.wainscot ? 1 : 0);
}
