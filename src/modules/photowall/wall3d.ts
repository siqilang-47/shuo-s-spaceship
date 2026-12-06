import gsap from 'gsap';
import * as THREE from 'three';
import { WALL_CENTER_S, inwardNormal, thetaAt, wallPoint } from '../../scene/cabin';
import { findPart } from '../../scene/models';
import type { PlacedObject } from '../../scene/shipRoom';
import { PALETTE } from '../../scene/views';
import { TAG, hash, type Area, type Charm, type Hanging, type Line, type Photo } from './photos';

/**
 * 照片墙在 3D 场景里的部分：「手工穿起来的绳子相框串」。
 *
 * 正式模型 public/assets/models/photowall.glb（12/5 起由 tools/build_photowall.py 在 Blender 里按 photos.json 生成）：
 *   rope_XX         麻绳（XX = 01、02…）
 *   charms          挂饰的父物体，下面 charm_01… 每颗一个（原点在挂点，绕它摆）：星星 / 月亮 / 小星球 / 爱心
 *   photo_slot_XX   第 XX 张照片（photos.json 的顺序）的槽位，原点在木夹夹绳子的地方（晃的时候绕它转），里面有：
 *     clip_XX       小木夹
 *     frame_XX      白色细边相框（按这张照片自己的宽高比做，照片不拉伸、不裁切）
 *     photo_XX      照片面（占位材质，网页按 photos.json 贴照片）
 *     glow_XX       白边外面一圈，点亮时它慢慢亮起暖光（照片、白边和墙都不发光）
 * 正式模型里每个相框“属于”一张照片：拖动换位置时整个相框（连夹子）换到对方的夹子位置。
 * 没有模型时按 photos.ts 的排版用代码拼一套占位（相框固定在位置上，换位置时换照片）。
 *
 * 会动的：星星月亮一直很轻地摆，鼠标 / 手指划过时晃一下；悬停 / 点亮的相框以挂夹为轴晃一下；
 * 点亮的越多，星星月亮越亮，全部点亮时星星周围一圈微光；换位置时两个相框飞过去交换。
 */

/** 相框边框宽、厚（米） */
const BORDER = 0.016;
const DEPTH = 0.012;
/** 绳子离墙多远、多粗（米） */
const CORD_OUT = 0.016;
const CORD_RADIUS = 0.0022;
/** 照片叠在一起时，后挂的稍微靠前一点（米），不会互相闪烁 */
const LAYER = 0.0012;
/** 点亮时相框边缘自己发光有多亮（占位相框） */
const FRAME_GLOW = 0.9;
/** 点亮时正式模型的 glow_XX 外圈发光有多亮 */
const GLOW_ON = 2.2;
/** glow_XX 后面那层柔光往外扩多少（米） */
const HALO_PAD = 0.03;
/** 相框没点亮时的颜色（柔和的银灰），点亮后由自发光变成亮暖白，对比更明显 */
const FRAME_OFF = '#A9AFB9';
/** 点亮 / 熄灭用多久（秒）；B 方案黑白变彩色也是这么久 */
const LIT_TIME = 1.0;
/** 晃动：弹簧硬度、阻尼；悬停、点亮时给多大的推力 */
// 相框像挂在绳子上的小钟摆：约 1.2 次 / 秒，阻尼小，点一下来回荡两三秒才停
const SPRING = 58;
const DAMP = 1.3;
export const KICK_HOVER = 0.22;
/** 点一下给多大的推力（角速度，弧度 / 秒）：最大歪约 5° */
export const KICK_CLICK = 0.7;
/** 点一个相框时，同一根绳子上旁边的相框 / 挂饰跟着晃的比例（绳子把力传过去） */
const RIPPLE = 0.3;
/** 多近算“旁边”（米）：左右这么远以内、上下差不到 RIPPLE_DY（同一根绳子） */
const RIPPLE_DX = 0.5;
const RIPPLE_DY = 0.07;
/** 平时一直轻轻摆的幅度（弧度）和绳子中间左右挪的幅度（占绳长的比例） */
const IDLE_SWAY = 0.006;
const ROPE_SWAY = 0.004;
/** 挂饰被鼠标 / 手指拨动：离多近算（像素）、给多大的推力、弹簧和阻尼 */
const BRUSH_PX = 70;
const CHARM_KICK = 1.6;
/** 挂饰更轻、挂线更短：晃得快一点、停得慢一点；点一下给的推力（最大歪约 12°） */
const CHARM_SPRING = 32;
const CHARM_DAMP = 0.9;
const CHARM_CLICK = 1.3;
/** 鼠标 / 手指离挂饰多近（像素）算点中 */
const CHARM_HIT_PX = 18;

