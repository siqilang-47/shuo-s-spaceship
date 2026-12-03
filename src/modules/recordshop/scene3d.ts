import gsap from 'gsap';
import * as THREE from 'three';
import { boxIn, findPart, pointsIn } from '../../scene/models';
import { ALBUM_SHELF, TURNTABLE } from '../../scene/objects';
import type { PlacedObject } from '../../scene/shipRoom';
import { PALETTE } from '../../scene/views';
import { TAG, spineColorFromCover, type Album } from './albums';

/**
 * 音乐买手店在 3D 场景里的部分：
 *   - （没有专辑柜模型时）占位专辑柜中间一层：按 albums.json 的顺序竖着排一排专辑，侧脊朝外；正在放的那张往外抽出来一点
 *   - 鼠标移到某张专辑的侧脊上：它从架子上抽出来、转过来把封面正面朝向你（showFront）
 *   - 黑胶唱片机：黑胶唱片（中间标签贴封面）会转，唱臂会抬起、落下
 *   - 拖专辑的时候唱片机发光，提示“放这里”
 * 位置和尺寸都来自 src/scene/objects.ts 里的 ALBUM_SHELF 和 TURNTABLE。
 * 唱片机换成正式模型、模型里有 platter（唱盘）/ tonearm（唱臂）部件时（docs/SCENE_SPEC.md 第 5 节）：
 *   黑胶放在模型的唱盘上、跟着唱盘一起转；唱臂用模型自己的，绕它的原点（转轴）转，代码不再画唱臂。
 *   模型里还有 record（黑胶）的话：用模型的黑胶一起转，代码只在它上面盖一张贴封面的圆标签。
 * 专辑柜换成正式模型（12/3 新左墙）、模型里有 album_01…album_12 时：
 *   不再生成侧脊，直接用模型里朝外立着的 12 张专辑；封面按 albums.json 前 12 条贴到 album_XX_cover 上。
 *   鼠标移上去 = 往前探出、放大预览；正在放的那张往前抽出一点；拖起来时柜子里那张先藏起来。
 *   模型里的 led_strip（台面下的灯带）放歌时稍微亮一点。
 */

/** 唱片转速：每秒转几圈（真实黑胶是 33⅓ 转/分钟 ≈ 0.56 圈/秒） */
const SPIN_SPEED = 0.56;
/** 唱臂动作：抬起多高（弧度）、每段动作多久（秒） */
const ARM_LIFT = 0.12;
const ARM_TIME = 0.55;
/** 正在放的那张专辑从架子上抽出来多少米 */
const PULL_OUT = 0.07;
/** 模型专辑柜：悬停预览时往前探多少米、抬高多少米、放大几倍；正在放的那张往前抽多少米 */
const PREVIEW = { out: 0.06, lift: 0.02, scale: 1.6, pull: 0.04, time: 0.28 };
/** 放歌时 LED 灯带亮多少倍 */
const LED_PLAYING = 1.8;
/** 转过来展示封面时：离架子前沿多远、抬高多少（米），动画多久（秒） */
const FRONT_OUT = 0.07;
const FRONT_LIFT = 0.05;
const FRONT_TIME = 0.35;

export type DropHint = 'off' | 'ready' | 'over';

export class RecordShop3D {
  private readonly shelf: PlacedObject;
  private readonly player: PlacedObject;
  /** 架子上的每张专辑：一个封套（侧脊方块 + 一侧贴封面） */
  private readonly sleeves: THREE.Object3D[] = [];
  /** 用的是模型专辑柜里的 12 张专辑（不是代码生成的侧脊）；每张原来的位置 */
  private modelAlbums = false;
  private readonly homes: THREE.Vector3[] = [];
  /** 模型里的黑胶（有就跟着转，代码画的黑胶藏起来） */
  private record: THREE.Object3D | null = null;
  /** 专辑柜灯带的材质和原来的亮度 */
  private readonly led: Array<{ mat: THREE.MeshStandardMaterial; base: number }> = [];
  private ledLevel = 1;
  private readonly sleeveX: number[] = [];
  private front = -1;
  private taken = -1;
  private readonly spinner = new THREE.Group();
  private vinyl: THREE.Object3D[] = [];
  private readonly labelMat: THREE.MeshStandardMaterial;
  private readonly armYaw = new THREE.Group();
  private readonly armLift = new THREE.Group();
  private readonly glowRing: THREE.Mesh;
  /** 唱臂歇着 / 落在唱片上时的转角，歇着时抬起多少 */
  private restYaw = 0;
  private playYaw = 0;
  private restLift = -ARM_LIFT * 0.3;
  /** 模型里的唱盘（跟着黑胶一起转；没有模型就是 null） */
  private platter: THREE.Object3D | null = null;
  private readonly covers = new Map<string, THREE.Texture>();
  private readonly raycaster = new THREE.Raycaster();
  private armTween: gsap.core.Timeline | null = null;
  private spinning = false;
  private speed = 0;
  private hint: DropHint = 'off';
  private pulled = -1;
  private last = performance.now();

