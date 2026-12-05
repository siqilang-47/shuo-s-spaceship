import * as THREE from 'three';
import { applyLookGlow, applyLookLights, applyLookMaterials } from './look';
import { prefersReducedMotion } from '../intro/cover';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  PERIMETER,
  WALL_CENTER_S,
  arcAt,
  thetaToward,
  domePoint,
  inwardNormal,
  isInside,
  tangent,
  thetaAt,
  wallPoint,
} from './cabin';
import { OBJECTS, type MatId, type Part, type Picture, type SceneObject, type Shape, type Size, type WallId } from './objects';
import { findPart, findParts, objectModel, placeModel, placeModelAt, roomModel } from './models';
import { objectPicture, roomTexture, type RoomTextureName } from './roomTextures';
import type { ViewContent } from './viewController';
import {
  CAMERA,
  COCKPIT_WINDOW,
  LIGHTS,
  PALETTE,
  PORTHOLE,
  ROOM,
  STARFIELD,
  TEXTURE_TINT,
  VIEWS,
} from './views';

/**
 * 飞船舱（外观以 docs/STYLE.md 为准）：
 * - 椭圆形舱室，左右 7 米、前后 6 米；墙下半是白色护墙板，上半是深蓝丝绒软包，向里微微弯，
 *   到 2.35 米处圆弧过渡成低矮的深蓝穹顶，白色肋条从正中放射出去
 * - 前方大跑道形驾驶舱舷窗（白色烤漆厚窗框 + 银色内边 + 星星串灯），左右墙各一个小圆舷窗
 * - 地板是浅灰白人字拼，中间一块深蓝圆地毯
 * 几何计算（弧形墙上的位置）在 cabin.ts，尺寸和颜色在 views.ts。
 * 房间里的物件按 objects.ts 的清单摆放，沿弧形墙排开。
 */
export interface PlacedObject {
  def: SceneObject;
  /** 这个物件在场景里的整体（物件本身 + 零件）。mesh 的 userData.objectId 也是它的 id */
  group: THREE.Group;
  /** 物件在世界里占的范围（标签位置、视野适配用） */
  bounds: THREE.Box3;
  /** 物件贴着的那一小段墙：墙面上正对物件中心的点，和那里朝房间里的方向（镜头推近时用） */
  anchor: { point: THREE.Vector3; normal: THREE.Vector3 };
  /** 换上的正式模型（没有就是 undefined）。模块按名字在里面找部件，见 models.ts 的 findPart */
  model?: THREE.Object3D;
}

export interface ShipRoom {
  scene: THREE.Scene;
  objects: PlacedObject[];
  /** 每个视角需要完整出现在画面里的范围：那面墙 + 墙上所有物件 */
  viewContent: Record<WallId, ViewContent>;
  /** 每帧调用（星星闪烁） */
  update(elapsed: number): void;
}

/** 舷窗开口：在墙上挖洞用（墙面坐标：弧长 s、高度 y，半宽、半高、圆角半径） */
interface Opening {
  s: number;
  y: number;
  hw: number;
  hh: number;
  r: number;
}

const COCKPIT: Opening = {
  s: WALL_CENTER_S.front,
  y: COCKPIT_WINDOW.bottom + COCKPIT_WINDOW.height / 2,
  hw: COCKPIT_WINDOW.width / 2,
  hh: COCKPIT_WINDOW.height / 2,
  r: COCKPIT_WINDOW.radius,
};
const PORTHOLES: Opening[] = (['left', 'right'] as const).map((w) => ({
  s: WALL_CENTER_S[w],
  y: PORTHOLE.centerY,
  hw: PORTHOLE.radius,
  hh: PORTHOLE.radius,
  r: PORTHOLE.radius,
}));
const OPENINGS = [COCKPIT, ...PORTHOLES];

export function createShipRoom(renderer: THREE.WebGLRenderer): ShipRoom {
  applyLookLights(); // public/content/look.json 的灯光亮度
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(STARFIELD.sky);

  // 柔和的整体反光：让银色金属、烤漆有一点光泽（只在进飞船时算一次）
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = LIGHTS.environment;
  pmrem.dispose();

  // 有房间壳模型（模型-房间.glb）就用它，连同模型里自带的装饰（窗上星星串灯、墙上四角星、
  // 穹顶星座、圆地毯）；没有就全部用代码画
  const shell = roomModel();
  if (shell) {
    addRoomShell(scene, shell);
  } else {
    buildShell(scene);
    buildCockpitWindow(scene);
    for (const p of PORTHOLES) buildPorthole(scene, p);
    buildStringLights(scene);
    buildWallStars(scene);
    buildConstellations(scene);
    buildRug(scene);
  }
  const stars = buildStarfield(scene);
  const meteors = new ShootingStars(scene);
  const objects = buildObjects(scene);
  addLights(scene);
  applyLookMaterials(scene); // public/content/look.json 的材质微调（比如黑猫的毛别泛白）
  applyLookGlow(scene); // look.json 的 glow：酒架灯带 shelf_led、以后吊灯的 lamp_glow 亮起来

  // 每个视角要看全的东西：这面墙 + 这面墙上的物件
  const viewContent = {} as Record<WallId, ViewContent>;
  for (const view of VIEWS) {
    viewContent[view.id] = {
      wall: wallBounds(view.id),
      objects: objects.filter((o) => o.def.wall === view.id && !o.def.notInView).map((o) => o.bounds),
    };
  }

  return {
    scene,
    objects,
    viewContent,
    update(elapsed) {
      stars.uniforms.uTime.value = elapsed;
      meteors.update(elapsed);
    },
  };
}

// ------------------------------------------------------------ 材质

/** 物件和装饰用的材质（每次新建一份，悬停发光时互不影响） */
function material(mat: MatId): THREE.MeshStandardMaterial {
  const tex = (name: RoomTextureName) => roomTexture(name)?.map ?? null;
  switch (mat) {
    case 'walnut':
      return new THREE.MeshStandardMaterial({
        color: tex('walnut') ? '#ffffff' : PALETTE.walnut,
        map: tex('walnut'),
        roughness: 0.55,
      });
    case 'silver':
      return new THREE.MeshStandardMaterial({
        color: tex('metal') ? '#ffffff' : PALETTE.silver,
        map: tex('metal'),
        metalness: 0.75,
        roughness: 0.38,
      });
    case 'navy':
      return new THREE.MeshStandardMaterial({ color: PALETTE.navy, roughness: 0.95 });
    case 'screen':
      return new THREE.MeshStandardMaterial({
        color: PALETTE.screen,
        emissive: PALETTE.screen,
        emissiveIntensity: 0.55,
        roughness: 0.3,
      });
    case 'black':
      return new THREE.MeshStandardMaterial({ color: PALETTE.catBlack, roughness: 0.6 });
    case 'paper':
      return new THREE.MeshStandardMaterial({ color: '#FAFBFC', roughness: 0.9 });
    case 'plant':
      return new THREE.MeshStandardMaterial({ color: PALETTE.plant, roughness: 0.8 });
    case 'magazine':
      return new THREE.MeshStandardMaterial({ color: '#5A68C4', roughness: 0.6 });
    case 'bottle':
      return new THREE.MeshStandardMaterial({
        color: '#CFE0EE',
        roughness: 0.08,
        metalness: 0.1,
        transparent: true,
        opacity: 0.55,
      });
    case 'lamp':
      return new THREE.MeshStandardMaterial({
        color: PALETTE.warmLight,
        emissive: PALETTE.warmLight,
        emissiveIntensity: 1.6,
      });
    case 'photo':
      return new THREE.MeshStandardMaterial({ color: '#7E8BA6', roughness: 0.7 });
    case 'hidden':
      return new THREE.MeshStandardMaterial({ visible: false });
    case 'white':
    default:
      return new THREE.MeshStandardMaterial({ color: PALETTE.white, roughness: 0.55 });
  }
}

