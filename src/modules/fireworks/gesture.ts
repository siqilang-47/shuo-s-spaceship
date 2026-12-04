import type { HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { assetUrl } from '../../content/loadContent';

/**
 * 手势识别：摄像头 + MediaPipe Hands（HandLandmarker）。
 *
 * 文件全部从我们自己的网站加载（不连 Google / CDN，国内也能用）：
 *   public/vendor/mediapipe/wasm/            识别程序（wasm）
 *   public/vendor/mediapipe/hand_landmarker.task  手部模型
 * 识别程序的 JS 部分（npm 包 @mediapipe/tasks-vision）打包进网站，第一次选「手势」才下载。
 *
 * 只在这台设备上算：摄像头画面不上传、不录像。识别每秒最多跑 fps 次（默认 20），省电。
 *
 * 认出的姿势：
 *   fist    握拳（四个手指都弯着）
 *   open    张开（至少三个手指伸直）
 *   point   只伸食指
 *   victory 比耶 ✌（食指、中指伸直，无名指、小指弯着）
 *   other   别的 / 看不清
 * 最多同时认两只手（12/4），按左手 / 右手分开记，每只手的姿势要连续两次识别一样才算数（防抖），位置每次都更新。
 */
export type Pose = 'fist' | 'open' | 'point' | 'victory' | 'other';

export interface HandFrame {
  /** 这只手是哪只（'Left' / 'Right'，两只认成同一边时第二只加 '2'）；跨帧用它分清两只手 */
  id: string;
  /** null = 画面里没有手 */
  pose: Pose | null;
  /** 手掌中心（镜像后，0~1，左上角是 0,0） */
  palm: { x: number; y: number } | null;
  /** 食指指尖（镜像后，0~1） */
  tip: { x: number; y: number } | null;
  /** 21 个关键点（原始坐标，没镜像），缩略图上画点用 */
  landmarks: NormalizedLandmark[] | null;
}

export class GestureError extends Error {
  constructor(readonly kind: 'denied' | 'noCamera' | 'failed', message: string) {
    super(message);
  }
}

const TAG = '[烟花·手势]';
let landmarkerPromise: Promise<HandLandmarker> | null = null;

/** 读识别程序和模型（整个网页只读一次） */
function loadLandmarker(): Promise<HandLandmarker> {
  landmarkerPromise ??= (async () => {
    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
    const fileset = await FilesetResolver.forVisionTasks(assetUrl('vendor/mediapipe/wasm'));
    const make = (delegate: 'GPU' | 'CPU') =>
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: assetUrl('vendor/mediapipe/hand_landmarker.task'), delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    try {
      return await make('GPU');
    } catch (err) {
      console.info(`${TAG} 显卡模式用不了，换成 CPU 模式：`, err);
      return await make('CPU');
    }
  })();
  landmarkerPromise.catch(() => (landmarkerPromise = null)); // 失败了下次可以重试
  return landmarkerPromise;
}

async function openCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new GestureError('noCamera', '浏览器不支持摄像头（或者网址不是 https）');
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    });
  } catch (err) {
    const name = (err as DOMException)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new GestureError('denied', '用户没有允许摄像头');
    throw new GestureError('noCamera', `摄像头打不开：${name ?? err}`);
  }
}

export class GestureSession {
  private raf = 0;
  private lastRun = 0;
  /** 每只手上一次认出的姿势、确认过的姿势（防抖用） */
  private readonly poses = new Map<string, { last: Pose; stable: Pose | null }>();
  private stopped = false;

  private constructor(
    private readonly video: HTMLVideoElement,
    private readonly stream: MediaStream,
    private readonly landmarker: HandLandmarker,
    private readonly interval: number,
    private readonly onFrame: (hands: HandFrame[]) => void,
  ) {
    this.raf = requestAnimationFrame(this.tick);
  }