  constructor(
    objects: PlacedObject[],
    private readonly camera: THREE.Camera,
    albums: Album[],
  ) {
    const find = (id: string) => {
      const o = objects.find((p) => p.def.id === id);
      if (!o) throw new Error(`objects.ts 里找不到「${id}」`);
      return o;
    };
    this.shelf = find('album-shelf');
    this.player = find('record-player');

    this.frameShelfWithPlayer();
    if (!this.useModelAlbums(albums)) this.buildSpines(albums);
    this.findLed();

    // ---- 唱片：黑胶 + 中间的封面标签 + 中心轴（一起转）
    const t = TURNTABLE;
    this.spinner.position.set(t.platter.x, t.platter.top, t.platter.z);
    const vinyl = new THREE.Mesh(
      new THREE.CylinderGeometry(t.discRadius, t.discRadius, 0.004, 72),
      [
        new THREE.MeshStandardMaterial({ color: PALETTE.catBlack, roughness: 0.5 }),
        new THREE.MeshStandardMaterial({ map: grooveTexture(), roughness: 0.32, metalness: 0.1 }),
        new THREE.MeshStandardMaterial({ color: PALETTE.catBlack }),
      ],
    );
    vinyl.position.y = 0.002;
    this.labelMat = new THREE.MeshStandardMaterial({ color: PALETTE.white, roughness: 0.7 });
    const label = new THREE.Mesh(new THREE.CircleGeometry(t.labelRadius, 48), this.labelMat);
    label.rotation.x = -Math.PI / 2;
    label.position.y = 0.0042;
    const spindle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, 0.018, 12),
      new THREE.MeshStandardMaterial({ color: PALETTE.silver, metalness: 0.8, roughness: 0.3 }),
    );
    spindle.position.y = 0.009;
    this.spinner.add(vinyl, label, spindle);
    this.vinyl = [vinyl, spindle];

    // ---- 拖专辑时的发光圈（暖白，套在唱片外面）
    this.glowRing = new THREE.Mesh(
      new THREE.RingGeometry(t.discRadius + 0.012, t.discRadius + 0.04, 72),
      new THREE.MeshBasicMaterial({
        color: PALETTE.warmLight,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.glowRing.rotation.x = -Math.PI / 2;
    this.glowRing.position.set(t.platter.x, t.platter.top + 0.006, t.platter.z);

    // ---- 唱臂：绕转轴左右摆（armYaw），再上下抬（armLift）
    const silver = new THREE.MeshStandardMaterial({ color: PALETTE.silver, metalness: 0.85, roughness: 0.28 });
    this.armYaw.position.set(t.pivot.x, t.pivot.top, t.pivot.z);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, t.armLength, 10), silver);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(0, 0.012, t.armLength / 2);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.012, 0.035), silver);
    head.position.set(0, 0.006, t.armLength);
    const weight = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.03, 16), silver);
    weight.rotation.x = Math.PI / 2;
    weight.position.set(0, 0.012, -0.035);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.02, 12), silver);
    post.position.y = 0.002;
    this.armLift.add(rod, head, weight);
    this.armYaw.add(post, this.armLift);
    // 唱臂歇着时搭在唱片外面的小支架上
    const rest = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.03, 8), silver);
    rest.position.set(t.pivot.x, t.pivot.top - 0.015, t.pivot.z + t.armLength * 0.85);

    const model = this.player.model;
    const tonearm = model ? findPart(model, 'tonearm') : null;
    this.platter = model ? findPart(model, 'platter') : null;
    this.record = model ? findPart(model, 'record') : null;
    const parts: THREE.Object3D[] = [this.spinner, this.glowRing];
    if (!tonearm) parts.push(this.armYaw, rest);
    for (const m of parts) {
      m.traverse((c) => (c.userData.objectId = 'record-player'));
      this.player.group.add(m);
    }

    let groove = t.grooveRadius;
    if (this.record) {
      groove *= this.fitToPlatter(this.record);
      // 模型自己带黑胶：代码画的黑胶和中心轴藏起来，只留贴封面的标签（贴在模型黑胶的顶面上）
      for (const v of this.vinyl) v.visible = false;
      this.spinner.position.y -= 0.0037; // 标签本来垫在代码黑胶（4 毫米厚）上面，现在直接贴模型黑胶
    } else if (this.platter) groove *= this.fitToPlatter(this.platter);
    if (tonearm) {
      this.useModelArm(tonearm, groove);
    } else {
      this.playYaw = stylusYaw({ x: t.pivot.x, z: t.pivot.z }, t.armLength, 0, this.spinner.position, groove);
      this.armYaw.rotation.y = 0;
      this.armLift.rotation.x = this.restLift; // 歇着时也微微抬起，不压在支架里
    }

    const loop = (now: number) => {
      this.tick(Math.min(0.1, (now - this.last) / 1000), now / 1000);
      this.last = now;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** 唱片开始转 / 停下（转速慢慢变化，像真的唱盘）；专辑柜的灯带跟着变亮 / 变回去 */
  setSpinning(on: boolean): void {
    this.spinning = on;
  }

  /** 唱臂：'play' 落到唱片上；'rest' 抬起来回到支架 */
  setArm(pose: 'play' | 'rest'): void {
    const yaw = pose === 'play' ? this.playYaw : this.restYaw;
    if (Math.abs(this.armYaw.rotation.y - yaw) < 1e-3 && this.armTween === null) return;
    this.armTween?.kill();
    const tl = gsap.timeline({ onComplete: () => (this.armTween = null) });
    tl.to(this.armLift.rotation, { x: -ARM_LIFT, duration: ARM_TIME * 0.5, ease: 'power2.out' })
      .to(this.armYaw.rotation, { y: yaw, duration: ARM_TIME, ease: 'power2.inOut' })
      .to(this.armLift.rotation, {
        x: pose === 'play' ? 0 : this.restLift,
        duration: ARM_TIME * 0.6,
        ease: 'power2.in',
      });
    this.armTween = tl;
  }

  /** 唱片中间的标签：贴上这张专辑的封面（null = 空白标签） */
  setLabel(album: Album | null): void {
    if (!album) {
      this.labelMat.map = null;
      this.labelMat.needsUpdate = true;
      return;
    }
    this.labelMat.map = this.coverTexture(album.coverUrl);
    this.labelMat.needsUpdate = true;
  }

  /** 把正在放的那张专辑从架子上抽出来一点（-1 = 全部推回去） */
  pullOut(index: number): void {
    if (index === this.pulled) return;
    const old = this.pulled;
    this.pulled = index;
    this.updatePose(old);
    this.updatePose(index);
  }

  /** 让这张专辑转过来、封面朝外（-1 = 放回去） */
  showFront(index: number): void {
    if (index === this.front) return;
    const old = this.front;
    this.front = index;
    this.updatePose(old);
    this.updatePose(index);
  }

  /** 拖起来的那张：架子上先藏起来（-1 = 放回来） */
  setTaken(index: number): void {
    if (this.sleeves[this.taken]) this.sleeves[this.taken].visible = true;
    this.taken = index;
    if (this.sleeves[index]) this.sleeves[index].visible = false;
  }

  /** 转过来的专辑头顶在屏幕上的位置（显示专辑名用） */
  frontLabelPoint(index: number): { x: number; y: number } | null {
    const S = ALBUM_SHELF;
    if (!this.sleeves[index]) return null;
    if (this.modelAlbums) {
      // 放大预览后的专辑最上沿再往上一点
      const g = this.sleeves[index];
      const box = new THREE.Box3().setFromObject(g);
      const top = new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y + PREVIEW.lift + 0.06, (box.min.z + box.max.z) / 2);
      top.project(this.camera);
      if (top.z > 1) return null;
      return { x: ((top.x + 1) / 2) * window.innerWidth, y: ((1 - top.y) / 2) * window.innerHeight };
    }
    const p = new THREE.Vector3(this.sleeveX[index], S.floor + FRONT_LIFT + S.height + 0.02, this.frontZ());
    this.shelf.group.updateMatrixWorld();
    p.applyMatrix4(this.shelf.group.matrixWorld).project(this.camera);
    if (p.z > 1) return null;
    return { x: ((p.x + 1) / 2) * window.innerWidth, y: ((1 - p.y) / 2) * window.innerHeight };
  }

  /** 拖专辑时的提示：'ready' 唱片机轻轻发光，'over' 拖到上面了（更亮） */
  setDropHint(h: DropHint): void {
    this.hint = h;
  }

  /** 屏幕上这一点是不是在唱片机上（放唱片、点唱片机暂停都用它；判断范围比机身稍大一点，好放） */
  isOverPlayer(clientX: number, clientY: number): boolean {
    const r = this.playerRect();
    return !!r && clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
  }

  /** 屏幕上这一点落在架子上哪张专辑上（侧脊，或已经转过来的封面；没有就是 -1） */
  spineAt(clientX: number, clientY: number): number {
    const ndc = new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObjects(this.sleeves.filter((g) => g.visible), true)[0];
    if (!hit) return -1;
    let o: THREE.Object3D | null = hit.object;
    while (o && o.userData.albumIndex === undefined) o = o.parent;
    return o ? (o.userData.albumIndex as number) : -1;
  }

  // ------------------------------------------------------------ 内部

  /**
   * 模型里有唱盘：黑胶放到唱盘顶面正中，大小跟着唱盘（比唱盘略小一圈）。
   * 返回黑胶比原来放大了几倍（唱针落点也跟着放大）。
   */
  private fitToPlatter(platter: THREE.Object3D): number {
    const t = TURNTABLE;
    const box = boxIn(platter, this.player.group);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const k = THREE.MathUtils.clamp((Math.min(size.x, size.z) / 2) * 0.96 / t.discRadius, 0.5, 2);
    this.spinner.position.set(center.x, box.max.y, center.z);
    this.spinner.scale.set(k, 1, k);
    this.glowRing.position.set(center.x, box.max.y + 0.006, center.z);
    this.glowRing.scale.set(k, k, 1);
    return k;
  }

  /**
   * 用模型自己的唱臂：转轴 = 唱臂部件的原点，唱针 = 离转轴最远的那个点。
   * 把唱臂挂到 armYaw（左右摆）→ armLift（上下抬）下面，动作和代码画的唱臂一样。
   */
  private useModelArm(tonearm: THREE.Object3D, groove: number): void {
    const g = this.player.group;
    g.updateMatrixWorld(true);
    const pivot = g.worldToLocal(tonearm.getWorldPosition(new THREE.Vector3()));
    let tip = pivot.clone();
    for (const p of pointsIn(tonearm, g)) {
      if (Math.hypot(p.x - pivot.x, p.z - pivot.z) > Math.hypot(tip.x - pivot.x, tip.z - pivot.z)) tip = p;
    }
    const length = Math.hypot(tip.x - pivot.x, tip.z - pivot.z);
    if (length < 0.02) {
      console.warn(`${TAG} 唱片机模型的 tonearm 原点好像不在转轴上（唱臂太短），唱臂可能转得不对`);
    }
    this.restYaw = Math.atan2(tip.x - pivot.x, tip.z - pivot.z);
    this.restLift = 0;
    this.playYaw = this.restYaw + stylusYaw(pivot, length, this.restYaw, this.spinner.position, groove);

    // armYaw 转到“唱臂朝向”，armLift 绕它的左右轴抬，里面再转回来，模型的唱臂原样挂在里面
    this.armYaw.clear();
    this.armLift.clear();
    this.armYaw.position.copy(pivot);
    this.armYaw.rotation.set(0, this.restYaw, 0);
    this.armLift.rotation.set(0, 0, 0);
    const inner = new THREE.Group();
    inner.rotation.y = -this.restYaw;
    this.armLift.add(inner);
    this.armYaw.add(this.armLift);
    g.add(this.armYaw);
    this.armYaw.updateMatrixWorld(true);
    inner.attach(tonearm);
  }

  /**
   * 点专辑柜时，镜头要把上面的唱片机也一起框进画面：
   * 把专辑柜的“范围”扩大到包含唱片机，镜头正对两者中间那段墙。
   */
  private frameShelfWithPlayer(): void {
    const s = this.shelf;
    const p = this.player;
    s.bounds.union(p.bounds);
    s.anchor.point.lerp(p.anchor.point, 0.5);
    s.anchor.normal.add(p.anchor.normal).normalize();
  }

  /**
   * 最上面一层：按 albums.json 的顺序竖着排一排专辑，侧脊朝外。专辑多了侧脊自动变薄，都放得下。
   * 每张是一个封套：侧脊方块（颜色见 albums.ts）+ 右侧面贴封面（平时被旁边的专辑挡住，转过来才看得到）。
   */
  private buildSpines(albums: Album[]): void {
    const S = ALBUM_SHELF;
    const n = albums.length;
    if (n === 0) return;
    const thick = Math.min(S.maxThickness, (S.innerWidth - S.gap * (n + 1)) / n);
    if (thick < 0.012) console.warn(`${TAG} 专辑太多了（${n} 张），侧脊会非常薄。可以考虑删掉几张。`);
    const total = n * thick + (n - 1) * S.gap;
    albums.forEach((album, i) => {
      const mat = new THREE.MeshStandardMaterial({ color: album.spineColor ?? PALETTE.navy, roughness: 0.62 });
      const sleeve = new THREE.Group();
      const spine = new THREE.Mesh(new THREE.BoxGeometry(thick, S.height, S.depth), mat);
      const cover = new THREE.Mesh(
        new THREE.PlaneGeometry(S.depth, S.height),
        new THREE.MeshStandardMaterial({ map: this.coverTexture(album.coverUrl), roughness: 0.55 }),
      );
      cover.rotation.y = Math.PI / 2; // 贴在右侧面；整张转 -90° 以后正好朝外、不左右颠倒
      cover.position.x = thick / 2 + 0.0008;
      sleeve.add(spine, cover);
      sleeve.userData.albumIndex = i;
      sleeve.traverse((c) => (c.userData.objectId = 'album-shelf'));
      this.sleeveX[i] = -total / 2 + thick / 2 + i * (thick + S.gap);
      this.shelf.group.add(sleeve);
      this.sleeves.push(sleeve);
      this.updatePose(i, true);
      if (!album.spineColor) {
        void spineColorFromCover(album.coverUrl).then((c) => {
          album.spineColor = c;
          mat.color.set(c);
        });
      }
    });
  }

  /**
   * 专辑柜模型里有 album_01…album_12：直接用它们，封面按 albums.json 的顺序贴上去（多于 12 张的不上柜）。
   * 返回 false = 模型里没有，改用代码生成的侧脊。
   */
  private useModelAlbums(albums: Album[]): boolean {
    const model = this.shelf.model;
    if (!model) return false;
    const slots: THREE.Object3D[] = [];
    for (let i = 1; ; i++) {
      const slot = findPart(model, `album_${String(i).padStart(2, '0')}`);
      if (!slot) break;
      slots.push(slot);
    }
    if (slots.length === 0) {
      console.warn(`${TAG} 专辑柜模型里没有 album_01…，专辑改用程序生成的侧脊`);
      return false;
    }
    if (albums.length > slots.length) {
      console.warn(`${TAG} albums.json 有 ${albums.length} 张，专辑柜只有 ${slots.length} 个位置：后面 ${albums.length - slots.length} 张不上柜`);
    } else if (albums.length < slots.length) {
      console.warn(`${TAG} albums.json 只有 ${albums.length} 张，专辑柜有 ${slots.length} 个位置：空着的位置藏起来`);
    }
    this.modelAlbums = true;
    slots.forEach((slot, i) => {
      const album = albums[i];
      if (!album) {
        slot.visible = false;
        return;
      }
      const cover = findPart(slot, `album_${String(i + 1).padStart(2, '0')}_cover`);
      if (cover) {
        const mat = new THREE.MeshStandardMaterial({ map: this.coverTexture(album.coverUrl, false), roughness: 0.55 });
        cover.traverse((c) => {
          if (c instanceof THREE.Mesh) c.material = mat;
        });
      } else {
        console.warn(`${TAG} 专辑柜模型里找不到 album_${String(i + 1).padStart(2, '0')}_cover，这张专辑没有封面`);
      }
      slot.userData.albumIndex = i;
      this.homes[i] = slot.position.clone();
      this.sleeves[i] = slot;
    });
    return true;
  }

  /** 专辑柜模型里的灯带（led_strip）：放歌时稍微亮一点 */
  private findLed(): void {
    const strip = this.shelf.model ? findPart(this.shelf.model, 'led_strip') : null;
    strip?.traverse((c) => {
      if (!(c instanceof THREE.Mesh)) return;
      for (const m of [c.material].flat() as THREE.MeshStandardMaterial[]) {
        if (!m.emissive) continue;
        // 模型里灯带没写发光强度时，给它一个暖白的底
        if (m.emissive.getHex() === 0) m.emissive.set(PALETTE.warmLight);
        this.led.push({ mat: m, base: Math.max(0.6, m.emissiveIntensity) });
      }
    });
  }

  /** 专辑转过来展示封面时，离墙多远（架子前沿再往外一点） */
  private frontZ(): number {
    return this.shelf.def.size.d + FRONT_OUT;
  }

  /** 按现在的状态（在架子上 / 正在放所以抽出来一点 / 转过来展示封面）把这张专辑挪过去 */
  private updatePose(i: number, instant = false): void {
    const g = this.sleeves[i];
    if (!g) return;
    if (this.modelAlbums) {
      // 模型专辑：悬停 = 往前探出、放大预览；正在放 = 往前抽出一点
      const home = this.homes[i];
      const front = i === this.front;
      const pos = home.clone();
      if (front) pos.add(new THREE.Vector3(0, PREVIEW.lift, PREVIEW.out));
      else if (i === this.pulled) pos.z += PREVIEW.pull;
      const k = front ? PREVIEW.scale : 1;
      gsap.killTweensOf([g.position, g.scale]);
      gsap.to(g.position, { x: pos.x, y: pos.y, z: pos.z, duration: PREVIEW.time, ease: front ? 'back.out(1.6)' : 'power2.out' });
      gsap.to(g.scale, { x: k, y: k, z: k, duration: PREVIEW.time, ease: front ? 'back.out(1.6)' : 'power2.out' });
      return;
    }
    const S = ALBUM_SHELF;
    const home = { x: this.sleeveX[i], y: S.floor + S.height / 2, z: S.back + S.depth / 2, r: 0 };
    const pose =
      i === this.front
        ? { x: home.x, y: home.y + FRONT_LIFT, z: this.frontZ(), r: -Math.PI / 2 }
        : i === this.pulled
          ? { ...home, z: home.z + PULL_OUT }
          : home;
    gsap.killTweensOf([g.position, g.rotation]);
    if (instant) {
      g.position.set(pose.x, pose.y, pose.z);
      g.rotation.y = pose.r;
      return;
    }
    const turning = Math.abs(g.rotation.y - pose.r) > 1e-3;
    if (!turning) {
      gsap.to(g.position, { ...pose, duration: 0.4, ease: 'power2.out' });
      return;
    }
    // 先抽出来（或先转回去），再转身（或再推回去），不会和旁边的专辑打架
    const out = pose.r !== 0;
    const tl = gsap.timeline();
    if (out) {
      tl.to(g.position, { z: pose.z, duration: FRONT_TIME * 0.45, ease: 'power2.out' }).to(g.rotation, { y: pose.r, duration: FRONT_TIME, ease: 'back.out(1.4)' }, '<0.05').to(g.position, { y: pose.y, duration: FRONT_TIME, ease: 'power2.out' }, '<');
    } else {
      tl.to(g.rotation, { y: 0, duration: FRONT_TIME * 0.7, ease: 'power2.inOut' }).to(g.position, { y: pose.y, duration: FRONT_TIME * 0.7 }, '<').to(g.position, { z: pose.z, duration: FRONT_TIME * 0.6, ease: 'power2.inOut' });
    }
  }

  /** 封面贴图。flipY = false：贴到模型（glb）的部件上时用（glb 的贴图坐标上下和代码画的平面相反） */
  private coverTexture(url: string, flipY = true): THREE.Texture {
    const key = `${flipY ? '' : 'glb:'}${url}`;
    let tex = this.covers.get(key);
    if (!tex) {
      tex = new THREE.TextureLoader().load(url, undefined, undefined, () => console.warn(`${TAG} 读不到封面：${url}`));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.flipY = flipY;
      this.covers.set(key, tex);
    }
    return tex;
  }

  /** 唱片机机身（连唱臂）在屏幕上占的范围，四周多留 24 像素 */
  private playerRect(): { left: number; right: number; top: number; bottom: number } | null {
    const b = TURNTABLE.body;
    const local = this.player.model
      ? boxIn(this.player.model, this.player.group)
      : new THREE.Box3(new THREE.Vector3(-b.w / 2, 0, 0), new THREE.Vector3(b.w / 2, b.h + 0.06, b.d));
    local.max.y += 0.03;
    this.player.group.updateMatrixWorld();
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? local.max.x : local.min.x, i & 2 ? local.max.y : local.min.y, i & 4 ? local.max.z : local.min.z);
      v.applyMatrix4(this.player.group.matrixWorld).project(this.camera);
      if (v.z > 1) return null; // 在镜头后面
      const x = ((v.x + 1) / 2) * window.innerWidth;
      const y = ((1 - v.y) / 2) * window.innerHeight;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    const pad = 24;
    return { left: left - pad, right: right + pad, top: top - pad, bottom: bottom + pad };
  }

  private tick(dt: number, time: number): void {
    // 转速慢慢加快 / 慢慢停下
    const target = this.spinning ? SPIN_SPEED * Math.PI * 2 : 0;
    this.speed += (target - this.speed) * Math.min(1, dt * 2.2);
    if (Math.abs(this.speed) > 1e-3) {
      this.spinner.rotation.y -= this.speed * dt;
      if (this.platter) this.platter.rotation.y -= this.speed * dt;
      if (this.record) this.record.rotation.y -= this.speed * dt;
    }
    // 专辑柜灯带：放歌时慢慢亮起来，停了慢慢变回去
    if (this.led.length) {
      const want = this.spinning ? LED_PLAYING : 1;
      this.ledLevel += (want - this.ledLevel) * Math.min(1, dt * 2);
      for (const l of this.led) l.mat.emissiveIntensity = l.base * this.ledLevel;
    }

    // 发光圈：准备放时一呼一吸，拖到上面时最亮
    const mat = this.glowRing.material as THREE.MeshBasicMaterial;
    const want = this.hint === 'over' ? 0.95 : this.hint === 'ready' ? 0.35 + 0.25 * Math.sin(time * 4) : 0;
    mat.opacity += (want - mat.opacity) * Math.min(1, dt * 10);
    this.glowRing.visible = mat.opacity > 0.01;
  }
}