/** 房间表面（墙、穹顶、地板）用的材质：有贴图用贴图，没有就用纯色 */
function surfaceMaterial(name: RoomTextureName, fallback: string, tint = 1): THREE.MeshStandardMaterial {
  const map = roomTexture(name)?.map ?? null;
  const color = map ? new THREE.Color(tint, tint, tint) : new THREE.Color(fallback);
  return new THREE.MeshStandardMaterial({ color, map, roughness: 0.92 });
}

/**
 * 给墙面材质加“挖洞”：舷窗开口里面的像素不画，透过去就是窗外星空。
 * 开口形状用墙面坐标（弧长、高度）描述，所以贴着弧形墙也是正圆 / 正跑道形。
 */
function withOpenings(mat: THREE.MeshStandardMaterial, openings: Opening[]): THREE.MeshStandardMaterial {
  const n = openings.length;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOpen = { value: openings.map((o) => new THREE.Vector4(o.s, o.y, o.hw, o.hh)) };
    shader.uniforms.uOpenR = { value: openings.map((o) => o.r) };
    shader.uniforms.uPerim = { value: PERIMETER };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aWall;\nvarying vec2 vWall;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = aWall;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vWall;
        uniform vec4 uOpen[${n}];
        uniform float uOpenR[${n}];
        uniform float uPerim;
        float sdRoundBox(vec2 p, vec2 b, float r) {
          vec2 q = abs(p) - b + r;
          return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
        }`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        for (int i = 0; i < ${n}; i++) {
          float ds = mod(vWall.x - uOpen[i].x + uPerim * 0.5, uPerim) - uPerim * 0.5;
          if (sdRoundBox(vec2(ds, vWall.y - uOpen[i].y), uOpen[i].zw, uOpenR[i]) < 0.0) discard;
        }`,
      );
  };
  return mat;
}

// ------------------------------------------------------------ 舱体：地板、墙、穹顶、线脚、肋条

const SEGMENTS = 360; // 绕一圈分多少段（越多越圆）

/** 一圈墙面（从 y0 到 y1），贴图横向按弧长铺、竖向刚好铺满这一段高度 */
function wallBand(y0: number, y1: number, rows: number): THREE.BufferGeometry {
  // 一圈刚好铺整数张，接口处不会断开；每张的宽度 ≈ 这一段的高度（贴图是正方形，不变形）
  const tiles = Math.max(1, Math.round(PERIMETER / (y1 - y0)));
  const tileW = PERIMETER / tiles;
  const pos: number[] = [];
  const uv: number[] = [];
  const wall: number[] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const s = (i / SEGMENTS) * PERIMETER;
    for (let j = 0; j <= rows; j++) {
      const y = y0 + ((y1 - y0) * j) / rows;
      const p = wallPoint(s, y);
      pos.push(p.x, p.y, p.z);
      uv.push(s / tileW, (y - y0) / (y1 - y0));
      wall.push(s, y);
    }
  }
  const geo = gridGeometry(pos, uv, SEGMENTS, rows);
  geo.setAttribute('aWall', new THREE.Float32BufferAttribute(wall, 2));
  return geo;
}

/** 把 (cols+1)×(rows+1) 个点连成网格（朝房间里那一面是正面） */
function gridGeometry(pos: number[], uv: number[], cols: number, rows: number): THREE.BufferGeometry {
  const index: number[] = [];
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const a = i * (rows + 1) + j;
      const b = (i + 1) * (rows + 1) + j;
      index.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 沿着墙绕一圈的线脚（踢脚线、腰线、顶角线）。
 * profile：截面形状，每个点是 [离墙多远, 高度]。
 */
function sweepAroundWall(profile: Array<[number, number]>, mat: THREE.Material, uvSize: number): THREE.Mesh {
  mat.side = THREE.DoubleSide;
  const pos: number[] = [];
  const uv: number[] = [];
  const rows = profile.length - 1;
  for (let i = 0; i <= SEGMENTS; i++) {
    const s = (i / SEGMENTS) * PERIMETER;
    let along = 0;
    profile.forEach(([off, y], k) => {
      if (k > 0) along += Math.hypot(off - profile[k - 1][0], y - profile[k - 1][1]);
      const p = wallPoint(s, y, off);
      pos.push(p.x, p.y, p.z);
      uv.push(s / uvSize, along / uvSize);
    });
  }
  return new THREE.Mesh(gridGeometry(pos, uv, SEGMENTS, rows), mat);
}

function buildShell(scene: THREE.Scene): void {
  const H = ROOM.wallHeight;

  // 地板：椭圆形，贴图按米平铺（俯视投影，不会拉伸）
  const floorTex = roomTexture('floor');
  const shape = new THREE.Shape();
  shape.absellipse(0, 0, ROOM.width / 2, ROOM.depth / 2, 0, Math.PI * 2, false, 0);
  const floorGeo = new THREE.ShapeGeometry(shape, 96);
  floorGeo.rotateX(-Math.PI / 2);
  const fp = floorGeo.attributes.position;
  const fuv = floorGeo.attributes.uv;
  const fSize = floorTex?.size ?? 1;
  for (let i = 0; i < fp.count; i++) fuv.setXY(i, fp.getX(i) / fSize, -fp.getZ(i) / fSize);
  const floorMat = surfaceMaterial('floor', PALETTE.floor);
  floorMat.roughness = 0.8;
  scene.add(new THREE.Mesh(floorGeo, floorMat));

  // 下半墙：白色竖条护墙板；上半墙：深蓝丝绒软包（向里微微弯）。两段都挖出舷窗开口
  scene.add(new THREE.Mesh(wallBand(0, ROOM.wainscot, 2), withOpenings(surfaceMaterial('wallLower', PALETTE.white), OPENINGS)));
  scene.add(
    new THREE.Mesh(
      wallBand(ROOM.wainscot, H, 16),
      withOpenings(surfaceMaterial('wallUpper', PALETTE.navy, TEXTURE_TINT.wallUpper), OPENINGS),
    ),
  );

  buildDome(scene);

  // 线脚：墙脚的拉丝银踢脚线、上下墙交界的银色细边、墙和穹顶交界的白色顶角线
  const metal = roomTexture('metal')?.size ?? 0.6;
  scene.add(sweepAroundWall([[0, 0], [0.02, 0], [0.02, 0.09], [0.006, 0.1], [0, 0.1]], material('silver'), metal));
  scene.add(
    sweepAroundWall(
      [[0, ROOM.wainscot - 0.018], [0.014, ROOM.wainscot - 0.012], [0.014, ROOM.wainscot + 0.012], [0, ROOM.wainscot + 0.018]],
      material('silver'),
      metal,
    ),
  );
  const cornice = material('white');
  cornice.roughness = 0.5;
  scene.add(
    sweepAroundWall(
      [[0, H - 0.09], [0.035, H - 0.075], [0.065, H - 0.03], [0.07, H + 0.01], [0.05, H + 0.05], [0, H + 0.07]],
      cornice,
      1,
    ),
  );
}

/** 穹顶：从起拱处（竖直）圆弧过渡到正中（水平），深蓝底，白色肋条放射，正中一盏吸顶灯 */
function buildDome(scene: THREE.Scene): void {
  const tex = roomTexture('ceiling');
  const size = tex?.size ?? 1;
  const rows = 28;
  const pos: number[] = [];
  const uv: number[] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const t = thetaAt((i / SEGMENTS) * PERIMETER);
    // 这个方向上，从正中最高点沿穹顶往下量的长度（贴图按这个长度铺，弯的地方也不会被拉长）
    const top = domePoint(t, 0);
    const R0 = Math.hypot(top.x, top.z);
    const dir = new THREE.Vector2(top.x, top.z).normalize();
    for (let j = 0; j <= rows; j++) {
      const phi = (j / rows) * (Math.PI / 2);
      const p = domePoint(t, phi);
      pos.push(p.x, p.y, p.z);
      const L = profileLength(R0, phi);
      uv.push((dir.x * L) / size, (dir.y * L) / size);
    }
  }
  scene.add(new THREE.Mesh(gridGeometry(pos, uv, SEGMENTS, rows), surfaceMaterial('ceiling', PALETTE.navy, TEXTURE_TINT.ceiling)));

  // 白色肋条：8 条，从顶角线一直到吸顶灯，宽度处处一样
  const ribMat = material('white');
  ribMat.side = THREE.DoubleSide;
  const lampR = 0.36;
  for (let k = 0; k < 8; k++) {
    const s0 = (k / 8) * PERIMETER;
    const R0 = Math.hypot(domePoint(thetaAt(s0), 0).x, domePoint(thetaAt(s0), 0).z);
    const phiEnd = Math.acos(Math.min(1, (lampR + 0.02) / R0));
    scene.add(ribGeometry(s0, 0.05, phiEnd, 0.085, 0.03, ribMat));
  }

  // 吸顶灯：银色外圈 + 暖白灯面
  const lamp = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(lampR, 0.035, 12, 64), material('silver'));
  ring.rotation.x = Math.PI / 2;
  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(lampR - 0.01, 48),
    new THREE.MeshBasicMaterial({ color: PALETTE.warmLight }),
  );
  glow.rotation.x = Math.PI / 2;
  glow.position.y = -0.015;
  lamp.add(ring, glow);
  lamp.position.y = ROOM.height - 0.03;
  scene.add(lamp);
}

