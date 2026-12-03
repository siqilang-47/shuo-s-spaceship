import * as THREE from 'three';
import { boxIn } from '../../scene/models';
import type { PlacedObject } from '../../scene/shipRoom';
import { musicLevel, playEffect, type Effect } from '../../state/sound';
import { currentDeck } from '../recordshop/deck';
import { PixelNotes } from './notes';
import { TvScreen, type ScreenFlags } from './screen';
import type { FrogSprite } from './sprite';

/**
 * 电视墙上的小蛙店长（左墙）：
 *   找屏幕  电视墙物件里所有名字以 screen_ 开头的部件（占位和正式模型都一样），每块一个 TvScreen
 *   平时    每块屏幕各自眨眼，节奏错开
 *   放唱片  唱片机在放歌时，小蛙换成第 3 帧，跟着节拍蹦；模型里有 speaker_cone_ 开头的喇叭，跟着音量前后弹
 *   点屏幕  随机说一条语音（不重复上一条），被点的那块上方飘出像素音符，其他屏幕的小蛙一起跳一下
 *   剧情    变红 / 雪花干扰 / 裂纹（0~1），见 setRed / setNoise / setCrack
 */

const TAG = '[小蛙电视]';
/** 节拍：比平均音量响多少算一拍、两拍至少隔多久（秒）；量不到音量时按固定速度（每秒 2 拍） */
const BEAT = { rise: 1.3, floor: 0.06, minGap: 0.28, maxGap: 0.9, fallback: 0.5 };
/** 跟着节拍蹦多高（小像素）、一蹦多久；被点时其他屏幕跳多高 */
const DANCE_HOP = { height: 3, seconds: 0.22 };
const CHEER_HOP = { height: 5, seconds: 0.42 };
/** 喇叭最多往外弹多少米 */
const CONE_PUSH = 0.008;

let current: FrogTvWall | null = null;
/** 飞船里的电视墙（还没建好或出错时是 null） */
export function currentTvWall(): FrogTvWall | null {
  return current;
}

interface Cone {
  obj: THREE.Object3D;
  base: THREE.Vector3;
  /** 在它父物体坐标里，“往房间里 1 米”是多长的一段 */
  dir: THREE.Vector3;
}

export interface FrogOptions {
  sprite: FrogSprite | null;
  voices: string[];
  speed: number;
  glow: number;
}

export class FrogTvWall {
  readonly screens: TvScreen[] = [];
  private readonly cones: Cone[] = [];
  private readonly notes: PixelNotes;
  private readonly raycaster = new THREE.Raycaster();
  private readonly flags: ScreenFlags = { red: 0, noise: false, crack: 0 };
  private lastVoice = -1;
  private talking: Effect | null = null;
  private talkingScreen: TvScreen | null = null;
  private avgLevel = 0;
  private coneLevel = 0;
  /** 这首歌最近最响到多少（喇叭按它换算：每首歌响度不一样，弹的幅度都差不多） */
  private peakLevel = 0.15;
  private sinceBeat = 0;
  private last = performance.now();
  private frame = 0;