/**
 * 唱臂要从歇着的角度（rest）再转多少，唱针才刚好落在唱片的纹路上。
 * 角度的算法：唱针在 转轴 + 臂长 × (sin a, cos a)。
 */
function stylusYaw(
  pivot: { x: number; z: number },
  armLength: number,
  rest: number,
  disc: { x: number; z: number },
  groove: number,
): number {
  const cx = disc.x - pivot.x;
  const cz = disc.z - pivot.z;
  // 从歇着的角度往唱片那边慢慢转，找到唱针离唱片中心刚好 groove 的角度
  const toDisc = Math.atan2(cx, cz) - rest;
  const dir = Math.sign(Math.atan2(Math.sin(toDisc), Math.cos(toDisc))) || -1;
  let best = 0;
  let bestErr = Infinity;
  for (let a = 0; Math.abs(a) < Math.PI; a += dir * 0.002) {
    const d = Math.hypot(Math.sin(rest + a) * armLength - cx, Math.cos(rest + a) * armLength - cz);
    const err = Math.abs(d - groove);
    if (err < bestErr) {
      bestErr = err;
      best = a;
    }
    if (d < groove - 0.02) break; // 已经转过头了
  }
  return best;
}

/** 黑胶的一圈圈纹路（画在一张小图上贴到唱片顶面） */
function grooveTexture(): THREE.Texture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#121216';
  g.fillRect(0, 0, size, size);
  const mid = size / 2;
  for (let r = mid * 0.36; r < mid * 0.98; r += 2.2) {
    g.strokeStyle = `rgba(255,255,255,${0.025 + Math.random() * 0.035})`;
    g.lineWidth = 1;
    g.beginPath();
    g.arc(mid, mid, r, 0, Math.PI * 2);
    g.stroke();
  }
  // 两道亮一点的光泽
  const shine = g.createConicGradient(0, mid, mid);
  shine.addColorStop(0, 'rgba(255,255,255,0)');
  shine.addColorStop(0.1, 'rgba(255,255,255,0.07)');
  shine.addColorStop(0.2, 'rgba(255,255,255,0)');
  shine.addColorStop(0.5, 'rgba(255,255,255,0)');
  shine.addColorStop(0.6, 'rgba(255,255,255,0.07)');
  shine.addColorStop(0.7, 'rgba(255,255,255,0)');
  shine.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = shine;
  g.beginPath();
  g.arc(mid, mid, mid * 0.98, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