/** 穹顶轮廓线从 phi 到正中最高点的长度 */
function profileLength(R0: number, phi: number): number {
  const rise = ROOM.height - ROOM.wallHeight;
  const steps = 16;
  let L = 0;
  const d = (Math.PI / 2 - phi) / steps;
  for (let k = 0; k < steps; k++) {
    const f = phi + (k + 0.5) * d;
    L += Math.hypot(R0 * Math.sin(f), rise * Math.cos(f)) * d;
  }
  return L;
}

/** 一条贴着穹顶的肋条（正面 + 两个侧面） */
function ribGeometry(s0: number, phi0: number, phi1: number, width: number, depth: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const steps = 40;
  const edge = (side: number, off: number) => {
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= steps; j++) {
      const phi = phi0 + ((phi1 - phi0) * j) / steps;
      // 圈越往上越小，同样的弧长差对应的宽度越窄，所以按 cos(phi) 放大，保持肋条宽度不变
      const ds = (side * width) / 2 / Math.max(0.12, Math.cos(phi));
      pts.push(domePoint(thetaAt(s0 + ds), phi, off));
    }
    return pts;
  };
  const L0 = edge(-1, depth);
  const R0 = edge(1, depth);
  g.add(stripMesh(L0, R0, mat), stripMesh(edge(-1, 0), L0, mat), stripMesh(R0, edge(1, 0), mat));
  return g;
}

/** 两条对应的点列之间连成一条带子 */
function stripMesh(a: THREE.Vector3[], b: THREE.Vector3[], mat: THREE.Material, uvSize = 1, closed = false): THREE.Mesh {
  const pos: number[] = [];
  const uv: number[] = [];
  let along = 0;
  const n = a.length;
  const count = closed ? n + 1 : n;
  for (let i = 0; i < count; i++) {
    const k = i % n;
    if (i > 0) along += a[k].distanceTo(a[(i - 1) % n]);
    pos.push(a[k].x, a[k].y, a[k].z, b[k].x, b[k].y, b[k].z);
    const w = a[k].distanceTo(b[k]);
    uv.push(along / uvSize, 0, along / uvSize, w / uvSize);
  }
  return new THREE.Mesh(gridGeometry(pos, uv, count - 1, 1), mat);
}

// ------------------------------------------------------------ 舷窗

/**
 * 开口的轮廓（墙面坐标），往外扩 e 米。
 * 不同 e 的轮廓点一一对应（同一个序号在同一个方向上），方便连成窗框。
 */
function outline(o: Opening, e: number, perArc = 12, perEdge = 16): Array<[number, number]> {
  const cx = o.hw - o.r;
  const cy = o.hh - o.r;
  const r = o.r + e;
  const pts: Array<[number, number]> = [];
  const corners: Array<[number, number, number]> = [
    [cx, cy, 0],
    [-cx, cy, Math.PI / 2],
    [-cx, -cy, Math.PI],
    [cx, -cy, (Math.PI * 3) / 2],
  ];
  corners.forEach(([x, y, a0], c) => {
    for (let k = 0; k < perArc; k++) {
      const a = a0 + ((Math.PI / 2) * k) / perArc;
      pts.push([o.s + x + r * Math.cos(a), o.y + y + r * Math.sin(a)]);
    }
    // 直边（圆形舷窗没有直边）
    const [nx, ny] = corners[(c + 1) % 4];
    const len = Math.hypot(nx - x, ny - y);
    if (len > 1e-6) {
      const a = a0 + Math.PI / 2;
      for (let k = 0; k < perEdge; k++) {
        const f = k / perEdge;
        pts.push([o.s + x + (nx - x) * f + r * Math.cos(a), o.y + y + (ny - y) * f + r * Math.sin(a)]);
      }
    }
  });
  return pts;
}

const onWall = (pts: Array<[number, number]>, off: number) => pts.map(([s, y]) => wallPoint(s, y, off));

/**
 * 一圈窗框：正面（e0 到 e1，凸出墙面 depth）、内侧（一直伸到墙外，挡住墙的切口）、外侧面
 */
function frameRing(o: Opening, e0: number, e1: number, depth: number, mat: THREE.Material, uvSize: number): THREE.Group {
  const g = new THREE.Group();
  const inner = outline(o, e0);
  const outer = outline(o, e1);
  g.add(stripMesh(onWall(inner, depth), onWall(outer, depth), mat, uvSize, true));
  g.add(stripMesh(onWall(inner, -0.12), onWall(inner, depth), mat, uvSize, true));
  g.add(stripMesh(onWall(outer, depth), onWall(outer, -0.01), mat, uvSize, true));
  return g;
}

function buildCockpitWindow(scene: THREE.Scene): void {
  const w = COCKPIT_WINDOW;
  // 厚厚的白色哑光烤漆窗框
  const white = material('white');
  white.side = THREE.DoubleSide;
  white.roughness = 0.6;
  scene.add(frameRing(COCKPIT, 0.02, w.frame, w.frameDepth, white, 1));
  // 内圈一条细银边
  const silver = material('silver');
  silver.side = THREE.DoubleSide;
  scene.add(frameRing(COCKPIT, 0, 0.022, w.frameDepth + 0.006, silver, roomTexture('metal')?.size ?? 0.6));
}

