/**
 * 压缩一个 glb / gltf 模型（PRD：每个模型 ≤ 5 MB）：
 *   - 去掉重复和没用到的数据，合并相同的顶点
 *     （贴图坐标 UV 一律保留：screen、face 这些部件在模型里没有贴图，网页会往上贴图，没有 UV 就贴不上）
 *   - 贴图转成 webp，最大 1024×1024
 *   - 网格用 meshopt 压缩（网页里的 three.js 自带解压，不需要额外文件）
 *   - 保住每个部件的原点（唱臂转轴、柜门门轴、猫脖子……），见下面 keepPivots
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

export async function compressModel(src, out) {
  await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const doc = await io.read(src);
  await doc.transform(
    dedup(),
    prune({ keepAttributes: true }),
    weld(),
    resample(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024] }),
    keepPivots(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  await io.write(out, doc);
}

/**
 * meshopt 压缩时会把每个网格挪到它自己的正中间（改掉那个物体的位置），
 * 部件的原点就不在建模时放的转轴上了。所以压缩前先把网格挪到一个子物体（名字加 _mesh）里：
 * 被改的是子物体，带名字的部件本身原点不动。蒙皮（骨骼动画）的网格不动它。
 */
function keepPivots() {
  return (doc) => {
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh || node.getSkin()) continue;
      const child = doc.createNode(`${node.getName()}_mesh`).setMesh(mesh);
      node.setMesh(null).addChild(child);
    }
  };
}