  constructor(
    private readonly obj: PlacedObject,
    private readonly camera: THREE.Camera,
    private readonly opt: FrogOptions,
  ) {
    const root = obj.group;
    const found = topMost(root, /^screen_/i);
    found.forEach((part, i) => {
      const meshes: THREE.Mesh[] = [];
      part.traverse((c) => c instanceof THREE.Mesh && meshes.push(c));
      if (meshes.length === 0) return;
      // 屏幕所在的那台电视的“正面”（屏幕范围）：光晕和音符按它摆
      const box = boxIn(part, root);
      // 正式模型（glb）的屏幕贴图坐标上下和占位方块相反，画面要翻一下（!!obj.model）
      this.screens.push(new TvScreen(meshes, opt.sprite, opt.glow, box, root, opt.speed, 1000 + i * 7919, !!obj.model));
    });
    if (this.screens.length === 0) {
      console.warn(`${TAG} 电视墙里找不到名字以 screen_ 开头的屏幕，小蛙没地方住。模型里请把屏幕命名为 screen_01、screen_02…`);
    } else {
      console.info(`${TAG} 找到 ${this.screens.length} 块屏幕${obj.model ? '（正式模型）' : '（占位）'}`);
    }

    if (obj.model) {
      for (const cone of topMost(obj.model, /^speaker_cone_/i)) {
        const parent = cone.parent ?? root;
        root.updateMatrixWorld(true);
        const p0 = cone.getWorldPosition(new THREE.Vector3());
        const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
        const a = parent.worldToLocal(p0.clone());
        const b = parent.worldToLocal(p0.clone().add(forward));
        this.cones.push({ obj: cone, base: cone.position.clone(), dir: b.sub(a) });
      }
      if (this.cones.length) console.info(`${TAG} 找到 ${this.cones.length} 个喇叭（speaker_cone_），放唱片时会跟着弹`);
    }

    this.notes = new PixelNotes(root);
    current = this;

    const loop = (now: number) => {
      this.tick(Math.min(0.1, (now - this.last) / 1000));
      this.last = now;
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------ 剧情开关

  /** 屏幕变红（开 / 关） */
  setRed(on: boolean | number): void {
    this.flags.red = typeof on === 'number' ? Math.min(1, Math.max(0, on)) : on ? 1 : 0;
  }

  /** 屏幕雪花干扰（开 / 关） */
  setNoise(on: boolean): void {
    this.flags.noise = on;
  }

  /** 屏幕裂纹程度：0 = 没有，1 = 裂满 */
  setCrack(amount: number): void {
    this.flags.crack = Math.min(1, Math.max(0, Number(amount) || 0));
  }

  get state(): Readonly<ScreenFlags> {
    return { ...this.flags };
  }

  // ------------------------------------------------------------ 点击

  /** 屏幕上这一点是不是点在电视墙上 */
  hit(clientX: number, clientY: number): boolean {
    return this.pickPoint(clientX, clientY) !== null;
  }

  /** 点在电视墙的某个位置：离它最近的那块屏幕的小蛙说话 */
  tapAt(clientX: number, clientY: number): void {
    const p = this.pickPoint(clientX, clientY);
    let screen = this.screens[0];
    if (p) {
      let best = Infinity;
      for (const s of this.screens) {
        const d = s.center.distanceToSquared(p);
        if (d < best) {
          best = d;
          screen = s;
        }
      }
    }
    if (screen) this.talk(screen);
  }

  /** 说一条语音：随机挑，不和上一条重复 */
  private talk(screen: TvScreen): void {
    this.talking?.stop();
    this.talkingScreen?.setTalking(false);

    this.notes.burst(screen.top, 3);
    for (const s of this.screens) if (s !== screen) s.jump(CHEER_HOP.height, CHEER_HOP.seconds * (0.9 + Math.random() * 0.2));

    const n = this.opt.voices.length;
    if (n === 0) return;
    let i = Math.floor(Math.random() * n);
    if (n > 1 && i === this.lastVoice) i = (i + 1 + Math.floor(Math.random() * (n - 1))) % n;
    this.lastVoice = i;
    screen.setTalking(true);
    this.talkingScreen = screen;
    const effect = playEffect(this.opt.voices[i]);
    this.talking = effect;
    void effect.done.then(() => {
      if (this.talking !== effect) return;
      this.talking = null;
      screen.setTalking(false);
      this.talkingScreen = null;
    });
  }

  private pickPoint(clientX: number, clientY: number): THREE.Vector3 | null {
    const ndc = new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObject(this.obj.group, true)[0];
    return hit ? this.obj.group.worldToLocal(hit.point.clone()) : null;
  }

  // ------------------------------------------------------------ 每帧

  private tick(dt: number): void {
    const playing = currentDeck()?.state.status === 'playing';

    // 节拍：唱片在放时，音量突然变大 = 一拍
    let level = 0;
    if (playing) {
      const measured = musicLevel('record');
      this.sinceBeat += dt;
      let beat = false;
      if (measured === null) {
        level = 0.5;
        beat = this.sinceBeat >= BEAT.fallback / this.opt.speed;
      } else {
        level = measured;
        this.avgLevel += (level - this.avgLevel) * (1 - Math.exp(-dt / 0.5));
        beat =
          (this.sinceBeat >= BEAT.minGap && level > BEAT.floor && level > this.avgLevel * BEAT.rise) ||
          (this.sinceBeat >= BEAT.maxGap && level > BEAT.floor);
      }
      if (beat) {
        this.sinceBeat = 0;
        for (const s of this.screens) s.jump(DANCE_HOP.height, DANCE_HOP.seconds);
      }
    } else {
      this.avgLevel = 0;
      this.sinceBeat = 0;
    }

    // 喇叭：跟着音量前后弹（变大快、变小慢一点）
    const k = level > this.coneLevel ? 1 - Math.exp(-dt / 0.03) : 1 - Math.exp(-dt / 0.12);
    this.coneLevel += (level - this.coneLevel) * k;
    this.peakLevel = Math.max(level, this.peakLevel * Math.exp(-dt / 4), 0.05);
    const push = Math.min(1, this.coneLevel / this.peakLevel) * CONE_PUSH;
    for (const c of this.cones) c.obj.position.copy(c.base).addScaledVector(c.dir, push);

    for (const s of this.screens) s.update(dt, playing, this.flags);
    this.notes.update(dt);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.talking?.stop();
    for (const s of this.screens) s.dispose();
    if (current === this) current = null;
  }
}

/** 找出所有名字符合的物体；已经找到的物体里面的子物体不重复算（正式模型里网格常被放进「名字_mesh」子物体） */
function topMost(root: THREE.Object3D, re: RegExp): THREE.Object3D[] {
  const found: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (!re.test(o.name)) return;
    for (let p = o.parent; p; p = p.parent) if (found.includes(p)) return;
    found.push(o);
  });
  // 按名字排好（screen_01、screen_02…），节奏错开也每次一样
  return found.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
}