/** 模型里叫 window_glass 的部件换成几乎透明的玻璃（房间壳、左墙舷窗都用）。返回找到的玻璃 */
function makeGlassClear(root: THREE.Object3D): THREE.Object3D[] {
  const glass = new THREE.MeshBasicMaterial({
    color: '#dfe8ff',
    transparent: true,
    opacity: 0.035,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const panes = findParts(root, 'window_glass');
  for (const pane of panes) {
    pane.traverse((c) => {
      if (c instanceof THREE.Mesh) {
        c.material = glass;
        c.renderOrder = 1; // 透明的东西最后画，后面的星空才看得见
      }
    });
  }
  return panes;
}

/**
 * 房间壳模型（docs/SCENE_SPEC.md 第 6 节）：原点在地板中心，按真实尺寸放进来，不缩放。
 * 舷窗玻璃（名字叫 window_glass 的部件）换成几乎透明的玻璃，后面就是窗外星空。
 */
function addRoomShell(scene: THREE.Scene, source: THREE.Object3D): void {
  const shell = source.clone(true);
  shell.name = 'room-shell';
  const panes = makeGlassClear(shell);
  if (panes.length === 0) {
    console.warn('[模型] 房间壳里没有叫 window_glass 的部件，舷窗可能是不透明的，看不到窗外星空');
  }
  scene.add(shell);
  console.info(`[模型] ✅ 用上了房间壳模型（${panes.length} 块舷窗玻璃）`);
}

/** 窗上沿的一串暖白星星灯：电线一段段垂下来，每段之间挂一颗星星 */
function buildStringLights(scene: THREE.Scene): void {
  const w = COCKPIT_WINDOW;
  const top = w.bottom + w.height - 0.05;
  const span = w.width / 2 - w.radius * 0.6;
  const scallops = 7;
  const off = w.frameDepth * 0.6;
  const wirePts: THREE.Vector3[] = [];
  const steps = 140;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const s = -span + 2 * span * u;
    const sag = 0.07 * Math.abs(Math.sin(Math.PI * scallops * u)) + 0.015 * Math.sin(Math.PI * u);
    wirePts.push(wallPoint(COCKPIT.s + s, top - sag, off));
  }
  scene.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(wirePts),
      new THREE.LineBasicMaterial({ color: '#7d828c', transparent: true, opacity: 0.8 }),
    ),
  );

  // 星星：小小的五角星 + 一圈柔光
  const starShape = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const a = Math.PI / 2 + (k * Math.PI) / 5;
    const r = k % 2 ? 0.011 : 0.026;
    if (k === 0) starShape.moveTo(r * Math.cos(a), r * Math.sin(a));
    else starShape.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  const starGeo = new THREE.ShapeGeometry(starShape);
  const starMat = new THREE.MeshBasicMaterial({ color: PALETTE.warmLight, side: THREE.DoubleSide });
  const halo = new THREE.SpriteMaterial({
    map: glowTexture(),
    color: PALETTE.warmLight,
    transparent: true,
    opacity: LIGHTS.stringLights * 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const count = scallops * 2 + 1;
  for (let k = 0; k < count; k++) {
    const u = k / (count - 1);
    const i = Math.round(u * steps);
    const p = wirePts[i];
    const s = COCKPIT.s - span + 2 * span * u;
    const star = new THREE.Mesh(starGeo, starMat);
    orientOnWall(star, s, p.y - 0.022, off + 0.005);
    scene.add(star);
    const sprite = new THREE.Sprite(halo);
    sprite.position.copy(star.position);
    sprite.scale.setScalar(0.13);
    scene.add(sprite);
  }
}

/** 小圆舷窗：拉丝银色窗圈 + 一圈螺栓 */
function buildPorthole(scene: THREE.Scene, o: Opening): void {
  const silver = material('silver');
  silver.side = THREE.DoubleSide;
  const ring = PORTHOLE.ring;
  scene.add(frameRing(o, 0, ring, 0.045, silver, roomTexture('metal')?.size ?? 0.6));
  const boltGeo = new THREE.SphereGeometry(0.014, 12, 8);
  const boltMat = material('silver');
  for (let k = 0; k < PORTHOLE.bolts; k++) {
    const a = (k / PORTHOLE.bolts) * Math.PI * 2;
    const rr = o.r + ring / 2;
    const bolt = new THREE.Mesh(boltGeo, boltMat);
    bolt.position.copy(wallPoint(o.s + rr * Math.cos(a), o.y + rr * Math.sin(a), 0.05));
    scene.add(bolt);
  }
}

// ------------------------------------------------------------ 装饰：墙上的四角星、穹顶星座、地毯

/** 把一个平面物体贴到墙上：位置在 (弧长 s, 高度 y)，离墙 off 米，正面朝房间里 */
function orientOnWall(obj: THREE.Object3D, s: number, y: number, off: number): void {
  const t = thetaAt(s);
  const n = inwardNormal(t);
  const right = tangent(t);
  obj.position.copy(wallPoint(s, y, off));
  obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, new THREE.Vector3(0, 1, 0), n));
}

/** 白色四角星墙饰：[哪面墙, 沿墙 x, 高度 y, 大小（米）] */
const WALL_STARS: Array<[WallId, number, number, number]> = [
  ['front', -2.15, 2.0, 0.13],
  ['front', -2.32, 1.6, 0.1],
  ['front', -2.08, 1.3, 0.08],
  ['front', 2.15, 2.0, 0.13],
  ['front', 2.32, 1.6, 0.1],
  ['front', 2.08, 1.3, 0.08],
  ['left', -1.35, 1.98, 0.13],
  ['left', -0.85, 1.75, 0.1],
  ['left', -1.2, 1.5, 0.08],
  ['left', 0.85, 1.95, 0.12],
  ['left', 1.3, 1.62, 0.1],
  ['right', -1.62, 1.98, 0.13],
  ['right', -1.42, 1.62, 0.1],
  ['right', 1.62, 1.98, 0.13],
  ['right', 1.42, 1.62, 0.1],
  // 后墙上半部分整面都是照片墙，不放星星
];

function buildWallStars(scene: THREE.Scene): void {
  const shape = new THREE.Shape();
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 2 + (k * Math.PI) / 4;
    const r = k % 2 ? 0.2 : 0.5;
    if (k === 0) shape.moveTo(r * Math.cos(a), r * Math.sin(a));
    else shape.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 3,
  });
  const mat = material('white');
  mat.roughness = 0.4;
  for (const [wall, x, y, size] of WALL_STARS) {
    const star = new THREE.Mesh(geo, mat);
    orientOnWall(star, WALL_CENTER_S[wall] + x, y, 0.005);
    star.scale.setScalar(size);
    scene.add(star);
  }
}

/**
 * 穹顶上的白色星座小灯：几颗亮点用细线连起来。
 * 每个星座：[在哪面墙上方, 沿墙偏移（米）, 离起拱处多高（0~1，越大越靠近穹顶正中）, 星星坐标, 连线]
 */
const CONSTELLATIONS: Array<[WallId, number, number, Array<[number, number]>, Array<[number, number]>]> = [
  ['front', -1.1, 0.35, [[0, 0], [0.18, 0.08], [0.35, 0.02], [0.5, 0.12], [0.62, 0.0]], [[0, 1], [1, 2], [2, 3], [3, 4]]],
  ['front', 1.0, 0.4, [[0, 0], [0.2, 0.12], [0.42, 0.05], [0.25, -0.1]], [[0, 1], [1, 2], [2, 3], [3, 0]]],
  ['left', -0.8, 0.38, [[0, 0], [0.15, 0.1], [0.32, 0.06], [0.45, 0.16], [0.58, 0.06]], [[0, 1], [1, 2], [2, 3], [3, 4]]],
  ['left', 0.9, 0.35, [[0, 0], [0.2, 0.08], [0.18, -0.1], [0.38, -0.05]], [[0, 1], [1, 3], [3, 2], [2, 0]]],
  ['right', -0.9, 0.36, [[0, 0], [0.16, 0.12], [0.34, 0.1], [0.46, -0.02], [0.3, -0.08]], [[0, 1], [1, 2], [2, 3], [3, 4]]],
  ['right', 0.8, 0.4, [[0, 0], [0.22, 0.06], [0.4, 0.15]], [[0, 1], [1, 2]]],
  ['back', -1.0, 0.36, [[0, 0], [0.18, 0.1], [0.36, 0.04], [0.5, 0.14]], [[0, 1], [1, 2], [2, 3]]],
  ['back', 0.9, 0.38, [[0, 0], [0.2, -0.06], [0.38, 0.06], [0.22, 0.16], [0.05, 0.12]], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]]],
];

function buildConstellations(scene: THREE.Scene): void {
  const dotGeo = new THREE.SphereGeometry(0.014, 10, 8);
  const dotMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const halo = new THREE.SpriteMaterial({
    map: glowTexture(),
    color: '#ffffff',
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lineMat = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45 });
  const scale = 1.3; // 图案放大倍数（米）
  for (const [wall, x, height, stars, links] of CONSTELLATIONS) {
    const pts = stars.map(([u, v]) => {
      const phi = Math.asin(Math.min(0.95, height + v * scale * 0.9));
      const s = WALL_CENTER_S[wall] + (x + u * scale) / Math.max(0.3, Math.cos(phi));
      return domePoint(thetaAt(s), phi, 0.012);
    });
    for (const p of pts) {
      const dot = new THREE.Mesh(dotGeo, dotMat);
      dot.position.copy(p);
      const sprite = new THREE.Sprite(halo);
      sprite.position.copy(p);
      sprite.scale.setScalar(0.1);
      scene.add(dot, sprite);
    }
    const seg: THREE.Vector3[] = [];
    for (const [i, j] of links) seg.push(pts[i], pts[j]);
    scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg), lineMat));
  }
}

