import * as THREE from 'three';

/**
 * 飞船占位场景：一个灰色方盒子房间。
 * S2「灰模场景」会在这里继续摆家具、做四个视角。
 */
export function createShipRoom(): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1b1a24');

  const size = { w: 10, h: 4, d: 10 };
  const geometry = new THREE.BoxGeometry(size.w, size.h, size.d);
  const room = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color: '#8a8a92', roughness: 0.9, side: THREE.BackSide }),
  );
  // 让相机（在原点，高度 1.6 米左右）站在地板上
  room.position.y = size.h / 2 - 1.6;
  scene.add(room);

  // 描一下房间的棱线，方便看清是个盒子
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({ color: '#c9c6d8', transparent: true, opacity: 0.35 }),
  );
  edges.position.copy(room.position);
  scene.add(edges);

  scene.add(new THREE.HemisphereLight('#d9d4ff', '#2a2733', 1.2));
  const lamp = new THREE.PointLight('#fff2dd', 30, 20);
  lamp.position.set(0, 2, 0);
  scene.add(lamp);

  return scene;
}