interface SlotView {
  /** photo_slot_XX：原点在挂夹 */
  group: THREE.Object3D;
  baseQuat: THREE.Quaternion;
  frameMats: THREE.MeshStandardMaterial[];
  photoMat: THREE.MeshStandardMaterial;
  /** 照片面的宽高比（宽 / 高） */
  aspect: number;
  glowMats: THREE.Material[];
  /** 正式模型的 glow_XX：点亮时自发光 */
  glowStd: THREE.MeshStandardMaterial[];
  /** 绕哪根本地轴晃（垂直于相框的那根；glb 导出后 Blender 的 Z 变成 Y） */
  axis: THREE.Vector3;
  /** 点得到的部分：相框 + 照片 */
  hit: THREE.Object3D[];
  /** 现在挂的是哪张照片（photos 的序号），-1 = 空着 */
  photo: number;
  lit: boolean;
  /** 晃动：当前角度、角速度；平时轻摆的相位 */
  angle: number;
  vel: number;
  phase: number;
  /** 正在点亮 / 熄灭的动画进度（0 = 灭，1 = 亮），黑白 → 彩色也用它 */
  glow: { v: number };
}

interface RopeView {
  line: Line;
  mesh: THREE.Mesh;
  phase: number;
}

interface CharmView {
  pivot: THREE.Object3D;
  /** 形状（不算挂线）的中心，pivot 自己的坐标 */
  center: THREE.Vector3;
  /** 绕哪根本地轴摆（垂直于墙） */
  axis: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  phase: number;
  halo: THREE.Mesh | null;
  /** 被鼠标 / 手指拨了一下：当前角度、角速度 */
  angle: number;
  vel: number;
}

/** 正式模型：每个夹子位置原来的摆放（相框换位置时挪到这里） */
interface Anchor {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

const qz = new THREE.Quaternion();
const zAxis = new THREE.Vector3(0, 0, 1);

export class PhotoWall3D {
  /** 第几个位置现在挂的是哪个相框 */
  readonly slots: SlotView[] = [];
  /** 所有相框（正式模型：第 i 个是给第 i 张照片做的；占位：和 slots 一样） */
  private readonly frames: SlotView[] = [];
  private readonly anchors: Anchor[] = [];
  private readonly ropes: RopeView[] = [];
  private readonly charms: CharmView[] = [];
  private readonly charmMats: THREE.MeshStandardMaterial[] = [];
  private readonly haloMat = new THREE.MeshBasicMaterial({
    color: PALETTE.warmLight,
    map: roundGlow(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  private readonly raycaster = new THREE.Raycaster();
  private readonly tmpV = new THREE.Vector3();
  private readonly sCenter: number;
  private readonly root = new THREE.Group();
  private readonly level = { v: 0 };
  private textures: Array<THREE.Texture | null> = [];
  /** 正式模型（有就用模型里的槽位） */
  readonly fromModel: boolean;
  private flying = false;
  /** 正式模型里垂直于相框的本地轴（0 = X、1 = Y、2 = Z） */
  private modelAxis = 2;

  constructor(
    private readonly obj: PlacedObject,
    private readonly camera: THREE.Camera,
    readonly area: Area,
  ) {
    this.sCenter = WALL_CENTER_S[obj.def.wall] + area.x;
    this.root.name = 'photowall-placeholder';
    obj.group.add(this.root);
    this.fromModel = !!(obj.model && findPart(obj.model, 'photo_slot_01'));
    if (this.fromModel) this.adoptModel(obj.model!);
  }

  /** 槽位有几个（正式模型里有几个 photo_slot；占位的 build 以后才有） */
  get count(): number {
    return this.slots.length;
  }

  get litCount(): number {
    return this.slots.filter((s) => s.lit && s.photo >= 0).length;
  }

  /** 用代码拼占位：绳子、星星月亮、每张照片一个槽位 */
  build(hang: Hanging): void {
    hang.lines.forEach((line, r) => this.addRope(line, r));
    const charms = new THREE.Group();
    charms.name = 'charms';
    this.root.add(charms);
    for (const c of hang.charms) this.addCharm(charms, c, hang.lines[c.line]);
    hang.slots.forEach((slot, i) => {
      const n = String(i + 1).padStart(2, '0');
      const holder = this.wallHolder(slot.x, slot.y, CORD_OUT - 0.012 + i * LAYER);
      const group = new THREE.Group();
      group.name = `photo_slot_${n}`;
      group.rotation.z = slot.rot;
      holder.add(group);
      const { w, h } = slot;
      const top = -0.012; // 挂夹下面到相框上沿

      const frameMat = new THREE.MeshStandardMaterial({ color: FRAME_OFF, roughness: 0.55, emissive: PALETTE.warmLight, emissiveIntensity: 0 });
      // 相框：四根边条（中间空出来放照片）+ 一块薄背板
      const frame = new THREE.Group();
      frame.name = `frame_${n}`;
      for (const [sw, sh, sx, sy] of [
        [w, BORDER, 0, -BORDER / 2],
        [w, BORDER, 0, -h + BORDER / 2],
        [BORDER, h - BORDER * 2, -w / 2 + BORDER / 2, -h / 2],
        [BORDER, h - BORDER * 2, w / 2 - BORDER / 2, -h / 2],
      ]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, DEPTH), frameMat);
        bar.position.set(sx, top + sy, DEPTH / 2);
        frame.add(bar);
      }
      const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.003), frameMat);
      back.position.set(0, top - h / 2, 0.0015);
      frame.add(back);

      const pw = w - BORDER * 2;
      const ph = h - BORDER * 2;
      const photoMat = this.photoMaterial();
      const photo = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), photoMat);
      photo.name = `photo_${n}`;
      photo.position.set(0, top - h / 2, DEPTH * 0.6);