/** 中央圆形地毯：深海军蓝底，三圈白色同心圆 */
function buildRug(scene: THREE.Scene): void {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  ctx.fillStyle = PALETTE.navy;
  ctx.beginPath();
  ctx.arc(c, c, c, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE.white;
  for (const [r, w] of [
    [0.9, 0.045],
    [0.78, 0.035],
    [0.6, 0.03],
  ]) {
    ctx.lineWidth = w * c;
    ctx.beginPath();
    ctx.arc(c, c, r * c, 0, Math.PI * 2);
    ctx.stroke();
  }
  // 一点点绒毛颗粒感
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 14;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(1.45, 96),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }),
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.y = 0.006;
  scene.add(rug);
}

let glowTex: THREE.Texture | null = null;
/** 柔和的圆形光晕（星星灯、星座小灯用） */
function glowTexture(): THREE.Texture {
  if (glowTex) return glowTex;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(canvas);
  return glowTex;
}

// ------------------------------------------------------------ 物件

/**
 * 每个视角至少要看到的那段墙：以墙正中为准，左右各 CAMERA.wallSpan 米，
 * 从护墙板顶到顶角线（能看到墙和穹顶交界那一圈，才有“在舱里”的感觉）
 */
function wallBounds(wall: WallId): THREE.Box3 {
  const box = new THREE.Box3();
  const c = WALL_CENTER_S[wall];
  for (let k = -8; k <= 8; k++) {
    const s = c + (k / 8) * CAMERA.wallSpan;
    box.expandByPoint(wallPoint(s, ROOM.wainscot));
    box.expandByPoint(wallPoint(s, ROOM.wallHeight + 0.07));
  }
  return box;
}

/**
 * 方块的 UV 按真实尺寸算（米 ÷ 贴图大小），胡桃木、金属纹理在大小物件上粗细一致，不会被拉伸。
 * 没有贴图的材质不受影响。
 */
function scaleBoxUv(geo: THREE.BoxGeometry, size: Size, tile: number): void {
  const uv = geo.attributes.uv;
  // BoxGeometry 六个面的顺序：+x、-x、+y、-y、+z、-z，每个面 4 个点
  const faces: Array<[number, number]> = [
    [size.d, size.h],
    [size.d, size.h],
    [size.w, size.d],
    [size.w, size.d],
    [size.w, size.h],
    [size.w, size.h],
  ];
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, (uv.getX(i) * faces[f][0]) / tile, (uv.getY(i) * faces[f][1]) / tile);
    }
  }
}

function makeMesh(shape: Shape, size: Size, mat: MatId): THREE.Mesh {
  const m = material(mat);
  if (shape === 'cylinder') {
    return new THREE.Mesh(new THREE.CylinderGeometry(size.w / 2, size.w / 2, size.h, 28), m);
  }
  const geo = new THREE.BoxGeometry(size.w, size.h, size.d);
  const tile = mat === 'walnut' ? roomTexture('walnut')?.size : mat === 'silver' ? roomTexture('metal')?.size : undefined;
  if (tile) scaleBoxUv(geo, size, tile);
  return new THREE.Mesh(geo, m);
}

/**
 * 做一块物件（或零件）：形状 + 材质，有 picture 的话把图贴上去。
 * 为了不拉伸图片，尺寸按图片比例调整（宽不变：card / 正面改高，顶面改厚），返回调整后的尺寸。
 */
function makePiece(p: Picture & { shape: Shape; size: Size; mat?: MatId }, fallbackMat: MatId, id: string): { obj: THREE.Object3D; size: Size } {
  const tex = p.picture ? objectPicture(p.picture) : null;
  const size = { ...p.size };
  const ratio = tex ? (tex.image as { height: number }).height / (tex.image as { width: number }).width : 0;
  const face = p.pictureFace ?? 'front';
  if (ratio && (p.shape === 'card' || face === 'front')) size.h = size.w * ratio;
  else if (ratio && face === 'top') size.d = size.w * ratio;

  const tag = (o: THREE.Object3D) => {
    o.traverse((c) => (c.userData.objectId = id));
    return o;
  };
  const pictureMat = (map: THREE.Texture, cutout: boolean) =>
    new THREE.MeshStandardMaterial({ map, roughness: 0.8, alphaTest: cutout ? 0.5 : 0, transparent: false });

  if (p.shape === 'card') {
    // 图片剪影：一块竖着的薄片，透明的地方不画
    const mesh = tex
      ? new THREE.Mesh(new THREE.PlaneGeometry(size.w, size.h), pictureMat(tex, true))
      : makeMesh('box', { ...size, d: 0.01 }, p.mat ?? fallbackMat);
    if (!tex && p.color) (mesh.material as THREE.MeshStandardMaterial).color.set(p.color);
    return { obj: tag(mesh), size };
  }

  const body = makeMesh(p.shape, size, p.mat ?? fallbackMat);
  if (p.color) (body.material as THREE.MeshStandardMaterial).color.set(p.color);
  if (!tex) return { obj: tag(body), size };

  // 图片贴在一块和那一面一样大的薄片上，紧贴表面（不会被拉伸）
  const g = new THREE.Group();
  const sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(size.w, face === 'top' ? size.d : size.h),
    p.mat === 'screen' ? screenMaterial(coverTexture(tex.clone(), size.w / size.h)) : pictureMat(tex, false),
  );
  if (face === 'top') {
    sheet.rotation.x = -Math.PI / 2; // 平放：图片上边朝墙，从房间里看是正的
    sheet.position.y = size.h / 2 + 0.0006;
  } else {
    sheet.position.z = size.d / 2 + 0.0006;
  }
  g.add(body, sheet);
  return { obj: tag(g), size };
}

/**
 * 让贴图像 CSS 的 background-size: cover 一样：按比例铺满 aspect（宽 / 高）的面，居中裁掉多出来的部分，不拉伸。
 * （假设这块面的贴图坐标是 0~1 铺满整块，模型里的 screen 部件和占位薄片都是这样）
 */
function coverTexture(map: THREE.Texture, aspect: number): THREE.Texture {
  const img = map.image as { width?: number; height?: number } | undefined;
  if (!img?.width || !img.height || !(aspect > 0)) return map;
  const imgAspect = img.width / img.height;
  if (imgAspect > aspect) {
    map.repeat.set(aspect / imgAspect, 1);
    map.offset.set((1 - map.repeat.x) / 2, 0);
  } else {
    map.repeat.set(1, imgAspect / aspect);
    map.offset.set(0, (1 - map.repeat.y) / 2);
  }
  map.needsUpdate = true;
  return map;
}

/** 模型部件（屏幕）有多宽多扁：取它最大的两个边长，宽 / 高（屏幕都是横的） */
function partAspect(part: THREE.Object3D): number {
  const box = new THREE.Box3();
  part.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(part.matrixWorld).invert();
  part.traverse((c) => {
    if (!(c instanceof THREE.Mesh)) return;
    c.geometry.computeBoundingBox();
    const b = c.geometry.boundingBox!.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld));
    box.union(b);
  });
  const s = box.getSize(new THREE.Vector3());
  const [a, b] = [s.x, s.y, s.z].sort((x, y) => y - x);
  return b > 0 ? a / b : 4 / 3;
}

/**
 * 老式显示器屏幕：图片自己微微发光（暗处也看得清），加上细细的横向扫描线、四角稍暗，像老 CRT。
 * SCREEN_LOOK 里的数字可以调：glow 发光强度，lines 扫描线条数，lineDepth 扫描线深浅，vignette 四角变暗程度。
 */
