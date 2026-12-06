import './state/save'; // 必须第一个：先读存档（?reset=1 也在这里处理），再让各模块初始化
import '@fontsource/gochi-hand/400.css';
import './style.css';
import './intro/intro.css';
import { unlockAudio } from './audio';
import { assetUrl, getContent, loadAllContent } from './content/loadContent';
import { prefersReducedMotion } from './intro/cover';
import { maybeSimulateSlowLoad } from './intro/debug';
import { IntroView, preloadLoadingArt } from './intro/introView';
import { WINDOW_ZOOM } from './intro/layout';
import { LoadingView } from './intro/loadingView';
import { attachCat } from './modules/cat';
import { attachRecordshop } from './modules/recordshop';
import { MODULES, OBJECT_MODULES } from './modules/registry';
import { FocusController } from './scene/focus';
import { beaconIds, isObjectAllowed, onInteractionChange, ship as shipControl } from './scene/interaction';
import { getLoadProgress, waitForLoads } from './scene/loading';
import { Parallax } from './scene/parallax';
import { Picker } from './scene/picking';
import { loadObjectModels } from './scene/models';
import { loadRoomTextures } from './scene/roomTextures';
import { createShipRoom, type ShipRoom } from './scene/shipRoom';
import { Stage } from './scene/stage';
import { ViewController, type TurnDir } from './scene/viewController';
import { MOBILE_CAMERA, VIEWS } from './scene/views';
import { attachTouchCamera } from './scene/touchCamera';
import { mountMobileCamDebug } from './scene/mobileCamDebug';
import { maybeShowLandscapeHint } from './ui/landscapeHint';
import { isReturning, markVisited } from './state/save';
import { startBgm } from './state/sound';
import { FocusUi } from './ui/focusUi';
import { ObjectLabels } from './ui/objectLabels';
import * as ui from './ui/screens';
import { mountResetButton } from './ui/resetButton';
import { mountAchievements } from './modules/achievements';
import { preloadDecor } from './modules/decor/config';
import { mountSaveViewer } from './ui/saveViewer';
import { mountSoundToggle } from './ui/soundToggle';

/**
 * 网站入口。整个网站只有三个状态：
 *   intro（开场） → loading（加载） → ship（飞船主场景）
 */
type AppState = 'intro' | 'loading' | 'ship';

let state: AppState = 'intro';

const stage = new Stage(document.querySelector<HTMLElement>('#stage')!);
const parallax = new Parallax();
const views = new ViewController(stage.camera, parallax);
const labels = new ObjectLabels();
const focusUi = new FocusUi();
const focus = new FocusController(stage.camera, views, focusUi);
let ship: ShipRoom | null = null;
let picker: Picker | null = null;
stage.onFrame((dt, elapsed) => {
  if (state !== 'ship') return;
  views.update(dt); // 转身 + 视差 + 窗口缩放时自动调整视野（聚焦时暂停）
  ship?.update(elapsed); // 窗外星星闪烁
  labels.update(stage.camera); // 物件名字标签跟着画面走
  updateHover();
});

// 一打开网页就开始读 content/*.json（走 LoadingManager，进度条会算进去）
maybeSimulateSlowLoad();
let contentDone = false;
let loadsDone = false;
const contentReady = loadAllContent();
// 飞船贴图的路径写在 content/room.json 里，内容读完马上开始下载（同样算进进度条）
const texturesReady = loadRoomTextures(contentReady);
// 物件的正式模型（public/assets/models/<id>.glb，没有的就用占位几何体），也算进进度条
const modelsReady = loadObjectModels();
// 墙上 / 地上装饰的图片（decor.json）：先下好，进飞船时相框大小已经按图片比例算好
const decorReady = preloadDecor(contentReady);
void contentReady
  .catch((err) => {
    // 正常情况下不会走到这里；万一走到，也只提示、不白屏
    console.error('[内容配置] 读取内容时出现意外错误：', err);
  })
  .then(() => Promise.all([texturesReady, modelsReady, decorReady]))
  .finally(() => (contentDone = true));

mountSaveViewer(); // ?debug=1 调试面板里的「查看存档」
const intro = new IntroView();
const loading = new LoadingView();
void intro.show();
// 开场页显示期间，后台把加载页的三张图准备好
const loadingArtReady = preloadLoadingArt();

intro.onActivate((skip) => {
  if (state !== 'intro') return;
  unlockAudio(); // 这次点击同时解锁浏览器声音
  void parallax.requestGyroPermission(); // iOS 陀螺仪权限（飞船里用），拿不到就算了
  void enterLoading(skip);
});

