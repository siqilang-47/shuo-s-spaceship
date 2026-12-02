import gsap from 'gsap';
import * as THREE from 'three';
import { WALL_CENTER_S, inwardNormal, thetaAt, wallPoint } from '../../scene/cabin';
import type { PlacedObject } from '../../scene/shipRoom';
import { PALETTE } from '../../scene/views';
import { CLIP_GAP, lineY, type Area, type Charm, type Line, type Photo, type Slot } from './photos';

/**
 * 照片墙在 3D 场景里的部分：像手工串起来挂在墙上的照片。
 *   绳子    几根白色细绳横着串过墙面，两头用银色小钉钉在墙上，中间自然往下垂
 *   照片    用胡桃木小夹子夹在绳子上往下挂，跟着绳子的斜度微微歪着；照片一直是彩色的，
 *           按相框中间的大小裁切铺满（不变形，多的裁掉）
 *   装饰    照片之间的绳子上挂着白色小星星和暖白小灯珠
 *   点亮    只有相框在变：没点亮（还没看过）是灰色，点亮（看过）变成发着暖白微光的白框；
 *           照片本身和周围的墙都不变
 */

/** 相框边框宽、厚（米） */
const BORDER = 0.02;
const DEPTH = 0.012;
/** 相框没点亮时的灰色 */
const FRAME_OFF = '#7C828D';
/** 点亮以后相框自己发的暖白光有多亮 */
const FRAME_GLOW = 0.55;
/** 绳子离墙多远、多粗（米） */
const CORD_OUT = 0.014;
const CORD_RADIUS = 0.0022;
/** 照片叠在一起时，后挂的稍微靠前一点（米），不会互相闪烁 */
const LAYER = 0.0012;

interface Frame {
  photo: Photo;
  slot: Slot;
  holder: THREE.Group;
  frameMat: THREE.MeshStandardMaterial;
  /** 盖在相框上的一圈发光条（只盖相框，不盖照片） */
  glow: THREE.MeshLambertMaterial;
  /** 点得到的部分：相框 + 照片 */
  body: THREE.Object3D[];
  lit: boolean;
}