const SCREEN_LOOK = { glow: 0.55, lines: 160, lineDepth: 0.16, vignette: 0.35 };

function screenMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map,
    emissive: new THREE.Color('#ffffff'),
    emissiveMap: map,
    emissiveIntensity: SCREEN_LOOK.glow,
    roughness: 0.25,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLines = { value: SCREEN_LOOK.lines };
    shader.uniforms.uLineDepth = { value: SCREEN_LOOK.lineDepth };
    shader.uniforms.uVignette = { value: SCREEN_LOOK.vignette };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLines;\nuniform float uLineDepth;\nuniform float uVignette;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float scan = 1.0 - uLineDepth * (0.5 + 0.5 * cos(vMapUv.y * uLines * 6.2831853));
        vec2 c = vMapUv - 0.5;
        float vig = 1.0 - uVignette * smoothstep(0.18, 0.5, dot(c, c) * 1.6);
        diffuseColor.rgb *= scan * vig;
        totalEmissiveRadiance *= scan * vig;`,
      );
  };
  return mat;
}

function setRot(mesh: THREE.Object3D, rot?: [number, number, number]): void {
  if (rot) mesh.rotation.set(...(rot.map((d) => THREE.MathUtils.degToRad(d)) as [number, number, number]));
}

/**
 * 弧形的玻璃（驾驶舱窗）：贴着墙弯过来，形状和开口一样是跑道形。
 * 网格点落在开口外面的，挪到开口边上，所以玻璃不会盖到墙上、也点不到墙。
 */
function curvedGlass(def: SceneObject, s: number): THREE.Mesh {
  return new THREE.Mesh(
    curvedPatch(def, s, COCKPIT_WINDOW.radius),
    new THREE.MeshBasicMaterial({
      color: '#dfe8ff',
      transparent: true,
      opacity: 0.035,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
}

/** 贴着弧形墙弯过来的一块薄片（圆角半径 r，0 = 直角） */
function curvedPatch(def: SceneObject, s: number, radius: number): THREE.BufferGeometry {
  const o: Opening = { s, y: def.y + def.size.h / 2, hw: def.size.w / 2, hh: def.size.h / 2, r: Math.max(radius, 1e-4) };
  const cols = 64;
  const rows = 16;
  const pos: number[] = [];
  const uv: number[] = [];
  for (let i = 0; i <= cols; i++) {
    for (let j = 0; j <= rows; j++) {
      let ds = -o.hw + (2 * o.hw * i) / cols;
      let dy = -o.hh + (2 * o.hh * j) / rows;
      // 圆角外面的点收到圆角上
      const cx = Math.max(Math.abs(ds) - (o.hw - o.r), 0);
      const cy = Math.max(Math.abs(dy) - (o.hh - o.r), 0);
      const d = Math.hypot(cx, cy);
      if (d > o.r) {
        const k = o.r / d;
        ds = Math.sign(ds) * (o.hw - o.r + cx * k);
        dy = Math.sign(dy) * (o.hh - o.r + cy * k);
      }
      const p = wallPoint(o.s + ds, o.y + dy, def.out);
      pos.push(p.x, p.y, p.z);
      uv.push(i / cols, j / rows);
    }
  }
  return gridGeometry(pos, uv, cols, rows);
}

function buildObjects(scene: THREE.Scene): PlacedObject[] {
  const placed: PlacedObject[] = [];
  const ids = new Set<string>();
  const pushes = new Map<string, number>(); // 每个物件被自动往房间里推了多少米
  for (const def of OBJECTS) {
    if (ids.has(def.id)) console.warn(`[物件清单] id「${def.id}」重复了，请在 objects.ts 里改成不一样的`);
    ids.add(def.id);
    if (!(def.wall in WALL_CENTER_S)) {
      console.warn(`[物件清单] 「${def.name}」的墙「${def.wall}」不存在，已跳过`);
      continue;
    }

    const s = WALL_CENTER_S[def.wall] + def.x;
    const t = thetaAt(s);
    const normal = inwardNormal(t);
    const anchor = { point: wallPoint(s, def.y + def.size.h / 2), normal };

    const group = new THREE.Group();
    group.name = def.id;
    group.userData.objectId = def.id;

    if (def.shape === 'glass') {
      // 玻璃直接按世界坐标建好（贴着弧形墙），group 留在原点
      const glass = curvedGlass(def, s);
      glass.userData.objectId = def.id;
      group.add(glass);
      scene.add(group);
      // 有正式模型的话（比如窗框装饰）摆在窗户前面；玻璃留着当点击范围
      const frame = wallFrame(s, normal);
      group.add(frame);
      const model = placeModel(def, frame, []) ?? undefined;
      if (!model) frame.removeFromParent();
      placed.push({ def, group, bounds: new THREE.Box3().setFromObject(group), anchor, model });
      continue;
    }

    // 有 Blender 位置又有正式模型的（包括照片墙）走下面的「原样放」，不再铺占位
    if ((def.followWall || def.shape === 'patch') && !(def.blender && objectModel(def.id))) {
      // 每一块都各自贴着弧形墙放（照片墙）：group 留在原点，每块有自己的“墙坐标系”
      scene.add(group);
      if (def.shape === 'patch') {
        const patch = new THREE.Mesh(curvedPatch(def, s, 0), material(def.mat ?? 'white'));
        patch.userData.objectId = def.id;
        group.add(patch);
      }
      const pieces: Array<Omit<Part, 'x' | 'y' | 'out'> & { x: number; y: number; out: number }> = [
        ...(def.shape === 'patch' ? [] : [{ shape: def.shape, size: def.size, x: 0, y: 0, out: 0, mat: def.mat, rot: def.rot }]),
        ...(def.parts ?? []),
      ];
      // x 相同的零件（一张照片的相框 + 照片）放在同一个位置、一起挪，前后关系不会乱
      const holders = new Map<number, { holder: THREE.Group; n: THREE.Vector3 }>();
      for (const p of pieces) {
        let h = holders.get(p.x);
        if (!h) {
          const ps = s + p.x;
          const n = inwardNormal(thetaAt(ps));
          const holder = new THREE.Group();
          // 上半墙微微向里弯：按这块的中间高度贴墙，照片背面紧贴墙面
          holder.position.copy(wallPoint(ps, def.y + p.y + p.size.h / 2)).setY(0);
          holder.rotation.y = Math.atan2(n.x, n.z);
          group.add(holder);
          h = { holder, n };
          holders.set(p.x, h);
        }
        const { obj, size } = makePiece(p, def.mat ?? 'white', def.id);
        obj.position.set(0, def.y + p.y + size.h / 2, def.out + p.out + size.d / 2);
        setRot(obj, p.rot);
        h.holder.add(obj);
      }
      for (const { holder, n } of holders.values()) pushOutOfWall(holder, n);
      // 有正式模型：替换掉看得见的占位（照片墙那块看不见的点击范围留着）
      const frame = wallFrame(s, normal);
      group.add(frame);
      const visible = [...holders.values()].map((h) => h.holder);
      const model = placeModel(def, frame, visible) ?? undefined;
      if (!model) frame.removeFromParent();
      placed.push({ def, group, bounds: new THREE.Box3(), anchor, model });
      continue;
    }

    if (def.blender && objectModel(def.id)) {
      // 按 Blender 里的位置原样放：group 就是模型根物体（Blender 的 X, Y, Z → 网页的 X, Z, −Y）
      const [bx, by, bz] = def.blender.at;
      group.position.set(bx, bz, -by);
      group.rotation.y = THREE.MathUtils.degToRad(def.blender.rotZ);
      scene.add(group);
      const model = placeModelAt(def, group) ?? undefined;
      if (model) {
        applyModelPictures(def, model);
        if (findParts(model, 'window_glass').length) makeGlassClear(model);
      }
      // 镜头推近时正对它前面那段墙
      group.updateMatrixWorld(true);
      const c = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
      const tw = thetaToward(c.x, c.z);
      placed.push({ def, group, bounds: new THREE.Box3(), anchor: { point: wallPoint(arcAt(tw), c.y), normal: inwardNormal(tw) }, model });
      continue;
    }

    // 物件的“墙坐标系”：原点在这一小段墙的墙脚，x 沿墙向右，z 朝房间里
    const holder = new THREE.Group();
    holder.position.copy(wallPoint(s, 0));
    holder.rotation.y = Math.atan2(normal.x, normal.z);
    group.position.set(0, def.y, def.out);
    holder.add(group);
    scene.add(holder);

    const add = (p: Part) => {
      const { obj, size } = makePiece(p, def.mat ?? 'white', def.id);
      // 方块/圆柱的中心在半高处
      obj.position.set(p.x, p.y + size.h / 2, p.out + size.d / 2);
      setRot(obj, p.rot);
      group.add(obj);
      return obj;
    };
    add({ ...def, x: 0, y: 0, out: 0 });
    for (const p of def.parts ?? []) {
      const obj = add(p);
      if (p.name) obj.name = p.name; // 模块按名字找零件（比如电视墙的 screen_01）
    }
    // 有正式模型（public/assets/models/<id>.glb）就换掉占位几何体，大小、位置自动对齐
    const model = placeModel(def, group, [...group.children]) ?? undefined;
    if (model) applyModelPictures(def, model);

    // 先跟着 follows 指定的物件挪同样的距离（比如椅子跟着书桌）
    if (def.follows) {
      const lead = pushes.get(def.follows);
      if (lead === undefined) console.warn(`[物件清单] 「${def.name}」的 follows「${def.follows}」找不到（要写在它后面）`);
      else holder.position.addScaledVector(normal, lead);
    }
    // 墙是弯的：又宽又平的物件两头会戳进墙里，往房间里挪到刚好不穿墙为止
    const pushed = pushOutOfWall(holder, normal) + (def.follows ? pushes.get(def.follows) ?? 0 : 0);
    pushes.set(def.id, pushed);
    if (pushed > 0.25) {
      console.info(`[物件清单] 「${def.name}」太宽，贴着弧形墙放会穿墙，已自动往房间里挪了 ${pushed.toFixed(2)} 米`);
    }
    placed.push({ def, group, bounds: new THREE.Box3(), anchor, model });
  }

  scene.updateMatrixWorld(true);
  for (const p of placed) p.bounds.setFromObject(p.group);
  return placed;
}

/**
 * 正式模型换上以后，原来贴在占位几何体上的图（电脑壁纸、台历、手稿、杂志封面）改贴到模型里对应名字的部件上
 * （docs/SCENE_SPEC.md 第 5 节）：
 *   屏幕（mat 是 screen 的那块）→ 部件 screen，还是微微发光 + 扫描线
 *   只有一张图 → 部件 face；好几张图（手稿三张）→ face_1、face_2、face_3（第一张也认 face）
 * 找不到部件就不贴，只在控制台提示。
 */
function applyModelPictures(def: SceneObject, model: THREE.Object3D): void {
  const pieces: Array<Picture & { mat?: MatId }> = [def, ...(def.parts ?? [])].filter((p) => p.picture);
  pieces.forEach((p, i) => {
    const screen = p.mat === 'screen';
    const name = screen ? 'screen' : pieces.length > 1 ? `face_${i + 1}` : 'face';
    const part = findPart(model, name) ?? (!screen && i === 0 ? findPart(model, 'face') : null);
    if (!part) {
      console.warn(`[模型] 「${def.name}」的模型里没有叫 ${name} 的部件，图片（${p.picture}）先不贴`);
      return;
    }
    const tex = objectPicture(p.picture!);
    if (!tex) return;
    // 模型的贴图坐标是 glTF 的习惯（图片不上下翻），和普通贴图相反
    const map = tex.clone();
    map.flipY = false;
    map.needsUpdate = true;
    if (screen) coverTexture(map, partAspect(part)); // 壁纸按比例铺满屏幕、居中裁掉多的，不拉伸
    part.traverse((c) => {
      if (!(c instanceof THREE.Mesh)) return;
      // 图片透明的地方（比如台历图四周）不画，不然会变成黑色
      c.material = screen ? screenMaterial(map) : new THREE.MeshStandardMaterial({ map, roughness: 0.8, alphaTest: 0.5 });
    });
  });
}

/** 某一段墙的“墙坐标系”：原点在墙脚，x 沿墙向右，y 向上，z 朝房间里 */
function wallFrame(s: number, normal: THREE.Vector3): THREE.Group {
  const frame = new THREE.Group();
  frame.position.copy(wallPoint(s, 0));
  frame.rotation.y = Math.atan2(normal.x, normal.z);
  return frame;
}

/** 把物件沿墙的法线往房间里挪，直到所有角都在墙里面；返回挪了多少米 */
function pushOutOfWall(holder: THREE.Object3D, normal: THREE.Vector3): number {
  const corners: THREE.Vector3[] = [];
  holder.updateMatrixWorld(true);
  holder.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry.computeBoundingBox();
    const b = child.geometry.boundingBox!;
    for (let i = 0; i < 8; i++) {
      corners.push(
        new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(
          child.matrixWorld,
        ),
      );
    }
  });
  const step = 0.005;
  let pushed = 0;
  const p = new THREE.Vector3();
  while (pushed < 0.8 && !corners.every((c) => isInside(p.copy(c).addScaledVector(normal, pushed)))) pushed += step;
  holder.position.addScaledVector(normal, pushed);
  holder.updateMatrixWorld(true);
  return pushed;
}

// ------------------------------------------------------------ 窗外星空

function buildStarfield(scene: THREE.Scene): THREE.ShaderMaterial {
  // 夜空：一个很大的球，纯黑
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(STARFIELD.sky) },
        uBottom: { value: new THREE.Color(STARFIELD.skyDeep) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop;
        uniform vec3 uBottom;
        varying vec3 vDir;
        void main() {
          float t = 1.0 - smoothstep(0.15, 0.9, abs(vDir.y + 0.05));
          gl_FragColor = vec4(mix(uBottom, uTop, t), 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  scene.add(sky);

  // 星星：随机撒在一个球壳上，柔和的圆点，各自按不同节奏闪烁
  const n = STARFIELD.count;
  const positions = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const sizes = new Float32Array(n);
  const phases = new Float32Array(n);
  const cool = new THREE.Color(STARFIELD.star);
  const warm = new THREE.Color(STARFIELD.starWarm);
  const v = new THREE.Vector3();
  // 远、中、近三层：远处的又小又暗、最多；近处的少、大、亮，闪得慢一点
  const layers = STARFIELD.layers;
  for (let i = 0; i < n; i++) {
    const r = Math.random();
    const layer = r < layers.far.share ? layers.far : r < layers.far.share + layers.mid.share ? layers.mid : layers.near;
    v.randomDirection().multiplyScalar(150 + Math.random() * 150);
    positions.set([v.x, v.y, v.z], i * 3);
    const c = (Math.random() < 0.1 ? warm : cool).clone().multiplyScalar(layer.brightness);
    colors.set([c.r, c.g, c.b], i * 3);
    sizes[i] = layer.size[0] + Math.random() * (layer.size[1] - layer.size[0]);
    // aPhase 的整数部分 = 起始相位，小数部分 = 闪烁快慢（近处的星星慢）
    phases[i] = Math.floor(Math.random() * 6) + Math.random() * layer.twinkle;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    uniforms: {
      uTime: { value: 0 },
      uTwinkle: { value: prefersReducedMotion() ? 0.3 : 1 }, // 系统开了「减少动态效果」：闪得很慢
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uTwinkle;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = color;
        vAlpha = 0.45 + 0.55 * (0.5 + 0.5 * sin(uTime * uTwinkle * (0.5 + fract(aPhase) * 1.6) + aPhase));
        gl_PointSize = aSize * uPixelRatio;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vColor, a * a * vAlpha);
        #include <colorspace_fragment>
      }`,
  });
  scene.add(new THREE.Points(geo, mat));
  return mat;
}