// 老玩家（存档里进过飞船）：开场右下角显示「继续旅程 →」，点了跳过推进圆窗动画。
// 第一次来的人、刚点过「重新开始」的人不显示。文字和开关在 public/content/save.json 的 continueJourney
void contentReady.then(() => {
  if (!isReturning() || state !== 'intro') return;
  let cfg: { enabled?: unknown; label?: unknown } | undefined;
  try {
    cfg = (getContent().save as { continueJourney?: typeof cfg } | null)?.continueJourney;
  } catch {
    cfg = undefined;
  }
  if (cfg?.enabled === false) return;
  intro.showContinue(typeof cfg?.label === 'string' && cfg.label.trim() ? cfg.label : '继续旅程 →');
});

async function enterLoading(skip = false): Promise<void> {
  state = 'loading';
  // LoadingManager 的“全部完成”要从这一刻开始等
  void waitForLoads().then(() => (loadsDone = true));

  // 推进圆窗，结束时满屏暖光（减少动态效果时直接淡出）；「继续旅程」直接淡出
  await (skip ? intro.playSkip() : intro.playEnter());
  await loadingArtReady; // 一般早就下好了

  loading.mount();
  const fadeIn = prefersReducedMotion() ? WINDOW_ZOOM.reducedFade : WINDOW_ZOOM.loadingFadeIn;
  await document
    .querySelector('#loading')!
    .animate([{ opacity: 0 }, { opacity: 1 }], { duration: fadeIn * 1000, easing: 'ease-out' }).finished;
  intro.hide();

  await loading.run({
    progress: getLoadProgress,
    done: () => contentDone && loadsDone,
  });

  enterShip();
  await loading.fadeOut();
}

function enterShip(): void {
  // 飞船场景先在加载页下面准备好，加载页淡出时就露出来（默认前视角）
  state = 'ship';
  ship = createShipRoom(stage.renderer);
  stage.scene = ship.scene;
  views.setContent(ship.viewContent);
  views.place();
  attachRecordshop(ship.objects, stage.camera); // 唱片架摆专辑、唱片机装唱片和唱臂（歌在任何视角都能继续放）
  attachCat(ship.objects, stage.camera); // 拼出黑猫、给保险柜装上柜门
  // 其他模块（照片墙，以后的烟花、吧台……）在 attach() 里自己往场景里加东西，main.ts 不用再改
  for (const [name, mod] of Object.entries(MODULES)) {
    try {
      mod.attach?.({ objects: ship.objects, camera: stage.camera });
    } catch (err) {
      console.error(`[模块] ${name} 准备场景时出错了，这个模块可能用不了：`, err);
    }
  }
  labels.build(ship.objects);
  picker = new Picker(stage.camera, ship.objects);
  connectShipControl();
  ui.initViewIndicator(
    VIEWS.map((v) => v.label),
    (i) => {
      if (state === 'ship' && !turnHeld) void views.turnTo(VIEWS[i].id);
    },
  );
  ui.setViewIndicator(views.index, VIEWS[views.index].label);
  ui.showShipUi();
  mountSoundToggle(); // 右上角小喇叭：静音 / 恢复
  mountResetButton(); // 小喇叭左边：「重新开始」（清空存档回到开场）
  mountAchievements(); // 再左边：成就（四角星按钮、解锁提示、十个全解锁后的信）
  maybeShowLandscapeHint(views.mobile); // 手机竖屏第一次进来：底部「横屏体验更好」（只出现一次）
  mountMobileCamDebug(views, ship.objects, stage.camera); // ?debug=1 面板「手机视角」滑块
  markVisited(); // 存档记下「来过」，下次开场显示「继续旅程 →」
  startBackgroundMusic();
}

/** 登船后放背景音乐（public/content/audio.json 的 bgm；没填就不放），2 秒淡入、循环 */
function startBackgroundMusic(): void {
  let bgm: { src?: unknown; volume?: unknown } | undefined;
  try {
    bgm = (getContent().audio as { bgm?: typeof bgm } | null)?.bgm;
  } catch {
    bgm = undefined;
  }
  if (typeof bgm?.src !== 'string' || !bgm.src.trim()) {
    console.info('[声音] audio.json 里还没有背景音乐（bgm.src 是空的），先不放。');
    return;
  }
  startBgm(assetUrl(bgm.src), typeof bgm.volume === 'number' ? bgm.volume : 0.35);
}

/**
 * 剧情（src/modules/story）要用的飞船操作：转视角、退出推近、推近某个物件；
 * 以及「只开放某个物件」和「一直发光」开关变了以后马上生效（scene/interaction.ts）
 */