  /**
   * 打开摄像头、读模型（同时进行），都好了才开始识别。
   * isCancelled() 返回 true（比如等的时候用户退出了）就把摄像头关掉、不再继续。
   */
  static async start(
    video: HTMLVideoElement,
    fps: number,
    onFrame: (hands: HandFrame[]) => void,
    isCancelled: () => boolean,
  ): Promise<GestureSession | null> {
    const cam = openCamera();
    const lm = loadLandmarker();
    let stream: MediaStream;
    try {
      stream = await cam;
    } catch (err) {
      lm.catch(() => {});
      throw err;
    }
    const stop = () => stream.getTracks().forEach((t) => t.stop());
    let landmarker: HandLandmarker;
    try {
      landmarker = await lm;
    } catch (err) {
      stop();
      console.warn(`${TAG} 手势识别加载失败（检查 public/vendor/mediapipe/ 里的文件在不在）：`, err);
      throw new GestureError('failed', '模型加载失败');
    }
    if (isCancelled()) {
      stop();
      return null;
    }
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    try {
      await video.play();
    } catch (err) {
      console.warn(`${TAG} 摄像头画面放不出来：`, err);
    }
    if (isCancelled()) {
      stop();
      video.srcObject = null;
      return null;
    }
    return new GestureSession(video, stream, landmarker, 1000 / Math.max(1, fps), onFrame);
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    this.stream.getTracks().forEach((t) => t.stop());
    this.video.pause();
    this.video.srcObject = null;
  }

  private readonly tick = (now: number) => {
    if (this.stopped) return;
    this.raf = requestAnimationFrame(this.tick);
    if (now - this.lastRun < this.interval || this.video.readyState < 2) return;
    this.lastRun = now;
    let res: { landmarks?: NormalizedLandmark[][]; handedness?: { categoryName: string }[][] };
    try {
      res = this.landmarker.detectForVideo(this.video, now);
    } catch (err) {
      console.warn(`${TAG} 识别出错：`, err);
      return;
    }
    const aspect = (this.video.videoWidth || 4) / (this.video.videoHeight || 3);
    const hands: HandFrame[] = [];
    const seen = new Set<string>();
    (res.landmarks ?? []).forEach((lms, k) => {
      if (!lms || lms.length < 21) return;
      let id = res.handedness?.[k]?.[0]?.categoryName ?? `hand${k}`;
      if (seen.has(id)) id += '2';
      seen.add(id);
      const raw = classify(lms, aspect);
      const st = this.poses.get(id);
      const stable = st && st.last === raw ? raw : (st?.stable ?? null);
      this.poses.set(id, { last: raw, stable });
      const palmIdx = [0, 5, 9, 13, 17];
      const px = palmIdx.reduce((s, i) => s + lms[i].x, 0) / palmIdx.length;
      const py = palmIdx.reduce((s, i) => s + lms[i].y, 0) / palmIdx.length;
      hands.push({
        id,
        pose: stable ?? 'other',
        palm: { x: 1 - px, y: py },
        tip: { x: 1 - lms[8].x, y: lms[8].y },
        landmarks: lms,
      });
    });
    // 这一帧没出现的手：忘掉它的姿势（下次出现重新防抖）
    for (const id of [...this.poses.keys()]) if (!seen.has(id)) this.poses.delete(id);
    this.onFrame(hands);
  };
}

/** 看四个手指（食指、中指、无名指、小指）伸没伸直：指尖离手腕比第二个关节远得多 = 伸直 */
function classify(l: NormalizedLandmark[], aspect: number): Pose {
  const d = (a: number, b: number) => Math.hypot((l[a].x - l[b].x) * aspect, l[a].y - l[b].y);
  const ext = [
    [8, 6],
    [12, 10],
    [16, 14],
    [20, 18],
  ].map(([tip, pip]) => d(tip, 0) > d(pip, 0) * 1.12);
  const count = ext.filter(Boolean).length;
  if (count === 0) return 'fist';
  if (ext[0] && !ext[1] && !ext[2] && !ext[3]) return 'point';
  if (ext[0] && ext[1] && !ext[2] && !ext[3]) return 'victory';
  if (count >= 3) return 'open';
  return 'other';
}