      // 发光层：四根细条正好盖在相框边条上（不盖照片、不往墙上扩）
      const glowMat = this.glowMaterial();
      const glow = new THREE.Group();
      glow.name = `glow_${n}`;
      for (const [sw, sh, sx, sy] of [
        [w, BORDER, 0, -BORDER / 2],
        [w, BORDER, 0, -h + BORDER / 2],
        [BORDER, h - BORDER * 2, -w / 2 + BORDER / 2, -h / 2],
        [BORDER, h - BORDER * 2, w / 2 - BORDER / 2, -h / 2],
      ]) {
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), glowMat);
        strip.position.set(sx, top + sy, DEPTH + 0.0006);
        glow.add(strip);
      }

      // 胡桃木小挂夹：夹住绳子和相框上沿
      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.04, 0.012), new THREE.MeshStandardMaterial({ color: PALETTE.walnut, roughness: 0.7 }));
      clip.position.set(0, -0.006, DEPTH + 0.004);

      group.add(glow, frame, photo, clip);
      this.root.add(this.tag(holder));
      const v = this.slotView(group, [frameMat], photoMat, pw / ph, [glowMat], [], [frame, photo], i);
      this.slots.push(v);
      this.frames.push(v);
    });
  }

  /**
   * 换一张照片的贴图（先给模糊小图，看向后墙时再换高清图）。
   * 正在挂着这张照片的相框马上换上
   */
  setTexture(index: number, tex: THREE.Texture | null): void {
    const old = this.textures[index];
    this.textures[index] = tex;
    for (const s of this.frames) if (s.photo === index) this.paint(s);
    if (old && old !== tex) old.dispose();
  }

  /** 重新挂之前：所有相框先藏起来，assign 到的再露出来 */
  beginAssign(): void {
    if (!this.fromModel) return;
    for (const f of this.frames) {
      f.photo = -1;
      f.group.visible = false;
    }
  }

  /**
   * 某个位置挂上某张照片。
   * 正式模型：把给这张照片做的相框挪到这个位置（相框跟着照片走，比例永远对）；
   * 占位：相框不动，换照片（按比例铺满，多的居中裁掉）
   */
  assign(slot: number, photo: Photo | null, lit: boolean): void {
    let s: SlotView | undefined;
    if (this.fromModel) {
      const anchor = this.anchors[slot];
      s = photo ? this.frames[photo.index] : undefined;
      if (!anchor || !s) return;
      s.group.position.copy(anchor.pos);
      s.baseQuat.copy(anchor.quat);
      s.group.quaternion.copy(anchor.quat);
      this.slots[slot] = s;
    } else {
      s = this.slots[slot];
      if (!s) return;
    }
    s.photo = photo ? photo.index : -1;
    s.group.visible = !!photo;
    this.paint(s);
    this.setLit(slot, lit, true);
  }

  private paint(s: SlotView): void {
    const tex = s.photo >= 0 ? this.textures[s.photo] ?? null : null;
    s.photoMat.map = tex ? coverCrop(tex, s.aspect, this.fromModel) : null;
    s.photoMat.color.set(tex ? '#ffffff' : PALETTE.floor);
    s.photoMat.needsUpdate = true;
  }

  isLit(slot: number): boolean {
    return this.slots[slot]?.lit ?? false;
  }

  /** 点亮 / 熄灭：发光层慢慢亮起、相框边缘发光；B 方案还从黑白变彩色 */
  setLit(slot: number, on: boolean, instant = false): void {
    const s = this.slots[slot];
    if (!s) return;
    s.lit = on;
    gsap.killTweensOf(s.glow);
    if (instant) {
      s.glow.v = on ? 1 : 0;
      this.applyGlow(s);
    } else {
      gsap.to(s.glow, { v: on ? 1 : 0, duration: on ? LIT_TIME * 1.3 : LIT_TIME * 0.7, ease: on ? 'power1.inOut' : 'power1.out', onUpdate: () => this.applyGlow(s) });
    }
  }

  /** 以挂夹为轴晃一下 */
  /**
   * 点了一下：像推了一下挂在绳子上的相框——从点的那一边推过去，来回荡几下慢慢停；
   * 同一根绳子上左右的相框和挂饰被绳子带着轻轻晃
   */
  swing(slot: number, screenX: number): void {
    const s = this.slots[slot];
    if (!s) return;
    s.vel += this.pushSign(s.group, screenX) * KICK_CLICK;
    this.ripple(s.group, KICK_CLICK * RIPPLE, s);
  }

  /**
   * 屏幕上这一点点到哪个挂饰，-1 = 没有。挂饰只有两三厘米，用射线太难点中：
   * 离挂饰（形状的中心）在屏幕上 CHARM_HIT_PX 像素以内就算
   */
  charmAt(x: number, y: number): number {
    if (this.flying) return -1;
    let best = -1;
    let dist = CHARM_HIT_PX;
    this.charms.forEach((c, i) => {
      this.tmpV.copy(c.center);
      c.pivot.localToWorld(this.tmpV).project(this.camera);
      if (this.tmpV.z > 1) return;
      const d = Math.hypot(((this.tmpV.x + 1) / 2) * window.innerWidth - x, ((1 - this.tmpV.y) / 2) * window.innerHeight - y);
      if (d < dist) {
        dist = d;
        best = i;
      }
    });
    return best;
  }

  /** 点了一下挂饰：它自己荡起来，旁边的相框也被绳子带一下 */
  swingCharm(i: number, screenX: number): void {
    const c = this.charms[i];
    if (!c) return;
    c.vel += this.pushSign(c.pivot, screenX) * CHARM_CLICK;
    this.ripple(c.pivot, KICK_CLICK * RIPPLE * 0.6, c);
  }

  /**
   * 往哪边荡：点在挂点左边 = 从左边推，下面往右荡（正角度：绕朝房间的轴逆时针）
   */
  private pushSign(obj: THREE.Object3D, screenX: number): number {
    obj.getWorldPosition(this.tmpV).project(this.camera);
    const ox = ((this.tmpV.x + 1) / 2) * window.innerWidth;
    return screenX < ox ? 1 : -1;
  }

  /** 绳子把力传给旁边的：同一根绳子（高度差不多）、左右不远的相框和挂饰，越远越小 */
  private ripple(from: THREE.Object3D, strength: number, self: SlotView | CharmView): void {
    const p = from.getWorldPosition(new THREE.Vector3());
    const q = new THREE.Vector3();
    const near = (o: THREE.Object3D): number => {
      o.getWorldPosition(q);
      const dx = Math.hypot(q.x - p.x, q.z - p.z);
      if (dx > RIPPLE_DX || Math.abs(q.y - p.y) > RIPPLE_DY) return 0;
      return 1 - dx / RIPPLE_DX;
    };
    for (const s of this.slots) {
      if (s === self || !s.group.visible) continue;
      const k = near(s.group);
      if (k > 0) s.vel += (Math.random() < 0.5 ? -1 : 1) * strength * k;
    }
    for (const c of this.charms) {
      if (c === self) continue;
      const k = near(c.pivot);
      if (k > 0) c.vel += (Math.random() < 0.5 ? -1 : 1) * strength * k * 2.2;
    }
  }

  kick(slot: number, strength: number): void {
    const s = this.slots[slot];
    if (s) s.vel += strength * (s.angle > 0 ? -1 : 1);
  }

  /** 点亮的比例（0–1）：越多星星月亮越亮，全亮时星星微微发光 */
  setCharmLevel(ratio: number, instant = false): void {
    gsap.to(this.level, { v: ratio, duration: instant ? 0 : 1.2, ease: 'power1.out' });
  }

  /** 屏幕上这一点点在哪个槽位（相框或照片）上，-1 = 没有 */
  slotAt(x: number, y: number): number {
    if (this.flying) return -1;
    this.raycaster.setFromCamera(new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1), this.camera);
    let best = -1;
    let dist = Infinity;
    this.slots.forEach((s, i) => {
      if (s.photo < 0 || !s.group.visible) return;
      const hit = this.raycaster.intersectObjects(s.hit, true)[0];
      if (hit && hit.distance < dist) {
        dist = hit.distance;
        best = i;
      }
    });
    return best;
  }

  /** 照片墙右下角（「已点亮 x / 总数」那行小字的位置），世界坐标 */
  counterAnchor(): THREE.Vector3 {
    if (this.fromModel && this.slots.length) {
      // 正式模型：按所有相框在屏幕上的右下角算（从房间里看后墙，右边是世界 −X）
      const box = new THREE.Box3();
      for (const s of this.slots) for (const h of s.hit) box.expandByObject(h);
      return new THREE.Vector3(box.min.x + 0.02, box.min.y - 0.035, box.min.z);
    }
    return this.wallSpot(this.area.w / 2 - 0.12, this.area.y - 0.035, 0.01);
  }

  /**
   * 换位置的动画：两张照片（连相框）从各自的位置飞到对方那里（稍微往房间里拱一点），
   * 飞完把两个槽位的照片对调。done 在飞完、照片换好以后调用
   */
  swap(a: number, b: number, done: () => void): void {
    const A = this.slots[a];
    const B = this.slots[b];
    if (!A || !B || a === b) return done();
    this.flying = true;
    const scene = this.obj.group;
    const flyers = [A, B].map((s) => {
      s.group.updateWorldMatrix(true, true);
      const f = s.group.clone(true);
      scene.updateWorldMatrix(true, false);
      f.matrix.copy(scene.matrixWorld).invert().multiply(s.group.matrixWorld);
      f.matrix.decompose(f.position, f.quaternion, f.scale);
      scene.add(f);
      s.group.visible = false;
      return f;
    });
    const [fa, fb] = flyers;
    const from = [fa.position.clone(), fb.position.clone()];
    const rot = [fa.quaternion.clone(), fb.quaternion.clone()];
    const lift = inwardNormal(thetaAt(this.sCenter)).multiplyScalar(0.18);
    const t = { k: 0 };
    gsap.to(t, {
      k: 1,
      duration: 0.55,
      ease: 'power2.inOut',
      onUpdate: () => {
        const arc = Math.sin(t.k * Math.PI);
        fa.position.lerpVectors(from[0], from[1], t.k).addScaledVector(lift, arc).y += arc * 0.04;
        fb.position.lerpVectors(from[1], from[0], t.k).addScaledVector(lift, arc * 0.6).y -= arc * 0.03;
        fa.quaternion.slerpQuaternions(rot[0], rot[1], t.k);
        fb.quaternion.slerpQuaternions(rot[1], rot[0], t.k);
      },
      onComplete: () => {
        for (const f of flyers) f.removeFromParent();
        A.group.visible = true;
        B.group.visible = true;
        this.flying = false;
        done();
        this.kick(a, KICK_HOVER);
        this.kick(b, KICK_HOVER);
      },
    });
  }

  /**
   * 鼠标 / 手指在屏幕上划过 (x, y)，横着移动了 dx 像素：离得近的挂饰被拨一下
   */
  brush(x: number, y: number, dx: number): void {
    if (!this.charms.length || Math.abs(dx) < 1) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (const c of this.charms) {
      c.pivot.getWorldPosition(this.tmpV).project(this.camera);
      if (this.tmpV.z > 1) continue;
      const d = Math.hypot(((this.tmpV.x + 1) / 2) * w - x, ((1 - this.tmpV.y) / 2) * h - y);
      if (d > BRUSH_PX) continue;
      // 往手划的方向荡（本地 X 朝看墙的人的右手边，正角度往左荡，所以取反）
      c.vel += -Math.sign(dx) * Math.min(1, Math.abs(dx) / 25) * CHARM_KICK * (1 - d / BRUSH_PX);
    }
  }

  /** 每帧：晃动、绳子摆、星星月亮的亮度。visible = 现在看得到后墙（看不到就少算点） */
  update(dt: number, time: number, visible: boolean): void {
    const step = Math.min(dt, 0.05);
    for (const s of this.frames) {
      s.vel += (-SPRING * s.angle - DAMP * s.vel) * step;
      s.angle += s.vel * step;
      const idle = IDLE_SWAY * Math.sin(time * 1.1 + s.phase);
      qz.setFromAxisAngle(s.axis, s.angle + idle);
      s.group.quaternion.copy(s.baseQuat).multiply(qz);
    }
    if (!visible) return;
    for (const c of this.charms) {
      c.vel += (-CHARM_SPRING * c.angle - CHARM_DAMP * c.vel) * step;
      c.angle += c.vel * step;
      qz.setFromAxisAngle(c.axis, c.angle + 0.05 * Math.sin(time * 1.1 + c.phase));
      c.pivot.quaternion.copy(c.baseQuat).multiply(qz);
    }
    for (const r of this.ropes) this.shapeRope(r, Math.sin(time * 0.9 + r.phase) * ROPE_SWAY);
    // 星星月亮：点亮越多越亮；全部点亮时星星周围一圈微光，轻轻闪
    const lv = this.level.v;
    for (const m of this.charmMats) m.emissiveIntensity = 0.04 + 0.5 * lv;
    const all = Math.max(0, (lv - 0.97) / 0.03);
    this.haloMat.opacity = all * (0.55 + 0.25 * Math.sin(time * 2.2));
  }

  // ------------------------------------------------------------ 内部

  private slotView(
    group: THREE.Object3D,
    frameMats: THREE.MeshStandardMaterial[],
    photoMat: THREE.MeshStandardMaterial,
    aspect: number,
    glowMats: THREE.Material[],
    glowStd: THREE.MeshStandardMaterial[],
    hit: THREE.Object3D[],
    i: number,
  ): SlotView {
    const s: SlotView = {
      group,
      baseQuat: group.quaternion.clone(),
      frameMats,
      photoMat,
      aspect,
      glowMats,
      glowStd,
      axis: zAxis,
      hit,
      photo: -1,
      lit: false,
      angle: 0,
      vel: 0,
      phase: hash(i * 13 + 5) * Math.PI * 2,
      glow: { v: 0 },
    };
    this.applyGlow(s);
    return s;
  }

  private applyGlow(s: SlotView): void {
    const v = s.glow.v;
    for (const m of s.glowMats) m.opacity = v;
    for (const m of s.frameMats) m.emissiveIntensity = FRAME_GLOW * v;
    for (const m of s.glowStd) m.emissiveIntensity = GLOW_ON * v;
  }

  /** 照片面的材质：一直是彩色的，点不点亮都不变 */
  private photoMaterial(): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.62 });
  }

  private glowMaterial(): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color: PALETTE.warmLight,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }

  /** 正式模型：按部件名找槽位、星星月亮，换上会变的材质 */
  private adoptModel(model: THREE.Object3D): void {
    for (let i = 0; ; i++) {
      const n = String(i + 1).padStart(2, '0');
      const group = findPart(model, `photo_slot_${n}`);
      if (!group) break;
      const frame = findPart(group, `frame_${n}`);
      const photo = findPart(group, `photo_${n}`);
      const glow = findPart(group, `glow_${n}`);
      if (!photo) console.warn(`${TAG} 模型的 photo_slot_${n} 里没有 photo_${n}（照片面），这一格照片贴不上。`);
      const photoMat = this.photoMaterial();
      let aspect = 3 / 4;
      photo?.traverse((c) => {
        if (!(c instanceof THREE.Mesh)) return;
        c.material = photoMat;
        aspect = planeAspect(c);
      });
      // glow_XX：白边外面那一圈，点亮时自己发暖光（每个相框一份材质，各亮各的）
      const glowStd: THREE.MeshStandardMaterial[] = [];
      glow?.traverse((c) => {
        if (c instanceof THREE.Mesh && c.material instanceof THREE.MeshStandardMaterial) {
          const m = c.material.clone();
          m.emissive.set(PALETTE.warmLight);
          m.emissiveIntensity = 0;
          m.toneMapped = false;
          c.material = m;
          glowStd.push(m);
        }
      });
      const face = faceAxis(group, photo ?? frame ?? group);
      // 外圈很细（6 毫米），远看不明显：外圈外面再加一圈渐隐的柔光，跟着它一起亮（贴在相框上，不是灯）
      const haloMats: THREE.Material[] = [];
      if (glow) {
        const halo = this.frameHalo(group, glow, frame, face);
        if (halo) haloMats.push(halo.material as THREE.Material);
      }
      const hit = [frame, photo, glow].filter((o): o is THREE.Object3D => !!o);
      const v = this.slotView(group, [], photoMat, aspect, haloMats, glowStd, hit.length ? hit : [group], i);
      v.axis = AXES[face.idx];
      this.modelAxis = face.idx;
      this.frames.push(v);
      this.slots.push(v);
      this.anchors.push({ pos: group.position.clone(), quat: group.quaternion.clone() });
    }
    // 星星月亮：一点点自发光，点亮越多越亮
    const charms = findPart(model, 'charms');
    charms?.traverse((c) => {
      if (c instanceof THREE.Mesh && c.material instanceof THREE.MeshStandardMaterial) {
        c.material = c.material.clone();
        const m = c.material as THREE.MeshStandardMaterial;
        m.emissive.set(PALETTE.warmLight);
        if (!/thread/.test(c.name) && !/thread/.test(c.parent?.name ?? '')) this.charmMats.push(m);
      }
    });
    // 每颗挂饰 charm_XX 绕自己的原点（挂点）摆；模型里是一整块（只有 xxx_mesh）就不摆，
    // 不然整块会绕原点（房间中心）晃一大圈
    const pieces = charms?.children.filter((c) => !/_mesh$/.test(c.name)) ?? [];
    pieces.forEach((c, i) => {
      const shapes = new THREE.Box3();
      for (const k of c.children) if (!/thread/.test(k.name)) shapes.union(localBox(c, k));
      const center = shapes.isEmpty() ? new THREE.Vector3() : shapes.getCenter(new THREE.Vector3());
      let halo: THREE.Mesh | null = null;
      const star = c.children.find((k) => /_star/.test(k.name));
      if (star) {
        // 星星全亮时周围一圈微光：贴在星星后面
        const box = new THREE.Box3().setFromObject(star);
        const center = c.worldToLocal(box.getCenter(new THREE.Vector3()));
        halo = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.11), this.haloMat);
        // 平面默认朝本地 +Z；转到朝墙外那根轴
        halo.quaternion.setFromUnitVectors(zAxis, AXES[this.modelAxis]);
        halo.position.copy(center);
        halo.renderOrder = -1;
        c.add(halo);
      }
      this.charms.push({ pivot: c, center, axis: AXES[this.modelAxis], baseQuat: c.quaternion.clone(), phase: hash(i * 3 + 1) * 6, halo, angle: 0, vel: 0 });
    });
    console.info(`${TAG} 用正式模型的 ${this.slots.length} 个相框、${pieces.length} 个挂饰`);
  }

  /** glow_XX 外面一圈渐隐的柔光（中间空着，不盖照片和白边），挂在槽位下面，跟着相框晃 */
  private frameHalo(group: THREE.Object3D, glow: THREE.Object3D, frame: THREE.Object3D | null, face: Face): THREE.Mesh | null {
    const box = localBox(group, glow);
    if (box.isEmpty()) return null;
    // 软包墙面鼓出来，相框背后的空隙只有几毫米：光圈放在相框正面前面一点
    const fb = frame ? localBox(group, frame).union(box) : box;
    const n = face.idx;
    const front = face.sign > 0 ? fb.max.getComponent(n) + 0.0008 : fb.min.getComponent(n) - 0.0008;
    const [u, v] = [0, 1, 2].filter((k) => k !== n);
    const geo = ringGlowGeometry(box, u, v, n, front, HALO_PAD);
    const mat = new THREE.MeshBasicMaterial({
      color: PALETTE.warmLight,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const halo = new THREE.Mesh(geo, mat);
    halo.name = `${glow.name}_halo`;
    halo.raycast = () => {}; // 不挡鼠标
    group.add(halo);
    return halo;
  }

  /** 拉一根绳子：贴着弧形墙走，两头钉银色小钉 */
  private addRope(line: Line, r: number): void {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: '#E7E2D8', roughness: 0.95 }));
    mesh.name = `rope_${String(r + 1).padStart(2, '0')}`;
    const rope: RopeView = { line, mesh, phase: r * 1.7 };
    this.shapeRope(rope, 0);
    this.root.add(this.tag(mesh));
    const pinMat = new THREE.MeshStandardMaterial({ color: PALETTE.silver, roughness: 0.3, metalness: 0.85 });
    for (const x of [line.from, line.to]) {
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.009, 14, 10), pinMat);
      pin.position.copy(this.wallSpot(x, line.y, CORD_OUT));
      this.root.add(this.tag(pin));
    }
    this.ropes.push(rope);
  }

  /** 绳子的形状：两头钉死，中间往下垂；sway 让最低点左右挪一点（占绳长的比例） */
  private shapeRope(r: RopeView, sway: number): void {
    const { line } = r;
    const steps = 48;
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= steps; k++) {
      const u = k / steps;
      const x = line.from + (line.to - line.from) * (u + sway * Math.sin(Math.PI * u));
      const y = line.y - line.sag * 4 * u * (1 - u);
      pts.push(this.wallSpot(x, y, CORD_OUT));
    }
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps * 2, CORD_RADIUS, 5);
    r.mesh.geometry.dispose();
    r.mesh.geometry = geo;
  }

  /** 绳子上的装饰：白色四角星星或银白色弯月，用一小截线吊在绳子下面 */
  private addCharm(parent: THREE.Object3D, charm: Charm, line: Line): void {
    const y = line.y - line.sag * (1 - ((charm.x - (line.from + line.to) / 2) / ((line.to - line.from) / 2)) ** 2);
    const holder = this.wallHolder(charm.x, y, CORD_OUT);
    const pivot = new THREE.Group();
    holder.add(pivot);
    const isStar = charm.kind === 'star';
    if (!this.charmMats.length) {
      this.charmMats.push(
        new THREE.MeshStandardMaterial({ color: PALETTE.white, roughness: 0.4, emissive: PALETTE.warmLight, emissiveIntensity: 0.04 }),
        new THREE.MeshStandardMaterial({ color: '#DCE1EA', roughness: 0.35, metalness: 0.3, emissive: PALETTE.warmLight, emissiveIntensity: 0.04 }),
      );
    }
    const drop = 0.02 + hash(charm.x * 31) * 0.025;
    const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0008, drop, 4), new THREE.MeshStandardMaterial({ color: '#E7E2D8', roughness: 0.9 }));
    thread.position.y = -drop / 2;
    const shape = new THREE.Mesh(isStar ? starGeometry() : moonGeometry(), this.charmMats[isStar ? 0 : 1]);
    shape.scale.setScalar(isStar ? 0.034 : 0.04);
    shape.position.set(0, -drop - (isStar ? 0.014 : 0.016), -0.004);
    shape.rotation.z = isStar ? hash(charm.x * 7) * 0.6 - 0.3 : -0.35;
    pivot.add(thread, shape);
    let halo: THREE.Mesh | null = null;
    if (isStar) {
      halo = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.09), this.haloMat);
      halo.position.copy(shape.position).setZ(-0.006);
      halo.renderOrder = -1;
      pivot.add(halo);
    }
    parent.add(this.tag(holder));
    this.charms.push({ pivot, center: shape.position.clone(), axis: zAxis, baseQuat: pivot.quaternion.clone(), phase: hash(charm.x * 11) * 6, halo, angle: 0, vel: 0 });
  }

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