export class PhotoWall3D {
  private readonly frames: Frame[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly sCenter: number;
  private readonly root = new THREE.Group();

  constructor(
    private readonly obj: PlacedObject,
    private readonly camera: THREE.Camera,
    readonly area: Area,
  ) {
    this.sCenter = WALL_CENTER_S[obj.def.wall] + area.x;
    obj.group.add(this.root);
  }

  get count(): number {
    return this.frames.length;
  }

  get litCount(): number {
    return this.frames.filter((f) => f.lit).length;
  }

  isLit(i: number): boolean {
    return this.frames[i]?.lit ?? false;
  }

  /** 拉一根绳子：贴着弧形墙走，两头钉银色小钉 */
  addLine(line: Line): void {
    const pts: THREE.Vector3[] = [];
    const steps = 60;
    for (let k = 0; k <= steps; k++) {
      const x = line.from + ((line.to - line.from) * k) / steps;
      pts.push(this.wallSpot(x, lineY(line, x), CORD_OUT));
    }
    const cord = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps * 2, CORD_RADIUS, 6),
      new THREE.MeshStandardMaterial({ color: PALETTE.white, roughness: 0.9 }),
    );
    this.root.add(this.tag(cord));
    const pinMat = new THREE.MeshStandardMaterial({ color: PALETTE.silver, roughness: 0.3, metalness: 0.85 });
    for (const x of [line.from, line.to]) {
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.009, 14, 10), pinMat);
      pin.position.copy(this.wallSpot(x, line.y, CORD_OUT));
      this.root.add(this.tag(pin));
    }
  }

  /** 绳子上的小装饰：白色四角小星星，或者暖白小灯珠 */
  addCharm(charm: Charm, line: Line): void {
    const holder = this.wallHolder(charm.x, lineY(line, charm.x), CORD_OUT);
    if (charm.kind === 'star') {
      const star = new THREE.Mesh(starGeometry(), new THREE.MeshStandardMaterial({ color: PALETTE.white, roughness: 0.45 }));
      star.scale.setScalar(0.028);
      star.position.set(0, -0.022, 0);
      star.rotation.z = (charm.x * 7) % 0.6;
      // 一小截线把星星吊在绳子下面
      const thread = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0009, 0.0009, 0.012, 4),
        new THREE.MeshStandardMaterial({ color: PALETTE.white, roughness: 0.9 }),
      );
      thread.position.y = -0.006;
      holder.add(thread, star);
    } else {
      const bead = new THREE.Mesh(
        new THREE.SphereGeometry(0.008, 14, 10),
        new THREE.MeshLambertMaterial({ color: '#000000', emissive: PALETTE.warmLight, emissiveIntensity: 1.1 }),
      );
      bead.position.y = -0.006;
      holder.add(bead);
    }
    this.root.add(this.tag(holder));
  }

  /** 挂一张照片：夹子夹在绳子上，照片往下挂 */
  add(photo: Photo, tex: THREE.Texture | null, slot: Slot, lit: boolean): void {
    const i = this.frames.length;
    const holder = this.wallHolder(slot.x, slot.y, CORD_OUT - 0.008 + i * LAYER);
    // 绕夹子歪一点
    const swing = new THREE.Group();
    swing.rotation.z = slot.rot;
    holder.add(swing);

    const { w, h } = slot;
    const top = -CLIP_GAP;
    const frameMat = new THREE.MeshStandardMaterial({ color: FRAME_OFF, roughness: 0.6, metalness: 0 });
    const border = new THREE.Mesh(new THREE.BoxGeometry(w, h, DEPTH), frameMat);
    border.position.set(0, top - h / 2, DEPTH / 2);

    // 照片：按相框中间的比例裁切（不变形，多的裁掉），一直是彩色的
    const pw = w - BORDER * 2;
    const ph = h - BORDER * 2;
    const photoMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, map: tex ? coverCrop(tex, pw / ph) : null });
    if (!tex) photoMat.color.set(PALETTE.floor);
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), photoMat);
    pic.position.set(0, top - h / 2, DEPTH + 0.0012);

    // 点亮时发光的一圈：四根细条，正好盖在相框边上，不盖照片
    const glow = new THREE.MeshLambertMaterial({
      color: '#000000',
      emissive: PALETTE.warmLight,
      emissiveIntensity: FRAME_GLOW,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const strips = [
      [w, BORDER, 0, -BORDER / 2],
      [w, BORDER, 0, -h + BORDER / 2],
      [BORDER, h - BORDER * 2, -w / 2 + BORDER / 2, -h / 2],
      [BORDER, h - BORDER * 2, w / 2 - BORDER / 2, -h / 2],
    ].map(([sw, sh, sx, sy]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), glow);
      m.position.set(sx, top + sy, DEPTH + 0.0008);
      return m;
    });

    // 胡桃木小夹子：夹住绳子和相框上沿
    const clip = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.042, 0.012),
      new THREE.MeshStandardMaterial({ color: PALETTE.walnut, roughness: 0.7 }),
    );
    clip.position.set(0, top - 0.008, DEPTH + 0.004);
    const spring = new THREE.Mesh(
      new THREE.BoxGeometry(0.014, 0.004, 0.014),
      new THREE.MeshStandardMaterial({ color: PALETTE.silver, roughness: 0.3, metalness: 0.85 }),
    );
    spring.position.set(0, top - 0.006, DEPTH + 0.004);

    swing.add(border, pic, ...strips, clip, spring);
    this.root.add(this.tag(holder));

    const frame: Frame = { photo, slot, holder, frameMat, glow, body: [border, pic], lit: false };
    this.frames.push(frame);
    this.setLit(i, lit, true);
  }

  /** 点亮 / 熄灭：只有相框变（灰 ↔ 发着暖白微光的白框），照片和周围都不变 */
  setLit(i: number, on: boolean, instant = false): void {
    const f = this.frames[i];
    if (!f) return;
    f.lit = on;
    const color = new THREE.Color(on ? PALETTE.white : FRAME_OFF);
    if (instant) {
      f.frameMat.color.copy(color);
      f.glow.opacity = on ? 1 : 0;
      return;
    }
    const d = on ? 0.45 : 0.3;
    gsap.to(f.frameMat.color, { r: color.r, g: color.g, b: color.b, duration: d });
    gsap.to(f.glow, { opacity: on ? 1 : 0, duration: d });
  }

  /** 屏幕上这一点点在哪张照片（相框）上，-1 = 没有 */
  photoAt(x: number, y: number): number {
    this.raycaster.setFromCamera(new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1), this.camera);
    let best = -1;
    let dist = Infinity;
    this.frames.forEach((f, i) => {
      const hit = this.raycaster.intersectObjects(f.body, false)[0];
      if (hit && hit.distance < dist) {
        dist = hit.distance;
        best = i;
      }
    });
    return best;
  }

  // ------------------------------------------------------------ 内部

  /** 照片墙上 (x, y) 离墙 out 米的世界坐标（x 相对照片墙中心） */
  private wallSpot(x: number, y: number, out: number): THREE.Vector3 {
    const p = wallPoint(this.sCenter + x, y, this.obj.def.out + out);
    p.y = y;
    return p;
  }

  /** 照片墙上 (x, y) 处的一个“墙坐标系”：x 沿墙、y 向上、z 朝房间里 */
  private wallHolder(x: number, y: number, out: number): THREE.Group {
    const g = new THREE.Group();
    const n = inwardNormal(thetaAt(this.sCenter + x));
    g.position.copy(this.wallSpot(x, y, out));
    g.rotation.y = Math.atan2(n.x, n.z);
    return g;
  }

  private tag<T extends THREE.Object3D>(o: T): T {
    o.traverse((c) => (c.userData.objectId = this.obj.def.id));
    return o;
  }
}

/** 白色四角星（和墙上的星星同一个形状，压扁成小小一片） */
let starGeo: THREE.BufferGeometry | null = null;
function starGeometry(): THREE.BufferGeometry {
  if (starGeo) return starGeo;
  const shape = new THREE.Shape();
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 2 + (k * Math.PI) / 4;
    const r = k % 2 ? 0.2 : 0.5;
    if (k === 0) shape.moveTo(r * Math.cos(a), r * Math.sin(a));
    else shape.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  starGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 2 });
  return starGeo;
}

/** 照片按相框比例裁切：只取中间一块，不拉伸（每张照片一份贴图，所以可以直接改） */
function coverCrop(tex: THREE.Texture, frameAspect: number): THREE.Texture {
  const img = tex.image as { width: number; height: number };
  const aspect = img.width / img.height;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (aspect > frameAspect) {
    const k = frameAspect / aspect;
    tex.repeat.set(k, 1);
    tex.offset.set((1 - k) / 2, 0);
  } else {
    const k = aspect / frameAspect;
    tex.repeat.set(1, k);
    tex.offset.set(0, (1 - k) / 2);
  }
  tex.needsUpdate = true;
  return tex;
}
