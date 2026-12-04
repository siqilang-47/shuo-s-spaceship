import gsap from 'gsap';
import * as THREE from 'three';
import { assetUrl, getContent } from '../../content/loadContent';
import { findParts } from '../../scene/models';
import type { PlacedObject } from '../../scene/shipRoom';
import { isStoryActive, onStoryActiveChange } from '../story';
import type { FocusModule } from '../types';
import { makeGlowMaterial, makePortalMaterial, type PortalColors } from './portal';
import type { Effect } from '../../state/sound';
import { playClose, playOpen } from './sfx';

/**
 * 隐藏彩蛋：左墙舷窗（物件 porthole）的传送门。
 *   平时  玻璃 window_glass 上是缓慢漂移的星空
 *   点它  亮绿色旋转漩涡从中心展开（openSeconds 秒），周围溢出绿光、照亮墙面，「嗡——」
 *   stayOpenSeconds 秒后、或者再点一下 → 收回星空
 * 舷窗悬停不发光、不显示名字，只变小手（objects.ts 的 secret），也不进按 D 的名字标签。
 * 黑化剧情进行中不响应（story 的 isStoryActive），剧情开始时开着的门会马上收回。
 * 参数在 public/content/easter.json；assets/easter/ 里放了 portal.mp4 / portal.png 就用它代替代码画的漩涡。
 */
const TAG = '[彩蛋]';
const ID = 'porthole';

interface PortholeConfig {
  enabled: boolean;
  openSeconds: number;
  stayOpenSeconds: number;
  closeSeconds: number;
  spinSpeed?: number;
  colors: PortalColors;
  glow: number;
  light: number;
  image: string;
  video: string;
  sound: string;
  volume: number;
}

const DEFAULTS: PortholeConfig = {
  enabled: true,
  openSeconds: 0.6,
  stayOpenSeconds: 6,
  closeSeconds: 0.5,
  spinSpeed: 1,
  colors: { core: '#eaffb0', swirl: '#46ff3c', deep: '#0a5a1c', glow: '#6dff5e' },
  glow: 1,
  light: 3,
  image: '',
  video: '',
  sound: '',
  volume: 0.7,
};

let portal: Portal | null = null;

function readConfig(): PortholeConfig {
  try {
    const c = (getContent().easter as { porthole?: Partial<PortholeConfig> } | null)?.porthole;
    return { ...DEFAULTS, ...c, colors: { ...DEFAULTS.colors, ...c?.colors } };
  } catch {
    return DEFAULTS;
  }
}

/** 素材文件在不在（网页服务器找不到时会返回网页本身，所以也看类型） */
async function exists(path: string): Promise<boolean> {
  if (!path) return false;
  try {
    const res = await fetch(assetUrl(path), { method: 'HEAD' });
    return res.ok && !(res.headers.get('content-type') ?? '').includes('text/html');
  } catch {
    return false;
  }
}

class Portal {
  private readonly mat: THREE.ShaderMaterial;
  private readonly glow: THREE.ShaderMaterial;
  private readonly light: THREE.PointLight;
  private readonly open = { value: 0 };
  private state: 'closed' | 'opening' | 'open' | 'closing' = 'closed';
  private timer = 0;
  private tween: gsap.core.Tween | null = null;
  private video: HTMLVideoElement | null = null;
  private videoFile = '';
  private soundFile: string | null = null;
  /** 正在放的开门声音（关门时停掉） */
  private sound: Effect | null = null;
  private readonly clock = new THREE.Clock();