/** 模型里照片面的宽高比：取几何体最大的两个边长 */
function planeAspect(mesh: THREE.Mesh): number {
  mesh.geometry.computeBoundingBox();
  const s = mesh.geometry.boundingBox!.getSize(new THREE.Vector3()).multiply(mesh.scale);
  const dims = [s.x, s.y, s.z].sort((a, b) => b - a);
  // 竖着的照片面一般是 x 宽、y 高（或 z 高）；分不清时按 x / 另一边
  const w = s.x || dims[1];
  const h = s.y > s.z ? s.y : s.z;
  return w > 0 && h > 0 ? w / h : dims[0] / Math.max(dims[1], 1e-6);
}

/** 照片按相框比例裁切：只取中间一块，不拉伸。一张照片同一时间只挂在一个位置，所以直接改它的贴图 */
function coverCrop(tex: THREE.Texture, frameAspect: number, model: boolean): THREE.Texture {
  const img = tex.image as { width: number; height: number };
  const aspect = img.width / img.height;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  // 正式模型（glb）的 UV 是 v 朝下，贴图不能上下翻
  tex.flipY = !model;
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

const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];

/** 相框朝哪根本地轴：idx = 垂直于照片面的轴，sign = 朝房间里是正方向还是负方向 */
interface Face {
  idx: number;
  sign: number;
}