/**
 * 流星：每隔 STARFIELD.meteor.minSeconds~maxSeconds 秒，在驾驶舱大窗或左右圆舷窗外面
 * 划过一道细细的光（头亮尾淡），约 0.8 秒划完。系统开了「减少动态效果」就不放。
 */
class ShootingStars {
  private mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private next: number;
  private start = -1;
  private from = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private readonly off = prefersReducedMotion() || !STARFIELD.meteor.enabled;
  /** 舷窗外的方向（从房间中间人眼高度看出去） */
  private readonly targets: { dir: THREE.Vector3; spread: number; weight: number }[];

  constructor(scene: THREE.Scene) {
    this.next = -1; // 第一次 update 时才定：进飞船后 firstSeconds 秒
    const eye = new THREE.Vector3(0, CAMERA.eyeHeight, 0);
    const toward = (o: Opening) => wallPoint(o.s, o.y).sub(eye).normalize();
    this.targets = [
      { dir: toward(COCKPIT), spread: 0.32, weight: 3 }, // 大窗看到的机会多一点
      ...PORTHOLES.map((p) => ({ dir: toward(p), spread: 0.1, weight: 1 })),
    ];
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uFade: { value: 0 }, uColor: { value: new THREE.Color(STARFIELD.star) } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uFade;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float tail = pow(vUv.x, 2.2);                 // 尾巴淡、头亮
          float core = 1.0 - abs(vUv.y - 0.5) * 2.0;    // 中间一条亮线
          gl_FragColor = vec4(uColor, tail * core * core * uFade);
          #include <colorspace_fragment>
        }`,
    });
    // 长 1、宽 1 的面片，原点在头部（x = 0.5）；每帧按方向摆好再拉长
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(-0.5, 0, 0);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  update(t: number): void {
    if (this.off) return;
    const m = STARFIELD.meteor;
    if (this.next < 0) this.next = t + m.firstSeconds;
    if (this.start < 0) {
      if (t < this.next) return;
      this.launch();
      this.start = t;
    }
    const k = (t - this.start) / m.seconds;
    if (k >= 1) {
      this.mesh.visible = false;
      this.start = -1;
      this.next = t + m.minSeconds + Math.random() * (m.maxSeconds - m.minSeconds);
      return;
    }
    // 头部沿直线往前走；尾巴先拉长再收短；整体快速亮起、慢慢淡掉
    const head = this.from.clone().addScaledVector(this.dir, m.travel * (1 - Math.pow(1 - k, 2)));
    const len = m.length * Math.sin(Math.PI * Math.min(1, k * 1.2));
    this.mat.uniforms.uFade.value = Math.min(1, k * 6) * (1 - k);
    const n = head.clone().normalize().negate(); // 面朝房间
    const x = this.dir;
    const y = new THREE.Vector3().crossVectors(n, x).normalize();
    this.mesh.matrix.makeBasis(x.clone().multiplyScalar(Math.max(len, 0.01)), y.multiplyScalar(m.width), n);
    this.mesh.matrix.setPosition(head);
    this.mesh.matrixAutoUpdate = false;
    this.mesh.matrixWorldNeedsUpdate = true;
    this.mesh.visible = true;
  }

  private launch(): void {
    const total = this.targets.reduce((a, b) => a + b.weight, 0);
    let pick = Math.random() * total;
    const target = this.targets.find((x) => (pick -= x.weight) < 0) ?? this.targets[0];
    const R = 200;
    const center = target.dir.clone();
    // 在窗口方向附近随机挑一个起点，再挑一个大致往下斜着走的方向
    const up = new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(center, up).normalize();
    const down = new THREE.Vector3().crossVectors(side, center).normalize().negate();
    const sx = (Math.random() - 0.5) * 2 * target.spread;
    const sy = (Math.random() * 0.6 + 0.1) * target.spread;
    this.from.copy(center).addScaledVector(side, sx).addScaledVector(down, -sy).normalize().multiplyScalar(R);
    const lr = Math.random() < 0.5 ? -1 : 1;
    this.dir
      .copy(side)
      .multiplyScalar(lr)
      .addScaledVector(down, 0.45 + Math.random() * 0.35)
      .normalize();
    // 方向要贴着球面（和起点垂直），不然看起来是朝自己飞过来
    this.dir.addScaledVector(this.from.clone().normalize(), -this.dir.dot(this.from.clone().normalize())).normalize();
  }
}

// ------------------------------------------------------------ 灯光与灯具

/** 墙坐标（哪面墙、沿墙 x、高度 y、离墙 out）→ 世界坐标 */
function wallSpot(wall: WallId, x: number, y: number, out: number): THREE.Vector3 {
  return wallPoint(WALL_CENTER_S[wall] + x, y, out);
}

function warmLight(intensity: number, distance: number): THREE.PointLight {
  return new THREE.PointLight(PALETTE.warmLight, intensity, distance, 2);
}

function addLights(scene: THREE.Scene): void {
  // 干净柔和的冷白环境光
  scene.add(new THREE.HemisphereLight(LIGHTS.ambientSky, LIGHTS.ambientGround, LIGHTS.ambient));

  // 穹顶正中的吸顶灯
  const ceiling = warmLight(LIGHTS.ceilingLamp.intensity, LIGHTS.ceilingLamp.distance);
  ceiling.position.set(0, ROOM.height - 0.2, 0);
  scene.add(ceiling);

  // 吧台：两盏白色吊灯
  const bp = LIGHTS.barPendant;
  const bar = warmLight(bp.intensity, bp.distance);
  bar.position.copy(wallSpot(bp.wall, bp.x, bp.y, bp.out));
  scene.add(bar);
  for (const dx of [-0.85, 0.85]) {
    const at = wallSpot(bp.wall, bp.x + dx, bp.y + 0.05, bp.out);
    buildPendant(scene, at);
    // 灯罩正下方一圈暖光，落在吧台台面上
    const bs = LIGHTS.barSpot;
    const pool = new THREE.SpotLight(PALETTE.warmLight, bs.intensity, bs.distance, THREE.MathUtils.degToRad(bs.angle), 0.85, 2);
    pool.position.copy(at).add(new THREE.Vector3(0, -0.05, 0));
    pool.target.position.copy(at).add(new THREE.Vector3(0, -2, 0));
    scene.add(pool, pool.target);
  }

  // 书桌：桌面上一小片暖光
  const dl = LIGHTS.deskLamp;
  const desk = warmLight(dl.intensity, dl.distance);
  desk.position.copy(wallSpot(dl.wall, dl.x, dl.y, dl.out));
  scene.add(desk);


  // 照片墙：从穹顶打下来的射灯
  const ps = LIGHTS.photoSpot;
  for (const x of ps.xs) {
    const spot = new THREE.SpotLight(PALETTE.warmLight, ps.intensity, 4, THREE.MathUtils.degToRad(ps.angle), 0.75, 2);
    spot.position.copy(wallSpot(ps.wall, x, ROOM.wallHeight + 0.2, 1.1));
    spot.target.position.copy(wallSpot(ps.wall, x, ps.y, ps.out));
    scene.add(spot, spot.target);
  }
}

/** 吧台上方的白色吊灯：一根细线 + 半球灯罩 + 暖白灯泡 */
function buildPendant(scene: THREE.Scene, at: THREE.Vector3): void {
  const cordLen = ROOM.height - 0.25 - at.y;
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, cordLen, 6), material('silver'));
  cord.position.set(at.x, at.y + cordLen / 2, at.z);
  const shade = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    Object.assign(material('white'), { side: THREE.DoubleSide }),
  );
  shade.position.copy(at);
  const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.11, 32), new THREE.MeshBasicMaterial({ color: PALETTE.warmLight }));
  bulb.rotation.x = Math.PI / 2;
  bulb.position.copy(at).add(new THREE.Vector3(0, 0.01, 0));
  scene.add(cord, shade, bulb);
}