  constructor(
    obj: PlacedObject,
    glass: THREE.Mesh[],
    private readonly cfg: PortholeConfig,
  ) {
    this.mat = makePortalMaterial(cfg.colors);
    this.mat.uniforms.uSpin.value = cfg.spinSpeed ?? 1;
    for (const m of glass) m.material = this.mat;

    // 玻璃在舷窗自己坐标里的中心和半径（舷窗的正面朝自己的 +Z，也就是朝房间里）
    const group = obj.group;
    group.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const m of glass) box.expandByObject(m);
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z) / 2;
    const center = group.worldToLocal(box.getCenter(new THREE.Vector3()));

    // 溢出的光晕：玻璃直径的 3 倍大，贴在玻璃前面一点
    const span = radius * 6;
    this.glow = makeGlowMaterial(cfg.colors.glow, (radius * 2) / span);
    this.glow.uniforms.uStrength.value = cfg.glow;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(span, span), this.glow);
    plane.position.copy(center).add(new THREE.Vector3(0, 0, 0.06));
    plane.raycast = () => {}; // 光晕不挡点击
    plane.renderOrder = 5;
    group.add(plane);

    // 照亮周围墙面的绿光（一直开着、亮度为 0，避免开关灯时整个场景重新编译卡一下）
    this.light = new THREE.PointLight(cfg.colors.glow, 0, 3, 1.6);
    this.light.position.copy(center).add(new THREE.Vector3(0, 0, 0.45));
    group.add(this.light);

    this.loop();
    void this.findAssets();
    onStoryActiveChange((on) => {
      if (on) this.close();
    });
  }

  /** 看看 assets/easter/ 里有没有放视频 / 图片 / 音效 */
  private async findAssets(): Promise<void> {
    const [video, image, sound] = await Promise.all([exists(this.cfg.video), exists(this.cfg.image), exists(this.cfg.sound)]);
    this.soundFile = sound ? this.cfg.sound : null;
    if (video) {
      this.videoFile = this.cfg.video;
      console.info(`${TAG} 传送门用视频 ${this.cfg.video}`);
    } else if (image) {
      new THREE.TextureLoader().load(assetUrl(this.cfg.image), (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = false; // glb 的 UV 是 v 朝下
        this.mat.uniforms.uMap.value = tex;
        this.mat.uniforms.uMode.value = 1;
        console.info(`${TAG} 传送门用图片 ${this.cfg.image}`);
      });
    }
  }

  /** 视频第一次开门时才加载（懒加载，不进进度条） */
  private startVideo(): void {
    if (!this.videoFile) return;
    if (!this.video) {
      const v = document.createElement('video');
      v.src = assetUrl(this.videoFile);
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      const tex = new THREE.VideoTexture(v);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false;
      this.mat.uniforms.uMap.value = tex;
      this.mat.uniforms.uMode.value = 2;
      this.video = v;
    }
    void this.video.play().catch(() => {});
  }

  private loop(): void {
    const tick = () => {
      const t = this.clock.getElapsedTime();
      this.mat.uniforms.uTime.value = t;
      this.glow.uniforms.uTime.value = t;
      const o = this.open.value;
      this.mat.uniforms.uOpen.value = o;
      this.glow.uniforms.uOpen.value = o;
      this.light.intensity = this.cfg.light * o * (0.85 + 0.15 * Math.sin(t * 4));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /** 点了舷窗 */
  tap(): void {
    if (!this.cfg.enabled || isStoryActive()) return;
    if (this.state === 'opening' || this.state === 'open') this.close();
    else this.openUp();
  }

  private openUp(): void {
    this.state = 'opening';
    this.startVideo();
    this.tween?.kill();
    this.tween = gsap.to(this.open, {
      value: 1,
      duration: this.cfg.openSeconds,
      ease: 'back.out(1.6)',
      onComplete: () => {
        if (this.state === 'opening') this.state = 'open';
      },
    });
    window.clearTimeout(this.timer);
    // 保底：声音放不出来（没文件、加载失败、浏览器不让放）就按 openSeconds + stayOpenSeconds 收回
    this.timer = window.setTimeout(() => this.close(), (this.cfg.openSeconds + this.cfg.stayOpenSeconds) * 1000);
    const fx = playOpen(this.soundFile, this.cfg.volume);
    this.sound = fx;
    if (!this.soundFile) return; // 代码合成的「嗡——」很短，还是按时间收回
    const startedAt = performance.now();
    void fx.done.then(() => {
      if (this.sound !== fx) return; // 已经被点着关掉 / 又重新开了
      this.sound = null;
      // 不到 1 秒就「结束」= 其实没放出来，交给上面的保底计时
      if (performance.now() - startedAt < 1000) return;
      // 音频放完：传送门跟着收回（音频自己有收尾，不再叠「呼」）
      this.close(false);
    });
  }

  /** 收回传送门；whoosh = 要不要放收回的「呼」 */
  close(whoosh = true): void {
    if (this.state === 'closed' || this.state === 'closing') return;
    this.state = 'closing';
    window.clearTimeout(this.timer);
    // 提前点着关掉：开门的声音一起停
    const fx = this.sound;
    this.sound = null;
    fx?.stop();
    if (whoosh) playClose(this.cfg.volume);
    this.tween?.kill();
    this.tween = gsap.to(this.open, {
      value: 0,
      duration: this.cfg.closeSeconds,
      ease: 'power2.in',
      onComplete: () => {
        this.state = 'closed';
        this.video?.pause();
      },
    });
  }
}

const module: FocusModule = {
  attach({ objects }) {
    try {
      const obj = objects.find((o) => o.def.id === ID);
      if (!obj?.model) return; // 没有舷窗模型就不做彩蛋（占位几何体没有玻璃）
      const glass: THREE.Mesh[] = [];
      for (const part of findParts(obj.model, 'window_glass')) {
        part.traverse((m) => {
          if ((m as THREE.Mesh).isMesh) glass.push(m as THREE.Mesh);
        });
      }
      if (!glass.length) {
        console.warn(`${TAG} 舷窗模型里没有 window_glass，传送门彩蛋没法做`);
        return;
      }
      portal = new Portal(obj, glass, readConfig());
    } catch (err) {
      console.error(`${TAG} 舷窗传送门没能准备好：`, err);
    }
  },
  tap() {
    portal?.tap();
  },
  // 舷窗是 noFocus：镜头不推近，不会走到 open / close
  open() {},
  close() {},
};

export default module;