/** obj 在 group 自己坐标里的外框 */
function localBox(group: THREE.Object3D, obj: THREE.Object3D): THREE.Box3 {
  group.updateWorldMatrix(true, true);
  const inv = group.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  obj.traverse((c) => {
    if (!(c instanceof THREE.Mesh)) return;
    c.geometry.computeBoundingBox();
    box.union(c.geometry.boundingBox!.clone().applyMatrix4(inv.clone().multiply(c.matrixWorld)));
  });
  return box;
}

/**
 * 照片面最薄的那个方向 = 垂直于相框的轴（Blender 里是本地 Z，导出 glb 后变成 Y，这里不写死）；
 * 朝房间中心（世界原点）那边是“前面”
 */
function faceAxis(group: THREE.Object3D, plane: THREE.Object3D): Face {
  const size = localBox(group, plane).getSize(new THREE.Vector3());
  const idx = size.x <= size.y && size.x <= size.z ? 0 : size.y <= size.z ? 1 : 2;
  const dir = AXES[idx].clone().transformDirection(group.matrixWorld);
  const toRoom = group.getWorldPosition(new THREE.Vector3()).negate().setY(0);
  return { idx, sign: dir.dot(toRoom) >= 0 ? 1 : -1 };
}

/**
 * 矩形光圈（在 box 的 u、v 两根轴的平面上，第 n 根轴的值 = at）：
 * 里边贴着 box 最亮，往外 pad 米淡到 0（顶点颜色带透明度），中间空着
 */
