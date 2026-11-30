import * as THREE from 'three';
import { COCKPIT_WINDOW, ROOM, ROOM_COLORS, STARFIELD } from './views';

/**
 * 灰模飞船舱：6×6×3 米的方形房间（尺寸见 views.ts），地板在 y = 0，
 * 相机站在正中间。前墙开一个驾驶舱大窗，窗外是星空。
 * 以后的家具、可交互物件都往这个场景里摆。
 */
export interface ShipRoom {
  scene: THREE.Scene;
  /** 每帧调用（星星闪烁） */
  update(elapsed: number): void;
}

export function createShipRoom(): ShipRoom {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(STARFIELD.skyDeep);

  buildRoom(scene);
  buildWindowFrame(scene);
  const stars = buildStarfield(scene);
  addLights(scene);

  return {
    scene,
    update(elapsed) {
      stars.uniforms.uTime.value = elapsed;
    },
  };
}

// ------------------------------------------------------------ 房间

function wallMaterial(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 });
}

/** 一块朝向房间内部的平板 */
function panel(
  scene: THREE.Scene,
  w: number,
  h: number,
  mat: THREE.Material,
  pos: [number, number, number],
  rot: [number, number, number],
): void {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(...pos);
  mesh.rotation.set(...rot);
  scene.add(mesh);
}

function buildRoom(scene: THREE.Scene): void {
  const { width: W, depth: D, height: H } = ROOM;
  const halfPi = Math.PI / 2;

  // 地板、天花板
  panel(scene, W, D, wallMaterial(ROOM_COLORS.floor), [0, 0, 0], [-halfPi, 0, 0]);
  panel(scene, W, D, wallMaterial(ROOM_COLORS.ceiling), [0, H, 0], [halfPi, 0, 0]);

  // 右墙、后墙、左墙（整块）
  panel(scene, D, H, wallMaterial(ROOM_COLORS.right), [W / 2, H / 2, 0], [0, -halfPi, 0]);
  panel(scene, W, H, wallMaterial(ROOM_COLORS.back), [0, H / 2, D / 2], [0, Math.PI, 0]);
  panel(scene, D, H, wallMaterial(ROOM_COLORS.left), [-W / 2, H / 2, 0], [0, halfPi, 0]);

  // 前墙：中间挖掉窗户，用四块拼起来
  const front = wallMaterial(ROOM_COLORS.front);
  const z = -D / 2;
  const win = COCKPIT_WINDOW;
  const winTop = win.bottom + win.height;
  const sideW = (W - win.width) / 2;
  panel(scene, sideW, H, front, [-(win.width / 2 + sideW / 2), H / 2, z], [0, 0, 0]); // 窗左边
  panel(scene, sideW, H, front, [win.width / 2 + sideW / 2, H / 2, z], [0, 0, 0]); // 窗右边
  panel(scene, win.width, win.bottom, front, [0, win.bottom / 2, z], [0, 0, 0]); // 窗下面
  panel(scene, win.width, H - winTop, front, [0, (winTop + H) / 2, z], [0, 0, 0]); // 窗上面

  // 描出房间的棱线，看清墙角
  const box = new THREE.BoxGeometry(W, H, D);
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(box),
    new THREE.LineBasicMaterial({ color: ROOM_COLORS.edges, transparent: true, opacity: 0.35 }),
  );
  box.dispose();
  edges.position.y = H / 2;
  scene.add(edges);
}

function buildWindowFrame(scene: THREE.Scene): void {
  const win = COCKPIT_WINDOW;
  const t = win.frame;
  const depth = 0.14; // 窗框往房间里凸出一点
  const z = -ROOM.depth / 2 + depth / 2;
  const cy = win.bottom + win.height / 2;
  const mat = new THREE.MeshStandardMaterial({ color: ROOM_COLORS.frame, roughness: 0.7, metalness: 0.2 });

  const bar = (w: number, h: number, x: number, y: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), mat);
    mesh.position.set(x, y, z);
    scene.add(mesh);
  };
  bar(win.width + t * 2, t, 0, win.bottom - t / 2); // 下框（窗台）
  bar(win.width + t * 2, t, 0, win.bottom + win.height + t / 2); // 上框
  bar(t, win.height, -win.width / 2 - t / 2, cy); // 左框
  bar(t, win.height, win.width / 2 + t / 2, cy); // 右框
  bar(t * 0.6, win.height, 0, cy); // 中间竖梁，像驾驶舱的分格玻璃
}

// ------------------------------------------------------------ 窗外星空

function buildStarfield(scene: THREE.Scene): THREE.ShaderMaterial {
  // 夜空：一个很大的球，从上方的夜蓝渐变到下方更深的颜色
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
          // 窗口高度附近基本是开场页的夜蓝色，往上往下慢慢变深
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
  const cream = new THREE.Color(STARFIELD.star);
  const warm = new THREE.Color(STARFIELD.starWarm);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.randomDirection().multiplyScalar(150 + Math.random() * 150);
    positions.set([v.x, v.y, v.z], i * 3);
    const c = Math.random() < 0.12 ? warm : cream;
    colors.set([c.r, c.g, c.b], i * 3);
    // 大多数是小星星，少数大一点
    sizes[i] = 2.2 + Math.pow(Math.random(), 4) * 6;
    phases[i] = Math.random() * Math.PI * 2;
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
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = color;
        vAlpha = 0.45 + 0.55 * (0.5 + 0.5 * sin(uTime * (0.6 + fract(aPhase) * 1.4) + aPhase));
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

// ------------------------------------------------------------ 灯光

function addLights(scene: THREE.Scene): void {
  // 柔和的环境光：上方偏暖白，下方偏冷灰，整个房间都不会黑
  scene.add(new THREE.HemisphereLight('#f1eeff', '#5a5868', 1.6));
  scene.add(new THREE.AmbientLight('#ffffff', 0.35));

  // 主光：天花板正中的一盏暖色顶灯
  const lamp = new THREE.PointLight('#fff1dc', 14, 0, 2);
  lamp.position.set(0, ROOM.height - 0.25, 0);
  scene.add(lamp);
}
