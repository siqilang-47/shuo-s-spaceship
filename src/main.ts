import '@fontsource/gochi-hand/400.css';
import './style.css';
import './intro/intro.css';
import { unlockAudio } from './audio';
import { loadAllContent } from './content/loadContent';
import { prefersReducedMotion } from './intro/cover';
import { maybeSimulateSlowLoad } from './intro/debug';
import { IntroView, preloadLoadingArt } from './intro/introView';
import { WINDOW_ZOOM } from './intro/layout';
import { LoadingView } from './intro/loadingView';
import { getLoadProgress, waitForLoads } from './scene/loading';
import { Parallax } from './scene/parallax';
import { createShipRoom, type ShipRoom } from './scene/shipRoom';
import { Stage } from './scene/stage';
import { ViewController, type TurnDir } from './scene/viewController';
import { VIEWS } from './scene/views';
import { ObjectLabels } from './ui/objectLabels';
import * as ui from './ui/screens';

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
let ship: ShipRoom | null = null;
stage.onFrame((dt, elapsed) => {
  if (state !== 'ship') return;
  views.update(dt); // 转身 + 视差 + 窗口缩放时自动调整视野
  ship?.update(elapsed); // 窗外星星闪烁
  labels.update(stage.camera); // 物件名字标签跟着画面走
});

// 一打开网页就开始读 content/*.json（走 LoadingManager，进度条会算进去）
maybeSimulateSlowLoad();
let contentDone = false;
let loadsDone = false;
void loadAllContent()
  .catch((err) => {
    // 正常情况下不会走到这里；万一走到，也只提示、不白屏
    console.error('[内容配置] 读取内容时出现意外错误：', err);
  })
  .finally(() => (contentDone = true));

const intro = new IntroView();
const loading = new LoadingView();
void intro.show();
// 开场页显示期间，后台把加载页的三张图准备好
const loadingArtReady = preloadLoadingArt();

intro.onActivate(() => {
  if (state !== 'intro') return;
  unlockAudio(); // 这次点击同时解锁浏览器声音
  void parallax.requestGyroPermission(); // iOS 陀螺仪权限（飞船里用），拿不到就算了
  void enterLoading();
});

async function enterLoading(): Promise<void> {
  state = 'loading';
  // LoadingManager 的“全部完成”要从这一刻开始等
  void waitForLoads().then(() => (loadsDone = true));

  await intro.playEnter(); // 推进圆窗，结束时满屏暖光（减少动态效果时直接淡出）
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
  ship = createShipRoom();
  stage.scene = ship.scene;
  views.setContent(ship.viewContent);
  views.place();
  labels.build(ship.objects);
  ui.initViewIndicator(VIEWS.length);
  ui.setViewIndicator(views.index, VIEWS[views.index].label);
  ui.showShipUi();
}

// 切换视角：屏幕两侧的箭头按钮，或键盘 ← →
views.onChange((i) => ui.setViewIndicator(i, VIEWS[i].label));
const turn = (dir: TurnDir) => {
  if (state === 'ship') views.turn(dir);
};
ui.onArrow(turn);
window.addEventListener('keydown', (e) => {
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return; // 按住不放不连转
  if (e.key === 'ArrowRight') turn('right');
  else if (e.key === 'ArrowLeft') turn('left');
  else if ((e.key === 'd' || e.key === 'D') && state === 'ship') labels.toggle(); // 调试：显示/隐藏物件名字
});