function ringGlowGeometry(box: THREE.Box3, u: number, v: number, n: number, at: number, pad: number): THREE.BufferGeometry {
  const u0 = box.min.getComponent(u);
  const u1 = box.max.getComponent(u);
  const v0 = box.min.getComponent(v);
  const v1 = box.max.getComponent(v);
  const corners = (p: number) => [
    [u0 - p, v0 - p],
    [u1 + p, v0 - p],
    [u1 + p, v1 + p],
    [u0 - p, v1 + p],
  ];
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const pt = new THREE.Vector3();
  const push = (a: number, b: number, alpha: number) => {
    pt.setComponent(u, a).setComponent(v, b).setComponent(n, at);
    pos.push(pt.x, pt.y, pt.z);
    col.push(1, 1, 1, alpha);
  };
  for (const [a, b] of corners(0)) push(a, b, 1);
  for (const [a, b] of corners(pad)) push(a, b, 0);
  for (let k = 0; k < 4; k++) {
    const m = (k + 1) % 4;
    idx.push(k, m, 4 + m, k, 4 + m, 4 + k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  return g;
}

/** 圆形的柔光（星星全亮时周围那圈） */
function roundGlow(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** 四角星（和墙上的星星同一个形状，压扁成小小一片） */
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

/** 弯月：外面半个圆减去里面半个扁椭圆 */
let moonGeo: THREE.BufferGeometry | null = null;
function moonGeometry(): THREE.BufferGeometry {
  if (moonGeo) return moonGeo;
  const shape = new THREE.Shape();
  const N = 24;
  for (let k = 0; k <= N; k++) {
    const t = 1 - (2 * k) / N; // 从上到下
    const x = -Math.sqrt(1 - t * t) * 0.5;
    if (k === 0) shape.moveTo(x, t * 0.5);
    else shape.lineTo(x, t * 0.5);
  }
  for (let k = N - 1; k > 0; k--) {
    const t = 1 - (2 * k) / N; // 从下回到上
    shape.lineTo(-Math.sqrt(1 - t * t) * 0.18, t * 0.5);
  }
  moonGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 2 });
  return moonGeo;
}
