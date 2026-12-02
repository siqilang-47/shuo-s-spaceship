import type * as THREE from 'three';
import type { PlacedObject } from '../../scene/shipRoom';
import type { FocusModule } from '../types';
import { TAG, readAlbums, type Album } from './albums';
import { RecordDeck } from './deck';
import { Frog } from './frog';
import { RecordShop3D } from './scene3d';
import { NowPlaying, PlayerView, ShelfView } from './ui';
import './recordshop.css';

/**
 * recordshop 模块：飞船左墙的音乐买手店角落（PRD 4.5）。
 *   专辑架 album-shelf     点它：镜头把专辑架和唱片机一起框进来
 *     → 鼠标移到架子上某张专辑的侧脊上，它会转过来把封面朝向你，头顶显示专辑名
 *     → 按住拖到唱片机上松手（手机上：点专辑，再点唱片机）就开始放：唱片转、唱臂落下、标签贴上封面
 *     → 点唱片机 = 暂停 / 继续；拖另一张上去 = 换歌；一首放完就停，唱臂抬起
 *   黑胶唱片机 record-player 点它：镜头推近唱片机，点唱片机 = 暂停 / 继续（这里不出现专辑）
 *     → 离开这面墙歌也继续放，屏幕左下角有「正在播放」小条和暂停按钮
 *   小蛙店长 frog          点它镜头不动（noFocus），小蛙原地探出来按顺序说语音（见 frog.ts）
 *   信件和信箱 mailbox     只陈列，不能点
 *
 * 加新专辑：封面和音频放进 public/assets/albums/，再在 public/content/albums.json 里按顺序加一条。
 * 声音统一走 src/state/sound.ts（声音管家）。
 */

interface Shop {
  albums: Album[];
  deck: RecordDeck;
  scene: RecordShop3D;
  now: NowPlaying;
  frog: Frog | null;
}

let shop: Shop | null = null;
let view: ShelfView | PlayerView | null = null;

/**
 * 飞船场景建好以后调用一次（main.ts 里）：在专辑架上摆专辑、给唱片机装上唱片和唱臂、
 * 准备左下角的「正在播放」小条。出错只在控制台提示，飞船照常能用。
 */
export function attachRecordshop(objects: PlacedObject[], camera: THREE.Camera): void {
  try {
    const albums = readAlbums();
    const deck = new RecordDeck();
    const scene = new RecordShop3D(objects, camera, albums);
    const now = new NowPlaying(deck);
    deck.onChange(({ album, status }) => {
      scene.setSpinning(status === 'playing');
      scene.setArm(status === 'playing' || status === 'paused' ? 'play' : 'rest');
      scene.setLabel(album);
      scene.pullOut(album && status !== 'empty' ? album.index : -1);
    });
    let frog: Frog | null = null;
    const frogObj = objects.find((o) => o.def.id === 'frog');
    if (frogObj) frog = new Frog(frogObj, camera);
    else console.warn(`${TAG} objects.ts 里找不到小蛙店长（frog），小蛙先不出现。`);
    shop = { albums, deck, scene, now, frog };
  } catch (err) {
    console.error(`${TAG} 唱片架、唱片机没能准备好，点了只会显示提示：`, err);
  }
}

const module: FocusModule = {
  open(ctx) {
    if (!shop) {
      const card = document.createElement('div');
      card.className = 'placeholder-card placeholder-center';
      card.textContent = '唱片机暂时用不了';
      ctx.container.appendChild(card);
      return;
    }
    if (shop.albums.length === 0) {
      const card = document.createElement('div');
      card.className = 'placeholder-card placeholder-center';
      card.textContent = '专辑还没放进来';
      ctx.container.appendChild(card);
      return;
    }
    view =
      ctx.objectId === 'record-player'
        ? new PlayerView(ctx.container, shop.deck, shop.scene, shop.frog)
        : new ShelfView(ctx.container, shop.albums, shop.deck, shop.scene, shop.frog);
    shop.now.setSuppressed(true);
  },
  close() {
    // 歌不停：离开这面墙也继续放。只收起推近界面，左下角的小条重新出来
    view?.destroy();
    view = null;
    shop?.now.setSuppressed(false);
  },
  // 小蛙店长标了 noFocus：点它镜头不动，直接到这里
  tap(objectId) {
    if (objectId === 'frog') shop?.frog?.tap();
  },
};

export default module;