function connectShipControl(): void {
  shipControl.turnTo = (wall) => views.turnTo(wall);
  shipControl.currentWall = () => views.current.id;
  shipControl.focusedObject = () => (focus.phase === 'idle' ? null : focus.currentObjectId);
  shipControl.exitFocus = () => {
    focus.back();
    return new Promise((resolve) => {
      const wait = () => (focus.phase === 'idle' ? resolve() : requestAnimationFrame(wait));
      wait();
    });
  };
  shipControl.canInteract = canInteract;
  shipControl.holdTurn = (on) => (turnHeld = on);
  shipControl.focusObject = (id) => {
    const obj = ship?.objects.find((o) => o.def.id === id);
    return !!obj && focus.enter(obj);
  };
  onInteractionChange(() => {
    picker?.setBeacons(beaconIds());
    const hovered = picker?.hoveredObject;
    if (hovered && !isObjectAllowed(hovered.def.id)) picker?.setHover(null);
  });
  picker?.setBeacons(beaconIds());
}

/** 拾取物件：只认当前墙上能点、而且现在没被禁用的（剧情里会只开放某一个） */
function pickAt(x: number, y: number) {
  const obj = picker?.pick(x, y, views.current.id) ?? null;
  return obj && isObjectAllowed(obj.def.id) ? obj : null;
}

/** 点击用：手机上没点中时，屏幕上很小的物件（电话这类）点击范围放大一圈（views.ts 的 MOBILE_CAMERA） */
function tapAt(x: number, y: number) {
  const obj = pickAt(x, y);
  if (obj || !views.mobile || !picker) return obj;
  return picker.pickNear(x, y, views.current.id, MOBILE_CAMERA.smallTarget, MOBILE_CAMERA.hitPadding, (o) =>
    isObjectAllowed(o.def.id),
  );
}

// 切换视角：屏幕两侧的箭头按钮，或键盘 ← →
views.onChange((i) => ui.setViewIndicator(i, VIEWS[i].label));
/** 照片墙按住相框时暂停转视角（interaction.ts 的 ship.holdTurn） */
let turnHeld = false;
const turn = (dir: TurnDir) => {
  if (state === 'ship' && !turnHeld) views.turn(dir);
};
ui.onArrow(turn);
window.addEventListener('keydown', (e) => {
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return; // 按住不放不连转
  if (e.key === 'ArrowRight') turn('right');
  else if (e.key === 'ArrowLeft') turn('left');
  else if ((e.key === 'd' || e.key === 'D') && state === 'ship') labels.toggle(); // 调试：显示/隐藏物件名字
  else if (e.key === 'Escape') focus.back(); // 聚焦时返回飞船
});

// ---------------------------------------------------------- 物件：悬停 + 点击
// 只有平时（没在转身、没在聚焦）才能悬停和点击，而且只认当前朝向那面墙上的物件
const canInteract = () => state === 'ship' && picker !== null && focus.phase === 'idle' && !views.isTurning;

// 鼠标位置记下来，每帧重新判断一次（这样转完身、退回来之后，光标下的物件也会马上亮）
let mouse: { x: number; y: number } | null = null;
const stageEl = document.querySelector<HTMLElement>('#stage')!;
stageEl.addEventListener('pointermove', (e) => {
  mouse = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null;
});
stageEl.addEventListener('pointerleave', () => (mouse = null));

function updateHover(): void {
  let obj = canInteract() && mouse ? pickAt(mouse.x, mouse.y) : null;
  if (obj?.def.ownPointer) obj = null; // 照片墙：悬停效果由模块自己做

  // 隐藏彩蛋（舷窗）：不发光、不显示名字，只把鼠标变成小手
  picker?.setHover(obj?.def.secret ? null : obj);
  if (obj && mouse) focusUi.showHover(obj.def.secret || obj.def.noLabel ? '' : obj.def.name, mouse.x, mouse.y);
  else if (focus.phase === 'idle') focusUi.hideHover();
}

stageEl.addEventListener('click', (e) => {
  if (!canInteract()) return;
  const obj = tapAt(e.clientX, e.clientY);
  if (!obj || obj.def.ownPointer) return; // 照片墙的点击由模块自己处理
  // 标了 noFocus 的物件（小蛙店长、以后的黑猫）：镜头不动，直接让模块原地反应
  if (obj.def.noFocus) {
    OBJECT_MODULES[obj.def.id]?.tap?.(obj.def.id);
    return;
  }
  picker!.setHover(null);
  focus.enter(obj);
});

focusUi.onBack(() => focus.back());

// 手机镜头：一根手指左右拖看两边、两根手指放大（电脑版不生效）。按住照片墙相框时不拖镜头
attachTouchCamera(stageEl, views, () => turnHeld);
